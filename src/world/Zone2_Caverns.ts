import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import type { GodRay } from '../core/contracts';
import { noise3 } from '../assets/Geometry';
import { SUN_DIR } from '../core/Environment';
import { WestProps } from '../assets/props/west';
import { BrazierPuzzle, EchoPuzzle, LeverPuzzle } from '../gameplay/PuzzleSystem';
import { createGodRay } from '../shaders/GodRaysShader';
import { createWaterfall } from '../shaders/WaterfallShader';
import { Tween } from './anim';
import { LevelKit } from './LevelKit';
import type { Game } from './World';
import { passage12, passage23 } from './Passages';
import type { Build } from './Stages';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const F = -6; // main floor
const BED = -14;
const CYAN = new Color3(0.2, 0.85, 1);

const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** silt and scree on the rock shelves: rises towards the cave walls, thin where the way leads */
export const ground2 = (x: number, z: number): number => {
  const n = noise3(x * 0.2, 3, z * 0.2) * 0.55 + noise3(x * 0.6, 4, z * 0.6) * 0.18, wall = 2.6 * sm(20, 28.5, Math.abs(x)), path = sm(1.5, 6, Math.abs(x));
  if (z < 70) return F - 0.12 + n * 0.55 * path + wall * sm(65.4, 60, z) + 0.9 * sm(56, 51.5, z) * sm(5, 9, Math.abs(x)) - 1.2 * sm(64.4, 66, z);
  if (z < 100) return F - 0.05 + n * 0.9 * path * sm(93.6, 91, z) * sm(81.8, 84, z) - 0.8 * sm(10.6, 12, x) - 0.6 * sm(-14, -17, x);
  return -40;
};

export function* buildZone2(g: Game): Build {
  const k = new LevelKit(g, 2), P = g.props, W = new WestProps(g.ctx.scene, g.mats), w = g.world;
  const rock = (x: number, top: number, z: number, a: number, b: number) => k.slab(x, top, z, a, top - BED, b, { mat: 'caveRock', bevel: 0.16 });
  const pillar = (x: number, top: number, z: number, s = 2) => {
    k.slab(x, top, z, s, 1.2, s, { mat: 'wetStone', bevel: 0.08, moss: 0.3 });
    k.put(P.column({ height: top - 1.2 - BED, radius: s * 0.4, mat: 'wetStone', broken: true, seed: k.nextSeed() }), x, BED, z);
    k.box(x, (top - 1.2 + BED) / 2, z, s * 0.8, top - 1.2 - BED, s * 0.8, { noGrab: true });
  };

  // ───── way down ─────
  passage12(k);
  // rock over the mouth: the cave shell ends lower than the ceiling of the tunnel
  k.put(P.block(10.4, 9.6, 1.8, { mat: 'caveRock', seed: 78, bevel: 0.2, wear: 1.5 }), 0, 7.2, 52.6);
  for (const [x, y, w, h, i] of [[-2.9, 5.4, 6.4, 7, 77], [2.6, 6.6, 7, 8.6, 79], [0.2, 9.4, 8, 5, 80]] as const) k.put(P.rock({ w, h, d: 3, mat: 'caveRock', seed: i }), x, y, 51.9);
  k.wall(0, 7.4, 52.2, 10, 10, 2.6);

  yield 0.05;
  // ───── shells and outer colliders ─────
  k.put(P.caveShell({ width: 57, depth: 50, height: 23, seed: 21, clear: 12, holes: [{ x: 7, z: -3, r: 2.6 }, { x: -15, z: 11, r: 2.2 }, { x: 17, z: 13, r: 2.1 }], doors: [{ side: 's', at: 0, width: 7, height: 8, base: 8 }, { side: 'n', at: 0, width: 9, height: 9, base: 7 }] }), 0, BED, 77);
  k.put(P.caveShell({ width: 57, depth: 44, height: 23, seed: 34, clear: 12, holes: [{ x: 14, z: -9, r: 2.6 }, { x: -2, z: 4, r: 2.4 }], doors: [{ side: 's', at: 0, width: 9, height: 9, base: 7 }, { side: 'n', at: 0, width: 6, height: 7, base: 13.9 }, { side: 'w', at: 0, width: 4.4, height: 5, base: 11.6 }] }), 0, BED, 129);
  for (const s of [-1, 1]) {
    if (s > 0) k.wall(29, 0, 101, 2, 34, 104); else { k.wall(-29, 0, 87.8, 2, 34, 77.6); k.wall(-29, 0, 142.2, 2, 34, 21.6); k.wall(-29, 10, 129, 2, 14, 5); }
    k.wall(s * 17, 0, 51.4, 26, 34, 1.4);
    k.wall(s * 16.7, 0, 104.4, 24.4, 34, 6) /* both shells bulge into this gap */;
    k.wall(s * 16.5, 0, 151, 27, 34, 1.6);
  }
  k.wall(0, 8.4, 101, 60, 1.5, 104);
  k.wall(0, 5.4, 104.4, 9, 6, 6);

  yield 0.09;
  // ───── hall A and the first brazier ─────
  rock(0, F, 58.7, 56, 14.6);
  const braziers = new BrazierPuzzle(3);
  const spots = [V(9, F, 61), V(-22, -2.4, 87), V(24, F, 87)];
  const fires = spots.map((p) => k.brazier(p.x, p.y, p.z, 0.5, false));
  k.put(P.statue({ height: 6, mat: 'wetStone', seed: 12 }), 15, F, 62.5);
  k.box(15, F + 2.6, 62.5, 2.4, 5.2, 2.2, { noGrab: true });
  k.brazier(-3.2, F, 56.6, 0.34, true);

  // ───── river crossing ─────
  const river = k.water({ center: V(0, -9.4, 101), width: 58, depth: 101, shape: 'rect', shallow: new Color3(0.05, 0.2, 0.22), deep: new Color3(0.004, 0.03, 0.045), flow: { x: -1.3, z: 0 }, waveHeight: 0.09, bedDepth: 4.5, shoreFoam: false, emissive: 0.05,
    foamSpots: [{ x: -1, z: 69.4, r: 2 }, { x: 2, z: 73.4, r: 2 }, { x: -1.4, z: 77.4, r: 2 }, { x: -26, z: 73, r: 5 }] }, BED, true);
  void river;
  k.slab(0, BED, 101, 60, 1, 104, { mat: 'caveRock', shadow: false, meta: { noGrab: true } });
  pillar(-1, F, 69.4);
  pillar(2, -5.5, 73.4);
  pillar(-1.4, -5.2, 77.4);
  const falls = createWaterfall(g.ctx, { top: V(-27.4, 5, 73), out: V(1, 0, 0), width: 5, height: 14.4, bulge: 0.8 });
  falls.root.parent = k.root;
  w.onUpdate(2, (dt) => falls.update(dt));
  w.onActive(2, (on) => falls.setActive(on));
  w.onQuality((q) => falls.setQuality(q));
  let loops: { stop(): void }[] = [];
  w.onActive(2, (on) => {
    if (on && !loops.length) loops = [g.audio.loop('waterfall', V(-24, -7, 73), 0.7, 5), g.audio.loop('river', V(0, -9, 72), 0.8, 6), g.audio.loop('river', V(8, -9, 118), 0.8, 6)];
    if (!on) { loops.forEach((l) => l.stop()); loops = []; }
  });

  yield 0.16;
  // ───── landing C: west shelf, east island ─────
  rock(-8, F, 87.7, 40, 12.6);
  k.slab(-16.2, -4.9, 86, 3, 2, 4, { mat: 'caveRock', look: 'rock' });
  k.slab(-23, -2.4, 87.4, 10, 5, 8, { mat: 'caveRock', bevel: 0.2 });
  k.slab(-25.8, 0.4, 92, 4.4, 4, 3.4, { mat: 'caveRock', bevel: 0.2 });
  k.secret(1, -26, 0.4, 92.6, false);
  rock(24, F, 87.4, 8, 10);
  const plankA = P.plankBridge({ width: 2, length: 8.2 });
  k.put(plankA, 11.95, F, 87, Math.PI / 2, { live: true });
  const crystalA = P.crystalTarget({ color: CYAN, size: 0.7 });
  k.put(crystalA, 11.6, 3.6, 87, 0, { live: true });
  k.put(P.chain({ length: 4 }), 11.6, 7.9, 87);

  yield 0.19;
  // ───── drawbridge ─────
  const bridge = P.drawbridge({ width: 4, length: 12.4 });
  k.put(bridge, 0, F, 93.9, 0, { live: true });
  let bridgeUp = k.box(0, 0, 94, 4, 12, 0.5, { noGrab: true });
  const lower = new Tween(w, 2, 3.4, (t) => bridge.setT(t * t));
  for (const s of [-1, 1]) { k.column(s * 3.2, F, 92.6, 5.6, 0.5, 'wetStone'); }
  // the deck exists from the start, unreachable while the bridge is upright
  const layBridge = () => { bridgeUp.dispose(); k.box(0, F - 0.2, 100, 4, 0.4, 12.4, { surface: 'wood', noGrab: true }); };
  let laid = false;

  fires.forEach((f, i) => {
    const at = spots[i].add(V(0, 1.1, 0));
    k.use({
      at, radius: 2.1, label: 'Zapal koksownik', key: 'interact', reach: 0.8, enabled: () => !braziers.pulled[i],
      act: () => {
        if (!braziers.light(i, g.torchLit())) { g.bus.emit('toast', { text: 'Potrzebny ogień: zapal pochodnię [F] / [Y]' }); return; }
        f.setLit(true);
        g.audio.play('brazier', at);
        g.saveNow();
        if (!braziers.solved) { g.bus.emit('toast', { text: `Koksowniki: ${braziers.count}/3` }); return; }
        g.bus.emit('solved', { puzzle: 'braziers' });
        g.cutscene([{ eye: V(7, -1.5, 84), look: V(0, -2, 97), seconds: 4.6, drift: V(-2, -1, 1) }], () => g.saveNow());
        g.audio.play('gateOpen', V(0, F, 94));
        lower.to(1, () => { if (!laid) { laid = true; layBridge(); } g.audio.play('chainDrop', V(0, F, 104)); g.fx.dust(V(0, F, 106), 2.5); });
      },
    });
  });
  w.persist('braziers', braziers, () => {
    fires.forEach((f, i) => f.setLit(braziers.pulled[i]));
    lower.snap(+braziers.solved);
    if (braziers.solved && !laid) { laid = true; layBridge(); }
    if (!braziers.solved && laid) { laid = false; bridgeUp = k.box(0, 0, 94, 4, 12, 0.5, { noGrab: true }); }
  });

  yield 0.28;
  // ───── second cavern ─────
  rock(-9, F, 109.4, 38, 6);
  // low arch to the hidden niche: 1.35 m high, 2 m wide
  k.slab(-20.2, 3, 107.2, 3.4, 9, 1.8, { mat: 'caveRock', bevel: 0.2, meta: { noGrab: true } });
  k.slab(-20.2, 3, 111.4, 3.4, 9, 2.2, { mat: 'caveRock', bevel: 0.2, meta: { noGrab: true } });
  k.slab(-20.2, 3, 109.2, 3.6, 9 - 1.35, 2.6, { mat: 'caveRock', bevel: 0.25, meta: { noGrab: true } });
  k.slab(-25, 3, 112.9, 7, 9, 1.4, { mat: 'caveRock', meta: { noGrab: true } });
  k.secret(2, -25.4, F, 109.4);

  pillar(6, -5.7, 115.4, 2.2);
  pillar(11, -5.2, 117.6, 2.2);
  pillar(16, -4.8, 119.8, 2.2);
  pillar(20.6, -4.4, 122.6, 2.4);
  // rock face with a cornice, then a niche to stand in
  k.slab(20.9, 2, 128.2, 10.8, 16, 4.4, { mat: 'caveRock', bevel: 0.25, meta: { noGrab: true } });
  k.slab(14, -2.4, 128.2, 3, 11.6, 4.4, { mat: 'caveRock', bevel: 0.12 });
  k.slab(18.6, -2.4, 125.84, 10.2, 0.4, 0.36, { mat: 'wetStone', bevel: 0.03 });
  const plankB = P.plankBridge({ width: 2, length: 8.2 });
  k.put(plankB, 12.7, -2.4, 128.4, -Math.PI / 2, { live: true });
  const crystalB = P.crystalTarget({ color: CYAN, size: 0.7 });
  k.put(crystalB, 3.6, 1.6, 131.5, 0, { live: true });
  k.put(P.chain({ length: 5 }), 3.6, 7, 131.5);
  rock(0, -2.4, 129.4, 9.6, 10);
  k.slab(0, 0, 142.4, 10, 14, 16.4, { mat: 'caveRock', bevel: 0.2 });
  for (const s of [-1, 1]) k.put(P.block(1.3, 8.6, 4.2, { mat: 'caveRock', seed: k.nextSeed() }), s * 3.85, 3.9, 154.9); // covers the joint with the next tunnel
  passage23(k);
  k.brazier(-3.6, 0, 148, 0.4, true);
  k.brazier(3.6, 0, 148, 0.4, true);

  // crystals hold the planks
  const planks = new LeverPuzzle(2);
  const drop = [plankA, plankB].map((p) => new Tween(w, 2, 0.9, (t) => p.setT(t * t)));
  const decks = [() => k.box(15.95, F - 0.1, 87, 8.4, 0.2, 2, { surface: 'wood', noGrab: true }), () => k.box(8.7, -2.5, 128.4, 8.4, 0.2, 2, { surface: 'wood', noGrab: true })];
  const deck = [false, false];
  const crystals = [crystalA, crystalB], cAt = [V(11.6, 3.6, 87), V(3.6, 1.6, 131.5)];
  const lights = cAt.map((p) => g.pool.add({ position: p, color: CYAN, intensity: 22, range: 9, flicker: 0.1, enabled: true }));
  const targets = crystals.map((c, i) => {
    const t = {
      zone: 2 as const, at: cAt[i], radius: 0.6, alive: true,
      hit: () => {
        if (!planks.pull(i)) return;
        t.alive = false;
        lights[i].enabled = false;
        c.setBroken(true);
        g.fx.shatter(cAt[i], CYAN);
        g.audio.play('crystalBreak', cAt[i]);
        drop[i].to(1, () => { if (!deck[i]) { deck[i] = true; decks[i](); } g.audio.play('chainDrop', cAt[i]); g.fx.dust(V(i ? 5 : 20, i ? -2.4 : F, i ? 128.4 : 87), 1.5); });
        g.saveNow();
      },
    };
    w.targets.push(t);
    return t;
  });
  w.persist('planks', planks, () => planks.pulled.forEach((p, i) => {
    targets[i].alive = lights[i].enabled = !p;
    crystals[i].setBroken(p);
    drop[i].snap(+p);
    if (p && !deck[i]) { deck[i] = true; decks[i](); }
  }));

  yield 0.43;
  // ───── over giving tiles to the ringing cave in the west ─────
  const E = V(-50, F, 129), rockWall = { noGrab: true };
  for (const x of [-7.4, -11, -14.6, -18.2]) k.collapse(x, -2.4, 129, 2.5);
  for (const x of [-9.2, -16.4]) k.put(P.column({ height: 9.4, radius: 0.6, mat: 'wetStone', broken: true, seed: k.nextSeed() }), x, BED, 131.6);
  k.slab(-25, -2.4, 129, 9, 11.6, 6, { mat: 'caveRock', bevel: 0.25 });
  k.slab(-35.6, -2.4, 129, 12.6, 5.6, 6.4, { mat: 'caveRock', bevel: 0.2 });
  k.put(P.tunnel({ width: 5, height: 5.6, length: 5, mat: 'caveRock', seed: 8 }), -32.4, -2.6, 129, Math.PI / 2);
  for (const s of [-1, 1]) {
    k.wall(-31.6, 0, 129 + s * 3.2, 7.4, 16, 1.6);
    k.wall(E.x, 0, E.z + s * 15.6, 33, 18, 1.6);
    k.wall(-34.4, 0, 129 + s * 9.2, 1.6, 18, 13.6);
  }
  k.wall(-31.6, 3.9, 129, 8, 2, 7); k.wall(-65.6, 0, E.z, 1.6, 18, 31); k.wall(E.x, 9.5, E.z, 33, 2, 32);
  const c = k.cell((p) => p.z > 104 || p.x < -28);
  c.put(P.caveShell({ width: 30, depth: 30, height: 17, seed: 45, clear: 11, holes: [{ x: 2, z: 0, r: 2.2 }], doors: [{ side: 'e', at: 0, width: 4.4, height: 5, base: 5.6 }] }), E.x, F - 2, E.z);
  // floor with a glowing pool along the far wall
  const PX = -58.6, basin = { z0: 122.4, z1: 140.6 };
  for (const [x0, x1, z0, z1] of [[PX, -33.6, 112.6, 145.4], [-66.4, PX, 112.6, basin.z0], [-66.4, PX, basin.z1, 145.4]] as const) c.slab((x0 + x1) / 2, F, (z0 + z1) / 2, x1 - x0, 2, z1 - z0, { mat: 'caveRock', bevel: 0.12 });
  c.slab(-62.4, F - 1, 131.5, 8.4, 1, 19, { mat: 'caveRock', shadow: false });
  c.water({ center: V(-62.4, F - 0.24, 131.5), width: 7.6, depth: 18.4, shape: 'rect', shallow: new Color3(0.04, 0.26, 0.26), deep: new Color3(0.006, 0.08, 0.12), bedDepth: 1.4, waveHeight: 0.02, shoreFoam: false, emissive: 0.07, flow: { x: 0.04, z: 0.05 } }, F - 1);
  c.slab(-37, -4.3, 124.3, 3, 1.9, 3, { mat: 'caveRock', look: 'rock' }); // step back up to the way in

  // four crystals repeat what the stone sings
  const TONES = [new Color3(1, 0.5, 0.1), new Color3(0.25, 1, 0.3), new Color3(0.15, 0.7, 1), new Color3(0.8, 0.3, 1)], PITCH = [0.75, 0.94, 1.12, 1.5];
  const echo = new EchoPuzzle(4), stoneAt = V(-49, F, 138);
  const singer = W.listeningStone();
  c.put(singer, stoneAt.x, F, stoneAt.z, 0, { live: true });
  c.cyl(stoneAt.x, F, stoneAt.z, 0.8, 0.95, rockWall);
  const singerLight = g.pool.add({ position: V(stoneAt.x, F + 1.8, stoneAt.z), color: new Color3(1, 0.86, 0.6), intensity: 10, range: 6, flicker: 0, enabled: true });
  const ringers = ([[-39.4, 118.2, 1.25], [-46, 115.6, 1.5], [-53.8, 115.6, 1.35], [-60.6, 119, 1.55]] as const).map(([x, z, size], i) => {
    const bell = W.echoCrystal(TONES[i], size, 30 + i), at = V(x, F + bell.heart, z);
    c.put(bell, x, F, z, 0, { live: true });
    c.cyl(x, F, z, size * 0.5, size * 1.1, rockWall);
    const light = g.pool.add({ position: at.add(V(0, 0.4, 1.4)), color: TONES[i], intensity: 9, range: 9, flicker: 0, enabled: true });
    return { at, light, v: 0, show: -1, ring: bell.ring };
  });
  const sing = (i: number) => { ringers[i].v = 1; g.audio.play('beamHit', ringers[i].at, 1.6, PITCH[i]); };
  w.onUpdate(2, (dt) => {
    const n = echo.update(dt);
    if (n >= 0) sing(n);
    for (const r of ringers) {
      r.v = Math.max(0, r.v - dt * 1.7);
      const v = Math.max(r.v, echo.solved ? 0.3 : 0);
      if (v !== r.show) { r.show = v; r.ring(v); r.light.intensity = 9 + 75 * v; }
    }
    singerLight.intensity = echo.phase === 'answer' ? 26 : echo.phase === 'listen' ? 18 : 10;
  });
  singer.ring(0.3);
  // plates of crystal come up and make a stair to the gallery
  const steps = ([[-60.2, -4.75, 127.4], [-61.8, -3.5, 131], [-60.4, -2.25, 134.6], [-61.6, -1, 138.2]] as const).map(([x, y, z], i) => {
    const p = W.crystalStep(TONES[(i + 2) % 4], 1.35, 60 + i);
    c.put(p, x, y, z, i, { live: true });
    return { p, x, y, z, body: null as PhysicsBody | null };
  });
  const rise = new Tween(w, 2, 4, (t) => steps.forEach((s, i) => {
    const q = Math.max(0, Math.min(1, t * 2 - i * 0.33)), e = q * q * (3 - 2 * q);
    s.p.root.position.y = s.y - 5.5 * (1 - e); s.p.root.setEnabled(q > 0);
    if (t === 1 && !s.body) s.body = c.cyl(s.x, s.y - 0.5, s.z, 1.24, 0.5); else if (t === 0) { s.body?.dispose(); s.body = null; }
  }));
  for (const [i, r] of ringers.entries()) w.targets.push({
    zone: 2, at: r.at, radius: 0.95, alive: true,
    hit: () => {
      const a = echo.answer(i);
      if (a === null) { ringers[i].v = 0.6; g.audio.play('beamHit', r.at, 1.2, PITCH[i]); if (echo.phase === 'idle') g.bus.emit('toast', { text: 'Kryształ dźwięczy. Najpierw posłuchaj kamienia pośrodku' }); return; }
      sing(i);
      if (a === 'wrong') { g.audio.play('dryRicochet', r.at); g.bus.emit('toast', { text: 'Fałszywy ton. Posłuchaj jeszcze raz' }); }
      if (a === 'round') { g.bus.emit('toast', { text: `Echo odpowiada: ${echo.round}/3` }); g.saveNow(); }
      if (a !== 'done') return;
      g.bus.emit('solved', { puzzle: 'echo' });
      g.audio.play('solve', stoneAt);
      rise.to(1);
      g.cutscene([{ eye: V(-50, -1.6, 126), look: V(-61, -2.6, 134), seconds: 4.4, drift: V(-1.4, 0.8, 1) }], () => { g.bus.emit('toast', { text: 'Kryształy tworzą schody na galerię' }); g.saveNow(); });
    },
  });
  c.use({
    at: V(stoneAt.x, F + 1, stoneAt.z), radius: 2, label: 'Posłuchaj kamienia', key: 'interact', enabled: () => !echo.solved && echo.phase !== 'listen',
    act: () => { if (echo.listen()) g.bus.emit('toast', { text: 'Zapamiętaj, w jakiej kolejności dzwonią kryształy, i odpowiedz im strzałami', seconds: 5 }); },
  });
  w.persist('echo', echo, () => rise.snap(+echo.solved));

  // gallery with the winch of the grate in the way out
  const GY = 0.5, WINCH = V(-46.4, GY, 142.6);
  c.slab(-53.6, GY, 143, 19.6, 1.6, 4.6, { mat: 'caveRock', bevel: 0.2 });
  for (const x of [-60, -53, -46]) c.put(P.column({ height: 6, radius: 0.55, mat: 'wetStone', seed: c.nextSeed() }), x, F - 0.2, 141.7), c.cyl(x, F, 141.7, 0.55, 5, rockWall);
  c.slab(-41, -2.3, 140.4, 4.4, 3.9, 5.4, { mat: 'caveRock', look: 'rock' }); // way down again
  const winch = new LeverPuzzle(1), crank = W.sluiceWheel(), EXIT = 150.2;
  c.put(crank, WINCH.x, WINCH.y, WINCH.z + 0.9, 0, { live: true });
  c.box(WINCH.x, GY + 0.75, WINCH.z + 1.1, 0.9, 1.5, 0.7, rockWall);
  const grate = P.bars({ width: 7, height: 6.8 });
  k.put(grate, 0, 0, EXIT, 0, { live: true });
  let grateBody: PhysicsBody | null = null;
  const grateShut = (on: boolean) => { grateBody?.dispose(); grateBody = on ? c.box(0, 3.4, EXIT, 9, 6.8, 0.3, rockWall) : null; };
  grateShut(true);
  const spin = new Tween(w, 2, 2.4, (t) => crank.setT(t)), lift = new Tween(w, 2, 3.4, (t) => grate.setOpen(t));
  c.use({
    at: V(WINCH.x, GY + 1, WINCH.z + 0.9), radius: 2, label: 'Zakręć kołowrotem', key: 'interact', reach: 1.2, enabled: () => !winch.solved,
    act: () => {
      if (!winch.pull(0)) return;
      spin.to(1); lift.to(1, () => grateShut(false));
      g.audio.play('lever', WINCH); g.audio.play('gateOpen', V(0, 0, EXIT));
      g.bus.emit('solved', { puzzle: 'winch' });
      g.cutscene([{ eye: V(2.6, 1.6, 141), look: V(0, 2.4, EXIT), seconds: 4, drift: V(-1, 0.3, 1.4) }], () => { g.bus.emit('toast', { text: 'Krata na końcu groty jest otwarta' }); g.saveNow(); });
    },
  });
  c.use({ at: V(0, 1.2, EXIT - 0.4), radius: 2.6, label: 'Zbadaj kratę', key: 'interact', enabled: () => !winch.solved, act: () => g.bus.emit('toast', { text: 'Łańcuch kraty biegnie w skałę na zachód, za kruszące się płyty nad rzeką', seconds: 5 }) });
  w.persist('winch', winch, () => { spin.snap(+winch.solved); lift.snap(+winch.solved); grateShut(!winch.solved); });
  for (const x of [-20, -10]) k.put(P.chain({ length: 4 }), x, 6.6, 131.8);

  yield 0.71;
  // ───── dressing of the ringing cave ─────
  for (const [x, z, h, r] of [[-37.4, 114.6, 3, 0.8], [-64, 116.4, 4.4, 1], [-50, 114.2, 2.4, 0.7], [-55.4, 141.6, 1.8, 0.5], [-37, 135.4, 3.2, 0.9], [-42.6, 143.6, 3.6, 0.9]] as const) {
    const m = P.stalactite({ length: h, radius: r, seed: c.nextSeed() });
    c.put(m, x, F - 0.25, z); m.rotation.x = Math.PI;
    c.cyl(x, F, z, r * 0.6, h * 0.7, rockWall);
  }
  for (const [x, z, l, r] of [[-41, 120, 3.6, 0.7], [-56, 124, 4.6, 0.9], [-60, 137, 3.4, 0.7], [-44, 135, 4, 0.8], [-52, 118, 3, 0.6], [-38, 129, 2, 0.5]] as const) c.put(P.stalactite({ length: l, radius: r, seed: c.nextSeed() }), x, 6.6, z);
  for (const [x, y, z, s, i] of [[-64.4, F - 0.9, 126, 1.3, 2], [-65, F - 0.9, 136, 1.7, 3], [-36.8, F, 118.6, 1, 0], [-57.6, F, 143, 1, 1], [-40.4, F, 143.8, 0.9, 2]] as const) c.put(P.crystalCluster({ size: s, color: TONES[i], seed: c.nextSeed() }), x, y, z, x);
  g.pool.add({ position: V(-62.6, F + 1.2, 131.5), color: new Color3(0.2, 0.9, 0.85), intensity: 26, range: 13, flicker: 0.03, enabled: true });
  c.put(P.vines({ width: 3, length: 7, count: 14, seed: c.nextSeed() }), -47.4, 7.4, 129.4);
  c.put(P.foliage({ width: 9, depth: 8, count: 60, seed: c.nextSeed(), kind: 'fern', ground: (x, z) => (Math.hypot(x, z) < 4 && Math.abs(Math.hypot(x, z) - 1) > 0.5 ? 0 : NaN) }), -47.6, F, 129);
  c.put(P.rubble({ width: 16, depth: 8, count: 60, seed: c.nextSeed(), mat: 'caveRock' }), -47, F, 119.6);
  c.put(P.rubble({ width: 10, depth: 6, count: 40, seed: c.nextSeed(), mat: 'caveRock' }), -42, F, 136);
  const echoRay = createGodRay(g.ctx, { from: V(-48, 8.6, 129), dir: SUN_DIR[2], length: 17, radiusTop: 1.7, radiusBottom: 2.7, color: new Color3(0.62, 0.8, 1), intensity: 0.75 });
  echoRay.root.parent = c.root;
  w.onUpdate(2, (dt) => echoRay.update(dt));
  w.onQuality((q) => echoRay.setQuality(q));
  yield* c.finalize();

  yield 0.76;
  // ───── light shafts under the roof openings ─────
  const dir = SUN_DIR[2];
  const rays: GodRay[] = ([[7, 74, 2.4], [-15, 88, 2], [17, 90, 1.9], [14, 120, 2.4], [-2, 133, 2.2]] as const).map(([x, z, r]) =>
    createGodRay(g.ctx, { from: V(x, 9.2, z), dir, length: 18, radiusTop: r * 0.8, radiusBottom: r * 1.35, color: new Color3(0.62, 0.8, 1), intensity: 0.75 }));
  for (const r of rays) {
    r.root.parent = k.root;
    w.onUpdate(2, (dt) => r.update(dt));
    w.onQuality((q) => r.setQuality(q));
  }

  yield 0.79;
  // ───── dressing ─────
  const silt = (x: number, z: number): [number, number, number] => { const l = 1.5 + 0.8 * noise3(x * 0.3, 1, z * 0.3); return [l * 1.12, l, l * 0.86]; };
  k.terrain({ mat: 'caveRock', x0: -28, x1: 28, z0: 51.5, z1: 66, step: 0.95, cut: F - 0.02, tint: silt, height: ground2 });
  k.terrain({ mat: 'caveRock', x0: -18, x1: 11.6, z0: 81.6, z1: 93.8, step: 0.95, cut: F - 0.02, tint: silt, height: ground2 });
  // stalagmites stand where nothing leads
  for (const [x, y, z, h, r] of [[-12, F, 55, 3.4, 0.8], [-13.4, F, 56.4, 1.9, 0.55], [-25, F, 59, 5.2, 1.1], [19, F, 55, 3, 0.8], [25, F, 62, 4.6, 1], [11, F, 53.6, 2.2, 0.6], [-10, F, 84, 2.4, 0.6], [-11.4, F, 91.6, 3.6, 0.8], [5.4, F, 83.4, 1.6, 0.5], [7.4, F, 90.6, 2.8, 0.7], [-12, BED, 73.4, 8, 1.6], [13, BED, 71, 7.4, 1.5], [24, BED, 76, 9.6, 1.9], [-21, BED, 77.6, 7.2, 1.4], [-3, BED, 118.4, 7.6, 1.4], [-14, BED, 122, 9.8, 1.9], [-23, BED, 137.6, 11.6, 2.2], [25, BED, 113, 9.4, 1.6], [-9.4, BED, 135, 8.6, 1.6], [12, BED, 137, 12, 2]] as const) {
    const m = P.stalactite({ length: h, radius: r, seed: k.nextSeed() });
    k.put(m, x, y - 0.25, z);
    m.rotation.x = Math.PI;
    if (y === F) k.cyl(x, y, z, r * 0.6, h * 0.7, { noGrab: true });
  }
  // glowing crystal nests: cold light against the torch
  const TEAL = new Color3(0.1, 0.75, 0.62), VIOLET = new Color3(0.42, 0.26, 1);
  for (const [x, y, z, s, c] of [[-20.6, F + 0.4, 61.6, 1.2, 0], [21.4, F + 0.5, 57.6, 1.1, 1], [-15.6, F, 92.6, 1.1, 1], [10.2, F, 92.8, 0.9, 0], [27, -8.6, 80, 1.7, 0], [-26.6, -8, 100.6, 1.6, 1], [-18, -8.8, 116.6, 1.5, 0], [26.4, -8.4, 121, 1.6, 1], [-25.6, -8, 138, 1.9, 0], [6.4, -0.1, 147.6, 0.9, 0]] as const) {
    const n = P.crystalCluster({ size: s, color: c ? VIOLET : TEAL, seed: k.nextSeed() });
    k.put(n, x, y, z, x);
    g.pool.add({ position: V(x, y + s * 0.8, z), color: c ? VIOLET : TEAL, intensity: 15 * s, range: 10, flicker: 0.02, enabled: true });
  }
  // roots and vines reach through the roof openings
  for (const [x, z, l] of [[5.4, 76, 9], [-16.4, 89.6, 8], [18.2, 91, 8], [12.6, 121, 7], [-3.4, 134, 6]] as const) k.put(P.vines({ width: 2.6, length: l, count: 13, seed: k.nextSeed() }), x, 8.8, z, x);
  k.bushes([[-15, F, 85, 1], [-13.4, F, 87, 0.8], [6.4, F, 61.4, 1.1], [-7, F, 54.4, 0.9]]);
  for (const [x, z, l, r] of [[-8, 60, 3.4, 0.7], [5, 66, 4, 0.8], [-12, 74, 5, 0.9], [18, 72, 4.4, 0.8], [-5, 90, 3, 0.6], [20, 96, 5, 0.9], [-16, 97, 4.6, 0.9], [-9, 121, 5, 1], [25, 116, 4, 0.7], [-13, 140, 4.4, 0.8]] as const)
    k.put(P.stalactite({ length: l, radius: r, seed: k.nextSeed() }), x, 8.4, z);
  for (const [x, z, l] of [[-4, 70, 7], [4.4, 79, 6], [-9, 96, 8], [9, 97, 7], [3, 116, 7], [22, 120, 6]] as const) k.put(P.chain({ length: l }), x, 8.6, z);
  for (const [x, y, z, s] of [[-19, F, 56, 4], [22, F, 58, 5], [-24, F, 63, 3.4], [6, F, 91.6, 2.2], [-12, F, 92.4, 2.4], [-13, F, 111.4, 1.6],
    [28.2, F + 0.8, 54, 4.4], [-28.4, F, 64, 3.6], [-28.6, F + 1, 57, 4.4], [-25.4, F + 1.4, 51.8, 4.2], [-19.6, F, 51.6, 3.4], [-28.8, -2.4, 86.4, 3.6], [-35, F, 138.6, 2.6], [-38.4, F, 144.4, 3], [-58.6, GY, 144.6, 2.4], [-43, -2.4, 144.4, 2.8], [-65.2, F - 1, 128, 2.4], [-65, F - 1, 139, 2.6]] as const) {
    k.put(P.rock({ w: s, h: s * 0.9, d: s * 0.9, mat: 'caveRock', seed: k.nextSeed() }), x, y + s * 0.3, z, x);
    k.box(x, y + s * 0.35, z, s * 0.7, s * 0.7, s * 0.65, { noGrab: true });
  }
  k.put(P.foliage({ width: 12, depth: 9, count: 60, seed: k.nextSeed(), kind: 'fern' }), 7, F, 60);
  // where daylight falls the silt turns green
  const lit = (x0: number, z0: number, r: number) => (x: number, z: number) => { const y = ground2(x + x0, z + z0) - F; return y > 0.02 && Math.hypot(x, z) < r ? y : NaN; };
  for (const [x, z, r] of [[-1, 57, 7], [14, 58, 6], [-14, 87.6, 6], [-3, 88, 5]] as const) k.put(P.foliage({ width: r * 2, depth: r * 2, count: 90, seed: k.nextSeed(), kind: 'mixed', ground: lit(x, z, r) }), x, F, z);
  k.put(P.foliage({ width: 9, depth: 6, count: 45, seed: k.nextSeed(), kind: 'fern' }), -14, F, 90);

  w.goal(2, () => {
    const p = g.player.feet;
    if (!braziers.solved) {
      const near = spots.filter((_, i) => !braziers.pulled[i]);
      if (near[0] === spots[2] && !planks.pulled[0]) return cAt[0];
      return near[0].add(V(0, 1, 0));
    }
    if (p.z < 107) return V(0, F + 1, 107);
    if (p.x < -34) return winch.solved ? (p.y > -0.5 ? V(-41, -1, 140.4) : V(-33, -1, 129)) : !echo.solved ? stoneAt.add(V(0, 1, 0)) : p.y > 0 ? WINCH : V(steps[0].x, -4, steps[0].z);
    if (p.x > 12 && p.z > 125 && !planks.pulled[1]) return cAt[1];
    if (p.z < 121) return V(20.6, -3, 122.6);
    return winch.solved ? V(0, 1, 150) : V(-34, -1, 129);
  });
  k.checkpoint('cave-in', 0, F, 57, 0, 3.4, [3.4, 0]);
  k.checkpoint('cave-landing', 0, F, 84, 0, 4, [3.6, 2]);
  k.checkpoint('cave-bridge', 0, F, 109, 0, 3.4, [-3, 1.4]);
  k.checkpoint('cave-ledge', 0, -2.4, 128.4, 0, 3, [-3.4, 0]);
  k.checkpoint('cave-echo', -37.6, -2.4, 129, -Math.PI / 2, 3, [0, 2.2]);
  k.checkpoint('cave-out', 0, 0, 143, 0, 4, [3.6, 0]);
  yield 0.93;
  // ───── wolves by the entrance, the bear on the shelf between the rivers ─────
  k.den({ key: 'wolves-2', kind: 'wolf', y: F, area: { x0: -20, x1: 20, z0: 53.5, z1: 63.6 }, wake: 19, spots: [{ x: -17, z: 60, yaw: 1.6 }, { x: -19, z: 56.5, yaw: 1.4 }] });
  k.den({ key: 'bear', kind: 'bear', y: F, area: { x0: -12.6, x1: 10, z0: 83.4, z1: 92.4 }, wake: 14, spots: [{ x: -9, z: 90.5, yaw: 2.4 }], name: 'Niedźwiedź jaskiniowy', hint: 'Niedźwiedź! Trzymaj dystans, uskakuj przed szarżą i strzelaj, gdy ryczy' });
  k.den({ key: 'pumas-2', kind: 'puma', y: F, area: { x0: -56.6, x1: -40.6, z0: 119.6, z1: 133.4 }, wake: 12, spots: [{ x: -54.6, z: 121.4, yaw: 1 }, { x: -54, z: 131.6, yaw: 1.6 }] });
  k.medkit('kit-2c', -51, GY, 142.6);
  k.medkit('kit-2', 13, Math.max(F, ground2(13, 61.5)), 61.5);
  k.medkit('kit-2b', 8.6, Math.max(F, ground2(8.6, 91)), 91);
  yield* k.finalize();
}
