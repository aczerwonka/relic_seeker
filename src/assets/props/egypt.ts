import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { MaterialLibrary, MatName } from '../../core/contracts';
import { clamp, hash3, Kit, lerp, noise3, rng, smooth, spline, type Geo, type V3 } from '../Geometry';
import type { PropPart } from '../PropsBuilder';
import { along, arcOf, baboon, ball, bone, brick, disc, falcon, jackal, kingFace, nemes, plate, pour, ring, sign, SIGNS, smax, smin, stroke, wire, type Clay, type P2 } from './sculpt';
import { segFor, stone as hewn } from './stone';

const TAU = Math.PI * 2;
/** tints over pale limestone: faded paint */
const LIME: V3 = [1, 0.96, 0.88], OCHRE: V3 = [0.92, 0.56, 0.2], BLUE: V3 = [0.16, 0.33, 0.62], RED: V3 = [0.6, 0.18, 0.12], GREEN: V3 = [0.26, 0.46, 0.34], DARK: V3 = [0.14, 0.12, 0.12], CREAM: V3 = [1.05, 1, 0.92], SKIN: V3 = [0.68, 0.34, 0.2];
const dye = (g: Geo, c: V3, l = 1): Geo => g.tint(c[0] * l, c[1] * l, c[2] * l);
/** limestone in one piece: the far offset switches the joints of the shader off, see StonePlugin */
const lime = (k: Kit, seed: number, mat: MatName = 'templeStone'): Geo => dye(k.g(mat).offset(64 + hash3(seed, 1, 2), 64 + hash3(seed, 3, 4)), LIME);

/** block of its own; the offset of the texture stays what it was */
const stone = (g: Geo, w: number, h: number, d: number, r: () => number, o: Parameters<typeof hewn>[5] = {}): void => {
  const u = g.ou, v = g.ov;
  if (g.boxScale === 1) hewn(g, w, h, d, r, o);
  else g.begin(50).box(w, h, d, { seg: segFor(w, h, d, o.cap ?? 108), bevel: clamp(Math.min(w, h, d) * 0.07, 0.012, 0.09), chip: 0.7, rough: 0.012, seed: (r() * 1e6) | 0, ...o });
  g.offset(u, v);
};
/** finer grain for sculptures: the pits of the masonry are too big for a face */
const fine = (g: Geo): Geo => { g.boxOnly = true; g.boxScale = 2.6; return g; };
/** round pole with the grain running along it; profile [r, y] */
const pole = (g: Geo, prof: readonly P2[], seg: number): void => { g.begin(50).grid(seg, prof.length - 1, (i, j, p) => { const a = ((i % seg) / seg) * TAU; p[0] = Math.sin(a) * prof[j][0]; p[1] = prof[j][1]; p[2] = Math.cos(a) * prof[j][0]; p[3] = prof[j][1] / 4; p[4] = (i / seg) / 6; }); };

/** inscription of whole columns over a patch W x H metres; at(a, b) with a, b = 0..1 gives the place, b upwards */
function text(g: Geo, W: number, H: number, seed: number, nu: number, dv: number, at: (a: number, b: number, o: Float64Array) => void, flip = false): void {
  const n = Math.max(1, Math.round(W / 0.62)), scale = (n * 0.5) / W, c0 = Math.floor(hash3(seed, 5, 1) * 8), part = 3 / scale, m = Math.ceil(H / part - 0.02);
  for (let q = 0; q < m; q++) {
    const h0 = Math.max(0, H - (q + 1) * part), h1 = H - q * part, nv = Math.max(1, Math.ceil((h1 - h0) / dv));
    g.begin(40).grid(nu, nv, (i, j, o) => { const a = i / nu, y = lerp(h0, h1, j / nv); at(a, y / H, o); o[3] = (c0 + a * n) / 8; o[4] = 0.748 - ((h1 - y) * scale) / 4; }, flip);
  }
}

/** hollow moulding with coloured palm leaves, top plate at y + H; half sizes hx, hz of the wall below */
function cavetto(k: Kit, hx: number, hz: number, y: number, H: number, seed: number, flare = H * 0.55, leaf = H * 0.42, sides = 'nsew'): void {
  const g = lime(k, seed), top = 0.24 * H, roll = H * 0.09, P: [number, number][] = [[0, 0.1], [0.05, 0.42], [0.3, 0.74], [0.82, 1]];
  for (const [f, A, B, ry] of [['s', hx, hz, 0], ['w', hz, hx, Math.PI / 2], ['n', hx, hz, Math.PI], ['e', hz, hx, -Math.PI / 2]] as const) {
    if (!sides.includes(f)) continue;
    g.push(0, y, 0, 0, ry);
    dye(g, LIME, 0.92).begin(60).tube([[-A - roll * 0.6, roll, -B - roll * 0.2], [A + roll * 0.6, roll, -B - roll * 0.2]], roll, 7);
    const n = Math.max(3, Math.round((2 * A) / leaf));
    for (let i = 0; i < n; i++) {
      const c = [BLUE, CREAM, RED, CREAM, GREEN, CREAM][i % 6], fade = lerp(0.62, 1.05, hash3(i, seed, 3)), worn = hash3(i, seed, 9) > 0.8 ? 0.6 : 0;
      g.begin(40).grid(1, 3, (u, j, o) => {
        const [e, v] = P[j], x = ((i + u) / n) * 2 - 1, l = fade * lerp(0.55, 1, smooth(1, 0.3, v)), q = (t: number) => lerp(c[t], LIME[t] * 0.9, worn) * l;
        g.tint(q(0), q(1), q(2)); o[0] = x * (A + e * flare); o[1] = v * (H - top); o[2] = -(B + e * flare);
      }, true);
    }
    g.pop();
  }
  const r = rng(seed + 3), n = Math.max(1, Math.round(hx / 1.3));
  for (let i = 0; i < n; i++) { const w = (2 * (hx + flare)) / n; g.push(-hx - flare + (i + 0.5) * w, y + H - top / 2, 0); stone(g, w - 0.004, top, 2 * (hz + flare), r, { bevel: top * 0.12, chip: 0.5, ao: 0, cap: 90 }); g.pop(); }
}

/** wing spread sideways from the origin, feathers hang; faces +z, s = side */
function wing(g: Geo, s: number, L: number, H: number, h: number, n = 12, soft = 1): void {
  for (let r = 2; r >= 0; r--) for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, top = H * (0.42 + 0.3 * Math.sin(t * 2.2) - 0.12 * t), len = H * [0.24, 0.3, lerp(0.85, 0.42, t)][r], y0 = top - r * H * 0.22, x = s * L * (0.1 + 0.88 * t), w = (L * 0.46) / n, lean = s * L * 0.05 * (1 + r) * t, c = [OCHRE, BLUE, i % 3 ? (i % 3 === 1 ? BLUE : GREEN) : RED][r];
    dye(g, c, lerp(0.72, 1.02, hash3(i, r, 5)) * soft);
    stroke(g, [[x, y0, w], [x + lean * 0.5, y0 - len * 0.6, w * 1.02], [x + lean, y0 - len, w * 0.4]], 0, h * (0.55 + 0.2 * (2 - r)));
  }
  dye(g, OCHRE, soft); stroke(g, Array.from({ length: 9 }, (_, i) => { const t = i / 8; return [s * L * (0.06 + 0.93 * t), H * (0.45 + 0.3 * Math.sin(t * 2.2) - 0.12 * t), H * lerp(0.07, 0.025, t)] as const; }), 0, h * 1.2);
}
/** sun disc between two cobras with wide wings, faces +z */
function wingedSun(k: Kit, seed: number, L: number, H: number, h: number): void {
  const g = lime(k, seed), au = k.g('gold');
  for (const s of [-1, 1]) wing(g, s, L, H, h, Math.max(8, Math.round((L / H) * 5)));
  au.push(0, 0, 0, Math.PI / 2).tint(1).begin(50).lathe([[H * 0.36, 0], [H * 0.36, h * 1.2], [H * 0.31, h * 1.9], [H * 0.28, h * 1.5], [0, h * 2.6]], 26).pop();
  for (const s of [-1, 1]) { au.tint(0.95); stroke(au, [[s * H * 0.3, -H * 0.2, H * 0.05], [s * H * 0.46, -H * 0.34, H * 0.05], [s * H * 0.52, -H * 0.1, H * 0.1], [s * H * 0.5, H * 0.1, H * 0.1], [s * H * 0.56, H * 0.24, H * 0.055], [s * H * 0.68, H * 0.22, H * 0.02]], h * 0.3, h * 1.9); }
  g.tint(1);
}

export type FigureKind = 'king' | 'goddess' | 'jackal' | 'falcon' | 'servant';
/** painted person in profile, 1 high without the crown, walks towards +x, faces +z; h = height of the relief */
export function figure(g: Geo, kind: FigureKind, h: number, r: () => number): void {
  const her = kind === 'goddess', beast = kind === 'jackal' || kind === 'falcon', f = lerp(0.78, 1, r()), skin: V3 = her ? OCHRE : kind === 'jackal' ? [0.36, 0.2, 0.15] : SKIN, S = (c: V3, l = 1) => dye(g, c, l * f);
  const cloth = r() < 0.5 ? CREAM : OCHRE, trim = r() < 0.5 ? BLUE : GREEN;
  S(skin, 0.86); stroke(g, [[-0.12, 0.785, 0.032], [-0.175, 0.64, 0.026], [-0.15, 0.49, 0.018], [-0.145, 0.45, 0.022]], 0, h * 0.8);
  S(trim); stroke(g, [[-0.165, 0.7, 0.036], [-0.172, 0.67, 0.034]], 0, h);
  if (her) {
    S(skin); stroke(g, [[-0.05, 0.02, 0.018], [0.03, 0.02, 0.02], [0.08, 0.014, 0.008]], 0, h); stroke(g, [[0.04, 0.02, 0.018], [0.12, 0.02, 0.02], [0.17, 0.014, 0.008]], 0, h);
    S(RED); stroke(g, [[-0.005, 0.74, 0.075], [-0.005, 0.63, 0.062], [0, 0.52, 0.09], [0.015, 0.3, 0.075], [0.035, 0.05, 0.075]], 0, h);
    S(OCHRE); for (const y of [0.1, 0.16, 0.36, 0.42]) wire(g, 0.009, h * 0.6, h * 1.25, 0.035 - y * 0.05 - 0.066, y, 0.035 - y * 0.05 + 0.07, y);
  } else {
    S(skin, 0.86); stroke(g, [[-0.05, 0.5, 0.045], [-0.085, 0.28, 0.034], [-0.115, 0.05, 0.02]], 0, h * 0.8); stroke(g, [[-0.14, 0.022, 0.02], [-0.06, 0.022, 0.018], [0.01, 0.013, 0.008]], 0, h * 0.8);
    S(skin); stroke(g, [[0.02, 0.5, 0.045], [0.06, 0.28, 0.035], [0.09, 0.05, 0.02]], 0, h); stroke(g, [[0.065, 0.022, 0.02], [0.15, 0.022, 0.018], [0.22, 0.013, 0.008]], 0, h);
    S(cloth); plate(g, [[-0.085, 0.565], [0.055, 0.565], [0.18, 0.34], [-0.13, 0.355]], 0, h * 1.25, h * 0.5);
    S(trim); for (let i = 0; i < 5; i++) wire(g, 0.004, h * 0.8, h * 1.45, -0.05 + i * 0.022, 0.54, -0.1 + i * 0.056, 0.37);
    S(RED); stroke(g, [[0.03, 0.55, 0.022], [0.05, 0.42, 0.026], [0.062, 0.34, 0.012]], h * 0.8, h * 1.5);
    S(skin); plate(g, [[-0.062, 0.56], [0.048, 0.56], [0.062, 0.65], [0.13, 0.775], [0.12, 0.815], [-0.125, 0.815], [-0.14, 0.775], [-0.07, 0.65]], 0, h * 1.1, h * 0.5);
    S(OCHRE); stroke(g, [[-0.072, 0.565, 0.018], [0.052, 0.565, 0.018]], 0, h * 1.4);
  }
  // broad collar in three rows
  for (let q = 0; q < 3; q++) { S([BLUE, OCHRE, RED][q]); stroke(g, arcOf(0.005, 0.845, 0.058 + q * 0.025, 0.052 + q * 0.024, Math.PI * 1.04, Math.PI * 1.96, 8).map(([x, y]) => [x, y, 0.0125] as const), h * 0.7, h * 1.4); }
  // the arm in front holds a staff, a flower or an offering
  S(skin); stroke(g, [[0.115, 0.785, 0.032], [0.18, 0.66, 0.026], [0.275, 0.72, 0.019], [0.3, 0.735, 0.024]], 0, h * 1.2);
  S(trim); stroke(g, [[0.225, 0.688, 0.028], [0.25, 0.705, 0.026]], 0, h * 1.35);
  if (beast || kind === 'king') { S(OCHRE); wire(g, 0.009, 0, h * 1.05, 0.305, 0.02, 0.305, 1.02); stroke(g, [[0.27, 0.98, 0.012], [0.305, 1.04, 0.022], [0.36, 1.03, 0.008]], 0, h * 1.1); }
  else { S(GREEN); stroke(g, [[0.3, 0.66, 0.006], [0.32, 0.78, 0.006], [0.36, 0.86, 0.006]], 0, h * 0.8); S(BLUE); plate(g, [[0.36, 0.85], [0.42, 0.9], [0.39, 0.93], [0.37, 0.96], [0.34, 0.94], [0.3, 0.92]], 0, h); }
  if (r() < 0.7) { S(BLUE); g.push(-0.148, 0.39, 0, 0, 0, 0, 0.05).begin(35); sign(g, 'ankh', h * 14); g.pop(); }
  // head
  S(skin); stroke(g, [[0, 0.82, 0.03], [0.005, 0.89, 0.028]], 0, h);
  if (kind === 'jackal') { S([0.2, 0.17, 0.17]); stroke(g, [[-0.03, 0.91, 0.045], [0.05, 0.92, 0.04], [0.13, 0.885, 0.018], [0.16, 0.88, 0.01]], 0, h * 1.3); stroke(g, [[-0.03, 0.94, 0.022], [-0.035, 1.02, 0.017], [-0.02, 1.08, 0.003]], 0, h); }
  else if (kind === 'falcon') { S(OCHRE); plate(g, [[-0.05, 0.87], [-0.055, 0.95], [-0.01, 0.985], [0.04, 0.965], [0.075, 0.925], [0.07, 0.89], [0.045, 0.905], [0.03, 0.86]], 0, h * 1.3); }
  else { S(skin); plate(g, [[-0.05, 0.87], [-0.055, 0.95], [0, 0.985], [0.045, 0.965], [0.052, 0.932], [0.068, 0.915], [0.054, 0.9], [0.056, 0.884], [0.036, 0.864], [0, 0.858]], 0, h * 1.25); }
  S(beast ? BLUE : DARK, beast ? 0.7 : 1); stroke(g, [[0.018, 0.985, 0.014], [-0.03, 0.985, 0.026], [-0.062, 0.93, 0.03], [-0.062, 0.86, 0.034], [-0.03, 0.79, 0.036]], h * 0.3, h * 1.5);
  S(CREAM); stroke(g, [[0.012, 0.93, 0.004], [0.028, 0.934, 0.01], [0.046, 0.93, 0.003]], h, h * 1.6); S(DARK); disc(g, 0.03, 0.933, 0.007, h, h * 1.8, 6);
  // crown
  if (kind === 'king') { S(CREAM); plate(g, [[-0.055, 0.97], [0.045, 0.975], [0.035, 1.06], [0.005, 1.15], [-0.025, 1.15], [-0.055, 1.05]], 0, h * 1.4); S(RED); stroke(g, [[0.045, 0.985, 0.014], [-0.04, 0.985, 0.017], [-0.085, 1.09, 0.012], [-0.095, 1.17, 0.006]], 0, h * 1.6); }
  else if (her) { S(OCHRE); stroke(g, [[-0.01, 1.0, 0.012], [-0.06, 1.05, 0.013], [-0.065, 1.14, 0.004]], 0, h * 1.2); stroke(g, [[-0.01, 1.0, 0.012], [0.04, 1.05, 0.013], [0.045, 1.14, 0.004]], 0, h * 1.2); S(RED); disc(g, -0.01, 1.07, 0.04, 0, h * 1.5, 14); }
  else if (beast) { S(RED); disc(g, -0.01, 1.06 + (kind === 'jackal' ? 0.05 : 0), 0.05, 0, h * 1.4, 16); }
  g.tint(1);
}
const KINDS: FigureKind[] = ['king', 'goddess', 'falcon', 'servant', 'jackal', 'goddess', 'king'];

// ───────────── bodies, unit size ─────────────

/** recumbent lion, length 1 along z, forepaws at z = -.5, back cut level at y = .38 */
const lion = (): Clay => ({
  lo: [-0.2, 0.03, -0.53], hi: [0.2, 0.58, 0.53], cell: 0.0204,
  f: (x, y, z) => {
    const a = Math.abs(x);
    let d = brick(x * (1 + 0.16 * smooth(0.33, 0.2, y) * smooth(-0.05, 0.08, z) * smooth(0.26, 0.12, z)), y, z, 0, 0.2, 0.13, 0.13, 0.2, 0.3, 0.045);
    d = smin(d, ball(a, y, z, 0.09, 0.21, -0.13, 0.08, 0.16, 0.115), 0.018); // shoulders
    d = smin(d, ball(x, y, z, 0, 0.27, -0.2, 0.12, 0.17, 0.1), 0.07); // chest
    d = smin(d, bone(x, y, z, [0, 0.34, -0.17], [0, 0.5, -0.2], 0.088, 0.045), 0.04);
    d = smin(d, ball(a, y, z, 0.105, 0.2, 0.31, 0.074, 0.165, 0.145), 0.012); // haunch
    d = smin(d, smin(bone(a, y, z, [0.14, 0.082, 0.36], [0.142, 0.07, 0.02], 0.036, 0.026), ball(a, y, z, 0.144, 0.068, -0.015, 0.034, 0.034, 0.05), 0.02), 0.014); // hind foot along the belly
    const arm = brick(a, y, z, 0.106, 0.105, -0.3, 0.045, 0.055, 0.2, 0.04);
    let paw = brick(a, y, z, 0.106, 0.085, -0.44, 0.05, 0.045, 0.058, 0.035);
    paw = smax(paw, -(Math.hypot(Math.abs(a - 0.106) - 0.0175, z + 0.505) - 0.013), 0.012); // toes
    d = smin(d, smin(arm, paw, 0.03), 0.03);
    // ribs and the fold of the flank
    d += 0.004 * Math.cos(z * 95 + y * 20) * smooth(0.02, 0.05, z) * smooth(0.2, 0.14, z) * smooth(0.12, 0.2, y) * smooth(0.36, 0.3, y);
    // the muscles of haunch and shoulder are drawn with a groove
    const rim = (q: number) => 0.008 * Math.exp(-((q / 0.011) ** 2));
    if (a > 0.08 && y > 0.09 && y < 0.36) d += rim(ball(0, y, z, 0, 0.2, 0.31, 1, 0.15, 0.135)) * smooth(0.36, 0.3, y) + rim(ball(0, y, z, 0, 0.2, -0.12, 1, 0.15, 0.095)) * smooth(0.36, 0.3, y) * smooth(-0.13, -0.08, z);
    // tail laid round the right haunch
    d = smin(d, bone(x, y, z, [0.03, 0.085, 0.475], [0.125, 0.08, 0.465], 0.02, 0.02), 0.012);
    d = smin(d, bone(x, y, z, [0.125, 0.08, 0.465], [0.158, 0.14, 0.32], 0.02, 0.017), 0.012);
    d = smin(d, bone(x, y, z, [0.158, 0.14, 0.32], [0.154, 0.23, 0.22], 0.017, 0.024), 0.012);
    return smax(d, z > -0.13 ? y - 0.38 : y - 0.38 - (-0.13 - z) * 4, 0.012);
  },
});
/** seated king without head, 1 high to the crown of the head */
const seated = (): Clay => ({
  lo: [-0.24, 0.03, -0.32], hi: [0.24, 0.9, 0.22], cell: 0.0166,
  f: (x, y, z) => {
    const a = Math.abs(x);
    let d = smin(ball(x, y, z, 0, 0.675, 0.075, 0.125, 0.115, 0.078), ball(x, y, z, 0, 0.52, 0.07, 0.092, 0.14, 0.072), 0.05);
    d = smin(d, bone(a, y, z, [0, 0.765, 0.075], [0.14, 0.738, 0.075], 0.052, 0.046), 0.045);
    d = smin(d, ball(a, y, z, 0.058, 0.695, 0.012, 0.062, 0.042, 0.03), 0.025); // breast
    d = smin(d, bone(x, y, z, [0, 0.76, 0.07], [0, 0.9, 0.04], 0.056, 0.05), 0.03);
    d = smax(d, -bone(x, y, z, [0, 0.64, -0.02], [0, 0.5, -0.012], 0.007, 0.007), 0.015);
    const arm = smin(smin(ball(a, y, z, 0.168, 0.715, 0.075, 0.046, 0.055, 0.05), bone(a, y, z, [0.172, 0.7, 0.075], [0.182, 0.545, 0.06], 0.04, 0.033), 0.02), bone(a, y, z, [0.182, 0.545, 0.06], [0.112, 0.432, -0.115], 0.036, 0.024), 0.02);
    let hand = brick(a, y, z, 0.1, 0.428, -0.165, 0.032, 0.013, 0.05, 0.012);
    hand = smax(hand, -(Math.hypot(((a - 0.1 + 0.032) % 0.016) - 0.008 + (z > -0.17 ? 9 : 0), (y - 0.444) * 1) - 0.004), 0.004);
    d = smin(d, smin(arm, hand, 0.014), 0.014);
    // hips, thighs under a pleated kilt, knees, shins, feet
    let k = smin(brick(x, y, z, 0, 0.395, 0.06, 0.15, 0.07, 0.13, 0.06), bone(a, y, z, [0.077, 0.372, 0.06], [0.08, 0.368, -0.16], 0.066, 0.054), 0.03);
    k = smin(k, brick(x, y, z, 0, 0.355, -0.12, 0.06, 0.05, 0.075, 0.02), 0.02) + 0.0022 * Math.cos(z * 230 + a * 60) * smooth(-0.19, -0.16, z);
    d = smin(d, k, 0.012);
    d = smin(d, ball(a, y, z, 0.082, 0.368, -0.192, 0.047, 0.05, 0.036), 0.014);
    d = smin(d, bone(a, y, z, [0.082, 0.345, -0.18], [0.082, 0.1, -0.165], 0.044, 0.03), 0.02);
    d = smin(d, ball(a, y, z, 0.082, 0.255, -0.15, 0.042, 0.08, 0.04), 0.03); // calf
    d = smin(d, brick(a, y, z, 0.082, 0.072, -0.205, 0.036, 0.024, 0.085, 0.022), 0.03);
    return d;
  },
});
/** striding guard without head, 1 high to the tips of the ears */
const guard = (): Clay => ({
  lo: [-0.17, 0.03, -0.16], hi: [0.17, 0.84, 0.15], cell: 0.0098,
  f: (x, y, z) => {
    const a = Math.abs(x);
    let d = smin(ball(x, y, z, 0, 0.668, 0, 0.088, 0.09, 0.056), ball(x, y, z, 0, 0.55, 0.004, 0.06, 0.09, 0.046), 0.035);
    d = smin(d, bone(a, y, z, [0, 0.738, 0.004], [0.098, 0.722, 0.004], 0.036, 0.032), 0.03);
    d = smin(d, ball(a, y, z, 0.04, 0.688, -0.036, 0.044, 0.03, 0.022), 0.02);
    d = smin(d, bone(x, y, z, [0, 0.74, 0], [0, 0.84, -0.005], 0.04, 0.036), 0.02);
    d = smax(d, -bone(x, y, z, [0, 0.645, -0.062], [0, 0.55, -0.052], 0.006, 0.005), 0.012);
    d += 0.0022 * Math.cos(y * 165) * smooth(0.62, 0.6, y) * smooth(0.52, 0.54, y) * smooth(-0.02, -0.035, z) * smooth(0.045, 0.03, a);
    // the left arm (-x) holds the staff in front, the right one hangs
    const up = ball(a, y, z, 0.112, 0.712, 0.004, 0.032, 0.038, 0.034);
    const arm = x < 0 ? smin(bone(x, y, z, [-0.114, 0.705, 0.004], [-0.126, 0.57, 0.012], 0.028, 0.022), bone(x, y, z, [-0.126, 0.57, 0.012], [-0.118, 0.535, -0.09], 0.024, 0.017), 0.015) : smin(bone(x, y, z, [0.114, 0.705, 0.004], [0.128, 0.565, 0.012], 0.028, 0.022), bone(x, y, z, [0.128, 0.565, 0.012], [0.124, 0.435, -0.012], 0.024, 0.016), 0.015);
    const fist = x < 0 ? brick(x, y, z, -0.118, 0.535, -0.112, 0.018, 0.024, 0.02, 0.012) : brick(x, y, z, 0.124, 0.405, -0.016, 0.015, 0.027, 0.02, 0.012);
    d = smin(d, smin(smin(up, arm, 0.015), fist, 0.012), 0.012);
    const leg = (s: number, zk: number, zf: number): number => {
      const X = x * s;
      let e = smin(bone(X, y, z, [0.043, 0.42, zk * 0.3], [0.045, 0.235, zk], 0.043, 0.029), bone(X, y, z, [0.045, 0.235, zk], [0.045, 0.075, zf], 0.03, 0.02), 0.02);
      e = smin(e, ball(X, y, z, 0.046, 0.18, lerp(zk, zf, 0.35) + 0.012, 0.028, 0.055, 0.03), 0.02);
      return smin(e, brick(X, y, z, 0.045, 0.062, zf - 0.03, 0.022, 0.015, 0.055, 0.013), 0.018);
    };
    return smin(d, Math.min(leg(-1, -0.05, -0.065), leg(1, 0.035, 0.09)), 0.02);
  },
});

type Opener = PropPart & { setOpen(t: number): void };
type Setter = PropPart & { setT(t: number): void };

/** Things of zones 7 and 8. Statues and doors look towards -z. Dimensions are a contract with the level code, see docs/CONTRACTS.md. */
/** where the two strands of the rope run past a ferry, from the middle of its deck */
export const FERRY_ROPE = { x: 0.45, y: -0.32 };
export class EgyptProps {
  private readonly lapis: Material;
  constructor(private readonly scene: Scene, private readonly mats: MaterialLibrary) { this.lapis = mats.crystal(new Color3(0.012, 0.07, 0.42), 0.12); }

  private part(name: string, fill: (k: Kit) => void, parent: TransformNode | null = null): PropPart {
    const root = new TransformNode(name, this.scene), k = new Kit(this.scene, this.mats);
    root.parent = parent;
    fill(k);
    return { root, meshes: k.flush(name, root) };
  }

  /** four battered faces with inscriptions between plain arrises; w0, w1 = widths below and above */
  private shaft(k: Kit, w0: number, w1: number, H: number, seed: number, worn = 0): void {
    const g = lime(k, seed), t = dye(k.g('glyphs').offset(0, 0), LIME), wid = (y: number) => lerp(w0, w1, y / H) / 2, edge = 0.09, nv = Math.max(4, Math.round(H / 0.7));
    const wob = (x: number, y: number, z: number) => worn * noise3(x * 1.3, y * 0.9, z * 1.3, seed % 71);
    for (let f = 0; f < 4; f++) {
      for (const e of [g, t]) e.push(0, 0, 0, 0, (f * Math.PI) / 2);
      text(t, w0 * 0.82, H, seed + f, 3, 0.8, (a, b, o) => { const y = b * H, q = wid(y), x = (a * 2 - 1) * q * (1 - edge * 2); o[0] = x; o[1] = y; o[2] = -q + 0.02 * q - wob(x, y, f); }, true);
      // arris: flat strip, step down to the inscription, rounded and chipped corner
      for (const s of [-1, 1]) g.begin(35).grid(3, nv, (i, j, o) => {
        const y = (j / nv) * H, q = wid(y), chip = j && j < nv && hash3(j, f + (s > 0 ? 1 : 0), seed) > 0.72 ? 0.07 + 0.12 * hash3(j, seed, 7) * (hash3(j, seed, f) > 0.5 ? 1 : 0.4) : 0.025, l = i === 0 ? 0.62 : i === 3 ? 1.08 : 1;
        dye(g, LIME, l * lerp(0.72, 1, smooth(0, H * 0.12, y)));
        const x = [1 - edge * 2.2, 1 - edge * 2, 1 - chip, 1 - chip * 0.5][i] * q * s;
        o[0] = x; o[1] = y; o[2] = [-q + 0.05 * q, -q, -q, -q + chip * 0.5 * q][i] - (i ? wob(x, y, f) * 0.6 : 0);
      }, s > 0);
      for (const e of [g, t]) e.pop();
    }
    dye(g, LIME); t.tint(1);
  }
  private tip(g: Geo, w: number, H: number): void {
    for (let f = 0; f < 4; f++) g.push(0, 0, 0, 0, (f * Math.PI) / 2).begin(20).grid(4, 4, (i, j, o) => { const t = j / 4, q = (w / 2) * (1 - t), dent = j && j < 4 && i && i < 4 ? 0.012 * w * noise3(i * 1.7, j * 1.3, f, 3) : 0; o[0] = (i / 2 - 1) * q; o[1] = t * H; o[2] = -q - dent; }, true).pop();
  }
  obelisk(o: { height: number; seed: number }): PropPart {
    const H = o.height, W = H * 0.11;
    return this.part('obelisk', (k) => {
      const g = lime(k, o.seed), r = rng(o.seed), au = k.g('gold');
      g.push(0, H * 0.016, 0); stone(g, W, H * 0.032, W, r, { cap: 200, chip: 1 }); g.pop();
      g.push(0, H * 0.043, 0); stone(g, W * 0.92, H * 0.024, W * 0.92, r, { cap: 160 }); g.pop();
      for (const e of [k.g('glyphs'), g]) e.push(0, H * 0.054, 0);
      this.shaft(k, W * 0.82, W * 0.58, H * 0.846, o.seed, 0.02);
      for (const e of [k.g('glyphs'), g]) e.pop();
      au.tint(1).push(0, H * 0.898, 0).begin(30).box(W * 0.62, H * 0.008, W * 0.62, { bevel: H * 0.002, ao: 0 }).pop().push(0, H * 0.902, 0); this.tip(au, W * 0.6, H * 0.098); au.pop();
    });
  }
  /** overturned obelisk along z, tip towards -z, broken in two; flat walkable upper side at y = .085 length, .085 length wide at the foot and .06 at the tip */
  fallenObelisk(o: { length: number; seed: number }): PropPart {
    const L = o.length, W = L * 0.085;
    return this.part('fallenObelisk', (k) => {
      const g = lime(k, o.seed), t = k.g('glyphs'), au = k.g('gold'), r = rng(o.seed), cut = 0.42;
      const wid = (z: number) => lerp(W * 0.7, W, z / L + 0.5) / 2;
      // two pieces with a crooked gap; the upper side stays level
      for (const [a, b] of [[-0.39, cut - 0.508], [cut - 0.492, 0.5]] as const) {
        const z0 = a * L, z1 = b * L, n = Math.max(4, Math.round((z1 - z0) / 0.7)), yaw = a < -0.2 ? 0.012 : -0.008;
        const place = (u: number, v: number, z: number, o2: Float64Array): void => {
          const q = wid(z), end = Math.min(1, Math.min(Math.abs(z - z0), Math.abs(z - z1)) / 0.3), jag = (1 - end) * 0.16 * noise3(u * 2.3, v * 2.3, a * 9, o.seed % 50);
          o2[0] = u * q + yaw * z; o2[1] = W / 2 + v * (W / 2); o2[2] = z + jag * (a < -0.2 ? (z > (z0 + z1) / 2 ? 1 : 0) : z < (z0 + z1) / 2 ? 1 : 0);
        };
        for (let f = 0; f < 4; f++) {
          const turn = (u: number, z: number, out: number, o2: Float64Array): void => { if (f === 0) place(u, out, z, o2); else if (f === 1) place(out, -u, z, o2); else if (f === 2) place(-u, -out, z, o2); else place(-out, u, z, o2); };
          if (f !== 2) { dye(t, LIME); text(t, W * 0.68, z1 - z0, o.seed + f, 3, 0.8, (u, v, p) => turn((u * 2 - 1) * 0.82, lerp(z1, z0, v), f ? 0.975 : 0.99, p)); }
          for (const s of [-1, 1]) g.begin(35).grid(3, n, (i, j, p) => { const z = lerp(z0, z1, j / n), chip = hash3(j, f * 2 + s, o.seed) > 0.75 ? 0.12 : 0.03; dye(g, LIME, (i ? 1 : 0.62) * (f === 0 ? 1 : lerp(0.6, 0.95, hash3(j, f, 2)))); turn(s * [0.8, 0.82, 1 - chip, 1 - chip * 0.5][i], z, [0.96, 1, 1, 1 - chip * 0.5][i], p); }, s > 0);
        }
        for (const [z, back] of [[z0, true], [z1, false]] as const) g.begin(25).grid(4, 4, (i, j, p) => { place(i / 2 - 1, j / 2 - 1, z, p); const m = i > 0 && i < 4 && j > 0 && j < 4 ? 0.1 * noise3(i * 1.9, j * 1.7, z, 5) * (Math.abs(z) < L * 0.2 ? 1 : 0.2) : 0; p[2] += m; dye(g, LIME, 0.62 + 0.25 * hash3(i, j, 3)); }, back);
      }
      au.push(0.012 * -0.39 * L, W / 2, -0.392 * L, -Math.PI / 2).tint(0.92); this.tip(au, W * 0.74, L * 0.1); au.pop();
      dye(g, LIME); for (let i = 0; i < 9; i++) { const s = lerp(0.12, 0.4, r()) * W, sd = r() < 0.5 ? -1 : 1; g.push(sd * W * lerp(0.6, 1, r()), s * 0.3, (cut - 0.5) * L + (r() - 0.5) * W * 2.2, r() * 0.5, r() * 3, r() * 0.5); stone(g, s, s * 0.7, s * 0.8, r, { chip: 1.4 }); g.pop(); }
    });
  }
  sphinx(o: { length: number; seed: number }): PropPart {
    const L = o.length;
    return this.part('sphinx', (k) => {
      const g = fine(lime(k, o.seed)), r = rng(o.seed), warm = lerp(0.9, 1.02, r()), tan: V3 = [LIME[0] * warm, LIME[1] * warm * 0.97, LIME[2] * warm * 0.93];
      const n = 3;
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const w = L * 0.18, d = L / n; g.push((s * w) / 2, L * 0.0225, -L / 2 + (i + 0.5) * d); stone(g, w - 0.01, L * 0.045, d - 0.01, r, { chip: 0.9, cap: 54 }); g.pop(); }
      // bands of soft stone eaten out by the wind
      const band = (y: number) => 0.17 * Math.sin(y * 62) + 0.12 * Math.sin(y * 143 + 1);
      g.push(0, 0, 0, 0, 0, 0, L); dye(g, tan);
      pour(g, 'lion', lion, { rough: 0.0042, wave: 0.055, seed: o.seed % 31, ao: 0.62, paint: (_x, y, _z, c) => { const l = 1 - Math.max(0, band(y)) * (y < 0.36 ? 1 : 0.3); c[0] *= l; c[1] *= l * 0.99; c[2] *= l * 0.97; } });
      const R = 0.078;
      g.push(0, 0.522, -0.225, 0, 0, 0, R);
      dye(g, tan, 1.04); kingFace(g, 56, 26, [[0.42, 0.36, 0.32], [0.95, 0.88, 0.76], [0.4, 0.34, 0.3], [0.82, 0.55, 0.42]]);
      dye(g, tan); nemes(g, g, g, { seg: 22, rows: 11, lap: 5, to: -2.0, z: -0.78, beard: r() < 0.6 });
      g.pop().pop();
      dye(g, LIME);
    });
  }
  lotusColumn(o: { height: number; radius: number; seed: number; broken?: boolean }): PropPart {
    const { height: H, radius: R, seed } = o;
    return this.part('lotusColumn', (k) => {
      const g = lime(k, seed), t = k.g('glyphs'), r = rng(seed), ab = 0.42 * R, hc = Math.min(1.75 * R, H * 0.24), y0 = 0.3 * R, y1 = o.broken ? H : H - ab - hc, N = 8, seg = N * 4;
      dye(g, LIME, 0.95).begin(50).lathe([[1.24 * R, 0], [1.3 * R, 0.06 * R], [1.3 * R, 0.2 * R], [1.2 * R, y0], [0.8 * R, y0]], 24);
      const full = o.broken ? H * 1.6 : y1, rad = (y: number) => R * lerp(0.8, 1, smooth(y0, y0 + 0.9 * R, y)) * lerp(1, 0.82, smooth(y0 + R, full, y)), lobes = (a: number) => 0.9 + 0.1 * Math.sqrt(Math.abs(Math.cos((a * N) / 2)));
      const bundle = (a: number, b: number, bite = false): void => {
        const n = Math.max(2, Math.round((b - a) / (R * 0.8)));
        g.begin(40).grid(seg, n + (bite ? 2 : 0), (i, j, p) => {
          const u = i % seg, an = (u / seg) * TAU, jag = bite ? R * (0.1 + 0.9 * Math.abs(noise3(Math.sin(an) * 1.6, seed % 40, Math.cos(an) * 1.6))) : 0, yy = j > n ? H : j === n && bite ? Math.max(b - jag, a + 0.1) : lerp(a, b, j / n);
          const q = rad(yy) * lobes(an) * (j > n ? (j === n + 1 ? 0.93 - 0.1 * Math.min(1, jag / R) : 0) : 1) * (1 + 0.012 * noise3(Math.sin(an) * 3, yy * 2, Math.cos(an) * 3, seed % 37));
          const l = lerp(0.62, 1.04, (lobes(an) - 0.9) * 10) * lerp(0.7, 1, smooth(y0, y0 + R, yy)), stem = !bite || j < n ? Math.abs(Math.round((an / TAU) * N) % 2) : 2;
          dye(g, stem === 0 ? [0.9, 0.8, 0.56] : stem === 1 ? [0.7, 0.78, 0.6] : LIME, l); p[0] = Math.sin(an) * q; p[1] = yy; p[2] = Math.cos(an) * q;
        });
      };
      const rings = (y: number, n: number, h: number): void => { for (let i = 0; i < n; i++) { const q = rad(y) * 1.01; dye(g, [BLUE, OCHRE, RED, OCHRE, GREEN][i % 5], 0.95).begin(50).lathe([[q, y + i * h], [q + h * 0.42, y + (i + 0.48) * h], [q, y + (i + 0.96) * h]], 20); } };
      const h = y1 - y0, a = y0 + h * 0.3, b = y0 + h * 0.74;
      bundle(y0, a);
      // sheaths of the stems round the foot
      for (let i = 0; i < N * 2; i++) { const an = ((i + 0.5) / N) * Math.PI, big = i % 2; g.begin(40).grid(2, 3, (u, j, p) => { const v = j / 3, y = y0 + v * R * (big ? 1.5 : 1.05), w = 0.2 * (1 - v * v), A = an + (u - 1) * w, q = rad(y) * lobes(A) * 1.0 + R * (u === 1 ? 0.035 : 0.012); dye(g, big ? [0.36, 0.55, 0.42] : OCHRE, lerp(0.75, 1, v) * (u === 1 ? 1.05 : 0.8)); p[0] = Math.sin(A) * q; p[1] = y; p[2] = Math.cos(A) * q; }); }
      const drum = (a0: number, b0: number): void => { t.tint(0.98, 0.95, 0.9); text(t, TAU * R * 0.95, b0 - a0, seed, 28, 1.4, (u, v, p) => { const y = lerp(a0, b0, v), q = rad(y) * 1.0, A = u * TAU; p[0] = Math.sin(A) * q; p[1] = y; p[2] = Math.cos(A) * q; }); };
      rings(a - 0.05 * R, 3, 0.09 * R);
      if (o.broken && b > H - 0.8 * R) { bundle(a + 0.1 * R, H, true); return; }
      drum(a + 0.2 * R, b); rings(b, 3, 0.09 * R);
      if (o.broken) { bundle(b + 0.2 * R, H, true); return; }
      bundle(b + 0.2 * R, y1); rings(y1 - 0.5 * R, 5, 0.1 * R);
      // open bell of the papyrus, painted sepals
      const top = R * 1.27, bell = (v: number) => lerp(rad(y1), top, 0.16 * smooth(0, 0.18, v) + 0.84 * Math.pow(v, 2.6));
      dye(g, CREAM, 0.95).begin(50).lathe([0, 0.15, 0.45, 0.7, 0.88, 1].map((v) => [bell(v), y1 + v * hc] as const), 28);
      dye(g, LIME, 0.6).begin(40).lathe([[top, y1 + hc], [top * 0.97, y1 + hc + 0.03 * R], [0.6 * R, y1 + hc + 0.02 * R]], 28);
      for (let i = 0; i < 32; i++) {
        const an = (i / 32) * TAU, rows = i % 2 ? 3 : 4, kind = i % 4 === 0 ? 0 : i % 2 === 0 ? 1 : 2, len = [0.93, 0.8, 0.62][kind], wide = [0.17, 0.12, 0.075][kind], c = [BLUE, RED, GREEN][kind];
        g.begin(40).grid(2, rows, (u, j, p) => { const v = (j / rows) * len, A = an + (u - 1) * wide * Math.sqrt(Math.max(0, 1 - Math.pow(j / rows, 3))), q = bell(v) + R * (0.012 + (u === 1 ? 0.02 : 0)) + (2 - kind) * 0.006 * R; dye(g, c, lerp(0.7, 1.05, v) * (u === 1 ? 1.1 : 0.85) * lerp(0.8, 1, hash3(i, seed, 1))); p[0] = Math.sin(A) * q; p[1] = y1 + v * hc; p[2] = Math.cos(A) * q; });
      }
      g.push(0, H - ab / 2, 0); stone(g, 2.6 * R, ab, 2.6 * R, r, { cap: 54, chip: 0.6, ao: 0.1 }); g.pop();
      dye(g, OCHRE, 0.9); for (let f = 0; f < 4; f++) { g.push(0, H - ab * 0.5, 0, 0, (f * Math.PI) / 2).push(0, 0, 1.296 * R).begin(30); stroke(g, [[-1.1 * R, 0, ab * 0.24], [1.1 * R, 0, ab * 0.24]], 0, 0.012); dye(g, BLUE); for (let i = -1; i < 2; i++) disc(g, i * 0.66 * R, 0, ab * 0.16, 0.008, 0.022, 6); dye(g, OCHRE, 0.9); g.pop().pop(); }
    });
  }

  /** battered, slightly uneven block of a tower; at half height y the outline shrinks */
  private battered(k: Kit, seed: number, X0: number, X1: number, D: number, H: number, bx: number, bz: number): void {
    const g = dye(k.g('templeStone').offset(hash3(seed, 1, 1), 0), LIME), s = Math.sign(X0 + X1), xo = Math.abs(X0) > Math.abs(X1) ? X0 : X1, xi = xo === X0 ? X1 : X0;
    const dent = (a: number, y: number, f: number) => 0.045 * noise3(a * 0.5, y * 0.5, f * 3, seed % 60) * smooth(0, 0.8, y);
    const lum = (a: number, y: number) => lerp(0.68, 1, smooth(0, 1.6, y)) * (1 + 0.14 * noise3(a * 0.22, y * 0.3, 3, seed % 60)) * (1 - 0.16 * smooth(0.25, 0.6, noise3(a * 0.9, y * 0.07, 8, seed % 60)));
    const nv = Math.max(3, Math.round(H / 1.8));
    const wall = (n: number, f: number, at: (u: number, t: number, out: number, p: Float64Array) => void, flip: boolean) => g.begin(30).grid(n, nv, (i, j, p) => { const t = j / nv, u = i / n; at(u, t, i && i < n ? dent(u * 9 + f, t * H, f) : 0, p); const l = lum(u * n * 1.6 + f * 7, t * H); dye(g, LIME, l); }, flip);
    const nx = Math.max(2, Math.round(Math.abs(xo - xi) / 1.8)), nz = Math.max(2, Math.round(D / 1.8)), hz = (t: number) => D / 2 - bz * t, out = (t: number) => xo - s * bx * t;
    for (const q of [-1, 1]) wall(nx, q, (u, t, o, p) => { p[0] = lerp(xi, out(t), u); p[1] = t * H; p[2] = q * (hz(t) + o); }, q < 0 === s > 0);
    wall(nz, 2, (u, t, o, p) => { p[0] = out(t) + s * o; p[1] = t * H; p[2] = lerp(-hz(t), hz(t), u); }, s > 0);
    wall(nz, 5, (u, t, _o, p) => { p[0] = xi; p[1] = t * H; p[2] = lerp(-hz(t), hz(t), u); }, s < 0);
    const c = lime(k, seed + 1), R = clamp(H * 0.012, 0.07, 0.2); c.begin(60);
    for (const q of [-1, 1]) c.tube([[out(0), 0, q * hz(0)], [out(0.5), H / 2, q * hz(0.5)], [out(1), H, q * hz(1)]].map(([x, y, z]) => [x - s * R * 0.4, y, z - q * R * 0.4] as V3), R, 7);
  }
  pylon(o: { width: number; height: number; depth: number; gate: { width: number; height: number }; seed: number }): PropPart {
    const { width: W, height: H, depth: D, gate: q, seed } = o, r = rng(seed);
    return this.part('pylon', (k) => {
      const hc = clamp(H * 0.075, 0.45, 1.3), h = H - hc, bx = Math.min(0.055 * H, 0.12 * W), bz = Math.min(0.06 * H, 0.14 * D), g = lime(k, seed), t = k.g('glyphs'), fl = hc * 0.45;
      const hz = (y: number) => D / 2 - bz * (y / h), tilt = Math.atan(bz / h);
      for (const s of [-1, 1]) {
        const x0 = (s * q.width) / 2, x1 = (s * W) / 2, top = x1 - s * bx, mid = (x0 + top) / 2, half = Math.abs(top - x0) / 2;
        this.battered(k, seed + s + 2, x0, x1, D, h, bx, bz);
        g.push(mid, 0, 0); cavetto(k, half, hz(h), h, hc, seed + s, fl); g.pop();
        // flag masts in their grooves, giant figures between them, inscription above the plinth
        const tw = Math.abs(x1 - x0) - bx, jamb = Math.min(1.1, tw * 0.22), free = tw - jamb;
        for (const f of [-1, 1]) {
          for (const e of [g, t]) e.push(x0 + s * jamb, 0, 0, 0, f < 0 ? Math.PI : 0).push(0, 0, D / 2, -tilt);
          const dir = f < 0 ? -s : s, X = (a: number) => dir * a * free; // from the gate outwards
          const slot = clamp(free * 0.075, 0.16, 0.42), masts = [0.24, 0.8];
          for (const m of masts) {
            dye(g, LIME, 0.36); stroke(g, [[X(m), 0.05, slot * 1.15], [X(m), h * 0.8, slot * 1.15]], 0.006, 0.03);
            for (const e of [-1, 1]) { dye(g, LIME, 0.96); stroke(g, [[X(m) + e * slot * 1.35, 0, slot * 0.3], [X(m) + e * slot * 1.35, h * 0.82, slot * 0.3]], 0, 0.1); }
            const w = k.g('wood').push(x0 + s * jamb, 0, 0, 0, f < 0 ? Math.PI : 0).push(0, 0, D / 2, -tilt), len = H * 1.14;
            w.tint(0.95, 0.82, 0.68).push(X(m), 0, slot * 0.5); pole(w, [[slot * 0.62, 0], [slot * 0.55, h * 0.5], [slot * 0.3, len], [0, len + slot]], 9); w.pop();
            const au = k.g('gold').push(x0 + s * jamb, 0, 0, 0, f < 0 ? Math.PI : 0).push(X(m), len, D / 2 - Math.tan(tilt) * len + slot * 0.5); au.tint(1).begin(40).lathe([[slot * 0.34, 0], [slot * 0.5, slot * 0.4], [0, slot * 3]], 9).pop().pop();
            for (const y of [0.42, 0.74]) { dye(g, OCHRE, 0.8); g.push(X(m), h * y, slot * 0.42).begin(30).lathe([[slot * 0.55, -slot * 0.25], [slot * 0.95, -slot * 0.25], [slot * 0.95, slot * 0.25], [slot * 0.55, slot * 0.25]], 8).pop(); }
            // pennant, long torn cloth in the wind
            const c = r() < 0.5 ? RED : BLUE; for (const back of [false, true]) g.begin(60).grid(7, 2, (i, j, p) => { const a = i / 7, L = H * 0.2; dye(g, c, 1.1 * lerp(0.7, 1.1, hash3(i, j, 3))); p[0] = X(m) + dir * (slot * 0.3 + a * L * 0.8); p[1] = len - slot - j * H * 0.028 * (1 - a * 0.55) - a * a * L * 0.35 + 0.1 * Math.sin(a * 9); p[2] = slot * 0.5 + 0.22 * Math.sin(a * 7 + m * 5) * a + (back ? -0.012 : 0); }, back);
            w.pop().pop();
          }
          const fh = Math.min(h * 0.56, free * 0.92), y0 = h * 0.14, cx = X(0.52);
          g.push(cx - 0.02 * fh * dir, y0, 0.005, 0, 0, 0, -dir * fh, fh, 1); figure(g, s < 0 ? 'king' : r() < 0.5 ? 'falcon' : 'goddess', clamp(fh * 0.011, 0.03, 0.09), r); g.pop();
          for (const [a, b] of [[0.035, 0.115], [0.75, 0.87]] as const) {
            const n = Math.max(2, Math.round((free * 0.94) / 1.6)), ww = (free * 0.94) / n;
            for (let i = 0; i < n; i++) if (r() > 0.1) { const xc = X(0.03) + dir * (i + 0.5) * ww, hh = (b - a) * h; t.tint(lerp(0.8, 1, r())); const du = Math.floor(r() * 8) / 8, v0 = 0.75, sc = 0.25 / hh; t.begin(30).grid(1, 1, (u, v, p) => { p[0] = xc + (u - 0.5) * (ww - 0.03); p[1] = h * a + v * hh; p[2] = 0.05; p[3] = du + (u * ww * sc); p[4] = v0 + v * 0.248; }); dye(g, LIME, 0.9); g.push(xc, h * a + hh / 2, 0); stroke(g, [[-ww / 2 + 0.01, 0, hh / 2], [ww / 2 - 0.01, 0, hh / 2]], 0, 0.046); g.pop(); }
          }
          for (const e of [g, t]) e.pop().pop();
        }
      }
      // portal: jambs with inscriptions, architrave with the winged sun
      const lt = H * 0.8, lc = Math.min(hc * 0.8, (lt - q.height) * 0.4), lh = lt - lc - q.height, jw = Math.min(1.05, (W - q.width) * 0.12), zf = hz(lt) + 0.06;
      for (const s of [-1, 1]) for (const f of [-1, 1]) {
        const x = s * (q.width / 2 + jw / 2), zz = D / 2 + 0.13;
        dye(g, LIME); g.push(x, (q.height + lh) / 2, f * (zz - 0.55)); stone(g, jw, q.height + lh, 1.1, r, { cap: 220, bevel: 0.035, ao: 0.35 }); g.pop();
        dye(t, LIME); t.push(x, 0.5, 0, 0, f < 0 ? 0 : Math.PI); text(t, jw * 0.8, q.height + lh - 0.7, seed + s * 3 + f, 1, 1.5, (a, b, p) => { p[0] = (a - 0.5) * jw * 0.8; p[1] = b * (q.height + lh - 0.7); p[2] = -zz - 0.012; }, true); t.pop();
      }
      const lw = q.width + 2 * jw;
      dye(g, LIME); g.push(0, q.height + lh / 2, 0); stone(g, q.width + 0.02, lh, 2 * zf, r, { cap: 240, bevel: 0.03, ao: 0.1 }); g.pop();
      for (const f of [-1, 1]) { const z = D / 2 + 0.13; dye(g, LIME); g.push(0, q.height + lh / 2, f * (z - 0.5)); stone(g, lw, lh, 1.02, r, { cap: 160, bevel: 0.035, ao: 0 }); g.pop(); const wh = Math.min(lh * 0.54, q.width * 0.3); for (const e of [g, k.g('gold')]) e.push(0, q.height + lh * 0.5, f * (z + 0.01), 0, f < 0 ? Math.PI : 0); wingedSun(k, seed, lw * 0.44, wh, 0.05); for (const e of [g, k.g('gold')]) e.pop(); }
      cavetto(k, lw / 2, D / 2 + 0.13, q.height + lh, lc, seed + 9, lc * 0.5);
    });
  }
  /** `plain` leaves out the painted dado and frieze (for walls made of several pieces above each other) */
  glyphWall(o: { w: number; h: number; d: number; seed: number; faces?: string; plain?: boolean }): PropPart {
    const { w, h, d, seed } = o, faces = o.faces ?? 'nsew';
    return this.part('glyphWall', (k) => {
      const g = lime(k, seed), t = k.g('glyphs'), r = rng(seed), sock = o.plain || h < 2.2 ? 0 : Math.min(0.62, h * 0.18), cap = o.plain || h < 1.6 ? 0 : Math.min(0.46, h * 0.14), y0 = -h / 2 + sock, y1 = h / 2 - cap;
      dye(g, LIME, 0.5); g.begin(25).box(w - 0.13, h - 0.06, d - 0.13, { bevel: 0.02, ao: 0 });
      dye(g, LIME); { const n = Math.max(1, Math.round(Math.max(w, d) / 2.4)), X = w >= d; for (let i = 0; i < n; i++) { const c = (i + 0.5) / n - 0.5; g.push(X ? c * w : 0, h / 2 - 0.09, X ? 0 : c * d); stone(g, X ? w / n - 0.008 : w, 0.18, X ? d : d / n - 0.008, r, { cap: 70, bevel: 0.025, ao: 0 }); g.pop(); } }
      const ov = (((-y0 / 4) % 1) + 1) % 1;
      for (const [f, len, dep, ry] of [['s', w, d, 0], ['w', d, w, Math.PI / 2], ['n', w, d, Math.PI], ['e', d, w, -Math.PI / 2]] as const) {
        if (!faces.includes(f)) continue;
        for (const e of [g, t]) e.push(0, 0, 0, 0, ry).push(0, 0, -dep / 2);
        const ou = Math.floor(r() * 8) / 8, rows = Math.max(1, Math.round((y1 - y0) / 0.92));
        for (let j = 0; j < rows; j++) {
          const a = lerp(y0, y1, j / rows), b = lerp(y0, y1, (j + 1) / rows);
          let x = -len / 2;
          while (x < len / 2 - 0.01) {
            let e = x + lerp(0.9, 2.3, r()); if (len / 2 - e < 0.6) e = len / 2;
            const lost = r() < 0.05, gone = lost ? 0.075 : r() * 0.018, m = lost ? g : t, L = lerp(0.82, 1.04, r()) * lerp(0.7, 1, smooth(-h / 2, -h / 2 + 1.5, (a + b) / 2)), hue = r() * 0.05, gap = 0.004 + r() * r() * 0.016;
            const Q: [number, number, number, number][] = [[x + gap, a + gap, 1, 1], [e - gap, a + gap, -1, 1], [e - gap, b - gap, -1, -1], [x + gap, b - gap, 1, -1]], ch = Q.map(() => (r() > 0.8 ? 0.05 + r() * 0.13 : 0.006));
            const put = (px: number, py: number, z: number, l: number, du = 0, dv = 0) => { m.tint(l * (1 - hue * 0.3), l * (0.97 - hue), l * (0.92 - hue * 1.6)); return lost ? m.v(px, py, z) : m.v(px, py, z, (px + du) / 4 + ou, (py + dv) / 4 + ov); };
            m.begin(30);
            const back = Q.map(([px, py, sx, sy]) => put(px, py, 0.1, L * 0.4, -sx * 0.09, -sy * 0.09)), rim = Q.map(([px, py, sx, sy], i) => put(px + sx * ch[i] * 0.6, py + sy * ch[i] * 0.6, gone + 0.012 + ch[i] * 0.4, L * 0.84)), inn = Q.map(([px, py, sx, sy], i) => put(px + sx * (0.02 + ch[i]), py + sy * (0.02 + ch[i]), gone + (lost ? r() * 0.03 : 0), L));
            for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; m.quad(back[i], rim[i], rim[n], back[n]); m.quad(rim[i], inn[i], inn[n], rim[n]); }
            const c = put((x + e) / 2 + (lost ? (r() - 0.5) * 0.3 : 0), (a + b) / 2, gone + (lost ? 0.03 : 0), L * 1.02); for (let i = 0; i < 4; i++) m.tri(inn[i], c, inn[(i + 1) % 4]);
            x = e;
          }
        }
        const strip = (ya: number, yb: number, c: V3, z: number, n = 1): void => { for (let i = 0; i < n; i++) { const xa = lerp(-len / 2, len / 2, i / n) + 0.004, xb = lerp(-len / 2, len / 2, (i + 1) / n) - 0.004, l = lerp(0.72, 1, r()), B = Math.min(0.012, (yb - ya) * 0.2); g.begin(30); const v = (px: number, py: number, pz: number, q: number) => { dye(g, c, l * q); return g.v(px, py, pz); }; const O = [v(xa, ya, 0.09, 0.5), v(xb, ya, 0.09, 0.5), v(xb, yb, 0.09, 0.7), v(xa, yb, 0.09, 0.7)], I = [v(xa + B, ya + B, z, 0.8), v(xb - B, ya + B, z, 0.8), v(xb - B, yb - B, z, 1), v(xa + B, yb - B, z, 1)]; g.quad(I[3], I[2], I[1], I[0]); for (let e = 0; e < 4; e++) { const q = (e + 1) % 4; g.quad(O[q], I[q], I[e], O[e]); } } };
        const nb = Math.max(1, Math.round(len / 1.7));
        if (sock) { strip(-h / 2, y0 - 0.17, [0.5, 0.42, 0.36], -0.02, nb); strip(y0 - 0.17, y0 - 0.1, OCHRE, -0.03, nb); strip(y0 - 0.1, y0 - 0.05, RED, -0.03, nb); strip(y0 - 0.05, y0, OCHRE, -0.03, nb); }
        if (cap) {
          strip(y1, y1 + cap * 0.18, OCHRE, -0.012, nb);
          // block border: blue, red and green fields between white bars
          const m = Math.max(3, Math.round(len / 0.34)), q = len / m, yc = y1 + cap * 0.38; for (let i = 0; i < m; i++) { const xc = -len / 2 + (i + 0.5) * q, c = [BLUE, RED, GREEN][i % 3]; dye(g, c, lerp(0.7, 1, r())); g.push(0, 0, 0.09, 0, Math.PI); stroke(g, [[-xc - q * 0.44, yc, cap * 0.19], [-xc + q * 0.44, yc, cap * 0.19]], 0, 0.094); g.pop(); }
        }
        for (const e of [g, t]) e.pop().pop();
      }
    });
  }
  anubis(o: { height: number; seed: number }): PropPart {
    const H = o.height;
    return this.part('anubis', (k) => {
      const g = k.g('wetStone').offset(64.2, 64.4), au = k.g('gold'), la = k.g(this.lapis), l = lime(k, o.seed), r = rng(o.seed), black: V3 = [0.42, 0.41, 0.43];
      l.push(0, H * 0.0175, 0); stone(l, H * 0.3, H * 0.035, H * 0.34, r, { cap: 160 }); l.pop();
      dye(g, black, 1.5); g.push(0, H * 0.041, 0).begin(40).box(H * 0.27, H * 0.014, H * 0.31, { bevel: H * 0.003, ao: 0 }).pop();
      for (const e of [g, au, la]) e.push(0, 0, 0, 0, 0, 0, H); au.boxOnly = true; au.boxScale = 2;
      dye(g, black); pour(g, 'guard', guard, { rough: 0.0008, wave: 0.03, ao: 0.62 });
      for (const e of [g, au, la]) e.push(0, 0.87, 0.004, 0, 0, 0, 0.0835);
      const gold: V3 = [1.25, 0.9, 0.35];
      pour(g, 'jackal', jackal, { ao: 0.6, paint: (x, y, z, c) => { const wig = y < 0.35 && (z > -0.05 || y < -0.32) && (Math.abs(x) > 0.24 || y < -0.32 || z > 0.05); if (wig && Math.cos(y * 26) > 0.35) for (let i = 0; i < 3; i++) c[i] = gold[i]; } });
      // golden eyes with black pupils, hollows of the ears, tips of the wig
      for (const s of [-1, 1]) {
        au.tint(1).push(s * 0.265, 0.17, -0.47, 0.1, s * 0.62, s * -0.25).begin(60).ellipsoid(0.115, 0.05, 0.045, 10, 6).pop();
        g.tint(0.05).push(s * 0.28, 0.172, -0.5).begin(60).ellipsoid(0.04, 0.042, 0.042, 7, 5).pop(); dye(g, black);
        au.tint(0.8); au.push(s * 0.345, 0.84, -0.03, 0, Math.PI - s * 0.1, 0); plate(au, [[-0.13, -0.24], [0.13, -0.24], [0.12, 0.05], [0.055, 0.36], [0, 0.52], [-0.055, 0.36], [-0.12, 0.05]], 0, 0.02, 0.01); au.pop().tint(1);
        for (const [y, m] of [[-1.38, au], [-1.24, la], [-1.1, au]] as const) m.push(s * 0.5, y, -0.115).begin(40).box(0.53, 0.1, 0.44, { bevel: 0.035, ao: 0 }).pop();
      }
      for (const e of [g, au, la]) e.pop();
      // broad collar
      for (let q = 0; q < 4; q++) (q & 1 ? la : au).tint(1).begin(50).grid(32, 2, (i, j, p) => { const a = (i / 32) * TAU, t = (q + j / 2) / 4, y = lerp(0.762, 0.688, t) - 0.012 * Math.max(0, -Math.cos(a)) * t, X = lerp(0.05, 0.118, Math.sqrt(t)), Z = lerp(0.044, 0.064, t) + (Math.cos(a) < 0 ? 0.012 * t : 0); p[0] = Math.sin(a) * X; p[1] = y + (j === 1 ? 0.003 : 0); p[2] = Math.cos(a) * Z * 1.02; }, true);
      // pleated kilt with a belt, lapis apron
      au.tint(1).begin(28).grid(64, 4, (i, j, p) => { const a = ((i % 64) / 64) * TAU, t = j / 4, f = Math.max(0, -Math.cos(a)), pl = i & 1 ? 1 : 0.94, X = lerp(0.071, 0.104, Math.pow(t, 0.8)) * pl, Z = lerp(0.055, 0.086, Math.pow(t, 0.8)) * pl * (1 + 0.12 * f * f * t); au.tint(lerp(1, 0.72, i & 1 ? 0 : 1)); p[0] = Math.sin(a) * X; p[1] = lerp(0.515, 0.345, t) - 0.018 * t * f; p[2] = Math.cos(a) * Z; }, true);
      au.tint(0.35).begin(40).grid(24, 1, (i, j, p) => { const a = (i / 24) * TAU; p[0] = Math.sin(a) * (j ? 0.03 : 0.1); p[1] = j ? 0.4 : 0.35; p[2] = Math.cos(a) * (j ? 0.03 : 0.082); }, true).tint(1);
      la.tint(1).push(0, 0.512, 0, 0, 0, 0).begin(50).lathe([[0.071, -0.013], [0.076, -0.008], [0.076, 0.008], [0.071, 0.013]], 28).pop();
      au.push(0, 0.512, -0.0735, 0, Math.PI).begin(40); disc(au, 0, 0, 0.018, 0, 0.007, 14); au.pop();
      la.push(0, 0, -0.082, 0.13, Math.PI); stroke(la, [[0, 0.5, 0.014], [0, 0.42, 0.021], [0, 0.335, 0.026]], 0, 0.012); la.pop();
      // rings on arms and legs
      for (const [p, q, R] of [[[-0.1185, 0.66, 0.007], [-0.1235, 0.625, 0.009], 0.0285], [[0.1185, 0.66, 0.007], [0.1235, 0.625, 0.009], 0.0285], [[-0.121, 0.547, -0.052], [-0.119, 0.538, -0.08], 0.021], [[0.1252, 0.48, -0.002], [0.1245, 0.45, -0.008], 0.0205], [[-0.045, 0.105, -0.063], [-0.045, 0.085, -0.065], 0.0245], [[0.045, 0.105, 0.081], [0.045, 0.085, 0.088], 0.0245]] as const) au.begin(50).tube([[...p], [...q]] as V3[], R, 12);
      // was sceptre and ankh
      const X = -0.118, Z = -0.118;
      au.begin(50).tube([[X, 0.05, Z], [X, 0.86, Z]], 0.0062, 8).tube([[X, 0.045, Z], [X - 0.012, 0.025, Z]], 0.005, 6); au.tube(spline([[X, 0.85, Z], [X, 0.885, Z - 0.004], [X, 0.905, Z - 0.03], [X, 0.895, Z - 0.068], [X, 0.875, Z - 0.082]], 3), (t) => lerp(0.013, 0.005, t), 7); au.tube([[X, 0.9, Z - 0.012], [X, 0.935, Z + 0.016]], (t) => lerp(0.008, 0.002, t), 6);
      for (const s of [0, 1]) { au.push(0.1235, 0.375, -0.018, 0, Math.PI / 2 + s * Math.PI, 0, 0.042).begin(40); sign(au, 'ankh', 0.12); au.pop(); }
      for (const e of [g, au, la]) e.pop();
      au.boxOnly = false; au.boxScale = 1;
    });
  }
  pharaoh(o: { height: number; seed: number }): PropPart {
    const H = o.height;
    return this.part('pharaoh', (k) => {
      const g = fine(lime(k, o.seed)), t = k.g('glyphs'), r = rng(o.seed), hue = lerp(0.92, 1.02, r()), tan: V3 = [LIME[0] * hue, LIME[1] * hue * 0.96, LIME[2] * hue * 0.9];
      const block = (x: number, y: number, z: number, w: number, h: number, d: number, cap = 160) => { g.push(x * H, y * H, z * H); stone(g, w * H, h * H, d * H, r, { cap, chip: 0.8, ao: 0.3 }); g.pop(); };
      block(0, 0.0235, 0, 0.42, 0.047, 0.6, 160);
      // throne: block with a low back, inscriptions and the knot of the two lands at the sides
      block(0, 0.185, 0.085, 0.34, 0.275, 0.33, 130); block(0, 0.4, 0.232, 0.34, 0.17, 0.055, 90); block(0, 0.58, 0.202, 0.2, 0.36, 0.11, 120);
      for (const s of [-1, 1]) {
        const w = 0.31 * H, h = 0.25 * H; t.tint(0.95, 0.92, 0.85).push(s * 0.172 * H, 0.06 * H, 0.085 * H, 0, (-s * Math.PI) / 2); text(t, w, h, o.seed + s, 3, 1, (a, b, p) => { p[0] = (a - 0.5) * w; p[1] = b * h; p[2] = 0; }, true); t.pop();
        g.push(s * 0.171 * H, 0, 0.085 * H, 0, (s * Math.PI) / 2); dye(g, OCHRE, 0.85); wire(g, 0.006 * H, 0, 0.006 * H, -0.158 * H, 0.055 * H, 0.158 * H, 0.055 * H, 0.158 * H, 0.315 * H, -0.158 * H, 0.315 * H, -0.158 * H, 0.055 * H); g.pop();
      }
      t.tint(0.95, 0.92, 0.85).push(0, 0.06 * H, 0.262 * H, 0, Math.PI); text(t, 0.18 * H, 0.68 * H, o.seed + 7, 1, 1.5, (a, b, p) => { p[0] = (a - 0.5) * 0.18 * H; p[1] = b * 0.68 * H; p[2] = 0; }, true); t.pop();
      for (const s of [-1, 1]) { t.push(s * 0.128 * H, 0.06 * H, -0.0835 * H); text(t, 0.07 * H, 0.24 * H, o.seed + 9 + s, 1, 1.5, (a, b, p) => { p[0] = (a - 0.5) * 0.07 * H; p[1] = b * 0.24 * H; p[2] = 0; }, true); t.pop(); }
      g.push(0, 0, 0, 0, 0, 0, H); dye(g, tan);
      const rows: V3[] = [BLUE, OCHRE, RED, OCHRE, GREEN];
      pour(g, 'seated', seated, {
        rough: 0.0022, wave: 0.045, seed: o.seed % 29, ao: 0.66,
        paint: (x, y, z, c) => {
          const wear = smooth(-0.2, 0.35, noise3(x * 9, y * 9, z * 9, 4)), put = (q: V3, a: number) => { for (let i = 0; i < 3; i++) c[i] = lerp(c[i], q[i], a * wear); };
          const e = Math.hypot(x * 0.95, y - 0.83); if (y > 0.66 && y < 0.82 && e > 0.055 && e < 0.142 && z < 0.12) put(rows[Math.min(4, Math.floor((e - 0.055) / 0.0175))], 0.75);
          if (Math.abs(x) < 0.055 && z < -0.15 && y < 0.4 && y > 0.3) put(Math.cos(y * 260) > 0 ? OCHRE : BLUE, 0.55);
          if (Math.abs(x) > 0.13 && y > 0.612 && y < 0.64) put(OCHRE, 0.7);
        },
      });
      g.push(0, 0.905, 0.016, 0, 0, 0, 0.0765);
      dye(g, tan, 1.05); kingFace(g, 64, 28, [[0.26, 0.24, 0.25], [1, 0.95, 0.86], [0.3, 0.25, 0.22], [0.86, 0.52, 0.4]]);
      nemes(g, g, g, { seg: 28, rows: 13, lap: 7, to: -2.35, z: -0.52, dyes: [[0.95, 0.72, 0.4], [0.4, 0.5, 0.62], [0.95, 0.72, 0.4]] });
      g.pop().pop();
      dye(g, LIME);
    });
  }
  sarcophagus(o: { length: number; seed: number }): Opener {
    const L = o.length, hb = L * 0.34, half: P2[] = [[0, 0.115], [0.05, 0.135], [0.3, 0.135], [0.5, 0.155], [0.72, 0.19], [0.79, 0.186], [0.85, 0.15], [0.9, 0.132], [0.96, 0.115], [1, 0.07]];
    const rim = (t: number) => along(half, t) * L;
    const base = this.part('sarcophagus', (k) => {
      const au = k.g('gold'), la = k.g(this.lapis), g = lime(k, o.seed), r = rng(o.seed), inside = k.g('templeStone');
      au.boxOnly = la.boxOnly = true; au.boxScale = 1.5;
      g.push(0, L * 0.02, 0); stone(g, L * 0.42, L * 0.04, L, r, { cap: 200, chip: 0.7 }); g.pop();
      // lion couch: rails and paws
      au.tint(0.9); for (const s of [-1, 1]) { au.push(s * L * 0.182, L * 0.066, 0).begin(35).box(L * 0.024, L * 0.03, L * 0.95, { bevel: L * 0.006, ao: 0.1 }).pop(); for (const z of [-0.42, 0.42]) { au.push(s * L * 0.182, L * 0.05, z * L).begin(50).ellipsoid(L * 0.018, L * 0.02, L * 0.03, 9, 6).pop(); } }
      // tub: outline of the body in bands, straight side with a bulge
      const N = 19, ring = (i: number): [number, number] => { const m = 2 * (N + 1), q = i % m, t = q <= N ? q / N : 1 - (q - N - 1) / N, s = q <= N ? 1 : -1; return [s * rim(t), (t - 0.5) * L * 0.985]; };
      const bands: [number, number, Geo, number][] = [[0.045, 0.075, au, 0.99], [0.075, 0.085, la, 0.985], [0.085, 0.2, au, 1], [0.2, 0.21, la, 0.99], [0.21, 0.305, au, 1.0], [0.305, 0.315, la, 0.99], [0.315, 0.34, au, 1.02]];
      for (const [a, b, m, w] of bands) m.tint(1).begin(40).grid(2 * (N + 1), 1, (i, j, p) => { const [x, z] = ring(i), y = j ? b : a, bulge = w * lerp(0.93, 1, smooth(0.045, 0.2, y)); p[0] = x * bulge; p[1] = y * L; p[2] = z * lerp(0.99, 1, bulge); }, true);
      inside.tint(0.1, 0.085, 0.07).begin(40).grid(2 * (N + 1), 1, (i, j, p) => { const [x, z] = ring(i); p[0] = x * (j ? 0.89 : 0.84); p[1] = j ? hb : L * 0.12; p[2] = z * 0.965; });
      au.tint(0.85).begin(40).grid(2 * (N + 1), 1, (i, j, p) => { const [x, z] = ring(i); p[0] = x * (j ? 0.89 : 1.02); p[1] = hb; p[2] = z * (j ? 0.965 : 1); }, true);
      inside.begin(40).grid(2, N, (i, j, p) => { const t = j / N; p[0] = (i - 1) * rim(t) * 0.86; p[1] = L * 0.12; p[2] = (t - 0.5) * L * 0.95; }, true);
      // standing gods and signs along the sides
      for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { const t = 0.13 + i * 0.1, x = s * rim(t), x2 = s * rim(t + 0.02), ry = s * (Math.PI / 2) + Math.atan2(x2 - x, 0.02 * L); const m = i % 2 ? la : au; m.tint(m === au ? 0.62 : 1).push(x * 1.004, L * 0.143, (t - 0.5) * L * 0.985, 0, ry, 0, L * 0.045).begin(35); sign(m, SIGNS[(i * 5 + (s > 0 ? 2 : 0)) % 6], 0.13); m.pop(); }
      // the mummy in its bandages
      const body = (t: number) => along([[0, 0.06], [0.08, 0.075], [0.3, 0.085], [0.5, 0.105], [0.7, 0.135], [0.78, 0.125], [0.84, 0.07], [0.88, 0.078], [0.94, 0.07], [1, 0.02]], t) * L;
      g.begin(35).grid(8, 36, (i, j, p) => { const t = j / 36, a = lerp(-1.75, 1.75, i / 8), q = body(t), wrap = ((j + (i >> 1)) & 1) ? 1 : 0.955; dye(g, [0.86, 0.72, 0.5], (j & 1 ? 0.95 : 0.66) * lerp(0.6, 1, Math.cos(a * 0.8))); p[0] = Math.sin(a) * q * wrap; p[1] = L * 0.135 + Math.cos(a) * q * 0.85 * wrap + (t < 0.05 ? L * 0.03 : 0); p[2] = (t - 0.5) * L * 0.9; }, true);
      au.boxOnly = la.boxOnly = false; au.boxScale = 1; au.tint(1);
    });
    const lid = this.part('sarcophagusLid', (k) => {
      const au = k.g('gold'), la = k.g(this.lapis), ru = k.g(this.mats.crystal(new Color3(0.4, 0.03, 0.02), 0.12)), inside = lime(k, 1);
      for (const e of [au, la, ru]) { e.boxOnly = true; e.boxScale = 1.5; }
      const hgt = (t: number) => along([[0, 0.05], [0.03, 0.118], [0.07, 0.112], [0.12, 0.072], [0.3, 0.078], [0.5, 0.082], [0.68, 0.1], [0.78, 0.096], [0.85, 0.07], [0.93, 0.06], [1, 0.025]], t) * L;
      const skin = (u: number, t: number, p: Float64Array, up = 0): void => { const e = 1 - Math.pow(Math.abs(u), 2.3); p[0] = u * rim(t) * 1.02; p[1] = L * 0.018 + hgt(t) * Math.pow(Math.max(0, e), 0.55) + up; p[2] = (t - 0.5) * L * 0.985; };
      au.tint(1).begin(40); // rim
      for (const s of [-1, 1]) au.grid(1, 30, (i, j, p) => { const t = j / 30; p[0] = s * rim(t) * 1.02; p[1] = i ? L * 0.02 : 0; p[2] = (t - 0.5) * L * 0.985; }, s > 0);
      const rows = 38;
      for (let j = 0; j < rows; j++) { // feather pattern: gold with blue and red tips, in rows
        const t0 = j / rows, t1 = (j + 1) / rows, m = t0 > 0.8 ? au : j % 4 === 1 ? la : j % 4 === 3 ? ru : au;
        m.tint(1).begin(40).grid(12, 2, (i, q, p) => { const u = (i / 12) * 2 - 1, t = lerp(t0, t1, q / 2), v = t - 0.022 * Math.abs(Math.sin(u * Math.PI * 3)) * smooth(0.02, 0.1, t) * smooth(0.99, 0.9, t); skin(u, clamp(v, 0, 1), p, q === 1 ? L * 0.0022 : 0); m.tint(m === au ? (q === 1 ? 1 : 0.62) : 1); }, true);
      }
      inside.tint(0.12, 0.1, 0.08).begin(30).grid(2, 30, (i, j, p) => { const t = j / 30; p[0] = (i - 1) * rim(t); p[1] = 0.002 * L; p[2] = (t - 0.5) * L * 0.98; });
      // plain golden band with four signs down the legs
      au.tint(1).begin(40).grid(4, 20, (i, j, p) => { const t = lerp(0.1, 0.55, j / 20), u = lerp(-0.25, 0.25, i / 4); skin(u, t, p, L * (i === 0 || i === 4 ? 0 : 0.0075)); }, true);
      for (let i = 0; i < 5; i++) { const t = 0.15 + i * 0.085; la.tint(1).push(0, L * 0.0255 + hgt(t), (t - 0.5) * L * 0.985, -Math.PI / 2, 0, 0, L * 0.027).begin(35); sign(la, SIGNS[[1, 3, 0, 2, 4][i]], 0.14); la.pop(); }
      // crossed arms with crook and flail
      const top = (x: number, t: number, up: number): V3 => { const p = new Float64Array(5); skin(clamp(x / (rim(t) * 1.02), -1, 1), t, p, up * L); return [p[0], p[1], p[2]]; };
      for (const s of [-1, 1]) {
        const up = s > 0 ? 0.008 : 0.016, path = spline([top(s * 0.172 * L, 0.7, -0.012), top(s * 0.15 * L, 0.6, 0), top(s * 0.05 * L, 0.612, up + 0.006), top(-s * 0.055 * L, 0.665, up)], 5);
        au.tint(0.96).begin(60).tube(path, (q) => L * lerp(0.024, 0.0155, q), 7);
        au.push(...top(-s * 0.064 * L, 0.672, up + 0.003)).ellipsoid(L * 0.02, L * 0.014, L * 0.018, 9, 6).pop();
        for (const q of [12, 13]) la.tint(1).begin(50).tube([path[q], path[q + 1]], L * 0.0195, 10);
        const h = -s, a = top(h * 0.052 * L, 0.61, up + 0.02), b = top(h * 0.095 * L, 0.775, up + 0.026);
        if (s > 0) { const c = spline([a, [lerp(a[0], b[0], 0.6), lerp(a[1], b[1], 0.6), lerp(a[2], b[2], 0.6)], b, [b[0] + h * L * 0.022, b[1], b[2] + L * 0.02], [b[0] + h * L * 0.042, b[1] - L * 0.004, b[2] + L * 0.002]], 4); for (let i = 0; i < c.length - 1; i++) (i & 1 ? la : au).begin(60).tube([c[i], c[i + 1]], L * 0.0062, 7); }
        else { for (let i = 0; i < 7; i++) (i & 1 ? la : au).begin(60).tube([0, 1].map((e) => [0, 1, 2].map((q) => lerp(a[q], b[q], (i + e) / 7))) as V3[], L * 0.0062, 7); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) (j & 1 ? ru : au).push(b[0] + h * L * (0.006 + 0.011 * j + 0.004 * i), b[1] - L * 0.002 * j, b[2] - L * (0.012 * i + 0.013 * j - 0.01)).begin(50).ellipsoid(L * 0.0045, L * 0.0045, L * 0.0065, 6, 4).pop(); }
      }
      // collar of beads
      for (let q = 0; q < 6; q++) { const m = [au, la, au, ru, au, la][q]; m.tint(1).begin(50).grid(16, 2, (i, j, p) => { const a = lerp(-1.75, 1.75, i / 16), R = L * (0.062 + (q + j / 2) * 0.0125), x = Math.sin(a) * R * 1.12, z = 0.845 * L - Math.cos(a) * R; const c = top(x, z / L, 0.004 + (j === 1 ? 0.003 : 0)); p[0] = c[0]; p[1] = c[1]; p[2] = c[2]; }); }
      for (const e of [au, la, ru]) e.push(0, L * 0.082, L * 0.385, Math.PI / 2, 0, 0, L * 0.071);
      au.tint(1.0); la.tint(1); kingFace(au, 60, 27, [[0.03, 0.03, 0.05], [1, 1, 1], [0.03, 0.03, 0.04], [0.85, 0.7, 0.6]]);
      nemes(au, la, au, { seg: 26, rows: 15, lap: 7, to: -1.75, z: -0.42, flat: true });
      for (const e of [au, la, ru]) { e.pop(); e.boxOnly = false; e.boxScale = 1; }
    }, base.root);
    const setOpen = (t: number): void => {
      // slides over the edge, tips and comes to rest leaning on the coffin
      const a = smooth(0, 0.62, t), b = clamp((t - 0.62) / 0.38, 0, 1) ** 2;
      lid.root.position.set(lerp(a * L * 0.2, L * 0.318, b), lerp(hb, L * 0.196, b), 0); lid.root.rotation.z = -1.08 * b;
    };
    setOpen(0);
    return { root: base.root, meshes: [...base.meshes, ...lid.meshes], setOpen };
  }
  stoneDoor(o: { width: number; height: number; seed: number }): Opener {
    const { width: W, height: H, seed } = o, root = new TransformNode('stoneDoor', this.scene);
    const p = this.part('stoneDoorSlab', (k) => {
      const g = lime(k, seed), t = k.g('glyphs'), au = k.g('gold'), la = k.g(this.lapis), r = rng(seed), D = 0.5, fr = clamp(W * 0.1, 0.14, 0.4), z = D / 2;
      dye(g, LIME); g.push(0, H / 2, 0); stone(g, W - 0.02, H, D - 0.25, r, { cap: 260, bevel: 0.02, ao: 0.35 }); g.pop();
      const S = Math.min(W * 0.3, H * 0.16), cy = H * 0.56;
      for (const f of [-1, 1]) {
        for (const e of [g, t, au, la]) e.push(0, 0, 0, 0, f < 0 ? Math.PI : 0).push(0, 0, z - 0.126);
        const bar = (x: number, y: number, w: number, h: number) => { dye(g, LIME); g.push(x, y, 0.028); stone(g, w - 0.006, h - 0.006, 0.066, r, { cap: 90, bevel: 0.018, ao: 0, chip: 0.8 }); g.pop(); };
        for (const s of [-1, 1]) bar(s * (W - fr) / 2, H / 2, fr, H); bar(0, fr * 0.6, W - 2 * fr, fr * 1.2); bar(0, H - fr / 2, W - 2 * fr, fr); bar(0, cy - S * 1.3, W - 2 * fr, fr * 0.55); bar(0, cy + S * 1.55, W - 2 * fr, fr * 0.55);
        const pane = (a: number, b: number, sd: number) => { if (b - a < 0.2) return; t.tint(0.97, 0.94, 0.88); const w = W - 2 * fr; text(t, w, b - a, sd, 2, 1.5, (u, v, q) => { q[0] = (u - 0.5) * w; q[1] = lerp(a, b, v); q[2] = 0.008; }); };
        pane(fr * 1.2, cy - S * 1.3 - fr * 0.27, seed); pane(cy + S * 1.55 + fr * 0.27, H - fr, seed + 3);
        // winged scarab pushing the sun
        g.push(0, cy + S * 0.05, 0.004); for (const s of [-1, 1]) wing(g, s, W / 2 - fr * 1.1, S * 1.15, 0.04, Math.max(9, Math.round(W * 4))); g.pop();
        la.tint(1).push(0, cy, 0.006, 0, 0, 0, S * 0.72); sign(la, 'scarab', 0.075 / (S * 0.72)); la.pop();
        au.tint(1).push(0, cy + S * 1.03, 0.004); disc(au, 0, 0, S * 0.36, 0, 0.062, 24); ring(au, 0, 0, S * 0.42, S * 0.03, 0, 0.045, 28); au.pop();
        // rope and clay seal over the lower field
        const sy = Math.max(fr * 2.2, (cy - S * 1.3) * 0.52), R = Math.min(0.2, S * 0.5);
        for (let i = 0; i < 3; i++) { dye(g, [0.62, 0.46, 0.28], lerp(0.8, 1, r())); const q: V3[] = []; for (let e = 0; e <= 14; e++) { const x = lerp(-W / 2 + fr * 0.5, W / 2 - fr * 0.5, e / 14); q.push([x, sy + (i - 1) * R * 0.32 + (i - 1) * 0.1 * Math.abs(x) - 0.05 * Math.cos(x * 2), 0.062 + 0.006 * Math.sin(e * 3)]); } g.begin(60).tube(q, (u) => 0.014 * (1 + 0.16 * Math.sin(u * 160)), 5, false); }
        dye(g, [0.55, 0.3, 0.19]).push(0, sy, 0.03, Math.PI / 2).begin(40).lathe([[R, 0], [R * 1.02, 0.035], [R * 0.94, 0.056], [R * 0.8, 0.058], [R * 0.76, 0.046], [0, 0.046]], 22, { mod: (a, j, q) => q * (j && j < 5 ? 1 + 0.05 * Math.sin(a * 3 + seed) + 0.03 * Math.sin(a * 7) : 1) }).pop();
        dye(g, [0.66, 0.38, 0.24]).push(0, sy, 0.072, 0, 0, 0, R * 0.62); sign(g, 'eye', 0.02 / R); g.pop();
        for (const e of [g, t, au, la]) e.pop().pop();
      }
    }, root);
    return { root, meshes: p.meshes, setOpen: (t) => { p.root.position.y = t * (H - 0.12); } };
  }
  dial(o: { radius: number; sign: number }): PropPart & { setTurn(a: number): void; setLit(b: boolean): void } {
    const R = o.radius, kind = SIGNS[((Math.round(o.sign) % 6) + 6) % 6], root = new TransformNode('dial', this.scene), wheel = new TransformNode('dialDisc', this.scene);
    wheel.parent = root;
    const frame = this.part('dialFrame', (k) => {
      const g = lime(k, 3), au = k.g('gold'); g.push(0, 0, 0.1, -Math.PI / 2).begin(40).lathe([[0, -0.02], [R * 0.99, -0.02], [R * 0.99, 0.1], [R * 0.95, 0.12], [R * 0.9, 0.12], [R * 0.9, 0.04]], 40).pop();
      // fixed mark at the top
      au.tint(1).push(0, R * 1.02, -0.06, 0, Math.PI); plate(au, [[-R * 0.09, R * 0.1], [R * 0.09, R * 0.1], [0, -R * 0.1]], 0, 0.06, 0.02); au.pop();
    }, root);
    const p = this.part('dialWheel', (k) => {
      const g = lime(k, 4), au = k.g('gold'), la = k.g(this.lapis); for (const e of [g, au, la]) e.push(0, 0, 0, -Math.PI / 2);
      au.tint(1).begin(40).lathe([[R * 0.9, -0.02], [R * 0.9, 0.085], [R * 0.87, 0.11], [R * 0.76, 0.11], [R * 0.73, 0.075]], 48);
      dye(g, [0.24, 0.27, 0.33]).begin(40).lathe([[R * 0.74, 0.06], [R * 0.69, 0.068], [R * 0.66, 0.05], [0, 0.05]], 40);
      for (const e of [g, au, la]) e.pop();
      for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, m = i % 6 === 0 ? au : la; m.tint(1).push(Math.sin(a) * R * 0.815, Math.cos(a) * R * 0.815, -0.105, -Math.PI / 2).begin(40); if (i % 6) m.lathe([[R * 0.03, 0], [R * 0.022, 0.018], [0, 0.024]], 7); m.pop(); if (i % 6 === 0) { au.push(Math.sin(a) * R * 0.83, Math.cos(a) * R * 0.83, -0.1, 0, Math.PI).push(0, 0, 0, 0, 0, a); plate(au, [[-R * 0.05, -R * 0.06], [R * 0.05, -R * 0.06], [0, R * 0.08]], 0, i ? 0.02 : 0.045, 0.01); au.pop().pop(); } }
      // handles to turn it by
      for (let i = 0; i < 4; i++) { const a = ((i + 0.5) / 4) * TAU; au.push(Math.sin(a) * R * 0.815, Math.cos(a) * R * 0.815, -0.11, -Math.PI / 2).begin(50).lathe([[R * 0.035, 0], [R * 0.03, 0.05], [R * 0.05, 0.07], [R * 0.045, 0.1], [0, 0.11]], 10).pop(); }
    }, wheel);
    const glyph = (name: string, m: MatName | Material) => this.part(name, (k) => { const g = k.g(m); g.boxOnly = true; g.boxScale = 3; g.push(0, 0, -0.045, 0, Math.PI, 0, R * 0.56); sign(g, kind, 0.075 / (R * 0.56)); g.pop(); }, wheel);
    const off = glyph('dialSign', 'gold'), on = glyph('dialLit', this.mats.crystal(new Color3(1, 0.62, 0.16), 1.6));
    const setLit = (b: boolean): void => { off.root.setEnabled(!b); on.root.setEnabled(b); };
    setLit(false);
    return { root, meshes: [...frame.meshes, ...p.meshes, ...off.meshes, ...on.meshes], setTurn: (a) => { wheel.rotation.z = a; }, setLit };
  }
  spikes(o: { width: number; depth: number }): Setter {
    const { width: W, depth: D } = o, root = new TransformNode('spikes', this.scene), step = clamp(Math.sqrt((W * D) / 28), 0.4, 0.8), nx = Math.max(1, Math.round(W / step)), nz = Math.max(1, Math.round(D / step)), sx = W / nx, sz = D / nz;
    const at = (i: number, j: number): [number, number] => [(i + 0.5) * sx - W / 2, (j + 0.5) * sz - D / 2];
    const plateOf = this.part('spikesPlate', (k) => {
      const g = lime(k, 5), b = k.g('bronze'), r = rng(Math.round(W * 7 + D * 13)), mx = Math.max(1, Math.round(W / 1.2)), mz = Math.max(1, Math.round(D / 1.2));
      dye(g, [0.8, 0.7, 0.58]); for (let i = 0; i < mx; i++) for (let j = 0; j < mz; j++) { g.push(((i + 0.5) / mx - 0.5) * W, -0.065, ((j + 0.5) / mz - 0.5) * D); stone(g, W / mx - 0.012, 0.15, D / mz - 0.012, r, { bevel: 0.014, chip: 1, ao: 0, cap: 36 }); g.pop(); }
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const [x, z] = at(i, j); b.shade = (_x, y) => (y < 0.005 ? 0.12 : 1); b.tint(0.8).push(x, 0.01, z).begin(80).lathe([[0.074, 0.015], [0.052, 0.004], [0, 0.004]], 6).pop(); b.shade = null; }
    }, root);
    const p = this.part('spikesBody', (k) => {
      const b = k.g('bronze'), s = k.g('steel');
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const [x, z] = at(i, j), h = 1.1 - 0.07 * hash3(i, j, 3); b.tint(0.75).push(x, 0, z).begin(75).lathe([[0.042, -1.1], [0.042, h * 0.35 - 1.1], [0.052, h * 0.385 - 1.1], [0.036, h * 0.42 - 1.1]], 4).pop(); s.tint(0.62, 0.55, 0.5).push(x, 0, z, 0, i * 1.3 + j).begin(20).lathe([[0.036, h * 0.42 - 1.1], [0.031, h * 0.76 - 1.1], [0, h - 1.1]], 4).pop(); }
    }, root);
    const setT = (t: number): void => { p.root.position.y = -0.02 + 1.12 * t; };
    setT(0);
    return { root, meshes: [...plateOf.meshes, ...p.meshes], setT };
  }
  canopic(o: { height: number; kind: number }): PropPart {
    const H = o.height, n = ((Math.round(o.kind) % 4) + 4) % 4;
    return this.part('canopic', (k) => {
      const g = lime(k, n + 2), t = k.g('glyphs'); for (const e of [g, t]) e.push(0, 0, 0, 0, 0, 0, H);
      g.tint(1.06, 1.0, 0.86); g.shade = (_x, y) => lerp(0.62, 1, smooth(0, 0.2, y));
      const prof: P2[] = [[0, 0.15], [0.02, 0.165], [0.2, 0.2], [0.42, 0.238], [0.55, 0.236], [0.62, 0.2], [0.645, 0.17]], rad = (y: number) => along(prof, y);
      g.begin(60).lathe([[0, 0] as const, ...prof.map(([y, r]) => [r, y] as const)], 20); g.shade = null;
      dye(g, OCHRE).begin(50).lathe([[0.17, 0.64], [0.19, 0.65], [0.19, 0.672], [0.165, 0.68]], 20);
      // label with an inscription in a painted frame
      dye(t, CREAM); text(t, 0.22, 0.34, n + 11, 6, 0.09, (a, b, p) => { const A = Math.PI + (a - 0.5) * 1.0, y = 0.14 + b * 0.38, q = rad(y) + 0.004; p[0] = Math.sin(A) * q; p[1] = y; p[2] = Math.cos(A) * q; });
      dye(g, BLUE); for (const A of [-0.54, 0.54]) g.begin(50).tube(Array.from({ length: 6 }, (_, i) => { const y = 0.13 + i * 0.08, q = rad(y) + 0.002; return [Math.sin(Math.PI + A) * q, y, Math.cos(Math.PI + A) * q] as V3; }), 0.0065, 5);
      for (const y of [0.13, 0.53]) g.begin(50).tube(Array.from({ length: 9 }, (_, i) => { const A = Math.PI + lerp(-0.54, 0.54, i / 8), q = rad(y) + 0.002; return [Math.sin(A) * q, y, Math.cos(A) * q] as V3; }), 0.0065, 5);
      g.tint(1.06, 1.0, 0.86);
      if (n === 0) { g.push(0, 0.805, -0.01, 0, 0, 0, 0.128); kingFace(g, 44, 20, [[0.12, 0.12, 0.14], [1.1, 1.05, 0.95], [0.12, 0.1, 0.1], [0.9, 0.55, 0.42]]); nemes(g, g, g, { seg: 20, rows: 9, lap: 0, snake: false, beard: false, dyes: [[1.06, 1, 0.86], [0.3, 0.42, 0.62], [0.95, 0.66, 0.3]] }); g.pop(); }
      else { const e: V3 = [0.08, 0.08, 0.1]; g.push(0, [0, 0.815, 0.825, 0.825][n], 0.01, 0, 0, 0, [0, 0.118, 0.15, 0.158][n]); pour(g, ['', 'jackal', 'falcon', 'baboon'][n], [jackal, jackal, falcon, baboon][n], { ao: 0.6, paint: (x, y, z, c) => { const a = Math.abs(x), eye = n === 1 ? Math.hypot(a - 0.27, (y - 0.17) * 1.5, z + 0.47) < 0.12 : n === 2 ? Math.hypot(a - 0.45, y - 0.22, z + 0.5) < 0.17 : Math.hypot(a - 0.22, y - 0.26, z + 0.76) < 0.11, dark = eye || (n === 2 && a < 0.2 && z < -0.82) || (n === 1 && z < -1.4 && y > -0.1); if (dark) for (let i = 0; i < 3; i++) c[i] = e[i]; } }); g.pop(); }
      for (const q of [g, t]) q.pop();
    });
  }
  /** `ferry`: a plain boat that is hauled along a loop of rope: blunt hull right under the deck, low ends, rings for the two strands (local x = ±FERRY_ROPE.x, y = FERRY_ROPE.y), nobody has to row it */
  barque(o: { length: number; ferry?: boolean }): PropPart {
    const L = o.length, W = 2.4, ferry = !!o.ferry;
    return this.part(ferry ? 'ferry' : 'barque', (k) => {
      const w = k.g('wood'), au = k.g('gold'), g = lime(k, 3), r = rng(Math.round(L * 10));
      // deck in planks across the frame, level at y = 0
      const n = 6; for (let i = 0; i < n; i++) { const s = lerp(0.78, 1.02, r()); w.offset(r(), Math.floor(r() * 12) / 12).tint(s, s * 0.94, s * 0.84).push(((i + 0.5) / n - 0.5) * (W - 0.24), -0.06, 0).begin(30).box((W - 0.24) / n - 0.012, 0.12, L - 0.1, { bevel: 0.012, seg: [3, 3, Math.max(4, Math.round(L / 1.5))], ao: 0, chip: 0.6 }).pop(); }
      w.offset(0, 0).tint(0.7, 0.42, 0.28); for (const s of [-1, 1]) { w.push(s * (W / 2 - 0.06), -0.07, 0).begin(30).box(0.115, 0.14, L, { bevel: 0.02, ao: 0 }).pop(); w.push(0, -0.075, s * (L / 2 - 0.06)).begin(30).box(W - 0.22, 0.13, 0.115, { bevel: 0.02, ao: 0 }).pop(); }
      // hull: bundles of papyrus turned into cedar, painted strakes
      const E = L * 0.5 + 0.35, hw = (t: number) => ferry ? 1.16 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 14)), 0.5) + 0.1 : 1.12 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 3.2)), 0.6) + 0.13, keel = (t: number) => -0.95 + 0.62 * Math.pow(Math.abs(t), 2.6), su = 12, sv = 26;
      for (let q = 0; q < su; q++) { const c = [[0.36, 0.24, 0.16], [0.9, 0.62, 0.3], [0.2, 0.32, 0.5], [0.9, 0.62, 0.3], [0.56, 0.2, 0.13], [0.42, 0.28, 0.18]][Math.min(q, su - 1 - q)] as V3, m = q === 1 || q === su - 2 ? au : w; m.begin(40).grid(2, sv, (i, j, p) => { const t0 = (j / sv) * 2 - 1, t = ferry ? Math.sin(t0 * Math.PI / 2) : t0, a = ((q + i / 2) / su - 0.5) * Math.PI, bump = i === 1 ? 1.025 : 1, l = (i === 1 ? 1.05 : 0.7) * lerp(0.62, 1, Math.abs(a) / 1.57); m === au ? m.tint(l) : m.tint(c[0] * l, c[1] * l, c[2] * l); p[0] = Math.sin(a) * hw(t) * bump; p[1] = -0.13 + (keel(t) + 0.13) * Math.pow(Math.cos(a), 0.75) * bump; p[2] = t * E; p[3] = (t * E) / 4; p[4] = (q + i / 2) / su; }); }
      if (ferry) {
        for (const s of [-1, 1]) {
          // low stem that leans out and ends in a closed bud, lashed with bronze
          const z = (d: number) => s * (E + d), path = spline([[0, -0.5, z(-0.45)], [0, -0.26, z(-0.05)], [0, 0.12, z(0.24)], [0, 0.56, z(0.34)]], 5), m = path.length - 1, R = (q: number) => lerp(0.2, 0.1, q), end = path[m];
          w.tint(0.6, 0.4, 0.26).begin(60).tube(path, R, 10);
          for (const i of [6, 11]) { const a = path[i], b = path[i + 1]; au.tint(0.8).begin(40).tube([a, b], R(i / m) * 1.14, 10); }
          au.tint(0.9).push(end[0], end[1], end[2], s * 0.2).begin(50).lathe([[0.1, -0.03], [0.13, 0.02], [0.155, 0.1], [0.12, 0.22], [0.05, 0.33], [0, 0.36]], 14).pop();
          // rings the ropes run through
          for (const e of [-1, 1]) au.tint(0.75).push(e * FERRY_ROPE.x, FERRY_ROPE.y, s * (L / 2 + 0.2), Math.PI / 2).begin(40).lathe([[0.07, -0.16], [0.13, -0.16], [0.13, 0.16], [0.07, 0.16]], 12).pop();
          for (const f of [-1, 1]) { dye(g, CREAM); g.push(f * (hw(0.6) + 0.015), -0.3, s * E * 0.6, 0, (f * Math.PI) / 2, 0, 0.24, 0.16, 0.24); sign(g, 'eye', 0.14); g.pop(); }
        }
        dye(g, LIME); w.tint(1); au.tint(1);
        return;
      }
      for (const s of [-1, 1]) {
        // stem and stern sweep up and open into a papyrus bloom
        const back = s > 0, z = (d: number) => s * (E + d), path = spline(back ? [[0, -0.38, z(-0.5)], [0, -0.05, z(0.1)], [0, 0.8, z(0.75)], [0, 1.9, z(0.85)], [0, 2.7, z(0.35)], [0, 2.9, z(-0.25)]] : [[0, -0.38, z(-0.5)], [0, -0.05, z(0.15)], [0, 0.9, z(0.75)], [0, 2.1, z(0.95)], [0, 3.1, z(0.8)]], 5), m = path.length - 1;
        const R = (q: number) => lerp(0.24, 0.115, q); w.tint(0.86, 0.66, 0.34).begin(60).tube(path, (q) => R(q) * (1 + 0.035 * Math.cos(q * m * Math.PI)), 12);
        for (let i = 4; i < m; i += 5) { const mid = (e: number) => [0, 1, 2].map((q) => lerp(path[i][q], path[i + 1][q], e)) as V3; au.tint(1).begin(40).tube([mid(0.15), mid(0.22), mid(0.78), mid(0.85)], (q) => R((i + 0.5) / m) * (q < 0.1 || q > 0.9 ? 1.02 : 1.14), 12); }
        const a = path[m - 1], b = path[m], pitch = Math.atan2(b[2] - a[2], b[1] - a[1]);
        for (const e of [au, g]) e.push(b[0], b[1], b[2], pitch);
        au.tint(1).begin(50).lathe([[0.12, -0.05], [0.15, 0], [0.15, 0.05], [0.12, 0.1], [0.17, 0.28], [0.34, 0.52], [0.31, 0.53], [0, 0.4]], 20);
        for (let i = 0; i < 10; i++) { const an = (i / 10) * TAU; dye(g, i & 1 ? BLUE : GREEN); g.begin(40).grid(2, 4, (u, j, p) => { const v = j / 4, A = an + (u - 1) * 0.24 * (1 - v * v), q = lerp(0.135, 0.35, v ** 1.7) + (u === 1 ? 0.018 : 0.006); p[0] = Math.sin(A) * q; p[1] = lerp(0.1, 0.5, v); p[2] = Math.cos(A) * q; }); }
        for (const e of [au, g]) e.pop();
        // eye of the sun on the bow and the stern
        for (const f of [-1, 1]) { dye(g, CREAM); g.push(f * (hw(0.86) * 0.94 + 0.02), -0.33, s * E * 0.86, 0, (f * Math.PI) / 2 + (f * s > 0 ? -1 : 1) * 0.42, 0, 0.24, 0.16, 0.24); sign(g, 'eye', 0.14); g.pop(); }
      }
      // steering oars beside the stern
      for (const s of [-1, 1]) { w.tint(0.8, 0.6, 0.4).begin(50).tube([[s * 1.16, 1.25, L * 0.5 + 0.1], [s * 1.2, -0.2, L * 0.5 + 0.75], [s * 1.22, -0.75, L * 0.5 + 1.0]], 0.045, 7); w.push(s * 1.22, -1.0, L * 0.5 + 1.11, -0.42).begin(30).box(0.05, 0.9, 0.34, { bevel: 0.02, ao: 0 }).pop(); au.tint(1).push(s * 1.16, 1.3, L * 0.5 + 0.08).begin(50).ellipsoid(0.08, 0.1, 0.08, 9, 6).pop(); }
      dye(g, LIME); w.tint(1);
    });
  }
  slab(o: { w: number; h: number; d: number; seed: number }): PropPart {
    const { w, h, d, seed } = o;
    return this.part('slab', (k) => {
      const g = lime(k, seed), t = k.g('glyphs'), r = rng(seed), th = Math.min(h * 0.42, 0.24), b = clamp(Math.min(w, d) * 0.12, 0.12, 0.36), put = (x: number, z: number, W: number, D: number) => { g.push(x, -th / 2, z); stone(g, W - 0.006, th, D - 0.006, r, { bevel: 0.018, chip: 0.9, ao: 0, cap: 90 }); g.pop(); };
      // rim of four stones round the middle, all level
      for (const s of [-1, 1]) { put(0, s * (d / 2 - b / 2), w, b); put(s * (w / 2 - b / 2), 0, b, d - 2 * b); }
      const nx = Math.max(1, Math.round((w - 2 * b) / 1.5)), nz = Math.max(1, Math.round((d - 2 * b) / 1.5)), W = (w - 2 * b) / nx, D = (d - 2 * b) / nz;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) put(-w / 2 + b + (i + 0.5) * W, -d / 2 + b + (j + 0.5) * D, W, D);
      const body = h - th, iw = w - 0.12, id = d - 0.12;
      dye(g, LIME, 0.8); g.push(0, -th - body / 2 + 0.01, 0).begin(30).box(iw - 0.03, body, id - 0.03, { bevel: Math.min(0.05, body * 0.2), ao: 0.2 }).pop();
      for (const [len, dep, ry] of [[iw, id, 0], [id, iw, Math.PI / 2], [iw, id, Math.PI], [id, iw, -Math.PI / 2]] as const) {
        for (const e of [g, t]) e.push(0, 0, 0, 0, ry).push(0, 0, -dep / 2);
        const hh = body * 0.72; if (hh > 0.1) { dye(t, LIME, 0.95); const n = Math.max(1, Math.round(len / 1.8)), sc = 0.124 / hh; for (let i = 0; i < n; i++) { const du = Math.floor(r() * 8) / 8, v0 = r() < 0.5 ? 0.751 : 0.876, xa = lerp(-len / 2, len / 2, i / n) + 0.02, xb = lerp(-len / 2, len / 2, (i + 1) / n) - 0.02; t.begin(30).grid(1, 1, (u, v, p) => { p[0] = lerp(xa, xb, u); p[1] = -th - body * 0.9 + v * hh; p[2] = 0.002; p[3] = du + u * (xb - xa) * sc; p[4] = v0 + v * 0.122; }, true); } }
        dye(g, OCHRE, 0.9); g.push(0, -th - body * 0.09, 0, 0, Math.PI); stroke(g, [[-len / 2, 0, body * 0.06], [len / 2, 0, body * 0.06]], -0.01, 0.022); g.pop();
        for (const e of [g, t]) e.pop().pop();
      }
    });
  }
  scales(o: { height: number }): PropPart & { setTilt(t: number): void; /** turn with the beam, stay upright */ pans: TransformNode[] } {
    const H = o.height, A = H * 0.55, drop = H * 0.5;
    const base = this.part('scales', (k) => {
      const au = k.g('gold'), la = k.g(this.lapis), g = lime(k, 6), r = rng(6); au.boxOnly = true; au.boxScale = 2;
      g.push(0, H * 0.03, 0); stone(g, H * 0.34, H * 0.06, H * 0.28, r, { cap: 160 }); g.pop(); au.tint(0.95).push(0, H * 0.075, 0).begin(35).box(H * 0.24, H * 0.03, H * 0.18, { bevel: H * 0.006, ao: 0 }).pop();
      au.tint(1).begin(45).lathe(([[0.075, 0.09], [0.055, 0.12], [0.035, 0.17], [0.026, 0.4], [0.028, 0.66], [0.04, 0.7], [0.04, 0.72], [0.026, 0.725]] as P2[]).map(([a, b]) => [a * H, b * H] as const), 20);
      for (let i = 0; i < 4; i++) { au.begin(45).lathe([[0.028 * H, (0.74 + i * 0.045) * H], [0.07 * H, (0.745 + i * 0.045) * H], [0.07 * H, (0.765 + i * 0.045) * H], [0.028 * H, (0.77 + i * 0.045) * H]], 20); la.tint(1).begin(50).lathe([[0.03 * H, (0.772 + i * 0.045) * H], [0.03 * H, (0.784 + i * 0.045) * H]], 14); }
      au.lathe([[0.03 * H, 0.92 * H], [0.03 * H, 0.97 * H], [0, 0.97 * H]], 14);
      // fork that carries the beam, feather of truth above
      for (const s of [-1, 1]) au.push(0, H * 0.985, s * H * 0.028).begin(35).box(H * 0.05, H * 0.075, H * 0.012, { bevel: H * 0.003, ao: 0 }).pop();
      for (const f of [0, Math.PI]) { la.push(0, H * 1.125, 0, 0, f, 0, H * 0.105); sign(la, 'feather', 0.12); la.pop(); }
      au.boxOnly = false; au.boxScale = 1;
    });
    const beam = this.part('scalesBeam', (k) => {
      const au = k.g('gold'), la = k.g(this.lapis); au.tint(1).begin(50).tube([[-A, 0, 0], [-A * 0.5, H * 0.012, 0], [0, H * 0.016, 0], [A * 0.5, H * 0.012, 0], [A, 0, 0]], (t) => H * lerp(0.011, 0.02, 1 - Math.abs(t * 2 - 1)), 9);
      au.push(0, 0, 0, Math.PI / 2).lathe([[0, -0.05 * H], [0.017 * H, -0.05 * H], [0.017 * H, 0.05 * H], [0, 0.05 * H]], 12).pop();
      for (const s of [-1, 1]) { la.tint(1).push(s * A * 0.5, H * 0.012, 0, 0, 0, Math.PI / 2).begin(50).lathe([[0.017 * H, -0.04 * H], [0.021 * H, 0], [0.017 * H, 0.04 * H]], 10).pop(); au.push(s * A, 0, 0).ellipsoid(0.02 * H, 0.024 * H, 0.02 * H, 9, 6).pop(); }
    }, base.root);
    beam.root.position.y = H;
    const pans = [-1, 1].map((s) => {
      const p = this.part('scalesPan', (k) => {
        const au = k.g('gold'), R = H * 0.17, y = -drop; au.tint(0.95);
        for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.3; au.begin(60).tube([[0, -0.015 * H, 0], [Math.sin(a) * R * 0.98, y + 0.012 * H, Math.cos(a) * R * 0.98]], (t) => H * 0.004 * (1 + 0.35 * Math.sin(t * 170)), 5, false); }
        au.push(0, y, 0).begin(45).lathe([[0, -0.05 * H], [R * 0.6, -0.036 * H], [R * 0.95, -0.002 * H], [R * 1.03, 0.012 * H], [R * 0.97, 0.016 * H], [R * 0.6, -0.022 * H], [0, -0.034 * H]], 26).pop();
        if (s < 0) { const v = lime(k, 8, 'templeStone'); dye(v, [0.75, 0.2, 0.13]).push(0, y - 0.034 * H, 0).begin(60).lathe([[0, 0], [0.028 * H, 0.004 * H], [0.052 * H, 0.05 * H], [0.05 * H, 0.08 * H], [0.024 * H, 0.1 * H], [0.03 * H, 0.118 * H], [0, 0.12 * H]], 16).pop(); }
        else { const la = k.g(this.lapis); la.push(0, y + 0.02 * H, 0, Math.PI / 2 - 0.25, 0.5, 0, H * 0.11).begin(35); sign(la, 'feather', 0.1); la.pop(); la.push(0, y + 0.0195 * H, 0, Math.PI / 2 - 0.25, 0.5, 0, H * 0.11, H * 0.11, -H * 0.11); sign(la, 'feather', 0.05); la.pop(); }
      }, beam.root);
      p.root.position.x = s * A;
      return p;
    });
    const setTilt = (t: number): void => { beam.root.rotation.z = t * 0.3; for (const p of pans) p.root.rotation.z = -t * 0.3; };
    return { root: base.root, meshes: [...base.meshes, ...beam.meshes, ...pans.flatMap((p) => p.meshes)], setTilt, pans: pans.map((p) => p.root) };
  }
  pots(o: { count: number; radius: number; seed: number }): PropPart {
    return this.part('pots', (k) => {
      const g = lime(k, o.seed), r = rng(o.seed), shapes: P2[][] = [
        [[0.05, 0], [0.16, 0.14], [0.21, 0.36], [0.19, 0.55], [0.11, 0.66], [0.1, 0.72], [0.135, 0.77], [0.115, 0.775], [0.08, 0.7], [0, 0.62]],
        [[0.13, 0], [0.15, 0.02], [0.25, 0.16], [0.27, 0.28], [0.2, 0.4], [0.15, 0.43], [0.18, 0.48], [0.155, 0.485], [0.12, 0.42], [0, 0.3]],
        [[0.03, 0], [0.09, 0.2], [0.135, 0.5], [0.14, 0.72], [0.085, 0.86], [0.07, 0.96], [0.095, 1.0], [0.075, 1.005], [0.055, 0.94], [0, 0.85]],
        [[0.1, 0], [0.115, 0.015], [0.12, 0.05], [0.2, 0.13], [0.235, 0.2], [0.215, 0.2], [0.18, 0.14], [0, 0.07]]];
      for (let i = 0; i < o.count; i++) {
        const a = i * 2.4 + r(), q = o.radius * Math.sqrt((i + 0.3) / o.count) * 0.92, prof = shapes[Math.floor(r() * 4)], s = lerp(0.72, 1.2, r()), lies = r() < 0.18, kind = r(), clay: V3 = kind < 0.6 ? [0.72, 0.4, 0.24] : kind < 0.8 ? [0.9, 0.72, 0.48] : [0.42, 0.52, 0.52], top = prof[6]?.[1] ?? prof[4][1], trim = r() < 0.6;
        g.push(Math.sin(a) * q, lies ? Math.max(...prof.map((p) => p[0])) * s * 1.0 : 0, Math.cos(a) * q, lies ? Math.PI / 2 : (r() - 0.5) * 0.06, r() * TAU, 0, s);
        const n = prof.length, rows: (readonly [number, number])[] = [], cs: V3[] = [];
        prof.forEach((p, j) => { rows.push(p); const v = p[1] / top; cs.push(j >= n - 2 ? [0.1, 0.08, 0.07] : trim && v > 0.42 && v < 0.75 ? [BLUE, RED, CREAM][i % 3] : clay); });
        g.begin(50).grid(18, n - 1, (u, j, p) => { const A = ((u % 18) / 18) * TAU, w = 1 + 0.02 * Math.sin(A * 2 + i), l = lerp(0.62, 1.05, smooth(0, 0.3, rows[j][1])) * lerp(0.86, 1.06, hash3(u % 18, j, i)); g.tint(cs[j][0] * l, cs[j][1] * l, cs[j][2] * l); p[0] = Math.sin(A) * rows[j][0] * w; p[1] = rows[j][1]; p[2] = Math.cos(A) * rows[j][0] * w; });
        // lines scratched and painted by the potter, sometimes two handles
        dye(g, DARK, 1.6); if (n > 9) { const m = prof[3]; g.begin(50).lathe([[m[0] * 1.004, m[1] - 0.012], [m[0] * 1.02, m[1]], [m[0] * 1.0, m[1] + 0.012]], 18); }
        if (kind < 0.35 && n > 9 && !lies) for (const e of [-1, 1]) { dye(g, clay, 0.9); g.begin(60).tube(spline([[e * prof[4][0] * 0.95, prof[4][1], 0], [e * (prof[4][0] + 0.075), prof[4][1] + 0.03, 0], [e * (prof[3][0] + 0.05), (prof[3][1] + prof[4][1]) / 2, 0], [e * prof[3][0] * 0.98, prof[3][1], 0]], 3), 0.014, 5, false); }
        g.pop();
      }
      dye(g, [0.72, 0.4, 0.24]); for (let i = 0; i < o.count * 2; i++) { const a = r() * TAU, q = o.radius * Math.sqrt(r()), s = lerp(0.04, 0.11, r()); g.push(Math.sin(a) * q, 0.008, Math.cos(a) * q, 0, r() * 6).push(0, 0, 0, -Math.PI / 2 + (r() - 0.5) * 0.3).begin(20); plate(g, [[-s, -s * 0.6], [s * 0.7, -s], [s, s * 0.4], [-s * 0.3, s]], 0, 0.014, 0.004); g.pop().pop(); }
    });
  }
  treasure(o: { size: number; seed: number }): PropPart {
    const S = o.size, H = S * 0.32;
    return this.part('treasure', (k) => {
      const au = k.g('gold'), la = k.g(this.lapis), ru = k.g(this.mats.crystal(new Color3(0.4, 0.03, 0.02), 0.12)), r = rng(o.seed), sd = o.seed % 53;
      const top = (x: number, z: number) => { const q = Math.hypot(x, z) / (S / 2), e = 1 + 0.16 * noise3(x * 2 / S, 1, z * 2 / S, sd); return H * Math.pow(Math.max(0, 1 - Math.pow(q / e, 1.5)), 1.1) * (0.9 + 0.2 * noise3((x * 6) / S, 2, (z * 6) / S, sd)); };
      const c = clamp(S * 0.025, 0.032, 0.06);
      au.begin(24).grid(34, 11, (i, j, p) => { const a = ((i % 34) / 34) * TAU, t = 1 - j / 11, q = (S / 2) * t * (1 + 0.12 * noise3(Math.sin(a) * 1.5, 1, Math.cos(a) * 1.5, sd) * t), x = Math.sin(a) * q, z = Math.cos(a) * q, bump = j ? c * 0.9 * (hash3(i % 34, j, sd) - 0.5) : 0; au.tint(lerp(0.42, 0.9, hash3(i % 34, j, 9))); p[0] = x; p[1] = j ? top(x, z) + bump : 0; p[2] = z; });
      const N = Math.min(130, Math.round(46 + S * 30));
      for (let i = 0; i < N; i++) { const a = r() * TAU, q = (S / 2) * Math.sqrt(r()) * 1.0, x = Math.sin(a) * q, z = Math.cos(a) * q, e = 0.05 * S, y = Math.max(0.004, top(x, z)), n = 7, R = c * lerp(0.8, 1.25, r()); au.tint(lerp(0.8, 1.05, r())).push(x, y + 0.004, z, (top(x, z - e) - top(x, z + e)) / (2 * e) * 0.8 * -1 + (r() - 0.5) * 0.7, r() * 6, (r() - 0.5) * 0.8).begin(25).lathe([[R, 0], [R * 0.93, c * 0.2], [0, c * 0.2]], n).pop(); }
      const spot = (d: number): V3 => { const a = r() * TAU, q = (S / 2) * d, x = Math.sin(a) * q, z = Math.cos(a) * q; return [x, top(x, z), z]; }, u = clamp(S * 0.16, 0.12, 0.42);
      for (let i = 0; i < 3; i++) { const [x, y, z] = spot(0.3 + i * 0.2); au.tint(1).push(x, y, z, r() * 0.9, r() * 6, r() * 0.7, u).begin(45).lathe([[0.32, 0], [0.3, 0.06], [0.07, 0.16], [0.06, 0.4], [0.13, 0.46], [0.33, 0.62], [0.42, 1], [0.39, 1], [0.28, 0.66], [0, 0.55]], 16).pop(); }
      for (let i = 0; i < 2; i++) { const [x, y, z] = spot(0.45); au.tint(0.95).push(x, y + u * 0.1, z, 1.2 + r() * 0.5, r() * 6, 0, u).begin(45).lathe([[0, 0], [0.5, 0.06], [0.62, 0.16], [0.58, 0.17], [0.46, 0.1], [0, 0.05]], 22).pop(); }
      for (let i = 0; i < 12; i++) { const [x, y, z] = spot(Math.sqrt(r()) * 0.95), m = i % 2 ? la : ru, R = u * lerp(0.1, 0.2, r()); m.tint(1).push(x, y + R * 0.3, z, r(), r() * 6, r()).begin(8).lathe([[0, -R], [R * 0.9, 0], [R * 0.6, R * 0.5], [0, R * 0.55]], 7).pop(); }
      // golden face looking out of the heap, a bangle, a rod
      const X = -S * 0.06, Z = -S * 0.16; for (const e of [au, la]) e.push(X, top(X, Z) + u * 0.32, Z, 0.5, 0.35, 0.16, u * 0.36); au.tint(1); la.tint(1); kingFace(au, 32, 14, [[0.03, 0.03, 0.05], [1, 1, 1], [0.03, 0.03, 0.04], [0.85, 0.7, 0.6]]); nemes(au, la, au, { seg: 18, rows: 9, lap: 5, to: -1.8 }); for (const e of [au, la]) e.pop();
      for (let i = 0; i < 4; i++) { const [x, y, z] = spot(0.35 + r() * 0.5), p: V3[] = []; for (let j = 0; j <= 16; j++) { const a = ((j % 16) / 16) * TAU; p.push([Math.sin(a) * u * 0.3, 0, Math.cos(a) * u * 0.3]); } (i & 1 ? la : au).tint(1).push(x, y + u * 0.08, z, r() - 0.5, 0, r() - 0.5).begin(60).tube(p, u * 0.05, 6).pop(); }
    });
  }
  farPyramid(o: { base: number; height: number; seed: number }): PropPart {
    const { base: B, height: H, seed } = o;
    return this.part('farPyramid', (k) => {
      const g = k.g('sandstone').offset(0, 0), rows = 22, n = 10, sd = seed % 61;
      for (let f = 0; f < 4; f++) {
        g.push(0, 0, 0, 0, (f * Math.PI) / 2).begin(22);
        // robbed courses below, smooth casing left near the top
        for (let j = 0; j < rows; j++) {
          const a = j / rows, b = (j + 1) / rows, cased = a > 0.76, half = (t: number) => (B / 2) * (1 - t);
          g.grid(n, 2, (i, q, p) => {
            const u = (i / n) * 2 - 1, y = q === 0 ? a : q === 1 ? (cased ? (a + b) / 2 : b) : b, out = q === 0 ? half(a) : q === 1 ? (cased ? half((a + b) / 2) : half(a) - (half(a) - half(b)) * 0.25) : half(b), edge = Math.abs(u) > 0.99, gap = edge || cased ? 0 : B * 0.006 * noise3(u * 4, j * 0.9, f * 5, sd) * (q === 2 ? 0 : 1), l = cased ? 1.25 : lerp(0.72, 1.06, hash3(i, j, f + sd)) * (q === 1 ? 1.12 : 0.92);
            g.tint(l * 1.12, l * 1.02, l * 0.88); p[0] = u * out; p[1] = y * H; p[2] = -(out + gap + (cased ? B * 0.004 : 0) * (b < 0.99 ? 1 : 0));
          }, true);
        }
        g.pop();
      }
      const r = rng(seed); for (let i = 0; i < 26; i++) { const f = Math.floor(r() * 4), s = B * lerp(0.008, 0.022, r()), u = (r() - 0.5) * B, d = B / 2 + r() * B * 0.02; g.tint(0.95, 0.86, 0.72).push(0, 0, 0, 0, (f * Math.PI) / 2).push(u, s * 0.2, -d, r(), r() * 3, r() * 0.5).begin(25).box(s * 1.4, s, s, { bevel: s * 0.12, ao: 0.2 }).pop().pop(); }
      g.tint(1);
    });
  }

  // ───────────── beyond the first list ─────────────

  /** colossal head lying on its cheek, half sunk; about size wide, .8 size high */
  brokenHead(o: { size: number; seed: number }): PropPart {
    const S = o.size, R = S * 0.36;
    return this.part('brokenHead', (k) => {
      const g = fine(lime(k, o.seed)), r = rng(o.seed), hue = lerp(0.9, 1, r()); dye(g, [LIME[0] * hue, LIME[1] * hue * 0.95, LIME[2] * hue * 0.88]);
      const [a, b, c] = [g.r, g.g, g.b];
      g.push(S * 0.02, R * 0.92, 0, 0.12, 0.42, 0.85).push(0, 0, 0, 0, 0, 0, R);
      kingFace(g, 72, 32, [[0.45, 0.4, 0.36], [0.98, 0.9, 0.78], [0.5, 0.42, 0.36], [0.84, 0.58, 0.45]]); g.tint(a, b, c); nemes(g, g, g, { seg: 32, rows: 14, lap: 0, beard: false, snake: r() < 0.5 });
      // rough break under the chin
      g.tint(a * 0.8, b * 0.78, c * 0.74).begin(24).grid(18, 4, (i, j, p) => { const A = ((i % 18) / 18) * TAU, q = [1.18, 0.8, 0.45, 0][j === 4 ? 3 : Math.min(3, j)] * (j === 4 ? 0 : 1), n = 0.16 * noise3(i % 18, j * 2.1, 3, o.seed % 40); p[0] = Math.sin(A) * q * 1.05; p[1] = -0.93 - (j ? 0.16 : 0) - n * (j ? 1 : 0.2); p[2] = 0.3 + Math.cos(A) * q * 0.45; }, true);
      g.pop().pop(); dye(g, LIME);
      for (let i = 0; i < 8; i++) { const s = lerp(0.05, 0.15, r()) * S, A = r() * TAU; g.push(Math.sin(A) * S * 0.6, s * 0.25, Math.cos(A) * S * 0.45, r(), r() * 3, r()); stone(g, s, s * 0.7, s * 0.85, r, { chip: 1.4, cap: 40 }); g.pop(); }
    });
  }
  /** ceiling slab w along x, d along z, .24 thick; origin at the centre of its UNDERSIDE, dark blue with golden stars */
  starCeiling(o: { w: number; d: number; seed: number }): PropPart {
    const { w, d } = o;
    return this.part('starCeiling', (k) => {
      const g = lime(k, o.seed), au = k.g('gold'), r = rng(o.seed), nx = Math.max(1, Math.round(w / 2.2)), nz = Math.max(1, Math.round(d / 2.2));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { g.push(((i + 0.5) / nx - 0.5) * w, 0.125, ((j + 0.5) / nz - 0.5) * d); stone(g, w / nx - 0.01, 0.23, d / nz - 0.01, r, { cap: 70, bevel: 0.014, ao: 0, chip: 0.4 }); g.pop(); }
      // painted plaster, here and there it has come off
      const step = clamp(Math.sqrt((w * d) / 260), 0.42, 0.8), mx = Math.max(1, Math.round((w - 0.3) / step)), mz = Math.max(1, Math.round((d - 0.3) / step)), sx = (w - 0.3) / mx, sz = (d - 0.3) / mz, lost = (x: number, z: number) => noise3(x * 0.55, 3, z * 0.55, o.seed % 47) > 0.42;
      const bx = Math.ceil(w / 0.9), bz = Math.ceil(d / 0.9);
      for (const e of [g, au]) e.push(0, 0, 0, Math.PI / 2); // drawing plane: +z points down
      for (let i = 0; i < bx; i++) for (let j = 0; j < bz; j++) { const x0 = (i / bx - 0.5) * w, y0 = (j / bz - 0.5) * d, x1 = x0 + w / bx, y1 = y0 + d / bz; if (lost((x0 + x1) / 2, (y0 + y1) / 2)) continue; const l = lerp(0.75, 1.05, r()); g.begin(30).grid(1, 1, (u, v, p) => { const q = l * lerp(0.86, 1.08, hash3(i + u, j + v, 3)); g.tint(0.07 * q, 0.13 * q, 0.34 * q); p[0] = u ? x1 : x0; p[1] = v ? y1 : y0; p[2] = 0.006; }); }
      for (let i = 0; i < mx; i++) for (let j = 0; j < mz; j++) { const x = -w / 2 + 0.15 + (i + (j & 1 ? 0.75 : 0.25)) * sx, y = -d / 2 + 0.15 + (j + 0.5) * sz; if (lost(x, y) || r() < 0.05) continue; const R = Math.min(sx, sz) * 0.33; au.tint(lerp(0.75, 1.05, r())).push(x, y, 0.005, 0, 0, (r() - 0.5) * 0.35); au.begin(20); const rim = Array.from({ length: 10 }, (_, e) => { const A = Math.PI / 2 + (e / 10) * TAU, q = R * (e & 1 ? 0.4 : 1); return au.v(Math.cos(A) * q, Math.sin(A) * q, 0.002); }), mid = au.v(0, 0, 0.026); rim.forEach((e, q) => au.tri(e, rim[(q + 1) % 10], mid)); au.pop(); }
      dye(g, OCHRE, 0.9); for (const [len, q, ry] of [[w, d, 0], [d, w, Math.PI / 2], [w, d, Math.PI], [d, w, -Math.PI / 2]] as const) { g.push(0, 0, 0, 0, 0, ry); stroke(g, [[-len / 2 + 0.03, q / 2 - 0.09, 0.055], [len / 2 - 0.03, q / 2 - 0.09, 0.055]], 0.004, 0.024); g.pop(); }
      for (const e of [g, au]) e.pop();
    });
  }
  /** beam over a doorway with the winged sun on both sides and a cavetto above; origin at the centre of its underside */
  wingedLintel(o: { width: number; height: number; depth: number; seed: number }): PropPart {
    const { width: W, height: H, depth: D, seed } = o;
    return this.part('wingedLintel', (k) => {
      const g = lime(k, seed), au = k.g('gold'), r = rng(seed), hc = H * 0.34, h = H - hc, fl = hc * 0.36;
      g.push(0, h / 2, 0); stone(g, W, h, D, r, { cap: 200, bevel: 0.025, ao: 0.1 }); g.pop();
      for (const f of [-1, 1]) { for (const e of [g, au]) e.push(0, h * 0.54, f * (D / 2), 0, f < 0 ? Math.PI : 0); wingedSun(k, seed, W * 0.44, Math.min(h * 0.54, W * 0.24), Math.min(0.06, h * 0.08)); for (const e of [g, au]) e.pop(); }
      cavetto(k, W / 2, D / 2, h, hc, seed, fl, hc * 0.36);
    });
  }
  /** painted plaster panel with figures in profile, .1 thick, faces -z; origin at the bottom centre of its BACK */
  wallPainting(o: { w: number; h: number; seed: number }): PropPart {
    const { w, h, seed } = o;
    return this.part('wallPainting', (k) => {
      const g = lime(k, seed), t = k.g('glyphs'), r = rng(seed); for (const e of [g, t]) e.push(0, 0, 0, 0, Math.PI);
      dye(g, LIME, 0.8); g.push(0, h / 2, 0.03).begin(30).box(w, h, 0.06, { bevel: 0.015, ao: 0.2 }).pop();
      const nx = Math.max(4, Math.round(w / 0.45)), ny = Math.max(4, Math.round(h / 0.45)), Z = 0.066, off = (x: number, y: number) => smooth(0.3, 0.62, noise3(x * 0.8, y * 0.8, 1, seed % 59) + 0.35 * smooth(0.5, 0.05, y / h) * noise3(x * 2, y * 2, 4, seed % 59));
      g.begin(60).grid(nx, ny, (i, j, p) => { const x = (i / nx - 0.5) * (w - 0.05), y = 0.025 + (j / ny) * (h - 0.05), q = off(x, y), l = 0.9 + 0.12 * noise3(x * 1.7, y * 1.7, 9); g.tint(lerp(1.04, 0.66, q) * l, lerp(0.94, 0.56, q) * l, lerp(0.74, 0.44, q) * l); p[0] = x; p[1] = y; p[2] = Z - q * 0.012; });
      const band = (y: number, hw: number, c: V3) => { const n = Math.max(1, Math.round(w / 1.4)); for (let i = 0; i < n; i++) { const a = (i / n - 0.5) * (w - 0.1), b = ((i + 1) / n - 0.5) * (w - 0.1), q = off((a + b) / 2, y); if (q > 0.85) continue; dye(g, c, lerp(1, 0.6, q)); stroke(g, [[a, y, hw], [b, y, hw]], Z - 0.004, Z + 0.006); } };
      const dado = h * 0.14, top = h * 0.88; band(dado, h * 0.012, RED); band(dado + h * 0.026, h * 0.009, OCHRE); band(dado - h * 0.03, h * 0.012, BLUE); band(top, h * 0.01, OCHRE);
      // row of flowers above, zigzag of water in the dado
      const m = Math.max(3, Math.round(w / (h * 0.09))); for (let i = 0; i < m; i++) { const x = ((i + 0.5) / m - 0.5) * (w - 0.12), y = top + h * 0.055, s = h * 0.034; if (off(x, y) > 0.7) continue; dye(g, [BLUE, RED, GREEN][i % 3], lerp(0.75, 1, r())); plate(g, [[x - s * 0.3, y - s], [x + s * 0.3, y - s], [x + s, y + s * 0.7], [x + s * 0.45, y + s * 0.5], [x, y + s * 1.1], [x - s * 0.45, y + s * 0.5], [x - s, y + s * 0.7]], Z - 0.004, Z + 0.008); }
      const z: [number, number, number][] = [], nz = Math.round(w / (h * 0.04)); for (let i = 0; i <= nz; i++) z.push([(i / nz - 0.5) * (w - 0.12), dado * 0.45 + (i & 1 ? 1 : -1) * h * 0.012, h * 0.006]); dye(g, BLUE); stroke(g, z, Z - 0.004, Z + 0.004);
      const fh = (top - dado - h * 0.05) * 0.84, y0 = dado + h * 0.036, n = Math.max(1, Math.floor((w - 0.2) / (fh * 0.62))), pitch = (w - 0.2) / n, god = Math.floor(n / 2);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.1 + (i + 0.5) * pitch, dir = i < god ? 1 : -1; if (off(x, h * 0.5) > 0.93) continue;
        g.push(x - dir * fh * 0.05, y0, Z - 0.004, 0, 0, 0, dir * fh, fh, 1); figure(g, i === god ? (seed & 1 ? 'falcon' : 'jackal') : KINDS[(i + seed) % KINDS.length], 0.016, r); g.pop();
        if (pitch > fh * 0.6 && i < n - 1) { const cw = fh * 0.11, ch = fh * 0.4, cx = x + pitch / 2, cy = y0 + fh * 0.66; t.tint(1.02, 0.96, 0.84); text(t, cw, ch, seed + i, 1, 2, (a, b, p) => { p[0] = cx + (a - 0.5) * cw; p[1] = cy + b * ch; p[2] = Z + 0.002; }); }
      }
      for (const e of [g, t]) e.pop();
    });
  }
  /** sand blown against a wall: the wall stands at z = 0, the drift runs out towards -z and to both sides; hides the foot of the wall */
  sandDrift(o: { width: number; height: number; depth: number; seed: number }): PropPart {
    const { width: W, height: H, depth: D } = o, sd = o.seed % 67;
    return this.part('sandDrift', (k) => {
      const nx = clamp(Math.round(W / 0.3), 12, 70), nz = clamp(Math.round(D / 0.22), 8, 24);
      k.g('sand').tint(1).begin(70).grid(nx, nz, (i, j, p) => {
        const u = (i / nx) * 2 - 1, v = j / nz, wob = 1 + 0.22 * noise3(u * 2.2, sd, 3, 5), rim = (1 - Math.pow(Math.abs(u), 2.4)) * wob, y = H * Math.max(0, rim) * Math.pow(1 - v, 1.7) * (0.85 + 0.3 * noise3(u * 3.1, v * 2, 7, sd));
        const e = Math.min(1, (1 - v) * 4) * Math.min(1, (1 - Math.abs(u)) * 6), l = lerp(0.94, 1.04, noise3(u * 3, v * 3, 1, sd) * 0.5 + 0.5);
        k.g('sand').tint(l); p[0] = (u * W) / 2; p[1] = lerp(-0.06, y + 0.015, e); p[2] = lerp(0.15, -D * lerp(0.55, 1, Math.max(0, rim) * 0.8), v);
      });
    });
  }
}
