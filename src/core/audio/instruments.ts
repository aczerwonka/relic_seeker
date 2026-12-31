import { type F32, type Rng, type Sample, SR, Svf, Tape, finish, hall, midi, noiseBed, range, rng, sineBed } from './dsp';

export type InstrumentName = 'pluck' | 'bell' | 'flute' | 'pad' | 'dark' | 'horn' | 'drum' | 'tom' | 'pulse';
interface Instrument { bases: readonly number[]; loop: boolean; db: number; make(note: number, r: Rng): Sample }

function pluck(note: number, r: Rng): Sample {
  // Karplus-Strong with a soft finger: gut-string harp
  const t = new Tape(2.6, r), d = t.d, period = SR / midi(note), L = Math.floor(period - 0.5), frac = period - 0.5 - L;
  const line = new Float32Array(L + 1), lp = new Svf(SR, 'lp');
  lp.set(Math.min(5200, midi(note) * 9), 0.6);
  for (let i = 0; i <= L; i++) line[i] = lp.tick(r() * 2 - 1);
  let p = 0, prev = 0;
  const loss = 10 ** (-3 / (midi(note) * (note < 60 ? 3.4 : 2.4)));
  for (let i = 0; i < d.length; i++) {
    const a = line[p]!, b = line[(p + 1) % (L + 1)]!;
    const x = b * (1 - frac) + a * frac;
    line[p] = (x + prev) * 0.5 * loss;
    prev = x;
    p = (p + 1) % (L + 1);
    d[i] = x;
  }
  t.tone({ dur: 0.5, f: midi(note), a: 0.003, d: 0.12, g: 0.12 });
  return hall(t.sample(), 1.4, 0.35);
}
function bell(note: number, r: Rng): Sample {
  const f = midi(note), t = new Tape(3.4, r);
  for (const [k, g, d] of [[0.5, 0.18, 1.3], [1, 1, 1.0], [1.002, 0.5, 1.2], [2.01, 0.35, 0.6], [2.99, 0.2, 0.35], [4.21, 0.13, 0.18], [5.43, 0.07, 0.09]] as const)
    t.tone({ dur: 3.4, f: f * k, a: 0.004, d, g });
  return hall(t.sample(), 1.8, 0.5);
}
function flute(note: number, r: Rng): Sample {
  // 3 s: breath onset, then a steady part [1 s..3 s] that is looped
  const sec = 3, sr = SR, body = sineBed(2, sr, 1, r, [1, 2, 3, 4].map((k) => ({ f: midi(note) * k, g: [1, 0.28, 0.12, 0.03][k - 1]! })))[0]!;
  const breath = noiseBed(2, sr, r, [{ mode: 'bp', f: midi(note) * 2, q: 3, g: 0.035 }, { mode: 'bp', f: midi(note), q: 9, g: 0.05 }]);
  const d = new Float32Array(sec * sr);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, j = (i + sr) % body.length; // phase-aligned so that 1 s..3 s spans exactly one bed
    d[i] = body[j]! * (1 - Math.exp(-t / 0.05)) * (1 + 0.07 * Math.sin(2 * Math.PI * 5 * t)) + breath[j]! * (1 + 5 * Math.exp(-t / 0.05));
  }
  return { ch: [d], sr };
}
function ensemble(note: number, r: Rng, harm: number, tilt: number, spread: number, odd = 1): Sample {
  const f = midi(note), parts: { f: number; g: number }[] = [];
  for (let k = 1; k <= harm; k++) {
    if (f * k > 7500) break;
    for (let v = 0; v < 5; v++) parts.push({ f: f * k * (1 + (v - 2) * spread + (r() - 0.5) * spread * 0.4), g: (k % 2 ? 1 : odd) / k ** tilt });
  }
  const sr = 22050;
  return { ch: sineBed(6, sr, 2, r, parts), sr };
}
function drum(note: number, r: Rng, sec: number): Sample {
  const f = midi(note), t = new Tape(sec, r);
  t.tone({ dur: sec, f: f * 1.7, f1: f, glide: 0.035, a: 0.002, d: sec * 0.24, g: 1 });
  t.tone({ dur: sec * 0.6, f: f * 2.3, f1: f * 1.6, glide: 0.03, d: sec * 0.1, g: 0.4 });
  t.noise({ dur: 0.12, mode: 'lp', f: 1400, f1: 300, a: 0.001, d: 0.025, g: 0.35 });
  t.noise({ dur: sec * 0.5, mode: 'bp', f: 220, q: 0.8, a: 0.004, d: sec * 0.08, g: 0.2 });
  return hall(t.sample(), 1.8, 0.4, 0.6);
}

/** Loop region for sustained instruments, in seconds. */
export const LOOP_FROM: Partial<Record<InstrumentName, number>> = { flute: 1, pad: 0, dark: 0, horn: 0 };

const DEF: Record<InstrumentName, Instrument> = {
  pluck: { bases: [50, 62, 74], loop: false, db: -16, make: pluck },
  bell: { bases: [71, 83], loop: false, db: -17, make: bell },
  flute: { bases: [67, 74], loop: true, db: -17, make: flute },
  pad: { bases: [50, 62], loop: true, db: -18, make: (n, r) => ensemble(n, r, 12, 1.35, 0.0022) },
  dark: { bases: [38], loop: true, db: -18, make: (n, r) => ensemble(n, r, 14, 1.15, 0.0035, 0.45) },
  horn: { bases: [57], loop: true, db: -17, make: (n, r) => ensemble(n, r, 9, 0.95, 0.0009) },
  drum: { bases: [33], loop: false, db: -13, make: (n, r) => drum(n, r, 1.8) },
  tom: { bases: [45], loop: false, db: -15, make: (n, r) => drum(n, r, 0.9) },
  pulse: {
    bases: [40], loop: false, db: -18, make: (n, r) =>
      hall(new Tape(0.9, r).tone({ dur: 0.9, f: midi(n), a: 0.012, d: 0.2, g: 1, h: [1, 0.45, 0.2, 0.08] }).sample(), 1.2, 0.35, 0.6),
  },
};
export const INSTRUMENTS = Object.keys(DEF) as InstrumentName[];
export const isSustained = (i: InstrumentName): boolean => DEF[i].loop;
export const basesOf = (i: InstrumentName): readonly number[] => DEF[i].bases;
export function nearestBase(i: InstrumentName, note: number): number {
  return DEF[i].bases.reduce((a, b) => (Math.abs(b - note) < Math.abs(a - note) ? b : a));
}

const cache = new Map<string, Sample>();
export function instrument(name: InstrumentName, base: number): Sample {
  const key = name + base;
  let s = cache.get(key);
  if (!s) {
    s = finish(DEF[name].make(base, rng(base * 977 + name.length * 31 + name.charCodeAt(0))), DEF[name].db, DEF[name].loop);
    cache.set(key, s);
  }
  return s;
}

/** Offline mixer for the printed cues (secret, solve, victory...). */
export class Score {
  readonly L: F32; readonly R: F32;
  private readonly r: Rng;
  constructor(sec: number, seed: number) {
    this.L = new Float32Array(Math.ceil(sec * SR));
    this.R = new Float32Array(this.L.length);
    this.r = rng(seed);
  }
  note(name: InstrumentName, note: number, at: number, g: number, dur = 9, attack = 0.02, release = 0.35): this {
    const base = nearestBase(name, note), s = instrument(name, base), a = s.ch[0]!, b = s.ch[1] ?? a;
    const step = (2 ** ((note - base) / 12) * s.sr) / SR, sus = isSustained(name);
    const start = Math.floor((at + range(this.r, 0, 0.008)) * SR), end = Math.floor((dur + release) * SR);
    const from = (LOOP_FROM[name] ?? 0) * s.sr, pan = range(this.r, -0.12, 0.12);
    for (let i = 0, p = 0; start + i < this.L.length; i++, p += step) {
      let e = g;
      if (sus) {
        if (i >= end) break;
        while (p >= a.length) p -= a.length - from;
        const t = i / SR;
        e *= Math.min(1, t / attack) * (t > dur ? 1 - (t - dur) / release : 1);
      } else if (p >= a.length - 1) break;
      const j = Math.floor(p), f = p - j, k = j + 1 < a.length ? j + 1 : from;
      this.L[start + i] = this.L[start + i]! + (a[j]! * (1 - f) + a[k]! * f) * e * (1 - pan);
      this.R[start + i] = this.R[start + i]! + (b[j]! * (1 - f) + b[k]! * f) * e * (1 + pan);
    }
    return this;
  }
  sample(): Sample {
    const n = this.L.length, f = Math.min(n * 0.3, SR * 1.2); // ringing tails fade instead of being cut
    for (let i = n - Math.floor(f); i < n; i++) { const k = ((n - i) / f) ** 1.5; this.L[i] = this.L[i]! * k; this.R[i] = this.R[i]! * k; }
    return { ch: [this.L, this.R], sr: SR };
  }
}
