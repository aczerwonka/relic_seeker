// The guard of the tomb: a figure of black stone and gold, 3.2 m tall, with the head of a jackal and a long crescent axe.
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { type Col, type Field, Geo, type V3, type Weights, box, mirrorX } from '../NinaSculpt';
import { mulberry32 } from '../NinaMaterials';
import { E, G, L, field } from './flesh';
import { BASE, type Design, GOLD, type Joint, PI, Puppet, Sculpt, abs, add, carve, clamp, cos, cross, dim, hypot, lerp, max, min, mix, norm, onto, ribbon, sin, smooth, strip, sub, tube } from './Creatures';
import { type M3, type Q, euler, hump, mul, sm } from './rig';

const J: Joint[] = [], put = (name: string, parent: number, at: V3): number => J.push({ name, parent, at }) - 1, flip = (p: V3, s: number): V3 => [p[0] * s, p[1], p[2]];
const HIPS = put('hips', -1, [0, 1.44, 0]), SPINE = put('spine', HIPS, [0, 1.6, 0]), CHEST = put('chest', SPINE, [0, 1.84, 0]), NECK = put('neck', CHEST, [0, 2.38, -0.02]), HEAD = put('head', NECK, [0, 2.53, 0]);
const SH: V3 = [0.45, 2.25, -0.01], EL: V3 = add(SH, norm([0.16, -0.76, 0.6]), 0.56), WR: V3 = add(EL, norm([-0.05, -0.4, 0.9]), 0.52), ARM: number[] = [], LEG: number[] = [];
for (const s of [1, -1]) { const a = put('upper', CHEST, flip(SH, s)), b = put('fore', a, flip(EL, s)); put('hand', b, flip(WR, s)); ARM.push(a); }
for (const s of [1, -1]) { const a = put('thigh', HIPS, [0.2 * s, 1.4, 0]), b = put('shin', a, [0.2 * s, 0.79, 0.03]); put('foot', b, [0.2 * s, 0.17, -0.03]); LEG.push(a); }
/** the axe hangs on no hand: the hands hold on to it */
const AXE = put('axe', -1, [0, 0, 0]), WAVE = put('wave', -1, [0, 0, 0]);
const band = (v: number, at: number, half: number): number => half - abs(v - at);
/** where the overhead blow lands, see NATURE */ const FRONT = 1.9;

const stone: Col = [0.05, 0.05, 0.058], gold: Col = [0.92, 0.58, 0.19], bronze: Col = [0.5, 0.3, 0.12];
function build(k: number): { solid: Sculpt; glow: Geo; crack: Geo } {
  const g = new Sculpt(), glow = new Geo(), crack = new Geo(), rnd = mulberry32(3232), C = 0.029 * k;
  /** a piece of black stone */
  const part = (f: Field, lo: V3, hi: V3, w: Weights | ((p: V3) => Weights), cell = C): Field => { g.as(GOLD); carve(g, f, lo, hi, cell, { tile: 0.9, ao: 0.07, w, col: (_, __, o) => dim(stone, 0.3 + 0.8 * o) }); return f; };
  /** both sides at once for arms and legs */
  const pair = (f: Field, lo: V3, hi: V3, joints: readonly [number, number], cell = C): void => [1, -1].forEach((s, i) => { part((x, y, z) => f(x * s, y, z), s > 0 ? lo : [-hi[0], lo[1], lo[2]], s > 0 ? hi : [-lo[0], hi[1], hi[2]], [[joints[i], 1]], cell); });
  // ── inlays of gold ──
  /** ring round the axis d through c, laid on the stone */
  const hoop = (f: Field, c: V3, d: V3, r: number, half: number, w: Weights | ((p: V3) => Weights), high = 0.012, n = 32): void => { const x = norm(cross(d, abs(d[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1])), y = cross(x, d); strip(g, f, (t, v) => { const a = t * 2 * PI, u = add([x[0] * sin(a), x[1] * sin(a), x[2] * sin(a)], y, cos(a)); return [add(add(c, d, v), u, r), [-u[0], -u[1], -u[2]]]; }, n, half, high, gold, w); };
  /** the same on both arms or legs, `at` metres down the bone a → b */
  const cuffs = (f: Field, a: V3, b: V3, joints: readonly [number, number], list: readonly (readonly [number, number])[]): void => [1, -1].forEach((s, i) => { const A = flip(a, s), d = norm(sub(flip(b, s), A)); for (const [at, half] of list) hoop((x, y, z) => f(x * s, y, z), add(A, d, at), d, 0.24, half, [[joints[i], 1]], 0.012, 22); });
  // ── kilt: pleats round the hips, an apron of gold bars in front ──
  const waist = (y: number): number => clamp((1.57 - y) / 0.66), kilt: Field = (x, y, z) => { const t = waist(y), a = Math.atan2(x, z), w = mix(0.245, 0.4, t ** 0.8), d = mix(0.175, 0.33, t ** 0.85), q = hypot(x / w, z / d), pleat = 0.012 * abs(sin(a * 17 + 3 * t)) * smooth(0, 0.25, t) * smooth(0.25, 0.5, abs(a)); return max((q - 1) * min(w, d) + pleat, y - 1.57, 0.91 + 0.05 * smooth(0.3, 0, abs(a)) * -1 - y); };
  const apron: Field = box([0, 1.2, 0.0], [0.1, 0.34, 0.05], 0.02), skirt: Field = (x, y, z) => { const t = waist(y), zz = z - mix(0.175, 0.35, t ** 0.85); return min(kilt(x, y, z), apron(x / (0.9 + 0.55 * t), y, zz)); };
  const kiltW = (p: V3): Weights => { const l = 0.62 * smooth(1.42, 0.95, p[1]), r = smooth(-0.14, 0.14, p[0]); return [[HIPS, 1 - l], [LEG[0], l * r], [LEG[1], l * (1 - r)]]; };
  part(skirt, [-0.5, 0.8, -0.42], [0.5, 1.62, 0.46], kiltW); const UP: V3 = [0, 1, 0], IN: V3 = [0, 0, -1];
  hoop(skirt, [0, 1.52, 0], UP, 0.6, 0.036, kiltW, 0.014, 40); hoop(skirt, [0, 0.955, 0], UP, 0.6, 0.024, kiltW, 0.012, 48);
  const half = (y: number): number => 0.096 * (0.9 + 0.55 * waist(y)); for (let i = 0; i < 6; i++) { const y = 1.435 - i * 0.082, h = half(y) - 0.026; strip(g, skirt, (t, v) => [[mix(-h, h, t), y + v, 0.6], IN], 8, 0.024, 0.011, i % 2 ? bronze : gold, kiltW); }
  for (const s of [1, -1]) strip(g, skirt, (t, v) => { const y = mix(1.475, 0.92, t); return [[s * (half(y) - 0.011) + v, y, 0.6], IN]; }, 14, 0.0085, 0.012, gold, kiltW);
  // ── trunk ──
  const belly = part(field([E([0, 1.7, 0], [0.215, 0.235, 0.155], 0.06), E([0, 1.6, 0], [0.21, 0.1, 0.15], 0.05)], [G([0, 1.72, 0.16], [0.012, 0.14, 0.05], -0.014), G([0.1, 1.67, 0.15], [0.09, 0.011, 0.05], -0.011), G([0.1, 1.77, 0.15], [0.09, 0.011, 0.05], -0.011)]), [-0.28, 1.46, -0.22], [0.28, 1.98, 0.22], [[SPINE, 1]]);
  const chest = field([E([0, 2.06, -0.005], [0.325, 0.31, 0.2], 0.08), E([0.145, 2.13, 0.115], [0.165, 0.125, 0.095], 0.05), L([0.1, 2.33, -0.03], [0.4, 2.27, -0.02], 0.1, 0.125, 0.09), E([0.2, 2.0, -0.12], [0.17, 0.24, 0.1], 0.08), L([0, 2.3, -0.03], [0, 2.46, -0.02], 0.13, 0.11, 0.06), E([0, 1.86, 0], [0.24, 0.12, 0.165], 0.06)], [G([0, 2.12, 0.22], [0.014, 0.12, 0.06], -0.016), G([0.15, 2.0, 0.2], [0.14, 0.014, 0.06], -0.014), G([0, 2.05, -0.22], [0.018, 0.25, 0.06], -0.02)]);
  part(chest, [-0.62, 1.7, -0.32], [0.62, 2.52, 0.34], [[CHEST, 1]]); hoop(chest, [0, 1.875, 0], UP, 0.6, 0.022, [[CHEST, 1]], 0.012, 40);
  const yoke: Field = (x, y, z) => min(chest(x, y, z), hypot(abs(x) - SH[0], (y - SH[1]) * 1.07, z - SH[2]) - 0.15);
  for (const [r, h] of [[0.2, 0.03], [0.265, 0.022], [0.322, 0.022], [0.385, 0.028]]) strip(g, yoke, (t, v) => { // rows of the broad collar: as far from the neck as they lie apart
    const a = t * 2 * PI; let p: V3 = [sin(a) * r, 2.34, cos(a) * r]; for (let k = 0; k < 14; k++) { p = onto(yoke, p, 0, 2); const e: V3 = [p[0], (p[1] - 2.44) * 1.08, p[2] * 0.85], q = (r + v) / (hypot(...e) || 1); p = [e[0] * q, 2.44 + (e[1] * q) / 1.08, (e[2] * q) / 0.85]; } const d = norm(sub([0, 2.15, 0], p)); return [add(p, d, -0.02), d];
  }, 44, h, 0.014, gold, [[CHEST, 1]]);
  { // the winged sun on the breast
    const q: V3[] = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * 2 * PI; q.push([0.052 * sin(a), 2.03 + 0.052 * cos(a), 0]); } const at = q.map((p) => { const o = onto(chest, [p[0], p[1], 0.2], 0.008); return o; }); tube(g, at, at.map(() => 0.012), 8, () => gold, [[CHEST, 1]]);
    for (const s of [1, -1]) for (let r = 0; r < 3; r++) { const l = Array.from({ length: 7 }, (_, i): V3 => { const t = i / 6; return onto(chest, [s * (0.065 + t * (0.2 - r * 0.045)), 2.045 - r * 0.03 + 0.05 * sin(t * 2.2) - t * 0.03 * r, 0.2], 0.006); }); tube(g, l, [0.008, 0.013, 0.013, 0.012, 0.01, 0.008, 0.002], 6, () => gold, [[CHEST, 1]]); } g.as(GOLD);
  }
  // ── head of a jackal under a striped cloth ──
  const skull = field([E([0, 2.665, 0.02], [0.128, 0.13, 0.165], 0.05), L([0, 2.645, 0.12], [0, 2.585, 0.455], 0.088, 0.044, 0.05), L([0, 2.6, 0.12], [0, 2.548, 0.4], 0.066, 0.034, 0.03), E([0.062, 2.7, 0.12], [0.045, 0.032, 0.07], 0.03), E([0, 2.6, 0.462], [0.032, 0.027, 0.026], 0.015), L([0, 2.42, -0.03], [0, 2.6, -0.02], 0.115, 0.12, 0.05)], [G([0.09, 2.675, 0.155], [0.028, 0.018, 0.045], -0.024), G([0.06, 2.578, 0.32], [0.05, 0.007, 0.12], -0.013), G([0, 2.7, 0.2], [0.02, 0.04, 0.08], -0.01), G([0.02, 2.602, 0.485], [0.008, 0.008, 0.02], -0.012)]);
  const ears = mirrorX(field([L([0.082, 2.73, -0.03], [0.112, 2.96, -0.045], 0.05, 0.068, 0.03), L([0.112, 2.96, -0.045], [0.135, 3.19, -0.03], 0.068, 0.008, 0.03)], [], false)), ear: Field = (x, y, z) => { const d = ears(x, y, z), a = abs(x), hollow = hypot((a - 0.1 - (y - 2.9) * 0.13) / 0.034, (y - 2.93) / 0.17, (z - 0.035) / 0.055); return max(max(d, abs(z + 0.035) - 0.036), (1 - hollow) * 0.034); };
  const wig = field([E([0, 2.665, -0.05], [0.172, 0.155, 0.16], 0.05), L([0, 2.6, -0.12], [0, 2.32, -0.2], 0.15, 0.11, 0.06), L([0.15, 2.62, -0.03], [0.19, 2.36, 0.1], 0.064, 0.062, 0.05), L([0.19, 2.36, 0.1], [0.165, 2.06, 0.205], 0.062, 0.05, 0.05)]), cloth: Field = (x, y, z) => max(wig(x, y, z), 0.115 - y + 2.62 - 0.4 * max(0, 0.02 - z) - 9 * smooth(0.12, 0.13, abs(x)) - 9 * smooth(2.62, 2.6, y), z - 0.1 - 9 * smooth(2.6, 2.56, y));
  const headF: Field = (x, y, z) => min(skull(x, y, z), ear(x, y, z)), hw = (p: V3): Weights => { const t = smooth(2.42, 2.56, p[1]) * (1 - smooth(0.1, 0.16, p[2]) * smooth(2.5, 2.4, p[1])); return [[CHEST, 1 - t], [HEAD, t]]; };
  part(headF, [-0.24, 2.3, -0.2], [0.24, 3.22, 0.53], [[HEAD, 1]], 0.0195 * k);
  { // folds of the cloth: round ridges, every one gilded on its back
    const fold = (p: V3): number => sin((p[1] + abs(p[0]) * 0.25) * 84); g.as(GOLD); carve(g, (x, y, z) => { const d = cloth(x, y, z); return abs(d) > 0.05 ? d : d - 0.0075 * fold([x, y, z]); }, [-0.3, 1.94, -0.36], [0.3, 2.86, 0.3], 0.0185 * k, { tile: 0.9, ao: 0.05, w: hw, surf: (p) => (fold(p) > 0.1 ? GOLD : BASE), col: (p, _, o) => dim(lerp(stone, gold, smooth(-0.1, 0.3, fold(p))), 0.35 + 0.75 * o) });
  }
  hoop((x, y, z) => min(skull(x, y, z), cloth(x, y, z)), [0, 2.752, -0.03], norm([0, 1, 0.12]), 0.4, 0.016, [[HEAD, 1]], 0.012); for (const s of [1, -1]) {
    hoop(cloth, [s * 0.17, 2.045, 0.195], UP, 0.17, 0.02, [[CHEST, 1]], 0.012, 24);
    strip(g, skull, (t, v) => { const a = t * 2 * PI; return [[s * 0.3, 2.675 + (0.022 + v) * sin(a), 0.165 + (0.05 + v) * cos(a)], [-s, 0, 0]]; }, 26, 0.0055, 0.007, gold, [[HEAD, 1]]); // the painted eye and its tail
    strip(g, skull, (t, v) => [[s * 0.3, 2.668 - 0.035 * t * t + v * (1 - 0.7 * t), 0.115 - 0.075 * t], [-s, 0, 0]], 8, 0.006, 0.007, gold, [[HEAD, 1]]);
  }
  // ── arms ──
  const HD = norm(sub(WR, EL)), upper = field([E(SH, [0.15, 0.14, 0.15], 0.05), L(SH, EL, 0.112, 0.092, 0.05), E(add(SH, norm(sub(EL, SH)), 0.27), [0.115, 0.125, 0.125], 0.05)], [], false), fore = field([E(EL, [0.098, 0.098, 0.098], 0.03), L(EL, WR, 0.098, 0.07, 0.03), E(add(EL, HD, 0.17), [0.108, 0.1, 0.12], 0.05)], [], false);
  pair(upper, [0.24, 1.7, -0.24], [0.74, 2.46, 0.52], [ARM[0], ARM[1]]); cuffs(upper, SH, EL, [ARM[0], ARM[1]], [[0.31, 0.03], [0.375, 0.011]]);
  pair(fore, [0.36, 1.5, 0.18], [0.74, 1.98, 0.95], [ARM[0] + 1, ARM[1] + 1]); cuffs(fore, EL, WR, [ARM[0] + 1, ARM[1] + 1], [[0.2, 0.011], [0.27, 0.032], [0.335, 0.011], [0.4, 0.011], [0.465, 0.032]]);
  { // fists closed round a pole that runs across the palm
    const c = add(WR, HD, 0.075), fist = field([E(c, [0.074, 0.07, 0.085], 0.03), L(WR, c, 0.066, 0.07, 0.03), ...[-1.5, -0.5, 0.5, 1.5].map((i) => L(add(c, [i * 0.034, 0.035, 0.05]), add(c, [i * 0.034, -0.045, 0.062]), 0.026, 0.023, 0.012)), L(add(c, [-0.07, 0.03, 0.0]), add(c, [-0.03, 0.045, 0.075]), 0.027, 0.022, 0.015)], [], false);
    pair(fist, sub(c, [0.17, 0.16, 0.2]), add(c, [0.17, 0.16, 0.18]), [ARM[0] + 2, ARM[1] + 2], 0.021 * k);
  }
  // ── legs ──
  pair(field([L([0.2, 1.4, 0], [0.2, 0.79, 0.03], 0.165, 0.112, 0.05), E([0.205, 1.12, 0.03], [0.145, 0.24, 0.15], 0.06), E([0.2, 0.79, 0.06], [0.1, 0.095, 0.085], 0.04)], [G([0.2, 0.86, 0.17], [0.07, 0.014, 0.05], -0.016)], false), [0.0, 0.62, -0.24], [0.42, 1.62, 0.26], [LEG[0], LEG[1]]);
  const shin = field([L([0.2, 0.79, 0.02], [0.2, 0.17, -0.03], 0.112, 0.075, 0.05), E([0.205, 0.58, -0.045], [0.1, 0.18, 0.105], 0.05), L([0.2, 0.74, 0.085], [0.2, 0.28, 0.045], 0.05, 0.03, 0.05)], [], false), shins: readonly [number, number] = [LEG[0] + 1, LEG[1] + 1];
  pair(shin, [0.04, 0.08, -0.22], [0.36, 0.94, 0.24], shins); cuffs(shin, [0.2, 0.79, 0.02], [0.2, 0.17, -0.02], shins, [[0.09, 0.028], [0.15, 0.01], [0.53, 0.034]]);
  [1, -1].forEach((s, i) => strip(g, (x, y, z) => shin(x * s, y, z), (t, v) => [[s * 0.2 + v, mix(0.63, 0.29, t), 0.3], IN], 12, 0.02, 0.012, gold, [[shins[i], 1]])); g.as(GOLD);
  const toes = field([L([0.2, 0.09, -0.12], [0.205, 0.075, 0.13], 0.09, 0.08, 0.05), E([0.2, 0.14, -0.03], [0.085, 0.11, 0.11], 0.05), ...[0, 1, 2, 3].map((i) => L([0.145 + i * 0.042, 0.055, 0.16], [0.14 + i * 0.048, 0.034, 0.32 - i * 0.022], 0.042 - i * 0.003, 0.03, 0.012))], [], false);
  pair((x, y, z) => max(toes(x, y, z), 0.002 - y), [0.06, -0.04, -0.27], [0.35, 0.3, 0.4], [LEG[0] + 2, LEG[1] + 2], 0.024 * k);
  // ── the axe: its own frame, pole along y, edge towards z ──
  const aw: Weights = [[AXE, 1]]; g.as(GOLD); tube(g, Array.from({ length: 27 }, (_, i): V3 => [0, -1.25 + (i / 26) * 2.4, 0]), Array.from({ length: 27 }, (_, i) => (i === 0 || i === 26 ? 0.004 : i % 6 === 1 ? 0.038 : 0.029)), 10, (t) => (Math.round(t * 26) % 6 === 1 || t > 0.94 || t < 0.06 ? gold : stone), aw, 0.6); g.as(BASE);
  const moon: Field = (_, y, z) => max(hypot(y - 0.78, z - 0.1) - 0.5, 0.47 - hypot(y - 0.78, z + 0.2)), blade: Field = (x, y, z) => { const m = moon(0, y, z), rim = 0.5 - hypot(y - 0.78, z - 0.1), t = 0.006 + 0.03 * smooth(0, 0.17, rim), tang = max(min(abs(y - 0.78) - 0.035, abs(abs(y - 0.78) - 0.27) - 0.026), z - 0.36, -0.03 - z, abs(x) - 0.017); return min(max(m, abs(x) - t), tang); };
  carve(g, blade, [-0.06, 0.2, -0.08], [0.06, 1.36, 0.66], 0.015 * k, { tile: 0.6, ao: 0.02, w: aw, surf: () => GOLD, col: (p, _, o) => { const rim = 0.5 - hypot(p[1] - 0.78, p[2] - 0.1); return dim(lerp(p[2] > 0.27 && rim < 0.075 ? [0.95, 0.8, 0.55] : bronze, gold, band(rim, 0.115, 0.018) > 0 ? 1 : 0), 0.45 + 0.6 * o); } });
  tube(g, [[0, 0.78, -0.02], [0, 0.785, -0.12], [0, 0.76, -0.24], [0, 0.7, -0.33]], [0.03, 0.032, 0.02, 0.002], 8, () => bronze, aw); tube(g, [[0, 1.13, 0], [0, 1.2, 0], [0, 1.27, 0], [0, 1.44, 0]], [0.02, 0.036, 0.03, 0.001], 8, () => gold, aw); tube(g, [[0, -1.24, 0], [0, -1.27, 0], [0, -1.32, 0], [0, -1.35, 0]], [0.03, 0.045, 0.04, 0.002], 8, () => gold, aw); g.as(GOLD);

  // ── eyes and the ring that runs over the floor ──
  for (const s of [1, -1]) { const q = onto(skull, [s * 0.088, 2.675, 0.17], -0.006), n = 7; tube(glow, Array.from({ length: n }, (_, i): V3 => { const t = (i / (n - 1)) * 2 - 1; return [q[0] - s * 0.012 * t + s * 0.002, q[1] - 0.008 * t, q[2] + 0.034 * t]; }), Array.from({ length: n }, (_, i) => { const t = (i / (n - 1)) * 2 - 1; return 0.0008 + 0.0135 * Math.sqrt(max(0, 1 - t * t)); }), 9, () => [1, 1, 1], [[HEAD, 1]]); }
  for (let i = 0; i < 84; i++) { // shards of light that burst out of the slabs
    const a = ((i + (rnd() - 0.5) * 0.7) / 84) * 2 * PI, r = 0.95 + 0.07 * rnd(), h = 0.1 + 0.26 * rnd() ** 2, w = 0.012 + 0.014 * rnd(), d: V3 = [sin(a), 0, cos(a)], b: V3 = [d[0] * r, -0.02, d[2] * r]; tube(glow, [b, add([b[0], h * 0.5, b[2]], d, 0.03), add([b[0], h, b[2]], d, 0.09)], [w, w * 0.7, 0.0005], 4, () => [1, 1, 1], [[WAVE, 1]]);
  }
  { const N = 72, pts = Array.from({ length: N + 1 }, (_, i): V3 => [sin((i / N) * 2 * PI), 0.012, cos((i / N) * 2 * PI)]); ribbon(glow, pts, pts.map((): V3 => [0, 1, 0]), (t) => 0.035 + 0.02 * sin(t * 150), () => [1, 1, 1], [[WAVE, 1]]); }

  // ── cracks: broken lines that fork over the body ──
  const split = (f: Field, p: V3, dir: V3, len: number, wide: number, w: Weights, fork: number): void => {
    const pts: V3[] = [], nor: V3[] = [], step = 0.035; let q = onto(f, p, 0.005), d = norm(dir);
    for (let i = 0; i * step < len; i++) { const e = 0.004, n = norm([f(q[0] + e, q[1], q[2]) - f(q[0] - e, q[1], q[2]), f(q[0], q[1] + e, q[2]) - f(q[0], q[1] - e, q[2]), f(q[0], q[1], q[2] + e) - f(q[0], q[1], q[2] - e)]); pts.push(q); nor.push(n); const t = norm([d[0] + (rnd() - 0.5) * 1.5, d[1] + (rnd() - 0.5) * 1.5, d[2] + (rnd() - 0.5) * 1.5]); if (fork && i > 1 && rnd() < 0.3) split(f, q, [d[0] + (rnd() - 0.5) * 3, d[1] + (rnd() - 0.5) * 3, d[2]], len * 0.45, wide * 0.65, w, fork - 1); q = onto(f, add(q, t, step), 0.005); }
    if (pts.length > 1) ribbon(crack, pts, nor, (t) => wide * (1 - t * 0.9), () => [1, 1, 1], w);
  };
  split(chest, [-0.24, 2.18, 0.2], [0.8, -0.7, 0], 0.5, 0.017, [[CHEST, 1]], 2); split(chest, [0.3, 2.12, 0.15], [-0.5, -1, 0], 0.32, 0.014, [[CHEST, 1]], 2); split(chest, [0.1, 2.25, -0.25], [-0.6, -1, 0], 0.5, 0.017, [[CHEST, 1]], 2); split(belly, [0.08, 1.86, 0.16], [-0.3, -1, 0], 0.3, 0.013, [[SPINE, 1]], 1);
  split(headF, [0.05, 2.76, 0.1], [0.5, -0.6, 0.6], 0.24, 0.009, [[HEAD, 1]], 1); split(headF, [-0.07, 2.66, 0.26], [0, -0.3, 1], 0.16, 0.008, [[HEAD, 1]], 1);
  for (const [i, s] of [1, -1].entries()) {
    const arm = field([L(flip(SH, s), flip(EL, s), 0.118, 0.095, 0.05), E(flip(SH, s), [0.15, 0.14, 0.15], 0.05), E(add(flip(SH, s), norm(sub(flip(EL, s), flip(SH, s))), 0.27), [0.115, 0.125, 0.125], 0.05)], [], false), leg = field([L([0.2 * s, 0.79, 0.02], [0.2 * s, 0.17, -0.03], 0.112, 0.075, 0.05), E([0.205 * s, 0.58, -0.045], [0.1, 0.18, 0.105], 0.05), L([0.2 * s, 0.74, 0.085], [0.2 * s, 0.28, 0.045], 0.05, 0.03, 0.05)], [], false);
    split(arm, add(flip(SH, s), [s * 0.1, 0.05, 0.1]), [0, -1, 0.5], 0.42, 0.015, [[ARM[i], 1]], 2); split(leg, [s * 0.28, 0.62, 0.06], [-s * 0.4, -1, 0.2], 0.3, 0.012, [[LEG[i] + 1, 1]], 1);
  }
  return { solid: g, glow, crack };
}

// numbers of the pose
const HX = 0, HY = 1, HZ = 2, PITCH = 3, YAW = 4, ROLL = 5, SP = 6, SY = 7, CP = 8, CY = 9, NP = 10, HP = 11, HYW = 12, HR = 13, WX = 14, WY = 15, WZ = 16, RX = 17, RY = 18, RZ = 19, SPIN = 20, GR = 21, GL = 22, HOLD = 23, FOOT = 24, SIZE = 32;
/** place and turn of the axe: x y z, pitch, yaw, roll, turn about the pole, where the right and the left hand hold it, does the left hold it */
type Grip = readonly [number, number, number, number, number, number, number, number, number, number];
const WATCH: Grip = [0.66, 1.36, 0.34, 0, 0.5, 0, 0, 0.12, -0.3, 0], GUARD: Grip = [0.1, 1.52, 0.55, 0.2, 0.15, -0.95, 0.5, 0.2, -0.5, 1], HIGH: Grip = [0.05, 2.82, -0.05, -0.75, 0, 0, 0, -0.45, -0.85, 1], DOWN: Grip = [0.03, 0.8, 1.13, 1.83, 0, 0, 0, -0.5, -0.92, 1], RAM: Grip = [0.22, 1.42, 0.85, 1.32, -0.12, 0, 0.6, -0.25, -0.75, 1], ALOFT: Grip = [0.72, 2.35, 0.3, -0.15, 0.4, -0.25, 0, -0.35, -0.6, 0], LOST: Grip = [0.95, 0.05, 0.5, PI / 2, 0.55, 0, PI / 2, -0.2, -0.6, 0];
/** the pole points level to the side `a` (0 = forward), held near its end */
const level = (a: number): Grip => [sin(a) * 1.18, 1.32, 0.12 + cos(a) * 1.18, PI / 2 + 0.05, a, 0, -PI / 2, -0.55, -0.95, 1];
class SentinelRig extends Puppet {
  private readonly m: M3 = [0, 0, 0]; private readonly e: M3 = [0, 0, 0]; private readonly s: Q = [0, 0, 0, 1];
  constructor(nodes: ConstructorParameters<typeof Puppet>[1]) { super(J, nodes, SIZE, 0.24); }
  private grip(to: Grip, k: number): void { if (k > 0) for (let i = 0; i < 10; i++) this.p[WX + i] = mix(this.p[WX + i], to[i], k); }
  protected compose(dt: number): void {
    const p = this.p, T = this.time, up = smooth(0, 1, this.awake), v = this.speed, run = smooth(3.6, 6, v), rate = v < 0.06 && abs(this.turn) < 0.25 ? 0 : max(0.34 + 0.27 * v, 0.47 * min(v, 3)) + 0.12 * abs(this.turn), go = smooth(0.06, 0.8, v), w = 2 * PI * this.phase, br = sin(T * 0.9) * up;
    this.phase = (this.phase + rate * dt) % 1;
    // every step drops the weight on to the leg, then the body rises slowly over it
    const drop = (max(0, cos(2 * w - 0.7)) ** 3) * go; p[HY] = -0.03 * up - 0.05 * go - 0.06 * smooth(1.5, 2.5, v) - 0.06 * drop - 0.07 * run; p[HX] = 0.06 * sin(w - 0.4) * go * (1 - run * 0.5); p[PITCH] = 0.03 * go + 0.2 * run; p[ROLL] = 0.035 * sin(w - 0.4) * go; p[YAW] = 0.13 * cos(w) * go;
    p[SP] = 0.02 * up + 0.05 * drop + 0.1 * run; p[SY] = -0.1 * cos(w) * go; p[CP] = 0.03 * up + 0.008 * br + 0.05 * drop + 0.08 * run; p[CY] = -0.13 * cos(w) * go + this.turn * 0.05 + this.lookY * 0.12;
    p[NP] = 0.03 * up; p[HP] = -(p[PITCH] + p[SP] + p[CP]) * 0.8 + 0.1 * up - this.lookP * 0.6 + 0.04 * drop; p[HYW] = this.lookY * 0.6; p[HR] = 0.02 * br;
    for (let i = 0; i < 10; i++) p[WX + i] = mix(WATCH[i], GUARD[i], up); p[WY] += 0.015 * br - 0.05 * drop; p[WX] += 0.05 * sin(w) * go;
    for (let s = 0; s < 2; s++) { const k = s ? -1 : 1, f = FOOT + s * 4; this.stride(s, s * 0.5, mix(0.64 - 0.05 * smooth(1.5, 2.5, v), 0.44, run), rate, k * 0.2, 0, mix(0.17, 0.3, run), this.m); const lift = smooth(0.02, 0.15, this.m[1]); p[f] = this.m[0] + k * 0.05 * up; p[f + 1] = this.m[1]; p[f + 2] = this.m[2] + (s ? 0.1 : -0.08) * up * (1 - go); p[f + 3] = 0.3 * lift * go * (this.m[2] < 0 ? 1 : -0.7); }
    const rage = this.fury; this.shine = up * (0.9 + 0.9 * rage) + 0.1 * up * sin(T * 4); this.crack = 0.004 + rage * (1.5 + 0.5 * sin(T * 7) + 0.35 * sin(T * 17.3));
    this.action();
  }
  private action(): void {
    const p = this.p, t = this.t;
    switch (this.act) {
      case 'rear': { // stone comes alive: the axe goes up, its foot strikes the floor
        const lift = sm(0.1, 0.42, t) * (1 - sm(0.55, 0.63, t)), low = sm(0.55, 0.63, t) * (1 - sm(0.8, 1, t)), roar = hump(t, 0.24, 0.4, 0.75, 0.95);
        this.grip(ALOFT, lift); this.grip([0.66, 1.36, 0.42, 0, 0.5, 0, 0, 0.12, -0.3, 0], low); p[CP] -= 0.2 * roar; p[HP] -= 0.4 * roar; p[HYW] *= 1 - roar; p[HR] += 0.05 * sin(t * 60) * roar; p[HY] += 0.03 * lift - 0.12 * low; p[SP] += 0.1 * low; this.shine += 2.2 * roar; this.crack += this.fury * 2 * roar;
        break;
      }
      case 'swipe': { // turned far to the right, then the axe sweeps level through everything in front
        const out = sm(0, 0.34, t), go = sm(0.41, 0.6, t), back = sm(0.76, 1, t), a = mix(1.95, -1.55, go), k = out * (1 - back); this.grip(level(a), k);
        p[CY] += k * mix(0.55, -0.6, go); p[SY] += k * mix(0.35, -0.35, go); p[YAW] += k * mix(0.22, -0.25, go); p[SP] += 0.1 * k; p[HY] -= 0.1 * k + 0.05 * hump(t, 0.42, 0.5, 0.55, 0.7); p[HYW] -= k * mix(0.8, -0.75, go); p[HZ] += 0.15 * go * (1 - back); p[FOOT + 6] += 0.3 * go * (1 - back); p[FOOT + 2] -= 0.12 * k; this.shine += 1.6 * hump(t, 0.05, 0.3, 0.5, 0.8);
        break;
      }
      case 'smash': { // the axe rises over the head, hangs there, and comes down on the slabs in front
        const up = sm(0.02, 0.28, t) * (1 - sm(0.385, 0.46, t)), hit = sm(0.385, 0.46, t) * (1 - sm(0.76, 0.98, t)), hang = up * sm(0.26, 0.38, t);
        this.grip(HIGH, sm(0.02, 0.28, t) * (1 - sm(0.8, 1, t))); this.grip(DOWN, hit); p[SP] += -0.14 * up + 0.42 * hit; p[CP] += -0.2 * up - 0.06 * hang + 0.36 * hit; p[HP] += 0.12 * up - 0.45 * hit; p[HY] += 0.05 * up - 0.27 * hit; p[PITCH] += 0.16 * hit; p[HZ] += -0.08 * up + 0.2 * hit; p[HYW] *= 1 - hit; p[CY] *= 1 - max(up, hit); p[SY] *= 1 - max(up, hit); p[FOOT + 6] += 0.42 * hit; p[FOOT + 2] -= 0.2 * hit; this.shine += 2.4 * up + 1.2 * hit;
        break;
      }
      case 'charge': { // lowers the head, scrapes back one foot, then runs with the axe held out
        const u = sm(0, 0.55, t), coil = u * (1 - sm(0.88, 1, t)); this.grip(RAM, u); p[WZ] -= 0.35 * coil; p[HZ] -= 0.2 * coil; p[HY] -= 0.17 * coil; p[SP] += 0.2 * u; p[CP] += 0.14 * u; p[HP] -= 0.18 * u; p[FOOT + 2] -= 0.42 * coil; p[FOOT + 3] += 0.25 * coil; p[FOOT + 6] += 0.2 * coil; this.shine += 2.4 * u;
        break;
      }
      case 'hit': { const u = hump(t, 0, 0.2, 0.3, 1); p[CP] -= 0.08 * u; p[CY] += 0.1 * u; p[HR] += 0.08 * u; p[HP] += 0.06 * u; this.crack += 0.5 * u * this.fury; break; }
      case 'dead': { // the light goes out, it drops on its knees, sways, and falls on its face
        const knees = sm(0.05, 0.3, t), over = clamp((t - 0.5) / 0.3) ** 2, lost = sm(0.12, 0.42, t), sway = hump(t, 0.3, 0.4, 0.45, 0.56), jolt = hump(t, 0.8, 0.83, 0.84, 0.93);
        this.grip(LOST, lost); p[WY] += 0.05 * hump(t, 0.4, 0.44, 0.46, 0.5); p[HY] = mix(p[HY] - 0.72 * knees, -1.44 + 0.3 + 0.03 * jolt, over); p[HZ] = mix(0.15 * knees, 0.45, over); p[PITCH] = mix(-0.08 * sway, 1.46, over); p[SP] = mix(p[SP] + 0.12 * knees, 0, over); p[CP] = mix(p[CP] + 0.2 * knees - 0.15 * sway, 0, over); p[CY] = 0.12 * over; p[SY] = 0; p[HP] = mix(0.35 * knees, -0.2, over); p[HYW] = 0.75 * over; p[HR] = 0.3 * over; p[ROLL] = 0.06 * over; p[HOLD] = 0;
        for (let s = 0; s < 2; s++) { const f = FOOT + s * 4; p[f + 1] = mix(p[f + 1], 0.05, knees); p[f + 2] = mix(p[f + 2], -0.42 - 0.3 * over, knees); p[f + 3] = 1.25 * knees; }
        const out = sm(0.05, 0.75, t); this.shine *= 1 - out; this.crack = (this.crack + 3 * hump(t, 0, 0.08, 0.12, 0.5)) * (1 - sm(0.4, 0.95, t)) + 0.004;
        break;
      }
    }
  }
  protected solve(): void {
    const p = this.p; this.plant(HIPS, p[HX], 1.44 + p[HY], p[HZ], p[PITCH], p[YAW], p[ROLL]); this.bend(SPINE, p[SP], p[SY], 0); this.bend(CHEST, p[CP], p[CY], 0); this.bend(NECK, p[NP], p[HYW] * 0.35, 0); this.bend(HEAD, p[HP], p[HYW] * 0.65, p[HR]);
    this.plant(AXE, p[WX], p[WY], p[WZ], p[RX], p[RY], p[RZ]); const W = this.W[AXE]; mul(W, W, euler(this.s, 0, p[SPIN], 0));
    const drop = this.act === 'dead' ? sm(0.1, 0.25, this.t) : 0, prone = sm(0.4, 1.3, p[PITCH]);
    for (let s = 0; s < 2; s++) {
      const k = s ? -1 : 1, j = ARM[s], hold = s ? p[HOLD] : 1 - drop, h = this.from3(AXE, 0, p[s ? GL : GR], 0, this.m), hx = h[0], hy = h[1], hz = h[2], free = this.from3(CHEST, k * (0.52 + 0.1 * prone), mix(-0.52, 0.35, prone), mix(0.16, 0.1, prone), this.m), x = mix(free[0], hx, hold), y = max(0.08, mix(free[1], hy, hold)), z = mix(free[2], hz, hold), q = this.from3(CHEST, k * 0.8, -0.7, -0.5, this.e), c = this.P[CHEST];
      const S = this.from3(CHEST, k * SH[0], SH[1] - 1.84, SH[2], this.m), dx = x - S[0], dy = y - S[1], dz = z - S[2], l = hypot(dx, dy, dz) || 1, r = max(0.2, l - 0.075) / l; // the pole runs through the fist, not through the wrist
      this.reach(j, j + 1, j + 2, S[0] + dx * r, S[1] + dy * r, S[2] + dz * r, q[0] - c[0], q[1] - c[1], q[2] - c[2]); this.bend(j + 2, 0);
      const f = FOOT + s * 4, g = LEG[s], b = this.from3(HIPS, k * 0.22, -1.25, -0.05, this.e); this.reach(g, g + 1, g + 2, mix(k * 0.2 + p[f], b[0], prone), mix(0.17 + p[f + 1], max(0.12, b[1]), prone), mix(-0.03 + p[f + 2], b[2], prone), k * 0.18, 0.05, 1); this.level(g + 2, mix(p[f + 3], 1.35, prone), k * 0.1, 0);
    }
    this.shine = min(this.shine, 1.9); const r = this.o.wave ?? 0; this.plant(WAVE, 0, 0, FRONT, 0, r, 0); if (r > 0.05) { this.scale(WAVE, r, smooth(0, 0.8, r) * (1.5 - 0.14 * r), r); this.shine = max(this.shine, 1.2); } else this.scale(WAVE, 0.0001, 0.0001, 0.0001);
  }
}
export const SENTINEL: Design = {
  joints: J, build, puppet: (n) => new SentinelRig(n), feet: LEG.map((h) => h + 2), grain: 'stone', deep: 1.2, rough: [0.4, 0.27, 0.2, 0.8], glow: new Color3(2.2, 0.78, 0.1), bounds: [[-7.5, -0.2, -6], [7.5, 4.6, 9.5]],
};
