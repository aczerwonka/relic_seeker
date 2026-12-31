import type { MatName } from '../../core/contracts';
import { clamp, fbm3, hash3, lerp, noise3, ridge3, rng, smooth, spline, type Geo, type Kit, type V3 } from '../Geometry';
import { ATLAS, card, fernPlant, surfaceNets, vines } from './nature';
import { vary } from './stone';

const TAU = Math.PI * 2;
type Tone = readonly [number, number, number];
const smin = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };

// ───────────── masonry from single stones ─────────────

/** plain stone tinted to match the textured masonry of each zone */
export const TONES: Partial<Record<MatName, Tone>> = {
  sandstone: [0.98, 0.88, 0.73], mossStone: [0.62, 0.66, 0.5], wetStone: [0.5, 0.52, 0.52], templeStone: [1.06, 0.98, 0.84], sanctum: [1.16, 0.93, 0.74], paving: [0.86, 0.79, 0.66],
};
export interface RuinSpec {
  w: number; h: number; d: number; mat: MatName; seed: number;
  /** 0 = intact flat top, 1 = badly crumbled skyline */
  ruin?: number;
  moss?: number;
  /** sides to build, any of n(+z) s(-z) e(+x) w(-x) */
  faces?: string;
  /** average stone height */
  course?: number;
}
/** wall centred at the origin: every stone is modelled, sits a little deeper or prouder than its neighbours, some are gone */
export function ruinWall(k: Kit, o: RuinSpec): void {
  const { w, h, d, seed } = o, ruin = o.ruin ?? 0, moss = o.moss ?? 0.15, faces = o.faces ?? 'nsew', r = rng(seed), g = k.g('ashlar'), T = TONES[o.mat] ?? TONES.sandstone!;
  const n = Math.max(2, Math.round(h / (o.course ?? 0.86))), ys = [0];
  for (let i = 0; i < n; i++) ys.push(ys[i] + 0.6 + r() * 0.85 + (i === 0 ? 0.35 : 0));
  for (let i = 0; i <= n; i++) ys[i] = (ys[i] / ys[n]) * h - h / 2;
  const sky = (x: number, z: number) => h / 2 - ruin * h * clamp(0.08 + 0.55 * noise3(x * 0.16, z * 0.16, 1, seed % 97) + 0.3 * noise3(x * 0.5, z * 0.5, 2, seed % 97), 0, 0.62);
  let blot = 0;
  const paint = (l: number, y: number, up = 0) => {
    const m = blot + clamp(moss * (0.35 + up + 0.9 * r() * smooth(h * 0.35, -h * 0.5, y)) * 1.5, 0, 0.8) * (1 - blot), t = 0.94 + r() * 0.12;
    g.tint(l * T[0] * lerp(1, 0.56, m) * t, l * T[1] * lerp(1, 0.66, m), l * T[2] * lerp(1, 0.52, m) * (2 - t));
  };
  const wet = o.mat === 'sandstone' || o.mat === 'mossStone' || o.mat === 'paving', growth = wet ? 0.05 + moss * 0.12 : o.mat === 'wetStone' ? 0.02 : 0;
  /** a fern or a tuft rooted in a joint; a and b give the direction along the wall */
  const sprout = (a: V3, b: V3, r: () => number): void => {
    const leaf = k.g('leaf'), ry = Math.atan2(-(b[2] - a[2]), b[0] - a[0]) + Math.PI, s = lerp(0.22, 0.6, r() * r());
    for (let i = 0; i < 4; i++) {
      const fern = r() < 0.55;
      leaf.push(a[0], a[1], a[2], 0, ry + (r() - 0.5) * 1.9, 0).push(0, 0, 0, lerp(0.35, 1.5, r()), 0, (r() - 0.5) * 0.8).begin(180, [a[0], a[1] - 3, a[2], 0.5]);
      card(leaf, fern ? ATLAS.fern : ATLAS.grass, fern ? s * 0.4 : s * 0.8, s, 0.5, [0, 0.15], [0.6, 1], 2); leaf.pop().pop();
    }
  };
  /** one face laid out in (u, y); at() maps to 3D with the outward distance */
  const face = (len: number, at: (u: number, y: number, out: number) => V3, top: (u: number) => number) => {
    for (let j = 0; j < n; j++) {
      const a = ys[j], b = ys[j + 1], base = j === 0, cap = j === n - 1 && !ruin;
      let u = -len / 2 - (j % 2 ? 0 : r() * 0.5);
      while (u < len / 2 - 0.01) {
        let e = u + (b - a) * lerp(0.75, 2.6, r() * lerp(0.6, 1, r())) * (cap ? 1.3 : 1);
        if (len / 2 - e < 0.5) e = len / 2;
        const l = Math.max(u, -len / 2), c = (l + e) / 2;
        u = e;
        if (b > top(c) + (b - a) * 0.4) continue;
        const gone = !base && !cap && r() < 0.035 + ruin * 0.05;
        const out = gone ? -0.3 : base ? 0.1 : cap ? 0.09 : (r() - 0.45) * 0.17, gap = 0.01 + r() * r() * 0.035, bv = 0.03 + r() * 0.06;
        const tilt = (r() - 0.5) * 0.05, L = (0.72 + r() * 0.4) * (gone ? 0.42 : 1) * lerp(0.72, 1, smooth(-h / 2, -h / 2 + 1.6, (a + b) / 2));
        g.offset(r(), r()).begin(32);
        { const p = at(c, (a + b) / 2, 0); blot = 0.62 * smooth(0.12, 0.42, noise3(p[0] * 0.23, p[1] * 0.3, p[2] * 0.23, seed % 89) + moss * 0.35) * (0.6 + 0.4 * r()); }
        const chip = () => (r() > 0.72 ? 0.06 + r() * 0.2 : r() * 0.04);
        const q: [number, number, number, number][] = [[l + gap, a + gap, 1, 1], [e - gap, a + gap, -1, 1], [e - gap, b - gap, -1, -1], [l + gap, b - gap, 1, -1]];
        const back: number[] = [], rim: number[] = [], inner: number[] = [];
        paint(L * 0.42, a); for (const [x, y] of q) back.push(g.v(...at(x, y, -0.42)));
        paint(L * 0.86, a);
        const ch = q.map(chip);
        q.forEach(([x, y, sx, sy], i) => rim.push(g.v(...at(x + sx * ch[i] * 0.5, y + sy * ch[i] * 0.5, out - bv - ch[i] * 0.6))));
        paint(L * 1.03, a);
        q.forEach(([x, y, sx, sy], i) => inner.push(g.v(...at(x + sx * (bv + ch[i] * 0.8), y + sy * (bv + ch[i] * 0.8), out + tilt * sx + (r() - 0.5) * 0.03))));
        paint(L * 1.0, a);
        if (growth && !cap && r() < growth) sprout(at(l + gap, a, out - 0.02), at(l + gap + 0.3, a, out - 0.02), r);
        const mid = g.v(...at(c + (r() - 0.5) * 0.2, (a + b) / 2, out + 0.015 + r() * 0.035));
        for (let i = 0; i < 4; i++) { const m = (i + 1) % 4; g.quad(back[i], rim[i], rim[m], back[m]); g.quad(rim[i], inner[i], inner[m], rim[m]); g.tri(inner[i], mid, inner[m]); }
      }
    }
  };
  // winding: (u right, y up) seen from outside
  // courses sag and swell a little: nothing here was laid with a laser
  const wob = (u: number, y: number) => 0.16 * noise3(u * 0.3, y * 0.25, 7, seed % 83) * smooth(-h / 2, -h / 2 + 1.2, y) * smooth(h / 2, h / 2 - 1.2, y);
  if (faces.includes('s')) face(w, (u, y, q) => [u, y + wob(u, y), -d / 2 - q], u => sky(u, -d / 2));
  if (faces.includes('n')) face(w, (u, y, q) => [-u, y + wob(u, y), d / 2 + q], u => sky(-u, d / 2));
  if (faces.includes('e')) face(d, (u, y, q) => [w / 2 + q, y + wob(u, y), u], u => sky(w / 2, u));
  if (faces.includes('w')) face(d, (u, y, q) => [-w / 2 - q, y + wob(u, y), -u], u => sky(-w / 2, -u));
  // creepers claim parts of the taller faces
  if (growth && h > 2.6) for (const [f, len, ry] of [['s', w, 0], ['n', w, Math.PI], ['e', d, -Math.PI / 2], ['w', d, Math.PI / 2]] as const) {
    if (!faces.includes(f) || len < 2.4) continue;
    for (let i = 0; i < Math.ceil(len / 9); i++) {
      if (r() > 0.42 + moss) continue;
      const W = Math.min(len * 0.9, lerp(2.2, 6.5, r())), c = (r() - 0.5) * (len - W), sx = f === 's' ? 1 : f === 'n' ? -1 : 0, sz = f === 'e' ? 1 : f === 'w' ? -1 : 0, ox = f === 'e' ? 1 : f === 'w' ? -1 : 0, oz = f === 's' ? -1 : f === 'n' ? 1 : 0;
      const X = (u: number) => ox * w / 2 + sx * u, Z = (u: number) => oz * d / 2 + sz * u, top = Math.min(...[-0.45, -0.2, 0, 0.2, 0.45].map(v => sky(X(c + v * W), Z(c + v * W)))), L = Math.min(top + h / 2, lerp(0.35, 0.95, r()) * h);
      if (L < 1.4) continue;
      const leaf = k.g('leaf'), stem = k.g('bark'), p: V3 = [X(c) + ox * 0.1, top - 0.1, Z(c) + oz * 0.1];
      leaf.push(...p, 0, ry, 0); stem.push(...p, 0, ry, 0);
      vines(leaf, stem, { width: W, length: L, count: 0, seed: seed + i * 13 + ry * 7 | 0 }, [p[0] - ox * 14, p[1] - L * 0.4, p[2] - oz * 14, 0.55]);
      leaf.pop(); stem.pop();
    }
  }
  blot = 0;
  // core and broken top: rough cells following the skyline
  const nx = clamp(Math.round(w / 1.1), 1, 40), nz = clamp(Math.round(d / 1.1), 1, 24), ix = w / 2 - 0.1, iz = d / 2 - 0.1;
  if (!ruin) {
    g.offset(r(), r()).begin(25);
    g.grid(nz, nx, (i, j, p) => { const e = 0.04; p[0] = lerp(-w / 2 - e, w / 2 + e, j / nx); p[2] = lerp(-d / 2 - e, d / 2 + e, i / nz); p[1] = h / 2; const s = 0.86 + 0.2 * hash3(i, j, seed); paint(s, h / 2, moss * 0.7); });
    g.tint(1);
    return;
  }
  const H = new Float32Array((nx + 1) * (nz + 1));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const s = sky(lerp(-ix, ix, i / nx), lerp(-iz, iz, j / nz));
    let c = 0; while (c < n && ys[c + 1] <= s + 0.3) c++;
    H[i + j * (nx + 1)] = ys[c] - 0.05 - 0.35 * hash3(i, j, 5, seed);
  }
  g.offset(r(), r()).begin(28);
  g.grid(nz, nx, (i, j, p) => { p[0] = lerp(-ix, ix, j / nx); p[2] = lerp(-iz, iz, i / nz); p[1] = H[j + i * (nx + 1)]; paint(0.62 + 0.25 * hash3(i, j, seed), 0, moss * 1.6); });
  paint(0.4, 0);
  const skirt = (m: number, f: (i: number) => [number, number, number]) => g.begin(20).grid(m, 1, (i, j, p) => { const q = f(i); p[0] = q[0]; p[1] = j ? q[1] : -h / 2; p[2] = q[2]; }, true);
  skirt(nx, i => [lerp(-ix, ix, i / nx), H[i], -iz]);
  skirt(nx, i => [lerp(ix, -ix, i / nx), H[nx - i + nz * (nx + 1)], iz]);
  skirt(nz, i => [ix, H[nx + i * (nx + 1)], lerp(-iz, iz, i / nz)]);
  skirt(nz, i => [-ix, H[(nz - i) * (nx + 1)], lerp(iz, -iz, i / nz)]);
  g.tint(1);
}

// ───────────── sculpted rock ─────────────

export interface CragSpec { w: number; h: number; d: number; seed: number; /** walkable flat top with a crisp rim on the w x d box */ ledge?: boolean; quads?: number; green?: number }
/** volumetric rock: buttresses, vertical joints, strata with small overhangs; stays inside its box, origin at the centre */
export function crag(g: Geo, o: CragSpec): void {
  const { w, h, d, ledge } = o, sd = o.seed % 173, big = Math.max(w, h, d), S = clamp(big * 0.2, 0.9, 4.6), thin = Math.min(w, d);
  const area = 2 * (w + d) * h + (ledge ? 1 : 0.6) * w * d, c = Math.max(0.24, Math.sqrt(area / (o.quads ?? clamp(area * 5, 700, 2100))));
  const N = (l: number) => Math.ceil(l / c) + 5, dim: V3 = [N(w), N(h), N(d)], [nx, ny, nz] = dim, ox = (-(nx - 1) * c) / 2, oy = (-(ny - 1) * c) / 2, oz = (-(nz - 1) * c) / 2;
  const f = new Float32Array(nx * ny * nz), amp = ledge ? Math.min(S * 0.3, thin * 0.1) : Math.min(S * 0.85, thin * 0.26), lean = (hash3(sd, 1, 1) - 0.5) * 0.3;
  const carve = (x: number, y: number, z: number): number => {
    const wx = x + S * 0.35 * noise3(x / S, y / S, z / S, sd), st = y / (S * 0.62) + 0.8 * noise3(x / (S * 3), y / (S * 4), z / (S * 3), sd + 2), q = st - Math.floor(st);
    const joint = smooth(0.34, 0.06, 1 - ridge3(wx / (S * 1.5), y / (S * 7), z / (S * 1.5), 2, sd + 3));
    const cell = hash3(Math.floor(wx / (S * 0.95)), Math.floor(st * 0.5 + 0.7 * noise3(x / S, 4, z / S, sd)), Math.floor(z / (S * 0.95) + 0.4 * noise3(x / S, y / S, 3, sd)), sd); // blocks broken out along the joints
    const bed = smooth(-0.1, 0.35, noise3(x / (S * 2), y / (S * 2), z / (S * 2), sd + 9)); // strata only show here and there
    return amp * (0.75 * clamp(0.5 + 1.3 * fbm3(x / (S * 2), y / (S * 3.4), z / (S * 2), 3, sd + 5), 0, 1) + 0.26 * bed * smooth(0.22, 0.0, q) + 0.42 * cell + 0.45 * joint);
  };
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const x = ox + i * c, z = oz + k * c;
    for (let j = 0; j < ny; j++) {
      const y = oy + j * c, v = y / h + 0.5, up = h / 2 - y;
      let s: number;
      if (ledge) s = smin(w / 2 - Math.abs(x), d / 2 - Math.abs(z), Math.min(1, thin * 0.2));
      else {
        const X = Math.abs((x - lean * thin * 0.3 * v) / (w / 2)), Z = Math.abs(z / (d / 2)), q = Math.cbrt(X * X * X + Z * Z * Z);
        const prof = lerp(1, 0.66, smooth(0, 1, v)) * (0.86 + 0.2 * noise3(v * 2.2, x / (thin * 0.9), 4 + z / (thin * 0.9), sd)) - 0.35 * smooth(0.8, 1.02, v);
        s = (prof - q) * thin * 0.5;
      }
      if (s > -S && s < S * 1.6) s -= ledge ? carve(x, y, z) * smooth(0, Math.min(1.5, h * 0.3), up) : carve(x, y, z) * 0.9;
      s = ledge ? Math.min(s, up) : smin(s, up - 0.6 * amp * (0.5 + fbm3(x / S, 7, z / S, 2, sd)), S * 0.5);
      f[i + (j + k * ny) * nx] = -Math.min(s, y + h / 2 + 0.01);
    }
  }
  vary(g.begin(30), rng(o.seed), 0.35);
  const [cr, cg, cb] = [g.r, g.g, g.b], at = (i: number, j: number, k: number) => f[clamp(i, 0, nx - 1) + (clamp(j, 0, ny - 1) + clamp(k, 0, nz - 1) * ny) * nx], green = o.green ?? 0;
  surfaceNets(f, dim, 1, 0, false, (i, j, k) => {
    let x = ox + i * c, y = oy + j * c, z = oz + k * c;
    const a = i | 0, b = j | 0, e = k | 0, gx = at(a + 1, b, e) - at(a - 1, b, e), gy = at(a, b + 1, e) - at(a, b - 1, e), gz = at(a, b, e + 1) - at(a, b, e - 1), l = Math.hypot(gx, gy, gz) || 1;
    const ao = clamp(at(Math.round(i + (gx / l) * 2), Math.round(j + (gy / l) * 2), Math.round(k + (gz / l) * 2)) / (c * 1.7), 0, 1);
    const jit = 0.3 * c * (hash3(a, b, e, sd) - 0.5);
    if (ledge && y > h / 2 - c * 0.8) {
      y = h / 2;
      const rim = 0.1 * (noise3(x * 0.9, 2, z * 0.9, sd) - 0.3);
      if (w / 2 - Math.abs(x) < c) x = Math.sign(x) * (w / 2 + rim);
      if (d / 2 - Math.abs(z) < c) z = Math.sign(z) * (d / 2 + rim);
    } else { x += (gx / l) * jit; z += (gz / l) * jit; y += (gy / l) * jit * 0.6; }
    const m = green * smooth(0.45, 0.8, gy / l) * smooth(-0.35, 0.25, noise3(x * 0.4, y * 0.4, z * 0.4, sd + 8)), t = lerp(0.5, 1.06, ao) * lerp(0.75, 1, smooth(-h / 2, -h / 2 + 2, y));
    g.tint(cr * t * lerp(1, 0.52, m), cg * t * lerp(1, 0.86, m), cb * t * lerp(1, 0.36, m));
    return g.v(x, y, z);
  }, (a, b, q, e) => g.quad(a, b, q, e));
  g.tint(1);
}

// ───────────── ground ─────────────

export interface TerrainSpec { /** steep and rising towards +x: the texture runs up the slope instead of being smeared down it */ climb?: boolean; /** a valley along z: the texture runs up both sides */ wrap?: boolean; x0: number; x1: number; z0: number; z1: number; step: number; height: (x: number, z: number) => number; tint?: (x: number, z: number, y: number, slope: number) => Tone; /** cells whose corners are all lower are left out */ cut?: number }
export function terrain(g: Geo, o: TerrainSpec): void {
  const nx = Math.round((o.x1 - o.x0) / o.step), nz = Math.round((o.z1 - o.z0) / o.step), W = nx + 1, id = new Int32Array(W * (nz + 1)).fill(-1), H = new Float32Array(W * (nz + 1));
  const X = (i: number, j: number) => lerp(o.x0, o.x1, i / nx) + (i % nx && j % nz ? (hash3(i, j, 1) - 0.5) * o.step * 0.5 : 0), Z = (i: number, j: number) => lerp(o.z0, o.z1, j / nz) + (i % nx && j % nz ? (hash3(i, j, 2) - 0.5) * o.step * 0.5 : 0);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) H[i + j * W] = o.height(X(i, j), Z(i, j));
  g.begin(60);
  const v = (i: number, j: number) => {
    const q = i + j * W;
    if (id[q] >= 0) return id[q];
    const x = X(i, j), z = Z(i, j), y = H[q], e = o.step * 0.6, s = Math.hypot(o.height(x + e, z) - y, o.height(x, z + e) - y) / e;
    const t = o.tint?.(x, z, y, s) ?? [1, 1, 1];
    g.tint(t[0], t[1], t[2]);
    return (id[q] = o.climb ? g.v(x, y, z, z / 4, (x * 0.55 + y * 0.85) / 4) : o.wrap ? g.v(x, y, z, z / 4, (x + Math.sign(x) * Math.max(0, y) * 0.9) / 4) : g.v(x, y, z, x / 4, z / 4));
  };
  const cut = o.cut ?? -1e9;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const q = i + j * W;
    if (Math.max(H[q], H[q + 1], H[q + W], H[q + W + 1]) < cut) continue;
    const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
    if ((i + j) & 1) { g.tri(a, d, b); g.tri(b, d, c); } else { g.tri(a, c, b); g.tri(a, d, c); }
  }
  g.tint(1);
}

// ───────────── trees ─────────────

export const crown = (g: Geo, c: V3, R: number, n: number, r: () => number, flat = 0.62): void => {
  n = Math.round(n * 2.2);
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 1.6, s = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + r() * 0.7, q = R * lerp(0.5, 1, Math.sqrt(r())), size = R * lerp(0.5, 0.8, r());
    const l = lerp(0.34, 1.16, smooth(-0.7, 0.9, y)) * lerp(0.62, 1, smooth(0.5, 0.95, q / R)) * lerp(0.82, 1.14, r()), w = lerp(0.92, 1.16, r());
    // branches grow outwards and a little up; volume normals make one soft crown of them
    g.push(c[0] + Math.sin(a) * s * q * 0.72, c[1] + y * q * flat * 0.8, c[2] + Math.cos(a) * s * q * 0.72, lerp(0.25, 1.45, smooth(0.95, -0.5, y)) + (r() - 0.5) * 0.7, a, (r() - 0.5) * 1.2).push(0, -size * 0.3, 0, 0, r() * 3, 0).begin(180, [c[0], c[1] - R * 0.35, c[2], 0.8]);
    g.a = 1;
    card(g, ATLAS.twig, size, size, 0.2, [0.12, 0.5], [l * 0.75, l], 1, 0, w);
    g.pop().pop();
  }
};

/** jungle giant with buttress roots; root flare at y = 0 */
export function tree(k: Kit, o: { height: number; seed: number; spread?: number; lean?: number; roots?: number }): void {
  const { height: H, seed } = o, r = rng(seed), bark = k.g('bark'), leaf = k.g('leaf'), R = H * 0.036 + 0.1, sp = o.spread ?? H * 0.34, la = r() * TAU, ln = (o.lean ?? 0.12) * H;
  const path = spline([[0, -0.6, 0], [ln * 0.1 * Math.sin(la), H * 0.22, ln * 0.1 * Math.cos(la)], [ln * 0.55 * Math.sin(la + 0.5), H * 0.45, ln * 0.55 * Math.cos(la + 0.5)], [ln * Math.sin(la), H * 0.68, ln * Math.cos(la)]], 3), top = path[path.length - 1];
  bark.tint(0.82 + r() * 0.2).begin(75).tube(path, t => R * lerp(1.25, 0.6, Math.pow(t, 0.6)), 8, false);
  const nr = o.roots ?? 6;
  for (let i = 0; i < nr; i++) {
    const a = (i / nr) * TAU + r(), L = R * lerp(3, 6.5, r()), s = Math.sin(a), c = Math.cos(a), b = a + (r() - 0.5) * 1.1;
    bark.tint(0.62 + r() * 0.2).begin(70).tube(spline([[s * R * 0.2, R * lerp(2.4, 4, r()), c * R * 0.2], [s * R * 1.3, R * 0.9, c * R * 1.3], [s * L * 0.6, R * 0.18, c * L * 0.6], [Math.sin(b) * L, -0.25, Math.cos(b) * L]], 3), t => R * lerp(0.52, 0.1, t), 5, false);
  }
  const nb = 4 + ((r() * 3) | 0);
  crown(leaf, [top[0], top[1] + H * 0.17, top[2]], sp * 0.62, 26, r);
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * TAU + r() * 0.8, t = lerp(0.62, 0.98, r()), p = path[Math.min(path.length - 1, Math.round(t * (path.length - 1)))], L = sp * lerp(0.65, 1.05, r()), e: V3 = [p[0] + Math.sin(a) * L, p[1] + H * lerp(0.06, 0.2, r()), p[2] + Math.cos(a) * L];
    bark.tint(0.72).begin(75).tube(spline([p, [lerp(p[0], e[0], 0.5), lerp(p[1], e[1], 0.35), lerp(p[2], e[2], 0.5)], e], 3), q => R * lerp(0.42, 0.12, q), 5, false);
    crown(leaf, e, sp * lerp(0.36, 0.52, r()), 17, r);
  }
  // hanging lianas: bare ropes and leafy strands
  for (let i = 0; i < 7; i++) {
    const a = r() * TAU, q = sp * lerp(0.25, 0.85, r()), x = top[0] + Math.sin(a) * q, z = top[2] + Math.cos(a) * q, y1 = top[1] + H * 0.1, L = (y1 - 1.2) * lerp(0.35, 0.95, r()), b = r() * 0.6 - 0.3;
    bark.tint(0.55, 0.56, 0.42).begin(180).tube([[x, y1, z], [x + b * 0.6, y1 - L * 0.35, z + b * 0.2], [x + b, y1 - L * 0.7, z], [x + b * 0.5, y1 - L, z + 0.1]], lerp(0.016, 0.038, r()), 4, false);
    if (i % 2) for (const t of [0, 1.57]) { leaf.push(x + b * 0.6, y1 - L, z, 0, t + a, 0).begin(180, [x, y1 - L * 0.5, z, 0.5]); card(leaf, ATLAS.strand, L * 0.17 + 0.2, L * 0.9, 0.02, [0.8, 0.1], [0.75, 0.95], 3); leaf.pop(); }
  }
  bark.tint(1); leaf.tint(1);
}

export function palm(k: Kit, o: { height: number; seed: number; lean?: number }): void {
  const { height: H } = o, r = rng(o.seed), a = r() * TAU, q = (o.lean ?? 0.22) * H, bark = k.g('bark'), leaf = k.g('leaf');
  const path = spline([[0, -0.4, 0], [Math.sin(a) * q * 0.15, H * 0.35, Math.cos(a) * q * 0.15], [Math.sin(a) * q * 0.55, H * 0.72, Math.cos(a) * q * 0.55], [Math.sin(a) * q, H, Math.cos(a) * q]], 4), n = path.length - 1, t0 = path[n];
  bark.tint(0.95, 0.86, 0.7).begin(60).tube(path, t => (0.14 + H * 0.008) * lerp(1.35, 0.8, Math.min(1, t * 2)) * (1 + 0.09 * (Math.round(t * n) % 2)), 7, false);
  const N = 19;
  for (let i = 0; i < N; i++) {
    const b = (i / N) * TAU * 2 + r() * 0.3, L = lerp(1.9, 2.9, r()) * clamp(H / 6, 0.6, 1.25), up = lerp(1.05, -0.15, i / N), l = lerp(1.15, 0.6, i / N);
    leaf.push(t0[0], t0[1] + 0.05, t0[2], 0, b, 0).begin(180, [t0[0], t0[1] - H * 0.35, t0[2], 0.6]);
    for (const s of [-1, 1]) leaf.grid(1, 4, (u, j, p) => {
      const v = j / 4, y = Math.sin(up) * v * L - 0.42 * L * v * v * (1.2 - up * 0.3);
      leaf.a = 1 - 0.7 * v; leaf.tint(l * lerp(0.6, 1.05, v), l * lerp(0.65, 1.1, v), l * 0.8);
      p[0] = s * u * L * 0.25; p[1] = y - u * 0.1 * L * 0.6; p[2] = Math.cos(up * 0.8) * v * L * 0.92;
      p[3] = lerp((ATLAS.palm[0] + ATLAS.palm[2]) / 2, s > 0 ? ATLAS.palm[2] - 0.003 : ATLAS.palm[0] + 0.003, u); p[4] = lerp(ATLAS.palm[1] + 0.004, ATLAS.palm[3] - 0.004, v);
    });
    leaf.a = 1; leaf.pop();
  }
  leaf.tint(1); bark.tint(1);
}

/** undergrowth about `size` metres high: fern rosette, broad-leaved plant or shrub */
export function bush(k: Kit, o: { size: number; seed: number }): void {
  const r = rng(o.seed), g = k.g('leaf'), S = o.size, kind = o.seed % 5;
  if (kind < 2) { fernPlant(g, 15, r, S * 0.95); if (S > 1.3) fernPlant(g, 9, r, S * 0.5, S * 0.7 * (r() - 0.5), 0, S * 0.75); return; }
  if (kind < 4) {
    const n = 15, stem = k.g('bark');
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + r() * 0.6, t = i / n, h = S * lerp(0.75, 0.2, t) * lerp(0.85, 1.15, r()), q = S * lerp(0.12, 0.42, t), x = Math.sin(a) * q, z = Math.cos(a) * q, L = S * lerp(0.34, 0.5, r()), l = lerp(1.1, 0.6, t) * lerp(0.85, 1.1, r());
      stem.tint(0.6, 0.72, 0.4).begin(180).tube([[Math.sin(a) * S * 0.03, -0.05, Math.cos(a) * S * 0.03], [x * 0.45, h * 0.6, z * 0.45], [x, h, z]], 0.008 + S * 0.004, 3, false);
      g.push(x, h, z, 0, a + (r() - 0.5) * 0.5, 0).push(0, 0, 0, lerp(0.6, 1.25, t), 0, (r() - 0.5) * 0.5).begin(180, [0, -S * 1.2, 0, 0.45]);
      // droops along its length and folds along the midrib
      g.grid(2, 4, (u, j, p) => { const v = j / 4, c = (u - 1) * L * 0.36, m = l * lerp(0.62, 1.05, v); g.a = 1 - 0.1 - 0.14 * v; g.tint(m * 0.98, m, m * 0.95); p[0] = c; p[1] = v * L; p[2] = L * 0.42 * v * v - Math.abs(c) * 0.35; p[3] = lerp(ATLAS.leaf[0] + 0.003, ATLAS.leaf[2] - 0.003, u / 2); p[4] = lerp(ATLAS.leaf[1] + 0.003, ATLAS.leaf[3] - 0.003, v); });
      g.pop().pop();
    }
  } else crown(g, [0, S * 0.35, 0], S * 0.62, 11, r, 0.9);
  g.a = 1; g.tint(1);
}

// ───────────── far jungle ─────────────

/** lumpy domes of the canopy: bulge 0..1 and tone at a place */
const domes = (C: number) => (x: number, z: number): [number, number] => {
  const i = Math.floor(x / C), j = Math.floor(z / C);
  let best = 0, tone = 0.5;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const h = hash3(i + a, j + b, 11), cx = (i + a + 0.2 + 0.6 * hash3(i + a, j + b, 12)) * C, cz = (j + b + 0.2 + 0.6 * h) * C, q = 1 - ((x - cx) ** 2 + (z - cz) ** 2) / (C * C * 0.62), v = q > 0 ? Math.sqrt(q) * (0.55 + 0.65 * h) : 0;
    if (v > best) { best = v; tone = hash3(i + a, j + b, 13); }
  }
  return [best, tone];
};
/** height of the canopy surface over its ground */
export const canopyTop = (ground: (x: number, z: number) => number, C: number) => { const dome = domes(C); return (x: number, z: number): number => ground(x, z) + dome(x, z)[0] * C * 0.85 + noise3(x * 0.7, 1, z * 0.7) * 0.7; };
/** forest canopy seen from above: open to the sky */
export interface CanopySpec extends Omit<TerrainSpec, 'tint'> { crown?: number; /** no crowns here */ open?: (x: number, z: number) => boolean }
export function canopy(g: Geo, o: CanopySpec): void {
  const C = o.crown ?? 6, dome = domes(C), top = canopyTop(o.height, C);
  // the shade between the crowns: leaves stand on it
  terrain(g, { ...o, height: (x, z) => top(x, z) - C * 0.16, tint: (x, z) => { const [v, t] = dome(x, z), l = lerp(0.16, 0.62, v) * lerp(0.8, 1.15, t); return [l * lerp(0.75, 1.15, t), l * lerp(1.15, 1.45, t), l * 0.5]; } });
}
/** one crown per dome: centre, size and tone */
export function crowns(o: CanopySpec, put: (x: number, y: number, z: number, size: number, tone: number, turn: number) => void): void {
  const C = o.crown ?? 6;
  for (let i = Math.floor(o.x0 / C); i * C < o.x1; i++) for (let j = Math.floor(o.z0 / C); j * C < o.z1; j++) {
    const h = hash3(i, j, 11), x = (i + 0.2 + 0.6 * hash3(i, j, 12)) * C, z = (j + 0.2 + 0.6 * h) * C;
    if (x < o.x0 || x > o.x1 || z < o.z0 || z > o.z1 || o.open?.(x, z)) continue;
    put(x, o.height(x, z) + C * (0.18 + 0.34 * h), z, C * (0.62 + 0.3 * h), hash3(i, j, 13), h * 40);
  }
}
