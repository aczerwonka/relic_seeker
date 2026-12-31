// The guards of the pyramids: scorpion, mummy, stone sentinel. Their bodies are sculpted as distance fields and turned into one skinned
// mesh; what glows is a second mesh with a material of its own per creature, so one can flare up while the others stay dim.
// Here: the sculpting kit, the puppet all three move with, the surfaces and the factory. The creatures themselves have files of their own.
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Ctx, Quality } from '../../core/contracts';
import { type Col, type Field, Geo, PI, type V3, type Weights, abs, add, clamp, cos, cross, grad, hypot, max, min, mix, norm, onto, sin, smooth, sub } from '../NinaSculpt';
import { type Act, type BeastPose, type M3, type Q, euler, fromTo, mul, rot } from './rig';

export type StoneKind = 'scorpion' | 'mummy' | 'sentinel';
/** what the den needs to know of a body, with fur or without */
export interface Body {
  readonly root: TransformNode; readonly meshes: Mesh[]; readonly solid: Mesh[];
  readonly rig: { reset(): void; onStep: ((leg: number) => void) | null };
  update(dt: number, p: BeastPose): void; setQuality(q: Quality): void; near(on: boolean): void;
  /** where a foot stands */ foot(leg: number, out?: Vector3): Vector3;
  /** what the scene nodes do not take with them */ dispose(): void;
}

// ───────────── sculpting ─────────────
/** surfaces of one material: the plain one, gold, polished, rough. They lie side by side on a texture read through the second uv */
export const BASE = 0, GOLD = 1, GLOSS = 2, ROUGH = 3;
export class Sculpt extends Geo {
  surf: number[] = [];
  private fill(k: number): void { while (this.surf.length < (this.pos.length / 3) * 2) this.surf.push((k + 0.5) / 4, 0.5); }
  /** everything added since the last call has this surface */
  as(k: number): void { this.fill(k); }
  override toMesh(name: string, ctx: Ctx, mat: PBRMaterial): Mesh { this.fill(BASE); const m = super.toMesh(name, ctx, mat); m.setVerticesData('uv2', this.surf); return m; }
}
export interface Skin { col: (p: V3, n: V3, /** 0 in a hollow, 1 in the open */ open: number) => Col; w: Weights | ((p: V3) => Weights); surf?: (p: V3, n: V3) => number; /** metres of one repeat of the texture */ tile: number; /** how far around a hollow is felt */ ao?: number }
/** surface of a field inside a box as smooth quads (surface nets); texture projected along the three axes */
export function carve(g: Sculpt, f: Field, lo: V3, hi: V3, cell: number, o: Skin): void {
  const N = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = N, v = new Float32Array(nx * ny * nz), S = 4, at = (i: number, j: number, k: number): number => (k * ny + j) * nx + i;
  for (let c = 0; c < nz; c += S) for (let b = 0; b < ny; b += S) for (let a = 0; a < nx; a += S) { // blocks far from the surface are filled with one value
    const h = (S * cell) / 2, d = f(lo[0] + a * cell + h, lo[1] + b * cell + h, lo[2] + c * cell + h), far = abs(d) > h * 3.2;
    for (let k = c; k < min(nz, c + S); k++) for (let j = b; j < min(ny, b + S); j++) for (let i = a; i < min(nx, a + S); i++) v[at(i, j, k)] = far ? d : f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  }
  const P = new Map<number, { p: V3; n: V3; c: Col; w: Weights; s: number }>(), made = new Map<number, number>();
  const point = (i: number, j: number, k: number): { p: V3; n: V3; c: Col; w: Weights; s: number } => {
    const id = at(i, j, k), had = P.get(id); if (had) return had;
    let x = 0, y = 0, z = 0, n = 0;
    for (let e = 0; e < 12; e++) { // the twelve edges of the cell
      const ax = e >> 2, u = e & 1, w = (e >> 1) & 1, d = [0, 0, 0]; d[(ax + 1) % 3] = u; d[(ax + 2) % 3] = w; const a = v[at(i + d[0], j + d[1], k + d[2])]; d[ax] = 1; const b = v[at(i + d[0], j + d[1], k + d[2])]; if (a < 0 === b < 0) continue;
      d[ax] = a / (a - b); x += d[0]; y += d[1]; z += d[2]; n++;
    }
    const q: V3 = [lo[0] + (i + x / n) * cell, lo[1] + (j + y / n) * cell, lo[2] + (k + z / n) * cell], r = onto(f, q, 0, 1), p = hypot(r[0] - q[0], r[1] - q[1], r[2] - q[2]) < cell ? r : q, nn = grad(f, p, cell * 0.22), h = o.ao ?? 0.07;
    const open = clamp((f(p[0] + nn[0] * h, p[1] + nn[1] * h, p[2] + nn[2] * h) / h) * 0.6 + (f(p[0] + nn[0] * h * 2.4, p[1] + nn[1] * h * 2.4, p[2] + nn[2] * h * 2.4) / (h * 2.4)) * 0.4);
    const out = { p, n: nn, c: o.col(p, nn, open), w: typeof o.w === 'function' ? o.w(p) : o.w, s: o.surf?.(p, nn) ?? BASE }; P.set(id, out); return out;
  };
  const quad = (c: readonly (readonly [number, number, number])[]): void => {
    const q = c.map((e) => point(e[0], e[1], e[2])), m = [0, 1, 2].map((i) => abs(q[0].n[i] + q[1].n[i] + q[2].n[i] + q[3].n[i])), ax = m[0] > m[1] && m[0] > m[2] ? 0 : m[1] > m[2] ? 1 : 2;
    const id = q.map((e, i) => { const key = at(c[i][0], c[i][1], c[i][2]) * 3 + ax; let k = made.get(key); if (k === undefined) { k = g.vert(e.p, e.n, e.p[ax === 0 ? 2 : 0] / o.tile, e.p[ax === 1 ? 2 : 1] / o.tile, e.c, e.w); g.as(e.s); made.set(key, k); } return k; });
    g.tri(id[0], id[1], id[2]); g.tri(id[2], id[1], id[3]);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[at(i, j, k)] < 0;
    if (s !== v[at(i + 1, j, k)] < 0) quad([[i, j - 1, k - 1], [i, j, k - 1], [i, j - 1, k], [i, j, k]]);
    if (s !== v[at(i, j + 1, k)] < 0) quad([[i - 1, j, k - 1], [i, j, k - 1], [i - 1, j, k], [i, j, k]]);
    if (s !== v[at(i, j, k + 1)] < 0) quad([[i - 1, j - 1, k], [i, j - 1, k], [i - 1, j, k], [i, j, k]]);
  }
}
/** round bar through points; `shape` bends the section: angle (0 = up) and place along it give a factor */
export function tube(g: Geo, pts: readonly V3[], r: readonly number[], seg: number, col: (t: number, a: number) => Col, w: Weights | ((t: number) => Weights), tile = 0.3, shape?: (t: number, a: number) => number): void {
  const first = g.pos.length / 3, n = pts.length; let run = 0;
  for (let i = 0; i < n; i++) {
    const d = norm(sub(pts[min(n - 1, i + 1)], pts[max(0, i - 1)])), x = norm(cross(abs(d[1]) > 0.93 ? [0, 0, 1] : [0, 1, 0], d)), y = cross(d, x), t = i / (n - 1); if (i) { const e = sub(pts[i], pts[i - 1]); run += hypot(e[0], e[1], e[2]); }
    const slope = i < n - 1 ? (r[i] - r[i + 1]) / max(1e-4, hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2])) : 1;
    for (let j = 0; j <= seg; j++) { const a = (j / seg) * 2 * PI, k = r[i] * (shape?.(t, a) ?? 1), e = add([x[0] * sin(a) + y[0] * cos(a), x[1] * sin(a) + y[1] * cos(a), x[2] * sin(a) + y[2] * cos(a)], [0, 0, 0]); g.vert(add(pts[i], e, k), norm(add(e, d, clamp(slope, -2, 2))), (j / seg) * max(1, Math.round((2 * PI * r[0]) / tile)), run / tile, col(t, a), typeof w === 'function' ? w(t) : w); }
  }
  g.grid(first, n, seg + 1);
}
/** inlaid strip with bevelled edges, laid on a field: `path(t, v)` is a start on the line at t, v metres beside it; every point falls along `to` on to the surface */
export function strip(g: Geo, f: Field, path: (t: number, v: number) => readonly [V3, /** way to the surface */ V3], n: number, half: number, high: number, col: Col, w: Weights | ((p: V3) => Weights)): void {
  const first = g.pos.length / 3, side = [[-1, -0.004], [-0.86, high], [-0.8, high], [0.8, high], [0.86, high], [1, -0.004]] as const;
  for (let i = 0; i <= n; i++) {
    const row = side.map(([s]) => { const [q0, to] = path(i / n, s * half); let q = q0; for (let k = 0; k < 40; k++) { const d = f(q[0], q[1], q[2]); if (d < 4e-4) break; q = add(q, to, d * 0.8); } return q; }), m = row[2], up = grad(f, [(m[0] + row[3][0]) / 2, (m[1] + row[3][1]) / 2, (m[2] + row[3][2]) / 2], 0.02), over = norm(sub(row[3], row[2]));
    side.forEach(([s, e], j) => { const edge = j < 2 ? -1 : j > 3 ? 1 : 0; g.vert(add(row[j], up, e), edge ? norm(add(up, over, edge * 1.1)) : up, (s * half) / 0.3, i / 6, dim(col, edge ? 0.7 : 1), typeof w === 'function' ? w(row[j]) : w); });
  }
  g.grid(first, n + 1, side.length);
}
/** cloth or crack: a band along points, seen from both sides when its material is */
export function ribbon(g: Geo, pts: readonly V3[], nor: readonly V3[], wide: (t: number) => number, col: (t: number, s: number) => Col, w: Weights | ((t: number) => Weights), tile = 0.1, cols = 2): void {
  const first = g.pos.length / 3, n = pts.length; let run = 0;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), d = norm(sub(pts[min(n - 1, i + 1)], pts[max(0, i - 1)])), s = norm(cross(d, nor[i])), W = wide(t); if (i) { const e = sub(pts[i], pts[i - 1]); run += hypot(e[0], e[1], e[2]); }
    for (let j = 0; j <= cols; j++) { const k = j / cols - 0.5; g.vert(add(pts[i], s, k * W), nor[i], (k * W) / tile, run / tile, col(t, k * 2), typeof w === 'function' ? w(t) : w); }
  }
  g.grid(first, n, cols + 1);
}
export const lerp = (a: Col, b: Col, t: number): Col => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const dim = (c: Col, k: number): Col => [c[0] * k, c[1] * k, c[2] * k];
export { add, clamp, cos, abs, sin, min, max, hypot, mix, norm, onto, PI, smooth, sub, cross };

// ───────────── moving ─────────────
export interface Joint { name: string; parent: number; at: V3 }
/** A list of numbers makes a pose; a change of action glides over from the last one, then the joints are solved from the numbers. */
export abstract class Puppet {
  onStep: ((leg: number) => void) | null = null;
  protected readonly p: Float64Array; private readonly from: Float64Array;
  protected readonly W: Q[]; protected readonly P: M3[]; private readonly off: V3[]; private readonly q: Q = [0, 0, 0, 1]; private readonly u: M3 = [0, 0, 0]; private readonly v: M3 = [0, 0, 0];
  protected act: Act = ''; protected t = 0; private fade = 0; protected time = Math.random() * 9;
  protected speed = 0; protected side = 0; protected turn = 0; protected awake = 0; protected fury = 0; protected lookY = 0; protected lookP = 0; protected o!: BeastPose;
  /** how bright what glows is, how bright the cracks are */ shine = 0; crack = 0;
  constructor(protected readonly js: readonly Joint[], private readonly nodes: readonly TransformNode[], size: number, private readonly glide = 0.18) {
    this.p = new Float64Array(size); this.from = new Float64Array(size); this.W = js.map((): Q => [0, 0, 0, 1]); this.P = js.map((j): M3 => [...j.at]); this.off = js.map((j) => (j.parent < 0 ? j.at : sub(j.at, js[j.parent].at)));
  }
  reset(): void { this.act = ''; this.fade = this.speed = this.side = this.turn = this.awake = this.fury = 0; this.p.fill(0); }
  update(dt: number, o: BeastPose): void {
    const k = (r: number): number => 1 - Math.exp(-r * dt); this.o = o; this.time += dt;
    this.speed += (o.speed - this.speed) * k(12); this.side += ((o.side ?? 0) - this.side) * k(12); this.turn += (clamp(o.turn, -4, 4) - this.turn) * k(8); this.awake += (o.snarl - this.awake) * k(4); this.fury += ((o.fury ?? 0) - this.fury) * k(3);
    this.lookY += (clamp(o.lookY, -1.1, 1.1) * this.awake - this.lookY) * k(5); this.lookP += (clamp(o.lookP, -0.6, 0.6) * this.awake - this.lookP) * k(5);
    if (o.act !== this.act) { this.from.set(this.p); this.act = o.act; this.fade = 1; } this.fade = max(0, this.fade - dt / this.glide); this.t = clamp(o.t);
    this.p.fill(0); this.compose(dt);
    if (this.fade > 0) { const w = this.fade * this.fade * (3 - 2 * this.fade); for (let i = 0; i < this.p.length; i++) this.p[i] = mix(this.p[i], this.from[i], w); }
    this.solve(); this.write();
  }
  protected abstract compose(dt: number): void;
  protected abstract solve(): void;
  /** where the bones are, for the tests */ place(j: number): Readonly<M3> { return this.P[j]; }
  /** a joint without parent */
  protected plant(j: number, x: number, y: number, z: number, rx: number, ry: number, rz: number): void { const P = this.P[j]; P[0] = x; P[1] = y; P[2] = z; euler(this.W[j], rx, ry, rz); }
  private follow(j: number): void { const pr = this.js[j].parent, o = this.off[j], P = this.P[j], Q0 = this.P[pr]; rot(this.v, this.W[pr], o[0], o[1], o[2]); P[0] = Q0[0] + this.v[0]; P[1] = Q0[1] + this.v[1]; P[2] = Q0[2] + this.v[2]; }
  protected bend(j: number, x: number, y = 0, z = 0): void { this.follow(j); mul(this.W[j], this.W[this.js[j].parent], euler(this.q, x, y, z)); }
  /** keeps its direction in the room whatever the parent does */
  protected level(j: number, x: number, y: number, z: number): void { this.follow(j); euler(this.W[j], x, y, z); }
  /** two bones from joint a over b so that c reaches the place; the joint between points to the pole */
  protected reach(a: number, b: number, c: number, x: number, y: number, z: number, px: number, py: number, pz: number): void {
    this.follow(a); const H = this.P[a], A = hypot(...this.off[b]), C = hypot(...this.off[c]); let dx = x - H[0], dy = y - H[1], dz = z - H[2]; const L = hypot(dx, dy, dz) || 1e-5, R = clamp(L, abs(A - C) + 0.01, (A + C) * 0.998); dx /= L; dy /= L; dz /= L;
    const k = px * dx + py * dy + pz * dz; let ex = px - dx * k, ey = py - dy * k, ez = pz - dz * k; const el = hypot(ex, ey, ez) || 1; ex /= el; ey /= el; ez /= el;
    const ca = clamp((A * A + R * R - C * C) / (2 * A * R), -1, 1), sa = Math.sqrt(1 - ca * ca), ux = dx * ca + ex * sa, uy = dy * ca + ey * sa, uz = dz * ca + ez * sa;
    this.aim(a, b, ux, uy, uz, this.W[this.js[a].parent]); const K = this.P[b]; K[0] = H[0] + ux * A; K[1] = H[1] + uy * A; K[2] = H[2] + uz * A;
    this.aim(b, c, (H[0] + dx * R - K[0]) / C, (H[1] + dy * R - K[1]) / C, (H[2] + dz * R - K[2]) / C, this.W[a]);
    const E = this.P[c]; E[0] = H[0] + dx * R; E[1] = H[1] + dy * R; E[2] = H[2] + dz * R;
  }
  private aim(j: number, next: number, x: number, y: number, z: number, base: Q): void { const o = this.off[next], l = 1 / hypot(o[0], o[1], o[2]); rot(this.u, base, o[0] * l, o[1] * l, o[2] * l); mul(this.W[j], fromTo(this.q, this.u, x, y, z), base); }
  /** point given in the frame of a joint */
  protected from3(j: number, x: number, y: number, z: number, out: M3): M3 { rot(out, this.W[j], x, y, z); const P = this.P[j]; out[0] += P[0]; out[1] += P[1]; out[2] += P[2]; return out; }
  private write(): void {
    const i: Q = this.q;
    for (let j = 0; j < this.js.length; j++) {
      const n = this.nodes[j], pr = this.js[j].parent, w = this.W[j], q = n.rotationQuaternion!;
      if (pr < 0) { n.position.set(this.P[j][0], this.P[j][1], this.P[j][2]); q.set(w[0], w[1], w[2], w[3]); continue; }
      const a = this.W[pr]; i[0] = -a[0]; i[1] = -a[1]; i[2] = -a[2]; i[3] = a[3]; mul(i, i, w); q.set(i[0], i[1], i[2], i[3]);
    }
  }
  protected scale(j: number, x: number, y: number, z: number): void { this.nodes[j].scaling.set(x, y, z); }
  /** walking legs: one phase for all; gives where a foot is relative to its stand. Feet on the ground move exactly against the body */
  protected phase = Math.random();
  private readonly down: boolean[] = [];
  protected stride(leg: number, shift: number, duty: number, rate: number, x: number, z: number, lift: number, out: M3): boolean {
    const q = (this.phase + shift) % 1, on = q < duty, w = this.turn, vx = -this.side - w * z, vz = -this.speed + w * x, T = rate > 1e-3 ? duty / rate : 0, go = smooth(0.03, 0.3, hypot(vx, vz));
    const u = on ? q / duty - 0.5 : 0.5 - smooth(0, 1, (q - duty) / (1 - duty)); out[0] = vx * T * u; out[2] = vz * T * u; out[1] = on ? 0 : lift * sin(PI * ((q - duty) / (1 - duty))) * go;
    if (on && this.down[leg] === false && go > 0.5) this.onStep?.(leg); this.down[leg] = on; return on;
  }
}

// ───────────── surfaces ─────────────
export type Grain = 'chitin' | 'linen' | 'stone';
/** repeating noise */
const cloud = (S: number, seed: number) => (x: number, y: number): number => {
  const h = (i: number, j: number): number => { const v = Math.sin((((i % S) + S) % S) * 127.1 + (((j % S) + S) % S) * 311.7 + seed * 74.7) * 43758.5453; return v - Math.floor(v); };
  const i = Math.floor(x * S), j = Math.floor(y * S), fx = x * S - i, fy = y * S - j, a = fx * fx * (3 - 2 * fx), b = fy * fy * (3 - 2 * fy); return mix(mix(h(i, j), h(i + 1, j), a), mix(h(i, j + 1), h(i + 1, j + 1), a), b);
};
/** height 0..1 and brightness of the grain */
function grain(kind: Grain): (x: number, y: number) => [number, number] {
  const c = [4, 9, 21, 47, 90].map((s, i) => cloud(s, i + kind.length));
  if (kind === 'linen') return (x, y) => { // threads over and under each other, some thicker, some torn
    const N = 34, u = x * N + 0.35 * (c[1](x, y) - 0.5), v = y * N + 0.35 * (c[1](y, x) - 0.5), a = abs(sin(u * PI)), b = abs(sin(v * PI)), over = (Math.floor(u) + Math.floor(v)) & 1, h = over ? a * (0.6 + 0.4 * b) : b * (0.6 + 0.4 * a), n = c[2](x, y) * 0.5 + c[0](x, y) * 0.5; return [h * (0.55 + 0.45 * c[3](x * 1, y)), 0.74 + 0.13 * h + 0.34 * (n - 0.5) - 0.3 * smooth(0.72, 0.9, c[1](x + 0.3, y))];
  };
  if (kind === 'chitin') return (x, y) => { const g = smooth(0.62, 0.86, c[3](x, y)), f = c[2](x, y), s = c[0](x, y); return [0.5 + 0.38 * g + 0.12 * (f - 0.5), 0.8 + 0.22 * (s - 0.5) + 0.12 * g]; };
  return (x, y) => { const f = c[1](x, y) * 0.35 + c[2](x, y) * 0.35 + c[4](x, y) * 0.3, pit = smooth(0.8, 0.93, c[3](x, y)), vein = smooth(0.035, 0, abs(c[0](x, y) * 0.6 + c[1](x, y) * 0.4 - 0.5)), chip = smooth(0.7, 0.8, c[1](x + 0.5, y)); return [0.55 + 0.22 * f - 0.12 * pit - 0.16 * vein - 0.1 * chip, 0.66 + 0.4 * (f - 0.5) + 0.25 * vein + 0.12 * chip - 0.2 * pit]; };
}
function grainMaps(ctx: Ctx, kind: Grain, deep: number): [RawTexture, RawTexture] {
  const S = ctx.lite ? 128 : 256, f = grain(kind), h = new Float32Array(S * S), a = new Uint8Array(S * S * 4), n = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = y * S + x, [e, l] = f(x / S, y / S), c = 255 * clamp(l) ** (1 / 2.2); h[o] = e; a[o * 4] = a[o * 4 + 1] = a[o * 4 + 2] = c; a[o * 4 + 3] = 255; }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = y * S + x, gx = (h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)]) * deep, gy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * deep, l = 127 / hypot(gx, gy, 1); n[o * 4] = 128 - gx * l; n[o * 4 + 1] = 128 - gy * l; n[o * 4 + 2] = 128 + l; n[o * 4 + 3] = 255; }
  return [a, n].map((px) => { const t = RawTexture.CreateRGBATexture(px, S, S, ctx.scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 4; return t; }) as [RawTexture, RawTexture];
}

// ───────────── the factory ─────────────
export interface Design {
  joints: readonly Joint[];
  /** the body; what always glows; cracks that light up in rage */
  build(cell: number): { solid: Sculpt; glow: Geo; crack?: Geo };
  puppet(nodes: readonly TransformNode[]): Puppet;
  /** joints that touch the ground */ feet: readonly number[];
  grain: Grain; deep: number; /** roughness of the four surfaces */ rough: readonly [number, number, number, number]; glow: Color3;
  /** the space it needs in any pose */ bounds: readonly [V3, V3];
}
export class CreatureMeshes {
  readonly parts: Mesh[]; readonly solid: PBRMaterial; readonly glow: PBRMaterial;
  constructor(ctx: Ctx, readonly kind: StoneKind, readonly design: Design) {
    const { scene } = ctx, b = design.build(ctx.lite ? 1.4 : 1), m = (this.solid = new PBRMaterial('guard_' + kind, scene)), g = (this.glow = new PBRMaterial('guard_glow_' + kind, scene));
    m.maxSimultaneousLights = 8; m.metallic = 0; m.roughness = design.rough[0]; m.metallicF0Factor = 0.5; if (design.grain === 'linen') { m.backFaceCulling = false; m.twoSidedLighting = true; }
    g.metallic = 0; g.roughness = 0.6; g.albedoColor = new Color3(0.02, 0.018, 0.015); g.maxSimultaneousLights = 4; g.backFaceCulling = false;
    if (!ctx.headless) {
      [m.albedoTexture, m.bumpTexture] = grainMaps(ctx, design.grain, design.deep);
      const px = new Uint8Array(16); design.rough.forEach((r, i) => px.set([255, r * 255, i === GOLD ? 255 : 0, 255], i * 4));
      const t = RawTexture.CreateRGBATexture(px, 4, 1, scene, false, false, Constants.TEXTURE_NEAREST_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; t.coordinatesIndex = 1;
      m.metallicTexture = t; m.metallic = 1; m.roughness = 1; m.useMetallnessFromMetallicTextureBlue = true; m.useRoughnessFromMetallicTextureGreen = true; m.useRoughnessFromMetallicTextureAlpha = false;
    }
    this.parts = [b.solid.toMesh(kind + '_solid', ctx, m), b.glow.toMesh(kind + '_glow', ctx, g)]; if (b.crack) this.parts.push(b.crack.toMesh(kind + '_crack', ctx, g));
    for (const p of this.parts) { p.setEnabled(false); p.isPickable = false; }
  }
}
export class Creature implements Body {
  readonly root: TransformNode; readonly meshes: Mesh[] = []; readonly solid: Mesh[] = []; readonly rig: Puppet; readonly nodes: TransformNode[] = [];
  private readonly lights: [PBRMaterial, 'shine' | 'crack'][] = [];
  constructor(ctx: Ctx, private made: CreatureMeshes, scale: number) {
    const { scene } = ctx, { design, kind } = made, js = design.joints, bones: Bone[] = [], skeleton = new Skeleton('guardSkeleton', 'guardSkeleton', scene); skeleton.useTextureToStoreBoneMatrices = true;
    this.root = new TransformNode('guard_' + kind, scene); this.root.scaling.setAll(scale);
    js.forEach((j, i) => {
      const n = new TransformNode('guard_' + j.name, scene), o = j.parent < 0 ? j.at : sub(j.at, js[j.parent].at); n.parent = j.parent < 0 ? this.root : this.nodes[j.parent]; n.position.set(o[0], o[1], o[2]); n.rotationQuaternion = Quaternion.Identity();
      const b = new Bone(j.name, skeleton, j.parent < 0 ? null : bones[j.parent], Matrix.Translation(o[0], o[1], o[2])); b.linkTransformNode(n); this.nodes[i] = n; bones[i] = b;
    });
    const box = new BoundingInfo(new Vector3(...design.bounds[0]), new Vector3(...design.bounds[1]));
    for (const p of made.parts) {
      const m = p.clone(p.name, this.root); m.setEnabled(true); m.skeleton = skeleton; m.numBoneInfluencers = 4; m.isPickable = false; m.receiveShadows = true; m.setBoundingInfo(new BoundingInfo(box.minimum, box.maximum)); this.meshes.push(m);
      if (/_solid$/.test(p.name)) { this.solid.push(m); continue; }
      const g = made.glow.clone(p.name + '_own') as PBRMaterial; g.emissiveColor = Color3.Black(); m.material = g; this.lights.push([g, /_crack$/.test(p.name) ? 'crack' : 'shine']);
    }
    this.rig = design.puppet(this.nodes);
  }
  update(dt: number, p: BeastPose): void { this.rig.update(dt, p); for (const [m, k] of this.lights) this.made.design.glow.scaleToRef(this.rig[k], m.emissiveColor); }
  /** the bodies are the same at every quality, only their materials change with the scene */
  setQuality(_: Quality): void {}
  dispose(): void { this.meshes[0]?.skeleton?.dispose(); for (const [m] of this.lights) m.dispose(); }
  near(_: boolean): void {}
  at(j: number, out = new Vector3()): Vector3 { this.nodes[j].computeWorldMatrix(true); return out.copyFrom(this.nodes[j].getAbsolutePosition()); }
  foot(leg: number, out?: Vector3): Vector3 { return this.at(this.made.design.feet[leg], out); }
}
