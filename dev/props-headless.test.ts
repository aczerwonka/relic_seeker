import { expect, test } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { mergeByMaterial, Props } from '../src/assets/PropsBuilder';
import { Materials } from '../src/assets/ProceduralMaterials';

const scene = new Scene(new NullEngine());
const ctx = { scene, quality: 'balanced' as const, headless: true };
const P = new Props(ctx, new Materials(ctx, null));

type V = [number, number, number];
function measure(ms: Mesh[]) {
  const lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9];
  let tris = 0, vol = 0, bad = 0;
  for (const m of ms) {
    const w = m.computeWorldMatrix(true).m, p = m.getVerticesData('position')!, n = m.getVerticesData('normal')!, idx = m.getIndices()!;
    for (const k of ['position', 'normal', 'uv', 'color']) expect(m.isVerticesDataPresent(k), `${m.name} ${k}`).toBe(true);
    tris += idx.length / 3;
    const q: number[] = [];
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
      const v = p[i] * w[k] + p[i + 1] * w[4 + k] + p[i + 2] * w[8 + k] + w[12 + k];
      q.push(v); lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v);
    }
    for (const a of [p, n, m.getVerticesData('uv')!, m.getVerticesData('color')!]) for (const v of a) if (!Number.isFinite(v)) bad++;
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
      // Babylon front faces: numerically the outward normal is cross(c-a, b-a)
      vol += (q[a] * (q[c + 1] * q[b + 2] - q[c + 2] * q[b + 1]) - q[a + 1] * (q[c] * q[b + 2] - q[c + 2] * q[b]) + q[a + 2] * (q[c] * q[b + 1] - q[c + 1] * q[b])) / 6;
    }
  }
  return { lo, hi, tris, vol, bad };
}
const rows: string[] = [];
/** checks bounds (null = skip), triangle cap and that closed bodies face outwards */
function check(name: string, make: () => Mesh | { root: TransformNode; meshes: Mesh[] }, lo: (number | null)[], hi: (number | null)[], cap: number, solid = true, tol = 0.06) {
  test(name, () => {
    const t0 = performance.now(), r = make(), dt = performance.now() - t0, ms = 'meshes' in r ? r.meshes.filter(m => m.isEnabled()) : [r];
    const q = measure(ms);
    rows.push(`${name.padEnd(16)} ${String(q.tris).padStart(6)} tris ${dt.toFixed(1).padStart(6)} ms  [${q.lo.map(v => v.toFixed(2))}] [${q.hi.map(v => v.toFixed(2))}] vol ${q.vol.toFixed(2)}`);
    expect(q.bad).toBe(0);
    expect(q.tris).toBeLessThanOrEqual(cap);
    if (solid) expect(q.vol).toBeGreaterThan(0);
    for (let k = 0; k < 3; k++) {
      if (lo[k] !== null) expect(Math.abs(q.lo[k] - lo[k]!), `lo ${k}: ${q.lo[k]}`).toBeLessThan(tol);
      if (hi[k] !== null) expect(Math.abs(q.hi[k] - hi[k]!), `hi ${k}: ${q.hi[k]}`).toBeLessThan(tol);
    }
  });
}
const N = null;
check('block', () => P.block(2, 1, 1.5, { mat: 'sandstone' }), [-1, -0.5, -0.75], [1, 0.5, 0.75], 300);
check('blockBig', () => P.block(12, 5, 1, { mat: 'sandstone', moss: 0.5 }), [-6, -2.5, -0.5], [6, 2.5, 0.5], 300);
check('column', () => P.column({ height: 6, radius: 0.6, mat: 'sandstone' }), [-0.75, 0, -0.75], [0.79, 6, 0.79], 2500);
check('columnBroken', () => P.column({ height: 3, radius: 0.6, mat: 'sandstone', broken: true }), [-0.75, 0, -0.75], [0.75, 3, 0.75], 2500);
check('arch', () => P.arch({ span: 3, height: 4, depth: 1, thickness: 0.7, mat: 'sandstone' }), [-2.2, 0, N], [2.2, 4.8, N], 3500, true, 0.12);
check('rock', () => P.rock({ w: 3, h: 2, d: 2.5, mat: 'cliff', seed: 4 }), [-1.5, -1, -1.25], [1.5, 1, 1.25], 1200);
check('rockFlat', () => P.rock({ w: 5, h: 2, d: 4, mat: 'cliff', seed: 7, flatTop: true }), [-2.5, -1, -2], [2.5, 1, 2], 1200);
check('cliff', () => P.cliff({ width: 40, height: 18, depth: 8, mat: 'cliff', seed: 3 }), [-20, 0, N], [20, N, 4], 6000);
const cave = { width: 52, depth: 56, height: 14, seed: 5, holes: [{ x: 5, z: 8, r: 2.2 }, { x: -12, z: -10, r: 1.6 }], doors: [{ side: 's' as const, at: 0, width: 5, height: 5 }, { side: 'n' as const, at: 8, width: 4, height: 4.5 }] };
check('caveShell', () => P.caveShell(cave), [N, N, N], [N, N, N], 30000, false);
const deep = { ...cave, height: 23, clear: 12, doors: [{ side: 's' as const, at: 0, width: 5, height: 5, base: 8 }, { side: 'n' as const, at: 8, width: 4, height: 4.5, base: 8 }] };
check('caveShellDeep', () => P.caveShell(deep), [N, N, N], [N, N, N], 31000, false);
check('tunnel', () => P.tunnel({ width: 4, height: 4, length: 12, mat: 'caveRock', seed: 1 }), [N, N, N], [N, N, N], 3000, false);
const rot = { radius: 26, wallHeight: 14, domeHeight: 12, oculus: 5, seed: 2, doors: [{ angle: 180, width: 6, height: 7 }, { angle: 0, width: 6, height: 7 }] };
check('rotunda', () => P.rotunda(rot), [-27.5, 0, -27.5], [27.5, 26.7, 27.5], 45000, false, 0.2);
check('vines', () => P.vines({ width: 3, length: 5, count: 12, seed: 3 }), [N, N, N], [N, N, N], 6000, false);
check('foliage', () => P.foliage({ width: 8, depth: 8, count: 100, seed: 3, kind: 'mixed' }), [N, N, N], [N, N, N], 200, false);
check('rubble', () => P.rubble({ width: 4, depth: 3, count: 30, seed: 3, mat: 'sandstone' }), [N, N, N], [N, N, N], 4000);
check('chain', () => P.chain({ length: 8 }), [N, -8, N], [N, 0, N], 3500);
check('stalactite', () => P.stalactite({ length: 3, radius: 0.6, seed: 1 }), [N, -3, N], [N, 0, N], 400);
check('statue', () => P.statue({ height: 8, mat: 'sandstone', seed: 1 }), [-1.84, 0, -1.68], [1.84, 8, 1.68], 8000, true, 0.15);
check('sunRelief', () => P.sunRelief({ radius: 2, mat: 'sandstone' }), [-2, -2, N], [2, 2, 0.2], 6000, false);
check('altar', () => P.altar({ width: 2.4, height: 1.1, depth: 1.2 }), [-1.2, 0, -0.6], [1.2, 1.1, 0.6], 2000);
check('pedestal', () => P.pedestal({ height: 1, radius: 0.5 }), [-0.5, 0, -0.5], [0.5, 1, 0.5], 1500, false);
check('lever', () => P.lever(), [-0.35, 0, N], [0.35, N, 0.31], 2500);
check('counterweight', () => P.counterweight({ size: 1.4 }), [-0.72, -0.7, -0.72], [0.72, 3.7, 0.72], 4000);
check('gate', () => P.gate({ width: 6, height: 7, thickness: 0.8 }), [-3, 0, -0.4], [3, 7, 0.4], 13000, true, 0.08);
check('bars', () => P.bars({ width: 3, height: 3.5 }), [-1.5, 0, N], [1.5, 3.5, N], 4000);
check('cage', () => P.cage({ radius: 1.2, height: 2.6 }), [-1.25, 0, -1.25], [1.25, 2.6, 1.25], 5000);
check('brazier', () => P.brazier({ size: 0.5 }), [N, 0, N], [N, 1, N], 3500, true);
check('greatBowl', () => P.greatBowl({ size: 1.6 }), [-1.6, 0, -1.6], [1.6, 1.76, 1.6], 5000, true, 0.1);
test('bridges', () => {
  for (const b of [P.drawbridge({ width: 3, length: 6 }), P.plankBridge({ width: 2, length: 5 })]) {
    b.setT(1);
    let q = measure(b.meshes.slice(0, 2));
    rows.push(`bridge ${q.tris} [${q.lo.map(v => v.toFixed(2))}] [${q.hi.map(v => v.toFixed(2))}]`);
    expect(Math.abs(q.hi[1])).toBeLessThan(0.11);
    b.setT(0);
    q = measure(b.meshes.slice(0, 2));
    expect(q.hi[1]).toBeGreaterThan(4.9);
  }
});
check('crystalTarget', () => P.crystalTarget({ color: new Color3(0, 0.6, 1), size: 0.6 }), [N, N, N], [N, N, 0.45], 2500);
check('shieldTarget', () => P.shieldTarget({ radius: 0.6 }), [-0.6, -0.6, N], [0.6, 0.6, N], 4500, false);
check('plate', () => P.plate({ size: 1.6 }), [-0.8, N, -0.8], [0.8, 0.09, 0.8], 2000);
check('pushBlock', () => P.pushBlock({ size: 1.4 }), [-0.7, -0.7, -0.7], [0.7, 0.7, 0.7], 6000);
check('mirror', () => P.mirror(), [N, 0, N], [N, N, N], 9000);
check('emitter', () => P.emitter(), [N, N, N], [N, N, 0.02], 6000, false);
check('altarCrystal', () => P.altarCrystal(), [-0.72, 0, -0.72], [0.72, N, 0.72], 4000);
check('gear', () => P.gear({ radius: 4, thickness: 0.6, teeth: 24, mat: 'bronze' }), [-4, -0.3, -4], [4, 0.3, 4], 5500, true);
check('collapseTile', () => P.collapseTile({ size: 2 }), [-1, -0.4, -1], [1, 0, 1], 400);
check('blade', () => P.blade({ length: 5 }), [-0.8, -5, N], [0.8, N, N], 2000);
check('relic', () => P.relic(), [-0.25, -0.25, N], [0.25, 0.25, N], 6000, true);
for (let i = 0; i < 5; i++) check(`artifact${i}`, () => P.artifact(i), [N, i === 4 ? N : -0.175, N], [N, i === 4 ? N : 0.175, N], 6000, true, 0.02);
check('checkpoint', () => P.checkpoint(), [-0.31, 0, -0.31], [0.31, N, 0.31], 3000);

test('cave guarantees', () => {
  for (const o of [cave, deep] as (typeof deep)[]) {
    const m = P.caveShell(o).meshes[0], p = m.getVerticesData('position')!, idx = m.getIndices()!, clear = o.clear ?? 3;
    let hit = 0, door = 0;
    // sample points on every triangle, not only vertices
    for (let i = 0; i < idx.length; i += 3) for (let u = 0; u <= 4; u++) for (let v = 0; v + u <= 4; v++) {
      const c = (k: number) => (p[idx[i] * 3 + k] * (4 - u - v) + p[idx[i + 1] * 3 + k] * u + p[idx[i + 2] * 3 + k] * v) / 4;
      const x = c(0), y = c(1), z = c(2);
      if (y < clear - 0.05 && Math.abs(x) < 25.9 && Math.abs(z) < 27.9) hit++;
      for (const d of o.doors) {
        const out = (d.side === 'n' ? z : -z) - 28, b = d.base ?? 0;
        if (out > -1.5 && Math.abs(x - d.at) < d.width / 2 - 0.05 && y > b + 0.05 && y < b + d.height - 0.05) door++;
      }
    }
    rows.push(`cave clear ${clear}: intrusions ${hit}, door ${door}`);
    expect(hit).toBe(0);
    expect(door).toBe(0);
  }
});
test('zone build and merge', () => {
  const t0 = performance.now(), all: Mesh[] = [];
  for (let i = 0; i < 400; i++) {
    const m = i % 20 === 0 ? P.column({ height: 6, radius: 0.6, mat: 'sandstone', seed: i }).meshes : i % 7 === 0 ? [P.rock({ w: 2, h: 1.5, d: 2, mat: 'cliff', seed: i })] : [P.block(1 + (i % 4), 1, 1.2, { mat: 'sandstone', seed: i }) as Mesh];
    for (const q of m) { q.position.x += i; all.push(q); }
  }
  const t1 = performance.now(), out = mergeByMaterial(all, 'zone'), t2 = performance.now();
  rows.push(`400 props ${(t1 - t0).toFixed(0)} ms, merge ${(t2 - t1).toFixed(0)} ms -> ${out.length} meshes`);
  expect(out.length).toBe(2);
  expect(out[0].isWorldMatrixFrozen).toBe(true);
  expect(t2 - t0).toBeLessThan(3000);
});
import { writeFileSync } from 'node:fs';
test('report', () => { writeFileSync('dev/shots/props-report.txt', rows.join('\n')); });
