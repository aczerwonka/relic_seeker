import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { noise3, smooth } from '../assets/Geometry';
import { BrazierPuzzle, headReach, LeverPuzzle, LiftCycle } from '../gameplay/PuzzleSystem';
import { SUN_DIR } from '../core/Environment';
import { createGodRay } from '../shaders/GodRaysShader';
import { createWaterfall } from '../shaders/WaterfallShader';
import { Tween } from './anim';
import { LevelKit } from './LevelKit';
import { Door, platform } from './Mechanics';
import type { Game } from './World';
import type { Build } from './Stages';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** centre of the pyramid; five steps of 8 m, each 3.6 m narrower on every side */
const CZ = 480, STEP = 8, HALF = [22, 18.4, 14.8, 11.2, 7.6] as const;
export const AZTEC = V(0, 0.05, 411);
export const SUMMIT = V(0, 40, 483.4);
const FIRES = [V(-20.6, 8, 465), V(-17, 16, 496.9), V(13.6, 24, 493.4)] as const;
/** slabs of the giant tree on the west side: x, top, z */
export const PERCHES = [[-25.8, 8.9, 473.6], [-28.7, 10.1, 470], [-33.3, 11.3, 471], [-35.6, 12.5, 475.2], [-34.6, 13.7, 480.1], [-30.8, 14.9, 483.8]] as const;
const TREE = V(-30.2, 0, 477.4);
/** serpents on the north face: x, top */
export const HEADS = [[-10.5, 17.1], [-6.7, 18.2], [-2.9, 19.3], [0.9, 20.4], [4.7, 21.5]] as const;
export const HEAD_PERIOD = 6;
export const TILES = [[13.5, 32, 472.4], [13, 32.4, 468], [9.4, 32.8, 465.2], [5.2, 33.1, 464.8]] as const;
const POOL = { x0: 24, x1: 40, z0: 444, z1: 468 };

/** seals of the way in: the first in the court of the jaguars behind the temple, the second high over the pool */
const SEALS = [V(-3, 0, 519.4), V(37, 7, 465)] as const;
/** pillars over the pool: x, top at the lowest, z, how far it rises (0 = stands still) */
export const PILLARS = [[27.4, 1.2, 446.6, 0], [31, 2.4, 447.4, 0], [34.4, 1.8, 449.4, 2.2], [36.6, 4.4, 452.8, 0], [34.8, 3.8, 456.2, 2.2], [36.4, 6, 459.8, 0]] as const;
const PILLAR_PERIOD = 8;
/** top of a pillar: rests below, rises, rests above, sinks */
export const pillarTop = (time: number, i: number): number => {
  const u = (time / PILLAR_PERIOD + i * 0.21) % 1;
  return PILLARS[i][1] + PILLARS[i][3] * (smooth(0.2, 0.45, u) - smooth(0.75, 1, u));
};

const inPool = (x: number, z: number, m = 0) => x > POOL.x0 - m && x < POOL.x1 + m && z > POOL.z0 - m && z < POOL.z1 + m;
/** forest floor: flat along the path and at the foot of the temple, rising to the walls of the hollow */
export const ground5 = (x: number, z: number): number => {
  if (inPool(x, z)) return -0.6;
  const court = Math.max(smooth(15, 19, Math.abs(x)), smooth(505, 503, z), smooth(521, 525, z)); // level ground for the jaguars
  const p = Math.max(Math.abs(x), Math.abs(z - CZ)) - HALF[0], path = smooth(3, 7, Math.abs(x)) + smooth(452, 460, z), wall = Math.max(smooth(33, 45, Math.abs(x)), smooth(526, 538, z), smooth(410, 402, z));
  const n = 0.5 * noise3(x * 0.13, 1, z * 0.13) + 0.2 * noise3(x * 0.4, 2, z * 0.4), edge = inPool(x, z, 3) ? 0.15 : 1;
  return (-0.14 + Math.max(0, n) * 1.5 + 5 * wall * (0.8 + 0.5 * n)) * Math.min(1, path) * smooth(0, 2.5, p) * edge * court - 0.1 + (p > 0.3 ? 0.13 : 0) * Math.min(1, path);
};
export function* buildZone5(g: Game): Build {
  const k = new LevelKit(g, 5), P = g.props, w = g.world;
  const south = (i: number) => CZ - HALF[i], north = (i: number) => CZ + HALF[i];
  /** heap that closes a terrace */
  const barrier = (x: number, y: number, z: number, a: number, b: number) => {
    k.put(P.block(a, 3.4, b, { mat: 'sandstone', seed: k.nextSeed(), moss: 0.6, ruin: 0.7 }), x, y + 1.7, z);
    k.put(P.rock({ w: a * 0.8, h: 2.8, d: b * 0.9, mat: 'mossStone', seed: k.nextSeed() }), x + 0.3, y + 1.1, z - 0.2, 0.5);
    k.wall(x, y + 4, z, a, 8, b);
  };

  yield 0.03;
  // ───── forest floor ─────
  const Q = POOL;
  k.slab(-10, 0, 470, 68, 4, 140, { mat: 'paving', bevel: 0.05 });
  k.slab((Q.x0 + 44) / 2, 0, (400 + Q.z0) / 2, 44 - Q.x0, 4, Q.z0 - 400, { mat: 'paving', bevel: 0.05 });
  k.slab((Q.x0 + 44) / 2, 0, (540 + Q.z1) / 2, 44 - Q.x0, 4, 540 - Q.z1, { mat: 'paving', bevel: 0.05 });
  k.slab(42, 0, (Q.z0 + Q.z1) / 2, 4, 4, Q.z1 - Q.z0, { mat: 'wetStone' });
  k.slab(32, -3, 456, 16.4, 1, 24.4, { mat: 'wetStone', shadow: false });
  k.terrain({ mat: 'moss', x0: -47, x1: 47, z0: 400, z1: 540, step: 1.55, height: ground5, cut: -0.05, tint: (x, z, y, s) => { const l = 0.72 + 0.28 * noise3(x * 0.3, 4, z * 0.3) + 0.06 * Math.min(2, y) - 0.2 * Math.min(1, s), d = Math.max(0, Math.min(1, s - 0.25)); return [l * (0.92 + 0.4 * d), l, l * (0.86 + 0.3 * d)]; } });
  for (const s of [-1, 1]) k.wall(s * 45, 30, 470, 2, 80, 150);
  k.wall(0, 30, 402.5, 92, 80, 2);
  k.wall(0, 30, 538, 92, 80, 2);

  yield 0.06;
  // ───── the pyramid ─────
  HALF.slice(0, 4).forEach((h, i) => {
    const top = STEP * (i + 1);
    k.put(P.tier({ w: h * 2, h: STEP - 0.06, d: h * 2, seed: k.nextSeed() }), 0, top - STEP / 2 - 0.03, CZ);
    k.box(0, top - STEP / 2, CZ, h * 2, STEP, h * 2, { surface: 'stone' });
    const q = HALF[i + 1], t = h - q, c = (h + q) / 2; // paved terraces round the next step
    for (const s of [-1, 1]) {
      for (let n = 0; n < 3; n++) k.put(P.block((h * 2) / 3 - 0.04, 0.5, t, { mat: 'paving', seed: k.nextSeed(), bevel: 0.05, moss: 0.4, wear: 0.4 }), -h + ((n + 0.5) * h * 2) / 3, top - 0.25, CZ + s * c);
      for (let n = 0; n < 2; n++) k.put(P.block(t, 0.5, q - 0.04, { mat: 'paving', seed: k.nextSeed(), bevel: 0.05, moss: 0.4, wear: 0.4 }), s * c, top - 0.25, CZ + (n - 0.5) * q);
    }
  });
  // last step, open in front for the lift
  const T = HALF[4], front = south(4), SHAFT = 4;
  for (const s of [-1, 1]) {
    k.put(P.tier({ w: T - 2, h: STEP - 0.02, d: SHAFT, seed: k.nextSeed(), faces: 'swe' }), s * (T + 2) / 2, 36, front + SHAFT / 2);
    k.box(s * (T + 2) / 2, 36, front + SHAFT / 2, T - 2, STEP, SHAFT, { surface: 'stone' });
  }
  k.put(P.tier({ w: T * 2, h: STEP - 0.02, d: T * 2 - SHAFT, seed: k.nextSeed(), band: false }), 0, 36, front + SHAFT + T - SHAFT / 2);
  k.box(0, 36, front + SHAFT + T - SHAFT / 2, T * 2, STEP, T * 2 - SHAFT, { surface: 'stone' });

  yield 0.12;
  // ───── 1. way in and the broken stairway ─────
  for (const s of [-1, 1]) {
    k.put(P.serpent({ reach: 2.6, seed: 3 }), s * 4.9, 1.42, 446.6, Math.PI);
    k.box(s * 4.9, 0.7, 446.6, 1.9, 1.5, 5.2, { noGrab: true });
    for (let i = 0; i < 3; i++) k.slab(s * 4.9, 1.7 + i * 1.15, 449.6 + i * 1.75, 1.5, 2.9 + i, 1.7, { mat: 'sandstone', moss: 0.5, meta: { noGrab: true } });
    k.column(s * 6.4, 0, 432, s < 0 ? 5.4 : 3.1, 0.55, 'sandstone', true);
    k.column(s * 6.4, 0, 422, s < 0 ? 2.6 : 5.8, 0.55, 'sandstone', true);
    k.brazier(s * 6.6, 0, 442, 0.42, true);
  }
  k.stairs(0, 0, 447.4, 8, 5.4, 3.6, 0, 'sandstone');
  k.slab(0, 3.6, 455.4, 11, 3.6, 5.2, { mat: 'sandstone', moss: 0.5 });
  k.put(P.block(8, 1.2, 1.6, { mat: 'relief', seed: k.nextSeed(), bevel: 0.1 }), -9.5, 0.35, 449.4, 0.5);
  k.put(P.rubble({ width: 9, depth: 5, count: 60, seed: k.nextSeed(), mat: 'sandstone' }), 8.6, 0, 452);
  k.vines(0, south(0), 0, -1, 2.1, 4, 8);
  for (const s of [-1, 1]) k.put(P.mask({ radius: 1.9, seed: 4 + s }), s * 10.5, 4.2, south(0) - 0.12);
  barrier(6.6, 8, CZ - 20.2, 2.2, 3.6);

  yield 0.16;
  // ───── two seals shut the creepers ─────
  const seals = new LeverPuzzle(2), sun = new Door(k, P.gate({ width: 5, height: 4.3, thickness: 0.35 }), { x: 0, y: 3.62, z: south(0) - 0.45, width: 5, height: 4.3, depth: 0.4, seconds: 3.4 });
  const eyes = [-1, 1].map((s) => k.fire(s * 10.5, 6.6, south(0) - 0.5, 0.3, false, false));
  for (const s of [-1, 1]) k.put(P.greatBowl({ size: 0.34 }), s * 10.5, 6.25, south(0) - 0.5);
  const arms = SEALS.map((at, i) => {
    const l = P.lever(), turn = new Tween(w, 5, 0.7, (t) => l.setT(t));
    k.put(l, at.x, at.y, at.z, 0, { live: true });
    k.box(at.x, at.y + 0.3, at.z, 0.6, 0.6, 0.5, { noGrab: true });
    k.use({
      at: at.add(V(0, 0.9, 0)), radius: 1.9, label: 'Złam pieczęć', key: 'interact', reach: 1, enabled: () => !seals.pulled[i],
      act: () => {
        if (i === 0 && jaguars.beasts.some((b) => b.alive)) { g.bus.emit('toast', { text: 'Jaguary strzegą pieczęci. Najpierw je pokonaj' }); return; }
        if (!seals.pull(i)) return;
        turn.to(1); g.audio.play('lever', at); g.saveNow();
        const last = seals.solved;
        g.cutscene([{ eye: V(i ? 7 : -7, 6.5, 446), look: V(0, 6, 458), seconds: last ? 5 : 3.2, drift: V(0, 0.6, 2) }], () => {
          g.bus.emit('toast', { text: last ? 'Słoneczne wrota nad schodami są otwarte' : i ? 'Druga pieczęć leży na dziedzińcu jaguarów za piramidą' : 'Druga pieczęć leży wysoko nad sadzawką pod wodospadem' });
          g.saveNow();
        });
        eyes[i].setLit(true); g.audio.play('brazier', V(i ? 10.5 : -10.5, 6, 457));
        if (last) { sun.unlock(); g.bus.emit('solved', { puzzle: 'seals' }); }
      },
    });
    return turn;
  });
  w.persist('seals', seals, () => { arms.forEach((a, i) => { a.snap(+seals.pulled[i]); eyes[i].setLit(seals.pulled[i]); }); sun.snap(seals.solved); });

  // court of the jaguars: a ruined ring of columns behind the temple
  for (const [x, z, h] of [[-14.4, 507, 4.6], [-14.8, 513, 2.2], [-13.4, 518.6, 5.2], [14.4, 507, 1.6], [14.8, 513, 5], [13.4, 518.6, 3]] as const) k.column(x, 0, z, h, 0.55, 'sandstone', h < 4);
  for (const x of [-6, 0]) { k.put(P.statue({ height: 5, mat: 'mossStone', seed: k.nextSeed() }), x, 0, 520.6); k.box(x, 2.5, 520.6, 2.3, 5, 2.1, { noGrab: true }); }
  for (const x of [-7.6, 1.6]) k.fireBowl(x, 0, 518.4, 0.45);
  k.put(P.sunRelief({ radius: 1.7, mat: 'relief' }), -3, 3.4, 521.4);
  k.slab(-3, 5.4, 522, 4.4, 5.4, 1, { mat: 'sandstone', moss: 0.6, meta: { noGrab: true } });
  k.put(P.rubble({ width: 8, depth: 4, count: 50, seed: k.nextSeed(), mat: 'sandstone' }), 10, 0, 517);
  const jaguars = k.den({ key: 'z5-jaguars', kind: 'jaguar', y: 0, area: { x0: -12, x1: 12, z0: 504.6, z1: 517.6 }, wake: 13, spots: [{ x: -8, z: 516, yaw: Math.PI }, { x: 6, z: 516.4, yaw: Math.PI }], hint: 'Jaguary! Pilnują pieczęci tego dziedzińca' });
  k.medkit('kit-5c', -10.4, 0, 503.6);

  // pillars over the pool, two of them breathe with the temple
  PILLARS.forEach(([x, top, z, rise], i) => {
    if (!rise) { k.slab(x, top, z, 2.3, top + 3, 2.3, { mat: 'sandstone', moss: 0.6 }); return; }
    const vis = P.block(2.1, 7, 2.1, { mat: 'relief', seed: k.nextSeed(), bevel: 0.08, moss: 0.3 }) as Mesh, node = new TransformNode('pillar', g.ctx.scene);
    vis.parent = node; vis.position.y = -3.5;
    platform(k, { root: node, meshes: [vis] }, [2.1, 7, 2.1], (time, out) => out.set(x, pillarTop(time, i), z), { noGrab: true });
  });
  k.slab(37, 7, 464.6, 4.6, 10, 4.4, { mat: 'sandstone', moss: 0.5 });
  k.put(P.mask({ radius: 1.6, seed: 11 }), 37, 4.2, 462.32);
  k.fireBowl(38.7, 7, 463.2, 0.4);

  yield 0.3;
  // ───── fires of the feathered serpent ─────
  const braziers = new BrazierPuzzle(3), fires = FIRES.map((p) => k.brazier(p.x, p.y, p.z, 0.5, false));
  const signs = [-3.2, 3.2, 0].map((x, i) => (i < 2 ? k.fire(x, 34.6, front - 0.5, 0.26, false, false) : k.fire(0, 41.3, front + 0.4, 0.3, false, false)));
  for (const s of [-1, 1]) k.put(P.greatBowl({ size: 0.3 }), s * 3.2, 34.3, front - 0.5);

  // ───── 2. the giant tree ─────
  k.put(P.ceiba({ height: 40, radius: 1.9, seed: 31, spread: 11, bare: 0.56 }), TREE.x, 0, TREE.z);
  k.cyl(TREE.x, -1, TREE.z, 1.75, 40, { noGrab: true }); k.cyl(TREE.x, -1, TREE.z, 3.4, 3.6, { noGrab: true });
  const perch = (x: number, top: number, z: number, r = 1.45) => {
    k.put(P.perch({ radius: r, seed: k.nextSeed(), to: [TREE.x - x, -2.1, TREE.z - z] }), x, top, z);
    k.box(x, top - 0.25, z, r * 1.72, 0.5, r * 1.72, { surface: 'wood' });
  };
  for (const [x, y, z] of PERCHES) perch(x, y, z);
  // a bough that leans over to the second terrace
  k.put(P.block(6.6, 0.7, 1.6, { mat: 'bark', seed: k.nextSeed(), bevel: 0.24 }), -24.6, 15.25, 485.2);
  k.put(P.perch({ radius: 1.1, seed: 9, to: [-3.4, -2.6, -7] }), -27, 15.62, 485.2);
  k.put(P.foliage({ width: 6, depth: 1.6, count: 26, seed: k.nextSeed(), kind: 'fern', ground: (_x, z) => (Math.abs(z) > 0.5 ? 0 : NaN) }), -24.6, 15.6, 485.2);
  k.box(-24.6, 15.25, 485.2, 6.6, 0.7, 1.6, { surface: 'wood' });
  perch(-39.6, 13.3, 478, 1.3);
  k.secret(6, -39.8, 13.3, 478.1, false);

  yield 0.35;
  // ───── 3. serpents in the north wall ─────
  const REACH = 2.5;
  HEADS.forEach(([x, top], i) => {
    const vis = P.serpent({ reach: REACH, seed: 20 + i }), z0 = north(2);
    k.put(vis, x, top, z0, 0, { live: true });
    const body = k.moving('box', V(x, top - 0.45, z0), V(1.9, 0.9, REACH), PhysicsMotionType.ANIMATED, { surface: 'stone', noGrab: true });
    body.disablePreStep = false;
    const n = body.transformNode.position;
    let was = 1;
    w.onUpdate(5, () => {
      const t = headReach(w.time, HEAD_PERIOD, i), out = REACH * t;
      n.z = z0 - REACH / 2 + out;
      vis.root.position.z = z0 - REACH + out + 0.12;
      if ((was < 0.02) !== (t < 0.02) && Vector3.DistanceSquared(g.player.feet, n) < 200) g.audio.play('stoneSlide', n, 0.4);
      was = t;
    });
  });
  barrier(8.6, 16, north(2) + 1.8, 2, 3.6);

  yield 0.41;
  // ───── bars on the terraces: each fire opens the next passage ─────
  const pass = (x: number, y: number, z: number, turn: 0 | 1, out: number): Door => { // `out` = side of the drop
    const at = (d: number): [number, number] => (turn ? [x, z + d] : [x + d, z]), post = (d: number, t: number) => { const [a, b] = at(d); k.slab(a, y + 3.5, b, turn ? 0.8 : t, 3.5, turn ? t : 0.8, { mat: 'sandstone', moss: 0.5, meta: { noGrab: true } }); };
    post(out * 1.75, 0.9); post(-out * 1.65, 0.4);
    const [a, b] = at(out * 0.15);
    k.slab(a, y + 4.2, b, turn ? 0.95 : 4.1, 0.7, turn ? 4.1 : 0.95, { mat: 'relief', meta: { noGrab: true } });
    return new Door(k, P.bars({ width: 2.9, height: 3.5 }), { x: at(-out * 0.08)[0], y, z: at(-out * 0.08)[1], width: 2.9, height: 3.5, turn, seconds: 1.6 });
  };
  const passes = [null, pass(-14.6, 16, north(2) + 1.8, 1, 1), pass(HALF[3] + 1.8, 24, 487.6, 0, 1)];

  // ───── 4. creepers between the wall and the pylon ─────
  k.slab(16.6, 31, 483, 3.2, 15, 6, { mat: 'sandstone', moss: 0.4 });
  k.put(P.mask({ radius: 1.35, seed: 8 }), 16.6, 27.6, 479.9);
  k.put(P.sunRelief({ radius: 1.2, mat: 'relief' }), 18.3, 27.4, 483, -Math.PI / 2);
  k.vines(HALF[3], 480.2, 1, 0, 1.3, 24.7, 27.9);
  k.vines(15, 482.8, -1, 0, 2.4, 25.7, 31);
  k.vines(HALF[3], 483, 1, 0, 1.8, 28.4, 32);
  k.secret(7, 16.8, 31, 484.6, false);

  yield 0.46;
  // ───── 5. rotten scaffolding over the south-east corner ─────
  barrier(9.4, 32, south(4) - 1.8, 3.6, 3.6);
  barrier(9.4, 32, north(4) + 1.8, 3.6, 3.6);
  for (const [x, y, z] of TILES) k.collapse(x, y, z, 2.5, P.scaffold({ size: 2.5, h: z > 470 ? 7.6 : 8.4, seed: k.nextSeed() }));

  // ───── 6. lift to the summit ─────
  const bars = P.bars({ width: 4, height: 3 }), z0 = front + SHAFT / 2;
  k.put(bars, 0, 32, front + 0.15, 0, { live: true });
  let barsBody = k.box(0, 33.5, front + 0.15, 4, 3, 0.3, { noGrab: true });
  const open = new Tween(w, 5, 1.8, (t) => bars.setOpen(t));
  const plate = P.block(3.86, 0.6, 3.86, { mat: 'relief', seed: k.nextSeed(), bevel: 0.06 }) as Mesh, lift = new LiftCycle(32.04, 40);
  k.put(plate, 0, 31.74, z0, 0, { live: true });
  const deck = k.moving('box', V(0, 31.74, z0), V(3.86, 0.6, 3.86), PhysicsMotionType.ANIMATED, { surface: 'stone', noGrab: true });
  deck.disablePreStep = false;
  const deckAt = deck.transformNode.position;
  w.onUpdate(5, (dt) => {
    const p = g.player.feet, on = Math.abs(p.x) < 1.95 && Math.abs(p.z - z0) < 1.95 && Math.abs(p.y - lift.y) < 0.6, e = lift.update(dt, braziers.solved && on, p.y > 38);
    if (e === 'start') { g.audio.play('stoneSlide', deckAt, 1); g.fx.dust(V(0, lift.y, z0), 1.5); }
    if (e === 'stop') g.audio.play('chainDrop', deckAt, 0.6);
    deckAt.y = lift.y - 0.3;
    plate.position.y = deckAt.y;
  });
  for (const s of [-1, 1]) k.put(P.chain({ length: 7.6 }), s * 1.8, 40, front + SHAFT - 0.2);

  fires.forEach((f, i) => {
    const at = FIRES[i].add(V(0, 1.1, 0));
    k.use({
      at, radius: 2.1, label: 'Zapal koksownik', key: 'interact', reach: 0.8, enabled: () => !braziers.pulled[i],
      act: () => {
        if (!braziers.light(i, g.torchLit())) { g.bus.emit('toast', { text: 'Potrzebny ogień: zapal pochodnię [F] / [Y]' }); return; }
        f.setLit(true);
        g.audio.play('brazier', at);
        g.saveNow();
        const n = braziers.count, last = braziers.solved;
        g.cutscene([{ eye: V(5, 36.5, 455), look: V(0, 35.5, 472), seconds: last ? 5 : 3, drift: V(-3, 1, 3) }], () => {
          g.bus.emit('toast', { text: last ? 'Trzy ognie płoną. Winda na szczyt jest otwarta' : i ? `Krata na tarasie opadła. Ognie węża: ${n}/3` : `Ognie węża: ${n}/3` });
          g.saveNow();
        });
        signs[n - 1].setLit(true);
        passes[i]?.unlock();
        g.audio.play('brazier', V(0, 35, front));
        if (last) { open.to(1, () => barsBody.dispose()); g.audio.play('gateOpen', V(0, 33, front)); g.bus.emit('solved', { puzzle: 'serpent' }); }
      },
    });
  });
  w.persist('serpent', braziers, () => {
    fires.forEach((f, i) => f.setLit(braziers.pulled[i]));
    signs.forEach((f, i) => f.setLit(i < braziers.count));
    open.snap(+braziers.solved);
    passes.forEach((d, i) => d?.snap(braziers.pulled[i]));
    lift.reset();
    barsBody.dispose();
    if (!braziers.solved) barsBody = k.box(0, 33.5, front + 0.15, 4, 3, 0.3, { noGrab: true });
  });

  yield 0.61;
  // ───── summit ─────
  const S = SUMMIT;
  for (let n = 0; n < 4; n++) k.put(P.block(3.76, 0.4, 5.55, { mat: 'paving', seed: k.nextSeed(), bevel: 0.05, wear: 0.3 }), -5.7 + n * 3.8, 39.81, 479.2);
  for (let n = 0; n < 4; n++) k.put(P.block(3.76, 0.4, 5.55, { mat: 'paving', seed: k.nextSeed(), bevel: 0.05, wear: 0.3 }), -5.7 + n * 3.8, 39.81, 484.8);
  k.put(P.altar({ width: 1.7, height: 1.05, depth: 1.1 }), S.x, S.y, S.z);
  k.box(S.x, S.y + 0.52, S.z, 1.7, 1.05, 1.1, { noGrab: true });
  k.put(P.sunRelief({ radius: 2.3, mat: 'relief' }), 0, 43.3, 486.5);
  k.slab(0, 46.2, 487, 6.4, 6.2, 1, { mat: 'sandstone', moss: 0.4, meta: { noGrab: true } });
  for (const s of [-1, 1]) {
    k.column(s * 5.8, 40, 486.2, 5.2, 0.5, 'sandstone');
    k.column(s * 5.8, 40, 479.4, s < 0 ? 5.2 : 2.7, 0.5, 'sandstone', s > 0);
    k.fireBowl(s * 3.4, 40, 484.6, 0.6);
    k.put(P.serpent({ reach: 2, seed: 12 }), s * 5, 37.6, front + 0.1, Math.PI); // gargoyles under the edge
  }
  const spot = V(S.x, S.y + 1.7, S.z), fin = w.summit;
  g.pool.add({ position: spot, color: new Color3(1, 0.72, 0.3), intensity: 18, range: 9, flicker: 0.12, enabled: true });
  k.use({ at: spot, radius: 2.1, label: 'Unieś Relikt ku słońcu', key: 'interact', reach: 1.1, enabled: () => fin.step === 'climb' || fin.step === 'relic', act: () => { fin.ready(); fin.takeRelic(); g.fx.goldBurst(spot); g.audio.play('victory'); } });
  w.persist('summit', fin, () => undefined);

  yield 0.66;
  // ───── pool under the fall ─────
  k.water({
    center: V(32, -0.35, 456), width: 16, depth: 24, shape: 'rect', shallow: new Color3(0.1, 0.36, 0.28), deep: new Color3(0.012, 0.09, 0.08), bedDepth: 2.6,
    waveHeight: 0.05, foamSpots: [{ x: 38.6, z: 456, r: 4.5 }], shoreFoam: true, planarReflection: true, flow: { x: -0.15, z: 0.03 },
  }, -3);
  k.slab(31.5, 0.35, 461.5, 3.6, 3.4, 3.4, { mat: 'mossStone', look: 'rock' });
  k.secret(5, 31.6, 0.35, 461.8, false);
  const fall = createWaterfall(g.ctx, { top: V(41.6, 45, 456), out: V(-1, 0, 0), width: 5.4, height: 45.4, bulge: 2.4 });
  fall.root.parent = k.root;
  w.onUpdate(5, (dt) => fall.update(dt));
  w.onActive(5, (on) => fall.setActive(on));
  w.onQuality((q) => fall.setQuality(q));
  let loops: { stop(): void }[] = [];
  w.onActive(5, (on) => {
    if (on && !loops.length) loops = [g.audio.loop('waterfall', V(39, 1, 456), 0.9, 7), g.audio.loop('wind', V(0, 44, CZ), 0.6, 9)];
    if (!on) { loops.forEach((l) => l.stop()); loops = []; }
  });

  yield 0.71;
  // ───── the canyon: sheer walls that close in high above, only a crack of sky is left ─────
  const crag = (x: number, y0: number, y1: number, z: number, a: number, b: number, quads: number) => k.put(P.rock({ w: a, h: y1 - y0, d: b, mat: 'cliff', seed: k.nextSeed(), quads }), x, (y0 + y1) / 2, z);
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
    const z = 405 + i * 22, v = (i * 7 + s + 1) % 5;
    crag(s * (51.5 + (i % 2) * 1.2), -6, 62 + v * 2, z, 23, 28, 2600);
    // brows of rock leaning over the temple, each one higher ones further in
    crag(s * (39 - v * 0.7), 41 + v * 1.6, 72 + v, z + 9, 24, 29, 1700);
    crag(s * (29.5 - ((i * 3 + s + 1) % 4) * 1.1), 61 + ((i * 5) % 4) * 2.4, 100, z + (i % 2) * 7, 34, 29, 1700);
  }
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const x = -44 + i * 22, z = s > 0 ? 545.6 : 395.4, v = (i * 3 + s + 1) % 4;
    crag(x, -6, 64 + v * 3, z, 28, 21, 2000);
    crag(x + 6, 46 + v * 2, 100, z - s * 13, 32, 26, 1400);
  }
  k.put(P.canyonShell({ halfX: 58, halfZ: 88, height: 104, seed: 5 }), 0, 0, 470, 0, { shadow: false });
  // boulders wedged in the crack, roots and curtains of creepers hanging down from it
  crag(1, 66, 75, 437, 40, 10, 900); crag(-2, 72, 80, 512, 40, 13, 900); crag(4, 80, 87, 474, 40, 8, 700);
  for (const [x, z, a, l, y] of [[-42.4, 440, 4.71, 17, 38], [-42.4, 468, 4.71, 20, 40], [-42.4, 503, 4.71, 16, 36], [42.4, 492, 1.57, 19, 38], [42.4, 422, 1.57, 16, 36], [-20, 536.4, 0, 18, 38], [14, 536.4, 0, 20, 40], [-9, 437, 0, 13, 68], [10, 437.5, 0.3, 17, 68], [3, 512, 0, 12, 73], [-27, 452, 4.71, 15, 46], [27, 470, 1.57, 17, 46], [27, 505, 1.57, 14, 46], [-27, 494, 4.71, 18, 47]] as const) k.put(P.vines({ width: 10, length: l, count: 34, seed: k.nextSeed() }), x, y, z, a, { shadow: false });

  yield 0.76;
  // ───── life ─────
  for (const [x, z, h, r, s] of [[-32, 432, 34, 1.5, 9], [31, 428, 36, 1.6, 9.5], [33, 500, 38, 1.7, 10], [-33, 512, 35, 1.5, 9.5], [6, 524, 33, 1.4, 9]] as const) {
    k.put(P.ceiba({ height: h, radius: r, seed: k.nextSeed(), spread: s, bare: 0.6 }), x, ground5(x, z) - 0.1, z);
    k.cyl(x, -1, z, r, 12, { noGrab: true }); k.cyl(x, -1, z, r * 1.9, 1 + r * 1.5, { noGrab: true }); // plank roots
  }
  for (const [x, z, h] of [[-15, 424, 13], [16, 419, 12], [-20, 446, 11], [17, 440, 14], [-38, 455, 14], [27, 480, 13], [38, 520, 14], [-24, 526, 13]] as const) k.tree(x, ground5(x, z) - 0.15, z, h);
  for (const [x, y, z, h] of [[-9, 0, 437, 6.4], [9.4, 0, 428, 7], [-8.4, 0, 417, 5.6], [22, 0, 440, 6.8], [20.6, 8, 470, 5.2], [16.9, 16, 465, 4.4], [-13.4, 24, 470, 4.2], [27, 0, 471, 7.4]] as const) k.palm(x, y + (y ? 0 : Math.max(0, ground5(x, z)) - 0.1), z, h, y === 0);
  k.bushes(([[-5.6, 414, 1.7], [5.8, 415, 1.6], [-7.6, 427, 1.9], [8, 435, 1.8], [-10.6, 443, 1.7], [12, 446, 1.8], [-14, 453, 1.6], [16, 455, 1.7], [-26, 452, 1.9], [-27, 463, 1.6], [26, 474, 1.8], [30, 488, 1.9], [-28, 495, 1.8], [-12, 508, 1.8], [12, 509, 1.7], [22.6, 460, 1.2], [23, 449, 1.3], [-36, 485, 1.9], [36, 474, 1.7]] as const).map(([x, z, s]) => [x, Math.max(0, ground5(x, z)), z, s] as const));
  k.bushes([[-12, 8, 459, 1.2], [14, 8, 459, 1.4], [-20.8, 8, 489, 1.3], [20.8, 8, 495, 1.4], [-16.6, 16, 470, 1.2], [15.5, 16, 497.4, 1.3], [-3, 16, 463.2, 1.2], [-12.6, 24, 487, 1.1], [3, 24, 466.2, 1.2], [-10.2, 32, 480, 1.1], [-5, 32, 489.4, 1.1], [6.6, 40, 486.8, 1]]);
  const lush = (x0: number, z1: number) => (x: number, z: number) => { const y = ground5(x + x0, z + z1), a = x + x0, b = z + z1; return y < -0.05 && !(Math.abs(a) < 5 && b < 446 && noise3(a * 0.6, 9, b * 0.6) > 0.1) || inPool(a, b, 0.5) || Math.max(Math.abs(a), Math.abs(b - CZ)) < HALF[0] + 0.4 ? NaN : Math.max(0, y); };
  for (const [x, z, a, b, n] of [[-22, 426, 36, 44, 620], [22, 424, 36, 38, 520], [0, 426, 9, 40, 120], [-34, 480, 22, 64, 460], [34, 502, 20, 60, 420], [0, 520, 48, 32, 420]] as const)
    k.put(P.foliage({ width: a, depth: b, count: n * 2, seed: k.nextSeed(), kind: 'mixed', ground: lush(x, z) }), x, 0, z);
  // grass takes the outer edge of the terraces, creepers hang over it
  HALF.slice(0, 4).forEach((h, i) => {
    const y = STEP * (i + 1), q = HALF[i + 1];
    k.put(P.foliage({ width: h * 2, depth: h * 2, count: Math.round(h * h * 0.9), seed: k.nextSeed(), kind: 'mixed', ground: (x, z) => { const e = Math.max(Math.abs(x), Math.abs(z)); return e < h - 0.12 && (e > h - 0.9 || e < q + 0.5 && e > q + 0.1) && noise3(x * 0.35, i, z * 0.35) > -0.12 ? 0.02 : NaN; } }), 0, y, CZ);
    for (const [x, l, s] of [[-0.62, 5, -1], [0.55, 6.5, -1], [-0.35, 6, 1], [0.6, 4.6, 1]] as const) k.put(P.vines({ width: h * 0.32, length: l, count: 16, seed: k.nextSeed() }), x * h, y + 0.05, CZ + s * h, s < 0 ? 0 : Math.PI, { shadow: false });
    for (const [z, l, s] of [[-0.5, 6, -1], [0.62, 5, -1], [-0.6, 5.5, 1], [0.5, 6.4, 1]] as const) if (!(i === 2 && s > 0)) k.put(P.vines({ width: h * 0.3, length: l, count: 16, seed: k.nextSeed() }), s * h, y + 0.05, CZ + z * h, s < 0 ? Math.PI / 2 : -Math.PI / 2, { shadow: false });
  });
  // the only daylight: a few narrow shafts from the crack, the brightest one on the summit
  for (const [x, y, z, r, p] of [[0, 39, 482, 3.4, 0.75], [-7, 0, 432, 1.7, 0.5], [9, 0, 425, 1.2, 0.4], [-26, 6, 470, 2.1, 0.5], [16.6, 28, 478, 1.5, 0.45], [31, 0, 456, 2.2, 0.45], [-13, 14, 497, 1.4, 0.4]] as const) {
    const L = 78 - y, ray = createGodRay(g.ctx, { from: V(x, y, z).subtract(SUN_DIR[5].scale(L)), dir: SUN_DIR[5], length: L, radiusTop: r * 0.55, radiusBottom: r, color: new Color3(0.8, 0.95, 0.74), intensity: p });
    ray.root.parent = k.root;
    w.onUpdate(5, (dt) => ray.update(dt));
    w.onQuality((q) => ray.setQuality(q));
  }
  // torches of whoever was here before mark the way in the dark
  for (const [x, y, z] of [[-13.2, 8, 459.2], [-21.2, 8, 481], [-17.6, 16, 477], [14, 16, 496.8], [13.9, 24, 476.6], [-9.8, 32, 473], [5.4, 40, 474.2]] as const) k.fireBowl(x, y, z, 0.42);

  yield 0.85;
  // ───── guidance ─────
  let greeted = false;
  w.onUpdate(5, () => { // the way up shown once on arrival
    const p = g.player;
    if (greeted || p.feet.z > 413 || p.mode !== 'ground') return;
    greeted = true;
    g.cutscene([{ eye: V(9, 3, 421), look: V(0, 13, CZ), seconds: 4, drift: V(-5, 8, 4) }, { eye: V(-19, 27, 440), look: V(0, 40, CZ), seconds: 4.6, drift: V(9, 9, 5) }]);
  });
  w.goal(5, () => {
    const p = g.player.feet, lit = braziers.pulled;
    if (p.y < 7.6 && !seals.solved) {
      if (seals.pulled[1] || !seals.pulled[0] && p.z > 485) return SEALS[0];
      const q = PILLARS.find(([, y, , r]) => y + r > p.y + 0.5);
      return p.x > 25 && q && p.y > -0.2 ? V(q[0], q[1] + q[3], q[2]) : p.y > 5 ? SEALS[1] : V(27.4, 1.2, 446.6);
    }
    if (p.y < 7) return p.x < -23 ? V(-22, 8, 470) : V(0, 8, 458);
    const miss = lit.findIndex((b, i) => !b && p.y > FIRES[i].y - 1.5);
    if (miss >= 0) return FIRES[miss];
    if (p.y < 15.4) { const q = PERCHES.find(([, y]) => y > p.y + 0.5); return q && p.x < -14 ? V(q[0], q[1], q[2]) : p.y > 14 ? V(-17, 16, 485) : V(-20, 8, 470); }
    if (p.y < 23) { const h = HEADS.find(([, y]) => y > p.y + 0.5); return p.z < 492 && p.x < -14 ? V(-15, 16, 496) : h ? V(h[0], h[1], 496) : V(4.7, 24, 494); }
    if (p.y < 31) return p.x < 11 ? V(13, 24, 493) : V(13, 28, 481);
    if (p.y < 39) { const t = TILES.find(([, y]) => y > p.y + 0.2); return p.x > 7 && p.z > 471 ? V(13.5, 32, 472) : t && p.x > 4 && p.z < 469.4 ? V(t[0], t[1], t[2]) : V(0, 34, 474); }
    return spot;
  });
  k.checkpoint('aztec', AZTEC.x, 0, AZTEC.z, 0, 3, null);
  k.checkpoint('aztec-0', 18, 0, 441, Math.PI / 4, 3);
  k.checkpoint('aztec-0b', -16, 0, 504, Math.PI / 2, 3);
  k.checkpoint('aztec-1', -4, 8, 459.8, -Math.PI / 2, 2.6, [0, 1.3]);
  k.checkpoint('aztec-2', -16.6, 16, 488.6, 0, 3, [1.4, 0]);
  k.checkpoint('aztec-3', 12.9, 24, 488, Math.PI, 2.6, [-1.3, 0.6]);
  k.checkpoint('aztec-4', 9.4, 32, 478.6, Math.PI, 2.6, [-1.4, 0]);
  k.checkpoint('aztec-5', -3.4, 32, 470.6, Math.PI / 2, 2.6, [0, 1.3]);
  yield 0.93;
  // ───── pumas: two drop from the first terrace, the last one guards the summit ─────
  k.den({ key: 'pumas', kind: 'puma', y: 0, area: { x0: -15, x1: 15, z0: 423, z1: 445.6 }, wake: 24, spots: [{ x: -9, z: 458.7, yaw: Math.PI, y: 8 }, { x: 9.5, z: 458.7, yaw: Math.PI, y: 8 }], hint: 'Pumy! Skaczą z tarasu, uskocz w bok i strzelaj, gdy lądują' });
  k.den({ key: 'puma-top', kind: 'puma', y: 40, area: { x0: -5, x1: 5, z0: 476, z1: 486 }, wake: 9, spots: [{ x: 3.6, z: 485.2, yaw: Math.PI }, { x: -3.8, z: 485.4, yaw: Math.PI }] });
  k.medkit('kit-5', 5, Math.max(0, ground5(5, 421)), 421);
  k.medkit('kit-5b', 9.8, 32, 486);
  yield* k.finalize();
}
