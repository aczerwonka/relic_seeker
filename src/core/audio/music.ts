import type { ZoneId } from '../contracts';
import { type Rng, range } from './dsp';
import type { InstrumentName } from './instruments';
import type { Bed, Detail } from './sfx';

export interface NoteOpt { dur?: number; attack?: number; release?: number; pan?: number }
export interface Player {
  note(i: InstrumentName, midi: number, t: number, vel: number, o?: NoteOpt): void;
  detail(d: Detail, t: number, vel: number): void;
}
/** One generative piece. `bar` is called ahead of time, once per bar, and never remembers more than a few numbers. */
export interface Piece {
  bed: Bed; bedGain: number;
  /** seconds per bar */
  bar: number;
  /** bars played, then bars of ambience only: silence is what keeps 25 minutes bearable */
  play: number; rest: number;
  /** music starts after this many bars */
  intro: number;
  /** environment details, runs also during rests */
  detail?: readonly [Detail, perBar: number, gain: number];
  write(p: Player, bar: number, t: number, r: Rng): void;
}

const pick = <T>(r: Rng, a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
const at = <T>(a: readonly T[], i: number): T => a[i % a.length]!;

function chord(p: Player, inst: InstrumentName, notes: readonly number[], t: number, len: number, vel: number, attack = 1.8, release = 2.6): void {
  notes.forEach((n, i) => p.note(inst, n, t + i * 0.05, vel * (i ? 1 : 1.15), { dur: len, attack, release }));
}
/** random walk on a scale; leaps are followed by steps back */
class Walker {
  private i: number; private last = 0;
  constructor(private readonly scale: readonly number[]) { this.i = Math.floor(scale.length / 2); }
  next(r: Rng): number {
    let s = Math.abs(this.last) > 1 ? -Math.sign(this.last) : pick(r, [-2, -1, -1, 1, 1, 2, 3]);
    if (this.i + s < 0 || this.i + s >= this.scale.length) s = -s;
    this.last = s;
    this.i = Math.max(0, Math.min(this.scale.length - 1, this.i + s));
    return this.scale[this.i]!;
  }
}

export function piece(zone: ZoneId | 0): Piece {
  switch (zone) {
    case 0: {
      const b = 0.8;
      const ch = [[50, 57, 62, 66], [47, 54, 62, 66], [43, 55, 59, 62], [45, 57, 62, 64]];
      // hopeful solo motif A-D-E-F#, answered lower
      const tune: readonly (readonly (readonly [number, number, number])[])[] = [
        [[0, 1, 69], [1, 1.5, 74], [2.5, 0.5, 76], [3, 2.6, 78]], [[2, 0.5, 76], [2.5, 0.5, 74], [3, 2.6, 71]],
        [[0, 1, 67], [1, 1, 71], [2, 1.5, 74], [3.5, 0.5, 73]], [[0, 3.2, 69]],
        [[0, 1, 69], [1, 1.5, 74], [2.5, 0.5, 76], [3, 2.6, 81]], [[2, 0.5, 78], [2.5, 0.5, 76], [3, 2.6, 74]],
        [[0, 1.5, 71], [1.5, 0.5, 74], [2, 1.8, 76]], [[0, 3.4, 74]]];
      return { bed: 'garden', bedGain: 1, bar: b * 4, play: 24, rest: 5, intro: 0, detail: ['bird', 0.35, 0.8], write(p, bar, t, r) {
        const c = at(ch, bar);
        chord(p, 'pad', c, t, b * 4, 0.24);
        const phrase = Math.floor(bar / 8) % 3;
        if (phrase !== 2) for (const [q, len, n] of at(tune, bar)) p.note('flute', n, t + q * b, 0.36, { dur: len * b * 0.95, attack: 0.05, release: 0.4, pan: -0.1 });
        for (let i = 0; i < 8; i++) if (i === 0 || r() < (phrase === 2 ? 0.75 : 0.4)) p.note('pluck', at(c, i * 2 + (i >> 2)) + 12, t + (i * b) / 2 + r() * 0.02, 0.2 + r() * 0.12, { pan: 0.3 });
      } };
    }
    case 1: {
      const ch = [[50, 57, 62, 64], [48, 55, 62, 64], [43, 55, 59, 62], [45, 52, 60, 64]]; // D dorian
      const w = new Walker([62, 64, 65, 67, 69, 71, 72, 74, 76, 79]);
      return { bed: 'garden', bedGain: 1, bar: 5.6, play: 14, rest: 6, intro: 1, detail: ['bird', 0.7, 1], write(p, bar, t, r) {
        chord(p, 'pad', at(ch, bar), t, 5.6, 0.26, 2.2, 3);
        if (bar % 4 === 3) return; // breathe
        const beat = 0.7;
        for (let i = 0; i < 8; i++) if (r() < (i % 4 === 0 ? 0.8 : 0.33)) p.note('pluck', w.next(r), t + i * beat + r() * 0.03, range(r, 0.24, 0.42), { pan: range(r, -0.4, 0.4) });
        if (bar % 8 === 5) p.note('flute', pick(r, [69, 72, 74]), t + beat * 2, 0.16, { dur: 2.6, attack: 0.25, release: 1, pan: -0.25 });
      } };
    }
    case 2:
      return { bed: 'cave', bedGain: 1, bar: 9, play: 9, rest: 4, intro: 0, detail: ['drip', 4.5, 1], write(p, bar, t, r) {
        p.note('dark', at([36, 36, 34, 36, 39], bar), t, 0.42, { dur: 9, attack: 3.5, release: 4 });
        if (bar % 2) p.note('dark', at([43, 42], bar >> 1), t + 2, 0.18, { dur: 6, attack: 3, release: 3.5 });
        if (bar % 3 === 1) p.note('pad', pick(r, [60, 63, 67]), t + 1.5, 0.13, { dur: 5, attack: 2.5, release: 3.5 });
        if (r() < 0.6) {
          const n = pick(r, [63, 67, 70, 74]);
          p.note('bell', n, t + range(r, 2, 5), 0.13, { pan: range(r, -0.6, 0.6) });
          if (r() < 0.5) p.note('bell', n - 1, t + range(r, 6, 7), 0.09, { pan: range(r, -0.6, 0.6) });
        }
        if (r() < 0.35) p.note('drum', 31, t + range(r, 1, 7), 0.16);
      } };
    case 3: {
      const beat = 0.96, w = new Walker([64, 66, 67, 70, 71, 74, 76, 78, 83]);
      return { bed: 'hall', bedGain: 1, bar: beat * 8, play: 12, rest: 4, intro: 1, detail: ['creak', 0.45, 0.8], write(p, bar, t, r) {
        const root = at([40, 40, 43, 42], bar);
        for (let i = 0; i < 8; i++) p.note('pulse', i % 4 === 3 ? root + 7 : root, t + i * beat, i % 4 === 0 ? 0.4 : 0.22);
        if (bar % 2 === 0) chord(p, 'pad', at([[52, 59, 66], [55, 62, 66], [54, 61, 69]], bar >> 1), t, beat * 12, 0.15, 3.5, 4);
        // clockwork ostinato: the same three bells come round every 5 eighths against the 8-beat bar
        for (let i = 0; i < 16; i++) {
          const k = (bar * 16 + i) % 5;
          if (k < 3 && k % 2 === 0) p.note('bell', [76, 0, 83][k]! + (bar % 4 === 2 ? 2 : 0), t + (i * beat) / 2, 0.075, { pan: k ? 0.5 : -0.5 });
        }
        if (bar % 4 !== 3) for (let i = 0; i < 4; i++) if (r() < 0.55) p.note('bell', w.next(r), t + i * beat * 2 + (r() < 0.3 ? beat : 0), range(r, 0.15, 0.25), { pan: range(r, -0.3, 0.3) });
      } };
    }
    case 4: {
      const beat = 0.72;
      const ch = [[47, 54, 59, 62], [43, 55, 59, 62], [50, 57, 62, 66], [45, 57, 61, 64]]; // Bm G D A
      const lead: readonly (readonly (readonly [number, number, number])[])[] = [
        [[0, 3, 59], [3, 1, 61], [4, 4, 62]], [[0, 3, 62], [3, 1, 61], [4, 4, 59]], [[0, 2, 57], [2, 2, 62], [4, 4, 66]], [[0, 4, 64], [4, 4, 61]]];
      return { bed: 'summit', bedGain: 1, bar: beat * 8, play: 16, rest: 3, intro: 0, write(p, bar, t, r) {
        const c = at(ch, bar), part = Math.floor(bar / 4) % 4;
        chord(p, 'pad', c, t, beat * 8, 0.28, 1.2, 2.2);
        p.note('dark', c[0]! - 12, t, 0.26, { dur: beat * 8, attack: 0.6, release: 1.5 });
        const drums = [[0, 0.6], [3, 0.35], [4, 0.5], [6.5, 0.25], [7, 0.35]] as const;
        for (const [q, v] of drums) p.note('drum', 33, t + q * beat, v * 0.75);
        if (part > 0) for (let i = 0; i < 16; i++) if (i % 8 !== 0 && r() < 0.35) p.note('tom', i % 3 ? 45 : 48, t + (i * beat) / 2, range(r, 0.07, 0.17), { pan: i % 2 ? 0.35 : -0.35 });
        if (part === 1 || part === 3) for (const [q, len, n] of at(lead, bar)) p.note('horn', n, t + q * beat, 0.24, { dur: len * beat * 0.95, attack: 0.15, release: 0.6 });
        if (part === 2) for (let i = 0; i < 8; i++) p.note('pluck', at(c, i + (i >> 2)) + 12, t + i * beat, 0.2, { pan: 0.3 });
      } };
    }
    case 5: {
      // log drums in a crossing 3+3+2, a clay flute over them, long rests for the birds
      const beat = 0.34, ch = [[45, 52, 57, 60], [45, 52, 57, 62], [43, 50, 55, 58], [41, 48, 57, 60]], w = new Walker([57, 60, 62, 64, 67, 69, 72, 74]);
      return { bed: 'garden', bedGain: 1.25, bar: beat * 16, play: 14, rest: 5, intro: 1, detail: ['bird', 1.3, 1], write(p, bar, t, r) {
        const c = at(ch, bar >> 1), part = Math.floor(bar / 4) % 4;
        chord(p, 'pad', c, t, beat * 16, 0.17, 2, 3);
        for (let i = 0; i < 16; i++) {
          const hit = [1, 0, 0, 0.7, 0, 0, 0.85, 0][i % 8]!;
          if (hit) p.note('drum', i ? 36 : 31, t + i * beat, hit * (part ? 0.34 : 0.2));
          if (part > 0 && r() < 0.42) p.note('tom', i % 3 ? 52 : 47, t + i * beat, range(r, 0.05, 0.14), { pan: i % 2 ? 0.45 : -0.45 });
        }
        for (let i = 0; i < 8; i++) if (r() < (i % 3 === 0 ? 0.7 : 0.25)) p.note('pluck', w.next(r), t + i * beat * 2, range(r, 0.14, 0.26), { pan: range(r, -0.4, 0.4) });
        if (part >= 2 && bar % 2 === 0) for (const [q, len, n] of at([[[0, 3, 69], [3, 3, 72], [6, 8, 67]], [[2, 2, 64], [4, 4, 67], [8, 7, 62]]] as const, bar >> 2)) p.note('flute', n, t + q * beat, 0.24, { dur: len * beat, attack: 0.08, release: 0.5, pan: -0.2 });
      } };
    }
    case 6: {
      // a heartbeat of log drums deep in the stone, bells answer from other chambers
      const beat = 0.62, w = new Walker([57, 60, 62, 63, 67, 69, 72]);
      return { bed: 'cave', bedGain: 1, bar: beat * 12, play: 12, rest: 4, intro: 1, detail: ['drip', 1.4, 0.8], write(p, bar, t, r) {
        const root = at([33, 33, 36, 32], bar >> 1), part = Math.floor(bar / 4) % 3;
        p.note('dark', root, t, 0.34, { dur: beat * 12, attack: 2.4, release: 3 });
        for (const [q, v] of [[0, 0.5], [0.5, 0.3], [6, 0.42], [6.5, 0.24]] as const) p.note('drum', 31, t + q * beat, v * (part ? 0.85 : 0.6));
        if (part > 0) for (let i = 0; i < 12; i++) if (i % 6 > 1 && r() < 0.4) p.note('tom', i % 4 ? 47 : 43, t + i * beat, range(r, 0.06, 0.15), { pan: i % 2 ? 0.45 : -0.45 });
        for (let i = 0; i < 3; i++) if (r() < 0.45) p.note('bell', w.next(r), t + (i * 4 + 2) * beat, range(r, 0.08, 0.15), { pan: range(r, -0.6, 0.6) });
        if (part === 2 && bar % 2 === 0) for (const [q, len, n] of [[1, 3, 69], [4, 2, 67], [6, 5, 63]] as const) p.note('flute', n, t + q * beat, 0.2, { dur: len * beat, attack: 0.12, release: 0.7, pan: -0.2 });
      } };
    }
    case 7: {
      // Hijaz on D over a slow caravan step
      const beat = 0.42, w = new Walker([62, 63, 66, 67, 69, 70, 72, 74, 75, 78]);
      const tune: readonly (readonly (readonly [number, number, number])[])[] = [[[0, 3, 69], [3, 1, 70], [4, 2, 69], [6, 2, 67], [8, 6, 66]], [[0, 2, 66], [2, 2, 67], [4, 1, 66], [5, 1, 63], [6, 8, 62]], [[0, 4, 74], [4, 2, 72], [6, 2, 70], [8, 6, 69]], [[0, 2, 67], [2, 2, 66], [4, 2, 63], [6, 8, 62]]];
      return { bed: 'summit', bedGain: 0.8, bar: beat * 16, play: 16, rest: 4, intro: 1, write(p, bar, t, r) {
        const part = Math.floor(bar / 4) % 4;
        chord(p, 'pad', at([[50, 57, 62], [50, 57, 62], [51, 58, 63], [48, 55, 60]], bar), t, beat * 16, 0.18, 2, 3);
        for (let i = 0; i < 16; i++) {
          const hit = [1, 0, 0.45, 0.6, 0.85, 0, 0.5, 0][i % 8]!;
          if (hit) p.note(i % 8 === 0 || i % 8 === 4 ? 'drum' : 'tom', i % 8 === 0 ? 33 : i % 8 === 4 ? 38 : 50, t + i * beat, hit * (part ? 0.32 : 0.2), { pan: i % 8 === 3 ? 0.3 : -0.1 });
        }
        for (let i = 0; i < 8; i++) if (r() < (i % 4 === 0 ? 0.7 : 0.28)) p.note('pluck', w.next(r), t + i * beat * 2 + r() * 0.02, range(r, 0.16, 0.28), { pan: range(r, -0.4, 0.4) });
        if (part % 2 === 1) for (const [q, len, n] of at(tune, bar)) p.note('flute', n, t + q * beat, 0.25, { dur: len * beat * 0.95, attack: 0.07, release: 0.5, pan: -0.2 });
      } };
    }
    case 8: {
      // the same scale, slowed to a procession
      const beat = 0.9, w = new Walker([62, 63, 66, 67, 69, 70, 74, 75]);
      return { bed: 'hall', bedGain: 1, bar: beat * 8, play: 12, rest: 4, intro: 0, detail: ['creak', 0.35, 0.7], write(p, bar, t, r) {
        const root = at([38, 38, 39, 36], bar), part = Math.floor(bar / 4) % 3;
        p.note('dark', root, t, 0.36, { dur: beat * 8, attack: 1.8, release: 2.5 });
        if (bar % 2 === 0) chord(p, 'pad', at([[50, 57, 62], [51, 55, 63]], bar >> 1), t, beat * 14, 0.14, 3, 4);
        p.note('drum', 31, t, 0.42); p.note('drum', 31, t + beat * 4, 0.3); if (part) p.note('tom', 45, t + beat * 6.5, 0.16);
        for (let i = 0; i < 4; i++) if (r() < 0.5) p.note('bell', w.next(r), t + (i * 2 + (r() < 0.3 ? 1 : 0)) * beat, range(r, 0.09, 0.17), { pan: range(r, -0.5, 0.5) });
        if (part === 2) for (const [q, len, n] of at([[[0, 4, 62], [4, 3, 63]], [[0, 3, 66], [3, 1, 63], [4, 4, 62]]] as const, bar)) p.note('horn', n, t + q * beat, 0.2, { dur: len * beat * 0.95, attack: 0.3, release: 0.8 });
      } };
    }
  }
}
/** instruments to have ready before a zone starts */
export const PALETTE: Record<ZoneId | 0, readonly InstrumentName[]> = {
  0: ['pad', 'flute', 'pluck'], 1: ['pad', 'pluck', 'flute'], 2: ['dark', 'pad', 'bell', 'drum'],
  3: ['pulse', 'pad', 'bell'], 4: ['pad', 'dark', 'drum', 'tom', 'horn', 'pluck'], 5: ['pad', 'drum', 'tom', 'pluck', 'flute'],
  6: ['dark', 'drum', 'tom', 'bell', 'flute'], 7: ['pad', 'drum', 'tom', 'pluck', 'flute'], 8: ['dark', 'pad', 'drum', 'tom', 'bell', 'horn'],
};
