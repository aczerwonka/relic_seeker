import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Scene } from '@babylonjs/core/scene';
import type { MaterialLibrary, MatName } from '../core/contracts';

// ───────────── seeded random and noise ─────────────

/** mulberry32: returns a function giving 0..1 */
export function rng(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** integer lattice hash, 0..1 */
export function hash3(x: number, y: number, z: number, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647 - 58) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

const PERM = new Uint8Array(512);
const GX = new Float32Array(256), GY = new Float32Array(256), GZ = new Float32Array(256);
{
  const r = rng(77);
  for (let i = 0; i < 256; i++) PERM[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0, t = PERM[i];
    PERM[i] = PERM[j]; PERM[j] = t;
  }
  for (let i = 0; i < 256; i++) {
    PERM[i + 256] = PERM[i];
    const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    GX[i] = s * Math.cos(a); GY[i] = s * Math.sin(a); GZ[i] = z;
  }
}

const grad = (h: number, a: number, b: number, c: number): number => GX[h] * a + GY[h] * b + GZ[h] * c;

/** gradient noise, about -1..1 */
export function noise3(x: number, y: number, z: number, seed = 0): number {
  x += seed * 17.13; z -= seed * 9.71;
  const xf = Math.floor(x), yf = Math.floor(y), zf = Math.floor(z);
  const fx = x - xf, fy = y - yf, fz = z - zf;
  const X = xf & 255, Y = yf & 255, Z = zf & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const A = PERM[X] + Y, B = PERM[(X + 1) & 255] + Y;
  const AA = PERM[A & 255] + Z, AB = PERM[(A + 1) & 255] + Z, BA = PERM[B & 255] + Z, BB = PERM[(B + 1) & 255] + Z;
  const x1 = grad(PERM[AA], fx, fy, fz), x2 = grad(PERM[BA], fx - 1, fy, fz);
  const x3 = grad(PERM[AB], fx, fy - 1, fz), x4 = grad(PERM[BB], fx - 1, fy - 1, fz);
  const x5 = grad(PERM[AA + 1], fx, fy, fz - 1), x6 = grad(PERM[BA + 1], fx - 1, fy, fz - 1);
  const x7 = grad(PERM[AB + 1], fx, fy - 1, fz - 1), x8 = grad(PERM[BB + 1], fx - 1, fy - 1, fz - 1);
  const a = x1 + (x2 - x1) * u, b = x3 + (x4 - x3) * u, c = x5 + (x6 - x5) * u, d = x7 + (x8 - x7) * u;
  const e = a + (b - a) * v, f = c + (d - c) * v;
  return (e + (f - e) * w) * 1.5;
}

export function fbm3(x: number, y: number, z: number, octaves: number, seed = 0): number {
  let s = 0, a = 0.5, f = 1;
  for (let o = 0; o < octaves; o++) {
    s += a * noise3(x * f, y * f, z * f, seed + o * 3);
    a *= 0.5; f *= 2.03;
  }
  return s;
}

/** 0..1, sharp crests at 1 */
export function ridge3(x: number, y: number, z: number, octaves: number, seed = 0): number {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let o = 0; o < octaves; o++) {
    const r = 1 - Math.abs(noise3(x * f, y * f, z * f, seed + o * 5));
    s += a * r * r; n += a;
    a *= 0.5; f *= 2.1;
  }
  return s / n;
}

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ───────────── geometry builder ─────────────

export type Out = Float64Array; // x, y, z, u, v (u = NaN: box projection)
export type V3 = [number, number, number];

export interface BoxOpts {
  /** lattice segments per axis including the two bevel strips (min 3) */
  seg?: V3;
  bevel?: number;
  /** 0..1 strength of chipped edges */
  chip?: number;
  /** inward displacement of side faces in m */
  rough?: number;
  seed?: number;
  /** maps the local box point to its final place, e.g. bending voussoirs */
  warp?: (p: Out) => void;
  /** jitter of interior lattice lines, 0..1 */
  jitter?: number;
  /** base darkening 0..1 */
  ao?: number;
  /** 0..1 green growth on upper faces and edges */
  moss?: number;
}
export interface LatheOpts {
  a0?: number;
  a1?: number;
  /** radius modifier (angle, profile index, radius) */
  mod?: (a: number, j: number, r: number) => number;
  /** whole number of texture repeats around; default from circumference */
  repeat?: number;
  /** box projection instead of wrapped UVs, for flat caps */
  planar?: boolean;
  flip?: boolean;
}

const UP = { x: 0, y: 1, z: 0 };

/**
 * Writes triangles straight into typed arrays. Winding convention of all methods: a triangle (a,b,c)
 * is visible from the side of cross(b-a, c-a) computed numerically; the flip needed by Babylon is internal.
 * Normals are derived at the end from a position weld and a crease angle set per part.
 */
export class Geo {
  private p = new Float32Array(3 * 512);
  private t = new Float32Array(2 * 512);
  private c = new Float32Array(4 * 512);
  private part = new Int32Array(512);
  private boxUv = new Uint8Array(512);
  private idx = new Uint32Array(3 * 1024);
  nv = 0;
  ni = 0;
  private creases: number[] = [0.7];
  private softs: ([number, number, number, number] | null)[] = [null];
  private m: number[] | null = null;
  private stack: (number[] | null)[] = [];
  private flipped = false;
  private readonly o: Out = new Float64Array(5);
  /** current vertex tint */
  r = 1; g = 1; b = 1; a = 1;
  /** box projection offset */
  ou = 0; ov = 0;
  /** ignore explicit UVs of the primitives and use the box projection */
  boxOnly = false;
  /** density of the box projection, for small precious things */
  boxScale = 1;
  /** multiplies the tint, called with pre-transform coordinates */
  shade: ((x: number, y: number, z: number) => number) | null = null;

  get triangles(): number { return this.ni / 3; }
  /** removes the triangles whose centre satisfies the test */
  cut(gone: (x: number, y: number, z: number) => boolean): void {
    const { p, idx } = this;
    let n = 0;
    for (let i = 0; i < this.ni; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      if (gone((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3)) continue;
      idx[n] = idx[i]; idx[n + 1] = idx[i + 1]; idx[n + 2] = idx[i + 2]; n += 3;
    }
    this.ni = n;
  }
  multiply(t: readonly [number, number, number]): void { for (let i = 0; i < this.nv; i++) for (let k = 0; k < 3; k++) this.c[i * 4 + k] *= t[k]; }

  /** starts a new smoothing part; vertices are never smoothed across parts */
  begin(creaseDeg = 45, soft: [number, number, number, number] | null = null): this {
    // soft [x, y, z, k]: normals bend by k towards the direction away from that point (foliage volumes)
    this.softs.push(soft);
    this.creases.push(Math.cos((creaseDeg * Math.PI) / 180));
    return this;
  }
  tint(r: number, g = r, b = r): this { this.r = r; this.g = g; this.b = b; return this; }
  offset(u: number, v: number): this { this.ou = u; this.ov = v; return this; }

  /** nested transform, Babylon conventions (scale, then rotation Z X Y, then translation) */
  push(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): this {
    const cx = Math.cos(rx), Sx = Math.sin(rx), cy = Math.cos(ry), Sy = Math.sin(ry), cz = Math.cos(rz), Sz = Math.sin(rz);
    // rows: images of the local axes
    const ax = (a: number, b: number, c: number): V3 => {
      const x1 = a * cz - b * Sz, y1 = a * Sz + b * cz;
      const y2 = y1 * cx - c * Sx, z2 = y1 * Sx + c * cx;
      return [x1 * cy + z2 * Sy, y2, -x1 * Sy + z2 * cy];
    };
    const X = ax(sx, 0, 0), Y = ax(0, sy, 0), Z = ax(0, 0, sz);
    let n = [X[0], X[1], X[2], Y[0], Y[1], Y[2], Z[0], Z[1], Z[2], x, y, z];
    const q = this.m;
    this.stack.push(q);
    if (q) {
      const r: number[] = [];
      for (let i = 0; i < 4; i++) {
        const a = n[i * 3], b = n[i * 3 + 1], c = n[i * 3 + 2], w = i === 3 ? 1 : 0;
        for (let k = 0; k < 3; k++) r.push(a * q[k] + b * q[3 + k] + c * q[6 + k] + w * q[9 + k]);
      }
      n = r;
    }
    this.setM(n);
    return this;
  }
  pop(): this { this.setM(this.stack.pop() ?? null); return this; }
  private setM(n: number[] | null): void {
    this.m = n;
    this.flipped = !!n && n[0] * (n[4] * n[8] - n[5] * n[7]) - n[1] * (n[3] * n[8] - n[5] * n[6]) + n[2] * (n[3] * n[7] - n[4] * n[6]) < 0;
  }

  v(x: number, y: number, z: number, u = NaN, w = 0): number {
    const i = this.nv++;
    if (i >= this.part.length) this.growV();
    const s = this.shade ? this.shade(x, y, z) : 1;
    const m = this.m;
    const p = this.p, i3 = i * 3;
    if (m) {
      p[i3] = x * m[0] + y * m[3] + z * m[6] + m[9];
      p[i3 + 1] = x * m[1] + y * m[4] + z * m[7] + m[10];
      p[i3 + 2] = x * m[2] + y * m[5] + z * m[8] + m[11];
    } else { p[i3] = x; p[i3 + 1] = y; p[i3 + 2] = z; }
    if (u !== u || this.boxOnly) { this.boxUv[i] = 1; this.t[i * 2] = this.ou; this.t[i * 2 + 1] = this.ov; }
    else { this.boxUv[i] = 0; this.t[i * 2] = u; this.t[i * 2 + 1] = w; }
    const c = this.c, i4 = i * 4;
    c[i4] = this.r * s; c[i4 + 1] = this.g * s; c[i4 + 2] = this.b * s; c[i4 + 3] = this.a;
    this.part[i] = this.creases.length - 1;
    return i;
  }
  private growV(): void {
    const g = <T extends Float32Array | Int32Array | Uint8Array>(a: T): T => {
      const n = new (a.constructor as new (n: number) => T)(a.length * 2);
      n.set(a);
      return n;
    };
    this.p = g(this.p); this.t = g(this.t); this.c = g(this.c); this.part = g(this.part); this.boxUv = g(this.boxUv);
  }
  tri(a: number, b: number, c: number): void {
    if (this.ni + 3 > this.idx.length) { const n = new Uint32Array(this.idx.length * 2); n.set(this.idx); this.idx = n; }
    const f = this.flipped;
    this.idx[this.ni++] = a;
    this.idx[this.ni++] = f ? b : c;
    this.idx[this.ni++] = f ? c : b;
  }
  quad(a: number, b: number, c: number, d: number): void { this.tri(a, b, c); this.tri(a, c, d); }

  /** (nu+1) x (nv+1) patch; visible from cross(dP/di, dP/dj), or the other side with flip */
  grid(nu: number, nv: number, f: (i: number, j: number, o: Out) => void, flip = false): this {
    const o = this.o, base = this.nv;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        o[3] = NaN; o[4] = 0;
        f(i, j, o);
        this.v(o[0], o[1], o[2], o[3], o[4]);
      }
    const w = nu + 1;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * w + i, b = a + 1, c = b + w, d = a + w;
        // alternate diagonals hide the lattice
        if ((i + j) & 1) flip ? (this.tri(a, d, b), this.tri(b, d, c)) : (this.tri(a, b, d), this.tri(b, c, d));
        else flip ? (this.tri(a, c, b), this.tri(a, d, c)) : (this.tri(a, b, c), this.tri(a, c, d));
      }
    return this;
  }

  /** flat quad from 4 points */
  face(a: V3, b: V3, c: V3, d: V3): this {
    this.quad(this.v(...a), this.v(...b), this.v(...c), this.v(...d));
    return this;
  }

  /** rounded, optionally chipped box centred at the origin; top interior is exactly flat */
  box(w: number, h: number, d: number, opt: BoxOpts = {}): this {
    const seg = opt.seg ?? [3, 3, 3];
    const bv = Math.min(opt.bevel ?? 0.03, w * 0.35, h * 0.35, d * 0.35);
    const chip = opt.chip ?? 0, rough = opt.rough ?? 0, seed = opt.seed ?? 1, jit = opt.jitter ?? 0.6, ao = opt.ao ?? 0.25;
    const half: V3 = [w / 2, h / 2, d / 2];
    const ax: number[][] = [];
    for (let k = 0; k < 3; k++) {
      const n = seg[k], H = half[k], l: number[] = [-H, -H + bv];
      const inner = n - 2;
      for (let i = 1; i < inner; i++) l.push(-H + bv + (2 * (H - bv) * (i + (hash3(i, k, 7, seed) - 0.5) * jit)) / inner);
      l.push(H - bv, H);
      ax.push(l);
    }
    const [X, Y, Z] = ax, [nx, ny, nz] = seg;
    const o = this.o, S = 0.57735, Q = 0.70711;
    const vert = (ix: number, iy: number, iz: number): number => {
      const ex = ix === 0 ? -1 : ix === nx ? 1 : 0, ey = iy === 0 ? -1 : iy === ny ? 1 : 0, ez = iz === 0 ? -1 : iz === nz ? 1 : 0;
      const e = Math.abs(ex) + Math.abs(ey) + Math.abs(ez);
      let x = clamp(X[ix], -half[0] + bv, half[0] - bv), y = clamp(Y[iy], -half[1] + bv, half[1] - bv), z = clamp(Z[iz], -half[2] + bv, half[2] - bv);
      const rnd = hash3(ix, iy, iz, seed);
      let k = bv * (e === 1 ? 1 : e === 2 ? Q : S);
      let s = 1;
      if (e > 1) {
        if (chip) k -= bv * chip * (rnd > 0.72 ? 1.9 : rnd * 0.8);
        s = 1.1;
      } else if (rough && ey !== 1) k -= rough * rnd;
      if (e === 1 && chip) {
        // uneven chamfer width
        const q = bv * chip * hash3(iz, ix, iy, seed + 5) * 0.9;
        if (!ex && (ix === 1 || ix === nx - 1)) x -= Math.sign(x) * Math.min(q, Math.abs(x) * 0.3);
        if (!ey && (iy === 1 || iy === ny - 1)) y -= Math.sign(y) * Math.min(q, Math.abs(y) * 0.3);
        if (!ez && (iz === 1 || iz === nz - 1)) z -= Math.sign(z) * Math.min(q, Math.abs(z) * 0.3);
      }
      x += ex * k; y += ey * k; z += ez * k;
      s *= 1 - ao * (1 - smooth(-half[1], -half[1] + Math.min(h, 1.2), y)) * (ey < 0 ? 1.5 : 1);
      if (ey === 0 && e === 1) s *= 0.95 + rnd * 0.08;
      o[0] = x; o[1] = y; o[2] = z; o[3] = NaN; o[4] = 0;
      if (opt.warp) opt.warp(o);
      const r = this.r, g = this.g, b = this.b;
      this.r *= s; this.g *= s; this.b *= s;
      if (opt.moss) {
        const q = clamp(opt.moss * (ey > 0 ? 1.2 : 0.75 * smooth(-half[1], half[1], y)) * (0.35 + rnd), 0, 1);
        this.r *= 1 - 0.5 * q; this.g *= 1 - 0.18 * q; this.b *= 1 - 0.62 * q;
      }
      const id = this.v(o[0], o[1], o[2], o[3], o[4]);
      this.r = r; this.g = g; this.b = b;
      return id;
    };
    const side = (na: number, nb: number, at: (i: number, j: number) => number) => {
      const base = this.nv, W = na + 1;
      for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) at(i, j);
      for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
        const a = base + j * W + i;
        // corner cells need the diagonal that ends in the corner
        if ((i < na / 2) === (j < nb / 2)) this.quad(a, a + 1, a + 1 + W, a + W);
        else { this.tri(a, a + 1, a + W); this.tri(a + 1, a + 1 + W, a + W); }
      }
    };
    side(nz, nx, (i, j) => vert(j, ny, i)); // top
    side(nx, nz, (i, j) => vert(i, 0, j)); // bottom
    side(ny, nz, (i, j) => vert(nx, i, j)); // +x
    side(nz, ny, (i, j) => vert(0, j, i)); // -x
    side(nx, ny, (i, j) => vert(i, j, nz)); // +z
    side(ny, nx, (i, j) => vert(j, i, 0)); // -z
    return this;
  }

  /** surface of revolution about Y; profile [r, y] listed bottom to top is visible from outside. Angle 0 = +Z, clockwise from above */
  lathe(profile: readonly (readonly [number, number])[], seg: number, opt: LatheOpts = {}): this {
    const a0 = opt.a0 ?? 0, a1 = opt.a1 ?? Math.PI * 2;
    let rm = 0;
    const len: number[] = [0];
    for (let i = 0; i < profile.length; i++) {
      rm = Math.max(rm, profile[i][0]);
      if (i) len.push(len[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
    }
    const turns = (rm * (a1 - a0)) / 4, rep = opt.repeat ?? (turns < 0.75 ? turns : Math.round(turns)); // a seam on thin things beats squeezed texels
    const ou = this.ou, ov = this.ov;
    return this.grid(seg, profile.length - 1, (i, j, o) => {
      const f = i === seg && a1 - a0 > 6.28 ? 0 : i / seg;
      const a = a0 + (a1 - a0) * f;
      let r = profile[j][0];
      if (opt.mod) r = opt.mod(a, j, r);
      o[0] = Math.sin(a) * r; o[1] = profile[j][1]; o[2] = Math.cos(a) * r;
      if (opt.planar) return;
      o[3] = (i / seg) * rep + ou; o[4] = len[j] / 4 + ov;
    }, opt.flip);
  }

  ellipsoid(rx: number, ry: number, rz: number, su = 12, sv = 8, mod?: (o: Out) => void): this {
    return this.grid(su, sv, (i, j, o) => {
      const a = ((i % su) / su) * Math.PI * 2, b = (j / sv - 0.5) * Math.PI, c = j === 0 || j === sv ? 0 : Math.cos(b);
      o[0] = Math.sin(a) * c * rx; o[1] = Math.sin(b) * ry; o[2] = Math.cos(a) * c * rz;
      mod?.(o);
    });
  }

  /** circular sweep along a polyline, radius constant or per parameter 0..1 */
  tube(path: readonly V3[], radius: number | ((t: number) => number), seg = 8, caps = true): this {
    const n = path.length - 1;
    const closed = Math.hypot(path[0][0] - path[n][0], path[0][1] - path[n][1], path[0][2] - path[n][2]) < 1e-6;
    // parallel transported frame
    const T: V3[] = [], N: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const a = path[i === 0 ? (closed ? n - 1 : 0) : i - 1], b = path[i === n ? (closed ? 1 : n) : i + 1];
      const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.hypot(x, y, z) || 1;
      T.push([x / l, y / l, z / l]);
    }
    let nr: V3 = Math.abs(T[0][1]) < 0.9 ? [UP.x, UP.y, UP.z] : [1, 0, 0];
    for (let i = 0; i <= n; i++) {
      const t = T[i], d = nr[0] * t[0] + nr[1] * t[1] + nr[2] * t[2];
      const x = nr[0] - t[0] * d, y = nr[1] - t[1] * d, z = nr[2] - t[2] * d, l = Math.hypot(x, y, z) || 1;
      nr = [x / l, y / l, z / l];
      N.push(nr);
    }
    if (closed) N[n] = N[0];
    let len = 0;
    const L = [0];
    for (let i = 1; i <= n; i++) L.push((len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2])));
    const ou = this.ou, ov = this.ov;
    this.grid(seg, n, (i, j, o) => {
      const a = ((i % seg) / seg) * Math.PI * 2, t = T[j], q = N[j], r = typeof radius === 'number' ? radius : radius(j / n);
      const bx = t[1] * q[2] - t[2] * q[1], by = t[2] * q[0] - t[0] * q[2], bz = t[0] * q[1] - t[1] * q[0];
      const c = Math.cos(a) * r, s = Math.sin(a) * r;
      o[0] = path[j][0] + q[0] * c + bx * s; o[1] = path[j][1] + q[1] * c + by * s; o[2] = path[j][2] + q[2] * c + bz * s;
      o[3] = i / seg / 4 + ou; o[4] = L[j] / 4 + ov;
    });
    if (caps && !closed)
      for (const e of [0, n]) {
        const r = typeof radius === 'number' ? radius : radius(e / n);
        if (r < 1e-3) continue;
        const start = this.nv - 0, t = T[e], q = N[e];
        const bx = t[1] * q[2] - t[2] * q[1], by = t[2] * q[0] - t[0] * q[2], bz = t[0] * q[1] - t[1] * q[0];
        this.v(...path[e]);
        for (let i = 0; i <= seg; i++) {
          const a = ((i % seg) / seg) * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r;
          this.v(path[e][0] + q[0] * c + bx * s, path[e][1] + q[1] * c + by * s, path[e][2] + q[2] * c + bz * s);
        }
        for (let i = 1; i <= seg; i++) e ? this.tri(start, start + i, start + i + 1) : this.tri(start, start + i + 1, start + i);
      }
    return this;
  }

  /**
   * Extruded star-shaped outline in XY (counter-clockwise), front at +z = depth with a bevel towards `inset`.
   * The dome value raises the centre point.
   */
  prism(poly: readonly (readonly [number, number])[], depth: number, bevel = 0, dome = 0, back = true): this {
    const n = poly.length;
    let cx = 0, cy = 0;
    for (const q of poly) { cx += q[0] / n; cy += q[1] / n; }
    const ring = (s: number, z: number): number[] => poly.map(q => {
      const dx = q[0] - cx, dy = q[1] - cy, l = Math.hypot(dx, dy) || 1, k = Math.max(0.2, 1 - s / l);
      return this.v(cx + dx * k, cy + dy * k, z);
    });
    const A = ring(0, 0), B = ring(0, depth - bevel), C = bevel ? ring(bevel, depth) : B;
    const top = this.v(cx, cy, depth + dome);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.quad(A[i], A[j], B[j], B[i]);
      if (bevel) this.quad(B[i], B[j], C[j], C[i]);
      this.tri(top, C[i], C[j]);
    }
    if (back) { const c = this.v(cx, cy, 0); for (let i = 0; i < n; i++) this.tri(c, A[(i + 1) % n], A[i]); }
    return this;
  }

  /** computes crease normals and box UVs, returns plain arrays */
  data(): VertexData {
    const { p, idx, nv, part, creases, boxScale: bs } = this;
    const nt = this.ni / 3;
    const fn = new Float32Array(nt * 3), fl = new Float32Array(nt);
    for (let f = 0; f < nt; f++) {
      const a = idx[f * 3] * 3, b = idx[f * 3 + 1] * 3, c = idx[f * 3 + 2] * 3;
      const ux = p[c] - p[a], uy = p[c + 1] - p[a + 1], uz = p[c + 2] - p[a + 2], vx = p[b] - p[a], vy = p[b + 1] - p[a + 1], vz = p[b + 2] - p[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z);
      fn[f * 3] = x; fn[f * 3 + 1] = y; fn[f * 3 + 2] = z; fl[f] = l;
    }
    // weld by quantised position + part
    let cap = 1024;
    while (cap < nv * 2) cap *= 2;
    const table = new Int32Array(cap).fill(-1), weld = new Int32Array(nv);
    const qx = new Int32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      const x = Math.round(p[i * 3] * 4000), y = Math.round(p[i * 3 + 1] * 4000), z = Math.round(p[i * 3 + 2] * 4000);
      qx[i * 3] = x; qx[i * 3 + 1] = y; qx[i * 3 + 2] = z;
      let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(part[i], 2654435);
      h = (h ^ (h >>> 13)) & (cap - 1);
      for (;;) {
        const e = table[h];
        if (e < 0) { table[h] = i; weld[i] = i; break; }
        if (qx[e * 3] === x && qx[e * 3 + 1] === y && qx[e * 3 + 2] === z && part[e] === part[i]) { weld[i] = e; break; }
        h = (h + 1) & (cap - 1);
      }
    }
    const start = new Int32Array(nv + 1);
    for (let f = 0; f < nt; f++) if (fl[f] > 1e-9) for (let k = 0; k < 3; k++) start[weld[idx[f * 3 + k]] + 1]++;
    for (let i = 0; i < nv; i++) start[i + 1] += start[i];
    const fill = start.slice(0, nv), adj = new Int32Array(start[nv]);
    for (let f = 0; f < nt; f++) if (fl[f] > 1e-9) for (let k = 0; k < 3; k++) adj[fill[weld[idx[f * 3 + k]]]++] = f;

    const max = nt * 3;
    const P = new Float32Array(max * 3), N = new Float32Array(max * 3), U = new Float32Array(max * 2), C = new Float32Array(max * 4);
    const I = new Uint32Array(max);
    const head = new Int32Array(nv).fill(-1), next = new Int32Array(max), axisOf = new Uint8Array(max);
    const cn = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    let n = 0, ni = 0;
    for (let f = 0; f < nt; f++) {
      if (fl[f] <= 1e-9) continue;
      const fx = fn[f * 3], fy = fn[f * 3 + 1], fz = fn[f * 3 + 2], L = fl[f];
      let sx = 0, sy = 0, sz = 0;
      for (let k = 0; k < 3; k++) {
        const v = idx[f * 3 + k], w = weld[v], cos = creases[part[v]] * L;
        let x = 0, y = 0, z = 0;
        for (let e = start[w]; e < start[w + 1]; e++) {
          const q = adj[e], qa = fn[q * 3], qb = fn[q * 3 + 1], qc = fn[q * 3 + 2];
          if (qa * fx + qb * fy + qc * fz >= cos * fl[q] * 0.99999) { x += qa; y += qb; z += qc; }
        }
        const l = Math.sqrt(x * x + y * y + z * z) || 1;
        cn[k * 3] = x / l; cn[k * 3 + 1] = y / l; cn[k * 3 + 2] = z / l;
        sx += x / l; sy += y / l; sz += z / l;
      }
      const X = Math.abs(sx), Y = Math.abs(sy), Z = Math.abs(sz);
      const axis = Y >= X && Y >= Z ? 1 : X >= Z ? 0 : 2;
      for (let k = 0; k < 3; k++) {
        const v = idx[f * 3 + k], ax = this.boxUv[v] ? axis + 1 : 0;
        const x = cn[k * 3], y = cn[k * 3 + 1], z = cn[k * 3 + 2];
        let e = head[v];
        while (e >= 0 && !this.softs[part[v]] && !(axisOf[e] === ax && N[e * 3] * x + N[e * 3 + 1] * y + N[e * 3 + 2] * z > 0.9995)) e = next[e];
        if (e < 0) {
          e = n++;
          next[e] = head[v]; head[v] = e; axisOf[e] = ax;
          const px = p[v * 3], py = p[v * 3 + 1], pz = p[v * 3 + 2];
          P[e * 3] = px; P[e * 3 + 1] = py; P[e * 3 + 2] = pz;
          N[e * 3] = x; N[e * 3 + 1] = y; N[e * 3 + 2] = z;
          const s = this.softs[part[v]];
          if (s) {
            let ax = px - s[0], ay = py - s[1], az = pz - s[2], l = Math.hypot(ax, ay, az) || 1;
            ax = x * (1 - s[3]) + (ax / l) * s[3]; ay = y * (1 - s[3]) + (ay / l) * s[3]; az = z * (1 - s[3]) + (az / l) * s[3]; l = Math.hypot(ax, ay, az) || 1;
            N[e * 3] = ax / l; N[e * 3 + 1] = ay / l; N[e * 3 + 2] = az / l;
          }
          const u = this.t[v * 2], w = this.t[v * 2 + 1];
          U[e * 2] = ax === 0 ? u : u + ((ax === 1 ? pz : px) / 4) * bs;
          U[e * 2 + 1] = ax === 0 ? w : w + ((ax === 2 ? pz : py) / 4) * bs;
          for (let q = 0; q < 4; q++) C[e * 4 + q] = this.c[v * 4 + q];
        }
        I[ni++] = e;
      }
    }
    const d = new VertexData();
    d.positions = P.slice(0, n * 3); d.normals = N.slice(0, n * 3); d.uvs = U.slice(0, n * 2); d.colors = C.slice(0, n * 4);
    d.indices = n < 65536 ? new Uint16Array(I.subarray(0, ni)) as unknown as Uint32Array : I.slice(0, ni);
    return d;
  }

  build(name: string, scene: Scene, material: Material | null = null): Mesh {
    const m = new Mesh(name, scene);
    this.data().applyToMesh(m);
    m.material = material;
    return m;
  }
}

/** one builder per material; flush() makes one mesh per material */
export class Kit {
  /** carved parts: textured masonry becomes plain stone in the same tone */
  tones: Partial<Record<MatName, readonly [number, number, number]>> | null = null;
  private readonly map = new Map<MatName | Material, Geo>();
  constructor(private readonly scene: Scene, private readonly mats: MaterialLibrary) {}
  g(mat: MatName | Material): Geo {
    let g = this.map.get(mat);
    if (!g) this.map.set(mat, (g = new Geo()));
    return g;
  }
  flush(name: string, parent: TransformNode | null = null): Mesh[] {
    const out: Mesh[] = [];
    for (const [k, g] of this.map) {
      if (!g.ni) continue;
      const tone = typeof k === 'string' ? this.tones?.[k] : undefined;
      if (tone) g.multiply(tone);
      const m = g.build(`${name}.${typeof k === 'string' ? k : k.name}`, this.scene, typeof k === 'string' ? this.mats.get(tone ? 'ashlar' : k) : k);
      m.parent = parent;
      m.receiveShadows = true;
      out.push(m);
    }
    this.map.clear();
    return out;
  }
}

/** Catmull-Rom curve through the points, n steps per span */
export function spline(q: readonly V3[], n: number): V3[] {
  const out: V3[] = [], at = (i: number) => q[clamp(i, 0, q.length - 1)];
  for (let i = 0; i + 1 < q.length; i++) for (let s = 0; s < n; s++) {
    const t = s / n, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push([0, 1, 2].map(k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)) as V3);
  }
  out.push([...q[q.length - 1]]);
  return out;
}

// ───────────── merging ─────────────

/** size of the grid that swallows detail, per material: stone seen from the third person needs no chips and double bevels */
const GRID: Partial<Record<string, number>> = { ashlar: 0.09, cliff: 0.42, caveRock: 0.36, cliffFar: 0.8, caveRockFar: 0.8, mossFar: 0.8, bark: 0.06 };

/** Vertex clustering: vertices in one cell share the place of the first of them, triangles that vanish are dropped. Closed surfaces stay closed. */
export function thinOut(P: Float32Array, N: Float32Array, U: Float32Array, C: Float32Array, I: ArrayLike<number>, cell: number): { P: Float32Array; N: Float32Array; U: Float32Array; C: Float32Array; I: Uint32Array | Uint16Array } {
  const n = P.length / 3, spot = new Map<number, number>(), first = new Uint32Array(n), same = new Map<string, number>(), to = new Uint32Array(n), keep: number[] = [];
  const q = (v: number): number => Math.floor(v / cell) + 50_000;
  for (let i = 0; i < n; i++) {
    const k = (q(P[i * 3]) * 100_000 + q(P[i * 3 + 1])) * 100_000 + q(P[i * 3 + 2]);
    // 5+5+5 digits fit into a double exactly
    let f = spot.get(k);
    if (f === undefined) spot.set(k, (f = i));
    first[i] = f;
    // facing and texture island keep creases and the marks for StonePlugin apart
    const a = `${f}|${Math.round(N[i * 3] * 1.5)},${Math.round(N[i * 3 + 1] * 1.5)},${Math.round(N[i * 3 + 2] * 1.5)}|${Math.round(U[i * 2])},${Math.round(U[i * 2 + 1])}`;
    let t = same.get(a);
    if (t === undefined) { same.set(a, (t = keep.length)); keep.push(i); }
    to[i] = t;
  }
  const tri: number[] = [];
  for (let i = 0; i < I.length; i += 3) {
    const a = first[I[i]], b = first[I[i + 1]], c = first[I[i + 2]];
    if (a !== b && b !== c && a !== c) tri.push(to[I[i]], to[I[i + 1]], to[I[i + 2]]);
  }
  const m = keep.length, o = { P: new Float32Array(m * 3), N: new Float32Array(m * 3), U: new Float32Array(m * 2), C: new Float32Array(m * 4), I: m < 65536 ? new Uint16Array(tri) : new Uint32Array(tri) };
  keep.forEach((i, k) => {
    const f = first[i];
    for (let j = 0; j < 3; j++) { o.P[k * 3 + j] = P[f * 3 + j]; o.N[k * 3 + j] = N[i * 3 + j]; }
    for (let j = 0; j < 2; j++) o.U[k * 2 + j] = U[i * 2 + j];
    for (let j = 0; j < 4; j++) o.C[k * 4 + j] = C[i * 4 + j];
  });
  return o;
}

/** normals and colours in a byte per number instead of four: saves about 80 MB. Lit edges painted brighter than white are cut at white */
function packed(m: Mesh, N: Float32Array, C: Float32Array): void {
  const engine = m.getEngine(), n = new Int8Array((N.length / 3) * 4);
  for (let i = 0, o = 0; i < N.length; i += 3, o += 4) for (let k = 0; k < 3; k++) n[o + k] = Math.round(N[i + k] * 127);
  m.setVerticesBuffer(new VertexBuffer(engine, n, 'normal', { updatable: false, size: 4, stride: 4, useBytes: true, type: VertexBuffer.BYTE, normalized: true }));
  const c = new Uint8Array(C.length);
  for (let i = 0; i < C.length; i++) c[i] = Math.round(Math.min(1, C[i]) * 255);
  m.setVerticesBuffer(new VertexBuffer(engine, c, 'color', { updatable: false, size: 4, stride: 4, useBytes: true, type: VertexBuffer.UNSIGNED_BYTE, normalized: true }));
}

/**
 * Bakes world matrices and joins static meshes sharing a material. Sources are disposed, results are frozen.
 * Meshes that cannot be merged (thin instances, no vertex colours) are only frozen and passed through.
 */
export function mergeByMaterial(meshes: Mesh[], name: string, pack = false, thin = false): Mesh[] {
  const groups = new Map<Material | null, Mesh[]>(), out: Mesh[] = [];
  for (const m of meshes) {
    if (m.isDisposed()) continue;
    m.computeWorldMatrix(true);
    if (m.hasThinInstances || !m.getTotalVertices() || !m.isVerticesDataPresent('color') || !m.isVerticesDataPresent('uv')) {
      m.freezeWorldMatrix();
      out.push(m);
      continue;
    }
    const g = groups.get(m.material);
    if (g) g.push(m); else groups.set(m.material, [m]);
  }
  for (const [mat, list] of groups) {
    let nv = 0, ni = 0;
    for (const m of list) { nv += m.getTotalVertices(); ni += m.getTotalIndices(); }
    let P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = new Float32Array(nv * 4);
    let I: Uint16Array | Uint32Array = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni);
    let v = 0, i = 0;
    for (const m of list) {
      const p = m.getVerticesData('position')!, n = m.getVerticesData('normal')!, idx = m.getIndices()!;
      const w = m.getWorldMatrix().m, det = m.getWorldMatrix().determinant();
      // inverse transpose handles non-uniform scale; cofactors avoid the division
      const c00 = w[5] * w[10] - w[6] * w[9], c01 = w[6] * w[8] - w[4] * w[10], c02 = w[4] * w[9] - w[5] * w[8];
      const c10 = w[2] * w[9] - w[1] * w[10], c11 = w[0] * w[10] - w[2] * w[8], c12 = w[1] * w[8] - w[0] * w[9];
      const c20 = w[1] * w[6] - w[2] * w[5], c21 = w[2] * w[4] - w[0] * w[6], c22 = w[0] * w[5] - w[1] * w[4];
      const s = det < 0 ? -1 : 1;
      for (let k = 0; k < p.length; k += 3) {
        const x = p[k], y = p[k + 1], z = p[k + 2], o = v * 3 + k;
        P[o] = x * w[0] + y * w[4] + z * w[8] + w[12];
        P[o + 1] = x * w[1] + y * w[5] + z * w[9] + w[13];
        P[o + 2] = x * w[2] + y * w[6] + z * w[10] + w[14];
        const a = n[k], b = n[k + 1], c = n[k + 2];
        const nx = (a * c00 + b * c10 + c * c20) * s, ny = (a * c01 + b * c11 + c * c21) * s, nz = (a * c02 + b * c12 + c * c22) * s;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        N[o] = nx / l; N[o + 1] = ny / l; N[o + 2] = nz / l;
      }
      U.set(m.getVerticesData('uv')!, v * 2);
      C.set(m.getVerticesData('color')!, v * 4);
      if (det < 0) for (let k = 0; k < idx.length; k += 3) { I[i++] = idx[k] + v; I[i++] = idx[k + 2] + v; I[i++] = idx[k + 1] + v; }
      else for (let k = 0; k < idx.length; k++) I[i++] = idx[k] + v;
      v += p.length / 3;
    }
    const scene = list[0].getScene(), cell = thin ? GRID[mat?.name ?? ''] : undefined;
    if (cell) ({ P, N, U, C, I } = thinOut(P, N, U, C, I, cell) as { P: typeof P; N: typeof N; U: typeof U; C: typeof C; I: typeof I });
    const m = new Mesh(`${name}.${mat?.name ?? 'none'}`, scene);
    const d = new VertexData();
    d.positions = P; d.uvs = U; d.indices = I as unknown as Uint32Array;
    if (!pack) { d.normals = N; d.colors = C; }
    d.applyToMesh(m);
    if (pack) { packed(m, N, C); m.computeWorldMatrix(true); m.geometry!.clearCachedData(); }
    m.material = mat;
    m.receiveShadows = list.some(q => q.receiveShadows);
    for (const q of list) q.dispose(false, false);
    m.freezeWorldMatrix();
    m.doNotSyncBoundingInfo = true;
    out.push(m);
  }
  return out;
}
