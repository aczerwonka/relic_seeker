import type { MatName } from '../../core/contracts';
import { clamp, fbm3, Geo, hash3, lerp, noise3, ridge3, rng, smooth, type Out, type V3 } from '../Geometry';
import { vary } from './stone';

const TAU = Math.PI * 2;
/** atlas cells of the `leaf` material: u0, v0, u1, v1 */
export { LEAF_ATLAS as ATLAS } from '../TexturePainter';
import { LEAF_ATLAS as ATLAS } from '../TexturePainter';

// ───────────── rocks ─────────────

/** faceted boulder: superellipsoid cut by random planes, scaled to fill w x h x d exactly */
export function rock(g: Geo, o: { w: number; h: number; d: number; seed: number; flatTop?: boolean }, detail = 0): void {
  const { w, h, d } = o, r = rng(o.seed), big = Math.max(w, h, d);
  const N = detail || (big < 0.6 ? 4 : big < 1.5 ? 6 : big < 3.5 ? 8 : 10), sd = o.seed % 211;
  const planes: number[] = [];
  for (let i = 0; i < 9; i++) {
    const z = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - z * z);
    planes.push(s * Math.cos(a), z, s * Math.sin(a), 0.78 + r() * 0.2);
  }
  const pos: number[] = [], lo = [9, 9, 9], hi = [-9, -9, -9];
  const E = o.flatTop ? 5 : 3.2;
  for (let f = 0; f < 6; f++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const a = Math.tan(((i / N) * 2 - 1) * 0.7854), b = Math.tan(((j / N) * 2 - 1) * 0.7854);
    let x = f === 0 ? 1 : f === 1 ? -1 : a, y = f === 2 ? 1 : f === 3 ? -1 : f < 2 ? a : b, z = f === 4 ? 1 : f === 5 ? -1 : b;
    let l = Math.hypot(x, y, z);
    x /= l; y /= l; z /= l;
    let q = Math.pow(Math.abs(x) ** E + Math.abs(y) ** E + Math.abs(z) ** E, -1 / E);
    for (let k = 0; k < planes.length; k += 4) {
      const c = x * planes[k] + y * planes[k + 1] + z * planes[k + 2];
      if (c > 0.05) q = Math.min(q, planes[k + 3] / c);
    }
    q *= 1 + 0.1 * noise3(x * 1.7, y * 1.7, z * 1.7, sd) + 0.045 * noise3(x * 5, y * 5, z * 5, sd + 1);
    x *= q; y *= q; z *= q;
    if (o.flatTop) y = Math.min(y, 0.68);
    l = pos.length;
    pos.push(x, y, z);
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[l + k]); hi[k] = Math.max(hi[k], pos[l + k]); }
  }
  const S = [w / (hi[0] - lo[0]), h / (hi[1] - lo[1]), d / (hi[2] - lo[2])];
  vary(g.begin(24), r);
  const [cr, cg, cb] = [g.r, g.g, g.b];
  const W = N + 1;
  for (let f = 0; f < 6; f++) {
    const base = g.nv;
    for (let k = 0; k < W * W; k++) {
      const i = (f * W * W + k) * 3, y = pos[i + 1];
      const l = lerp(0.6, 1, smooth(lo[1], lo[1] + (hi[1] - lo[1]) * 0.55, y)) * (0.94 + 0.1 * hash3(Math.round(pos[i] * 50), Math.round(y * 50), Math.round(pos[i + 2] * 50)));
      g.tint(cr * l, cg * l, cb * l);
      g.v((pos[i] - lo[0]) * S[0] - w / 2, (y - lo[1]) * S[1] - h / 2, (pos[i + 2] - lo[2]) * S[2] - d / 2);
    }
    // orientation of the (a, b) steps differs per cube face: f 0 (y,z) 1 (y,z) 2 (x,z) 3 (x,z) 4 (x,y) 5 (x,y)
    const flip = f === 1 || f === 2 || f === 5;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = base + j * W + i, b = a + 1, c = b + W, e = a + W;
      if (flip) g.quad(a, e, c, b); else g.quad(a, b, c, e);
    }
  }
  g.tint(1);
}

export function rubble(g: Geo, o: { width: number; depth: number; count: number; seed: number }): void {
  const r = rng(o.seed);
  for (let i = 0; i < o.count; i++) {
    const s = lerp(0.09, 0.5, Math.pow(r(), 2.6)), h = s * lerp(0.45, 0.85, r());
    const x = (r() + r() - 1) * o.width * 0.5, z = (r() + r() - 1) * o.depth * 0.5;
    g.push(clamp(x, s / 2 - o.width / 2, o.width / 2 - s / 2), h * 0.36, clamp(z, s / 2 - o.depth / 2, o.depth / 2 - s / 2), (r() - 0.5) * 0.5, r() * TAU, (r() - 0.5) * 0.5);
    rock(g, { w: s, h, d: s * lerp(0.6, 1, r()), seed: (r() * 1e6) | 0 }, s < 0.2 ? 2 : 3);
    g.pop();
  }
}

export function cliff(g: Geo, o: { width: number; height: number; depth: number; seed: number }): void {
  const { width: W, height: H, depth: D } = o, sd = o.seed % 199;
  const side = 5, front = clamp(Math.round(W / 0.62), 14, 66), nu = front + side * 2, nv = clamp(Math.round(H / 0.6), 10, 34);
  vary(g.begin(30), rng(o.seed), 0.4);
  const [cr, cg, cb] = [g.r, g.g, g.b];
  const relief = (x: number, y: number): number => {
    const wx = x + 1.6 * noise3(x * 0.21, y * 0.21, 5, sd), wy = y + 1.3 * noise3(x * 0.13, y * 0.2, 9, sd);
    const mass = 0.5 + 1.15 * fbm3(x * 0.075, y * 0.045, 1, 3, sd); // buttresses
    const led = wy / 2.7, st = (Math.floor(led) + smooth(0.62, 1, led - Math.floor(led))) * 2.7; // ledges
    const ck = 1 - ridge3(wx * 0.16, wy * 0.035, 3, 2, sd + 3); // vertical joints
    const cell = 0.65 * hash3(Math.floor(wx / 3.6), Math.floor(wy / 2.3), 2, sd) + 0.35 * hash3(Math.floor(wx / 1.7), Math.floor(wy / 1.1), 4, sd);
    return clamp(mass * 0.62 + 0.3 * (st / H) + 0.24 * cell + 0.3 * smooth(0.22, 0.03, ck) - 0.16, 0, 1);
  };
  const rows = nv + 4;
  g.grid(nu, rows, (i, j, p) => {
    const jit = i > 0 && i < nu && j > 0 && j < nv ? 0.35 : 0;
    const fi = i + (hash3(i, j, 1, sd) - 0.5) * jit, fj = Math.min(nv, j) + (hash3(i, j, 2, sd) - 0.5) * jit;
    const x0 = clamp((fi - side) / front, 0, 1) * W - W / 2, sk = H * (0.84 + 0.16 * clamp(0.5 + 0.8 * noise3(x0 * 0.16, 3, 1, sd) + 0.35 * noise3(x0 * 0.6, 3, 2, sd), 0, 1));
    const v = clamp(fj / nv, 0, 1), y = v * sk;
    const e = i < side ? i / side : i > nu - side ? (nu - i) / side : 1; // 0 back, 1 front corner
    let rel = relief(x0, y) * smooth(0, 1, v * 6 + 0.55);
    rel = lerp(rel, 1, 0.35 * smooth(0.9, 1, v));
    let z = -D / 2 + D * 0.62 * rel, x = x0;
    if (e < 1) z = lerp(D / 2, z, e);
    const s = Math.sign(x0), edge = 1 - smooth(0, 1, (W / 2 - Math.abs(x0)) / Math.min(3, W * 0.2));
    x -= s * edge * clamp(0.35 + 0.8 * noise3(z * 0.3, y * 0.25, 7, sd), 0, 1) * Math.min(1.4, W * 0.08) * smooth(0, 0.4, v + 0.15);
    let yy = y, l = lerp(0.7, 1, smooth(0, 0.12, v)) * lerp(1.08, 0.5, clamp((rel - (relief(x0 + 0.9, y + 0.7) + relief(x0 - 0.9, y + 0.7)) / 2) * 3 + 0.3, 0, 1));
    if (j > nv) { // cap folding to the back
      const t = (j - nv) / 4;
      z = lerp(z, D / 2, t); yy = sk * (1 - 0.1 * t * t) + 0.4 * noise3(x * 0.4, z * 0.4, 4, sd) * (1 - t) * Math.min(1, H / 6);
      yy = Math.min(yy, H); l = 0.95;
    }
    g.tint(cr * l, cg * l, cb * l);
    p[0] = x; p[1] = yy; p[2] = z;
  }, true);
  // plain back wall, only for shadows and stray views
  g.tint(0.5).begin(20);
  g.face([W / 2 - 0.2, 0, D / 2], [W / 2 - 0.2, H * 0.78, D / 2], [-W / 2 + 0.2, H * 0.78, D / 2], [-W / 2 + 0.2, 0, D / 2]);
  g.tint(1);
}

export function stalactite(g: Geo, L: number, R: number, seed: number, su = 12, sv = 9): void {
  const sd = seed % 173, bx = (hash3(seed, 1, 1) - 0.5) * R * 0.5, bz = (hash3(seed, 2, 1) - 0.5) * R * 0.5, vary0 = 0.88 + 0.12 * hash3(seed, 3, 1);
  g.begin(50).grid(su, sv, (i, j, p) => {
    const a = ((i % su) / su) * TAU, t = 1 - j / sv; // 0 at the root
    const r = R * (0.16 + 0.84 * Math.pow(1 - t, 1.7)) * (1 - smooth(0.9, 1, t)) * (1 + 0.24 * noise3(Math.sin(a) * 1.2, t * L * 1.4, Math.cos(a) * 1.2, sd) + 0.07 * Math.sin(t * L * 5 + sd));
    const l = vary0 * (0.62 + 0.42 * Math.sqrt(t)) * (0.94 + 0.12 * Math.sin(a * 5 + t * 3));
    g.tint(l);
    p[0] = Math.sin(a) * r + bx * t * t; p[1] = -t * L; p[2] = Math.cos(a) * r + bz * t * t;
  });
  g.tint(1);
}

// ───────────── cave ─────────────

export interface CaveSpec {
  width: number; depth: number; height: number; seed: number; clear?: number;
  holes: { x: number; z: number; r: number }[];
  doors: { side: 'n' | 's' | 'e' | 'w'; at: number; width: number; height: number; base?: number }[];
}

const smin = (a: number, b: number, k: number) => {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/** naive surface nets of f (positive = air) at level iso; visible from the air side unless inverted */
export function surfaceNets(
  f: Float32Array, dim: V3, stride: number, iso: number, invert: boolean,
  emit: (x: number, y: number, z: number) => number, quad: (a: number, b: number, c: number, d: number) => void,
): void {
  const [NX, NY] = dim, nx = ((dim[0] - 1) / stride) | 0, ny = ((dim[1] - 1) / stride) | 0, nz = ((dim[2] - 1) / stride) | 0;
  const at = (i: number, j: number, k: number) => f[(i + (j + k * NY) * NX) * stride] - iso;
  const ids = new Int32Array(nx * ny * nz).fill(-1), v = new Float64Array(8);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let m = 0;
    for (let c = 0; c < 8; c++) { v[c] = at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2)); if (v[c] > 0) m++; }
    if (m === 0 || m === 8) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (let c = 0; c < 8; c++) for (let b = 1; b < 8; b <<= 1) {
      if (c & b) continue;
      const p = v[c], q = v[c | b];
      if (p > 0 === q > 0) continue;
      const t = p / (p - q);
      x += (c & 1) + (b === 1 ? t : 0); y += ((c >> 1) & 1) + (b === 2 ? t : 0); z += (c >> 2) + (b === 4 ? t : 0); n++;
    }
    ids[i + (j + k * ny) * nx] = emit((i + x / n) * stride, (j + y / n) * stride, (k + z / n) * stride);
  }
  const id = (i: number, j: number, k: number) => (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : ids[i + (j + k * ny) * nx]);
  const q = (a: number, b: number, c: number, d: number, up: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (up !== invert) quad(a, b, c, d); else quad(d, c, b, a);
  };
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const a = at(i, j, k);
    if (i < nx) { const b = at(i + 1, j, k); if (a > 0 !== b > 0) q(id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k), b > a); }
    if (j < ny) { const b = at(i, j + 1, k); if (a > 0 !== b > 0) q(id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1), b > a); }
    if (k < nz) { const b = at(i, j, k + 1); if (a > 0 !== b > 0) q(id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k), b > a); }
  }
}

/** rock: inner surface; lid: coarse outer surface that blocks the sun */
export function caveShell(rockGeo: Geo, lid: Geo, o: CaveSpec): void {
  const { width: W, depth: D, height: H, holes, doors } = o, sd = o.seed % 157, clear = o.clear ?? 3;
  const M = 4.4, area = 2 * (W + D) * H * 1.25 + W * D * 1.3;
  const c = Math.max(0.45, Math.sqrt((2 * area) / 17600));
  const y0 = -0.7, odd = (n: number) => 2 * Math.ceil(n / 2) + 1;
  const dim: V3 = [odd((W + 2 * M) / c), odd((H + 1.6 - y0) / c), odd((D + 2 * M) / c)];
  const [nx, ny, nz] = dim, ox = (-(nx - 1) * c) / 2, oz = (-(nz - 1) * c) / 2;
  const fadeTo = Math.max(clear + 3, H * 0.68), minCeil = Math.min(H - 0.5, clear + 1.8), span = Math.min(W, D) * 0.36;
  const ceilAt = (x: number, z: number): number => {
    const e = Math.min(W / 2 - Math.abs(x), D / 2 - Math.abs(z)) + 1.5;
    const dome = Math.sqrt(clamp(e / span, 0, 1));
    const n = fbm3(x * 0.085, 3, z * 0.085, 3, sd) * H * 0.26 + (ridge3(x * 0.12, 8, z * 0.12, 2, sd) - 0.55) * 3;
    return clamp(H * (0.7 + 0.24 * dome) + n, minCeil, H);
  };
  const margin = (y: number) => lerp(2.05, -0.6, smooth(clear + 0.4, fadeTo, y));
  const f = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const x = ox + i * c, z = oz + k * c, hc = ceilAt(x, z);
    const dx = W / 2 - Math.abs(x), dz = D / 2 - Math.abs(z);
    let hole = -99, hr = 0;
    for (const h of holes) {
      const q = h.r * (1.04 + 0.3 * Math.max(0, noise3((x - h.x) * 0.9, 2, (z - h.z) * 0.9, sd + 7))) - Math.hypot(x - h.x, z - h.z);
      if (q > hole) { hole = q; hr = h.r; }
    }
    for (let j = 0; j < ny; j++) {
      const y = y0 + j * c, m = margin(y);
      let w = smin(dx, dz, 2.5) + m;
      if (w > -3.5 && w < 3.5) {
        // buttresses between deep recesses, stepped by horizontal strata
        const b = ridge3(x * 0.1, y * 0.045, z * 0.1, 2, sd + 2), st = y / 2.6 + 1.1 * noise3(x * 0.09, y * 0.1, z * 0.09, sd + 6), q = st - Math.floor(st);
        w += clamp(3.4 * (0.6 - b) + 1.1 * fbm3(x * 0.24, y * 0.3, z * 0.24, 2, sd) + 0.8 * (smooth(0.1, 0.85, q) * smooth(1, 0.88, q) - 0.45), -1.3, 1.9);
      }
      let v = smin(w, hc - y, 2.2);
      if (hole > -8 && y > H * 0.45) {
        const q = hole + 0.75 * Math.max(0, y - hc) + Math.min(0.4, hr * 0.15); // flared upwards so slanted sun gets in
        v = -smin(-v, -q, 0.7);
      }
      for (const d of doors) {
        const ns = d.side === 'n' || d.side === 's', out = ns ? (d.side === 'n' ? z : -z) - D / 2 : (d.side === 'e' ? x : -x) - W / 2;
        if (out < -3) continue;
        const al = Math.abs((ns ? x : z) - d.at), b = d.base ?? 0;
        let q = Math.min(d.width / 2 + 0.65 - al, d.height + 0.65 - (y - b));
        if (b > 0) q = Math.min(q, y - b + 0.3); // sill rock stays below the floor slab
        if (q < -1.5) continue;
        q += 0.35 * Math.max(0, noise3(x * 0.6, y * 0.6, z * 0.6, sd + 4)) * (b > 0 && y < b + 0.8 ? 0 : 1);
        v = Math.max(v, Math.min(q, out + 3));
      }
      f[i + (j + k * ny) * nx] = v;
    }
  }
  const sample = (x: number, y: number, z: number): number => {
    const a = clamp((x - ox) / c, 0, nx - 1.001), b = clamp((y - y0) / c, 0, ny - 1.001), e = clamp((z - oz) / c, 0, nz - 1.001);
    const i = a | 0, j = b | 0, k = e | 0, u = a - i, v = b - j, w = e - k, q = i + (j + k * ny) * nx, sy = nx, sz = nx * ny;
    const l = (p: number) => f[p] + (f[p + 1] - f[p]) * u;
    return lerp(lerp(l(q), l(q + sy), v), lerp(l(q + sz), l(q + sy + sz), v), w);
  };
  /** hard guarantees: free box, free door openings */
  const keepOut = (p: V3): void => {
    const [x, y, z] = p;
    if (y < clear && Math.abs(x) < W / 2 && Math.abs(z) < D / 2) {
      if (W / 2 - Math.abs(x) < D / 2 - Math.abs(z)) p[0] = Math.sign(x) * (W / 2 + 0.05); else p[2] = Math.sign(z) * (D / 2 + 0.05);
    }
    for (const d of doors) {
      const ns = d.side === 'n' || d.side === 's', ax = ns ? 0 : 2;
      const out = ns ? (d.side === 'n' ? p[2] : -p[2]) - D / 2 : (d.side === 'e' ? p[0] : -p[0]) - W / 2;
      if (out < -2) continue;
      const da = p[ax] - d.at, b = d.base ?? 0, a = d.width / 2 + 0.25 - Math.abs(da), t = b + d.height + 0.25 - p[1], s = b > 0 ? p[1] - b + 0.3 : 99;
      if (a <= 0 || t <= 0 || s <= 0) continue;
      if (s < a && s < t) p[1] = b - 0.3; else if (a < t) p[ax] = d.at + (Math.sign(da) || 1) * (d.width / 2 + 0.25); else p[1] = b + d.height + 0.25;
    }
  };
  const p: V3 = [0, 0, 0];
  rockGeo.begin(27);
  surfaceNets(f, dim, 1, 0, false, (i, j, k) => {
    p[0] = ox + i * c; p[1] = y0 + j * c; p[2] = oz + k * c;
    const e = 0.4;
    let gx = sample(p[0] + e, p[1], p[2]) - sample(p[0] - e, p[1], p[2]), gy = sample(p[0], p[1] + e, p[2]) - sample(p[0], p[1] - e, p[2]), gz = sample(p[0], p[1], p[2] + e) - sample(p[0], p[1], p[2] - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l; gy /= l; gz /= l;
    const ao = clamp(sample(p[0] + gx * 1.6, p[1] + gy * 1.6, p[2] + gz * 1.6) / 1.5, 0, 1);
    // small scale break-up, off the lattice
    const n = 0.3 * noise3(p[0] * 0.95, p[1] * 1.3, p[2] * 0.95, sd + 9) + 0.12 * (hash3(i * 9, j * 9, k * 9, sd) - 0.5);
    p[0] += gx * n * c + (hash3(i * 7, j * 7, k * 7, 1) - 0.5) * c * 0.3;
    p[1] += gy * n * c;
    p[2] += gz * n * c + (hash3(i * 7, j * 7, k * 7, 2) - 0.5) * c * 0.3;
    keepOut(p);
    const t = lerp(0.42, 1.02, ao) * (0.9 + 0.14 * noise3(p[0] * 0.2, p[1] * 0.5, p[2] * 0.2, sd + 1));
    rockGeo.tint(t * 1.01, t, t * 0.98);
    return rockGeo.v(p[0], p[1], p[2]);
  }, (a, b, d, e) => rockGeo.quad(a, b, d, e));
  lid.begin(60).tint(0.4);
  surfaceNets(f, dim, 2, -1.3, true, (i, j, k) => lid.v(ox + i * c, y0 + j * c, oz + k * c), (a, b, d, e) => lid.quad(a, b, d, e));
  // hanging stone in clusters
  const r = rng(o.seed + 5);
  let left = 44;
  const cells = Math.ceil(Math.sqrt((W * D) / 70));
  for (let t = 0; t < cells * cells && left > 0; t++) {
    const x = ((t % cells) + r()) * (W / cells) - W / 2, z = (((t / cells) | 0) + r()) * (D / cells) - D / 2, len = lerp(1, 4.6, r() ** 2) * clamp(H / 14, 0.5, 1.3), rad = lerp(0.3, 0.75, r()) * Math.min(1, len / 2);
    if (r() > 0.8 || holes.some(h => Math.hypot(h.x - x, h.z - z) < h.r + 1.8)) continue;
    const n = len > 2.2 ? 2 : 1;
    for (let q = 0; q < n && left > 0; q++, left--) {
      const s = q ? 0.5 : 1, X = x + q * rad * 1.7, Z = z + q * rad * (r() - 0.5) * 2, top = ceilAt(X, Z) + 0.25, L = Math.min(len * s, top - clear - 1.5);
      if (L < 0.6 || sample(X, top - 1.2, Z) < 0.2) continue;
      rockGeo.push(X, top, Z).offset(r(), r());
      stalactite(rockGeo, L, rad * lerp(s, 1, 0.3) * 1.25, (r() * 1e5) | 0, 8, 5);
      rockGeo.pop();
    }
  }
}

/** passage whose width x height section is completely free; rock lies outside, flared collars hide the joints at both ends */
export function tunnel(g: Geo, o: { width: number; height: number; length: number; mat: MatName; seed: number }): void {
  const { width: w, height: h, length: L } = o, sd = o.seed % 131, nat = o.mat === 'caveRock' || o.mat === 'cliff' || o.mat === 'dirt';
  const nu = 18, nv = Math.max(2, Math.round(L / 0.85)), amp = nat ? 0.45 : 0.06, K = 1.15;
  const section = (t: number, grow: number, p: Out): void => {
    // skirt below the floor, then a superellipse around the free box
    const th = clamp(t, 0, 1) * Math.PI, c = Math.cos(th), s = Math.sin(th), e = 0.4;
    p[0] = -Math.sign(c) * Math.pow(Math.abs(c), e) * ((w / 2) * K + grow);
    p[1] = Math.pow(Math.max(0, s), e) * (h * K + grow) - (t < 0 || t > 1 ? 0.5 : 0);
  };
  g.offset(hash3(sd, 1, 1), hash3(sd, 2, 1)).begin(nat ? 28 : 40);
  const at = (i: number, z: number, p: Out, grow = 0): void => {
    const t = (i - 1) / (nu - 2);
    section(t, 0, p);
    const n = clamp(0.35 + 0.9 * fbm3(p[0] * 0.5, p[1] * 0.5, z * 0.42 + sd, 2, sd), 0, 1) * amp + grow;
    section(t, n, p);
    p[2] = z;
    p[3] = NaN;
  };
  g.grid(nu, nv, (i, j, p) => {
    at(i, (j / nv) * L, p);
    g.tint(lerp(0.6, 0.95, clamp(p[1] / h, 0, 1)) * (0.92 + 0.12 * hash3(i, j, 1, sd)));
  }, true);
  for (const e of [0, 1]) g.begin(30).grid(nu, 2, (i, j, p) => {
    // the lip curls back into the rock, so its rim is never seen
    at(i, e * L, p, [0, 0.3, 1.5][j]);
    p[2] = (e ? L : 0) + (e ? -1 : 1) * [0, 0.12, 1.3][j];
    g.tint([0.9, 0.95, 0.6][j]);
  }, e === 1);
  g.tint(0.4).begin(60).grid(nu, 1, (i, j, p) => { at(i, j * L, p, amp + 0.35); }, false);
  g.tint(1);
}

// ───────────── plants ─────────────

/** two-sided leaf card; bent along its length, uv from an atlas cell. Vertex alpha holds 1 - sway weight */
export function card(g: Geo, cell: readonly number[], w: number, h: number, bend: number, sway: [number, number], light: [number, number], rows = 1, cx = 0, warm = 1): void {
  const m = 0.004;
  g.grid(2, rows, (i, j, p) => {
    const u = i / 2 - 0.5, v = j / rows;
    g.a = 1 - lerp(sway[0], sway[1], v);
    const l = lerp(light[0], light[1], v); g.tint(l * warm, l, l);
    p[0] = u * w + cx; p[1] = v * h; p[2] = bend * (v * v * h - (i === 1 ? 0.12 * w : 0));
    p[3] = lerp(cell[0] + m, cell[2] - m, i / 2); p[4] = lerp(cell[1] + m, cell[3] - m, v);
  });
  g.a = 1;
}

/** creepers on a wall that faces -z, top edge at y = 0: woody lianas, a ragged leaf carpet, strands hanging free */
export function vines(leaf: Geo, stem: Geo, o: { width: number; length: number; count: number; seed: number }, wall: [number, number, number, number] = [0, -o.length * 0.4, 14, 0.55]): void {
  const { width: W, length: L, seed } = o, r = rng(seed), sd = seed % 91;
  const edge = (x: number) => L * clamp(0.72 + 0.5 * noise3(x * 0.55, 1, 0, sd) + 0.25 * noise3(x * 1.9, 2, 0, sd), 0.22, 1) * smooth(0.5, 0.36, Math.abs(x) / W);
  // lianas: thick, twisted, some leave the wall and droop
  const nl = Math.max(2, Math.round(W * 0.75));
  for (let i = 0; i < nl; i++) {
    const x0 = ((i + r()) / nl - 0.5) * W * 0.92, len = L * lerp(0.7, 1.12, r()), R = lerp(0.018, 0.05, r() * r()), dx = (r() - 0.5) * 1.3, out = r() < 0.35 ? lerp(0.25, 0.7, r()) : 0.05, f = r() * 9, n = Math.max(5, Math.round(len / 0.5));
    for (let k = 0; k < (R > 0.03 ? 2 : 1); k++) {
      const path: V3[] = [];
      for (let j = 0; j <= n; j++) { const t = j / n, w = t * len * 2.1 + f + k * Math.PI; path.push([x0 + dx * t + Math.sin(t * len * 0.8 + f) * 0.16 + Math.cos(w) * R * 1.1, 0.15 - t * len, -0.06 - out * Math.sin(Math.PI * Math.min(1, t * 1.05)) - Math.sin(w) * R * 1.1]); }
      stem.tint(0.72 + r() * 0.3, 0.7, 0.55).begin(120).tube(path, t => R * (k ? 0.7 : 1) * lerp(1, 0.45, t), 5, false);
    }
  }
  const put = (cell: readonly number[], x: number, y: number, z: number, w: number, h: number, tilt: number, turn: number, roll: number, sway: [number, number], l: number, warm: number, rows = 1): void => {
    // the card is turned to face -z; its origin is the bottom centre
    leaf.push(x, y, z, tilt, Math.PI + turn, roll).push(0, -h / 2, 0).begin(180, wall);
    leaf.a = 1; card(leaf, cell, w, h, 0.12, sway, [l * 0.86, l], rows, 0, warm);
    leaf.pop().pop();
  };
  // carpet: jittered grid, dense in the middle of the growth
  const step = 0.3, nx = Math.ceil(W / step), ny = Math.ceil(L / step);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = ((i + r()) / nx - 0.5) * W, y = -((j + r()) / ny) * L, d = noise3(x * 0.8, y * 0.6, 5, sd) + 0.55 - smooth(edge(x) - 0.9, edge(x), -y) * 1.5;
    if (d < r() * 0.7) continue;
    const s = lerp(0.5, 0.95, r()) * lerp(0.75, 1, clamp(d, 0, 1)), l = lerp(0.62, 1.1, r());
    put(ATLAS.ivy, x, y, -0.07 - r() * 0.16, s, s, (r() - 0.35) * 0.5, (r() - 0.5) * 0.7, (r() - 0.5) * 0.7, [0.05, 0.12], l, 0.92 + r() * 0.2);
  }
  // strands
  for (let i = 0; i < Math.round(W * 2.6); i++) {
    const x = (r() - 0.5) * W, e = edge(x), h = Math.min(L * 0.75, lerp(0.8, 2.6, r())), y = -Math.max(0, e - h * lerp(0.2, 0.7, r())), s = h * lerp(0.2, 0.3, r());
    put(ATLAS.strand, x, y - h / 2, -0.14 - r() * 0.25, s, h, -0.04, (r() - 0.5) * 1.2, (r() - 0.5) * 0.08, [0.6, 0.02], lerp(0.7, 1.1, r()), 0.95 + r() * 0.15, 3);
  }
}

/** modelled grass: a fan of bent blades, about .35 m high */
export function blades(g: Geo, n: number, seed: number): void {
  const r = rng(seed), C = ATLAS.blade;
  g.begin(180, [0, -40, 0, 0.72]);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r(), q = Math.sqrt(i / n) * 0.17, h = lerp(0.16, 0.42, r()) * (1 - q), w = lerp(0.006, 0.0115, r()), out = lerp(0.03, 0.2, r()), b = a + (r() - 0.5) * 1.6, sx = Math.cos(b) * w, sz = -Math.sin(b) * w, x = Math.sin(a) * q, z = Math.cos(a) * q, dx = Math.sin(b), dz = Math.cos(b), dry = r() < 0.16, l = lerp(0.7, 1.15, r());
    const v = (k: number, t: number): number => {
      const wd = [1, 0.85, 0][t], y = [-0.03, h * 0.6, h][t], o = [0, out * 0.32, out][t], s = [0.42, 0.85, 1.15][t] * l;
      g.a = 1 - [0, 0.1, 0.32][t]; g.tint(s * (dry ? 1.5 : 1), s * (dry ? 1.12 : 1), s * (dry ? 0.9 : 1));
      return g.v(x + dx * o + sx * k * wd, y, z + dz * o + sz * k * wd, lerp(C[0], C[2], 0.5 + 0.4 * k), lerp(C[1], C[3], [0.04, 0.55, 0.96][t]));
    };
    const p = v(-1, 0), s = v(1, 0), u = v(-1, 1), t = v(1, 1), e = v(0, 2);
    g.quad(p, s, t, u); g.tri(u, t, e);
  }
  g.a = 1; g.tint(1);
}
/** rosette of arching fronds with radius and height about 1 */
export function fernPlant(g: Geo, n: number, r: () => number, size: number, x = 0, y = 0, z = 0): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + r() * 0.5, up = lerp(1.25, 0.45, i / n) + (r() - 0.5) * 0.15, L = size * lerp(0.85, 1.15, r()), w = L * 0.36, l = lerp(1.1, 0.68, i / n) * lerp(0.88, 1.1, r());
    g.push(x, y, z, 0, a, 0).begin(180, [x, y - size * 1.6, z, 0.6]);
    g.grid(2, 5, (u, j, p) => {
      const v = j / 5, s = (u - 1) * 0.5 * w, th = up - v * v * 1.35, m = v * L;
      g.a = 1 - 0.28 * v; const k = l * lerp(0.45, 1.05, v); g.tint(k, k, k);
      p[0] = s; p[1] = Math.sin(up) * m - 0.5 * L * v * v * (0.75 + 0.3 * up) - Math.abs(s) * 0.25 + 0.02; p[2] = Math.cos(up) * m * 0.75 + L * 0.3 * v * v * Math.sin(Math.max(0, th) + 0.6);
      p[3] = lerp(ATLAS.fern[0] + 0.004, ATLAS.fern[2] - 0.004, u / 2); p[4] = lerp(ATLAS.fern[1] + 0.004, ATLAS.fern[3] - 0.004, v);
    });
    g.pop();
  }
  g.a = 1; g.tint(1);
}
/** card tuft of tall grass at the origin */
export function tuft(g: Geo): void {
  for (let i = 0; i < 3; i++) {
    g.push(0, -0.03, 0, 0, (i / 3) * Math.PI + 0.2, 0).begin(180, [0, -40, 0, 0.8]);
    card(g, ATLAS.grass, 0.85, 0.72, 0.1, [0, 0.3], [0.6, 1.05]);
    g.pop();
  }
}
