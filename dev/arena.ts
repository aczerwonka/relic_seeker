// A small gym with the real controller, physics and level kit: stairs, low passages, things to jump over. Used by dev/move.ts and by the unit tests.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import type { HavokPhysicsWithBindings } from '@babylonjs/havok';
import type { Ctx } from '../src/core/contracts';
import { emptyInput, type InputFrame } from '../src/core/InputManager';
import { CharacterController } from '../src/gameplay/CharacterController';
import { LevelKit } from '../src/world/LevelKit';
import type { Game } from '../src/world/World';

/** places: [x, z] of the start, everybody runs along +z; the object begins 4 m further */
export const SPOTS = { flat: 0, up: 10, down: 20, steep: 30, tunnel: 40, rail: 50, block: 60, step: 70, ledge: 80, wall: 90, wide: 100, pit: 110, tower: 120, desk: 130 } as const;
export type Spot = keyof typeof SPOTS;

export class Arena {
  readonly player: CharacterController;
  readonly visuals: Mesh[] = [];
  readonly sounds: string[] = [];
  yaw = 0;
  constructor(readonly ctx: Ctx, hk: HavokPhysicsWithBindings) {
    const sc = ctx.scene;
    sc.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, hk)); sc.physicsEnabled = false;
    const env = { addShadowCaster: () => undefined }, props = { block: (w: number, h: number, d: number) => { const m = CreateBox('b', { width: w, height: h, depth: d }, sc); this.visuals.push(m); return m; } };
    const k = new LevelKit({ ctx, world: { roots: new Map(), own: () => undefined }, props, env } as unknown as Game, 1), S = SPOTS, slab = (x: number, top: number, z: number, w: number, h: number, d: number) => k.slab(x, top, z, w, h, d, { mat: 'sandstone' });
    for (const [n, x] of Object.entries(S)) if (n !== 'down' && n !== 'pit' && n !== 'tower') slab(x, 0, 8, 6, 1, 40);
    k.stairs(S.up, 0, 4, 4, 8, 3.4, 0, 'sandstone'); slab(S.up, 3.4, 18, 4, 1, 12);
    slab(S.down, 3.4, -2, 4, 1, 12); k.stairs(S.down, 3.4, 4, 4, 8, 0, 0, 'sandstone'); slab(S.down, 0, 20, 6, 1, 16);
    k.stairs(S.steep, 0, 4, 4, 5.4, 3.6, 0, 'sandstone'); slab(S.steep, 3.6, 15.4, 4, 1, 12);
    slab(S.tunnel, 1.15 + 1.2, 8, 4, 1.2, 8); for (const s of [-1, 1]) slab(S.tunnel + s * 1.6, 1.15, 8, 0.8, 1.15, 8);
    slab(S.rail, 0.85, 4.25, 4, 0.85, 0.5);
    slab(S.block, 1, 4.75, 4, 1, 1.5);
    slab(S.step, 0.6, 7, 4, 0.6, 6);
    slab(S.ledge, 1.1, 7, 4, 1.1, 6);
    slab(S.wall, 2.3, 7, 4, 2.3, 6);
    slab(S.wide, 0.5, 4.2, 4, 0.5, 0.4); slab(S.wide, 0.9, 9.2, 4, 0.9, 0.4); slab(S.wide, 1.05, 15, 4, 1.05, 1.3);
    slab(S.pit, 0, -2, 6, 1, 12.5); slab(S.pit, 0.8, 4.25, 4, 0.8, 0.5); // nothing behind the rail
    slab(S.tower, 4, -2, 4, 4, 12); slab(S.tower, 0, 14, 6, 1, 20);
    slab(S.desk, 0.8, 4.3, 4, 0.2, 0.6); slab(S.desk, 1.9, 4.3, 4, 0.7, 0.6); // a shelf above: no way over
    this.player = new CharacterController(sc, new Vector3(0, 0.05, 0), { sfx: (n) => { this.sounds.push(n); }, hazard: () => undefined, damage: () => undefined });
    sc.onBeforePhysicsObservable.notifyObservers(sc);
    this.step({}, 0.05);
  }
  go(spot: Spot, z = 0, x = 0): void {
    const y = spot === 'down' ? 3.45 : spot === 'tower' ? 4.05 : 0.05;
    this.yaw = 0; this.sounds.length = 0; this.player.pose.torch = false;
    const at = new Vector3(SPOTS[spot] + x, y, z);
    if (this.player.crouching) { this.player.teleport(at, 0); this.step({}, 0.1); this.step({ crouch: true }, 0.1); }
    this.player.teleport(at, 0); this.step({}, 0.2);
  }
  /** one press per call for jump and crouch, the rest is held */
  step(i: Partial<InputFrame>, seconds = 1 / 60): void {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) {
      this.player.update(1 / 60, { ...emptyInput(), ...i }, this.yaw);
      this.ctx.scene._advancePhysicsEngineStep(1000 / 60);
      i = { ...i, jump: false, crouch: false };
    }
  }
}

export type Act = (t: number) => Partial<InputFrame>;
const on = (t: number, a: number): boolean => t >= a - 1e-4 && t < a + 1 / 61, F = { moveY: 1 }, W = { moveY: 0.35 };
/** spot, start z, script, pistol target ahead */
export const acts: Record<string, [Spot, number, Act, number?]> = {
  up: ['up', 0, () => F], upwalk: ['up', 2.5, () => W], upsprint: ['up', -2, () => ({ ...F, sprint: true })], upstop: ['up', 2.5, (t) => (t < 2.4 ? W : {})], uprunstop: ['up', 0, (t) => (t < 1.8 ? F : {})], updiag: ['up', 2, (t) => ({ moveY: 0.8, moveX: t < 1.2 ? -0.3 : 0.4 })],
  down: ['down', 0, () => F], downwalk: ['down', 2.5, () => W], downsprint: ['down', -2, () => ({ ...F, sprint: true })], downstop: ['down', 2.5, (t) => (t < 2.6 ? W : {})],
  steep: ['steep', 0, () => F], steepwalk: ['steep', 2.5, () => W], flat: ['flat', 0, () => F], flatwalk: ['flat', 0, () => W],
  crouch: ['flat', 0, (t) => ({ crouch: on(t, 0.5) })], crawl: ['flat', 0, (t) => ({ crouch: on(t, 0.5), moveY: t > 1.3 ? 1 : 0 })], crouchrun: ['flat', 0, (t) => ({ ...F, crouch: on(t, 1) })],
  uncrouch: ['flat', 0, (t) => ({ crouch: on(t, 0.3) || on(t, 1.5) })], uncrouchrun: ['flat', 0, (t) => ({ ...F, crouch: on(t, 0.3) || on(t, 1.5) })], crawlturn: ['flat', 0, (t) => ({ crouch: on(t, 0.3), moveX: t > 1.2 ? Math.sin(t * 1.6) : 0, moveY: t > 1.2 ? Math.cos(t * 1.6) : 0 })], crawlstop: ['flat', 0, (t) => ({ crouch: on(t, 0.3), moveY: t > 1 && t < 2 ? 1 : 0 })],
  crawlup: ['up', 2.5, (t) => ({ crouch: on(t, 0.3), moveY: t > 1 ? 1 : 0 })], crawldown: ['down', 2.5, (t) => ({ crouch: on(t, 0.3), moveY: t > 1 ? 1 : 0 })],
  tunnel: ['tunnel', 1.5, (t) => ({ crouch: on(t, 0.1), moveY: t > 0.7 ? 1 : 0 })], kneel: ['flat', 0, (t) => ({ crouch: on(t, 0.3), aim: t > 1.2 })],
  side: ['rail', 0, (t) => ({ ...F, jump: on(t, 0.62) })], sidefast: ['rail', -2, (t) => ({ ...F, sprint: true, jump: on(t, 0.7) })], kong: ['block', -1, (t) => ({ ...F, jump: on(t, 0.75) })], step: ['step', 0, (t) => ({ ...F, jump: on(t, 0.6) })], mantle: ['ledge', 0, (t) => ({ ...F, jump: on(t, 0.62) })],
  jump: ['flat', 0, (t) => ({ jump: on(t, 0.5), jumpHeld: true })], runjump: ['flat', 0, (t) => ({ ...F, jump: on(t, 0.7), jumpHeld: true })], runjump2: ['flat', 0, (t) => ({ ...F, jump: on(t, 1), jumpHeld: true })], sprintjump: ['flat', 0, (t) => ({ ...F, sprint: true, jump: on(t, 0.8), jumpHeld: true })],
  reach: ['wall', 0, (t) => ({ ...F, jump: on(t, 0.35), jumpHeld: true })], roll: ['tower', 0, () => F], drop: ['tower', 2.5, (t) => (t < 0.75 ? W : {})],
};
