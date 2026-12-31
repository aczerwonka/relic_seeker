import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3, type Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import '../core/Environment';
import { Kit, lerp, noise3, ridge3, smooth } from '../assets/Geometry';
import { arcade, beam, hallOutside, masonry, type ArcadeSpec, type MasonrySpec } from '../assets/props/skycity';
import { createWaterfall } from '../shaders/WaterfallShader';
import { LevelKit } from './LevelKit';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** own props go through the same path as the shared ones */
export function part(k: LevelKit, name: string, fill: (q: Kit) => void): { root: TransformNode; meshes: Mesh[] } {
  const root = new TransformNode(name, k.g.ctx.scene), q = new Kit(k.g.ctx.scene, k.g.mats);
  fill(q);
  return { root, meshes: q.flush(name, root) };
}
/** masonry standing on y; `turn` lays its length along z (local x then runs towards -z) */
export const wallOf = (k: LevelKit, x: number, y: number, z: number, o: MasonrySpec, turn = false, shadow?: boolean): void => { k.put(part(k, 'masonry', (q) => masonry(q, o)), x, y, z, turn ? Math.PI / 2 : 0, { shadow }); };
export const arcadeOf = (k: LevelKit, x: number, y: number, z: number, o: ArcadeSpec, turn = false, shadow?: boolean): void => { k.put(part(k, 'arcade', (q) => arcade(q, o)), x, y, z, turn ? Math.PI / 2 : 0, { shadow }); };
export const beamOf = (k: LevelKit, a: [number, number, number], b: [number, number, number], th = 0.3): void => { k.put(part(k, 'beam', (q) => beam(q.g('wood'), a, b, th, k.nextSeed())), 0, 0, 0); };

const HX = 0, HZ = 190, DRUM = 28.2;
/** the mountain: a ridge under the ruins, a wall in the east, the massif that holds the Hall of Gears in the south */
export function ridge4(x: number, z: number): number {
  const n = noise3(x * 0.045, 2, z * 0.045, 31), f = noise3(x * 0.13, 5, z * 0.13, 32), rg = ridge3(x * 0.02, 1, z * 0.02, 3, 33);
  const pts: readonly [number, number][] = [[232, -19], [268, -22], [300, -21], [322, -20], [349, -15], [372, -24], [400, -44]];
  let c = pts[0][1];
  for (let i = 0; i + 1 < pts.length; i++) if (z > pts[i][0]) c = lerp(pts[i][1], pts[i + 1][1], smooth(pts[i][0], pts[i + 1][0], z));
  const d = Math.abs(x - 4 * n), out = Math.max(0, d - 17);
  let y = c - 0.16 * Math.min(d, 17) - 0.62 * out * (0.7 + 0.6 * rg) + 5 * n * smooth(6, 30, d) + 1.8 * f;
  // eastern wall, lower and lower towards the sun
  const tall = lerp(58, -30, smooth(225, 372, z)) + 26 * (rg - 0.5) + 5 * f;
  y = Math.max(y, lerp(y, tall, smooth(39 + 5 * n, 74, x)));
  // massif round the hall
  const r = Math.hypot(x - HX, z - HZ), south = 0.5 - (0.5 * (z - HZ)) / Math.max(1, r), up = Math.max(0, r - 31);
  const m = 7 + up * (0.12 + 0.95 * south) * (0.65 + 0.6 * rg) + 6 * n * smooth(31, 60, r) + 1.6 * f - Math.max(0, -x - 62) * 0.9;
  const front = 233.5 + 4 * n + 2 * f + smooth(12, 50, Math.abs(x)) * 12 * (0.5 + rg), run = 5 + smooth(10, 30, Math.abs(x)) * 11;
  y = lerp(m, y, smooth(front - 4, front + run, z));
  // benches of harder rock
  const bed = 6.5, q = y / bed + 0.8 * noise3(x * 0.03, 4, z * 0.03, 35), fr = q - Math.floor(q);
  y += bed * 0.75 * (smooth(0.25, 0.75, fr) - fr) * smooth(24, 34, Math.hypot(x, z - HZ));
  return z < 234 && Math.abs(x) < 6 && z > HZ ? -4 : y;
}

const MIST_VERTEX = `
precision highp float;
attribute vec3 position; attribute vec2 uv;
uniform mat4 viewProjection; uniform sampler2D noiseTex; uniform float time;
varying vec3 vP; varying vec2 vL;
void main() {
  vec3 p = position;
  p.y += (textureLod(noiseTex, p.xz * .006 + uv.y * .37 + time * .0007, 1.).r - .5) * 9.;
  vP = p; vL = uv; gl_Position = viewProjection * vec4(p, 1.);
}`;
const MIST_MAIN = `
varying vec3 vP; varying vec2 vL;
void main() {
  vec2 p = vP.xz, w = time * vec2(.0016, .0009);
  float n = nz(p * .0052 + vL.y * .37 + w).r * .55 + nz(p * .014 - w + vL.y * .61).r * .3 + nz(p * .041 + w * 2.).g * .15;
  float a = smoothstep(vL.x, vL.x + .3, n) * mix(.3, 1., 1. - clamp(vL.x / .6, 0., 1.));
  a *= 1. - smoothstep(170., 235., length(p - vec2(0., 285.)));
  if (a < .004) discard;
  vec3 d = normalize(vP - camPos);
  vec3 c = airColor(d);
  // the colour the sky itself has in this direction: whatever sinks into the mist dissolves without an edge
  gl_FragColor = vec4(max(cloudSea(vec3(d.x, min(d.y, -.004), d.z), c), 0.), a * skyP.z);
}`;
/** cloud sea as a stack of torn sheets that swallow the feet of piers and slopes */
function mist(k: LevelKit): void {
  const sc = k.g.ctx.scene, peaks = sc.getMaterialByName('peaks') as unknown as { _vectors3: Record<string, Vector3>; _vectors4: Record<string, Vector4>; getActiveTextures(): BaseTexture[] } | null, sky = Effect.ShadersStore.relicSkyFragmentShader;
  if (k.g.ctx.headless || !peaks || !sky) return;
  Effect.ShadersStore.cityMistVertexShader = MIST_VERTEX;
  Effect.ShadersStore.cityMistFragmentShader = sky.slice(0, sky.lastIndexOf('void main()')).replace('varying vec3 vDir;', '') + MIST_MAIN;
  const colours = ['zenith', 'horizon', 'ground', 'halo', 'cloudLit', 'cloudDark', 'toSun'];
  const m = new ShaderMaterial('cityMist', sc, 'cityMist', { attributes: ['position', 'uv'], uniforms: [...colours, 'skyP', 'time', 'camPos', 'viewProjection'], samplers: ['noiseTex'], needAlphaBlending: true });
  m.disableDepthWrite = true;
  m.backFaceCulling = false;
  for (const c of colours) m.setVector3(c, peaks._vectors3[c]); // shared by reference: follows every change of the weather
  m.setVector4('skyP', peaks._vectors4.skyP);
  m.setTexture('noiseTex', peaks.getActiveTextures()[0]);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], N = 30, S = 240;
  ([[-46, -0.3], [-38, 0.16], [-31, 0.32], [-25.5, 0.42], [-20.5, 0.52]] as const).forEach(([y, thr], l) => {
    const b = pos.length / 3;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { pos.push(lerp(-S, S, i / N), y, 285 + lerp(-S, S, j / N)); uv.push(thr, l); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = b + j * (N + 1) + i; idx.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); }
  });
  const v = new VertexData(), mesh = new Mesh('cityMist', sc);
  v.positions = pos; v.uvs = uv; v.indices = idx;
  v.applyToMesh(mesh);
  mesh.material = m; mesh.parent = k.root; mesh.alphaIndex = -900; mesh.isPickable = false; mesh.applyFog = false; mesh.alwaysSelectAsActiveMesh = true;
  let t = 0;
  k.world.onUpdate(4, (dt) => { t += dt; m.setFloat('time', t); m.setVector3('camPos', sc.activeCamera!.globalPosition); });
}

/** Everything of the sky-city nobody walks on. `far` holds what must not be seen from inside the hall. */
export function stageSkyCity(main: LevelKit, far: LevelKit): void {
  // nothing down there catches a shadow, so almost nothing casts one
  const k = Object.create(main) as LevelKit;
  k.nextSeed = () => main.nextSeed();
  k.put = (p, x, y, z, rotY = 0, o = {}) => main.put(p, x, y, z, rotY, { ...o, shadow: o.shadow ?? false });
  const viaduct = (q: LevelKit, x: number, y: number, z: number, o: ArcadeSpec, turn = false, shadow = false): void => arcadeOf(q, x, y, z, { ...o, plain: !shadow }, turn, shadow);
  const ruin = (q: LevelKit, x: number, y: number, z: number, o: MasonrySpec, turn = false, shadow = false): void => wallOf(q, x, y, z, { ...o, plain: true }, turn, shadow);
  const { g } = main, P = g.props, w = k.world;
  if (g.ctx.headless) return;
  mist(k);
  const rock = (q: LevelKit, x: number, top: number, z: number, a: number, h: number, b: number, flatTop = false, quads?: number): void => { q.put(P.rock({ w: a, h, d: b, mat: 'cliff', seed: q.nextSeed(), flatTop, quads }), x, top - h / 2, z, 0, { far: q === far }); };

  // ───── mountain ─────
  const slope = (x: number, z: number): number => Math.hypot(ridge4(x + 1.5, z) - ridge4(x - 1.5, z), ridge4(x, z + 1.5) - ridge4(x, z - 1.5)) / 3;
  far.put(part(far, 'massif', (q) => {
    const c = q.g('cliff'), x0 = -112, z0 = 104, step = 3, nx = 74, nz = 96, W = nx + 1, id = new Int32Array(W * (nz + 1)).fill(-1), inside = new Uint8Array(W * (nz + 1));
    c.begin(38);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      let x = x0 + i * step + 1.1 * noise3(i * 0.9, 1, j * 0.9), z = z0 + j * step + 1.1 * noise3(i * 0.9, 7, j * 0.9);
      const y = ridge4(x, z), s = slope(x, z), r = Math.hypot(x - HX, z - HZ);
      if (r < DRUM - 0.2) { inside[i + j * W] = 1; const f = (DRUM - 0.2) / Math.max(0.1, r); x = HX + (x - HX) * f; z = HZ + (z - HZ) * f; }
      const green = smooth(1.15, 0.45, s) * smooth(-0.5, 0.1, noise3(x * 0.07, 3, z * 0.07)), l = 0.8 + 0.3 * noise3(x * 0.2, y * 0.2, z * 0.2);
      c.tint(l * lerp(1.12, 0.62, green), l * lerp(0.98, 0.86, green), l * lerp(0.86, 0.36, green));
      const k2 = smooth(0.5, 1.6, s) * 1.1; // steep faces get buttresses instead of stretched slopes
      id[i + j * W] = c.v(x + k2 * noise3(y * 0.3, x * 0.2, 4), y, z + k2 * noise3(y * 0.3, z * 0.2, 9), x * 0.085 + z * 0.05, y * 0.1 + z * 0.06);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = i + j * W, t = (p: number, q2: number, r: number): void => { if (!(inside[p] && inside[q2] && inside[r])) c.tri(id[p], id[q2], id[r]); };
      if ((i + j) & 1) { t(a, a + W, a + 1); t(a + 1, a + W, a + W + 1); } else { t(a, a + W + 1, a + 1); t(a, a + W, a + W + 1); }
    }
  }), 0, 0, 0, 0, { shadow: false, far: true });
  const wood = (x: number, z: number): number => {
    const y = Math.min(ridge4(x, z), ridge4(x + 1.6, z), ridge4(x - 1.6, z), ridge4(x, z + 1.6), ridge4(x, z - 1.6)), ok = slope(x, z) < 1.05 && noise3(x * 0.05, 8, z * 0.05) > -0.32 && Math.hypot(x, z - HZ) > 33 && !(Math.abs(x) < 9 && z > 214 && z < 262);
    return ok ? y - 1 : y - 9;
  };
  far.put(P.canopy({ x0: -76, x1: 44, z0: 238, z1: 372, step: 2.1, height: wood, crown: 5.4 }), 0, 0, 0, 0, { shadow: false, far: true });
  far.put(P.canopy({ x0: -84, x1: 100, z0: 128, z1: 238, step: 2.7, height: wood, crown: 6.4 }), 0, 0, 0, 0, { shadow: false, far: true });
  for (const [x, top, z, a, h, b] of [[-19.5, 10, 228.5, 18, 40, 13], [18, 12, 229, 18, 42, 14], [-34, 14, 226, 22, 46, 18], [36, 19, 228, 24, 52, 20]] as const) rock(far, x, top, z, a, h, b, false, 2400);
  for (const [x, top, z, a, h] of [[-50, 9, 270, 20, 62], [-62, 15, 322, 24, 70], [-42, 4, 378, 18, 60], [56, 12, 366, 20, 66]] as const) { rock(far, x, top, z, a, h, a * 0.9); rock(far, x + 2, top * 0.2 - 3, z + 2, a * 1.55, 48, a * 1.4); }

  // ───── the hall from outside ─────
  const HALL_WALL = 13.4;
  far.put(part(far, 'hallOutside', (q) => hallOutside(q, { radius: DRUM, wall: HALL_WALL, dome: 15.4, foot: 1, oculus: 4.2, front: 8 })), HX, 0, HZ, 0, { shadow: false });
  for (const s of [-1, 1]) ruin(far, s * 8.9, -1, 224, { w: 15.4, h: 11.4, d: 0.8, seed: 41 + s, course: 1.1 }, true);
  far.put(P.block(18.4, 0.7, 15.6, { mat: 'sanctum', seed: 9, moss: 0.4 }), 0, 10.6, 224);

  // ───── lower quarters of the city on the western slope ─────
  const low: [number, number, number, number, boolean][] = [[-27, 292, 15, 8, true], [-36, 304, 11, 11, false], [-24, 318, 13, 7, false], [-40, 281, 9, 13, true], [23, 288, 12, 8, true], [30, 300, 10, 10, false]];
  for (const [x, z, a, h, turn] of low) {
    const y = ridge4(x, z) - 2.5, n = Math.max(1, Math.round(a / 4.2)), sp = a / n;
    viaduct(far, x, y, z, { w: a, h: h + 2, d: 1.2, seed: far.nextSeed(), moss: 0.5, ruin: 3.4, arches: Array.from({ length: n }, (_, i) => ({ x: (i - (n - 1) / 2) * sp, r: sp * 0.32, spring: h * 0.42 })) }, turn, false);
    ruin(far, x + (turn ? 4 : -a * 0.4), y, z + (turn ? a * 0.4 : 4), { w: 8, h: h * 0.6, d: 1, seed: far.nextSeed(), moss: 0.6, solid: (u, v) => v < h * 0.55 - Math.abs(u + 2) * 0.5 }, !turn, false);
    far.put(P.column({ height: h * 0.8, radius: 0.5, mat: 'sanctum', seed: far.nextSeed(), broken: z % 2 > 0 }), x + 3, y + 1.6, z + 5, 0, { shadow: false });
  }

  // ───── what carries the terraces ─────
  const bastion = (x: number, top: number, z: number, a: number, b: number, h: number, course = 1.7): void => { k.put(P.block(a, h, b, { mat: 'sanctum', seed: k.nextSeed(), moss: 0.2, course }), x, top - h / 2, z); };
  /** buttresses against a south or north face */
  const props = (x: number, top: number, z: number, h: number, side: number, xs: readonly number[]): void => { for (const u of xs) for (let i = 0; i < 3; i++) k.put(P.block(1.3, h / 3 + 0.1, 0.7 + i * 0.6, { mat: 'sanctum', seed: k.nextSeed(), wear: 1 }), x + u, top - (h * (i + 0.5)) / 3, z + side * (0.3 + i * 0.3)); };
  bastion(0, -1.4, 237, 16.6, 9.6, 15);
  props(0, -1.8, 241.8, 14, 1, [-7, -2.4, 2.4, 7]);
  rock(k, 0, -12, 238, 30, 22, 21);
  bastion(0, 0, 268, 11.6, 7.6, 10);
  rock(k, 0, -7, 268, 21, 26, 18);
  bastion(0, 0, 301, 13.6, 8.2, 10);
  props(0, -0.4, 296.9, 9, -1, [-5.6, 5.6]);
  rock(k, 0, -7, 301, 23, 26, 18);
  // collapsed road between the first two terraces: two piers with the springing of their arches
  const spans: [number, number][] = [[244.2, 1.7], [250.82, 3.1], [259.3, 4]];
  for (const s of [-1, 1]) viaduct(k, s * 3.5, -22, 253, { w: 22, h: 21.2, d: 1.3, course: 1.15, seed: k.nextSeed(), moss: 0.35, arches: spans.map(([z, r]) => ({ x: 253 - z, r, spring: 20.6 - r })), gone: (u, y) => y > 14 && spans.some(([z, r]) => Math.abs(253 - z - u) < r * (0.66 + 0.18 * noise3(y * 0.8, s, z))) }, true);
  for (const z of [246.95, 254.7]) {
    viaduct(k, 0, -22, z, { w: 8.4, h: 21.2, d: 1.36, seed: k.nextSeed(), moss: 0.3, arches: [{ x: 0, r: 1.9, spring: 8.5 }, { x: 0, r: 1.9, spring: 16.4, foot: 12 }] });
    k.put(P.block(9.6, 6, 2.6, { mat: 'sanctum', seed: k.nextSeed(), moss: 0.4 }), 0, -21, z);
  }
  for (const s of [-0.95, 0.95]) {
    beamOf(k, [s, -0.56, 241.4], [s, -0.54, 247.4]);
    beamOf(k, [3.2 + s, -0.33, 246.4], [3.2 + s, 0.02, 255.2]);
    beamOf(k, [0.4 + s, -0.5, 246.4], [0.4 + s, 0.24, 255.2]);
    beamOf(k, [-3 + s, 0.16, 254.2], [-3 + s, 1.02, 264.4]);
    beamOf(k, [s, -0.15, 254.2], [s, 1.17, 264.4]);
  }
  for (const [x, z, h] of [[3.2, 246.95, 0.32], [0.4, 254.7, 0.8], [3.2, 254.7, 0.6], [-3, 254.7, 0.75]] as const) k.put(P.block(2.5, h, 1.1, { mat: 'sanctum', seed: k.nextSeed(), wear: 1.4 }), x, -0.8 + h / 2, z);
  // the road of blades: a viaduct in two tiers with cross walls that carry the frames
  const tiers = [273.7, 278.7, 284.1, 289.5, 294.7].flatMap((z, i) => { const r = i === 0 ? 1.2 : i === 4 ? 1.4 : 1.95; return [{ x: 284.4 - z, r, spring: 21.4 - r, foot: 11.6 }, { x: 284.4 - z, r, spring: 10 - r }]; });
  viaduct(k, 0, -22, 284.4, { w: 25, h: 22.2, d: 2.5, course: 1.2, seed: k.nextSeed(), moss: 0.3, arches: tiers }, true);
  for (const z of [276, 281.4, 286.8, 292.2]) viaduct(k, 0, -22, z, { w: 14.6, h: 19, d: 1.5, seed: k.nextSeed(), moss: 0.3, course: 1.25, arches: [-1, 1].flatMap((s) => [{ x: s * 3.7, r: 1.7, spring: 15.4, foot: 9.6 }, { x: s * 3.7, r: 1.7, spring: 6 }]) });
  // needles under the two columns with shields
  for (const [x, z] of [[-11, 309.9], [11.5, 311.9]] as const) { rock(k, x, -6.6, z, 7, 26, 7); k.put(P.block(3.4, 3, 3.4, { mat: 'sanctum', seed: k.nextSeed(), moss: 0.3 }), x, -8.2, z); }
  // house of the lifts and the tower
  bastion(1.6, -9, 311.4, 8.6, 9.4, 14);
  bastion(0, -8, 320.8, 11.4, 9.6, 15);
  rock(k, 0, -17, 316, 26, 20, 28);
  // broken bridge between the tower and the arena
  viaduct(k, 0, -20, 330.6, { w: 11.4, h: 29.2, d: 3.2, course: 1.2, seed: k.nextSeed(), moss: 0.3, arches: [{ x: 0, r: 4.4, spring: 23.4 }], gone: (u, y) => Math.abs(u) < 3.9 + 0.7 * noise3(y * 0.7, 2, 5) && y > 12 || y < 14 && Math.abs(u) < 4.5 }, true);
  // arena: a table of rock on a broad foot
  rock(k, 0, 10.4, 349, 29, 26, 29, true, 3000);
  rock(k, 0, 3, 349, 46, 42, 46, false, 3000);
  rock(k, -14, -4, 338, 18, 30, 16);

  // ───── waterfalls from the eastern wall ─────
  for (const [x, z, a, top, wide] of [[47, 262, 24, 15, 4.4], [50, 306, 22, 3, 3.4]] as const) {
    rock(far, x, top + 5, z - a * 0.42, a, 60, 17, false, 2400);
    rock(far, x, top + 3, z + a * 0.42, a, 58, 17, false, 2400);
    rock(far, x + 7, top + 0.4, z, a * 0.8, 56, 13, true);
    const lip = x + 7 - a * 0.4, foot = ridge4(lip - 3, z), f = createWaterfall(g.ctx, { top: V(lip, top + 0.45, z), out: V(-1, 0, 0), width: wide, height: top + 0.45 - foot, bulge: 2 });
    f.root.parent = far.root;
    for (let i = 0; i < 7; i++) rock(far, lip - 2 - (i % 3) * 1.8, foot + 1.4, z + (i - 3) * 1.4, 2.6, 3.2, 2.4);
    w.onUpdate(4, (dt) => f.update(dt));
    w.onActive(4, (on) => f.setActive(on));
    w.onQuality((q) => f.setQuality(q));
  }

  // ───── terrace of the bells ─────
  bastion(-18.5, 1, 268, 10.6, 13.6, 12);
  props(-18.5, 0.6, 261.2, 11, -1, [-3.6, 0, 3.6]);
  rock(k, -18.5, -8, 268, 21, 26, 23);
  bastion(-9.5, 0.9, 268, 2, 2.2, 24, 0.9);
  rock(k, -9.5, -17, 268, 6, 9, 7);
  // ───── aqueduct, wheel, terrace of fire ─────
  viaduct(k, 13.25, -22, 324, { w: 9.6, h: 36.4, d: 1.2, course: 1.1, seed: k.nextSeed(), moss: 0.3, ruin: 1.6, arches: [{ x: 0, r: 3.1, spring: 8 }, { x: 0, r: 3.1, spring: 22, foot: 13.4 }] }, false, true);
  for (const [x, top, z, a, b] of [[9.2, 7.5, 322.2, 2.7, 2.3], [18.5, 7.4, 322.2, 2.3, 2.3], [26.1, 7.4, 322.65, 3.3, 3.2]] as const) { bastion(x, top, z, a, b, 30, 1.3); k.put(P.block(a + 1.4, 5, b + 1.4, { mat: 'sanctum', seed: k.nextSeed(), moss: 0.4 }), x, -20.5, z); }
  for (const s of [-1, 1]) beamOf(k, [19, 7.93, 322.4 + s], [25, 7.93, 322.4 + s]);
  for (const s of [-1, 1]) { bastion(26.1 + s * 2.35, 12.3, WHEEL.z, 0.9, 2.6, 34, 1.3); k.put(P.block(2, 6, 4.2, { mat: 'sanctum', seed: k.nextSeed(), moss: 0.4 }), 26.1 + s * 2.35, -20, WHEEL.z); }
  bastion(26, 9.4, 341.1, 11.6, 13.2, 14);
  props(26, 9, 334.4, 13, -1, [-4.9, 4.9]);
  rock(k, 27, -3, 342, 24, 28, 25);
  bastion(16.4, -1.6, 346.2, 7.6, 4.4, 20);
  viaduct(k, 31.3, 10.8, 341.1, { w: 13, h: 5.4, d: 0.9, seed: k.nextSeed(), moss: 0.3, ruin: 2.4, arches: [-4.2, 0, 4.2].map((x) => ({ x, r: 1.4, spring: 2.6, foot: 0.8 })) }, true, true);
}
/** axle of the wind wheel */
export const WHEEL = { x: 26.1, y: 9.6, z: 329.43, r: 3.6, n: 5, period: 17, deck: [2.3, 2] as const };
