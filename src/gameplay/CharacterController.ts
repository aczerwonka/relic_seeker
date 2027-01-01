import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { CharacterSupportedState, PhysicsCharacterController } from '@babylonjs/core/Physics/v2/characterController';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { NinaState, Surface } from '../core/contracts';
import type { MovePose } from '../assets/NinaAnimator';
import { emptyInput, type InputFrame } from '../core/InputManager';
import { Rays } from './Rays';
import { alongStairs, foothold, type Foothold, type StairRun } from './Steps';
import { chooseVault, vaultPath, VAULT, type VaultMove } from './Vault';

export const MOVE = {
  height: 1.7, crouchHeight: 0.95, radius: 0.3,
  walk: 1.9, laden: 2.1, run: 5, sprint: 7.2, crouch: 1.7, swim: 2.9, push: 1.5, shimmy: 1.3,
  jump: 7.3, gravityUp: 19, gravityDown: 24, maxFall: 26,
  /** gaining speed, giving it up, stopping dead at an edge */
  accelGround: 17, brake: 25, brakeEdge: 60, accelAir: 15,
  /** crouch before a jump from standing */
  windUp: 0.1,
  coyote: 0.12, buffer: 0.15,
  /** hands above feet while hanging, wall in front of the root while hanging */
  hangDrop: 2.05, hangGap: 0.3, climbTime: 1.15, climbForward: 0.55,
  swimDepth: 1.35,
  safeFall: 15,
  /** side jump with drawn pistols */
  dodge: 7.4, dodgeUp: 3.1,
  /** landing faster than this while running ends in a roll over the shoulder */
  rollFrom: 9.8, rollTime: 0.72, rollSpeed: 4.6,
  /** room needed above the floor to kneel with a drawn pistol */
  kneelRoom: 1.4,
  /** climbing on creepers: speed up, down and sideways; body distance from the wall */
  vineUp: 2.1, vineDown: 2.6, vineSide: 1.5, vineGap: 0.56,
} as const;

export type Mode = 'ground' | 'air' | 'hang' | 'climb' | 'vault' | 'vine' | 'swim' | 'interact' | 'push' | 'locked' | 'dead';

export interface WaterVolume {
  minX: number; maxX: number; minZ: number; maxZ: number; y: number; bottom: number;
  /** falling into rushing water costs health and returns to the checkpoint */
  hazard?: boolean;
}
/** climbable creepers on an upright wall: centre of the face, outward normal, half width, lowest and highest point for the hands */
export interface VineWall { x: number; z: number; nx: number; nz: number; half: number; y0: number; y1: number }
export interface Pushable {
  body: PhysicsBody; half: number; position: Vector3;
  onMove?: (speed: number) => void;
}
export interface PlayerHooks {
  sfx(name: 'jump' | 'land' | 'grab' | 'climb' | 'splash' | 'hurt', at: Vector3, strength: number): void;
  hazard(kind: 'river' | 'fall'): void;
  damage(amount: number): void;
}
export interface BodyMeta {
  /** the deck takes her along itself (see `raft` in Mechanics): the engine must not add the speed of the deck once more */
  carries?: boolean; surface?: Surface; noGrab?: boolean; ledgeOnly?: boolean; onStand?: () => void; /** a ramp that looks like stairs */ steps?: StairRun }

const UP = Vector3.UpReadOnly;
const DOWN = new Vector3(0, -1, 0);
const approach = (a: number, b: number, d: number) => (a < b ? Math.min(b, a + d) : Math.max(b, a - d));
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Ledge { x: number; y: number; z: number; nx: number; nz: number }

/** a thing she carries: in both hands when heavy, else on the back */
export interface Load { heavy: boolean; /** outer radius of the wheel */ radius: number; label: string; drop: () => void }

export class CharacterController {
  readonly cc: PhysicsCharacterController;
  readonly feet = new Vector3();
  readonly vel = new Vector3();
  yaw = 0;
  mode: Mode = 'air';
  crouching = false;
  aiming = false;
  waters: WaterVolume[] = [];
  vines: VineWall[] = [];
  private vine: VineWall | null = null;
  private hop = 0;
  private lift = 0;
  /** depth of water above the feet, 0 when dry */
  waterDepth = 0;
  waterSurface = 0;
  surface: Surface = 'stone';
  groundBody: PhysicsBody | null = null;
  /** flight of steps under the feet or right ahead */
  stair: StairRun | null = null;
  vault: VaultMove | null = null;
  load: Load | null = null;
  private tame = emptyInput();
  /** on hands and knees under something low */
  tight = false;
  readonly pose: MovePose = { state: 'idle', t: 0, speed: 0, vy: 0, side: 0, aiming: false, aimAt: null, torch: false, ground: (x, z, yaw, out) => this.floorAt(x, z, yaw, out), stair: null, vault: null, roll: -1, reach: null };

  /** how far the drawn body still trails below the feet after a kerb */
  stepLag = 0;

  private rays: Rays;
  private ledge: Ledge = { x: 0, y: 0, z: 0, nx: 0, nz: -1 };
  private probe: Ledge = { x: 0, y: 0, z: 0, nx: 0, nz: -1 };
  private timer = 0;
  private coyote = 0;
  private buffer = 0;
  private regrab = 0;
  private landT = 0;
  private hurtT = 0;
  private side = 0;
  private climbFrom = new Vector3();
  private climbTo = new Vector3();
  private climbLen: number = MOVE.climbTime;
  private edge = new Vector3();
  private interactLen = 0.8;
  private dodgeT = 0;
  /** in a side jump: teeth and claws miss */
  get dodging(): boolean { return this.dodgeT > 0; }
  private rollT = 0;
  private rollYaw = 0;
  /** speed of the fall in the last tick in the air: the solver stops the body one tick before it counts as landed */
  private fallV = 0;
  /** hands and knees get going slower than feet */
  private crawlV: number = MOVE.crouch;
  private handSide: 1 | -1 = 1;
  private planted = false;
  private ahead = new Vector3();
  get rolling(): boolean { return this.rollT > 0; }
  private pushed: Pushable | null = null;
  private pushAxis = new Vector3();
  private jumped = false;
  private center = new Vector3();
  private a = new Vector3();
  private b = new Vector3();
  private platform = new Vector3();

  constructor(scene: Scene, start: Vector3, private hooks: PlayerHooks) {
    this.cc = new PhysicsCharacterController(start.add(new Vector3(0, MOVE.height / 2, 0)), { capsuleHeight: MOVE.height, capsuleRadius: MOVE.radius }, scene);
    this.cc.maxSlopeCosine = Math.cos((50 * Math.PI) / 180);
    this.cc.maxCharacterSpeedForSolver = 40;
    this.cc.characterStrength = 60;
    this.cc.keepDistance = 0.03;
    this.cc.keepContactTolerance = 0.08;
    this.cc.penetrationRecoverySpeed = 4;
    this.rays = new Rays(scene);
    this.setLayer();
    this.feet.copyFrom(start);
  }
  /** own capsule is on layer 2 so gameplay rays (layer 1) never hit it */
  private setLayer(): void {
    this.cc.shape.filterMembershipMask = 2;
    this.cc.shape.filterCollideMask = 0xffff;
  }

  teleport(p: Vector3, yaw: number): void {
    this.setCrouch(false);
    this.feet.copyFrom(p);
    this.vel.setAll(0);
    this.drift.setAll(0);
    this.yaw = yaw;
    this.endPush();
    this.mode = 'air';
    this.timer = this.dodgeT = this.landT = this.hurtT = this.buffer = this.coyote = this.rollT = this.stepLag = this.windT = 0;
    this.vault = this.stair = null;
    this.waterDepth = 0;
    this.syncBody();
    this.cc.setVelocity(Vector3.ZeroReadOnly);
  }
  private get h(): number { return this.crouching ? MOVE.crouchHeight : MOVE.height; }
  private syncBody(): void {
    this.center.set(this.feet.x, this.feet.y + this.h / 2, this.feet.z);
    this.cc.setPosition(this.center);
  }
  private setCrouch(on: boolean): boolean {
    if (on === this.crouching) return true;
    if (!on && !this.headroom(this.feet, MOVE.height)) return false;
    this.crouching = on;
    this.cc.setShapeOptions({ capsuleHeight: on ? MOVE.crouchHeight : MOVE.height, capsuleRadius: MOVE.radius }, true);
    this.setLayer();
    return true;
  }
  private headroom(feet: Vector3, height: number): boolean {
    for (const [ox, oz] of [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]]) {
      this.a.set(feet.x + ox, feet.y + 0.45, feet.z + oz);
      this.b.set(feet.x + ox, feet.y + height + 0.02, feet.z + oz);
      if (this.rays.cast(this.a, this.b)) return false;
    }
    return true;
  }

  get grounded(): boolean { return this.mode === 'ground'; }
  /** both hands taken */
  get laden(): boolean { return this.load?.heavy === true; }
  get canAct(): boolean { return this.mode === 'ground' && !this.crouching; }

  // ───────── external actions ─────────
  interact(at: Vector3, seconds = 0.8): void {
    this.faceTo(at);
    this.vel.setAll(0);
    this.mode = 'interact';
    this.interactLen = seconds;
    this.timer = 0;
  }
  faceTo(at: Vector3): void { this.yaw = Math.atan2(at.x - this.feet.x, at.z - this.feet.z); }
  lock(on: boolean): void {
    if (on) { this.endPush(); this.rollT = 0; this.vault = null; if (this.mode !== 'dead') { this.vel.set(0, Math.min(0, this.vel.y), 0); this.mode = 'locked'; } }
    else if (this.mode === 'locked') this.mode = 'air';
  }
  hurt(): void { this.hurtT = 0.45; }
  die(): void { this.endPush(); this.vault = null; this.rollT = 0; this.vel.setAll(0); this.mode = 'dead'; this.timer = 0; }
  knock(dir: Vector3): void {
    if (this.mode === 'push') this.endPush();
    this.vault = null; this.rollT = 0;
    this.vel.copyFrom(dir);
    this.mode = 'air';
    this.regrab = 0.6;
  }

  startPush(p: Pushable): boolean {
    const dx = p.position.x - this.feet.x, dz = p.position.z - this.feet.z;
    if (Math.abs(dx) > Math.abs(dz)) this.pushAxis.set(Math.sign(dx), 0, 0); else this.pushAxis.set(0, 0, Math.sign(dz));
    this.pushed = p;
    p.body.setMotionType(PhysicsMotionType.DYNAMIC);
    this.mode = 'push';
    this.timer = 0;
    this.vel.setAll(0);
    this.yaw = Math.atan2(this.pushAxis.x, this.pushAxis.z);
    return true;
  }
  /** moved along by what she stands on: Havok's character only follows a platform up and down */
  carry(dx: number, dy: number, dz: number): void { const p = this.cc.getPosition(); this.cc.setPosition(new Vector3(p.x + dx, p.y + dy, p.z + dz)); this.feet.set(this.feet.x + dx, this.feet.y + dy, this.feet.z + dz); }
  /** one step of a deck under her feet. A jump or a step over the rim keeps the way the deck had */
  ride(dx: number, dy: number, dz: number, dt: number): void { this.carry(dx, dy, dz); this.drift.set(dx / dt, 0, dz / dt); }
  private readonly drift = new Vector3();
  /** The engine measures the speed of moving bodies from one drawn frame to the next and would push her along with it, on top of `ride`: twice as fast as the deck. Without drawn frames (tests) it never does. */
  private forgetDecks(): void {
    const cc = this.cc as unknown as { _manifold: { bodyB: { body: PhysicsBody } }[]; _bodyPositionTracking: Map<number, unknown> };
    for (const { bodyB: { body } } of cc._manifold) if (!body.isDisposed && (body.transformNode.metadata as BodyMeta | null)?.carries) cc._bodyPositionTracking.delete(body.transformNode.uniqueId);
  }
  endPush(): void {
    if (!this.pushed) return;
    this.pushed.body.setLinearVelocity(Vector3.ZeroReadOnly);
    this.pushed.body.setMotionType(PhysicsMotionType.STATIC);
    this.pushed.onMove?.(0);
    this.pushed = null;
    if (this.mode === 'push') this.mode = 'ground';
  }
  get pushing(): Pushable | null { return this.pushed; }

  // ───────── simulation ─────────
  update(dt: number, input: InputFrame, camYaw: number): void {
    if (this.laden) {
      if (this.crouching) this.setCrouch(false);
      input = Object.assign(this.tame, input);
      input.jump = input.jumpHeld = input.crouch = input.sprint = input.aim = input.shoot = false;
    }
    this.regrab = Math.max(0, this.regrab - dt);
    this.dodgeT = Math.max(0, this.dodgeT - dt);
    this.landT = Math.max(0, this.landT - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.buffer = input.jump ? MOVE.buffer : Math.max(0, this.buffer - dt);
    this.timer += dt;
    this.stepLag = Math.max(0, this.stepLag - dt * 2.4);
    this.updateWater();
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    let wx = input.moveX * c + input.moveY * s, wz = -input.moveX * s + input.moveY * c;
    const amount = Math.min(1, Math.hypot(wx, wz));
    this.side = 0;
    switch (this.mode) {
      case 'hang': this.hang(dt, input, wx, wz); break;
      case 'climb': this.climb(); break;
      case 'vault': this.vaulting(dt); break;
      case 'vine': this.onVine(dt, input, wx, wz); break;
      case 'interact':
        this.move(dt, 0, 0, 0, input);
        if (this.timer >= this.interactLen) this.mode = 'ground';
        break;
      case 'push': this.push(dt, input, wx, wz); break;
      case 'dead': case 'locked': wx = wz = 0; this.move(dt, 0, 0, 0, input); break;
      default: this.move(dt, wx, wz, amount, input);
    }
    if (this.mode === 'air') { if (this.drift.x || this.drift.z) this.carry(this.drift.x * dt, 0, this.drift.z * dt); } else this.drift.setAll(0);
    this.fillPose();
  }

  /** what a foot finds at this place: a step of the stairs, else whatever the ray hits */
  private floorAt(x: number, z: number, yaw: number, out: Foothold): boolean {
    const y = this.feet.y;
    if (this.stair && foothold(this.stair, x, z, yaw, out) && Math.abs(out.y - y) < 0.95) return true;
    this.a.set(x, y + 0.5, z); this.b.set(x, y - 0.6, z);
    const hit = this.rays.cast(this.a, this.b);
    if (!hit || hit.normal.y < 0.6) return false;
    const steps = (hit.body?.transformNode.metadata as BodyMeta | null)?.steps;
    if (steps && foothold(steps, x, z, yaw, out)) return true;
    out.y = hit.point.y; out.dx = out.dz = 0;
    return true;
  }
  private stairsAhead(): void {
    const v = Math.hypot(this.vel.x, this.vel.z), here = (this.groundBody?.transformNode?.metadata as BodyMeta | null)?.steps ?? null;
    let s = here;
    if (!s && v > 0.4) {
      const k = 0.5 / v; this.a.set(this.feet.x + this.vel.x * k, this.feet.y + 0.6, this.feet.z + this.vel.z * k); this.b.set(this.a.x, this.feet.y - 0.7, this.a.z);
      s = (this.rays.cast(this.a, this.b)?.body?.transformNode.metadata as BodyMeta | null)?.steps ?? null;
    }
    if (!s && this.stair && !Number.isNaN(alongStairs(this.stair, this.feet.x, this.feet.z, 0.45))) s = this.stair;
    this.stair = s;
  }

  private windT = 0;
  /** the solver stops a fast fall a hand above the floor: put the feet down now and remember how hard it was */
  private touchDown(): void {
    this.impact = -this.vel.y;
    this.a.set(this.feet.x, this.feet.y + 0.3, this.feet.z); this.b.set(this.feet.x, this.feet.y - 0.4, this.feet.z);
    const hit = this.rays.cast(this.a, this.b);
    if (!hit || hit.normal.y < 0.7 || this.feet.y - hit.point.y < 0.06) return;
    this.feet.y = hit.point.y + 0.05;
    this.syncBody();
  }
  private impact = 0;
  private updateWater(): void {
    const before = this.waterDepth;
    this.waterDepth = 0;
    for (const w of this.waters) {
      if (this.feet.x < w.minX || this.feet.x > w.maxX || this.feet.z < w.minZ || this.feet.z > w.maxZ || this.feet.y > w.y || this.feet.y < w.bottom - 1) continue;
      this.waterDepth = w.y - this.feet.y;
      this.waterSurface = w.y;
      if (before <= 0.05 && this.vel.y < -3) { this.a.set(this.feet.x, w.y, this.feet.z); this.hooks.sfx('splash', this.a, Math.min(1, -this.vel.y / 14)); }
      if (w.hazard && this.waterDepth > 0.7 && this.mode !== 'dead') this.hooks.hazard('river');
      break;
    }
  }

  private move(dt: number, wx: number, wz: number, amount: number, input: InputFrame): void {
    const free = this.mode === 'ground' || this.mode === 'air' || this.mode === 'swim';
    this.syncBody();
    this.forgetDecks();
    const sup = this.cc.checkSupport(dt, DOWN);
    const swimming = this.waterDepth > MOVE.swimDepth - 0.1 && this.mode !== 'interact' && this.mode !== 'dead';
    // running uphill moves her up as fast as a small jump, but only a jump or a blow ends the contact
    const supported = sup.supportedState === CharacterSupportedState.SUPPORTED && (this.mode === 'ground' || this.vel.y - sup.averageSurfaceVelocity.y < 1.5) || this.mode === 'ground' && this.stuck;
    this.platform.copyFrom(sup.averageSurfaceVelocity);

    if (free) {
      if (swimming) this.mode = 'swim';
      else if (supported) {
        if (this.mode !== 'ground') this.land();
        this.mode = 'ground';
      } else if (this.mode !== 'air') { this.mode = 'air'; if (!this.jumped) this.coyote = MOVE.coyote; }
    }
    if (this.mode === 'ground') { this.jumped = false; this.standOn(); this.stairsAhead(); } else this.stair = null;
    this.coyote = Math.max(0, this.coyote - dt);

    // crouch: toggle on the ground
    if (free && this.mode === 'ground' && input.crouch && this.rollT <= 0) this.setCrouch(!this.crouching);
    if (this.crouching && (this.mode !== 'ground' && this.mode !== 'locked' || input.sprint)) this.setCrouch(false);

    this.crawlV = !this.crouching ? MOVE.crouch : amount < 0.02 ? 0 : Math.min(MOVE.crouch, this.crawlV + 6 * dt);
    let speed = this.crouching ? this.crawlV : amount < 0.6 ? MOVE.walk + (amount / 0.6) * 1.4 : MOVE.run;
    if (input.sprint && !this.crouching && !input.aim && amount > 0.5) speed = MOVE.sprint;
    if (input.aim && !this.crouching) speed = Math.min(speed, 3);
    if (this.laden) speed = Math.min(speed, MOVE.laden);
    if (this.mode === 'swim') speed = MOVE.swim * (input.sprint ? 1.35 : 1);
    else if (this.waterDepth > 0.35) speed *= 0.62;
    if (this.crouching && input.aim) speed = 0; // down on one knee
    if (amount < 0.02) speed = 0;
    if (this.stair && this.mode === 'ground' && amount > 0.02) { // steps cost speed, more on the way up
      const s = this.stair, slope = ((wx * s.sx + wz * s.sz) / amount) * (s.rise / s.tread);
      speed /= 1 + (slope > 0 ? 0.6 : -0.3) * slope;
    }
    const k = amount > 0.02 ? speed / Math.hypot(wx, wz) : 0;
    let tx = wx * k, tz = wz * k;
    if (this.rollT > 0) {
      this.rollT = this.mode === 'ground' ? Math.max(0, this.rollT - dt) : 0;
      const v = MOVE.rollSpeed; tx = Math.sin(this.rollYaw) * v; tz = Math.cos(this.rollYaw) * v;
    }

    if (this.mode === 'ground' || this.mode === 'interact' || this.mode === 'locked' || this.mode === 'dead') {
      this.accelerate(dt, tx, tz, amount);
      if (supported) this.vel.y = this.platform.y - (amount > 0.02 ? 0.5 : 0); // no downward push at rest: it would slide her off rounded edges
      else this.vel.y = Math.max(-MOVE.maxFall, this.vel.y - MOVE.gravityDown * dt);
      if (supported && amount > 0.02) this.followSlope(this.stuck ? this.floorN : sup.averageSurfaceNormal);
    } else if (this.mode === 'swim') {
      const acc = 9 * dt;
      this.vel.x = approach(this.vel.x, tx, acc);
      this.vel.z = approach(this.vel.z, tz, acc);
      const target = this.waterSurface - MOVE.swimDepth - this.feet.y;
      this.vel.y += (target * 14 - this.vel.y * 5) * dt;
      this.vel.y = Math.max(-6, Math.min(4, this.vel.y));
    } else {
      const acc = MOVE.accelAir * dt;
      if (amount > 0.02) {
        // steering in the air never adds speed beyond what the jump had
        const cur = Math.hypot(this.vel.x, this.vel.z), cap = Math.max(speed, cur);
        this.vel.x += (tx - this.vel.x) * Math.min(1, acc / Math.max(0.01, Math.hypot(tx - this.vel.x, tz - this.vel.z)));
        this.vel.z += (tz - this.vel.z) * Math.min(1, acc / Math.max(0.01, Math.hypot(tx - this.vel.x, tz - this.vel.z)));
        const n = Math.hypot(this.vel.x, this.vel.z);
        if (n > cap) { this.vel.x *= cap / n; this.vel.z *= cap / n; }
      }
      const g = this.vel.y > 0 ? (input.jumpHeld || !this.jumped ? MOVE.gravityUp : MOVE.gravityUp * 1.5) : MOVE.gravityDown;
      this.vel.y = Math.max(-MOVE.maxFall, this.vel.y - g * dt);
      this.fallV = Math.max(0, -this.vel.y);
      this.impact = this.vel.y > 0 ? 0 : Math.max(0, this.impact - 20 * dt);
    }

    // jump; from standing she goes down for it first
    let wound = false;
    if (!free) this.windT = 0;
    if (this.windT > 0) {
      this.windT -= dt;
      if (this.windT <= 0) { wound = true; this.buffer = MOVE.buffer; }
    } else if (free && this.buffer > 0 && this.mode === 'ground' && !input.aim && !this.crouching && this.rollT <= 0 && Math.hypot(this.vel.x - this.platform.x, this.vel.z - this.platform.z) < 1.2 && !(amount > 0.5 && this.tryVault(wx / amount, wz / amount))) {
      if (this.mode === 'ground') { this.windT = MOVE.windUp; this.buffer = 0; }
    }
    if ((this.mode as Mode) === 'vault') return;
    if (free && this.buffer > 0) {
      if (this.mode === 'ground' || (this.mode === 'air' && this.coyote > 0)) {
        if (this.rollT > 0.3 * MOVE.rollTime) { /* still head over heels: the press waits in the buffer */ this.buffer = Math.max(this.buffer, dt * 2); }
        else if (this.mode === 'ground' && !wound && !input.aim && amount > 0.5 && !this.crouching && this.tryVault(wx / amount, wz / amount)) return;
        else if (this.setCrouch(false)) {
          this.rollT = 0;
          this.vel.y = MOVE.jump + Math.max(0, this.platform.y);
          // with drawn pistols a jump to the side or back is a quick, low dodge
          if (input.aim && this.mode === 'ground' && amount > 0.3 && (wx * Math.sin(this.yaw) + wz * Math.cos(this.yaw)) / amount < 0.6) {
            this.vel.set((wx / amount) * MOVE.dodge, MOVE.dodgeUp + Math.max(0, this.platform.y), (wz / amount) * MOVE.dodge);
            this.dodgeT = 0.5;
          }
          this.mode = 'air';
          this.jumped = true;
          this.coyote = this.buffer = 0;
          this.hooks.sfx('jump', this.feet, 0.6);
        }
      } else if (this.mode === 'swim' && this.vel.y > -1) {
        this.buffer = 0;
        this.vel.y = 4;
        if (this.tryGrab(wx, wz, true)) return;
      }
    }

    this.cc.setVelocity(this.vel);
    this.cc.integrate(dt, sup, Vector3.ZeroReadOnly);
    const p = this.cc.getPosition(), v = this.cc.getVelocity();
    this.feet.set(p.x, p.y - this.h / 2, p.z);
    // take over blocked components only (walls, ceilings)
    if (this.mode === 'air' && this.vel.y < -3 && v.y > this.vel.y * 0.3) this.touchDown();
    if (this.mode === 'air' || this.mode === 'swim') this.vel.copyFrom(v);
    else {
      if (Math.abs(v.x) < Math.abs(this.vel.x)) this.vel.x = v.x;
      if (Math.abs(v.z) < Math.abs(this.vel.z)) this.vel.z = v.z;
    }

    if (this.mode === 'ground') this.stick(); else this.stuck = false;
    if (this.mode === 'ground' && amount > 0.1) this.stepUp(wx / Math.hypot(wx, wz), wz / Math.hypot(wx, wz));

    // facing
    if (input.aim && free && this.rollT <= 0 && (!this.crouching || this.headroom(this.feet, MOVE.kneelRoom))) this.aiming = true;
    else this.aiming = false;
    this.tight = this.crouching && !this.headroom(this.feet, MOVE.height);
    if (this.rollT > 0) this.yaw = wrapAngle(this.yaw + wrapAngle(this.rollYaw - this.yaw) * Math.min(1, dt * 14));
    else if (amount > 0.05 && free && !this.aiming) {
      const want = Math.atan2(wx, wz), d = wrapAngle(want - this.yaw);
      this.side = Math.max(-1, Math.min(1, d * 1.4));
      this.yaw = wrapAngle(this.yaw + d * Math.min(1, dt * (this.mode !== 'ground' ? 7 : this.crouching ? 6 : 11)));
    }
    this.pose.reach = null;
    if (this.mode === 'air' && this.vel.y < 4.5 && !this.tryGrab(wx, wz, false) && !this.tryVine(wx, wz) && amount > 0.4 && this.regrab <= 0 && !this.aiming) {
      // an edge she is about to reach: the arms go out for it
      const q = 0.2, d = 0.3 / amount;
      if (this.findLedge(this.feet.x + this.vel.x * q + wx * d, this.feet.y + this.vel.y * q, this.feet.z + this.vel.z * q + wz * d, wx / amount, wz / amount, 1.2, 2.5)) this.pose.reach = this.ahead.set(this.probe.x, this.probe.y, this.probe.z);
    }
    if (this.mode === 'swim' && amount > 0.5 && input.jumpHeld) this.tryGrab(wx, wz, true);
  }

  /** a running body has weight: it gathers speed, turns in an arc and needs a step to stop */
  private accelerate(dt: number, tx: number, tz: number, amount: number): void {
    const px = this.platform.x, pz = this.platform.z, x = this.vel.x - px, z = this.vel.z - pz, v = Math.hypot(x, z), want = Math.hypot(tx, tz);
    const loose = this.mode === 'ground' && !this.crouching && this.rollT <= 0 && !this.aiming;
    if (loose && v > 2 && want > 1) {
      const d = wrapAngle(Math.atan2(tx, tz) - Math.atan2(x, z)), turn = Math.abs(d);
      if (turn < 2.1) {
        const a = Math.atan2(x, z) + Math.sign(d) * Math.min(turn, dt * (15 - 1.15 * Math.min(v, 7.2))), to = want * (1 - 0.3 * Math.min(1, turn / 1.5));
        const s = v + Math.max(-MOVE.brake * dt, Math.min(MOVE.accelGround * dt, to - v));
        this.vel.x = Math.sin(a) * s + px; this.vel.z = Math.cos(a) * s + pz;
        return;
      }
    }
    let rate: number = !loose ? (this.crouching && v > MOVE.crouch + 0.2 ? 13 : 38) : want > v && v < 2 ? MOVE.accelGround * 1.5 : want > v ? MOVE.accelGround : MOVE.brake;
    if (loose && amount < 0.02 && v > 1) { // no sliding over an edge once the stick is let go
      const k = 0.2 + v * 0.11, ax = this.feet.x + (x / v) * k, az = this.feet.z + (z / v) * k;
      this.a.set(ax, this.feet.y + 0.4, az); this.b.set(ax, this.feet.y - 0.7, az);
      if (!this.rays.cast(this.a, this.b)) rate = MOVE.brakeEdge;
    }
    const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz), q = l > rate * dt ? (rate * dt) / l : 1;
    this.vel.x += dx * q; this.vel.z += dz * q;
  }

  /** solid floor right under the feet, and its normal */
  private stuck = false; private readonly floorN = new Vector3(0, 1, 0);
  /** over the top of a mound and down behind it the feet follow the ground instead of flying off */
  private stick(): void {
    this.stuck = false;
    this.a.set(this.feet.x, this.feet.y + 0.3, this.feet.z); this.b.set(this.feet.x, this.feet.y - 0.45, this.feet.z);
    const hit = this.rays.cast(this.a, this.b), n = hit?.normal.y ?? 0;
    if (!hit || n < 0.68 || hit.body?.getMotionType() !== PhysicsMotionType.STATIC) return;
    this.stuck = true; this.floorN.copyFrom(hit.normal);
    const gap = this.feet.y - hit.point.y - 0.04 - MOVE.radius * (1 / n - 1);
    if (gap < 0.015) return;
    this.feet.y -= gap;
    this.syncBody();
  }

  /** keep horizontal speed on ramps and stick to them going down */
  private followSlope(n: Vector3): void {
    if (n.y < 0.99 && n.y > 0.55) {
      const vy = -(n.x * (this.vel.x - this.platform.x) + n.z * (this.vel.z - this.platform.z)) / n.y;
      this.vel.y = this.platform.y + vy - 0.4;
    }
  }

  /** Low kerbs: lift the feet onto them. Done here because the capsule sweep of the engine misses kerbs at walking speed. */
  private stepUp(dx: number, dz: number): void {
    const r = MOVE.radius + 0.08, f = this.feet;
    this.a.set(f.x + dx * r, f.y + 0.42, f.z + dz * r);
    this.b.set(f.x + dx * r, f.y + 0.05, f.z + dz * r);
    const hit = this.rays.cast(this.a, this.b);
    if (!hit || hit.normal.y < 0.9) return;
    const y = hit.point.y + 0.03, lift = y - f.y;
    // the ground under the toes must really be blocked by a kerb face, ramps are handled by the solver
    this.a.set(f.x, y - 0.06, f.z);
    this.b.set(f.x + dx * r, y - 0.06, f.z + dz * r);
    const face = this.rays.cast(this.a, this.b);
    if (lift < 0.06 || !face || Math.abs(face.normal.y) > 0.3) return;
    this.climbTo.set(f.x + dx * 0.08, y, f.z + dz * 0.08);
    if (!this.headroom(this.climbTo, this.h)) return;
    f.copyFrom(this.climbTo);
    this.stepLag = Math.min(0.4, this.stepLag + lift);
    this.syncBody();
  }

  private standOn(): void {
    this.a.set(this.feet.x, this.feet.y + 0.3, this.feet.z);
    this.b.set(this.feet.x, this.feet.y - 0.35, this.feet.z);
    const hit = this.rays.cast(this.a, this.b);
    if (!hit?.body) return;
    this.groundBody = hit.body;
    const m = hit.body.transformNode.metadata as BodyMeta | null;
    this.surface = m?.surface ?? 'stone';
    m?.onStand?.();
  }

  private land(): void {
    const v = Math.max(this.fallV, -this.vel.y, this.impact), hard = Math.max(-this.vel.y, this.impact);
    this.fallV = this.impact = 0;
    if (v > 4) {
      this.landT = Math.min(0.38, 0.12 + v * 0.016);
      this.hooks.sfx('land', this.feet, Math.min(1, v / 14));
    }
    if (v > MOVE.rollFrom && this.waterDepth < 0.3 && this.canRoll()) { this.rollT = MOVE.rollTime; this.landT = 0; }
    if (hard > MOVE.safeFall && this.waterDepth < 0.5) this.hooks.damage(Math.round((hard - MOVE.safeFall) * 6));
    this.vel.y = 0;
  }

  /** a level, empty strip ahead, long enough for the whole roll */
  private canRoll(): boolean {
    const v = Math.hypot(this.vel.x, this.vel.z);
    if (v < 3.2) return false;
    const f = this.feet, dx = this.vel.x / v, dz = this.vel.z / v, L = MOVE.rollTime * MOVE.rollSpeed + 0.7;
    for (const h of [0.45, 1.1]) { this.a.set(f.x, f.y + h, f.z); this.b.set(f.x + dx * L, f.y + h, f.z + dz * L); if (this.rays.cast(this.a, this.b)) return false; }
    for (let q = 0.5; q <= L; q += 0.55) {
      this.a.set(f.x + dx * q, f.y + 0.4, f.z + dz * q); this.b.set(this.a.x, f.y - 0.3, this.a.z);
      const hit = this.rays.cast(this.a, this.b);
      if (!hit || Math.abs(hit.point.y - f.y) > 0.16) return false;
    }
    this.rollYaw = Math.atan2(dx, dz);
    return true;
  }

  // ───────── over low things ─────────
  private down(x: number, z: number, from: number, to: number): number {
    this.a.set(x, from, z); this.b.set(x, to, z);
    const hit = this.rays.cast(this.a, this.b);
    return hit && hit.normal.y > 0.85 ? hit.point.y : NaN;
  }
  /** measures what stands in the way of a running jump and picks the way over it; false = an ordinary jump */
  private tryVault(dx: number, dz: number): boolean {
    const f = this.feet, v = Math.hypot(this.vel.x, this.vel.z);
    if (v < VAULT.minSpeed || (this.vel.x * dx + this.vel.z * dz) / v < 0.8 || this.waterDepth > 0.3) return false;
    const reach = 0.45 + v * 0.22;
    this.a.set(f.x, f.y + 0.34, f.z); this.b.set(f.x + dx * reach, f.y + 0.34, f.z + dz * reach);
    const face = this.rays.cast(this.a, this.b);
    if (!face || Math.abs(face.normal.y) > 0.3 || -(face.normal.x * dx + face.normal.z * dz) < 0.8) return false;
    if ((face.body?.transformNode.metadata as BodyMeta | null)?.noGrab) return false;
    const ex = face.point.x, ez = face.point.z, top = this.down(ex + dx * 0.1, ez + dz * 0.1, f.y + 1.5, f.y + 0.36), height = top - f.y;
    if (!(height >= VAULT.low && height <= VAULT.high)) return false;
    let depth = 0.1;
    for (let q = 0.25; q <= 2.3; q += 0.15) {
      const y = this.down(ex + dx * q, ez + dz * q, top + 0.25, top - 0.2);
      if (!(Math.abs(y - top) < 0.12)) { // the far side, seen from behind
        this.a.set(ex + dx * q, top - 0.12, ez + dz * q); this.b.set(ex + dx * (q - 0.3), top - 0.12, ez + dz * (q - 0.3));
        const back = this.rays.cast(this.a, this.b);
        depth = back ? q - back.distance : q - 0.1;
        break;
      }
      depth = q;
    }
    if (depth > 2) depth = Infinity;
    const far = depth === Infinity ? 0 : depth + 0.75, bx = ex + dx * far, bz = ez + dz * far, floor = far ? this.down(bx, bz, top + 0.2, f.y - 2.6) : NaN;
    const wet = this.waters.some((w) => w.hazard && bx > w.minX && bx < w.maxX && bz > w.minZ && bz < w.maxZ && floor < w.y);
    let over = far > 0 && !Number.isNaN(floor) && !wet;
    if (over) for (const [h, o] of [[0.22, 0], [0.22, 0.26], [0.22, -0.26], [0.75, 0], [1.05, 0]]) {
      this.a.set(f.x + dz * o, top + h, f.z - dx * o); this.b.set(bx + dx * 0.32 + dz * o, top + h, bz + dz * 0.32 - dx * o);
      if (this.rays.cast(this.a, this.b)) { over = false; break; }
    }
    this.climbTo.set(bx, Number.isNaN(floor) ? 0 : floor + 0.03, bz);
    over &&= this.headroom(this.climbTo, MOVE.height);
    const inn = Math.min(0.62, depth / 2);
    this.climbTo.set(ex + dx * inn, top + 0.03, ez + dz * inn);
    let stand = this.headroom(this.climbTo, MOVE.height);
    this.a.set(f.x, top + 0.5, f.z); this.b.set(this.climbTo.x + dx * 0.3, top + 0.5, this.climbTo.z + dz * 0.3);
    stand &&= !this.rays.cast(this.a, this.b);
    const kind = chooseVault({ height, depth, speed: v, behind: Number.isNaN(floor) ? null : floor - f.y, over, stand });
    if (!kind) return false;
    const across = kind === 'side' || kind === 'kong', low = across && floor < f.y - 0.5, to = across ? new Vector3(bx, low ? top - 0.75 : floor + 0.03, bz) : this.climbTo.clone();
    const from = f.clone(), gap = Math.hypot(ex - f.x, ez - f.z), len = Math.hypot(to.x - f.x, to.z - f.z), crest = across ? Math.max(f.y + 0.16, top - (kind === 'side' ? 0.24 : 0.2)) : to.y;
    const v1 = across ? Math.max(4.2, Math.min(v, 6.4) * 0.94) : v * (kind === 'step' ? 0.8 : 0.5), v0 = v;
    const seconds = Math.max(across ? 0.42 : kind === 'step' ? 0.3 : 0.5, len / ((v0 + v1) / 2));
    this.handSide = this.pose.torch ? 1 : (-this.handSide as 1 | -1);
    this.vault = { kind, side: this.handSide, t: 0, seconds, edge: new Vector3(ex, top, ez), dx, dz, depth: Math.min(depth, 2), from, to, crest, at: across ? Math.max(0.3, Math.min(0.7, (gap + depth / 2) / len)) : 0.9, v0, v1, air: low };
    this.mode = 'vault'; this.timer = 0; this.planted = false; this.aiming = false;
    this.buffer = this.coyote = this.rollT = 0;
    this.hooks.sfx('jump', f, 0.45);
    return true;
  }
  private vaulting(dt: number): void {
    const m = this.vault!;
    m.t = Math.min(1, m.t + dt / m.seconds);
    this.ahead.copyFrom(this.feet);
    vaultPath(m, m.t, this.feet);
    this.vel.copyFrom(this.feet).subtractInPlace(this.ahead);
    if (dt > 0) this.vel.scaleInPlace(1 / dt);
    this.yaw = wrapAngle(this.yaw + wrapAngle(Math.atan2(m.dx, m.dz) - this.yaw) * Math.min(1, dt * 14));
    this.syncBody();
    if (!this.planted && (m.edge.x - this.feet.x) * m.dx + (m.edge.z - this.feet.z) * m.dz < 0.45) { this.planted = true; this.hooks.sfx(m.kind === 'step' ? 'climb' : 'grab', m.edge, 0.45); }
    if (m.t < 1) return;
    this.vault = null;
    this.mode = m.air ? 'air' : 'ground';
    this.jumped = m.air; this.regrab = 0.3;
    this.vel.set(m.dx * m.v1, m.air ? Math.max(-4, this.vel.y) : 0, m.dz * m.v1);
    if (!m.air) this.hooks.sfx('land', this.feet, 0.3);
  }

  // ───────── ledges ─────────
  /** ray down in front of the hands, ray forward for the wall. Fills `probe`. */
  private findLedge(x: number, y: number, z: number, fx: number, fz: number, lo: number, hi: number): boolean {
    for (const d of [0.46, 0.62]) {
      this.a.set(x + fx * d, y + hi, z + fz * d);
      this.b.set(x + fx * d, y + lo, z + fz * d);
      const top = this.rays.cast(this.a, this.b);
      if (!top || top.normal.y < 0.85 || (top.body?.transformNode.metadata as BodyMeta | null)?.noGrab) continue;
      const ty = top.point.y;
      this.a.set(x - fx * 0.15, ty - 0.08, z - fz * 0.15);
      this.b.set(x + fx * 0.95, ty - 0.08, z + fz * 0.95);
      const wall = this.rays.cast(this.a, this.b);
      if (!wall || Math.abs(wall.normal.y) > 0.35) continue;
      const nl = Math.hypot(wall.normal.x, wall.normal.z), nx = wall.normal.x / nl, nz = wall.normal.z / nl;
      if (nx * fx + nz * fz > -0.55) continue;
      const wx = wall.point.x, wz = wall.point.z;
      // fingers need room above the edge
      this.a.set(wx + nx * 0.12, ty + 0.12, wz + nz * 0.12);
      this.b.set(wx - nx * 0.14, ty + 0.12, wz - nz * 0.14);
      if (this.rays.cast(this.a, this.b)) continue;
      const p = this.probe;
      p.x = wx; p.y = ty; p.z = wz; p.nx = nx; p.nz = nz;
      return true;
    }
    return false;
  }
  private tryGrab(wx: number, wz: number, fromWater: boolean): boolean {
    if (this.regrab > 0 || this.laden || this.aiming) return false;
    const l = Math.hypot(wx, wz);
    let fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    if (l > 0.3) { fx = wx / l; fz = wz / l; }
    if (!this.findLedge(this.feet.x, this.feet.y, this.feet.z, fx, fz, fromWater ? 1.25 : 1, 2.2)) return false;
    // the body must fit under the edge
    const p = this.probe, hy = p.y - MOVE.hangDrop;
    this.a.set(this.feet.x, this.feet.y + 1, this.feet.z);
    this.b.set(p.x + p.nx * MOVE.hangGap, p.y - 1, p.z + p.nz * MOVE.hangGap);
    if (this.rays.cast(this.a, this.b)) return false;
    // low edge: hanging would sink the feet into the floor, so vault over it in one move
    const rel = p.y - this.feet.y;
    this.a.set(p.x + p.nx * MOVE.hangGap, p.y - 0.9, p.z + p.nz * MOVE.hangGap);
    this.b.set(this.a.x, hy + 0.05, this.a.z);
    const low = !fromWater && (rel < 1.5 || this.rays.cast(this.a, this.b) !== null);
    if (low && (l < 0.3 || rel < 1.5 && this.vel.y > 1)) return false;
    const old = { ...this.ledge };
    Object.assign(this.ledge, p);
    if (low) {
      if (!this.canClimb()) { this.ledge = old; return false; }
      this.setCrouch(false);
      this.startClimb(0.68);
      this.yaw = Math.atan2(-p.nx, -p.nz);
      this.vel.setAll(0);
      return true;
    }
    this.setCrouch(false);
    this.mode = 'hang';
    this.timer = 0;
    this.vel.setAll(0);
    this.yaw = Math.atan2(-p.nx, -p.nz);
    this.feet.set(p.x + p.nx * MOVE.hangGap, hy, p.z + p.nz * MOVE.hangGap);
    this.syncBody();
    this.hooks.sfx('grab', this.feet, 0.7);
    return true;
  }
  private canClimb(): boolean {
    const e = this.ledge;
    this.climbTo.set(e.x - e.nx * (MOVE.climbForward - MOVE.hangGap), e.y + 0.03, e.z - e.nz * (MOVE.climbForward - MOVE.hangGap));
    this.a.set(e.x + e.nx * 0.2, e.y + 0.6, e.z + e.nz * 0.2);
    this.b.set(e.x - e.nx * 0.52, e.y + 0.6, e.z - e.nz * 0.52);
    if (this.rays.cast(this.a, this.b)) return false;
    this.a.y = this.b.y = e.y + 1.45;
    if (this.rays.cast(this.a, this.b)) return false;
    // something to stand on (thin cornices only allow shimmying)
    this.a.set(this.climbTo.x, e.y + 0.3, this.climbTo.z);
    this.b.set(this.climbTo.x, e.y - 0.4, this.climbTo.z);
    return this.rays.cast(this.a, this.b) !== null && this.headroom(this.climbTo, MOVE.height);
  }
  private hang(dt: number, input: InputFrame, wx: number, wz: number): void {
    const e = this.ledge;
    if (input.crouch) { this.mode = 'air'; this.regrab = 0.35; this.vel.setAll(0); this.jumped = false; return; }
    if (this.buffer > 0 && this.timer > 0.18) {
      this.buffer = 0;
      if (this.canClimb()) {
        this.startClimb(MOVE.climbTime);
        return;
      }
      if (wx * e.nx + wz * e.nz > 0.4) { // leap away from the wall
        this.vel.set(e.nx * 5, MOVE.jump * 0.85, e.nz * 5);
        this.yaw = Math.atan2(e.nx, e.nz);
        this.mode = 'air';
        this.jumped = true;
        this.regrab = 0.3;
        this.hooks.sfx('jump', this.feet, 0.6);
        return;
      }
    }
    // tangent to the right of Nina while she faces the wall
    const rx = -e.nz, rz = e.nx, side = wx * rx + wz * rz;
    if (Math.abs(side) > 0.35 && this.timer > 0.2) {
      const d = Math.sign(side), step = d * MOVE.shimmy * dt, nx = this.feet.x + rx * step, nz = this.feet.z + rz * step;
      // look half a hand ahead, stay when the edge ends
      if (this.findLedge(nx + rx * d * 0.24, this.feet.y, nz + rz * d * 0.24, -e.nx, -e.nz, 1.8, 2.3)
        && Math.abs(this.probe.y - e.y) < 0.25 && this.findLedge(nx, this.feet.y, nz, -e.nx, -e.nz, 1.8, 2.3)) {
        this.a.set(this.feet.x, this.feet.y + 1, this.feet.z);
        this.b.set(nx + rx * d * 0.32, this.feet.y + 1, nz + rz * d * 0.32);
        if (!this.rays.cast(this.a, this.b)) {
          Object.assign(e, this.probe);
          this.side = d;
        }
      }
      this.feet.set(e.x + e.nx * MOVE.hangGap, e.y - MOVE.hangDrop, e.z + e.nz * MOVE.hangGap);
      this.yaw = Math.atan2(-e.nx, -e.nz);
      this.syncBody();
    }
  }
  // ───────── creepers ─────────
  private tryVine(wx: number, wz: number): boolean {
    if (this.regrab > 0 || this.laden || this.aiming) return false;
    const f = this.feet;
    for (const v of this.vines) {
      const dx = f.x - v.x, dz = f.z - v.z, d = dx * v.nx + dz * v.nz, t = dx * -v.nz + dz * v.nx;
      if (d < 0.05 || d > 0.95 || Math.abs(t) > v.half + 0.1 || f.y + 1.75 < v.y0 || f.y + 1.2 > v.y1) continue;
      // reached for with the stick or hit in flight
      if (wx * v.nx + wz * v.nz > -0.3 && this.vel.x * v.nx + this.vel.z * v.nz > -1) continue;
      this.setCrouch(false);
      this.vine = v;
      this.mode = 'vine';
      this.timer = this.hop = this.lift = 0;
      this.vel.setAll(0);
      this.placeOnVine(t, f.y);
      this.hooks.sfx('grab', f, 0.7);
      return true;
    }
    return false;
  }
  private placeOnVine(t: number, y: number): void {
    const v = this.vine!, w = Math.max(0, v.half - 0.3);
    t = Math.max(-w, Math.min(w, t));
    this.feet.set(v.x - v.nz * t + v.nx * MOVE.vineGap, Math.min(y, v.y1 - MOVE.hangDrop), v.z + v.nx * t + v.nz * MOVE.vineGap);
    this.yaw = Math.atan2(-v.nx, -v.nz);
    this.syncBody();
  }
  /** up = push toward the wall, whatever way the camera looks */
  private onVine(dt: number, input: InputFrame, wx: number, wz: number): void {
    const v = this.vine!, up = -(wx * v.nx + wz * v.nz), side = wx * -v.nz + wz * v.nx, rx = -v.nz, rz = v.nx;
    const let_go = (): void => { this.vine = null; this.mode = 'air'; this.regrab = 0.35; this.jumped = false; };
    if (input.crouch) { let_go(); return; }
    if (this.buffer > 0 && this.timer > 0.15) {
      this.buffer = 0;
      if (up > 0.5 && this.feet.y < v.y1 - MOVE.hangDrop - 0.3) { if (this.hop <= 0.5) { this.hop = 4.2; this.hooks.sfx('climb', this.feet, 0.5); } }
      else { // leap to whatever is behind or beside her
        let_go();
        this.vel.set(v.nx * 5.4 + rx * side * 2.4, MOVE.jump * 0.94, v.nz * 5.4 + rz * side * 2.4);
        this.yaw = Math.atan2(this.vel.x, this.vel.z);
        this.jumped = true;
        this.hooks.sfx('jump', this.feet, 0.7);
        return;
      }
    }
    this.hop = Math.max(0, this.hop - dt * 9);
    const wantY = Math.abs(up) > 0.25 ? (up > 0 ? MOVE.vineUp : -MOVE.vineDown) * Math.min(1, Math.abs(up)) : 0;
    this.lift = approach(this.lift, wantY, 14 * dt);
    const old = this.feet.y, dx = this.feet.x - v.x, dz = this.feet.z - v.z, t0 = dx * rx + dz * rz, s = Math.abs(side) > 0.3 ? Math.sign(side) * Math.min(1, Math.abs(side)) : 0;
    let y = old + (this.lift + this.hop) * dt;
    if (y < old) { // ground or the ragged end of the creepers
      this.a.set(this.feet.x, old + 0.4, this.feet.z); this.b.set(this.feet.x, y - 0.06, this.feet.z);
      if (this.rays.cast(this.a, this.b)) { let_go(); return; }
      y = Math.max(y, Math.min(old, v.y0 - 1.2));
    }
    this.placeOnVine(t0 + s * MOVE.vineSide * dt, y);
    this.side = Math.abs(((this.feet.x - v.x) * rx + (this.feet.z - v.z) * rz) - t0) > 1e-4 ? s : 0;
    this.vel.set(0, dt > 0 ? (this.feet.y - old) / dt : 0, 0);
    if (up < 0.25 || this.feet.y < v.y1 - MOVE.hangDrop - 0.02) return;
    // the top: over the edge, or hang from it when there is no room to stand
    if (!this.findLedge(this.feet.x, this.feet.y, this.feet.z, -v.nx, -v.nz, 1.7, 2.45)) return;
    Object.assign(this.ledge, this.probe);
    this.vine = null;
    this.vel.setAll(0);
    if (this.canClimb()) { this.startClimb(MOVE.climbTime); return; }
    this.mode = 'hang';
    this.timer = 0;
  }
  private startClimb(seconds: number): void {
    this.climbFrom.copyFrom(this.feet);
    this.climbLen = seconds;
    this.mode = 'climb';
    this.timer = 0;
    this.edge.set(this.ledge.x, this.ledge.y, this.ledge.z);
    this.hooks.sfx('climb', this.feet, 0.6);
  }
  private climb(): void {
    const t = Math.min(1, this.timer / this.climbLen), up = Math.min(1, t / 0.65), fw = Math.max(0, (t - 0.5) / 0.5);
    const su = up * up * (3 - 2 * up), sf = fw * fw * (3 - 2 * fw);
    this.feet.set(
      this.climbFrom.x + (this.climbTo.x - this.climbFrom.x) * sf,
      this.climbFrom.y + (this.climbTo.y - this.climbFrom.y) * su,
      this.climbFrom.z + (this.climbTo.z - this.climbFrom.z) * sf,
    );
    this.syncBody();
    if (t >= 1) { this.mode = 'ground'; this.vel.setAll(0); this.jumped = false; this.surface = 'stone'; }
  }

  // ───────── pushing blocks ─────────
  private push(dt: number, input: InputFrame, wx: number, wz: number): void {
    const b = this.pushed!, ax = this.pushAxis;
    if (input.crouch || input.jump || input.interact && this.timer > 0.3) { this.buffer = 0; this.endPush(); return; }
    let s = wx * ax.x + wz * ax.z;
    s = Math.abs(s) < 0.3 ? 0 : Math.sign(s);
    if (s < 0) { // room behind for walking backwards
      this.a.set(this.feet.x, this.feet.y + 0.6, this.feet.z);
      this.b.set(this.feet.x - ax.x * 0.55, this.feet.y + 0.6, this.feet.z - ax.z * 0.55);
      if (this.rays.cast(this.a, this.b)) s = 0;
    }
    const v = b.body.getLinearVelocity();
    b.body.setLinearVelocity(this.a.set(ax.x * s * MOVE.push, Math.min(0, v.y), ax.z * s * MOVE.push));
    const real = v.x * ax.x + v.z * ax.z;
    b.onMove?.(Math.abs(real));
    this.side = Math.abs(real) > 0.15 ? s : 0;
    this.vel.set(ax.x * real, 0, ax.z * real);
    const gap = b.half + 0.45;
    this.feet.set(b.position.x - ax.x * gap, this.feet.y, b.position.z - ax.z * gap);
    this.syncBody();
    void dt;
  }

  // ───────── animation input ─────────
  private fillPose(): void {
    const p = this.pose, speed = Math.hypot(this.vel.x - this.platform.x * +(this.mode === 'ground'), this.vel.z - this.platform.z * +(this.mode === 'ground'));
    p.speed = speed;
    p.vy = this.mode === 'air' && this.fallV + this.vel.y > 2 ? -this.fallV : this.vel.y;
    p.side = this.side;
    p.aiming = this.aiming;
    p.ledge = this.mode === 'climb' ? this.edge : null;
    p.t = 0;
    p.wind = this.windT > 0;
    p.hold = this.laden ? this.load!.radius : 0;
    p.stair = this.mode === 'ground' ? this.stair : null;
    p.slope = this.mode === 'ground' && this.stuck && !this.stair && speed > 0.5 ? -(this.floorN.x * this.vel.x + this.floorN.z * this.vel.z) / (this.floorN.y * speed) : 0;
    p.vault = this.vault;
    p.roll = this.rollT > 0 ? 1 - this.rollT / MOVE.rollTime : -1;
    if (this.mode !== 'air') p.reach = null;
    let s: NinaState;
    switch (this.mode) {
      case 'hang': s = this.side !== 0 ? 'shimmy' : 'hang'; break;
      case 'vine': s = 'vine'; break;
      case 'climb': s = 'climb'; p.t = Math.min(1, this.timer / this.climbLen); break;
      // the torch stays in the left hand when the right one carries
      case 'vault': s = this.vault?.kind === 'side' || this.vault?.kind === 'step' ? 'jump' : 'climb'; p.t = this.vault?.t ?? 1; break;
      case 'swim': s = 'swim'; break;
      case 'interact': s = 'interact'; p.t = Math.min(1, this.timer / this.interactLen); break;
      case 'push': s = 'push'; break;
      case 'dead': s = 'hurt'; p.t = Math.min(1, this.timer / 0.8); break;
      case 'air': s = this.vel.y > 0.5 ? 'jump' : 'fall'; break;
      default:
        if (this.crouching) s = 'crouch';
        else if (this.rollT > 0) s = 'land';
        else if (this.hurtT > 0) { s = 'hurt'; p.t = 1 - this.hurtT / 0.45; }
        else if (this.landT > 0 && speed < 1.5) { s = 'land'; p.t = 1 - this.landT / 0.38; }
        else if (this.waterDepth > 0.3) s = 'wade';
        else s = speed > 0.25 ? 'move' : 'idle';
    }
    p.state = s;
  }
  static yawToQuaternion(yaw: number, out: Quaternion): Quaternion { return Quaternion.RotationAxisToRef(UP, yaw, out); }
}
