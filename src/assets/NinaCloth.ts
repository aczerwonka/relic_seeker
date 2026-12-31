// Height-driven texture painting for Nina's clothes and the trim sheet of her gear. Heights are metres, so folds get true slopes.
import { mulberry32 } from './NinaMaterials';

const { sin, cos, abs, min, max, floor, hypot, PI, exp } = Math;
export type Px = Uint8Array;
export interface MapSet { w: number; h: number; albedo: Px; normal: Px; orm: Px | null }
type P2 = readonly [number, number];
const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const srgb = (r: number, g: number, b: number): [number, number, number] => [r / 255, g / 255, b / 255];

/** tileable value noise with separate cell counts */
export function noise(nx: number, ny: number, seed: number): (u: number, v: number) => number {
  const r = mulberry32(seed), g = Float32Array.from({ length: nx * ny }, () => r());
  return (u, v) => {
    const x = (u - floor(u)) * nx, y = (v - floor(v)) * ny, x0 = floor(x) % nx, y0 = floor(y) % ny, x1 = (x0 + 1) % nx, y1 = (y0 + 1) % ny;
    let fx = x - floor(x), fy = y - floor(y); fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy);
    return mix(mix(g[y0 * nx + x0], g[y0 * nx + x1], fx), mix(g[y1 * nx + x0], g[y1 * nx + x1], fx), fy);
  };
}

/** same noise evaluated once per 2 px run: these fields are far smoother than a texel */
export const every2 = (f: (u: number, v: number) => number): ((u: number, v: number, x: number) => number) => { let last = 0; return (u, v, x) => (x & 1 ? last : (last = f(u, v))); };

/** one rectangle of the atlas in its own 0..1 coordinates; u wraps */
export class Patch {
  readonly H: Float32Array; readonly T: Float32Array;
  constructor(readonly w: number, readonly h: number, readonly mx: number, readonly my: number) { this.H = new Float32Array(w * h); this.T = new Float32Array(w * h).fill(1); }
  private D = new Float32Array(0); private A = new Float32Array(0);
  /** soft stroke: height (m) and tone change with a gaussian (fold) or flat-topped (band) section, width in metres */
  stroke(pts: readonly P2[], width: number, height: number, tone = 0, flat = false, taper = false): void {
    const { w, h, mx, my, H, T } = this, sx = mx / w, sy = my / h, R = width * (flat ? 1.15 : 2.1), R2 = R * R, rx = R / sx, ry = R / sy, n = pts.length - 1, hit: number[] = [];
    if (!this.D.length) { this.D = new Float32Array(w * h).fill(1); this.A = new Float32Array(w * h); }
    const { D, A } = this; // squared distance and arc position, reset after every stroke
    for (let i = 0; i < n; i++) {
      const ax = pts[i][0] * w, ay = pts[i][1] * h, bx = pts[i + 1][0] * w, by = pts[i + 1][1] * h, dx = (bx - ax) * sx, dy = (by - ay) * sy, q = 1 / (dx * dx + dy * dy || 1e-9);
      const x0 = floor(min(ax, bx) - rx), x1 = floor(max(ax, bx) + rx) + 1, y0 = max(0, floor(min(ay, by) - ry)), y1 = min(h - 1, floor(max(ay, by) + ry) + 1);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = (x - ax) * sx, py = (y - ay) * sy, t = clamp((px * dx + py * dy) * q), ex = px - dx * t, ey = py - dy * t, d = ex * ex + ey * ey;
        if (d > R2) continue;
        const k = y * w + ((x % w) + w) % w; if (D[k] === 1) hit.push(k);
        if (d < D[k]) { D[k] = d; A[k] = (i + t) / n; }
      }
    }
    for (const i of hit) {
      const d = Math.sqrt(D[i]), k = (flat ? clamp((width - d) / (width * 0.18) + 0.5) : exp(-(d / width) * (d / width))) * (taper ? Math.sqrt(sin(PI * clamp(A[i] * 0.94 + 0.03))) : 1);
      H[i] += height * k; T[i] *= 1 + tone * k; D[i] = 1;
    }
  }
  /** dashed double-thread stitching */
  stitch(pts: readonly P2[], tone = 0.5): void {
    const step = 0.0058; let carry = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], l = hypot((bx - ax) * this.mx, (by - ay) * this.my);
      let s = carry; for (; s + 0.0034 < l; s += step) this.stroke([[mix(ax, bx, s / l), mix(ay, by, s / l)], [mix(ax, bx, (s + 0.0034) / l), mix(ay, by, (s + 0.0034) / l)]], 0.0009, 0.00045, tone, true);
      carry = max(0, s - l);
    }
  }
  /** groove with a raised lip on either side */
  seam(pts: readonly P2[], stitches: number[] = []): void {
    this.stroke(pts, 0.0032, 0.0006); this.stroke(pts, 0.0011, -0.0016, -0.5);
    for (const o of stitches) this.stitch(pts.map(([u, v], i) => { const a = pts[max(0, i - 1)], b = pts[min(pts.length - 1, i + 1)], dx = (b[0] - a[0]) * this.mx, dy = (b[1] - a[1]) * this.my, l = hypot(dx, dy) || 1; return [u - (dy / l) * (o / this.mx), v + (dx / l) * (o / this.my)]; }));
  }
}
function bake(set: MapSet, p: Patch, y0: number, color: (u: number, v: number) => [number, number, number]): void {
  const { w, h, H, T, mx, my } = p, sx = (w / mx) * 0.5, sy = (h / my) * 0.5, q = max(2, Math.round(w / 200));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, xl = y * w + ((x + w - 1) % w), xr = y * w + ((x + 1) % w), yu = min(h - 1, y + 1) * w + x, yd = max(0, y - 1) * w + x;
    const dx = (H[xr] - H[xl]) * sx, dy = (H[yu] - H[yd]) * sy, l = 127 / Math.sqrt(dx * dx + dy * dy + 1), o = ((y + y0) * w + x) * 4;
    set.normal[o] = 128 - dx * l; set.normal[o + 1] = 128 - dy * l; set.normal[o + 2] = 128 + l; set.normal[o + 3] = 255;
    // cavities collect dye and shade, ridges are rubbed pale
    const cav = H[i] - (H[y * w + ((x + w - q) % w)] + H[y * w + ((x + q) % w)] + H[min(h - 1, y + q) * w + x] + H[max(0, y - q) * w + x]) / 4;
    const Q = q * 5, wide = H[i] - (H[y * w + ((x + w - Q) % w)] + H[y * w + ((x + Q) % w)] + H[min(h - 1, y + Q) * w + x] + H[max(0, y - Q) * w + x]) / 4;
    const t = T[i] * (1 + max(-0.4, min(0.12, cav * 200))) * (1 + max(-0.3, min(0.045, wide * 60))), c = color(x / w, y / h);
    for (let j = 0; j < 3; j++) set.albedo[o + j] = clamp(c[j] * t) * 255; set.albedo[o + 3] = 255;
  }
}
export const empty = (w: number, h: number): MapSet => ({ w, h, albedo: new Uint8Array(w * h * 4), normal: new Uint8Array(w * h * 4), orm: null });

/** upper half: tank top (u .5 = chest, v up). lower half: right leg of the trousers (u 0 front, .25 outside, .5 back) */
export function clothAtlas(S: number, top: readonly [number, number], trousers: readonly [number, number]): MapSet {
  const set = empty(S, S), r = mulberry32(401);
  for (let i = 0; i < S * S; i++) { set.albedo[i * 4] = set.albedo[i * 4 + 1] = set.albedo[i * 4 + 2] = 235; set.albedo[i * 4 + 3] = 255; set.normal[i * 4] = set.normal[i * 4 + 1] = 128; set.normal[i * 4 + 2] = set.normal[i * 4 + 3] = 255; }
  // ── tank top ──
  const a = new Patch(S, Math.round(S * 0.486), top[0], top[1]), n1 = every2(noise(7, 5, 402)), n2 = every2(noise(17, 12, 403)), n3 = every2(noise(40, 90, 404)), n4 = every2(noise(300, 260, 405));
  const side = (u: number, v: number): number => { const d = abs(((u - 0.25 + 1) % 0.5) - 0) , e = min(d, 0.5 - d); return clamp((0.064 - 0.02 * v - e) / 0.004 + 0.5); }; // ribbed side panels
  for (let y = 0; y < a.h; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / a.h, i = y * S + x, p = side(u, v), w = n1(u, v, x) - 0.5;
    a.H[i] = 0.0006 * w * (1.2 - v) + 0.0004 * (n2(u + w * 0.05, v, x) - 0.5) + 0.00009 * (n4(u, v, x) - 0.5) + p * 0.00028 * cos((u * top[0] / 0.0046) * 2 * PI) - 0.0003 * p;
    a.T[i] = (0.96 + 0.07 * (n3(u, v, x) - 0.5) + 0.09 * (n4(u, v, x) - 0.5) + 0.06 * w) * mix(1, 0.7, p);
  }
  const jig = (k: number): number => (r() - 0.5) * k;
  /** a crease is a sharp ridge with a softer hollow under it, never a round worm */
  const crease = (p: P2[], w: number, k: number): void => { const q = p.flatMap((e, i): P2[] => (i ? [[mix(p[i - 1][0], e[0], 0.5) + jig(0.012), mix(p[i - 1][1], e[1], 0.5) + jig(0.016)], [e[0] + jig(0.016), e[1] + jig(0.02)]] : [e])); a.stroke(q, w * 1.5, k, 0.025, false, true); a.stroke(q.map(([u, v]): P2 => [u, v - (w * 1.3) / top[1]]), w, -k * 0.5, -0.05, false, true); };
  for (let i = 0; i < 15; i++) { const u = r(), v = 0.02 + r() ** 1.6 * 0.15, l = 0.05 + r() * 0.1, d = (r() < 0.5 ? -1 : 1) * (0.03 + r() * 0.05); crease([[u, v], [u + l * 0.5, v + d * 0.6], [u + l, v + d]], 0.003 + r() * 0.0025, 0.0010); } // gathered over the belt
  for (const s of [-1, 1]) {
    const c = (u: number): number => 0.5 + s * u;
    for (let i = 0; i < 5; i++) crease([[c(0.225), 0.63 - i * 0.03], [c(0.19 - i * 0.005), 0.585 - i * 0.034], [c(0.135 - i * 0.012), 0.565 - i * 0.03]], 0.0034, 0.0012); // drag lines from the armpit
    for (let i = 0; i < 4; i++) crease([[c(0.115 + i * 0.016), 0.4 - i * 0.02], [c(0.15 + i * 0.012), 0.345 - i * 0.03], [c(0.2), 0.32 - i * 0.045]], 0.004, 0.0007); // from under the bust to the side seam
    for (let i = 0; i < 3; i++) { const h = jig(0.05), e = r() * 0.09; crease([[c(0.21), 0.29 + h - i * 0.055], [c(0.15), 0.25 + h - i * 0.055], [c(0.08 + e), 0.2 + h - i * 0.05]], 0.005, 0.0007); } // pull of the waist
    for (let i = 0; i < 5; i++) crease([[c(0.28), 0.5 - i * 0.08], [c(0.34), 0.47 - i * 0.08], [c(0.42), 0.485 - i * 0.085]], 0.004, 0.0012);
    crease([[c(0.055), 0.375], [c(0.09), 0.36], [c(0.13), 0.385]], 0.004, 0.0009); crease([[c(0.06), 0.505], [c(0.03), 0.497], [c(0.0), 0.5]], 0.0048, 0.0008);
    for (const e of [-1, 1]) a.seam(Array.from({ length: 9 }, (_, i): P2 => { const v = i / 8; return [c(0.25 + e * (0.064 - 0.02 * v)), v]; }), [-0.0035, 0.0035]);
  }
  bake(set, a, S - a.h - Math.round(S * 0.007), (u, v) => { const p = side(u, v), k = 0.94 + 0.1 * v; return p > 0.5 ? srgb(108 * k, 36 * k, 30 * k) : srgb(150 * k, 52 * k, 40 * k); });
  // ── trousers ──
  const b = new Patch(S, Math.round(S * 0.476), trousers[0], trousers[1]), m1 = every2(noise(5, 9, 411)), m2 = every2(noise(14, 22, 412)), m3 = every2(noise(60, 84, 413)), m4 = every2(noise(260, 400, 414));
  for (let y = 0; y < b.h; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / b.h, i = y * S + x, w = m1(u, v, x) - 0.5, c = m2(u + w * 0.08, v, x) - 0.5; b.H[i] = 0.0011 * w + 0.0008 * c + 0.0001 * (m4(u, v, x) - 0.5); b.T[i] = 0.95 + 0.12 * w - 0.08 * c + 0.1 * (m3(u, v, x) - 0.5) + 0.1 * (m4(u, v, x) - 0.5); }
  const hip = (p: P2[]): P2[] => p.map(([u, v]): P2 => [u, 0.754 + 0.246 * v]); // v of the seat and thigh: 0 = 0.783 m, 1 = waist
  for (let i = 0; i < 6; i++) b.stroke(hip([[0.985, 0.42 + i * 0.03], [1.05 + i * 0.006, 0.45 + i * 0.045], [1.13 - i * 0.008, 0.43 + i * 0.07]]), 0.0055, 0.003, 0.12, false, true); // whiskers from the crotch
  for (let i = 0; i < 5; i++) b.stroke(hip([[0.68, 0.46 - i * 0.05], [0.6, 0.44 - i * 0.055], [0.51 + i * 0.01, 0.48 - i * 0.05]]), 0.006, 0.003, 0.12, false, true); // under the seat
  for (let i = 0; i < 9; i++) { const u = r(), v = 0.16 + r() * 0.35; b.stroke(hip([[u, v], [u + 0.05, v + jig(0.08)], [u + 0.1 + r() * 0.06, v + jig(0.14)]]), 0.006 + r() * 0.003, 0.0024, 0.1, false, true); }
  const line = (...p: P2[]): P2[] => hip(p), dense = (p: P2[], n = 6): P2[] => p.flatMap((q, i) => (i ? Array.from({ length: n }, (_, k): P2 => [mix(p[i - 1][0], q[0], (k + 1) / n), mix(p[i - 1][1], q[1], (k + 1) / n)]) : [q]));
  b.seam(dense(line([0.262, -0.15], [0.262, 0.1], [0.258, 0.6], [0.25, 0.97])), [-0.004, 0.004, 0.0065]); // outseam
  b.seam(dense(line([0.07, 0.94], [0.125, 0.8], [0.175, 0.64], [0.235, 0.57])), [0.004, 0.0068]); // slanted pocket
  b.seam(dense(line([0.0, 0.8], [0.12, 0.78], [0.25, 0.775])).slice(0, 1).concat(hip([[0.02, 0.8]])), []);
  for (const o of [0.02, 0.026]) b.stitch(line([o, 0.95], [o, 0.62], [o * 0.4, 0.52])); // fly
  b.seam(dense(line([0.5, 0.8], [0.4, 0.795], [0.27, 0.85])), [0.004]); // yoke
  const pk = line([0.425, 0.7], [0.425, 0.47], [0.478, 0.425], [0.53, 0.47], [0.53, 0.7]); // patch pocket on the back
  b.stroke(dense(line([0.478, 0.68], [0.478, 0.5])), 0.022, 0.0012, 0.02, true); b.seam(dense(pk), [0.0035, -0.0001]);
  // legs: side seams, a double knee, folds around the knee and stacked over the boot (v .465 = knee, 0 = ankle)
  b.seam(dense([[0.25, 0], [0.256, 0.45], [0.262, 0.72]], 12), [-0.004, 0.004, 0.0065]); b.seam(dense([[0.75, 0], [0.75, 0.45], [0.75, 0.73]], 12), [0.004]);
  for (const v of [0.385, 0.555]) b.seam(dense([[-0.25, v], [0, v + (v < 0.45 ? -0.01 : 0.01)], [0.25, v]], 6), [v < 0.45 ? 0.004 : -0.004]);
  b.stitch([[0, 0.022], [1, 0.022]]); b.stroke([[0, 0.025], [1, 0.025]], 0.002, -0.0012, -0.3); // hem
  const fold = (u: number, v: number, l: number, d: number, k: number): void => b.stroke([[u, v], [u + l * 0.5, v + d * 0.65 + jig(0.005)], [u + l, v + d]], 0.0048 + r() * 0.003, k, 0.1, false, true);
  for (let i = 0; i < 12; i++) fold(0.34 + r() * 0.12, 0.415 + i * 0.0085, 0.13 + r() * 0.14, jig(0.024), 0.0024); // back of the knee
  for (let i = 0; i < 8; i++) fold(r() < 0.5 ? 0.1 : 0.76, 0.42 + r() * 0.1, 0.09 + r() * 0.06, jig(0.04), 0.0018);
  for (let i = 0; i < 24; i++) fold(r(), 0.035 + r() ** 1.4 * 0.17, 0.12 + r() * 0.18, jig(0.03), 0.0026); // resting on the boot
  for (let i = 0; i < 18; i++) fold(r(), 0.22 + r() * 0.5, 0.06 + r() * 0.08, jig(0.07), 0.0018);
  bake(set, b, Math.round(S * 0.004), () => srgb(66, 62, 58));
  return set;
}

/** trim sheet: leather | stitched strap | canvas | striped knit | rope, 0.25 m tall, tiles in v */
export function gearSheet(W: number, cells: (n: number, seed: number) => (u: number, v: number) => number): MapSet {
  const hh = W / 2, set: MapSet = { ...empty(W, hh), orm: new Uint8Array(W * hh * 4) }, orm = set.orm!, H = new Float32Array(W * hh), px = 0.25 / hh, r1 = every2(noise(24, 12, 501)), r2 = every2(noise(90, 48, 502)), r3 = noise(400, 200, 503), grain = cells(88, 504), slub = noise(60, 260, 505), slub2 = noise(330, 40, 506);
  const o = [0, 0, 0, 0];
  for (let y = 0; y < hh; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / hh, broad = r1(u, v, x), wear = broad * 0.6 + r2(u, v, x) * 0.4; let h = 0, rough = 0.6, f3 = 0;
    const hide = (gu: number): void => { const g = min(1, grain(gu, v) * 3); h = 0.00013 * g + 0.0005 * wear + 0.0001 * (f3 = r3(u, v)); const m = 0.76 + 0.1 * g + (wear - 0.5) * 0.42 + (f3 - 0.5) * 0.06; o[0] = m; o[1] = m * 0.98; o[2] = m * 0.95; rough = 0.56 - (wear - 0.5) * 0.34 + (1 - g) * 0.12; };
    if (u < 0.362) hide(u * 2);
    else if (u < 0.496) {
      const t = (u - 0.372) / 0.116, e = min(t, 1 - t); hide(u * 2);
      h += 0.0011 * clamp(e / 0.09) - 0.0009 * exp(-(((e - 0.17) / 0.035) ** 2)); const k = 1 + 0.3 * exp(-(((e - 0.05) / 0.05) ** 2)) - 0.12 * exp(-(((e - 0.17) / 0.05) ** 2)); for (let j = 0; j < 3; j++) o[j] *= k;
      const s = (v * 40) % 1; if (abs(e - 0.17) < 0.028 && s < 0.62) { h += 0.0009 * sin((s / 0.62) * PI); o[0] = 0.98; o[1] = 0.86; o[2] = 0.62; rough = 0.8; }
    } else if (u < 0.744) {
      const a = sin(((u - 0.5) / 0.232) * 116 * 2 * PI), b = sin(v * 112 * 2 * PI), over = a * b > 0;
      h = 0.00022 * (over ? abs(a) : abs(b)) + 0.0009 * (broad - 0.5); const m = 0.8 + 0.1 * (slub(u, v) - 0.5) + 0.12 * (slub2(u, v) - 0.5) + (wear - 0.5) * 0.3 + (over ? 0.03 : -0.03); o[0] = m; o[1] = m * 0.985; o[2] = m * 0.95; rough = 0.88;
    } else if (u < 0.876) {
      const t = (u - 0.752) / 0.116, row = v * 44, f = row - floor(row), cx = (t * 26) % 1; h = 0.0011 * abs(sin((f + abs(cx - 0.5)) * PI)) * (0.7 + 0.3 * sin(cx * PI));
      const b = floor(row) % 22, c = b < 9 ? srgb(158, 66, 42) : b < 11 ? srgb(226, 192, 138) : b < 13 ? srgb(48, 78, 82) : b < 15 ? srgb(226, 192, 138) : b < 20 ? srgb(158, 66, 42) : srgb(206, 132, 44); const m = 0.78 + 0.3 * (h / 0.0011) * 0.6 + (wear - 0.5) * 0.25; o[0] = c[0] * m; o[1] = c[1] * m; o[2] = c[2] * m; rough = 0.92;
    } else { const t = (u - 0.884) / 0.112, s = (t * 3 + v * 22) % 1, k = sin(s * PI); h = 0.0014 * k; const m = 0.5 + 0.5 * k + (r3(u, v) - 0.5) * 0.24; o[0] = m; o[1] = m * 0.97; o[2] = m * 0.9; rough = 0.85; }
    const i = (y * W + x) * 4; H[y * W + x] = h; for (let j = 0; j < 3; j++) set.albedo[i + j] = clamp(o[j]) * 255; set.albedo[i + 3] = 255; orm[i] = orm[i + 3] = 255; orm[i + 1] = clamp(rough) * 255;
  }
  for (let y = 0; y < hh; y++) for (let x = 0; x < W; x++) {
    const c = 0.5 / px * 0.9, dx = (H[y * W + min(W - 1, x + 1)] - H[y * W + max(0, x - 1)]) * c, dy = (H[((y + 1) % hh) * W + x] - H[((y + hh - 1) % hh) * W + x]) * c, l = 127 / Math.sqrt(dx * dx + dy * dy + 1), i = (y * W + x) * 4;
    set.normal[i] = 128 - dx * l; set.normal[i + 1] = 128 - dy * l; set.normal[i + 2] = 128 + l; set.normal[i + 3] = 255;
  }
  return set;
}
