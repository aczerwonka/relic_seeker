// Moving parts shared by the later stages: doors that open one after another, platforms that carry her, spikes.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { PropPart } from '../assets/PropsBuilder';
import type { BodyMeta } from '../gameplay/CharacterController';
import { Tween } from './anim';
import type { LevelKit } from './LevelKit';

export interface DoorSpec {
  /** centre of the threshold */
  x: number; y: number; z: number;
  /** size of the opening; `depth` along the passage */
  width: number; height: number; depth?: number;
  /** quarter turns: 0 = passage along z, 1 = along x */
  turn?: 0 | 1;
  seconds?: number;
}
/** A closed passage. The visual needs setOpen(0..1); the collider goes once the way is free. Call `snap` from the `apply` of world.persist. */
export class Door {
  open = false;
  private body: PhysicsBody | null = null;
  private readonly tween: Tween;
  constructor(private k: LevelKit, vis: PropPart & { setOpen(t: number): void }, private o: DoorSpec) {
    k.put(vis, o.x, o.y, o.z, (o.turn ?? 0) * (Math.PI / 2), { live: true });
    this.tween = new Tween(k.world, k.zone, o.seconds ?? 2.6, (t) => vis.setOpen(t));
    this.shut(true);
  }
  private shut(on: boolean): void {
    const { o } = this, d = o.depth ?? 0.5;
    this.body?.dispose();
    this.body = on ? this.k.box(o.x, o.y + o.height / 2, o.z, o.turn ? d : o.width, o.height, o.turn ? o.width : d, { noGrab: true }) : null;
  }
  /** with sound and dust */
  unlock(done?: () => void): void {
    if (this.open) return;
    this.open = true;
    const g = this.k.g, at = new Vector3(this.o.x, this.o.y + 1, this.o.z);
    g.audio.play('gateOpen', at); g.fx.dust(at, 2);
    this.tween.to(1, () => { this.shut(false); g.audio.play('chainDrop', at, 0.5); done?.(); });
  }
  /** falls shut again, e.g. behind her or when time is up */
  lock(): void {
    if (!this.open) return;
    this.open = false;
    this.shut(true);
    this.tween.to(0);
    this.k.g.audio.play('stoneSlide', new Vector3(this.o.x, this.o.y + 1, this.o.z));
  }
  /** for loading a save */
  snap(open: boolean): void { this.open = open; this.tween.snap(+open); this.shut(!open); }
}

/** Solid box that follows `path(world.time)` (centre of its TOP) and lifts whoever stands on it. It does not carry her sideways: that is what `raft` does. The path must be a pure function of time, so the bot can predict it. */
export function platform(k: LevelKit, vis: PropPart, size: readonly [number, number, number], path: (time: number, out: Vector3) => Vector3, meta: BodyMeta = {}): Vector3 {
  const top = path(0, new Vector3());
  k.put(vis, top.x, top.y, top.z, 0, { live: true });
  const body = k.moving('box', new Vector3(top.x, top.y - size[1] / 2, top.z), new Vector3(...size), PhysicsMotionType.ANIMATED, { surface: 'stone', ...meta });
  body.disablePreStep = false;
  const n = body.transformNode.position;
  k.world.onUpdate(k.zone, () => {
    path(k.world.time, top);
    n.set(top.x, top.y - size[1] / 2, top.z);
    vis.root.position.copyFrom(top);
  });
  return top;
}

/** Platform that also takes her along sideways */
export function raft(k: LevelKit, vis: PropPart, size: readonly [number, number, number], path: (time: number, out: Vector3) => Vector3, meta: BodyMeta = {}): void {
  const top = platform(k, vis, size, path, { ...meta, carries: true }), was = top.clone();
  k.world.onUpdate(k.zone, (dt) => {
    const p = k.g.player, f = p.feet;
    if (dt > 0 && p.mode === 'ground' && Math.abs(f.x - was.x) < size[0] / 2 + 0.2 && Math.abs(f.z - was.z) < size[2] / 2 + 0.2 && Math.abs(f.y - was.y) < 0.3 && Vector3.DistanceSquared(top, was) < 1) p.ride(top.x - was.x, top.y - f.y + 0.01, top.z - was.z, dt);
    was.copyFrom(top);
  });
}

/** 0 = in the floor, 1 = out; a pure function of time: rest, a short warning twitch, a quick thrust, slowly back */
export function spikeReach(time: number, period: number, phase: number): number {
  const u = (((time / period + phase) % 1) + 1) % 1;
  if (u < 0.5) return 0;
  if (u < 0.6) return 0.08;
  if (u < 0.63) return 0.08 + ((u - 0.6) / 0.03) * 0.92;
  if (u < 0.85) return 1;
  return 1 - (u - 0.85) / 0.15;
}
/** Field of spikes, floor at y. Hurts while they are out. */
export function spikes(k: LevelKit, vis: PropPart & { setT(t: number): void }, o: { x: number; y: number; z: number; width: number; depth: number; period: number; phase: number; damage?: number }): void {
  const g = k.g, at = new Vector3(o.x, o.y, o.z);
  k.put(vis, o.x, o.y, o.z, 0, { live: true });
  let was = 0, sore = 0;
  k.world.onUpdate(k.zone, (dt) => {
    const t = spikeReach(k.world.time, o.period, o.phase), f = g.player.feet;
    if (t !== was) vis.setT(t);
    if (t > 0.5 && was <= 0.5 && Vector3.DistanceSquared(f, at) < 300) g.audio.play('bladeWhoosh', at, 0.6, 1.4);
    was = t;
    sore = Math.max(0, sore - dt);
    if (t < 0.6 || sore > 0 || !g.playing() || Math.abs(f.x - o.x) > o.width / 2 + 0.15 || Math.abs(f.z - o.z) > o.depth / 2 + 0.15 || f.y < o.y - 0.4 || f.y > o.y + 0.8) return;
    sore = 1.1;
    g.damage(o.damage ?? 20);
  });
}
