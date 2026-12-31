import type { LoopKind, Sfx, Surface, ZoneId } from '../contracts';
import { type Curve, type Rng, type Sample, GLASS, IRON, STONE, Tape, WOOD, finish, noiseBed, range, rng, sineBed } from './dsp';
import { impulse } from './reverb';
import { INSTRUMENTS, type InstrumentName, Score, basesOf, instrument } from './instruments';

export interface SfxDef {
  /** number of baked variants */
  n: number;
  /** target loudness, dBFS (dsp.loudness) */
  db: number;
  /** reverb send */
  wet: number;
  /** random playback-rate spread */
  vary: number;
  ref?: number;
  /** ducks the music for the length of the cue */
  duck?: boolean;
  make(r: Rng): Sample;
}

const bell: Curve = (u) => Math.sin(Math.PI * u) ** 1.5;
/** quick rise at `p`, smooth fall */
const swell = (p: number, pow = 1.6): Curve => (u) => (u < p ? (u / p) ** 1.5 : ((1 - u) / (1 - p)) ** pow);
const plateau = (a: number, b: number): Curve => (u) => Math.min(1, u / a, (1 - u) / b);

/** voiceless effort: noise through vowel-ish formants, no pitch */
function breath(t: Tape, at: number, dur: number, g: number, f: number, fall: number, env: Curve): void {
  t.noise({ at, dur, mode: 'bp', f, f1: f * fall, q: 2.2, env, g });
  t.noise({ at, dur, mode: 'bp', f: f * 2.3, f1: f * 2.3 * fall, q: 2.6, env, g: g * 0.55 });
  t.noise({ at, dur, mode: 'hp', f: 4200, env, g: g * 0.16 });
}
function cloth(t: Tape, at: number, dur: number, g: number): void {
  t.noise({ at, dur, mode: 'bp', f: 2600, f1: 1700, q: 0.7, env: bell, g, rough: 0.8, roughHz: 45 });
}
function grit(t: Tape, at: number, dur: number, g: number, density = 90): void {
  t.scatter(at, dur, (u) => density * (1 - u * 0.8), (x, u) =>
    t.noise({ at: x, dur: 0.012, mode: 'bp', f: range(t.r, 1800, 5200), q: 1.6, a: 0.0008, d: 0.003, g: g * range(t.r, 0.3, 1) * (1 - u * 0.6) }));
}
function debris(t: Tape, at: number, dur: number, g: number, density: Curve, lo = 260, hi = 1700): void {
  t.scatter(at, dur, density, (x) => {
    const f = lo * (hi / lo) ** t.r(), k = g * range(t.r, 0.15, 1) * Math.min(1, 700 / f + 0.3);
    t.hit(x, f, STONE, k, range(t.r, 0.6, 1.3));
    t.noise({ at: x, dur: 0.03, mode: 'bp', f: f * 2.6, q: 1, a: 0.001, d: 0.007, g: k * 0.5 });
  });
}
function thud(t: Tape, at: number, f: number, g: number, d = 0.09): void {
  t.tone({ at, dur: d * 6, f: f * 1.8, f1: f, glide: 0.025, a: 0.002, d, g });
  t.noise({ at, dur: d * 3, mode: 'lp', f: f * 9, f1: f * 3, a: 0.001, d: d * 0.5, g: g * 0.4 });
}
function grind(t: Tape, at: number, dur: number, g: number, env: Curve): void {
  t.noise({ at, dur, mode: 'lp', f: 95, q: 0.8, env, g: g * 1.1, rough: 0.5, roughHz: 9 });
  t.noise({ at, dur, mode: 'bp', f: 260, q: 1.1, env, g: g * 0.6, rough: 0.8, roughHz: 24 });
  t.noise({ at, dur, mode: 'bp', f: 820, f1: 640, q: 1.3, env, g: g * 0.26, rough: 0.95, roughHz: 38 });
  t.noise({ at, dur, mode: 'bp', f: 2300, q: 1.2, env, g: g * 0.07, rough: 1, roughHz: 55 });
}
function crackles(t: Tape, at: number, dur: number, density: Curve, g: number): void {
  t.scatter(at, dur, density, (x) => {
    const k = g * range(t.r, 0.12, 1) ** 2;
    t.noise({ at: x, dur: 0.02, mode: 'bp', f: range(t.r, 900, 4600), q: 1.4, a: 0.0005, d: range(t.r, 0.0015, 0.005), g: k * 2 });
    if (k > g * 0.4) t.hit(x, range(t.r, 350, 900), WOOD, k * 0.7, 0.35);
  });
}
/** great bronze bell: a hum below the note, a sharp minor third, slow beating */
const toll = (n: number): SfxDef => ({ n: 1, db: -15, wet: 0.5, vary: 0, ref: 14, make: tape(3.4, (t) => {
  const f = 440 * 2 ** ((n - 69) / 12);
  t.noise({ dur: 0.05, mode: 'bp', f: f * 5, q: 0.8, a: 0.0005, d: 0.01, g: 0.35 });
  for (const [k, g, d] of [[0.5, 0.3, 1.1], [1, 0.42, 0.85], [1.004, 0.2, 0.9], [1.19, 0.2, 0.6], [1.5, 0.12, 0.45], [2, 0.22, 0.4], [2.74, 0.08, 0.2], [4.1, 0.05, 0.1]] as const) t.tone({ dur: 3.3, f: f * k, a: 0.002, d, g });
}) });
const tape = (sec: number, fn: (t: Tape, r: Rng) => void) => (r: Rng): Sample => {
  const t = new Tape(sec, r);
  fn(t, r);
  return t.sample();
};

/** animal voice: a rich low tone shaken by the vocal folds, through a throat of noise */
function throat(t: Tape, at: number, dur: number, f: number, f1: number, g: number, rough: number, hz: number, env: Curve, mouth = 6): void {
  const h = Array.from({ length: 14 }, (_, i) => 1 / (1 + ((i + 1 - mouth) / 3.2) ** 2) + 0.55 / (i + 1));
  t.tone({ at, dur, f, f1, glide: dur * 0.45, env, g: g * 0.22, h, vib: rough, vibHz: hz });
  t.tone({ at, dur, f: f * 1.013, f1: f1 * 0.985, glide: dur * 0.5, env, g: g * 0.16, h, vib: rough * 0.8, vibHz: hz * 1.31 });
  t.noise({ at, dur, mode: 'bp', f: f * mouth, f1: f1 * mouth, q: 1.6, env, g: g * 0.3, rough: 0.9, roughHz: hz });
  t.noise({ at, dur, mode: 'bp', f: 1900, q: 1.1, env, g: g * 0.07, rough: 0.9, roughHz: hz * 1.4 });
}

export const SFX: Record<Sfx, SfxDef> = {
  growl: { n: 3, db: -20, wet: 0.2, vary: 0.06, ref: 6, make: tape(1.5, (t, r) => {
    throat(t, 0, 1.45, range(r, 78, 96), range(r, 64, 74), 0.8, 0.12, 27, swell(0.3, 1.3), 7);
  }) },
  howl: { n: 2, db: -17, wet: 0.55, vary: 0.03, ref: 14, make: tape(3, (t, r) => {
    const f = range(r, 455, 500), env = plateau(0.16, 0.38);
    t.tone({ dur: 2.9, f: f * 0.55, f1: f, glide: 0.2, env, g: 0.5, h: [1, 0.42, 0.2, 0.08, 0.03], vib: 0.007, vibHz: 4.6 });
    t.tone({ at: 0.03, dur: 2.8, f: f * 0.55, f1: f * 1.004, glide: 0.23, env, g: 0.2, h: [1, 0.3, 0.12], vib: 0.011, vibHz: 5.3 });
    t.noise({ dur: 2.8, mode: 'bp', f, q: 5, env, g: 0.12 }); t.noise({ dur: 2.6, mode: 'bp', f: 1700, q: 0.9, env, g: 0.03 });
  }) },
  yelp: { n: 3, db: -18, wet: 0.25, vary: 0.08, ref: 7, make: tape(0.6, (t, r) => {
    const f = range(r, 620, 760);
    t.tone({ dur: 0.2, f: f * 0.8, f1: f * 1.35, glide: 0.04, env: swell(0.2, 1.4), g: 0.5, h: [1, 0.7, 0.4, 0.22, 0.1], vib: 0.03, vibHz: 38 });
    t.tone({ at: 0.18, dur: 0.38, f: f * 1.2, f1: f * 0.62, glide: 0.14, env: swell(0.12, 1.6), g: 0.32, h: [1, 0.5, 0.25, 0.1], vib: 0.02, vibHz: 11 });
    breath(t, 0, 0.45, 0.14, 900, 0.7, swell(0.15));
  }) },
  bite: { n: 3, db: -16, wet: 0.15, vary: 0.08, make: tape(0.6, (t, r) => {
    throat(t, 0, 0.42, range(r, 130, 160), 92, 0.6, 0.14, 34, swell(0.25, 1.3), 6);
    t.hit(0.1, range(r, 1500, 1900), WOOD, 0.4, 0.2); t.hit(0.112, 2400, STONE, 0.2, 0.15); thud(t, 0.1, 95, 0.6, 0.04); cloth(t, 0.1, 0.34, 0.4);
  }) },
  snarl: { n: 3, db: -17, wet: 0.28, vary: 0.05, ref: 8, make: tape(1.3, (t, r) => {
    const f = range(r, 215, 250);
    throat(t, 0, 1.2, f * 0.8, f * 1.05, 0.7, 0.1, 43, swell(0.38, 1.5), 5);
    t.noise({ at: 0.05, dur: 1.1, mode: 'bp', f: 2300, f1: 3100, q: 0.8, env: swell(0.4, 1.7), g: 0.3, rough: 0.6, roughHz: 44 });
  }) },
  roar: { n: 2, db: -11, wet: 0.45, vary: 0.03, ref: 13, make: tape(2.3, (t, r) => {
    throat(t, 0, 2.2, range(r, 74, 82), 56, 1.2, 0.16, 21, plateau(0.16, 0.45), 6);
    throat(t, 0.06, 1.9, 151, 104, 0.6, 0.14, 33, swell(0.25, 1.4), 5);
    t.tone({ dur: 2, f: 52, f1: 38, env: plateau(0.2, 0.5), g: 0.5, h: [1, 0.5] });
    t.drive(1.6);
  }) },
  grunt: { n: 3, db: -18, wet: 0.22, vary: 0.07, ref: 7, make: tape(0.8, (t, r) => {
    throat(t, 0, 0.4, range(r, 88, 100), 66, 0.9, 0.12, 24, swell(0.2, 1.5), 5);
    breath(t, 0.34, 0.4, 0.3, 480, 0.8, bell);
  }) },
  heal: { n: 1, db: -20, wet: 0.25, vary: 0, make: tape(1.3, (t) => {
    for (let i = 0; i < 9; i++) t.hit(0.02 + i * 0.022, 1500 + i * 60, IRON, 0.05, 0.06);
    cloth(t, 0.2, 0.4, 0.4); breath(t, 0.42, 0.5, 0.16, 720, 0.75, bell);
    [392, 523.3, 659.3].forEach((f, i) => t.tone({ at: 0.36 + i * 0.09, dur: 0.8, f, a: 0.01, d: 0.22, g: 0.13, h: [1, 0.3, 0.1] }));
  }) },
  jump: { n: 3, db: -26, wet: 0.12, vary: 0.05, make: tape(0.34, (t) => {
    breath(t, 0.01, 0.2, 0.5, 820, 0.72, swell(0.18));
    cloth(t, 0, 0.3, 0.16);
    grit(t, 0, 0.07, 0.25);
  }) },
  land: { n: 3, db: -21, wet: 0.2, vary: 0.06, make: tape(0.5, (t, r) => {
    thud(t, 0, 62, 0.9, 0.06);
    thud(t, 0.028, 75, 0.5, 0.05);
    t.hit(0.002, range(r, 330, 400), STONE, 0.3);
    grit(t, 0.01, 0.2, 0.4, 130);
    cloth(t, 0.02, 0.24, 0.12);
    breath(t, 0.05, 0.18, 0.07, 640, 0.8, swell(0.2));
  }) },
  grab: { n: 3, db: -22, wet: 0.18, vary: 0.06, make: tape(0.42, (t, r) => {
    for (const at of [0, 0.045]) {
      t.noise({ at, dur: 0.07, mode: 'bp', f: range(r, 700, 1000), q: 0.8, a: 0.001, d: 0.014, g: 0.8 });
      thud(t, at, 120, 0.35, 0.03);
    }
    grit(t, 0.03, 0.26, 0.4, 100);
    breath(t, 0.07, 0.2, 0.12, 700, 0.85, swell(0.2));
  }) },
  climb: { n: 2, db: -25, wet: 0.16, vary: 0.05, make: tape(0.95, (t) => {
    t.noise({ at: 0.05, dur: 0.4, mode: 'bp', f: 1500, f1: 900, q: 0.8, env: bell, g: 0.22, rough: 0.9, roughHz: 32 });
    cloth(t, 0.1, 0.6, 0.18);
    grit(t, 0.1, 0.5, 0.35, 70);
    breath(t, 0.18, 0.42, 0.3, 760, 0.7, swell(0.3));
    thud(t, 0.74, 85, 0.4, 0.04);
    grit(t, 0.74, 0.12, 0.3);
  }) },
  hurt: { n: 3, db: -21, wet: 0.14, vary: 0.06, make: tape(0.5, (t) => {
    thud(t, 0, 90, 0.55, 0.045);
    breath(t, 0.015, 0.17, 0.6, 980, 0.6, swell(0.1));
    breath(t, 0.22, 0.24, 0.16, 760, 1.15, bell);
    cloth(t, 0, 0.2, 0.14);
  }) },
  death: { n: 1, db: -23, wet: 0.35, vary: 0.02, make: tape(2.6, (t) => {
    breath(t, 0, 0.7, 0.3, 860, 0.5, swell(0.1, 2));
    thud(t, 0.42, 58, 0.8, 0.09);
    thud(t, 0.62, 70, 0.4, 0.06);
    cloth(t, 0.4, 0.5, 0.16);
    grit(t, 0.45, 0.4, 0.3);
    // soft falling low sixth: a farewell rather than a fail buzzer
    t.tone({ at: 0.5, dur: 2.1, f: 146.8, env: swell(0.2, 2), g: 0.1, h: [1, 0.4, 0.15] });
    t.tone({ at: 0.9, dur: 1.7, f: 87.3, env: swell(0.3, 2), g: 0.16, h: [1, 0.5, 0.2] });
  }) },
  splash: { n: 3, db: -19, wet: 0.22, vary: 0.08, make: tape(1.3, (t) => {
    thud(t, 0, 95, 0.6, 0.06);
    t.noise({ dur: 0.7, mode: 'bp', f: 900, f1: 2600, q: 0.5, a: 0.006, d: 0.14, g: 0.6 });
    t.noise({ at: 0.03, dur: 0.9, mode: 'hp', f: 3200, a: 0.03, d: 0.2, g: 0.12, rough: 0.6, roughHz: 40 });
    t.scatter(0.06, 1.1, (u) => 75 * (1 - u) ** 1.5, (x, u) => t.bubble(x, 0.2 * (1 - u * 0.6), 280, 1300));
  }) },
  lever: { n: 2, db: -20, wet: 0.35, vary: 0.04, make: tape(1.3, (t, r) => {
    for (let i = 0; i < 6; i++) t.hit(0.05 + i * 0.065 + r() * 0.012, 900 + i * 25, IRON, 0.1 + i * 0.012, 0.12);
    t.noise({ dur: 0.5, mode: 'bp', f: 420, f1: 620, q: 5, env: bell, g: 0.14, rough: 0.9, roughHz: 60 });
    thud(t, 0.5, 78, 0.8, 0.08);
    t.hit(0.5, 235, IRON, 0.5, 0.55);
    t.hit(0.512, 410, STONE, 0.4);
    t.hit(0.58, 320, IRON, 0.12, 0.4);
  }) },
  gateOpen: { n: 1, db: -14, wet: 0.45, vary: 0, ref: 14, make: tape(4.6, (t) => {
    thud(t, 0, 44, 1.1, 0.16);
    t.hit(0.01, 190, STONE, 0.7, 2);
    debris(t, 0.02, 0.6, 0.35, (u) => 45 * (1 - u));
    grind(t, 0.15, 3.85, 0.42, plateau(0.12, 0.08));
    t.tone({ at: 0.2, dur: 3.8, f: 38, env: plateau(0.15, 0.1), g: 0.3, h: [1, 0.6, 0.3], vib: 0.02, vibHz: 7 });
    debris(t, 0.4, 3.4, 0.3, () => 13);
    grit(t, 0.4, 3.5, 0.18, 50);
    thud(t, 3.95, 42, 1.2, 0.15);
    t.hit(3.96, 170, STONE, 0.7, 2);
    debris(t, 4.0, 0.5, 0.3, (u) => 40 * (1 - u));
  }) },
  stoneSlide: { n: 2, db: -22, wet: 0.28, vary: 0.06, ref: 8, make: tape(1.15, (t) => {
    grind(t, 0, 1.1, 0.4, plateau(0.12, 0.2));
    grit(t, 0.05, 0.95, 0.25, 70);
    debris(t, 0.1, 0.8, 0.12, () => 8, 500, 1800);
  }) },
  chainDrop: { n: 1, db: -16, wet: 0.45, vary: 0.02, ref: 12, make: tape(2.4, (t) => {
    // links run over the edge faster and faster, then the weight lands
    for (let x = 0.02, gap = 0.12; x < 1.25; x += gap, gap = Math.max(0.028, gap * 0.92)) {
      t.hit(x + t.r() * 0.01, range(t.r, 720, 1500), IRON, range(t.r, 0.12, 0.28), 0.28, 0.06);
      t.noise({ at: x, dur: 0.02, mode: 'bp', f: 3400, q: 1, a: 0.001, d: 0.005, g: 0.14 });
    }
    grind(t, 0.2, 1.05, 0.12, (u) => u);
    thud(t, 1.3, 46, 1.2, 0.16);
    t.hit(1.302, 150, STONE, 0.8, 2);
    t.hit(1.31, 260, IRON, 0.35, 0.9);
    debris(t, 1.33, 0.7, 0.28, (u) => 40 * (1 - u));
    for (let i = 0; i < 6; i++) t.hit(1.42 + i * 0.09 + t.r() * 0.04, range(t.r, 800, 1300), IRON, 0.1 * (1 - i / 7), 0.4);
  }) },
  button: { n: 2, db: -20, wet: 0.3, vary: 0.04, make: tape(0.6, (t) => {
    t.noise({ dur: 0.16, mode: 'bp', f: 700, f1: 420, q: 1, env: bell, g: 0.25, rough: 0.8, roughHz: 50 });
    thud(t, 0.13, 72, 0.8, 0.07);
    t.hit(0.13, 300, STONE, 0.5, 1.2);
    t.hit(0.14, 640, IRON, 0.1, 0.3);
  }) },
  mirrorTurn: { n: 2, db: -20, wet: 0.35, vary: 0.04, make: tape(0.85, (t) => {
    for (let i = 0; i < 6; i++) {
      const at = 0.03 + i * 0.1 + t.r() * 0.008;
      t.hit(at, 1150 + (i % 2) * 90, IRON, 0.2, 0.16);
      t.hit(at + 0.006, 420, WOOD, 0.22, 0.5);
    }
    grind(t, 0, 0.66, 0.13, plateau(0.15, 0.15));
    t.hit(0.66, 520, IRON, 0.25, 0.8);
    thud(t, 0.66, 100, 0.3, 0.04);
  }) },
  beamHit: { n: 1, db: -19, wet: 0.5, vary: 0.02, ref: 9, make: tape(1.8, (t) => {
    t.tone({ dur: 1.8, f: 146.8, env: swell(0.12, 2.2), g: 0.32, h: [1, 0.5, 0.33, 0.2, 0.1], vib: 0.004, vibHz: 6 });
    t.tone({ dur: 1.6, f: 220, env: swell(0.18, 2.2), g: 0.2, h: [1, 0.4, 0.2] });
    t.noise({ dur: 0.5, mode: 'bp', f: 700, f1: 3800, q: 1.4, env: swell(0.35), g: 0.12 });
    [587.3, 880, 1174.7, 1760].forEach((f, i) => t.tone({ at: 0.12 + i * 0.045, dur: 1.4, f, a: 0.006, d: 0.35, g: 0.11 / (1 + i * 0.4) }));
  }) },
  torchOn: { n: 2, db: -20, wet: 0.2, vary: 0.05, make: tape(1.1, (t) => {
    t.noise({ dur: 0.03, mode: 'hp', f: 2600, a: 0.001, d: 0.008, g: 0.3 });
    t.noise({ at: 0.02, dur: 0.7, mode: 'lp', f: 300, fm: (u) => 220 + 1500 * Math.exp(-(((u - 0.18) / 0.16) ** 2)), env: swell(0.16, 2), g: 0.75, rough: 0.35, roughHz: 22 });
    t.noise({ at: 0.03, dur: 0.6, mode: 'bp', f: 2400, q: 0.7, env: swell(0.15, 2.5), g: 0.1 });
    crackles(t, 0.12, 0.9, (u) => 34 * (1 - u), 0.45);
  }) },
  torchOff: { n: 1, db: -24, wet: 0.18, vary: 0.05, make: tape(0.65, (t) => {
    t.noise({ dur: 0.16, mode: 'lp', f: 900, f1: 200, env: swell(0.2), g: 0.5 });
    t.noise({ at: 0.05, dur: 0.55, mode: 'bp', f: 4200, f1: 2400, q: 0.8, a: 0.03, d: 0.13, g: 0.22, rough: 0.4, roughHz: 30 });
  }) },
  brazier: { n: 1, db: -16, wet: 0.4, vary: 0.04, ref: 9, make: tape(2.4, (t) => {
    t.tone({ at: 0.05, dur: 0.9, f: 95, f1: 44, glide: 0.12, a: 0.03, d: 0.2, g: 0.8 });
    t.noise({ dur: 1.5, mode: 'lp', f: 300, fm: (u) => 160 + 1700 * Math.exp(-(((u - 0.13) / 0.13) ** 2)), env: swell(0.12, 2.2), g: 0.9, rough: 0.35, roughHz: 16 });
    t.noise({ at: 0.05, dur: 1, mode: 'bp', f: 2600, f1: 1500, q: 0.6, env: swell(0.12, 2.6), g: 0.12 });
    t.noise({ at: 0.4, dur: 2, mode: 'lp', f: 240, env: plateau(0.2, 0.6), g: 0.2, rough: 0.6, roughHz: 12 });
    crackles(t, 0.2, 2.1, (u) => 40 * (1 - u * 0.8), 0.6);
  }) },
  shot: { n: 4, db: -7, wet: 0.5, vary: 0.05, ref: 10, make: tape(0.75, (t, r) => {
    t.noise({ dur: 0.02, mode: 'bp', f: range(r, 2600, 3200), q: 0.6, a: 0.0004, d: 0.003, g: 1.1 });
    t.noise({ dur: 0.25, mode: 'lp', f: 3400, f1: 260, a: 0.0008, d: 0.032, g: 1.2 });
    t.tone({ dur: 0.3, f: 210, f1: 52, glide: 0.022, a: 0.001, d: 0.055, g: 1.5 });
    t.drive(1.3);
    t.noise({ at: 0.015, dur: 0.7, mode: 'lp', f: 1100, f1: 220, a: 0.01, d: 0.12, g: 0.16 });
    t.hit(0.055, 1900, IRON, 0.035, 0.15); // slide
  }) },
  dryRicochet: { n: 3, db: -19, wet: 0.4, vary: 0.12, make: tape(0.7, (t, r) => {
    t.hit(0, range(r, 800, 1100), STONE, 0.5, 0.7);
    t.noise({ dur: 0.03, mode: 'bp', f: 2600, q: 0.8, a: 0.0006, d: 0.006, g: 0.5 });
    const f = range(r, 2100, 2700);
    t.tone({ at: 0.012, dur: 0.5, f, f1: f * 0.45, glide: 0.24, a: 0.01, d: 0.11, g: 0.1, vib: 0.018, vibHz: 34 });
    grit(t, 0.03, 0.25, 0.25, 70);
  }) },
  crystalBreak: { n: 2, db: -13, wet: 0.45, vary: 0.05, ref: 10, make: tape(1.9, (t) => {
    t.noise({ dur: 0.09, mode: 'hp', f: 2400, a: 0.0006, d: 0.014, g: 0.45 });
    thud(t, 0, 150, 0.35, 0.03);
    for (const f of [1180, 1690, 2510, 3340]) t.hit(0, f, GLASS, 0.13, 0.9, 0.05);
    t.scatter(0.02, 1.3, (u) => 85 * (1 - u) ** 2 + 4, (x, u) => t.hit(x, range(t.r, 1900, 5600), GLASS, 0.1 * range(t.r, 0.2, 1) * (1 - u * 0.7), range(t.r, 0.12, 0.45)));
  }) },
  draw: { n: 2, db: -26, wet: 0.12, vary: 0.05, make: tape(0.36, (t) => {
    t.noise({ dur: 0.17, mode: 'bp', f: 1300, f1: 2600, q: 0.8, env: bell, g: 0.4, rough: 0.6, roughHz: 60 });
    t.hit(0.15, 1550, IRON, 0.2, 0.15);
    t.hit(0.21, 2150, IRON, 0.22, 0.12);
  }) },
  holster: { n: 2, db: -27, wet: 0.12, vary: 0.05, make: tape(0.36, (t) => {
    t.noise({ dur: 0.2, mode: 'bp', f: 2100, f1: 1000, q: 0.8, env: bell, g: 0.4, rough: 0.6, roughHz: 60 });
    thud(t, 0.17, 150, 0.4, 0.025);
    t.hit(0.17, 1150, IRON, 0.12, 0.12);
  }) },
  secret: { n: 1, db: -18, wet: 0.1, vary: 0, duck: true, make: () => {
    const s = new Score(4.2, 5);
    // lydian climb that turns back before it resolves
    [62, 69, 73, 76, 80, 78, 85].forEach((n, i) => s.note('pluck', n, i * 0.115, 0.75).note('bell', n + 12, i * 0.115 + 0.01, 0.2 + i * 0.04));
    return s.note('bell', 86, 0.98, 0.5).note('bell', 90, 1.02, 0.3).note('pad', 62, 0.3, 0.22, 1.6, 0.5, 1.6).note('pad', 69, 0.3, 0.2, 1.6, 0.5, 1.6).note('pad', 73, 0.5, 0.18, 1.4, 0.5, 1.6).sample();
  } },
  checkpoint: { n: 1, db: -21, wet: 0.1, vary: 0, duck: true, make: () =>
    new Score(3.6, 6).note('bell', 74, 0, 0.7).note('bell', 81, 0.17, 0.8).note('pluck', 62, 0, 0.6).note('pluck', 69, 0.17, 0.5)
      .note('pad', 62, 0, 0.25, 1.2, 0.3, 1.6).note('pad', 69, 0.1, 0.2, 1.2, 0.3, 1.6).sample() },
  solve: { n: 1, db: -20, wet: 0.1, vary: 0, duck: true, make: () => {
    const s = new Score(4.4, 7);
    s.note('drum', 33, 0, 0.7).note('drum', 33, 0.66, 0.9);
    for (const [n, at, d] of [[62, 0, 0.3], [69, 0.22, 0.3], [71, 0.44, 0.22], [74, 0.66, 1.6]] as const)
      s.note('horn', n - 12, at, 0.5, d, 0.04, 0.6).note('horn', n, at, 0.35, d, 0.04, 0.6).note('pluck', n + 12, at, 0.4);
    for (const n of [50, 57, 62, 66, 69]) s.note('pad', n, 0.66, 0.28, 1.6, 0.1, 1.8);
    [78, 81, 86].forEach((n, i) => s.note('bell', n, 0.8 + i * 0.12, 0.35));
    return s.sample();
  } },
  victory: { n: 1, db: -20, wet: 0.08, vary: 0, duck: true, make: () => {
    const s = new Score(13.8, 8), b = 0.5;
    // the title motif (A D E F#) grown into a full statement: D | Bm | G | A | D
    const chords: readonly [number, number, readonly number[]][] = [
      [0, 5, [50, 57, 62, 66]], [5, 3, [47, 54, 62, 66]], [8, 4, [43, 55, 59, 62]], [12, 4, [45, 57, 61, 64]], [16, 6, [38, 50, 57, 62, 66, 69]]];
    for (const [at, len, notes] of chords) {
      for (const n of notes) s.note('pad', n, at * b, 0.3, len * b, 0.12, at === 16 ? 2.4 : 0.4);
      s.note('dark', notes[0]! - 12, at * b, 0.35, len * b, 0.05, at === 16 ? 2 : 0.3).note('drum', 33, at * b, at === 16 ? 1 : 0.8);
      for (let i = 0; i < Math.min(len, 5) * 2; i++) s.note('pluck', notes[(i * 2 + 1) % notes.length]! + 12 + (i % 4 === 3 ? 12 : 0), (at + i / 2) * b, 0.3);
    }
    const tune: readonly [number, number, number][] = [
      [0, 1, 69], [1, 1.5, 74], [2.5, 0.5, 76], [3, 2, 78], [5, 0.5, 76], [5.5, 0.5, 74], [6, 2, 71],
      [8, 1, 67], [9, 1, 71], [10, 1, 74], [11, 1.5, 79], [12.5, 0.5, 78], [13, 2, 76], [15, 0.5, 74], [15.5, 0.5, 76], [16, 6, 78]];
    for (const [at, len, n] of tune) s.note('horn', n - 12, at * b, 0.5, len * b * 0.92, 0.05, 0.3).note('flute', n, at * b, 0.26, len * b * 0.92, 0.05, 0.4);
    for (const at of [2, 4, 7, 10, 11, 14, 15, 15.5, 15.75]) s.note('tom', 45 + (at % 2 ? 3 : 0), at * b, 0.5);
    [74, 78, 81, 86, 90].forEach((n, i) => s.note('bell', n, 8.1 + i * 0.13, 0.35));
    return s.note('bell', 86, 9.6, 0.25).note('bell', 81, 10.3, 0.2).sample();
  } },
  tileShake: { n: 2, db: -21, wet: 0.2, vary: 0.06, make: tape(0.75, (t) => {
    t.noise({ dur: 0.7, mode: 'lp', f: 130, env: plateau(0.1, 0.4), g: 0.4, rough: 0.7, roughHz: 22 });
    debris(t, 0, 0.62, 0.4, (u) => 42 * (1 - u * 0.5), 420, 1500);
    grit(t, 0, 0.65, 0.3, 90);
  }) },
  tileFall: { n: 2, db: -17, wet: 0.45, vary: 0.05, ref: 9, make: tape(2.1, (t) => {
    t.hit(0, 260, STONE, 0.9, 1.6);
    t.noise({ dur: 0.06, mode: 'bp', f: 1500, q: 0.7, a: 0.001, d: 0.012, g: 0.6 });
    debris(t, 0.02, 0.5, 0.35, (u) => 50 * (1 - u));
    t.noise({ at: 0.1, dur: 0.75, mode: 'bp', f: 520, f1: 210, q: 1, env: swell(0.6), g: 0.12 });
    thud(t, 0.95, 48, 0.75, 0.13);
    t.hit(0.955, 210, STONE, 0.4, 2);
    debris(t, 0.97, 0.9, 0.2, (u) => 45 * (1 - u) ** 2 + 2);
  }) },
  bladeWhoosh: { n: 3, db: -20, wet: 0.25, vary: 0.07, ref: 7, make: tape(0.8, (t) => {
    const sweep: Curve = (u) => 260 + 780 * Math.sin(Math.PI * u) ** 2;
    t.noise({ dur: 0.78, mode: 'bp', f: 500, fm: sweep, q: 1.8, env: (u) => Math.sin(Math.PI * u) ** 3, g: 0.7 });
    t.noise({ dur: 0.78, mode: 'bp', f: 500, fm: (u) => sweep(u) * 4.3, q: 2.4, env: (u) => Math.sin(Math.PI * u) ** 5, g: 0.13 });
    t.tone({ at: 0.18, dur: 0.6, f: 1240, env: swell(0.35, 2), g: 0.012, h: [1, 0, 0.5] });
  }) },
  bell0: toll(52), bell1: toll(57), bell2: toll(61), bell3: toll(64),
  uiMove: { n: 1, db: -26, wet: 0, vary: 0.02, make: tape(0.12, (t) => {
    t.tone({ dur: 0.1, f: 620, a: 0.003, d: 0.018, g: 0.5, h: [1, 0.3] });
    t.hit(0, 380, WOOD, 0.4, 0.4);
  }) },
  uiSelect: { n: 1, db: -25, wet: 0, vary: 0, make: () =>
    new Score(1.3, 9).note('pluck', 69, 0, 0.7).note('pluck', 74, 0.07, 0.8).note('bell', 86, 0.07, 0.15).sample() },
};
export const SFX_NAMES = Object.keys(SFX) as Sfx[];

export const STEP_VARIANTS = 5;
const STEP: Record<Surface, { db: number; wet: number; make(r: Rng): Sample }> = {
  stone: { db: -18, wet: 0.24, make: tape(0.26, (t, r) => {
    t.hit(0, range(r, 480, 620), STONE, 0.55, 0.55);
    t.noise({ dur: 0.02, mode: 'bp', f: range(r, 1700, 2300), q: 0.9, a: 0.0008, d: 0.0045, g: 0.55 });
    thud(t, 0, 95, 0.4, 0.022);
    // the toe rolls down after the heel
    t.noise({ at: range(r, 0.05, 0.075), dur: 0.05, mode: 'bp', f: 1200, q: 0.8, a: 0.004, d: 0.012, g: 0.17 });
    grit(t, 0.012, 0.16, 0.32, 120);
  }) },
  water: { db: -20, wet: 0.18, make: tape(0.5, (t) => {
    thud(t, 0, 120, 0.25, 0.03);
    t.noise({ dur: 0.3, mode: 'bp', f: 750, f1: 2100, q: 0.6, a: 0.012, d: 0.05, g: 0.5 });
    t.noise({ at: 0.05, dur: 0.3, mode: 'hp', f: 3500, a: 0.03, d: 0.06, g: 0.07 });
    t.scatter(0.03, 0.36, (u) => 60 * (1 - u), (x, u) => t.bubble(x, 0.26 * (1 - u * 0.6), 380, 1400));
  }) },
  wood: { db: -19, wet: 0.16, make: tape(0.3, (t, r) => {
    t.hit(0, range(r, 165, 205), WOOD, 0.9);
    t.hit(0.003, range(r, 420, 520), WOOD, 0.3, 0.7);
    t.noise({ dur: 0.02, mode: 'bp', f: 1500, q: 0.8, a: 0.001, d: 0.004, g: 0.25 });
    t.hit(range(r, 0.055, 0.08), range(r, 210, 260), WOOD, 0.22, 0.7);
    if (r() < 0.5) t.noise({ at: 0.05, dur: 0.16, mode: 'bp', f: range(r, 500, 800), q: 9, env: bell, g: 0.05, rough: 0.9, roughHz: 70 });
  }) },
  dirt: { db: -21, wet: 0.08, make: tape(0.24, (t) => {
    thud(t, 0, 80, 0.4, 0.025);
    t.noise({ dur: 0.18, mode: 'lp', f: 900, f1: 350, a: 0.005, d: 0.028, g: 0.45, rough: 0.6, roughHz: 80 });
    t.scatter(0.005, 0.15, () => 150, (x) => t.noise({ at: x, dur: 0.01, mode: 'bp', f: range(t.r, 1000, 3000), q: 1.2, a: 0.001, d: 0.003, g: 0.15 }));
  }) },
};
export const stepWet = (s: Surface): number => STEP[s].wet;
export const SURFACES = Object.keys(STEP) as Surface[];

const per = (u: number, k: number, ph: number): number => Math.sin(2 * Math.PI * (k * u + ph));

export interface LoopDef {
  db: number; ref: number; rolloff: number; wet: number; hrtf: boolean;
  /** a second copy at another speed hides the loop period */
  layers: readonly number[];
  make(r: Rng): Sample;
}
export const LOOPS: Record<LoopKind, LoopDef> = {
  waterfall: { db: -26, ref: 6, rolloff: 1.25, wet: 0.12, hrtf: true, layers: [0.93, 1.09], make: (r) => ({ sr: 32000, ch: [noiseBed(7, 32000, r, [
    { mode: 'lp', f: 170, g: 0.55, mod: (u) => 1 + 0.25 * per(u, 3, 0.1) + 0.12 * per(u, 11, 0.4) },
    { mode: 'bp', f: 620, q: 0.6, g: 0.42, mod: (u) => 1 + 0.18 * per(u, 5, 0.3), fm: (u) => 1 + 0.12 * per(u, 4, 0.6) },
    { mode: 'bp', f: 2300, q: 0.6, g: 0.2, mod: (u) => 1 + 0.2 * per(u, 7, 0.8) },
    { mode: 'hp', f: 5200, g: 0.055, mod: (u) => 1 + 0.25 * per(u, 9, 0.2) },
  ])] }) },
  river: { db: -26, ref: 4, rolloff: 1.4, wet: 0.08, hrtf: false, layers: [0.95, 1.12], make: (r) => {
    const sr = 32000, t = new Tape(7, r, sr, true);
    t.d.set(noiseBed(7, sr, r, [
      { mode: 'bp', f: 420, q: 0.7, g: 0.2, mod: (u) => 1 + 0.35 * per(u, 4, 0) },
      { mode: 'bp', f: 1500, q: 0.8, g: 0.1, mod: (u) => 1 + 0.4 * per(u, 6, 0.5), fm: (u) => 1 + 0.2 * per(u, 5, 0.2) },
    ]));
    t.scatter(0, 7, () => 42, (x) => t.bubble(x, 0.13 * range(r, 0.2, 1), 300, 1150));
    return t.sample();
  } },
  fire: { db: -28, ref: 2.5, rolloff: 1.7, wet: 0.08, hrtf: false, layers: [0.96, 1.07], make: (r) => {
    const sr = 32000, t = new Tape(8, r, sr, true);
    t.d.set(noiseBed(8, sr, r, [
      { mode: 'lp', f: 190, g: 0.3, mod: (u) => 1 + 0.25 * per(u, 9, 0) + 0.2 * per(u, 23, 0.4) + 0.12 * per(u, 61, 0.2) },
      { mode: 'bp', f: 700, q: 0.6, g: 0.055, mod: (u) => 1 + 0.4 * per(u, 14, 0.3) + 0.25 * per(u, 37, 0.7) },
    ]));
    crackles(t, 0, 8, (u) => 9 + 7 * per(u, 3, 0.2), 0.4);
    return t.sample();
  } },
  gears: { db: -26, ref: 6, rolloff: 1.4, wet: 0.22, hrtf: false, layers: [1], make: (r) => {
    const sec = 6, t = new Tape(sec, r, SR_GEARS, true);
    t.d.set(noiseBed(sec, SR_GEARS, r, [
      { mode: 'lp', f: 110, g: 0.3, mod: (u) => 1 + 0.4 * per(u, 6, 0) },
      { mode: 'bp', f: 340, q: 1.6, g: 0.1, mod: (u) => 0.6 + 0.5 * Math.max(0, per(u, 6, 0.1)) },
      { mode: 'bp', f: 980, q: 3, g: 0.025, mod: (u) => Math.max(0, per(u, 3, 0.3)) },
    ]));
    for (let i = 0; i < 12; i++) {
      const at = i * 0.5 + range(r, 0, 0.012);
      thud(t, at, i % 2 ? 78 : 66, 0.35, 0.05);
      t.hit(at, i % 2 ? 330 : 285, IRON, 0.12, 0.35);
      t.hit(at + 0.02, 420, WOOD, 0.14, 0.8);
      t.hit(at + 0.25, 620, IRON, 0.035, 0.2);
    }
    return t.sample();
  } },
  beamHum: { db: -28, ref: 3.5, rolloff: 1.5, wet: 0.2, hrtf: false, layers: [1], make: (r) => ({ sr: 22050, ch: sineBed(5, 22050, 1, r, [
    { f: 73.4, g: 0.5 }, { f: 73.8, g: 0.4 }, { f: 110, g: 0.35 }, { f: 146.8, g: 0.5 }, { f: 147.4, g: 0.4 }, { f: 220, g: 0.25 }, { f: 220.6, g: 0.2 },
    { f: 293.7, g: 0.16 }, { f: 440.2, g: 0.09 }, { f: 587.4, g: 0.05 }, { f: 588, g: 0.05 }, { f: 880.6, g: 0.02 }]) }) },
  wind: { db: -29, ref: 8, rolloff: 1, wet: 0.05, hrtf: false, layers: [0.9, 1.13], make: (r) => ({ sr: 22050, ch: [windBed(r, 1)] }) },
};
const SR_GEARS = 32000;

function windBed(r: Rng, gust: number): Sample['ch'][number] {
  const g: Curve = (u) => 0.62 + gust * (0.3 * per(u, 1, 0.1) + 0.2 * per(u, 3, 0.45) + 0.1 * per(u, 7, 0.7));
  return noiseBed(11, 22050, r, [
    { mode: 'lp', f: 230, g: 0.4, mod: g },
    { mode: 'bp', f: 480, q: 1.5, g: 0.18, mod: (u) => g(u) ** 2, fm: (u) => 0.7 + 0.6 * g(u) },
    { mode: 'bp', f: 1150, q: 3.5, g: 0.035, mod: (u) => g(u) ** 3, fm: (u) => 0.7 + 0.5 * g(u) },
  ]);
}

export type Bed = 'garden' | 'cave' | 'hall' | 'summit';
export const BEDS: Record<Bed, { db: number; make(r: Rng): Sample }> = {
  garden: { db: -39, make: (r) => ({ sr: 22050, ch: [0, 1].map(() => noiseBed(11, 22050, r, [
    { mode: 'bp', f: 260, q: 0.5, g: 0.2, mod: (u) => 0.8 + 0.3 * per(u, 2, 0.2) },
    { mode: 'bp', f: 3200, q: 0.6, g: 0.05, mod: (u) => 0.5 + 0.35 * per(u, 3, 0.6) + 0.15 * per(u, 8, 0.1) }, // leaves
  ])) }) },
  cave: { db: -40, make: (r) => ({ sr: 22050, ch: [0, 1].map(() => noiseBed(11, 22050, r, [
    { mode: 'lp', f: 120, g: 0.5, mod: (u) => 0.8 + 0.25 * per(u, 2, 0) },
    { mode: 'bp', f: 310, q: 4, g: 0.09, mod: (u) => 0.6 + 0.4 * per(u, 1, 0.3), fm: (u) => 1 + 0.12 * per(u, 2, 0.5) },
  ])) }) },
  hall: { db: -39, make: (r) => ({ sr: 22050, ch: [0, 1].map(() => noiseBed(11, 22050, r, [
    { mode: 'lp', f: 160, g: 0.4 },
    { mode: 'bp', f: 73, q: 9, g: 0.25, mod: (u) => 0.7 + 0.3 * per(u, 3, 0.2) },
    { mode: 'bp', f: 520, q: 3, g: 0.04, mod: (u) => 0.5 + 0.4 * per(u, 1, 0.6) },
  ])) }) },
  summit: { db: -36, make: (r) => ({ sr: 22050, ch: [windBed(r, 0.9), windBed(r, 0.9)] }) },
};

export type Detail = 'bird' | 'drip' | 'creak';
export const DETAILS: Record<Detail, { n: number; db: number; make(r: Rng): Sample }> = {
  bird: { n: 4, db: -36, make: (r) => {
    const t = new Tape(1.2, r), base = range(r, 2300, 3400), k = 2 + Math.floor(r() * 4);
    for (let i = 0; i < k; i++) {
      const f = base * range(r, 0.85, 1.2);
      t.tone({ at: 0.03 + i * range(r, 0.13, 0.19), dur: range(r, 0.07, 0.13), f, f1: f * range(r, 0.75, 1.35), glide: 0.05, env: bell, g: 0.5 });
    }
    return t.sample();
  } },
  drip: { n: 5, db: -33, make: (r) => {
    const t = new Tape(0.35, r), f = range(r, 700, 1700);
    t.tone({ dur: 0.12, f, f1: f * 1.5, glide: 0.05, a: 0.002, d: 0.022, g: 1 });
    if (r() < 0.6) t.tone({ at: range(r, 0.06, 0.12), dur: 0.1, f: f * 1.3, f1: f * 1.9, glide: 0.04, a: 0.002, d: 0.015, g: 0.4 });
    return t.sample();
  } },
  creak: { n: 3, db: -34, make: (r) => {
    const t = new Tape(1.8, r);
    grind(t, 0, 1.6, 0.25, bell);
    t.hit(range(r, 0.3, 1), range(r, 180, 300), IRON, 0.3, 1.5);
    return t.sample();
  } },
};

/** Every buffer the engine can need, addressed by a string key. */
export type Key = `sfx:${Sfx}:${number}` | `step:${Surface}:${number}` | `loop:${LoopKind}` | `bed:${Bed}` | `det:${Detail}:${number}` | `inst:${InstrumentName}:${number}` | `ir:${ZoneId | 0}:${number}`;
export function bake(key: Key): Sample {
  const [kind, name, v] = key.split(':') as [string, string, string?];
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const r = rng(h);
  switch (kind) {
    case 'ir': return { ch: impulse(Number(name) as ZoneId | 0, Number(v)), sr: Number(v) };
    case 'inst': return instrument(name as InstrumentName, Number(v));
    case 'sfx': { const d = SFX[name as Sfx]; return finish(d.make(r), d.db); }
    case 'step': { const d = STEP[name as Surface]; return finish(d.make(r), d.db); }
    case 'loop': { const d = LOOPS[name as LoopKind]; return finish(d.make(r), d.db, true); }
    case 'bed': { const d = BEDS[name as Bed]; return finish(d.make(r), d.db, true); }
    default: { const d = DETAILS[name as Detail]; return finish(d.make(r), d.db); }
  }
}
export function allKeys(rate = 48000): Key[] {
  const k: Key[] = [];
  for (const z of [0, 1, 2, 3, 4, 5] as const) k.push(`ir:${z}:${rate}`);
  for (const s of SURFACES) for (let i = 0; i < STEP_VARIANTS; i++) k.push(`step:${s}:${i}`);
  for (const s of SFX_NAMES) for (let i = 0; i < SFX[s].n; i++) k.push(`sfx:${s}:${i}`);
  for (const l of Object.keys(LOOPS) as LoopKind[]) k.push(`loop:${l}`);
  for (const b of Object.keys(BEDS) as Bed[]) k.push(`bed:${b}`);
  for (const d of Object.keys(DETAILS) as Detail[]) for (let i = 0; i < DETAILS[d].n; i++) k.push(`det:${d}:${i}`);
  for (const i of INSTRUMENTS) for (const b of basesOf(i)) k.push(`inst:${i}:${b}`);
  return k;
}
