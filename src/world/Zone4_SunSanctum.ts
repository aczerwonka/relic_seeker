import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { bell, compassFloor, wheelSeatPart, windWheel } from '../assets/props/skycity';
import { bladeAngle, MelodyPuzzle, OrderPuzzle, wheelSeat } from '../gameplay/PuzzleSystem';
import { arcadeOf, part, stageSkyCity, WHEEL } from './SkyCity';
import { Tween } from './anim';
import { LevelKit } from './LevelKit';
import type { Game } from './World';
import { passage34 } from './Passages';
import type { Build } from './Stages';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const ARENA = V(0, 12, 349);
export const BLADES = { length: 6.4, period: 2.9, z: [276, 281.4, 286.8, 292.2], deck: 1.5 };

/** blade against an upright body; pure, shared with tests */
export function bladeHits(p: { x: number; y: number; z: number }, pivotY: number, z: number, angle: number, length: number): boolean {
  if (Math.abs(p.z - z) > 0.42) return false;
  const c = Math.cos(angle), s = Math.sin(angle);
  for (const h of [0.3, 0.8, 1.3, 1.6]) {
    const dx = p.x, dy = p.y + h - pivotY, lx = dx * c + dy * s, ly = -dx * s + dy * c;
    if (Math.abs(lx) < 0.95 && ly > -length - 0.15 && ly < -length + 0.75) return true;
  }
  return false;
}

/** height of the floor of the belfry terrace, bells from the deepest to the highest, and their melody */
export const BELLS = { y: 2.4, x: -23.3, z: [263.2, 266.4, 269.6, 272.8], r: [0.84, 0.72, 0.6, 0.5], tune: [1, 3, 2, 0, 3] };
/** terrace of fire; bowls stand in the east, south, west and north and are lit along the way of the sun */
export const FIRE4 = { x: 26, y: 10.8, z: 341.1, r: 4.1, order: [0, 1, 2, 3] };
const LIFTS = [[17.73, 11.2, 345.99], [14.97, 11.6, 346.45]] as const;

export function* buildZone4(g: Game): Build {
  const far = new LevelKit(g, 4), k = new LevelKit(g, 4), P = g.props, w = g.world, fin = w.finale;
  far.root.parent = k.root;
  stageSkyCity(k, far);
  /** walkable terrace with a cornice, the masonry below comes from the staging */
  const terrace = (x: number, top: number, z: number, a: number, b: number) => k.slab(x, top, z, a, 1.6, b, { mat: 'sanctum', bevel: 0.1 });
  /** pillar that comes up out of the house below; returns its tween */
  const lift = (x: number, top: number, z: number, side: number, mat: 'relief' | 'sanctum'): Tween => {
    const L = 15, vis = P.block(side, 0.9, side, { mat, seed: k.nextSeed(), bevel: 0.08 }) as Mesh, shaft = P.block(side - 0.16, L - 0.9, side - 0.16, { mat: 'sanctum', seed: k.nextSeed(), moss: 0.15, course: 1 });
    k.put(vis, x, top - 14, z, 0, { live: true });
    k.put(shaft, x, 0, z, 0, { live: true });
    const node = 'root' in shaft ? shaft.root : shaft, body = k.moving('box', V(x, top - 14 - L / 2, z), V(side, L, side), PhysicsMotionType.ANIMATED);
    body.disablePreStep = false;
    const n = body.transformNode.position, set = (t: number) => { const y = top - 14 * (1 - t); n.y = y - L / 2; vis.position.y = y - 0.45; node.position.y = y - 0.9 - (L - 0.9) / 2; };
    set(0);
    return new Tween(w, 4, 1.6, set);
  };

  yield 0.05;
  // ───── corridor out of the hall, portal ─────
  passage34(k);
  if (!g.ctx.headless) {
    const f = (x: number) => 10.6 + 4.2 * (1 - Math.abs(x) / 9.3);
    arcadeOf(k, 0, -1.2, 231.7, { w: 18.6, h: 16, d: 1.8, seed: 61, moss: 0.25, course: 0.95, arches: [{ x: 0, r: 3.3, spring: 5.1 }], gone: (x, y) => y - 1.2 > f(x) });
    for (const s of [-1, 1]) {
      const L = Math.hypot(9.6, 4.3), m = P.block(L, 0.55, 2.5, { mat: 'sanctum', seed: 70 + s });
      k.put(m, s * 4.75, 12.7, 231.8);
      ('root' in m ? m.root : m).rotation.z = -s * Math.atan2(4.3, 9.6);
    }
    k.put(P.block(19.6, 0.6, 2.6, { mat: 'sanctum', seed: 72 }), 0, 10.3, 231.8);
    k.put(P.sunRelief({ radius: 1.15, mat: 'relief' }), 0, 12, 232.75, Math.PI);
  }
  for (const s of [-1, 1]) {
    k.wall(s * 6.3, 5, 231.7, 5.9, 12, 1.8);
    for (const x of [5, 7.7]) { k.put(P.column({ height: 10, radius: 0.55, mat: 'sanctum', seed: 80 + x }), s * x, 0, 233.5); k.cyl(s * x, 0, 233.5, 0.6, 10, { noGrab: true }); }
  }
  k.wall(0, 9.8, 231.7, 7, 4.4, 1.8);
  // while the hall itself is hidden its closed gate stands here
  const shut = P.gate({ width: 6, height: 7, thickness: 1 });
  k.put(shut, 0, 0, 217, 0, { live: true, shadow: false });
  w.onUpdate(4, () => {
    const seen = !!w.roots.get(3)?.isEnabled(false), out = w.zone === 4 || !w.near(3);
    if (shut.root.isEnabled(false) === seen) shut.root.setEnabled(!seen);
    if (far.root.isEnabled(false) !== out) far.root.setEnabled(out);
  });

  yield 0.13;
  // ───── entry terrace, secret column ─────
  terrace(0, 0, 237, 17, 10);
  for (const s of [-1, 1]) k.fireBowl(s * 6.6, 0, 240.2, 0.6);
  k.column(-13.7, -9, 238, 10.2, 1.25, 'sanctum', true);
  k.secret(4, -13.7, 1.2, 238.3, false);

  // ───── collapsing slabs: what is left of the road between the piers ─────
  const tile = (x: number, top: number, z: number) => k.collapse(x, top, z);
  tile(0, 0, 245);
  tile(3.2, 0.3, 248.9);
  tile(0.4, 0.6, 252.8);
  tile(-3, 0.9, 256.6);
  tile(0, 1.2, 260.4);
  for (const z of [246.95, 254.7]) k.box(0, -1.8, z, 8.4, 2, 1.36, { surface: 'stone' });
  for (const s of [-1, 1]) for (const [a, b] of [[242, 242.5], [245.7, 248.8], [253.2, 256.7], [262, 264]]) k.box(s * 3.5, -1.8, (a + b) / 2, 1.3, 2, b - a, { surface: 'stone' });
  terrace(0, 1.5, 268, 12, 8);
  for (const s of [-1, 1]) k.column(s * 5, 1.5, 265.4, s > 0 ? 5.6 : 3.4, 0.55, 'sanctum', s < 0);

  yield 0.18;
  // ───── belfry: a melody opens the road of blades ─────
  const song = new MelodyPuzzle(BELLS.tune), B = BELLS;
  k.slab(-9.5, 1.7, 268, 2.4, 0.8, 2.6, { mat: 'sanctum', bevel: 0.08 });
  terrace(-18.5, B.y, 268, 11, 14);
  k.box(B.x, B.y + 0.45, 268, 1.1, 0.9, 13.4, { noGrab: true });
  for (let i = 0; i < 5; i++) k.box(B.x, B.y + 3, 261.6 + i * 3.2, 1.1, 6, i % 4 ? 0.9 : 1.2, { noGrab: true });
  if (!g.ctx.headless) arcadeOf(k, B.x, B.y, 268, { w: 13.4, h: 6.6, d: 1.1, seed: 91, moss: 0.3, course: 0.75, ruin: 1.1, arches: B.z.map((z) => ({ x: 268 - z, r: 1.12, spring: 3.5, foot: 0.8 })) }, true);
  const flash = g.pool.add({ position: V(B.x + 1.4, 6, 268), color: new Color3(1, 0.66, 0.25), intensity: 0, range: 9, flicker: 0, enabled: true });
  const chimes = B.z.map((z, i) => {
    const vis = part(k, 'bell', (q) => bell(q, B.r[i])), at = V(B.x, B.y + 4.45 - B.r[i] * 1.5, z);
    k.put(vis, B.x, B.y + 4.45, z, 0, { live: true });
    let t = 99;
    w.onUpdate(4, (dt) => { if (t > 6) return; t += dt; vis.root.rotation.z = 0.42 * Math.sin(t * (3.1 + i * 0.35)) * Math.exp(-t * 0.75) * Math.min(1, t * 8); });
    const ring = () => { t = 0; g.audio.play(`bell${i}` as 'bell0', at, 1); flash.position.z = z; flash.intensity = 120; };
    w.targets.push({
      zone: 4, at, radius: B.r[i] * 1.05, get alive() { return !song.solved && tune < 0; },
      hit: () => {
        g.fx.impact(at.add(V(B.r[i] * 0.8, 0, 0)), V(1, 0, 0));
        ring();
        const r = song.strike(i);
        if (r === 'next') g.bus.emit('toast', { text: `Melodia: ${song.at}/${B.tune.length}`, seconds: 1.6 });
        if (r === 'wrong') g.bus.emit('toast', { text: song.at ? 'Fałszywy dźwięk. Zaczynasz od nowa: 1/5' : 'Fałszywy dźwięk. Zacznij melodię od początku', seconds: 2.6 });
        if (r === 'solved') {
          g.bus.emit('solved', { puzzle: 'bells' });
          g.cutscene([{ eye: V(3.6, 4.6, 265), look: V(0, 3, 271.4), seconds: 3.4, drift: V(-1.5, 0, 0) }], () => g.saveNow());
          grille.to(1, () => grilleBody.dispose());
          g.audio.play('gateOpen', V(0, 3, 271.4));
          g.saveNow();
        }
      },
    });
    return ring;
  });
  let tune = -1; // seconds into the melody the belfry plays itself
  w.onUpdate(4, (dt) => {
    flash.intensity = Math.max(0, flash.intensity - dt * 130);
    if (tune < 0) return;
    const n = Math.floor(tune / 0.95);
    tune += dt;
    if (Math.floor(tune / 0.95) !== n) { const next = B.tune[n]; if (next === undefined) tune = -1; else chimes[next](); }
  });
  const pull = P.lever(), swingT = new Tween(w, 4, 0.5, (t) => pull.setT(t));
  k.put(pull, -17.4, B.y, 268, -Math.PI / 2, { live: true });
  k.box(-17.4, B.y + 0.3, 268, 0.6, 0.6, 0.6, { noGrab: true });
  k.use({
    at: V(-17.4, B.y + 0.9, 268), radius: 1.9, label: 'Rozkołysz dzwony', key: 'interact', reach: 0.8, enabled: () => !song.solved && tune < 0,
    act: () => {
      song.at = 0; tune = 0;
      swingT.to(1, () => swingT.to(0));
      g.audio.play('lever', V(-17.4, 3, 268));
      g.cutscene([{ eye: V(-13.4, 5.2, 266.4), look: V(B.x, 5.4, 268), seconds: 0.95 * B.tune.length + 1.4, drift: V(-1, 0, 1.4) }], () => g.bus.emit('toast', { text: 'Powtórz melodię: strzelaj w dzwony w tej samej kolejności', seconds: 4.5 }));
    },
  });
  // gatehouse of the road of blades
  const bars = P.bars({ width: 2.7, height: 3.4 }), grille = new Tween(w, 4, 2.4, (t) => bars.setOpen(t));
  k.put(bars, 0, 1.5, 271.4, 0, { live: true });
  let grilleBody = k.box(0, 3.2, 271.4, 2.9, 3.6, 0.3, { noGrab: true });
  if (!g.ctx.headless) {
    arcadeOf(k, 0, 1.5, 271.4, { w: 13.6, h: 5.8, d: 0.9, seed: 93, moss: 0.3, course: 0.75, ruin: 1.4, arches: [{ x: 0, r: 1.35, spring: 1.95 }, ...[-1, 1].map((s) => ({ x: s * 3.9, r: 0.85, spring: 2.7, foot: 1.2 }))] });
    for (const s of [-1, 1]) k.put(P.bars({ width: 1.8, height: 2.6 }), s * 3.9, 2.7, 271.4);
  }
  for (const s of [-1, 1]) k.wall(s * 4.1, 4.4, 271.4, 5.4, 5.8, 0.9);
  k.wall(0, 6, 271.4, 3, 2.2, 0.9);
  w.persist('bells', song, () => {
    tune = -1;
    grille.snap(+song.solved);
    grilleBody.dispose();
    if (!song.solved) grilleBody = k.box(0, 3.2, 271.4, 2.9, 3.6, 0.3, { noGrab: true });
  });

  yield 0.38;
  // ───── pendulum bridge ─────
  k.slab(0, BLADES.deck, 284.4, 3, 1.4, 25, { mat: 'sanctum', bevel: 0.08 });
  const pivot = BLADES.deck + 0.22 + BLADES.length;
  BLADES.z.forEach((z, i) => {
    const b = P.blade({ length: BLADES.length });
    k.put(b, 0, pivot, z, 0, { live: true });
    k.arch(0, -3, z, 11.6, 11.7, 1, 1, 'sanctum');
    let last = 0;
    w.onUpdate(4, () => {
      const a = bladeAngle(w.time, BLADES.period, i * 0.27);
      b.root.rotation.z = a;
      if (last * a < 0 && Vector3.DistanceSquared(g.player.feet, V(0, 1.5, z)) < 260) g.audio.play('bladeWhoosh', V(0, 2, z));
      last = a;
      if (bladeHits(g.player.feet, pivot, z, a, BLADES.length)) g.setback('ostrze', 25);
    });
  });

  yield 0.43;
  // ───── terrace of the three shields ─────
  terrace(0, 1.5, 301, 14, 8.6);
  for (const s of [-1, 1]) k.fireBowl(s * 5.6, 1.5, 304, 0.55);
  const shieldAt = [V(-11, 5.4, 309), V(11.5, 6.6, 311), V(-3.5, 10.2, 317.2)];
  const steps = ([[0, 2.6, 308.6], [3.6, 3.7, 311.4], [0.4, 4.8, 314]] as const).map(([x, top, z]) => lift(x, top, z, 2.8, 'relief'));
  const shields = shieldAt.map((p, i) => {
    const s = P.shieldTarget({ radius: 0.75 });
    k.put(s, p.x, p.y, p.z, 0, { live: true });
    k.column(p.x, i < 2 ? -8 : 7, p.z + 0.88, i < 2 ? p.y + 9 : 4.4, 0.58, 'sanctum', true);
    const t = {
      zone: 4 as const, at: p, radius: 0.85, alive: true,
      hit: () => {
        if (!fin.hitTarget(i)) return;
        t.alive = false;
        s.setBroken(true);
        g.audio.play('dryRicochet', p);
        g.audio.play('stoneSlide', V(0, 3, 311));
        steps[fin.targets.filter(Boolean).length - 1].to(1);
        g.fx.impact(p, V(0, 0, -1));
        if (fin.wayOpen) g.bus.emit('solved', { puzzle: 'shields' });
        else g.bus.emit('toast', { text: `Tarcze słońca: ${fin.targets.filter(Boolean).length}/3` });
        g.saveNow();
      },
    };
    w.targets.push(t);
    return { s, t };
  });

  yield 0.51;
  // ───── the tower ─────
  k.slab(0, 6.2, 318.6, 9, 15.2, 5, { mat: 'sanctum' });
  k.slab(0, 8.8, 323, 9, 17.2, 4.4, { mat: 'sanctum' });
  k.slab(0, 7, 318.55, 9.3, 0.9, 5.1, { mat: 'sanctum', bevel: 0.1 });
  k.slab(0, 9.6, 323, 9.3, 0.9, 4.6, { mat: 'sanctum', bevel: 0.1 });
  k.put(P.sunRelief({ radius: 1.1, mat: 'relief' }), 0, 8.2, 320.7);
  // stubs of the bridge that led straight to the arena
  k.box(0, 8.2, 326.1, 3.2, 2, 1.8, { surface: 'stone' });
  k.box(0, 8.2, 335.6, 3.2, 2, 1.4, { surface: 'stone' });

  yield 0.54;
  // ───── aqueduct: a cornice over the void ─────
  k.slab(9.2, 8.6, 322.15, 3, 1.2, 2.5, { mat: 'sanctum', bevel: 0.08 });
  k.wall(13.25, 10.5, 324, 9.6, 7.4, 1.2);
  k.put(P.block(9.6, 0.36, 0.5, { mat: 'sanctum', seed: k.nextSeed(), bevel: 0.04, wear: 0.5 }), 13.3, 10.72, 323.17);
  k.box(13.3, 10.72, 323.17, 9.6, 0.36, 0.5);
  k.slab(18.5, 8.5, 322.15, 2.6, 1.2, 2.5, { mat: 'sanctum', bevel: 0.08 });
  tile(22.05, 8.5, 322.4);
  k.slab(26.1, 8.5, 322.65, 3.6, 1.2, 3.5, { mat: 'sanctum', bevel: 0.08 });

  // ───── wind wheel ─────
  const W = WHEEL, hub = part(k, 'windWheel', (q) => windWheel(q, { radius: W.r, half: 1.5, seats: W.n }));
  k.put(hub, W.x, W.y, W.z, 0, { live: true });
  const HANG = 2.3; // the pins on the rim are above the boards, so the wheel itself stands that much higher
  hub.root.position.y = W.y + HANG;
  for (const s of [-1, 1]) k.wall(W.x + s * 2.35, 3, W.z, 0.9, 18.6, 2.6);
  const place = (t: number, i: number) => { const p = wheelSeat(t, W.period, i, W.n, W.r); return V(W.x, W.y + p.y - 0.15, W.z + p.out); };
  const seats = Array.from({ length: W.n }, (_, i) => {
    const vis = part(k, 'wheelSeat', (q) => wheelSeatPart(q, { w: W.deck[0], d: W.deck[1], hang: HANG }));
    k.put(vis, W.x, W.y, W.z, 0, { live: true });
    const body = k.moving('box', place(0, i), V(W.deck[0], 0.3, W.deck[1]), PhysicsMotionType.ANIMATED, { surface: 'wood', noGrab: true, carries: true });
    body.disablePreStep = false;
    return { vis: vis.root.position, n: body.transformNode.position };
  });
  w.onUpdate(4, (dt) => {
    hub.root.rotation.x = (w.time / W.period) * Math.PI * 2 - Math.PI / 2;
    seats.forEach((s, i) => {
      const q = place(w.time, i), f = g.player.feet, up = q.y + 0.15 - f.y;
      if (dt > 0 && g.player.mode === 'ground' && Math.abs(f.x - s.n.x) < W.deck[0] / 2 + 0.2 && Math.abs(f.z - s.n.z) < W.deck[1] / 2 + 0.2 && up > -0.3 && up < 0.5) g.player.carry(0, up + 0.02, q.z - s.n.z);
      s.n.copyFrom(q);
      s.vis.copyFrom(q).y += 0.15;
    });
  });

  yield 0.63;
  // ───── terrace of fire ─────
  const F4 = FIRE4, order = new OrderPuzzle(F4.order);
  terrace(F4.x, F4.y, F4.z, 12, 13.6);
  k.box(31.3, F4.y + 0.4, F4.z, 0.9, 0.8, 13, { noGrab: true });
  for (const z of [-5.95, -2.1, 2.1, 5.95]) k.box(31.3, F4.y + 1.8, F4.z + z, 0.9, 3.6, 1.2, { noGrab: true });
  k.put(part(k, 'compass', (q) => compassFloor(q, 2.7)), F4.x, F4.y, F4.z);
  const spots = [0, 1, 2, 3].map((i) => V(F4.x + Math.cos((i * Math.PI) / 2) * F4.r, F4.y, F4.z - Math.sin((i * Math.PI) / 2) * F4.r));
  const fires = spots.map((p) => { const b = P.greatBowl({ size: 0.62 }); k.put(b, p.x, p.y, p.z); k.cyl(p.x, p.y, p.z, 0.56, b.fireY, { noGrab: true }); return k.fire(p.x, p.y + b.fireY, p.z, 0.62, false); });
  const pillars = LIFTS.map(([x, y, z]) => lift(x, y, z, 2.4, 'relief'));
  spots.forEach((p, i) => k.use({
    at: p.add(V(0, 0.8, 0)), radius: 2, label: 'Zapal misę', key: 'interact', reach: 0.8, enabled: () => !order.lit[i] && !order.solved,
    act: () => {
      if (!g.torchLit()) { g.bus.emit('toast', { text: 'Potrzebny ogień: zapal pochodnię [F] / [Y]' }); return; }
      const r = order.light(i);
      if (r === 'wrong') {
        fires.forEach((f) => f.setLit(false));
        g.audio.play('torchOff', p);
        g.fx.dust(p.add(V(0, 0.8, 0)), 1);
        g.bus.emit('toast', { text: 'Wiatr zdmuchnął ogień. To nie jest droga słońca', seconds: 3 });
      } else {
        fires[i].setLit(true);
        g.audio.play('brazier', p);
        if (r === 'next') g.bus.emit('toast', { text: `Droga słońca: ${order.count}/4`, seconds: 1.8 });
      }
      if (r === 'solved') {
        g.bus.emit('solved', { puzzle: 'fires' });
        g.audio.play('stoneSlide', V(16, 9, 346));
        pillars.forEach((t) => t.to(1));
        g.cutscene([{ eye: V(23, 14.6, 340), look: V(15.5, 9.5, 346.4), seconds: 3.6, drift: V(-1, 0.6, 0) }], () => { g.bus.emit('toast', { text: 'Kamienne filary wyniosły się nad mgłę. Droga do reliktu stoi otworem', seconds: 4 }); g.saveNow(); });
      }
      g.saveNow();
    },
  }));
  const table = V(22.2, F4.y, 336.4);
  k.put(P.pedestal({ height: 0.95, radius: 0.42 }), table.x, table.y, table.z);
  k.put(P.sunRelief({ radius: 0.42, mat: 'relief' }), table.x, table.y + 1.35, table.z);
  k.cyl(table.x, table.y, table.z, 0.42, 1.2, { noGrab: true });
  k.use({ at: table.add(V(0, 1, 0)), radius: 1.9, label: 'Odczytaj tablicę', key: 'interact', enabled: () => !order.solved, act: () => g.bus.emit('toast', { text: '„Zapal ogień tam, gdzie słońce wstaje, i prowadź go jego drogą przez niebo, aż po noc”', seconds: 8 }) });
  k.medkit('medkit-fire', 29.4, F4.y, 336.2);
  w.persist('fires', order, () => { fires.forEach((f, i) => f.setLit(order.lit[i])); pillars.forEach((t) => t.snap(+order.solved)); });

  yield 0.74;
  // ───── arena ─────
  const A = ARENA, R = 12.4;
  k.put(P.dais({ radius: R + 0.6, height: 2 }), A.x, A.y, A.z);
  k.cyl(A.x, -2, A.z, 13.8, 12.4, { surface: 'dirt' });
  k.cyl(A.x, A.y - 2, A.z, R + 0.6, 2);
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2, x = A.x + Math.sin(a) * (R - 1.1), z = A.z + Math.cos(a) * (R - 1.1);
    if (Math.abs(a - Math.PI) > 0.4) k.column(x, A.y, z, i % 3 === 1 ? 3.4 : 7, 0.6, 'sanctum', i % 3 === 1);
  }
  for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * Math.PI * 2; k.fireBowl(A.x + Math.sin(a) * 8.4, A.y, A.z + Math.cos(a) * 8.4, 0.7); }
  k.put(P.statue({ height: 13, mat: 'sanctum', seed: 7 }), 0, A.y - 1, A.z + 14.5);
  k.wall(0, A.y + 4, A.z + 14, 8, 12, 3);
  k.slab(A.x, A.y + 0.25, A.z, 5, 0.5, 5, { mat: 'relief', bevel: 0.05 });
  k.put(P.altar({ width: 1.5, height: 1.05, depth: 1.1 }), A.x, A.y + 0.25, A.z);
  k.box(A.x, A.y + 0.87, A.z, 1.5, 1.05, 1.1, { noGrab: true });
  const relic = P.relic(), spot = V(A.x, A.y + 1.85, A.z);
  k.put(relic, spot.x, spot.y, spot.z, 0, { live: true });
  const shine = g.pool.add({ position: spot, color: new Color3(1, 0.7, 0.25), intensity: 60, range: 14, flicker: 0.15, enabled: true });
  w.onUpdate(4, (dt) => {
    relic.update(dt);
    const free = fin.step === 'climb' || fin.step === 'relic';
    if (relic.root.isEnabled() !== free) relic.root.setEnabled(free);
    shine.intensity = free ? 60 : 160;
  });
  k.use({ at: spot, radius: 2.1, label: 'Sięgnij po Relikt Słońca', key: 'interact', reach: 1.1, enabled: () => fin.step === 'relic', act: () => { fin.takeRelic(); g.fx.goldBurst(spot); g.audio.play('victory'); } });

  w.persist('finale', fin, () => {
    const n = fin.targets.filter(Boolean).length;
    fin.targets.forEach((hit, i) => { shields[i].t.alive = !hit; shields[i].s.setBroken(hit); });
    steps.forEach((s, i) => s.snap(+(i < n)));
  });
  w.goal(4, () => {
    const p = g.player.feet;
    if (!song.solved && p.z < 272) return p.z < 262 ? V(0, 2.5, 268) : p.x > -13 ? V(-15, 3.4, 268) : V(-17.4, 3.4, 268);
    if (p.z < 296) return V(0, 2.5, 301);
    if (!fin.wayOpen) return shieldAt[fin.targets.findIndex((t) => !t)] ?? null;
    if (!order.solved) {
      if (p.y < 9 && p.x < 5) return V(0, 9.6, 323);
      if (p.x < 7) return V(9.2, 9.6, 322.2);
      if (p.x < 24 && p.z < 330) return p.x < 17 ? V(18.5, 9.5, 322.2) : V(26.1, 9.5, 322.6);
      return p.z < 333 ? V(W.x, 11.6, 335) : table.add(V(0, 1, 0));
    }
    return p.x > 13 ? V(LIFTS[0][0], 12, LIFTS[0][2]) : p.y < 9 ? V(0, 8, 318) : spot;
  });

  yield 0.87;
  // ───── overgrown ruins ─────
  for (const [x, y, z, h] of [[-7.2, 0, 236, 8], [-4.8, 1.5, 269.8, 6.5], [-6, 1.5, 298.4, 8], [6, 1.5, 298.2, 6], [-14.4, 2.4, 273.6, 7.5], [30, 10.8, 346.6, 7]] as const) k.palm(x, y, z, h, false);
  k.bushes([[-7.4, 0, 239, 1.4], [7.2, 0, 235, 1.6], [5.2, 1.5, 270, 1.3], [5.2, 1.5, 265, 1.1], [-6.2, 1.5, 302, 1.3], [6.2, 1.5, 300, 1.4], [-10.6, 12, 344, 1.2], [10.6, 12, 353, 1.3], [-8, 12, 358.4, 1.4], [-14, 2.4, 262.4, 1.4], [-22, 2.4, 274, 1.2], [21, 10.8, 339, 1.2], [30.2, 10.8, 335.4, 1.3]]);
  // fallen drums and a broken wall lie across the belfry terrace
  for (const [x, z, a, h, b, ry] of [[-14.8, 265.2, 1.1, 0.8, 5, 0.1], [-19.6, 272.6, 3.4, 0.7, 1, 0.3]] as const) { k.put(P.block(a, h, b, { mat: 'sanctum', seed: k.nextSeed(), wear: 1.5, moss: 0.3 }), x, B.y + h / 2, z, ry); k.box(x, B.y + h / 2, z, a, h, b, {}, ry); }
  k.put(P.rubble({ width: 6, depth: 4, count: 26, seed: k.nextSeed(), mat: 'sanctum' }), -20, B.y, 264);
  k.put(P.rubble({ width: 5, depth: 3, count: 22, seed: k.nextSeed(), mat: 'sanctum' }), 22.6, F4.y, 346);
  k.column(20.9, F4.y, 335.4, 3.2, 0.5, 'sanctum', true);
  k.column(21, F4.y, 347, 6, 0.5, 'sanctum');
  k.put(P.vines({ width: 8, length: 7, count: 30, seed: k.nextSeed() }), 0, 9.5, 320.75);
  for (const [x, y, z, w2, h] of [[-3.2, 7, 318.6, 2.2, 7], [3.2, 7, 318.6, 2.2, 5], [-18.5, 0.9, 263.4, 9, 6], [26, 9.4, 336.8, 9, 7], [12, 13.4, 325.9, 5, 5]] as const) k.put(P.vines({ width: w2, length: h, count: Math.round(w2 * 5), seed: k.nextSeed() }), x, y - 0.1, z - 2.55);
  // grass reclaims the edges of the terraces
  const rim = (hw: number, hd: number) => (x: number, z: number) => (Math.abs(x) > hw - 1.7 || Math.abs(z) > hd - 1.3 ? 0.03 : NaN);
  for (const [x, y, z, a, b] of [[0, 0, 237.5, 17, 9], [0, 1.5, 267.5, 12, 7], [0, 1.5, 300.6, 13.6, 8], [-18.5, 2.4, 268, 10.8, 13.8], [26, 10.8, 341.1, 11.8, 13.4]] as const) k.put(P.foliage({ width: a, depth: b, count: 60, seed: k.nextSeed(), kind: 'mixed', ground: rim(a / 2, b / 2) }), x, y, z);

  let wind: { stop(): void }[] = [];
  w.onActive(4, (on) => {
    if (on && !wind.length) wind = [g.audio.loop('wind', V(0, 6, 290), 0.7, 40), g.audio.loop('gears', V(W.x, W.y, W.z), 0.35, 4)];
    if (!on) { wind.forEach((l) => l.stop()); wind = []; }
  });
  k.checkpoint('sanctum', 0, 0, 236.5, 0, 3.4, [3, 2]);
  k.checkpoint('sanctum-blades', 0, 1.5, 267.5, 0, 3.4, [2.8, -1]);
  k.checkpoint('sanctum-shields', 0, 1.5, 300, 0, 3.6, [3.4, -2]);
  k.checkpoint('sanctum-top', 0, 9.6, 322.8, Math.PI / 2, 2.4, [-3.6, 0]);
  k.checkpoint('sanctum-wheel', 26.1, 8.5, 322.4, 0, 1.6, [1.4, -1.4]);
  k.checkpoint('sanctum-fire', 26, 10.8, 335.4, 0, 2.4, [-2, -0.6]);
  yield* far.finalize();
  yield* k.finalize();
}
