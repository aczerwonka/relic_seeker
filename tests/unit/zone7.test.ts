import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Session } from '../../src/core/Session';
import { sledX, SLED } from '../../src/world/Zone7_SphinxAvenue';
import { Bot, headlessSession } from './headless';
import { PARTS, route7 } from './route7';

const disk = new Map<string, string>(), KEY = 'relicseeker.save';
const storage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, v); }, removeItem: (k: string) => { disk.delete(k); } } as unknown as Storage;
let s: Session, b: Bot;
/** what lies on the disk at the start of every part */
const saves: string[] = [];
const load = (raw: string): void => { disk.set(KEY, raw); expect(s.continueGame()).toBe(true); b.wait(0.5); };
/** FROM=5 : from that checkpoint on, without the tests of saves (level design work) */
const only = process.env.FROM;
describe('etap 7', () => {
  beforeAll(async () => { s = await headlessSession(storage, [7]); b = new Bot(s); }, 60000);
  it.runIf(only)('od wybranego punktu', () => {
    s.startAt(7); b.wait(0.5);
    const c = s.world.checkpoints.find((c) => c.id === PARTS[+only!][0])!; s.teleport(new Vector3(c.at.x, c.at.y + 0.05, c.at.z), c.yaw); b.wait(1.3);
    route7(b, +only!);
    expect(s.save.deaths).toBe(0);
  }, 240000);

  it.skipIf(only)('bot przechodzi cały etap i zbiera oba sekrety', () => {
    s.startAt(7); s.saveNow(); b.wait(0.5);
    s.bus.on('damage', (d) => b.log.push(`rana ${d.amount} przy ${b.where()}`));
    PARTS.forEach(([, run], i) => { saves[i] = disk.get(KEY)!; run(b); });
    console.log(`etap 7: ${s.save.time.toFixed(0)} s, hp ${s.hp.toFixed(0)}\n${b.log.join('\n')}`);
    expect(s.save.deaths).toBe(0);
    expect(s.world.secrets.slice(10, 12)).toEqual([true, true]);
    expect(s.save.time).toBeGreaterThan(300); expect(s.save.time).toBeLessThan(480);
  }, 240000);

  it.skipIf(only)('po wczytaniu każdego punktu zapisu da się iść dalej', () => {
    expect(saves.map((q) => (JSON.parse(q) as { checkpoint: string }).checkpoint)).toEqual(PARTS.map(([id]) => id));
    // backwards, so that doors opened later have to fall shut again
    for (let i = PARTS.length - 1; i >= 0; i--) {
      load(saves[i]);
      expect(s.world.savePuzzles(), PARTS[i][0]).toMatchObject((JSON.parse(saves[i]) as { puzzles: object }).puzzles);
      try { PARTS[i][1](b); } catch (e) { throw new Error(`${PARTS[i][0]}: ${(e as Error).message}`); }
      expect(s.save.deaths, PARTS[i][0]).toBe(0);
    }
  }, 240000);

  it.skipIf(only)('każde przejście jest zamknięte, dopóki zadanie nie jest zrobione', () => {
    /** how far she gets in a straight line */
    const crosses = (from: [number, number, number], to: [number, number]): boolean => {
      s.teleport(new Vector3(...from)); b.wait(0.3);
      for (let n = 0; n < 200; n++) { if (Math.hypot(to[0] - b.p.x, to[1] - b.p.z) < 0.5) return true; b.dir(...to); }
      return false;
    };
    const doors = [[[0, 0.05, 865.5], [0, 870.5]], [[0, 0.05, 914.5], [0, 919.6]], [[0, 0.05, 973], [0, 982.5]], [[17.4, 0.05, 998.5], [22.6, 998.5]], [[0, 0.05, 1006], [0, 1011.6]], [[9, 12.05, 1030], [9, 1033.6]]] as [[number, number, number], [number, number]][];
    const open = (i: number) => { load(saves[i]); return doors.map(([p, q]) => crosses(p, q)); };
    const [N, Y] = [false, true];
    expect(open(0)).toEqual([N, N, N, N, N, N]);
    expect(open(1)).toEqual([Y, N, N, N, N, N]);
    expect(open(3)).toEqual([Y, Y, N, N, N, N]);
    expect(open(5)).toEqual([Y, Y, Y, N, N, N]);
    expect(open(7)).toEqual([Y, Y, Y, Y, Y, N]);
    expect(open(8)).toEqual([Y, Y, Y, Y, Y, Y]);
  }, 120000);

  it.skipIf(only)('ruchome piaski cofają do punktu zapisu, a płyta wozi stojącą', () => {
    load(saves[2]); const at = b.p.clone(), hp = s.hp;
    for (let n = 0; n < 200 && s.hp === hp; n++) b.dir(3.4, 940); b.wait(4);
    expect(Vector3.Distance(b.p, at)).toBeLessThan(1.5); expect(s.hp).toBe(hp - 20); expect(s.save.deaths).toBe(0);
    load(saves[6]);
    s.teleport(new Vector3(sledX(s.world.time), SLED.y + 0.05, SLED.z)); b.wait(9);
    expect(Math.abs(b.p.x - sledX(s.world.time))).toBeLessThan(0.6); expect(b.p.y).toBeCloseTo(SLED.y, 0);
  }, 60000);

  it.skipIf(only)('na pylon prowadzi też druga droga: zawalone schody wschodniej wieży', () => {
    load(saves[4]);
    b.walk(14.4, 970.8); b.climb(16.6, 973, 2.5);
    const steps: [number, number, number][] = [[16.6, 2.5, 973], [12.2, 5.4, 973.6], [16.8, 8.5, 973.6], [12.2, 11.7, 973.8], [16.8, 14.9, 974]];
    for (let i = 1; i < steps.length; i++) { const [a, , c] = steps[i - 1], [x, y, z] = steps[i], d = Math.sign(x - a); b.walk(a + d * 0.9, c, { tol: 0.3 }); b.jump(a + d * 1.2, c, x, z, y); b.wait(0.2); }
    b.climb(16.8, 977.2, 18);
    expect(b.p.y).toBeGreaterThan(17.8);
  }, 60000);

  it.skipIf(only)('kto przejdzie górą, otworzy pylon od środka, a zza murów wraca do punktu zapisu', () => {
    load(saves[4]);
    s.player.teleport(new Vector3(6, 1, 988), 0); b.wait(6);
    expect((s.world.savePuzzles()['z7-levers'] as boolean[]).slice(2, 4)).toEqual([true, true]);
    load(saves[5]); const at = b.p.clone(), hp = s.hp;
    s.player.teleport(new Vector3(-23.4, 3, 1000), 0); b.wait(5);
    expect(s.hp).toBe(hp - 20); expect(Vector3.Distance(b.p, at)).toBeLessThan(1.5);
  }, 60000);
});
