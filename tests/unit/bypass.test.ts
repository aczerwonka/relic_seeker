import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Reach } from '../../dev/reach';
import type { Session } from '../../src/core/Session';
import type { ZoneId } from '../../src/core/contracts';
import { emptyInput } from '../../src/core/InputManager';
import { Rays } from '../../src/gameplay/Rays';
import { CLUES, ferry2 } from '../../src/world/Zone6_PyramidHeart';
import { SLED, sledX } from '../../src/world/Zone7_SphinxAvenue';
import { SHAFT, shuttleAt } from '../../src/world/Zone8_PharaohTomb';
import { headlessSession } from './headless';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const enter = async (z: ZoneId): Promise<Session> => { const s = await headlessSession(null, [z]); s.startAt(z); for (let i = 0; i < 60; i++) s.tick(1 / 60, emptyInput()); return s; };
/** the engine only tracks moving bodies from one drawn frame to the next, so a test has to count them too */
const draw = (s: Session): void => { s.ctx.scene.incrementRenderId(); (s.ctx.scene as unknown as { _frameId: number })._frameId++; };
/** how far she slides over the deck in two seconds without touching the stick */
const drift = (s: Session, at: (t: number) => Vector3, start: number, fps: number): { slip: number; way: number } => {
  s.world.time = start;
  const a = at(start); s.teleport(V(a.x, a.y + 0.04, a.z), 0);
  for (let i = 0; i < 8; i++) { s.tick(1 / 60, emptyInput()); draw(s); }
  const from = at(s.world.time).clone(), off = s.player.feet.subtract(from); let slip = 0;
  for (let t = 0; t < 2; t += 1 / fps) { s.tick(1 / fps, emptyInput()); draw(s); const e = s.player.feet.subtract(at(s.world.time)).subtract(off); slip = Math.max(slip, Math.hypot(e.x, e.z)); }
  return { slip, way: Vector3.Distance(from, at(s.world.time)) };
};
const steady = (s: Session, at: (t: number) => Vector3, start: number): void => { for (const fps of [60, 30, 144]) { const d = drift(s, at, start, fps); expect(d.way, `${fps} kl./s`).toBeGreaterThan(1.5); expect(d.slip, `${fps} kl./s`).toBeLessThan(0.05); } };

describe('etap 6', () => {
  let s: Session;
  beforeAll(async () => { s = await enter(6); }, 60000);
  it('płyta nad otchłanią wozi stojącą dokładnie tak szybko, jak sama jedzie', () => steady(s, (t) => ferry2(t, V(0, 0, 0)), 13 * 3 + 2), 30000);
  it('żadna stela kalendarza nie stoi za filarem', () => {
    const rays = new Rays(s.ctx.scene), y = -12.65 + 1.6;
    for (const [x, z, a] of CLUES) for (const side of [-0.85, 0, 0.85]) {
      const nx = -Math.sin(a), nz = -Math.cos(a), px = x + nz * side, pz = z - nx * side, hit = rays.cast(V(px + nx * 3, y, pz + nz * 3), V(px, y, pz));
      expect(hit?.distance, `stela ${x}, ${z}`).toBeCloseTo(2.6, 2);
    }
  });
});
describe('etap 7', () => {
  let s: Session;
  beforeAll(async () => { s = await enter(7); }, 60000);
  it('płyta nad dachami wozi stojącą dokładnie tak szybko, jak sama jedzie', () => steady(s, (t) => V(sledX(t), SLED.y, SLED.z), SLED.period * 20 + SLED.rest + 0.5), 30000);
  /** places beyond `line` she gets to, all gates shut */
  const past = (seeds: number[][], line: number): string[] => { const r = new Reach(s, 7); r.flood(seeds, true); expect(r.cells.length).toBeGreaterThan(300); return r.cells.filter((c) => c.z > line).map((c) => [c.x, c.y, c.z].map((v) => v.toFixed(1)).join(' ')); };
  it('strażników alei nie da się obejść', () => { expect(past([[0, 0.1, 874], [-11.2, 4.4, 901.6]], 918.8)).toEqual([]); }, 60000);
  it('z wież wielkiego pylonu nie da się zeskoczyć na dziedziniec', () => { expect(past([[-12, 18.1, 978], [9, 18.1, 978], [0, 17.4, 978], [1.2, 14.5, 979.5]], 981.3)).toEqual([]); }, 60000);
  it('zwalony mur alei mija się tylko górą', () => {
    const r = new Reach(s, 7); r.flood([[0, 0.1, 874]], true);
    const low = r.cells.filter((c) => c.from && (c.z > 894.6) !== (c.from.z > 894.6) && Math.max(c.y, c.from.y) < 2.5);
    expect(low.map((c) => `${c.x.toFixed(1)} ${c.y.toFixed(1)} ${c.z.toFixed(1)}`)).toEqual([]);
  }, 60000);
});
describe('etap 8', () => {
  it('płyta w szybie wozi stojącą dokładnie tak szybko, jak sama jedzie', async () => { steady(await enter(8), (t) => V(SHAFT.shuttle.x, SHAFT.shuttle.y, shuttleAt(t)), SHAFT.shuttle.period * 9.9 + 1); }, 60000);
});
