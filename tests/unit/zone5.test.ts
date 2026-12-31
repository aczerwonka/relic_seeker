import { describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PILLARS, pillarTop } from '../../src/world/Zone5_JungleTemple';
import { Bot, headlessSession } from './headless';

describe('etap 5: przejścia otwierane po kolei', () => {
  it('filary ruszają się płynnie i zostają w swoim zakresie', () => {
    PILLARS.forEach(([, top, , rise], i) => {
      let was = pillarTop(0, i);
      for (let t = 0; t < 20; t += 0.02) { const y = pillarTop(t, i); expect(y).toBeGreaterThanOrEqual(top - 1e-6); expect(y).toBeLessThanOrEqual(top + rise + 1e-6); expect(Math.abs(y - was)).toBeLessThan(0.06); was = y; }
    });
  });
  it('wrota i kraty zamykają drogę, a po wczytaniu zapisu są tak otwarte jak przedtem', async () => {
    const s = await headlessSession(null, [5]), b = new Bot(s);
    s.startAt(5);
    /** walks from a to b in a straight line; how far she got */
    const crosses = (from: [number, number, number], to: [number, number]): boolean => {
      s.teleport(new Vector3(...from)); b.wait(0.3);
      for (let k = 0; k < 150; k++) { if (Math.hypot(to[0] - b.p.x, to[1] - b.p.z) < 0.4) return true; b.dir(...to); }
      return false;
    };
    const set = (seals: boolean[], fires: boolean[]) => { s.save.puzzles = { ...s.world.savePuzzles(), seals, serpent: fires }; s.world.load(s.save); };
    const doors = () => [crosses([0, 3.65, 455], [0, 457.7]), crosses([-16.4, 16.05, 496.4], [-13.2, 496.4]), crosses([13, 24.05, 489.4], [13, 485.6])];
    set([false, false], [false, false, false]); expect(doors()).toEqual([false, false, false]);
    set([true, false], [true, false, false]); expect(doors()).toEqual([false, false, false]);
    set([true, true], [true, true, false]); expect(doors()).toEqual([true, true, false]);
    set([true, true], [true, true, true]); expect(doors()).toEqual([true, true, true]);
    set([false, false], [false, false, false]); expect(doors()).toEqual([false, false, false]);
  }, 60000);
});
