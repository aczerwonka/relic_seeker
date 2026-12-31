import { describe, expect, it } from 'vitest';
import { ferry, GuardPuzzle, SunCourt, makeSunCourt, TimedGate } from '../../src/gameplay/DesertPuzzles';

const JUNK = [undefined, null, 7, 'x', [], {}, { looks: 'a', steps: [NaN, 'b', 1.5], awake: 3 }, [true, 'x']];

describe('strażnicy alei', () => {
  const make = () => new GuardPuzzle([0, 0, 2], [3, 1, 0]);
  it('otwiera dopiero, gdy wszyscy patrzą dobrze, i wtedy zamiera', () => {
    const p = make();
    expect([p.turn(0), p.turn(0), p.turn(0)]).toEqual(['turn', 'turn', 'right']);
    expect(p.turn(1)).toBe('right');
    expect(p.solved).toBe(false);
    expect([p.turn(2), p.turn(2)]).toEqual(['turn', 'solved']);
    expect(p.turn(0)).toBe(null);
    expect(p.looks).toEqual([3, 1, 0]);
    expect(p.turn(9)).toBe(null);
  });
  it('zapis i śmieci', () => {
    const p = make(); p.turn(0);
    const q = make(); q.load(JSON.parse(JSON.stringify(p.save())));
    expect(q.looks).toEqual([1, 0, 2]);
    for (const j of JUNK) { q.load(j); expect(q.looks).toEqual([0, 0, 2]); expect(q.solved).toBe(false); }
    q.load({ solved: true });
    expect(q.looks).toEqual([3, 1, 0]);
  });
});

describe('dziedziniec słońca', () => {
  const turn = (p: SunCourt, i: number, to: number): number => { let e = -1; for (let n = 0; n < 8 && p.steps[i] !== to; n++) e = Math.max(e, p.rotate(i)); return e; };
  it('pierwsze oko, potem lustro spod posadzki, potem drugie', () => {
    const p = makeSunCourt();
    expect(p.trace().eye).toBe(-1);
    expect(p.rotate(3)).toBe(-1); // jeszcze pod posadzką
    turn(p, 0, 7); turn(p, 1, 5);
    expect(turn(p, 2, 1)).toBe(0);
    expect(p.solved).toBe(false);
    p.raise();
    expect(turn(p, 3, 1)).toBe(1);
    expect(p.solved).toBe(true);
    expect(p.trace().hits).toEqual([0, 1, 3]);
  });
  it('bez ukrytego lustra drugie oko jest nieosiągalne', () => {
    const p = makeSunCourt();
    for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) for (let c = 0; c < 8; c++) { p.steps = [a, b, c, 1]; expect(p.trace().eye).not.toBe(1); }
  });
  it('przebudzone oko zostaje, także po wczytaniu', () => {
    const p = makeSunCourt(); p.steps = [7, 5, 0, 6]; p.rotate(2); p.rotate(0);
    expect(p.awake).toEqual([true, false]);
    p.raise();
    const q = makeSunCourt(); q.load(JSON.parse(JSON.stringify(p.save())));
    expect(q.awake).toEqual([true, false]); expect(q.raised).toBe(true); expect(q.steps).toEqual(p.steps);
    q.load({ awake: [false, true], raised: true }); // niemożliwy stan
    expect(q.awake).toEqual([false, false]); expect(q.raised).toBe(false);
    for (const j of JUNK) { q.load(j); expect(q.steps).toEqual(makeSunCourt().steps); expect(q.solved).toBe(false); }
  });
  it('promień zawsze kończy się w obrębie dziedzińca', () => {
    const p = makeSunCourt(); p.raised = true;
    for (let i = 0; i < 4096; i++) { p.steps = [i & 7, (i >> 3) & 7, (i >> 6) & 7, (i >> 9) & 7]; for (const q of p.trace().points) { expect(q.x).toBeGreaterThanOrEqual(p.box.x0 - 1e-6); expect(q.x).toBeLessThanOrEqual(p.box.x1 + 1e-6); expect(q.z).toBeGreaterThanOrEqual(p.box.z0 - 1e-6); expect(q.z).toBeLessThanOrEqual(p.box.z1 + 1e-6); } }
  });
});

describe('brama na czas', () => {
  it('opada po czasie, można ją uruchomić znowu, a po przejściu zostaje', () => {
    const t = new TimedGate(3); const log: string[] = [];
    expect(t.start()).toBe(true); expect(t.start()).toBe(false);
    for (let i = 0; i < 40; i++) { const e = t.update(0.1); if (e) log.push(e); }
    expect(log.at(-1)).toBe('shut'); expect(log.filter((e) => e === 'tick').length).toBeGreaterThan(3); expect(t.open).toBe(false);
    expect(t.hold()).toBe(false);
    expect(t.start()).toBe(true); expect(t.hold()).toBe(true);
    for (let i = 0; i < 100; i++) expect(t.update(0.1)).toBe(null);
    expect(t.open).toBe(true);
    const q = new TimedGate(3); q.load(t.save()); expect(q.open).toBe(true);
    for (const j of JUNK) { q.load(j); expect(q.open).toBe(false); }
  });
});

it('prom: ciągły, okresowy, stoi na końcach', () => {
  let was = ferry(0, 10, 1);
  for (let t = 0; t < 25; t += 0.01) { const v = ferry(t, 10, 1); expect(Math.abs(v - was)).toBeLessThan(0.01); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); was = v; }
  expect(ferry(0.5, 10, 1)).toBe(0); expect(ferry(5.5, 10, 1)).toBe(1); expect(ferry(3, 10, 1)).toBeCloseTo(ferry(13, 10, 1));
});
