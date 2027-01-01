import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { InputFrame } from '../core/InputManager';
import type { Shot } from '../world/World';
import type { CharacterController } from './CharacterController';
import { wrapAngle } from './CharacterController';
import { Rays } from './Rays';

const MIN_PITCH = -0.75, MAX_PITCH = 1.15;

/** Third-person spring arm: five rays around the arm keep the near plane out of walls and floors. */
export class CameraController {
  readonly camera: FreeCamera;
  yaw = 0;
  pitch = 0.22;
  private rays: Rays;
  private dist = 4.2;
  private aim = 0;
  /** 0..1: crawling, and crawling under a low ceiling */
  private low = 0;
  private tight = 0;
  /** the eye follows a vault or a roll late, so that the body is seen to rise and drop */
  private lag = 0;
  private focus = new Vector3();
  private look = new Vector3();
  private eye = new Vector3();
  private want = new Vector3();
  private a = new Vector3();
  private b = new Vector3();
  private dip = 0; private dipV = 0; private fall = 0; private wasAir = false;
  private roll = 0; private lastYaw = 0; private fov = 0;
  private shake = 0;
  private time = 0;
  private idle = 0;
  private shots: Shot[] = [];
  private shotT = 0;
  private shotDone: (() => void) | null = null;
  private orbit: { center: Vector3; radius: number; height: number; speed: number; angle: number; look: number } | null = null;

  constructor(scene: Scene) {
    this.camera = new FreeCamera('main', new Vector3(0, 3, -10), scene);
    this.camera.inputs.clear();
    this.camera.minZ = 0.12;
    this.camera.maxZ = 900;
    this.camera.fov = 0.95;
    scene.activeCamera = this.camera;
    this.rays = new Rays(scene);
  }
  get forward(): Vector3 { return this.a.set(Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch)).clone(); }
  get inCutscene(): boolean { return this.shots.length > 0; }

  snap(p: CharacterController, yaw = p.yaw): void {
    this.skip(); // a scene that is cut off still has to end, or the game would wait for it for ever
    this.yaw = yaw;
    this.pitch = 0.2;
    this.focus.set(p.feet.x, p.feet.y + 1.5, p.feet.z);
    this.dist = 3;
    this.orbit = null;
    this.shots.length = 0;
    this.follow(0.5, p, null);
  }
  kick(v: number): void { this.shake = Math.min(1, this.shake + v); }
  play(shots: Shot[], done: () => void): void { this.shots = [...shots]; this.shotT = 0; this.shotDone = done; }
  skip(): void { if (!this.shots.length) return; this.shots.length = 0; const d = this.shotDone; this.shotDone = null; d?.(); }
  setOrbit(o: { center: Vector3; radius: number; height: number; speed: number; angle?: number; look?: number } | null): void { this.orbit = o ? { angle: 0, look: 1.2, ...o } : null; }

  update(dt: number, p: CharacterController, input: InputFrame | null): void {
    this.time += dt;
    if (this.orbit) {
      const o = this.orbit;
      o.angle += o.speed * dt;
      this.eye.set(o.center.x + Math.sin(o.angle) * o.radius, o.center.y + o.height + Math.sin(this.time * 0.23) * 0.4, o.center.z + Math.cos(o.angle) * o.radius);
      this.look.set(o.center.x, o.center.y + o.look, o.center.z);
      this.apply(dt);
      return;
    }
    if (this.shots.length) {
      const s = this.shots[0];
      this.shotT += dt;
      this.eye.copyFrom(s.eye);
      if (s.drift) { const k = Math.min(1, this.shotT / s.seconds), e = k * k * (3 - 2 * k); this.eye.addInPlaceFromFloats(s.drift.x * e, s.drift.y * e, s.drift.z * e); }
      this.look.copyFrom(s.look);
      this.apply(dt);
      if (this.shotT >= s.seconds) {
        this.shots.shift();
        this.shotT = 0;
        if (!this.shots.length) { const d = this.shotDone; this.shotDone = null; this.dist = 2.5; d?.(); }
      }
      return;
    }
    this.follow(dt, p, input);
  }

  private follow(dt: number, p: CharacterController, input: InputFrame | null): void {
    if (input) {
      const slow = 1 - this.aim * 0.45;
      this.yaw = wrapAngle(this.yaw + input.lookX * slow);
      this.pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.pitch + input.lookY * slow));
      this.idle = Math.abs(input.lookX) + Math.abs(input.lookY) > 0.001 ? 0 : this.idle + dt;
      const speed = Math.hypot(p.vel.x, p.vel.z);
      // drifts behind a running player when the camera is left alone
      if (this.idle > 1.6 && speed > 2 && !p.aiming && p.mode !== 'push') {
        const d = wrapAngle(p.yaw - this.yaw);
        if (Math.abs(d) < 2.4) this.yaw = wrapAngle(this.yaw + d * Math.min(1, dt * 0.9));
      }
    }
    this.aim += ((p.aiming ? 1 : 0) - this.aim) * Math.min(1, dt * 9);
    this.low += ((p.crouching && !p.aiming ? 1 : 0) - this.low) * Math.min(1, dt * 5);
    this.tight += ((p.tight || this.low > 0.3 && this.slabBehind() ? 1 : 0) - this.tight) * Math.min(1, dt * 5);
    this.lag = p.mode === 'vault' || p.rolling ? 1 : Math.max(0, this.lag - dt * 2.5);
    const height = p.crouching ? (p.aiming ? 1.05 : 0.74 - this.tight * 0.12) : p.mode === 'hang' || p.mode === 'vine' ? 1.35 : 1.5;
    // the camera has weight too: it is left behind by a sprint, dips with a landing and leans into a turn
    const air = p.mode === 'air', v = Math.hypot(p.vel.x, p.vel.z);
    if (this.wasAir && !air) this.dipV -= Math.min(2.6, this.fall * 0.2);
    this.wasAir = air; this.fall = air ? Math.max(0, -p.vel.y) : 0;
    const h = Math.min(dt, 0.04); this.dipV += (-this.dip * 130 - this.dipV * 15) * h; this.dip += this.dipV * h;
    const turn = dt > 0 ? wrapAngle(p.yaw - this.lastYaw) / dt : 0; this.lastYaw = p.yaw;
    this.roll += (Math.max(-0.022, Math.min(0.022, -turn * v * 0.0011)) * (1 - this.aim) - this.roll) * Math.min(1, dt * 4);
    const k = Math.min(1, dt * (p.mode === 'ground' || air ? 9.5 : 14)), ky = Math.min(1, dt * (9 - this.lag * 4.5));
    this.focus.x += (p.feet.x - this.focus.x) * k;
    this.focus.z += (p.feet.z - this.focus.z) * k;
    this.focus.y += (p.feet.y + height - this.focus.y) * ky;
    // under a slab the camera lies down behind her instead of looking at the stone from inside
    const pitch = this.pitch + (Math.max(-0.12, Math.min(0.05, this.pitch)) - this.pitch) * this.tight, sp = Math.sin(pitch), cp = Math.cos(pitch), sx = Math.sin(this.yaw), sz = Math.cos(this.yaw);
    const side = 0.32 + this.aim * 0.33 - this.low * 0.1 - this.tight * 0.14, want = p.mode === 'hang' ? 3.6 : p.mode === 'vine' ? 4.3 : 4.1 - this.aim * 2.1 - this.low * 0.7 - this.tight * 0.6;
    // shoulder offset first, it must not enter a wall either
    this.a.copyFrom(this.focus);
    this.b.set(this.focus.x + sz * (side + 0.2), this.focus.y + 0.12, this.focus.z - sx * (side + 0.2));
    const sh = this.rays.cast(this.a, this.b), s = sh ? Math.max(0, sh.distance - 0.25) : side;
    this.look.set(this.focus.x + sz * s, this.focus.y + 0.12 + this.dip, this.focus.z - sx * s);
    let free = want;
    for (const [ox, oy] of [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.2 - this.tight * 0.06], [0, -0.2]]) {
      this.a.set(this.look.x + sz * ox, this.look.y + oy, this.look.z - sx * ox);
      this.b.set(this.a.x - sx * cp * (want + 0.25), this.a.y + sp * (want + 0.25), this.a.z - sz * cp * (want + 0.25));
      const hit = this.rays.cast(this.a, this.b);
      if (hit) free = Math.min(free, hit.distance - 0.25);
    }
    free = Math.max(0.35, free);
    this.dist = free < this.dist ? free : this.dist + (free - this.dist) * Math.min(1, dt * 4); // in at once, out slowly
    this.want.set(this.look.x - sx * cp * this.dist, this.look.y + sp * this.dist, this.look.z - sz * cp * this.dist);
    this.eye.copyFrom(this.want);
    this.look.set(this.eye.x + sx * cp * 10, this.eye.y - sp * 10, this.eye.z + sz * cp * 10);
    this.fov += (Math.max(0, Math.min(1, (v - 4.6) / 2.6)) * 0.12 - this.fov) * Math.min(1, dt * 3.5);
    this.camera.fov = 0.95 - this.aim * 0.2 + this.fov * (1 - this.aim);
    this.apply(dt);
  }
  /** crawling out from under a slab: the arm would still run into it, a flat one goes through below */
  private slabBehind(): boolean {
    const sx = Math.sin(this.yaw), sz = Math.cos(this.yaw), f = this.focus, cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.a.set(f.x, f.y + 0.3, f.z); this.b.set(f.x - sx * cp * 3.4, f.y + 0.3 + sp * 3.4, f.z - sz * cp * 3.4);
    const high = this.rays.cast(this.a, this.b)?.distance ?? 9;
    if (high > 8) return false;
    this.a.y = this.b.y = f.y + 0.12;
    return (this.rays.cast(this.a, this.b)?.distance ?? 9) > high + 0.6;
  }
  private apply(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 2.2);
    if (this.shake > 0) {
      const a = this.shake * this.shake * 0.09;
      this.eye.addInPlaceFromFloats(Math.sin(this.time * 61) * a, Math.sin(this.time * 73 + 1) * a, Math.sin(this.time * 57 + 2) * a);
    }
    this.camera.position.copyFrom(this.eye);
    this.camera.setTarget(this.look);
    this.camera.rotation.z = this.orbit || this.shots.length ? 0 : this.roll;
  }
  /** Nina fades when the camera is pushed right against her */
  get tooClose(): boolean { return !this.orbit && !this.shots.length && this.dist < 0.75; }
}
