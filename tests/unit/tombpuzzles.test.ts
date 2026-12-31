import { describe, expect, it } from 'vitest';
import { BOULDER, boulderWay, ferry, JarLock, Judgement, procession, TimedGate, waveOf } from '../../src/gameplay/TombPuzzles';

const JUNK = [undefined, null, 5, 'x', {}, [], [9, -1, 1.5, 'a'], { heart: 7, feather: '1' }];

describe('grobowiec: cztery urny', () => {
  const lock = (): JarLock => new JarLock([0, 1, 1, 0], [2, 0, 3, 3]);
  it('otwiera się tylko przy wszystkich właściwych znakach i zostaje otwarty', () => {
    const l = lock();
    for (let i = 0; i < 4; i++) { expect(l.solved).toBe(false); for (let n = l.left(i); n > 0; n--) expect(l.turn(i)).toBe(true); expect(l.left(i)).toBe(0); }
    expect(l.solved).toBe(true);
    expect(l.turn(0)).toBe(false);
    expect(l.steps).toEqual([2, 0, 3, 3]);
  });
  it('cztery obroty wracają do początku, zły numer nic nie robi', () => {
    const l = lock();
    for (let n = 0; n < 4; n++) l.turn(1);
    expect(l.steps).toEqual([0, 1, 1, 0]);
    expect(l.turn(4)).toBe(false); expect(l.turn(-1)).toBe(false);
  });
  it('zapis i śmieci', () => {
    const l = lock(); l.turn(0); l.turn(2);
    const m = lock(); m.load(JSON.parse(JSON.stringify(l.save()))); expect(m.steps).toEqual(l.steps);
    for (const d of JUNK) { m.load(d); expect(m.steps.every((s) => Number.isInteger(s) && s >= 0 && s < 4)).toBe(true); }
    m.load([]); expect(m.steps).toEqual([0, 1, 1, 0]);
  });
});

describe('grobowiec: sąd serca', () => {
  it('kładzie się tylko to, co znalezione; w dowolnej kolejności', () => {
    for (const [a, b] of [['heart', 'feather'], ['feather', 'heart']] as const) {
      const j = new Judgement();
      expect(j.lay(a)).toBe(false);
      expect(j.take(a)).toBe(true); expect(j.take(a)).toBe(false); expect(j.found).toBe(false);
      j.take(b); expect(j.found).toBe(true);
      expect(j.lay(a)).toBe(true); expect(j.lay(a)).toBe(false);
      expect(j.tilt).toBe(a === 'heart' ? -1 : 1); expect(j.solved).toBe(false);
      j.lay(b); expect(j.tilt).toBe(0); expect(j.solved).toBe(true);
    }
  });
  it('zapis i śmieci', () => {
    const j = new Judgement(); j.take('heart'); j.take('feather'); j.lay('heart');
    const q = new Judgement(); q.load(JSON.parse(JSON.stringify(j.save()))); expect([q.heart, q.feather]).toEqual([2, 1]);
    for (const d of JUNK) { q.load(d); expect([q.heart, q.feather]).toEqual([0, 0]); }
  });
});

describe('grobowiec: rzeczy w ruchu', () => {
  it('wrota na czas zamykają się raz i nie przygniatają', () => {
    const t = new TimedGate(2); let shut = 0;
    expect(t.update(1)).toBe(false);
    t.start(); for (let i = 0; i < 300; i++) { if (t.update(1 / 60, i > 60 && i < 200)) shut++; if (i === 190) expect(t.open).toBe(true); }
    expect(shut).toBe(1); expect(t.open).toBe(false);
    t.start(); expect(t.open).toBe(true);
  });
  it('głaz czeka, przyspiesza i nigdy się nie cofa', () => {
    expect(boulderWay(BOULDER.wait, 20)).toBe(0);
    let last = 0;
    for (let t = 0; t < 9; t += 0.05) { const s = boulderWay(t, 20); expect(s).toBeGreaterThanOrEqual(last); expect(s - last).toBeLessThanOrEqual(BOULDER.top * 0.05 + 1e-6); last = s; }
    expect(last).toBe(20);
  });
  it('barka: ciągły ruch od brzegu do brzegu', () => {
    let last = ferry(0, 20, 0), lo = 1, hi = 0;
    for (let t = 0.02; t < 40; t += 0.02) { const v = ferry(t, 20, 0); expect(Math.abs(v - last)).toBeLessThan(0.0035); lo = Math.min(lo, v); hi = Math.max(hi, v); last = v; }
    expect(lo).toBe(0); expect(hi).toBe(1);
    expect(ferry(0.5, 20, 0)).toBe(0); expect(ferry(10.5, 20, 0)).toBe(1);
  });
  it('procesja: skok na początek tylko pod wodą, stałe odstępy', () => {
    const at = (t: number, i: number) => procession(t, i, 5, 1.6, 6.2, 26);
    for (let i = 0; i < 5; i++) { let last = at(0, i); for (let t = 0.02; t < 60; t += 0.02) { const p = at(t, i); if (Math.abs(p.way - last.way) > 0.1) expect(Math.min(p.sunk, last.sunk)).toBeGreaterThan(0.95); expect(Math.abs(p.sunk - last.sunk)).toBeLessThan(0.05); last = p; } }
    const a = at(3, 0).way, b = at(3, 1).way; expect((b - a + 31) % 31).toBeCloseTo(6.2);
  });
  it('fale mumii', () => { expect(waveOf([1, 2, 2])).toBe(0); expect(waveOf([0, 1, 2])).toBe(1); expect(waveOf([0, 0, 0])).toBe(3); });
});
