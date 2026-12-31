/** Ambient occlusion from the depth the scene has already written: no second geometry pass, unlike Babylon's SSAO2. */
import { Constants } from '@babylonjs/core/Engines/constants';
import { Effect } from '@babylonjs/core/Materials/effect';
import { InternalTexture, InternalTextureSource } from '@babylonjs/core/Materials/Textures/internalTexture';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Scene } from '@babylonjs/core/scene';

const LINEAR = `
uniform highp sampler2D depthTex;
uniform vec4 lens; // near, far, tan of the half angles
float linear(float d) { return lens.x * lens.y / (lens.y - d * (lens.y - lens.x)); }`;

Effect.ShadersStore.relicAoFragmentShader = `
precision highp float;
varying vec2 vUV;
uniform vec4 size; // depth texture px, radius m, px per metre at 1 m
${LINEAR}
float zAt(ivec2 q) { return linear(texelFetch(depthTex, clamp(q, ivec2(0), ivec2(size.xy) - 1), 0).r); }
vec3 pos(ivec2 q, float z) { return vec3(((vec2(q) + .5) / size.xy * 2. - 1.) * lens.zw * z, z); }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy) * 2;
  float z = zAt(c);
  if (z > 70.) { gl_FragColor = vec4(1., z, 0., 1.); return; }
  // the nearer neighbour on each axis gives a normal that survives silhouettes
  float l = zAt(c - ivec2(2, 0)), r = zAt(c + ivec2(2, 0)), d = zAt(c - ivec2(0, 2)), u = zAt(c + ivec2(0, 2));
  vec3 p = pos(c, z);
  vec3 dx = abs(l - z) < abs(r - z) ? p - pos(c - ivec2(2, 0), l) : pos(c + ivec2(2, 0), r) - p;
  vec3 dy = abs(d - z) < abs(u - z) ? p - pos(c - ivec2(0, 2), d) : pos(c + ivec2(0, 2), u) - p;
  vec3 n = normalize(cross(dy, dx)); // towards the eye
  float reach = min(size.z * size.w / z, size.y * .16);
  // 4 x 4 pattern, removed by the blur of the same size
  ivec2 k = ivec2(gl_FragCoord.xy) & 3;
  float turn = float((k.x * 4 + k.y * 7 + (k.x ^ k.y) * 5) & 15) * .3927, sum = 0.;
  for (int i = 0; i < AO_TAPS; i++) {
    float f = (float(i) + .5 + turn * .13) / float(AO_TAPS), a = float(i) * 2.39996 + turn;
    ivec2 q = c + ivec2(vec2(cos(a), sin(a)) * (2. + f * f * reach));
    vec3 v = pos(q, zAt(q)) - p;
    float vv = dot(v, v), w = max(0., 1. - vv / (size.z * size.z));
    sum += w * w * max(0., dot(v, n) - .012 - z * .0016) / sqrt(vv + .0004);
  }
  float ao = clamp(1. - sum * 2.5 / float(AO_TAPS), 0., 1.);
  gl_FragColor = vec4(mix(ao, 1., smoothstep(38., 70., z)), z, 0., 1.);
}`;

Effect.ShadersStore.relicAoBlurFragmentShader = `
precision highp float;
varying vec2 vUV;
uniform highp sampler2D textureSampler;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy), m = textureSize(textureSampler, 0) - 1;
  float z = texelFetch(textureSampler, c, 0).g, s = 0., w = 0.;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec2 t = texelFetch(textureSampler, clamp(c + ivec2(x, y), ivec2(0), m), 0).rg;
    float k = max(.0001, 1. - abs(t.g - z) / (z * .04)); s += t.r * k; w += k;
  }
  gl_FragColor = vec4(s / w, z, 0., 1.);
}`;

Effect.ShadersStore.relicAoMixFragmentShader = `
precision highp float;
varying vec2 vUV;
uniform highp sampler2D textureSampler;
uniform sampler2D sceneTex;
uniform float strength;
${LINEAR}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy), m = textureSize(textureSampler, 0) - 1;
  float z = linear(texelFetch(depthTex, c, 0).r);
  vec4 col = texelFetch(sceneTex, c, 0);
  vec2 q = gl_FragCoord.xy * .5 - .5, f = fract(q); ivec2 b = ivec2(floor(q));
  float s = 0., w = 0.;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    vec2 t = texelFetch(textureSampler, clamp(b + ivec2(x, y), ivec2(0), m), 0).rg;
    float k = (x == 0 ? 1. - f.x : f.x) * (y == 0 ? 1. - f.y : f.y) * max(.001, 1. - abs(t.g - z) / (z * .05)) + 1e-5; s += t.r * k; w += k;
  }
  // full light (sun, fire) is not ambient: keep most of it
  float lum = dot(col.rgb, vec3(.3, .6, .1)), ao = mix(1., s / w, strength * (1. - .6 * smoothstep(.35, 1.8, lum)));
  gl_FragColor = vec4(col.rgb * vec3(ao, pow(ao, 1.06), pow(ao, 1.12)), col.a); // bounce between close surfaces is warm
}`;

interface GLEngine { _gl: WebGL2RenderingContext; _currentFramebuffer: WebGLFramebuffer | null; _bindTextureDirectly(target: number, t: InternalTexture | null, force?: boolean): boolean }
interface Target { _framebuffer: WebGLFramebuffer | null; _MSAAFramebuffer: WebGLFramebuffer | null; width: number; height: number }

export class Occlusion {
  private readonly passes: PostProcess[];
  private depth: InternalTexture | null = null;
  private fbo: WebGLFramebuffer | null = null;
  private w = 0; private h = 0;
  private strength = 1;

  constructor(private readonly scene: Scene, private readonly camera: Camera, taps: number, samples: number) {
    const e = scene.getEngine(), HALF = Constants.TEXTURETYPE_HALF_FLOAT, NEAR = Constants.TEXTURE_NEAREST_SAMPLINGMODE;
    const [ao, , mix] = (this.passes = [
      new PostProcess('ao', 'relicAo', ['size', 'lens'], ['depthTex'], 1, null, NEAR, e, false, `#define AO_TAPS ${taps}`, HALF),
      new PostProcess('aoBlur', 'relicAoBlur', [], [], 0.5, null, NEAR, e, false, null, HALF),
      new PostProcess('aoMix', 'relicAoMix', ['lens', 'strength'], ['depthTex', 'sceneTex'], 0.5, null, NEAR, e, false, null, HALF),
    ]);
    ao.samples = samples;
    const lens = (fx: Effect): void => {
      const p = camera.getProjectionMatrix().m;
      fx.setFloat4('lens', camera.minZ, camera.maxZ, 1 / p[0], 1 / p[5]);
      fx._bindTexture('depthTex', this.depth!);
    };
    ao.onApply = (fx) => {
      this.copyDepth(ao.inputTexture as unknown as Target);
      lens(fx);
      fx.setFloat4('size', this.w, this.h, 0.95, (this.h / 2) * camera.getProjectionMatrix().m[5]);
    };
    mix.onApply = (fx) => { lens(fx); fx.setTextureFromPostProcess('sceneTex', ao); fx.setFloat('strength', this.strength); };
    this.passes.forEach((p, i) => camera.attachPostProcess(p, i));
  }

  /** the (possibly multisampled) depth of the frame, resolved into a texture */
  private copyDepth(src: Target): void {
    const e = this.scene.getEngine() as unknown as GLEngine, gl = e._gl, { width: w, height: h } = src, from = src._MSAAFramebuffer ?? src._framebuffer;
    if (!this.depth || w !== this.w || h !== this.h) {
      this.release();
      this.w = w; this.h = h;
      const t = (this.depth = new InternalTexture(this.scene.getEngine(), InternalTextureSource.Unknown));
      // a depth blit needs equal formats
      gl.bindFramebuffer(gl.FRAMEBUFFER, from);
      const rb = gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME) as WebGLRenderbuffer | null, had = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null;
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb instanceof WebGLRenderbuffer ? rb : null);
      let format = rb instanceof WebGLRenderbuffer ? (gl.getRenderbufferParameter(gl.RENDERBUFFER, gl.RENDERBUFFER_INTERNAL_FORMAT) as number) : gl.DEPTH24_STENCIL8;
      gl.bindRenderbuffer(gl.RENDERBUFFER, had);
      if (format === gl.DEPTH_STENCIL) format = gl.DEPTH24_STENCIL8; // WebGL reports the unsized name it was given
      const stencil = format === gl.DEPTH24_STENCIL8 || format === gl.DEPTH32F_STENCIL8;
      e._bindTextureDirectly(gl.TEXTURE_2D, t, true);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      t.width = t.baseWidth = w; t.height = t.baseHeight = h; t.isReady = true;
      this.fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, stencil ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t._hardwareTexture!.underlyingResource as WebGLTexture, 0);
      this.strength = rb && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE ? 1 : 0; // no depth: the picture stays as it was
    }
    if (!this.strength) { gl.bindFramebuffer(gl.FRAMEBUFFER, e._currentFramebuffer); return; }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, e._currentFramebuffer);
  }
  private release(): void {
    const gl = (this.scene.getEngine() as unknown as GLEngine)._gl;
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    this.depth?.dispose(); this.depth = null; this.fbo = null;
  }
  dispose(): void { for (const p of this.passes) { this.camera.detachPostProcess(p); p.dispose(this.camera); } this.release(); }
}
