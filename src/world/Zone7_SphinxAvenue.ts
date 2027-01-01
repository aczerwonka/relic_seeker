import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { noise3, smooth, thinOut } from '../assets/Geometry';
import { EgyptProps } from '../assets/props/egypt';
import type { PropPart } from '../assets/PropsBuilder';
import { ferry, GuardPuzzle, makeSunCourt, TimedGate } from '../gameplay/DesertPuzzles';
import { LeverPuzzle } from '../gameplay/PuzzleSystem';
import { Tween } from './anim';
import { LevelKit } from './LevelKit';
import { Door, raft } from './Mechanics';
import type { Game } from './World';
import type { Build } from './Stages';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const DESERT = V(0, 0.05, 840);

// ───── places the bot needs too ─────
/** stone guards of the avenue: x, y, z of their feet */
export const GUARDS = [[10.4, 0, 885.3], [-12.2, 4.3, 902.2], [-4.4, 0, 911.5]] as const;
/** they start like this and have to look at the pyramids, the water, the temple */
export const GUARD_START = [2, 3, 1] as const, GUARD_WANT = [3, 1, 0] as const;
/** quicksand: everything but the ruins in it swallows her */
export const FIELD = { z0: 924.6, z1: 957.4, y: -1 };
/** broken columns at the start of the crossing: x, top, z */
export const STUMPS = [[-2.4, 0.3, 928.2], [-5.6, 0.8, 931.6]] as const;
export const SHAKY = [[-1.6, 0.9, 934.4], [2.4, 1.1, 936.6]] as const;
/** way to the buried shrine */
export const SIDE = [[-10.4, 1.1, 932.8], [-14.4, 1.5, 936]] as const;
/** the boat of the sun drifts from the slabs to the island and back */
export const BOAT = { x0: 2.6, x1: 9.3, y: -0.1, z: 943.2, period: 13, rest: 1.8, phase: 0 };
/** stones that the island lever lifts out of the sand */
export const STONES = [[9.2, 0.9, 949.4], [4, 1.3, 951.6], [-0.8, 1.7, 949.2], [-4.6, 1.2, 953.2]] as const;
/** flat roof slabs that travel over the sunken halls */
export const SLED = { x0: 5.4, x1: 12.6, y: 7.7, z: 1022.6, period: 11, rest: 1.5, phase: 0 };
export const SHUTTLE = { x0: -2.4, x1: 2.4, y: 12.5, z: 1029.6, period: 7, rest: 1, phase: 0 };
export const boatX = (t: number) => BOAT.x0 + (BOAT.x1 - BOAT.x0) * ferry(t, BOAT.period, BOAT.rest, BOAT.phase);
export const sledX = (t: number) => SLED.x1 + (SLED.x0 - SLED.x1) * ferry(t, SLED.period, SLED.rest, SLED.phase);
export const shuttleX = (t: number) => SHUTTLE.x0 + (SHUTTLE.x1 - SHUTTLE.x0) * ferry(t, SHUTTLE.period, SHUTTLE.rest, SHUTTLE.phase);
/** sunken halls behind the court, full of sand */
const HALLS = { x: 18.8, z0: 1015.6, z1: 1030.8, y: 0.4 };
/** the great pylon and the terrace of the tomb */
const PY = { z: 978, h: 18 }, TOP = 12;
/** grating on top of the great pylon */
const GRATE = 3, GRATE_Z = 980.62;
const GATE_TIME = 20, BEAM_Y = 1.6;
const POOL = { x: 19.6, z: 905, r: 3.8 };

// ───── the desert ─────
const WIDTH: readonly (readonly [number, number])[] = [[820, 6.8], [836, 7.4], [858, 8.6], [866, 9.4], [871, 15], [878, 17], [912, 17], [917, 15.5], [922, 22], [958, 22.5], [964, 24], [981, 23.5], [985, 22.5], [1062, 22.5]];
/** half width of the level floor of the valley */
const half = (x: number, z: number): number => {
  let i = 1; while (i < WIDTH.length - 1 && WIDTH[i][0] < z) i++;
  const [a, p] = WIDTH[i - 1], [b, q] = WIDTH[i], t = smooth(a, b, z);
  return p + (q - p) * t + (x > 0 ? 9 * smooth(894, 900, z) * smooth(915, 909, z) : 0);
};
/** sand blown against walls and stones: x, z, radius, height */
const DRIFTS: readonly (readonly [number, number, number, number])[] = [
  [-7, 865.6, 3.4, 1.5], [7.4, 865.4, 3, 1.1], [7, 872, 4, 1.2], [-13.6, 879, 3.6, 1.6], [13.8, 889, 3.8, 1.7], [4.6, 892, 2.6, 0.9], [-4, 897, 3, 1], [-13.4, 912.8, 3.6, 1.5], [11.8, 914.4, 3.4, 1.4],
  [-18, 972.4, 5, 2.2], [19.5, 971, 5, 1.9], [-8.6, 962, 3.2, 0.7], [-17.4, 984.6, 3.4, 1.5], [17.4, 1005.4, 3.6, 1.6], [16.8, 985, 3, 1], [-17, 1004.6, 3, 1.1],
];
const inField = (z: number) => z > FIELD.z0 && z < FIELD.z1;
const inPool = (x: number, z: number) => Math.hypot(x - POOL.x, z - POOL.z) < POOL.r;
export const ground7 = (x: number, z: number): number => {
  const n = noise3(x * 0.07, 3, z * 0.07), fine = noise3(x * 0.31, 5, z * 0.31), ax = Math.abs(x);
  if (z > 992.4 && z < 1004.6 && x > 19 && x < 31) return -0.4; // chapel
  if (z > 1009 && ax < 21.4) return -2.6;
  let d = ax - half(x, z) + n * 1.3 * smooth(4, 12, ax);
  if (z < 838) d = Math.max(d, 835.4 - z + n);
  if (inField(z) && d < 1.3) return -2.7;
  if (inPool(x, z)) return -1.25;
  const low = x < 0 && z < 930 ? smooth(868, 880, z) * smooth(930, 916, z) : 0, crest = (11.5 - 6.6 * low) + 3 * n + 1.6 * fine;
  const slope = d <= 0 ? 0 : Math.min(1.75 * d, crest + 0.16 * Math.max(0, d - crest / 1.75));
  let y = -0.07 + 0.11 * fine + 0.06 * n + 0.8 * smooth(-3.6, 0, d) + slope;
  if (d < 0) y = Math.max(y, 0.55 * (noise3(x * 0.17, 12, z * 0.17) - 0.2));
  if (d < 0) for (const [a, b, r, h] of DRIFTS) { const q = Math.hypot(x - a, z - b) / r; if (q < 1) y = Math.max(y, h * (1 - q * q) ** 1.5 - 0.1); }
  return y;
};
/** sand to the horizon: long ridges with a sharp crest, sunk under the valley itself */
const erg = (x: number, z: number): number => {
  const u = x * 0.017 + noise3(x * 0.004, 7, z * 0.004) * 2.2 + z * 0.004, saw = u - Math.floor(u), ridge = saw < 0.72 ? saw / 0.72 : (1 - saw) / 0.28;
  const near = smooth(150, 46, Math.max(Math.abs(x), Math.abs(z - 940) - 90));
  return (3 + 15 * ridge * ridge * (0.55 + 0.45 * noise3(x * 0.006, 1, z * 0.006))) * (1 - near) - 6 * near;
};

export function* buildZone7(g: Game): Build {
  const all = new LevelKit(g, 7), w = g.world, seed = () => all.nextSeed();
  // walls and the great pylon part the stage: what lies behind them is drawn only from near by, through an open gate or from high up
  const gap = (p: Vector3): boolean => p.z < 1010 && Math.abs(p.x) < 2.6 + (p.z - 978) * 0.8;
  const canyon = all.cell((p) => p.z < 926 || p.y > 13), fore = all.cell((p) => p.z < 962 || p.y > 13), field = all.cell((p) => (p.z > 899 || p.y > 3.6) && (p.z < 983 || p.y > 13 || (great.open && gap(p))));
  const rear = all.cell((p) => p.z > 976 || p.y > 12.5 || (great.open && p.z > 925 && Math.abs(p.x) < 2.6 + (978 - p.z) * 0.8)), roofs = all.cell((p) => p.z > 1003 || p.y > 12.5), inner = all.cell((p) => p.z > 986 && p.z < 1010.5 && p.y < 8);
  /** the part being built */
  let k = all;
  const rate = g.ctx.headless ? 0 : g.ctx.plain ? 1 : { mini: 1, safe: 1, low: 0.55, balanced: 0.25, ultra: 0 }[g.ctx.quality];
  const P = lean(g.props, rate), E = lean(new EgyptProps(g.ctx.scene, g.mats), rate);
  const toast = (text: string, seconds = 4) => g.bus.emit('toast', { text, seconds });

  // ───── building blocks ─────
  /** painted wall, y = its foot */
  const wall = (x: number, y: number, z: number, a: number, h: number, d: number, faces?: string, body = true, plain = false): void => {
    k.put(E.glyphWall({ w: a, h, d, seed: seed(), faces, plain }), x, y + h / 2, z);
    if (body) k.wall(x, y + h / 2, z, a, h, d);
  };
  /** masonry with a walkable, graspable top */
  const stone = (x: number, top: number, z: number, a: number, h: number, d: number): void => {
    k.put(P.block(a, h - 0.34, d, { mat: 'templeStone', seed: seed() }), x, top - (h + 0.34) / 2, z);
    const n = Math.max(1, Math.round(a / 4.2)), m = Math.max(1, Math.round(d / 4.2)); // paved on top
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) k.put(P.block((a + 0.24) / n - 0.03, 0.36, (d + 0.24) / m - 0.03, { mat: 'templeStone', seed: seed(), bevel: 0.05 }), x + ((i + 0.5) / n - 0.5) * (a + 0.24), top - 0.18, z + ((j + 0.5) / m - 0.5) * (d + 0.24));
    k.box(x, top - h / 2, z, a, h, d, { surface: 'stone' });
  };
  const ledge = (x: number, top: number, z: number, a: number, h: number, d: number): void => {
    k.put(E.slab({ w: a, h, d, seed: seed() }), x, top, z);
    k.box(x, top - h / 2, z, a, h, d, { surface: 'stone' });
  };
  /** the same, standing out of a wall behind it on two corbels */
  const corbel = (x: number, top: number, z: number, a: number, h: number, d: number): void => {
    ledge(x, top, z, a, h, d);
    if (top - h < 2.2) k.put(P.block(a * 0.94, top - h + 0.5, d * 0.94, { mat: 'templeStone', seed: seed(), bevel: 0.06 }), x, (top - h) / 2 - 0.25, z);
    else for (const [q, r, y] of [[0.74, 0.8, 0.4], [0.5, 0.58, 1.2]] as const) k.put(P.block(a * q, 0.82, d * r, { mat: 'templeStone', seed: seed(), bevel: 0.06 }), x, top - h - y, z + d * (1 - r) / 2);
    // nobody squeezes in under a low one
    if (top - h > 2.2) k.box(x, top - h - 0.8, z + d * 0.15, a * 0.7, 1.6, d * 0.68, { noGrab: true }); else k.box(x, (top - h) / 2, z, a * 0.94, top - h, d * 0.94, { noGrab: true });
  };
  const stump = (x: number, top: number, z: number, r = 1.15, foot = -2.7): void => k.column(x, foot, z, top - foot, r, 'templeStone', true);
  const anubis = (x: number, y: number, z: number, h: number, turn = 0): void => { k.put(E.anubis({ height: h, seed: seed() }), x, y, z, turn); k.box(x, y + h / 2, z, h * 0.3, h, h * 0.34, { noGrab: true }, turn); };
  /** plinth, legs with the throne, torso */
  const pharaoh = (x: number, y: number, z: number, h: number, turn = 0): void => {
    k.put(E.pharaoh({ height: h, seed: seed() }), x, y, z, turn);
    for (const [a, y0, y1, z0, z1] of [[0.42, 0, 0.05, -0.3, 0.3], [0.35, 0.05, 0.5, -0.22, 0.26], [0.42, 0.5, 1, -0.05, 0.2]] as const) { const c = ((z0 + z1) / 2) * h; k.box(x + Math.sin(turn) * c, y + ((y0 + y1) / 2) * h, z + Math.cos(turn) * c, a * h, (y1 - y0) * h, (z1 - z0) * h, { noGrab: true }, turn); }
  };
  /** lies along local z, looks towards local -z */
  const sphinx = (x: number, y: number, z: number, L: number, turn: number): void => {
    k.put(E.sphinx({ length: L, seed: seed() }), x, y, z, turn);
    const part = (at: number, a: number, h: number, d: number, top: boolean) => k.box(x + Math.sin(turn) * at * L, y + h * L / 2, z + Math.cos(turn) * at * L, a * L, h * L, d * L, { surface: 'stone', noGrab: !top }, turn);
    part(0.2, 0.36, 0.38, 0.6, true);
    part(-0.18, 0.31, 0.4, 0.18, false);
    part(-0.2, 0.21, 0.64, 0.17, false);
    part(-0.38, 0.34, 0.13, 0.24, false);
  };
  /** thrown down and broken in two; lies along local z, tip towards local -z, one can walk on it */
  const fallen = (x: number, y: number, z: number, L: number, turn: number): void => {
    k.put(E.fallenObelisk({ length: L, seed: seed() }), x, y, z, turn);
    k.box(x, y + L * 0.0425, z, L * 0.072, L * 0.085, L * 0.96, { surface: 'stone' }, turn);
  };
  const rubble = (x: number, y: number, z: number, a: number, b: number, count: number): void => { k.put(P.rubble({ width: a, depth: b, count, seed: seed(), mat: 'templeStone' }), x, y, z); };
  const crag = (x: number, y: number, z: number, a: number, h: number, b: number, quads: number, far = false) => k.put(P.rock({ w: a, h, d: b, mat: 'cliff', seed: seed(), quads }), x, y + h / 2, z, 0, { far });

  /** slides sideways and takes her along; no hanging on its rim, the hands would stay where they are */
  const slide = (vis: PropPart, size: readonly [number, number, number], x: (t: number) => number, y: (t: number) => number, z: number): void => raft(k, vis, size, (t, o) => o.set(x(t), y(t), z), { noGrab: true });

  yield 0.14;
  // ───── state ─────
  const levers = new LeverPuzzle(5), GATE = 0, ISLAND = 1, WEST = 2, EAST = 3, CHAPEL = 4;
  const guards = new GuardPuzzle(GUARD_START, GUARD_WANT), court = makeSunCourt(), timed = new TimedGate(GATE_TIME);
  const pulls: Tween[] = [];
  const lever = (i: number, x: number, y: number, z: number, turn: number, label: string, act: () => void): void => {
    const p = P.lever(), at = V(x, y, z);
    k.put(p, x, y, z, turn, { live: true });
    k.box(x, y + 0.3, z, 0.6, 0.6, 0.5, { noGrab: true });
    const t = (pulls[i] = new Tween(w, 7, 0.7, (v) => p.setT(v)));
    k.use({ at: V(x, y + 0.9, z), radius: 1.9, label, key: 'interact', reach: 1, enabled: () => !levers.pulled[i], act: () => { if (!levers.pull(i)) return; t.to(1); g.audio.play('lever', at); act(); g.saveNow(); } });
  };

  // ───── sand, dunes, horizon ─────
  const sandy = (x: number, z: number, y: number, s: number): [number, number, number] => { const l = 0.93 + 0.12 * noise3(x * 0.05, 8, z * 0.05) + 0.05 * noise3(x * 0.4, 9, z * 0.4) - 0.07 * Math.min(1.5, s) + 0.006 * Math.min(12, y); return [l * 1.02, l, l * 0.97]; };
  k.terrain({ mat: 'sand', x0: -60, x1: 60, z0: 822, z1: 1059, step: 1.45, height: ground7, tint: sandy });
  const sheet = P.terrain({ mat: 'sand', x0: -840, x1: 840, z0: 180, z1: 1840, step: 23, height: erg, tint: (x, z, y, s) => { const l = 0.9 + 0.012 * y - 0.5 * Math.min(0.5, s) + 0.06 * noise3(x * 0.01, 2, z * 0.01); return [l, l * 0.98, l * 0.95]; } });
  k.put(sheet, 0, 0, 0, 0, { far: true, shadow: false });
  for (const [x, z, b, h] of [[-330, 960, 210, 134], [-520, 1130, 230, 146], [-250, 850, 84, 52], [150, 1560, 240, 152], [430, 1150, 170, 108]] as const) k.put(E.farPyramid({ base: b, height: h, seed: seed() }), x, -4, z, 0, { far: true, shadow: false });
  // behind the crest of the dunes nobody gets any farther
  for (let z = 826; z < 1056; z += 6) for (const s of [-1, 1]) k.wall(s * (half(s, z + 3) + 9.4), 24, z + 3, 1.4, 60, 7.4);
  k.wall(0, 24, 826.4, 30, 60, 1.4);

  /** sand without a floor: swallows whoever steps in */
  const swallow = (x0: number, x1: number, z0: number, z1: number, y: number, whirls: readonly (readonly [number, number, number])[]): void => {
    const m = P.terrain({
      mat: 'sand', x0, x1, z0, z1, step: 1.1, tint: (x, z, _y, s) => { const q = whirls.reduce((a, [p, r, R]) => Math.max(a, 1 - Math.hypot(x - p, z - r) / R), 0), l = 0.86 - 0.18 * q - 0.2 * Math.min(1, s); return [l, l * 0.96, l * 0.9]; },
      height: (x, z) => y + 0.05 * noise3(x * 0.5, 2, z * 0.5) - whirls.reduce((a, [p, r, R]) => { const q = Math.hypot(x - p, z - r) / R; return q < 1 ? a + 0.62 * (1 - q) ** 1.6 + 0.05 * Math.sin(q * 16 + Math.atan2(x - p, z - r) * 2) * (1 - q) : a; }, 0),
    });
    k.put(m, 0, 0, 0, 0, { shadow: false });
    w.onUpdate(7, () => {
      const f = g.player.feet;
      if (f.y > y - 0.45 || f.x < x0 || f.x > x1 || f.z < z0 || f.z > z1 || !g.playing()) return;
      g.fx.dust(V(f.x, y + 0.2, f.z), 2.4); g.audio.play('land', f, 0.8);
      g.setback('ruchome piaski', 20);
    });
  };

  yield 0.2;
  // ═════ 1. mouth of the canyon ═════
  k = canyon;
  for (const [s, z, out, a, h, b] of [[-1, 838, 4.6, 11, 19, 13], [1, 840, 4.8, 12, 23, 14], [-1, 850, 5, 11, 15, 12], [1, 853, 4.7, 10, 17, 12], [-1, 861.5, 5.4, 11, 21, 12], [1, 864.5, 5.2, 11, 14.5, 12]] as const) { const x = s * (half(s, z) + out); crag(x, -2, z, a, h, b, 1500); k.wall(s * (half(s, z) + out + 0.9), h / 2 - 2, z, a * 0.62, h, b * 0.7); }
  crag(-5, -3, 823, 18, 27, 9, 1300); crag(8, -3, 822.5, 16, 33, 10, 1200); k.wall(0, 7, 829.6, 26, 24, 6);
  k.boulder(5.6, -0.25, 846.4, 2.8, 2.6, 2.8, 0.7); k.boulder(-5.4, -0.1, 843.8, 2, 1.7, 1.8, 0.4);
  // up the rocks to the lever
  k.slab(-4.7, 1.2, 860.2, 2.9, 2.6, 2.8, { mat: 'cliff', look: 'rock' });
  k.slab(-6.9, 2.7, 857, 3.4, 4.2, 3.2, { mat: 'cliff', look: 'rock' });
  k.slab(-7.6, 4.9, 852.6, 4, 6.4, 3.6, { mat: 'cliff', look: 'rock' });
  // ruined gatehouse across the mouth
  for (const s of [-1, 1]) {
    wall(s * 4.4, 0, 868, 5.6, 7, 2.4); wall(s * 10, 0, 868, 5.8, 5.2, 2, 'ns');
    anubis(s * 4, 0, 865.6, 4.6);
    k.brazier(s * 2.4, 0, 870.6, 0.42, true);
  }
  k.put(E.slab({ w: 5.6, h: 1.5, d: 2.8, seed: seed() }), 0, 6, 868); k.wall(0, 5.6, 868, 3.4, 2.8, 2.4);
  k.put(P.sunRelief({ radius: 0.9, mat: 'relief' }), 0, 5.9, 866.62, 0, { shadow: false });
  const mouth = new Door(k, E.stoneDoor({ width: 3.2, height: 4.2, seed: seed() }), { x: 0, y: 0, z: 868, width: 3.2, height: 4.2 });
  lever(GATE, -8.4, 4.9, 852.2, Math.PI / 2, 'Pociągnij dźwignię', () => {
    g.cutscene([{ eye: V(4.6, 3.6, 857), look: V(0, 2.2, 868), seconds: 3.4, drift: V(-3, 0.4, 3) }], () => { toast('Brama alei sfinksów stoi otworem'); g.saveNow(); });
    mouth.unlock();
  });

  yield 0.24;
  // ═════ 2. avenue of sphinxes ═════
  k = fore;
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) if (i !== 4 || s < 0) k.put(P.block(4.86, 0.6, 4.96, { mat: 'templeStone', seed: seed(), bevel: 0.05, wear: 0.6 }), s * 2.45, -0.27, 872.4 + i * 5);
  k.box(0, -0.27, 892.5, 9.8, 0.6, 45.4, { surface: 'stone' });
  const Q = Math.PI / 2;
  for (const z of [876, 882.2, 888.4, 894.6]) { sphinx(-10, 0, z, 8, -Q); sphinx(10, 0, z, 8, Q); }
  sphinx(-10, 0, 910, 8, -Q); sphinx(10.4, 0, 913, 7, Q);
  // the row is broken by a fallen wall: the way on leads over the backs
  k.put(P.block(12.4, 4.7, 2.6, { mat: 'templeStone', seed: seed(), ruin: 0.32 }), 0, 2.3, 894.6); k.wall(0, 2.1, 894.6, 12.6, 4.4, 2.3);
  // its ends lean on the sphinxes, or one could walk past over their paws
  for (const s of [-1, 1]) { k.put(P.block(1.8, 4.5, 2.5, { mat: 'templeStone', seed: seed(), ruin: 0.32 }), s * 7, 2.2, 894.6, s * 0.05); k.wall(s * 7.05, 2.1, 894.6, 1.9, 4.4, 2.3); }
  fallen(-0.6, 4.3, 894.4, 13, Q + 0.12);
  rubble(0, 0, 891.6, 11, 4, 60); rubble(1, 0, 897.4, 10, 3, 44);
  for (const s of [-1, 1]) { k.boulder(s * 16.8, 1.2, 894.6, 6.4, 7.5, 5, s); k.wall(s * 16.8, 4, 894.6, 5.8, 12, 4.4); }
  // kiosk that has lost its roof
  stone(-11.2, 4.3, 901.6, 4.6, 5, 4.6);
  for (const [a, b, h] of [[-13.1, 903.5, 2.6], [-9.3, 903.5, 1.1]] as const) k.column(a, 4.3, b, h, 0.3, 'templeStone', true);
  fallen(4.6, -0.1, 905.6, 10, 0.9);
  // inscription
  k.put(E.glyphWall({ w: 2.6, h: 3, d: 0.6, seed: seed() }), 5, 1.5, 873); k.wall(5, 1.5, 873, 2.6, 3, 0.6);
  k.use({ at: V(5, 1.2, 872.5), radius: 2.3, label: 'Czytaj inskrypcję', key: 'interact', reach: 0.4, enabled: () => !guards.solved, act: () => toast('„Pierwszy strażnik strzeże piramid. Drugi patrzy na wodę. Trzeci nie spuszcza oka ze świątyni”', 9) });
  // second gate with one seal for each guard
  k.put(E.pylon({ width: 30, height: 10, depth: 3.4, gate: { width: 3.6, height: 4.6 }, seed: seed() }), 0, 0, 917);
  for (const s of [-1, 1]) {
    k.wall(s * 8.4, 5, 917, 13.2, 10, 3.2); k.wall(s * 2.33, 2.4, 917, 1.05, 4.8, 3.7);
    for (const f of [-1, 1]) for (const m of [0.24, 0.8]) k.cyl(s * (2.9 + m * 11.55), 0, 917 + f * 1.75, 0.4, 9.4, { noGrab: true });
  }
  k.wall(0, 6.6, 917, 3.6, 4, 3);
  // the enclosure runs on into the dunes on both sides: no way round the guards
  for (const s of [-1, 1]) wall(s * 21.6, -1, 917, 13.6, 9.6, 2.6, 'ns');
  k.fence(0, 8.4, 917, 60, 2);
  const second = new Door(k, E.stoneDoor({ width: 3.6, height: 4.6, seed: seed() }), { x: 0, y: 0, z: 917, width: 3.6, height: 4.6 });
  const seals = [0, 5, 3].map((sign, i) => { const d = E.dial({ radius: 0.72, sign }); k.put(d, (i - 1) * 1.75, 6.3, 915.3, 0, { live: true, shadow: false }); return d; });
  const heads = GUARDS.map(([x, y, z], i) => {
    const base = P.pedestal({ height: 0.7, radius: 0.95 }), fig = E.anubis({ height: 2.3, seed: 70 + i }), sign = E.dial({ radius: 0.34, sign: [0, 5, 3][i] });
    k.put(base, x, y, z); k.cyl(x, y, z, 0.95, 0.7, { noGrab: true }); k.cyl(x, y, z, 0.5, 3, { noGrab: true });
    k.put(fig, x, y + 0.7, z, 0, { live: true }); k.put(sign, x, y + 3.5, z, 0, { live: true, shadow: false });
    let a = guards.looks[i] * Q;
    const show = (): void => { fig.root.rotation.y = a + Math.PI; sign.setLit(guards.right(i)); }; // statues look towards -z
    w.onUpdate(7, (dt) => { sign.root.rotation.y += dt * 0.5; const d = Math.atan2(Math.sin(guards.looks[i] * Q - a), Math.cos(guards.looks[i] * Q - a)); if (Math.abs(d) < 1e-4) return; a += Math.sign(d) * Math.min(Math.abs(d), dt * 1.9); show(); });
    k.use({
      at: V(x, y + 1.3, z), radius: 2.1, label: 'Obróć strażnika', key: 'interact', reach: 0.6, enabled: () => !guards.solved,
      act: () => {
        const e = guards.turn(i);
        g.audio.play('mirrorTurn', V(x, y + 1, z));
        seals.forEach((d, n) => d.setLit(guards.right(n)));
        if (e === 'right' || e === 'solved') g.audio.play('button', V(x, y + 1, z));
        if (e === 'right') toast('Pieczęć nad bramą rozbłysła', 2.5);
        if (e === 'solved') {
          g.bus.emit('solved', { puzzle: 'guards' });
          g.cutscene([{ eye: V(3.4, 3, 905), look: V(0, 4.6, 917), seconds: 4, drift: V(-2.4, 0.6, 2.6) }], () => { toast('Strażnicy ustąpili z drogi'); g.saveNow(); });
          second.unlock();
        }
        g.saveNow();
      },
    });
    return () => { a = guards.looks[i] * Q; show(); };
  });

  // oasis behind the eastern row
  k.water({ center: V(POOL.x, -0.22, POOL.z), width: POOL.r * 2 + 2.6, depth: POOL.r * 2 + 2.6, shape: 'circle', shallow: new Color3(0.14, 0.42, 0.36), deep: new Color3(0.02, 0.16, 0.18), bedDepth: 1, waveHeight: 0.02, shoreFoam: false }, -1.6);
  for (const [x, z, h] of [[15.4, 902.4, 6.6], [16.6, 908.8, 7.6], [23.6, 902.6, 6], [23.4, 908, 7], [20.6, 899.8, 8], [14.4, 906, 5]] as const) k.palm(x, ground7(x, z) - 0.15, z, h);
  k.bushes(([[15.8, 900.4, 1.1], [24.4, 905, 1.3], [21.8, 910, 1.2], [17.6, 911, 1], [23.6, 900.4, 1.1]] as const).map(([x, z, s]) => [x, ground7(x, z) - 0.1, z, s] as const));
  k.put(P.foliage({ width: 13, depth: 13, count: 420, seed: seed(), kind: 'grass', ground: (x, z) => { const q = Math.hypot(x, z); return q > POOL.r + 0.1 && q < POOL.r + 1.4 + 1.4 * noise3(x * 0.5, 4, z * 0.5) ? ground7(x + POOL.x, z + POOL.z) : NaN; } }), POOL.x, 0, POOL.z);
  k.put(E.pots({ count: 5, radius: 1.1, seed: seed() }), 14.6, ground7(14.6, 909), 909);

  yield 0.35;
  // ═════ 3. field of quicksand ═════
  k = field;
  for (const x of [-5.2, 0, 5.2]) stone(x, 0, 921.3, 5.1, 3.4, 6.2);
  for (const s of [-1, 1]) { k.column(s * 6.8, 0, 923, s < 0 ? 3.6 : 1.8, 0.55, 'templeStone', true); anubis(s * 6.6, 0, 919.6, 3.4); }
  swallow(-27, 27, FIELD.z0 - 0.5, FIELD.z1 + 0.5, FIELD.y, [[-9, 943, 7], [-12, 951, 4], [17, 933, 6], [6, 929, 3.6], [3.6, 955.6, 3], [19.6, 954.6, 3.6]]);
  for (const [x, y, z] of [...STUMPS, ...SIDE]) stump(x, y, z);
  for (const [x, y, z] of SHAKY) k.collapse(x, y, z, 2.7);
  // heads and masts of what lies below
  k.column(9.8, -2.7, 930.4, 4.6, 0.7, 'templeStone', true); k.column(13.4, -2.7, 936.4, 3.1, 0.7, 'templeStone', true); k.column(-18.4, -2.7, 929.6, 5.4, 0.7, 'templeStone', true); k.column(-9.6, -2.7, 947.4, 3.4, 0.7, 'templeStone', true); k.column(-15.6, -2.7, 953.4, 6.4, 0.7, 'templeStone', true);
  { const p = k.put(E.pharaoh({ height: 9, seed: seed() }), -11.6, -5.4, 941.4, 0.5); p.root.rotation.x = -0.24; p.root.rotation.z = 0.16; k.box(-11.6, -0.8, 941.4, 3.6, 8.6, 4.6, { noGrab: true }, 0.5); }
  { const p = k.put(E.obelisk({ height: 13, seed: seed() }), 18.4, -4.5, 938.6, 0.4); p.root.rotation.z = 0.22; k.box(17.4, 0, 938.6, 1.6, 9, 1.5, { noGrab: true }, 0.4, 0, 0.22); }
  const boat = E.barque({ length: 6 });
  slide(boat, [2.4, 0.5, 6], boatX, (t) => BOAT.y + 0.05 * Math.sin(t * 1.3), BOAT.z);
  // island with a chapel of four columns
  stone(16.2, 0.6, 948, 7.6, 3.4, 8);
  for (const [a, b] of [[13.4, 945], [19, 945], [13.4, 951], [19, 951]] as const) { k.put(E.lotusColumn({ height: 3.6, radius: 0.34, seed: seed() }), a, 0.6, b); k.cyl(a, 0.6, b, 0.36, 3.6, { noGrab: true }); }
  ledge(16.2, 5, 948, 7.4, 0.8, 7.8);
  const raised = STONES.map(([x, top, z]) => {
    const vis = E.slab({ w: 2.6, h: 3, d: 2.6, seed: seed() });
    k.put(vis, x, top, z, 0, { live: true });
    const b = k.moving('box', V(x, top - 1.5, z), V(2.6, 3, 2.6), PhysicsMotionType.ANIMATED, { surface: 'stone' });
    b.disablePreStep = false;
    return (t: number): void => { const y = top - (1 - t) * (top + 2.2); b.transformNode.position.y = y - 1.5; vis.root.position.y = y; };
  });
  const rise = new Tween(w, 7, 3.4, (t) => raised.forEach((f, i) => f(smooth(i * 0.16, i * 0.16 + 0.52, t))));
  lever(ISLAND, 18.2, 0.6, 948, Q, 'Pociągnij dźwignię', () => {
    STONES.forEach(([x, , z]) => g.fx.dust(V(x, FIELD.y + 0.3, z), 3));
    g.audio.play('stoneSlide', V(4, 0, 951)); rise.to(1);
    g.cutscene([{ eye: V(12.4, 5, 955.6), look: V(2, 0.6, 951), seconds: 4.4, drift: V(-3, 1.6, 0) }], () => { toast('Z piasku wynurzyły się kamienie'); g.saveNow(); });
  });
  // half-buried shrine
  stone(-18.8, 1.2, 940.4, 5, 4, 4.6);
  for (const s of [-1, 1]) wall(-20, 1.2, 940.4 + s * 1.95, 3.4, 2.7, 0.7);
  wall(-21.6, 1.2, 940.4, 0.8, 2.7, 4.6);
  ledge(-19.8, 4.6, 940.4, 4.4, 0.7, 5);
  k.secret(10, -20.2, 1.2, 940.4, false);

  yield 0.42;
  // ═════ 4. the great pylon ═════
  k = all;
  for (const x of [-7.5, -2.5, 2.5, 7.5]) for (const z of [960, 965, 970, 974.6]) k.put(P.block(4.94, 0.6, z > 974 ? 4.1 : 4.94, { mat: 'sanctum', seed: seed(), bevel: 0.05, wear: 0.5 }), x, -0.3, z);
  k.box(0, -0.3, 967, 20, 0.6, 19, { surface: 'stone' });
  stone(-2.6, 0, 958.9, 14.8, 3.4, 2.4);
  k.put(E.pylon({ width: 46, height: PY.h, depth: 6, gate: { width: 5, height: 7 }, seed: seed() }), 0, 0, PY.z);
  for (const s of [-1, 1]) {
    // battered towers: leaning faces round a core, on top the lip of the hollow moulding
    k.box(s * 12.5, 8.4, PY.z, 20, 16.8, 4.2, { noGrab: true, surface: 'stone' }); k.box(s * 12.6, 4, PY.z, 20.2, 8, 5, { noGrab: true });
    for (const f of [-1, 1]) k.box(s * 12.7, 8.4, PY.z + f * 2.28, 20.4, 16.9, 0.6, { noGrab: true, surface: 'stone' }, 0, -f * 0.0503);
    for (const f of [-1, 1]) {
      k.box(s * 3, 3.6, PY.z + f * 2.7, 1.05, 7.2, 0.86, { noGrab: true, surface: 'stone' });
      for (const m of [0.24, 0.8]) k.cyl(s * (3.6 + m * 18.4), 0, PY.z + f * 3.05, 0.4, 16, { noGrab: true }); // flag masts
    }
    // what is left of an upper storey closes the outer end of the tower
    wall(s * 22, PY.h - 0.1, PY.z, 1, 3.6, 5);
    k.box(s * 12.25, 17.35, PY.z, 20.7, 1.3, 5.5, { surface: 'stone' });
    wall(s * 31, 0, PY.z, 17, 9.4, 3, 'ns'); k.fence(s * 31, 9.3, PY.z, 18, 2.4);
    // grating along the northern edge: the way into the court leads back down and through the gate
    for (let i = 0; i < 4; i++) k.put(P.bars({ width: 4.9, height: GRATE }), s * (4.4 + i * 4.95), PY.h, GRATE_Z);
    k.fence(s * 12.3, PY.h - 0.2, GRATE_Z, 20.8, 0.24);
    pharaoh(s * 6.6, 0, 971.6, 7.4);
    k.fireBowl(s * 3.4, 0, 968, 0.5);
    // masts for banners
    k.put(E.obelisk({ height: 9.5, seed: seed() }), s * 9.6, 0, 963.4); k.box(s * 9.6, 4.7, 963.4, 1.04, 9.4, 1.04, { noGrab: true });
  }
  k.box(0, 10.7, PY.z, 7.1, 7.4, 6.3, { surface: 'stone' });
  // western tower: creepers, a cornice, broken masonry
  stone(-18, 8.6, 973.6, 4, 9, 3.6);
  k.vines(-18, 971.8, 0, -1, 1.5, 0.9, 8.6);
  k.put(E.glyphWall({ w: 10, h: 6.4, d: 1.9, seed: seed() }), -14, 11.7, 975.1); k.box(-14, 11.7, 975.1, 10, 6.4, 1.9, { surface: 'stone' });
  k.put(E.slab({ w: 9.6, h: 0.5, d: 0.6, seed: seed() }), -14, 10.9, 973.95); k.box(-14, 10.65, 973.9, 9.6, 0.5, 0.52, { surface: 'stone' });
  corbel(-9.6, 8.8, 973.6, 3.2, 1.2, 3.4);
  stone(-6.5, 11.8, 974, 3, 12, 2.8);
  lever(WEST, -12, PY.h, 978.6, Math.PI, 'Zwolnij przeciwwagę', () => drop(0));
  // over the gate
  ledge(0, 15.4, PY.z, 3, 1, 3); ledge(0, 17.3, PY.z, 1.9, 1.9, 1.9);
  k.secret(11, 1.7, 14.4, 980, false);
  k.put(P.bars({ width: 4.2, height: PY.h + GRATE - 14.4 }), 0, 14.4, GRATE_Z); k.fence(0, 14.3, GRATE_Z, 7.2, 0.24);
  // eastern tower: a broken outer stair, also the way down
  for (const [x, top, z] of [[16.8, 14.9, 974.4], [12.2, 11.7, 973.8], [16.8, 8.5, 973.6], [12.2, 5.4, 973.6], [16.6, 2.5, 973]] as const) corbel(x, top, z, 3, 1.2, top > 14 ? 3.4 : 3);
  lever(EAST, 9, PY.h, 978.6, Math.PI, 'Zwolnij przeciwwagę', () => drop(1));
  const weights = [-1, 1].map((s) => { const c = P.counterweight({ size: 1.5, chain: 8 }); k.put(c, s * 4, 12.4, 974, 0, { live: true }); return new Tween(w, 7, 1.5, (t) => { c.root.position.y = 12.4 - 8.6 * t * t; }); });
  const great = new Door(k, E.stoneDoor({ width: 5, height: 7, seed: seed() }), { x: 0, y: 0, z: PY.z, width: 5, height: 7, seconds: 4.4 });
  const drop = (i: number): void => {
    weights[i].to(1, () => { g.audio.play('land', V(i ? 4 : -4, 4, 974), 1); g.fx.dust(V(i ? 4 : -4, 3, 974), 2.4); });
    g.audio.play('chainDrop', V(i ? 4 : -4, 10, 974));
    const both = levers.pulled[WEST] && levers.pulled[EAST];
    if (both) great.unlock();
    g.cutscene([{ eye: V(i ? -3 : 3, 4.6, 959), look: V(0, 6.4, 976), seconds: both ? 5 : 3, drift: V(0, 0.6, 3) }], () => { toast(both ? 'Wielki pylon otwarty' : 'Jedna przeciwwaga opadła, druga wisi na sąsiedniej wieży'); g.saveNow(); });
  };

  // whoever comes over the walls finds the gate locked behind her: it opens from inside
  w.onUpdate(7, () => {
    const f = g.player.feet;
    if (!g.playing() || f.z < 982 || f.z > 1056) return;
    // between the walls and the dunes there is no way back
    if (Math.abs(f.x) > 21.7 && f.y < 7 && !(f.x > 0 && f.z > 992 && f.z < 1005 && f.y < 4.6)) { g.setback('osuwisko', 20); return; }
    if (great.open || f.y > 1.5 || f.z > 1008) return;
    for (const i of [WEST, EAST]) if (levers.pull(i)) { pulls[i].to(1); weights[i - WEST].to(1); }
    great.unlock(() => g.saveNow());
    toast('Wielki pylon otwarty od środka');
  });

  yield 0.53;
  // ═════ 5. court of the sun ═════
  k = rear;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) k.put(P.block(6.94, 0.6, 5.36, { mat: 'templeStone', seed: seed(), bevel: 0.05, wear: 0.5 }), -17.5 + i * 7, -0.3, 983.6 + j * 5.4);
  k.box(0, -0.3, 994.6, 42, 0.6, 29, { surface: 'stone' });
  wall(-20, 0, 988, 2, 12, 14, 'e'); wall(-20, 0, 1002, 2, 12, 14, 'e');
  wall(20, 0, 988.5, 2, 12, 15, 'w'); wall(20, 0, 1005, 2, 12, 8, 'w'); wall(20, 3.6, 998.5, 2, 8.4, 5, 'w');
  for (const s of [-1, 1]) {
    for (const z of [983.4, 991.6, 1001.6, 1006.6]) { k.put(E.lotusColumn({ height: 8.4, radius: 0.85, seed: seed() }), s * 14.8, 0, z); k.cyl(s * 14.8, 0, z, 0.9, 8.4, { noGrab: true }); }
    for (const z of [987.6, 1000.9]) { k.put(E.slab({ w: 5.8, h: 1.1, d: 13.2, seed: seed() }), s * 16.4, 9.5, z); k.box(s * 16.4, 8.95, z, 5.8, 1.1, 13.2, { noGrab: true }); }
    wall(s * 11.25, 0, 1009, 18.3, 12, 2, 'ns');
  }
  wall(0, 5, 1009, 4.2, 7, 2, 'ns');
  k.put(P.sunRelief({ radius: 1.5, mat: 'relief' }), 0, 7.6, 1007.9, 0, { shadow: false });
  for (const s of [-1, 1]) { k.put(E.wallPainting({ w: 7, h: 4.6, seed: seed() }), s * 8.4, 3.2, 1008, 0, { shadow: false }); pharaoh(s * 10.2, 0, 1005.6, 4.4); }
  k.box(-11.7, 1, 987, 1.3, 2, 1.3, { noGrab: true });
  const lens = P.emitter();
  k.put(lens, court.source.x, BEAM_Y, court.source.z, Q, { live: true });
  k.column(court.source.x - 1, 0, court.source.z, 3, 0.55, 'templeStone', true);
  const eyes = court.eyes.map((e, i) => { const d = E.dial({ radius: 0.95, sign: i ? 3 : 0 }); k.put(d, e.x, BEAM_Y, 1007.75, 0, { live: true }); return d; });
  const beam = beams(g, k);
  const shine = (): void => {
    const r = court.trace();
    beam.forEach((m, i) => {
      const a = r.points[i >> 1], b = r.points[(i >> 1) + 1];
      m.setEnabled(!!b);
      if (!b) return;
      m.position.set((a.x + b.x) / 2, BEAM_Y, (a.z + b.z) / 2);
      m.scaling.y = Math.hypot(b.x - a.x, b.z - a.z);
      m.rotation.set(Q, Math.atan2(b.x - a.x, b.z - a.z), 0);
    });
    eyes.forEach((d, i) => d.setLit(court.awake[i]));
  };
  let hidden: PhysicsBody | null = null;
  const discs = court.mirrors.map((m, i) => {
    const p = P.mirror(), at = V(m.x, 1.3, m.z);
    k.put(p, m.x, 0, m.z, 0, { live: true });
    if (!m.hidden) k.cyl(m.x, 0, m.z, 0.42, 1.2, { noGrab: true });
    let a = (court.steps[i] * Math.PI) / 4;
    p.head.rotation.y = a;
    w.onUpdate(7, (dt) => { const to = (court.steps[i] * Math.PI) / 4, d = Math.atan2(Math.sin(to - a), Math.cos(to - a)); if (Math.abs(d) < 1e-4) return; a += Math.sign(d) * Math.min(Math.abs(d), dt * 1.7); p.head.rotation.y = a; });
    k.use({
      at, radius: 1.9, label: 'Obróć lustro', key: 'interact', reach: 0.5, enabled: () => !court.solved && court.usable(i) && (!m.hidden || up.t === 1),
      act: () => { const e = court.rotate(i); g.audio.play('mirrorTurn', at); shine(); if (court.trace().hits.length > 1) g.audio.play('beamHit', at, 0.5); if (e >= 0) woke(e); else g.saveNow(); },
    });
    return { p, snap: () => { a = (court.steps[i] * Math.PI) / 4; p.head.rotation.y = a; } };
  });
  const HIDDEN = court.mirrors.findIndex((m) => m.hidden), spot = court.mirrors[HIDDEN];
  const up = new Tween(w, 7, 2.4, (t) => { discs[HIDDEN].p.root.position.y = -2.9 * (1 - t); discs[HIDDEN].p.root.setEnabled(t > 0); });
  const stand = (on: boolean): void => { hidden?.dispose(); hidden = on ? k.cyl(spot.x, 0, spot.z, 0.42, 1.2, { noGrab: true }) : null; };
  const chapel = new Door(k, E.stoneDoor({ width: 3, height: 3.6, seed: seed() }), { x: 20, y: 0, z: 998.5, width: 3, height: 3.6, turn: 1 });
  wall(20, 0, 996.5, 2, 3.6, 1, 'ew'); wall(20, 0, 1000.5, 2, 3.6, 1, 'ew');
  const north = new Door(k, E.stoneDoor({ width: 4.2, height: 5, seed: seed() }), { x: 0, y: 0, z: 1009, width: 4.2, height: 5, seconds: 3.4 });
  const woke = (e: number): void => {
    g.audio.play('beamHit', V(court.eyes[e].x, 1.6, 1007), 1);
    if (e === 0) {
      chapel.unlock();
      g.cutscene([{ eye: V(-1.4, 3, 1000), look: V(-4.5, 1.6, 1007.6), seconds: 2, drift: V(-1, 0, 1) }, { eye: V(9.6, 3, 1002.6), look: V(20, 1.8, 998.5), seconds: 3, drift: V(2, 0, -1) }], () => { toast('Oko słońca otworzyło boczną kaplicę'); g.saveNow(); });
    } else {
      g.bus.emit('solved', { puzzle: 'court' });
      north.unlock();
      g.cutscene([{ eye: V(1.4, 3, 1000), look: V(4.5, 1.6, 1007.6), seconds: 2, drift: V(1, 0, 1) }, { eye: V(3.4, 3.4, 997), look: V(0, 3, 1009), seconds: 3.4, drift: V(-2, 0, 3) }], () => { toast('Sanktuarium otwarte'); g.saveNow(); });
    }
  };
  // chapel: a dark room under the dune
  k = inner;
  k.slab(25.6, 0, 998.5, 9.2, 1, 9, { mat: 'templeFloor', bevel: 0.02 });
  wall(30, 0, 998.5, 1.8, 4.6, 10.6, 'w'); wall(25.4, 0, 993.4, 9, 4.6, 1.8, 'n'); wall(25.4, 0, 1003.6, 9, 4.6, 1.8, 's');
  k.put(E.slab({ w: 11.6, h: 1, d: 12, seed: seed() }), 25.8, 5.5, 998.5); k.wall(25.8, 5, 998.5, 11.6, 1, 12);
  k.brazier(22.8, 0, 995.6, 0.36, true); k.brazier(28, 0, 1001.6, 0.36, true);
  anubis(28.2, 0, 995.4, 2.8, Q); for (let i = 0; i < 4; i++) k.put(E.canopic({ height: 0.8, kind: i }), 23.4 + i * 0.9, 0, 1002.1, 0, { shadow: false });
  k.put(E.treasure({ size: 1.6, seed: seed() }), 25.6, 0, 995, 0, { shadow: false });
  lever(CHAPEL, 28, 0, 998.5, Q, 'Podnieś ukryte lustro', () => {
    up.to(1, () => stand(true)); g.audio.play('stoneSlide', V(spot.x, 0, spot.z)); g.fx.dust(V(spot.x, 0.2, spot.z), 2);
    const e = court.raise(); shine();
    g.cutscene([{ eye: V(9, 3.6, 992.6), look: V(spot.x, 1.2, spot.z), seconds: 3.4, drift: V(-2, 0, 0) }], () => { toast('Spod posadzki wyrosło czwarte lustro'); g.saveNow(); });
    if (e >= 0) woke(e);
  });

  yield 0.67;
  // ═════ 6. roofs over the sunken halls ═════
  k = roofs;
  stone(4.9, 0, 1012.15, 18.4, 3.2, 5.5);
  k.stairs(2.6, 0, 1012.4, 4.6, 11.4, 7, 1, 'templeStone');
  stone(16.6, 7, 1012.8, 5.2, 9.4, 5.6);
  stone(-12, 7, 1012.8, 15.6, 9.4, 5.6);
  wall(4.9, -2, 1015.2, 18.2, 9, 0.9, 'ns', true, true);
  k = rear; // they rise above the wall of the court
  for (const s of [-1, 1]) for (const [z, d, y] of [[1015, 10.2, -3], [1026, 11.8, -3], [1042.2, 20.6, TOP - 0.6]] as const) wall(s * 20.2, y, z, 2.4, 16.4 - y, d, s < 0 ? 'e' : 'w', true, true);
  k = roofs;
  swallow(-19.4, 19.4, 1015.2, 1031.4, HALLS.y, [[8, 1026, 4], [-11, 1019, 3.6], [15, 1026.6, 3], [3, 1019, 2.6]]);
  stump(16.6, 7.4, 1019.4, 1.2, -2.6);
  const slider = (o: typeof SLED, x: (t: number) => number, size: number): void => { slide(E.slab({ w: size, h: 0.7, d: size, seed: seed() }), [size, 0.7, size], x, () => o.y, o.z); };
  slider(SLED, sledX, 2.8);
  stone(0.6, 8.2, 1022.6, 3, 10.8, 3);
  // pedestal of the obelisk, overgrown on the eastern side
  stone(-5, 12.4, 1024, 5, 15, 5);
  all.put(E.obelisk({ height: 15, seed: seed() }), -5, 12.4, 1024); k.box(-5, 19.9, 1024, 1.7, 15, 1.7, { noGrab: true });
  k.vines(-2.5, 1023, 1, 0, 1.2, 8.4, 12.4);
  stone(-12.4, 12, 1024.6, 4.4, 14.6, 4.6);
  for (const [x, z, y] of [[11.4, 1027.8, 5.2], [16.8, 1028.4, 8.6], [5.6, 1026.8, 3.4], [-15.8, 1018.6, 5.8], [-9.6, 1017.8, 3.2], [7.6, 1018, 2.6]] as const) k.column(x, -2.6, z, y + 2.6, 0.75, 'templeStone', true);
  corbel(-12.2, 12.3, 1029.9, 2.8, 1.2, 2.5); corbel(-6.6, 12.5, 1029.9, 2.6, 1.2, 2.5);
  slider(SHUTTLE, shuttleX, 2.6);
  corbel(9, 12, 1029.7, 5, 1.3, 3);
  const quick = new Door(k, E.stoneDoor({ width: 2.6, height: 3.4, seed: seed() }), { x: 9, y: TOP, z: 1031.8, width: 2.6, height: 3.4, seconds: 0.9 });
  const pull = P.lever(), pullAt = V(-13.6, 12, 1024.6), pulled = new Tween(w, 7, 0.5, (t) => pull.setT(t));
  k.put(pull, pullAt.x, pullAt.y, pullAt.z, -Q, { live: true }); k.box(pullAt.x, 12.3, pullAt.z, 0.5, 0.6, 0.6, { noGrab: true });
  k.use({ at: pullAt.add(V(0, 0.9, 0)), radius: 1.9, label: 'Otwórz bramę na chwilę', key: 'interact', reach: 0.7, enabled: () => !timed.open, act: () => {
    if (!timed.start()) return;
    pulled.to(1); g.audio.play('lever', pullAt); quick.unlock();
    toast('Brama tarasu zaraz opadnie. Biegnij!', 3);
  } });
  w.onUpdate(7, (dt) => {
    const e = timed.update(dt), f = g.player.feet;
    if (e === 'tick') g.audio.play('button', f, 0.35, timed.left < 5 ? 1.5 : 1);
    if (e === 'shut') { quick.lock(); pulled.to(0); toast('Brama opadła. Dźwignia znów czeka', 3); }
    if (f.y > TOP - 0.6 && f.z > 1033 && timed.hold()) g.saveNow();
  });

  yield 0.74;
  // ═════ 7. terrace before the tomb ═════
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) k.put(P.block(6.42, 0.8, 4.84, { mat: 'templeStone', seed: seed(), bevel: 0.05, wear: 0.4 }), -16.1 + i * 6.44, TOP - 0.4, 1033.6 + j * 4.86);
  k.box(0, TOP - 1.5, 1041.4, 38.8, 3, 20.4, { surface: 'stone' });
  wall(0, -3, 1031.6, 38.6, 14.2, 0.9, 's');
  for (const [a, b] of [[-19.2, 7.7], [10.3, 19.2]] as const) wall((a + b) / 2, TOP, 1031.8, b - a, 3.4, 1, 'ns');
  ledge(9, TOP + 4.4, 1031.8, 4.4, 1, 1.6); k.wall(9, TOP + 5, 1031.8, 5, 3.2, 1); k.wall(0, TOP + 5.5, 1031.8, 39, 4.4, 0.9);
  for (const x of [-13.2, -6.2, 6.2, 13.2]) pharaoh(x, TOP, 1049.6, 10.5);
  for (const s of [-1, 1]) { k.fireBowl(s * 3.2, TOP, 1047.4, 0.55); k.fireBowl(s * 15.4, TOP, 1035.4, 0.55); anubis(s * 16.8, TOP, 1041, 3.6, s * Q); wall(s * 11, TOP - 1, 1052.4, 18.2, 15, 2, 's'); }
  wall(0, TOP + 4.8, 1052.2, 4.2, 9.2, 2.2, 's');
  k.put(P.sunRelief({ radius: 1.7, mat: 'relief' }), 0, TOP + 8, 1050.9, 0, { shadow: false });
  const seal = new Door(k, E.stoneDoor({ width: 3.6, height: 4.8, seed: seed() }), { x: 0, y: TOP, z: 1051.4, width: 3.6, height: 4.8, seconds: 4 });
  k.put(P.block(6, 7, 0.6, { mat: 'caveRock', seed: 3 }), 0, TOP + 2.6, 1054); k.wall(0, TOP + 2.6, 1053, 6, 7, 0.6);
  for (const [x, z, a, h] of [[-44, 1060, 34, 40], [-14.5, 1061, 32, 52], [14.5, 1061.5, 32, 47], [43, 1060, 34, 58]] as const) k.put(P.cliff({ width: a, height: h, depth: 13, mat: 'cliff', seed: seed() }), x, -4, z);
  crag(-36, 6, 1072, 46, 52, 18, 1400, true); crag(3, 4, 1073, 36, 58, 18, 1400, true); crag(30, 6, 1074, 50, 46, 18, 1400, true);

  const boss = k.den({ key: 'z7-boss', kind: 'sentinel', y: TOP, name: 'Strażnik grobowca', area: { x0: -12.5, x1: 12.5, z0: 1035.6, z1: 1045.6 }, wake: 11.5, spots: [{ x: 0, z: 1044, yaw: Math.PI }], hint: 'Kamienny strażnik ożył! Uskakuj przed ciosem i strzelaj' });
  const won = (): boolean => boss.beasts.every((b) => !b.alive), out = V(0, TOP + 1, 1050.6);
  let quiet = 0;
  w.onUpdate(7, (dt) => {
    if (seal.open || !won() || !g.playing() || (quiet += dt) < 1.4) return;
    seal.unlock();
    g.cutscene([{ eye: V(3, TOP + 3, 1041), look: V(0, TOP + 2.6, 1051), seconds: 4.6, drift: V(-2, 0.4, 3) }], () => { toast('Pieczęć grobowca pękła'); g.saveNow(); });
  });
  k.use({ at: out, radius: 2.4, label: 'Wejdź do grobowca', key: 'interact', reach: 0.8, enabled: () => seal.open, act: () => g.travel(8) });

  yield 0.79;
  // ═════ rocks and dunes that close the valley ═════
  k = all;
  for (const [x, z, a, h, b] of [[-29, 926, 15, 20, 17], [30, 922, 15, 16, 16], [-31, 946, 14, 15, 18], [31.5, 943, 15, 24, 18], [32, 962, 15, 18, 17], [-32.5, 965, 16, 25, 18], [27.5, 880, 14, 17, 17], [28, 893, 13, 13, 11], [-23.5, 872.6, 10, 12, 9], [36, 906, 13, 20, 18], [-34, 992, 16, 22, 22], [38, 992, 15, 20, 20], [-34, 1018, 17, 30, 24], [36, 1020, 17, 33, 26], [-35, 1044, 20, 38, 24], [36, 1046, 20, 36, 24]] as const) crag(x, -3, z, a, h, b, 1500, Math.abs(z - 1010) < 40);

  // ───── saving ─────
  w.persist('z7-levers', levers, () => {
    const on = levers.pulled;
    pulls.forEach((t, i) => t.snap(+on[i]));
    mouth.snap(on[GATE]); rise.snap(+on[ISLAND]);
    weights[0].snap(+on[WEST]); weights[1].snap(+on[EAST]);
    great.snap(on[WEST] && on[EAST]);
  });
  w.persist('z7-guards', guards, () => { heads.forEach((f) => f()); seals.forEach((d, i) => d.setLit(guards.right(i))); second.snap(guards.solved); });
  w.persist('z7-court', court, () => {
    if (court.raised !== levers.pulled[CHAPEL]) court.raised = levers.pulled[CHAPEL] && court.awake[0]; // one truth
    levers.pulled[CHAPEL] = court.raised; pulls[CHAPEL].snap(+court.raised);
    up.snap(+court.raised); stand(court.raised);
    discs.forEach((d) => d.snap()); shine(); lens.setOn(true);
    chapel.snap(court.awake[0]); north.snap(court.solved);
  });
  w.persist('z7-timed', timed, () => { quick.snap(timed.held); pulled.snap(+timed.held); quiet = 0; seal.snap(won()); });

  yield 0.83;
  // ───── guidance ─────
  let greeted = false;
  w.onUpdate(7, () => {
    const p = g.player;
    if (greeted || p.feet.z > 842.5 || p.mode !== 'ground') return;
    greeted = true;
    g.cutscene([{ eye: V(5, 9, 862), look: V(-3, 4, 915), seconds: 4.4, drift: V(-3, 5, 10) }, { eye: V(-15, 22, 925), look: V(0, 13, 1010), seconds: 5, drift: V(9, 9, 12) }]);
  });
  w.goal(7, () => {
    const p = g.player.feet, on = levers.pulled;
    if (!on[GATE]) return p.y < 0.8 ? V(-4.7, 1.6, 860.2) : p.y < 2.4 ? V(-6.9, 3, 857) : V(-8.4, 5.8, 852.2);
    if (p.z < 868) return V(0, 1.4, 869);
    if (!guards.solved) { const i = GUARDS.findIndex((_, n) => !guards.right(n)), [x, y, z] = GUARDS[i]; return i > 0 && p.z < 893 ? V(-10.8, 3.4, p.y > 2.6 ? 894.6 : 888.4) : i === 1 && p.y < 2.6 ? V(-10.8, 3.4, 894.6) : V(x, y + 1.6, z); }
    if (p.z < 917.5) return V(0, 1.4, 917);
    if (p.z < 957.6) {
      if (!on[ISLAND]) { if (p.x > 11) return V(18.2, 1.5, 948); const s = [...STUMPS, ...SHAKY].find(([, , z]) => z > p.z + 1.2); return s ? V(s[0], s[1] + 0.4, s[2]) : V(boatX(w.time), 1.4, BOAT.z); }
      const s = p.x < 11 && p.z > 947 ? STONES.find(([x]) => x < p.x - 1.4) : p.x > 11 ? STONES[0] : null;
      return s ? V(s[0], s[1] + 0.4, s[2]) : p.z < 947 ? V(boatX(w.time), 1.4, BOAT.z) : V(-5, 0.6, 959);
    }
    if (!on[WEST] && !(on[EAST] && p.y < 1)) return p.y < 8 ? V(-18, 5, 971) : p.y < 10 && p.x < -12 ? V(-14, 11, 973.6) : p.y < 11 ? V(-6.5, 12.2, 974) : p.y < 14 ? V(-10.4, 15.2, 975) : V(-12, 19, 978.6);
    if (!on[EAST]) return p.y > 14 ? (p.x < -1.2 ? V(0, 17.8, PY.z) : V(9, 19, 978.6)) : p.x < 0 ? V(-18, 5, 971) : V(16.6, 3, 973);
    if (p.z < 979) return V(0, 1.6, PY.z);
    if (!court.solved) {
      if (court.awake[0] && !court.raised) return V(28, 1, 998.5);
      const want = court.awake[0] ? [7, 5, -1, 1] : [7, 5, 1, -1], i = want.findIndex((s, n) => s >= 0 && court.steps[n] !== s);
      return i < 0 ? null : V(court.mirrors[i].x, BEAM_Y, court.mirrors[i].z);
    }
    if (p.y < 6.6 && p.z < 1009.6) return V(0, 1.6, 1009);
    if (p.z < 1031.6) {
      if (p.y < 6.6) return V(9, 4, 1012.4);
      if (p.y < 11.4) return p.z < 1016 ? V(16.6, 8, 1019.4) : p.x > 14 ? V(sledX(w.time), 8.4, SLED.z) : p.x > 3 ? V(0.6, 8.8, 1022.6) : V(-2.6, 11, 1023);
      if (!timed.open) return pullAt.add(V(0, 0.9, 0));
      return p.z < 1027.6 && p.x < -9 ? V(-12.2, 12.8, 1029.6) : p.x < -9 ? V(-6.6, 13, 1029.4) : p.x < -4.6 ? V(shuttleX(w.time), 13, SHUTTLE.z) : V(9, 13.4, 1031);
    }
    return seal.open ? out : boss.beasts[0].at;
  });
  k.checkpoint('desert', DESERT.x, 0, DESERT.z, 0, 3, null);
  k.checkpoint('desert-1', 0, 0, 872.4, 0, 3);
  k.checkpoint('desert-2', 0, 0, 920.6, 0, 3, [2.2, 0]);
  k.checkpoint('desert-3', 15.4, 0.6, 946.4, -0.6, 2.6, [0.6, -1.6]);
  k.checkpoint('desert-4', -3, 0, 960.4, 0, 3.2, [-2, 0]);
  k.checkpoint('desert-5', 0, 0, 981.6, 0, 2.6, [1.9, 0]);
  k.checkpoint('desert-6', 16.8, 7, 1012.4, 0, 2.4, [1.5, -1.4]);
  k.checkpoint('desert-7', -11.6, 12, 1023.8, 0, 2.2, [-1.6, -1]);
  k.checkpoint('desert-8', 9, TOP, 1033.8, 0, 2.6, [2.2, 0]);

  yield 0.91;
  // ───── life ─────
  k.den({ key: 'z7-jackals', kind: 'jackal', y: 0, area: { x0: -3.2, x1: 6.4, z0: 847.6, z1: 863 }, wake: 13, spots: [{ x: 0.5, z: 860.5, yaw: Math.PI }, { x: 4.6, z: 859, yaw: Math.PI }, { x: -2, z: 862, yaw: 2.8 }], hint: 'Szakale! Nie daj się okrążyć' });
  k.den({ key: 'z7-scorp-1', kind: 'scorpion', y: 0, area: { x0: -5.4, x1: 5.4, z0: 875.4, z1: 889.4 }, wake: 11, spots: [{ x: -4, z: 885, yaw: 2.6 }, { x: 4.4, z: 888, yaw: Math.PI }], hint: 'Skorpiony. Odskocz, gdy kolec idzie w górę' });
  k.den({ key: 'z7-scorp-2', kind: 'scorpion', y: 0, area: { x0: -5.6, x1: 5.6, z0: 899.4, z1: 913.6 }, wake: 11, spots: [{ x: 2, z: 909.6, yaw: Math.PI }, { x: -4.4, z: 904, yaw: 2 }] });
  k.den({ key: 'z7-court-pack', kind: 'jackal', y: 0, area: { x0: -12, x1: 12, z0: 985.4, z1: 1005.6 }, wake: 19, spots: [{ x: -5, z: 1003, yaw: Math.PI }, { x: 1, z: 1004.6, yaw: Math.PI }, { x: 6.4, z: 1002.6, yaw: Math.PI }, { x: -9, z: 1004, yaw: 2.6 }] });
  k.den({ key: 'z7-scorp-3', kind: 'scorpion', y: 0, area: { x0: -8.6, x1: 8.8, z0: 962, z1: 968.6 }, wake: 9, spots: [{ x: 5, z: 967, yaw: -2.4 }, { x: -7, z: 965, yaw: 2 }] });
  k.medkit('z7-kit-1', 14.4, Math.max(0, ground7(14.4, 903.6)), 903.6);
  k.medkit('z7-kit-2', 6.4, 0, 961.6);
  k.medkit('z7-kit-3', 22.6, 0, 1001.6);
  k.medkit('z7-kit-4', 13, TOP, 1033.6);

  // ───── wreckage and small things ─────
  rubble(-6, 0, 964.6, 6, 6, 40); rubble(12, 0, 967.4, 9, 6, 50); rubble(-9.6, 0, 988, 5, 5, 30); rubble(11, 0, 1004.4, 5, 4, 26); rubble(-15, TOP, 1034.4, 5, 3, 24); rubble(6.4, 0, 866, 4, 3, 26);
  for (const [x, z] of [[-15.6, 906], [14.6, 879.4], [-15, 885.4], [13.4, 966]] as const) k.put(E.glyphWall({ w: 1.7, h: 1.3, d: 1.5, seed: seed(), plain: true }), x, ground7(x, z) + 0.15, z, x);
  for (const [x, y, z, n] of [[-6.4, 0, 921.6, 4], [16.8, 0.6, 950.4, 3], [-17.2, 0, 994, 5], [17.4, 0, 989.4, 4], [18, 7, 1014.6, 3], [16.4, TOP, 1033.8, 4]] as const) k.put(E.pots({ count: n, radius: 0.9, seed: seed() }), x, y, z);
  for (const [x, z, h] of [[-15.4, 887.6, 5.4], [-19, 960.4, 7], [20.4, 966, 6.4], [-6.6, 836.6, 5]] as const) k.palm(x, ground7(x, z) - 0.15, z, h);
  let wind: { stop(): void }[] = [];
  w.onActive(7, (on) => {
    if (on && !wind.length) wind = [g.audio.loop('wind', V(-20, 8, 900), 0.5, 14), g.audio.loop('wind', V(10, 16, 1000), 0.55, 14)];
    if (!on) { wind.forEach((l) => l.stop()); wind = []; }
  });
  for (const q of [canyon, fore, field, rear, roofs, inner, all]) yield* q.finalize();
}

/** the same models with less detail for weaker machines; `rate` 0 = as they are */
function lean<T extends object>(e: T, rate: number): T {
  if (!rate) return e;
  // size of the smallest detail that stays, metres
  const cell: Record<string, (o: Record<string, number>) => number> = {
    sphinx: (o) => o.length * 0.026, pharaoh: (o) => o.height * 0.026, anubis: (o) => o.height * 0.03, stoneDoor: () => 0.12, glyphWall: () => 0.26, lotusColumn: (o) => o.radius * 0.22, pylon: () => 0.26, obelisk: () => 0.1,
    farPyramid: (o) => o.base * 0.05, canopic: () => 0.05, treasure: () => 0.12, pots: () => 0.1, wallPainting: () => 0.03, slab: () => 0.13, dial: () => 0.035, barque: () => 0.06, fallenObelisk: () => 0.09,
    greatBowl: () => 0.14, block: (o) => Math.min(0.26, Math.max(0.1, 0.045 * (o as unknown as number))), checkpoint: () => 0.08, mirror: () => 0.07, sunRelief: () => 0.07, brazier: () => 0.05, emitter: () => 0.05, counterweight: () => 0.08, column: () => 0.16,
  };
  // faces keep their features: from this height on the grid is three times finer
  const head: Record<string, (o: Record<string, number>) => number> = { sphinx: (o) => o.length * 0.45, pharaoh: (o) => o.height * 0.76 };
  const coarser = (m: Mesh, c: number, y0: number): void => {
    const [P, N, U, C] = ['position', 'normal', 'uv', 'color'].map((n) => m.getVerticesData(n)), I = m.getIndices();
    if (!P || !N || !U || !C || !I) return;
    /** the triangles that pass, with the vertices they use */
    const part = (pass: (top: number, low: number) => boolean, size: number) => {
      const to = new Map<number, number>(), J: number[] = [], pick = (A: ArrayLike<number>, n: number) => { const o = new Float32Array(to.size * n); for (const [i, k] of to) for (let j = 0; j < n; j++) o[k * n + j] = A[i * n + j]; return o; };
      for (let i = 0; i < I.length; i += 3) {
        const y = [I[i], I[i + 1], I[i + 2]].map((v) => P[v * 3 + 1]);
        if (pass(Math.max(...y), Math.min(...y))) for (let j = 0; j < 3; j++) { const v = I[i + j]; if (!to.has(v)) to.set(v, to.size); J.push(to.get(v)!); }
      }
      return thinOut(pick(P, 3), pick(N, 3), pick(U, 2), pick(C, 4), J, size);
    };
    // the two parts overlap by a hand's breadth, so no slit opens between them
    const list = y0 === Infinity ? [part(() => true, c)] : [part((_t, low) => low < y0, c), part((top) => top > y0 - c, c / 3)], d = new VertexData();
    const all = (k: 'P' | 'N' | 'U' | 'C') => list.flatMap((q) => Array.from(q[k]));
    d.positions = all('P'); d.normals = all('N'); d.uvs = all('U'); d.colors = all('C');
    d.indices = list.flatMap((q, i) => Array.from(q.I, (v) => v + (i ? list[0].P.length / 3 : 0)));
    d.applyToMesh(m);
  };
  return new Proxy(e, {
    get(t, name) {
      const f = Reflect.get(t, name, t) as unknown, size = cell[name as string];
      if (typeof f !== 'function') return f;
      return (...a: Record<string, number>[]) => {
        const p = (f as (...a: unknown[]) => PropPart | Mesh).apply(t, a);
        if (size) for (const m of 'meshes' in p ? p.meshes : [p]) coarser(m, size(a[0]) * rate, head[name as string]?.(a[0]) ?? Infinity);
        return p;
      };
    },
  });
}

/** pairs of core + halo cylinders, one pair per possible stretch of the ray */
function beams(g: Game, k: LevelKit): Mesh[] {
  const s = g.ctx.scene, mk = (name: string, c: Color3, alpha: number) => Object.assign(new StandardMaterial(name, s), { emissiveColor: c, disableLighting: true, fogEnabled: false, alpha, alphaMode: 1, disableDepthWrite: true });
  const core = mk('sunCore', new Color3(1, 0.93, 0.7), 0.95), halo = mk('sunHalo', new Color3(1, 0.66, 0.24), 0.24);
  return Array.from({ length: 12 }, (_, i) => {
    const m = CreateCylinder('sunray', { height: 1, diameter: i % 2 ? 0.36 : 0.09, tessellation: 12, cap: 0 }, s);
    m.material = i % 2 ? halo : core;
    m.parent = k.root;
    m.isPickable = false;
    m.setEnabled(false);
    return m;
  });
}
