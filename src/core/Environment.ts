import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { SphericalHarmonics, SphericalPolynomial } from '@babylonjs/core/Maths/sphericalPolynomial';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Ctx, EnvironmentRig, Quality, ZoneId } from './contracts';
import { TIERS } from './Tiers';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { shadowsFragmentFunctions } from '@babylonjs/core/Shaders/ShadersInclude/shadowsFragmentFunctions';
import { createSkyNoise } from '../assets/ProceduralTextures';

// Chromium 161 on a native GL/GLES backend rejects Babylon's PCSS helpers: their vec3[64] parameter is counted against the
// sampler limit and every shadow-receiving material fails to compile. PCSS is unused here (PCF only), so the helpers are cut.
{
  const src = shadowsFragmentFunctions.shader;
  const a = src.indexOf('#define inline\nfloat computeShadowWithCSMPCSS(');
  const b = src.lastIndexOf('#endif\n#endif');
  if (a > 0 && b > a) ShaderStore.IncludesShadersStore.shadowsFragmentFunctions = src.slice(0, a) + src.slice(b);
}

/** Unit directions the sunlight travels in each zone (use these for god rays and mirror beams). */
export const SUN_DIR: Readonly<Record<ZoneId, Vector3>> = {
  1: new Vector3(0.6556, -0.3746, 0.6556),
  2: new Vector3(0.2, -0.96, 0.196).normalize(),
  3: new Vector3(0.07, -0.995, 0.07).normalize(),
  4: new Vector3(-0.33, -0.17, -0.93).normalize(), // sun ahead of a player walking north
  5: new Vector3(0.1, -0.97, 0.22).normalize(), // noon: the only hour when light finds its way down the canyon
  6: new Vector3(0.12, -0.985, 0.12).normalize(), // shafts bored through the pyramid
  7: new Vector3(-0.52, -0.62, 0.59).normalize(), // desert afternoon, the sun behind her right shoulder
  8: new Vector3(0.16, -0.97, 0.18).normalize(), // the only shaft of the tomb
};

type RGB = [number, number, number];
/** All colours linear HDR. */
interface Preset {
  dir: RGB;
  sun: RGB; sunPower: number;
  zenith: RGB; horizon: RGB; ground: RGB;
  halo: RGB; disc: number;
  cloudLit: RGB; cloudDark: RGB; cover: number;
  mountains: number; sea: number;
  hemiSky: RGB; hemiGround: RGB; hemi: number;
  fog: RGB; fogDensity: number;
  ibl: number;
  exposure: number; contrast: number;
}

const v3 = (v: Vector3): RGB => [v.x, v.y, v.z];
const PRESETS: Record<ZoneId, Preset> = {
  1: {
    dir: v3(SUN_DIR[1]), sun: [1, 0.68, 0.38], sunPower: 11,
    zenith: [0.17, 0.32, 0.58], horizon: [1.15, 0.8, 0.5], ground: [0.32, 0.25, 0.19],
    halo: [1.5, 0.82, 0.34], disc: 40, cloudLit: [1.55, 1.12, 0.78], cloudDark: [0.36, 0.34, 0.42], cover: 0.5,
    mountains: 1, sea: 0,
    hemiSky: [0.55, 0.68, 0.95], hemiGround: [0.5, 0.36, 0.22], hemi: 0.42,
    fog: [0.72, 0.52, 0.36], fogDensity: 0.0021, ibl: 0.9, exposure: 1.05, contrast: 1.06,
  },
  2: {
    dir: v3(SUN_DIR[2]), sun: [0.74, 0.88, 1], sunPower: 16,
    zenith: [0.3, 0.45, 0.62], horizon: [0.4, 0.5, 0.58], ground: [0.11, 0.13, 0.13],
    halo: [0.9, 1, 1.1], disc: 30, cloudLit: [1.2, 1.3, 1.4], cloudDark: [0.5, 0.6, 0.7], cover: 0.55,
    mountains: 0, sea: 0,
    hemiSky: [0.36, 0.6, 0.74], hemiGround: [0.3, 0.36, 0.36], hemi: 0.5,
    fog: [0.026, 0.056, 0.07], fogDensity: 0.0095, ibl: 1.5, exposure: 1.5, contrast: 1.06,
  },
  3: {
    dir: v3(SUN_DIR[3]), sun: [1, 0.86, 0.62], sunPower: 11,
    zenith: [0.3, 0.52, 0.95], horizon: [1.0, 0.86, 0.66], ground: [0.3, 0.24, 0.16],
    halo: [1.3, 1.0, 0.65], disc: 40, cloudLit: [1.5, 1.35, 1.1], cloudDark: [0.5, 0.5, 0.55], cover: 0.45,
    mountains: 0, sea: 0,
    hemiSky: [1, 0.84, 0.62], hemiGround: [0.62, 0.42, 0.22], hemi: 0.4,
    fog: [0.17, 0.125, 0.075], fogDensity: 0.0032, ibl: 0.9, exposure: 1.02, contrast: 1.06,
  },
  4: {
    dir: v3(SUN_DIR[4]), sun: [1, 0.46, 0.17], sunPower: 12,
    zenith: [0.13, 0.16, 0.4], horizon: [1.45, 0.52, 0.17], ground: [0.55, 0.24, 0.17],
    halo: [2.0, 0.72, 0.18], disc: 55, cloudLit: [1.9, 0.82, 0.36], cloudDark: [0.27, 0.16, 0.26], cover: 0.54,
    mountains: 0, sea: 1,
    hemiSky: [0.66, 0.55, 0.64], hemiGround: [0.75, 0.4, 0.22], hemi: 0.46,
    fog: [0.8, 0.34, 0.16], fogDensity: 0.0019, ibl: 0.85, exposure: 1.0, contrast: 1.08,
  },
  5: {
    dir: v3(SUN_DIR[5]), sun: [0.92, 0.96, 0.74], sunPower: 9,
    zenith: [0.3, 0.44, 0.5], horizon: [0.1, 0.15, 0.13], ground: [0.03, 0.05, 0.035],
    halo: [0.5, 0.6, 0.45], disc: 20, cloudLit: [0.8, 0.88, 0.82], cloudDark: [0.36, 0.44, 0.44], cover: 0.5,
    mountains: 0, sea: 0,
    hemiSky: [0.4, 0.62, 0.6], hemiGround: [0.12, 0.16, 0.1], hemi: 0.36,
    fog: [0.055, 0.1, 0.086], fogDensity: 0.0125, ibl: 0.74, exposure: 1.12, contrast: 1.1,
  },
  6: {
    dir: v3(SUN_DIR[6]), sun: [1, 0.9, 0.62], sunPower: 12,
    zenith: [0.3, 0.4, 0.42], horizon: [0.16, 0.14, 0.1], ground: [0.05, 0.045, 0.035],
    halo: [0.8, 0.7, 0.45], disc: 24, cloudLit: [1, 0.95, 0.8], cloudDark: [0.4, 0.4, 0.38], cover: 0.5,
    mountains: 0, sea: 0,
    hemiSky: [0.52, 0.62, 0.5], hemiGround: [0.34, 0.24, 0.14], hemi: 0.42,
    fog: [0.07, 0.062, 0.042], fogDensity: 0.0085, ibl: 0.95, exposure: 1.22, contrast: 1.08,
  },
  7: {
    dir: v3(SUN_DIR[7]), sun: [1, 0.83, 0.6], sunPower: 12.5,
    zenith: [0.14, 0.33, 0.68], horizon: [1.1, 0.88, 0.64], ground: [0.56, 0.4, 0.24],
    halo: [1.3, 0.95, 0.55], disc: 44, cloudLit: [1.5, 1.32, 1.08], cloudDark: [0.6, 0.54, 0.52], cover: 0.3,
    mountains: 0, sea: 0,
    hemiSky: [0.55, 0.7, 0.95], hemiGround: [0.72, 0.5, 0.28], hemi: 0.42,
    fog: [0.86, 0.64, 0.42], fogDensity: 0.0026, ibl: 0.85, exposure: 0.98, contrast: 1.07,
  },
  8: {
    dir: v3(SUN_DIR[8]), sun: [1, 0.86, 0.6], sunPower: 12,
    zenith: [0.2, 0.3, 0.5], horizon: [0.2, 0.15, 0.09], ground: [0.06, 0.045, 0.025],
    halo: [0.9, 0.7, 0.4], disc: 24, cloudLit: [1, 0.9, 0.7], cloudDark: [0.4, 0.36, 0.3], cover: 0.5,
    mountains: 0, sea: 0,
    hemiSky: [0.62, 0.55, 0.5], hemiGround: [0.42, 0.28, 0.14], hemi: 0.42,
    fog: [0.085, 0.06, 0.032], fogDensity: 0.0075, ibl: 0.95, exposure: 1.2, contrast: 1.1,
  },
};

// flat numeric layout: blending a zone is one lerp loop
const KEYS = Object.keys(PRESETS[1]) as (keyof Preset)[];
const OFF = {} as Record<keyof Preset, number>;
let LEN = 0;
for (const k of KEYS) { OFF[k] = LEN; LEN += typeof PRESETS[1][k] === 'number' ? 1 : 3; }
const flatten = (p: Preset): Float32Array => new Float32Array(KEYS.flatMap((k) => p[k] as number | RGB));

// ───────────── exposure grading shared with RenderPipeline ─────────────
export interface Grade { zoneExposure: number; zoneContrast: number; user: number; glory: number }
const grades = new WeakMap<Scene, Grade>();
/** Environment writes the zone part, RenderPipeline the user part; both call applyGrade, so neither overwrites the other. */
export function gradeOf(scene: Scene): Grade {
  let g = grades.get(scene);
  if (!g) { g = { zoneExposure: 1, zoneContrast: 1.12, user: 1, glory: 0 }; grades.set(scene, g); }
  return g;
}
export function applyGrade(scene: Scene): void {
  const g = gradeOf(scene);
  const c = scene.imageProcessingConfiguration;
  c.exposure = g.zoneExposure * g.user * (1 + g.glory * 0.45);
  c.contrast = g.zoneContrast;
}

// ───────────── sky shader ─────────────
const SKY_COMMON = `
precision highp float;
uniform sampler2D noiseTex;
uniform vec3 toSun, zenith, horizon, ground, halo, cloudLit, cloudDark;
uniform vec4 skyP; // cover, mountains, sea, disc
uniform float time;
vec3 airColor(vec3 d) {
  float h = max(d.y, 0.);
  float mu = max(dot(d, toSun), 0.);
  float g = pow(1. - h, 5.);
  float away = .5 + .5 * dot(normalize(d.xz + 1e-4), normalize(toSun.xz + 1e-4));
  vec3 hz = mix(horizon * vec3(.62, .72, .95), horizon, .2 + .8 * away * away);
  vec3 c = mix(zenith, hz, g);
  c += halo * (.16 * pow(mu, 5.) * (.35 + .65 * g) + .4 * pow(mu, 40.) + .9 * pow(mu, 380.));
  return c;
}
`;
Effect.ShadersStore.relicSkyVertexShader = `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
uniform vec3 camPos;
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = viewProjection * vec4(position + camPos, 1.);
  gl_Position.z = gl_Position.w * .999999; // behind everything
}`;
Effect.ShadersStore.relicSkyFragmentShader = `${SKY_COMMON}
uniform vec3 camPos;
varying vec3 vDir;
vec4 nz(vec2 p) { return texture2D(noiseTex, p); }

float cloudField(vec2 p, float cover) {
  float a = nz(p * .11 + time * vec2(.0011, .0007)).r;
  float b = nz(p * .37 + a * .12 + time * vec2(.002, .0012)).g;
  float c = nz(p * 1.3 - time * .004).g;
  return a * .6 + b * .3 + c * .13 - (1.02 - cover);
}
vec3 clouds(vec3 d, vec3 sky) {
  float h = max(d.y, 0.);
  vec2 p = d.xz / (h + .11);
  float n = cloudField(p, skyP.x);
  float n2 = cloudField(p + toSun.xz / (abs(toSun.y) + .6) * .32, skyP.x);
  float dens = smoothstep(-.03, .24, n);
  float mu = max(dot(d, toSun), 0.);
  float lit = clamp(.55 + (n - n2) * 3.4 - n * .9, 0., 1.);
  vec3 c = mix(cloudDark, cloudLit, lit);
  c += halo * pow(mu, 8.) * (1. - dens) * 1.3; // silver lining
  // thin cirrus far above
  float ci = nz(vec2(p.x * .05 + p.y * .021, p.y * .16) + time * .0004).r;
  sky = mix(sky, cloudLit * .85, smoothstep(.5, .78, ci) * .35 * smoothstep(.03, .3, h));
  float fade = smoothstep(.0, .16, h);
  return mix(sky, mix(sky, c, .35 + .65 * fade), dens * smoothstep(.005, .06, h) * .94);
}
// three ridge lines with aerial perspective; k must stay an integer so the azimuth wraps
float ridge(float a, float k, float row) {
  float r = textureLod(noiseTex, vec2(a * k, row), 0.).r;
  float s = textureLod(noiseTex, vec2(a * k * 2., row + .37), 1.).r;
  float t = textureLod(noiseTex, vec2(a * k * 5., row + .61), 0.).g;
  return max(r - .32, 0.) * 1.25 + s * .2 + t * .06;
}
vec3 mountainLayers(vec3 d, vec3 col) {
  float a = atan(d.x, d.z) * .15915494 + .5;
  float e = d.y / max(length(d.xz), 1e-3);
  float edge = max(fwidth(e), 1e-4);
  float sunA = atan(toSun.x, toSun.z) * .15915494 + .5;
  float side = sin((a - sunA) * 6.2831853);
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    float top = (ridge(a, 2. + f, .13 + f * .29) - .16) * (.36 - f * .075) + .015 - f * .012;
    float cover = smoothstep(-edge, edge, top - e);
    if (cover > 0.) {
      float da = .0022;
      float slope = (ridge(a + da, 2. + f, .13 + f * .29) - ridge(a - da, 2. + f, .13 + f * .29)) / (2. * da) * .055;
      float depth = clamp((top - e) * 7., 0., 1.);
      vec2 rq = vec2(a * (16. + f * 8.), e * 5. + slope * .15);
      float rock = textureLod(noiseTex, rq, 2.).r * .8 + textureLod(noiseTex, rq * 2.3, 2.).g * .2;
      float face = clamp(.42 + slope * side * 1.2 + (rock - .5) * 1.7, 0., 1.);
      vec3 rk = mix(vec3(.055, .06, .085), vec3(.42, .26, .15), face);
      float hz = mix(.74, .34, f * .5) + depth * .24;
      vec3 air = airColor(normalize(vec3(d.x, .02, d.z)));
      col = mix(col, mix(rk, air * .82, clamp(hz, 0., .96)), cover * skyP.y);
    }
  }
  return col;
}
// broad swell carries the relief, puffs only shade it
float swell(vec2 p) { return textureLod(noiseTex, p * .0007 + time * vec2(.0004, .0003), 2.5).r; }
float puffs(vec2 p) {
  vec2 w = time * vec2(.0011, .0007);
  return nz(p * .0026 + w).r * .55 + nz(p * .0071 - w).r * .3 + nz(p * .019 + w * 2.).g * .15;
}
vec3 cloudSea(vec3 d, vec3 col) {
  // cumulus banks standing on the horizon
  float a = atan(d.x, d.z) * .15915494 + .5;
  float e = d.y / max(length(d.xz), 1e-3);
  vec3 air = airColor(normalize(vec3(d.x, .015, d.z)));
  for (int i = 0; i < 2; i++) {
    float f = float(i);
    float k = 3. + f * 2.;
    vec2 q = vec2(a * k + time * .0002, .21 + f * .4);
    float puff = textureLod(noiseTex, vec2(a * k * 4., e * 4. + f), 1.).g * .06 + textureLod(noiseTex, vec2(a * k * 9., e * 9.), 1.).g * .018;
    float top = max(textureLod(noiseTex, q, 2.).r - .4, 0.) * (.6 - f * .22) + puff - .05;
    float cov = smoothstep(-.008, .02, top - e);
    float rim = smoothstep(.07, .0, top - e);
    float shade = textureLod(noiseTex, vec2(a * k * 4., e * 7. + .3), 0.).r;
    vec3 c = mix(cloudDark * 1.25, cloudLit, clamp(rim * .75 + (shade - .42) * 1.7, 0., 1.));
    col = mix(col, mix(c, air, .55 - f * .22), cov * step(-.03, e));
  }
  float down = -d.y;
  if (down > .0008) {
    float t = (camPos.y + 45.) / down;
    vec2 p = camPos.xz + d.xz * t;
    t = max(camPos.y + 45. - (swell(p) - .5) * 60. * exp(-t * .006), 8.) / down;
    p = camPos.xz + d.xz * t;
    vec2 sd = normalize(toSun.xz);
    float h = swell(p) * .5 + puffs(p) * .5;
    float s = swell(p + sd * 60.) * .5 + puffs(p + sd * 22.) * .5;
    float lit = smoothstep(.0, 1., .56 + ((h - s) * 2.6 + (h - .5) * 2.2) * (.35 + .65 * exp(-t * .0016)));
    float mu = max(dot(normalize(d.xz), normalize(toSun.xz)), 0.);
    vec3 c = mix(cloudDark, cloudLit * (.68 + .5 * pow(mu, 3.)), lit);
    c += halo * pow(mu, 14.) * smoothstep(.45, .8, h) * .5;
    float far = 1. - exp(-t * .0011);
    col = mix(col, mix(c, air, far * .92), smoothstep(.0008, .012, down));
  }
  return col;
}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = airColor(d);
  float mu = max(dot(d, toSun), 0.);
  col += halo * skyP.w * smoothstep(.99962, .99985, mu);
  col = clouds(d, col);
  if (skyP.y > .003) col = mountainLayers(d, col);
  vec3 low = mix(ground, airColor(normalize(vec3(d.x, .01, d.z))) * .8, exp(d.y * 9.));
  if (skyP.z < .999) col = mix(col, low, smoothstep(.0, -.03, d.y) * (1. - skyP.z));
  if (skyP.z > .003) col = mix(col, cloudSea(d, col), skyP.z);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(max(col, 0.) * (1. + (grain - .5) * .012), 1.); // breaks 8-bit banding
}`;

Effect.ShadersStore.relicPeakVertexShader = `
precision highp float;
attribute vec3 position, normal;
uniform mat4 world, viewProjection;
varying vec3 vP, vN;
void main() { vec4 w = world * vec4(position, 1.); vP = w.xyz; vN = normal; gl_Position = viewProjection * w; }`;
Effect.ShadersStore.relicPeakFragmentShader = `${SKY_COMMON}
uniform vec3 camPos;
varying vec3 vP, vN;
void main() {
  vec3 n = normalize(vN);
  vec3 q = vP * .035;
  float a = texture2D(noiseTex, vec2(q.x + q.z, q.y * 2.4)).r;
  float b = texture2D(noiseTex, vec2(q.x - q.z, q.y * .6) * 4.).a;
  float strata = texture2D(noiseTex, vec2(.3 + (q.x + q.z) * .1, q.y * 3. + a * .3)).g;
  vec3 rock = mix(vec3(.10, .066, .058), vec3(.33, .19, .125), clamp(a * .6 + strata * .9 - .3, 0., 1.)) * (.55 + b * .75);
  float up = smoothstep(.35, .8, n.y);
  rock = mix(rock, vec3(.085, .095, .03), up * .75);
  float nl = clamp(dot(n + (a - .5) * .7, toSun), 0., 1.);
  vec3 col = rock * (cloudLit * 2.6 * nl + zenith * 1.1 * (.6 + .4 * n.y) + horizon * .22);
  vec3 v = vP - camPos;
  float dist = length(v);
  float rim = pow(1. - abs(dot(n, v / dist)), 3.) * max(dot(v / dist, toSun), 0.);
  col += halo * rim * .5;
  vec3 air = airColor(normalize(vec3(v.x, max(v.y, .02 * dist), v.z)));
  col = mix(air * .9, col, exp(-dist * .0021));
  float mist = smoothstep(-6., -46., vP.y + (texture2D(noiseTex, vP.xz * .009 + time * .002).r - .5) * 18.);
  gl_FragColor = vec4(mix(col, mix(cloudDark, cloudLit, .6), mist * .5), (1. - mist) * skyP.z); // dissolves into the cloud sea
}`;

// ───────────── image based lighting, computed on the CPU ─────────────
const CUBE = 64;
const MIPS = 7;
/** float offset of every mip inside the packed rgb array (6 faces each) */
const MIP_OFF: number[] = [];
let CUBE_LEN = 0;
for (let l = 0; l < MIPS; l++) { MIP_OFF.push(CUBE_LEN); CUBE_LEN += 6 * (CUBE >> l) ** 2 * 3; }

/** GL cube face layout: direction through texel centre. */
function faceDir(face: number, x: number, y: number, size: number, out: Float32Array): void {
  const s = ((x + 0.5) / size) * 2 - 1, t = ((y + 0.5) / size) * 2 - 1;
  let a = 0, b = 0, c = 0;
  if (face === 0) { a = 1; b = -t; c = -s; } else if (face === 1) { a = -1; b = -t; c = s; }
  else if (face === 2) { a = s; b = 1; c = t; } else if (face === 3) { a = s; b = -1; c = -t; }
  else if (face === 4) { a = s; b = -t; c = 1; } else { a = -s; b = -t; c = -1; }
  const l = 1 / Math.sqrt(a * a + b * b + c * c);
  out[0] = a * l; out[1] = b * l; out[2] = c * l;
}
function texelOf(x: number, y: number, z: number, size: number): number {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  let f: number, s: number, t: number, m: number;
  if (ax >= ay && ax >= az) { m = ax; f = x > 0 ? 0 : 1; s = x > 0 ? -z : z; t = -y; }
  else if (ay >= az) { m = ay; f = y > 0 ? 2 : 3; s = x; t = y > 0 ? z : -z; }
  else { m = az; f = z > 0 ? 4 : 5; s = z > 0 ? x : -x; t = -y; }
  const i = Math.min(size - 1, ((s / m + 1) * 0.5 * size) | 0), j = Math.min(size - 1, ((t / m + 1) * 0.5 * size) | 0);
  return (f * size * size + j * size + i) * 3;
}

const sm = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const wob = (x: number, y: number, z: number): number => Math.sin(x * 5.1 + z * 2.3) * Math.sin(y * 4.7 + x * 1.9) * Math.sin(z * 5.9 - y * 2.1);

/** What a surface in the middle of the zone would see around it. */
function radiance(zone: ZoneId, p: Preset, x: number, y: number, z: number, o: Float32Array): void {
  const mu = Math.max(0, -(x * p.dir[0] + y * p.dir[1] + z * p.dir[2]));
  const n = wob(x, y, z);
  if (zone === 2) {
    // rock hall with openings above, a paler wet floor and a hint of torch light
    const hole = Math.max(sm(0.975, 0.99, mu), sm(0.965, 0.985, x * -0.42 + y * 0.86 + z * 0.3), sm(0.97, 0.99, x * 0.5 + y * 0.74 - z * 0.45) * 0.7);
    const glow = sm(0.55, 1, mu) * 0.16;
    const torch = sm(0.93, 0.99, x * 0.92 + y * 0.08 + z * 0.38) + sm(0.93, 0.99, x * -0.75 + y * 0.05 - z * 0.65);
    const w = 0.055 + 0.035 * n + 0.05 * Math.max(0, y) + 0.03 * Math.max(0, -y);
    const fire = 0.075 * sm(-0.6, 0.9, x * 0.6 + z * 0.3) + 0.05;
    o[0] = w * 0.72 + fire * 1.3 + glow * 0.6 + hole * 5.5 + torch * 1.5;
    o[1] = w * 0.95 + fire * 0.6 + glow * 0.9 + hole * 7 + torch * 0.62;
    o[2] = w * 1.15 + fire * 0.2 + glow + hole * 8 + torch * 0.16;
    return;
  }
  if (zone === 3) {
    // round sandstone hall: bright oculus, warm floor bounce, dark coffers, gold frieze
    const oc = sm(0.955, 0.972, y);
    const wall = 0.3 + 0.12 * n + 0.32 * sm(0.1, -0.6, y);
    const coffer = y > 0.3 ? 0.62 + 0.38 * sm(-0.2, 0.3, Math.sin(Math.atan2(x, z) * 12) * Math.sin(y * 16)) : 1;
    const pil = Math.abs(y) < 0.3 ? 0.62 + 0.38 * sm(-0.1, 0.3, Math.sin(Math.atan2(x, z) * 10)) : 1;
    const frieze = sm(0.05, 0, Math.abs(y - 0.33)) * 0.55;
    const door = sm(0.93, 0.95, z) * sm(0.24, 0.2, Math.abs(y)) * 0.6;
    const w = wall * coffer * pil;
    o[0] = w * 1.02 + frieze * 1.2 + door * 1.2 + oc * 9;
    o[1] = w * 0.72 + frieze * 0.8 + door * 0.7 + oc * 8.4;
    o[2] = w * 0.42 + frieze * 0.3 + door * 0.35 + oc * 7.4;
    return;
  }
  if (zone === 5) {
    // bottom of a canyon: wet green-black rock all round, a pale crack along z overhead
    const crack = sm(0.42, 0.2, Math.abs(x) / Math.max(y, 0.01) + 0.12 * n) * sm(0.55, 0.85, y), wall = (0.35 + 0.35 * n) * sm(-0.5, 0.8, y) + 0.12;
    for (let i = 0; i < 3; i++) o[i] = [0.17, 0.23, 0.19][i] * wall + crack * [1.5, 1.9, 1.8][i];
    return;
  }
  if (zone === 6 || zone === 8) {
    // closed chambers: stone lit by fires at eye level, one bright shaft overhead, gold among the walls of the tomb
    const wall = 0.2 + 0.09 * n + 0.13 * sm(0.2, -0.7, y), shaft = sm(0.965, 0.985, mu) * 6, fire = 0.32 * sm(0.45, 0, Math.abs(y + 0.05)) * (0.5 + 0.5 * Math.sin(Math.atan2(x, z) * 4 + 0.6));
    const gold = zone === 8 ? 0.22 * sm(0.3, 0.5, n) : 0, tint = zone === 8 ? [1, 0.74, 0.44] : [0.86, 0.86, 0.62];
    for (let i = 0; i < 3; i++) o[i] = tint[i] * wall + [1.3, 0.62, 0.2][i] * fire + [1.2, 0.75, 0.25][i] * gold + [1, 0.92, 0.7][i] * shaft;
    return;
  }
  const h = Math.max(y, 0);
  const g = (1 - h) ** 5;
  const hl = Math.hypot(x, z) + 1e-5, sl = Math.hypot(p.dir[0], p.dir[2]) + 1e-5;
  const away = 0.5 - 0.5 * ((x * p.dir[0] + z * p.dir[2]) / (hl * sl));
  const wz = 0.2 + 0.8 * away * away;
  const halo = 0.16 * mu ** 5 * (0.35 + 0.65 * g) + 0.4 * mu ** 40 + 1.6 * mu ** 180; // the sun itself is the directional light
  const cl = sm(0.1, 0.5, n + p.cover * 0.5) * sm(0.02, 0.25, h) * 0.7;
  const cool = [0.62, 0.72, 0.95];
  for (let i = 0; i < 3; i++) {
    const hz = p.horizon[i] * (cool[i] + (1 - cool[i]) * wz);
    let c = p.zenith[i] + (hz - p.zenith[i]) * g + p.halo[i] * halo;
    c += (p.cloudDark[i] + (p.cloudLit[i] - p.cloudDark[i]) * (0.4 + 0.5 * away) - c) * cl;
    if (y < 0.12 && zone === 1) {
      // courtyard walls: sunlit on the side facing the sun, shaded with sky fill on the other
      const wall = sm(0.12 + n * 0.05, 0.06 + n * 0.05, y);
      const lit = 0.34 + 0.75 * (1 - away) ** 1.5;
      c += ([0.95, 0.6, 0.33][i] * lit + p.zenith[i] * 0.18 - c) * wall;
      if (y < 0) c += ([0.62, 0.44, 0.27][i] * (0.55 + 0.25 * n) - c) * sm(0, -0.25, y);
    } else if (zone === 7 && y < 0.02) {
      // sunlit sand throws a lot of warm light back up
      c += ([0.95, 0.68, 0.4][i] * (0.62 + 0.2 * n) - c) * sm(0.02, -0.12, y);
    } else if (y < 0) {
      const b = p.cloudDark[i] + (p.cloudLit[i] - p.cloudDark[i]) * (0.32 + 0.3 * n + 0.25 * away);
      c += ((0.45 * b + 0.55 * [0.85, 0.42, 0.22][i] * 0.6) - c) * sm(0, -0.2, y);
    }
    o[i] = c;
  }
}

interface Cube { px: Float32Array; sh: Float32Array }

/** GGX-prefiltered radiance chain + irradiance harmonics. ~0.1 s on a slow CPU. */
function bakeCube(zone: ZoneId): Cube {
  const p = PRESETS[zone];
  const px = new Float32Array(CUBE_LEN);
  const box: Float32Array[] = [];
  const d = new Float32Array(3), c = new Float32Array(3);
  const base = px.subarray(0, 6 * CUBE * CUBE * 3);
  for (let f = 0, q = 0; f < 6; f++) for (let y = 0; y < CUBE; y++) for (let x = 0; x < CUBE; x++, q += 3) {
    faceDir(f, x, y, CUBE, d);
    radiance(zone, p, d[0], d[1], d[2], c);
    base[q] = c[0]; base[q + 1] = c[1]; base[q + 2] = c[2];
  }
  box.push(base);
  for (let s = CUBE >> 1; s >= 4; s >>= 1) {
    const src = box[box.length - 1], S = s * 2, dst = new Float32Array(6 * s * s * 3);
    for (let f = 0, q = 0; f < 6; f++) for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) for (let i = 0; i < 3; i++, q++) {
      const a = (f * S * S + y * 2 * S + x * 2) * 3 + i;
      dst[q] = (src[a] + src[a + 3] + src[a + S * 3] + src[a + S * 3 + 3]) * 0.25;
    }
    box.push(dst);
  }
  for (let l = 1; l < MIPS; l++) {
    const size = CUBE >> l;
    const alpha = Math.min(1, 2 ** (l / 0.8) / CUBE); // inverse of Babylon's lod = log2(alpha * size) * .8
    const N = l < 3 ? 24 : 48;
    // lobe samples in tangent space (N = V = R)
    const ls = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N, phi = i * 2.399963;
      const ch2 = (1 - u) / (1 + (alpha * alpha - 1) * u), ch = Math.sqrt(ch2), sh = Math.sqrt(1 - ch2);
      const lz = 2 * ch2 - 1, r = 2 * ch * sh;
      ls[i * 4] = Math.cos(phi) * r; ls[i * 4 + 1] = Math.sin(phi) * r; ls[i * 4 + 2] = lz; ls[i * 4 + 3] = Math.max(0, lz);
    }
    const from = box[Math.min(box.length - 1, Math.max(0, l - 1))];
    const fs = CUBE >> Math.min(box.length - 1, Math.max(0, l - 1));
    for (let f = 0, q = MIP_OFF[l]; f < 6; f++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, q += 3) {
      faceDir(f, x, y, size, d);
      const nx = d[0], ny = d[1], nz = d[2];
      let tx: number, ty: number, tz: number; // any tangent
      if (Math.abs(ny) < 0.9) { const k = 1 / Math.hypot(nx, nz); tx = nz * k; ty = 0; tz = -nx * k; } else { const k = 1 / Math.hypot(ny, nz); tx = 0; ty = nz * k; tz = -ny * k; }
      const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
      let r = 0, g = 0, b = 0, w = 0;
      for (let i = 0; i < N; i++) {
        const wt = ls[i * 4 + 3];
        if (wt <= 0) continue;
        const a = ls[i * 4], e = ls[i * 4 + 1], h = ls[i * 4 + 2];
        const k = texelOf(tx * a + bx * e + nx * h, ty * a + by * e + ny * h, tz * a + bz * e + nz * h, fs);
        r += from[k] * wt; g += from[k + 1] * wt; b += from[k + 2] * wt; w += wt;
      }
      px[q] = r / w; px[q + 1] = g / w; px[q + 2] = b / w;
    }
  }
  // order-2 harmonics from the 16 px level
  const H = new SphericalHarmonics();
  const src = box[2], S = CUBE >> 2;
  const dir = new Vector3(), col = new Color3();
  let total = 0;
  for (let f = 0, q = 0; f < 6; f++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, q += 3) {
    faceDir(f, x, y, S, d);
    const s = ((x + 0.5) / S) * 2 - 1, t = ((y + 0.5) / S) * 2 - 1;
    const sa = 4 / (S * S * (1 + s * s + t * t) ** 1.5);
    dir.set(d[0], d[1], d[2]); col.set(src[q], src[q + 1], src[q + 2]);
    H.addLight(dir, col, sa);
    total += sa;
  }
  H.scaleInPlace((4 * Math.PI) / total);
  H.convertIncidentRadianceToIrradiance();
  H.convertIrradianceToLambertianRadiance();
  const sh = new Float32Array(27);
  [H.l00, H.l1_1, H.l10, H.l11, H.l2_2, H.l2_1, H.l20, H.l21, H.l22].forEach((v, i) => v.toArray(sh, i * 3));
  return { px, sh };
}

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
/** positive floats only */
function half(v: number): number {
  f32[0] = v < 65000 ? v : 65000;
  const e = (u32[0] >> 23) - 112;
  return e <= 0 ? 0 : (e << 10) | ((u32[0] >> 13) & 1023);
}

interface GLInternals {
  _gl: WebGL2RenderingContext;
  _bindTextureDirectly(target: number, tex: unknown, force?: boolean): boolean;
  _unpackFlipY(v: boolean): void;
}

class Ibl {
  readonly texture: RawCubeTexture;
  private cubes = new Map<ZoneId, Cube>();
  private from: Float32Array;
  private cur: Float32Array;
  private shFrom = new Float32Array(27);
  private shCur = new Float32Array(27);
  private to: Cube;
  private out: Uint16Array[] = [];
  private lastT = -1;
  constructor(private scene: Scene, zone: ZoneId) {
    const faces = Array.from({ length: 6 }, () => new Uint16Array(CUBE * CUBE * 4));
    this.texture = new RawCubeTexture(scene, faces, CUBE, Constants.TEXTUREFORMAT_RGBA, Constants.TEXTURETYPE_HALF_FLOAT, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    this.texture.gammaSpace = false;
    this.texture.name = 'zoneIbl';
    for (let l = 0; l < MIPS; l++) this.out.push(new Uint16Array((CUBE >> l) ** 2 * 4).fill(0x3c00));
    this.to = this.cube(zone);
    this.cur = this.to.px.slice();
    this.from = this.to.px.slice();
    this.shCur.set(this.to.sh);
    this.upload();
    scene.getEngine().onContextRestoredObservable.add(() => this.upload());
  }
  /** warm the cache ahead of a transition */
  cube(z: ZoneId): Cube {
    let c = this.cubes.get(z);
    if (!c) { c = bakeCube(z); this.cubes.set(z, c); }
    return c;
  }
  has(z: ZoneId): boolean { return this.cubes.has(z); }
  target(z: ZoneId): void {
    this.from.set(this.cur); this.shFrom.set(this.shCur);
    this.to = this.cube(z);
    this.lastT = 0;
  }
  /** uploads only when the blend moved visibly */
  blend(t: number): void {
    if (t === this.lastT || (t < 1 && Math.abs(t - this.lastT) < 0.035)) return;
    this.lastT = t;
    const { cur, from } = this, to = this.to.px;
    for (let i = 0; i < cur.length; i++) cur[i] = from[i] + (to[i] - from[i]) * t;
    for (let i = 0; i < 27; i++) this.shCur[i] = this.shFrom[i] + (this.to.sh[i] - this.shFrom[i]) * t;
    this.upload();
  }
  private upload(): void {
    const e = this.scene.getEngine() as unknown as GLInternals;
    const gl = e._gl;
    const it = this.texture.getInternalTexture();
    if (!it) return;
    e._bindTextureDirectly(gl.TEXTURE_CUBE_MAP, it, true);
    e._unpackFlipY(false);
    for (let l = 0; l < MIPS; l++) {
      const s = CUBE >> l, o = this.out[l];
      let q = MIP_OFF[l];
      for (let f = 0; f < 6; f++) {
        for (let i = 0; i < o.length; i += 4, q += 3) { o[i] = half(this.cur[q]); o[i + 1] = half(this.cur[q + 1]); o[i + 2] = half(this.cur[q + 2]); }
        gl.texSubImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, l, 0, 0, s, s, gl.RGBA, gl.HALF_FLOAT, o);
      }
    }
    e._bindTextureDirectly(gl.TEXTURE_CUBE_MAP, null);
    const H = new SphericalHarmonics();
    [H.l00, H.l1_1, H.l10, H.l11, H.l2_2, H.l2_1, H.l20, H.l21, H.l22].forEach((v, i) => v.fromArray(this.shCur, i * 3));
    this.texture.sphericalPolynomial = SphericalPolynomial.FromHarmonics(H);
  }
}

// ───────────── distant rock pillars above the clouds (zone 4) ─────────────
function buildPeaks(scene: Scene): Mesh {
  let a = 77;
  const rnd = (): number => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pos: number[] = [], idx: number[] = [];
  const RINGS = 26, SEG = 22, COUNT = 17;
  for (let i = 0; i < COUNT; i++) {
    const ang = (i / COUNT) * Math.PI * 2 + rnd() * 0.3;
    const dist = 95 + rnd() * rnd() * 330;
    const cx = Math.sin(ang) * dist, cz = 284 + Math.cos(ang) * (dist + 40);
    const top = -8 + rnd() * 34 + dist * 0.06, bottom = -62;
    const r = 7 + rnd() * 9 + dist * 0.045;
    const s1 = rnd() * 9, s2 = rnd() * 9, lean = (rnd() - 0.5) * 0.2;
    const start = pos.length / 3;
    for (let y = 0; y <= RINGS; y++) {
      const f = y / RINGS;
      const h = f < 0.9 ? f / 0.9 : 1 + (f - 0.9) * 0.35;
      const cap = f > 0.9 ? Math.cos(((f - 0.9) / 0.1) * Math.PI * 0.5) : 1;
      const step = 0.9 + 0.08 * Math.sin(f * 21 + s1) + 0.07 * Math.sin(f * 47 + s2);
      for (let k = 0; k <= SEG; k++) {
        const t = (k / SEG) * Math.PI * 2;
        const lump = 1 + 0.2 * Math.sin(t * 2 + s1 + f * 1.4) + 0.13 * Math.sin(t * 3 + s2) + 0.08 * Math.sin(t * 7 + s1 * 3 + f * 5) + 0.05 * Math.sin(t * 11 + f * 13);
        const rr = r * (1.95 - 1.4 * f + 0.08 * Math.sin(f * 9 + s2)) * step * lump * cap;
        const yy = bottom + (top - bottom) * h + (f > 0.88 ? (Math.sin(t * 2 + s2) * 0.09 + Math.sin(t * 5 + s1) * 0.07 + Math.sin(t * 9 + s2) * 0.05) * r * cap : 0);
        pos.push(cx + Math.cos(t) * rr + lean * (yy - bottom), yy, cz + Math.sin(t) * rr);
      }
    }
    for (let y = 0; y < RINGS; y++) for (let k = 0; k < SEG; k++) {
      const q = start + y * (SEG + 1) + k, u = q + SEG + 1;
      idx.push(q, q + 1, u, q + 1, u + 1, u);
    }
  }
  const nor: number[] = [];
  VertexData.ComputeNormals(pos, idx, nor);
  const vd = new VertexData();
  vd.positions = pos; vd.indices = idx; vd.normals = nor;
  const m = new Mesh('peaks', scene);
  vd.applyToMesh(m);
  return m;
}

const FWD = new Vector3(0, 0, 1);
const SKY_UNIFORMS = ['toSun', 'zenith', 'horizon', 'ground', 'halo', 'cloudLit', 'cloudDark', 'skyP', 'time', 'camPos', 'viewProjection'];

export function createEnvironment(ctx: Ctx): EnvironmentRig {
  const { scene, headless } = ctx;
  const sun = new DirectionalLight('sun', SUN_DIR[1].clone(), scene);
  const hemi = new HemisphericLight('hemi', Vector3.Up(), scene);
  sun.renderPriority = 2; hemi.renderPriority = 1; // cheap materials take only the first two lights
  hemi.specular = Color3.Black();
  const SUN_GAIN = ctx.plain ? 1 / Math.PI : 1;
  sun.metadata = { gain: SUN_GAIN };
  sun.position.set(0, 60, 0);
  sun.autoUpdateExtends = false;

  const flat = Object.fromEntries(Object.entries(PRESETS).map(([z, p]) => [z, flatten(p)])) as unknown as Record<ZoneId, Float32Array>;
  const cur = flat[1].slice(), from = flat[1].slice();
  let zone: ZoneId = 1, t = 1, dur = 0, time = 0;
  const grade = gradeOf(scene);

  scene.fogMode = 1; // Scene.FOGMODE_EXP
  scene.ambientColor = Color3.Black();
  scene.clearColor.set(0, 0, 0, 1);

  let ibl: Ibl | null = null;
  let sky: ShaderMaterial | null = null;
  let peakMat: ShaderMaterial | null = null;
  let peaks: Mesh | null = null;
  let csm: CascadedShadowGenerator | null = null, single: ShadowGenerator | null = null;
  const casters: AbstractMesh[] = [];
  const visible: AbstractMesh[] = [];

  const vec: Record<string, Vector3> = {};
  for (const k of ['zenith', 'horizon', 'ground', 'halo', 'cloudLit', 'cloudDark']) vec[k] = new Vector3();
  const toSun = new Vector3(), skyP = new Vector4();

  if (!headless) {
    ibl = new Ibl(scene, 1);
    scene.environmentTexture = ibl.texture;
    const noise = createSkyNoise(scene);
    // alpha-blended queue: drawn after all opaque geometry, so covered sky pixels cost nothing
    sky = new ShaderMaterial('sky', scene, 'relicSky', { attributes: ['position'], uniforms: SKY_UNIFORMS, samplers: ['noiseTex'], needAlphaBlending: true });
    sky.backFaceCulling = false;
    sky.disableDepthWrite = true;
    peakMat = new ShaderMaterial('peaks', scene, 'relicPeak', { attributes: ['position', 'normal'], uniforms: [...SKY_UNIFORMS, 'world'], samplers: ['noiseTex'], needAlphaBlending: true });
    peakMat.forceDepthWrite = true;
    for (const m of [sky, peakMat]) {
      m.setTexture('noiseTex', noise);
      for (const k in vec) m.setVector3(k, vec[k]);
      m.setVector3('toSun', toSun); m.setVector4('skyP', skyP); m.setFloat('time', 0); m.setVector3('camPos', Vector3.Zero());
    }
    const dome = CreateSphere('skyDome', { diameter: 20, segments: 12 }, scene);
    dome.material = sky;
    dome.alphaIndex = -1000; // before water and particles
    dome.alwaysSelectAsActiveMesh = true;
    dome.isPickable = false; dome.applyFog = false; dome.receiveShadows = false;
    dome.doNotSyncBoundingInfo = true;
    dome.freezeWorldMatrix();
    peaks = buildPeaks(scene);
    peaks.material = peakMat;
    peaks.alphaIndex = -999; // right after the sky
    peaks.isPickable = false; peaks.applyFog = false;
    peaks.freezeWorldMatrix();
    peaks.setEnabled(false);
  }

  /** one map around the camera: a small shader that every driver knows */
  const REACH = 34, MAP = 1024;
  const makeSingle = (): void => {
    if (single || !TIERS.mini.shadow) return;
    single = new ShadowGenerator(MAP, sun);
    single.usePercentageCloserFiltering = true;
    single.filteringQuality = ShadowGenerator.QUALITY_LOW;
    single.bias = 0.0026; single.normalBias = 0;
    single.frustumEdgeFalloff = 0.4;
    sun.orthoLeft = sun.orthoBottom = -REACH; sun.orthoRight = sun.orthoTop = REACH;
    sun.shadowMinZ = 0; sun.shadowMaxZ = 150;
    const map = single.getShadowMap()!, off = new Vector3();
    map.renderList = casters;
    map.getCustomRenderList = (_, list) => {
      if (!list) return null;
      visible.length = 0;
      for (const m of list as AbstractMesh[]) {
        const s = m.getBoundingInfo().boundingSphere, along = Vector3.Dot(s.centerWorld.subtractToRef(sun.position, off), sun.direction), side = Math.sqrt(Math.max(0, off.lengthSquared() - along * along));
        if (m.alwaysSelectAsActiveMesh || (side < REACH * 1.42 + s.radiusWorld && along > -s.radiusWorld && along < 150 + s.radiusWorld)) visible.push(m);
      }
      return visible;
    };
  };
  /** moves the map in whole texels, otherwise edges crawl while walking */
  const right = new Vector3(), above = new Vector3(), aim = new Vector3();
  const follow = (camera: { globalPosition: Vector3; getForwardRay?: unknown; getDirectionToRef(a: Vector3, r: Vector3): void }): void => {
    camera.getDirectionToRef(FWD, aim); aim.y = 0; aim.normalize().scaleInPlace(REACH * 0.55).addInPlace(camera.globalPosition);
    Vector3.CrossToRef(Vector3.UpReadOnly, sun.direction, right); right.normalize(); Vector3.CrossToRef(sun.direction, right, above);
    const px = (REACH * 2) / MAP, a = Math.round(Vector3.Dot(aim, right) / px) * px, b = Math.round(Vector3.Dot(aim, above) / px) * px, d = Vector3.Dot(aim, sun.direction) - 80;
    sun.position.set(right.x * a + above.x * b + sun.direction.x * d, right.y * a + above.y * b + sun.direction.y * d, right.z * a + above.z * b + sun.direction.z * d);
  };

  const makeShadows = (q: Quality): void => {
    if (ctx.plain) { makeSingle(); return; }
    csm?.dispose();
    const ultra = q === 'ultra', tier = TIERS[q];
    csm = new CascadedShadowGenerator(tier.shadow, sun);
    csm.numCascades = tier.cascades;
    csm.usePercentageCloserFiltering = true;
    csm.filteringQuality = ultra ? ShadowGenerator.QUALITY_HIGH : ShadowGenerator.QUALITY_LOW;
    csm.stabilizeCascades = true;
    csm.lambda = 0.82;
    csm.shadowMaxZ = tier.shadowFar;
    csm.cascadeBlendPercentage = 0.08;
    csm.depthClamp = true;
    csm.bias = 0.006;
    csm.normalBias = 0; // it shrinks every caster along its normals: blocks that only touch then let blades of sun through the seams
    csm.darkness = 0;
    const map = csm.getShadowMap()!;
    map.renderList = casters;
    // Babylon draws every caster into every cascade; keep only those whose sphere touches the cascade box
    const c = new Vector3();
    const gen = csm;
    map.getCustomRenderList = (layer, list) => {
      const lo = gen.getCascadeMinExtents(layer), hi = gen.getCascadeMaxExtents(layer), view = gen.getCascadeViewMatrix(layer);
      if (!list || !lo || !hi || !view) return list as AbstractMesh[] | null;
      visible.length = 0;
      for (let i = 0; i < list.length; i++) {
        const m = list[i] as AbstractMesh;
        const s = m.getBoundingInfo().boundingSphere;
        Vector3.TransformCoordinatesToRef(s.centerWorld, view, c);
        const r = s.radiusWorld;
        if (m.alwaysSelectAsActiveMesh || (c.x + r > lo.x && c.x - r < hi.x && c.y + r > lo.y && c.y - r < hi.y)) visible.push(m);
      }
      return visible;
    };
  };
  if (!headless) makeShadows(ctx.quality);

  const fogC = new Color3();
  let shade = 1;
  const setColor = (k: keyof Preset, c: Color3): void => { const o = OFF[k]; c.set(cur[o], cur[o + 1], cur[o + 2]); };
  const apply = (): void => {
    const d = OFF.dir;
    sun.direction.set(cur[d], cur[d + 1], cur[d + 2]).normalize();
    setColor('sun', sun.diffuse); sun.specular.copyFrom(sun.diffuse);
    sun.intensity = cur[OFF.sunPower] * SUN_GAIN;
    setColor('hemiSky', hemi.diffuse); setColor('hemiGround', hemi.groundColor);
    hemi.intensity = cur[OFF.hemi] * shade * (ctx.plain ? 1 + cur[OFF.ibl] * 0.9 : 1); // no reflections of the sky there
    if (ctx.plain) hemi.metadata = { gain: 1 + cur[OFF.ibl] * 0.9 };
    setColor('fog', fogC); fogC.scaleInPlace(shade);
    fogC.toGammaSpaceToRef(scene.fogColor); // PBR converts it back to linear
    scene.fogDensity = cur[OFF.fogDensity];
    scene.environmentIntensity = cur[OFF.ibl] * shade;
    grade.zoneExposure = cur[OFF.exposure];
    grade.zoneContrast = cur[OFF.contrast];
    applyGrade(scene);
    toSun.copyFrom(sun.direction).scaleInPlace(-1);
    for (const k in vec) { const o = OFF[k as keyof Preset]; vec[k].set(cur[o], cur[o + 1], cur[o + 2]); }
    skyP.set(cur[OFF.cover], cur[OFF.mountains], cur[OFF.sea], cur[OFF.disc]);
    peaks?.setEnabled(skyP.z > 0.01);
  };
  apply();

  // the other zones' cubes are baked one per idle slice so the first zone change does not hitch
  const bakeAhead = (z: number): void => {
    if (z > 8 || scene.isDisposed || !ibl) return;
    if (!ibl.has(z as ZoneId)) ibl.cube(z as ZoneId);
    setTimeout(() => bakeAhead(z + 1), 400);
  };
  if (!headless) setTimeout(() => bakeAhead(2), 600);

  const rig: EnvironmentRig = {
    sun,
    ibl: ibl?.texture ?? null,
    goTo(z, seconds) {
      if (z === zone && t >= 1) return;
      zone = z;
      from.set(cur);
      t = 0; dur = seconds;
      ibl?.target(z);
      if (seconds <= 0) { t = 1; cur.set(flat[z]); apply(); ibl?.blend(1); }
    },
    update(dt, camera) {
      time += dt;
      if (single) follow(camera);
      if (t < 1) {
        t = Math.min(1, t + dt / dur);
        const k = t * t * (3 - 2 * t);
        const to = flat[zone];
        for (let i = 0; i < LEN; i++) cur[i] = from[i] + (to[i] - from[i]) * k;
        apply();
        ibl?.blend(k);
      }
      // mist lies at the bottom of the canyon and thins out on the way up
      if (zone === 5 || t < 1) scene.fogDensity = cur[OFF.fogDensity] * (zone === 5 ? 1 - 0.45 * sm(8, 38, camera.globalPosition.y) : 1);
      if (sky && peakMat) {
        const p = camera.globalPosition;
        sky.setFloat('time', time); sky.setVector3('camPos', p);
        peakMat.setFloat('time', time); peakMat.setVector3('camPos', p);
      }
    },
    addShadowCaster(m) { if (!headless && !casters.includes(m)) casters.push(m); },
    removeShadowCaster(m) { const i = casters.indexOf(m); if (i >= 0) casters.splice(i, 1); },
    setQuality(q) { if (!headless) makeShadows(q); },
    setShade(v) { if (Math.abs(v - shade) > 0.002 || (v === 1 && shade !== 1)) { shade = v; apply(); } },
    setGlory(v) { grade.glory = v; applyGrade(scene); },
  };
  return rig;
}
