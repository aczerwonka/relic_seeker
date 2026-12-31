import { beforeAll, describe, expect, it } from 'vitest';
import type { PhysicsEngine } from '@babylonjs/core/Physics/v2/physicsEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { ZoneId } from '../../src/core/contracts';
import type { Session } from '../../src/core/Session';
import type { Stages } from '../../src/world/Stages';
import { Bot, headlessSession } from './headless';

const ALL: ZoneId[] = [1, 2, 3, 4, 5, 6, 7, 8];
let s: Session, b: Bot;
beforeAll(async () => { s = await headlessSession(); b = new Bot(s); }, 60000);
const up = (): ZoneId[] => ALL.filter((z) => s.built(z));
const count = (): Record<string, number> => {
  const c = s.ctx.scene, w = s.world, pool = s.pool as unknown as { sources: unknown[] };
  return {
    siatki: c.meshes.length, węzły: c.transformNodes.length, ciała: (c.getPhysicsEngine() as PhysicsEngine).getBodies().length, szkielety: c.skeletons.length, światła: pool.sources.length,
    kształty: (c.getPhysicsEngine()!.getPhysicsPlugin() as unknown as { _shapes: Map<unknown, unknown> })._shapes.size, wody: w.waters.length, liany: w.vines.length, tafle: w.surfaces.length,
    użycia: w.interactables.length, cele: w.targets.length, ogniska: w.checkpoints.length, legowiska: w.dens.length, zagadki: Object.keys(w.savePuzzles()).length,
  };
};

describe('etapy ładowane na żądanie', () => {
  it('na ekranie tytułowym istnieje tylko pierwszy etap', () => { expect(up()).toEqual([1]); });
  it('skok do etapu buduje go i zwalnia poprzedni', () => {
    for (const z of [5, 6, 7, 8] as const) { s.startAt(z); expect(up()).toEqual([z]); b.wait(0.3); expect(s.world.zone).toBe(z); expect(s.player.mode).toBe('ground'); }
  }, 60000);
  it('każdy etap po zwolnieniu oddaje wszystko, co zajął', () => {
    s.startAt(5); s.title(); expect(up()).toEqual([1]); // a jump far away: neighbours would stay
    const base = count(), { stages } = s as unknown as { stages: Stages };
    for (const z of ALL.slice(1)) {
      for (const _ of stages.build(z, () => ({})));
      expect(count().ciała, `etap ${z}`).toBeGreaterThan(base.ciała);
      stages.drop(z); expect(count(), `etap ${z}`).toEqual(base);
    }
  }, 90000);
  it('otwarta brama niczego nie ładuje: następny etap powstaje dopiero w tunelu, a poprzedni znika', () => {
    s.newGame(); b.wait(0.2);
    s.save.puzzles = { ...s.world.savePuzzles(), levers: [true, true, true] }; s.world.load(s.save);
    s.teleport(new Vector3(0, 1.05, 30)); b.wait(0.3); expect(up()).toEqual([1]);
    b.walk(0, 42.5); expect(up()).toEqual([1]); // already behind the gate
    b.walk(0, 46); expect(up()).toEqual([2]); expect(s.world.zone).toBe(2); expect(s.player.mode).toBe('ground');
    b.walk(0, 42); expect(up()).toEqual([2]); // a few steps back change nothing
    b.walk(0, 34); expect(up()).toEqual([1]); expect(s.world.savePuzzles().levers).toEqual([true, true, true]);
  }, 60000);
  it('pozostałe tunele sanktuarium: w obie strony, zawsze z jednym etapem w pamięci', () => {
    for (const [from, a, z, turn, y] of [[2, 153.5, 160, 150.9, 0], [3, 221.6, 228.5, 219.4, 0]] as const) {
      s.startAt(from);
      s.teleport(new Vector3(0, y + 0.05, a)); b.wait(0.3); expect(up()).toEqual([from]);
      b.walk(0, z); expect(up()).toEqual([from + 1]); expect(s.player.mode).toBe('ground'); expect(b.p.y).toBeCloseTo(y, 0);
      b.walk(0, a - 0.2); expect(up()).toEqual([from + 1]);
      b.walk(0, turn); expect(up()).toEqual([from]); expect(s.world.zone).toBe(from); expect(b.p.y).toBeCloseTo(y, 0);
    }
  }, 60000);
  it('w przeglądarce przejście tunelem najpierw zwalnia stary etap, potem buduje nowy', () => {
    const o = (s as unknown as { s: { deferred?: boolean } }).s; o.deferred = true;
    s.startAt(3); s.loadNow(); s.teleport(new Vector3(0, 0.05, 221.5)); b.wait(0.3);
    for (let i = 0; i < 180 && s.missing === null; i++) b.dir(0, 230);
    expect(s.missing).toBe(4); expect(s.jumping).toBe(false);
    const at = b.p.clone(); s.load(); expect(up()).toEqual([]); expect(s.ctx.scene.getMeshByName('veil')).toBeNull();
    s.loadNow(); expect(up()).toEqual([4]); expect(Vector3.Distance(at, b.p)).toBeLessThan(0.05);
    o.deferred = false; b.wait(0.3); expect(s.player.mode).toBe('ground');
  }, 60000);
  it('rozwiązane zagadki i ogniska wracają razem z etapem', () => {
    s.newGame(); b.wait(0.2);
    s.save.puzzles = { ...s.world.savePuzzles(), levers: [true, true, true] }; s.world.load(s.save);
    const before = s.world.savePuzzles(), c = s.world.checkpoints.find((q) => q.zone === 1 && q.id !== 'start')!;
    s.teleport(c.at.add(new Vector3(0, 0.05, 0))); b.wait(0.5);
    expect(c.lit).toBe(true);
    s.travel(5); b.wait(1);
    expect(up()).toEqual([5]);
    expect(s.save.puzzles).toMatchObject(before);
    s.teleport(new Vector3(0, 0.1, -20)); b.wait(0.1);
    const after = s.world.savePuzzles();
    expect(after.levers).toEqual([true, true, true]); expect(before).toMatchObject(after);
    expect(s.world.checkpoints.find((q) => q.id === c.id)!.lit).toBe(true);
    s.newGame(); expect(s.world.savePuzzles().levers).not.toEqual([true, true, true]);
  }, 60000);
  it('przeglądarka: gra stoi, dopóki etap nie jest gotowy, i rusza we właściwym miejscu', () => {
    const o = (s as unknown as { s: { deferred?: boolean } }).s; o.deferred = true;
    s.startAt(6);
    expect(s.missing).toBe(6); expect(s.jumping).toBe(true);
    const t = s.save.time; b.wait(0.5); expect(s.save.time).toBe(t);
    let steps = 0, last = 0;
    while (s.missing) { const f = s.load(); expect(f).toBeGreaterThanOrEqual(last); last = f; steps++; }
    expect(steps).toBeGreaterThan(10); expect(up()).toEqual([6]);
    // a new wish while the old one is half done
    s.startAt(7); for (let i = 0; i < 5; i++) s.load();
    s.startAt(5); s.loadNow(); expect(up()).toEqual([5]); expect(s.world.zone).toBe(5);
    o.deferred = false; b.wait(0.3); expect(s.player.mode).toBe('ground');
  }, 60000);
});
