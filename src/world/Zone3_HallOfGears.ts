import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { noise3 } from '../assets/Geometry';
import { SUN_DIR } from '../core/Environment';
import { LeverPuzzle, MirrorPuzzle, PlatePuzzle } from '../gameplay/PuzzleSystem';
import { buildEngineRoom } from './EngineRoom';
import { createGodRay } from '../shaders/GodRaysShader';
import { Tween } from './anim';
import { LevelKit } from './LevelKit';
import type { Game } from './World';
import { passage23, passage34 } from './Passages';
import type { Build } from './Stages';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const HALL = { x: 0, z: 190, r: 26 };
const BEAM_Y = 1.6;
const PLATE = V(-11, 0, 203);
const BLOCK = 1.6;

const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const BREACH = (267 * Math.PI) / 180;
/** the hillside that pours through the torn wall; flat (hidden) on the rest of the floor */
export const ground3 = (x: number, z: number): number => {
  const dx = x - HALL.x, dz = z - HALL.z, r = Math.hypot(dx, dz), a = Math.atan2(dx, dz) - (BREACH - Math.PI * 2), side = Math.abs(a) * Math.min(r, 34);
  const n = 0.5 * noise3(x * 0.3, 1, z * 0.3) + 0.22 * noise3(x * 0.9, 2, z * 0.9), spill = (5.6 * sm(16.5, 27, r) + 9 * sm(27, 48, r)) * sm(r < 27 ? 9.5 : 40, r < 27 ? 2 : 14, side);
  const moss = 0.42 * Math.max(0, noise3(x * 0.17, 5, z * 0.17) - 0.12) * sm(15, 23, r) * (r < 26 ? 1 : 0); // damp drifts along the wall
  return spill > 0.02 ? spill * (1 + n * 0.35) + n * 0.3 * Math.min(1, spill) - 0.05 + moss : moss - 0.05;
};

export const makeMirrorPuzzle = (): MirrorPuzzle => new MirrorPuzzle(
  { x: -21.5, z: 176 }, { x: 1, z: 0 },
  [{ pos: { x: 14, z: 176 }, step: 5 }, { pos: { x: 14, z: 204 }, step: 2 }, { pos: { x: 0, z: 204 }, step: 0 }],
  { x: 0, z: 190 }, HALL.r, { x: HALL.x, z: HALL.z },
);

export function* buildZone3(g: Game): Build {
  const hill = new LevelKit(g, 3), k = new LevelKit(g, 3), P = g.props, w = g.world;
  hill.root.parent = k.root;
  // ───── way in ─────
  passage23(k);

  yield 0.03;
  // ───── rotunda ─────
  k.put(P.rotunda({ radius: HALL.r, wallHeight: 13, domeHeight: 11, oculus: 4.2, seed: 9, breach: { angle: BREACH, half: 0.66, sill: 5 }, doors: [{ angle: Math.PI, width: 6, height: 7 }, { angle: 0, width: 6, height: 7 }, { angle: Math.PI / 2, width: 3.4, height: 4.4 }] }), HALL.x, 0, HALL.z);
  k.slab(0, 0, HALL.z, 53, 2, 53, { mat: 'templeFloor', bevel: 0.02 });
  for (let i = 0; i < 24; i++) {
    if (i === 0 || i === 12) continue;
    const a = (i / 24) * Math.PI * 2, r = HALL.r; // in front of the half columns: neither she nor the camera gets into them
    if (i === 6) { // door to the engine room
      for (const s of [-1, 1]) k.wall(HALL.x + r + 0.6, 9, HALL.z + s * 2.75, 3.2, 20, 2.1);
      k.wall(HALL.x + r + 0.6, 11.8, HALL.z, 3.2, 14.8, 7.4);
      continue;
    }
    k.box(Math.sin(a) * r, 9, HALL.z + Math.cos(a) * r, 7.4, 20, 2, { noGrab: true }, a);
  }
  k.wall(0, 22, HALL.z, 54, 2, 54);

  yield 0.08;
  // ───── altar ─────
  const altar = P.altarCrystal();
  k.put(altar, 0, 0, HALL.z, 0, { live: true });
  k.cyl(0, 0, HALL.z, 0.75, 1.1, { noGrab: true });
  w.onUpdate(3, (dt) => altar.update(dt));
  const glow = g.pool.add({ position: V(0, 2.2, HALL.z), color: new Color3(1, 0.75, 0.35), intensity: 0, range: 24, flicker: 0.1, enabled: true });
  const shaft = createGodRay(g.ctx, { from: V(0, 23.4, HALL.z), dir: SUN_DIR[3], length: 23.4, radiusTop: 4, radiusBottom: 4.8, color: new Color3(1, 0.86, 0.6), intensity: 0.8 });
  shaft.root.parent = k.root;
  w.onUpdate(3, (dt) => shaft.update(dt));
  w.onQuality((q) => shaft.setQuality(q));

  yield 0.11;
  // ───── light machine ─────
  const puzzle = makeMirrorPuzzle(), plate = new PlatePuzzle({ x: PLATE.x, z: PLATE.z }, 0.6), shutter = new LeverPuzzle(1);
  const lens = P.emitter();
  k.put(lens, puzzle.source.x, BEAM_Y, puzzle.source.z, Math.PI / 2, { live: true });
  k.column(puzzle.source.x - 1.1, 0, puzzle.source.z, 3, 0.55, 'templeStone', true);
  const beam = beamMeshes(g, k);
  const showBeam = () => {
    const r = puzzle.trace();
    beam.forEach((m, i) => {
      const a = r.points[i >> 1], b = r.points[(i >> 1) + 1];
      m.setEnabled(puzzle.on && !!b);
      if (!b) return;
      const dx = b.x - a.x, dz = b.z - a.z;
      m.position.set((a.x + b.x) / 2, BEAM_Y, (a.z + b.z) / 2);
      m.scaling.y = Math.hypot(dx, dz);
      m.rotation.set(Math.PI / 2, Math.atan2(dx, dz), 0);
    });
  };
  let hum: { stop(): void } | null = null;
  const hums = () => { if (puzzle.on && !hum && w.near(3)) hum = g.audio.loop('beamHum', V(0, BEAM_Y, HALL.z), 0.35, 6); };

  const heads = puzzle.mirrors.map((m, i) => {
    const p = P.mirror();
    k.put(p, m.pos.x, 0, m.pos.z, 0, { live: true });
    k.cyl(m.pos.x, 0, m.pos.z, 0.42, 1.2, { noGrab: true });
    let angle = (puzzle.steps[i] * Math.PI) / 4;
    p.head.rotation.y = angle;
    w.onUpdate(3, (dt) => {
      const goal = (puzzle.steps[i] * Math.PI) / 4, d = Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle));
      if (Math.abs(d) < 1e-4) return;
      angle += Math.sign(d) * Math.min(Math.abs(d), dt * 1.6);
      p.head.rotation.y = angle;
    });
    k.use({
      at: V(m.pos.x, 1.3, m.pos.z), radius: 1.9, label: 'Obróć lustro', key: 'interact', reach: 0.55, enabled: () => !opened && (i < 2 || plate.pressed),
      act: () => {
        puzzle.rotate(i);
        g.audio.play('mirrorTurn', V(m.pos.x, 1.3, m.pos.z));
        showBeam();
        const r = puzzle.trace();
        if (puzzle.on && r.hits.length > 1) g.audio.play('beamHit', V(m.pos.x, 1.3, m.pos.z), 0.6);
        if (puzzle.solved) solve();
        else g.saveNow();
      },
    });
    return { snap: () => { angle = (puzzle.steps[i] * Math.PI) / 4; p.head.rotation.y = angle; } };
  });
  const cage = P.cage({ radius: 1.9, height: 3 });
  k.put(cage, 0, 0, 204, 0, { live: true });
  let cageBody = k.cyl(0, 0, 204, 1.95, 3.4, { noGrab: true });
  const cageOpen = new Tween(w, 3, 1.8, (t) => cage.setOpen(t));

  yield 0.27;
  // ───── push block and floor plate ─────
  const plateProp = P.plate({ size: 1.9 });
  k.put(plateProp, PLATE.x, 0, PLATE.z, 0, { live: true });
  const press = new Tween(w, 3, 0.4, (t) => plateProp.setT(t));
  const blockStart = V(-6, BLOCK / 2 + 0.01, 195);
  const block = P.pushBlock({ size: BLOCK });
  k.put(block, blockStart.x, blockStart.y, blockStart.z, 0, { live: true });
  const body = k.moving('box', blockStart, V(BLOCK, BLOCK, BLOCK), PhysicsMotionType.STATIC, { surface: 'stone' });
  body.setMassProperties({ mass: 400, inertia: Vector3.ZeroReadOnly }); // zero inertia = never tips over
  const at = body.transformNode.position;
  const placeBlock = (p: Vector3) => {
    at.copyFrom(p);
    body.disablePreStep = false;
    let n = 0; // one physics step with pre-step on teleports the body
    const o = g.ctx.scene.onBeforePhysicsObservable.add(() => { if (n++ > 0) { body.disablePreStep = true; g.ctx.scene.onBeforePhysicsObservable.remove(o); } });
  };
  let slide: { stop(): void; setGain(v: number): void } | null = null;
  w.onUpdate(3, () => {
    block.root.position.copyFrom(at);
    if (at.y < -2) placeBlock(blockStart);
    if (plate.update({ x: at.x, z: at.z })) {
      press.to(1);
      g.audio.play('button', PLATE);
      g.audio.play('stoneSlide', V(0, 1, 204));
      cageOpen.to(1);
      cageBody.dispose();
      g.player.endPush();
      g.bus.emit('solved', { puzzle: 'plate' });
      g.cutscene([{ eye: V(-6, 3.4, 197), look: V(0, 1.4, 204), seconds: 2.8, drift: V(1, 0, 1) }], () => g.saveNow());
    }
  });
  k.use({
    at, radius: 1.75, label: 'Pchaj / ciągnij blok', key: 'interact', enabled: () => g.player.mode === 'ground' && g.player.feet.y < 0.4, act: () => undefined,
    push: {
      body, half: BLOCK / 2, position: at,
      onMove: (v) => {
        if (v > 0.2 && !slide) slide = g.audio.loop('gears', at, 0.5, 3);
        if (v <= 0.2 && slide) { slide.stop(); slide = null; }
      },
    },
  });

  yield 0.4;
  // ───── gears up to the lens lever (east) ─────
  const gears: [number, number, number][] = [[17.4, 1, 181.4], [20.3, 2.05, 186], [18.4, 3.1, 190.8], [20.6, 4.15, 195.4]];
  // without the engine room they lie sunk in the floor
  const lifts = gears.map(([x, top, z], i) => {
    const r = 1.9, vis = P.gear({ radius: r, thickness: 0.6, teeth: 14, mat: i % 2 ? 'bronze' : 'templeStone' }), post = P.column({ height: top - 0.55, radius: 0.5, mat: 'templeStone', broken: true, seed: k.nextSeed() }), postAt = 'root' in post ? post.root : post;
    k.put(vis, x, top - 0.3, z, 0, { live: true });
    k.put(post, x, 0, z, 0, { live: true });
    const b = k.moving('cyl', V(x, top - 0.3, z), V(r * 2, 0.6, r * 2), PhysicsMotionType.ANIMATED, { noGrab: true });
    b.setAngularVelocity(V(0, i % 2 ? -0.35 : 0.35, 0));
    const q = b.transformNode.rotationQuaternion!, n = b.transformNode.position;
    let hold = 0; // frames until the body has followed its node; then back to pure spinning
    w.onUpdate(3, () => {
      vis.rotation.y = 2 * Math.atan2(q.y, q.w);
      if (hold && !--hold) { b.disablePreStep = true; b.setLinearVelocity(Vector3.ZeroReadOnly); b.setAngularVelocity(V(0, i % 2 ? -0.35 : 0.35, 0)); }
    });
    return (t: number) => {
      const down = (1 - t) * (top - 0.05);
      n.y = top - 0.3 - down; vis.position.y = n.y; postAt.position.y = -down;
      b.disablePreStep = false;
      hold = 4;
    };
  });
  const rise = new Tween(w, 3, 3, (t) => lifts.forEach((f) => f(t)));
  const { train, settle } = buildEngineRoom(k, () => {
    rise.to(1);
    g.cutscene([{ eye: V(40.6, -0.4, 194.6), look: V(45.6, -1.2, 199.6), seconds: 2, drift: V(1, 0, 0) }, { eye: V(8, 4.4, 180), look: V(19, 1.6, 189), seconds: 3.6, drift: V(1, 0.8, 0) }], () => { g.bus.emit('toast', { text: 'Koła wielkiej sali wynurzyły się z posadzki', seconds: 3 }); g.saveNow(); });
  });
  // great wall gears, only for the eye
  const wallGears = ([[90, 10.3, 1.7], [103, 10.4, 1.7], [118, 9.6, 2.4], [74, 10.6, 1.6], [140, 9.4, 2.2], [220, 9.4, 2.2]] as const).map(([deg, y, r], i) => {
    const a = (deg * Math.PI) / 180, m = P.gear({ radius: r, thickness: 0.5, teeth: Math.round(r * 8), mat: i % 2 ? 'gold' : 'bronze' });
    const axle = new TransformNode('wallGear', g.ctx.scene);
    m.parent = axle;
    k.put({ root: axle, meshes: [m] }, Math.sin(a) * 25.2, y, HALL.z + Math.cos(a) * 25.2, 0, { live: true });
    axle.rotation.set(-Math.PI / 2, a, 0);
    return { m, w: (i % 2 ? -1.6 : 1) * 0.5 / r };
  });
  let spin = 0;
  w.onUpdate(3, (dt) => { spin += dt; for (const o of wallGears) o.m.rotation.y = spin * o.w; });
  let grind: { stop(): void }[] = [];
  w.onActive(3, (on) => {
    if (on && !grind.length) grind = [g.audio.loop('gears', V(18, 3, 188), 0.4, 4), g.audio.loop('gears', V(-24, 9, 190), 0.3, 5)];
    if (!on) { grind.forEach((l) => l.stop()); grind = []; hum?.stop(); hum = null; }
  });

  const balcony = (from: number, to: number) => {
    for (let d = from; d <= to; d += 11) {
      const a = (d * Math.PI) / 180, r = 23.5, x = Math.sin(a) * r, z = HALL.z + Math.cos(a) * r, b = P.block(5, 0.7, 4.6, { mat: 'templeStone', seed: k.nextSeed(), bevel: 0.05 });
      k.put(b, x, 6.25, z, a);
      k.box(x, 6.25, z, 5, 0.7, 4.6, {}, a);
      k.put(P.column({ height: 5.9, radius: 0.36, mat: 'templeStone', seed: k.nextSeed() }), Math.sin(a) * 24.4, 0, HALL.z + Math.cos(a) * 24.4);
      k.cyl(Math.sin(a) * 24.4, 0, HALL.z + Math.cos(a) * 24.4, 0.36, 5.9, { noGrab: true });
    }
  };
  balcony(30, 63);
  const lever = P.lever(), la = (34 * Math.PI) / 180, lp = V(Math.sin(la) * 24, 6.6, HALL.z + Math.cos(la) * 24);
  k.put(lever, lp.x, lp.y, lp.z, la, { live: true });
  k.box(lp.x, lp.y + 0.3, lp.z, 0.6, 0.6, 0.5, { noGrab: true });
  const turn = new Tween(w, 3, 0.7, (t) => lever.setT(t));
  k.use({
    at: lp.add(V(0, 0.9, 0)), radius: 1.9, label: 'Otwórz soczewkę', key: 'interact', reach: 1, enabled: () => !shutter.solved,
    act: () => {
      if (!shutter.pull(0)) return;
      turn.to(1);
      g.audio.play('lever', lp);
      g.cutscene([{ eye: V(-12, 4, 184), look: V(-19, 1.6, 176), seconds: 1.6 }, { eye: V(-8, 6, 170), look: V(12, 1, 180), seconds: 2.6, drift: V(4, 1, 0) }], () => g.saveNow());
      puzzle.on = true;
      lens.setOn(true);
      g.audio.play('beamHit', V(-20, 1.6, 176));
      showBeam();
      hums();
      if (puzzle.solved) solve();
    },
  });

  yield 0.63;
  // ───── secret balcony (north-west): block, broken column, edge ─────
  k.column(-13.6, 0, 204.3, 4.2, 1.05, 'templeStone', true);
  balcony(295, 328);
  const sa = (297 * Math.PI) / 180;
  k.secret(3, Math.sin(sa) * 23.8, 6.6, HALL.z + Math.cos(sa) * 23.8);

  // ───── exit ─────
  passage34(k);
  let opened = false;
  const gate = P.gate({ width: 6, height: 7, thickness: 1 });
  k.put(gate, 0, 0, 217, 0, { live: true });
  let gateBody = k.box(0, 3.5, 217, 7, 7, 1, { noGrab: true });
  const swing = new Tween(w, 3, 4, (t) => gate.setOpen(t));
  const charge = new Tween(w, 3, 2, (t) => { altar.setCharge(t); glow.intensity = 130 * t; });
  const solve = () => {
    if (opened) return;
    opened = true;
    g.bus.emit('solved', { puzzle: 'mirrors' });
    g.audio.play('beamHit', V(0, 1.6, HALL.z));
    charge.to(1);
    g.cutscene([{ eye: V(6, 3.4, 183), look: V(0, 1.6, 190), seconds: 2.6, drift: V(-1.5, 0, 0) }, { eye: V(2, 3, 199), look: V(0, 3, 217), seconds: 4.4, drift: V(0, 0, 3) }], () => g.saveNow());
    swing.to(1, () => gateBody.dispose());
    g.audio.play('gateOpen', V(0, 3, 216));
  };
  // clear the corridor of light: exit arch
  w.persist('shutter', shutter, () => {
    turn.snap(+shutter.solved);
    if (shutter.solved && !train.solved) { train.force(); settle(); } // saved before the engine room existed
    rise.snap(+train.solved);
  });
  w.persist('mirrors', puzzle, () => {
    heads.forEach((h) => h.snap());
    lens.setOn(puzzle.on);
    showBeam();
    hums();
    opened = puzzle.solved;
    charge.snap(+opened);
    swing.snap(+opened);
    gateBody.dispose();
    if (!opened) gateBody = k.box(0, 3.5, 217, 7, 7, 1, { noGrab: true });
  });
  w.persist('plate', plate, () => {
    press.snap(+plate.pressed);
    cageOpen.snap(+plate.pressed);
    cageBody.dispose();
    if (!plate.pressed) cageBody = k.cyl(0, 0, 204, 1.95, 3.4, { noGrab: true });
    placeBlock(plate.pressed ? V(PLATE.x, blockStart.y, PLATE.z) : blockStart);
  });
  w.goal(3, () => {
    if (opened) return V(0, 2, 217);
    if (!train.solved) return g.player.feet.x < 26.5 ? V(27, 1.4, HALL.z) : g.player.feet.x < 33 ? V(36, -1.8, HALL.z) : V(45.6, -1.2, 199);
    if (!shutter.solved) return g.player.feet.x > 27 ? V(27, 1.4, HALL.z) : lp.add(V(0, 1, 0));
    if (!plate.pressed) return Vector3.Distance(g.player.feet, at) > 5 ? at : V(PLATE.x, 0.5, PLATE.z);
    const want = [7, 5, 3], i = want.findIndex((s, n) => puzzle.steps[n] !== s);
    return i < 0 ? null : V(puzzle.mirrors[i].pos.x, 1.6, puzzle.mirrors[i].pos.z);
  });

  yield 0.8;
  // ───── dressing ─────
  for (const [deg, r] of [[200, 19], [160, 19], [20, 20], [340, 20]] as const) {
    const a = (deg * Math.PI) / 180, x = Math.sin(a) * r, z = HALL.z + Math.cos(a) * r;
    k.brazier(x, 0, z, 0.46, true);
  }
  for (const s of [-1, 1]) {
    k.put(P.statue({ height: 7, mat: 'templeStone', seed: 7 }), s * 6.4, 0, 212.4);
    k.box(s * 6.4, 3, 212.4, 2.8, 6, 2.4, { noGrab: true });
  }
  k.put(P.rubble({ width: 8, depth: 5, count: 26, seed: k.nextSeed(), mat: 'templeStone' }), -17, 0, 199);
  k.put(P.vines({ width: 6, length: 6, count: 24, seed: k.nextSeed() }), -15, 12.4, 169.6, Math.PI + 0.63);
  k.put(P.vines({ width: 6, length: 7, count: 24, seed: k.nextSeed() }), 15, 12.4, 169.6, Math.PI - 0.63);
  yield 0.84;
  // ───── the hill, the jungle and the sky behind the breach ─────
  const soil = (x: number, z: number, y: number, s: number): [number, number, number] => { const l = 0.85 + 0.25 * noise3(x * 0.3, 4, z * 0.3) - 0.2 * Math.min(1, s); return [l * (1 + 0.3 * Math.min(1, s)), l, l * 1.05]; };
  // the drifts thin out in frayed tongues and are darker where they are thin
  const drift = (x: number, z: number): number => { const y = ground3(x, z); return Math.hypot(x, z - HALL.z) > 27.4 ? -2 : y + (0.1 * noise3(x * 1.3, 6, z * 1.3) + 0.035 * noise3(x * 3.1, 7, z * 3.1)) * sm(-0.05, 0, y) * (1 - sm(0.12, 0.4, y)); };
  k.terrain({ mat: 'moss', x0: -27, x1: 27, z0: HALL.z - 27, z1: HALL.z + 27, step: 0.3, cut: -0.02, tint: (x, z, y, s) => { const t = soil(x, z, y, s), l = 0.6 + 0.4 * sm(0, 0.14, y); return [t[0] * l, t[1] * l, t[2] * l]; }, height: drift });
  const ferns: [number, number, number, number][] = []; // young plants along the edges
  for (let i = 0; i < 900 && ferns.length < 34; i++) {
    const a = i * 2.39996, r = 15 + 10.6 * ((i * 0.618) % 1), x = Math.sin(a) * r, z = HALL.z + Math.cos(a) * r, y = drift(x, z);
    if (y > 0.03 && y < 0.16 && Math.abs(x) > 2.6 && ferns.every(([p, , q]) => Math.hypot(p - x, q - z) > 1.7)) ferns.push([x, y - 0.03, z, 0.3 + 0.3 * ((i * 0.37) % 1)]);
  }
  k.bushes(ferns);
  hill.put(P.terrain({ mat: 'moss', x0: -74, x1: -25, z0: HALL.z - 42, z1: HALL.z + 40, step: 2, tint: soil, height: ground3 }), 0, 0, 0);
  for (const [x, z, h, lean] of [[-21.6, 186.6, 14, 0.3], [-24.6, 192, 11, 0.24]] as const) k.tree(x, ground3(x, z) - 0.2, z, h, { lean, spread: h * 0.3 });
  for (const [x, z, h] of [[-33, 178, 16], [-35, 196, 18], [-42, 186, 21], [-31, 203, 13], [-50, 174, 19], [-52, 199, 20]] as const) hill.tree(x, ground3(x, z) - 0.4, z, h, { solid: false });
  for (const [x, z, h] of [[-19.4, 192, 4.6], [-29, 184, 7], [-30, 194, 8]] as const) k.palm(x, ground3(x, z) - 0.2, z, h, false);
  for (const [x, z, a, h] of [[-62, 176, 22, 44], [-66, 200, 24, 52], [-48, 160, 18, 34], [-46, 216, 18, 36]] as const) hill.put(P.rock({ w: a, h, d: a, mat: 'cliff', seed: hill.nextSeed() }), x, 12, z);
  const on = (list: readonly (readonly [number, number, number])[]) => k.bushes(list.map(([x, z, s]) => [x, Math.max(0, ground3(x, z)), z, s] as const));
  on([[-18.4, 188.6, 1.3], [-19.6, 194.2, 1.5], [-22.4, 184, 1.7], [-23.4, 189.4, 1.8], [-16.8, 191.4, 1], [-28, 188, 2.2], [-29, 199, 2], [-32, 190, 2.4], [22.6, 178, 1.1], [23, 200, 1.2], [-9, 167.4, 1.1], [10, 167.6, 1.2], [9.6, 213, 1.1], [-10, 212.6, 1.2]]);
  k.put(P.foliage({ width: 13, depth: 17, count: 170, seed: k.nextSeed(), kind: 'mixed', ground: (x, z) => { const y = ground3(x - 21, z + HALL.z); return y > 0.05 && Math.hypot(x - 21, z) < 25.6 ? y : NaN; } }), -21, 0, HALL.z);
  for (const [d, y, w2, l] of [[238, 11, 5, 8], [297, 12.6, 5, 5.6], [252, 5.4, 4, 3], [82, 12.6, 5, 4], [128, 12.6, 5, 4], [52, 12.6, 4, 3.6]] as const) { const a = (d * Math.PI) / 180; k.put(P.vines({ width: w2, length: l, count: 22, seed: k.nextSeed() }), Math.sin(a) * 25.1, y, HALL.z + Math.cos(a) * 25.1, a); }
  for (const [x, z, a, ry] of [[-15.6, 184.4, 2.2, 0.6], [-17.4, 196.4, 1.8, 2.1], [-14.6, 189.8, 1.3, 1.2]] as const) { k.put(P.block(a * 1.5, a * 0.8, a, { mat: 'templeStone', seed: k.nextSeed(), wear: 1.4 }), x, a * 0.25, z, ry); k.box(x, a * 0.25, z, a * 1.4, a * 0.8, a * 0.95, { noGrab: true }, ry); }
  k.checkpoint('hall', 0, 0, 168, 0, 4, [3.4, 0]);
  // seen from the ruins the hill would stand in the middle of the mountain; the gate shuts behind the player so that the hall can go dark
  const close = new Tween(w, 3, 1.3, (t) => gate.setOpen((opened ? 1 : 0) * (1 - t)));
  w.onUpdate(3, () => {
    const z = g.player.feet.z, on = z < 222 && w.zone < 4;
    if (hill.root.isEnabled(false) !== on) hill.root.setEnabled(on);
    if (!opened || swing.t < 1) return;
    if (z > 238 && !shut) { shut = true; close.to(1); g.audio.play('gateOpen', V(0, 3, 217)); }
    if (z < 235.5 && shut) { shut = false; close.to(0); }
  });
  let shut = false;
  yield* hill.finalize();
  yield* k.finalize();
}

/** pairs of core + halo cylinders, one pair per possible segment */
function beamMeshes(g: Game, k: LevelKit): Mesh[] {
  const s = g.ctx.scene, mk = (name: string, c: Color3, alpha: number) => {
    const m = new StandardMaterial(name, s);
    m.emissiveColor = c;
    m.disableLighting = true;
    m.fogEnabled = false;
    m.alpha = alpha;
    m.alphaMode = 1;
    m.disableDepthWrite = true;
    return m;
  };
  const core = mk('beamCore', new Color3(1, 0.93, 0.7), 0.95), halo = mk('beamHalo', new Color3(1, 0.62, 0.2), 0.22);
  const out: Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const m = CreateCylinder('beam', { height: 1, diameter: i % 2 ? 0.34 : 0.09, tessellation: 12, cap: 0 }, s);
    m.material = i % 2 ? halo : core;
    m.parent = k.root;
    m.isPickable = false;
    m.setEnabled(false);
    out.push(m);
  }
  return out;
}
