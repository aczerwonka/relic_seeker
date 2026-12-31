import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { GatePuzzle, GuardianPuzzle, LeverPuzzle } from '../gameplay/PuzzleSystem';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { WestProps } from '../assets/props/west';
import { createGodRay } from '../shaders/GodRaysShader';
import { fbm3, noise3, ridge3 } from '../assets/Geometry';
import { createWaterfall } from '../shaders/WaterfallShader';
import { Tween } from './anim';
import { LevelKit } from './LevelKit';
import { besideGorge, buildGorge, gorge, onFloor, outside } from './Zone1_Gorge';
import type { Game } from './World';
import { passage12 } from './Passages';
import type { Build } from './Stages';

export const START = new Vector3(0, 0.05, -69);
export const TITLE_SPOT = new Vector3(-4.6, 0.05, -11.2);
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** drifts of earth that bury the ruins: [x, z, height, radius] */
const MOUNDS = [[-26, -31, 2.2, 8], [-29, -11, 1.1, 6], [-14, -34, 1.1, 6], [25, -27, 2.2, 10], [29, -13, 1.5, 7], [14, -34, 1, 6], [-29, -6, 1.4, 5.5], [30, 32, 2.6, 7], [-31, 33, 2.2, 6], [12.5, 34, 0.9, 4.5], [-13.5, 33, 1.3, 5], [17, -14, 0.7, 5], [-16, -13, 0.8, 5.5], [-19, 8, 0.8, 4.5]] as const;
/** way out of the crypt in the north-west corner of the courtyard */
const HATCH = { x0: -30.6, x1: -26.6, z0: 7.6, z1: 11.4 };
/** the court lies on the floor of a small valley: where its sides rise; east of the falls they close up with the cliff */
const foot = (x: number, z: number): number => (x < 0 ? 31.3 : 30.6 - 2.2 * sm(-10.5, -7, z) * sm(15, 11, z)) + 0.35 * noise3(z * 0.22, x < 0 ? 3 : 8, 0.5);
/** metres into the side of the valley */
const inSide = (x: number, z: number): number => Math.abs(x) - foot(x, z);
/** a soft toe, then too steep to climb, then the wooded shoulder */
const side = (x: number, z: number): number => {
  const d = inSide(x, z), toe = 0.09 * Math.max(0, Math.min(3, d + 3)) ** 2;
  return d <= 0 ? toe : toe + (d < 6.4 ? 1.95 * d : 12.5 + (d - 6.4) * 0.5) + 0.7 * noise3(x * 0.45, 4, z * 0.45) * Math.min(1, d * 0.6);
};
const onCourt = (x: number, z: number): boolean => inSide(x, z) < 6;
export const ground1 = (x: number, z: number): number => {
  if (Math.abs(z) > 36 && Math.abs(x) < 30) return -2; // behind the walls
  let y = -0.34 + 0.2 * noise3(x * 0.16, 1, z * 0.16) + 0.1 * noise3(x * 0.5, 2, z * 0.5);
  for (const [a, b, h, r] of MOUNDS) { const q = 1 - ((x - a) ** 2 + (z - b) ** 2) / (r * r); if (q > 0) y += h * q * q * (3 - 2 * q); }
  const pool = Math.min(Math.max(-11.4 - x, x - 20), 99), pz = Math.max(-9.2 - z, z - 13.2), k = sm(0, 2.5, Math.max(pool, pz)); // the pool rim stays clear
  const hatch = sm(0, 2, Math.max(HATCH.x0 - 0.3 - x, x - HATCH.x1 - 0.3, HATCH.z0 - 0.3 - z, z - HATCH.z1 - 0.3)), q = k * hatch; // nor does earth lie over the hatch of the crypt
  const d = inSide(x, z);
  return (y * q - 0.5 * (1 - q)) * (1 - sm(-1, 1, d)) + side(x, z) * (d > 0 ? 1 : hatch);
};
/** the valley the sanctuary overlooks in the west */
const valley = (x: number, z: number): number => {
  const e = -x - 6 + 26 * sm(-38, -30, z), far = Math.max(0, e - 90);
  return -5 - 15 * sm(8, 60, e) + 0.42 * far * (0.35 + 0.65 * ridge3(x * 0.011, 3, z * 0.011, 3)) + 7 * fbm3(x * 0.02, 1, z * 0.02, 3);
};

/** jungle slopes that close the view everywhere the valley does not */
const slope = (d: number, x: number, z: number): number => 0.72 * d + 9 * fbm3(x * 0.028, 5, z * 0.028, 3) * Math.min(1, d / 14) + 0.3 * Math.max(0, d - 34) * ridge3(x * 0.014, 7, z * 0.014, 3);
const rim = (d: number, crown: number): number => 1.05 * crown * (1 - sm(0, 4.5, d)); // tree crowns get lower towards an edge, or one looks under them
const slopeSouth = (x: number, z: number): number => mixS(southOnly(x, z), x, z);
const mixS = (h: number, x: number, z: number): number => { const k = sm(-60, -40, z) * sm(10, 28, x); return k ? h * (1 - k) + slopeEast(x, z) * k : h; };
const southOnly = (x: number, z: number): number => { const d = x - (z < -60 ? 4.6 : 3.1); return (d < 0 ? 1.6 * d : slope(d, x, z)) - 0.9 - 3.4 * sm(-61.5, -60, z) * sm(-56, -57.5, z); };
const slopeEast = (x: number, z: number): number => slope(Math.max(0, x - 32.5), x, z) - 1.2 - rim(x - 32, 6);
/** behind the wall it comes down out of sight, over the gate it stays above the cave */
const slopeNorth = (x: number, z: number): number => { const k = sm(-74, -40, x), out = sm(33, 37, Math.abs(x)), h = 9.4 + slope(Math.max(0, z - 41), x, z) * 0.8 - rim(z - 40, 7) * out + (1 - out) * (3.6 - 8 * (1 - sm(40, 44, z)) * sm(6, 8.5, Math.abs(x))); return k < 1 ? valley(x, z) * (1 - k) + h * k : h; };

const inGorge = (x: number, z: number): boolean => !outside(x, z);

export function* buildZone1(g: Game): Build {
  const k = new LevelKit(g, 1), P = g.props, W = new WestProps(g.ctx.scene, g.mats), w = g.world;

  buildGorge(k);

  // ───── courtyard floor around the pool (x -10..20, z -8..12) ─────
  k.slab(0, 0, -22, 64, 4, 28, { mat: 'paving', bevel: 0.06 });
  k.slab(0, 0, 24, 64, 4, 24, { mat: 'paving', bevel: 0.06 });
  { // the west court is the roof of the crypt, with a hatch in it
    const H = HATCH, roof = (x0: number, x1: number, z0: number, z1: number) => k.slab((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, 1, z1 - z0, { mat: 'paving', bevel: 0.05 });
    roof(-32, -10, -8, H.z0); roof(-32, -10, H.z1, 12); roof(-32, H.x0, H.z0, H.z1); roof(H.x1, -10, H.z0, H.z1);
  }
  k.slab(26, 0, 2, 12, 4, 20, { mat: 'paving', bevel: 0.06 });
  k.slab(5, -3, 2, 30.4, 1, 20.4, { mat: 'paving', shadow: false });
  k.slab(36, -0.05, -22, 9, 3, 28, { mat: 'cliff', look: 'block', meta: { noGrab: true } });
  const pool = k.water({
    center: V(5, -0.45, 2), width: 30, depth: 20, shape: 'rect', shallow: new Color3(0.12, 0.42, 0.42), deep: new Color3(0.015, 0.11, 0.15), bedDepth: 2.55,
    waveHeight: 0.045, foamSpots: [{ x: 17.8, z: 2, r: 5 }], shoreFoam: true, planarReflection: true, flow: { x: -0.12, z: 0.02 },
  }, -3);
  // pool rim, a little over the edge: level with the floor's side the two would flicker
  for (const [x, z, a, b] of [[5, -8.32, 30, 0.76], [5, 12.32, 30, 0.76], [-10.32, 2, 0.76, 21.4]] as const) k.slab(x, 0.16, z, a, 0.5, b, { mat: 'sandstone', bevel: 0.05 });
  // a mosaic on the bottom of the basin, blocks to climb out over
  k.put(W.sunFloor(3.4), 10.5, -2.99, 2.4);
  for (const [x, z] of [[-7.6, 10.6], [15.6, -6.6]] as const) k.slab(x, -1.75, z, 2.8, 1.5, 2.6, { mat: 'mossStone', look: 'rock' });
  k.put(P.rubble({ width: 26, depth: 17, count: 80, seed: k.nextSeed(), mat: 'mossStone' }), 5, -3, 2);
  k.put(P.column({ height: 5, radius: 0.55, mat: 'sandstone', broken: true, seed: k.nextSeed() }), 6.4, -2.6, -4.6).root.rotation.set(Math.PI / 2 - 0.05, 0.9, 0);
  // broken pillars across the water
  for (const [x, top, z] of [[0, 0.5, -4.4], [2.2, 0.9, -0.2], [-1, 1.3, 3.8], [0.4, 0.8, 8]] as const) {
    k.put(P.column({ height: top + 3, radius: 1.12, mat: 'sandstone', broken: true, seed: k.nextSeed() }), x, -3, z);
    k.cyl(x, -3, z, 1.12, top + 3);
  }

  yield 0.07;
  // ───── walls ─────
  for (const s of [-1, 1]) {
    k.put(P.block(27, s < 0 ? 8 : 10, 2.4, { mat: 'sandstone', seed: k.nextSeed(), moss: 0.3, ruin: s < 0 ? 1 : 0.7, faces: 'ns' }), s * 17.4, s < 0 ? 4 : 5, -37);
    k.wall(s * 18, 8, -36.9, 29, 20, 3);
    k.put(P.vines({ width: 9, length: 6, count: 34, seed: k.nextSeed() }), s * 13, s < 0 ? 5 : 7, -35.7, Math.PI);
    k.put(P.block(2.2, 8.5, 24, { mat: 'sandstone', seed: k.nextSeed(), moss: 0.35, ruin: 0.9, faces: 'nsew' }), s * 32.6, 4.25, 25);
    k.wall(s * 32.6, 4, 25, 2, 8, 24);
    k.wall(s * 38, 18, -1, 3, 44, 92); // high on the slope, out of reach
    // ruined arcades throw the long shadows
    for (let i = 0; i < 4; i++) if (!(s > 0 && i === 2)) k.arch(s * 26.5, 0, -30 + i * 5.4, 3, 4.4, 1.3, 1.2, 'sandstone', Math.PI / 2); // neighbours just touch
    if (s < 0) k.column(-26.5, 0, -10.6, 5.4, 0.62, 'sandstone', true);
    k.column(s * 11, 0, -30, 6.2, 0.66, 'sandstone');
    k.column(s * 11, 0, -22, s > 0 ? 6.2 : 2.7, 0.66, 'sandstone', s < 0);
    k.column(s * 11, 0, -14, s > 0 ? 3.6 : 6.2, 0.66, 'sandstone', s > 0);
    // north wall and guardians
    k.put(P.block(28, 13, 3, { mat: 'sandstone', seed: k.nextSeed(), moss: 0.25, ruin: 0.45, faces: 's' + (s < 0 ? 'e' : 'w') }), s * 18.6, 6.5, 37.6);
    for (const q of [11.6, 18.8, 26.5]) k.put(P.block(1.7, 10.6, 1.4, { mat: 'sandstone', seed: k.nextSeed(), moss: 0.4, ruin: q > 12 ? 0.7 : 0, faces: 'sew' }), s * q, 5.3, 35.8), k.wall(s * q, 5.3, 35.8, 2.1, 10.6, 1.9); // buttresses
    k.wall(s * 18.6, 11, 37.35, 28, 24, 3.3);
    k.put(P.block(1.5, 10.4, 2.8, { mat: 'templeStone', seed: k.nextSeed(), faces: 'sn' + (s < 0 ? 'e' : 'w') }), s * 4.72, 5.6, 38); // jambs
    k.put(P.sunRelief({ radius: 2.2, mat: 'relief' }), s * 14.2, 8.6, 35.92);
    k.put(P.statue({ height: 7.6, mat: 'sandstone', seed: 7 }), s * 8.6, 1, 33.8);
    k.box(s * 8.6, 4, 33.8, 3, 7, 2.6, { noGrab: true });
    k.put(P.vines({ width: 6, length: 7, count: 26, seed: k.nextSeed() }), s * 22.6, 8.6, 35.9);
    k.brazier(s * 5.4, 1, 31.4, 0.42, true);
  }
  k.arch(0, 0, -37, 5, 6.4, 2.6, 1.6, 'sandstone');
  k.put(P.block(17, 3.4, 3, { mat: 'relief', seed: k.nextSeed(), bevel: 0.1 }), 0, 12.4, 37.4);
  k.wall(0, 16, 37.6, 12, 12, 3);
  for (const s of [-1, 1]) k.put(P.block(2.4, 13, 4.6, { mat: 'cliff', seed: k.nextSeed() }), s * 5.8, 5.5, 41); // rock between the wall and the mouth of the cave
  k.put(P.cliff({ width: 24, height: 7, depth: 5, mat: 'cliff', seed: 77 }), 0, 11, 41.6); // and over it
  // dais in front of the gate
  k.slab(0, 1, 34.5, 22, 1.4, 7, { mat: 'paving' });
  k.stairs(0, 0, 28.4, 12, 2.6, 1, 0, 'sandstone');

  yield 0.14;
  // ───── west: an old retaining wall under the slope; east: the mountain ─────
  k.put(P.block(1.3, 1.7, 21, { mat: 'sandstone', seed: k.nextSeed(), moss: 0.5, ruin: 0.8, faces: 'e' }), -30.9, 0.75, -24); k.wall(-30.9, 0.7, -24, 1.3, 1.4, 21);
  for (const [z, h, b] of [[-33, 6.4, false], [-26.5, 6.4, false], [-20, 3.1, true], [-13.5, 5, true]] as const) k.column(-29.3, 0, z, h, 0.6, 'sandstone', b);
  k.put(P.block(1.5, 1, 8, { mat: 'relief', seed: k.nextSeed(), bevel: 0.06 }), -29.3, 6.9, -29.8);
  for (const [x, y, z, a, h, b] of [
    [-41, 3, 14, 17, 26, 19], [-37, -1, 1, 9, 15, 10], [-39, 5, 31, 15, 31, 18],
    [40, 4, -30, 16, 25, 18], [38.6, 1, -22.4, 13, 20, 9], [39, 3, -37.5, 14, 22, 9], [37, 0, -7, 9, 18, 9], [37.5, 2, 41, 14, 24, 12], [-38, 1, 41, 14, 22, 12], [37.5, 2, -16, 11, 20, 13], [44, 9, -10, 18, 36, 22], [40, 7, 18, 17, 34, 17], [38, 3, 31, 13, 26, 15], [33, 2, -41, 15, 19, 11],
  ] as const) k.put(P.rock({ w: a, h, d: b, mat: 'cliff', seed: k.nextSeed() }), x, y, z);
  // the mountain above the gate
  for (const [x, z, a, h, b] of [[-24, 50, 30, 26, 15], [2, 54, 30, 34, 17], [27, 51, 28, 28, 16]] as const) k.put(P.rock({ w: a, h, d: b, mat: 'cliff', seed: k.nextSeed() }), x, 11 + h / 2, z, 0, { far: true });
  k.put(P.canopy({ x0: -36, x1: -3, z0: -140, z1: -38.4, step: 1.7, height: besideGorge(valley), crown: 5, open: inGorge }), 0, 0, 0, 0, { shadow: false });
  k.put(P.canopy({ x0: -4, x1: 36, z0: -110, z1: -38.4, step: 1.5, height: besideGorge(slopeSouth), crown: 4, climb: true, open: inGorge }), 0, 0, 0, 0, { shadow: false });
  k.put(P.canopy({ x0: -25, x1: 21, z0: -89, z1: -40, step: 1.7, height: (x, z) => gorge(x, z) - (onFloor(x, z) ? 9 : 1.4), crown: 3.6, open: (x, z) => onFloor(x, z) }), 0, 0, 0, 0, { shadow: false });
  k.put(P.canopy({ x0: 34, x1: 150, z0: -150, z1: -36, step: 3.4, height: slopeSouth, crown: 7 }), 0, 0, 0, 0, { shadow: false, far: true });
  k.put(P.canopy({ x0: -40, x1: 40, z0: -170, z1: -108, step: 3.4, height: (x, z) => (x < -4 ? valley(x, z) : slopeSouth(x, z)), crown: 7 }), 0, 0, 0, 0, { shadow: false, far: true });
  k.put(P.canopy({ x0: 32, x1: 150, z0: -38, z1: 60, step: 2.9, height: slopeEast, crown: 6 }), 0, 0, 0, 0, { shadow: false, far: true });
  k.put(P.canopy({ x0: -74, x1: 150, z0: 40, z1: 150, step: 3.4, height: slopeNorth, crown: 7, open: (x, z) => z < 48 && Math.abs(x) < 36 }), 0, 0, 0, 0, { shadow: false, far: true });
  k.put(P.canopy({ x0: -330, x1: -34, z0: -230, z1: 210, step: 2.7, height: valley, crown: 7.5 }), 0, 0, 0, 0, { shadow: false, far: true });
  for (const s of [-1, 1]) k.put(P.canopy({ x0: s < 0 ? -49 : 33, x1: s < 0 ? -33 : 49, z0: -46, z1: 41, step: 1.8, height: (x, z) => ground1(x, z) - (onCourt(x, z) ? 8 : 1.4), crown: 4, open: onCourt }), 0, 0, 0, 0, { shadow: false });
  // a drowned temple far out in the green
  for (let i = 0; i < 5; i++) { const q = 44 - i * 8.4; k.put(P.block(q, 6.4, q, { mat: 'sandstone', seed: k.nextSeed(), moss: 0.6, course: 2.1 }), -150, -24 + i * 6.3, -48, 0.5, { shadow: false }); }
  for (const [x, y, z, a, h, b] of [[-105, -8, -128, 26, 62, 24], [-190, 4, 20, 40, 84, 36], [-120, -6, 64, 24, 60, 26], [-230, 12, -90, 50, 96, 44]] as const) k.put(P.rock({ w: a, h, d: b, mat: 'cliff', seed: k.nextSeed() }), x, y, z, 0, { shadow: false, far: true });

  // collapsed wall closes the dry way round on the west
  k.put(P.block(23, 5.4, 2.6, { mat: 'sandstone', seed: k.nextSeed(), moss: 0.5, ruin: 0.8, faces: 'nse' }), -21.5, 2.7, 2);
  k.wall(-21.4, 5, 2, 23, 12, 2.6);
  k.put(P.rubble({ width: 20, depth: 5, count: 70, seed: k.nextSeed(), mat: 'sandstone' }), -21, 0, -1.5);

  yield 0.2;
  // ───── waterfall cliff, x = 20 ─────
  const face = Math.PI / 2;
  k.put(P.cliff({ width: 9, height: 17, depth: 8, mat: 'cliff', seed: k.nextSeed() }), 24, -3, -5, face);
  k.put(P.cliff({ width: 9, height: 17, depth: 8, mat: 'cliff', seed: k.nextSeed() }), 24, -3, 9, face);
  k.put(P.cliff({ width: 24, height: 13.5, depth: 8, mat: 'cliff', seed: k.nextSeed() }), 24.2, 3.4, 2, face);
  k.wall(25.95, 6, -4.6, 11, 26, 9.6);
  k.wall(25.95, 6, 8.6, 11, 26, 8.4);
  k.wall(25.6, 10.2, 2, 11, 14, 5);
  k.wall(28, 2, 2, 4, 6, 5);
  k.slab(23.2, 0.02, 2, 6.4, 0.5, 4.2, { mat: 'wetStone' });
  k.secret(0, 24.6, 0.02, 2);
  const fall = createWaterfall(g.ctx, { top: V(20.6, 15.6, 2), out: V(-1, 0, 0), width: 7.4, height: 16.05, bulge: 1.5 });
  fall.root.parent = k.root;
  const sheet = fall.root.getChildMeshes()[0], foam = fall.root.getChildMeshes()[1];
  w.onUpdate(1, (dt) => fall.update(dt));
  w.onActive(1, (on) => fall.setActive(on));
  w.onQuality((q) => fall.setQuality(q));
  let roar: { stop(): void } | null = null;
  w.onActive(1, (on) => {
    if (on && !roar) roar = g.audio.loop('waterfall', V(18, 1, 2), 1, 7);
    if (!on && roar) { roar.stop(); roar = null; }
  });

  yield 0.25;
  // ───── west tower: up the rocks ─────
  k.slab(-22, 10, 24, 8, 10, 8, { mat: 'sandstone', moss: 0.4, bevel: 0.1 });
  for (const [x, top, z, a, b] of [[-15.6, 1.1, 16.4, 3.4, 3], [-19, 2.2, 17.4, 3.4, 3.2], [-22.6, 3.3, 17.6, 3.4, 3.2], [-26.4, 4.4, 17.8, 3.6, 3.2], [-28.4, 5.5, 21.6, 3.6, 3.4], [-28.4, 7.6, 25.6, 3.8, 3.6]] as const)
    k.slab(x, top, z, a, top + 0.6, b, { mat: 'cliff', look: 'rock' });
  // ───── east tower: along the cornices ─────
  k.slab(22, 10, 25.3, 8, 10, 5.4, { mat: 'sandstone', moss: 0.2, bevel: 0.1 });
  k.slab(24.5, 10, 21.3, 3, 10, 2.6, { mat: 'sandstone' });
  k.slab(21.75, 7.7, 21.3, 2.5, 7.7, 2.6, { mat: 'sandstone' });
  k.slab(19.25, 5.2, 21.3, 2.5, 5.2, 2.6, { mat: 'sandstone' });
  k.slab(17.2, 2.7, 26.2, 1.6, 2.7, 3.4, { mat: 'mossStone' });
  k.slab(17.82, 5.2, 24.4, 0.4, 0.4, 7, { mat: 'relief', bevel: 0.03 });
  for (const s of [-1, 1]) {
    for (const [dx, dz] of [[-3.4, 3.4], [3.4, 3.4], [3.4, -3.4]] as const) k.column(s * 22 + dx, 10, 24 + dz, 3, 0.34, 'sandstone', true);
  }

  yield 0.28;
  // ───── levers and the gate ─────
  const puzzle = new GatePuzzle(), gate = P.gate({ width: 8, height: 9, thickness: 1.2 });
  k.put(gate, 0, 1, 37.4, 0, { live: true });
  let gateBody = k.box(0, 5.5, 37.4, 8, 9, 1.2, { noGrab: true });
  const open = new Tween(w, 1, 5, (t) => gate.setOpen(t));
  const weights = [-1, 1].map((s) => {
    const c = P.counterweight({ size: 1.5 });
    k.put(c, s * 6, 9.6, 35.6, 0, { live: true });
    return { c, drop: new Tween(w, 1, 1.4, (t) => { c.root.position.y = 9.6 - 7 * t * t; }) };
  });
  const OPEN = 'Brama do groty stoi otworem';
  /** what the gate still waits for */
  const missing = (): string => {
    const [a, b, disc] = puzzle.pulled, tower = !a && !b ? 'obie przeciwwagi na wieżach' : !a ? 'przeciwwaga zachodniej wieży' : !b ? 'przeciwwaga wschodniej wieży' : '';
    return `Brama czeka jeszcze na: ${[tower, disc ? '' : 'słoneczny dysk'].filter(Boolean).join(' i ')}`;
  };
  const openGate = (): void => {
    open.to(1, () => { gateBody.dispose(); });
    g.audio.play('gateOpen', V(0, 4, 37));
    g.bus.emit('solved', { puzzle: 'gate' });
  };
  const levers = [V(-22, 10, 25), V(22, 10, 25.4)].map((at, i) => {
    const l = P.lever();
    k.put(l, at.x, at.y, at.z, 0, { live: true });
    k.box(at.x, at.y + 0.3, at.z, 0.6, 0.6, 0.5, { noGrab: true });
    const turn = new Tween(w, 1, 0.7, (t) => l.setT(t));
    k.use({
      at: V(at.x, at.y + 0.9, at.z), radius: 1.9, label: 'Użyj dźwigni', key: 'interact', reach: 1, enabled: () => !puzzle.pulled[i],
      act: () => {
        if (!puzzle.pull(i)) return;
        turn.to(1);
        g.audio.play('lever', at);
        g.saveNow();
        const last = puzzle.solved;
        g.cutscene([{ eye: V(i ? 9 : -9, 5.5, 20), look: V(0, 5, 37), seconds: last ? 6.4 : 3.2, drift: V(0, -1, 3) }], () => {
          g.bus.emit('toast', { text: last ? OPEN : missing() });
          g.saveNow();
        });
        weights[i].drop.to(1, () => { g.audio.play('chainDrop', V(0, 4, 36)); g.fx.dust(V((i * 2 - 1) * 6, 1.8, 35), 2); });
        if (last) openGate();
      },
    });
    return turn;
  });
  w.persist('levers', puzzle, () => {
    levers.forEach((l, i) => { l.snap(+puzzle.pulled[i]); weights[i].drop.snap(+puzzle.pulled[i]); });
    socket.setEnabled(puzzle.pulled[GatePuzzle.DISC]);
    open.snap(+puzzle.solved);
    gateBody.dispose();
    if (!puzzle.solved) gateBody = k.box(0, 5.5, 37.4, 8, 9, 1.2, { noGrab: true });
  });

  yield 0.39;
  // ───── aqueduct over the east arcade: the way to the sluice ─────
  const AQ = { x: 26.5, y: 6.3 }, WHEEL = V(AQ.x, AQ.y, -11.4);
  const deck = (z0: number, z1: number) => {
    k.slab(AQ.x, AQ.y, (z0 + z1) / 2, 2.6, 0.75, z1 - z0, { mat: 'sandstone', moss: 0.35 });
    k.slab(AQ.x + 1.12, AQ.y + 0.55, (z0 + z1) / 2, 0.36, 0.6, z1 - z0 - 0.1, { mat: 'mossStone', meta: { noGrab: true } });
  };
  deck(-32.9, -27.3); deck(-27.3, -21.7); deck(-16.7, -10);
  for (const z of [-32.4, -27.3, -22.2, -16.2, -11.2]) k.put(P.block(1.18, 1.8, z === -27.3 ? 3.2 : 1.7, { mat: 'sandstone', seed: k.nextSeed(), moss: 0.3 }), AQ.x, 4.75, z); // spandrels
  const pier = new TransformNode('pier', g.ctx.scene), drum = P.column({ height: 5.8, radius: 0.7, mat: 'sandstone', broken: true, seed: k.nextSeed() });
  drum.root.parent = pier; drum.root.position.y = -5.8;
  k.collapse(AQ.x, AQ.y, -19.2, 2.3, { root: pier, meshes: drum.meshes });
  k.slab(23.6, 2.5, -33.3, 2.8, 4, 2.8, { mat: 'cliff', look: 'rock' });
  k.slab(26.6, 4.4, -34.2, 3, 6, 2.3, { mat: 'cliff', look: 'rock' });
  k.put(P.foliage({ width: 1.8, depth: 20, count: 60, seed: k.nextSeed(), kind: 'mixed', ground: (x, z) => (Math.abs(z + 2.2) < 3.2 || Math.abs(x) < 0.45 ? NaN : 0.02) }), AQ.x - 0.2, AQ.y, -21.5);
  k.put(P.vines({ width: 5, length: 3.4, count: 16, seed: k.nextSeed() }), AQ.x - 1.34, AQ.y - 0.05, -30, Math.PI / 2);
  k.put(P.vines({ width: 4, length: 2.6, count: 14, seed: k.nextSeed() }), AQ.x - 1.34, AQ.y - 0.05, -13.6, Math.PI / 2);

  // ───── crypt of the guardians under the west court: x -31.4..-20, z -7.4..11.4 ─────
  // drawn from inside, through the hatch and, once the pool is low, through its door
  let poolT = 0;
  const c = k.cell((p) => p.y < -0.9 || Math.hypot(p.x + 28.6, p.z - 9.5) < 15 || poolT > 0 && (poolT < 1 || Math.abs(p.z) < 16 && p.x < 24));
  const FL = -6.6, HIGH = -0.45, LOW = -2.72, DRY = -6.86, FULL = -2, stoneMat = 'wetStone' as const, vault = { noGrab: true };
  const mass = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, faces = 'nsew', moss = 0.35, to = c) => {
    to.put(P.block(x1 - x0, y1 - y0, z1 - z0, { mat: stoneMat, seed: c.nextSeed(), moss, faces }), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    c.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, vault);
  };
  // plain masonry behind the walls keeps the sun out of their joints
  for (const [x0, x1, z0, z1] of [[-33.4, -32.3, -9.3, 13.4], [-33.4, -19, 12.4, 13.4], [-33.4, -19, -9.3, -8.4], [-20, -18.9, -9.3, -6], [-20, -18.9, -1, 13.4], [-20, -9.8, -7, -6], [-20, -10.9, -1, 0]] as const) c.put(P.block(x1 - x0, 7.6, z1 - z0, { mat: 'cliff', seed: c.nextSeed() }), (x0 + x1) / 2, -4.2, (z0 + z1) / 2);
  mass(-11.2, -10, -4, -1, -8, -5, 'nsew', 0.35, k); mass(-11.2, -10, -4, -1, -2, 12, 'nsew', 0.35, k); // pool wall with the doorway
  c.slab(-12.3, -3, -3.5, 4.4, 1, 3.4, { mat: stoneMat });
  mass(-20.1, -10.9, -7.4, -0.9, -6.2, -5, 'n'); mass(-20.1, -10.9, -7.4, -0.9, -2, -0.8, 's');
  c.stairs(-14.5, -3, -3.5, 3.2, 5.6, FL, 3, stoneMat);
  c.arch(-20.4, FL, -3.5, 3, 3.7, 1.1, 0.8, stoneMat, Math.PI / 2);
  mass(-20.6, -19.8, FL + 4.2, -0.9, -5.4, -1.6, 'ew');
  mass(-21, -19.8, -7.7, -0.9, -8, -5, 'w'); mass(-21, -19.8, -7.7, -0.9, -2, 12, 'w');
  mass(-32.6, -31.4, -7.7, -0.9, -8.4, 12.4, 'e');
  mass(-32, -19.8, -7.7, -0.9, -8.6, -7.4, 'n', -0.45); // nothing grows over the signs mass(-32, -19.8, -7.7, -0.9, 11.4, 12.6, 's');
  // floor round a sunken basin, an island with the mosaic of the hours in it
  const B = { x0: -29, x1: -22.6, z0: -0.6, z1: 6.6 }, C = V(-25.8, FL, 3);
  for (const [x0, x1, z0, z1] of [[-32, -19.8, -8, B.z0], [-32, -19.8, B.z1, 12], [-32, B.x0, B.z0, B.z1], [B.x1, -19.8, B.z0, B.z1]] as const) c.slab((x0 + x1) / 2, FL, (z0 + z1) / 2, x1 - x0, 1.2, z1 - z0, { mat: stoneMat, bevel: 0.06 });
  c.slab(C.x, -7.5, C.z, 7, 0.5, 8, { mat: stoneMat, shadow: false });
  c.put(P.column({ height: 0.86, radius: 2.02, mat: stoneMat, broken: true, seed: c.nextSeed() }), C.x, -7.55, C.z);
  c.put(W.sunFloor(2.1), C.x, FL, C.z);
  c.cyl(C.x, -7.6, C.z, 2.1, 1);
  for (const x of [-29.8, -25.7, -21.6]) c.put(P.block(0.62, 0.7, 19.4, { mat: stoneMat, seed: c.nextSeed(), moss: 0.4 }), x, -1.34, 2, 0, { shadow: false }); // ribs under the roof
  for (const z of [-6.4, -0.9, 6.9]) for (const x of [-30.9, -21.5]) { // piers along the walls
    if (x > -22 && z < 0) continue;
    c.put(P.block(0.9, 5.4, 0.9, { mat: stoneMat, seed: c.nextSeed(), moss: 0.4, bevel: 0.08 }), x, FL + 2.7, z);
    c.box(x, FL + 2.7, z, 0.95, 5.4, 0.95, vault);
  }
  // balcony below the hatch: out of reach until the water comes
  c.slab(-28.8, -1.5, 9.5, 5.2, 0.8, 3.8, { mat: stoneMat, moss: 0.5 });
  for (const x of [-30.6, -28.8, -27]) c.put(P.block(0.5, 1.1, 0.9, { mat: stoneMat, seed: c.nextSeed(), bevel: 0.1 }), x, -2.8, 10.9);
  c.put(P.vines({ width: 3.6, length: 2.6, count: 14, seed: c.nextSeed() }), -28.7, -2, 7.56);
  c.put(P.vines({ width: 3, length: 2.4, count: 12, seed: c.nextSeed() }), -28.6, -0.4, 11.3);
  c.put(P.rubble({ width: 9, depth: 5, count: 44, seed: c.nextSeed(), mat: stoneMat }), -25.6, FL, 9);
  c.put(P.rock({ w: 2.6, h: 1.7, d: 2, mat: 'caveRock', seed: c.nextSeed() }), -22.4, FL + 0.5, 10.2, 0.6); c.wall(-22.4, FL + 0.6, 10.2, 2, 1.4, 1.6);

  const crypt = c.water({ center: V(-21.4, DRY, 2), width: 20.4, depth: 19, shape: 'rect', shallow: new Color3(0.05, 0.22, 0.2), deep: new Color3(0.006, 0.05, 0.055), bedDepth: 0.64, waveHeight: 0.03, shoreFoam: false, flow: { x: 0.05, z: 0.08 } }, -7.5);
  const lamps = [c.fireBowl(-30.4, FL, 1.4, 0.4), c.fireBowl(-21.7, FL, 5, 0.4), c.brazier(-21.3, FL, -6.7, 0.34, true)];

  // guardians: dawn looks east, noon south, dusk west
  const guards = new GuardianPuzzle([2, 1, 3], [1, 2, 3]), GX = [-29.4, -26, -22.6], GZ = -5.7;
  const figures = GX.map((x, i) => {
    const t = new TransformNode('guardian', g.ctx.scene), drumTop = W.turntable(0.92, 0.36), st = P.statue({ height: 2.7, mat: stoneMat, seed: 20 + i });
    drumTop.root.parent = t; st.root.parent = t; st.root.position.y = 0.35;
    c.put({ root: t, meshes: [...drumTop.meshes, ...st.meshes] }, x, FL, GZ, 0, { live: true });
    c.cyl(x, FL, GZ, 0.98, 2.9, vault);
    c.put(W.daySign(i, 0.8), x, -2.35, -7.18, Math.PI);
    return t;
  });
  g.pool.add({ position: V(-26, -2.3, -4.6), color: new Color3(1, 0.72, 0.42), intensity: 42, range: 8, flicker: 0.04, enabled: true });
  /** the statue looks along -z when not turned */
  const facing = (s: number) => (s * Math.PI) / 2 + Math.PI, seen = guards.steps.map(facing);
  w.onUpdate(1, (dt) => figures.forEach((f, i) => {
    let d = facing(guards.steps[i]) - seen[i];
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < 1e-3) return;
    seen[i] += Math.sign(d) * Math.min(Math.abs(d), dt * 1.9);
    f.rotation.y = seen[i];
  }));
  GX.forEach((x, i) => c.use({
    at: V(x, FL + 1, GZ), radius: 2, label: 'Obróć strażnika', key: 'interact', reach: 0.7, enabled: () => !guards.solved,
    act: () => {
      guards.turn(i).forEach((q) => { g.audio.play('stoneSlide', V(GX[q], FL + 1, GZ), 0.6); g.fx.dust(V(GX[q], FL + 0.3, GZ), 0.5); });
      g.saveNow();
      if (!guards.solved) return;
      g.bus.emit('solved', { puzzle: 'crypt' });
      g.cutscene([{ eye: V(-22.4, -4, 6.8), look: V(C.x, FL + 0.8, C.z), seconds: 4.4, drift: V(-0.6, -0.5, -0.8) }], () => g.bus.emit('toast', { text: 'Strażnicy oddają słoneczny dysk' }));
      altar.to(1, () => g.audio.play('solve', C));
      g.audio.play('stoneSlide', C, 1);
    },
  }));
  (c.put(P.block(1, 0.16, 0.66, { mat: 'relief', seed: c.nextSeed(), bevel: 0.03 }), -21.9, FL + 1.06, -1.2, -Math.PI / 2) as Mesh).rotation.x = -0.35;
  c.put(P.pedestal({ height: 0.98, radius: 0.34 }), -21.9, FL, -1.2); c.cyl(-21.9, FL, -1.2, 0.36, 1.1, vault);
  c.use({ at: V(-21.9, FL + 1, -1.2), radius: 1.7, label: 'Odczytaj napis', key: 'interact', enabled: () => !guards.solved, act: () => g.bus.emit('toast', { text: '„Każdy strażnik patrzy tam, gdzie stoi słońce jego godziny: świtu, południa, zmierzchu. Posadzka pamięta strony świata”', seconds: 8 }) });

  // the disc on a pillar that comes up through the mosaic
  const post = P.pedestal({ height: 0.95, radius: 0.36 }), disc = W.sunDisc(0.4), discAt = V(C.x, FL + 1.1, C.z);
  c.put(post, C.x, FL, C.z, 0, { live: true });
  c.put(disc, C.x, FL, C.z, 0, { live: true });
  let postBody: PhysicsBody | null = null;
  const altar = new Tween(w, 1, 3, (t) => {
    post.root.position.y = FL - 1.05 * (1 - t); disc.root.position.y = post.root.position.y + 1.02; post.root.setEnabled(t > 0); disc.root.setEnabled(t > 0 && !guards.taken);
    if (t === 1 && !postBody) postBody = c.cyl(C.x, FL, C.z, 0.38, 0.95, vault); else if (t === 0) { postBody?.dispose(); postBody = null; }
  });
  const gleam = g.pool.add({ position: discAt, color: new Color3(1, 0.72, 0.3), intensity: 12, range: 6, flicker: 0.05, enabled: false });
  w.onUpdate(1, (dt) => { gleam.enabled = guards.solved && !guards.taken; if (gleam.enabled) disc.root.rotation.y += dt * 0.6; });

  yield 0.61;
  // ───── water: down in the pool, up in the crypt ─────
  const sluice = new LeverPuzzle(1), wheel = W.sluiceWheel();
  k.put(wheel, WHEEL.x, WHEEL.y, WHEEL.z, 0, { live: true });
  k.box(WHEEL.x, WHEEL.y + 0.75, WHEEL.z + 0.2, 0.9, 1.5, 0.7, vault);
  const spin = new Tween(w, 1, 2.4, (t) => wheel.setT(t));
  const poolLow = new Tween(w, 1, 8, (t) => {
    const y = HIGH + (LOW - HIGH) * t;
    poolT = t;
    pool.setLevel(y, 2.55 + (y - HIGH));
    sheet.scaling.y = (15.6 - y) / 16.05; if (foam) foam.position.y = y - 15.6 + 0.07;
  });
  const slabDoor = P.block(0.5, 2.1, 3.1, { mat: 'relief', seed: c.nextSeed(), bevel: 0.06 });
  c.put(slabDoor, -11.6, -1.98, -0.2, 0, { live: true });
  let doorBody: PhysicsBody | null = null;
  const door = new Tween(w, 1, 1.1, (t) => { ('root' in slabDoor ? slabDoor.root : slabDoor).position.z = -0.2 - 3.3 * t; });
  const shutDoor = (on: boolean) => { doorBody?.dispose(); doorBody = on ? c.box(-11.6, -2, -3.5, 0.5, 2.2, 3.2, vault) : null; };
  const grate = P.bars({ width: 3.9, height: 3.7 });
  k.put(grate, (HATCH.x0 + HATCH.x1) / 2, -0.12, HATCH.z1, 0, { live: true });
  const lid = new Tween(w, 1, 1.6, (t) => { grate.root.rotation.x = -Math.PI / 2 + (Math.PI / 2 + 0.2) * t; });
  let lidBody: PhysicsBody | null = null;
  const openLid = (on: boolean) => {
    lidBody?.dispose();
    const x = (HATCH.x0 + HATCH.x1) / 2;
    lidBody = on ? c.box(x, 1.8, HATCH.z1 + 0.35, 3.9, 3.7, 0.3, vault) : c.box(x, -0.12, (HATCH.z0 + HATCH.z1) / 2, HATCH.x1 - HATCH.x0, 0.2, HATCH.z1 - HATCH.z0, vault);
  };
  const gush = createWaterfall(g.ctx, { top: V(-21, -1.5, 1.6), out: V(-1, 0, 0), width: 2, height: 5.3, bulge: 1.1 });
  gush.root.parent = c.root;
  let pouring = false;
  w.onUpdate(1, (dt) => { if (pouring) gush.update(dt); });
  w.onQuality((q) => gush.setQuality(q));
  let rush: { stop(): void } | null = null;
  const pour = (on: boolean) => { pouring = on; gush.setActive(on); if (on && !rush) rush = g.audio.loop('waterfall', V(-21, -4, 2), 1, 6); if (!on && rush) { rush.stop(); rush = null; } };
  const flood = new Tween(w, 1, 24, (t) => {
    const y = DRY + (FULL - DRY) * t;
    crypt.setLevel(y, y + 7.5);
    for (const [i, f] of lamps.entries()) { const want = y < FL + (i < 2 ? 0.4 : 0.66); if (f.lit !== want) f.setLit(want); }
  });
  // the opening in the wall the water comes through
  c.put(P.sunRelief({ radius: 0.8, mat: 'relief' }), -20.92, -1.9, 1.6, Math.PI / 2 + Math.PI);
  c.use({
    at: V(WHEEL.x, WHEEL.y + 1, WHEEL.z), radius: 1.9, label: 'Zakręć kołem śluzy', key: 'interact', reach: 1.4, enabled: () => !sluice.solved,
    act: () => {
      if (!sluice.pull(0)) return;
      spin.to(1);
      g.audio.play('lever', WHEEL);
      g.audio.play('stoneSlide', V(5, -1, 2), 1);
      poolLow.to(1);
      g.cutscene([{ eye: V(15, 4.6, -11), look: V(0, -1.6, 1), seconds: 4.2, drift: V(-3, -1.4, 3) }, { eye: V(-2.5, -0.6, 0.6), look: V(-10.6, -2, -3.5), seconds: 4, drift: V(-2, -0.9, -1) }], () => {
        g.bus.emit('toast', { text: 'Woda opada. Na dnie basenu odsłoniło się wejście do krypty', seconds: 4 });
        g.saveNow();
      });
    },
  });
  c.use({
    at: discAt, radius: 1.9, label: 'Weź słoneczny dysk', key: 'interact', reach: 0.9, enabled: () => guards.solved && !guards.taken && altar.t === 1,
    act: () => {
      if (!guards.take()) return;
      disc.root.setEnabled(false);
      g.fx.pickup(discAt); g.audio.play('secret');
      door.to(1, () => { shutDoor(true); g.audio.play('tileFall', V(-11.6, -2, -3.5)); });
      poolLow.to(0); flood.to(1, () => pour(false)); pour(true);
      lid.to(1, () => openLid(true)); g.audio.play('chainDrop', V(-28.6, 0, 9.5));
      g.cutscene([{ eye: V(-27.8, -4.2, 6.4), look: V(-21, -3.6, 1), seconds: 3, drift: V(0.6, 0.2, -0.8) }, { eye: V(-24, -4.6, 3.4), look: V(-28.8, -0.6, 9.6), seconds: 3.4, drift: V(-0.5, 0.6, 0.5) }], () => {
        g.bus.emit('toast', { text: 'Krypta tonie! Woda wyniesie cię pod właz w stropie', seconds: 5 });
        g.saveNow();
      });
    },
  });
  const sync = (): void => {
    const s = +sluice.solved, solved = +guards.solved, out = +guards.taken;
    spin.snap(s); poolLow.snap(s && !out ? 1 : 0); altar.snap(solved); door.snap(out); shutDoor(!!out); lid.snap(out); openLid(!!out); flood.snap(out); pour(false);
    disc.root.setEnabled(!!solved && !out);
    figures.forEach((f, i) => { f.rotation.y = seen[i] = facing(guards.steps[i]); });
  };
  w.persist('sluice', sluice, sync);
  w.persist('crypt', guards, sync);

  // daylight stays outside
  let shade = 1;
  const inCrypt = (p: Vector3) => p.y < -1.1 && p.x < -9.8 && p.x > -32.5 && p.z > -8 && p.z < 12;
  w.onUpdate(1, (dt) => {
    const p = g.player.feet, want = !inCrypt(p) ? 1 : p.x > -14.5 ? 0.6 : 0.3;
    if (shade === want) return;
    shade += Math.sign(want - shade) * Math.min(Math.abs(want - shade), dt * 0.7);
    g.env.setShade?.(shade);
  });
  w.onActive(1, (on) => { if (!on && shade !== 1) g.env.setShade?.((shade = 1)); });
  const shaft = createGodRay(g.ctx, { from: V(-28.9, 1.6, 8.6), dir: V(0.2, -0.93, -0.3).normalize(), length: 9.4, radiusTop: 1.5, radiusBottom: 2.1, color: new Color3(1, 0.84, 0.6), intensity: 0.6 });
  shaft.root.parent = c.root;
  w.onUpdate(1, (dt) => { shaft.setIntensity(inCrypt(g.player.feet) ? 0.6 : 0); shaft.update(dt); });
  w.onQuality((q) => shaft.setQuality(q));
  g.pool.add({ position: V(-28.4, -2.6, 7), color: new Color3(1, 0.86, 0.66), intensity: 34, range: 11, flicker: 0, enabled: true });
  yield* c.finalize();

  yield 0.81;
  // ───── lock of the gate ─────
  const LOCK = V(2.7, 1, 33.4), socket = W.sunDisc(0.4).root;
  k.put(P.pedestal({ height: 1, radius: 0.42 }), LOCK.x, LOCK.y, LOCK.z); k.cyl(LOCK.x, LOCK.y, LOCK.z, 0.44, 1.05, vault);
  k.put({ root: socket, meshes: socket.getChildMeshes() as Mesh[] }, LOCK.x, LOCK.y + 1.06, LOCK.z, 0, { live: true });
  k.use({ at: V(LOCK.x, LOCK.y + 1, LOCK.z), radius: 1.9, label: 'Zbadaj zamek bramy', key: 'interact', enabled: () => !puzzle.pulled[GatePuzzle.DISC] && !guards.taken, act: () => g.bus.emit('toast', { text: `${missing()}. Dysk spoczywa pod dziedzińcem, za wodą`, seconds: 5 }) });
  k.use({
    at: V(LOCK.x, LOCK.y + 1, LOCK.z), radius: 1.9, label: 'Osadź słoneczny dysk', key: 'interact', reach: 1, enabled: () => !puzzle.pulled[GatePuzzle.DISC] && guards.taken,
    act: () => {
      if (!puzzle.pull(GatePuzzle.DISC)) return;
      socket.setEnabled(true);
      g.fx.pickup(V(LOCK.x, LOCK.y + 1.2, LOCK.z)); g.audio.play('beamHit', LOCK);
      g.saveNow();
      const last = puzzle.solved;
      if (last) openGate();
      g.cutscene([{ eye: V(5, 3.4, 27), look: V(0, 5, 37), seconds: last ? 6.4 : 2.6, drift: V(-3, 0.4, -2) }], () => { g.bus.emit('toast', { text: last ? OPEN : missing() }); g.saveNow(); });
    },
  });

  w.goal(1, () => {
    const p = g.player.feet, [a, b, d] = puzzle.pulled;
    if (puzzle.solved) return V(0, 3, 38);
    if (p.z < -36) return V(0, 2, -36);
    if (!d && !guards.taken) {
      if (!sluice.solved) return p.y > 5 || p.x > 24 && p.z < -8 ? WHEEL : V(24, 3, -33);
      if (guards.solved) return discAt;
      return inCrypt(p) && p.x < -19 ? V(GX[1], FL + 1, GZ) : p.x < -9.8 && p.y < -1 ? V(-21, FL, -3.5) : V(-10.5, -2, -3.5);
    }
    if (inCrypt(p)) return V(-28.6, 0, 9);
    if (!a || !b) return a ? V(22, 11, 25) : b ? V(-22, 11, 25) : Math.abs(p.x + 22) < Math.abs(p.x - 22) ? V(-22, 11, 25) : V(22, 11, 25);
    return LOCK;
  });

  yield 0.88;
  // ───── life ─────
  k.terrain({ mat: 'moss', x0: -49, x1: 49, z0: -46, z1: 41, step: 1.15, height: ground1, cut: -0.04, wrap: true, shadow: false, tint: (x, z, y, s) => { const e = inSide(x, z); if (e > -0.4) { const q = (1.15 + 0.45 * noise3(x * 0.35, 4, z * 0.35)) * mix(0.8, 1.25, sm(-0.4, 3, e)); return [q * 0.95, q * 1.5, q * 0.62]; } const l = 0.8 + 0.25 * noise3(x * 0.3, 4, z * 0.3) + 0.12 * Math.min(1, y) - 0.2 * Math.min(1, s), d = Math.max(0, Math.min(1, s * 1.1 - 0.2)); return [l * (1 + 0.25 * d), l, l * (1 + 0.15 * d)]; } });
  for (const [x, z, h] of [[-29.5, -23.2, 15], [30.2, -30, 15], [31.4, -4.6, 11], [-30.4, 14.4, 12], [30, 33, 13], [-30.5, 32.5, 12]] as const) k.tree(x, ground1(x, z) - 0.15, z, h);
  for (const [x, y, z, h] of [[17, 12.4, 41, 9], [-20, 11, 41.5, 10], [36, 12, 5, 9], [36, 13, -4, 8], [-41, 14.6, 14, 9]] as const) k.tree(x, y, z, h, { solid: false });
  for (const [x, z, h] of [[-16.5, -14.5, 7.4], [-14.6, -12.8, 5.4], [18.6, -13.6, 6.6], [-20, 9, 6], [23.6, -19, 7.6], [13, 33.6, 6]] as const) k.palm(x, ground1(x, z) - 0.1, z, h);
  for (const [x, z, h] of [[-34, -31, 12], [-34.4, -16, 13], [-34, -4, 11], [-34.6, 9, 12], [-35.2, 22, 12], [34, -24, 12], [33.4, -14, 11], [34.8, 24, 12]] as const) k.tree(x, ground1(x, z) - 0.6, z, h, { solid: false });
  // ferns and bushes cover the sides of the valley
  const lean = !!g.ctx.plain || g.ctx.quality === 'safe', green: [number, number, number, number][] = [];
  for (let i = 0; i < 64; i++) {
    const s = i % 2 ? 1 : -1, z = -34 + 69 * ((i + 0.5) / 64), x = s * (foot(s, z) + 0.3 + 4.4 * ((i * 0.618) % 1));
    if (s > 0 && z > -9 && z < 14 || z > 6) continue; // the falls; the hatch and the walls
    green.push([x, ground1(x, z) - 0.15, z, 1.2 + 1.3 * ((i * 0.37) % 1)]);
  }
  green.forEach((b, i) => { if (lean && i % 2) k.nextSeed(); else k.bushes([b]); });
  for (const s of [-1, 1]) k.put(P.foliage({ width: 9, depth: 74, count: lean ? 700 : 1500, seed: k.nextSeed(), kind: 'fern', ground: (x, z) => { const X = x + s * 33.5, d = inSide(X, z); return d < -0.6 || d > 5 || z > 12.4 ? NaN : ground1(X, z) - 0.05; } }), s * 33.5, 0, 0);
  k.bushes(([[-24, -19, 1.7], [-22, -28, 1.9], [-17, -32, 1.4], [-29, -17, 1.6], [-13, -16, 1.3], [-18, -10, 1.4], [22, -23, 1.8], [28, -20, 1.7], [19, -31, 1.5], [15.4, -15.8, 1.2], [20, -12, 1.4], [27, -9, 1.6], [-22, 7, 1.5], [-24.4, 13, 1.7], [28, 30, 1.6], [12, 32, 1.2], [-15, 31.6, 1.3], [-28, 34, 1.8], [26.5, 15, 1.4]] as const).map(([x, z, s]) => [x, Math.max(0, ground1(x, z)), z, s] as const));
  const lush = (x0: number, z0: number) => (x: number, z: number) => (Math.abs(x + x0 - 5) < 16 && Math.abs(z + z0 - 2) < 11 || x + x0 > HATCH.x0 - 0.2 && x + x0 < HATCH.x1 + 0.2 && z + z0 > HATCH.z0 - 0.2 && z + z0 < HATCH.z1 + 4.2 ? NaN : Math.max(0, ground1(x + x0, z + z0))); // nothing in the pool
  for (const [x, z, a, b, n] of [[-22, -22, 24, 28, 260], [22, -22, 24, 28, 260], [0, -26, 16, 14, 50], [-21, 20, 24, 30, 300], [21, 22, 26, 28, 300], [-22, -2, 24, 12, 140], [0, 24, 18, 16, 60]] as const)
    k.put(P.foliage({ width: a, depth: b, count: n * 2, seed: k.nextSeed(), kind: 'mixed', ground: lush(x, z) }), x, 0, z);
  k.put(P.rubble({ width: 24, depth: 22, count: 60, seed: k.nextSeed(), mat: 'sandstone' }), 18, 0, -22);
  k.brazier(-6, 0, -33, 0.38, true);
  k.brazier(6, 0, -33, 0.38, true);

  k.checkpoint('start', START.x, START.y, START.z, 0, 0, null);
  k.checkpoint('courtyard', 0, 0, -33, 0, 4, [3.4, 1]);
  k.checkpoint('terrace', 0, 0, 16, 0, 3.6, [3.2, 0]);
  k.checkpoint('crypt', -21.9, FL, -3.4, Math.PI, 2, null);
  yield 0.94;
  // ───── wolves of the courtyard ─────
  k.den({ key: 'wolves-1', kind: 'wolf', y: 0, area: { x0: -23, x1: 20.6, z0: -33.5, z1: -10.6 }, wake: 15, spots: [{ x: -14, z: -15, yaw: 2.3 }, { x: -18.5, z: -19, yaw: 1.9 }, { x: -9, z: -12.5, yaw: 2.6 }], hint: 'Wilki! Celuj: Q lub LT, strzelaj: LPM lub RT. Skok w bok przy celowaniu to unik' });
  k.den({ key: 'wolves-1b', kind: 'wolf', y: 0, area: { x0: -10, x1: 11, z0: 14.6, z1: 27.4 }, wake: 11, spots: [{ x: 8.4, z: 25.6, yaw: -2.4 }, { x: 10, z: 22, yaw: -1.8 }] });
  k.medkit('kit-1', 8.6, Math.max(0, ground1(8.6, -27)), -27);
  k.medkit('kit-1b', -9, Math.max(0, ground1(-9, 19)), 19);
  passage12(k);
  yield* k.finalize();
}
