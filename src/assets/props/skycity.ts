import { clamp, hash3, lerp, noise3, rng, smooth, type Geo, type Kit, type V3 } from '../Geometry';
import { chain } from './mechanisms';
import { TONES } from './wild';

const TAU = Math.PI * 2;

// ───────────── masonry with openings ─────────────

export interface MasonrySpec {
  /** length along x, height (from y = 0 up), thickness along z */
  w: number; h: number; d: number; seed: number;
  /** is there wall at (x, y)? x from -w/2 */
  solid?: (x: number, y: number) => boolean;
  /** joints of the course at height y, so that jambs are straight */
  joints?: (y: number) => number[];
  /** seen from afar only: fewer triangles per stone */
  plain?: boolean;
  course?: number; moss?: number; tone?: readonly [number, number, number];
}
/** Wall of single stones that may have arches, windows and torn ends: every side a missing neighbour leaves open is closed, so it can be seen from anywhere. */
export function masonry(k: Kit, o: MasonrySpec): void {
  const { w, h, d } = o, g = k.g('ashlar'), r = rng(o.seed), sd = o.seed % 89, T = o.tone ?? TONES.sanctum!, c = o.course ?? 0.9, moss = o.moss ?? 0.25, n = Math.max(1, Math.round(h / c)), ch = h / n;
  type S = { a: number; b: number; on: boolean };
  const rows: S[][] = [];
  for (let j = 0; j < n; j++) {
    const row: S[] = [], at = (o.joints?.((j + 0.5) * ch) ?? []).filter((x) => Math.abs(x) < w / 2 - 0.05);
    let u = -w / 2;
    while (u < w / 2 - 1e-4) {
      let e = u + ch * lerp(0.95, 2.1, r()) * (u === -w / 2 && j % 2 ? 0.55 : 1);
      if (w / 2 - e < ch * 0.7) e = w / 2;
      const cut = at.reduce((m, x) => (x > u + 0.02 && x < e + ch * 0.45 ? Math.min(m, x) : m), Infinity);
      if (cut < Infinity) e = cut;
      row.push({ a: u, b: e, on: o.solid ? o.solid((u + e) / 2, (j + 0.5) * ch) : true });
      u = e;
    }
    rows.push(row);
  }
  const covered = (row: S[] | undefined, a: number, b: number): boolean => !!row && row.every((s) => s.on || s.b < a + 0.02 || s.a > b - 0.02);
  for (let j = 0; j < n; j++) for (let i = 0; i < rows[j].length; i++) {
    const s = rows[j][i];
    if (!s.on) continue;
    const y0 = j * ch, y1 = y0 + ch, m = clamp(0.6 * smooth(0, 0.45, noise3(s.a * 0.21, y0 * 0.25, sd) + moss * 0.6), 0, 0.75), L = (0.74 + r() * 0.36) * lerp(0.78, 1, smooth(0, Math.min(6, h * 0.4), y0)), t = 0.95 + r() * 0.1;
    const paint = (l: number): void => { g.tint(L * l * T[0] * t * lerp(1, 0.56, m), L * l * T[1] * lerp(1, 0.68, m), L * l * T[2] * (2 - t) * lerp(1, 0.52, m)); };
    g.offset(r(), r()).begin(30);
    const gap = 0.012 + r() * 0.03, bv = 0.035 + r() * 0.05;
    for (const f of [-1, 1]) {
      const z = (f * d) / 2, out = r() * 0.1 - 0.02, P = (x: number, y: number, q: number): number => g.v(x, y, z + f * q), chip = [0, 1, 2, 3].map(() => (r() > 0.75 ? r() * 0.16 : 0));
      const q: [number, number, number, number][] = [[s.a, y0, 1, 1], [s.b, y0, -1, 1], [s.b, y1, -1, -1], [s.a, y1, 1, -1]];
      paint(0.42); const A = q.map(([x, y]) => P(x, y, -0.05));
      paint(0.88); const B = q.map(([x, y, a, b], e) => P(x + a * (gap + chip[e]), y + b * (gap + chip[e]), out));
      paint(1.02); const C = q.map(([x, y, a, b], e) => P(x + a * (gap + bv + chip[e]), y + b * (gap + bv + chip[e]), out + bv * 0.7));
      for (let e = 0; e < 4; e++) { const v = (e + 1) % 4; if (o.plain) { if (f > 0) g.quad(A[e], A[v], C[v], C[e]); else g.quad(A[v], A[e], C[e], C[v]); } else if (f > 0) { g.quad(A[e], A[v], B[v], B[e]); g.quad(B[e], B[v], C[v], C[e]); } else { g.quad(A[v], A[e], B[e], B[v]); g.quad(B[v], B[e], C[e], C[v]); } }
      if (f > 0) g.quad(C[0], C[1], C[2], C[3]); else g.quad(C[1], C[0], C[3], C[2]);
    }
    // closing faces, a little uneven so that long edges do not look cut
    const Z = d / 2, nz = o.plain ? 1 : Math.max(1, Math.round(d / 1.6)), strip = (at: (t: number) => [V3, V3], l: number): void => {
      g.begin(25);
      g.grid(1, nz, (e, v, p) => { const q = at(lerp(-Z, Z, v / nz))[e]; paint(l * (0.86 + 0.24 * hash3(i, v, j, sd))); p[0] = q[0]; p[1] = q[1]; p[2] = q[2]; });
    };
    if (!covered(rows[j + 1], s.a, s.b)) strip((z) => [[s.b, y1, z], [s.a, y1, z]], 1.02);
    if (!covered(rows[j - 1], s.a, s.b)) strip((z) => [[s.a, y0, z], [s.b, y0, z]], 0.5);
    if (!rows[j][i + 1]?.on) strip((z) => [[s.b, y0, z], [s.b, y1, z]], 0.85);
    if (!rows[j][i - 1]?.on) strip((z) => [[s.a, y1, z], [s.a, y0, z]], 0.85);
  }
  g.tint(1);
}

export interface ArcadeSpec extends Omit<MasonrySpec, 'solid'> {
  /** arches: centre, half width of the opening, height of its springing line above the foot */
  arches: { x: number; r: number; spring: number; /** solid below this height: arches can stand in tiers */ foot?: number; ring?: boolean }[];
  /** torn away: anything here returns true */
  gone?: (x: number, y: number) => boolean;
  /** 0 = level top, else depth of the crumbled skyline */
  ruin?: number;
}
/** wall or viaduct with round arches; the stepped edge of the stones hides behind a ring of voussoirs */
export function arcade(k: Kit, o: ArcadeSpec): void {
  const sd = o.seed % 71, inArch = (x: number, y: number, grow = 0): boolean => o.arches.some((a) => Math.abs(x - a.x) < a.r + grow && y > (a.foot ?? -1) && y < a.spring + Math.sqrt(Math.max(0, (a.r + grow) ** 2 - (x - a.x) ** 2)));
  const joints = (y: number): number[] => o.arches.flatMap((a) => { const R = a.r + 0.06, q = R * R - Math.max(0, y - a.spring) ** 2; return y > (a.foot ?? -1) && q > 0.04 ? [a.x - Math.sqrt(q), a.x + Math.sqrt(q)] : []; });
  const solid = (x: number, y: number): boolean => !inArch(x, y, 0.05) && !o.gone?.(x, y) && (!o.ruin || y < o.h - o.ruin * clamp(0.5 + 0.9 * noise3(x * 0.35, 3, sd), 0, 1));
  masonry(k, { ...o, solid, joints });
  const g = k.g('ashlar'), T = o.tone ?? TONES.sanctum!, r = rng(o.seed + 5);
  for (const a of o.arches) {
    if (a.ring === false) continue;
    const n = Math.max(7, Math.round((Math.PI * a.r) / 0.75)) | 1, th = clamp(a.r * 0.26, 0.4, 0.8), Z = o.d / 2 + 0.1;
    for (let i = 0; i < n; i++) {
      const a0 = -Math.PI / 2 + (i / n) * Math.PI, a1 = a0 + Math.PI / n, am = (a0 + a1) / 2, key = i === (n - 1) / 2;
      if (o.gone?.(a.x + Math.sin(am) * (a.r + th), a.spring + Math.cos(am) * (a.r + th))) continue;
      const l = 0.82 + r() * 0.3, z = Z + (key ? 0.08 : r() * 0.05), R = a.r + th * (key ? 1.25 : 1), e = 0.012, at = (q: number, R: number, z: number): V3 => [a.x + Math.sin(q) * R, a.spring + Math.cos(q) * R, z];
      g.offset(r(), r()).begin(25);
      const tint = (m: number): Geo => g.tint(l * m * T[0], l * m * T[1], l * m * T[2]);
      for (const f of [-1, 1]) { // front and back
        const p: V3[] = [at(a0 + e, a.r, f * z), at(a1 - e, a.r, f * z), at(a1 - e, R, f * z), at(a0 + e, R, f * z)];
        tint(1.05); if (f < 0) g.face(p[3], p[2], p[1], p[0]); else g.face(p[0], p[1], p[2], p[3]);
      }
      tint(0.6); g.face(at(a1, a.r, -z), at(a1, a.r, z), at(a0, a.r, z), at(a0, a.r, -z)); // soffit
      tint(0.8); g.face(at(a0, R, -z), at(a0, R, z), at(a1, R, z), at(a1, R, -z));
      tint(0.55); g.face(at(a0, a.r, z), at(a0, R, z), at(a0, R, -z), at(a0, a.r, -z)).face(at(a1, a.r, -z), at(a1, R, -z), at(a1, R, z), at(a1, a.r, z));
    }
  }
  g.tint(1);
}

// ───────────── the Hall of Gears from outside ─────────────

/** drum with buttresses and a ribbed dome; origin on the floor of the hall, the front (+z) stays free for the portal */
export function hallOutside(k: Kit, o: { radius: number; wall: number; dome: number; foot: number; oculus: number; front: number }): void {
  const { radius: R, wall: H, dome: D, foot: F } = o, g = k.g('ashlar'), au = k.g('gold'), T = TONES.sanctum!, r = rng(5), N = 24, c = 1.15;
  const lit = (l: number): Geo => g.tint(l * T[0], l * T[1], l * T[2]);
  // courses of big blocks round the drum
  const rows = Math.round((H - F) / c), rh = (H - F) / rows;
  for (let j = 0; j < rows; j++) {
    const n = 88, y = F + j * rh, shift = (j % 2) * 0.5;
    for (let i = 0; i < n; i++) {
      const a0 = ((i + shift) / n) * TAU, a1 = ((i + 1 + shift) / n) * TAU, am = (a0 + a1) / 2, q = r() * 0.12, l = (0.72 + r() * 0.36) * lerp(0.7, 1, smooth(F, F + 9, y));
      if (Math.cos(am) > 0 && Math.abs(Math.sin(am)) * R < o.front) continue;
      const P = (a: number, y: number, e: number): V3 => [Math.sin(a) * (R + e), y, Math.cos(a) * (R + e)], b = 0.05 / R, m = clamp(noise3(am * 5, y * 0.2, 3) * 0.9, 0, 0.6);
      g.offset(r(), r()).begin(30);
      const tint = (s: number): void => { g.tint(l * s * T[0] * (1 - 0.42 * m), l * s * T[1] * (1 - 0.28 * m), l * s * T[2] * (1 - 0.46 * m)); };
      tint(0.42); const A = [g.v(...P(a0, y, -0.06)), g.v(...P(a1, y, -0.06)), g.v(...P(a1, y + rh, -0.06)), g.v(...P(a0, y + rh, -0.06))];
      tint(1); const B = [g.v(...P(a0 + b, y + 0.05, q)), g.v(...P(a1 - b, y + 0.05, q)), g.v(...P(a1 - b, y + rh - 0.05, q)), g.v(...P(a0 + b, y + rh - 0.05, q))];
      for (let e = 0; e < 4; e++) { const v = (e + 1) % 4; g.quad(A[e], A[v], B[v], B[e]); }
      g.quad(B[0], B[1], B[2], B[3]);
    }
  }
  const ring = (p: [number, number][], m = g, n = 72): void => { m.begin(38).lathe(p, n); };
  lit(0.95);
  ring([[R - 0.1, H - 2.9], [R + 0.5, H - 2.7], [R + 0.5, H - 2.3], [R + 0.1, H - 2.2]]);
  ring([[R - 0.1, H - 0.9], [R + 0.5, H - 0.7], [R + 1.1, H - 0.2], [R + 1.1, H + 0.35], [R + 0.8, H + 0.45], [R - 1.2, H + 0.5]]);
  // steps between the drum and the dome, as on old Roman halls
  for (let i = 0; i < 4; i++) { lit(0.9 + 0.05 * (i % 2)); const q = R - 0.9 - i * 1.15, y = H + 0.4 + i * 1.5; ring([[q, y], [q, y + 1.45], [q - 0.06, y + 1.5], [q - 1.3, y + 1.51]]); }
  // buttresses with sloped heads
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * TAU;
    if (Math.cos(a) > 0 && Math.abs(Math.sin(a)) * R < o.front + 1) continue;
    g.push(0, 0, 0, 0, a);
    for (let j = 0; j < 5; j++) {
      const y0 = lerp(F, H - 3.2, j / 5), y1 = lerp(F, H - 3.2, (j + 1) / 5), e = lerp(2.3, 0.7, j / 4), l = (0.8 + r() * 0.25) * lerp(0.72, 1, j / 4);
      lit(l); g.offset(r(), r()).push(0, (y0 + y1) / 2, R + e / 2 - 0.2).begin(40).box(1.7, y1 - y0, e + 0.4, { seg: [4, 4, 4], bevel: 0.09, chip: 1, rough: 0.03, seed: i * 9 + j, ao: 0.1 }).pop();
    }
    g.pop();
  }
  // dome: ribs over smooth shells, a crown of gold round the oculus
  const top = H + D, pe = Math.acos((o.oculus + 1) / (R - 4)), y0 = H + 6, at = (f: number): [number, number] => [(R - 4.2) * Math.cos(f * pe), y0 + ((top - y0) * Math.sin(f * pe)) / Math.sin(pe)];
  const shell: [number, number][] = Array.from({ length: 11 }, (_, i) => at(i / 10));
  lit(0.82); g.shade = (_x, y) => lerp(0.75, 1.05, smooth(y0, top, y)); g.begin(40).lathe(shell, 72); g.shade = null;
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * TAU;
    lit(0.95 + 0.1 * (i % 2)); g.push(0, 0, 0, 0, a).begin(40);
    g.grid(3, 10, (e, j, p) => { const [q, y] = at(j / 10), w = lerp(0.42, 0.2, j / 10), n = e === 1 || e === 2; p[0] = (e < 2 ? -1 : 1) * w; p[1] = y + (n ? 0.3 * Math.sin((j / 10) * pe) : -0.1); p[2] = q + (n ? 0.3 * Math.cos((j / 10) * pe) : -0.1); });
    g.pop();
  }
  const O = o.oculus + 1;
  lit(1); ring([[O + 0.7, top - 0.5], [O + 0.7, top + 0.4], [O + 0.3, top + 0.7], [O - 0.6, top + 0.7]], g, 48);
  g.begin(40).lathe([[O - 0.6, top - 0.6], [O - 0.6, top + 0.7]], 48, { flip: true });
  au.tint(1); ring([[O + 0.75, top - 0.1], [O + 0.86, top + 0.02], [O + 0.75, top + 0.14]], au, 48);
  for (let i = 0; i < 16; i++) au.push(0, 0, 0, 0, (i / 16) * TAU).push(0, top + 0.7, O + 0.05).begin(28).prism([[-0.24, 0], [0.24, 0], [0.12, 0.7], [0, i % 2 ? 1.1 : 1.7], [-0.12, 0.7]], 0.14, 0.04, 0.02).pop().pop();
  g.tint(1);
}

// ───────────── machines ─────────────

/** bronze bell hanging from the origin */
export function bell(k: Kit, R: number): void {
  const b = k.g('bronze'), au = k.g('gold'), i = k.g('iron'), y = -R * 0.5, p = (q: number, h: number): [number, number] => [R * q, y - R * 2 + R * h];
  b.tint(1).begin(50).lathe([p(1, 0), p(1.02, 0.08), p(0.93, 0.24), p(0.8, 0.5), p(0.68, 0.95), p(0.6, 1.4), p(0.52, 1.72), p(0.34, 1.93), p(0, 2)], 36);
  b.tint(0.4).lathe([p(0.96, 0.02), p(0.86, 0.28), p(0.62, 0.95), p(0.5, 1.6), p(0, 1.8)], 28, { flip: true });
  b.tint(0.9).begin(30).lathe([p(0.96, 0.02), p(1, 0)], 28, { planar: true, flip: true });
  for (const h of [0.34, 1.5]) au.tint(1).begin(60).lathe([p(h < 1 ? 0.89 : 0.58, h - 0.05), p(h < 1 ? 0.93 : 0.62, h), p(h < 1 ? 0.86 : 0.565, h + 0.05)], 36);
  for (let q = 0; q < 8; q++) { au.push(0, 0, 0, 0, (q / 8) * TAU).push(0, y - R * 1.02, R * 0.675, -0.17).begin(25); au.prism([[-R * 0.07, -R * 0.12], [R * 0.07, -R * 0.12], [0, R * 0.2]], R * 0.05, R * 0.015, R * 0.02).pop().pop(); }
  i.tint(1).begin(50).tube([[0, 0.1, 0], [0, -R * 1.75, 0]], R * 0.045, 7);
  i.push(0, y - R * 1.86, 0).ellipsoid(R * 0.17, R * 0.2, R * 0.17, 12, 8).pop();
  for (const s of [-1, 1]) b.begin(60).tint(0.85).tube([[s * R * 0.24, y - R * 0.04, 0], [s * R * 0.26, y + R * 0.34, 0], [0, y + R * 0.52, 0]], R * 0.06, 7);
}

/** wind wheel turning about the x axis: two spoked rims with sails between; seats are separate */
export function windWheel(k: Kit, o: { radius: number; half: number; seats: number }): void {
  const w = k.g('wood'), i = k.g('iron'), b = k.g('bronze'), { radius: R, half: X } = o, r = rng(4), n = o.seats * 4;
  for (const s of [-1, 1]) {
    for (const [q, th] of [[R, 0.13], [R * 0.52, 0.1]] as const) {
      for (let e = 0; e < n; e++) {
        const a = ((e + 0.5) / n) * TAU, L = 2 * q * Math.tan(Math.PI / n) + 0.04, l = 0.7 + r() * 0.3;
        w.tint(l, l * 0.94, l * 0.86).offset(r(), r()).push(s * X, 0, 0, a).push(0, q, 0, 0, Math.PI / 2).begin(40).box(L, th * 2, 0.16, { bevel: 0.025, chip: 0.8, seed: e, ao: 0 }).pop().pop();
      }
    }
    for (let e = 0; e < o.seats; e++) {
      const a = (e / o.seats) * TAU;
      w.tint(0.8 + r() * 0.2).push(s * X, 0, 0, a).push(0, R / 2, 0).begin(40).box(0.18, R * 1.02, 0.2, { bevel: 0.03, chip: 1, seed: e * 7, seg: [3, 7, 3], ao: 0 }).pop();
      w.pop();
      i.tint(1).push(s * X, 0, 0, a).push(s * 0.1, R, 0, 0, 0, (-s * Math.PI) / 2).begin(45).lathe([[0.16, -0.02], [0.16, 0.04], [0.07, 0.07], [0.05, 0.12], [0, 0.13]], 12).pop().pop();
    }
  }
  for (let e = 0; e < o.seats; e++) {
    const a = ((e + 0.5) / o.seats) * TAU;
    // sail: a curved panel of planks that catches the wind
    for (let q = 0; q < 5; q++) { const l = 0.72 + r() * 0.36; w.tint(l, l * 0.8, l * 0.6).offset(r(), r()).push(0, 0, 0, a + (q - 2) * 0.055).push(0, R * 0.76, 0, 0.35).begin(40).box(X * 2 - 0.1, R * 0.42, 0.05, { bevel: 0.012, chip: 1, seed: e * 11 + q, ao: 0 }).pop().pop(); }
  }
  b.tint(1).push(0, 0, 0, 0, 0, Math.PI / 2).begin(45).lathe([[0, -X - 0.9], [0.17, -X - 0.9], [0.17, -X - 0.2], [0.42, -X - 0.16], [0.42, -X + 0.16], [0.2, -X + 0.24], [0.2, X - 0.24], [0.42, X - 0.16], [0.42, X + 0.16], [0.17, X + 0.2], [0.17, X + 0.9], [0, X + 0.9]], 20).pop();
}
/** hanging seat: walkable top at y = 0, hung from a pin at y = `hang` above */
export function wheelSeatPart(k: Kit, o: { w: number; d: number; hang: number }): void {
  const w = k.g('wood'), i = k.g('iron'), r = rng(8), n = Math.round(o.d / 0.34);
  for (let q = 0; q < n; q++) { const l = 0.8 + r() * 0.3; w.tint(l, l * 0.93, l * 0.84).offset(r(), r()).push(0, -0.05, ((q + 0.5) / n - 0.5) * o.d).begin(40).box(o.w, 0.1, o.d / n - 0.02, { bevel: 0.015, chip: 1, seed: q, seg: [6, 3, 3], ao: 0 }).pop(); }
  for (const s of [-1, 1]) {
    w.tint(0.62).push(s * (o.w / 2 - 0.18), -0.18, 0).begin(40).box(0.18, 0.17, o.d, { bevel: 0.02, chip: 1, ao: 0 }).pop();
    for (const z of [-1, 1]) i.tint(1).begin(60).tube([[s * (o.w / 2 - 0.05), -0.16, z * (o.d / 2 - 0.12)], [s * (o.w / 2 + 0.02), o.hang * 0.6, z * o.d * 0.2], [s * (o.w / 2 + 0.06), o.hang, 0]], 0.035, 6);
  }
}

/** overshot water wheel turning about the z axis */
export function waterWheel(k: Kit, o: { radius: number; width: number; paddles: number }): void {
  const w = k.g('wood'), b = k.g('bronze'), { radius: R, width: W, paddles: n } = o, r = rng(14);
  for (const s of [-1, 1]) {
    for (let e = 0; e < n; e++) {
      const a = ((e + 0.5) / n) * TAU, l = 0.62 + r() * 0.3;
      w.tint(l, l * 0.95, l * 0.88).offset(r(), r()).push(0, 0, s * W / 2, 0, 0, a).push(0, R - 0.3, 0).begin(40).box(2 * (R - 0.3) * Math.tan(Math.PI / n) + 0.09, 0.62, 0.14, { bevel: 0.025, chip: 1, seed: e, ao: 0 }).pop().pop();
      if (e % 2) continue;
      w.tint(l * 0.95).push(0, 0, s * W / 2, 0, 0, a).push(0, R * 0.45, 0).begin(40).box(0.2, R * 0.9, 0.16, { bevel: 0.03, chip: 1, seed: e * 3, seg: [3, 7, 3], ao: 0 }).pop().pop();
    }
    b.tint(1).push(0, 0, s * W / 2, (s * Math.PI) / 2).begin(45).lathe([[0.62, -0.02], [0.62, 0.1], [0.5, 0.16], [0.26, 0.18], [0, 0.18]], 20).pop();
  }
  for (let e = 0; e < n; e++) { const l = 0.5 + r() * 0.3; w.tint(l, l * 0.95, l * 0.88).offset(r(), r()).push(0, 0, 0, 0, 0, ((e + 0.5) / n) * TAU).push(0, R - 0.36, 0, 0, 0, 0.45).begin(40).box(0.07, 0.72, W, { bevel: 0.02, chip: 1, seed: e * 5, seg: [3, 3, 5], ao: 0 }).pop().pop(); }
  w.tint(0.6).push(0, 0, 0, Math.PI / 2).begin(50).lathe([[0, -W / 2 - 0.6], [0.2, -W / 2 - 0.6], [0.2, W / 2 + 0.6], [0, W / 2 + 0.6]], 14).pop();
}

/** wall panel facing -z for a gear train: bronze sheet, axles, and the trace every lost wheel has worn into it. Origin at the wall plane */
export function gearBoard(k: Kit, o: { x0: number; x1: number; y0: number; y1: number; axles: readonly { x: number; y: number }[]; traces: readonly number[] }): void {
  const b = k.g('bronze'), i = k.g('iron'), au = k.g('gold'), s = k.g('ashlar'), w = o.x1 - o.x0, h = o.y1 - o.y0, cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2, T = TONES.templeStone!;
  b.tint(0.5).push(cx, cy, -0.05).begin(40).box(w, h, 0.1, { bevel: 0.02, seg: [10, 6, 3], ao: 0.15 }).pop();
  s.tint(T[0] * 0.8, T[1] * 0.8, T[2] * 0.8);
  for (const y of [o.y0 - 0.16, o.y1 + 0.16]) s.push(cx, y, -0.12).begin(40).box(w + 0.7, 0.32, 0.36, { bevel: 0.04, chip: 1, seg: [12, 3, 3] }).pop();
  for (const x of [o.x0 - 0.16, o.x1 + 0.16]) s.push(x, cy, -0.12).begin(40).box(0.32, h, 0.36, { bevel: 0.04, chip: 1, seg: [3, 8, 3] }).pop();
  const n = Math.round(w / 0.7);
  for (let q = 0; q <= n; q++) for (const y of [o.y0 + 0.1, o.y1 - 0.1]) i.tint(1).push(lerp(o.x0 + 0.1, o.x1 - 0.1, q / n), y, -0.1, -Math.PI / 2).begin(60).lathe([[0.04, 0], [0.03, 0.025], [0, 0.03]], 8).pop();
  o.axles.forEach((a, q) => {
    i.tint(1).push(a.x, a.y, -0.1, -Math.PI / 2).begin(45).lathe([[0.17, 0], [0.17, 0.05], [0.07, 0.07], [0.07, 0.42], [0.05, 0.45], [0, 0.45]], 16).pop();
    const R = o.traces[q];
    if (!R) return;
    // bright ring rubbed by the old wheel and a chain of dots at its teeth
    au.tint(0.9).push(a.x, a.y, -0.1, -Math.PI / 2).begin(40).lathe([[R + 0.025, 0], [R + 0.012, 0.012], [R - 0.012, 0.012], [R - 0.025, 0]], 56).pop();
    const m = Math.round(R * 25);
    for (let e = 0; e < m; e++) { const t = (e / m) * TAU; au.push(a.x + Math.sin(t) * (R - 0.08), a.y + Math.cos(t) * (R - 0.08), -0.1, -Math.PI / 2).begin(60).lathe([[0.014, 0], [0, 0.012]], 6).pop(); }
  });
}

/** stone sun dial lying on the ground: twelve rays, the north one long; top at y = 0.06 */
export function compassFloor(k: Kit, R: number): void {
  const au = k.g('gold'), s = k.g('ashlar'), T = TONES.sanctum!;
  s.tint(T[0] * 0.7, T[1] * 0.7, T[2] * 0.7).begin(30).lathe([[R, 0], [R - 0.06, 0.05], [R - 0.4, 0.05], [R - 0.44, 0.03], [0, 0.03]], 64, { planar: true });
  au.tint(1).begin(40).lathe([[R - 0.5, 0.03], [R - 0.54, 0.055], [R - 0.62, 0.055], [R - 0.66, 0.03]], 64);
  for (let i = 0; i < 16; i++) {
    const m = i % 4 === 0, L = m ? R - 0.75 : i % 2 ? R * 0.42 : R * 0.6, w = m ? 0.24 : 0.14;
    au.push(0, 0.03, 0, 0, (i / 16) * TAU).push(0, 0, 0, -Math.PI / 2).begin(25).prism([[-w, -R * 0.2], [w, -R * 0.2], [0, -L]], 0.03, 0.008, 0.012, false).pop().pop();
  }
  au.begin(45).lathe([[R * 0.18, 0.03], [R * 0.17, 0.09], [R * 0.08, 0.13], [0, 0.14]], 28);
}

/** timber beam between two points */
export function beam(g: Geo, a: V3, b: V3, th: number, seed: number): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz), l = 0.6 + 0.3 * hash3(seed, 1, 2);
  g.tint(l, l * 0.94, l * 0.86).offset(hash3(seed, 2, 3), hash3(seed, 4, 3)).push((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, -Math.asin(dy / L), Math.atan2(dx, dz)).push(0, 0, 0, 0, Math.PI / 2);
  g.begin(40).box(L, th, th * 0.9, { bevel: th * 0.12, chip: 1, seg: [Math.max(4, Math.round(L)), 3, 3], rough: 0.02, seed, ao: 0 }).pop().pop();
}
export { chain };
