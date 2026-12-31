// Giant scorpion: plates of dark amber armour, eight legs in two alternating groups of four, pincers, and a tail carried over the back.
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { type Col, type Field, Geo, type V3, type Weights } from '../NinaSculpt';
import { E, G, L, field } from './flesh';
import { noise3 } from '../Geometry';
import { BASE, type Design, GLOSS, type Joint, PI, Puppet, Sculpt, abs, add, carve, clamp, cos, dim, hypot, lerp, max, min, mix, norm, sin, smooth, tube } from './Creatures';
import { type M3, hump, sm } from './rig';

const Y = 0.4, TAIL = [0.22, 0.25, 0.28, 0.32, 0.34, 0.34], TAIL_Z = -0.72;
/** right legs from the front: hip, stand, lengths of the two bones */
const LEGS: readonly { hip: V3; pad: V3; a: number; b: number }[] = [
  { hip: [0.2, 0.36, 0.5], pad: [0.72, 0, 0.98], a: 0.44, b: 0.68 }, { hip: [0.23, 0.36, 0.33], pad: [0.98, 0, 0.55], a: 0.5, b: 0.74 },
  { hip: [0.23, 0.36, 0.15], pad: [1.02, 0, -0.08], a: 0.52, b: 0.78 }, { hip: [0.2, 0.36, -0.02], pad: [0.86, 0, -0.74], a: 0.56, b: 0.84 },
];
const J: Joint[] = [], put = (name: string, parent: number, at: V3): number => J.push({ name, parent, at }) - 1;
const BODY = put('body', -1, [0, Y, 0.2]), ABD = put('abdomen', BODY, [0, Y, 0.18]);
let z = TAIL_Z; const T0 = J.length; TAIL.forEach((l, i) => { put('tail' + i, i ? T0 + i - 1 : ABD, [0, Y + 0.03, z]); z -= l; });
/** per side: arm, elbow, palm, finger, then four legs of hip, knee, tip */
const ARM: number[] = [], LEG: number[] = [];
for (const s of [1, -1]) { const a = put('arm', BODY, [s * 0.17, Y - 0.01, 0.74]), b = put('elbow', a, [s * 0.47, Y + 0.02, 0.9]), c = put('palm', b, [s * 0.42, Y + 0.02, 1.2]); put('finger', c, [s * 0.36, Y + 0.02, 1.4]); ARM.push(a); }
for (const s of [1, -1]) for (const l of LEGS) { // drawn half stretched: up and out to the knee, then down
  const d = norm([l.pad[0] - l.hip[0], 0, l.pad[2] - l.hip[2]]), k: V3 = add(l.hip, [d[0] * 0.8, 0.6, d[2] * 0.8], l.a), t: V3 = add(k, [d[0] * 0.5, -0.866, d[2] * 0.5], l.b), m = (p: V3): V3 => [p[0] * s, p[1], p[2]]; const a = put('hip', BODY, m(l.hip)), b = put('knee', a, m(k)); put('tip', b, m(t)); LEG.push(a);
}
const dark: Col = [0.013, 0.0065, 0.0045], amber: Col = [0.25, 0.082, 0.014], pale: Col = [0.55, 0.27, 0.075];

function build(k: number): { solid: Sculpt; glow: Geo } {
  const g = new Sculpt(), glow = new Geo(), rough = (p: V3, f: number, a: number): number => a * (max(0, noise3(p[0] * f, p[1] * f, p[2] * f, 7) - 0.15));
  /** the edges of a plate let the light through, its middle is nearly black */
  const shell = (p: V3, n: V3, open: number): Col => { const w = noise3(p[0] * 5, p[1] * 5, p[2] * 5, 3) * 0.5 + 0.5, c = lerp(dark, amber, clamp(0.3 * w * w + 0.5 * smooth(0.25, -0.5, n[1]) + 0.25 * smooth(0.55, 0.2, open))); return dim(c, 0.3 + 0.8 * open); };
  // ── head shield: a broad roof with a furrow, eyes on a hump, granules in rows ──
  const roof = field([E([0, 0.41, 0.5], [0.285, 0.125, 0.33], 0.05, -0.04), E([0, 0.36, 0.45], [0.235, 0.12, 0.33], 0.06), E([0.1, 0.42, 0.77], [0.09, 0.06, 0.07], 0.05), E([0, 0.515, 0.6], [0.05, 0.04, 0.075], 0.03)], [G([0, 0.54, 0.38], [0.02, 0.05, 0.16], -0.018), G([0.13, 0.52, 0.42], [0.05, 0.05, 0.17], 0.013), G([0, 0.42, 0.84], [0.035, 0.09, 0.05], -0.03), G([0.19, 0.47, 0.32], [0.05, 0.05, 0.05], -0.01)]);
  const head: Field = (x, y, w) => roof(x, y, w) - rough([abs(x), y, w], 34, 0.008) * smooth(0.36, 0.44, y);
  carve(g, head, [-0.34, 0.2, 0.12], [0.34, 0.6, 0.9], 0.017 * k, { col: shell, w: [[BODY, 1]], surf: () => GLOSS, tile: 0.22, ao: 0.04 });
  // ── seven plates of the back, each one slides over the next ──
  const n = 7, z0 = 0.24, z1 = -0.76, wide = (t: number): number => mix(0.265, 0.13, t ** 2.2) * (0.92 + 0.3 * sin(PI * min(1, t * 1.15 + 0.1))), high = (t: number): number => mix(0.12, 0.085, t) * (0.95 + 0.25 * sin(PI * t));
  const back: Field = (x, y, w) => {
    const t = clamp((z0 - w) / (z0 - z1)), f = t * n, u = f - Math.floor(f), lap = 0.075 * smooth(0.0, 0.9, u) - 0.05 * smooth(0.9, 1, u), top = y > Y - 0.02 ? 1 : 0, W = wide(t) * (1 + lap * (0.4 + 0.6 * top)), H = (top ? high(t) * (1 + lap * 1.5) : 0.095 * (1 - 0.3 * t));
    const a = abs(x) / W, b = abs(y - Y + 0.02) / H, q = (a ** 2.4 + b ** 2.4) ** (1 / 2.4), end = max(z1 - w, w - z0), keel = top * 0.007 * (smooth(0.03, 0, abs(abs(x) - 0.075)) + smooth(0.025, 0, abs(x))) * smooth(0.1, 0.5, u), d = (q - 1) * min(W, H) * 0.85 - keel;
    return end > 0 ? hypot(max(0, d), end) : d;
  };
  carve(g, back, [-0.36, 0.22, -0.82], [0.36, 0.6, 0.3], 0.0165 * k, {
    col: (p, m, open) => { const f = clamp((z0 - p[2]) / (z0 - z1)) * n, u = f - Math.floor(f), rim = smooth(0.62, 0.9, u) * smooth(0.99, 0.92, u), c = shell(p, m, open); return m[1] < -0.2 ? lerp(c, pale, 0.35) : dim(lerp(c, pale, rim * 0.62), 1 - 0.75 * smooth(0.12, 0, u)); },
    w: (p) => { const t = smooth(0.24, 0.02, p[2]); return [[BODY, 1 - t], [ABD, t]]; }, surf: () => GLOSS, tile: 0.22, ao: 0.03,
  });
  // ── tail: five rings with keels, a bulb and the sting ──
  TAIL.slice(0, 5).forEach((l, i) => {
    const a = J[T0 + i].at, r = mix(0.082, 0.07, i / 4), pts: V3[] = [], rs: number[] = [], M = 11; for (let q = 0; q <= M; q++) { const t = q / M; pts.push([0, a[1], a[2] + 0.03 - (l + 0.045) * t]); rs.push(r * (0.5 + 0.62 * sin(PI * clamp(t * 0.9 + 0.07)) ** 0.55) * (q === 0 || q === M ? 0.55 : 1)); }
    tube(g, pts, rs, 20, (t, v) => { const kk = 0.5 + 0.5 * cos(v * 6); return dim(lerp(lerp(dark, amber, 0.25 + i * 0.07), amber, kk * 0.75), (0.3 + 0.8 * smooth(0, 0.14, t) * smooth(1, 0.88, t))); }, [[T0 + i, 1]], 0.22, (t, v) => 1 + (0.13 * max(0, cos(v * 6)) ** 3 - 0.02) * smooth(0, 0.2, t) * smooth(1, 0.8, t) + 0.04 * max(0, cos(v * 6)) * sin(t * 60) * 0.6);
    for (const s of [1, -1]) { const e: V3 = [s * r * 0.55, a[1] + r * 0.72, a[2] - l * 0.82]; tube(g, [e, add(e, [s * 0.008, 0.025, -0.02]), add(e, [s * 0.01, 0.04, -0.045])], [0.014, 0.009, 0.001], 6, () => dark, [[T0 + i, 1]]); }
  });
  g.as(GLOSS);
  {
    const a = J[T0 + 5].at, w: Weights = [[T0 + 5, 1]], bulb = field([E([0, a[1] - 0.012, a[2] - 0.105], [0.082, 0.082, 0.115], 0.03), L([0, a[1], a[2] + 0.02], [0, a[1], a[2] - 0.05], 0.045, 0.05, 0.04), L([0, a[1] + 0.012, a[2] - 0.17], [0, a[1] + 0.03, a[2] - 0.24], 0.045, 0.024, 0.04)], [], false);
    carve(g, bulb, [-0.11, a[1] - 0.12, a[2] - 0.29], [0.11, a[1] + 0.11, a[2] + 0.08], 0.0125 * k, { col: (p, _, open) => dim(lerp(amber, pale, smooth(a[2] - 0.05, a[2] - 0.2, p[2]) * 0.6), 0.4 + 0.7 * open), w, surf: () => GLOSS, tile: 0.22, ao: 0.03 });
    // the sting bends down once the tail is over the back: here that is up
    tube(glow, [[0, a[1] + 0.028, a[2] - 0.225], [0, a[1] + 0.034, a[2] - 0.27], [0, a[1] + 0.028, a[2] - 0.315], [0, a[1] + 0.008, a[2] - 0.355], [0, a[1] - 0.022, a[2] - 0.385]], [0.021, 0.018, 0.0135, 0.008, 0.001], 9, () => [1, 1, 1], w);
    for (const s of [1, -1]) tube(glow, [0, 1, 2, 3, 4, 5].map((i): V3 => { const t = i / 5, v = 0.5 + t * 1.6; return [s * 0.083 * sin(1.25), a[1] - 0.012 + 0.083 * cos(1.25) * (1 - t), a[2] - 0.105 + 0.108 * cos(v)]; }), [0.001, 0.006, 0.008, 0.008, 0.005, 0.001], 6, () => [1, 1, 1], w);
  }
  // ── eyes: a pair on the hump, three small ones at each corner ──
  for (const s of [1, -1]) for (const [x, y, zz, r] of [[0.03, 0.548, 0.63, 0.0125], [0.15, 0.455, 0.795, 0.009], [0.172, 0.448, 0.775, 0.008], [0.192, 0.44, 0.75, 0.007]] as const) tube(glow, [[s * x, y - r, zz], [s * x, y - r * 0.4, zz], [s * x, y + r * 0.4, zz], [s * x, y + r, zz]], [0.001, r * 0.95, r * 0.95, 0.001], 8, () => [1, 1, 1], [[BODY, 1]]);
  // ── jaws ──
  for (const s of [1, -1]) { tube(g, [[s * 0.05, 0.37, 0.72], [s * 0.052, 0.375, 0.82], [s * 0.05, 0.365, 0.89], [s * 0.03, 0.34, 0.935]], [0.03, 0.046, 0.034, 0.002], 10, (t) => lerp(amber, dark, t), [[BODY, 1]]); tube(g, [[s * 0.075, 0.355, 0.83], [s * 0.075, 0.34, 0.9], [s * 0.05, 0.325, 0.935]], [0.018, 0.015, 0.001], 7, () => dark, [[BODY, 1]]); }
  g.as(GLOSS);
  // ── pincers ──
  for (const [i, s] of [1, -1].entries()) {
    const [a, b, c, f] = [0, 1, 2, 3].map((e) => J[ARM[i] + e].at), spike = (p: V3, d: V3, r: number, w: number): void => tube(g, [p, add(p, d, 0.6), add(p, d)], [r, r * 0.65, 0.001], 6, () => dark, [[w, 1]]);
    const bar = (p: V3, q: V3, r0: number, r1: number, w: number): void => { const N = 9; tube(g, Array.from({ length: N + 1 }, (_, e): V3 => { const t = e / N; return [mix(p[0], q[0], t), mix(p[1], q[1], t) + 0.012 * sin(PI * t), mix(p[2], q[2], t)]; }), Array.from({ length: N + 1 }, (_, e) => { const t = e / N; return mix(r0, r1, t) * (0.62 + 0.5 * sin(PI * clamp(t * 0.86 + 0.1))) * (e % N ? 1 : 0.5); }), 14, (t, v) => dim(lerp(dark, amber, 0.3 + 0.6 * max(0, cos(v * 4)) ** 2), 0.4 + 0.7 * sin(PI * clamp(t, 0.08, 0.92))), [[w, 1]], 0.22, (_, v) => 1 + 0.13 * max(0, cos(v * 4)) ** 3); };
    bar(a, b, 0.066, 0.075, ARM[i]); bar(b, c, 0.085, 0.09, ARM[i] + 1);
    for (let e = 0; e < 3; e++) spike([mix(a[0], b[0], 0.35 + e * 0.22), a[1] + 0.06, mix(a[2], b[2], 0.35 + e * 0.22)], [0, 0.035, 0.01], 0.01, ARM[i]);
    for (let e = 0; e < 3; e++) spike([mix(b[0], c[0], 0.3 + e * 0.2) - s * 0.07, b[1] + 0.02, mix(b[2], c[2], 0.3 + e * 0.2)], [-s * 0.045, 0.012, 0.015], 0.013, ARM[i] + 1);
    // the palm: swollen, with keels; the fixed finger curves inwards
    const X = (x: number): number => c[0] + s * x, hand = field([E([X(0.012), c[1], c[2] + 0.13], [0.118, 0.1, 0.165], 0.04), L([X(0), c[1], c[2] + 0.01], [X(0.005), c[1], c[2] + 0.06], 0.05, 0.07, 0.05), L([X(0.055), c[1], c[2] + 0.22], [X(0.062), c[1], c[2] + 0.36], 0.052, 0.034, 0.05), L([X(0.062), c[1], c[2] + 0.36], [X(0.012), c[1], c[2] + 0.5], 0.034, 0.009, 0.03)], [G([X(0.09), c[1] + 0.05, c[2] + 0.13], [0.012, 0.03, 0.12], 0.009), G([X(0.02), c[1] + 0.095, c[2] + 0.13], [0.012, 0.03, 0.12], 0.009), G([X(-0.05), c[1] + 0.08, c[2] + 0.13], [0.012, 0.03, 0.1], 0.007)], false);
    carve(g, (x, y, w) => hand(x, y, w) - rough([x, y, w], 40, 0.007), [c[0] - 0.18, c[1] - 0.145, c[2] - 0.08], [c[0] + 0.18, c[1] + 0.145, c[2] + 0.54], 0.0145 * k, { col: (p, m, o) => lerp(shell(p, m, o), dark, smooth(c[2] + 0.28, c[2] + 0.42, p[2]) * 0.8), w: [[ARM[i] + 2, 1]], surf: () => GLOSS, tile: 0.22, ao: 0.04 });
    tube(g, [[X(-0.05), f[1], f[2] - 0.05], [X(-0.075), f[1], f[2] + 0.02], [X(-0.085), f[1], f[2] + 0.1], [X(-0.07), f[1], f[2] + 0.19], [X(-0.035), f[1], f[2] + 0.26], [X(0.0), f[1], f[2] + 0.3]], [0.02, 0.04, 0.036, 0.03, 0.02, 0.002], 12, (t) => lerp(amber, dark, 0.35 + 0.65 * t), [[ARM[i] + 3, 1]], 0.22, (_, v) => 1 + 0.1 * max(0, cos(v * 3)));
    for (let e = 0; e < 5; e++) { const t = e / 5; spike([X(mix(-0.05, -0.04, t)), f[1], f[2] + 0.05 + t * 0.17], [s * 0.028, 0, 0.004], 0.011, ARM[i] + 3); spike([X(mix(0.03, 0.02, t)), c[1], c[2] + 0.27 + t * 0.17], [-s * 0.028, 0, 0.004], 0.011, ARM[i] + 2); }
  }
  // ── legs ──
  LEG.forEach((h) => {
    const [a, b, c] = [0, 1, 2].map((e) => J[h + e].at), N = 8, line = (p: V3, q: V3, sag: number): V3[] => Array.from({ length: N + 1 }, (_, e) => { const t = e / N; return [mix(p[0], q[0], t), mix(p[1], q[1], t) + sag * sin(PI * t), mix(p[2], q[2], t)] as V3; });
    tube(g, line(a, b, 0.025), [0.034, 0.05, 0.06, 0.062, 0.06, 0.054, 0.048, 0.044, 0.022], 10, (t, v) => dim(lerp(lerp(dark, amber, 0.62), pale, 0.4 * max(0, cos(v)) ** 2), 0.45 + 0.6 * sin(PI * clamp(t, 0.1, 0.9))), [[h, 1]], 0.22, (_, v) => 0.72 + 0.34 * abs(cos(v)));
    tube(g, line(b, c, 0.035), [0.026, 0.046, 0.044, 0.038, 0.025, 0.03, 0.022, 0.016, 0.002], 10, (t) => lerp(lerp(dark, amber, 0.5), t > 0.52 ? pale : amber, 0.5 + 0.2 * sin(t * 9)), [[h + 1, 1]], 0.22, (_, v) => 0.75 + 0.3 * abs(cos(v)));
    for (const t of [0.3, 0.52, 0.7]) { const p: V3 = [mix(b[0], c[0], t), mix(b[1], c[1], t) + 0.03 * sin(PI * t), mix(b[2], c[2], t)]; tube(g, [p, add(p, [Math.sign(a[0]) * 0.035, -0.03, 0.01])], [0.008, 0.001], 5, () => dark, [[h + 1, 1]]); }
  });
  g.as(BASE);
  return { solid: g, glow };
}

// numbers of the pose
const PX = 0, PY = 1, PZ = 2, PITCH = 3, YAW = 4, ROLL = 5, ABDX = 6, TA = 7, TSIDE = 13, ARMS = 14, FEET = ARMS + 8, SIZE = FEET + 24;
/** per pincer: swing out, lift, elbow, opening */ const AO = 0, AL = 1, AE = 2, AF = 3;
const REST = [0.75, 0.62, 0.62, 0.62, 0.66, 0.72], DRAWN = [0.35, 0.55, 0.85, 0.95, 0.95, 0.75], HIT = [2.2, 0.42, 0.16, 0.1, 0.14, 0.6], LIMP = [-0.18, 0.1, 0.12, 0.2, 0.3, 0.5];
class ScorpionRig extends Puppet {
  private readonly m: M3 = [0, 0, 0];
  constructor(nodes: ConstructorParameters<typeof Puppet>[1]) { super(J, nodes, SIZE, 0.14); }
  protected compose(dt: number): void {
    const p = this.p, T = this.time, up = this.awake, v = hypot(this.speed, this.side) + abs(this.turn) * 0.7, rate = v < 0.05 ? 0 : 0.7 + v * 0.62, br = sin(T * 1.7), w = 2 * PI * this.phase;
    this.phase = (this.phase + rate * dt) % 1; const go = smooth(0.05, 0.5, v);
    p[PY] = 0.008 * br + 0.012 * sin(2 * w) * go + 0.03 * up; p[ROLL] = 0.02 * sin(w) * go; p[PITCH] = -0.05 * up + 0.012 * cos(2 * w) * go; p[ABDX] = 0.1 + 0.02 * br;
    for (let i = 0; i < 6; i++) p[TA + i] = REST[i] + 0.035 * sin(T * 1.3 + i * 0.7) + (i < 2 ? 0.05 * up : 0) + 0.02 * sin(2 * w + i) * go; p[TSIDE] = 0.05 * sin(T * 0.9) - this.turn * 0.06 - this.side * 0.05;
    for (let s = 0; s < 2; s++) { const a = ARMS + s * 4, q = sin(T * 1.5 + s * 2.1); p[a + AO] = 0.3 + 0.12 * up + 0.05 * q; p[a + AL] = 0.12 + 0.34 * up + 0.04 * q; p[a + AE] = 0.5 - 0.1 * up; p[a + AF] = 0.12 + 0.3 * up * (0.7 + 0.3 * sin(T * 3.1 + s * 1.7)); }
    LEG.forEach((_, i) => { const l = LEGS[i % 4], s = i < 4 ? 1 : -1, k = i % 4, f = FEET + i * 3; this.stride(i, ((k + (s > 0 ? 0 : 1)) % 2) * 0.5 + k * 0.05, 0.6, rate, s * l.pad[0], l.pad[2], 0.17, this.m); p[f] = this.m[0]; p[f + 1] = this.m[1]; p[f + 2] = this.m[2]; });
    this.shine = 0.35 + 1.1 * up + 0.25 * up * sin(T * 5);
    this.action();
  }
  private action(): void {
    const p = this.p, t = this.t, tail = (to: readonly number[], k: number): void => { for (let i = 0; i < 6; i++) p[TA + i] = mix(p[TA + i], to[i], k); };
    switch (this.act) {
      case 'sting': { // the tail draws back, the pincers open wide; then everything goes forward at once
        const back = sm(0, 0.3, t) * (1 - sm(0.47, 0.53, t)), hit = sm(0.47, 0.56, t) * (1 - sm(0.72, 1, t)), shiver = back * sm(0.25, 0.4, t) * sin(t * 160) * 0.02;
        tail(DRAWN, back); tail(HIT, hit); p[TA] += shiver; p[ABDX] += 0.3 * back + 0.32 * hit; p[PZ] += -0.14 * back + 0.2 * hit; p[PY] += -0.07 * back + 0.03 * hit; p[PITCH] += -0.22 * back + 0.16 * hit; p[TSIDE] *= 1 - back;
        for (let s = 0; s < 2; s++) { const a = ARMS + s * 4; p[a + AO] += 0.55 * back - 0.12 * hit; p[a + AL] += 0.4 * back - 0.25 * hit; p[a + AE] += 0.3 * back; p[a + AF] = mix(mix(p[a + AF], 0.85, back), 0.02, hit); }
        this.shine += 3.4 * back + 2.4 * hit;
        break;
      }
      case 'rear': case 'leap': { const u = hump(t, 0, 0.3, 0.7, 1); p[PITCH] -= 0.2 * u; for (let s = 0; s < 2; s++) { p[ARMS + s * 4 + AL] += 0.4 * u; p[ARMS + s * 4 + AF] += 0.4 * u; } break; }
      case 'hit': { const u = hump(t, 0, 0.18, 0.25, 1); p[PY] -= 0.09 * u; p[ROLL] += 0.12 * u; p[PZ] -= 0.1 * u; p[TSIDE] += 0.4 * u; p[TA] -= 0.35 * u; for (let s = 0; s < 2; s++) { p[ARMS + s * 4 + AO] -= 0.3 * u; p[ARMS + s * 4 + AF] -= 0.2 * u; } break; }
      case 'dead': { // rears once, then the legs fold in, the tail drops to the side
        const buck = hump(t, 0, 0.16, 0.24, 0.45), r = sm(0.2, 0.66, t), late = sm(0.35, 0.9, t), jerk = hump(t, 0.7, 0.76, 0.8, 0.95) * 0.2;
        p[PY] += 0.05 * buck - 0.235 * r; p[PITCH] = -0.35 * buck + 0.04 * r; p[ROLL] = mix(p[ROLL], 0.17, r); p[YAW] = 0.2 * r; tail(LIMP, late); p[TSIDE] = mix(p[TSIDE], 0.42 + jerk, late); p[ABDX] = mix(p[ABDX], -0.07, r);
        for (let s = 0; s < 2; s++) { const a = ARMS + s * 4; p[a + AO] = mix(p[a + AO], s ? -0.15 : 0.3, r); p[a + AL] = mix(p[a + AL] + 0.5 * buck, -0.28, r); p[a + AE] = mix(p[a + AE], 0.25, r); p[a + AF] = mix(p[a + AF], 0.35, r); }
        LEG.forEach((_, i) => { const l = LEGS[i % 4], s = i < 4 ? 1 : -1, f = FEET + i * 3, q = 0.42 + 0.12 * ((i * 5) % 3) + jerk; p[f] = mix(p[f], -s * l.pad[0] * q, r); p[f + 1] = mix(p[f + 1], 0.03 + 0.05 * (i % 3), r) + 0.12 * buck * (i % 2); p[f + 2] = mix(p[f + 2], -l.pad[2] * q * 0.7, r); });
        this.shine *= 1 - late; if (t > 0.95) this.shine = 0;
        break;
      }
    }
  }
  protected solve(): void {
    const p = this.p; this.plant(BODY, p[PX], Y + p[PY], 0.2 + p[PZ], p[PITCH], p[YAW], p[ROLL]); this.bend(ABD, p[ABDX], 0, 0);
    for (let i = 0; i < 6; i++) this.bend(T0 + i, p[TA + i] - (i ? 0 : p[ABDX]), p[TSIDE] * (i < 3 ? 1 : 0.35), 0);
    for (let s = 0; s < 2; s++) { const k = s ? -1 : 1, a = ARMS + s * 4, j = ARM[s]; this.bend(j, -p[a + AL] * 0.7, k * p[a + AO], 0); this.bend(j + 1, -p[a + AL] * 0.25, -k * p[a + AE] + k * p[a + AO] * 0.2, 0); this.bend(j + 2, p[a + AL] * 0.35, -k * 0.18 - k * p[a + AE] * 0.6, -k * 0.35); this.bend(j + 3, 0, -k * p[a + AF], 0); }
    LEG.forEach((h, i) => { const l = LEGS[i % 4], s = i < 4 ? 1 : -1, f = FEET + i * 3, x = s * l.pad[0], zz = l.pad[2]; this.reach(h, h + 1, h + 2, x + p[f], p[f + 1], zz + p[f + 2], x * 0.25, 1, (zz - l.hip[2]) * 0.25); this.bend(h + 2, 0); });
  }
}
export const SCORPION: Design = {
  joints: J, build, puppet: (n) => new ScorpionRig(n), feet: LEG.map((h) => h + 2), grain: 'chitin', deep: 1.1, rough: [0.42, 0.3, 0.27, 0.7], glow: new Color3(1.5, 0.62, 0.08), bounds: [[-1.4, -0.1, -2.1], [1.4, 1.9, 1.9]],
};
