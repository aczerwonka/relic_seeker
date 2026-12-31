/**
 * Lowers the resolution when frames are late, but only if that helps: when the processor is what holds the frame up, fewer pixels
 * change nothing except the picture. Every step down is a trial that is taken back unless frames get clearly shorter.
 */
export class Resolution {
  /** the picture is this many times smaller than it could be, per side */
  scale = 1;
  private slow = 0; private fast = 0; private sum = 0; private n = 0;
  private trial: { was: number; ms: number; t: number } | null = null;
  /** ms during which no other trial is made */
  private hold = 0;
  constructor(/** never smaller than this */ private readonly most = 2, private readonly step = 1.25) {}

  reset(): void { this.scale = 1; this.slow = this.fast = this.sum = this.n = this.hold = 0; this.trial = null; }
  /** one frame took `ms`; true when the scale has changed */
  frame(ms: number): boolean {
    this.hold = Math.max(0, this.hold - ms);
    if (this.trial) {
      this.trial.t += ms;
      if (this.trial.t < 600) return false; // new render targets
      this.sum += ms; this.n++;
      if (this.trial.t < 2600) return false;
      const { was, ms: before } = this.trial, now = this.sum / this.n;
      this.trial = null; this.sum = this.n = this.slow = this.fast = 0;
      if (now < before * 0.92) return false;
      this.scale = was; this.hold = 60_000;
      return true;
    }
    this.sum += ms; this.n++;
    this.slow = ms > 19.5 ? this.slow + ms : Math.max(0, this.slow - ms * 1.5);
    this.fast = ms < 17.2 ? this.fast + ms : 0;
    if (this.slow === 0) this.sum = this.n = 0;
    if (this.slow > 1800 && this.scale < this.most && !this.hold) {
      this.trial = { was: this.scale, ms: this.sum / this.n, t: 0 };
      this.scale = Math.min(this.most, this.scale * this.step);
      this.sum = this.n = this.slow = this.fast = 0;
      return true;
    }
    if (this.fast > 9000 && this.scale > 1) { this.scale = Math.max(1, this.scale / 1.08); this.fast = 0; return true; }
    return false;
  }
}
