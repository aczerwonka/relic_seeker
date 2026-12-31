import { describe, expect, it } from 'vitest';
import { CalendarPuzzle, shuttle, TimedPass } from '../../src/gameplay/HeartPuzzles';
import { CALENDAR } from '../../src/world/Zone6_PyramidHeart';

const make = () => new CalendarPuzzle(CALENDAR.signs, CALENDAR.goal, CALENDAR.start);
/** inner ring first, because every handle also drags the ring outside it */
const solve = (p: CalendarPuzzle): number => { let n = 0; for (let i = p.goal.length - 1; i >= 0; i--) while (!p.done && p.shown(i) !== p.goal[i]) { p.turn(i); n++; } return n; };

describe('kalendarz', () => {
  it('daje się rozwiązać z każdego ustawienia i nie jest rozwiązany na starcie', () => {
    expect(make().solved).toBe(false);
    for (let n = 0; n < 216; n++) {
      const p = make(); p.load({ steps: [n % 6, Math.floor(n / 6) % 6, Math.floor(n / 36)] });
      if (p.steps.every((s, i) => s === p.goal[i])) continue;
      expect(solve(p)).toBeLessThanOrEqual(15);
      expect(p.solved).toBe(true);
    }
  });
  it('uchwyt pociąga pierścień leżący dalej od środka', () => {
    const p = make(), a = [...p.steps];
    p.turn(2); expect(p.steps).toEqual([a[0], a[1] + 1, a[2] + 1]);
    p.turn(0); expect(p.steps).toEqual([a[0] + 1, a[1] + 1, a[2] + 1]);
    expect(p.turn(7)).toBe(false);
  });
  it('po rozwiązaniu się nie kręci i przeżywa zapis', () => {
    const p = make(); solve(p);
    expect(p.turn(0)).toBe(false);
    const q = make(); q.load(JSON.parse(JSON.stringify(p.save())));
    expect(q.solved).toBe(true);
    expect(q.steps).toEqual([...CALENDAR.goal]);
  });
  it('znosi zepsuty zapis', () => {
    for (const d of [undefined, null, 3, 'x', {}, { steps: 'a' }, { steps: [1.5, null] }]) { const p = make(); p.load(d); expect(p.steps).toEqual([...CALENDAR.start]); expect(p.solved).toBe(false); }
  });
});
describe('przejście na czas', () => {
  it('zamyka się samo, a kto przejdzie, temu zostaje otwarte', () => {
    const t = new TimedPass(3); let ticks = 0;
    expect(t.pass()).toBe(false);
    expect(t.start()).toBe(true); expect(t.start()).toBe(false);
    let e: string | null = null;
    for (let i = 0; i < 31 && e !== 'shut'; i++) { e = t.update(0.1); if (e === 'tick') ticks++; }
    expect(e).toBe('shut'); expect(ticks).toBe(2); expect(t.open).toBe(false);
    t.start(); expect(t.pass()).toBe(true); expect(t.update(10)).toBeNull(); expect(t.open).toBe(true);
    const q = new TimedPass(3); q.load(t.save()); expect(q.open).toBe(true);
    for (const d of [undefined, null, 1, {}]) { q.load(d); expect(q.open).toBe(false); }
  });
});
describe('platforma', () => {
  it('stoi na obu końcach i porusza się bez skoków', () => {
    expect(shuttle(0, 10)).toBe(0); expect(shuttle(1.9, 10)).toBe(0); expect(shuttle(5.5, 10)).toBe(1); expect(shuttle(-0.1, 10)).toBeLessThan(0.01);
    for (let t = 0; t < 20; t += 0.05) expect(Math.abs(shuttle(t + 0.05, 10) - shuttle(t, 10))).toBeLessThan(0.03);
  });
});
