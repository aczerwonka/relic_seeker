/** Stage 7, pure logic without engine imports: guards that look somewhere, the court of the sun, a gate against time, things that drift. */
import type { PuzzlePart, V2 } from './PuzzleSystem';

/** quarter turns of a look: 0 = +z, 1 = +x, 2 = -z, 3 = -x */
export type Look = 0 | 1 | 2 | 3;
/** Stone guards turned one quarter at a time until each looks where the inscription says; then they lock. */
export class GuardPuzzle implements PuzzlePart {
  looks: number[];
  solved = false;
  constructor(readonly start: readonly Look[], readonly want: readonly Look[]) { this.looks = [...start]; }
  right(i: number): boolean { return this.looks[i] === this.want[i]; }
  turn(i: number): 'turn' | 'right' | 'solved' | null {
    if (this.solved || this.looks[i] === undefined) return null;
    this.looks[i] = (this.looks[i] + 1) % 4;
    if (!this.right(i)) return 'turn';
    this.solved = this.looks.every((_, n) => this.right(n));
    return this.solved ? 'solved' : 'right';
  }
  save(): unknown { return { looks: [...this.looks], solved: this.solved }; }
  load(d: unknown): void {
    const s = (d ?? {}) as { looks?: unknown; solved?: unknown }, l = Array.isArray(s.looks) ? (s.looks as unknown[]) : [];
    this.solved = s.solved === true;
    this.looks = this.start.map((v, i) => (this.solved ? this.want[i] : [0, 1, 2, 3].includes(l[i] as number) ? (l[i] as number) : v));
  }
}

export interface SunMirror extends V2 { step: number; /** lies under the floor until it is raised */ hidden?: boolean }
export interface SunTrace { points: V2[]; hits: number[]; /** eye the light falls into, -1 = none */ eye: number }
/** A ray of the sun led by mirrors into stone eyes, one after another. An eye that has seen the sun stays awake. */
export class SunCourt implements PuzzlePart {
  static readonly HIT = 0.6;
  steps: number[];
  raised = false;
  awake: boolean[];
  constructor(readonly source: V2, readonly dir: V2, readonly mirrors: readonly SunMirror[], readonly eyes: readonly V2[], readonly box: { x0: number; x1: number; z0: number; z1: number }) {
    this.steps = mirrors.map((m) => m.step);
    this.awake = eyes.map(() => false);
  }
  get solved(): boolean { return this.awake.every(Boolean); }
  usable(i: number): boolean { return !this.mirrors[i].hidden || this.raised; }
  /** one eighth of a turn; returns the eye that has just woken up, else -1 */
  rotate(i: number): number {
    if (!this.usable(i)) return -1;
    this.steps[i] = (this.steps[i] + 1) % 8;
    return this.see();
  }
  raise(): number { this.raised = true; return this.see(); }
  private see(): number {
    const { eye } = this.trace();
    // in order: the second eye sleeps as long as the first one does
    if (eye < 0 || this.awake[eye] || (eye > 0 && !this.awake[eye - 1])) return -1;
    this.awake[eye] = true;
    return eye;
  }
  trace(): SunTrace {
    const points: V2[] = [{ ...this.source }], hits: number[] = [];
    let p: V2 = { ...this.source }, d: V2 = { ...this.dir }, last = -1;
    for (let n = 0; n < 8; n++) {
      let best = Infinity, at = -1, eye = -1;
      const meets = (q: V2): number => { const x = q.x - p.x, z = q.z - p.z, t = x * d.x + z * d.z; return t > 0.05 && Math.abs(x * d.z - z * d.x) < SunCourt.HIT ? t : Infinity; };
      this.mirrors.forEach((m, i) => { const t = i === last || !this.usable(i) ? Infinity : meets(m); if (t < best) { best = t; at = i; } });
      this.eyes.forEach((e, i) => { const t = meets(e); if (t < best) { best = t; eye = i; } });
      if (eye >= 0) { points.push({ ...this.eyes[eye] }); return { points, hits, eye }; }
      if (at < 0) { points.push(this.toWall(p, d)); return { points, hits, eye: -1 }; }
      const m = this.mirrors[at], a = (this.steps[at] * Math.PI) / 4, nx = Math.sin(a), nz = Math.cos(a), dot = d.x * nx + d.z * nz;
      points.push({ x: m.x, z: m.z });
      if (dot > -0.05) return { points, hits, eye: -1 }; // the back or the rim
      hits.push(at);
      d = { x: d.x - 2 * dot * nx, z: d.z - 2 * dot * nz };
      p = { x: m.x, z: m.z };
      last = at;
    }
    return { points, hits, eye: -1 };
  }
  private toWall(p: V2, d: V2): V2 {
    const b = this.box, tx = d.x > 1e-6 ? (b.x1 - p.x) / d.x : d.x < -1e-6 ? (b.x0 - p.x) / d.x : Infinity, tz = d.z > 1e-6 ? (b.z1 - p.z) / d.z : d.z < -1e-6 ? (b.z0 - p.z) / d.z : Infinity, t = Math.max(0, Math.min(tx, tz));
    return { x: p.x + d.x * t, z: p.z + d.z * t };
  }
  save(): unknown { return { steps: [...this.steps], raised: this.raised, awake: [...this.awake] }; }
  load(d: unknown): void {
    const s = (d ?? {}) as { steps?: unknown; raised?: unknown; awake?: unknown }, l = Array.isArray(s.steps) ? (s.steps as unknown[]) : [], a = Array.isArray(s.awake) ? (s.awake as unknown[]) : [];
    this.steps = this.mirrors.map((m, i) => (Number.isInteger(l[i]) ? (((l[i] as number) % 8) + 8) % 8 : m.step));
    let before = true;
    this.awake = this.eyes.map((_, i) => (before = before && a[i] === true));
    // the hidden mirror comes up only behind the door of the first eye
    this.raised = s.raised === true && this.awake[0] || this.solved;
  }
}

/** A gate that stands open for a while; once she is through it never falls again. */
export class TimedGate implements PuzzlePart {
  left = 0;
  held = false;
  constructor(readonly seconds: number) {}
  get open(): boolean { return this.held || this.left > 0; }
  get solved(): boolean { return this.held; }
  start(): boolean { if (this.open) return false; this.left = this.seconds; return true; }
  hold(): boolean { if (this.held || !this.open) return false; this.held = true; return true; }
  /** 'tick' once a second, faster at the end */
  update(dt: number): 'tick' | 'shut' | null {
    if (this.held || this.left <= 0) return null;
    const was = this.left, beat = was < 5 ? 0.5 : 1;
    this.left = Math.max(0, was - dt);
    if (this.left === 0) return 'shut';
    return Math.floor(was / beat) !== Math.floor(this.left / beat) ? 'tick' : null;
  }
  save(): unknown { return this.held; }
  load(d: unknown): void { this.held = d === true; this.left = 0; }
}

/** 0..1 and back as a pure function of time, with a rest of `rest` seconds at both ends */
export function ferry(time: number, period: number, rest: number, phase = 0): number {
  const u = ((((time / period + phase) % 1) + 1) % 1) * period, move = period / 2 - rest, e = (t: number): number => t * t * (3 - 2 * t);
  return u < rest ? 0 : u < rest + move ? e((u - rest) / move) : u < 2 * rest + move ? 1 : 1 - e((u - 2 * rest - move) / move);
}

/** the court of stage 7: light from the west, eyes on both sides of the north door */
export const makeSunCourt = (): SunCourt => new SunCourt(
  { x: -11.6, z: 987 }, { x: 1, z: 0 },
  [{ x: 9, z: 987, step: 5 }, { x: 9, z: 998, step: 2 }, { x: -4.5, z: 998, step: 6 }, { x: 4.5, z: 998, step: 6, hidden: true }],
  [{ x: -4.5, z: 1007.5 }, { x: 4.5, z: 1007.5 }], { x0: -13.4, x1: 13.4, z0: 982, z1: 1007.8 },
);
