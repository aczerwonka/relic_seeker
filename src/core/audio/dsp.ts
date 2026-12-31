// Tiny offline synthesis toolkit. Sounds are baked once into Float32Arrays, so playback costs a single
// AudioBufferSource per voice and the DSP can be tested in plain Node without an AudioContext.
export type F32 = Float32Array<ArrayBuffer>;
export type Rng = () => number;
export interface Sample { ch: F32[]; sr: number }
export type Curve = (u: number) => number;

export const SR = 44100;
const TAU = Math.PI * 2;
const CTRL = 32; // control-rate block, envelopes and cutoffs are updated once per block

export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const range = (r: Rng, a: number, b: number): number => a + (b - a) * r();
export const midi = (n: number): number => 440 * 2 ** ((n - 69) / 12);

type Mode = 'lp' | 'hp' | 'bp';

/** Zero-delay state variable filter: stays stable while the cutoff is swept. */
export class Svf {
  private s1 = 0; private s2 = 0;
  private a1 = 0; private a2 = 0; private a3 = 0; private k = 1;
  constructor(private readonly sr: number, private readonly mode: Mode) {}
  set(f: number, q: number): void {
    const g = Math.tan(Math.PI * Math.min(Math.max(f, 10), this.sr * 0.45) / this.sr);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }
  tick(x: number): number {
    const v3 = x - this.s2;
    const v1 = this.a1 * this.s1 + this.a2 * v3;
    const v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * v1 - this.s1;
    this.s2 = 2 * v2 - this.s2;
    return this.mode === 'lp' ? v2 : this.mode === 'bp' ? v1 * this.k : x - this.k * v1 - v2;
  }
}
/** Gain that brings filtered white noise back to about unit RMS, so layer gains below read as RMS levels. */
function noiseComp(mode: Mode, f: number, q: number, sr: number): number {
  const ny = sr / 2;
  const bw = mode === 'lp' ? f * 1.2 : mode === 'hp' ? ny - f : (1.57 * f) / q;
  return 1.732 * Math.min(14, Math.sqrt(ny / Math.max(20, Math.min(bw, ny))));
}

export interface NoiseOpt {
  at?: number; dur: number;
  mode?: Mode; f: number; f1?: number; q?: number;
  /** cutoff over the normalised duration; overrides f..f1 */
  fm?: Curve;
  /** attack s, decay time constant s; or a full envelope */
  a?: number; d?: number; env?: Curve;
  g: number;
  /** random amplitude jitter 0..1 at roughHz: stick-slip of stone, turbulence of fire */
  rough?: number; roughHz?: number;
}
export interface ToneOpt {
  at?: number; dur: number; f: number; f1?: number; glide?: number;
  a?: number; d?: number; env?: Curve; g: number;
  h?: readonly number[]; vib?: number; vibHz?: number;
}
export type ModeSet = readonly (readonly [ratio: number, decay: number, gain: number])[];

export const STONE: ModeSet = [[1, .045, 1], [1.59, .035, .7], [2.31, .025, .55], [3.07, .018, .4], [4.2, .012, .3]];
export const IRON: ModeSet = [[1, .3, .7], [1.47, .24, .6], [2.09, .2, .6], [2.56, .15, .45], [3.4, .1, .35], [4.3, .07, .25], [5.6, .05, .18]];
export const WOOD: ModeSet = [[1, .06, 1], [2.41, .035, .5], [3.9, .02, .25], [5.8, .012, .12]];
export const GLASS: ModeSet = [[1, .3, .8], [2.32, .22, .55], [2.71, .18, .4], [4.25, .11, .3]];

export class Tape {
  readonly d: F32;
  constructor(sec: number, readonly r: Rng, readonly sr = SR, private readonly wrap = false) {
    this.d = new Float32Array(Math.ceil(sec * sr));
  }
  private env(o: { a?: number; d?: number; env?: Curve; dur: number }, t: number): number {
    if (o.env) return o.env(Math.min(1, t / o.dur));
    const a = o.a ?? 0.002;
    const v = t < a ? t / a : Math.exp(-(t - a) / (o.d ?? o.dur / 4));
    return v * Math.min(1, (o.dur - t) / Math.min(0.02, o.dur * 0.3)); // never end on a step
  }
  noise(o: NoiseOpt): this {
    const { d, sr, r } = this;
    const mode = o.mode ?? 'lp', q = o.q ?? 0.7, start = Math.floor((o.at ?? 0) * sr);
    const n = Math.floor(o.dur * sr), f = new Svf(sr, mode), len = d.length;
    const rough = o.rough ?? 0, hold = Math.max(1, Math.round(sr / (o.roughHz ?? 30) / CTRL));
    let g = 0, from = 1, to = 1, block = 0;
    for (let i = 0; i < n; i += CTRL, block++) {
      const u = i / n;
      const fc = o.fm ? o.fm(u) : o.f * ((o.f1 ?? o.f) / o.f) ** u;
      f.set(fc, q);
      if (block % hold === 0) { from = to; to = 1 - rough * r(); }
      const jit = from + (to - from) * ((block % hold) / hold);
      const target = this.env(o, Math.min(o.dur, (i + CTRL) / sr)) * o.g * jit * noiseComp(mode, fc, q, sr);
      const m = Math.min(CTRL, n - i), dg = (target - g) / CTRL;
      for (let j = 0; j < m; j++) {
        g += dg;
        let p = start + i + j;
        if (p >= len) { if (!this.wrap) return this; p %= len; }
        d[p] = d[p]! + f.tick(r() * 2 - 1) * g;
      }
    }
    return this;
  }
  tone(o: ToneOpt): this {
    const { d, sr } = this;
    const start = Math.floor((o.at ?? 0) * sr), n = Math.floor(o.dur * sr), len = d.length;
    const h = o.h ?? [1], glide = o.glide ?? o.dur / 4;
    let ph = this.r() * 0.01, g = 0;
    for (let i = 0; i < n; i += CTRL) {
      const t = i / sr;
      const base = o.f1 === undefined ? o.f : o.f1 + (o.f - o.f1) * Math.exp(-t / glide);
      const w = (TAU * base * (1 + (o.vib ?? 0) * Math.sin(TAU * (o.vibHz ?? 5) * t))) / sr;
      const dg = (this.env(o, Math.min(o.dur, (i + CTRL) / sr)) * o.g - g) / CTRL;
      const m = Math.min(CTRL, n - i);
      for (let j = 0; j < m; j++) {
        g += dg; ph += w;
        let p = start + i + j;
        if (p >= len) { if (!this.wrap) return this; p %= len; }
        let v = 0;
        for (let k = 0; k < h.length; k++) if (h[k]) v += h[k]! * Math.sin(ph * (k + 1));
        d[p] = d[p]! + v * g;
      }
    }
    return this;
  }
  /** struck resonant body: sum of damped partials */
  hit(at: number, f: number, set: ModeSet, g: number, decay = 1, jitter = 0.03): this {
    const { d, sr, r } = this;
    for (const [ratio, dec, gain] of set) {
      const fr = f * ratio * (1 + (r() * 2 - 1) * jitter);
      if (fr > sr * 0.45) continue;
      const tau = dec * decay, w = (TAU * fr) / sr, k = Math.exp(-1 / (tau * sr));
      const c = Math.cos(w) * k, s = Math.sin(w) * k;
      let x = g * gain, y = 0;
      const start = Math.floor(at * sr), n = Math.floor(tau * 7 * sr);
      for (let i = 0; i < n; i++) {
        const nx = x * c - y * s;
        y = x * s + y * c; x = nx;
        let p = start + i;
        if (p >= d.length) { if (!this.wrap) break; p %= d.length; }
        d[p] = d[p]! + y;
      }
    }
    return this;
  }
  /** Poisson events; density in events/s over normalised time */
  scatter(at: number, dur: number, density: Curve, fn: (t: number, u: number) => void): this {
    for (let t = 0; ;) {
      t += -Math.log(1 - this.r() * 0.9999) / Math.max(0.5, density(t / dur));
      if (t >= dur) return this;
      fn(at + t, t / dur);
    }
  }
  bubble(at: number, g: number, lo = 350, hi = 1300): this {
    const f = range(this.r, lo, hi), dur = range(this.r, 0.03, 0.09);
    return this.tone({ at, dur, f, f1: f * range(this.r, 1.4, 2.1), glide: dur, a: 0.004, d: dur / 3, g });
  }
  drive(k: number): this {
    const { d } = this;
    for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i]! * k);
    return this;
  }
  sample(): Sample { return { ch: [this.d], sr: this.sr }; }
}

/** Loudest 60 ms window, bass-discounted (1-pole HP at 150 Hz), max over channels. Good enough to balance one-shots by ear level. */
export function loudness(s: Sample): number {
  let best = 0;
  const win = Math.floor(s.sr * 0.06), k = Math.exp((-TAU * 150) / s.sr);
  for (const d of s.ch) {
    let lp = 0, acc = 0, n = 0;
    for (let i = 0; i < d.length; i++) {
      lp = d[i]! * (1 - k) + lp * k;
      const x = d[i]! - lp * 0.85;
      acc += x * x;
      if (++n === win) { best = Math.max(best, acc / n); acc = n = 0; }
    }
    if (n > win / 4) best = Math.max(best, acc / win);
  }
  return Math.sqrt(best);
}

/** DC removal, level to `db` (loudness above), soft ceiling .95, click-free ends */
export function finish(s: Sample, db: number, loop = false): Sample {
  for (const d of s.ch) {
    if (loop) {
      let m = 0;
      for (const x of d) m += x;
      m /= d.length;
      for (let i = 0; i < d.length; i++) d[i] = d[i]! - m;
    } else {
      const k = 1 - (TAU * 18) / s.sr;
      let x1 = 0, y = 0;
      for (let i = 0; i < d.length; i++) { const x = d[i]!; y = x - x1 + k * y; x1 = x; d[i] = y; }
    }
  }
  let peak = 1e-6;
  for (const d of s.ch) for (const x of d) peak = Math.max(peak, Math.abs(x));
  const g = Math.min(10 ** (db / 20) / Math.max(1e-6, loudness(s)), 1.7 / peak);
  for (const d of s.ch) {
    const f0 = Math.min(40, d.length), f1 = Math.min(Math.floor(s.sr * 0.03), d.length);
    for (let i = 0; i < d.length; i++) {
      let x = d[i]! * g;
      const a = Math.abs(x);
      if (a > 0.6) x = Math.sign(x) * (0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35));
      if (!loop) x *= Math.min(1, i / f0, (d.length - 1 - i) / f1);
      d[i] = x;
    }
  }
  return s;
}

/** Freeverb-style hall printed into musical samples, so they sound finished in any zone. */
export function hall(s: Sample, tail: number, wet: number, damp = 0.35): Sample {
  const { sr } = s, n = s.ch[0]!.length + Math.floor(tail * sr);
  const out: F32[] = [];
  for (let c = 0; c < 2; c++) {
    const src = s.ch[c] ?? s.ch[0]!, d = new Float32Array(n), w = new Float32Array(n);
    for (const base of [1116, 1188, 1277, 1356, 1422, 1491]) {
      const L = Math.floor((base + c * 23) * sr / 44100), line = new Float32Array(L);
      const fb = 10 ** ((-3 * L) / sr / (tail * 1.1));
      let p = 0, lp = 0;
      for (let i = 0; i < n; i++) {
        const y = line[p]!;
        lp = y * (1 - damp) + lp * damp;
        line[p] = (i < src.length ? src[i]! : 0) + lp * fb;
        if (++p === L) p = 0;
        w[i] = w[i]! + y;
      }
    }
    for (const base of [556, 441, 341]) {
      const L = Math.floor((base + c * 23) * sr / 44100), line = new Float32Array(L);
      let p = 0;
      for (let i = 0; i < n; i++) {
        const b = line[p]!, x = w[i]!;
        w[i] = b - x * 0.5;
        line[p] = x + b * 0.5;
        if (++p === L) p = 0;
      }
    }
    for (let i = 0; i < n; i++) d[i] = (i < src.length ? src[i]! : 0) + w[i]! * wet * 0.16;
    out.push(d);
  }
  return { ch: out, sr };
}

export interface LoopLayer { mode: Mode; f: number; q?: number; g: number; mod?: Curve; fm?: Curve }
/** Seamless noise bed: the overhang is cross-faded (equal power) into the head; mod/fm must be 1-periodic. */
export function noiseBed(sec: number, sr: number, r: Rng, layers: readonly LoopLayer[]): F32 {
  const n = Math.floor(sec * sr), x = Math.floor(sr * 0.5), out = new Float32Array(n);
  for (const l of layers) {
    const f = new Svf(sr, l.mode), q = l.q ?? 0.7;
    let g = 0;
    for (let i = 0; i < n + x; i++) {
      if (i % CTRL === 0) {
        const u = (i / n) % 1, fc = l.f * (l.fm ? l.fm(u) : 1);
        f.set(fc, q);
        g = l.g * (l.mod ? l.mod(u) : 1) * noiseComp(l.mode, fc, q, sr);
      }
      const y = f.tick(r() * 2 - 1) * g;
      if (i < x) out[i] = out[i]! + y * Math.sin((i / x) * Math.PI / 2);
      else if (i < n) out[i] = out[i]! + y;
      else out[i - n] = out[i - n]! + y * Math.cos(((i - n) / x) * Math.PI / 2);
    }
  }
  return out;
}

/** Sine bank whose partials are snapped to the loop length: seamless, ensemble-like pads and hums. */
export function sineBed(sec: number, sr: number, ch: number, r: Rng, partials: readonly { f: number; g: number }[]): F32[] {
  const n = Math.floor(sec * sr), out = Array.from({ length: ch }, () => new Float32Array(n));
  let idx = 0;
  for (const p of partials) {
    const w = (TAU * Math.max(1, Math.round((p.f * n) / sr))) / n, c = Math.cos(w), s = Math.sin(w);
    const ph = r() * TAU, pan = (0.5 + idx++ * 0.618034) % 1; // golden ratio: even spread, balanced channels
    let x = Math.cos(ph), y = Math.sin(ph);
    const gl = p.g * (ch === 1 ? 1 : Math.cos(pan * Math.PI / 2)), gr = p.g * Math.sin(pan * Math.PI / 2);
    const L = out[0]!, R = out[1];
    for (let i = 0; i < n; i++) {
      const nx = x * c - y * s;
      y = x * s + y * c; x = nx;
      L[i] = L[i]! + y * gl;
      if (R) R[i] = R[i]! + y * gr;
    }
  }
  return out;
}
