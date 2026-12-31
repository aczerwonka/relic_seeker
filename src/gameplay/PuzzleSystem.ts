/** Pure puzzle logic: no engine imports, so unit tests cover exactly what the game runs. */

export interface PuzzlePart { save(): unknown; load(d: unknown): void }

/** Zone 1: N levers open the gate, any order, one-way. */
export class LeverPuzzle implements PuzzlePart {
  pulled: boolean[];
  constructor(n: number) { this.pulled = Array(n).fill(false); }
  pull(i: number): boolean {
    if (i < 0 || i >= this.pulled.length || this.pulled[i]) return false;
    this.pulled[i] = true;
    return true;
  }
  get count(): number { return this.pulled.filter(Boolean).length; }
  get solved(): boolean { return this.pulled.every(Boolean); }
  save(): unknown { return [...this.pulled]; }
  load(d: unknown): void { if (Array.isArray(d)) this.pulled = this.pulled.map((_, i) => d[i] === true); }
}

/** Zone 2: three braziers, only a burning torch lights them. */
export class BrazierPuzzle extends LeverPuzzle {
  light(i: number, torchBurning: boolean): boolean { return torchBurning && this.pull(i); }
}

// ───────── Zone 3: mirrors ─────────
export interface V2 { x: number; z: number }
export interface MirrorDef { pos: V2; /** eighths of a turn, normal angle from +Z clockwise */ step: number; reachable?: boolean }
export interface BeamResult { points: V2[]; hits: number[]; altar: boolean }

/** Horizontal light ray bouncing between discs. Mirrors are single-sided planes that turn in 45° steps, so the angle is exact. */
export class MirrorPuzzle implements PuzzlePart {
  on = false;
  steps: number[];
  static readonly HIT = 0.7;
  constructor(readonly source: V2, readonly dir: V2, readonly mirrors: MirrorDef[], readonly altar: V2, readonly wallRadius: number, readonly center: V2) {
    this.steps = mirrors.map((m) => m.step);
  }
  rotate(i: number): void { this.steps[i] = (this.steps[i] + 1) % 8; }
  static normal(step: number): V2 { const a = (step * Math.PI) / 4; return { x: Math.sin(a), z: Math.cos(a) }; }
  trace(): BeamResult {
    const points: V2[] = [{ ...this.source }], hits: number[] = [];
    if (!this.on) return { points, hits, altar: false };
    let p = { ...this.source }, d = { ...this.dir }, last = -1;
    for (let bounce = 0; bounce < 8; bounce++) {
      let best = Infinity, at = -2;
      const test = (q: V2, id: number, r: number) => {
        const rx = q.x - p.x, rz = q.z - p.z, t = rx * d.x + rz * d.z;
        if (id !== last && t > 0.05 && t < best && Math.abs(rx * d.z - rz * d.x) < r) { best = t; at = id; }
      };
      this.mirrors.forEach((m, i) => test(m.pos, i, MirrorPuzzle.HIT));
      test(this.altar, -1, 0.6);
      if (at === -2) { points.push(this.toWall(p, d)); return { points, hits, altar: false }; }
      if (at === -1) { points.push({ ...this.altar }); return { points, hits, altar: true }; }
      const m = this.mirrors[at], n = MirrorPuzzle.normal(this.steps[at]), dot = d.x * n.x + d.z * n.z;
      points.push({ ...m.pos });
      if (dot > -0.05) return { points, hits, altar: false }; // back or edge of the mirror stops the light
      hits.push(at);
      d = { x: d.x - 2 * dot * n.x, z: d.z - 2 * dot * n.z };
      p = { ...m.pos };
      last = at;
    }
    return { points, hits, altar: false };
  }
  private toWall(p: V2, d: V2): V2 {
    const x = p.x - this.center.x, z = p.z - this.center.z, b = x * d.x + z * d.z, c = x * x + z * z - this.wallRadius ** 2;
    const t = -b + Math.sqrt(Math.max(0, b * b - c));
    return { x: p.x + d.x * t, z: p.z + d.z * t };
  }
  get solved(): boolean { const r = this.trace(); return r.altar && r.hits.length === this.mirrors.length; }
  save(): unknown { return { on: this.on, steps: [...this.steps] }; }
  load(d: unknown): void {
    const s = d as { on?: boolean; steps?: number[] } | undefined;
    if (!s) return;
    this.on = s.on === true;
    if (Array.isArray(s.steps)) this.steps = this.steps.map((v, i) => (Number.isInteger(s.steps![i]) ? ((s.steps![i] % 8) + 8) % 8 : v));
  }
}

/** Floor plate held down while something rests on it; latches once solved. */
export class PlatePuzzle implements PuzzlePart {
  pressed = false;
  constructor(readonly pos: V2, readonly radius: number) {}
  update(block: V2): boolean {
    const was = this.pressed;
    if (!was && Math.hypot(block.x - this.pos.x, block.z - this.pos.z) < this.radius) this.pressed = true;
    return this.pressed && !was;
  }
  save(): unknown { return this.pressed; }
  load(d: unknown): void { this.pressed = d === true; }
}

/** Zone 4: slab trembles, then drops 1.5 s after the first step, comes back later. */
export class CollapseTimer {
  static readonly DELAY = 1.5;
  static readonly GONE = 4;
  t = -1;
  get state(): 'solid' | 'shaking' | 'fallen' { return this.t < 0 ? 'solid' : this.t < CollapseTimer.DELAY ? 'shaking' : 'fallen'; }
  step(): boolean { if (this.t >= 0) return false; this.t = 0; return true; }
  update(dt: number): 'fall' | 'reset' | null {
    if (this.t < 0) return null;
    const before = this.state;
    this.t += dt;
    if (before === 'shaking' && this.state === 'fallen') return 'fall';
    if (this.t > CollapseTimer.DELAY + CollapseTimer.GONE) { this.t = -1; return 'reset'; }
    return null;
  }
  reset(): void { this.t = -1; }
}

/** Zone 4 blade: angle is a pure function of time, so the hazard is learnable and testable. */
export function bladeAngle(time: number, period: number, phase: number, amplitude = 1.05): number {
  return Math.sin((time / period + phase) * Math.PI * 2) * amplitude;
}

/** Zone 5 serpents: 0 = in the wall, 1 = fully out. Neighbours follow each other, so there is always time to hop on. */
export function headReach(time: number, period: number, i: number): number {
  const u = ((((time / period - i * 0.16) % 1) + 1) % 1) * period, move = 0.7, out = period - 1.9;
  const e = (t: number) => t * t * (3 - 2 * t);
  return u < move ? e(u / move) : u < move + out ? 1 : u < 2 * move + out ? 1 - e((u - move - out) / move) : 0;
}

/** Zone 5 lift: goes up with a passenger, waits while someone is upstairs, comes back for the next one. */
export class LiftCycle {
  static readonly SPEED = 1.9;
  y: number;
  private v = 0;
  private wait = 0;
  constructor(readonly low: number, readonly high: number) { this.y = low; }
  reset(): void { this.y = this.low; this.v = this.wait = 0; }
  update(dt: number, passenger: boolean, upstairs: boolean): 'start' | 'stop' | null {
    const up = passenger || (upstairs && this.y > (this.low + this.high) / 2), goal = up ? this.high : this.low;
    if (Math.abs(goal - this.y) < 1e-3) { this.y = goal; this.v = 0; this.wait = 0.6; return null; }
    if ((this.wait -= dt) > 0) return null;
    const was = this.v, d = goal - this.y, want = Math.sign(d) * Math.min(LiftCycle.SPEED, Math.sqrt(2 * 1.6 * Math.abs(d)) + 0.05);
    this.v += Math.max(-2.2 * dt, Math.min(2.2 * dt, want - this.v));
    const step = this.v * dt;
    if (Math.abs(step) >= Math.abs(d) && step * d > 0) { this.y = goal; this.v = 0; this.wait = 0.6; return 'stop'; }
    this.y += step;
    return was === 0 ? 'start' : null;
  }
}

export type FinaleStep = 'climb' | 'relic' | 'orbit' | 'done';
/** Order of the ending: targets open the way, relic starts the orbit, then the summary. */
export class FinaleSequence implements PuzzlePart {
  step: FinaleStep = 'climb';
  targets: boolean[];
  private t = 0;
  static readonly ORBIT = 11;
  constructor(targets: number) { this.targets = Array(targets).fill(false); }
  hitTarget(i: number): boolean {
    if (this.targets[i] !== false) return false;
    this.targets[i] = true;
    if (this.targets.every(Boolean) && this.step === 'climb') this.step = 'relic';
    return true;
  }
  get wayOpen(): boolean { return this.step !== 'climb'; }
  /** endings without targets are opened from outside */
  ready(): void { if (this.step === 'climb') this.step = 'relic'; }
  takeRelic(): boolean {
    if (this.step !== 'relic') return false;
    this.step = 'orbit';
    this.t = 0;
    return true;
  }
  update(dt: number): boolean {
    if (this.step !== 'orbit') return false;
    this.t += dt;
    if (this.t < FinaleSequence.ORBIT) return false;
    this.step = 'done';
    return true;
  }
  save(): unknown { return [...this.targets]; }
  load(d: unknown): void {
    this.step = 'climb';
    this.targets = this.targets.map(() => false);
    if (Array.isArray(d)) d.forEach((v, i) => { if (v === true) this.hitTarget(i); });
  }
}

// ───── zones 3, 4 ─────
export type Spot = readonly [number, number, number];
/** Zone 3 engine room: wheels put on the empty axles of a wall. Axle 0 is the driver and the last one the driven wheel, both fixed. */
export class GearTrain implements PuzzlePart {
  static readonly TOL = 0.05;
  /** wheel on every empty axle, -1 = none */
  slots: number[];
  /** wheel the player carries; not saved, it returns to where it lay last */
  carried = -1;
  /** floor under wheels that were put down away from their first place */
  rest: (Spot | null)[];
  constructor(readonly axles: readonly { x: number; y: number }[], readonly drive: number, readonly wheels: readonly number[], readonly answer: readonly number[]) { this.slots = Array(axles.length - 2).fill(-1); this.rest = wheels.map(() => null); }
  /** pitch radius of whatever turns on axle i, 0 = empty */
  radius(i: number): number { return i === 0 || i === this.axles.length - 1 ? this.drive : this.wheels[this.slots[i - 1]] ?? 0; }
  /** free space between the teeth of neighbours: below zero they would overlap */
  gap(i: number): number {
    const a = this.axles[i], b = this.axles[i + 1], r = this.radius(i), q = this.radius(i + 1);
    return r && q ? Math.hypot(a.x - b.x, a.y - b.y) - r - q : NaN;
  }
  pick(wheel: number): boolean {
    if (this.carried >= 0 || this.solved || this.slots.includes(wheel)) return false;
    this.carried = wheel;
    return true;
  }
  place(slot: number): 'ok' | 'big' | null {
    if (this.carried < 0 || this.slots[slot] !== -1) return null;
    this.slots[slot] = this.carried;
    if (this.gap(slot) < -GearTrain.TOL || this.gap(slot + 1) < -GearTrain.TOL) { this.slots[slot] = -1; return 'big'; }
    this.carried = -1;
    return 'ok';
  }
  drop(at: Spot): void {
    if (this.carried < 0) return;
    this.rest[this.carried] = at;
    this.carried = -1;
  }
  take(slot: number): boolean {
    if (this.solved || this.carried >= 0 || this.slots[slot] < 0) return false;
    this.carried = this.slots[slot];
    this.slots[slot] = -1;
    return true;
  }
  /** number of axles that turn, counted from the driver */
  get turning(): number {
    let n = 1;
    while (n < this.axles.length && Math.abs(this.gap(n - 1)) <= GearTrain.TOL) n++;
    return n;
  }
  /** angular speed of axle i relative to the driver; 0 beyond the first break */
  speed(i: number): number { return i < this.turning ? (i % 2 ? -1 : 1) * (this.drive / this.radius(i)) : 0; }
  get solved(): boolean { return this.turning === this.axles.length; }
  /** saves made before the engine room existed: the hall was already running */
  force(): void { this.slots = [...this.answer]; this.carried = -1; }
  save(): unknown { return { slots: [...this.slots], rest: [...this.rest] }; }
  /** older saves hold the bare list of axles */
  load(s: unknown): void {
    this.carried = -1;
    const o = (Array.isArray(s) ? { slots: s } : s ?? {}) as { slots?: unknown; rest?: unknown }, d = o.slots;
    this.rest = this.wheels.map((_, i) => {
      const r = Array.isArray(o.rest) ? o.rest[i] as Spot : null;
      return Array.isArray(r) && r.length === 3 && r.every(Number.isFinite) ? r : null;
    });
    const seen = new Set<number>();
    this.slots = this.slots.map((_, i) => {
      const v = Array.isArray(d) ? d[i] as number : -1, ok = Number.isInteger(v) && v >= 0 && v < this.wheels.length && !seen.has(v);
      if (ok) seen.add(v);
      return ok ? v : -1;
    });
  }
}

/** Zone 4 belfry: strike the bells in the order of the melody; a wrong note starts it again. */
export class MelodyPuzzle implements PuzzlePart {
  at = 0;
  constructor(readonly tune: readonly number[]) {}
  get solved(): boolean { return this.at >= this.tune.length; }
  strike(bell: number): 'next' | 'wrong' | 'solved' | null {
    if (this.solved) return null;
    if (bell !== this.tune[this.at]) { this.at = bell === this.tune[0] ? 1 : 0; return 'wrong'; }
    this.at++;
    return this.solved ? 'solved' : 'next';
  }
  save(): unknown { return this.solved; }
  load(d: unknown): void { this.at = d === true ? this.tune.length : 0; }
}

/** Zone 4 terrace of fire: bowls lit in one order; a wrong one puts all of them out. */
export class OrderPuzzle implements PuzzlePart {
  lit: boolean[];
  constructor(readonly order: readonly number[]) { this.lit = order.map(() => false); }
  get count(): number { return this.lit.filter(Boolean).length; }
  get solved(): boolean { return this.lit.every(Boolean); }
  light(i: number): 'next' | 'wrong' | 'solved' | null {
    if (this.lit[i] !== false) return null;
    if (this.order[this.count] !== i) { this.lit.fill(false); return 'wrong'; }
    this.lit[i] = true;
    return this.solved ? 'solved' : 'next';
  }
  save(): unknown { return [...this.lit]; }
  load(d: unknown): void {
    this.lit.fill(false);
    // only a beginning of the right order can be true
    if (Array.isArray(d)) for (const i of this.order) { if (d[i] !== true) break; this.lit[i] = true; }
  }
}

/** Zone 4 wind wheel: place of seat i, relative to the axle; `out` is the horizontal direction in the plane of the wheel. Seats rise on the near side. */
export function wheelSeat(time: number, period: number, i: number, n: number, r: number): { out: number; y: number } {
  const a = (time / period + i / n) * Math.PI * 2;
  return { out: -Math.cos(a) * r, y: Math.sin(a) * r };
}

// ───── zones 1, 2 ─────
/** Zone 1 gate: two counterweights and the sun disc from the crypt. Saves from before the crypt know two levers only. */
export class GatePuzzle extends LeverPuzzle {
  static readonly DISC = 2;
  constructor() { super(3); }
  override load(d: unknown): void {
    if (Array.isArray(d) && d.length === 2 && d.every((v) => v === true)) this.pulled = [true, true, true];
    else super.load(d);
  }
}

/** Zone 1 crypt: guardians turn by quarters (0 north, 1 east, 2 south, 3 west); the middle one drags its neighbours along. */
export class GuardianPuzzle implements PuzzlePart {
  steps: number[];
  /** the disc behind them has been taken */
  taken = false;
  constructor(readonly start: readonly number[], readonly target: readonly number[]) { this.steps = [...start]; }
  /** guardians that moved */
  turn(i: number): number[] {
    if (this.solved || i < 0 || i >= this.steps.length) return [];
    const mid = this.steps.length >> 1, moved = i === mid ? this.steps.map((_, k) => k) : [i];
    for (const k of moved) this.steps[k] = (this.steps[k] + 1) % 4;
    return moved;
  }
  get solved(): boolean { return this.steps.every((s, i) => s === this.target[i]); }
  take(): boolean {
    if (!this.solved || this.taken) return false;
    return (this.taken = true);
  }
  save(): unknown { return { steps: [...this.steps], taken: this.taken }; }
  load(d: unknown): void {
    const s = d as { steps?: unknown; taken?: unknown } | null | undefined, a = Array.isArray(s?.steps) ? (s.steps as unknown[]) : [];
    this.steps = this.start.map((v, i) => (Number.isInteger(a[i]) ? (((a[i] as number) % 4) + 4) % 4 : v));
    this.taken = s?.taken === true;
    if (this.taken) this.steps = [...this.target];
  }
}

/** Zone 2 cave of echoes: crystals ring one after another, the listener answers in the same order. Three rounds, each one longer. */
export class EchoPuzzle implements PuzzlePart {
  static readonly NOTE = 0.72;
  static readonly PAUSE = 1.1;
  round = 0;
  phase: 'idle' | 'listen' | 'answer' | 'done' = 'idle';
  private t = 0;
  private at = 0;
  constructor(readonly crystals: number, readonly rounds: readonly number[] = [3, 4, 5]) {}
  get solved(): boolean { return this.phase === 'done'; }
  /** never the same crystal twice in a row, so every note is seen */
  notes(round = this.round): number[] {
    const out: number[] = [];
    let s = 7 + round * 5;
    for (let i = 0; i < (this.rounds[round] ?? 0); i++) {
      s = (s * 29 + 17) % 101;
      let n = s % this.crystals;
      if (n === out[i - 1]) n = (n + 1) % this.crystals;
      out.push(n);
    }
    return out;
  }
  /** how many notes of this round have been answered */
  get answered(): number { return this.phase === 'answer' ? this.at : 0; }
  listen(): boolean {
    if (this.phase === 'done' || this.phase === 'listen') return false;
    this.phase = 'listen';
    this.t = -EchoPuzzle.PAUSE;
    this.at = 0;
    return true;
  }
  /** the crystal that starts to ring now, or -1 */
  update(dt: number): number {
    if (this.phase !== 'listen') return -1;
    this.t += dt;
    const seq = this.notes();
    if (this.at < seq.length && this.t >= this.at * EchoPuzzle.NOTE) return seq[this.at++];
    if (this.at === seq.length && this.t >= seq.length * EchoPuzzle.NOTE) { this.phase = 'answer'; this.at = 0; }
    return -1;
  }
  answer(i: number): 'note' | 'round' | 'done' | 'wrong' | null {
    if (this.phase !== 'answer') return null;
    const seq = this.notes();
    if (seq[this.at] !== i) { this.phase = 'idle'; this.listen(); return 'wrong'; }
    if (++this.at < seq.length) return 'note';
    if (++this.round >= this.rounds.length) { this.phase = 'done'; return 'done'; }
    this.phase = 'idle';
    this.listen();
    return 'round';
  }
  save(): unknown { return { round: this.round }; }
  load(d: unknown): void {
    const r = (d as { round?: unknown } | null | undefined)?.round;
    this.round = Number.isInteger(r) ? Math.max(0, Math.min(this.rounds.length, r as number)) : 0;
    this.phase = this.round >= this.rounds.length ? 'done' : 'idle';
    this.t = this.at = 0;
  }
}
