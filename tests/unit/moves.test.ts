import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import HavokPhysics from '@babylonjs/havok';
import { acts, Arena, SPOTS } from '../../dev/arena';
import { measureMove, type MoveStats } from '../../dev/measure';
import { createNina } from '../../src/assets/NinaModelBuilder';
import { foothold, type StairRun } from '../../src/gameplay/Steps';
import { chooseVault, type Obstacle } from '../../src/gameplay/Vault';

const rail: Obstacle = { height: 0.85, depth: 0.5, speed: 5, behind: 0, over: true, stand: true };

describe('choice of a vault', () => {
  it.each<[string, Partial<Obstacle>, ReturnType<typeof chooseVault>]>([
    ['thin rail', {}, 'side'],
    ['deep block', { height: 1, depth: 1.5 }, 'kong'],
    ['deep block, too slow to fly over', { height: 1, depth: 1.5, speed: 3 }, 'mantle'],
    ['low platform', { height: 0.6, depth: 6 }, 'step'],
    ['chest-high platform', { height: 1.1, depth: 6 }, 'mantle'],
    ['nothing to land on, deep enough to stand on', { depth: 0.7, behind: null }, 'mantle'],
    ['nothing to land on, thin', { behind: null }, null],
    ['shelf above', { over: false, stand: false }, null],
    ['higher floor behind', { behind: 0.7, depth: 3 }, 'mantle'],
    ['kerb', { height: 0.3 }, null],
    ['wall', { height: 1.5, depth: 6 }, null],
    ['walking', { speed: 1.9 }, null],
  ])('%s', (_n, o, kind) => { expect(chooseVault({ ...rail, ...o })).toBe(kind); });
});

describe('footholds on stairs', () => {
  const up: StairRun = { x: 0, z: 0, sx: 0, sz: 1, y0: 0, rise: 0.3, tread: 0.6, n: 10, half: 2 }, down: StairRun = { ...up, y0: 3, rise: -0.3 }, out = { y: 0, dx: 0, dz: 0 };
  it('puts the whole sole on one step, at its height', () => {
    for (const s of [up, down]) for (let z = 0.1; z < 5.9; z += 0.07) {
      expect(foothold(s, 0, z, 0, out)).toBe(true);
      const at = z + out.dz, step = (d: number) => { const i = Math.floor(d / 0.6); return s.rise > 0 ? Math.min(9, i) : i; }, i = step(at - 0.075 + (s.rise > 0 ? 0.035 : -0.025)), toe = step(at + 0.18 + (s.rise > 0 ? 0.025 : -0.035));
      expect(toe).toBe(i); expect(Math.abs(out.dz)).toBeLessThan(0.31);
      expect(out.y).toBeCloseTo(s.rise > 0 ? 0.3 * (i + 1) : 3 - 0.3 * i, 5);
    }
  });
  it('knows nothing beside and far from the flight', () => { expect(foothold(up, 2.5, 1, 0, out)).toBe(false); expect(foothold(up, 0, -1, 0, out)).toBe(false); expect(foothold(up, 0, 7, 0, out)).toBe(false); });
});

describe('in the gym', () => {
  let arena: Arena, nina: ReturnType<typeof createNina>;
  beforeAll(async () => {
    const wasm = fs.readFileSync('node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm');
    const hk = await HavokPhysics({ wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer });
    const ctx = { scene: new Scene(new NullEngine()), quality: 'balanced' as const, headless: true };
    arena = new Arena(ctx, hk); nina = createNina(ctx);
  }, 30000);
  /** runs at the obstacle and presses jump at the given distance from it */
  const vault = (spot: keyof typeof SPOTS, { gap = 1.1, sprint = false, aim = false } = {}) => {
    const p = arena.player; arena.go(spot); let kind: string | null = null, pressed = false, top = 0;
    for (let i = 0; i < 130 && p.feet.z < 8; i++) {
      const jump: boolean = !pressed && p.feet.z > 4 - gap; pressed ||= jump;
      arena.step({ moveY: 1, sprint, aim, jump, jumpHeld: jump }); kind ??= p.pose.vault?.kind ?? null; top = Math.max(top, p.feet.y);
    }
    return { kind, top, z: p.feet.z, y: p.feet.y, mode: p.mode };
  };
  const play = (name: string, from: number, to: number): MoveStats => {
    const [spot, z, act] = acts[name], p = arena.player; let t = 0; arena.go(spot, z);
    const pose = () => { nina.root.position.set(p.feet.x, p.feet.y - p.stepLag - 0.02, p.feet.z); nina.root.rotation.y = p.yaw; }, frame = () => { arena.step(act(t)); t += 1 / 60; pose(); nina.update(1 / 60, p.pose); };
    pose(); nina.resetPhysics(); while (t < from) frame();
    return measureMove(nina.animator, p, frame, to - from);
  };

  it.each([['rail', 'side', 0], ['block', 'kong', 0], ['step', 'step', 0.6], ['ledge', 'mantle', 1.1]] as const)('%s: %s', (spot, kind, floor) => {
    for (const sprint of [false, true]) { const r = vault(spot, { sprint }); expect(r.kind).toBe(kind); expect(r.mode).toBe('ground'); expect(Math.abs(r.y - floor)).toBeLessThan(0.12); expect(r.z).toBeGreaterThan(6); }
  });
  it('leaves other jumps alone', () => {
    expect(vault('flat').kind).toBeNull(); expect(vault('wall').kind).toBeNull(); expect(vault('desk').kind).toBeNull(); expect(vault('pit').kind).not.toBe('side');
    expect(vault('rail', { gap: 3 }).kind).toBeNull(); expect(vault('rail', { aim: true }).kind).toBeNull();
  });
  it('crawls under 1.15 m, cannot get up or kneel there', () => {
    const p = arena.player; arena.go('tunnel', 1.5); arena.step({ crouch: true }); arena.step({ moveY: 1 }, 3); expect(p.feet.z).toBeGreaterThan(5); expect(p.tight).toBe(true);
    arena.step({ crouch: true }, 0.4); expect(p.crouching).toBe(true); arena.step({ aim: true }, 0.4); expect(p.aiming).toBe(false);
    arena.step({ moveY: 1 }, 6); expect(p.feet.z).toBeGreaterThan(12.5); if (p.crouching) arena.step({ crouch: true }, 0.2); expect(p.crouching).toBe(false);
  });
  it('stays under the ceiling with the backpack on', () => { const s = play('tunnel', 1.4, 5); expect(s.topY).toBeLessThan(1.02); expect(s.slideCm).toBeLessThan(0.5); });
  it.each([['up', 3], ['down', 3], ['upwalk', 3.5], ['downwalk', 3.5], ['steep', 2.2], ['updiag', 2.6]] as const)('stairs, %s: soles on the treads, no slipping, no snapping joints', (name, to) => {
    const s = play(name, 0.4, to); expect(s.slideCm, s.slideAt).toBeLessThan(3); if (!s.sinkAt.includes('swing')) expect(s.sinkCm, s.sinkAt).toBeLessThan(2); expect(s.popDeg, s.popAt).toBeLessThan(60); expect(s.hipJerkCm, s.hipAt).toBeLessThan(6);
  });
  it('rolls out of a fast fall and lands softly after a small hop', () => {
    const p = arena.player; arena.go('tower'); let rolled = false; for (let i = 0; i < 150; i++) { arena.step({ moveY: 1 }); rolled ||= p.rolling; } expect(rolled).toBe(true); expect(p.mode).toBe('ground');
    arena.go('flat'); rolled = false; for (let i = 0; i < 100; i++) { arena.step({ moveY: 1, jump: i === 40 }); rolled ||= p.rolling; } expect(rolled).toBe(false);
  });
});
