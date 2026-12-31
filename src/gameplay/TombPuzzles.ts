/** Logic of the pharaoh's tomb (zone 8). Pure like PuzzleSystem.ts: no engine imports. */
import type { PuzzlePart } from './PuzzleSystem';

const ease = (t: number): number => t * t * (3 - 2 * t);
const frac = (v: number): number => ((v % 1) + 1) % 1;

/** Hall of the four jars: every jar stands on a drum with four signs; the wall paintings tell which sign belongs to which jar. */
export class JarLock implements PuzzlePart {
  steps: number[];
  constructor(readonly start: readonly number[], readonly target: readonly number[], readonly signs = 4) { this.steps = [...start]; }
  turn(i: number): boolean {
    if (this.solved || !(i in this.steps)) return false;
    this.steps[i] = (this.steps[i] + 1) % this.signs;
    return true;
  }
  /** quarter turns still missing */
  left(i: number): number { return (this.target[i] - this.steps[i] + this.signs) % this.signs; }
  get solved(): boolean { return this.steps.every((s, i) => s === this.target[i]); }
  save(): unknown { return [...this.steps]; }
  load(d: unknown): void { this.steps = this.start.map((v, i) => { const s = Array.isArray(d) ? (d[i] as number) : NaN; return Number.isInteger(s) && s >= 0 && s < this.signs ? s : v; }); }
}

export type Gift = 'heart' | 'feather';
/** Hall of scales: both treasures are found, carried here and weighed against each other. 0 = not found, 1 = she has it, 2 = on the scales */
export class Judgement implements PuzzlePart {
  heart = 0; feather = 0;
  take(g: Gift): boolean { if (this[g]) return false; this[g] = 1; return true; }
  lay(g: Gift): boolean { if (this[g] !== 1) return false; this[g] = 2; return true; }
  /** both have been found, wherever they are now */
  get found(): boolean { return this.heart > 0 && this.feather > 0; }
  get solved(): boolean { return this.heart === 2 && this.feather === 2; }
  /** -1 = the pan of the heart is down, 1 = the pan of the feather, 0 = level */
  get tilt(): number { return +(this.feather === 2) - +(this.heart === 2); }
  save(): unknown { return { heart: this.heart, feather: this.feather }; }
  load(d: unknown): void {
    const s = d as { heart?: unknown; feather?: unknown } | null | undefined, ok = (v: unknown): number => (v === 1 || v === 2 ? v : 0);
    this.heart = ok(s?.heart); this.feather = ok(s?.feather);
  }
}

/** Gallery: a door that stays open only for a while. Never saved: after loading all are shut and their levers work again. */
export class TimedGate {
  left = 0;
  constructor(readonly seconds: number) {}
  get open(): boolean { return this.left > 0; }
  start(): void { this.left = this.seconds; }
  /** true in the moment it falls shut; the clock stops while she stands in the opening */
  update(dt: number, blocked = false): boolean {
    if (!this.left) return false;
    this.left = Math.max(blocked ? 0.25 : 0, this.left - dt);
    return !this.left;
  }
  reset(): void { this.left = 0; }
}

/** The boulder in the descent: way rolled down `t` seconds after it was let loose, never further than `end`. It waits a moment behind her, then gathers speed. */
export const BOULDER = { wait: 0.9, accel: 3.4, top: 5.1 } as const;
export function boulderWay(t: number, end: number): number {
  const { wait, accel, top } = BOULDER, u = Math.max(0, t - wait), a = top / accel;
  return Math.min(end, u < a ? (accel * u * u) / 2 : (top * a) / 2 + top * (u - a));
}

/** Barque of the sun: 0..1 there and back, waiting `dwell` (share of the period) at both ends, even speed between them */
export function ferry(time: number, period: number, phase: number, dwell = 0.07): number {
  const u = frac(time / period + phase), half = 0.5 - dwell, e = 0.12;
  /** straight line with short rounded ends */
  const run = (t: number): number => { const v = 1 / (1 - e); return t < e ? (v * t * t) / (2 * e) : t > 1 - e ? 1 - (v * (1 - t) ** 2) / (2 * e) : v * (t - e / 2); };
  return u < dwell ? 0 : u < dwell + half ? run((u - dwell) / half) : u < 2 * dwell + half ? 1 : 1 - run((u - 2 * dwell - half) / half);
}

/** Third arm of the river: boats float past in a row, dive at the end and come up again at the beginning. `way` in metres from where they surface; `sunk` 0 = afloat, 1 = under water */
export function procession(time: number, i: number, n: number, speed: number, gap: number, afloat: number): { way: number; sunk: number } {
  const loop = n * gap, way = frac((time * speed + i * gap) / loop) * loop, dip = 1.6;
  const sunk = way < dip ? 1 - ease(way / dip) : way < afloat - dip ? 0 : way < afloat ? ease((way - afloat + dip) / dip) : 1;
  return { way, sunk };
}

/** Sleepers of the crypt rise wave after wave: number of the wave that may be awake now, waves.length when all are beaten */
export function waveOf(alive: readonly number[]): number { const i = alive.findIndex((n) => n > 0); return i < 0 ? alive.length : i; }
