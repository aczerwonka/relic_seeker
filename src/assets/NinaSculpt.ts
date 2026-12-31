// Modelling kit for Nina: signed-distance shapes, ray-cast tubes, straps, blocks and clipping, all writing skinned geometry.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Ctx } from '../core/contracts';

export type V3 = readonly [number, number, number];
export type Field = (x: number, y: number, z: number) => number;
export type Weights = readonly (readonly [number, number])[];
export type WeightFn = (p: V3) => Weights;
export type Col = readonly [number, number, number];

// ───────────── signed distance kit ─────────────
export const { min, max, abs, sqrt, sin, cos, exp, PI, atan2 } = Math;
/** Math.hypot is several times slower than this in V8 */
export const hypot = (x: number, y: number, z = 0): number => sqrt(x * x + y * y + z * z);
export const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smin = (a: number, b: number, k: number): number => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);
export const ball = (c: V3, r: number): Field => (x, y, z) => hypot(x - c[0], y - c[1], z - c[2]) - r;
export const ell = (c: V3, r: V3): Field => (x, y, z) => {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2];
  const k0 = sqrt(a * a + b * b + d * d), k1 = sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2 + (d / r[2]) ** 2);
  return k1 < 1e-6 ? -min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
};
export const cone = (a: V3, b: V3, ra: number, rb: number): Field => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], bb = bx * bx + by * by + bz * bz;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * bx + py * by + pz * bz) / bb);
    return hypot(px - bx * t, py - by * t, pz - bz * t) - ra - (rb - ra) * t;
  };
};
export const box = (c: V3, h: V3, r: number): Field => (x, y, z) => {
  const a = abs(x - c[0]) - h[0] + r, b = abs(y - c[1]) - h[1] + r, d = abs(z - c[2]) - h[2] + r;
  return hypot(max(a, 0), max(b, 0), max(d, 0)) + min(max(a, b, d), 0) - r;
};
/** smooth union of a list, each with its own blend radius */
export const blend = (...parts: [Field, number][]): Field => (x, y, z) => {
  let d = parts[0][0](x, y, z);
  for (let i = 1; i < parts.length; i++) d = smin(d, parts[i][0](x, y, z), parts[i][1]);
  return d;
};
export const mirrorX = (f: Field): Field => (x, y, z) => f(abs(x), y, z);
export const grow = (f: Field, r: number): Field => (x, y, z) => f(x, y, z) - r;
export const grad = (f: Field, p: V3, e = 0.0012): V3 => {
  const x = f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), y = f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), z = f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e);
  const l = hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
export const add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const len = (a: V3): number => hypot(a[0], a[1], a[2]);
export const lerp3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** distance from an inside point to the surface along d (0 when starting outside); bracketed, then refined by bisection */
export function march(f: Field, o: V3, d: V3, tMax: number): number {
  let t = 0, s = f(o[0], o[1], o[2]);
  if (s >= 0) return 0;
  for (let i = 0; i < 60 && t < tMax; i++) {
    const step = max(-s * 0.8, 0.0008), n = t + step;
    const q = f(o[0] + d[0] * n, o[1] + d[1] * n, o[2] + d[2] * n);
    if (q >= 0) {
      let a = t, b = n, fa = s, fb = q;
      for (let k = 0; k < 5 && b - a > 2e-5; k++) {
        const m = a + (b - a) * clamp(fa / (fa - fb), 0.08, 0.92), v = f(o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m);
        if (v >= 0) { b = m; fb = v; } else { a = m; fa = v; }
      }
      return a + (b - a) * (fa / (fa - fb));
    }
    t = n; s = q;
  }
  return min(t, tMax);
}
/** drops a point onto the surface (+ lift); works for fields that are not exact distances */
export function onto(f: Field, p: V3, lift = 0, it = 5): V3 {
  for (let i = 0; i < it; i++) {
    const e = 0.002, v = f(p[0], p[1], p[2]) - lift, x = (f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2])) / (2 * e), y = (f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2])) / (2 * e), z = (f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)) / (2 * e);
    const g = max(x * x + y * y + z * z, 0.2), k = -v / g;
    p = [p[0] + x * k, p[1] + y * k, p[2] + z * k];
  }
  return p;
}
/** monotone piecewise cubic through [x, y] keys, tabulated because fields evaluate it millions of times */
export function spline(keys: readonly (readonly [number, number])[]): (x: number) => number {
  const n = keys.length, m = new Float64Array(n), d = new Float64Array(n), T = 1024, x0 = keys[0][0], x1 = keys[n - 1][0], tab = new Float64Array(T + 2), k = T / (x1 - x0);
  for (let i = 0; i < n - 1; i++) d[i] = (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  for (let q = 0, i = 0; q <= T; q++) {
    const x = x0 + q / k; while (i < n - 2 && x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (x - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
    tab[q] = keys[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + keys[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
  }
  tab[T + 1] = tab[T];
  return (x) => { const f = (x < x0 ? 0 : x > x1 ? x1 - x0 : x - x0) * k, i = f | 0; return tab[i] + (tab[i + 1] - tab[i]) * (f - i); };
}
/** body of stacked cross-sections: half width, front and back depth and squareness as curves of y */
export function loft(o: { w: (y: number) => number; f: (y: number) => number; b: (y: number) => number; pf?: (y: number) => number; z?: number; top: number; bot: number }): Field {
  const z0 = o.z ?? 0;
  return (x, y, z) => {
    const Y = clamp(y, o.bot, o.top), w = o.w(Y), dz = z - z0, d = dz > 0 ? o.f(Y) : o.b(Y), p = dz > 0 && o.pf ? o.pf(Y) : 2;
    const ax = abs(x) / w, az = abs(dz) / d, r = hypot(x, dz);
    const q = p === 2 ? sqrt(ax * ax + az * az) : (ax ** p + az ** p) ** (1 / p);
    const v = q < 1e-5 ? -min(w, d) : r * (1 - 1 / q), over = abs(y - Y);
    return over > 0 ? (v > 0 ? hypot(v, over) : over) : max(v, -min(w, d));
  };
}
/** limb of stacked sections: every quadrant has its own radius as a curve of y (inner, outer, front, back) around a bent axis */
export function limb(top: number, bot: number, keys: readonly (readonly [number, number, number, number, number])[], cx: (y: number) => number, cz: (y: number) => number): Field {
  const k = [...keys].sort((a, b) => a[0] - b[0]), [inn, out, fr, bk] = [1, 2, 3, 4].map((i) => spline(k.map((r) => [r[0], r[i]] as const)));
  return (x, y, z) => {
    const Y = clamp(y, bot, top), dx = x - cx(Y), dz = z - cz(Y), w = dx > 0 ? out(Y) : inn(Y), d = dz > 0 ? fr(Y) : bk(Y), r = hypot(dx, dz), q = hypot(dx / w, dz / d);
    const v = q < 1e-5 ? -min(w, d) : r * (1 - 1 / q), over = abs(y - Y);
    return over > 0 ? (v > 0 ? hypot(v, over) : over) : max(v, -min(w, d));
  };
}

// ───────────── geometry accumulator ─────────────
export class Geo {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; mi: number[] = []; mw: number[] = []; idx: number[] = [];
  vert(p: V3, n: V3, u: number, v: number, c: Col, w: Weights): number {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(u, v); this.col.push(c[0], c[1], c[2], 1);
    const s = [...w].filter((e) => e[1] > 0.002).sort((a, b) => b[1] - a[1]).slice(0, 4), t = s.reduce((a, e) => a + e[1], 0);
    for (let i = 0; i < 4; i++) { this.mi.push(s[i]?.[0] ?? 0); this.mw.push(s[i] ? s[i][1] / t : 0); }
    return this.pos.length / 3 - 1;
  }
  /** winding is derived from the vertex normals, degenerate triangles are dropped */
  tri(a: number, b: number, c: number): void {
    const P = this.pos, N = this.nor;
    const e = sub([P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]]);
    const f = sub([P[c * 3], P[c * 3 + 1], P[c * 3 + 2]], [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]]);
    const g = cross(e, f);
    if (hypot(g[0], g[1], g[2]) < 1e-9) return;
    let s = 0;
    for (const i of [a, b, c]) s += g[0] * N[i * 3] + g[1] * N[i * 3 + 1] + g[2] * N[i * 3 + 2];
    if (s > 0) this.idx.push(a, c, b); else this.idx.push(a, b, c);
  }
  grid(first: number, rows: number, cols: number): void {
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = first + r * cols + c, b = a + cols;
      this.tri(a, a + 1, b); this.tri(b, a + 1, b + 1);
    }
  }
  /** copies everything after the given marks to the other side: x flipped, joints swapped, winding reversed */
  mirror(v0: number, i0: number, swap: Int16Array): void {
    const n = this.pos.length / 3, d = n - v0, m = this.idx.length;
    for (let i = v0; i < n; i++) {
      this.pos.push(-this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]); this.nor.push(-this.nor[i * 3], this.nor[i * 3 + 1], this.nor[i * 3 + 2]);
      this.uv.push(this.uv[i * 2], this.uv[i * 2 + 1]);
      for (let k = 0; k < 4; k++) { this.col.push(this.col[i * 4 + k]); this.mi.push(swap[this.mi[i * 4 + k]]); this.mw.push(this.mw[i * 4 + k]); }
    }
    for (let i = i0; i < m; i += 3) this.idx.push(this.idx[i] + d, this.idx[i + 2] + d, this.idx[i + 1] + d);
  }
  /** keeps the part of the triangles after `i0` where keep(position) > 0, cutting edges exactly */
  clip(i0: number, keep: (p: V3) => number): void {
    const src = this.idx.splice(i0), val = new Map<number, number>(), cut = new Map<string, number>(), P = this.pos;
    const at = (i: number): number => { let v = val.get(i); if (v === undefined) { v = keep([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); val.set(i, v); } return v; };
    const mid = (a: number, b: number): number => {
      if (a > b) [a, b] = [b, a];
      const key = `${a},${b}`, hit = cut.get(key); if (hit !== undefined) return hit;
      const t = at(a) / (at(a) - at(b)), n = this.pos.length / 3;
      for (const [arr, k] of [[this.pos, 3], [this.nor, 3], [this.uv, 2], [this.col, 4]] as const) for (let i = 0; i < k; i++) arr.push(mix(arr[a * k + i], arr[b * k + i], t));
      const near = t < 0.5 ? a : b;
      for (let i = 0; i < 4; i++) { this.mi.push(this.mi[near * 4 + i]); this.mw.push(this.mw[near * 4 + i]); }
      cut.set(key, n); return n;
    };
    for (let i = 0; i < src.length; i += 3) {
      const t = [src[i], src[i + 1], src[i + 2]], s = t.map((v) => at(v) > 0), n = +s[0] + +s[1] + +s[2];
      if (n === 3) this.idx.push(t[0], t[1], t[2]);
      else if (n) {
        const k = s.indexOf(n === 1), a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], ab = mid(a, b), ac = mid(a, c);
        if (n === 1) this.idx.push(a, ab, ac); else this.idx.push(ab, b, c, ab, c, ac);
      }
    }
  }
  toMesh(name: string, ctx: Ctx, mat: Material): Mesh {
    const m = new Mesh(name, ctx.scene), d = new VertexData();
    d.positions = this.pos; d.normals = this.nor; d.uvs = this.uv; d.colors = this.col; d.indices = this.idx;
    if (this.mi.length) { d.matricesIndices = this.mi; d.matricesWeights = this.mw; }
    d.applyToMesh(m);
    m.material = mat;
    return m;
  }
}

/** columns of the gear trim sheet (u ranges); v repeats every TRIM_V metres */
export const TRIM = { leather: [0.004, 0.352], strap: [0.372, 0.488], canvas: [0.504, 0.736], knit: [0.752, 0.868], rope: [0.884, 0.996] } as const;
export const TRIM_V = 0.25;
/** folds any length into a column without seams: `size` metres span it once */
const col = (k: keyof typeof TRIM, x: number, size: number): number => { const t = abs(((((x / size + 0.5) % 2) + 2) % 2) - 1); return mix(TRIM[k][0], TRIM[k][1], 1 - t); };
export const hide = (x: number, y: number): [number, number] => [col('leather', x, 0.17), y / TRIM_V];
export const duck = (x: number, y: number): [number, number] => [col('canvas', x, 0.26), y / TRIM_V];
export const trimStrap = (x: number, run: number): [number, number] => [mix(TRIM.strap[0], TRIM.strap[1], x * 0.5 + 0.5), run / TRIM_V];
export const trimOf = (k: keyof typeof TRIM) => (t: number, y: number): [number, number] => [mix(TRIM[k][0], TRIM[k][1], t), y / TRIM_V];
/** single texel of the cloth atlas without pattern: colour comes from the vertices */
export const plain = (): [number, number] => [0.5, 0.49];

export interface Row { o: V3; u: V3; v: V3; n?: V3; tilt?: number; r?: number }
export interface TubeSpec {
  rows: Row[]; seg: number; field: Field; w: WeightFn;
  color: Col | ((p: V3, n: V3) => Col);
  uv?: (p: V3, a: number, row: number) => [number, number];
  /** density of generated uv, metres per repeat */
  scale?: number;
  /** warps the column parameter 0..1 */
  warp?: (t: number) => number;
  arc?: [number, number];
  /** x clamp (keeps half bodies on their side) */
  side?: number;
  xf?: (p: V3) => V3; xn?: (n: V3) => V3;
  rMax?: number;
  /** step of the normal gradient */
  eps?: number;
  ao?: (p: V3, n: V3) => number;
}
/** set by the builder before anything is sculpted */
export const detail = { columns: 1 };
export function tube(g: Geo, s: TubeSpec): void {
  // the small graphics tiers get fewer columns: silhouettes stay, a third of the skinning and build cost goes
  const seg = detail.columns === 1 ? s.seg : max(10, 2 * Math.round((s.seg * detail.columns) / 2));
  const first = g.pos.length / 3, sc = s.scale ?? 0.12, [a0, a1] = s.arc ?? [0, PI * 2];
  let run = 0, prev: V3 | null = null;
  s.rows.forEach((row, ri) => {
    const ct = cos(row.tilt ?? 0), st = sin(row.tilt ?? 0), n = row.n ?? [0, 0, 0];
    for (let c = 0; c <= seg; c++) {
      const t = s.warp ? s.warp(c / seg) : c / seg, a = a0 + (a1 - a0) * t, ca = cos(a) * ct, sa = sin(a) * ct;
      const d: V3 = norm([row.u[0] * ca + row.v[0] * sa + n[0] * st, row.u[1] * ca + row.v[1] * sa + n[1] * st, row.u[2] * ca + row.v[2] * sa + n[2] * st]);
      let r = march(s.field, row.o, d, s.rMax ?? 0.4) * (row.r ?? 1);
      if (s.side && d[0] * s.side < 0) r = min(r, abs(row.o[0] / d[0]));
      const p = add(row.o, d, r);
      if (c === 0) { if (prev) run += hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]); prev = p; }
      let nn = s.side && abs(p[0]) < 1e-5 ? grad(s.field, [0, p[1], p[2]], s.eps) : grad(s.field, p, s.eps);
      if ((row.r ?? 1) < 1) nn = d;
      const q = s.xf ? s.xf(p) : p, qn = s.xn ? s.xn(nn) : nn;
      const base = typeof s.color === 'function' ? s.color(p, nn) : s.color, k = s.ao ? s.ao(q, qn) : 1;
      const uv = s.uv ? s.uv(p, a, ri) : [Math.round((0.42 / sc)) * t || t, run / sc] as [number, number];
      g.vert(q, qn, uv[0], uv[1], [base[0] * k, base[1] * k, base[2] * k], s.w(p));
    }
  });
  g.grid(first, s.rows.length, seg + 1);
}

/** flat strap hugging a field along control points (Catmull-Rom), bevelled so it catches light */
export function strap(g: Geo, field: Field | null, ctrl: V3[], o: { width: number; thick: number; w: WeightFn; color: Col; steps?: number; closed?: boolean; lift?: number; normal?: V3; axis?: V3; from?: V3; taper?: number; uv?: (x: number, run: number) => [number, number]; ao?: (p: V3, n: V3) => number }): { p: V3; n: V3 }[] {
  const n = ctrl.length, per = o.steps ?? 4, total = (o.closed ? n : n - 1) * per, first = g.pos.length / 3;
  const at = (i: number): V3 => (o.closed ? ctrl[((i % n) + n) % n] : ctrl[clamp(i, 0, n - 1)]);
  const pts: V3[] = [], ns: V3[] = [];
  for (let i = 0; i <= total; i++) {
    const k = Math.floor(i / per), t = (i % per) / per, a = at(k - 1), b = at(k), c = at(k + 1), d = at(k + 2);
    const cr = (j: 0 | 1 | 2): number => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
    let p: V3 = [cr(0), cr(1), cr(2)], nn: V3 = o.normal ?? [0, 0, 1];
    if (field) for (let q = 0; q < 5; q++) { nn = grad(field, p, 0.004); p = add(p, nn, -field(p[0], p[1], p[2]) + (o.lift ?? 0)); }
    pts.push(p); ns.push(nn);
  }
  let run = 0;
  const T = o.thick;
  for (let i = 0; i <= total; i++) {
    let nn = ns[i];
    const p = pts[i], q = o.closed ? pts[(i + 1) % total] : pts[min(i + 1, total)], r = o.closed ? pts[(i - 1 + total) % total] : pts[max(i - 1, 0)];
    let s = norm(cross(norm(sub(q, r)), ns[i]));
    if (o.axis) { // flat band bending in one plane: the band lies along `axis` and faces away from `from`
      s = o.axis; nn = norm(cross(norm(sub(q, r)), s));
      const d = sub(p, o.from ?? [0, 0, 0]);
      if (nn[0] * d[0] + nn[1] * d[1] + nn[2] * d[2] < 0) nn = [-nn[0], -nn[1], -nn[2]];
    }
    const W = (o.width / 2) * (o.taper ? mix(1, o.taper, i / total) : 1);
    if (i) run += len(sub(p, pts[i - 1]));
    const prof: [number, number, number, number][] = [[-W, -T * 0.6, -1, 0.1], [-W, T * 0.55, -0.85, 0.5], [-W * 0.72, T, -0.15, 1], [W * 0.72, T, 0.15, 1], [W, T * 0.55, 0.85, 0.5], [W, -T * 0.6, 1, 0.1]];
    const w = o.w(p);
    const uvAt = o.uv ?? trimStrap;
    prof.forEach(([x, h, ns1, nh], j) => {
      const v = add(add(p, s, x), nn, h), m = norm(add([s[0] * ns1, s[1] * ns1, s[2] * ns1], nn, nh));
      const e = (j === 0 || j === 5 ? 0.55 : j === 1 || j === 4 ? 1.12 : 1) * (o.ao ? o.ao(v, m) : 1);
      g.vert(v, m, ...uvAt(x / W, run), [o.color[0] * e, o.color[1] * e, o.color[2] * e], w);
    });
  }
  g.grid(first, total + 1, 6);
  return pts.map((p, i) => ({ p, n: ns[i] }));
}

/** chamfered box / bent blocks through a matrix; uvFix pins uv into one half of the metal map */
export function block(g: Geo, m: Matrix, h: V3, r: number, color: Col, w: Weights, uvAt?: [number, number] | ((a: number, b: number) => [number, number]), shape?: (p: V3) => V3, seg = 1): void {
  // seg 0: tiny hard-edged part, twelve triangles
  const lv: number[] = [-1];
  if (seg) for (let i = 0; i <= seg; i++) lv.push(mix(-1, 1, i / seg));
  lv.push(1);
  const K = lv.length;
  for (let f = 0; f < 6; f++) {
    const ax = f >> 1, sg = f & 1 ? 1 : -1, b = (ax + 1) % 3, c = (ax + 2) % 3, first = g.pos.length / 3;
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) {
      const q = [0, 0, 0], n = [0, 0, 0], ei = seg > 0 && (i === 0 || i === K - 1), ej = seg > 0 && (j === 0 || j === K - 1);
      q[ax] = sg * (h[ax] - (ei || ej ? r * 0.3 : 0)); q[b] = lv[i] * (h[b] - (ei || !seg ? r * 0.3 : r)); q[c] = lv[j] * (h[c] - (ej || !seg ? r * 0.3 : r));
      n[ax] = sg; if (ei) n[b] = lv[i]; if (ej) n[c] = lv[j];
      const p0: V3 = shape ? shape([q[0], q[1], q[2]]) : [q[0], q[1], q[2]];
      const p = Vector3.TransformCoordinates(new Vector3(...p0), m), nn = Vector3.TransformNormal(new Vector3(...norm([n[0], n[1], n[2]])), m).normalize();
      const e = ei || ej ? 1.1 : 1;
      const [u, v] = typeof uvAt === 'function' ? (ax === 0 ? uvAt(q[2], q[1]) : ax === 1 ? uvAt(q[0], q[2]) : uvAt(q[0], q[1])) : uvAt ? [uvAt[0] + clamp(q[b] * 1.6 + 0.2, 0.02, 0.46), uvAt[1] + q[c] * 3] : hide(q[b], q[c]);
      g.vert([p.x, p.y, p.z], [nn.x, nn.y, nn.z], u, v, [color[0] * e, color[1] * e, color[2] * e], w);
    }
    g.grid(first, K, K);
  }
}
/** profile [radius, height] revolved about local Y */
export function lathe(g: Geo, m: Matrix, prof: [number, number][], seg: number, color: Col, w: Weights, uvAt?: [number, number] | ((t: number, y: number) => [number, number])): void {
  const first = g.pos.length / 3;
  prof.forEach(([r, y], i) => {
    const a = prof[max(i - 1, 0)], b = prof[min(i + 1, prof.length - 1)], tr = b[0] - a[0], ty = b[1] - a[1];
    for (let s = 0; s <= seg; s++) {
      const t = (s / seg) * PI * 2, c = cos(t), z = sin(t);
      const p = Vector3.TransformCoordinates(new Vector3(c * r, y, z * r), m), n = Vector3.TransformNormal(new Vector3(c * ty, -tr, z * ty), m).normalize();
      g.vert([p.x, p.y, p.z], [n.x, n.y, n.z], ...(typeof uvAt === 'function' ? uvAt(s / seg, y) : uvAt ? [uvAt[0] + abs((s / seg) * 2 - 1) * 0.44 + 0.02, uvAt[1] + y * 4] as const : hide(abs((s / seg) * 2 - 1) * 0.08, y)), color, w);
    }
  });
  g.grid(first, prof.length, seg + 1);
}
export const mat4 = (p: V3, rx = 0, ry = 0, rz = 0): Matrix => Matrix.RotationX(rx).multiply(Matrix.RotationY(ry)).multiply(Matrix.RotationZ(rz)).multiply(Matrix.Translation(p[0], p[1], p[2]));
