// Flesh of an animal as one implicit surface: bones and muscles are ellipsoids and tapered limbs that melt into each other,
// smaller forms (brow, eye socket, shoulder blade) are pushed in or out of it. No Babylon in here: the coat worker reads it too.
export type V3 = readonly [number, number, number];
export type Field = (x: number, y: number, z: number) => number;
/** a part away from the middle line exists on both sides */
export type Prim =
  | { e: V3; r: V3; pitch: number; k: number }
  | { a: V3; b: V3; ra: number; rb: number; k: number; /** width compared with depth */ flat: number };
export interface Bump { c: V3; r: V3; amp: number }

/** ellipsoid; pitch lifts its front end */
export const E = (c: V3, r: V3, k = 0.05, pitch = 0): Prim => ({ e: c, r, k, pitch });
/** limb from a to b */
export const L = (a: V3, b: V3, ra: number, rb: number, k = 0.03, flat = 1): Prim => ({ a, b, ra, rb, k, flat });
export const G = (c: V3, r: number | V3, amp: number): Bump => ({ c, r: typeof r === 'number' ? [r, r, r] : r, amp });

const { sqrt, abs, max, min, exp, sin, cos } = Math;
/** `both` = false keeps only the side where the parts were given */
export function field(prims: readonly Prim[], bumps: readonly Bump[] = [], both = true): Field {
  const n = prims.length, D = new Float64Array(n * 16);
  prims.forEach((p, i) => {
    const o = i * 16;
    if ('e' in p) D.set([0, p.e[0], p.e[1], p.e[2], p.r[0], p.r[1], p.r[2], cos(p.pitch), sin(p.pitch), p.k, both && abs(p.e[0]) > 1e-6 ? 1 : 0, p.e[0], p.e[1], p.e[2], max(...p.r)], o);
    else D.set([1, p.a[0], p.a[1], p.a[2], p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2], p.ra, p.rb - p.ra, p.k, both && abs(p.a[0] + p.b[0]) > 1e-6 ? 1 : 0, (p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2, (p.a[2] + p.b[2]) / 2, Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]) / 2 + max(p.ra, p.rb), p.flat], o);
  });
  const m = bumps.length, U = new Float64Array(m * 8); bumps.forEach((b, i) => U.set([b.c[0], b.c[1], b.c[2], 1 / b.r[0], 1 / b.r[1], 1 / b.r[2], b.amp, both && abs(b.c[0]) > 1e-6 ? 1 : 0], i * 8));
  return (x0, y, z) => {
    const ax = abs(x0); let d = 9;
    for (let i = 0, o = 0; i < n; i++, o += 16) {
      const x = D[o + 10] ? ax : x0, k = D[o + 9], bx = x - D[o + 11], by = y - D[o + 12], bz = z - D[o + 13], far = sqrt(bx * bx + by * by + bz * bz) - D[o + 14];
      if (far > d + k) continue;
      let v: number;
      if (D[o] === 0) {
        const c = D[o + 7], s = D[o + 8], yl = by * c - bz * s, zl = by * s + bz * c, rx = D[o + 4], ry = D[o + 5], rz = D[o + 6], a = bx / rx, b = yl / ry, e = zl / rz, k0 = sqrt(a * a + b * b + e * e);
        if (k0 < 1e-6) v = -min(rx, ry, rz); else { const f = a / rx, g = b / ry, h = e / rz; v = (k0 * (k0 - 1)) / sqrt(f * f + g * g + h * h); }
      } else {
        const px = x - D[o + 1], py = y - D[o + 2], pz = z - D[o + 3], ex = D[o + 4], ey = D[o + 5], ez = D[o + 6], fl = D[o + 15]; let t = (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez); t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = (px - ex * t) / fl, qy = py - ey * t, qz = pz - ez * t; v = (sqrt(qx * qx + qy * qy + qz * qz) - D[o + 7] - D[o + 8] * t) * (fl < 1 ? fl : 1);
      }
      const h = k - abs(d - v); d = min(d, v); if (h > 0) d -= (h * h) / (4 * k);
    }
    if (d < 0.2) for (let i = 0, o = 0; i < m; i++, o += 8) {
      const a = ((U[o + 7] ? ax : x0) - U[o]) * U[o + 3], b = (y - U[o + 1]) * U[o + 4], c = (z - U[o + 2]) * U[o + 5], q = a * a + b * b + c * c; if (q < 6) d -= U[o + 6] * exp(-q);
    }
    return d;
  };
}
export const smax = (a: number, b: number, k: number): number => { const h = max(k - abs(a - b), 0); return max(a, b) + (h * h) / (4 * k); };
export function grad(f: Field, x: number, y: number, z: number, e: number): V3 {
  const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l];
}
/** walks from distance r along d back towards o until it meets the surface; stays at r when it starts inside */
export function inward(f: Field, o: V3, d: V3, r: number): number {
  for (let i = 0; i < 48; i++) { const v = f(o[0] + d[0] * r, o[1] + d[1] * r, o[2] + d[2] * r); if (v < 0.0004) break; r -= max(0.0005, v * 0.8); if (r <= 0.003) return 0.003; }
  return r;
}
