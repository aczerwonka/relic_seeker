// Stage 6: inside the pyramid. A chain of closed chambers, each with a door of its own:
// shaft of light → trap corridor → jaguars → cistern → crypt of the scorpions → stone calendar → climbing shaft → abyss → heart.
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { HeartProps, JADE, cutWall, type Hole } from '../assets/props/heart';
import { WestProps } from '../assets/props/west';
import { lerp, type V3 } from '../assets/Geometry';
import { SUN_DIR } from '../core/Environment';
import { CalendarPuzzle, shuttle, TimedPass } from '../gameplay/HeartPuzzles';
import { bladeAngle, headReach, LeverPuzzle } from '../gameplay/PuzzleSystem';
import { createGodRay } from '../shaders/GodRaysShader';
import { Tween } from './anim';
import { LevelKit } from './LevelKit';
import { Door, platform, spikes } from './Mechanics';
import type { Game, Shot } from './World';
import { bladeHits } from './Zone4_SunSanctum';
import { HEAD_PERIOD } from './Zone5_JungleTemple';
import type { Build } from './Stages';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const HEART = V(0, 0.05, 600);
/** signs under the pointer that open the way, outermost ring first */
export const CALENDAR = { signs: 6, goal: [2, 3, 5], start: [0, 0, 0] } as const;
export const POSTS = [[-3.4, 738.6], [0, 737.8], [3.4, 738.6]] as const;
export const SPIKES = { z: [616.4, 620.6, 624.8], depth: 2.2, period: 3.8 } as const;
/** heights: chambers of the jaguars, water before and after, bottom, crypt, calendar, top of the shaft */
const Y = { cats: -3, full: -5, low: -15.82, bed: -16, crypt: -15.6, day: -12.7, top: 10.2, heart: 11 } as const;
/** pillars in the cistern (x, top, z, size), then the loose slabs between them */
export const PIERS = [[-13, -2.6, 668.2, 2.2], [-16, -1.8, 672, 2.2], [-15, -0.7, 688.2, 2.6]] as const;
export const LOOSE = [[-14.6, -1.6, 676.2], [-12.2, -1.3, 679.9], [-14.4, -1, 683.9]] as const;
export const ISLE = { x: 4.4, z: 688, top: -0.5, size: 6.4 } as const;
/** pillars that show when the water is gone: a way down */
export const STEPS = [[9.6, -3.1, 689.4, 2.6], [8.6, -5.8, 693.2, 2.6], [4.6, -8.5, 693.6, 2.6], [0.8, -11.2, 693.4, 2.6], [-2.6, -13.7, 692.2, 2.6]] as const;
/** serpents in the shaft: top, z */
export const SNAKES = [[-0.6, 754], [0.5, 757.4], [1.7, 760.8]] as const;
/** the same on the west side, and the loose slabs that lead there */
export const SNAKES2 = [[4.6, 756], [5.2, 759.2]] as const;
export const MID = [[-0.4, 3.1, 757], [-3.2, 3.4, 753.6]] as const;
export const HIGH = [[5, 10.2, 757.6], [2.4, 10.4, 754.6], [5.2, 10.6, 752.2]] as const;
export const SWING = { x: [-5.4, -1.8], y: 10.6, z: 778, length: 6.2, period: 3 } as const;
export const CLIFF = [[13.2, 11, 785.8], [9.4, 11.1, 785.4]] as const;
export const GEMS = { a: V(-2, 14.6, 786.6), b: V(9.6, 15, 787) } as const;
export const DOOR_TIME = 14;
/** ferries: centre of the top, pure functions of time */
export const ferry1 = (t: number, o: Vector3): Vector3 => o.set(lerp(-11.4, -2.2, shuttle(t, 13)), -0.7, 688.4);
export const ferry2 = (t: number, o: Vector3): Vector3 => { const u = shuttle(t, 13); return o.set(lerp(4, -9, u), 10.2 + 0.2 * u, lerp(771.4, 773.2, u)); };
export const ferry3 = (t: number, o: Vector3): Vector3 => { const u = shuttle(t, 12, 0.22, 0.3); return o.set(lerp(6.2, 11.4, u), 10.6 + 0.2 * u, lerp(778, 773.6, u)); };

const EARTH: V3 = [1.5, 1.3, 1.02], DARK: V3 = [0.95, 0.9, 0.86], GREEN: V3 = [1.02, 1.2, 1.05], WARM: V3 = [1.75, 1.35, 0.9], SHADE: V3 = [0.8, 0.86, 1.02];
/** centre of the 1 m thick wall colliders: they reach a little into the room, as far as the stones do */
const WALL_MID = 0.36;
type Side = 'n' | 's' | 'e' | 'w';
const TURN: Record<Side, number> = { n: 0, e: Math.PI / 2, s: Math.PI, w: -Math.PI / 2 };
interface Room { x0: number; x1: number; z0: number; z1: number; y: number; h: number }
interface Opening { side: Side; /** place along the wall in the world */ at: number; y: number; w: number; h: number }
interface Look { tone: V3; course?: number; moss?: number; bands?: number[]; ribs?: number; ribH?: number }

export function* buildZone6(g: Game): Build {
  const k = new LevelKit(g, 6), P = g.props, H = new HeartProps(g.ctx.scene, g.mats), W = new WestProps(g.ctx.scene, g.mats), w = g.world;
  const cell = (z0: number, z1: number) => k.cell((p) => p.z > z0 && p.z < z1);
  const sluice = new LeverPuzzle(2);
  const c1 = cell(585, 690), c2 = cell(610, 702), c3 = cell(630, 722), c4 = k.cell((p) => p.z > 694 && p.z < 768 || sluice.pulled[1] && p.z > 658 && p.z < 700) /* seen through the lower doors */, c5 = cell(716, 792), c6 = cell(742, 815), c7 = cell(762, 815);

  // ───── building blocks ─────
  /** one face of masonry with its colliders; `a` = turn, looks into the room */
  const face = (c: LevelKit, x: number, y: number, z: number, a: number, width: number, h: number, holes: Hole[], o: Look) => {
    const n = o.ribs ? Math.max(2, Math.round(width / o.ribs)) : 0, ribs: number[] = [];
    for (let i = 0; i < n; i++) { const p = ((i + 0.5) / n - 0.5) * width; if (holes.every((q) => Math.abs(q.a - p) > q.w / 2 + 0.9)) ribs.push(p); }
    c.put(H.wall({ w: width, h, seed: c.nextSeed(), tone: o.tone, holes, course: o.course, moss: o.moss, bands: o.bands, ribs, ribH: o.ribH }), x, y, z, a);
    const s = Math.sin(a), t = Math.cos(a);
    for (const r of cutWall(width, h, holes)) c.box(x + r.x * t + s * WALL_MID, y + r.y, z - r.x * s + t * WALL_MID, r.w, r.h, 1, { noGrab: true }, a);
    for (const p of ribs) c.box(x + p * t - s * 0.2, y + (o.ribH ?? h) / 2, z - p * s - t * 0.2, 1.7, o.ribH ?? h, 1.05, { noGrab: true }, a);
  };
  const walls = (c: LevelKit, r: Room, open: Opening[], o: Look) => {
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    for (const s of ['n', 's', 'e', 'w'] as const) {
      const along = s === 'n' || s === 's', width = along ? r.x1 - r.x0 : r.z1 - r.z0, sg = s === 'n' || s === 'w' ? 1 : -1;
      const holes = open.filter((q) => q.side === s).map((q) => ({ a: sg * (q.at - (along ? cx : cz)), y: q.y - r.y, w: q.w + 1.1, h: q.h + 0.75 }));
      face(c, s === 'e' ? r.x1 : s === 'w' ? r.x0 : cx, r.y, s === 'n' ? r.z1 : s === 's' ? r.z0 : cz, TURN[s], width, r.h, holes, o);
    }
  };
  /** corbelled vault; light falls through the holes (world x, z, width, depth) */
  const roof = (c: LevelKit, r: Room, steps: number, rise: number, inset: number, tone: V3, holes: [number, number, number, number][] = []) => {
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    c.put(H.roof({ w: r.x1 - r.x0, d: r.z1 - r.z0, steps, rise, inset, seed: c.nextSeed(), tone, holes: holes.map(([x, z, a, b]) => ({ x: x - cx, z: z - cz, w: a, d: b })) }), cx, r.y + r.h, cz);
  };
  const ray = (c: LevelKit, x: number, top: number, z: number, length: number, r: number, intensity: number, color = new Color3(1, 0.86, 0.56)) => {
    const q = createGodRay(g.ctx, { from: V(x, top, z), dir: SUN_DIR[6], length, radiusTop: r * 0.7, radiusBottom: r * 1.2, color, intensity });
    q.root.parent = c.root;
    w.onUpdate(6, (dt) => { if (c.root.isEnabled(false)) q.update(dt); });
    w.onQuality((v) => q.setQuality(v));
  };
  /** passage through the wall between two chambers, (x, z) = its middle; `across` = it runs along x */
  const portal = (c: LevelKit, x: number, y: number, z: number, width: number, height: number, depth: number, tone: V3, plain = false, across = false) => {
    c.put(H.portal({ width, height, depth, seed: c.nextSeed(), tone, plain }), x, y, z, across ? Math.PI / 2 : 0);
    const box = (a: number, cy: number, b: number, h: number) => (across ? c.box(x, cy, z + a, depth + 0.46, h, b, { noGrab: true }) : c.box(x + a, cy, z, b, h, depth + 0.46, { noGrab: true }));
    for (const s of [-1, 1]) box(s * (width / 2 + 0.5), y + height / 2, 1, height);
    box(0, y + height + 0.5, width + 2, 1);
    c.slab(x, y, z, across ? depth : width + 1.6, 0.9, across ? width + 1.6 : depth, { mat: 'wetStone', bevel: 0.02 });
  };
  const door = (c: LevelKit, x: number, y: number, z: number, width: number, height: number, depth: number, tone: V3, sign: number, seconds = 2.6): Door => {
    portal(c, x, y, z, width, height, depth, tone);
    return new Door(c, H.door({ width, height, seed: c.nextSeed(), tone, sign }), { x, y, z, width, height, depth: 0.5, seconds });
  };
  const floor = (c: LevelKit, r: Room, top = r.y) => c.slab((r.x0 + r.x1) / 2, top, (r.z0 + r.z1) / 2, r.x1 - r.x0, 1, r.z1 - r.z0, { mat: 'wetStone', wear: 0.2, shadow: false, meta: { noGrab: true } });
  /** ledge by its edges and its top */
  const ledge = (c: LevelKit, x0: number, x1: number, z0: number, z1: number, top: number, h: number, tone: V3 = EARTH, corbel?: readonly [number, number]) => {
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, a = x1 - x0, b = z1 - z0;
    if (h > 1.3) c.put(H.mass({ w: a - 0.16, h: h - 0.55, d: b - 0.16, seed: c.nextSeed(), tone, course: 1.2 }), x, top - h, z);
    c.put(H.deck({ w: a, h: Math.min(h, 0.7), d: b, seed: c.nextSeed(), tone, corbel }), x, top, z);
    c.box(x, top - h / 2, z, a, h, b, { surface: 'stone' });
  };
  /** block of masonry that grows out of the north wall high over the floor */
  const pylon = (c: LevelKit, x: number, top: number, z: number, a: number, h: number, b: number) => {
    c.put(H.mass({ w: a - 0.1, h: h - 0.3, d: b, seed: c.nextSeed(), tone: SHADE, course: 0.95, faces: 'sew' }), x, top - h, z);
    c.put(H.deck({ w: a, h: 0.5, d: b, seed: c.nextSeed(), tone: EARTH }), x, top, z);
    c.put(H.deck({ w: a, h: 0.4, d: b, seed: c.nextSeed(), tone: SHADE, corbel: [0, 1] }), x, top - h + 0.4, z);
    c.box(x, top - h / 2, z, a, h, b, { surface: 'stone' });
  };
  /** colliders of a pillar: foot, shaft, head; size = width of its head */
  const pillar = (c: LevelKit, x: number, foot: number, z: number, size: number, h: number, meta: { noGrab?: boolean; surface?: 'stone' }, head = true) => {
    const S = size / 1.5, f = S * 0.28, y1 = head ? h - f * 3 : h, part = (y0: number, top: number, a: number, m = meta) => c.box(x, foot + (y0 + top) / 2, z, a, top - y0, a, m);
    part(0, f * 2, size, { noGrab: true, surface: 'stone' }); part(f * 2, y1, S * 1.12, { noGrab: true }); if (head) part(y1, h, size);
  };
  const pier = (c: LevelKit, x: number, top: number, z: number, size: number, foot: number, tone: V3 = GREEN) => {
    c.put(H.pier({ height: top - foot, size: size / 1.5, seed: c.nextSeed(), tone }), x, foot, z);
    pillar(c, x, foot, z, size, top - foot, { surface: 'stone' });
  };
  const post = (c: LevelKit, x: number, y: number, z: number, size: number, h: number, tone: V3) => { c.put(H.pier({ height: h, size, seed: c.nextSeed(), tone }), x, y, z); pillar(c, x, y, z, size * 1.5, h, { noGrab: true }); };
  /** pan of embers */
  const pan = (c: LevelKit, x: number, y: number, z: number, size: number) => { c.put(H.pan({ size, tone: EARTH, seed: c.nextSeed() }), x, y, z); c.cyl(x, y, z, size, size * 1.1, { noGrab: true }); c.fire(x, y + size * 1.12, z, size); };
  /** stone face with fire in its mouth */
  const mouth = (c: LevelKit, x: number, y: number, z: number, a: number, r = 0.75) => {
    c.put(P.mask({ radius: r, seed: c.nextSeed() }), x - Math.sin(a) * 0.06, y, z - Math.cos(a) * 0.06, a);
    c.fire(x - Math.sin(a) * (r * 0.8 + 0.1), y - r * 0.42, z - Math.cos(a) * (r * 0.8 + 0.1), 0.3, true, false);
  };
  const glow = (x: number, y: number, z: number, intensity: number, range: number, color = new Color3(0.2, 1, 0.55)) => g.pool.add({ position: V(x, y, z), color, intensity, range, flicker: 0, enabled: true });
  /** floating slab that carries her along */
  const ferry = (c: LevelKit, size: readonly [number, number, number], path: (t: number, o: Vector3) => Vector3) => {
    const top = platform(c, H.deck({ w: size[0], h: size[1], d: size[2], seed: c.nextSeed(), tone: EARTH, keel: true }), size, path), was = top.clone();
    w.onUpdate(6, (dt) => {
      const f = g.player.feet;
      if (dt > 0 && g.player.mode === 'ground' && Math.abs(f.x - was.x) < size[0] / 2 + 0.2 && Math.abs(f.z - was.z) < size[2] / 2 + 0.2 && Math.abs(f.y - was.y) < 0.3) g.player.carry(top.x - was.x, top.y - f.y + 0.01, top.z - was.z);
      was.copyFrom(top);
    });
  };
  /** bridge of slabs that come from (dx, dy, dz) one after another; solid once all are there */
  const bridge = (c: LevelKit, parts: readonly (readonly [number, number, number, number])[], top: number, from: V3, seconds: number, h = 0.5) => {
    const vis = parts.map(([x, z, a, b]) => c.put(H.deck({ w: a, h, d: b, seed: c.nextSeed(), tone: EARTH, keel: from[1] !== 0 }), x, top, z, 0, { live: true })), n = parts.length;
    const x0 = Math.min(...parts.map((p) => p[0] - p[2] / 2)), x1 = Math.max(...parts.map((p) => p[0] + p[2] / 2)), z0 = Math.min(...parts.map((p) => p[1] - p[3] / 2)), z1 = Math.max(...parts.map((p) => p[1] + p[3] / 2));
    let body: PhysicsBody | null = null;
    const solid = (on: boolean) => { if (on === !!body) return; body?.dispose(); body = on ? c.box((x0 + x1) / 2, top - h / 2, (z0 + z1) / 2, x1 - x0, h, z1 - z0, { surface: 'stone' }) : null; };
    const show = (t: number) => vis.forEach((v, i) => { const q = 1 - Math.min(1, Math.max(0, t * (n + 1) - i) / 2); v.root.position.set(parts[i][0] + from[0] * q * q, top + from[1] * q * q, parts[i][1] + from[2] * q * q); v.root.setEnabled(q < 1); });
    const tw = new Tween(w, 6, seconds, show); tw.snap(0);
    return { out: () => tw.to(1, () => { solid(true); g.audio.play('stoneSlide', V((x0 + x1) / 2, top, (z0 + z1) / 2)); }), snap: (on: boolean) => { tw.snap(+on); solid(on); } };
  };
  /** lever at a wall; pulls number i of the puzzle */
  const lever = (c: LevelKit, x: number, y: number, z: number, a: number, label: string, ready: () => boolean, act: () => void) => {
    const l = P.lever();
    c.put(l, x, y, z, a, { live: true });
    c.box(x, y + 0.3, z, 0.6, 0.6, 0.6, { noGrab: true });
    const t = new Tween(w, 6, 0.7, (v) => l.setT(v));
    c.use({ at: V(x, y + 0.9, z), radius: 1.8, label, key: 'interact', reach: 1, enabled: ready, act: () => { t.to(1); g.audio.play('lever', V(x, y, z)); act(); } });
    return t;
  };
  const say = (text: string, seconds = 3.5) => g.bus.emit('toast', { text, seconds });
  const won = (puzzle: string, shots: Shot[], text: string) => { g.bus.emit('solved', { puzzle }); g.audio.play('solve', g.player.feet.clone()); g.saveNow(); g.cutscene(shots, () => { say(text); g.saveNow(); }); };

  yield 0.21;
  // ───── 1. shaft of light ─────
  const R1: Room = { x0: -7, x1: 7, z0: 593, z1: 611, y: 0, h: 9 };
  floor(c1, R1);
  walls(c1, R1, [{ side: 'n', at: 0, y: 0, w: 2.6, h: 3.4 }], { tone: EARTH, course: 1, bands: [5.4], ribs: 4.6, moss: 0.25 });
  roof(c1, R1, 4, 1.1, 0.95, EARTH, [[-0.6, 601, 3.2, 3.2]]);
  c1.put(H.dais({ radius: 2.6, height: 0.3, tone: EARTH, seed: 3 }), 0, 0.02, 600.6);
  ray(c1, -0.6, 17, 601, 17, 1.7, 0.9);
  c1.put(P.chain({ length: 9 }), -1.6, 17, 602.4);
  c1.put(P.rubble({ width: 8, depth: 3, count: 46, seed: 6, mat: 'wetStone' }), 1, 0, 595);
// the way she came in, buried
  for (const [x, z, a, h, q, sd] of [[-1.6, 594, 2.6, 1.9, 0.3, 4], [0.8, 593.8, 3, 3, 1.2, 9], [3, 594.1, 2.4, 1.5, 2.2, 14], [-0.3, 595.1, 1.5, 0.9, 0.8, 17], [2, 595.3, 1.3, 0.8, 1.9, 23]] as const) { c1.put(P.rock({ w: a, h, d: a * 0.85, mat: 'caveRock', seed: sd }), x, 0, z, q); c1.box(x, h * 0.4, z, a * 0.72, h * 0.8, a * 0.66, { noGrab: true }, q); }
  for (const [x, s] of [[-4.6, 7], [5, 9]] as const) c1.put(H.roots({ width: 3.4, length: 6.5, seed: s }), x, 9, 593, Math.PI);
  c1.put(H.roots({ width: 4, length: 5.5, seed: 12 }), 7, 9, 599, Math.PI / 2);
  ledge(c1, -7, -4, 603.4, 608, 2.4, 2.4);
  for (const s of [-1, 1]) pan(c1, s * 2.9, 0, 609.6, 0.45);
  mouth(c1, 7, 3.4, 606, Math.PI / 2);
  k.checkpoint('heart', HEART.x, 0, HEART.z, 0, 3, null);
  const D1 = door(c1, 0, 0, 611.8, 2.6, 3.4, 1.6, EARTH, 0);
  const entry = new LeverPuzzle(1);
  const l1 = lever(c1, -5.8, 2.4, 605.8, -Math.PI / 2, 'Użyj dźwigni', () => !entry.pulled[0], () => {
    if (!entry.pull(0)) return;
    D1.unlock();
    won('z6-entry', [{ eye: V(-3, 2.6, 603), look: V(0, 1.7, 611.4), seconds: 3.4, drift: V(1, 0, 1.4) }], 'Pierwsze wrota otwarte. Uważaj na podłogę za nimi');
  });
  w.persist('z6-entry', entry, () => { l1.snap(+entry.pulled[0]); D1.snap(entry.pulled[0]); });

  // corridor of obsidian
  const R1b: Room = { x0: -2.2, x1: 2.2, z0: 612.6, z1: 632.4, y: Y.cats, h: 7.4 };
  walls(c1, R1b, [{ side: 's', at: 0, y: 0, w: 2.6, h: 3.4 }, { side: 'n', at: 0, y: Y.cats, w: 2.6, h: 3.4 }], { tone: DARK, course: 0.85 });
  roof(c1, R1b, 2, 0.6, 0.7, DARK);
  c1.slab(0, 0, 619.9, 4.4, 1, 14.6, { mat: 'wetStone', shadow: false, meta: { noGrab: true } });
  c1.stairs(0, 0, 627.2, 4.4, 5.2, Y.cats, 0, 'wetStone');
  SPIKES.z.forEach((z, i) => spikes(c1, H.spikes({ width: 4.2, depth: SPIKES.depth, seed: i + 3 }), { x: 0, y: 0, z, width: 4.4, depth: SPIKES.depth, period: SPIKES.period, phase: i * 0.3, damage: 20 }));
  for (const [z, s] of [[614.4, 1], [618.5, -1], [622.7, 1], [628.6, -1]] as const) mouth(c1, s * 2.2, z > 627 ? 1.4 : 2.5, z, (s * Math.PI) / 2, 0.55);
  c1.put(H.skulls({ width: 1.5, rows: 2, seed: 2, tone: EARTH }), 2.2, 0, 618.5, Math.PI / 2); c1.box(1.95, 0.7, 618.5, 0.6, 1.4, 2, { noGrab: true });

  yield 0.28;
  // ───── 2. hall of the jaguars ─────
  const R2: Room = { x0: -11, x1: 11, z0: 634, z1: 658, y: Y.cats, h: 9 };
  portal(c1, 0, Y.cats, 633.2, 2.6, 3.4, 1.6, EARTH, true);
  floor(c2, R2);
  walls(c2, R2, [{ side: 's', at: 0, y: Y.cats, w: 2.6, h: 3.4 }, { side: 'n', at: -5, y: Y.cats, w: 2.8, h: 3.6 }], { tone: WARM, bands: [5.2], course: 1.2, ribs: 5.4, ribH: 9 });
  roof(c2, R2, 5, 0.95, 1.25, WARM, [[1.5, 645, 3.4, 3.4]]);
  ray(c2, 1.5, 14, 645, 17, 1.8, 0.85);
  c2.put(H.dais({ radius: 3.4, height: 0.3, tone: WARM, seed: 8 }), 0, Y.cats + 0.02, 646);
  ledge(c2, -11, -8.4, 642, 658, 0, 3, WARM); ledge(c2, 8.4, 11, 636, 652, 0, 3, WARM);
  for (const [x, z] of [[-7.4, 636.2], [7.4, 654.6], [7.4, 636.2]] as const) post(c2, x, Y.cats, z, 1.1, 9.4, WARM);
  c2.put(H.skulls({ width: 6.5, rows: 6, seed: 5, tone: EARTH }), 2.6, Y.cats, 658);
  c2.box(2.6, Y.cats + 1.8, 657.6, 7.4, 3.6, 0.9, { noGrab: true });
  c2.put(P.mask({ radius: 1.5, seed: 4 }), 2.6, 2.4, 657.8);
  pan(c2, -1.6, Y.cats, 656.4, 0.6); pan(c2, 6.8, Y.cats, 640.4, 0.5); pan(c2, -7, Y.cats, 640.6, 0.5);
  mouth(c2, -11, 2.4, 645, -Math.PI / 2, 0.8); mouth(c2, 11, 2.4, 648, Math.PI / 2, 0.8);
  c2.put(H.offerings({ radius: 1.1, count: 26, seed: 4 }), 6.9, Y.cats, 656);
  c2.put(P.vines({ width: 5, length: 5, seed: 7, count: 12 }), -11, 6, 652, -Math.PI / 2);
  c2.checkpoint('z6-jaguars', 0, Y.cats, 635.8, 0, 2.6, [1.9, -0.6]);
  const cats = c2.den({ key: 'z6-cats', kind: 'jaguar', y: Y.cats, area: { x0: -7, x1: 7, z0: 638, z1: 655.4 }, wake: 13, spots: [{ x: -9.4, z: 648, yaw: 1.6, y: 0 }, { x: 9.6, z: 645, yaw: -1.6, y: 0 }], hint: 'Jaguary skaczą z galerii. Pokonaj je albo dosięgnij dźwigni nad nimi' });
  const D2 = door(c2, -5, Y.cats, 658.8, 2.8, 3.6, 1.6, WARM, 1);
  const court = new LeverPuzzle(1);
  const openCourt = () => {
    if (!court.pull(0)) return;
    D2.unlock();
    won('z6-court', [{ eye: V(1, -0.4, 648), look: V(-5, -1.4, 658.6), seconds: 3.4, drift: V(-1.4, 0, 1.6) }], 'Droga do cysterny otwarta');
  };
  const l2 = lever(c2, -9.8, 0, 656.6, 0, 'Użyj dźwigni', () => !court.pulled[0], openCourt);
  w.persist('z6-court', court, () => { l2.snap(+court.pulled[0]); D2.snap(court.pulled[0]); });
  w.onUpdate(6, () => { if (!court.pulled[0] && g.playing() && cats.beasts.every((b) => !b.alive)) { l2.to(1); openCourt(); } });

  yield 0.34;
  // ───── 3. cistern ─────
  const R3: Room = { x0: -19, x1: 19, z0: 659.6, z1: 697, y: Y.bed, h: 21 };
  floor(c3, R3);
  walls(c3, R3, [{ side: 's', at: -5, y: Y.cats, w: 2.8, h: 3.6 }, { side: 'n', at: -6, y: Y.crypt, w: 2.6, h: 3.4 }, { side: 'w', at: 676, y: Y.crypt, w: 1.8, h: 2.6 }], { tone: GREEN, course: 1.95, moss: 0.3, bands: [16.4], ribs: 7.6, ribH: 16.2 });
  roof(c3, R3, 5, 1.1, 1.7, GREEN, [[-13, 677, 3, 3], [4, 686.5, 3.6, 3.6]]);
  ray(c3, -13, 11, 677, 27, 1.7, 0.7, new Color3(0.75, 1, 0.8)); ray(c3, 4, 11, 686.5, 27, 2, 0.9, new Color3(0.9, 1, 0.78));
  ledge(c3, -19, 15, 659.6, 664.4, Y.cats, 13, GREEN); ledge(c3, 15, 19, 659.6, 664.4, Y.cats, 13, GREEN);
  c3.stairs(17, Y.cats, 664.4, 4, 25.6, Y.bed, 0, 'wetStone');
  // masonry that carries the flight
  for (let i = 0; i < 12; i++) {
    const L = 2, z = 665.4 + i * L, h = Y.cats - Y.bed - ((Y.cats - Y.bed) * (i + 1) * L) / 25.6 - 0.35;
    if (h > 0.3) { c3.put(H.mass({ w: 3.5, h, d: L, seed: c3.nextSeed(), tone: GREEN, course: 1.4, faces: 'w' }), 17.25, Y.bed, z); c3.box(17.1, Y.bed + h / 2, z, 3.8, h, L, { noGrab: true }); }
  }
  for (const [x, top, z, s] of PIERS) pier(c3, x, top, z, s, Y.bed);
  for (const [x, top, z, s] of STEPS) pier(c3, x, top, z, s, Y.bed);
  pier(c3, ISLE.x, ISLE.top, ISLE.z, ISLE.size, Y.bed);
  for (const [x, top, z] of LOOSE) c3.collapse(x, top, z, 2.7, H.deck({ w: 1.9, h: 0.4, d: 1.9, seed: c3.nextSeed(), tone: GREEN, keel: true, glow: 0.8 }));
  for (const [x, z, h] of [[-7, 673, 10], [0, 677.6, 8], [10, 674, 11.4], [-9, 693.6, 9.6], [0.4, 670.6, 9]] as const) { c3.put(H.pier({ height: h, size: 1.5, seed: c3.nextSeed(), tone: GREEN, broken: true }), x, Y.bed, z); pillar(c3, x, Y.bed, z, 2.25, h, { noGrab: true }, false); }
  ferry(c3, [2.8, 0.6, 2.8], ferry1);
  const pool = c3.water({ center: V(0, Y.full, 678.3), width: 38, depth: 37.4, shape: 'rect', shallow: new Color3(0.06, 0.34, 0.28), deep: new Color3(0.006, 0.075, 0.07), bedDepth: 9, waveHeight: 0.03, shoreFoam: false, emissive: 0.06, flow: { x: 0.05, z: 0.04 } }, Y.bed);
  for (const x of [-4.4, 0.4]) pan(c3, x, Y.cats, 660.8, 0.5);
  pan(c3, 6.6, ISLE.top, 685.8, 0.45);
  mouth(c3, -19, -0.6, 682, -Math.PI / 2, 1); mouth(c3, 19, 0.4, 674, Math.PI / 2, 1);
  c3.put(H.roots({ width: 6, length: 9, seed: 21 }), 19, 5, 688, Math.PI / 2); c3.put(H.roots({ width: 7, length: 11, seed: 22 }), 9, 5, 697); c3.put(P.vines({ width: 6, length: 8, seed: 23, count: 14 }), -13, 5, 697);
  c3.checkpoint('z6-cistern', -9, Y.cats, 662.6, 0, 3, [2.4, -0.4]);
  c3.medkit('z6-aid1', 10, Y.cats, 661.6);
  // alcove at the bottom
  portal(c3, -19.5, Y.crypt, 676, 1.8, 2.6, 1, GREEN, true, true);
  c3.slab(-21.4, Y.crypt, 676, 2.8, 0.8, 4, { mat: 'wetStone' });
  face(c3, -22.4, Y.crypt, 676, -Math.PI / 2, 4, 3.4, [], { tone: GREEN }); face(c3, -21, Y.crypt, 677.6, 0, 3.4, 3.4, [], { tone: GREEN }); face(c3, -21, Y.crypt, 674.4, Math.PI, 3.4, 3.4, [], { tone: GREEN });
  c3.slab(-21, Y.crypt + 3.7, 676, 3.6, 0.8, 4.4, { mat: 'wetStone' });
  c3.slab(-18.3, Y.crypt - 0.2, 676, 1.4, 0.3, 2.6, { mat: 'wetStone' });
  c3.secret(8, -21.4, Y.crypt, 676);
  const D3 = door(c3, -6, Y.crypt, 697.8, 2.6, 3.4, 1.6, GREEN, 2);
  c3.stairs(-6, Y.bed, 694.6, 4, 1.2, Y.crypt, 0, 'wetStone'); c3.slab(-6, Y.crypt, 696.4, 4, 0.5, 1.2, { mat: 'wetStone' });
  // steps in the corner that stay under water until the wheel is turned, with the lever of the lower doors
  ledge(c3, 3, 7, 664.4, 668, -13.2, 2.8, GREEN); ledge(c3, 7, 10.6, 664.4, 668, -10.4, 5.6, GREEN); ledge(c3, 10.6, 14.6, 664.4, 667.6, -7.7, 8.3, GREEN);
  const wheel = W.sluiceWheel(), wx = 5.4, wz = 689.6, LOW = V(13.6, -7.7, 665.4);
  c3.put(wheel, wx, ISLE.top, wz, 0, { live: true }); c3.box(wx, ISLE.top + 0.75, wz + 0.2, 0.9, 1.5, 0.7, { noGrab: true });
  const spin = new Tween(w, 6, 2.4, (t) => wheel.setT(t));
  const drain = new Tween(w, 6, 7, (t) => pool.setLevel(lerp(Y.full, Y.low, t), lerp(9, 0.25, t)));
  const lowGlow = glow(LOW.x - 0.6, LOW.y + 2, LOW.z + 1, 22, 8);
  c3.use({
    at: V(wx, ISLE.top + 1, wz - 0.4), radius: 1.8, label: 'Zakręć kołem', key: 'interact', reach: 1, enabled: () => !sluice.pulled[0],
    act: () => {
      if (!sluice.pull(0)) return;
      spin.to(1); g.audio.play('mirrorTurn', V(wx, 0, wz));
      drain.to(1); lowGlow.enabled = true;
      won('z6-water', [{ eye: V(12, 1.5, 672), look: V(2, -7, 690), seconds: 4.6, drift: V(0, -1.4, 0) }, { eye: V(6, -4, 676), look: V(11, -9.4, 665), seconds: 3.4, drift: V(1, -0.6, -1) }], 'Woda opada. Filary prowadzą na dno, a w kącie odsłoniła się dźwignia');
    },
  });
  const l3 = lever(c3, LOW.x, LOW.y, LOW.z, Math.PI, 'Użyj dźwigni', () => sluice.pulled[0] && !sluice.pulled[1], () => {
    if (!sluice.pull(1)) return;
    D3.unlock(); lowGlow.enabled = false;
    won('z6-sluice', [{ eye: V(0, -11.5, 684), look: V(-6, -14, 697), seconds: 3.8, drift: V(-1.6, -0.6, 2) }], 'Wrota na dnie cysterny otwarte');
  });
  w.persist('z6-water', sluice, () => { const [a, b] = sluice.pulled; spin.snap(+a); drain.snap(+a); l3.snap(+b); D3.snap(b); lowGlow.enabled = a && !b; });

  yield 0.45;
  // ───── crypt of the scorpions ─────
  const R3b: Room = { x0: -13, x1: 1, z0: 698.6, z1: 711, y: Y.crypt, h: 5 };
  floor(c4, R3b);
  walls(c4, R3b, [{ side: 's', at: -6, y: Y.crypt, w: 2.6, h: 3.4 }, { side: 'n', at: -3, y: Y.crypt, w: 2.4, h: 3.2 }], { tone: DARK, course: 1 });
  roof(c4, R3b, 3, 0.7, 1.1, DARK);
  c4.put(H.skulls({ width: 6, rows: 7, seed: 31, tone: EARTH }), -13, Y.crypt, 704, -Math.PI / 2); c4.put(H.skulls({ width: 6, rows: 7, seed: 32, tone: EARTH }), 1, Y.crypt, 704, Math.PI / 2); c4.put(H.skulls({ width: 4.5, rows: 6, seed: 33, tone: EARTH }), -9, Y.crypt, 711);
  for (const [x, z, a, b] of [[-12.6, 704, 0.9, 6.9], [0.6, 704, 0.9, 6.9], [-9, 710.6, 5.4, 0.9]] as const) c4.box(x, Y.crypt + 1.9, z, a, 3.8, b, { noGrab: true });
  for (const [x, z] of [[-11.6, 700], [-0.4, 700]] as const) pan(c4, x, Y.crypt, z, 0.42);
  c4.put(H.offerings({ radius: 0.8, count: 16, seed: 9 }), -11.6, Y.crypt, 709.4);
  const crypt = c4.den({ key: 'z6-stings', kind: 'scorpion', y: Y.crypt, area: { x0: -11.4, x1: -0.6, z0: 700.4, z1: 710 }, wake: 9, spots: [{ x: -9.6, z: 707.6, yaw: 2.6 }, { x: -1.8, z: 707.2, yaw: 3.6 }], hint: 'Skorpiony pilnują przejścia. Odskakuj, gdy unoszą kolec' });
  portal(c4, -3, Y.crypt, 711.8, 2.4, 3.2, 1.6, DARK, true);
  const D4a = new Door(c4, P.bars({ width: 2.4, height: 3.2 }), { x: -3, y: Y.crypt, z: 711.8, width: 2.4, height: 3.2, seconds: 1.6 });
  const nest = new LeverPuzzle(1);
  w.persist('z6-nest', nest, () => D4a.snap(nest.pulled[0]));
  w.onUpdate(6, () => {
    if (nest.pulled[0] || !g.playing() || crypt.beasts.some((b) => b.alive)) return;
    nest.pull(0); D4a.unlock();
    won('z6-nest', [{ eye: V(-5.5, -13.6, 704), look: V(-3, -14, 711.6), seconds: 2.8, drift: V(1, 0, 1) }], 'Krata uniesiona');
  });
  const R4a: Room = { x0: -4.6, x1: -1.4, z0: 712.6, z1: 717.4, y: Y.crypt, h: 6.6 };
  walls(c4, R4a, [{ side: 's', at: -3, y: Y.crypt, w: 2.4, h: 3.2 }, { side: 'n', at: -3, y: Y.day, w: 2.4, h: 3.2 }], { tone: DARK });
  roof(c4, R4a, 1, 0.6, 0.6, DARK);
  c4.stairs(-3, Y.crypt, 712.6, 3.2, 4.8, Y.day, 0, 'wetStone');
  portal(c4, -3, Y.day, 718.2, 2.4, 3.2, 1.6, EARTH, true);

  yield 0.5;
  // ───── 4. hall of the calendar ─────
  const CZ = 732, day = Y.day, R4: Room = { x0: -13, x1: 13, z0: 719, z1: 745, y: day, h: 9.6 };
  floor(c4, R4);
  const L4: Look = { tone: EARTH, bands: [7.4], ribs: 5.4, course: 1.2, moss: 0.05 };
  face(c4, 0, day, 745, 0, 16, R4.h, [{ a: 0, y: 0, w: 3.5, h: 3.95 }], L4);
  face(c4, 0, day, 719, Math.PI, 16, R4.h, [{ a: 3, y: 0, w: 3.5, h: 3.95 }], L4);
  face(c4, 13, day, CZ, Math.PI / 2, 16, R4.h, [], L4); face(c4, -13, day, CZ, -Math.PI / 2, 16, R4.h, [], L4);
  for (const a of [0.25, 0.75, 1.25, 1.75]) face(c4, Math.sin(a * Math.PI) * 14.85, day, CZ + Math.cos(a * Math.PI) * 14.85, a * Math.PI, 7.07, R4.h, [], { tone: EARTH, bands: [7.4], course: 1.2 });
  roof(c4, R4, 7, 0.95, 1.2, EARTH, [[-1, 731, 4, 4]]);
  ray(c4, -1, 4, 731, 17, 2.2, 1);
  c4.put(H.dais({ radius: 4, height: 0.3, tone: WARM, seed: 13 }), 0, day + 0.02, CZ);
  const cal = H.calendar({ seed: 5, tone: EARTH });
  const D4 = new Door(c4, cal, { x: 0, y: day, z: 745, width: 6.2, height: 6.4, depth: 1.1, seconds: 4.2 });
  portal(c4, 0, day, 745.8, 2.4, 3.2, 1.6, DARK, true);
  const stone = new CalendarPuzzle(CALENDAR.signs, CALENDAR.goal, CALENDAR.start), drawn = [0, 0, 0];
  const posts = POSTS.map(([x, z], i) => {
    const h = H.handle({ dots: i + 1, tone: EARTH });
    c4.put(h, x, day, z, 0, { live: true }); c4.box(x, day + 0.5, z, 0.9, 1, 0.9, { noGrab: true });
    c4.use({
      at: V(x, day + 1, z - 0.3), radius: 1.6, label: ['Obróć pierścień zewnętrzny', 'Obróć pierścień środkowy', 'Obróć pierścień wewnętrzny'][i], key: 'interact', reach: 0.7, enabled: () => !stone.done,
      act: () => {
        if (!stone.turn(i)) return;
        g.audio.play('mirrorTurn', V(x, day + 1, z)); g.audio.play('stoneSlide', V(0, day + 3, 744), 0.5, 1.2);
        g.saveNow();
        if (!stone.done) return;
        roll = 1.4;
      },
    });
    return h;
  });
  let roll = 0;
  const wheelShot = () => { D4.unlock(); won('z6-days', [{ eye: V(-3.4, day + 2.6, 733), look: V(0.6, day + 3, 745), seconds: 5.4, drift: V(1.4, 0, 1) }], 'Dni się zgadzają. Kalendarz odsunął się z przejścia'); };
  w.onUpdate(6, (dt) => {
    for (let i = 0; i < 3; i++) {
      const d = stone.steps[i] - drawn[i];
      if (!d) continue;
      drawn[i] = Math.abs(d) < 0.01 ? stone.steps[i] : drawn[i] + Math.sign(d) * Math.min(Math.abs(d), dt * 1.3);
      cal.setRing(i, drawn[i]); posts[i].setTurn(drawn[i]);
    }
    if (roll > 0 && (roll -= dt) <= 0) wheelShot();
  });
  w.persist('z6-days', stone, () => { roll = 0; stone.steps.forEach((v, i) => { drawn[i] = v; cal.setRing(i, v); posts[i].setTurn(v); }); D4.snap(stone.done); });
  ([[-12.7, 729, -Math.PI / 2], [12.7, 735, Math.PI / 2], [5, 719.3, Math.PI]] as const).forEach(([x, z, a], i) => {
    c4.put(H.stele({ sign: CALENDAR.goal[i], dots: i + 1, tone: DARK }), x, day, z, a);
    c4.box(x, day + 1.35, z, i < 2 ? 0.8 : 1.9, 2.7, i < 2 ? 1.9 : 0.8, { noGrab: true });
    for (const s of [-1, 1]) if (i < 2 || s > 0) c4.brazier(x - Math.sin(a) * 0.7 + (i === 2 ? s * 2.5 : 0), day, z - Math.cos(a) * 0.7 + (i === 2 ? 0 : s * 2.5), 0.34, true);
  });
  for (const s of [-1, 1]) pan(c4, s * 7.2, day, 742.6, 0.6);
  c4.put(H.roots({ width: 5, length: 7, seed: 41 }), -10.5, day + 9.6, CZ + 10.5, -Math.PI / 4); c4.put(H.offerings({ radius: 1.2, count: 30, seed: 17 }), 10, day, 724.6);
  c4.checkpoint('z6-calendar', -3, day, 721.4, 0, 2.8, [-1.9, 0]);
  c4.medkit('z6-aid2', -9.6, day, 723.4);

  yield 0.6;
  // ───── 5. climbing shaft ─────
  const R5: Room = { x0: -9, x1: 9, z0: 746.6, z1: 764, y: day, h: 27.4 }, CAT = { x0: -5.7, x1: 4.6, top: 0.4 };
  floor(c5, R5);
  walls(c5, R5, [{ side: 's', at: 0, y: day, w: 2.4, h: 3.2 }, { side: 'n', at: 6.2, y: Y.top, w: 2.6, h: 3.4 }], { tone: SHADE, course: 1.75, moss: 0.35, bands: [8, 21] });
  roof(c5, R5, 3, 1, 1.4, SHADE, [[0.6, 755, 4.6, 4.6]]);
  ray(c5, 0.6, 18, 755, 31, 2.6, 1, new Color3(0.85, 1, 0.86));
  c5.den({ key: 'z6-cats2', kind: 'jaguar', y: day, area: { x0: -4, x1: 8, z0: 749, z1: 762.6 }, wake: 11, spots: [{ x: 6, z: 760.6, yaw: 3.6 }, { x: -3, z: 757.6, yaw: 2.8 }], hint: 'W szybie też czekają jaguary' });
  ledge(c5, -9, -5, 760, 764, -9.9, 2.8, SHADE);
  ledge(c5, -9, -5.6, 753.4, 760, -7.1, 5.6, SHADE);
  ledge(c5, -9, -5.6, 746.6, 753.4, -2, 10.7, SHADE);
  c5.vines(-7.3, 753.4, 0, 1, 1.4, -6.5, -2);
  c5.put(H.deck({ w: CAT.x1 - CAT.x0, h: 0.4, d: 0.44, seed: 71, tone: EARTH }), (CAT.x0 + CAT.x1) / 2, CAT.top, 746.82); c5.box((CAT.x0 + CAT.x1) / 2, CAT.top - 0.2, 746.82, CAT.x1 - CAT.x0, 0.4, 0.44, { surface: 'stone' });
  ledge(c5, 3.2, 9, 746.6, 751.2, -1.7, 11, SHADE);
  c5.checkpoint('z6-shaft', 6.2, -1.7, 748.8, 0, 2.4, [1.9, -1.2]);
  /** serpent that slides out of the wall x = wall towards -s */
  const snake = (top: number, z: number, i: number, wall: number, s: 1 | -1) => {
    const REACH = 2.5, vis = P.serpent({ reach: REACH, seed: 60 + i + wall });
    c5.put(vis, wall, top, z, (-s * Math.PI) / 2, { live: true });
    const body = c5.moving('box', V(wall, top - 0.45, z), V(REACH, 0.9, 1.9), PhysicsMotionType.ANIMATED, { surface: 'stone', noGrab: true });
    body.disablePreStep = false;
    const n = body.transformNode.position; let was = 1;
    w.onUpdate(6, () => {
      const t = headReach(w.time, HEAD_PERIOD, i), out = REACH * t;
      n.x = wall + s * (REACH / 2 - out); vis.root.position.x = wall + s * (REACH - out - 0.12);
      if ((was < 0.02) !== (t < 0.02) && Vector3.DistanceSquared(g.player.feet, n) < 200) g.audio.play('stoneSlide', n, 0.4);
      was = t;
    });
  };
  SNAKES.forEach(([top, z], i) => snake(top, z, i, 9, 1));
  ledge(c5, -1, 5.2, 760.6, 764, 2.9, 0.7, EARTH, [0, 1]);
  c5.medkit('z6-aid3', 1, 2.9, 763);
  // over to the west side, two more serpents, then between two walls of creepers up to the pylon
  for (const [x, top, z] of MID) c5.collapse(x, top, z, 2.7, H.deck({ w: 1.9, h: 0.4, d: 1.9, seed: c5.nextSeed(), tone: EARTH, keel: true, glow: 0.8 }));
  ledge(c5, -9, -5.6, 748.6, 753.6, 3.8, 1.2, EARTH, [-1, 0]);
  SNAKES2.forEach(([top, z], i) => snake(top, z, i, -9, -1));
  ledge(c5, -9, -6.4, 761.2, 764, 5.4, 1, EARTH, [-1, 0]);
  pylon(c5, -5.4, 11.4, 762.4, 2, 10.6, 3.2);
  c5.vines(-9, 762.6, 1, 0, 1.2, 5.8, 9.4);
  c5.vines(-6.4, 762.6, -1, 0, 1.2, 8.2, 11.4);
  pylon(c5, 0.8, 9, 762.3, 3.6, 3.2, 3.4);
  ledge(c5, 3.6, 9, 760.6, 764, Y.top, 1, EARTH, [0, 1]);
  for (const [x, top, z] of HIGH) c5.collapse(x, top, z, 2.7, H.deck({ w: 1.9, h: 0.4, d: 1.9, seed: c5.nextSeed(), tone: EARTH, keel: true, glow: 0.8 }));
  ledge(c5, 3, 9, 746.6, 749.4, 10.6, 1.2, EARTH, [0, -1]);
  for (const [x, y, z, a] of [[-9, -4.6, 758, -Math.PI / 2], [1, -0.6 + 3.4, 746.6, Math.PI], [9, 6, 752, Math.PI / 2], [-9, 5, 756, -Math.PI / 2], [1.6, 13.6, 764, 0]] as const) mouth(c5, x, y, z, a, 0.8);
  pan(c5, 4, day, 757, 0.5); pan(c5, 3.8, 10.6, 747.4, 0.35);
  c5.put(H.roots({ width: 5, length: 16, seed: 51 }), -2, 14.6, 746.6, Math.PI); c5.put(P.vines({ width: 5, length: 9, seed: 52, count: 12 }), -9, 14, 752, -Math.PI / 2);
  const D5 = door(c5, 6.2, Y.top, 764.8, 2.6, 3.4, 1.6, SHADE, 3);
  const span = bridge(c5, [0, 1, 2, 3].map((i) => [8, 750.8 + i * 2.8, 2, 2.78] as const), Y.top + 0.2, [2.4, 0, 0], 2.6);
  const peak = new LeverPuzzle(1);
  const l5 = lever(c5, 7.4, 10.6, 747.4, Math.PI, 'Użyj dźwigni', () => !peak.pulled[0], () => {
    if (!peak.pull(0)) return;
    D5.unlock(); span.out();
    won('z6-peak', [{ eye: V(1, 13, 752), look: V(6.4, 11.4, 763), seconds: 4, drift: V(1, 0, 1) }], 'Wrota nad szybem otwarte, a ze ściany wysunęła się kładka');
  });
  w.persist('z6-peak', peak, () => { l5.snap(+peak.pulled[0]); D5.snap(peak.pulled[0]); span.snap(peak.pulled[0]); });

  yield 0.71;
  // ───── 6. abyss ─────
  const R6: Room = { x0: -17, x1: 17, z0: 765.6, z1: 789, y: -4, h: 22 };
  floor(c6, R6);
  walls(c6, R6, [{ side: 's', at: 6.2, y: Y.top, w: 2.6, h: 3.4 }, { side: 'n', at: 4.4, y: Y.heart, w: 2.6, h: 3.4 }], { tone: SHADE, course: 1.95, ribs: 6.6, ribH: 22, bands: [18.6] });
  roof(c6, R6, 5, 1, 1.5, SHADE, [[-3.6, 777, 3, 3], [12, 777, 2.6, 2.6]]);
  ray(c6, -3.6, 23, 777, 27, 1.8, 0.8, new Color3(0.8, 0.95, 1)); ray(c6, 12, 23, 777, 27, 1.5, 0.6, new Color3(0.8, 0.95, 1));
  for (const [x, z, s] of [[-10, 784, 2.6], [-3, 770, 2.2], [6, 785, 3], [13, 768.6, 2.4], [1, 781, 1.8], [-14.6, 774, 2]] as const) c6.put(P.crystalCluster({ size: s, color: JADE.scale(1.4), seed: c6.nextSeed() }), x, -4.1, z);
  glow(-6, -1, 780, 60, 16); glow(9, -1, 776, 60, 16);
  ledge(c6, 2.4, 10, 765.6, 769, Y.top, 1.2, EARTH, [0, -1]);
  c6.checkpoint('z6-abyss', 6.2, Y.top, 767.4, 0, 2.6, [2.6, 0]);
  c6.brazier(3.2, Y.top, 766.4, 0.34, true);
  ferry(c6, [2.8, 0.6, 2.8], ferry2);
  pier(c6, -9.4, SWING.y, 778, 4.6, -4, SHADE);
  pier(c6, -14.8, 10.4, 768.6, 3, -4, SHADE);
  c6.secret(9, -15.2, 10.4, 768.2, false);
  pier(c6, 2, SWING.y, 778, 3.6, -4, SHADE);
  c6.medkit('z6-aid4', -10.6, SWING.y, 779.2);
  const pivot = SWING.y + 0.22 + SWING.length;
  SWING.x.forEach((x, i) => {
    const b = P.blade({ length: SWING.length });
    c6.put(b, x, pivot, SWING.z, Math.PI / 2, { live: true });
    c6.slab(x, pivot + 1, SWING.z, 0.9, 0.9, 1.6, { mat: 'relief', meta: { noGrab: true } });
    for (const s of [-0.5, 0.5]) c6.put(P.chain({ length: 5.6 }), x, pivot + 6.6, SWING.z + s);
    let last = 0;
    w.onUpdate(6, () => {
      const a = bladeAngle(w.time, SWING.period, i * 0.3), f = g.player.feet;
      b.root.rotation.z = a;
      if (last * a < 0 && Vector3.DistanceSquared(f, V6.set(x, SWING.y, SWING.z)) < 260) g.audio.play('bladeWhoosh', V6.clone());
      last = a;
      if (g.playing() && bladeHits(V6.set(SWING.z - f.z, f.y, f.x), pivot, x, a, SWING.length)) g.setback('ostrze', 25);
    });
  });
  ferry(c6, [2.8, 0.6, 2.8], ferry3);
  ledge(c6, 13.4, 17, 773, 779, 10.8, 1.2, EARTH, [1, 0]);
  c6.checkpoint('z6-islet', 15.4, 10.8, 774.8, 0, 1.8, [1.1, -1.2]);
  c6.brazier(16.4, 10.8, 778.2, 0.34, true);
  for (const [x, top, z] of CLIFF) c6.collapse(x, top, z, 2.7, H.deck({ w: 1.9, h: 0.4, d: 1.9, seed: c6.nextSeed(), tone: EARTH, keel: true, glow: 0.8 }));
  ledge(c6, 1.6, 7, 784.6, 789, Y.heart, 1.2, EARTH, [0, 1]);
  for (const s of [-1, 1]) mouth(c6, 4.4 + s * 3.4, 13.4, 789, 0, 0.8);
  const spans = new LeverPuzzle(2);
  const tongues = [bridge(c6, [0, 1, 2].map((i) => [-6 + i * 2.44 + 0.12, 778, 2.42, 2] as const), SWING.y, [0, -12, 0], 2.8), bridge(c6, [0, 1].map((i) => [15.4, 780.2 + i * 2.4, 2.4, 2.38] as const), 10.8, [0, -12, 0], 2.4)];
  const gems = [GEMS.a, GEMS.b].map((at, i) => {
    const v = P.crystalTarget({ color: new Color3(0.1, 1, 0.5), size: 0.8 });
    c6.put(v, at.x, at.y, at.z, 0, { live: true }); c6.put(P.chain({ length: 18.4 - at.y }), at.x, 18.8, at.z);
    const light = glow(at.x, at.y, at.z - 0.6, 14, 7);
    const t = {
      zone: 6 as const, at, radius: 0.85, alive: true,
      hit: () => {
        if (!spans.pull(i)) return;
        t.alive = light.enabled = false; v.setBroken(true);
        g.audio.play('crystalBreak', at); g.fx.shatter(at, new Color3(0.1, 1, 0.5));
        tongues[i].out();
        won('z6-spans', [i ? { eye: V(11, 13.4, 775), look: V(15, 10.4, 783), seconds: 3.2, drift: V(0, 0, 1) } : { eye: V(-8, 13.6, 771), look: V(-3, 10.2, 778.4), seconds: 3.6, drift: V(1.4, 0, 0) }], i ? 'Z przepaści wstał drugi most. Dźwignia otworzy wrota tylko na chwilę' : 'Z przepaści wstał most. Przejdź między ostrzami');
      },
    };
    w.targets.push(t);
    return { t, light, v };
  });
  w.persist('z6-spans', spans, () => spans.pulled.forEach((p, i) => { gems[i].t.alive = gems[i].light.enabled = !p; gems[i].v.setBroken(p); tongues[i].snap(p); }));
  const D6 = door(c6, 4.4, Y.heart, 789.8, 2.6, 3.4, 1.6, WARM, 4, 1.4);
  const pass = new TimedPass(DOOR_TIME);
  const l6 = lever(c6, 16.2, 10.8, 776.6, Math.PI / 2, 'Użyj dźwigni', () => !pass.open, () => {
    if (!pass.start()) return;
    D6.unlock(); say('Wrota zamkną się za kilkanaście sekund. Biegnij!', 3);
  });
  w.onUpdate(6, (dt) => {
    const e = pass.update(dt);
    if (e === 'tick') g.audio.play('button', D6AT, pass.left < 4 ? 1 : 0.6, pass.left < 4 ? 1.4 : 1);
    if (e === 'shut') { D6.lock(); l6.to(0); say('Wrota się zamknęły. Dźwignia znów działa'); }
    if (pass.left > 0 && g.player.feet.z > 789.4 && pass.pass()) { g.bus.emit('solved', { puzzle: 'z6-pass' }); g.audio.play('solve', D6AT); say('Zdążyłaś. Wrota już się nie zamkną'); g.saveNow(); }
  });
  w.persist('z6-pass', pass, () => { l6.snap(+pass.passed); D6.snap(pass.passed); });

  yield 0.85;
  // ───── 7. heart of the pyramid ─────
  const R7: Room = { x0: -13, x1: 13, z0: 790.6, z1: 811.4, y: Y.heart, h: 10 }, hy = Y.heart, MAP = V(0, hy + 2.7, 808.4);
  floor(c7, R7);
  walls(c7, R7, [{ side: 's', at: 4.4, y: hy, w: 2.6, h: 3.4 }], { tone: WARM, course: 1.25, ribs: 4.4, ribH: 10, bands: [4.4] });
  roof(c7, R7, 6, 0.95, 1.3, WARM, [[-0.9, 800, 3.4, 3.4]]);
  ray(c7, -0.9, 27, 800, 17, 1.8, 0.9);
  c7.put(H.dais({ radius: 6.4, height: 0.3, tone: WARM, seed: 71 }), 0, hy + 0.02, 799.6);
  const stoneHeart = H.heart({ size: 2.6, chains: 7 });
  c7.put(stoneHeart, 0, hy + 7.4, 800, 0, { live: true });
  const pulse = glow(0, hy + 6, 800, 60, 20, new Color3(1, 0.42, 0.12));
  w.onUpdate(6, () => { const u = (w.time % 1.5) / 1.5, v = Math.exp(-((u - 0.12) ** 2) / 0.004) + 0.65 * Math.exp(-((u - 0.34) ** 2) / 0.006); stoneHeart.beat(v); pulse.intensity = 45 + 75 * v; });
  ledge(c7, -4.4, 4.4, 806.6, 811.4, hy + 1.2, 1.2, WARM); c7.stairs(0, hy, 804.2, 4, 2.4, hy + 1.2, 0, 'wetStone');
  c7.put(P.pedestal({ height: 0.9, radius: 0.5 }), MAP.x, hy + 1.2, MAP.z); c7.cyl(MAP.x, hy + 1.2, MAP.z, 0.5, 0.9, { noGrab: true });
  c7.put(P.mask({ radius: 1.9, seed: 77 }), 0, hy + 5.4, 811.3);
  for (const s of [-1, 1]) { pan(c7, s * 3.6, hy + 1.2, 810, 0.55); pan(c7, s * 10.8, hy, 793, 0.6); c7.put(H.offerings({ radius: 1.6, count: 46, seed: 80 + s }), s * 7, hy, 809.4); post(c7, s * 11.6, hy, 800.4, 1.1, 10, WARM); c7.put(H.skulls({ width: 3.4, rows: 4, seed: 90 + s, tone: EARTH }), s * 13, hy, 805.6, (s * Math.PI) / 2); c7.box(s * 12.6, hy + 1.2, 805.6, 0.9, 2.4, 4.2, { noGrab: true }); }
  c7.checkpoint('z6-guard', 4.4, hy, 791.9, 0, 1.7, [1.9, 0]);
  c7.medkit('z6-aid5', -10.6, hy, 796.4);
  const guard = c7.den({ key: 'z6-boss', kind: 'sentinel', y: hy, area: { x0: -9.6, x1: 9.6, z0: 793.2, z1: 803.6 }, wake: 11, spots: [{ x: 0, z: 802, yaw: Math.PI }], name: 'Strażnik Serca', hint: 'Kamienny strażnik uderza w podłogę: przeskocz falę i strzelaj, gdy podnosi ręce' });
  const map = H.map(), cage = P.cage({ radius: 0.85, height: 2.2 }), cageAt = V(MAP.x, hy + 1.2, MAP.z);
  c7.put(map, MAP.x, MAP.y, MAP.z, 0, { live: true }); c7.put(cage, cageAt.x, cageAt.y, cageAt.z, 0, { live: true });
  w.onUpdate(6, (dt) => map.update(dt));
  const mapLight = glow(MAP.x, MAP.y + 0.4, MAP.z - 0.9, 26, 7, new Color3(1, 0.76, 0.3)); void mapLight;
  let bars: PhysicsBody | null = null;
  const lift = new Tween(w, 6, 1.6, (t) => cage.setOpen(t)), pen = (on: boolean) => { bars?.dispose(); bars = on ? c7.cyl(cageAt.x, cageAt.y, cageAt.z, 0.9, 2.2, { noGrab: true }) : null; };
  const crown = new LeverPuzzle(1);
  w.persist('z6-crown', crown, () => { lift.snap(+crown.pulled[0]); pen(!crown.pulled[0]); });
  pen(true);
  w.onUpdate(6, () => {
    if (crown.pulled[0] || !g.playing() || guard.beasts.some((b) => b.alive)) return;
    crown.pull(0); lift.to(1, () => pen(false)); g.audio.play('gateOpen', cageAt);
    won('z6-crown', [{ eye: V(2.6, hy + 3.2, 802.6), look: V(0, hy + 2.4, 808.4), seconds: 3.8, drift: V(-1, 0, 1) }], 'Strażnik padł. Złota mapa jest twoja');
  });
  c7.use({ at: MAP, radius: 2, label: 'Weź złotą mapę', key: 'interact', reach: 0.9, enabled: () => crown.pulled[0], act: () => { g.fx.pickup(MAP); g.audio.play('secret'); g.travel(7); } });

  yield 0.92;
  // ───── what to do next ─────
  const L1 = V(-5.8, 3.3, 605.8), WHEEL = V(wx, ISLE.top + 1, wz), IN = V(0, -2, 636), CATS = V(-2, -2, 648), GATE2 = V(-5, -1.6, 660), GATE3 = V(-6, -14, 698), LEVER3 = V(LOW.x, LOW.y + 1, LOW.z), NEST = V(-5.7, -14.8, 705), UP4 = V(-3, -11.5, 720), SHAFT = V(0, -11.5, 748), REST = V(6.2, -0.8, 748.8), PEAK = V(7.4, 11.6, 747.6), TOP5 = V(6.2, 11.4, 765), LEVER6 = V(16, 11.8, 776.6), ARENA6 = V(0, hy + 1.6, 799), HANDLES = POSTS.map(([x, z]) => V(x, day + 1, z)), I1 = V(-9.4, 11.6, 778), I2 = V(2, 11.6, 778);
  w.goal(6, () => {
    const p = g.player.feet;
    if (!entry.pulled[0]) return L1;
    if (!court.pulled[0]) return p.z < 634 ? IN : CATS;
    if (!sluice.pulled[0]) return p.z < 659 ? GATE2 : WHEEL;
    if (!sluice.pulled[1]) return LEVER3;
    if (!nest.pulled[0]) return p.z < 698 ? GATE3 : NEST;
    if (!stone.done) return p.z < 719 ? UP4 : HANDLES[Math.max(0, [2, 1, 0].find((i) => stone.shown(i) !== CALENDAR.goal[i]) ?? 0)];
    if (!peak.pulled[0]) return p.z < 747 ? SHAFT : p.y < -2.2 ? REST : PEAK;
    if (p.z < 765) return TOP5;
    if (!spans.pulled[0]) return p.x < -6 ? GEMS.a : I1;
    if (!pass.passed) return spans.pulled[1] ? LEVER6 : p.x > 12 ? GEMS.b : p.x < -1 ? I2 : LEVER6;
    return crown.pulled[0] ? MAP : ARENA6;
  });
  for (const c of [c1, c2, c3, c4, c5, c6, c7, k]) yield* c.finalize();
}
const V6 = new Vector3(), D6AT = V(4.4, 12, 789.8);
