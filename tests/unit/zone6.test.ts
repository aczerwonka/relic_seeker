import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Session } from '../../src/core/Session';
import { ferry2 } from '../../src/world/Zone6_PyramidHeart';
import { Bot, headlessSession } from './headless';
import { FROM, parts, route6 } from './route6';

const disk = new Map<string, string>(), KEY = 'relicseeker.save';
/** the first save made at every checkpoint */
let saves: Record<string, string> = {};
const storage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, v); saves[(JSON.parse(v) as { checkpoint: string }).checkpoint] ??= v; }, removeItem: (k: string) => { disk.delete(k); } } as unknown as Storage;
let s: Session, b: Bot;
// PART=cysterna,krypta : single chambers, each from its own entrance (level design work)
const only = process.env.PART?.split(',');
describe('etap 6', () => {
  beforeAll(async () => { s = await headlessSession(storage, [6]); b = new Bot(s); }, 60000);
  it.runIf(only)('wybrane komnaty', () => {
    s.startAt(6); b.wait(0.5);
    const bad: string[] = [];
    for (const p of parts.filter((q) => only!.includes(q.name) || only!.includes('*'))) {
      s.teleport(new Vector3(...p.from)); s.hp = 100; b.wait(0.3); const t = s.save.time;
      try { p.run(b); console.log(`${p.name}: ${(s.save.time - t).toFixed(0)} s, ${b.where()}`); } catch (e) { bad.push(`${p.name}: ${(e as Error).message}`); b.wait(3); }
    }
    expect(bad).toEqual([]);
  }, 240000);

  it.skipIf(only)('bot przechodzi cały etap', () => {
    saves = {};
    s.startAt(6); b.wait(0.5); s.saveNow();
    route6(b);
    console.log(`etap 6: ${s.save.time.toFixed(0)} s, hp ${s.hp.toFixed(0)}\n${b.log.join('\n')}`);
    expect(s.world.secrets.slice(8, 10)).toEqual([true, true]);
    expect(s.save.deaths).toBe(0);
  }, 240000);

  it.skipIf(only)('po wczytaniu każdego punktu zapisu da się iść dalej', () => {
    delete saves.desert; // the trip to stage 7
    expect(Object.keys(saves).sort()).toEqual(Object.keys(FROM).sort());
    const first = { ...saves };
    // backwards, so that doors opened later have to fall shut again
    for (const id of Object.keys(FROM).reverse()) {
      disk.set(KEY, first[id]);
      expect(s.continueGame()).toBe(true);
      b.wait(0.5);
      expect(s.world.zone).toBe(6);
      expect(s.world.savePuzzles(), id).toEqual(JSON.parse(first[id]).puzzles);
      try { for (const n of FROM[id]) parts.find((p) => p.name === n)!.run(b); } catch (e) { throw new Error(`${id}: ${(e as Error).message}`); }
      expect(s.save.deaths).toBe(0);
    }
  }, 240000);

  it.skipIf(only)('upadek w przepaść cofa do punktu zapisu, a prom wozi stojącą', () => {
    disk.set(KEY, saves['z6-abyss']); s.continueGame(); b.wait(0.5);
    for (let i = 0; i < 80; i++) b.dir(9.4, 790); b.wait(4);
    expect(b.p.z, b.where()).toBeCloseTo(767.4, 0); expect(b.p.y).toBeCloseTo(10.2, 0);
    const o = ferry2(s.world.time, new Vector3()); s.teleport(new Vector3(o.x, o.y + 0.05, o.z)); b.wait(9);
    ferry2(s.world.time, o); expect(Math.hypot(b.p.x - o.x, b.p.z - o.z)).toBeLessThan(0.6);
  }, 60000);

  it.skipIf(only)('z wody i z dna cysterny wraca się po schodach na brzeg', () => {
    disk.set(KEY, saves['z6-cistern']); s.continueGame(); b.wait(0.5);
    s.teleport(new Vector3(-8, -4, 676)); b.wait(1);
    expect(s.player.mode).toBe('swim');
    b.walk(-3, 680, { tol: 0.6 }); b.walk(17, 680, { tol: 0.6 }); b.walk(17, 662);
    expect(b.p.y).toBeCloseTo(-3, 0);
    disk.set(KEY, saves['z6-calendar']); s.continueGame(); b.wait(0.5);
    s.teleport(new Vector3(-6, -15.9, 690)); b.wait(0.3);
    b.walk(12, 684); b.walk(12, 692); b.walk(17, 692); b.walk(17, 662, { time: 60 });
    expect(b.p.y).toBeCloseTo(-3, 0);
  }, 60000);
});
