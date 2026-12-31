// One four-legged skeleton for all animals and its procedural animation. Every pose is a list of numbers: a gait that glides from
// walk through trot to gallop with the speed, plus layers for the actions. Paws are placed by leg solving, so they do not slide.
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Species } from './species';

type V3 = readonly [number, number, number];
export type M3 = [number, number, number];

const { sin, cos, abs, min, max, hypot, PI, exp } = Math;
export const TAIL = 5;
const NAMES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'jaw', 'earR', 'earL', 'tail0', 'tail1', 'tail2', 'tail3', 'tail4',
  'thighL', 'shankL', 'metaL', 'pawL', 'thighR', 'shankR', 'metaR', 'pawR', 'armL', 'foreL', 'wristL', 'handL', 'armR', 'foreR', 'wristR', 'handR'] as const;
export const B = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<(typeof NAMES)[number], number>;
/** first joint of a leg: hind left, hind right, fore left, fore right */
export const LEG = [B.thighL, B.thighR, B.armL, B.armR] as const;
export interface Joint { name: string; parent: number; at: V3 }
export function joints(s: Species): Joint[] {
  const out: Joint[] = [], put = (n: (typeof NAMES)[number], p: number, at: V3): void => { out[B[n]] = { name: n, parent: p, at }; };
  put('pelvis', -1, s.pelvis); put('spine', B.pelvis, s.spine); put('chest', B.spine, s.chest); put('neck', B.chest, s.neck); put('head', B.neck, s.head);
  const h = (p: V3, k = 1): V3 => [s.head[0] + p[0] * k, s.head[1] + p[1], s.head[2] + p[2]];
  put('jaw', B.head, h(s.jawAt)); put('earR', B.head, h(s.ear.at)); put('earL', B.head, h(s.ear.at, -1));
  for (let i = 0; i < TAIL; i++) put(`tail${i}` as 'tail0', i ? B.tail0 + i - 1 : B.pelvis, [0, s.tail.at[1], s.tail.at[2] - (s.tail.len * i) / TAIL]);
  for (const S of ['L', 'R'] as const) {
    const k = S === 'L' ? -1 : 1, m = (p: V3): V3 => [p[0] * k, p[1], p[2]];
    const hn = [`thigh${S}`, `shank${S}`, `meta${S}`, `paw${S}`] as const, fn = [`arm${S}`, `fore${S}`, `wrist${S}`, `hand${S}`] as const;
    for (let i = 0; i < 4; i++) { put(hn[i], i ? B[hn[i - 1]] : B.pelvis, m(s.hind[i])); put(fn[i], i ? B[fn[i - 1]] : B.chest, m(s.fore[i])); }
  }
  return out;
}

/** the last row belongs to the guards of the pyramids, see Creatures.ts */
export type Act = '' | 'bite' | 'leap' | 'swipe' | 'rear' | 'howl' | 'hit' | 'dead'
  | 'sting' | 'smash' | 'charge' | 'fall';
export interface BeastPose {
  speed: number; turn: number;
  /** belly to the ground */
  low: number;
  act: Act; t: number;
  /** direction of the gaze relative to the body */
  lookY: number; lookP: number;
  /** bared teeth, flat ears, raised hackles */
  snarl: number;
  /** speed to its right, cracks that glow, radius of the shock wave */
  side?: number; fury?: number; wave?: number;
}

// pose numbers
const X = 0, Y = 1, Z = 2, PITCH = 3, YAW = 4, ROLL = 5, SP = 6, SY = 7, CP = 8, CY = 9, NP = 10, NY = 11, HP = 12, HY = 13, HR = 14, JAW = 15, EAR = 16, TP = 17, TY = 18, TC = 19, FEET = 20;
/** per foot: offset from its stand, pitch of the paw, fold of the last segment, share of the body frame */
const FX = 0, FY = 1, FZ = 2, FP = 3, FM = 4, FB = 5, FN = 6, SIZE = FEET + 4 * FN;

const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
export const sm = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0 → 1 → 0 with its own rise and fall */
export const hump = (t: number, a: number, b: number, c: number, d: number): number => sm(a, b, t) * (1 - sm(c, d, t));
export type Q = [number, number, number, number];
export const mul = (o: Q, a: Q, b: Q): Q => {
  const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2];
  o[0] = x; o[1] = y; o[2] = z; o[3] = w; return o;
};
export const euler = (o: Q, x: number, y: number, z: number): Q => {
  const sx = sin(x / 2), cx = cos(x / 2), sy = sin(y / 2), cy = cos(y / 2), sz = sin(z / 2), cz = cos(z / 2);
  o[0] = cy * sx * cz + sy * cx * sz; o[1] = sy * cx * cz - cy * sx * sz; o[2] = cy * cx * sz - sy * sx * cz; o[3] = cy * cx * cz + sy * sx * sz; return o;
};
export const rot = (o: M3, q: Q, x: number, y: number, z: number): M3 => {
  const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x);
  o[0] = x + q[3] * tx + q[1] * tz - q[2] * ty; o[1] = y + q[3] * ty + q[2] * tx - q[0] * tz; o[2] = z + q[3] * tz + q[0] * ty - q[1] * tx; return o;
};
/** shortest turn from direction a to direction b (both unit) */
export const fromTo = (o: Q, a: V3, x: number, y: number, z: number): Q => {
  const w = 1 + a[0] * x + a[1] * y + a[2] * z;
  if (w < 1e-4) { o[0] = 1; o[1] = o[2] = o[3] = 0; return o; }
  o[0] = a[1] * z - a[2] * y; o[1] = a[2] * x - a[0] * z; o[2] = a[0] * y - a[1] * x; o[3] = w;
  const l = 1 / hypot(o[0], o[1], o[2], o[3]); o[0] *= l; o[1] *= l; o[2] *= l; o[3] *= l; return o;
};

export class BeastRig {
  private readonly p = new Float64Array(SIZE);
  private readonly js: Joint[];
  private readonly W: Q[]; private readonly P: M3[];
  private readonly off: V3[];
  private readonly legs: { len: V3; dir: [V3, V3, V3] }[];
  private phase = Math.random(); private time = Math.random() * 9;
  private speed = 0; private low = 0; private lookY = 0; private lookP = 0; private snarl = 0; private turn = 0; private tail = 0; private tailV = 0;
  /** weight of the action on screen, so an interrupted one fades */
  private act: Act = ''; private fade = 0; private t = 0;
  private readonly from = new Float64Array(SIZE);
  onStep: ((leg: number) => void) | null = null;
  private down = [true, true, true, true];
  private readonly q1: Q = [0, 0, 0, 1]; private readonly v: M3 = [0, 0, 0]; private readonly v2: M3 = [0, 0, 0];

  constructor(private s: Species, private nodes: TransformNode[]) {
    this.js = joints(s);
    this.W = this.js.map((): Q => [0, 0, 0, 1]); this.P = this.js.map((j): M3 => [...j.at]);
    this.off = this.js.map((j) => (j.parent < 0 ? [...j.at] : [j.at[0] - this.js[j.parent].at[0], j.at[1] - this.js[j.parent].at[1], j.at[2] - this.js[j.parent].at[2]]));
    this.legs = LEG.map((o) => {
      const d = [0, 1, 2].map((i) => this.off[o + i + 1]), len = d.map((e) => hypot(e[0], e[1], e[2])) as unknown as V3;
      return { len, dir: d.map((e, i): V3 => [e[0] / len[i], e[1] / len[i], e[2] / len[i]]) as [V3, V3, V3] };
    });
  }
  reset(): void { this.fade = 0; this.act = ''; this.speed = this.low = this.snarl = 0; this.tail = this.tailV = 0; }

  update(dt: number, o: BeastPose): void {
    const k = (r: number): number => 1 - exp(-r * dt);
    this.time += dt;
    this.speed += (o.speed - this.speed) * k(12); this.low += (o.low - this.low) * k(6); this.snarl += (o.snarl - this.snarl) * k(7);
    this.lookY += (clamp(o.lookY, -1.3, 1.3) - this.lookY) * k(7); this.lookP += (clamp(o.lookP, -0.7, 0.7) - this.lookP) * k(7); this.turn += (clamp(o.turn, -4, 4) - this.turn) * k(8);
    // the tail swings behind the turns
    this.tailV += (-this.tail * 40 - this.tailV * 6 - this.turn * 9) * min(dt, 0.04); this.tail = clamp(this.tail + this.tailV * min(dt, 0.04), -0.9, 0.9);
    if (o.act !== this.act) { this.from.set(this.p); this.act = o.act; this.fade = 1; }
    this.fade = max(0, this.fade - dt / 0.16); this.t = o.t;
    this.gait(dt); this.action();
    if (this.fade > 0) { const w = this.fade * this.fade * (3 - 2 * this.fade), p = this.p; for (let i = 0; i < SIZE; i++) p[i] = mix(p[i], this.from[i], w); }
    this.solve();
  }

  private gait(dt: number): void {
    const p = this.p, g = this.s.gait, v = this.speed, low = this.low, H = this.s.pelvis[1], T = this.time;
    p.fill(0);
    const trot = sm(g.walk * 1.15, g.trot * 0.85, v), run = sm(g.trot * 1.15, g.run * 0.75, v), go = sm(0.02, 0.35, v), spin = (1 - go) * sm(0.35, 1.4, abs(this.turn));
    const L = max(0.45, v < g.trot ? mix(g.stride[0] * mix(0.6, 1, sm(0, g.walk, v)), g.stride[1], sm(g.walk, g.trot, v)) : mix(g.stride[1], g.stride[2], clamp((v - g.trot) / (g.run - g.trot), 0, 1.15)));
    const duty = mix(mix(0.64, 0.46, trot), 0.24, run);
    this.phase = (this.phase + (v * dt) / L + spin * dt * 1.1) % 1;
    const at = [0, mix(0.5, 0.13, run), mix(mix(0.25, 0.5, trot), 0.47, run), mix(mix(0.75, 1, trot), 0.6, run)], reach = L * duty * go;
    for (let i = 0; i < 4; i++) {
      const f = FEET + i * FN, q = (this.phase + 1 - (at[i] % 1)) % 1, on = q < duty, hind = i < 2, side = i % 2 ? 1 : -1, act = max(go, spin);
      let z: number, y = 0;
      if (on) { const u = q / duty; z = reach * (0.5 - u); p[f + FM] = (-z * 1.15) / H + 0.25 * sm(0.75, 1, u) * go; p[f + FP] = 0.7 * sm(0.8, 1, u) * go; }
      else {
        const u = (q - duty) / (1 - duty), e = sm(0, 1, u); z = reach * (e - 0.5);
        y = this.s.gait.lift * (1 + 0.5 * trot + 0.35 * run) * sin(PI * min(1, u * 1.08)) * act * (1 - 0.55 * low);
        p[f + FM] = ((-z * 1.15) / H + (hind ? 0.75 * (1 - 0.7 * low) * (1 - 0.6 * run) : 1.25) * sin(PI * u ** 0.8) * act * mix(0.75, 1.15, trot)) ;
        p[f + FP] = (hind ? 0.9 : 1.3) * sin(PI * u ** 0.75) * act - 0.25 * sm(0.75, 1, u) * act;
      }
      if (on && !this.down[i] && act > 0.3) this.onStep?.(i);
      this.down[i] = on;
      p[f + FX] = -side * this.s.hind[0][0] * (0.3 * trot + 0.25 * run) + side * 0.02 * low; p[f + FY] = y; p[f + FZ] = z + (hind ? 0.06 : -0.02) * low * H;
    }
    const w = 2 * PI * this.phase, br = sin(T * mix(1.8, 5, min(1, v / 4)));
    // trunk: two bounces per walking or trotting stride, one long arch and stretch in the gallop
    p[X] = 0.018 * cos(w) * go * (1 - run) * H;
    p[Y] = -low * H * 0.24 - 0.012 * H + (0.014 * cos(2 * w - 0.6) * (1 - run) + 0.055 * cos(w - 2.2) * run) * go * H - 0.02 * run * H;
    p[PITCH] = 0.085 * run * sin(w - 0.4) - 0.02 * low; p[ROLL] = 0.035 * cos(w - 0.6) * go * (1 - run) + 0.03 * run * sin(w + 0.8) - clamp(this.turn * v * 0.012, -0.22, 0.22);
    p[YAW] = 0.05 * sin(w) * go * (1 - run);
    p[SP] = run * (0.16 * cos(w - 0.2) + 0.03) + br * 0.006; p[CP] = run * (0.17 * cos(w - 0.4)) + 0.05 * low;
    p[SY] = clamp(this.turn * 0.09, -0.3, 0.3) - 0.05 * sin(w) * go * (1 - run); p[CY] = clamp(this.turn * 0.1, -0.35, 0.35) - 0.05 * sin(w) * go * (1 - run);
    const flat = sm(0.2, 1, max(run * 0.8, low));
    p[NP] = (0.24 * sm(0.2, 1, run) + 0.4 * low) * flat + 0.05 * sin(2 * w) * go * (1 - run) + br * 0.012 - this.lookP * 0.4;
    p[HP] = -(p[PITCH] + p[SP] + p[CP] + p[NP]) + 0.06 + 0.1 * this.snarl - this.lookP * 0.7; // the head stays level
    p[NY] = this.lookY * 0.5 - p[SY] * 0.5; p[HY] = this.lookY * 0.5 - p[CY] * 0.5;
    p[JAW] = this.snarl * (0.2 + 0.03 * sin(T * 23)) + run * 0.1 - (1 - this.snarl) * (0.02 + 0.015 * br);
    p[EAR] = max(this.snarl, run * 0.7) + (1 - this.snarl) * 0.35 * sm(0.93, 1, sin(T * 1.3)); // now and then an ear twitches
    p[TP] = -this.s.tail.drop * mix(1, 0.35, max(run, 0.55 * this.snarl)); p[TC] = this.tailUp() * (1 - 0.5 * run) + 0.03 * br;
    p[TY] = this.tail + (0.12 * sin(T * 1.7) + 0.05 * sin(T * 4.1) * this.snarl) * (1 - 0.6 * run) + 0.06 * sin(w) * go;
  }
  private tailUp(): number { return this.s.tail.len > 0.7 ? 0.34 : 0.03; }

  private action(): void {
    const p = this.p, t = clamp(this.t), H = this.s.pelvis[1], foot = (i: number, k: number): number => FEET + i * FN + k;
    switch (this.act) {
      case 'bite': { // gather, snap forward, shake
        const back = hump(t, 0, 0.28, 0.3, 0.42), go = hump(t, 0.3, 0.45, 0.62, 1);
        p[Z] += (-0.1 * back + 0.2 * go) * H; p[Y] += (-0.1 * back - 0.03 * go) * H; p[NP] += 0.35 * back - 0.3 * go + 0.25 * hump(t, 0.4, 0.5, 0.6, 0.9); p[HP] += -0.35 * go - 0.2 * back;
        p[JAW] = max(p[JAW], 0.75 * hump(t, 0.12, 0.34, 0.44, 0.5)); p[HR] += 0.35 * sin(t * 40) * hump(t, 0.48, 0.55, 0.65, 0.8); p[EAR] = 1;
        break;
      }
      case 'leap': { // t < .3 gathers, .3 - .85 in the air, then the front paws take the landing
        const c = hump(t, 0, 0.2, 0.24, 0.36), air = hump(t, 0.26, 0.42, 0.74, 0.92), land = hump(t, 0.8, 0.9, 0.92, 1), tuck = hump(t, 0.4, 0.52, 0.62, 0.8);
        p[Y] += (-0.32 * c - 0.2 * land) * H; p[Z] -= 0.12 * c * H; p[PITCH] += -0.3 * hump(t, 0.24, 0.36, 0.42, 0.62) + 0.3 * hump(t, 0.6, 0.76, 0.84, 1);
        p[SP] += -0.16 * air + 0.35 * tuck * 0.6; p[CP] += -0.12 * air; p[NP] += 0.2 * c - 0.1 * air; p[HP] += -0.1 * c + 0.12 * air;
        p[JAW] = max(p[JAW], 0.65 * hump(t, 0.3, 0.5, 0.72, 0.8)); p[EAR] = 1; p[TP] += 0.5 * air; p[TC] *= 1 - air;
        for (let i = 0; i < 4; i++) {
          const hind = i < 2, a = foot(i, 0), side = i % 2 ? 1 : -1;
          p[a + FB] = air; p[a + FX] += side * 0.05 * air * (hind ? 0.3 : 1);
          p[a + FZ] = mix(p[a + FZ], (hind ? -0.62 + 0.75 * tuck : 0.62) * H, air); p[a + FY] = mix(p[a + FY], (hind ? 0.22 : 0.52) * H, air); p[a + FM] = mix(p[a + FM], hind ? 0.9 - 0.7 * tuck : -0.7, air); p[a + FP] = mix(p[a + FP], hind ? 1.1 : -0.5, air);
        }
        break;
      }
      case 'swipe': { // one paw drawn back high, then through
        const up = hump(t, 0.05, 0.34, 0.4, 0.62), go = hump(t, 0.4, 0.54, 0.6, 0.9), a = foot(3, 0);
        p[PITCH] -= 0.3 * up + 0.08 * go; p[Y] += (0.05 * up - 0.06 * go) * H; p[X] -= 0.12 * (up + go * 0.5) * H; p[CY] += 0.3 * up - 0.45 * go; p[SY] += 0.12 * up - 0.2 * go; p[ROLL] += 0.12 * up - 0.12 * go;
        p[HP] += 0.2 * up; p[JAW] = max(p[JAW], 0.7 * max(up, go)); p[EAR] = 1; p[NY] -= 0.15 * up - 0.2 * go;
        p[a + FB] = 0; p[a + FX] = mix(mix(p[a + FX], 0.32 * H, up), -0.5 * H, go); p[a + FY] = mix(mix(p[a + FY], 0.95 * H, up), 0.55 * H, go); p[a + FZ] = mix(mix(p[a + FZ], 0.12 * H, up), 0.62 * H, go);
        p[a + FM] = mix(mix(p[a + FM], 0.4, up), -0.5, go); p[a + FP] = -0.8 * max(up, go);
        break;
      }
      case 'rear': { // on the hind legs, roaring, then down with full weight
        const u = hump(t, 0, 0.32, 0.72, 0.93), roar = hump(t, 0.24, 0.36, 0.68, 0.78), slam = hump(t, 0.86, 0.94, 0.95, 1), sway = sin(t * 14) * u;
        p[PITCH] -= 1.02 * u; p[Y] += (0.16 * u - 0.16 * slam) * H; p[Z] += -0.12 * u * H; p[ROLL] += 0.05 * sway; p[SP] += 0.02 * u; p[CP] += 0.12 * u; p[NP] += 0.42 * u + 0.15 * slam; p[HP] = mix(p[HP], 0.35 - 0.75 * roar, u);
        p[JAW] = max(p[JAW], 0.85 * roar + 0.06 * roar * sin(t * 90)); p[HR] += 0.1 * sin(t * 26) * roar; p[EAR] = 1;
        for (let i = 0; i < 4; i++) {
          const a = foot(i, 0), side = i % 2 ? 1 : -1;
          if (i < 2) { p[a + FZ] += 0.1 * u * H; p[a + FX] += side * 0.08 * u * H; continue; }
          p[a + FB] = u; p[a + FX] = mix(p[a + FX], side * 0.14 * H, u); p[a + FY] = mix(p[a + FY], (0.42 + 0.1 * sway * side) * H, u); p[a + FZ] = mix(p[a + FZ], 0.38 * H, u); p[a + FM] = mix(p[a + FM], 0.35, u); p[a + FP] = mix(p[a + FP], 0.5, u);
        }
        break;
      }
      case 'howl': {
        const u = hump(t, 0, 0.22, 0.8, 1);
        p[PITCH] -= 0.07 * u; p[NP] -= 0.35 * u; p[HP] -= 0.75 * u; p[JAW] = max(p[JAW], 0.38 * hump(t, 0.12, 0.28, 0.75, 0.88)); p[EAR] = max(p[EAR], u); p[TP] -= 0.1 * u;
        break;
      }
      case 'hit': {
        const u = hump(t, 0, 0.16, 0.2, 1);
        p[Y] -= 0.14 * u * H; p[ROLL] += 0.16 * u; p[SY] += 0.3 * u; p[CY] += 0.25 * u; p[NY] += 0.4 * u; p[HP] += 0.3 * u; p[HR] += 0.35 * u; p[JAW] = max(p[JAW], 0.5 * u); p[EAR] = 1; p[TP] -= 0.2 * u;
        break;
      }
      case 'dead': { // the front gives way, the animal rolls on to its side and the legs relax
        const buck = hump(t, 0, 0.3, 0.45, 0.8), r = sm(0.18, 0.72, t) + 0.05 * hump(t, 0.68, 0.76, 0.8, 0.95), wide = this.s.wide;
        p[Y] = mix(p[Y], wide * 0.92 - this.s.pelvis[1] + 0.02, sm(0.1, 0.72, t)); p[PITCH] = 0.28 * buck; p[ROLL] = mix(p[ROLL], -1.5, r); p[X] += 0.1 * r * H; p[YAW] += 0.2 * r;
        p[SP] = 0.08 * r; p[CP] = 0.05 * r; p[SY] = 0.06 * r; p[CY] = 0.04 * r; p[NP] = mix(p[NP], 0.25, r); p[NY] = -0.3 * r * hump(t, 0, 0.5, 0.6, 0.85) - 0.12 * r; p[HP] = mix(p[HP], 0.1, r); p[HY] = -0.18 * r; p[HR] = 0; p[JAW] = 0.24 * r; p[EAR] = 0.6; p[TP] = -0.4 * r; p[TC] = 0; p[TY] = 0.1;
        for (let i = 0; i < 4; i++) {
          const a = foot(i, 0), hind = i < 2, low = i % 2 === 1 ? 1 : 0; // the lower pair lies flat, the upper pair rests across it
          p[a + FB] = r; p[a + FX] = mix(p[a + FX], (low ? -0.06 : 0.1) * H, r); p[a + FY] = mix(p[a + FY], (0.1 + 0.05 * low) * H, r); p[a + FZ] = mix(p[a + FZ], ((hind ? 0.12 : 0.28) + 0.14 * low) * H, r); p[a + FM] = mix(p[a + FM], hind ? 0.3 : 0.55, r); p[a + FP] = mix(p[a + FP], 0.7, r);
        }
        break;
      }
    }
  }

  private put(j: number, x: number, y: number, z: number): void {
    const pr = this.js[j].parent, o = this.off[j], P = this.P[j];
    if (pr < 0) { const p = this.p; P[0] = o[0] + p[X]; P[1] = o[1] + p[Y]; P[2] = o[2] + p[Z]; euler(this.W[j], x, y, z); return; }
    rot(this.v, this.W[pr], o[0], o[1], o[2]); const Q = this.P[pr];
    P[0] = Q[0] + this.v[0]; P[1] = Q[1] + this.v[1]; P[2] = Q[2] + this.v[2];
    mul(this.W[j], this.W[pr], euler(this.q1, x, y, z));
  }
  private solve(): void {
    const p = this.p, s = this.s;
    this.put(B.pelvis, p[PITCH], p[YAW], p[ROLL]); this.put(B.spine, p[SP], p[SY], 0); this.put(B.chest, p[CP], p[CY], 0);
    this.put(B.neck, p[NP], p[NY], 0); this.put(B.head, p[HP], p[HY], p[HR]); this.put(B.jaw, p[JAW], 0, 0);
    const e = p[EAR] * (s.ear.round < 0.1 ? 0.35 : 1); this.put(B.earR, -0.75 * e, 0.5 * e, -0.35 * e); this.put(B.earL, -0.75 * e, -0.5 * e, 0.35 * e);
    // the tail starts level in the mesh: pitching up is negative for a bone that points back, so it is mirrored here
    for (let i = 0; i < TAIL; i++) this.put(B.tail0 + i, i === 0 ? p[TP] * 0.62 : p[TP] * (i === 1 ? 0.38 : 0) + p[TC] * (i - 1) * 0.55, p[TY] * (i ? 0.45 : 0.4), 0);
    for (let i = 0; i < 4; i++) this.leg(i, i < 2 ? s.hind : s.fore);
    for (let j = 0; j < this.js.length; j++) {
      const n = this.nodes[j], pr = this.js[j].parent, q = n.rotationQuaternion!, w = this.W[j];
      if (pr < 0) { n.position.set(this.P[j][0], this.P[j][1], this.P[j][2]); q.set(w[0], w[1], w[2], w[3]); continue; }
      const a = this.W[pr], i = this.q1; i[0] = -a[0]; i[1] = -a[1]; i[2] = -a[2]; i[3] = a[3]; mul(i, i, w); q.set(i[0], i[1], i[2], i[3]);
    }
  }
  private readonly mq: Q = [0, 0, 0, 1];
  private leg(i: number, chain: readonly V3[]): void {
    const p = this.p, f = FEET + i * FN, o = LEG[i], g = this.legs[i], side = i % 2 ? 1 : -1, b = p[f + FB], par = this.js[o].parent, bend = i < 2 ? 1 : -1, W = this.W, P = this.P, v = this.v, u = this.v2;
    this.put(o, 0, 0, 0);
    const hip = P[o], pad = chain[3], tx = side * pad[0] + p[f + FX], ty = pad[1] + p[f + FY], tz = pad[2] + p[f + FZ];
    // target in the frame of the trunk for legs that are off the ground
    const c = this.js[par].at; rot(v, W[par], tx - c[0], ty - c[1], tz - c[2]);
    const px = mix(tx, P[par][0] + v[0], b), py = mix(ty, P[par][1] + v[1], b), pz = mix(tz, P[par][2] + v[2], b), d3 = g.dir[2], A = g.len[0], C = g.len[1];
    let fold = p[f + FM], mx = 0, m1 = -1, m2 = 0, dx = 0, dy = -1, dz = 0, L = 1;
    // a hind leg folded too tightly would lift the knee above the back: the hock gives way backwards instead
    for (let n = 0; n < 20; n++) {
      const cm = cos(fold), sn = sin(fold), my = d3[1] * cm - d3[2] * sn, mz = d3[1] * sn + d3[2] * cm; rot(u, W[par], d3[0], my, mz);
      mx = mix(d3[0], u[0], b); m1 = mix(my, u[1], b); m2 = mix(mz, u[2], b); const ml = 1 / (hypot(mx, m1, m2) || 1); mx *= ml; m1 *= ml; m2 *= ml;
      dx = px - mx * g.len[2] - hip[0]; dy = py - m1 * g.len[2] - hip[1]; dz = pz - m2 * g.len[2] - hip[2]; L = hypot(dx, dy, dz) || 1e-5;
      if (bend < 0 || b > 0.98 || (L > (A + C) * 0.52 && dz < 0.02)) break;
      fold -= 0.06 * (1 - b);
    }
    const R = clamp(L, abs(A - C) + 0.02, (A + C) * 0.995);
    dx /= L; dy /= L; dz /= L;
    // the knee points forward, the elbow back, both in the frame of the trunk
    rot(v, W[par], side * 0.12, bend > 0 ? -0.9 : 0.1, bend); const k = v[0] * dx + v[1] * dy + v[2] * dz;
    let ex = v[0] - dx * k, ey = v[1] - dy * k, ez = v[2] - dz * k; const el = 1 / (hypot(ex, ey, ez) || 1); ex *= el; ey *= el; ez *= el;
    const ca = clamp((A * A + R * R - C * C) / (2 * A * R), -1, 1), sa = Math.sqrt(1 - ca * ca);
    const ux = dx * ca + ex * sa, uy = dy * ca + ey * sa, uz = dz * ca + ez * sa;
    const place = (j: number, seg: number, x: number, y: number, z: number): void => { // roll with the trunk, then aim the bone
      const w = W[par], bd = g.dir[seg]; rot(u, w, bd[0], bd[1], bd[2]); mul(W[j], fromTo(this.mq, [u[0], u[1], u[2]], x, y, z), w);
      const n = P[j + 1], l = g.len[seg]; n[0] = P[j][0] + x * l; n[1] = P[j][1] + y * l; n[2] = P[j][2] + z * l;
    };
    place(o, 0, ux, uy, uz);
    const kx = hip[0] + ux * A, ky = hip[1] + uy * A, kz = hip[2] + uz * A;
    place(o + 1, 1, (hip[0] + dx * R - kx) / C, (hip[1] + dy * R - ky) / C, (hip[2] + dz * R - kz) / C);
    place(o + 2, 2, mx, m1, m2);
    // paws keep level on the ground whatever the trunk does
    euler(this.q1, p[f + FP], 0, 0); const w = W[o + 3]; mul(w, W[par], this.q1);
    if (b < 1) { const a = this.q1, s = a[0] * w[0] + a[3] * w[3] < 0 ? -1 : 1; for (let n = 0; n < 4; n++) w[n] = mix(a[n], w[n] * s, b); const l = 1 / hypot(w[0], w[1], w[2], w[3]); for (let n = 0; n < 4; n++) w[n] *= l; }
  }
}
