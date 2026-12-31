import type { Material } from '@babylonjs/core/Materials/material';
import { clamp, hash3, lerp, noise3, rng, spline, type Geo, type Kit, type V3 } from '../Geometry';
import { ATLAS, card, vines } from './nature';
import { stone } from './stone';
import { face } from './sun';
import { crown, ruinWall } from './wild';

const TAU = Math.PI * 2;
/** what is left of the paint */
const RED: V3 = [0.5, 0.17, 0.11], PALE: V3 = [0.98, 0.9, 0.74], TEAL: V3 = [0.22, 0.5, 0.46], GREY: V3 = [0.74, 0.72, 0.62];

/** open box from the wall plane outwards: front and four edges, no back; (x, y) in the wall plane, z = outward */
function slat(g: Geo, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number): void {
  const b = Math.min(0.025, (z1 - z0) * 0.5), v = (x: number, y: number, z: number) => g.v(x, y, z);
  const A = [v(x0, y0, z0), v(x1, y0, z0), v(x1, y1, z0), v(x0, y1, z0)], B = [v(x0 + b, y0 + b, z1), v(x1 - b, y0 + b, z1), v(x1 - b, y1 - b, z1), v(x0 + b, y1 - b, z1)];
  g.quad(B[0], B[1], B[2], B[3]);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad(A[i], A[j], B[j], B[i]); }
}

/** body of a stepped pyramid: masonry with a painted band of stepped frets, centre at the origin; the top is h / 2 */
export function tier(k: Kit, o: { w: number; h: number; d: number; seed: number; faces?: string; band?: boolean }): void {
  const { w, h, d, seed } = o, faces = o.faces ?? 'nsew', g = k.g('ashlar'), r = rng(seed + 5);
  ruinWall(k, { w, h, d, mat: 'sandstone', seed, moss: 0.5, faces, course: 0.98 });
  // dark core behind the open joints
  g.tint(0.13, 0.14, 0.1).begin(20).box(w - 0.72, h - 0.12, d - 0.72, { bevel: 0.02 }).tint(1);
  if (o.band === false) return;
  const H = 1.25, y = h / 2 - 1.05 - H, M = 1.9;
  for (const [f, len, ry] of [['n', w, 0], ['e', d, Math.PI / 2], ['s', w, Math.PI], ['w', d, -Math.PI / 2]] as const) {
    if (!faces.includes(f)) continue;
    const off = (f === 'n' || f === 's' ? d : w) / 2, n = Math.max(1, Math.floor((len - 0.5) / M)), m = (len - 0.5) / n;
    g.push(0, 0, 0, 0, ry).push(0, y, off).begin(25);
    for (let i = 0; i < n; i++) {
      if (r() < 0.16) continue; // fallen panels
      const x = -len / 2 + 0.25 + i * m, fade = lerp(0.65, 1.1, r()), grime = lerp(0.55, 1, r()), dir = i % 2;
      g.offset(r(), r()).tint(RED[0] * fade, RED[1] * fade * lerp(1, 1.5, 1 - grime), RED[2] * fade);
      slat(g, x + 0.015, 0, x + m - 0.015, H, 0.02, 0.15);
      g.tint(PALE[0] * grime, PALE[1] * grime, PALE[2] * grime * 0.95);
      // stepped fret: a hook of three bars and a stair next to it
      const u = m * 0.09, s = (a: number, b: number, c: number, e: number) => { const X0 = dir ? m - c * u : a * u, X1 = dir ? m - a * u : c * u; slat(g, x + X0, b * H, x + X1, e * H, 0.1, 0.235); };
      s(0.7, 0.12, 1.7, 0.88); s(1.7, 0.74, 5.2, 0.88); s(4.2, 0.36, 5.2, 0.74); s(2.8, 0.36, 4.2, 0.5);
      s(6.1, 0.12, 10.4, 0.28); s(7.4, 0.28, 10.4, 0.46); s(8.7, 0.46, 10.4, 0.64);
    }
    // string courses above and below
    g.tint(PALE[0] * 0.72, PALE[1] * 0.74, PALE[2] * 0.7);
    const c = Math.max(2, Math.round(len / 2.6));
    for (const [a, b, z] of [[-0.24, -0.02, 0.26], [H + 0.02, H + 0.27, 0.28]] as const) for (let i = 0; i < c; i++) { g.offset(r(), r()); if (r() > 0.07) slat(g, -len / 2 + (i * len) / c + 0.01, a, -len / 2 + ((i + 1) * len) / c - 0.01, b, 0, z - r() * 0.03); }
    g.pop().pop();
  }
  g.tint(1);
}

/** feathered serpent reaching out of a wall along +z: flat walkable crown, top at y = 0, 1.9 wide, `reach` long, neck behind the wall */
export function serpent(k: Kit, o: { reach: number; seed: number }): void {
  const g = k.g('ashlar'), L = o.reach, r = rng(o.seed), W = 1.9;
  const paint = (c: V3, l = 1) => g.tint(c[0] * l, c[1] * l, c[2] * l);
  // neck: scaled block that slides in the wall
  g.push(0, -0.62, -L / 2 + 0.2); stone(g, 1.45, 1.05, L, r, { bevel: 0.12, moss: 0.5 }); g.pop();
  // crown and muzzle, drawn out towards the nose
  g.push(0, -0.27, L * 0.44); stone(g, W, 0.54, L * 0.92, r, { bevel: 0.05, chip: 0.5 }); g.pop();
  g.push(0, -0.5, L * 0.86); stone(g, 1.5, 0.42, 0.62, r, { bevel: 0.13, chip: 0.3 }); g.pop();
  // open mouth
  paint(RED, 0.75); g.begin(30).push(0, -0.78, L * 0.42).box(1.3, 0.5, L * 0.74, { bevel: 0.03 }).pop();
  g.push(0, -1.2, L * 0.4, 0.16); stone(g, 1.55, 0.3, L * 0.86, r, { bevel: 0.08, chip: 0.4 }); g.pop();
  // tongue
  paint(RED, 1.35); g.begin(40).tube(spline([[0, -0.98, L * 0.3], [0, -0.96, L * 0.8], [0, -1.06, L * 1.02], [0, -1.34, L * 1.08]], 3), t => lerp(0.13, 0.06, t), 6);
  // teeth
  paint(PALE, 1.12); g.begin(20);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const z = L * lerp(0.24, 0.84, i / 4), big = i === 4 ? 0.42 : 0.2;
    g.push(s * 0.72, -0.54, z, Math.PI, 0, 0).lathe([[0.085, 0], [0.05, big * 0.55], [0, big]], 6).pop();
    if (i < 4) g.push(s * 0.66, -1.06, z).lathe([[0.07, 0], [0, 0.18]], 5).pop();
  }
  for (const s of [-1, 1]) {
    // ringed eye with a heavy brow, nostril, curl behind the jaw
    g.push(s * (W / 2 - 0.02), -0.24, L * 0.5, 0, 0, -s * Math.PI / 2).begin(35);
    paint(PALE); g.lathe([[0.25, 0], [0.25, 0.07], [0.18, 0.1], [0.17, 0.05]], 16); paint(TEAL, 1.2); g.lathe([[0.17, 0.05], [0.1, 0.12], [0, 0.14]], 12); g.pop();
    paint(GREY, 0.5); g.push(s * 0.42, -0.36, L * 0.86 + 0.31, Math.PI / 2).begin(30).lathe([[0.12, 0], [0.1, 0.03], [0, 0.02]], 10).pop();
    paint(PALE, 0.85); const c: V3[] = []; for (let i = 0; i <= 12; i++) { const a = i * 0.5, q = 0.36 * (1 - i / 15); c.push([s * (W / 2 + 0.03), -0.78 + Math.sin(a) * q, L * 0.16 + Math.cos(a) * q]); }
    g.begin(60).tube(c, 0.055, 5);
  }
  // collar of feathers: sides and below, never above the walkway
  for (let i = 0; i < 17; i++) {
    const a = lerp(-2.05, 2.05, i / 16) + Math.PI, big = i % 2 === 0, R = big ? 1.42 : 1.18;
    paint(big ? TEAL : i % 4 === 1 ? RED : PALE, lerp(0.75, 1.1, r()));
    g.push(0, -0.66, 0.14 + (big ? 0 : 0.07), 0, 0, -a).begin(28).prism([[-0.13, 0.62], [0.13, 0.62], [0.17, R - 0.2], [0, R], [-0.17, R - 0.2]], 0.1, 0.03, 0.03).pop();
  }
  g.tint(1);
}

/** great stone face of a rain god with ear discs and a feather crown, faces -z; radius = half height */
export function mask(k: Kit, o: { radius: number; seed: number }): void {
  const g = k.g('ashlar'), R = o.radius, r = rng(o.seed), q = lerp(0.8, 1, r());
  g.push(0, 0, 0, 0, Math.PI, 0);
  g.tint(GREY[0] * q, GREY[1] * q, GREY[2] * q);
  face(g, R * 0.72, 48, 20, 1);
  for (let i = 0; i < 19; i++) {
    const a = lerp(-1.75, 1.75, i / 18), big = i % 2 === 0, c = big ? TEAL : RED, l = lerp(0.6, 1, r());
    if (r() < 0.1) continue;
    g.tint(c[0] * l, c[1] * l, c[2] * l).push(0, -R * 0.02, 0.02, 0, 0, -a).begin(28).prism([[-R * 0.05, R * 0.62], [R * 0.05, R * 0.62], [R * 0.075, R * 0.95], [0, R * (big ? 1.12 : 1)], [-R * 0.075, R * 0.95]], R * 0.12, R * 0.03, R * 0.03).pop();
  }
  for (const s of [-1, 1]) {
    g.tint(PALE[0] * 0.85, PALE[1] * 0.85, PALE[2] * 0.8).push(s * R * 0.66, -R * 0.12, 0.04, Math.PI / 2).begin(35).lathe([[R * 0.2, 0], [R * 0.2, R * 0.12], [R * 0.14, R * 0.17], [R * 0.11, R * 0.1], [0, R * 0.1]], 18).pop();
    g.tint(...RED).push(s * R * 0.66, -R * 0.48, 0.04).begin(28).prism([[-R * 0.06, -R * 0.16], [R * 0.06, -R * 0.16], [R * 0.08, R * 0.12], [-R * 0.08, R * 0.12]], R * 0.1, R * 0.03).pop();
  }
  g.pop(); g.tint(1);
}

/** jungle giant with a thick, nearly upright trunk: buttresses at the foot, crowns of ordinary leaves high above */
export function ceiba(k: Kit, o: { height: number; radius: number; seed: number; spread: number; bare?: number }): void {
  const { height: H, radius: R, spread } = o, r = rng(o.seed), bark = k.g('bark'), leaf = k.g('leaf'), sd = o.seed % 61, bare = o.bare ?? 0.55;
  const path: V3[] = []; for (let i = 0; i <= 14; i++) { const t = i / 14; path.push([0.5 * R * noise3(t * 3, 1, sd) * t, -0.5 + t * H * 0.84, 0.5 * R * noise3(t * 3, 5, sd) * t]); }
  const top = path[14];
  bark.tint(0.98, 0.94, 0.82).begin(75).tube(path, t => R * (lerp(1.12, 0.42, Math.pow(t, 0.9)) + 0.5 * Math.pow(1 - t, 14)), 14, false);
  // plank roots
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + r() * 0.5, L = R * lerp(2, 3.4, r()), h = R * lerp(2.4, 4.2, r()), s = Math.sin(a), c = Math.cos(a), w = 0.2 + R * 0.06, b = a + (r() - 0.5) * 0.5;
    bark.tint(0.78, 0.75, 0.62).begin(60).grid(2, 6, (u, j, p) => {
      const t = j / 6, q = lerp(R * 0.7, L, t), y = u === 1 ? h * (1 - t) ** 2.1 + 0.12 : -0.4, e = (u - 1) * w * (1.2 - 0.5 * t), A = lerp(a, b, t);
      p[0] = Math.sin(A) * q + c * e; p[1] = y; p[2] = Math.cos(A) * q - s * e;
    });
  }
  const nb = 9;
  for (let i = 0; i < nb; i++) {
    const a = i * 2.39996 + r() * 0.5, t = lerp(bare, 0.98, i / (nb - 1)), p = path[Math.round(t * 14)], L = spread * lerp(0.6, 1, r()) * lerp(1, 0.75, t), e: V3 = [p[0] + Math.sin(a) * L, p[1] + H * lerp(0.05, 0.14, r()), p[2] + Math.cos(a) * L], m: V3 = [lerp(p[0], e[0], 0.5), lerp(p[1], e[1], 0.32), lerp(p[2], e[2], 0.5)];
    bark.tint(0.86, 0.82, 0.7).begin(75).tube(spline([p, m, e], 4), q => R * lerp(0.36, 0.08, q), 7, false);
    crown(leaf, e, lerp(2.7, 3.7, r()), 17, r); crown(leaf, [m[0] + r() - 0.5, m[1] + 1.4, m[2] + r() - 0.5], lerp(1.9, 2.8, r()), 11, r);
  }
  for (let i = 0; i < 4; i++) crown(leaf, [top[0] + (r() - 0.5) * 5, top[1] + 1 + r() * 2.4, top[2] + (r() - 0.5) * 5], lerp(2.8, 3.8, r()), 18, r);
  // ropes of lianas from the boughs, some with leaves
  for (let i = 0; i < 16; i++) {
    const a = r() * TAU, q = lerp(R * 1.1, spread * 0.85, r()), x = Math.sin(a) * q, z = Math.cos(a) * q, y1 = H * lerp(bare + 0.02, 0.86, r()), L = y1 * lerp(0.3, 0.85, r()), b = (r() - 0.5) * 1.4;
    bark.tint(0.55, 0.56, 0.42).begin(180).tube([[x, y1, z], [x + b * 0.5, y1 - L * 0.4, z + b * 0.3], [x + b, y1 - L * 0.75, z], [x + b * 0.6, y1 - L, z + 0.1]], lerp(0.02, 0.05, r()), 4, false);
    if (i % 3) for (const t of [0, 1.57]) { leaf.push(x + b * 0.6, y1 - L, z, 0, t + a, 0).begin(180, [x, y1 - L * 0.5, z, 0.5]); card(leaf, ATLAS.strand, 1.1, Math.min(L * 0.8, 6), 0.02, [0.8, 0.1], [0.75, 0.95], 3); leaf.pop(); }
  }
  bark.tint(1); leaf.tint(1);
}

/** closed rock face round a canyon, seen from inside: upright below, leaning in towards a narrow crack at the top */
export function canyonShell(k: Kit, o: { halfX: number; halfZ: number; height: number; seed: number }): void {
  const g = k.g('cliff'), n = 110, m = 18;
  g.begin(50).grid(n, m, (i, j, p) => {
    const a = ((i % n) / n) * TAU, y = (j / m) * o.height - 6, t = clamp((y - 42) / (o.height - 48), 0, 1), s = Math.sin(a), c = Math.cos(a), e = Math.pow(Math.abs(s) ** 7 + Math.abs(c) ** 7, -1 / 7);
    const q = 5 * noise3(s * 5, y * 0.05, c * 5, o.seed) + 2.2 * noise3(s * 17, y * 0.12, c * 17, o.seed) - 3 * t, l = lerp(0.6, 0.95, hash3(i % n, j, 3));
    g.tint(l * 0.86, l, l * 0.84);
    p[0] = s * e * (o.halfX - 45 * t * t + q); p[1] = y; p[2] = c * e * (o.halfZ - 34 * t * t + q);
  }, true);
  g.tint(1);
}

/** slice of a giant trunk grown over with moss, held by a bough; walkable top at y = 0, `to` = where the bough meets the trunk, relative */
export function perch(k: Kit, o: { radius: number; seed: number; to: V3 }, glow: Material): void {
  const { radius: R, to } = o, r = rng(o.seed), bark = k.g('bark'), moss = k.g('moss'), leaf = k.g('leaf'), sd = o.seed % 77, n = 26;
  const rim = (a: number, f = 1) => R * f * (1 + 0.07 * noise3(Math.sin(a) * 1.6, sd, Math.cos(a) * 1.6));
  bark.tint(0.8, 0.76, 0.62).begin(55).grid(n, 3, (i, j, p) => { const a = ((i % n) / n) * TAU, q = rim(-a, [0.99, 1.04, 0.97, 0.6][j]); p[0] = Math.sin(a) * q; p[1] = [-0.01, -0.12, -0.42, -0.62][j]; p[2] = Math.cos(a) * q; }, true);
  moss.begin(60).grid(n, 3, (i, j, p) => { const a = -((i % n) / n) * TAU, t = [1.02, 0.7, 0.35, 0][j], q = rim(-a, t), l = lerp(0.66, 0.95, hash3(i % n, j, sd)) * (j ? 1 : 0.7); moss.tint(l, l * 1.02, l * 0.8); p[0] = Math.sin(a) * q; p[1] = j ? 0.02 * noise3(p[0], 1, Math.cos(a) * q) : 0; p[2] = Math.cos(a) * q; }, true);
  // the bough under it
  const d = Math.hypot(to[0], to[2]) || 1, ux = to[0] / d, uz = to[2] / d;
  bark.tint(0.86, 0.82, 0.68).begin(70).tube(spline([[-ux * R * 1.25, -0.2, -uz * R * 1.25], [0, -0.5, 0], [to[0] * 0.5, lerp(-0.6, to[1], 0.35), to[2] * 0.5], to], 4), t => lerp(0.2, 0.55, t), 9, true);
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU, q = R * lerp(0.9, 1.02, r()), s = lerp(0.3, 0.6, r());
    leaf.push(Math.sin(a) * q, -0.03, Math.cos(a) * q, 0, a, 0).push(0, 0, 0, lerp(0.5, 1.7, r()), 0, (r() - 0.5) * 0.7).begin(180, [0, -3, 0, 0.6]);
    card(leaf, i % 2 ? ATLAS.fern : ATLAS.grass, i % 2 ? s * 0.42 : s * 0.8, s, 0.5, [0, 0.15], [0.65, 1.05], 2); leaf.pop().pop();
  }
  // glowing fungi on the rim show the way up in the dark
  const cap = k.g(glow);
  for (let i = 0; i < 13; i++) {
    const a = r() * TAU, q = rim(a, 1.03), s = lerp(0.05, 0.13, r() * r());
    cap.tint(lerp(0.7, 1, r())).push(Math.sin(a) * q, -lerp(0.06, 0.34, r()), Math.cos(a) * q, 0, a, 0).begin(50).lathe([[0, -0.2 * s], [s * 0.9, 0], [s, s * 0.12], [s * 0.7, s * 0.42], [0, s * 0.55]], 10).pop();
  }
  cap.tint(1);
  bark.tint(1); moss.tint(1); leaf.tint(1);
}

/** creepers that carry a climber: a net of thick lianas with pink blossoms, so that the way up can be read from afar; top edge y = 0, faces -z */
export function climbVines(k: Kit, o: { width: number; length: number; seed: number }, petal: Material): void {
  const { width: W, length: L } = o, r = rng(o.seed), stem = k.g('bark'), leaf = k.g('leaf'), f = k.g(petal), n = Math.max(3, Math.round(W / 0.55));
  vines(leaf, stem, { width: W * 1.12, length: L, count: 0, seed: o.seed });
  for (let i = 0; i < n; i++) {
    const x0 = ((i + 0.5) / n - 0.5) * W, ph = r() * 9, R = lerp(0.04, 0.062, r()), m = Math.max(5, Math.round(L / 0.45)), len = L * lerp(0.94, 1.03, r()), p: V3[] = [];
    for (let j = 0; j <= m; j++) { const t = j / m; p.push([x0 + 0.24 * Math.sin(t * len * 1.05 + ph) + 0.07 * Math.sin(t * len * 3.1 + ph), 0.12 - t * len, -0.16 - 0.05 * Math.sin(t * len * 1.7 + ph * 2)]); }
    // over the edge at the top
    p.unshift([p[0][0], 0.1, 0.35]);
    stem.tint(1.05, 0.98, 0.74).begin(120).tube(p, t => R * lerp(1, 0.7, t), 6);
  }
  for (let y = 0.5; y < L - 0.3; y += 0.62) { // cross ties
    const a = -W / 2 + r() * W * 0.3, b = W / 2 - r() * W * 0.3, d = (r() - 0.5) * 0.5;
    stem.tint(0.92, 0.88, 0.66).begin(120).tube([[a, -y, -0.17], [lerp(a, b, 0.35), -y - 0.1 + d * 0.3, -0.24], [lerp(a, b, 0.7), -y + d * 0.6, -0.2], [b, -y + d, -0.16]], 0.027, 5, false);
  }
  const bloom = Math.round(W * L * 5);
  for (let i = 0; i < bloom; i++) {
    const s = lerp(0.055, 0.1, r()), l = lerp(0.8, 1.15, r());
    f.push((r() - 0.5) * W, -r() * L * 0.96, -0.3 - r() * 0.08, -Math.PI / 2 + (r() - 0.5) * 0.9, 0, (r() - 0.5) * 0.9).begin(20);
    for (let q = 0; q < 5; q++) { const a = (q / 5) * TAU, b = a + 0.55, c = a - 0.55; f.tint(l); const o0 = f.v(0, 0, 0), p1 = f.v(Math.sin(c) * s * 0.75, s * 0.35, Math.cos(c) * s * 0.75), p2 = f.v(Math.sin(a) * s * 1.25, s * 0.55, Math.cos(a) * s * 1.25), p3 = f.v(Math.sin(b) * s * 0.75, s * 0.35, Math.cos(b) * s * 0.75); f.quad(o0, p1, p2, p3); f.quad(o0, p3, p2, p1); }
    f.pop();
  }
  stem.tint(1); f.tint(1);
}

/** rotten timber under a loose slab: four posts and braces going down `h` metres from y = 0 */
export function scaffold(k: Kit, o: { size: number; h: number; seed: number }): void {
  const g = k.g('wood'), r = rng(o.seed), q = o.size * 0.4;
  g.begin(40);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.tint(lerp(0.6, 0.95, r())); g.tube([[x * q, 0, z * q], [x * q * 1.08 + r() * 0.1, -o.h * 0.5, z * q * 1.08], [x * q * 1.2, -o.h, z * q * 1.2]], 0.085, 7); }
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), P = (x: number, y: number): V3 => [c * x + s * q * 1.05, y, -s * x + c * q * 1.05]; g.tint(lerp(0.55, 0.85, r())); g.tube([P(-q, -0.25), P(q, -o.h * lerp(0.4, 0.6, r()))], 0.05, 5); g.tube([P(q, -0.2), P(-q, -0.24)], 0.06, 5); }
  g.tint(1);
}
