import type { ZoneId } from '../contracts';
import { type F32, rng } from './dsp';

interface Space {
  len: number;
  /** RT60 */
  rt: number;
  /** pre-delay of the diffuse tail */
  pre: number;
  /** tail brightness at start / end, Hz */
  hi: number; lo: number;
  tail: number;
  early: readonly (readonly [time: number, gain: number])[];
  /** return level */
  wet: number;
  /** s; long rooms recirculate a short impulse at exactly the RT60 slope: a full 3.8 s convolution costs three times as much CPU */
  ring?: number;
}
export const SPACES: Record<ZoneId | 0, Space> = {
  0: { len: 1.2, rt: 0.95, pre: 0.03, hi: 5200, lo: 1500, tail: 0.35, early: [[0.028, 0.5], [0.047, 0.6], [0.083, 0.4], [0.121, 0.25]], wet: 0.7 },
  1: { len: 1.2, rt: 0.95, pre: 0.03, hi: 5200, lo: 1500, tail: 0.35, early: [[0.028, 0.5], [0.047, 0.6], [0.083, 0.4], [0.121, 0.25]], wet: 0.7 },
  2: { ring: 0.67, len: 1.5, rt: 3.7, pre: 0.06, hi: 2800, lo: 420, tail: 0.55, early: [[0.07, 0.4], [0.19, 0.8], [0.37, 0.5], [0.56, 0.32], [0.83, 0.2]], wet: 1.25 },
  3: { ring: 0.53, len: 1.2, rt: 2.6, pre: 0.035, hi: 4600, lo: 900, tail: 0.7, early: [[0.04, 0.3], [0.066, 0.3], [0.102, 0.25]], wet: 1.05 },
  4: { len: 0.9, rt: 0.8, pre: 0.09, hi: 2400, lo: 700, tail: 0.14, early: [[0.11, 0.35], [0.31, 0.22], [0.47, 0.1]], wet: 0.42 },
  5: { len: 2.4, rt: 2.1, pre: 0.06, hi: 3000, lo: 800, tail: 0.5, early: [[0.06, 0.4], [0.17, 0.42], [0.31, 0.3], [0.46, 0.18]], wet: 0.7 },
  6: { ring: 0.6, len: 1.3, rt: 3.1, pre: 0.045, hi: 3200, lo: 520, tail: 0.6, early: [[0.05, 0.4], [0.13, 0.5], [0.24, 0.35], [0.41, 0.2]], wet: 1.1 },
  7: { len: 0.7, rt: 0.55, pre: 0.05, hi: 3600, lo: 1200, tail: 0.12, early: [[0.09, 0.3], [0.21, 0.18]], wet: 0.4 },
  8: { ring: 0.5, len: 1.2, rt: 2.3, pre: 0.03, hi: 3800, lo: 700, tail: 0.65, early: [[0.035, 0.4], [0.078, 0.4], [0.15, 0.25]], wet: 1 },
};

export const ringGain = (s: Space): number => (s.ring ? 10 ** ((-3 * s.ring) / s.rt) : 0);

/** Stereo impulse response: smeared early echoes plus an exponentially decaying tail that darkens with time. */
export function impulse(zone: ZoneId | 0, sr: number): [F32, F32] {
  const s = SPACES[zone], n = Math.ceil(s.len * sr);
  const make = (c: number): F32 => {
    const r = rng(zone * 100 + 17 + c), d = new Float32Array(n), pre = s.pre * sr;
    let lp = 0, lp2 = 0, k = 1, g0 = 0;
    for (let i = 0; i < n; i++) {
      if (i % 32 === 0) {
        const u = i / n;
        k = 1 - Math.exp((-2 * Math.PI * (s.hi * (s.lo / s.hi) ** Math.sqrt(u))) / sr);
        g0 = (s.tail / Math.sqrt(k)) * 10 ** ((-3 * i) / sr / s.rt) * Math.min(1, (1 - u) * 3) * Math.min(1, Math.max(0, (i - pre) / (0.02 * sr)));
      }
      lp += (r() * 2 - 1 - lp) * k;
      lp2 += (lp - lp2) * k;
      d[i] = lp2 * g0;
    }
    for (const [t, g] of s.early) {
      const at = Math.floor((t * (1 + (c ? 0.09 : 0) * (0.5 + r()))) * sr), m = Math.floor(0.007 * sr);
      let e = 0;
      for (let i = 0; i < m && at + i < n; i++) {
        e += (r() * 2 - 1 - e) * 0.5;
        d[at + i] = d[at + i]! + e * g * 1.6 * Math.exp((-i / m) * 4);
      }
    }
    return d;
  };
  return [make(0), make(1)];
}
