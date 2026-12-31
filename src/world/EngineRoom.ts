import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { gearDims } from '../assets/PropsBuilder';
import { gearBoard, waterWheel } from '../assets/props/skycity';
import type { Load } from '../gameplay/CharacterController';
import { GearTrain, type Spot } from '../gameplay/PuzzleSystem';
import { Rays } from '../gameplay/Rays';
import { createWaterfall } from '../shaders/WaterfallShader';
import { arcadeOf, beamOf, part, wallOf } from './SkyCity';
import type { LevelKit } from './LevelKit';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z), TAU = Math.PI * 2;
/** floor of the engine room and the inner faces of its walls */
export const ENGINE = { floor: -3, x0: 33.5, x1: 51, z0: 180, z1: 200, ceil: 5.2 };
const E1 = ENGINE.x1 + 0.3;
/** axles on the north wall, from the one the water wheel turns to the one that drives the hall */
export const AXLES = [{ x: 48.2, y: -1.1 }, { x: 47, y: -1.55 }, { x: 46.1, y: -1.03 }, { x: 45, y: -1.51 }, { x: 43.65, y: -1 }] as const;
const WHEELS = [0.36, 0.52, 0.68, 0.84], ANSWER = [2, 0, 3];
export const makeGearTrain = (): GearTrain => new GearTrain(AXLES, 0.6, WHEELS, ANSWER);
/** where the lost wheels lie: feet of the player, height of the wheel */
export const LOST = [[36, -2.9, 202.9], [36.4, -1.95, 183.6], [39.6, -2.2, 197.6], [46.5, 1.68, 181.2]] as const;

const NAMES = ['małe', 'średnie', 'duże', 'największe'];
/** from this size on a wheel needs both hands */
const HEAVY = 0.6;
/** the wheels stay in the room and on its stairs; carried further they are left at the top step */
export const inRoom = (x: number, y: number, z: number): boolean => x > 26 && x < E1 && z > 179.5 && z < 205.2 && y > -3.6 && y < 3;
const TOP_STEP: Spot = [27.4, 0, 190];

/** Engine room under the eastern gears: four lost wheels, three empty axles. */
export function buildEngineRoom(k: LevelKit, done: () => void): { train: GearTrain; settle(now?: boolean): void } {
  const { g } = k, w = k.world, P = g.props, E = ENGINE, F = E.floor, full = !g.ctx.headless, train = makeGearTrain();
  const mid = (a: number, b: number) => (a + b) / 2, H = E.ceil - F, tone = [1.02, 0.95, 0.84] as const;
  /** masonry with its collider; along x or z */
  const wall = (x: number, y: number, z: number, len: number, h: number, turn = false): void => {
    k.wall(x, y + h / 2, z, turn ? 1.45 : len, h, turn ? len : 1.45);
    if (full) wallOf(k, x, y, z, { w: len, h, d: 1.2, seed: k.nextSeed(), moss: 0.35, course: 0.8, tone }, turn);
  };

  // ───── stairs down from the hall ─────
  k.slab(27.3, 0, 190, 1.6, 2, 3.7, { mat: 'templeFloor' });
  k.stairs(28.05, 0, 190, 3.6, 5.9, F, 1, 'templeStone');
  for (const s of [-1, 1]) wall(30.5, F - 0.6, 190 + s * 2.3, 6.3, 8.2);
  k.put(P.block(6.6, 0.9, 5.6, { mat: 'templeStone', seed: k.nextSeed() }), 30.5, 4.85, 190);
  k.wall(30.5, 4.85, 190, 6.6, 0.9, 5.6);

  // ───── shell of the room ─────
  const X = mid(E.x0, E.x1), Z = mid(E.z0, E.z1);
  k.slab(mid(E.x0, 45.2) - 0.1, F, Z, 45.2 - E.x0 + 0.4, 1, 20.4, { mat: 'templeFloor', bevel: 0.02 });
  k.slab(48.2, F, mid(E.z0, 192.4), 6, 1, 192.4 - E.z0 + 0.2, { mat: 'templeFloor', bevel: 0.02 });
  k.slab(48.2, F, mid(196, E.z1), 6, 1, E.z1 - 196 + 0.2, { mat: 'templeFloor', bevel: 0.02 });
  wall(E.x0 - 0.6, F - 0.4, mid(E.z0, 188.3), 8.4, H + 0.6, true);
  wall(E.x0 - 0.6, F - 0.4, mid(191.7, E.z1), 8.4, H + 0.6, true);
  wall(E.x1 + 0.6, F - 2.4, Z, 21, H + 2.6, true);
  wall(X, F - 0.4, E.z0 - 0.6, 18.8, H + 0.6);
  // north wall with the low hole of a drain
  const HOLE = { x: 36, w: 1.3, h: 1.15 };
  wall(mid(E.x0 - 0.5, HOLE.x - HOLE.w / 2), F - 0.4, E.z1 + 0.6, HOLE.x - HOLE.w / 2 - E.x0 + 0.5, H + 0.6);
  wall(mid(HOLE.x + HOLE.w / 2, E.x1 + 0.4), F - 0.4, E.z1 + 0.6, E.x1 + 0.4 - HOLE.x - HOLE.w / 2, H + 0.6);
  wall(HOLE.x, F + HOLE.h, E.z1 + 0.6, HOLE.w + 0.06, H - HOLE.h + 0.2);
  k.slab(HOLE.x, F, 202.4, 4.4, 1, 4.8, { mat: 'templeFloor', bevel: 0.02 });
  for (const s of [-1, 1]) wall(HOLE.x + s * 2.4, F - 0.4, 203, 3.8, 3, true);
  wall(HOLE.x, F - 0.4, 204.9, 5.8, 3);
  k.put(P.block(6, 0.6, 5.2, { mat: 'templeStone', seed: k.nextSeed() }), HOLE.x, F + 2.7, 202.9);
  k.wall(HOLE.x, F + 2.7, 202.9, 6, 0.6, 5.2);
  // ceiling on great beams
  for (let i = 0; i < 4; i++) k.put(P.block(4.9, 0.9, 21, { mat: 'templeStone', seed: k.nextSeed() }), E.x0 + 2 + i * 4.6, E.ceil + 0.4, Z);
  k.wall(X, E.ceil + 0.5, Z, 20, 1, 22);
  if (full) for (let i = 0; i < 5; i++) beamOf(k, [E.x0 - 0.3, E.ceil - 0.3, 182 + i * 4], [E.x1 + 0.3, E.ceil - 0.3, 182 + i * 4], 0.55);
  for (const [x, z] of [[37.4, 186.4], [37.4, 193.6], [43, 186.4]] as const) k.column(x, F, z, H - 0.55, 0.55, 'templeStone');

  // ───── gallery of the great wheel ─────
  k.slab(45, 1.6, 181.3, 10, 0.7, 2.7, { mat: 'templeStone', bevel: 0.05 });
  if (full) arcadeOf(k, 45, F, 182.2, { w: 10, h: 3.95, d: 0.8, seed: k.nextSeed(), moss: 0.3, course: 0.7, tone, arches: [-3.2, 0, 3.2].map((x) => ({ x, r: 1.15, spring: 2.1 })) });
  for (const x of [-4.85, -1.6, 1.6, 4.85]) k.box(45 + x, F + 1.95, 182.2, 0.75, 3.9, 0.8, { noGrab: true });
  k.slab(38.3, -1.5, 181.4, 2.6, 2, 2.6, { mat: 'templeStone', bevel: 0.08 });
  // fallen drums and blocks to climb over on the way
  for (const [x, z, a, h, b, ry] of [[40.4, 189.6, 1, 0.75, 4.2, 0.2], [40.8, 194.9, 3.2, 0.62, 1, -0.24]] as const) { k.put(P.block(a, h, b, { mat: 'templeStone', seed: k.nextSeed(), wear: 1.5 }), x, F + h / 2, z, ry); k.box(x, F + h / 2, z, a, h, b, { surface: 'stone' }, ry); }
  k.put(P.rubble({ width: 5, depth: 3, count: 24, seed: k.nextSeed(), mat: 'templeStone' }), 35.6, F, 187);
  k.put(P.rubble({ width: 4, depth: 3, count: 18, seed: k.nextSeed(), mat: 'templeStone' }), 49, F, 185.4);
  k.brazier(41.4, F, 199, 0.42, true);
  k.brazier(35, F, 181.6, 0.42, true);
  k.fire(50.2, F + 2.6, 188.4, 0.13, true, false);
  k.fire(HOLE.x + 1.5, F + 1.5, 203.9, 0.1, true, false);
  k.put(P.vines({ width: 5, length: 4, count: 20, seed: k.nextSeed() }), 50.8, 4.6, 190.4, Math.PI / 2);
  k.medkit('medkit-engine', 37.3, F, 203.7);

  // ───── water wheel in its pit ─────
  for (const [x, z, a, b] of [[45.3, 194.2, 0.45, 4.1], [48.2, 192.45, 5.9, 0.45], [48.2, 195.95, 5.9, 0.45]] as const) {
    k.put(P.block(a, 2.9, b, { mat: 'templeStone', seed: k.nextSeed(), bevel: 0.05 }), x, F - 0.6, z);
    k.box(x, F + 1.6, z, a, 4.4, b, { noGrab: true });
  }
  k.wall(48.2, -1.1, 197.6, 0.4, 0.4, 3.4);
  const RW = 2.45, wheel = part(k, 'waterWheel', (q) => waterWheel(q, { radius: RW, width: 1.7, paddles: 16 }));
  k.put(wheel, AXLES[0].x, AXLES[0].y, 194.2, 0, { live: true });
  if (full) {
    k.put(P.block(1.9, 0.5, 2.6, { mat: 'templeStone', seed: 4 }), 50.3, 1.75, 194.2);
    for (const s of [-1, 1]) k.put(P.block(1.9, 0.55, 0.35, { mat: 'templeStone', seed: 5 + s }), 50.3, 2.2, 194.2 + s * 1.1);
    for (const z of [192.45, 195.95]) k.put(P.block(0.8, 1.6, 0.5, { mat: 'templeStone', seed: k.nextSeed() }), 48.2, -2.05, z);
    k.put(part(k, 'shaft', (q) => { q.g('iron').push(0, 0, 0, Math.PI / 2).begin(50).lathe([[0, -2.6], [0.11, -2.6], [0.11, 2.6], [0, 2.6]], 14).pop(); }), 48.2, -1.1, 197.4, 0, { live: true });
    const fall = createWaterfall(g.ctx, { top: V(49.3, 2.12, 194.2), out: V(-1, 0, 0), width: 1.7, height: 5.9, bulge: 0.35 });
    fall.root.parent = k.root;
    w.onUpdate(3, (dt) => fall.update(dt));
    w.onActive(3, (on) => fall.setActive(on));
    w.onQuality((q) => fall.setQuality(q));
    k.water({ center: V(48.2, -3.75, 194.2), width: 5.8, depth: 3.4, shape: 'rect', shallow: new Color3(0.08, 0.26, 0.25), deep: new Color3(0.01, 0.06, 0.08), bedDepth: 1.2, waveHeight: 0.05, foamSpots: [{ x: 49, z: 194.2, r: 1.6 }], shoreFoam: true, flow: { x: -0.6, z: 0 } }, -5);
    k.put(P.block(6, 0.6, 4, { mat: 'wetStone', seed: 6 }), 48.2, -5.3, 194.2);
  }

  // ───── the board ─────
  if (full) k.put(part(k, 'gearBoard', (q) => gearBoard(q, { x0: 42.5, x1: 49.4, y0: -2.35, y1: 0.35, axles: AXLES, traces: [0, ...ANSWER.map((i) => WHEELS[i]), 0] })), 0, 0, E.z1 - 0.2);
  k.wall(46, -1, E.z1 - 0.4, 7.4, 4, 0.5);
  /** tooth tips that give the pitch radius */
  const teeth = (p: number) => Math.round((2 * p) / 0.08);
  const tip = (p: number): number => { let r = p; for (let i = 0; i < 20; i++) r += p - gearDims(r, teeth(p)).pitch; return r; };
  const cog = (p: number, mat: 'bronze' | 'gold') => {
    const holder = new TransformNode('cog', g.ctx.scene), m = P.gear({ radius: tip(p), thickness: 0.2, teeth: teeth(p), mat });
    m.parent = holder;
    w.own(3, () => holder.dispose()); // she may be carrying it
    k.put({ root: holder, meshes: [m] }, 0, 0, 0, 0, { live: true });
    return { holder, m, n: teeth(p) };
  };
  const fixed = [cog(0.6, 'bronze'), cog(0.6, 'bronze')], loose = WHEELS.map((p, i) => cog(p, i % 2 ? 'bronze' : 'gold'));
  const onAxle = (c: { holder: TransformNode }, i: number) => { c.holder.position.set(AXLES[i].x, AXLES[i].y, E.z1 - 0.5); c.holder.rotation.set(-Math.PI / 2, 0, 0); };
  onAxle(fixed[0], 0); onAxle(fixed[1], AXLES.length - 1);
  // sockets of the lost wheels: a pedestal and a fallen block
  k.put(P.pedestal({ height: 0.95, radius: 0.36 }), LOST[1][0], F, LOST[1][2]);
  k.cyl(LOST[1][0], F, LOST[1][2], 0.36, 0.95, { noGrab: true });
  k.put(P.block(1.5, 0.7, 1.5, { mat: 'templeStone', seed: k.nextSeed(), wear: 1.2 }), LOST[2][0], F + 0.35, LOST[2][2], 0.4);
  k.box(LOST[2][0], F + 0.35, LOST[2][2], 1.4, 0.7, 1.4, { surface: 'stone' }, 0.4);

  let drive = 0;
  const angle = new Array<number>(AXLES.length).fill(0), at = (i: number) => (i === 0 ? fixed[0] : i === AXLES.length - 1 ? fixed[1] : loose[train.slots[i - 1]]);
  const mesh = (dt: number) => {
    drive += dt * 0.55;
    wheel.root.rotation.z = -drive;
    angle[0] = drive;
    const n = train.turning;
    for (let i = 0; i + 1 < n; i++) {
      const a = AXLES[i], b = AXLES[i + 1], phi = Math.atan2(b.x - a.x, b.y - a.y), u = (at(i).n * (phi - angle[i])) / TAU - 0.71;
      angle[i + 1] = phi + Math.PI - (TAU * (1.21 - u)) / at(i + 1).n; // tooth meets gap
    }
    for (let i = 0; i < AXLES.length; i++) { const c = at(i); if (c) c.m.rotation.y = angle[i] % TAU; }
    glide(dt);
  };
  // a wheel changes hands: it glides from where it was to the new holder
  const home = loose.map((c) => c.holder.parent), from = loose.map(() => ({ p: V(0, 0, 0), q: new Quaternion(), t: 1 })), goal = loose.map(() => ({ p: V(0, 0, 0), q: new Quaternion() }));
  loose.forEach((c) => { c.holder.rotationQuaternion = new Quaternion(); });
  const hang = (i: number, parent: typeof home[number], now: boolean): void => {
    const h = loose[i].holder, f = from[i];
    if (h.parent !== parent) h.setParent(parent);
    f.p.copyFrom(h.position); f.q.copyFrom(h.rotationQuaternion!); f.t = now ? 1 : 0;
    if (now) { h.position.copyFrom(goal[i].p); h.rotationQuaternion!.copyFrom(goal[i].q); }
  };
  const glide = (dt: number): void => {
    const c = train.carried, p = g.player;
    if (c >= 0 && loose[c].holder.parent === home[c]) { // no model to hang it on
      goal[c].p.set(p.feet.x, p.feet.y + 1.2, p.feet.z);
    }
    for (let i = 0; i < loose.length; i++) {
      const f = from[i], h = loose[i].holder;
      if (f.t >= 1) { if (i === c) h.position.copyFrom(goal[i].p); continue; }
      f.t = Math.min(1, f.t + dt / 0.4);
      const k = f.t * f.t * (3 - 2 * f.t);
      Vector3.LerpToRef(f.p, goal[i].p, k, h.position); Quaternion.SlerpToRef(f.q, goal[i].q, k, h.rotationQuaternion!);
    }
    if (c >= 0 && !inRoom(p.feet.x, p.feet.y, p.feet.z)) {
      train.drop(TOP_STEP); settle(true);
      g.bus.emit('toast', { text: 'Koło przyda się tylko w maszynowni. Zostaje na szczycie schodów', seconds: 3.4 });
    }
  };
  const rays = new Rays(g.ctx.scene), ra = V(0, 0, 0), rb = V(0, 0, 0);
  /** free floor in front of her, at worst the one she stands on */
  const floorAhead = (r: number): Spot => {
    const f = g.player.feet, sx = Math.sin(g.player.yaw), sz = Math.cos(g.player.yaw);
    for (const d of [r + 0.35, r * 0.7 + 0.2, 0.4]) {
      const x = f.x + sx * d, z = f.z + sz * d, e = d + r * 0.8;
      ra.set(f.x, f.y + 0.4, f.z); rb.set(f.x + sx * e, f.y + 0.4, f.z + sz * e);
      if (rays.cast(ra, rb) || !inRoom(x, f.y, z)) continue;
      ra.set(x, f.y + 0.4, z); rb.set(x, f.y - 0.4, z);
      const hit = rays.cast(ra, rb);
      if (hit && hit.normal.y > 0.6) return [x, hit.point.y, z];
    }
    return [f.x, f.y, f.z];
  };
  const spots = LOST.map(([x, y, z]) => V(x, y + 0.2, z)), loads: Load[] = WHEELS.map((r, i) => ({
    heavy: r > HEAVY, radius: tip(r), label: 'Odłóż koło',
    drop: () => { if (train.carried !== i) return; train.drop(floorAhead(r)); settle(); g.audio.play('land', spots[i], r > HEAVY ? 0.9 : 0.5); g.saveNow(); },
  }));
  const settle = (now = false): void => {
    loose.forEach((c, i) => {
      const s = train.slots.indexOf(i), o = goal[i], held = i === train.carried, heavy = loads[i].heavy;
      let node = home[i];
      if (s >= 0) { const a = AXLES[s + 1]; o.p.set(a.x, a.y, E.z1 - 0.5); Quaternion.RotationYawPitchRollToRef(0, -Math.PI / 2, 0, o.q); }
      else if (held) { node = g.mount(heavy) ?? home[i]; o.p.setAll(0); o.q.set(0, 0, 0, 1); }
      else {
        const r = train.rest[i];
        if (r && !inRoom(r[0], r[1], r[2])) train.rest[i] = null;
        const [x, y, z] = train.rest[i] ?? LOST[i];
        o.p.set(x, y + (train.rest[i] ? 0.11 : 0), z); o.q.set(0, 0, 0, 1);
        spots[i].set(x, o.p.y + 0.2, z);
        if (train.rest[i]) { // flat on whatever it lies on, also on the stairs
          ra.set(x, y + 0.3, z); rb.set(x, y - 0.4, z);
          const n = rays.cast(ra, rb)?.normal;
          if (n && n.y > 0.6) Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, n, o.q);
        }
      }
      if (c.holder.parent !== node || !o.p.equals(c.holder.position)) hang(i, node, now);
    });
    g.player.load = loads[train.carried] ?? null;
  };
  settle(true);
  w.onUpdate(3, mesh);

  spots.forEach((spot, i) => {
    k.use({ at: spot, radius: 1.9, label: `Weź koło ${NAMES[i]}`, key: 'interact', reach: 0.7, enabled: () => !train.solved && !train.slots.includes(i) && train.carried < 0, act: () => {
      if (!train.pick(i)) return;
      settle();
      g.audio.play('button', spot);
      g.bus.emit('toast', { text: `Koło ${NAMES[i]}. ${loads[i].heavy ? 'Niesiesz je w rękach' : 'Wieszasz je na plecach'}`, seconds: 2.4 });
    } });
  });
  ANSWER.forEach((_, s) => {
    const a = AXLES[s + 1], spot = V(a.x, a.y, E.z1 - 0.4);
    k.use({ at: spot, radius: 1.7, label: 'Załóż koło na oś', key: 'interact', reach: 1, enabled: () => train.carried >= 0 && train.slots[s] < 0, act: () => {
      const r = train.place(s);
      if (r === 'big') { g.audio.play('dryRicochet', spot); g.bus.emit('toast', { text: 'Zęby zachodzą na sąsiednie koło. Tu trzeba mniejszego', seconds: 2.8 }); return; }
      settle();
      g.audio.play('lever', spot);
      if (train.solved) {
        g.bus.emit('solved', { puzzle: 'engine' });
        g.audio.play('stoneSlide', spot);
        done();
      } else if (train.speed(s + 1) === 0) g.bus.emit('toast', { text: 'Koło stoi. Spójrz na ślady wytarte w blasze wokół osi', seconds: 3 });
      g.saveNow();
    } });
    k.use({ at: spot, radius: 1.5, label: 'Zdejmij koło', key: 'interact', reach: 1, enabled: () => train.carried < 0 && train.slots[s] >= 0 && !train.solved, act: () => { train.take(s); settle(); g.audio.play('button', spot); g.saveNow(); } });
  });
  let hum: { stop(): void } | null = null;
  w.onActive(3, (on) => { if (on && !hum) hum = g.audio.loop('gears', V(47, -1, 196), 0.4, 4); if (!on) { hum?.stop(); hum = null; } });
  w.persist('engine', train, () => settle(true));
  k.checkpoint('hall-engine', 36.2, F, 190, Math.PI / 2, 2.6, [0, 2.4]);
  return { train, settle };
}
