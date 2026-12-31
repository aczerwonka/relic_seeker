import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { noise3 } from '../assets/Geometry';
import { createGodRay } from '../shaders/GodRaysShader';
import { createWaterfall } from '../shaders/WaterfallShader';
import type { LevelKit } from './LevelKit';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const sm = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** z of the banks of the stream; the old bridge over it is gone */
const SOUTH = -60, NORTH = -57.4, WATER = -0.5;
const BOX = { x0: -26, x1: 22, z0: -90, z1: -37.6 };

/** half width of the walkable floor */
const half = (x: number, z: number): number => {
  const wild = 6.4 - 1.3 * sm(-67, -61.5, z) + 0.8 * noise3(z * 0.3, x < 0 ? 2 : 9, 0.5) * (1 - sm(-63.5, -61.5, z));
  return mix(wild, z > -49 && z < -44 ? 3.4 : 2.9, sm(-58.2, -57.2, z));
};
/** metres into the wall of the gorge, negative on its floor */
const inWall = (x: number, z: number): number => {
  const a = Math.abs(x) - half(x, Math.max(z, -73));
  return z > -73 ? a : Math.hypot(Math.max(0, a + 3), -73 - z) - 3;
};
/** ground hidden under the ruined steps */
const floor = (x: number, z: number): number => {
  if (z > NORTH + 0.6) return z < -44 ? -0.6 + 1 * sm(-53, -52, z) + 2.4 * sm(-49, -47.6, z) : 2.5 - ((z + 44) * 3.4) / 8;
  const soft = 0.16 * noise3(x * 0.35, 1, z * 0.35) + 0.07 * noise3(x * 1.1, 2, z * 1.1), path = Math.max(0, 1 - Math.abs(x) / 1.8);
  return soft * (1 - 0.8 * path) - 0.06 * path - 1.55 * sm(-62.6, -60.1, z);
};
export const gorge = (x: number, z: number): number => {
  const d = inWall(x, z), y = floor(x, z);
  if (d <= 0) return y;
  const up = d < 3.4 ? 2.6 * d : 8.84 + (d - 3.4) * 0.5, west = x < 0 ? 1.25 * Math.max(0, d - 9) : 0;
  return y + up - west + 0.8 * noise3(x * 0.5, 4, z * 0.5) * Math.min(1, d * 0.7);
};
/** too low on the walls for a whole crown of leaves */
export const onFloor = (x: number, z: number): boolean => inWall(x, z) < 4.6;
/** lowers another landscape where the gorge has its own */
export const besideGorge = (f: (x: number, z: number) => number) => (x: number, z: number): number => (outside(x, z) ? f(x, z) : Math.min(f(x, z), gorge(x, z) - 6));
export const outside = (x: number, z: number): boolean => x < BOX.x0 + 1 || x > BOX.x1 - 1 || z < BOX.z0 + 1 || z > BOX.z1;

/** The way in: a jungle ravine closed on all sides. Teaches the jump, the ledge and the crouch; a missed jump ends in a stream one can wade out of. */
export function buildGorge(k: LevelKit): void {
  const g = k.g, P = g.props, w = g.world;
  k.terrain({
    mat: 'moss', ...BOX, step: 0.75, height: gorge, wrap: true, shadow: true,
    tint: (x, z, y, s) => {
      const path = Math.max(0, 1 - Math.abs(x + 0.5 * noise3(z * 0.4, 6, 0)) / 1.5) * (z < SOUTH ? 1 : 0), l = 0.95 + 0.35 * noise3(x * 0.4, 4, z * 0.4) - 0.22 * Math.min(1, s * 0.4), earth = path * 0.9, wet = 1 - 0.45 * sm(-0.2, -0.6, y) * (z > -63 ? 1 : 0);
      return [l * wet * (0.92 + 0.7 * earth), l * wet * (1.25 - 0.15 * earth), l * wet * (0.8 + 0.3 * earth)];
    },
  });
  // out of reach up there, the slopes are too steep long before
  for (let z = -72; z < -38; z += 3) for (const s of [-1, 1]) k.wall(s * (half(s, z + 1.5) + 3.4), 12, z + 1.5, 1.2, 34, 3.4);
  k.wall(0, 12, -80, 24, 34, 1.4);
  for (const s of [-1, 1]) k.wall(s * 8, 12, -76, 2, 34, 8);

  // ───── ruins ─────
  k.slab(0, 0, -61.3, 4.4, 3, 2.6, { mat: 'paving', moss: 0.5 }); // heads of the broken bridge
  k.slab(0, 0, -55.2, 6, 9, 4.4, { mat: 'paving', moss: 0.4 });
  k.slab(0, 1, -51, 6, 10, 4, { mat: 'sandstone', moss: 0.3 });
  k.slab(0, 3.4, -46.5, 7, 12.4, 5, { mat: 'sandstone' });
  // fallen lintel: only a crouch fits
  k.put(P.block(9, 1.5, 1.7, { mat: 'relief', seed: k.nextSeed(), bevel: 0.1 }), 0, 3.4 + 1.15 + 0.75, -46);
  k.put(P.block(8, 2.2, 1.9, { mat: 'mossStone', seed: k.nextSeed(), bevel: 0.2 }), 0, 3.4 + 2.65 + 1.0, -46.1, 0.05);
  k.wall(0, 3.4 + 1.15 + 3, -46, 9, 6, 1.7);
  for (const s of [-1, 1]) k.slab(s * 3.2, 4.6, -46, 0.9, 1.4, 1.5, { mat: 'mossStone', meta: { noGrab: true } });
  k.stairs(0, 3.4, -44, 6, 8, 0, 0, 'sandstone');
  k.arch(0, 0, -63.4, 3.2, 3.9, 1.2, 1, 'sandstone');
  k.put(P.vines({ width: 3.6, length: 2.2, count: 16, seed: k.nextSeed() }), 0, 4.9, -64.05, 0, { shadow: false });
  for (const s of [-1, 1]) { k.column(s * 3.5, -0.1, -65.6, s < 0 ? 4.4 : 1.7, 0.42, 'sandstone', true); k.column(s * 3.7, -0.1, -69.6, s < 0 ? 1.3 : 3.6, 0.42, 'sandstone', true); }
  k.put(P.statue({ height: 3.4, mat: 'mossStone', seed: 9 }), 4.4, -0.1, -72.6, -2.5); k.cyl(4.4, -0.2, -72.6, 0.85, 3.4, { noGrab: true });
  k.put(P.rubble({ width: 7, depth: 6, count: 34, seed: k.nextSeed(), mat: 'sandstone' }), 0, 0, -65);

  // ───── stream ─────
  k.water({ center: V(0, WATER, -59.6), width: 17, depth: 4.6, shape: 'rect', shallow: new Color3(0.16, 0.36, 0.3), deep: new Color3(0.02, 0.12, 0.13), bedDepth: 1.1, waveHeight: 0.035, shoreFoam: true, foamSpots: [{ x: 4.4, z: -58.9, r: 2 }], flow: { x: -0.5, z: 0 } }, -1.7);
  const fall = createWaterfall(g.ctx, { top: V(6.3, 5.2, -58.9), out: V(-1, 0, 0), width: 1.7, height: 5.7, bulge: 0.9 });
  fall.root.parent = k.root;
  w.onUpdate(1, (dt) => { if (g.player.feet.z < -34) fall.update(dt); });
  w.onActive(1, (on) => fall.setActive(on));
  w.onQuality((q) => fall.setQuality(q));
  let roar: { stop(): void } | null = null;
  w.onUpdate(1, () => {
    const near = g.player.feet.z < -40;
    if (near && !roar) roar = g.audio.loop('waterfall', V(5, 0, -59), 0.5, 4);
    else if (!near && roar) { roar.stop(); roar = null; }
  });

  // ───── rock, trees, undergrowth ─────
  const wall = (side: number, z: number, out: number): number => side * (half(side, z) + out);
  for (const [s, z, out, y, a, h, b] of [
    [1, -61.4, 1.7, 1.6, 4, 7, 3.2], [1, -57.2, 2.5, 2.4, 4, 9, 3], [1, -59.2, 3.3, 1.6, 4.4, 7.2, 4], [-1, -58.8, 2.2, 1.2, 4, 6.4, 5], [-1, -63.6, 2, 1.4, 3.6, 5.4, 4], [-1, -71, 1.9, 1.8, 4, 6.4, 5], [1, -67.4, 2, 1.6, 4, 6, 4.6],
    [1, -53, 2, 2.4, 3.6, 7, 4.4], [-1, -52, 2, 2.2, 3.6, 7, 4.6], [1, -47.6, 2.1, 5, 3.6, 7, 4], [-1, -47, 2, 5, 3.6, 6.6, 4.4], [1, -41.4, 2.1, 2.6, 3.4, 7, 5], [-1, -41, 2.2, 2.4, 3.6, 6.4, 5],
  ] as const) k.boulder(wall(s, z, out), y, z, a, h, b);
  // the way she came is buried
  k.put(P.block(12.4, 7.4, 2, { mat: 'sandstone', seed: k.nextSeed(), moss: 0.9, ruin: 0.9, faces: 'n' }), 0, 3.4, -76.6); k.wall(0, 6, -76.6, 14, 14, 2.1);
  k.boulder(-1.5, 0.5, -75.2, 3.4, 2.8, 2.4); k.boulder(1.6, 0.9, -75.4, 3.6, 3.6, 2.6);
  for (const [s, z, out, h] of [[-1, -67.2, 0.5, 15], [1, -64.4, 0.7, 14], [-1, -75, 0.4, 13], [1, -70.4, 0.8, 16], [-1, -60.9, 0.6, 12]] as const) { const x = wall(s, z, out); k.tree(x, gorge(x, z) - 0.4, z, h, { spread: h * 0.3 }); }
  for (const [s, z, out, h] of [[1, -55, 3.4, 11], [-1, -49.6, 3.6, 12], [1, -43, 3.6, 11], [-1, -43.6, 3.4, 10], [-1, -56, 3.6, 12], [1, -76, 3, 13]] as const) { const x = wall(s, z, out); k.tree(x, gorge(x, z) - 0.5, z, h, { solid: false }); }
  for (const [s, z, out, h] of [[-1, -62.6, -0.5, 5.4], [1, -74.2, -0.6, 6.2], [-1, -69.4, 0.2, 7], [1, -62.4, 0.1, 6]] as const) { const x = wall(s, z, out); k.palm(x, gorge(x, z) - 0.15, z, h); }
  const green: [number, number, number, number][] = [];
  for (let i = 0; i < 116; i++) {
    const s = i % 2 ? 1 : -1, z = -76 + 38 * ((i + 0.5) / 116), out = -0.35 + 3 * ((i * 0.618) % 1), x = wall(s, z, z > NORTH ? Math.max(0.35, out) : out);
    if (z > -61.8 && z < -57 && out < 1.2) continue;
    green.push([x, gorge(x, z) - 0.12, z, 0.9 + 0.9 * ((i * 0.37) % 1)]);
  }
  // weak machines: every other bush and one beam; the unused seeds are still drawn, so the rest of the level stays the same
  const lean = !!g.ctx.plain || g.ctx.quality === 'safe', thin = lean ? green.filter((_, i) => i % 2 === 0) : green;
  k.bushes(thin);
  for (let i = thin.length; i < green.length; i++) k.nextSeed();
  for (const [s, z, y, a, l] of [[-1, -65.6, 6.4, 5, 4.6], [1, -53.6, 6.8, 5, 5], [-1, -54.6, 6.4, 5, 5], [1, -68.4, 6.6, 4, 4.4]] as const) k.put(P.vines({ width: a, length: l, count: 20, seed: k.nextSeed() }), wall(s, z, 1.3), y, z, (s * Math.PI) / 2, { shadow: false });
  k.put(P.foliage({ width: 13, depth: 16, count: 420, seed: k.nextSeed(), kind: 'mixed', ground: (x, z) => { const Z = z - 69, d = inWall(x, Z); return d > 1.3 || Z > -61.6 || Math.abs(x) < 0.75 && Z < -62 ? NaN : gorge(x, Z) + 0.02; } }), 0, 0, -69);
  // ferns and creepers cover the walls
  k.put(P.foliage({ width: 22, depth: 36, count: 1500, seed: k.nextSeed(), kind: 'fern', ground: (x, z) => { const Z = z - 58, d = inWall(x, Z); return d < 0.35 || d > 5 ? NaN : gorge(x, Z) - 0.05; } }), 0, 0, -58);
  for (const [x, y, z, i] of [[-4.6, 9.5, -70.5, 0.5], [-3.6, 9, -62, 0.42], [-3, 11, -53, 0.36]] as const) {
    if (lean && z > -70) continue;
    const ray = createGodRay(g.ctx, { from: V(x, y, z), dir: V(0.42, -0.86, 0.2).normalize(), length: 11, radiusTop: 0.7, radiusBottom: 1.7, color: new Color3(1, 0.86, 0.6), intensity: i });
    ray.root.parent = k.root;
    w.onUpdate(1, (dt) => { if (g.player.feet.z < -36) ray.update(dt); });
    w.onQuality((q) => ray.setQuality(q));
  }
  g.pool.add({ position: V(0, 5, -70), color: new Color3(0.8, 0.95, 0.7), intensity: 60, range: 17, flicker: 0, enabled: true });
  g.pool.add({ position: V(1, 5, -57), color: new Color3(1, 0.9, 0.7), intensity: 60, range: 17, flicker: 0, enabled: true });
}
