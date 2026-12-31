import type { World } from './World';
import type { ZoneId } from '../core/contracts';

/** 0..1 value that eases toward its goal; `snap` for loading a save */
export class Tween {
  t = 0;
  private goal = 0;
  private done: (() => void) | null = null;
  constructor(world: World, zone: ZoneId, private seconds: number, private apply: (t: number) => void) {
    world.onUpdate(zone, (dt) => {
      if (this.t === this.goal) return;
      const s = Math.sign(this.goal - this.t);
      this.t = s > 0 ? Math.min(this.goal, this.t + dt / this.seconds) : Math.max(this.goal, this.t - dt / this.seconds);
      this.apply(this.t * this.t * (3 - 2 * this.t));
      if (this.t === this.goal) { const d = this.done; this.done = null; d?.(); }
    });
  }
  to(goal: number, done?: () => void): void { this.goal = goal; this.done = done ?? null; }
  snap(v: number): void { this.t = this.goal = v; this.done = null; this.apply(v); }
}
