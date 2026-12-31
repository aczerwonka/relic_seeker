import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Session } from '../../src/core/Session';
import type { GearTrain } from '../../src/gameplay/PuzzleSystem';
import { AXLES, LOST } from '../../src/world/EngineRoom';
import { Bot, headlessSession } from './headless';

describe('niesienie kół z maszynowni', () => {
  let s: Session, b: Bot, train: GearTrain;
  const engine = () => (s.world as unknown as { parts: Map<string, { part: GearTrain; apply(): void }> }).parts.get('engine')!;
  const stand = (x: number, y: number, z: number) => { s.teleport(new Vector3(x, y, z), Math.PI / 2); b.wait(0.5); };
  const hold = (i: number) => { train.carried = -1; expect(train.pick(i)).toBe(true); engine().apply(); };
  const label = () => { b.tick(); return s.combat.current?.label; };
  beforeAll(async () => { s = await headlessSession(); b = new Bot(s); s.newGame(); b.wait(0.3); stand(36.5, -2.9, 190); train = engine().part; }, 60000);

  it('X odkłada każde koło tam, gdzie Nina stoi, i można je znów podnieść', () => {
    for (let i = 0; i < 4; i++) {
      stand(36.5, -2.9, 190); hold(i);
      b.tick({ drop: true }); b.wait(1);
      expect(train.carried).toBe(-1);
      expect(s.player.load).toBeNull();
      const r = train.rest[i]!;
      expect(Math.hypot(r[0] - b.p.x, r[2] - b.p.z)).toBeLessThan(1.4);
      expect(Math.abs(r[1] + 3)).toBeLessThan(0.1);
      expect(label()).toMatch(/^Weź koło/);
      b.use('Weź');
      expect(train.carried).toBeGreaterThanOrEqual(0);
      train.carried = -1; train.rest = train.rest.map(() => null); engine().apply();
    }
  });
  it('wszystkie osie zajęte: zapasowe koło daje się odłożyć, potem zdjąć inne', () => {
    train.load([2, 0, 1]); hold(3);
    stand(AXLES[2].x, -2.9, 198.6); s.player.yaw = 0;
    expect(label()).toBeUndefined();
    b.tick({ interact: true, pad: true }); b.wait(1);
    expect(train.carried).toBe(-1);
    expect(s.world.interactables.some((i) => i.label === 'Zdejmij koło' && i.enabled())).toBe(true);
    train.load([]); engine().apply();
  });
  it('duże koło zajmuje ręce: chód bez biegu, skoku i broni; małe nie przeszkadza', () => {
    const go = (i: number) => { stand(36, -2.9, 192.2); hold(i); let v = 0, air = false; for (let k = 0; k < 45; k++) { b.dir(40, 192.2, { sprint: true, jump: k === 20, aim: k > 40 }); v = Math.max(v, s.player.pose.speed); air ||= s.player.mode === 'air'; } return { v, air, aim: s.player.aiming, hold: s.player.pose.hold }; };
    const big = go(3), small = go(0);
    expect(big.v).toBeLessThan(2.3); expect(big.air).toBe(false); expect(big.aim).toBe(false); expect(big.hold).toBeGreaterThan(0.8);
    expect(small.v).toBeGreaterThan(4); expect(small.air).toBe(true); expect(small.hold).toBe(0);
  });
  it('koło nie opuszcza maszynowni', () => {
    stand(29, -0.5, 190); hold(2);
    b.walk(24, 190);
    expect(train.carried).toBe(-1);
    expect(train.rest[2]).toEqual([27.4, 0, 190]);
    b.walk(26.4, 190);
    expect(label()).toBe('Weź koło duże');
  });
  it('zapis pamięta odłożone koło, stary i zepsuty zapis nie szkodzi, nowa gra zaczyna od zera', () => {
    train.rest[1] = [38, -3, 190];
    const d = JSON.parse(JSON.stringify(train.save()));
    train.load([-1, 0, -1]); engine().apply();
    expect(train.slots).toEqual([-1, 0, -1]); expect(train.rest[1]).toBeNull();
    train.load(d); engine().apply();
    expect(train.rest[1]).toEqual([38, -3, 190]);
    train.load({ slots: [], rest: [[1, 2], 'x', [900, 0, 0], [38, null, 190]] }); engine().apply();
    expect(train.rest).toEqual([null, null, null, null]);
    train.rest[1] = [38, -3, 190]; s.newGame();
    expect(train.rest).toEqual([null, null, null, null]);
    expect(LOST.length).toBe(4);
  });
});
