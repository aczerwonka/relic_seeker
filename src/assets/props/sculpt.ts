// Clay for statues: bodies are blended from ellipsoids and bones in a distance field, then meshed once per process and poured into every copy.
import { clamp, lerp, noise3, smooth, type Geo, type V3 } from '../Geometry';
import { surfaceNets } from './nature';

const TAU = Math.PI * 2;
export type Field = (x: number, y: number, z: number) => number;
export type P2 = readonly [number, number];

export const smin = (a: number, b: number, k: number): number => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);
/** ellipsoid around c */
export const ball = (x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry = rx, rz = rx): number => {
  x -= cx; y -= cy; z -= cz;
  const a = Math.sqrt((x * x) / (rx * rx) + (y * y) / (ry * ry) + (z * z) / (rz * rz));
  if (a < 1e-3) return -Math.min(rx, ry, rz);
  return (a * (a - 1)) / Math.sqrt((x * x) / rx ** 4 + (y * y) / ry ** 4 + (z * z) / rz ** 4);
};
/** limb from a to b, radius r0 to r1 */
export const bone = (x: number, y: number, z: number, a: V3, b: V3, r0: number, r1: number): number => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - lerp(r0, r1, t);
};
/** box with half sizes h and rounded edges r */
export const brick = (x: number, y: number, z: number, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r: number): number => {
  const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r, c = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
};

export interface Clay { lo: V3; hi: V3; cell: number; f: Field }
interface Cast { p: Float32Array; n: Float32Array; ao: Float32Array; q: number[] }
const casts = new Map<string, Cast>();

function cast(c: Clay): Cast {
  const { lo, hi, cell: s, f } = c, dim = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / s) + 1) as V3, [nx, ny, nz] = dim, F = new Float32Array(nx * ny * nz), B = 4, R = s * 4.4;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    // blocks far from the skin only need their sign
    const d = f(lo[0] + (i + 1.5) * s, lo[1] + (j + 1.5) * s, lo[2] + (k + 1.5) * s), far = Math.abs(d) > R;
    for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) F[a + (b + c * ny) * nx] = far ? d : f(lo[0] + a * s, lo[1] + b * s, lo[2] + c * s);
  }
  const p: number[] = [], n: number[] = [], ao: number[] = [], q: number[] = [], e = s * 0.5;
  surfaceNets(F, dim, 1, 0, false, (i, j, k) => {
    let x = lo[0] + i * s, y = lo[1] + j * s, z = lo[2] + k * s, gx = 0, gy = 0, gz = 0;
    for (let it = 0; it < 2; it++) {
      if (!it) {
        gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e);
        const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      }
      const d = clamp(f(x, y, z), -s * 0.6, s * 0.6);
      x -= gx * d; y -= gy * d; z -= gz * d;
    }
    const a = (r: number): number => clamp(f(x + gx * r, y + gy * r, z + gz * r) / r, 0, 1);
    p.push(x, y, z); n.push(gx, gy, gz); ao.push(0.45 * a(s * 2.5) + 0.55 * a(s * 8));
    return p.length / 3 - 1;
  }, (a, b, c, d) => q.push(a, b, c, d));
  return { p: Float32Array.from(p), n: Float32Array.from(n), ao: Float32Array.from(ao), q };
}

export interface Pour {
  /** colour of the paint at a point; the tint before the call when absent */
  paint?: (x: number, y: number, z: number, o: V3) => void;
  /** depth of the weathering in local units and its wave length */
  rough?: number; wave?: number; seed?: number;
  /** darkness of the hollows 0..1 */
  ao?: number;
  crease?: number;
}
/** adds the sculpture `key` to g at the current transform */
export function pour(g: Geo, key: string, clay: () => Clay, o: Pour = {}): void {
  let c = casts.get(key);
  if (!c) casts.set(key, (c = cast(clay())));
  const { p, n, ao, q } = c, R = g.r, G = g.g, B = g.b, t: V3 = [R, G, B], amp = o.rough ?? 0, w = 1 / (o.wave ?? 0.1), sd = o.seed ?? 0, dark = o.ao ?? 0.6, base = g.nv;
  g.begin(o.crease ?? 60);
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    let l = lerp(1 - dark, 1.06, ao[i / 3]), d = 0;
    if (amp) { const v = noise3(x * w, y * w * 1.8, z * w, sd) + 0.5 * noise3(x * w * 2.7, y * w * 4, z * w * 2.7, sd); d = amp * Math.min(0.25, v); l *= 1 + 0.16 * clamp(v, -1, 0.6); }
    t[0] = R; t[1] = G; t[2] = B; o.paint?.(x, y, z, t);
    g.tint(t[0] * l, t[1] * l, t[2] * l).v(x + n[i] * d, y + n[i + 1] * d, z + n[i + 2] * d);
  }
  for (let i = 0; i < q.length; i += 4) g.quad(base + q[i], base + q[i + 1], base + q[i + 2], base + q[i + 3]);
  g.tint(R, G, B);
}

// ───────────── drawing in relief ─────────────

/** band along a line of [x, y, half width], from z0 up to z1, faces +z */
export function stroke(g: Geo, pts: readonly (readonly [number, number, number])[], z0: number, z1: number, crease = 35): void {
  const n = pts.length - 1, base = g.nv;
  g.begin(crease);
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, w = p[2], q = Math.max(w * 0.45, w - (z1 - z0) * 0.7);
    g.v(p[0] + nx * w, p[1] + ny * w, z0); g.v(p[0] + nx * q, p[1] + ny * q, z1); g.v(p[0] - nx * q, p[1] - ny * q, z1); g.v(p[0] - nx * w, p[1] - ny * w, z0);
    if (!i) return;
    const k = base + i * 4;
    for (let e = 0; e < 3; e++) g.quad(k - 4 + e, k - 4 + e + 1, k + e + 1, k + e);
  });
  g.quad(base + 3, base + 2, base + 1, base); const k = base + n * 4; g.quad(k, k + 1, k + 2, k + 3);
}
/** polyline through the points as a band of even width */
export const wire = (g: Geo, w: number, z0: number, z1: number, ...p: number[]): void => { const q: [number, number, number][] = []; for (let i = 0; i < p.length; i += 2) q.push([p[i], p[i + 1], w]); stroke(g, q, z0, z1); };
export const arcOf = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
/** star-shaped plate, any winding, faces +z */
export function plate(g: Geo, poly: readonly P2[], z0: number, z1: number, bevel = (z1 - z0) * 0.5, dome = 0): void {
  let a = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; });
  g.push(0, 0, z0).begin(32).prism(a < 0 ? [...poly].reverse() : poly, z1 - z0, bevel, dome, false).pop();
}
export const disc = (g: Geo, x: number, y: number, r: number, z0: number, z1: number, n = 18): void => plate(g, arcOf(x, y, r, r, 0, TAU * (1 - 1 / n), n - 1), z0, z1, (z1 - z0) * 0.6, (z1 - z0) * 0.15);
export const ring = (g: Geo, x: number, y: number, r: number, w: number, z0: number, z1: number, n = 24): void => stroke(g, arcOf(x, y, r, r, 0, TAU, n).map(([a, b]) => [a, b, w] as const), z0, z1, 60);

export const SIGNS = ['eye', 'ankh', 'scarab', 'sun', 'feather', 'water'] as const;
export type Sign = (typeof SIGNS)[number];
/** one of the six signs in the box -1..1, height h above the ground plane, faces +z */
export function sign(g: Geo, k: Sign, h: number): void {
  if (k === 'eye') {
    stroke(g, [[-0.92, 0.04, 0.02], [-0.55, 0.34, 0.07], [0, 0.46, 0.085], [0.5, 0.34, 0.07], [0.94, 0.02, 0.025]], 0, h);
    stroke(g, [[-0.9, 0.02, 0.02], [-0.5, -0.16, 0.05], [0, -0.24, 0.055], [0.5, -0.16, 0.05], [0.94, 0.02, 0.025]], 0, h);
    disc(g, 0, 0.1, 0.24, 0, h * 1.3);
    stroke(g, [[-0.94, 0.5, 0.03], [-0.5, 0.76, 0.08], [0, 0.84, 0.09], [0.55, 0.74, 0.075], [0.95, 0.46, 0.02]], 0, h);
    stroke(g, [[-0.12, -0.26, 0.06], [-0.18, -0.52, 0.06], [-0.3, -0.86, 0.015]], 0, h);
    stroke(g, [[0.14, -0.24, 0.05], [0.32, -0.56, 0.06], [0.6, -0.72, 0.055], [0.8, -0.6, 0.05], [0.74, -0.42, 0.04], [0.62, -0.48, 0.02]], 0, h);
  } else if (k === 'ankh') {
    stroke(g, arcOf(0, 0.44, 0.3, 0.42, -Math.PI / 2, Math.PI * 1.5, 22).map(([x, y]) => [x, y, 0.1] as const), 0, h, 60);
    stroke(g, [[0, 0.02, 0.09], [0, -0.5, 0.11], [0, -0.96, 0.17]], 0, h);
    for (const s of [-1, 1]) stroke(g, [[0, -0.1, 0.09], [s * 0.4, -0.1, 0.11], [s * 0.72, -0.1, 0.17]], 0, h);
    disc(g, 0, -0.1, 0.16, 0, h * 1.25, 12);
  } else if (k === 'scarab') {
    for (const s of [-1, 1]) {
      plate(g, [[s * 0.025, 0.22], [s * 0.34, 0.2], [s * 0.47, -0.1], [s * 0.4, -0.55], [s * 0.18, -0.84], [s * 0.025, -0.88]], 0, h * 1.3, h * 0.7, h * 0.3);
      stroke(g, [[s * 0.3, 0.4, 0.07], [s * 0.62, 0.52, 0.065], [s * 0.6, 0.78, 0.05], [s * 0.38, 0.95, 0.03]], 0, h * 0.8);
      stroke(g, [[s * 0.42, 0.08, 0.06], [s * 0.78, 0.14, 0.055], [s * 0.92, -0.18, 0.03]], 0, h * 0.7);
      stroke(g, [[s * 0.38, -0.4, 0.06], [s * 0.74, -0.46, 0.055], [s * 0.72, -0.92, 0.03]], 0, h * 0.7);
    }
    plate(g, [[-0.4, 0.28], [0.4, 0.28], [0.32, 0.52], [0.14, 0.62], [-0.14, 0.62], [-0.32, 0.52]], 0, h * 1.2, h * 0.6, h * 0.2);
    plate(g, [[-0.2, 0.62], [0.2, 0.62], [0.24, 0.78], [0.1, 0.74], [0, 0.84], [-0.1, 0.74], [-0.24, 0.78]], 0, h, h * 0.4);
  } else if (k === 'sun') {
    disc(g, 0, 0, 0.4, 0, h * 1.2, 26); ring(g, 0, 0, 0.5, 0.035, 0, h * 0.8, 28);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, c = Math.cos(a), s = Math.sin(a), L = i % 2 ? 0.8 : 0.97; stroke(g, [[c * 0.57, s * 0.57, 0.085], [c * 0.7, s * 0.7, 0.07], [c * L, s * L, 0.008]], 0, h); }
  } else if (k === 'feather') {
    stroke(g, [[-0.1, -0.97, 0.02], [-0.06, -0.5, 0.035], [-0.08, 0.1, 0.035], [0, 0.6, 0.03], [0.14, 0.86, 0.02]], 0, h * 1.2);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const y = -0.52 + i * 0.145, w = (0.26 + 0.2 * Math.sin(i * 0.36)) * (s > 0 ? 1.1 : 0.85), x = -0.07 + 0.08 * smooth(0, 9, i); stroke(g, [[x + s * 0.045, y, 0.066], [x + s * w * 0.6, y + 0.1, 0.064], [x + s * w, y + 0.24 - i * 0.012, 0.02]], 0, h * 0.8); }
    stroke(g, [[0.12, 0.84, 0.06], [0.28, 0.92, 0.07], [0.42, 0.82, 0.06], [0.42, 0.68, 0.02]], 0, h * 0.8);
  } else for (let j = 0; j < 3; j++) { const p: [number, number, number][] = []; for (let i = 0; i <= 8; i++) p.push([-0.92 + i * 0.23, 0.52 - j * 0.52 + (i & 1 ? 0.17 : -0.17), 0.085]); stroke(g, p, 0, h); }
}

// ───────────── faces and heads (units of half the height of the face, looking to -z) ─────────────

const hump = (x: number, w: number): number => Math.exp(-(x * x) / (w * w));
/** idealised royal face over |x| < .8, |y| < 1 */
function kingHeight(x: number, y: number): number {
  const a = Math.abs(x), jaw = 0.8 - 0.14 * smooth(-0.35, -0.95, y), r2 = (x * x) / (jaw * jaw) + y * y;
  let z = 0.56 * Math.pow(Math.max(0, 1 - r2), 0.5);
  z += 0.27 * hump(x, lerp(0.075, 0.125, smooth(0.3, -0.1, y))) * smooth(0.46, -0.05, y) * smooth(-0.2, -0.13, y); // nose
  z += 0.09 * hump(a - 0.125, 0.055) * hump(y + 0.1, 0.06); // wings of the nose
  z -= 0.13 * hump(a - 0.3, 0.17) * hump(y - 0.2, 0.13); // sockets
  z += 0.05 * hump(y - 0.42 + 0.3 * (a - 0.3) ** 2, 0.045) * smooth(0.06, 0.14, a) * smooth(0.68, 0.6, a); // drawn eyebrow
  const e = ((a - 0.31) / 0.19) ** 2 + ((y - 0.2 - 0.02 * (a - 0.3)) / 0.092) ** 2;
  z += 0.085 * smooth(1.05, 0.55, e) + 0.055 * hump(Math.sqrt(e) - 1.12, 0.17); // eyeball and rims of the lids
  z += 0.045 * hump(y - 0.19, 0.03) * smooth(0.47, 0.52, a) * smooth(0.72, 0.66, a); // line of paint towards the temple
  z += 0.05 * hump(a - 0.4, 0.19) * hump(y + 0.1, 0.18); // cheeks
  const sm = 0.22 * x * x; // the faint smile
  z += 0.12 * hump(x, 0.23) * (hump(y + 0.375 - sm - 0.02 * hump(a - 0.07, 0.05), 0.05) + 1.05 * hump(y + 0.5 - sm, 0.062));
  z -= 0.07 * hump(x, 0.27) * hump(y + 0.435 - sm, 0.018) + 0.03 * hump(a - 0.29, 0.05) * hump(y + 0.42, 0.06);
  z += 0.09 * hump(x, 0.22) * hump(y + 0.78, 0.13); // chin
  return z;
}
export const FACE_Z = -0.3;
/** paint of a face: 0 skin, 1 black line, 2 white of the eye, 3 iris, 4 lips */
export function faceInk(x: number, y: number): number {
  const a = Math.abs(x), e = ((a - 0.31) / 0.19) ** 2 + ((y - 0.2 - 0.02 * (a - 0.3)) / 0.092) ** 2;
  if (Math.hypot(a - 0.31, y - 0.21) < 0.075) return 3;
  if (e < 0.85) return 2;
  if (e < 1.75 || (a > 0.46 && a < 0.7 && Math.abs(y - 0.19) < 0.035) || (a > 0.1 && a < 0.64 && Math.abs(y - 0.42 + 0.3 * (a - 0.3) ** 2) < 0.045)) return 1;
  return Math.abs(y + 0.44 - 0.22 * x * x) < 0.12 && a < 0.26 ? 4 : 0;
}
/** relief of the face in front of the plane z = -.3; ink = tints for faceInk 1..4 */
export function kingFace(g: Geo, su = 64, sv = 26, ink: readonly V3[] | null = null): void {
  const [r, gg, b] = [g.r, g.g, g.b], e = 0.06;
  g.begin(60).grid(su, sv, (i, j, p) => {
    const a = ((i % su) / su) * TAU, t = j / sv, q = Math.max(0, 1 - t + 0.07 * Math.sin(TAU * t)), y = Math.cos(a) * q, x = Math.sin(a) * q * (0.8 - 0.14 * smooth(-0.35, -0.95, y)), h = kingHeight(x, y);
    const cav = q > 0.93 ? 0 : (kingHeight(x + e, y) + kingHeight(x - e, y) + kingHeight(x, y + e) + kingHeight(x, y - e)) / 4 - h, l = clamp(1 - cav * 13, 0.3, 1.2) * lerp(1, 0.6, smooth(0.82, 1, q)), c = ink ? faceInk(x, y) : 0;
    if (c) { const k = ink![c - 1]; g.tint(k[0] * l, k[1] * l, k[2] * l); } else g.tint(r * l, gg * l, b * l);
    p[0] = x; p[1] = y; p[2] = FACE_Z - h;
  });
  g.tint(r, gg, b);
}

const W: P2[] = [[-0.95, 1.22], [-0.7, 1.36], [-0.3, 1.28], [0.1, 1.12], [0.45, 0.98], [0.7, 0.9], [0.95, 0.76], [1.12, 0.52], [1.22, 0.2], [1.24, 0]];
const D: P2[] = [[-0.95, 0.5], [-0.7, 0.56], [-0.3, 0.68], [0.1, 0.82], [0.45, 0.92], [0.7, 0.96], [0.95, 0.84], [1.12, 0.58], [1.22, 0.22], [1.24, 0]];
export const along = (k: readonly P2[], t: number): number => { let i = 0; while (i < k.length - 2 && t > k[i + 1][0]) i++; return lerp(k[i][1], k[i + 1][1], clamp((t - k[i][0]) / (k[i + 1][0] - k[i][0]), 0, 1)); };

export interface Nemes {
  /** segments round the cloth, stripes from the crown to the shoulders, stripes of the lappets (0 = none) */
  seg?: number; rows?: number; lap?: number;
  /** end and lift of the lappets on the chest */
  to?: number; z?: number;
  /** no tail, no back: the cloth lies on a lid or a wall */
  flat?: boolean;
  beard?: boolean; snake?: boolean;
  /** colours of the three when they share one builder */
  dyes?: readonly [V3, V3, V3];
}
/** striped royal headcloth around kingFace: a and b take turns, c is the metal of band, snake and beard */
export function nemes(a: Geo, b: Geo, c: Geo, o: Nemes = {}): void {
  const su = o.seg ?? 34, rows = o.rows ?? 15, zc = 0.32, tone = (g: Geo): V3 => [g.r, g.g, g.b], [ca, cb, cc] = o.dyes ?? [tone(a), tone(b), tone(c)];
  const at = (t: number, y: number, k: number, p: Float64Array): number => {
    const w = along(W, y) * k, d = along(D, y) * k, op = y > 0.62 ? 0 : 0.77 * smooth(0.62, 0.3, y) * lerp(1, 0.84, smooth(-0.3, -0.9, y)), a0 = op ? Math.asin(Math.min(0.98, op / w)) : 0, th = lerp(a0, TAU - a0, t), back = Math.cos(th) < 0 ? (o.flat ? 0.35 : 1) : 1;
    p[0] = Math.sin(th) * w; p[1] = y - (Math.cos(th) < 0 && !o.flat ? 0.25 * smooth(0.3, -0.9, y) * -Math.cos(th) : 0); p[2] = zc - Math.cos(th) * d * back;
    return Math.min(1, 0.55 + 0.6 * Math.abs(Math.sin(th / 2)));
  };
  for (let j = 0; j < rows; j++) {
    const g = j & 1 ? b : a, col = j & 1 ? cb : ca, y0 = lerp(-0.95, 1.24, j / rows), y1 = lerp(-0.95, 1.24, (j + 1) / rows);
    g.begin(50).grid(su, 2, (i, k, p) => {
      const l = at(i / su, lerp(y0, y1, k / 2), k === 1 ? 1.022 : 0.99, p) * (k === 1 ? 1.05 : 0.7);
      g.tint(col[0] * l, col[1] * l, col[2] * l);
    }, true);
  }
  // hem and the dark inside of the cloth round the neck
  a.tint(ca[0] * 0.4, ca[1] * 0.4, ca[2] * 0.4).begin(50).grid(su, 1, (i, k, p) => { at(i / su, -0.95, k ? 0.99 : 0.5, p); if (!k) p[1] += 0.18; });
  for (const s of [-1, 1]) a.grid(1, 9, (i, k, p) => { const y = lerp(-0.95, 0.62, k / 9); at(s < 0 ? 1 : 0, y, 1, p); if (i) { p[0] *= 0.55; p[2] += 0.3; } }, s < 0);
  a.tint(...ca);
  const lap = o.lap ?? 7, to = o.to ?? -2.1, lift = o.z ?? -0.42;
  for (const s of [-1, 1]) {
    for (let j = 0; j < lap; j++) {
      const g = j & 1 ? b : a, col = j & 1 ? cb : ca;
      g.begin(50).grid(6, 2, (i, k, p) => {
        const t = (j + k / 2) / lap, u = i / 6, e = Math.sin(u * Math.PI), y = lerp(-0.72, to, t), l = (k === 1 ? 1.05 : 0.72) * lerp(0.6, 1, Math.min(1, e * 2));
        g.tint(col[0] * l, col[1] * l, col[2] * l);
        p[0] = s * lerp(lerp(0.52, 0.42, t), lerp(1.2, 0.92, smooth(0, 0.5, t)), u); p[1] = y; p[2] = lerp(-0.14, lift, smooth(0, 0.9, t)) - (0.11 + (k === 1 ? 0.03 : 0)) * Math.pow(e, 0.5) + 0.12 * (1 - Math.min(1, e * 4));
      }, s < 0);
      g.tint(...col);
    }
    b.tint(cb[0] * 0.8, cb[1] * 0.8, cb[2] * 0.8).push(s * 0.67, to, lift - 0.02).begin(30).box(0.5, 0.05, 0.2, { bevel: 0.015, ao: 0 }).pop().tint(...cb);
    // ears stand in front of the cloth
    a.tint(...ca).push(s * 0.84, 0.08, FACE_Z - 0.02, 0, s * 0.5, s * -0.12).begin(60).ellipsoid(0.1, 0.24, 0.07, 8, 6).pop();
  }
  if (!o.flat) for (let j = 0; j < 6; j++) { const g = j & 1 ? b : a; g.tint(...(j & 1 ? cb : ca)).push(0, -0.75 - j * 0.2, 1.02 - j * 0.05).begin(50).ellipsoid(0.24 - j * 0.02, 0.125, 0.2, 9, 5).pop(); }
  // band over the forehead
  c.tint(...cc).begin(60).grid(16, 3, (i, k, p) => { const u = (i / 16) * 2 - 1, th = u * 1.02, y = lerp(0.6, 0.78, k / 3) - 0.34 * u * u * u * u; at(0.5, 0.65, 1, p); const w = 0.93, d = 0.99, h = 0.05 * Math.sin((k / 3) * Math.PI); p[0] = Math.sin(th) * (w + h); p[1] = y; p[2] = zc - Math.cos(th) * (d + h) - 0.02; }, true);
  if (o.snake !== false) {
    const Z = -0.72;
    c.begin(60).tube([[0, 0.7, Z + 0.02], [0, 0.76, Z - 0.12], [0, 0.88, Z - 0.1], [0, 1.0, Z - 0.15], [0, 1.1, Z - 0.2], [0, 1.12, Z - 0.32]], (t) => 0.055 + 0.02 * Math.sin(t * 3), 7);
    c.push(0, 0.92, Z - 0.11).ellipsoid(0.14, 0.17, 0.05, 10, 7).pop();
    c.push(0, 1.125, Z - 0.31).ellipsoid(0.07, 0.055, 0.1, 8, 5).pop();
  }
  if (o.beard !== false) {
    for (let j = 0; j < 7; j++) { const t = j / 6, r = lerp(0.12, 0.17, t); c.push(0, -1.02 - t * 0.78, -0.66 - t * 0.12 * (1 + t)).begin(50).lathe([[r * 0.85, -0.075], [r, 0], [r * 0.85, 0.075]], 8).pop(); }
    c.push(0, -1.86, -0.93, 0.5).begin(50).ellipsoid(0.17, 0.12, 0.17, 10, 5).pop();
  }
}

/** head of a jackal: skull at the origin, muzzle to -z, ears up to y = 1.55, wig over the shoulders to y = -1.5 */
export const jackal = (): Clay => ({
  lo: [-0.95, -1.75, -1.75], hi: [0.95, 1.7, 0.8], cell: 0.085,
  f: (x, y, z) => {
    const a = Math.abs(x), head = smin(smin(ball(x, y, z, 0, 0.12, -0.1, 0.4, 0.4, 0.48), bone(x, y, z, [0, 0.06, -0.4], [0, -0.12, -1.38], 0.27, 0.13), 0.22), ball(a, y, z, 0.2, 0.16, -0.36, 0.15, 0.12, 0.2), 0.1);
    let d = smax(head, -bone(x, y, z, [0, -0.2, -0.95], [0, -0.27, -1.6], 0.018, 0.03), 0.04); // mouth
    d = smin(d, ball(x, y, z, 0, -0.02, -1.49, 0.075, 0.06, 0.07), 0.05);
    // tall pricked ears, hollow in front
    const e = y - 0.4, w = 0.23 * Math.sqrt(clamp(1 - e / 1.17, 0, 1)) * (0.75 + 0.25 * smooth(-0.1, 0.3, e)), X = a - 0.3 - e * 0.06, Z = z - 0.05 + e * 0.02;
    const ear = Math.max(Math.hypot(X / 1, Z * 1.9) - w, y - 1.56, -e - 0.2) * 0.7;
    d = smin(d, Math.max(ear, -(Math.hypot(X, (Z + 0.13) * 1.25) - w * 0.72)), 0.07);
    // wig in three parts
    const wig = smin(smin(ball(x, y, z, 0, 0.02, 0.18, 0.62, 0.6, 0.5), brick(a, y, z, 0.5, -0.8, -0.1, 0.25, 0.72, 0.2, 0.14), 0.25), brick(x, y, z, 0, -0.55, 0.36, 0.6, 0.85, 0.22, 0.16), 0.2);
    return smin(d, wig + 0.012 * Math.cos(y * 26) * smooth(-0.1, -0.4, y) + 0.014 * Math.cos(a * 30) * smooth(-0.4, 0, y), 0.05);
  },
});
/** falcon head, about -1..1, looks to -z */
export const falcon = (): Clay => ({
  lo: [-1, -1.25, -1.25], hi: [1, 1.05, 1], cell: 0.085,
  f: (x, y, z) => {
    const a = Math.abs(x);
    let d = smin(ball(x, y, z, 0, 0.2, 0, 0.72, 0.68, 0.74), ball(x, y, z, 0, -0.75, 0.05, 0.86, 0.75, 0.82), 0.4);
    d = smin(d, ball(a, y, z, 0.4, 0.42, -0.38, 0.26, 0.12, 0.3), 0.12); // brow
    d = smin(d, bone(x, y, z, [0, 0.2, -0.6], [0, 0.04, -0.94], 0.24, 0.13), 0.12);
    d = smin(d, bone(x, y, z, [0, 0.04, -0.95], [0, -0.22, -0.98], 0.12, 0.03), 0.05);
    d = smax(d, -ball(a, y, z, 0.47, 0.22, -0.52, 0.2, 0.15, 0.16), 0.05);
    d = smin(d, ball(a, y, z, 0.42, 0.22, -0.46, 0.15), 0.02);
    return d - 0.03 * hump(a - 0.45 - 0.1 * smooth(0, -0.5, y), 0.07) * smooth(0.05, -0.05, y) * smooth(-0.6, -0.4, y) * smooth(0.1, -0.2, z); // tear mark
  },
});
/** head of a baboon with its mane, looks to -z */
export const baboon = (): Clay => ({
  lo: [-1.15, -1.25, -1.45], hi: [1.15, 1.05, 1], cell: 0.085,
  f: (x, y, z) => {
    const a = Math.abs(x);
    let d = smin(ball(x, y, z, 0, 0.05, 0.15, 0.95, 0.85, 0.7), ball(x, y, z, 0, -0.75, 0.1, 0.95, 0.65, 0.75), 0.35) + 0.018 * Math.cos(Math.atan2(x, y + 0.2) * 34) * smooth(-0.35, 0, z);
    const face = smin(ball(x, y, z, 0, 0.18, -0.4, 0.5, 0.5, 0.36), brick(x, y, z, 0, -0.12, -0.85, 0.27, 0.23, 0.46, 0.17), 0.18);
    d = smin(d, face, 0.05);
    d = smin(d, bone(a, y, z, [0, 0.42, -0.72], [0.42, 0.38, -0.6], 0.09, 0.08), 0.07); // brow
    d = smin(d, ball(a, y, z, 0.22, 0.26, -0.72, 0.09), 0.02);
    d = smax(d, -bone(a, y, z, [0, -0.2, -1.32], [0.3, -0.24, -0.9], 0.02, 0.02), 0.04);
    return smax(d, -ball(a, y, z, 0.1, -0.02, -1.31, 0.05), 0.04);
  },
});
