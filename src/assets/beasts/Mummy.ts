// A dead man in torn linen: dry limbs under winding bands with loose ends, a broken collar of gold and enamel, two dim lights in the skull.
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { type Col, type Field, Geo, type V3 } from '../NinaSculpt';
import { E, G, L, field } from './flesh';
import { noise3 } from '../Geometry';
import { type Design, GLOSS, GOLD, type Joint, PI, Puppet, ROUGH, Sculpt, abs, add, carve, clamp, cos, dim, hypot, lerp, max, min, mix, norm, onto, ribbon, sin, smooth, sub, tube } from './Creatures';
import { type M3, hump, sm } from './rig';

const J: Joint[] = [], put = (name: string, parent: number, at: V3): number => J.push({ name, parent, at }) - 1;
const HIPS = put('hips', -1, [0, 0.95, 0]), SPINE = put('spine', HIPS, [0, 1.05, 0]), CHEST = put('chest', SPINE, [0, 1.22, 0]), NECK = put('neck', CHEST, [0, 1.49, -0.005]), HEAD = put('head', NECK, [0, 1.59, 0.01]);
const SH: V3 = [0.185, 1.415, 0], EL: V3 = add(SH, norm([0.13, -0.72, 0.62]), 0.29), WR: V3 = add(EL, norm([-0.03, -0.42, 0.9]), 0.27), ARM: number[] = [], LEG: number[] = [];
const flip = (p: V3, s: number): V3 => [p[0] * s, p[1], p[2]];
for (const s of [1, -1]) { const a = put('upper', CHEST, flip(SH, s)), b = put('fore', a, flip(EL, s)); put('hand', b, flip(WR, s)); ARM.push(a); }
for (const s of [1, -1]) { const a = put('thigh', HIPS, [0.095 * s, 0.92, 0]), b = put('shin', a, [0.095 * s, 0.5, 0.012]); put('foot', b, [0.095 * s, 0.085, -0.012]); LEG.push(a); }
/** loose ends: where they hang, from which joint, length and width */
const ENDS: readonly { at: V3; on: number; len: number; wide: number }[] = [
  { at: add(flip(WR, 1), [0.03, -0.02, -0.05]), on: ARM[0] + 1, len: 0.46, wide: 0.055 }, { at: add(flip(WR, -1), [-0.025, -0.02, -0.09]), on: ARM[1] + 1, len: 0.33, wide: 0.05 }, { at: add(flip(EL, -1), [-0.02, -0.03, 0]), on: ARM[1], len: 0.4, wide: 0.06 },
  { at: [0.13, 0.98, 0.05], on: HIPS, len: 0.5, wide: 0.07 }, { at: [-0.1, 1.0, -0.08], on: HIPS, len: 0.42, wide: 0.06 }, { at: [0.045, 1.66, -0.085], on: HEAD, len: 0.36, wide: 0.05 }, { at: [-0.13, 0.52, 0.03], on: LEG[1], len: 0.3, wide: 0.05 }, { at: [0.02, 1.3, -0.115], on: CHEST, len: 0.38, wide: 0.06 },
];
const TIE = J.length; ENDS.forEach((e, i) => put('end' + i, e.on, e.at));

/** the bone a place belongs to, for bands that wind round it */
const LINES: readonly (readonly [V3, V3, number])[] = [[[0, 0.8, 0], [0, 1.47, 0], 0.115], [[0, 1.47, 0], [0, 1.9, 0.02], 0.085], [SH, EL, 0.048], [EL, add(WR, sub(WR, EL), 0.3), 0.036], [[0.095, 0.95, 0], [0.095, 0.5, 0.01], 0.07], [[0.095, 0.5, 0.01], [0.095, 0, -0.01], 0.045]];
const AXES = LINES.map(([p, q, r]) => { const d = sub(q, p), l = hypot(d[0], d[1], d[2]); return { p, u: [d[0] / l, d[1] / l, d[2] / l] as V3, l, r }; }); // worked out once, wind() is asked very often
const hash = (i: number, j: number): number => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
interface Wind { /** height over the skin */ h: number; /** 0 at the edge of the band on top, 1 at the far edge */ f: number; id: number; bare: number }
const wind = (x0: number, y: number, z: number): Wind => {
  const x = abs(x0); let best = 9, k = 0, s = 0, a = 0;
  for (let i = 0; i < AXES.length; i++) {
    const { p, u, l, r } = AXES[i], vx = x - p[0], vy = y - p[1], vz = z - p[2], t = clamp(vx * u[0] + vy * u[1] + vz * u[2], 0, l), ex = vx - u[0] * t, ey = vy - u[1] * t, ez = vz - u[2] * t, w = Math.sqrt(ex * ex + ey * ey + ez * ez) - r;
    if (w < best) { best = w; k = i; s = t; a = Math.atan2(i < 2 ? x0 : ex, ez + (abs(u[2]) > 0.3 ? ey : 0)); }
  }
  const side = x0 < 0 ? 7 : 0, W = k === 1 ? 0.044 : k ? 0.047 : 0.058, tilt = (k === 1 ? 0.6 : 0.42) * W * sin(a + k * 1.7 + side) + 0.35 * W * sin(2 * a + k + side * 0.4), c = (s + tilt) / W + side * 0.37, i = Math.floor(c), f = c - i, id = hash(i + side * 3, k), n = noise3(x0 * 7 + 3, y * 7, z * 7, 11), bare = smooth(0.3, 0.42, n + (id - 0.5) * 0.25) * (k === 1 ? smooth(1.78, 1.7, y) : 1);
  return { h: (0.003 + 0.0115 * (1 - f) * smooth(0, 0.1, f) + 0.005 * (id - 0.5)) * (1 - bare) - 0.006 * bare, f, id, bare };
};
function build(k: number): { solid: Sculpt; glow: Geo } {
  const g = new Sculpt(), glow = new Geo();
  const man = field([
    E([0, 0.94, -0.005], [0.142, 0.1, 0.1], 0.05), E([0, 1.09, 0.0], [0.108, 0.15, 0.08], 0.06), E([0, 1.3, 0.0], [0.146, 0.19, 0.108], 0.05), E([0.07, 1.33, 0.045], [0.07, 0.09, 0.06], 0.05), L([0.05, 1.435, -0.01], [0.185, 1.42, 0], 0.05, 0.055, 0.05), L([0, 1.42, -0.01], [0, 1.6, 0.012], 0.05, 0.043, 0.04),
    L([0.095, 0.92, 0], [0.095, 0.5, 0.012], 0.083, 0.054, 0.04), L([0.095, 0.5, 0.012], [0.095, 0.1, -0.012], 0.052, 0.036, 0.03), E([0.095, 0.375, -0.026], [0.042, 0.11, 0.042], 0.03), E([0.095, 0.505, 0.03], [0.042, 0.046, 0.035], 0.02), L([0.095, 0.05, -0.045], [0.105, 0.036, 0.13], 0.042, 0.03, 0.03),
    L(SH, EL, 0.05, 0.036, 0.035), E(EL, [0.038, 0.038, 0.038], 0.02), L(EL, WR, 0.037, 0.025, 0.02), L(WR, add(WR, norm([-0.02, -0.3, 0.95]), 0.08), 0.026, 0.034, 0.02),
    E([0, 1.712, 0.008], [0.083, 0.1, 0.102], 0.03), E([0, 1.635, 0.045], [0.048, 0.042, 0.056], 0.03), E([0.044, 1.68, 0.06], [0.026, 0.02, 0.03], 0.02),
  ], [G([0.033, 1.703, 0.105], [0.021, 0.016, 0.03], -0.03), G([0.036, 1.732, 0.098], [0.026, 0.009, 0.02], 0.008), G([0, 1.642, 0.112], [0.024, 0.0115, 0.03], -0.026), G([0, 1.676, 0.108], [0.008, 0.016, 0.012], 0.009), G([0.055, 1.655, 0.07], [0.014, 0.025, 0.025], -0.012), G([0.05, 1.24, 0.1], [0.05, 0.012, 0.05], -0.006), G([0.05, 1.29, 0.1], [0.05, 0.012, 0.05], -0.006), G([0, 1.13, 0.08], [0.05, 0.06, 0.04], -0.016)]);
  const body: Field = (x, y, z) => { const d = man(x, y, z); return abs(d) > 0.045 ? d : max(d - wind(x, y, z).h * (y > 1.66 && z > 0.05 ? smooth(0.75, 1.5, hypot((abs(x) - 0.033) / 0.024, (y - 1.703) / 0.019)) : 1), 0.004 - y); };
  const linen: Col = [0.52, 0.385, 0.225], old: Col = [0.25, 0.165, 0.09], skin: Col = [0.05, 0.03, 0.02], soot: Col = [0.03, 0.022, 0.016];
  // ── who carries the skin ──
  const armAt = (p: V3): [number, number] => { const q: V3 = [abs(p[0]), p[1], p[2]]; let best = 9, t = -1; for (const [i, [a, b]] of ([[SH, EL], [EL, WR]] as const).entries()) { const d = sub(b, a), l = hypot(d[0], d[1], d[2]), v = sub(q, a), s = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / l, c = clamp(s, i ? 0 : -0.1, i ? 0.4 : l), e = hypot(v[0] - (d[0] * c) / l, v[1] - (d[1] * c) / l, v[2] - (d[2] * c) / l); if (e < best) { best = e; t = i * 0.29 + s; } } return [best, t]; };
  const weights = (p: V3): [number, number][] => {
    const s = p[0] > 0 ? 0 : 1, [far, t] = armAt(p), a = smooth(0.11, 0.065, far) * smooth(-0.045, 0.06, t) * smooth(0.09, 0.14, abs(p[0]) + max(0, p[2]) * 0.6), out: [number, number][] = [];
    const leg = smooth(0.97, 0.85, p[1]) * (1 - a), right = smooth(-0.035, 0.035, p[0]), rest = 1 - a - leg, y = p[1], up = [smooth(0.99, 1.09, y), smooth(1.15, 1.27, y), smooth(1.46, 1.52, y), smooth(1.55, 1.63, y - max(0, p[2]) * 0.35)];
    out.push([HIPS, rest * (1 - up[0])], [SPINE, rest * up[0] * (1 - up[1])], [CHEST, rest * up[1] * (1 - up[2])], [NECK, rest * up[2] * (1 - up[3])], [HEAD, rest * up[3]]);
    const e = smooth(0.24, 0.34, t), w = smooth(0.53, 0.58, t); out.push([ARM[s], a * (1 - e)], [ARM[s] + 1, a * e * (1 - w)], [ARM[s] + 2, a * e * w]);
    const kn = smooth(0.57, 0.44, y), an = smooth(0.13, 0.07, y); for (const [q, sh] of [[0, right], [1, 1 - right]] as const) out.push([LEG[q], leg * sh * (1 - kn)], [LEG[q] + 1, leg * sh * kn * (1 - an)], [LEG[q] + 2, leg * sh * kn * an]);
    return out;
  };
  carve(g, body, [-0.38, -0.02, -0.2], [0.38, 1.86, 0.46], 0.0138 * k, {
    tile: 0.11, ao: 0.03, w: weights, surf: () => ROUGH,
    col: (p, _, open) => {
      const w = wind(...p), dirt = noise3(p[0] * 4, p[1] * 4 + 9, p[2] * 4, 5) * 0.5 + 0.5; let c = lerp(old, linen, clamp(0.1 + 0.95 * w.id + 0.5 * (dirt - 0.4) - 0.35 * smooth(0.5, 0, p[1]))); c = dim(c, 1.12 - 0.86 * smooth(0.62, 0.98, w.f) - 0.3 * smooth(0.1, 0, w.f)); c = lerp(c, skin, w.bare);
      const eye = hypot((abs(p[0]) - 0.033) / 0.024, (p[1] - 1.703) / 0.019), mouth = hypot(p[0] / 0.028, (p[1] - 1.642) / 0.014); if (p[2] > 0.05) c = lerp(c, soot, max(smooth(1.25, 0.7, eye), smooth(1.2, 0.7, mouth)));
      return dim(c, 0.3 + 0.8 * open);
    },
  });
  // ── fingers: dry bones with nails ──
  for (const [i, s] of [1, -1].entries()) for (let f = 0; f < 5; f++) {
    const a = add(WR, norm([-0.02, -0.3, 0.95]), f === 4 ? 0.035 : 0.085), x = f === 4 ? -0.03 : (f - 1.5) * 0.017, l = f === 4 ? 0.055 : [0.082, 0.094, 0.09, 0.07][f], pts = [0, 0.25, 0.5, 0.75, 1].map((t): V3 => flip([a[0] + x * (1 + 0.6 * t), a[1] - 0.006 - 0.03 * t - 0.035 * t * t, a[2] + l * t * (f === 4 ? 0.8 : 1)], s));
    tube(g, pts, [0.0105, 0.009, 0.0098, 0.0075, 0.002], 7, (t) => (t > 0.85 ? [0.09, 0.07, 0.05] : dim(skin, 1.3 + 0.5 * sin(t * 12))), [[ARM[i] + 2, 1]], 0.16);
  }
  for (const s of [1, -1]) for (let i = 0; i < 4; i++) { const x = s * (0.004 + i * 0.0075); tube(g, [[x, 1.655, 0.1 - i * 0.0035], [x, 1.646, 0.1025 - i * 0.004]], [0.0036, 0.002], 5, () => [0.32, 0.25, 0.15], [[HEAD, 1]]); }
  g.as(ROUGH);
  // ── loose ends ──
  ENDS.forEach((e, i) => {
    const c = norm([e.at[0] * 3, 0, e.at[2] + 0.001]), pts: V3[] = [], nor: V3[] = [], N = 9;
    for (let q = 0; q <= N; q++) { const t = q / N, off = 0.012 + 0.022 * sin(t * 5 + i) * t + 0.02 * t; pts.push(add([e.at[0] + 0.018 * sin(t * 4 + i * 2) * t, e.at[1] - e.len * t, e.at[2]], c, off)); nor.push(norm(add(c, [0.35 * sin(t * 6 + i), 0, 0.35 * cos(t * 5 + i * 1.3)]))); }
    ribbon(g, pts, nor, (t) => e.wide * (1 - 0.25 * t) * (t > 0.93 ? 0.55 : 1) * (0.9 + 0.2 * hash(i, Math.round(t * N))), (t, s) => dim(lerp(old, linen, 0.35 + 0.5 * hash(i, 3)), (0.8 - 0.35 * t) * (1 - 0.25 * s * s)), [[TIE + i, 1]], 0.16, 3);
  });
  g.as(ROUGH);
  // ── gold: a broad collar with a piece broken out, a brow band, a bracelet ──
  const R = (x: number, y: number, z: number): number => hypot(x, (y - 1.51) * 1.05, z * 0.9), collar: Field = (x, y, z) => { const d = man(x, y, z), r = R(x, y, z); return max(d - 0.0215, 0.006 - d, r - 0.182 - 0.05 * smooth(0.3, 0.9, sin(Math.atan2(x, z) * 3 + 1.1)) * -1, 0.077 - r, y - 1.5, 0.05 - (hypot(x + 0.13, y - 1.36, z - 0.1) + 0.012 * sin(y * 160))); };
  const gold: Col = [0.95, 0.62, 0.22], lapis: Col = [0.02, 0.055, 0.26], jade: Col = [0.03, 0.27, 0.23], ring = (p: V3): number => Math.floor(R(...p) / 0.0165);
  carve(g, collar, [-0.24, 1.26, -0.2], [0.24, 1.54, 0.22], 0.0085 * k, { tile: 0.2, ao: 0.02, w: weights, surf: (p) => (ring(p) % 2 ? GLOSS : GOLD), col: (p, _, open) => { const r = R(...p) / 0.0165, i = Math.floor(r), f = r - i, bead = 0.6 + 0.4 * abs(sin(Math.atan2(p[0], p[2]) * (20 + i * 3))); return dim(i % 2 ? dim(i % 4 === 1 ? jade : lapis, bead) : gold, (0.35 + 0.65 * smooth(0, 0.18, f) * smooth(1, 0.82, f)) * (0.45 + 0.6 * open)); } });
  carve(g, (x, y, z) => { const d = man(x, y, z); return max(d - 0.0165, 0.004 - d, abs(y - 1.768 + z * 0.18) - 0.011); }, [-0.13, 1.7, -0.14], [0.13, 1.83, 0.15], 0.0085 * k, { tile: 0.2, ao: 0.02, w: [[HEAD, 1]], surf: () => GOLD, col: (_, __, o) => dim(gold, 0.55 + 0.5 * o) });
  { const d = norm(sub(WR, EL)), q = (t: number): V3 => flip(add(EL, d, t), -1); tube(g, [0.17, 0.172, 0.19, 0.208, 0.21].map(q), [0.034, 0.045, 0.047, 0.044, 0.032], 18, (t, a) => (abs(t - 0.5) < 0.2 && sin(a * 9) > 0 ? [0.4, 0.05, 0.03] : gold), [[ARM[1] + 1, 1]]); g.as(GOLD); }
  // ── eyes ──
  for (const s of [1, -1]) { const q = onto(man, [s * 0.033, 1.703, 0.1], -0.0015); tube(glow, [-1, -0.8, -0.45, 0, 0.45, 0.8, 1].map((t): V3 => [q[0], q[1] + 0.0095 * t, q[2]]), [-1, -0.8, -0.45, 0, 0.45, 0.8, 1].map((t) => 0.0005 + 0.0095 * Math.sqrt(1 - t * t)), 12, () => [1, 1, 1], [[HEAD, 1]]); }
  return { solid: g, glow };
}

// numbers of the pose
const HX = 0, HY = 1, HZ = 2, PITCH = 3, YAW = 4, ROLL = 5, SP = 6, SPR = 7, CP = 8, CY = 9, CR = 10, NP = 11, HP = 12, HYW = 13, HR = 14, LIE = 15, FLAT = 16, HAND = 17, FOOT = 25, SIZE = 33;
/** hand: place from the chest, tilt of the hand; foot: offset, tilt */
class MummyRig extends Puppet {
  private readonly m: M3 = [0, 0, 0]; private readonly e: M3 = [0, 0, 0]; private swing = 0; private swingV = 0;
  constructor(nodes: ConstructorParameters<typeof Puppet>[1]) { super(J, nodes, SIZE, 0.2); }
  protected compose(dt: number): void {
    const p = this.p, T = this.time, up = smooth(0, 1, this.awake), v = this.speed, rate = v < 0.05 && abs(this.turn) < 0.3 ? 0 : max(0.42 + 0.34 * v, 0.8 * v) + 0.12 * abs(this.turn), haste = smooth(1.1, 2.2, v), go = smooth(0.06, 0.6, v), w = 2 * PI * this.phase, br = sin(T * 1.1) * up;
    this.phase = (this.phase + rate * dt) % 1;
    // the right leg steps, the left one is dragged after it: the body falls on to one side and heaves itself up again
    const lean = sin(w - 0.5) * go;
    p[HY] = -0.035 * up - 0.03 * go - 0.035 * haste + 0.022 * cos(2 * w) * go; p[HX] = 0.03 * lean; p[PITCH] = 0.05 * up + 0.07 * go; p[ROLL] = 0.05 * lean; p[YAW] = 0.1 * sin(w + 0.4) * go;
    p[SP] = 0.04 * up + 0.012 * br; p[SPR] = -0.05 * lean + 0.03 * up; p[CP] = 0.07 * up; p[CY] = -0.14 * sin(w + 0.4) * go + this.turn * 0.04; p[CR] = -0.05 * lean;
    p[NP] = 0.05 * up - 0.1 * go; p[HP] = -0.12 * up - this.lookP * 0.7 + 0.03 * br; p[HYW] = this.lookY * 0.7 + 0.05 * sin(T * 0.7) * up; p[HR] = 0.16 * up + 0.05 * lean + 0.03 * sin(T * 2.3) * up;
    for (let s = 0; s < 2; s++) {
      const k = s ? -1 : 1, a = HAND + s * 4, bob = sin(T * 1.3 + s * 1.9) * up; // arms crossed on the breast in the grave, stretched out when awake
      p[a] = mix(-k * 0.075, k * (0.15 + 0.02 * bob), up); p[a + 1] = mix(0.13 - s * 0.03, 0.23 + 0.03 * bob + 0.03 * lean * k - 0.05 * s, up); p[a + 2] = mix(0.165 + s * 0.035, 0.47 - 0.05 * s + 0.02 * bob, up); p[a + 3] = mix(0.35, -0.12 + 0.14 * bob, up);
      const f = FOOT + s * 4, drag = s === 1 ? 1 : 0; this.stride(s, s * 0.5, 0.62 - 0.06 * haste + 0.08 * drag, rate, k * 0.095, 0, 0.085 * (1 - 0.82 * drag), this.m); p[f] = this.m[0] + k * 0.015 * up + drag * -0.02 * go; p[f + 1] = this.m[1]; p[f + 2] = this.m[2] - 0.05 * drag * go; p[f + 3] = 0.35 * drag * go * smooth(-0.05, -0.25, this.m[2]) - 0.25 * (1 - drag) * go * smooth(0.02, 0.09, this.m[1]);
    }
    this.shine = 0.04 + 0.5 * up * (0.8 + 0.2 * sin(T * 3.1) * sin(T * 7.3));
    this.action();
    this.swingV += (-this.swing * 26 - this.swingV * 3.5 - v * 3 - (this.t - this.last) * 40 * (this.act === 'swipe' ? 1 : 0)) * min(dt, 0.04); this.swing = clamp(this.swing + this.swingV * min(dt, 0.04), -0.8, 0.8); this.last = this.t;
  }
  private last = 0;
  private action(): void {
    const p = this.p, t = this.t, hands = (k: number, x: number, y: number, z: number, r: number): void => { for (let s = 0; s < 2; s++) { const a = HAND + s * 4; p[a] = mix(p[a], (s ? -1 : 1) * x, k); p[a + 1] = mix(p[a + 1], y + (s ? 0.03 : 0), k); p[a + 2] = mix(p[a + 2], z, k); p[a + 3] = mix(p[a + 3], r, k); } };
    switch (this.act) {
      case 'rear': { // wakes: a shudder, the arms open, the head falls back in a moan
        const open = sm(0.1, 0.55, t), moan = hump(t, 0.35, 0.55, 0.75, 1), sh = hump(t, 0, 0.1, 0.25, 0.45) * sin(t * 90) * 0.02;
        const keep = 1 - open; for (let s = 0; s < 2; s++) { const a = HAND + s * 4, k = s ? -1 : 1; p[a] = mix(p[a], -k * 0.075, keep); p[a + 1] = mix(p[a + 1], 0.13 - s * 0.03, keep); p[a + 2] = mix(p[a + 2], 0.165 + s * 0.035, keep); }
        hands(moan * 0.7, 0.36, 0.2, 0.36, -0.4); p[CP] -= 0.22 * moan; p[HP] -= 0.35 * moan; p[CY] += sh * 4; p[HR] += sh * 5; this.shine += 1.2 * moan;
        break;
      }
      case 'swipe': { // both arms high over the head, then down on her
        const up = sm(0.04, 0.4, t) * (1 - sm(0.46, 0.58, t)), hit = sm(0.46, 0.58, t) * (1 - sm(0.72, 1, t));
        hands(up, 0.15, 0.7, 0.16, -0.5); hands(hit, 0.12, -0.12, 0.46, 0.5); p[SP] += -0.16 * up + 0.24 * hit; p[CP] += -0.22 * up + 0.3 * hit; p[HP] += 0.1 * up - 0.35 * hit; p[HY] += 0.02 * up - 0.09 * hit; p[HZ] += -0.05 * up + 0.12 * hit; p[HR] *= 1 - max(up, hit); p[FOOT + 2] += 0.2 * hit; this.shine += 1.4 * up + 0.8 * hit;
        break;
      }
      case 'hit': { const u = hump(t, 0, 0.2, 0.25, 1); p[CP] -= 0.25 * u; p[CY] += 0.35 * u; p[HP] -= 0.3 * u; p[HR] += 0.25 * u; p[HZ] -= 0.05 * u; p[HAND + 1] += 0.12 * u; p[HAND + 5] -= 0.1 * u; break; }
      case 'fall': { // over like a plank, a while on the back, then up again as stiff as a board
        const down = sm(0, 0.1, t) * 0.12 + clamp((t - 0.06) / 0.3) ** 2 * 0.88, back = sm(0.6, 0.93, t), l = down * (1 - back), jolt = hump(t, 0.35, 0.38, 0.39, 0.46);
        p[LIE] = l; p[HY] -= 0.1 * hump(t, 0, 0.1, 0.15, 0.3); p[HP] = mix(p[HP], 0.12 - 0.3 * jolt, l); p[HR] = mix(p[HR], 0.3, l * (1 - back)); hands(l * 0.9, 0.3, 0.02 + 0.2 * jolt, 0.3 * (1 - l) + 0.1, 0.4); hands(hump(t, 0.55, 0.68, 0.9, 1), 0.13, 0.2, 0.52, -0.1);
        this.shine *= 1 - 0.93 * sm(0.1, 0.3, t) * (1 - sm(0.5, 0.62, t)); this.shine += 2 * hump(t, 0.52, 0.62, 0.9, 1);
        break;
      }
      case 'dead': { // the knees give way, it folds forwards and what was held by the linen turns to dust
        const buck = sm(0, 0.24, t), over = sm(0.2, 0.5, t), dust = sm(0.45, 1, t), twist = hump(t, 0, 0.12, 0.2, 0.4);
        p[HY] = mix(p[HY] - 0.42 * buck, -0.95 + 0.105, over); p[HZ] = mix(0.08 * buck, 0.12, over); p[PITCH] = mix(p[PITCH] - 0.15 * twist, 1.5, over); p[ROLL] = 0.12 * over; p[SP] = mix(p[SP] + 0.15 * buck, 0.02, over); p[CP] = mix(p[CP], 0.03, over); p[HP] = mix(-0.5 * twist, -0.15, over); p[HR] = 0.5 * over; p[HYW] = 0.6 * over; p[NP] = 0.05;
        hands(twist, 0.4, 0.3, 0.15, -0.8); hands(over, 0.27, 0.22, 0.06, 0); p[FLAT] = dust;
        for (let s = 0; s < 2; s++) { const f = FOOT + s * 4; p[f + 1] = mix(p[f + 1], 0.02, buck); p[f + 2] = mix(p[f + 2], -0.3 * buck - 0.5 * over - 0.06 * s, buck); p[f + 3] = 1.1 * buck; }
        this.shine *= 1 - sm(0.3, 0.6, t);
        break;
      }
    }
  }
  protected solve(): void {
    const p = this.p, l = p[LIE] * (PI / 2), dn = p[LIE], H = 0.95 + p[HY];
    this.plant(HIPS, p[HX], H * cos(l) + 0.115 * sin(l), p[HZ] - H * sin(l), p[PITCH] * (1 - dn) - l, p[YAW], p[ROLL]);
    const flat = 1 - 0.72 * p[FLAT]; this.scale(HIPS, 1 + 0.12 * p[FLAT], 1, flat); this.bend(SPINE, p[SP] * (1 - dn), 0, p[SPR]); this.bend(CHEST, p[CP] * (1 - dn), p[CY], p[CR]); this.bend(NECK, p[NP], p[HYW] * 0.3, 0); this.bend(HEAD, p[HP], p[HYW] * 0.7, p[HR]);
    for (let s = 0; s < 2; s++) {
      const k = s ? -1 : 1, a = HAND + s * 4, j = ARM[s], h = this.from3(CHEST, p[a], p[a + 1], p[a + 2], this.m), q = this.from3(CHEST, k * 0.75, -0.9, -0.25, this.e), c = this.P[CHEST]; this.reach(j, j + 1, j + 2, h[0], h[1], h[2], q[0] - c[0], q[1] - c[1], q[2] - c[2]); this.bend(j + 2, p[a + 3], 0, 0);
      const f = FOOT + s * 4, g = LEG[s], b = this.from3(HIPS, k * 0.1, -0.865, 0, this.e), prone = max(dn, sm(0.3, 0.9, p[PITCH] / 1.5) * 0.92); this.reach(g, g + 1, g + 2, mix(k * 0.095 + p[f], b[0], prone), mix(0.085 + p[f + 1], max(0.06, b[1]), prone), mix(-0.012 + p[f + 2], b[2], prone), k * 0.15, 0.1 + dn, 1 - dn); this.level(g + 2, mix(p[f + 3], -l + 0.35 * dn + 1.2 * (prone - dn), prone), k * 0.12, 0);
    }
    // ends that are longer than their height lie on the floor
    ENDS.forEach((e, i) => { const lying = max(dn, p[FLAT], sm(0.5, 1.2, p[PITCH])), air = 0.07 * sin(this.time * 1.7 + i * 1.9) + 0.05 * sin(this.time * 3.9 + i), rest = Math.acos(clamp((this.P[TIE + i][1] - 0.012) / e.len, 0, 1)), a = max(-this.swing * (0.6 + 0.1 * (i % 4)) - (e.at[2] < 0 ? 0.05 : 0) + air * (1 - lying), rest); this.level(TIE + i, a, (0.8 * sin(i * 2.4) + 0.3) * smooth(0.1, 0.8, rest), air * 0.7 * (1 - lying)); });
  }
}
export const MUMMY: Design = {
  joints: J, build, puppet: (n) => new MummyRig(n), feet: LEG.map((h) => h + 2), grain: 'linen', deep: 1.3, rough: [0.62, 0.34, 0.22, 0.95], glow: new Color3(0.55, 1.5, 0.75), bounds: [[-1.1, -0.1, -2], [1.1, 2.4, 2]],
};
