import { afterAll, describe, expect, test } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Materials } from '../../src/assets/ProceduralMaterials';
import { Props, type PropPart } from '../../src/assets/PropsBuilder';
import { EgyptProps } from '../../src/assets/props/egypt';

const scene = new Scene(new NullEngine()), ctx = { scene, quality: 'balanced' as const, headless: true }, mats = new Materials(ctx, null), P = new Props(ctx, mats), E = new EgyptProps(scene, mats);
type V = [number, number, number];
const rows: string[] = [];
afterAll(() => { if (process.env.SIZES) console.log(rows.join('\n')); });

function measure(ms: Mesh[], keep: (x: number, y: number, z: number) => boolean = () => true): { lo: V; hi: V; verts: number; bad: number; mats: number } {
  const lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9];
  let verts = 0, bad = 0;
  for (const m of ms) {
    if (!m.isEnabled()) continue;
    const w = m.computeWorldMatrix(true).m, p = m.getVerticesData('position')!, n = m.getVerticesData('normal')!, uv = m.getVerticesData('uv')!, c = m.getVerticesData('color')!;
    verts += p.length / 3;
    for (const a of [p, n, uv, c]) for (const v of a) if (!Number.isFinite(v)) bad++;
    for (let i = 0; i < n.length; i += 3) if (Math.abs(Math.hypot(n[i], n[i + 1], n[i + 2]) - 1) > 0.01) bad++;
    for (let i = 0; i < p.length; i += 3) {
      const q = [0, 1, 2].map((k) => p[i] * w[k] + p[i + 1] * w[4 + k] + p[i + 2] * w[8 + k] + w[12 + k]) as V;
      if (keep(...q)) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
    }
  }
  return { lo, hi, verts, bad, mats: new Set(ms.map((m) => m.material)).size };
}
const f = (v: V) => v.map((x) => x.toFixed(2)).join(', ');
/** bounds with null = free; tolerance 5 cm unless given; checks finite data, unit normals and the vertex budget */
function check(name: string, make: () => PropPart, lo: (number | null)[], hi: (number | null)[], cap: number, tol = 0.05): void {
  test(name, () => {
    const t0 = performance.now(), p = make(), ms = performance.now() - t0, q = measure(p.meshes);
    rows.push(`${name.padEnd(15)} ${String(q.verts).padStart(6)} verts ${q.mats} materials ${ms.toFixed(0).padStart(4)} ms  [${f(q.lo)}] [${f(q.hi)}]`);
    expect(q.bad).toBe(0);
    expect(q.verts).toBeLessThanOrEqual(cap);
    expect(q.mats).toBeLessThanOrEqual(5);
    for (let k = 0; k < 3; k++) {
      if (lo[k] !== null) expect(Math.abs(q.lo[k] - lo[k]!), `lo ${'xyz'[k]} ${q.lo[k]}`).toBeLessThanOrEqual(tol);
      if (hi[k] !== null) expect(Math.abs(q.hi[k] - hi[k]!), `hi ${'xyz'[k]} ${q.hi[k]}`).toBeLessThanOrEqual(tol);
    }
  });
}
/** mean height and spread of upward facing vertices in a rectangle */
function top(ms: Mesh[], x0: number, x1: number, z0: number, z1: number, above = -1e9, below = 1e9): { lo: number; hi: number; n: number } {
  let lo = 1e9, hi = -1e9, n = 0;
  for (const m of ms) { const w = m.computeWorldMatrix(true).m, p = m.getVerticesData('position')!, q = m.getVerticesData('normal')!; for (let i = 0; i < p.length; i += 3) { const x = p[i] + w[12], y = p[i + 1] + w[13], z = p[i + 2] + w[14]; if (q[i + 1] > 0.9 && y > above && y < below && x >= x0 && x <= x1 && z >= z0 && z <= z1) { n++; lo = Math.min(lo, y); hi = Math.max(hi, y); } } }
  return { lo, hi, n };
}
const N = null;

describe('sizes, origins, budgets', () => {
  check('obelisk', () => E.obelisk({ height: 10, seed: 1 }), [-0.55, 0, -0.55], [0.55, 10, 0.55], 4000);
  check('sphinx', () => E.sphinx({ length: 10, seed: 1 }), [-1.8, 0, -5], [1.8, 6.2, 5], 12000, 0.15);
  check('lotusColumn', () => E.lotusColumn({ height: 8, radius: 0.8, seed: 1 }), [-1.04, 0, -1.04], [1.04, 8, 1.04], 4000);
  check('lotusBroken', () => E.lotusColumn({ height: 3, radius: 0.8, seed: 1, broken: true }), [-1.04, 0, -1.04], [1.04, 3, 1.04], 4000);
  check('pylon', () => E.pylon({ width: 24, height: 14, depth: 4.5, gate: { width: 4, height: 6 }, seed: 1 }), [-12, 0, N], [12, N, N], 20000, 0.12);
  check('glyphWall', () => E.glyphWall({ w: 10, h: 5, d: 1, seed: 1 }), [-5, -2.5, -0.5], [5, 2.5, 0.5], 9000);
  check('anubis', () => E.anubis({ height: 4, seed: 1 }), [-0.6, 0, -0.85], [0.6, 4, 0.68], 16000, 0.18);
  check('pharaoh', () => E.pharaoh({ height: 6, seed: 1 }), [-1.26, 0, -1.8], [1.26, 6, 1.8], 16000, 0.1);
  check('sarcophagus', () => E.sarcophagus({ length: 2.4, seed: 1 }), [-0.504, 0, -1.2], [0.504, N, 1.2], 22000);
  check('stoneDoor', () => E.stoneDoor({ width: 3, height: 4, seed: 1 }), [-1.5, 0, -0.25], [1.5, 4, 0.25], 12000);
  check('dial', () => E.dial({ radius: 0.7, sign: 0 }), [-0.7, -0.7, -0.2], [0.7, N, 0.125], 5000, 0.06);
  check('spikes', () => E.spikes({ width: 2, depth: 2 }), [-1, -1.12, -1], [1, 0, 1], 3000, 0.03);
  check('canopic', () => E.canopic({ height: 0.6, kind: 0 }), [-0.15, 0, -0.15], [0.15, 0.6, 0.15], 4500, 0.03);
  check('barque', () => E.barque({ length: 8 }), [N, N, N], [N, N, N], 9000);
  check('slab', () => E.slab({ w: 3, h: 0.6, d: 2.4, seed: 1 }), [-1.5, -0.6, -1.2], [1.5, 0, 1.2], 3000);
  check('scales', () => E.scales({ height: 2 }), [N, 0, N], [N, N, N], 9000);
  check('pots', () => E.pots({ count: 9, radius: 1, seed: 1 }), [N, 0, N], [N, N, N], 7000);
  check('treasure', () => E.treasure({ size: 2, seed: 1 }), [-1, 0, -1], [1, N, 1], 13000, 0.22);
  check('farPyramid', () => E.farPyramid({ base: 100, height: 60, seed: 1 }), [-50, 0, -50], [50, 60, 50], 9000, 6);
  check('fallenObelisk', () => E.fallenObelisk({ length: 12, seed: 1 }), [N, 0, -6], [N, 1.02, 6], 4500, 0.12);
  check('brokenHead', () => E.brokenHead({ size: 3, seed: 1 }), [N, N, N], [N, N, N], 10000);
  check('starCeiling', () => E.starCeiling({ w: 6, d: 4, seed: 1 }), [-3, 0, -2], [3, 0.24, 2], 14000);
  check('wingedLintel', () => E.wingedLintel({ width: 5, height: 1.6, depth: 1, seed: 1 }), [N, 0, N], [N, 1.6, N], 9000);
  check('wallPainting', () => E.wallPainting({ w: 6, h: 3.5, seed: 1 }), [-3, 0, -0.1], [3, 3.5, 0], 14000);
  check('sandDrift', () => E.sandDrift({ width: 6, height: 1.2, depth: 3, seed: 1 }), [-3, N, N], [3, N, N], 2000);
  for (let i = 0; i < 4; i++) check(`canopic${i}`, () => E.canopic({ height: 0.6, kind: i }), [N, 0, N], [N, 0.6, N], 4500, 0.04);
  for (let i = 0; i <= 13; i++) check(`artifact${i}`, () => P.artifact(i), [N, N, N], [N, N, N], 15000);
});

test('walkable tops lie where the levels put their colliders', () => {
  const L = 10, back = top(E.sphinx({ length: L, seed: 2 }).meshes, -0.11 * L, 0.11 * L, -0.08 * L, 0.38 * L, 0.2 * L); // the plinth runs on inside the body
  expect(back.n).toBeGreaterThan(20); expect(back.hi).toBeLessThan(0.38 * L + 0.05); expect(back.lo).toBeGreaterThan(0.38 * L - 0.09);
  const deck = top(E.barque({ length: 8 }).meshes, -1.19, 1.19, -3.9, 3.9, -1e9, 2.5); expect(Math.abs(deck.hi)).toBeLessThan(0.02);
  const deckBox = measure(E.barque({ length: 8 }).meshes, (_x, y, z) => Math.abs(z) < 4.01 && y > -0.05 && y < 0.1); expect(deckBox.hi[0]).toBeCloseTo(1.2, 1); expect(deckBox.lo[0]).toBeCloseTo(-1.2, 1);
  const lying = top(E.fallenObelisk({ length: 12, seed: 3 }).meshes, -0.25, 0.25, -4.4, -1.2); expect(lying.n).toBeGreaterThan(5); expect(Math.abs(lying.hi - 1.02)).toBeLessThan(0.04); expect(Math.abs(lying.lo - 1.02)).toBeLessThan(0.05);
  const abacus = top(E.lotusColumn({ height: 6, radius: 0.7, seed: 3 }).meshes, -0.92, 0.92, -0.92, 0.92); expect(Math.abs(abacus.hi - 6)).toBeLessThan(0.02);
  const stump = top(E.lotusColumn({ height: 2.5, radius: 0.7, seed: 3, broken: true }).meshes, -0.3, 0.3, -0.3, 0.3); expect(Math.abs(stump.hi - 2.5)).toBeLessThan(0.02);
});

test('the gate of the pylon is free', () => {
  const q = { width: 4, height: 6 };
  for (const [height, width] of [[14, 24], [8, 12], [20, 40]]) {
    const inside = measure(E.pylon({ width, height: Math.max(height, 9), depth: 4, gate: q, seed: 2 }).meshes, (x, y) => Math.abs(x) < q.width / 2 - 0.05 && y < q.height - 0.05);
    expect(inside.hi[0]).toBe(-1e9);
  }
});

test('setters move what they promise', () => {
  const door = E.stoneDoor({ width: 2, height: 3, seed: 1 }); door.setOpen(1); expect(measure(door.meshes).lo[1]).toBeCloseTo(2.88, 1); door.setOpen(0); expect(measure(door.meshes).lo[1]).toBeCloseTo(0, 1);
  const s = E.spikes({ width: 2, depth: 1 }); s.setT(1); expect(measure(s.meshes).hi[1]).toBeCloseTo(1.1, 1); expect(measure(s.meshes.filter((m) => m.name.includes('Body'))).lo[1]).toBeLessThan(0.02); s.setT(0); expect(measure(s.meshes).hi[1]).toBeLessThan(0.05);
  const c = E.sarcophagus({ length: 2.4, seed: 1 }); expect(measure(c.meshes).hi[0]).toBeLessThan(0.56);
  for (const t of [0.3, 0.62, 0.8, 1]) { c.setOpen(t); expect(measure(c.meshes).lo[1]).toBeGreaterThan(-0.05); } expect(measure(c.meshes).hi[0]).toBeGreaterThan(0.8);
  const w = E.scales({ height: 2 }); w.setTilt(1); w.root.computeWorldMatrix(true); const [l, r] = w.pans.map((p) => { p.computeWorldMatrix(true); return p.getAbsolutePosition().y; }); expect(r - l).toBeGreaterThan(0.4); w.setTilt(0);
  for (let i = 0; i < 6; i++) { const d = E.dial({ radius: 0.6, sign: i }), n = d.meshes.filter((m) => m.isEnabled()).map((m) => m.name); d.setLit(true); expect(d.meshes.filter((m) => m.isEnabled()).map((m) => m.name)).not.toEqual(n); d.setTurn(1); d.setLit(false); expect(d.meshes.filter((m) => m.isEnabled()).map((m) => m.name)).toEqual(n); expect(measure(d.meshes).bad).toBe(0); }
});
