import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Material } from '@babylonjs/core/Materials/material';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { MaterialLibrary, MatName } from '../../core/contracts';
import { Kit, clamp, lerp, noise3, rng, smooth, spline, type Geo, type V3 } from '../Geometry';
import type { PropPart } from '../PropsBuilder';
import { chain, shard } from './mechanisms';
import { stone, vary } from './stone';
import { sun } from './sun';
import { vines } from './nature';

const TAU = Math.PI * 2;
/** what is left of the paint */
const RED: V3 = [0.42, 0.12, 0.075], TEAL: V3 = [0.14, 0.4, 0.34], PALE: V3 = [0.85, 0.76, 0.58];
export const JADE = new Color3(0.03, 0.5, 0.26), AMBER = new Color3(1, 0.5, 0.1);

/** opening in a wall: centre, sill, width, height, all in the wall plane */
export interface Hole { a: number; y: number; w: number; h: number }
export interface Rect { x: number; y: number; w: number; h: number }
/** cuts a wall (centre x = 0, foot y = 0) into rectangles round its openings */
export function cutWall(w: number, h: number, holes: readonly Hole[]): Rect[] {
  const out: Rect[] = [], cols = [...new Set([-w / 2, w / 2, ...holes.flatMap((q) => [q.a - q.w / 2, q.a + q.w / 2])])].filter((x) => x >= -w / 2 - 1e-6 && x <= w / 2 + 1e-6).sort((a, b) => a - b);
  const rect = (x0: number, x1: number, y0: number, y1: number) => { if (x1 - x0 > 0.02 && y1 - y0 > 0.02) out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 }); };
  for (let i = 0; i + 1 < cols.length; i++) {
    const c = (cols[i] + cols[i + 1]) / 2, inside = holes.filter((q) => Math.abs(q.a - c) < q.w / 2).sort((a, b) => a.y - b.y);
    let y = 0;
    for (const q of inside) { rect(cols[i], cols[i + 1], y, q.y); y = q.y + q.h; }
    rect(cols[i], cols[i + 1], y, h);
  }
  return out;
}

export interface WallOpts { w: number; h: number; seed: number; tone: V3; holes?: readonly Hole[]; /** average stone height */ course?: number; moss?: number; /** heights of painted friezes */ bands?: readonly number[]; /** places of the buttresses and their height */ ribs?: readonly number[]; ribH?: number; mat?: MatName }

/** chamfered block of 24 points: ledges, piers and pillars are made of hundreds */
function brick(g: Geo, w: number, h: number, d: number, r: () => number, o: { bevel?: number; ao?: number } = {}): void {
  vary(g.begin(50), r);
  const long = Math.max(w, d), one = long < 2.6;
  if (Math.min(w, d) < 1.6 && (h < 1.6 || long < 1.6)) { if (one || w >= d) g.ou += 64; if (one || w < d) g.ov += 64; }
  const b = Math.min(o.bevel ?? 0.05, w * 0.3, h * 0.3, d * 0.3), H = [w / 2, h / 2, d / 2], R = g.r, G = g.g, B = g.b, dark = 1 - (o.ao ?? 0.2), pts: V3[] = [], ids: number[] = [];
  // point 3 * corner + k lies on the face across axis k
  for (let c = 0; c < 8; c++) {
    const cut = b * (r() > 0.75 ? 1.9 : 0.8 + 0.4 * r()), sg = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1], l = sg[1] < 0 ? dark : 1;
    g.tint(R * l, G * l, B * l);
    for (let k = 0; k < 3; k++) { const q = sg.map((s, i) => s * (H[i] - (i === k ? 0 : cut))) as V3; pts.push(q); ids.push(g.v(...q)); }
  }
  g.tint(R, G, B);
  const put = (l: number[]) => { // turns the polygon outwards: the block is convex and lies round the origin
    const [p, q, t] = l.map((i) => pts[i]), ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], tx = t[0] - p[0], ty = t[1] - p[1], tz = t[2] - p[2];
    if ((uy * tz - uz * ty) * p[0] + (uz * tx - ux * tz) * p[1] + (ux * ty - uy * tx) * p[2] < 0) l.reverse();
    if (l.length === 3) g.tri(ids[l[0]], ids[l[1]], ids[l[2]]); else g.quad(ids[l[0]], ids[l[1]], ids[l[2]], ids[l[3]]);
  };
  for (let k = 0; k < 3; k++) {
    const e = 1 << ((k + 1) % 3), f = 1 << ((k + 2) % 3), n = 1 << k;
    for (const m of [0, n]) put([m, m | e, m | e | f, m | f].map((c) => 3 * c + k));
    // edges along axis k, between the faces across the other two
    for (const c of [0, e, f, e | f]) put([3 * c + ((k + 1) % 3), 3 * (c | n) + ((k + 1) % 3), 3 * (c | n) + ((k + 2) % 3), 3 * c + ((k + 2) % 3)]);
  }
  for (let c = 0; c < 8; c++) put([3 * c, 3 * c + 1, 3 * c + 2]);
}

/** courses of rough stones on the rectangle p of the plane z = 0, seen from -z; a dozen points a stone, rounded by their normals. `foot` = the wall stands on the floor here */
function masonry(g: Geo, p: Rect, H: number, seed: number, course: number, moss: number, T: V3): void {
  const r = rng(seed), sd = seed % 89, n = Math.max(1, Math.round(p.h / course)), ys = [0], X0 = p.x - p.w / 2, X1 = p.x + p.w / 2, Y0 = p.y - p.h / 2, foot = Y0 < 0.01;
  for (let i = 0; i < n; i++) ys.push(ys[i] + 0.6 + r() * 0.85 + (i === 0 && foot ? 0.35 : 0));
  const wob = (x: number, y: number) => 0.14 * noise3(x * 0.3, y * 0.25, 7, sd) * smooth(Y0, Y0 + 1.2, y) * smooth(Y0 + p.h, Y0 + p.h - 1.2, y);
  for (let j = 0; j < n; j++) {
    const a = Y0 + (ys[j] / ys[n]) * p.h, b = Y0 + (ys[j + 1] / ys[n]) * p.h, base = foot && j === 0;
    for (let u = X0 - (j % 2 ? 0 : r() * 0.4 * course); u < X1 - 0.01;) {
      let e = u + (b - a) * lerp(0.8, 2.7, r() * lerp(0.6, 1, r()));
      if (X1 - e < 0.5 * course) e = X1;
      const l = Math.max(u, X0), c = (l + e) / 2, m = (a + b) / 2; u = e;
      const gone = !base && r() < 0.035, out = gone ? -0.26 : base ? 0.1 : (r() - 0.45) * 0.16, gap = 0.01 + r() * r() * 0.035, bv = 0.025 + r() * 0.05, tilt = (r() - 0.5) * 0.05;
      const green = clamp(0.62 * smooth(0.12, 0.42, noise3(c * 0.23, m * 0.3, seed * 0.07, sd) + moss * 0.35) * (0.6 + 0.4 * r()) + moss * 0.5 * r() * smooth(H * 0.5, 0, m), 0, 0.8);
      const L = (0.72 + r() * 0.4) * (gone ? 0.42 : 1) * lerp(0.72, 1, smooth(0, 1.6, m)), t = 0.94 + r() * 0.12;
      const paint = (q: number) => g.tint(q * L * T[0] * lerp(1, 0.56, green) * t, q * L * T[1] * lerp(1, 0.66, green), q * L * T[2] * lerp(1, 0.52, green) * (2 - t));
      g.offset(r(), r()).begin(80);
      const q = ([[l + gap, a + gap, 1, 1], [l + gap, b - gap, 1, -1], [e - gap, b - gap, -1, -1], [e - gap, a + gap, -1, 1]] as const).map(([x, y, sx, sy]) => ({ x, y: y + wob(x, y), sx, sy, ch: r() > 0.72 ? 0.05 + r() * 0.18 : r() * 0.04 }));
      paint(0.42); const back = q.map((v) => g.v(v.x, v.y, 0.4));
      paint(0.88); const rim = q.map((v) => g.v(v.x + v.sx * v.ch * 0.5, v.y + v.sy * v.ch * 0.5, bv + v.ch * 0.6 - out));
      paint(1.02); const top = q.map((v) => g.v(v.x + v.sx * (bv + v.ch * 0.8), v.y + v.sy * (bv + v.ch * 0.8), -out - tilt * v.sx - r() * 0.03));
      g.quad(top[0], top[1], top[2], top[3]);
      for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; g.quad(rim[i], rim[k], top[k], top[i]); g.quad(back[i], back[k], rim[k], rim[i]); }
    }
  }
}

/** relief bar seen from -z, z = distance from the wall plane */
function slat(g: Geo, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number): void {
  const b = Math.min(0.025, (z1 - z0) * 0.5), v = (x: number, y: number, z: number) => g.v(x, y, -z);
  const A = [v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0), v(x1, y0, z0)], B = [v(x0 + b, y0 + b, z1), v(x0 + b, y1 - b, z1), v(x1 - b, y1 - b, z1), v(x1 - b, y0 + b, z1)];
  g.quad(B[0], B[1], B[2], B[3]);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad(A[i], A[j], B[j], B[i]); }
}
const bead = (g: Geo, x: number, y: number, z: number, r: number): void => { g.push(x, y, z, -Math.PI / 2).begin(60).lathe([[r, 0], [r * 0.8, r * 0.55], [0, r * 0.8]], 8).pop(); };

export const SIGNS = 6;
/** the six signs of the days, inlaid: sun, water, serpent, maize, eye, stairs. In the xy plane seen from -z, fits a circle of radius 1 times `s` */
export function sign(g: Geo, kind: number, s: number): void {
  const D = 0.12;
  g.push(0, 0, 0, 0, 0, 0, s, s, s);
  const bar = (x: number, y: number, w: number, h: number, a = 0) => { g.push(x, y, -D / 2, 0, 0, a).begin(25).box(w, h, D, { bevel: 0.03, ao: 0 }).pop(); };
  const disc = (x: number, y: number, r0: number, r1: number) => { g.push(x, y, 0, -Math.PI / 2).begin(35).lathe([[r1, 0], [r1, D * 0.7], [r1 - 0.04, D], [Math.max(0, r0 + 0.04), D], [Math.max(0, r0), D * (r0 ? 0.7 : 1.15)], [Math.max(0, r0), 0]], 24).pop(); };
  const rope = (p: V3[], r: number) => { g.begin(60).tube(p, r, 7); };
  if (kind === 0) { disc(0, 0, 0, 0.4); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; bar(Math.sin(a) * 0.72, Math.cos(a) * 0.72, 0.15, 0.4, -a); } }
  if (kind === 1) for (const y of [0.5, 0, -0.5]) { const p: V3[] = []; for (let i = 0; i <= 18; i++) p.push([lerp(-0.85, 0.85, i / 18), y + 0.17 * Math.sin((i / 18) * TAU * 1.5), -0.06]); rope(p, 0.095); }
  if (kind === 2) { const p: V3[] = []; for (let i = 0; i <= 30; i++) { const t = i / 30, a = t * TAU * 1.75, r = lerp(0.12, 0.72, t); p.push([Math.sin(a) * r, Math.cos(a) * r, -0.06]); } rope(p, 0.1); const e = p[30]; g.push(e[0] - 0.05, e[1] + 0.12, -0.07, 0, 0, 0.3).begin(40).ellipsoid(0.16, 0.24, 0.12, 10, 6).pop(); }
  if (kind === 3) { bar(0, -0.1, 0.11, 1.6); for (const d of [-1, 1]) for (const [y, l] of [[-0.45, 0.8], [0, 0.62]] as const) { const p: V3[] = []; for (let i = 0; i <= 8; i++) { const t = i / 8; p.push([d * l * t, y + 0.55 * Math.sin(t * 2.4) * l, -0.06]); } rope(p, 0.075); } g.push(0, 0.66, -0.06).begin(40).ellipsoid(0.2, 0.32, 0.13, 10, 7).pop(); }
  if (kind === 4) { const p: V3[] = []; for (let i = 0; i <= 32; i++) { const a = ((i % 32) / 32) * TAU; p.push([Math.sin(a) * 0.92, Math.cos(a) * 0.5 * Math.pow(Math.abs(Math.cos(a)), 0.4) + 0, -0.06]); } rope(p, 0.075); disc(0, 0, 0.17, 0.33); disc(0, 0, 0, 0.1); }
  if (kind === 5) for (const [y, w] of [[-0.6, 1.7], [-0.25, 1.24], [0.1, 0.8], [0.45, 0.36]] as const) bar(0, y, w, 0.29);
  g.pop();
}

/** Interior of the pyramid: masonry, vaults, doors, the stone calendar. Everything looks towards -z, origin bottom centre unless stated. */
export class HeartProps {
  private private = 0;
  constructor(private readonly scene: Scene, private readonly mats: MaterialLibrary) {}
  private node(name: string, parent: TransformNode | null = null): TransformNode { const n = new TransformNode(name, this.scene); n.parent = parent; return n; }
  private part(name: string, fill: (k: Kit) => void, parent: TransformNode | null = null): PropPart {
    const root = this.node(name, parent), k = new Kit(this.scene, this.mats);
    fill(k);
    return { root, meshes: k.flush(name, root) };
  }
  jade(glow = 0.5): Material { return this.mats.crystal(JADE, glow); }
  amber(glow = 0.6): Material { return this.mats.crystal(AMBER, glow); }

  /** inside face of a room, plane at z = 0; buttresses stand up to .6 m into the room */
  wall(o: WallOpts): PropPart {
    const holes = o.holes ?? [], r = rng(o.seed);
    return this.part('heartWall', (k) => {
      const g = k.g('ashlar'), W0: V3 = [0.5, 0.52, 0.52], moss = o.moss ?? 0.1;
      cutWall(o.w, o.h, holes).forEach((p, i) => {
        masonry(g, p, o.h, o.seed + i * 17, o.course ?? 0.86, moss, W0);
        // creepers on the larger faces
        if (p.h > 2.6 && p.w > 2.4) for (let q = 0; q < Math.ceil(p.w / 10); q++) {
          if (r() > 0.2 + moss) continue;
          const W = Math.min(p.w * 0.9, lerp(2, 5.5, r())), c = p.x + (r() - 0.5) * (p.w - W), L = Math.min(9, lerp(0.35, 0.9, r()) * p.h), y = p.y + p.h / 2 - 0.1;
          for (const t of [k.g('leaf'), k.g('bark')]) t.push(c, y, -0.1);
          vines(k.g('leaf'), k.g('bark'), { width: W, length: L, count: 0, seed: o.seed + i * 13 + q * 7 }, [c, y - L * 0.4, 14, 0.55]);
          for (const t of [k.g('leaf'), k.g('bark')]) t.pop();
        }
        const end = (x: number) => (Math.abs(Math.abs(x) - o.w / 2) < 0.01 ? 0.9 : 0.05), x0 = p.x - p.w / 2 - end(p.x - p.w / 2), x1 = p.x + p.w / 2 + end(p.x + p.w / 2), y0 = p.y - p.h / 2 - 0.05, y1 = p.y + p.h / 2 + 0.05;
        g.tint(0.12).begin(20).face([x0, y0, 0.42], [x0, y1, 0.42], [x1, y1, 0.42], [x1, y0, 0.42]) // dark core behind the open joints, round the corners of the room
          .face([x1, y0, 0.46], [x1, y1, 0.46], [x0, y1, 0.46], [x0, y0, 0.46]).tint(1); // its back stops the sun that comes down behind the wall
      });
      g.multiply(o.tone);
      const H = 1.05, M = 1.75, n = Math.max(1, Math.floor(o.w / M)), m = o.w / n, free = (x0: number, x1: number, y0: number, y1: number) => holes.every((q) => x1 < q.a - q.w / 2 - 0.1 || x0 > q.a + q.w / 2 + 0.1 || y1 < q.y || y0 > q.y + q.h + 0.35);
      const T = o.tone;
      for (const y of o.bands ?? []) {
        g.push(0, y, 0).begin(25);
        for (let i = 0; i < n; i++) {
          const x = -o.w / 2 + i * m, fade = lerp(0.6, 1.1, r()), grime = lerp(0.6, 1, r()), dir = i % 2, u = m * 0.09;
          if (!free(x, x + m, y - 0.3, y + H + 0.3)) continue;
          for (const [a, b, z] of [[-0.24, -0.02, 0.24], [H + 0.02, H + 0.26, 0.27]] as const) { g.offset(r(), r()).tint(PALE[0] * T[0] * 0.62 * grime, PALE[1] * T[1] * 0.62 * grime, PALE[2] * T[2] * 0.62 * grime); if (r() > 0.08) slat(g, x + 0.01, a, x + m - 0.01, b, 0, z - r() * 0.03); }
          if (r() < 0.13) continue; // fallen panels
          const c = i % 4 < 2 ? RED : TEAL;
          g.offset(r(), r()).tint(c[0] * fade, c[1] * fade, c[2] * fade); slat(g, x + 0.015, 0, x + m - 0.015, H, 0.02, 0.13);
          g.tint(PALE[0] * grime * T[0], PALE[1] * grime * T[1], PALE[2] * grime * T[2]);
          const s = (a: number, b: number, d: number, e: number) => { const X0 = dir ? m - d * u : a * u, X1 = dir ? m - a * u : d * u; slat(g, x + X0, b * H, x + X1, e * H, 0.1, 0.22); };
          s(0.7, 0.12, 1.7, 0.88); s(1.7, 0.74, 5.2, 0.88); s(4.2, 0.36, 5.2, 0.74); s(2.8, 0.36, 4.2, 0.5); s(6.1, 0.12, 10.4, 0.28); s(7.4, 0.28, 10.4, 0.46); s(8.7, 0.46, 10.4, 0.64);
        }
        g.pop();
      }
      const au = k.g('gold'), RH = o.ribH ?? o.h;
      for (const x of o.ribs ?? []) {
        const c = Math.max(2, Math.round(RH / 1.35));
        for (let i = 0; i < c; i++) {
          const t = i / c, w = lerp(1.5, 1.05, t) * (i === 0 ? 1.18 : i === c - 1 ? 1.25 : 1), d = lerp(0.62, 0.42, t) * (i === c - 1 ? 1.25 : 1), h = RH / c;
          g.push(x + (r() - 0.5) * 0.04, (i + 0.5) * h, 0.2 - d / 2); brick(g, w, h - 0.02, d + 0.4, r, { bevel: 0.06, ao: i ? 0.1 : 0.4 });
          g.pop();
          if (i === c - 1) { au.push(x, (i + 0.5) * h, -d + 0.02).begin(30).tint(0.8).box(w * 0.5, h * 0.16, 0.08, { bevel: 0.02, ao: 0 }).pop(); }
        }
      }
      g.tint(1); au.tint(1);
    });
  }

  /** solid block of masonry standing on its base, w x h x d with a flat top; origin bottom centre. `faces` = sides one can see */
  mass(o: { w: number; h: number; d: number; seed: number; tone: V3; course?: number; faces?: string }): PropPart {
    return this.part('mass', (k) => {
      const g = k.g('ashlar'), T: V3 = [0.5, 0.52, 0.52];
      for (const [f, a, w, d] of [['s', 0, o.w, o.d], ['e', -Math.PI / 2, o.d, o.w], ['n', Math.PI, o.w, o.d], ['w', Math.PI / 2, o.d, o.w]] as const) {
        if (!(o.faces ?? 'nsew').includes(f)) continue;
        g.push(0, 0, 0, 0, a).push(0, 0, -d / 2 + 0.12); masonry(g, { x: 0, y: o.h / 2, w: w - 0.1, h: o.h }, o.h, o.seed + a * 10 | 0, o.course ?? 1.1, 0.25, T); g.pop().pop();
      }
      g.offset(o.seed * 0.37 % 1, 0.2).begin(25).tint(0.9 * T[0], 0.9 * T[1], 0.9 * T[2]).face([-o.w / 2, o.h, -o.d / 2], [-o.w / 2, o.h, o.d / 2], [o.w / 2, o.h, o.d / 2], [o.w / 2, o.h, -o.d / 2]);
      g.multiply(o.tone); g.tint(1);
    });
  }
  /** shallow bronze pan of embers on a stepped stone; `y` of the flames = 1.15 x size */
  pan(o: { size: number; tone: V3; seed: number }): PropPart {
    const S = o.size, r = rng(o.seed);
    return this.part('pan', (k) => {
      const g = k.g('ashlar'), b = k.g('bronze'), i = k.g('iron');
      for (const [y, w, h] of [[0.12, 1.5, 0.24], [0.42, 1.05, 0.36], [0.68, 1.3, 0.16]] as const) { g.push(0, y * S, 0, 0, 0.785 * +(w < 1.1)); brick(g, w * S, h * S, w * S, r, { bevel: 0.05 * S }); g.pop(); }
      g.multiply(o.tone);
      b.begin(45).lathe([[0.3 * S, 0.76 * S], [0.7 * S, 0.88 * S], [0.98 * S, 1.12 * S], [1.02 * S, 1.12 * S], [0.94 * S, 1.06 * S], [0, 0.96 * S]], 20);
      for (let q = 0; q < 12; q++) { const a = q * 2.4, d = 0.62 * S * Math.sqrt(q / 12); i.push(Math.sin(a) * d, 1.06 * S, Math.cos(a) * d, q, a).tint(0.25, 0.14, 0.1).begin(30).ellipsoid(0.17 * S, 0.12 * S, 0.15 * S, 5, 3).pop(); }
      i.tint(1);
    });
  }

  /** corbelled vault over a w x d room, y = 0 at the springing: `steps` rings of stone, each `inset` further in, then a flat lid. Holes in the lid get a chimney. */
  roof(o: { w: number; d: number; steps: number; rise: number; inset: number; seed: number; tone: V3; holes?: readonly { x: number; z: number; w: number; d: number }[]; chimney?: number }): PropPart {
    const r = rng(o.seed), { w, d, steps: n, rise, inset } = o;
    return this.part('heartRoof', (k) => {
      const g = k.g('ashlar');
      /** only the faces one can see from below: the underside and the sides named (n, s, e, w), with a worn edge between them */
      const block = (x: number, y: number, z: number, a: number, h: number, b: number, sides: string, dark = false) => {
        vary(g.begin(35), r); if (dark) g.tint(0.1); g.ou += 64; g.ov += 64;
        const c = 0.04 + 0.07 * r() * r(), X = a / 2 - 0.012, Z = b / 2 - 0.012, t = h / 2, sag = 0.03 * r();
        g.push(x, y - sag, z);
        const on = (q: string) => +sides.includes(q), x0 = -X + c * on('w'), x1 = X - c * on('e'), z0 = -Z + c * on('s'), z1 = Z - c * on('n');
        g.face([x0, -t, z0], [x1, -t, z0], [x1, -t, z1], [x0, -t, z1]);
        const up = (p: V3, q: V3, dx: number, dz: number) => { // edge p → q of the underside, chamfer, then up the side
          const e = (v: V3, yy: number): V3 => [v[0] + dx * c, yy, v[2] + dz * c];
          g.face(q, p, e(p, -t + c), e(q, -t + c)); g.face(e(q, -t + c), e(p, -t + c), e(p, t), e(q, t));
        };
        if (on('s')) up([x0, -t, z0], [x1, -t, z0], 0, -1);
        if (on('e')) up([x1, -t, z0], [x1, -t, z1], 1, 0);
        if (on('n')) up([x1, -t, z1], [x0, -t, z1], 0, 1);
        if (on('w')) up([x0, -t, z1], [x0, -t, z0], -1, 0);
        g.pop();
      };
      for (let i = 0; i < n; i++) {
        const a = w / 2 - i * inset, b = d / 2 - i * inset, y = (i + 0.5) * rise, th = inset + 0.75;
        for (const s of [-1, 1]) {
          // one dark piece behind every row, so that no joint shows the sky
          block(0, y + 0.08, s * (b - inset + th / 2 + 0.14), 2 * a + 2, rise + 0.1, th, s > 0 ? 's' : 'n', true); block(s * (a - inset + th / 2 + 0.14), y + 0.08, 0, th, rise + 0.1, 2 * b + 2, s > 0 ? 'w' : 'e', true);
          const nx = Math.max(1, Math.round((2 * a + 1.4) / 2.7)), nz = Math.max(1, Math.round((2 * b) / 2.7));
          for (let j = 0; j < nx; j++) { const l = (2 * a + 1.4) / nx, e = r() * 0.12; block(-a - 0.7 + (j + 0.5) * l, y, s * (b - inset + th / 2 - e), l - 0.03, rise + 0.02, th, s > 0 ? 's' : 'n'); }
          for (let j = 0; j < nz; j++) { const l = (2 * b) / nz, e = r() * 0.12; block(s * (a - inset + th / 2 - e), y, -b + (j + 0.5) * l, th, rise + 0.02, l - 0.03, s > 0 ? 'w' : 'e'); }
        }
      }
      // lid of long slabs across the narrow side
      const a = w / 2 - n * inset + 0.3, b = d / 2 - n * inset + 0.3, y = n * rise + 0.45, along = a <= b, L = along ? a : b, M = along ? b : a, m = Math.max(1, Math.round((2 * M) / 2.2));
      for (let j = 0; j < m; j++) {
        const c = -M + ((j + 0.5) * 2 * M) / m, wd = (2 * M) / m;
        let cuts: [number, number][] = [[-L, L]];
        for (const h of o.holes ?? []) {
          const hc = along ? h.z : h.x, hw = along ? h.d : h.w, lc = along ? h.x : h.z, lw = along ? h.w : h.d;
          if (Math.abs(hc - c) < (hw + wd) / 2 - 0.05) cuts = cuts.flatMap(([p, q]) => [[p, Math.min(q, lc - lw / 2)], [Math.max(p, lc + lw / 2), q]] as [number, number][]).filter(([p, q]) => q - p > 0.15);
        }
        for (const [p, q] of cuts) { const dy = r() * 0.1; block(along ? (p + q) / 2 : c, y - dy, along ? c : (p + q) / 2, along ? q - p : wd - 0.02, 0.9, along ? wd - 0.02 : q - p, 'nsew'); }
      }
      // dark lid above, so that no joint lets the daylight in
      g.tint(0.1).begin(20);
      const H = o.holes ?? [], Y = y + 0.42, xs = [...new Set([-w / 2 - 1.2, w / 2 + 1.2, ...H.flatMap((h) => [h.x - h.w / 2 - 0.3, h.x + h.w / 2 + 0.3])])].sort((p, q) => p - q), zs = [...new Set([-d / 2 - 1.2, d / 2 + 1.2, ...H.flatMap((h) => [h.z - h.d / 2 - 0.3, h.z + h.d / 2 + 0.3])])].sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) {
        const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
        if (H.some((h) => Math.abs(cx - h.x) < h.w / 2 + 0.3 && Math.abs(cz - h.z) < h.d / 2 + 0.3)) continue;
        g.push(cx, Y, cz).box(xs[i + 1] - xs[i], 0.12, zs[j + 1] - zs[j], { bevel: 0.01, ao: 0 }).pop();
      }
      g.tint(1);
      const C = o.chimney ?? 5;
      for (const h of H) for (const s of [-1, 1]) for (let c = 0; c < Math.round(C / 1.2); c++) {
        const yy = Y + (c + 0.5) * 1.2 - 0.4, e = r() * 0.08;
        block(h.x + s * (h.w / 2 + 0.35 + e), yy, h.z, 0.7, 1.22, h.d + 1.4, s > 0 ? 'w' : 'e');
        block(h.x, yy, h.z + s * (h.d / 2 + 0.35 + e), h.w + 0.1, 1.22, 0.7, s > 0 ? 's' : 'n');
      }
      g.multiply(o.tone);
    });
  }

  /** frame of a passage w x h through a wall `depth` thick (along z), with a slot in the middle for the leaves. Outer width w + 1.4, the lintel ends at h + .9 */
  portal(o: { width: number; height: number; depth: number; seed: number; tone: V3; plain?: boolean; glow?: number }): PropPart {
    const { width: w, height: h, depth: D } = o, r = rng(o.seed), slot = 0.6;
    return this.part('heartPortal', (k) => {
      const g = k.g('ashlar'), a = w / 2, lay = (D - (o.plain ? 0 : slot)) / 2 + 0.16, n = Math.max(3, Math.round(h / 0.95));
      for (const s of [-1, 1]) {
        const z = s * ((o.plain ? 0 : slot / 2) + lay / 2 - (o.plain ? 0.08 : 0));
        for (const e of [-1, 1]) for (let i = 0; i < n; i++) { const y = ((i + 0.5) * h) / n, q = r() * 0.03; g.push(e * (a + 0.35 + q), y, z); brick(g, 0.7, h / n - 0.012, lay, r, { bevel: 0.035, ao: i ? 0.05 : 0.35 }); g.pop(); }
        for (let i = 0; i < 2; i++) { g.push(0, h + 0.225 + i * 0.44, z + s * i * 0.05); brick(g, w + 1.44 - i * 0.5, 0.45, lay + i * 0.1, r, { bevel: 0.05, ao: 0 }); g.pop(); }
      }
      // ceiling and cheeks of the slot, dark
      g.tint(0.14).begin(20).push(0, h + 0.5, 0).box(w + 1.3, 0.9, D * 0.9, { bevel: 0.01, ao: 0 }).pop();
      g.multiply(o.tone);
      // crown of steps over the lintel on both sides, a jade eye in the middle
      const j = k.g(this.jade(o.glow ?? 0.8)), au = k.g('gold');
      for (const s of [-1, 1]) for (const q of [au, j]) q.push(0, 0, s * (D / 2 + 0.14), 0, s > 0 ? Math.PI : 0);
      for (let q = 0; q < 2; q++) {
        for (const [x, y, c, b] of [[0, h + 0.68, w * 0.62, 0.1], [0, h + 0.24, w + 0.5, 0.06]] as const) au.push(x, y, -0.06).begin(30).tint(0.85).box(c, b, 0.1, { bevel: 0.02, ao: 0 }).pop();
        for (let i = -2; i <= 2; i++) bead(j, i * w * 0.13, h + 0.45, -0.02, i ? 0.075 : 0.15);
        au.pop(); j.pop();
      }
      au.tint(1); g.tint(1);
    });
  }

  /** two stone leaves with a stepped joint and a golden sun over it, seen from both sides; setOpen slides them into the slot of the portal. .46 m thick */
  door(o: { width: number; height: number; seed: number; tone: V3; sign: number }): PropPart & { setOpen(t: number): void } {
    const root = this.node('heartDoor'), { width: W, height: H } = o, w = W / 2, n = 6, step = [0, 0.22, 0.44, 0.44, 0.22, 0].map((q) => q * Math.min(1, w * 0.6));
    const leaves = [-1, 1].map((s) => this.part('heartLeaf', (k) => {
      const g = k.g('ashlar'), rel = k.g('relief'), au = k.g('gold'), j = k.g(this.jade(0.6)), r = rng(o.seed + s);
      for (let i = 0; i < n; i++) {
        // the joint runs in steps: one leaf reaches over the middle where the other one gives way
        const x0 = -s * step[i] * (i < n / 2 ? 1 : -1) * 1, inner = x0, l = w - s * inner, y = ((i + 0.5) * H) / n;
        g.push(inner + (s * l) / 2, y, 0); brick(g, l - 0.012, H / n - 0.01, 0.4, r, { bevel: 0.03, ao: 0.1 }); g.pop();
      }
      g.multiply(o.tone);
      for (const f of [-1, 1]) {
        rel.push(s * w * 0.62, H * 0.2, f * 0.17).begin(30).tint(0.75 * o.tone[0], 0.72 * o.tone[1], 0.6 * o.tone[2]).box(w * 0.62, H * 0.26, 0.12, { bevel: 0.03, ao: 0.1 }).pop();
        rel.push(s * w * 0.62, H * 0.86, f * 0.17).begin(30).box(w * 0.62, H * 0.18, 0.12, { bevel: 0.03, ao: 0.1 }).pop();
        for (const y of [H * 0.03, H * 0.36, H * 0.74, H * 0.97]) au.push(s * w * 0.55, y, f * 0.2).begin(30).tint(0.8).box(w * 0.86, 0.07, 0.07, { bevel: 0.015, ao: 0 }).pop();
        for (let i = 0; i < 3; i++) { j.push(0, 0, f * 0.2, 0, f > 0 ? Math.PI : 0); bead(j, -f * s * w * (0.35 + i * 0.27), H * 0.36 + 0.14, 0, 0.055); j.pop(); }
        const y = H * 0.55, R = Math.min(w * 0.72, H * 0.17);
        for (const q of [au, g]) q.push(0, y, f * 0.19, 0, f > 0 ? Math.PI : 0);
        const right = f > 0 ? s < 0 : s > 0;
        g.tint(0.5 * o.tone[0], 0.5 * o.tone[1], 0.45 * o.tone[2]);
        sun(k, R, { a0: right ? 0 : Math.PI, a1: right ? Math.PI : TAU, rays: 16, gold: 'gold', stone: 'ashlar', depth: 0.1, lod: 0.6 });
        au.pop(); g.pop();
      }
      g.tint(1); au.tint(1); rel.tint(1);
    }, root));
    return { root, meshes: leaves.flatMap((l) => l.meshes), setOpen: (t) => leaves.forEach((l, i) => { l.root.position.x = (i * 2 - 1) * (w + 0.34) * clamp(t, 0, 1); }) };
  }

  /** square pillar with a stepped foot, painted shaft and a head that widens in steps; foot and head 1.5 x size wide */
  pier(o: { height: number; size: number; seed: number; tone: V3; broken?: boolean }): PropPart {
    const { height: H, size: S } = o, r = rng(o.seed);
    return this.part('pier', (k) => {
      const g = k.g('ashlar'), rel = k.g('relief'), au = k.g('gold');
      const cube = (y0: number, y1: number, w: number) => { g.push(0, (y0 + y1) / 2, 0, 0, (r() - 0.5) * 0.02); brick(g, w, y1 - y0 - 0.01, w, r, { bevel: 0.05, ao: y0 < 0.5 ? 0.3 : 0.05 }); g.pop(); };
      const f = S * 0.28, y1 = o.broken ? H : H - f * 3;
      cube(0, f, S * 1.5); cube(f, f * 2, S * 1.26);
      const n = Math.max(1, Math.round((y1 - f * 2) / (S * 1.15)));
      for (let i = 0; i < n; i++) cube(lerp(f * 2, y1, i / n), lerp(f * 2, y1, (i + 1) / n), S * (0.98 + 0.03 * r()));
      if (!o.broken) { cube(y1, y1 + f, S * 1.16); cube(y1 + f, y1 + 2 * f, S * 1.34); cube(y1 + 2 * f, H, S * 1.5); }
      g.multiply(o.tone);
      const c = (f * 2 + y1) / 2, h = Math.min(y1 - f * 2 - 0.5, S * 2.4);
      if (h > 0.6) for (let i = 0; i < 4; i++) {
        rel.push(0, c, 0, 0, (i * Math.PI) / 2).push(0, 0, -S * 0.5).begin(30).tint(0.85 * o.tone[0], 0.78 * o.tone[1], 0.6 * o.tone[2]).box(S * 0.7, h, 0.12, { bevel: 0.03, ao: 0.1 }).pop().pop();
        for (const y of [c - h / 2 - 0.1, c + h / 2 + 0.1]) au.push(0, y, 0, 0, (i * Math.PI) / 2).push(0, 0, -S * 0.5).begin(30).tint(0.8).box(S * 0.98, 0.09, 0.1, { bevel: 0.02, ao: 0 }).pop().pop();
      }
      rel.tint(1); au.tint(1);
    });
  }

  /** carved slab to stand on: origin at the centre of its flat top. `keel` = it hangs in the air: tapering underside with a glowing stone */
  deck(o: { w: number; h: number; d: number; seed: number; tone: V3; keel?: boolean; glow?: number; /** stepped brackets underneath, towards the wall it grows out of */ corbel?: readonly [number, number] }): PropPart {
    const { w, h, d } = o, r = rng(o.seed);
    return this.part('deck', (k) => {
      const g = k.g('ashlar'), au = k.g('gold');
      const nx = Math.max(1, Math.round(w / 2)), nz = Math.max(1, Math.round(d / 2));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { g.push(-w / 2 + ((i + 0.5) * w) / nx, -h * 0.25, -d / 2 + ((j + 0.5) * d) / nz); brick(g, w / nx - 0.012, h * 0.5, d / nz - 0.012, r, { bevel: 0.03, ao: 0 }); g.pop(); }
      g.push(0, -h * 0.72, 0); brick(g, w * 0.93, h * 0.52, d * 0.93, r, { bevel: 0.04, ao: 0.2 }); g.pop();
      if (o.corbel) for (let i = 1; i < 4; i++) {
        const [cx, cz] = o.corbel, a = w * (cx ? 1 - 0.26 * i : 0.94 - 0.1 * i), b = d * (cz ? 1 - 0.26 * i : 0.94 - 0.1 * i);
        g.push((cx * (w - a)) / 2, -h - 0.42 * i + 0.2, (cz * (d - b)) / 2); brick(g, a, 0.43, b, r, { bevel: 0.05, ao: 0.2 }); g.pop();
      }
      if (o.keel) {
        g.push(0, -h - 0.16, 0); brick(g, w * 0.7, 0.36, d * 0.7, r, { bevel: 0.06, ao: 0.2 }); g.pop();
        g.push(0, -h - 0.46, 0); brick(g, w * 0.42, 0.3, d * 0.42, r, { bevel: 0.06, ao: 0.2 }); g.pop();
      }
      g.multiply(o.tone);
      for (const s of [-1, 1]) { au.push(0, -h * 0.58, s * d * 0.468).begin(30).tint(0.85).box(w * 0.9, 0.06, 0.06, { bevel: 0.015, ao: 0 }).pop(); au.push(s * w * 0.468, -h * 0.58, 0).begin(30).box(0.06, 0.06, d * 0.9, { bevel: 0.015, ao: 0 }).pop(); }
      au.tint(1);
      if (o.keel) { const j = k.g(this.jade(o.glow ?? 1.4)); j.push(0, -h - 0.85, 0); shard(j, 0.17, 0.75, o.seed); j.pop(); for (const x of [-1, 1]) for (const z of [-1, 1]) { j.push(x * w * 0.36, -h * 0.72, z * d * 0.475, 0, z > 0 ? Math.PI : 0); bead(j, 0, 0, 0, 0.09); j.pop(); } }
    });
  }

  /** great stone calendar over a doorway: three turning rings of signs round a golden face, pointer on top. Radius 3.2, centre at 3.35, front about .5 m before the wall plane z = 0 */
  calendar(o: { seed: number; tone: V3 }): PropPart & { setRing(i: number, turn: number): void; setOpen(t: number): void } {
    const R = 3.2, root = this.node('calendar'), wheel = this.node('calendarWheel', root), all: Mesh[] = [];
    wheel.position.set(0, R + 0.15, -0.16);
    const add = (p: PropPart) => { all.push(...p.meshes); return p.root; };
    const L = (g: Geo, prof: [number, number][], n: number, c = 35) => g.push(0, 0, 0, -Math.PI / 2).begin(c).lathe(prof, n).pop();
    add(this.part('calendarBase', (k) => {
      const g = k.g('ashlar'), au = k.g('gold');
      vary(g, rng(o.seed), 0.4); L(g, [[0, -0.14], [R - 0.1, -0.14], [R, -0.05], [R, 0.26], [R - 0.06, 0.3], [R - 0.16, 0.3], [R - 0.18, 0.1], [0, 0.1]], 64);
      for (let i = 0; i < 32; i++) { const a = (i / 32) * TAU; g.push(Math.sin(a) * R, Math.cos(a) * R, -0.1, 0, 0, -a); stone(g, 0.36, 0.16, 0.3, rng(o.seed + i), { bevel: 0.03, cap: 30, ao: 0 }); g.pop(); }
      g.multiply(o.tone);
      sun(k, 0.86, { rays: 16, gold: 'gold', stone: 'ashlar', depth: 0.34, face: true, lod: 0.7 });
      L(au, [[R - 0.2, 0.26], [R - 0.2, 0.34], [R - 0.26, 0.34], [R - 0.26, 0.2]], 64);
    }, wheel));
    const bands = [[2.12, 2.94, 0.33], [1.42, 2.08, 0.27], [0.88, 1.38, 0.2]] as const;
    const rings = bands.map(([r0, r1, s], i) => add(this.part('calendarRing', (k) => {
      const g = k.g('ashlar'), ink = k.g(this.amber(1.3)), z = 0.24 + i * 0.05, m = (r0 + r1) / 2;
      const q = [0.4, 0.62, 0.36][i]; g.tint(q, q * [0.95, 0.96, 1.05][i], q * [0.82, 0.85, 0.95][i]);
      L(g, [[r1, 0], [r1, z - 0.03], [r1 - 0.03, z], [r1 - 0.09, z], [r1 - 0.11, z - 0.05], [r0 + 0.11, z - 0.05], [r0 + 0.09, z], [r0 + 0.03, z], [r0, z - 0.03], [r0, 0]], 60);
      g.multiply(o.tone);
      for (let j = 0; j < SIGNS; j++) {
        const a = (j / SIGNS) * TAU, x = -Math.sin(a) * m, y = Math.cos(a) * m;
        ink.push(x, y, -(z - 0.05), 0, 0, a); sign(ink, j, s); ink.pop();
        const b = ((j + 0.5) / SIGNS) * TAU; g.push(-Math.sin(b) * m, Math.cos(b) * m, -(z - 0.03), 0, 0, b).tint(0.4 * o.tone[0], 0.36 * o.tone[1], 0.3 * o.tone[2]).begin(30).box(0.07, r1 - r0 - 0.26, 0.05, { bevel: 0.015, ao: 0 }).pop();
      }
      g.tint(1);
    }, wheel)));
    // the frame that marks the three signs which count; it hangs on the wall and stays when the disc rolls away
    const mark = add(this.part('calendarMark', (k) => {
      const au = k.g('gold'), j = k.g(this.jade(1.6));
      au.push(0, R + 0.15, -0.16 - 0.4);
      for (const s of [-1, 1]) au.push(s * 0.42, 1.95, 0).begin(30).box(0.055, 2.3, 0.07, { bevel: 0.015, ao: 0 }).pop();
      for (const y of [0.82, 1.4, 2.1]) au.push(0, y, 0).begin(30).box(0.84, 0.05, 0.06, { bevel: 0.012, ao: 0 }).pop();
      au.push(0, 3.28, 0.04, 0, 0, Math.PI).push(0, 0, 0, 0, Math.PI, 0).begin(28).prism([[-0.42, -0.4], [0.42, -0.4], [0, 0.28]], 0.16, 0.04).pop().pop();
      au.pop();
      j.push(0, R + 3.6, -0.72); bead(j, 0, 0, 0, 0.13); j.pop();
    }, root));
    const shift = 4.9; // just clear of the doorway
    return {
      root, meshes: all,
      setRing: (i, turn) => { rings[i].rotation.z = -(turn / SIGNS) * TAU; },
      setOpen: (t) => { wheel.position.x = shift * t; wheel.rotation.z = -(shift * t) / R; mark.setEnabled(t < 0.02); },
    };
  }
  /** waist-high post with a bronze handle; `dots` say which ring it turns (1 = outermost). Post .7 m wide, 1.05 high */
  handle(o: { dots: number; tone: V3 }): PropPart & { setTurn(turn: number): void } {
    const base = this.part('handlePost', (k) => {
      const g = k.g('ashlar'), j = k.g(this.jade(1.6)), r = rng(o.dots + 60);
      g.push(0, 0.1, 0); brick(g, 1.05, 0.2, 1.05, r, {}); g.pop(); g.push(0, 0.5, 0); brick(g, 0.62, 0.62, 0.62, r, {}); g.pop(); g.push(0, 0.89, 0); brick(g, 0.8, 0.16, 0.8, r, {}); g.pop();
      g.multiply(o.tone);
      for (let i = 0; i < o.dots; i++) bead(j, (i - (o.dots - 1) / 2) * 0.19, 0.55, -0.31, 0.07);
    });
    const top = this.part('handleTop', (k) => {
      const b = k.g('bronze'), au = k.g('gold');
      b.begin(40).lathe([[0.3, 0], [0.3, 0.06], [0.12, 0.1], [0.1, 0.16], [0, 0.17]], 20);
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; b.push(0, 0.1, 0, 0, a).push(0, 0, 0.24, Math.PI / 2).begin(50).lathe([[0.03, -0.2], [0.022, 0.05], [0.05, 0.16], [0, 0.2]], 8).pop().pop(); }
      au.push(0, 0.06, 0, 0, 0).begin(25).box(0.05, 0.03, 0.5, { bevel: 0.01, ao: 0 }).pop();
    }, base.root);
    top.root.position.y = 0.97;
    return { root: base.root, meshes: [...base.meshes, ...top.meshes], setTurn: (t) => { top.root.rotation.y = (t / SIGNS) * TAU; } };
  }
  /** stele with one sign and its dots: 1.7 wide, 2.7 high, .3 m thick, back at z = .15 */
  stele(o: { sign: number; dots: number; tone: V3 }): PropPart {
    return this.part('stele', (k) => {
      const g = k.g('ashlar'), au = k.g('gold'), j = k.g(this.jade(1.6)), r = rng(o.sign * 7 + 3);
      g.push(0, 1.35, 0.02); brick(g, 1.5, 2.6, 0.26, r, { bevel: 0.06 }); g.pop();
      for (const s of [-1, 1]) { g.push(s * 0.78, 1.35, 0); brick(g, 0.2, 2.72, 0.34, r, {}); g.pop(); }
      g.push(0, 2.68, 0); brick(g, 1.8, 0.2, 0.42, r, {}); g.pop(); g.push(0, 0.09, 0); brick(g, 1.8, 0.2, 0.46, r, {}); g.pop();
      g.multiply(o.tone);
      au.push(0, 1.62, -0.1, -Math.PI / 2).begin(40).lathe([[0.7, 0], [0.7, 0.05], [0.64, 0.05], [0.62, 0]], 40).pop();
      g.tint(0.3, 0.26, 0.22).push(0, 1.62, -0.105, -Math.PI / 2).begin(30).lathe([[0.66, 0], [0.66, 0.015], [0, 0.015]], 40).pop().tint(1);
      const ink = k.g(this.amber(1.3)); ink.push(0, 1.62, -0.12); sign(ink, o.sign, 0.5); ink.pop();
      for (let i = 0; i < o.dots; i++) bead(j, (i - (o.dots - 1) / 2) * 0.32, 0.55, -0.11, 0.11);
    });
  }

  /** field of obsidian blades in the floor, plate top at y = .02; setT(1) = .95 m out */
  spikes(o: { width: number; depth: number; seed: number }): PropPart & { setT(t: number): void } {
    const nx = Math.round(o.width / 0.62), nz = Math.round(o.depth / 0.62), r = rng(o.seed), at: [number, number, number][] = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) at.push([((i + 0.5) / nx - 0.5) * o.width + (r() - 0.5) * 0.1, ((j + 0.5) / nz - 0.5) * o.depth + (r() - 0.5) * 0.1, r()]);
    const p = this.part('spikePlate', (k) => {
      const g = k.g('ashlar'), d = k.g('iron');
      g.tint(0.3, 0.22, 0.2).push(0, -0.08, 0).begin(25).box(o.width - 0.02, 0.2, o.depth - 0.02, { bevel: 0.03, ao: 0 }).pop().tint(1);
      for (const [x, z] of at) d.push(x, 0.018, z).tint(0.05).begin(20).lathe([[0.11, 0], [0.1, 0.008], [0, 0.008]], 8).pop();
      d.tint(1);
    });
    const s = this.part('spikeSet', (k) => { const g = k.g('steel'); for (const [x, z, q] of at) { g.push(x, 0, z, (q - 0.5) * 0.16, q * 6).tint(0.24, 0.26, 0.3); g.begin(12).lathe([[0.075, -0.1], [0.085, 0.3], [0.05, 0.7], [0, lerp(0.86, 1, q)]], 5).pop(); } g.tint(1); }, p.root);
    const setT = (t: number) => { s.root.position.y = -1.1 * (1 - t); s.root.setEnabled(t > 0.01); };
    setT(0);
    return { root: p.root, meshes: [...p.meshes, ...s.meshes], setT };
  }

  /** rack of stone skulls, w wide, rows of .52 m, .5 m deep, back at z = 0 */
  skulls(o: { width: number; rows: number; seed: number; tone: V3 }): PropPart {
    const r = rng(o.seed), n = Math.round(o.width / 0.5), H = o.rows * 0.52;
    return this.part('skulls', (k) => {
      const g = k.g('ashlar'), w = k.g('wood');
      for (const s of [-1, 1]) { g.push(s * (o.width / 2 + 0.16), H / 2 + 0.1, -0.22); stone(g, 0.32, H + 0.2, 0.55, r, { cap: 60 }); g.pop(); }
      g.push(0, H + 0.26, -0.24); stone(g, o.width + 0.8, 0.22, 0.62, r, { cap: 80, ao: 0 }); g.pop();
      g.tint(0.1).begin(20).face([-o.width / 2, 0, -0.03], [-o.width / 2, H + 0.2, -0.03], [o.width / 2, H + 0.2, -0.03], [o.width / 2, 0, -0.03]);
      for (let j = 0; j < o.rows; j++) {
        w.push(0, j * 0.52 + 0.14, -0.26, 0, 0, Math.PI / 2).tint(0.6).begin(60).lathe([[0.035, -o.width / 2], [0.035, o.width / 2]], 6).pop();
        for (let i = 0; i < n; i++) {
          if (r() < 0.1) continue;
          const l = lerp(0.62, 1.05, r()), x = ((i + 0.5) / n - 0.5) * o.width, y = j * 0.52 + 0.32;
          g.push(x, y, -0.27, (r() - 0.5) * 0.3, (r() - 0.5) * 0.5, (r() - 0.5) * 0.3).tint(1.5 * l, 1.38 * l, 1.12 * l).begin(50);
          g.ellipsoid(0.165, 0.175, 0.19, 7, 5); brick(g.push(0, -0.15, -0.1), 0.19, 0.13, 0.15, r, { bevel: 0.03, ao: 0 }); g.pop();
          g.tint(0.05).begin(20); for (const s of [-1, 1]) { const X = s * 0.068, z = -0.185; g.face([X - 0.05, -0.02, z], [X - 0.03, 0.045, z + 0.012], [X + 0.03, 0.045, z + 0.012], [X + 0.05, -0.02, z]); }
          g.pop();
        }
      }
      g.tint(1); w.tint(1);
      g.multiply(o.tone);
    });
  }

  /** roots that broke through the masonry and creep down a wall (y = 0 downwards) */
  roots(o: { width: number; length: number; seed: number }): PropPart {
    const r = rng(o.seed), sd = o.seed % 61;
    return this.part('roots', (k) => {
      const g = k.g('bark');
      const grow = (x: number, y: number, len: number, R: number, depth: number): void => {
        const p: V3[] = [], n = Math.max(5, Math.round(len / 0.55)), dx = (r() - 0.5) * 0.9;
        for (let i = 0; i <= n; i++) { const t = i / n; p.push([x + dx * t * len * 0.35 + 0.35 * noise3(t * len * 0.7, sd, x) * Math.min(1, t * 3), y - t * len, -R * 0.55 - 0.06 - 0.12 * Math.abs(noise3(t * len, x, sd))]); }
        const l = lerp(0.6, 0.95, r()); g.tint(l, l * 0.93, l * 0.78).begin(70).tube(p, (t) => R * lerp(1, 0.22, t), R > 0.1 ? 8 : 5, false);
        if (depth) for (let i = 0; i < 3; i++) { const q = p[Math.floor(lerp(0.25, 0.8, r()) * n)]; grow(q[0], q[1], len * lerp(0.35, 0.6, r()), R * 0.5, depth - 1); }
      };
      const n = Math.max(2, Math.round(o.width / 1.1));
      for (let i = 0; i < n; i++) grow(((i + r()) / n - 0.5) * o.width, 0.4, o.length * lerp(0.55, 1, r()), lerp(0.08, 0.2, r()), 1);
      g.tint(1);
    });
  }

  /** the heart: a crystal as tall as `size` in golden claws on three chains going up `chains` m; origin at its centre. beat(0..1) = light */
  heart(o: { size: number; chains: number }): PropPart & { beat(v: number): void } {
    const S = o.size, mat = this.mats.crystal(new Color3(1, 0.24, 0.05), 0.5 + 1e-4 * ++this.private) as Material & { emissiveIntensity: number };
    const p = this.part('heartStone', (k) => {
      const c = k.g(mat), au = k.g('gold'), i = k.g('iron');
      shard(c, S * 0.27, S, 4);
      for (let q = 0; q < 6; q++) { const a = q * 1.047 + 0.3; c.push(Math.sin(a) * S * 0.2, -S * 0.04 + (q % 2) * S * 0.12, Math.cos(a) * S * 0.2, 0, a).push(0, 0, 0, 0.42); shard(c, S * 0.11, S * 0.55, q + 7); c.pop().pop(); }
      for (const [y, R] of [[S * 0.2, S * 0.42], [-S * 0.16, S * 0.38]] as const) au.push(0, y, 0).begin(40).lathe([[R, -0.07], [R + 0.07, -0.05], [R + 0.07, 0.05], [R, 0.07], [R, -0.07]], 40).pop();
      for (let q = 0; q < 6; q++) { const a = (q / 6) * TAU, s = Math.sin(a), z = Math.cos(a), P = (R: number, y: number): V3 => [s * R * S, y * S, z * R * S]; au.begin(60).tube(spline([P(0.44, 0.34), P(0.48, 0.1), P(0.42, -0.2), P(0.2, -0.5), P(0.04, -0.62)], 3), (t) => S * lerp(0.032, 0.014, t), 6); }
      for (let q = 0; q < 3; q++) { const a = (q / 3) * TAU; i.push(Math.sin(a) * S * 0.44, S * 0.34 + o.chains, Math.cos(a) * S * 0.44); chain(i, o.chains, 1.5); i.pop(); }
    });
    const beat = (v: number) => { mat.emissiveIntensity = 0.35 + 3.2 * v; };
    beat(0.2);
    return { ...p, beat };
  }

  /** the golden map: a thin plate with rivers, stars and a pyramid beaten into it, .84 wide; origin at the centre, faces -z */
  map(): PropPart & { update(dt: number): void } {
    const root = this.node('goldMap'), p = this.part('goldMapPlate', (k) => {
      const au = k.g('gold'), j = k.g(this.jade(1.8)), a = k.g(this.amber(1.2));
      au.begin(30).box(0.84, 0.58, 0.035, { bevel: 0.012, ao: 0, seg: [6, 5, 3], rough: 0.004 });
      for (const f of [-1, 1]) {
        for (const q of [au, j, a]) q.push(0, 0, 0, 0, f > 0 ? Math.PI : 0).push(0, 0, -0.018);
        for (const s of [-1, 1]) { au.push(0, s * 0.26, 0).begin(30).box(0.82, 0.035, 0.03, { bevel: 0.01, ao: 0 }).pop(); au.push(s * 0.39, 0, 0).begin(30).box(0.035, 0.5, 0.03, { bevel: 0.01, ao: 0 }).pop(); for (const t of [-1, 1]) bead(j, s * 0.39, t * 0.26, -0.012, 0.028); }
        const river: V3[] = []; for (let i = 0; i <= 14; i++) river.push([lerp(-0.36, 0.34, i / 14), 0.09 * Math.sin(i * 0.8) - 0.04, 0]);
        au.begin(60).tube(river, 0.011, 5);
        au.push(0.2, 0.12, 0).begin(20).prism([[0.09, -0.07], [0, 0.09], [-0.09, -0.07]].map(([x, y]) => [x, y] as [number, number]).reverse(), 0.001, 0, -0.03).pop();
        bead(a, 0.2, 0.09, -0.02, 0.022); for (const [x, y] of [[-0.25, 0.16], [-0.1, 0.18], [-0.3, -0.15], [0.05, -0.17], [0.28, -0.13]] as const) bead(au, x, y, 0, 0.018);
        for (const q of [au, j, a]) q.pop().pop();
      }
    }, root);
    let t = 0;
    return { root, meshes: p.meshes, update: (dt) => { t += dt; p.root.rotation.y = 0.35 * Math.sin(t * 0.7); p.root.position.y = 0.05 * Math.sin(t * 1.3); } };
  }
  /** offerings: discs, bowls and jars of gold and clay heaped on the floor */
  offerings(o: { radius: number; count: number; seed: number }): PropPart {
    const r = rng(o.seed);
    return this.part('offerings', (k) => {
      const au = k.g('gold'), c = k.g('ashlar'), j = k.g(this.jade(0.7));
      for (let i = 0; i < o.count; i++) {
        const a = r() * TAU, q = Math.sqrt(r()) * o.radius, x = Math.sin(a) * q, z = Math.cos(a) * q, s = lerp(0.7, 1.25, r()), kind = Math.floor(r() * 5);
        if (kind < 2) au.push(x, 0.04 + 0.12 * (1 - q / o.radius), z, (r() - 0.5) * 0.9, a, (r() - 0.5) * 0.9).tint(lerp(0.75, 1, r())).begin(40).lathe([[0, -0.012], [0.13 * s, -0.012], [0.14 * s, 0], [0.12 * s, 0.014], [0.05 * s, 0.01], [0, 0.03]], 14).pop();
        else if (kind === 2) au.push(x, 0, z).tint(0.9).begin(40).lathe([[0.08 * s, 0], [0.06 * s, 0.05], [0.16 * s, 0.17], [0.17 * s, 0.19], [0.15 * s, 0.18], [0.05 * s, 0.08], [0, 0.07]], 14).pop();
        else if (kind === 3) { const p = r() < 0.5 ? RED : PALE, l = 1.3; c.push(x, 0, z, (r() - 0.5) * 0.1, a).tint(p[0] * l, p[1] * l, p[2] * l).begin(45).lathe([[0.1 * s, 0], [0.21 * s, 0.17 * s], [0.2 * s, 0.32 * s], [0.1 * s, 0.42 * s], [0.12 * s, 0.5 * s], [0.09 * s, 0.5 * s], [0, 0.4 * s]], 14).pop(); }
        else { j.push(x, 0.07, z, 0, a).begin(30).box(0.1 * s, 0.14, 0.07 * s, { bevel: 0.02, ao: 0 }).pop(); }
      }
      au.tint(1); c.tint(1);
    });
  }
  /** round altar table for the arena of the heart: steps of a disc, top at y = 0 (flat) */
  dais(o: { radius: number; height: number; tone: V3; seed: number }): PropPart {
    return this.part('heartDais', (k) => {
      const g = k.g('ashlar'), au = k.g('gold'), { radius: R, height: H } = o;
      vary(g, rng(o.seed), 0.3); g.begin(30).lathe([[R + 0.02, -H], [R, -0.1], [R - 0.04, -0.03], [R - 0.12, 0], [0, 0]], 48, { planar: true });
      g.multiply(o.tone);
      for (const q of [R - 0.3, R * 0.55]) au.begin(30).lathe([[q, 0], [q - 0.01, 0.018], [q - 0.09, 0.018], [q - 0.1, 0]], 48);
      for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; au.push(Math.sin(a) * R * 0.76, 0.006, Math.cos(a) * R * 0.76, 0, a).begin(20).box(0.07, 0.02, R * (i % 2 ? 0.16 : 0.26), { bevel: 0.006, ao: 0 }).pop(); }
    });
  }
}
