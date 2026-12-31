import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { InputFrame } from '../core/InputManager';
import type { Nina } from '../core/contracts';
import type { Game, Interactable, Target } from '../world/World';
import type { Load } from './CharacterController';
import type { CameraController } from './CameraController';
import { type Beast, PISTOL_RANGE } from './Beasts';
import { Rays } from './Rays';

const RANGE = 40, FIRE_RATE = 0.22, CONE = 0.3;

/** Pistols (hitscan, auto-aim cone) and the context action. */
export class CombatAndInteract {
  current: Interactable | null = null;
  lock: Target | null = null;
  torch = false;
  shots = 0;
  readonly aimPoint = new Vector3();
  private rays: Rays;
  private cool = 0;
  private want = 0;
  private pending: { i: Pick<Interactable, 'enabled' | 'act'>; t: number } | null = null;
  private wasAiming = false;
  private relight = false;
  private a = new Vector3();

  constructor(scene: Scene, private g: Game, private cam: CameraController, private nina: Nina | null, private rumble: (ms: number, s: number) => void) { this.rays = new Rays(scene); }

  reset(): void { this.want = 0; this.pending = null; this.current = null; this.lock = null; this.relight = false; }
  setTorch(on: boolean): void {
    if (on === this.torch) return;
    this.torch = on;
    this.g.audio.play(on ? 'torchOn' : 'torchOff', this.g.player.feet);
  }

  update(dt: number, input: InputFrame): void {
    const p = this.g.player;
    this.cool = Math.max(0, this.cool - dt);
    if (p.laden) { // no hand free for it, she lights it again afterwards
      if (this.torch) { this.setTorch(false); this.relight = true; }
      if (input.torch || input.jump || input.crouch || input.shoot) this.g.bus.emit('toast', { text: 'Masz zajęte ręce. Najpierw odłóż koło', seconds: 2 });
    } else if (this.relight) { this.relight = false; if (p.mode !== 'swim') this.setTorch(true); }
    if (input.torch && !p.laden && p.mode !== 'swim' && p.mode !== 'dead') this.setTorch(!this.torch);
    if (this.torch && p.mode === 'swim') this.setTorch(false); // water puts it out
    if (this.pending) {
      const n = this.pending;
      n.t -= dt;
      if (n.t <= 0) { this.pending = null; if (n.i.enabled()) n.i.act(); }
    }
    this.findInteractable();
    // remembered briefly: a press during the last frames of a landing still counts
    this.want = input.interact ? 0.2 : Math.max(0, this.want - dt);
    if (this.want > 0 && this.current && !this.pending) { this.want = 0; this.use(this.current); }
    // the pad has one button for both: with nothing to use here it puts the load down
    if (p.load && p.canAct && !this.pending && (input.drop || (input.interact && input.pad && !this.current))) { this.want = 0; this.putDown(p.load); }
    this.aimAndShoot(input, dt);
  }
  private putDown(l: Load): void {
    const p = this.g.player;
    this.a.set(p.feet.x + Math.sin(p.yaw), p.feet.y, p.feet.z + Math.cos(p.yaw));
    p.interact(this.a, 0.7);
    this.pending = { i: { enabled: () => p.load === l, act: l.drop }, t: 0.4 };
  }

  private findInteractable(): void {
    const p = this.g.player, w = this.g.world;
    this.current = null;
    if (!p.canAct || p.aiming) return;
    let best = Infinity;
    for (const i of w.interactables) {
      if (i.zone !== w.zone && !w.near(i.zone) || !i.enabled()) continue;
      const dx = i.at.x - p.feet.x, dz = i.at.z - p.feet.z, d = Math.hypot(dx, dz), dy = i.at.y - p.feet.y;
      if (d > i.radius || dy < -0.6 || dy > 2.6) continue;
      const facing = (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / Math.max(0.01, d);
      if (facing < -0.1 && d > 0.8) continue;
      const s = d - facing * 0.6;
      if (s < best) { best = s; this.current = i; }
    }
  }
  private use(i: Interactable): void {
    const p = this.g.player;
    if (i.push) { if (p.startPush(i.push)) this.g.audio.play('grab', p.feet, 0.5); return; }
    if (i.reach) { p.interact(i.at, i.reach); this.pending = { i, t: i.reach * 0.6 }; } else i.act();
  }

  private aimAndShoot(input: InputFrame, dt: number): void {
    const p = this.g.player;
    if (p.aiming !== this.wasAiming) { this.g.audio.play(p.aiming ? 'draw' : 'holster', p.feet, 0.6); this.wasAiming = p.aiming; }
    if (!p.aiming) { this.lock = null; p.pose.aimAt = null; return; }
    const cam = this.cam.camera.position, f = this.cam.forward;
    // auto-aim: closest target to the view axis, only when nothing blocks it
    this.lock = null;
    let best = Infinity;
    for (const t of this.g.world.targets) {
      if (!t.alive || !this.g.world.near(t.zone)) continue;
      t.at.subtractToRef(cam, this.a);
      const d = this.a.length();
      // an animal has to come close, from afar the bullets fall short
      if (d > RANGE || (t.beast && Math.hypot(t.at.x - p.feet.x, t.at.y - p.feet.y - 1, t.at.z - p.feet.z) > PISTOL_RANGE)) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(this.a, f) / d))) - t.radius / d;
      if (ang > (t.beast ? 0.55 : CONE)) continue;
      const s = t.beast ? ang * 0.6 : ang; // something that bites comes first
      if (s < best && this.clear(cam, t)) { best = s; this.lock = t; }
    }
    if (this.lock?.beast) { // the camera helps to keep a running animal in view, a push of the stick or mouse still wins
      const c = this.cam, dx = this.lock.at.x - cam.x, dz = this.lock.at.z - cam.z, e = Math.atan2(Math.sin(Math.atan2(dx, dz) - c.yaw), Math.cos(Math.atan2(dx, dz) - c.yaw));
      c.yaw += e * Math.min(1, dt * 3.2);
    }
    if (this.lock) this.aimPoint.copyFrom(this.lock.at);
    else {
      this.a.copyFrom(cam).addInPlace(f.scale(RANGE));
      const hit = this.rays.cast(cam.add(f.scale(2.2)), this.a);
      this.aimPoint.copyFrom(hit ? hit.point : this.a);
    }
    const yaw = this.cam.yaw, d = Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw));
    p.yaw += d * Math.min(1, dt * 14);
    p.pose.aimAt = this.aimPoint;
    if (input.shoot && this.cool === 0) this.fire();
  }
  private clear(from: Vector3, t: Target): boolean {
    const hit = this.rays.cast(from, t.at);
    return !hit || Vector3.Distance(hit.point, t.at) < t.radius + 0.6;
  }
  /** an animal in the line of fire, but out of range */
  private beyond(from: Vector3, dir: Vector3): Beast | null {
    let best: Beast | null = null, near = 45;
    for (const d of this.g.world.dens) if (this.g.world.near(d.o.zone)) for (const b of d.beasts) {
      if (!b.alive) continue;
      b.at.subtractToRef(from, this.a); const l = this.a.length(); if (l < PISTOL_RANGE - 1 || l > near || Vector3.Dot(this.a, dir) / l < Math.cos(0.05 + b.radius / l) || !this.clear(from, b)) continue;
      near = l; best = b;
    }
    return best;
  }
  private fire(): void {
    const p = this.g.player;
    this.cool = FIRE_RATE;
    this.shots++;
    const from = this.nina ? this.nina.shoot() : p.feet.add(new Vector3(0, 1.4, 0));
    const dir = this.aimPoint.subtract(from).normalize();
    this.g.fx.muzzle(from, dir);
    this.g.audio.play('shot', from);
    this.cam.kick(0.35);
    this.rumble(90, 0.45);
    this.g.bus.emit('shot', { from });
    if (this.lock) { this.lock.hit(); return; }
    const far = this.beyond(from, dir);
    if (far) { this.a.copyFrom(from).addInPlace(dir.scale(PISTOL_RANGE)); this.g.fx.dust(this.a, 0.15); far.den.missed(far); return; }
    const hit = this.rays.cast(from, from.add(dir.scale(RANGE)));
    if (hit) { this.g.fx.impact(hit.point.clone(), hit.normal.clone()); this.g.audio.play('dryRicochet', hit.point.clone(), 0.5); }
  }
}
