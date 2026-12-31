/** Puzzle logic of stage 6, no engine imports. */
import type { PuzzlePart } from './PuzzleSystem';

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** Stone calendar: rings with the same signs. A handle turns its own ring by one sign and drags the next ring outwards along. */
export class CalendarPuzzle implements PuzzlePart {
  steps: number[];
  /** once solved it stays solved, the handles are locked */
  done = false;
  constructor(readonly signs: number, readonly goal: readonly number[], private readonly start: readonly number[] = goal.map(() => 0)) { this.steps = [...start]; }
  /** ring 0 is the outermost */
  turn(ring: number): boolean {
    if (this.done || !(ring in this.steps)) return false;
    this.steps[ring]++;
    if (ring > 0) this.steps[ring - 1]++;
    this.done = this.steps.every((s, i) => mod(s, this.signs) === this.goal[i]);
    return true;
  }
  /** sign under the pointer */
  shown(ring: number): number { return mod(this.steps[ring], this.signs); }
  get solved(): boolean { return this.done; }
  save(): unknown { return { steps: this.steps.map((s) => mod(s, this.signs)), done: this.done }; }
  load(d: unknown): void {
    const o = (d ?? {}) as { steps?: unknown; done?: unknown }, l = Array.isArray(o.steps) ? o.steps : [];
    this.done = o.done === true;
    this.steps = this.start.map((s, i) => (this.done ? this.goal[i] : Number.isInteger(l[i]) ? mod(l[i] as number, this.signs) : s));
  }
}

/** Door that stays open for a while; whoever gets through in time keeps it open for good. Only that is saved. */
export class TimedPass implements PuzzlePart {
  left = 0;
  passed = false;
  constructor(readonly seconds: number) {}
  get open(): boolean { return this.passed || this.left > 0; }
  get solved(): boolean { return this.passed; }
  start(): boolean { if (this.open) return false; this.left = this.seconds; return true; }
  pass(): boolean { if (this.passed || !this.open) return false; this.passed = true; this.left = 0; return true; }
  /** 'tick' once a second, 'shut' when the time is up */
  update(dt: number): 'tick' | 'shut' | null {
    if (this.left <= 0) return null;
    const before = Math.ceil(this.left);
    this.left = Math.max(0, this.left - dt);
    return this.left === 0 ? 'shut' : Math.ceil(this.left) < before ? 'tick' : null;
  }
  save(): unknown { return { passed: this.passed }; }
  load(d: unknown): void { this.passed = (d as { passed?: unknown } | null | undefined)?.passed === true; this.left = 0; }
}

/** 0..1..0 along a path with a rest at both ends, a pure function of time */
export function shuttle(time: number, period: number, rest = 0.2, phase = 0): number {
  const u = mod(time / period + phase, 1), move = 0.5 - rest, e = (t: number) => t * t * (3 - 2 * t);
  return u < rest ? 0 : u < 0.5 ? e((u - rest) / move) : u < 0.5 + rest ? 1 : 1 - e((u - 0.5 - rest) / move);
}
