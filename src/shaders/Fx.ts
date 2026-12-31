// Shared GPU plumbing for all effects (one light/fog/shadow uniform block, two procedural textures, quad clouds) plus the one-shot Fx pool.
import { TIERS } from '../core/Tiers';
import '@babylonjs/core/Engines/Extensions/engine.rawTexture';
import '@babylonjs/core/Engines/Extensions/engine.uniformBuffer';
import '@babylonjs/core/Particles/particleSystemComponent';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { Ctx, Fx, ILightPool, LightSource, Quality, ZoneId } from '../core/contracts';

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────── procedural textures ─────────────
const S = 256;

/** tileable gradient-noise fbm, 0..1 */
function fbm(seed: number, period: number, octaves: number): Float32Array {
  const out = new Float32Array(S * S);
  let amp = 1, sum = 0;
  for (let o = 0, p = period; o < octaves; o++, p *= 2) {
    const r = mulberry(seed + o * 101), gx = new Float32Array(p * p), gy = new Float32Array(p * p);
    for (let i = 0; i < p * p; i++) { const a = r() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
    const dot = (cx: number, cy: number, dx: number, dy: number) => { const k = (cy % p) * p + (cx % p); return gx[k] * dx + gy[k] * dy; };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const fx = (x / S) * p, fy = (y / S) * p, ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy;
      const su = u * u * u * (u * (u * 6 - 15) + 10), sv = v * v * v * (v * (v * 6 - 15) + 10);
      const a = dot(ix, iy, u, v), b = dot(ix + 1, iy, u - 1, v), c = dot(ix, iy + 1, u, v - 1), d = dot(ix + 1, iy + 1, u - 1, v - 1);
      out[y * S + x] += amp * (a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv);
    }
    sum += amp;
    amp *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, 0.5 + out[i] / sum * 1.15));
  return out;
}

/** tileable worley F2-F1 web: 1 on cell borders */
function web(seed: number, cells: number, width: number): Float32Array {
  const r = mulberry(seed), px = new Float32Array(cells * cells), py = new Float32Array(cells * cells), out = new Float32Array(S * S);
  for (let i = 0; i < px.length; i++) { px[i] = r(); py[i] = r(); }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const fx = (x / S) * cells, fy = (y / S) * cells, ix = Math.floor(fx), iy = Math.floor(fy);
    let f1 = 9, f2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const k = ((iy + j + cells) % cells) * cells + ((ix + i + cells) % cells);
      const d = Math.hypot(ix + i + px[k] - fx, iy + j + py[k] - fy);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    out[y * S + x] = Math.max(0, 1 - (f2 - f1) / width);
  }
  return out;
}

const wrapped = (t: RawTexture) => { t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; return t; };

/** wave: rgb = slope normal, a = height. noise: r,g = fbm, b = foam lace, a = photon-mapped caustics */
function makeTextures(scene: Scene): { noise: RawTexture; wave: RawTexture } {
  const r = mulberry(7), h = new Float32Array(S * S);
  for (let i = 0; i < 30; i++) {
    const a = r() * Math.PI * 2, f = 2 + Math.pow(r(), 1.6) * 13;
    const kx = Math.round(Math.cos(a) * f), ky = Math.round(Math.sin(a) * f), k = Math.hypot(kx, ky) || 1, ph = r() * 6.28, amp = 1 / Math.pow(k, 1.35);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const s = Math.sin(((kx * x + ky * y) / S) * Math.PI * 2 + ph);
      h[y * S + x] += amp * (s + 0.35 * (1 - 2 * Math.abs(Math.sin((((kx * x + ky * y) / S) * Math.PI * 2 + ph) / 2)))); // slightly peaked crests
    }
  }
  const at = (x: number, y: number) => h[((y + S) % S) * S + ((x + S) % S)];
  const wave = new Uint8Array(S * S * 4), ca = new Float32Array(S * S), P = 512;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, gx = (at(x + 1, y) - at(x - 1, y)) * 4.2, gy = (at(x, y + 1) - at(x, y - 1)) * 4.2;
    const n = 1 / Math.hypot(gx, gy, 1);
    wave[i] = 127.5 - gx * n * 127.5; wave[i + 1] = 127.5 - gy * n * 127.5; wave[i + 2] = 127.5 + n * 127.5; wave[i + 3] = Math.max(0, Math.min(255, 128 + h[y * S + x] * 60));
  }
  // photons refracted by the height field and collected on the bed: real caustic networks, tileable by construction
  for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
    const x = (i * S) / P, y = (j * S) / P, xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi;
    const g = (ox: number, oy: number) => { const a = at(xi + ox, yi + oy), b = at(xi + 1 + ox, yi + oy), c = at(xi + ox, yi + 1 + oy), d = at(xi + 1 + ox, yi + 1 + oy); return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; };
    const bx = x + (g(1, 0) - g(-1, 0)) * 62 + S, by = y + (g(0, 1) - g(0, -1)) * 62 + S, cx = Math.floor(bx), cy = Math.floor(by), u = bx - cx, v = by - cy;
    const put = (X: number, Y: number, w: number) => { ca[(((Y % S) + S) % S) * S + (((X % S) + S) % S)] += w; };
    put(cx, cy, (1 - u) * (1 - v)); put(cx + 1, cy, u * (1 - v)); put(cx, cy + 1, (1 - u) * v); put(cx + 1, cy + 1, u * v);
  }
  const a = fbm(11, 8, 5), b = fbm(23, 5, 5), w1 = web(31, 9, 0.34), w2 = web(37, 21, 0.4), n = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, i = k * 4, xp = (x + 1) % S, yp = (y + 1) % S, xm = (x + S - 1) % S, ym = (y + S - 1) % S;
    const c = (ca[k] * 2 + ca[y * S + xp] + ca[yp * S + x] + ca[y * S + xm] + ca[ym * S + x]) / 6 / 4;
    n[i] = a[k] * 255; n[i + 1] = b[k] * 255;
    n[i + 2] = Math.min(1, Math.pow(w1[k], 1.5) * 0.55 + w2[k] * 0.35 * a[k] * 1.6 + Math.max(0, b[k] - 0.42) * 0.9) * 255;
    n[i + 3] = Math.min(1, Math.max(0, (c - 0.35) / 4)) * 255;
  }
  return {
    noise: wrapped(RawTexture.CreateRGBATexture(n, S, S, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE)),
    wave: wrapped(RawTexture.CreateRGBATexture(wave, S, S, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE)),
  };
}

// ───────────── shared uniform block ─────────────
const LIGHTS = 6;
/** GLSL available to every effect shader: lights, sun shadow, sky, fog; all in linear space */
export const VFX_GLSL = /* glsl */ `
precision highp float;
precision highp int;
layout(std140,column_major) uniform;
uniform Vfx {
  vec4 vfxSun; vec4 vfxSunCol; vec4 vfxAmbUp; vec4 vfxAmbDn; vec4 vfxFog; vec4 vfxFogCol; vec4 vfxEnv;
  vec4 vfxLP[${LIGHTS}]; vec4 vfxLC[${LIGHTS}]; mat4 vfxCas[4];
};
uniform sampler2D noiseTex;
#ifdef SUNSHADOW
uniform highp sampler2DArrayShadow sunShadow;
#endif
#ifdef ENVCUBE
uniform samplerCube envCube;
#endif
float sat(float x){ return clamp(x,0.,1.); }
float ssx(float a,float b,float x){ x=sat((x-a)/(b-a)); return x*x*(3.-2.*x); }
vec3 ssx(vec3 a,vec3 b,vec3 x){ x=clamp((x-a)/(b-a),0.,1.); return x*x*(3.-2.*x); }
float sunVis(vec3 p){
#ifdef SUNSHADOW
  int n=int(vfxSun.w);
  for(int i=0;i<4;i++){
    if(i>=n) break;
    vec4 c=vfxCas[i]*vec4(p,1.);
    vec3 q=c.xyz/c.w*.5+.5;
    if(q.x>.01&&q.y>.01&&q.x<.99&&q.y<.99) return mix(vfxSunCol.a,1.,texture(sunShadow,vec4(q.xy,float(i),clamp(q.z,0.,.999999))));
  }
#endif
  return 1.;
}
vec3 skyAt(vec3 d,float lod){
#ifdef ENVCUBE
  if(vfxEnv.w>1.5) d.y=-d.y;
  if(mod(vfxEnv.w,2.)>.5) d.z=-d.z;
  vec4 c=textureLod(envCube,d,lod);
  vec3 r=vfxEnv.x>.5?pow(c.rgb,vec3(2.2))/max(c.a,.004):vfxEnv.y>.5?pow(c.rgb,vec3(2.2)):c.rgb;
  return min(r,vec3(40.))*vfxAmbUp.w;
#else
  vec3 c=mix(vfxFogCol.rgb,vfxAmbUp.rgb,sat(d.y*1.6));
  float s=max(dot(d,vfxSun.xyz),0.);
  return c+vfxSunCol.rgb*(pow(s,6.)*.05+pow(s,60.)*.25);
#endif
}
vec3 ambientAt(vec3 n){
  vec3 a=mix(vfxAmbDn.rgb,vfxAmbUp.rgb,n.y*.5+.5);
#ifdef ENVCUBE
  a+=skyAt(n,vfxEnv.z);
#endif
  return a;
}
float lightFall(vec3 d,float range){ float q=dot(d,d); float k=sat(1.-q*q/(range*range*range*range+.001)); return k*k/max(q,.12); }
/** wrap 0 = lambert, 1 = fully scattering medium */
vec3 pointsAt(vec3 p,vec3 n,float wrap){
  vec3 s=vec3(0.);
  for(int i=0;i<${LIGHTS};i++){
    vec3 d=vfxLP[i].xyz-p;
    s+=vfxLC[i].rgb*lightFall(d,vfxLP[i].w)*sat((dot(n,normalize(d+1e-5))+wrap)/(1.+wrap));
  }
  return s*.3183;
}
/** same curve as the PBR materials: linear-space fog factor */
float fogK(float d){
  float f=1.;
  if(vfxFog.x>2.5) f=(vfxFog.z-d)/(vfxFog.z-vfxFog.y);
  else if(vfxFog.x>1.5) f=exp(-d*d*vfxFog.w*vfxFog.w);
  else if(vfxFog.x>.5) f=exp(-d*vfxFog.w);
  return pow(sat(f),2.2);
}
`;

/** quad cloud fragment: premultiplied output so one draw call can mix soft alpha and additive sprites */
export const CLOUD_VARYINGS = /* glsl */ `varying vec2 vQ; varying vec4 vCol; varying vec4 vInfo; // info: shape, additive 0..1, seed, softness
`;
export const CLOUD_FRAGMENT = VFX_GLSL + CLOUD_VARYINGS + /* glsl */ `
void main(void){
  if(vCol.a<=.0005) discard;
  float r=length(vQ), a, sh=1.;
  if(vInfo.x<.5){ // puff
    vec2 u=vQ*.13+vec2(vInfo.z*3.7,vInfo.z*7.3);
    float n=texture(noiseTex,u).r*.7+texture(noiseTex,u*2.7).g*.3;
    a=smoothstep(1.,.1,r+(n-.5)*1.3)*smoothstep(1.,.65,r);
    sh=.75+.5*n;
  } else if(vInfo.x<1.5){ // glowing mote
    a=exp(-r*r*5.)*smoothstep(1.,.6,r); a+=smoothstep(.35,.1,r)*.8;
  } else if(vInfo.x<2.5){ // streak / droplet
    a=smoothstep(1.,.2,abs(vQ.x))*smoothstep(1.,.3,abs(vQ.y)); a*=a;
  } else { // leaf or petal, pointed at both ends
    float w=(1.-vQ.y*vQ.y)*(.52+.12*sin(vQ.y*3.+vInfo.z*9.));
    a=smoothstep(0.,.09,w-abs(vQ.x));
    sh=.62+.38*smoothstep(0.,.09,abs(vQ.x))+.25*vQ.x;
  }
  a*=vCol.a;
  gl_FragColor=vec4(vCol.rgb*sh*a,min(a,1.)*(1.-vInfo.y));
}`;

export interface Vfx {
  noise: RawTexture;
  wave: RawTexture;
  material(name: string, vertex: string, fragment: string, uniforms: string[], samplers?: string[], additive?: boolean): ShaderMaterial;
  /** rough linear light arriving at a point, for CPU particles */
  lightAt(p: Vector3, out: Color3): Color3;
}

const shared = new WeakMap<Scene, Vfx>();
/** lights scaled for the classic shaders count here with their real strength */
const gainOf = (l: { metadata: unknown }): number => (l.metadata as { gain?: number } | null)?.gain ?? 1;

export function getVfx(scene: Scene): Vfx {
  const old = shared.get(scene);
  if (old) return old;
  const { noise, wave } = makeTextures(scene);
  const ubo = new UniformBuffer(scene.getEngine(), undefined, true, 'vfx');
  for (const n of ['vfxSun', 'vfxSunCol', 'vfxAmbUp', 'vfxAmbDn', 'vfxFog', 'vfxFogCol', 'vfxEnv']) ubo.addUniform(n, 4);
  ubo.addUniform('vfxLP', 4, LIGHTS);
  ubo.addUniform('vfxLC', 4, LIGHTS);
  ubo.addUniform('vfxCas', 16, 4);
  ubo.create();
  const lp = new Float32Array(LIGHTS * 4), lc = new Float32Array(LIGHTS * 4), cas = new Float32Array(64), black = new Color3(0, 0, 0);
  const mats: ShaderMaterial[] = [], fog = new Color3(), up = new Color3(), down = new Color3(), sunCol = new Color3(), toSun = new Vector3(0, 1, 0);
  let env: BaseTexture | null = null, shadowMap: RenderTargetTexture | null = null, points: PointLight[] = [], lightCount = -1;
  let sun: DirectionalLight | null = null, hemi: HemisphericLight | null = null;

  const sync = (m: ShaderMaterial) => {
    m.setDefine('ENVCUBE', !!env);
    m.setDefine('SUNSHADOW', !!shadowMap);
    if (env) m.setTexture('envCube', env); else m.removeTexture('envCube');
  };
  const tick = () => {
    if (scene.lights.length !== lightCount) {
      lightCount = scene.lights.length;
      sun = (scene.lights.find((l) => l.name === 'sun' && l instanceof DirectionalLight) ?? scene.lights.find((l) => l instanceof DirectionalLight) ?? null) as DirectionalLight | null;
      hemi = (scene.lights.find((l) => l instanceof HemisphericLight) ?? null) as HemisphericLight | null;
      points = scene.lights.filter((l) => l instanceof PointLight).slice(0, LIGHTS) as PointLight[];
    }
    let gen: CascadedShadowGenerator | null = null;
    if (sun?.isEnabled()) {
      sun.direction.scaleToRef(-1, toSun).normalize();
      sun.diffuse.scaleToRef(sun.intensity / gainOf(sun), sunCol);
      const g = sun.shadowEnabled && scene.shadowsEnabled ? sun.getShadowGenerator() : null;
      if (g instanceof CascadedShadowGenerator && g.filter === ShadowGenerator.FILTER_PCF && g.getShadowMap()?.depthStencilTexture) gen = g;
    } else sunCol.copyFrom(black);
    if (hemi?.isEnabled()) { hemi.diffuse.scaleToRef(hemi.intensity / gainOf(hemi), up); hemi.groundColor.scaleToRef(hemi.intensity / gainOf(hemi), down); } else { up.copyFrom(black); down.copyFrom(black); }
    for (let i = 0; i < LIGHTS; i++) {
      const l = points[i], on = l && l.intensity > 0 && l.isEnabled(), o = i * 4;
      if (on) { const p = l.getAbsolutePosition(), g = gainOf(l); lp[o] = p.x; lp[o + 1] = p.y; lp[o + 2] = p.z; lp[o + 3] = Math.min(l.range, 200); lc[o] = l.diffuse.r * l.intensity / g; lc[o + 1] = l.diffuse.g * l.intensity / g; lc[o + 2] = l.diffuse.b * l.intensity / g; }
      else { lp[o + 3] = 1; lc[o] = lc[o + 1] = lc[o + 2] = 0; }
    }
    const e = scene.environmentTexture, nextEnv = e && e.isCube && e.isReady() ? e : null, nextMap = gen?.getShadowMap() ?? null;
    if (nextEnv !== env || nextMap !== shadowMap) { env = nextEnv; shadowMap = nextMap; mats.forEach(sync); }
    const cascades = gen ? Math.min(4, gen.numCascades) : 0;
    for (let i = 0; i < cascades; i++) gen!.getCascadeTransformMatrix(i)!.copyToArray(cas, i * 16);
    scene.fogColor.toLinearSpaceToRef(fog);
    ubo.updateFloat4('vfxSun', toSun.x, toSun.y, toSun.z, cascades);
    ubo.updateFloat4('vfxSunCol', sunCol.r, sunCol.g, sunCol.b, gen ? gen.getDarkness() : 0);
    ubo.updateFloat4('vfxAmbUp', up.r, up.g, up.b, env ? scene.environmentIntensity * env.level : 1);
    ubo.updateFloat4('vfxAmbDn', down.r, down.g, down.b, 0);
    ubo.updateFloat4('vfxFog', scene.fogEnabled ? scene.fogMode : 0, scene.fogStart, scene.fogEnd, scene.fogDensity);
    ubo.updateFloat4('vfxFogCol', fog.r, fog.g, fog.b, 0);
    ubo.updateFloat4('vfxEnv', env?.isRGBD ? 1 : 0, env?.gammaSpace ? 1 : 0, env ? Math.log2(env.getSize().width) : 0,
      env ? (env.coordinatesMode === Texture.INVCUBIC_MODE ? 2 : 0) + ((env as BaseTexture & { invertZ?: boolean }).invertZ ? 1 : 0) : 0);
    ubo.updateUniformArray('vfxLP', lp, lp.length);
    ubo.updateUniformArray('vfxLC', lc, lc.length);
    ubo.updateUniformArray('vfxCas', cas, cas.length);
    ubo.update();
  };
  scene.onBeforeDrawPhaseObservable.add(tick);
  scene.onDisposeObservable.addOnce(() => { ubo.dispose(); shared.delete(scene); });

  const v: Vfx = {
    noise, wave,
    material(name, vertex, fragment, uniforms, samplers = [], additive = false) {
      // falling ramps are written as smoothstep(hi, lo, x), which the built-in leaves undefined; Babylon's preprocessor trips over ';' in comments
      const clean = (s: string) => s.replace(/\/\/.*$/gm, '').replaceAll('smoothstep(', 'ssx(');
      ShaderStore.ShadersStore[name + 'VertexShader'] = clean(vertex);
      ShaderStore.ShadersStore[name + 'PixelShader'] = clean(fragment);
      const m = new ShaderMaterial(name, scene, { vertex: name, fragment: name }, {
        attributes: ['position', 'normal', 'uv', 'uv2'], uniforms: ['world', 'view', 'viewProjection', 'cameraPosition', ...uniforms],
        uniformBuffers: ['Vfx'], samplers: ['noiseTex', 'sunShadow', 'envCube', ...samplers], defines: [], needAlphaBlending: true,
      });
      m.alphaMode = additive ? Constants.ALPHA_ONEONE : Constants.ALPHA_PREMULTIPLIED;
      m.disableDepthWrite = true;
      m.backFaceCulling = false;
      m.setUniformBuffer('Vfx', ubo);
      m.setTexture('noiseTex', noise);
      m.onBindObservable.add(() => { if (shadowMap) m.getEffect()?.setDepthStencilTexture('sunShadow', shadowMap); });
      m.onDisposeObservable.addOnce(() => { const i = mats.indexOf(m); if (i >= 0) mats.splice(i, 1); });
      mats.push(m);
      sync(m);
      return m;
    },
    lightAt(p, out) {
      out.set(up.r * 0.8 + down.r * 0.2 + sunCol.r * 0.08, up.g * 0.8 + down.g * 0.2 + sunCol.g * 0.08, up.b * 0.8 + down.b * 0.2 + sunCol.b * 0.08);
      if (env) { const k = scene.environmentIntensity * env.level * 0.35; out.r += k; out.g += k; out.b += k; }
      for (let i = 0; i < LIGHTS; i++) {
        const o = i * 4, dx = lp[o] - p.x, dy = lp[o + 1] - p.y, dz = lp[o + 2] - p.z, k = 0.2 / Math.max(0.5, dx * dx + dy * dy + dz * dz);
        out.r += lc[o] * k; out.g += lc[o + 1] * k; out.b += lc[o + 2] * k;
      }
      return out;
    },
  };
  shared.set(scene, v);
  return v;
}

/** n quads: position = (corner x, corner y, index), uv + uv2 = four randoms. Vertex shaders derive the whole motion from time, nothing runs on the CPU. */
export function quadCloud(name: string, scene: Scene, n: number, seed: number): Mesh {
  const r = mulberry(seed), pos: number[] = [], uv: number[] = [], uv2: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = r(), b = r(), c = r(), d = r();
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, i); uv.push(a, b); uv2.push(c, d); }
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const m = new Mesh(name, scene), vd = new VertexData();
  vd.positions = pos; vd.uvs = uv; vd.uvs2 = uv2; vd.indices = idx;
  vd.applyToMesh(m);
  return asVfx(m);
}
export function asVfx<T extends Mesh>(m: T): T {
  m.isPickable = false;
  m.receiveShadows = false;
  m.checkCollisions = false;
  m.metadata = { vfx: true };
  return m;
}
export const CLOUD_VERTEX_HEAD = VFX_GLSL + CLOUD_VARYINGS + /* glsl */ `
attribute vec3 position; attribute vec2 uv; attribute vec2 uv2;
uniform mat4 view; uniform mat4 viewProjection; uniform vec3 cameraPosition; uniform float time;
vec3 camR(){ return vec3(view[0][0],view[1][0],view[2][0]); }
vec3 camU(){ return vec3(view[0][1],view[1][1],view[2][1]); }
/** quad stretched along a world direction, facing the camera */
vec3 stretched(vec3 c,vec3 axis,vec2 q,float w,float l){ vec3 s=normalize(cross(axis,cameraPosition-c)+1e-5); return c+s*q.x*w+axis*q.y*l; }
`;

// ───────────── ambient ─────────────
const AMBIENT_VERTEX = CLOUD_VERTEX_HEAD + /* glsl */ `
uniform vec4 sp[8]; // per species: (rgb, additive) (size, vy, sway, shape) (box, boxY, sunlit, alpha) (count, self light, 0, 0)
uniform float fade;
void main(void){
  int k=position.z<sp[3].x?0:4;
  float i=position.z-(k==0?0.:sp[3].x);
  vec4 c=sp[k], m=sp[k+1], b=sp[k+2], e=sp[k+3];
  vInfo=vec4(m.w,c.a,uv2.y,0.); vQ=position.xy; vCol=vec4(0.);
  if(i>=e.x){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float ph=uv2.x*6.283, sp1=.6+.8*uv2.y;
  vec3 box=vec3(b.x,b.y,b.x);
  vec3 p=vec3(uv.x,uv2.x,uv.y)*box*7.;
  p+=vec3(sin(time*.31*sp1+ph)*m.z+time*.12*m.z,m.y*sp1*time+sin(time*.7*sp1+ph*2.)*m.z*.3,cos(time*.27*sp1+ph*1.7)*m.z);
  vec3 o=cameraPosition-box*.5+vec3(0.,b.y*.08,0.);
  vec3 w=mod(p-o,box); // endless box travelling with the camera, no popping
  vec3 q=w/box, ed=smoothstep(vec3(0.),vec3(.15),q)*smoothstep(vec3(1.),vec3(.85),q);
  w+=o;
  float d=distance(w,cameraPosition), s=m.x*(.55+.9*uv2.y);
  float a=b.w*ed.x*ed.y*ed.z*fade*smoothstep(m.x*2.+.25,m.x*5.+1.2,d);
  vec3 L=ambientAt(vec3(0.,1.,0.))*.6+pointsAt(w,vec3(0.,1.,0.),1.);
  float fwd=pow(max(dot(normalize(w-cameraPosition),vfxSun.xyz),0.),4.);
  L+=vfxSunCol.rgb*sunVis(w)*(.16+.5*fwd)*b.z;
  vec3 col=c.rgb*mix(L,vec3(1.),e.y);
  if(m.w>.5&&m.w<1.5) a*=.55+.45*sin(time*(1.+2.*uv2.x)+ph);
  col*=mix(fogK(d),1.,.35);
  if(m.w>1.5&&m.w<2.5) w=stretched(w,vec3(0.,1.,0.),position.xy,s*.09,s);
  else if(m.w>2.5){
    float t=time*(1.2+uv.x)+ph; vec3 ax=normalize(vec3(sin(t),cos(t*.8)*.8,cos(t))), sd=normalize(cross(ax,vec3(cos(t*.6),.3,sin(t*.7))));
    col*=.6+.7*abs(cross(ax,sd).y);
    w+=(sd*position.x+ax*position.y)*s;
  } else w+=(camR()*position.x+camU()*position.y)*s;
  vCol=vec4(col,a);
  gl_Position=viewProjection*vec4(w,1.);
}`;
// two species per zone; layout documented in the shader
const AMBIENT: Record<ZoneId, number[]> = {
  1: [1, 0.8, 0.45, 1, 0.014, 0.04, 0.5, 1, 16, 9, 1, 0.9, 230, 0, 0, 0, 0.34, 0.33, 0.07, 0, 0.075, -0.55, 1.1, 3, 22, 12, 1, 1, 9, 0, 0, 0],
  2: [0.75, 0.9, 1, 0.6, 0.2, -6.5, 0, 2, 16, 12, 1, 0.6, 46, 0, 0, 0, 0.6, 0.72, 0.8, 0.2, 2.6, 0.05, 1.4, 0, 26, 6, 0.6, 0.09, 26, 0, 0, 0],
  3: [1, 0.82, 0.5, 1, 0.012, -0.03, 0.4, 1, 14, 9, 1.3, 1, 250, 0.01, 0, 0, 1, 0.85, 0.6, 1, 0.032, 0.03, 0.8, 1, 24, 14, 1.2, 0.35, 40, 0.01, 0, 0],
  4: [3.4, 0.95, 0.16, 1, 0.022, 0.75, 1.3, 1, 22, 12, 0, 0.9, 90, 1, 0, 0, 0.85, 0.3, 0.22, 0, 0.055, -0.5, 1.6, 3, 20, 11, 1, 1, 34, 0, 0, 0],
  5: [1.5, 2.3, 0.35, 1, 0.028, 0.03, 1.1, 1, 18, 9, 0, 0.95, 110, 1, 0, 0, 0.2, 0.32, 0.1, 0, 0.08, -0.5, 1.2, 3, 22, 13, 1, 1, 26, 0, 0, 0],
  6: [1.2, 0.95, 0.5, 1, 0.013, -0.02, 0.4, 1, 14, 9, 1.2, 0.9, 200, 0.01, 0, 0, 1.4, 2, 0.4, 1, 0.026, 0.03, 0.8, 1, 18, 9, 0, 0.8, 26, 1, 0, 0],
  7: [1, 0.78, 0.5, 1, 0.016, 0.02, 1.9, 1, 20, 8, 1, 0.8, 240, 0, 0, 0, 0.95, 0.72, 0.46, 0.2, 2.4, 0.03, 2.2, 0, 26, 5, 0.6, 0.06, 18, 0, 0, 0],
  8: [1, 0.76, 0.42, 1, 0.013, -0.025, 0.35, 1, 14, 9, 1.3, 1, 230, 0.01, 0, 0, 2.6, 0.9, 0.2, 1, 0.018, 0.4, 0.8, 1, 18, 10, 0, 0.8, 30, 1, 0, 0],
};

// ───────────── one-shots ─────────────
const CELL = 64;
/** strip of `cells` square sprites */
function sprite(scene: Scene, cells: number, f: (x: number, y: number, c: number) => [number, number], N = CELL): RawTexture {
  const d = new Uint8Array(N * N * cells * 4);
  for (let c = 0; c < cells; c++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const [l, a] = f(((x + 0.5) / N) * 2 - 1, ((y + 0.5) / N) * 2 - 1, c), i = (y * N * cells + c * N + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(1, l)) * 255;
    d[i + 3] = Math.max(0, Math.min(1, a)) * 255;
  }
  const t = RawTexture.CreateRGBATexture(d, N * cells, N, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
  return t;
}
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

interface Cfg {
  tex: RawTexture; cells?: number; cap: number; add?: boolean; life: [number, number]; size: [number, number]; grow?: [number, number];
  power: [number, number]; gravity?: number; drag?: number; stretch?: boolean; spin?: number; c1?: Color4; c2?: Color4; dead?: Color4; sphere?: number; fade?: boolean;
}

export function createFx(ctx: Ctx, pool: ILightPool): Fx {
  const { scene } = ctx;
  const flash: LightSource = { position: new Vector3(), color: new Color3(1, 0.62, 0.28), intensity: 0, range: 11, flicker: 0, enabled: false, priority: 10 };
  const burst: LightSource = { position: new Vector3(), color: new Color3(1, 0.7, 0.3), intensity: 0, range: 16, flicker: 0.2, enabled: false, priority: 8 };
  pool.add(flash); pool.add(burst);
  let flashT = 1, burstT = 1, burstLen = 1, burstPeak = 0;
  const lightFlash = (at: Vector3, r: number, g: number, b: number, peak: number, len: number, range: number) => {
    burst.position.copyFrom(at); burst.color.set(r, g, b); burstPeak = peak; burstLen = len; burstT = 0; burst.range = range; burst.enabled = true; burst.intensity = peak;
  };
  const stepLights = (dt: number) => {
    if (flash.enabled) { flashT += dt; flash.intensity = 70 * Math.max(0, 1 - flashT / 0.06); if (flashT >= 0.06) flash.enabled = false; }
    if (burst.enabled) { burstT += dt / burstLen; const k = Math.max(0, 1 - burstT); burst.intensity = burstPeak * k * k; if (burstT >= 1) burst.enabled = false; }
  };
  const muzzleLight = (at: Vector3) => { flash.position.copyFrom(at); flash.enabled = true; flash.intensity = 70; flashT = 0; };
  if (ctx.headless) {
    const none = () => {};
    return { dust: none, splash: none, impact: none, shatter: none, pickup: none, setAmbient: none, setQuality: none, muzzle: (at) => muzzleLight(at), goldBurst: (at) => lightFlash(at, 1, 0.7, 0.3, 260, 4, 40), update: stepLights };
  }

  const vfx = getVfx(scene);
  let quality = ctx.quality;
  const many = () => TIERS[quality].particles;

  // sprites
  const nr = mulberry(5), off = Array.from({ length: 8 }, () => nr() * 9);
  const lump = (x: number, y: number, c: number) => Math.sin(x * 4.1 + off[c]) * Math.cos(y * 3.7 + off[c + 1]) * 0.5 + Math.sin(x * 9.3 - y * 6.1 + off[c + 2]) * 0.3 + Math.cos(y * 11 + x * 8 + off[c + 3]) * 0.2;
  const tPuff = sprite(scene, 4, (x, y, c) => { const r = Math.hypot(x, y), n = lump(x, y, c); return [0.78 + n * 0.16 - y * 0.12, ss(1, 0.15, r + n * 0.28) * ss(1, 0.75, r) * 0.9]; });
  const tDot = sprite(scene, 1, (x, y) => { const r = Math.hypot(x, y); return [1, Math.exp(-r * r * 5) * ss(1, 0.6, r)]; });
  const tSpark = sprite(scene, 1, (x, y) => [1, Math.pow(Math.max(0, 1 - Math.abs(x) * 2.2), 2) * Math.pow(Math.max(0, 1 - y * y), 1.5)]);
  const tFlare = sprite(scene, 1, (x, y) => { const r = Math.hypot(x, y); return [1, (Math.exp(-r * r * 26) + 0.07 / (0.04 + Math.abs(x) * 6 + y * y * 0.6) * 0.5 + 0.07 / (0.04 + Math.abs(y) * 6 + x * x * 0.6) * 0.5) * ss(1, 0.3, r)]; });
  const tFlash = sprite(scene, 2, (x, y, c) => { const r = Math.hypot(x, y), a = Math.atan2(y, x), k = 0.5 + 0.5 * Math.cos(a * (c ? 6 : 5) + off[c]) * (0.7 + 0.3 * Math.sin(a * 3 + off[c + 2])); return [1, ss(0.32 + k * 0.62, 0.02, r) * 1.2]; });
  const tRing = sprite(scene, 1, (x, y) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x), n = 0.62 + 0.38 * Math.sin(a * 7 + 1) * Math.sin(a * 3 + 2) + 0.2 * Math.sin(a * 23);
    return [1, (Math.exp(-Math.pow((r - 0.88) / 0.018, 2)) * 0.8 + ss(0.45, 0.88, r) * ss(0.9, 0.88, r) * 0.22) * n];
  }, 256);
  const tRays = sprite(scene, 1, (x, y) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x), n = Math.sin(a * 5 + 1.3) * 0.5 + Math.sin(a * 11 + 0.4) * 0.35 + Math.sin(a * 23 + 2.1) * 0.25 + Math.sin(a * 41) * 0.12;
    return [1, Math.pow(Math.max(0, n * 0.6 + 0.35), 2.2) * Math.pow(Math.max(0, 1 - r), 1.6) * ss(0.02, 0.2, r) + Math.exp(-r * r * 60)];
  }, 256);
  const tDrop = sprite(scene, 1, (x, y) => { const r = Math.hypot(x * 2.1, y); return [0.75 + 0.25 * ss(0.5, 0, Math.hypot(x * 2.1 + 0.25, y - 0.3)), ss(1, 0.55, r)]; });
  const tShard = sprite(scene, 4, (x, y, c) => {
    const a = off[c], X = x * Math.cos(a) - y * Math.sin(a), Y = x * Math.sin(a) + y * Math.cos(a);
    const d = Math.max(Math.abs(X) * (1.9 - c * 0.2) + Y * 0.45 + 0.1, -Y * 0.9 + X * 0.5, Math.abs(Y) * 1.05);
    return [X > Y * 0.3 ? 1 : 0.5 + c * 0.07, ss(0.86, 0.78, d)];
  });

  const systems: ParticleSystem[] = [];
  // group 1 without a depth clear: Babylon draws particles before blended meshes, so in group 0 the water would paint over its own splashes
  scene.setRenderingAutoClearDepthStencil(1, false, false, false);
  const make = (c: Cfg): ParticleSystem => {
    const p = new ParticleSystem('fx', c.cap, scene);
    p.particleTexture = c.tex;
    p.renderingGroupId = 1;
    p.emitter = new Vector3();
    p.manualEmitCount = 0;
    p.updateSpeed = 1 / 60;
    p.blendMode = c.add ? ParticleSystem.BLENDMODE_ADD : ParticleSystem.BLENDMODE_STANDARD;
    p.applyFog = !c.add;
    [p.minLifeTime, p.maxLifeTime] = c.life;
    [p.minSize, p.maxSize] = c.size;
    [p.minEmitPower, p.maxEmitPower] = c.power;
    p.gravity = new Vector3(0, c.gravity ?? 0, 0);
    if (c.drag) p.addDragGradient(0, c.drag);
    if (c.grow) { p.addSizeGradient(0, c.size[0] * c.grow[0], c.size[1] * c.grow[0]); p.addSizeGradient(1, c.size[0] * c.grow[1], c.size[1] * c.grow[1]); }
    if (c.stretch) { p.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED; }
    else { p.minInitialRotation = 0; p.maxInitialRotation = 6.28; p.minAngularSpeed = -(c.spin ?? 0); p.maxAngularSpeed = c.spin ?? 0; }
    if (c.cells) { p.isAnimationSheetEnabled = true; p.spriteCellWidth = p.spriteCellHeight = CELL; p.startSpriteCellID = 0; p.endSpriteCellID = c.cells - 1; p.spriteRandomStartCell = true; p.spriteCellChangeSpeed = 0; }
    if (c.sphere) p.createSphereEmitter(c.sphere, 1);
    else p.minEmitBox.setAll(0), p.maxEmitBox.setAll(0);
    if (c.c1) p.color1 = c.c1.clone();
    if (c.c2 ?? c.c1) p.color2 = (c.c2 ?? c.c1)!.clone();
    p.colorDead = c.dead?.clone() ?? new Color4(0, 0, 0, 0);
    p.start();
    systems.push(p);
    return p;
  };
  /** round robin: a system can only hold one pending burst per frame */
  const ring = (n: number, c: Cfg) => { const list = Array.from({ length: n }, () => make(c)); let i = 0; return () => { for (let k = 0; k < n; k++) { i = (i + 1) % n; if (list[i].manualEmitCount <= 0) break; } return list[i]; }; };
  const box = (p: ParticleSystem, x: number, y: number, z: number, X: number, Y: number, Z: number) => { p.direction1.set(x, y, z); p.direction2.set(X, Y, Z); };
  const go = (p: ParticleSystem, at: Vector3, n: number) => { (p.emitter as Vector3).copyFrom(at); p.manualEmitCount = Math.max(1, Math.round(n)); };
  const lit = new Color3();
  /** particle colours are sRGB, light is linear */
  const tint = (p: ParticleSystem, at: Vector3, r: number, g: number, b: number, a: number) => {
    vfx.lightAt(at, lit);
    const over = Math.max(1, lit.r * r, lit.g * g, lit.b * b), G = (v: number) => Math.pow(v / over, 1 / 2.2), R = G(lit.r * r), Gr = G(lit.g * g), B = G(lit.b * b); // hue-preserving clip
    p.color1.set(R, Gr, B, a); p.color2.set(R * 0.85, Gr * 0.85, B * 0.85, a * 0.6); p.colorDead.set(R, Gr, B, 0);
  };
  const own = () => ({ c1: new Color4(), c2: new Color4(), dead: new Color4(0, 0, 0, 0) });

  const dustS = ring(4, { tex: tPuff, cells: 4, cap: 70, life: [0.5, 1.3], size: [0.16, 0.34], grow: [0.5, 2.2], power: [0.3, 1.3], gravity: -0.15, drag: 0.35, spin: 0.8, ...own() });
  const chips = ring(2, { tex: tShard, cells: 4, cap: 60, life: [0.35, 0.8], size: [0.02, 0.06], power: [1.4, 4.2], gravity: -9.8, spin: 12, ...own() });
  const drops = ring(3, { tex: tDrop, cap: 130, life: [0.35, 0.85], size: [0.025, 0.075], power: [1.4, 4.4], gravity: -9.8, stretch: true, ...own() });
  const spray = ring(2, { tex: tPuff, cells: 4, cap: 40, life: [0.3, 0.8], size: [0.2, 0.42], grow: [0.4, 2.2], power: [0.4, 1.7], gravity: -2.5, drag: 0.3, spin: 0.6, ...own() });
  const flashS = ring(2, { tex: tFlash, cells: 2, cap: 6, add: true, life: [0.05, 0.075], size: [0.34, 0.5], power: [0, 0.4], c1: new Color4(2.6, 1.9, 1, 1), c2: new Color4(2.2, 1.35, 0.6, 1), dead: new Color4(2, 0.9, 0.25, 0) });
  const sparks = ring(3, { tex: tSpark, cap: 60, add: true, life: [0.12, 0.42], size: [0.018, 0.04], power: [3, 9], gravity: -9, drag: 0.12, stretch: true, c1: new Color4(2.4, 1.6, 0.75, 1), c2: new Color4(2.2, 1.1, 0.35, 1), dead: new Color4(1, 0.2, 0, 0) });
  const shards = ring(2, { tex: tShard, cells: 4, cap: 110, add: true, life: [0.6, 1.5], size: [0.05, 0.17], power: [1.5, 5.5], gravity: -8, spin: 9, sphere: 0.22, ...own() });
  const glow = ring(3, { tex: tDot, cap: 8, add: true, life: [0.25, 0.45], size: [0.9, 1.3], grow: [1, 1.9], power: [0, 0], ...own() });
  const flare = ring(2, { tex: tFlare, cap: 40, add: true, life: [0.45, 1.1], size: [0.12, 0.34], power: [0.5, 1.8], gravity: 0.5, drag: 0.25, spin: 0.8, sphere: 0.25, ...own() });
  const halo = ring(2, { tex: tRays, cap: 6, add: true, life: [0.4, 0.75], size: [1.5, 2.4], grow: [0.45, 1.3], power: [0, 0], spin: 0.5, ...own() });
  // finale only
  const G1 = new Color4(2.1, 1.45, 0.62, 1), G2 = new Color4(1.8, 1, 0.28, 1), G0 = new Color4(0.9, 0.35, 0.05, 0);
  const fountain = make({ tex: tSpark, cap: 900, add: true, life: [1.4, 2.8], size: [0.05, 0.11], power: [5, 12], gravity: -5.5, drag: 0.04, stretch: true, c1: G1, c2: G2, dead: G0 });
  const glitter = make({ tex: tFlare, cap: 700, add: true, life: [2, 4.8], size: [0.1, 0.42], power: [1.2, 8], gravity: -0.35, drag: 0.09, spin: 1.5, sphere: 0.5, c1: G1, c2: G2, dead: G0 });
  const wave = make({ tex: tRing, cap: 4, add: true, life: [1.3, 1.3], size: [3.4, 3.4], grow: [0.2, 5], power: [0, 0], c1: new Color4(1.1, 0.75, 0.36, 0.22), dead: G0 });
  const rays = make({ tex: tRays, cap: 12, add: true, life: [1.4, 3.4], size: [8, 14], grow: [0.55, 1.25], power: [0, 0], spin: 0.22, c1: new Color4(1.25, 0.86, 0.42, 0.75), c2: new Color4(1.15, 0.62, 0.2, 0.6), dead: G0 });
  const core = make({ tex: tDot, cap: 10, add: true, life: [0.9, 2.4], size: [1.6, 3], grow: [1, 1.7], power: [0, 0], c1: new Color4(1.35, 0.98, 0.55, 0.6), c2: new Color4(1.2, 0.7, 0.25, 0.45), dead: G0 });

  // ambient
  const cloud = quadCloud('ambientFx', scene, 460, 99);
  const am = vfx.material('vfxAmbient', AMBIENT_VERTEX, CLOUD_FRAGMENT, ['time', 'sp', 'fade']);
  const spec = Array.from({ length: 32 }, () => 0);
  cloud.material = am;
  cloud.alwaysSelectAsActiveMesh = true;
  cloud.alphaIndex = 70;
  cloud.setEnabled(false);
  let zone: ZoneId | 0 = 0, want: ZoneId | 0 = 0, fade = 0, time = 0, goldT = -1, stage = 0;
  const goldAt = new Vector3(), tmp = new Vector3();
  const loadZone = () => {
    if (!zone) return;
    AMBIENT[zone].forEach((v, i) => { spec[i] = v; });
    if (quality === 'ultra') { spec[12] *= 1.6; spec[28] *= 1.4; }
    am.setArray4('sp', spec);
  };

  return {
    dust(at, amount) {
      const p = dustS(), k = Math.sqrt(Math.max(0.05, amount));
      tint(p, at, 0.62, 0.52, 0.4, Math.min(0.6, 0.2 + 0.16 * amount));
      p.minScaleX = p.minScaleY = 0.45 + 0.4 * k; p.maxScaleX = p.maxScaleY = 0.6 + 0.55 * k;
      p.minEmitBox.set(-0.14 * k, 0.05 + 0.08 * k, -0.14 * k); p.maxEmitBox.set(0.14 * k, 0.1 + 0.16 * k, 0.14 * k);
      box(p, -1.1 * k, 0.15, -1.1 * k, 1.1 * k, 0.75 * k + 0.1, 1.1 * k);
      go(p, at, Math.min(60, (3 + 13 * amount) * many()));
    },
    splash(at, amount) {
      const k = Math.sqrt(Math.max(0.05, amount)), d = drops(), s = spray();
      tint(d, at, 1.5, 1.65, 1.75, 0.85);
      box(d, -0.42, 0.75 * k + 0.2, -0.42, 0.42, 1.05 * k + 0.25, 0.42);
      d.minEmitBox.set(-0.16 * k, 0, -0.16 * k); d.maxEmitBox.set(0.16 * k, 0.04, 0.16 * k);
      go(d, at, Math.min(125, (8 + 48 * amount) * many()));
      tint(s, at, 1.1, 1.2, 1.25, 0.34);
      box(s, -0.6 * k, 0.5, -0.6 * k, 0.6 * k, 1.5 * k, 0.6 * k);
      go(s, at, Math.min(36, 3 + 9 * amount));
    },
    muzzle(at, dir) {
      const f = flashS(), s = sparks();
      tmp.copyFrom(dir).scaleInPlace(0.1).addInPlace(at);
      box(f, dir.x, dir.y, dir.z, dir.x, dir.y, dir.z);
      go(f, tmp, 3);
      box(s, dir.x - 0.28, dir.y - 0.2, dir.z - 0.28, dir.x + 0.28, dir.y + 0.3, dir.z + 0.28);
      go(s, at, 9 * many());
      const m = dustS();
      tint(m, at, 0.7, 0.7, 0.7, 0.14);
      m.minScaleX = m.minScaleY = 0.45; m.maxScaleX = m.maxScaleY = 0.75;
      m.minEmitBox.setAll(0); m.maxEmitBox.setAll(0);
      box(m, dir.x * 0.6, dir.y * 0.6 + 0.1, dir.z * 0.6, dir.x * 1.6, dir.y * 1.6 + 0.4, dir.z * 1.6);
      go(m, tmp, 3);
      muzzleLight(tmp);
    },
    impact(at, n) {
      tmp.copyFrom(n).scaleInPlace(0.03).addInPlace(at);
      const s = sparks(), c = chips(), d = dustS();
      box(s, n.x - 0.75, n.y - 0.6, n.z - 0.75, n.x + 0.75, n.y + 0.9, n.z + 0.75);
      go(s, tmp, 14 * many());
      tint(c, at, 0.75, 0.65, 0.52, 1); c.color2.a = 1; c.colorDead.a = 0.6;
      box(c, n.x * 0.8 - 0.45, n.y * 0.8 - 0.1, n.z * 0.8 - 0.45, n.x + 0.45, n.y + 0.75, n.z + 0.45);
      go(c, tmp, 12 * many());
      tint(d, at, 0.7, 0.6, 0.48, 0.45);
      d.minScaleX = d.minScaleY = 0.45; d.maxScaleX = d.maxScaleY = 0.75;
      d.minEmitBox.setAll(-0.03); d.maxEmitBox.setAll(0.03);
      box(d, n.x * 0.5 - 0.3, n.y * 0.5 - 0.2, n.z * 0.5 - 0.3, n.x * 1.7 + 0.3, n.y * 1.7 + 0.4, n.z * 1.7 + 0.3);
      go(d, tmp, 10);
    },
    shatter(at, c) {
      const s = shards(), g = glow(), f = flare(), r = halo(), m = Math.max(c.r, c.g, c.b, 0.01), R = Math.pow(c.r / m, 0.45), G = Math.pow(c.g / m, 0.45), B = Math.pow(c.b / m, 0.45);
      s.color1.set(R * 1.7, G * 1.7, B * 1.7, 1); s.color2.set(0.4 + R * 0.8, 0.4 + G * 0.8, 0.4 + B * 0.8, 1); s.colorDead.set(R * 0.5, G * 0.5, B * 0.5, 0);
      g.color1.set(R * 1.5, G * 1.5, B * 1.5, 1); g.color2.copyFrom(g.color1); g.colorDead.set(R, G, B, 0);
      f.color1.set(R * 1.8, G * 1.8, B * 1.8, 1); f.color2.set(1.4, 1.4, 1.4, 1); f.colorDead.set(R, G, B, 0);
      r.color1.set(R * 1.3, G * 1.3, B * 1.3, 0.7); r.color2.copyFrom(r.color1); r.colorDead.set(R, G, B, 0);
      go(s, at, 62 * many()); go(g, at, 2); go(f, at, 16 * many()); go(r, at, 2);
      lightFlash(at, c.r / m, c.g / m, c.b / m, 90, 0.5, 14);
    },
    goldBurst(at) { goldAt.copyFrom(at); goldT = 0; stage = 0; lightFlash(at, 1, 0.68, 0.28, 300, 5, 45); },
    pickup(at) {
      const f = flare(), g = glow(), r = halo();
      f.color1.set(1.9, 1.4, 0.7, 1); f.color2.set(1.6, 0.95, 0.3, 1); f.colorDead.set(1, 0.4, 0, 0);
      g.color1.set(1.3, 0.9, 0.42, 0.9); g.color2.copyFrom(g.color1); g.colorDead.set(1, 0.4, 0, 0);
      r.color1.set(1.4, 0.95, 0.4, 0.7); r.color2.copyFrom(r.color1); r.colorDead.set(1, 0.4, 0, 0);
      go(f, at, 30 * many()); go(g, at, 2); go(r, at, 2);
      lightFlash(at, 1, 0.72, 0.35, 70, 0.9, 12);
    },
    setAmbient(z) { want = z; },
    update(dt) {
      stepLights(dt);
      time += dt;
      // simulation follows game time: slow motion and pause (dt = 0) work for the particles too
      const sp = dt / Math.max(0.01, scene.getAnimationRatio());
      for (const s of systems) s.updateSpeed = sp;
      if (goldT >= 0) {
        goldT += dt;
        if (stage === 0) {
          stage = 1;
          box(fountain, -0.5, 0.75, -0.5, 0.5, 1.15, 0.5);
          go(core, goldAt, 3); go(rays, goldAt, 5); go(wave, goldAt, 1); go(glitter, goldAt, 240 * many()); go(fountain, goldAt, 260);
        } else if (stage < 14 && goldT > stage * 0.16) {
          if (stage === 3) go(wave, goldAt, 1);
          stage++;
          go(fountain, goldAt, 26 * many()); go(glitter, goldAt, 14 * many());
          if (stage % 4 === 0) { go(core, goldAt, 1); go(rays, goldAt, 1); }
        } else if (stage >= 14) goldT = -1;
      }
      if (want !== zone) { fade -= dt * 1.5; if (fade <= 0) { zone = want; loadZone(); cloud.setEnabled(zone !== 0); fade = 0; } }
      else if (fade < 1) fade = Math.min(1, fade + dt * 0.8);
      am.setFloat('time', time);
      am.setFloat('fade', Math.max(0, fade));
    },
    setQuality(q: Quality) { quality = q; loadZone(); },
  };
}
