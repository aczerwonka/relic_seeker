import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsShapeBox, PhysicsShapeCylinder, PhysicsShapeMesh, type PhysicsShape } from '@babylonjs/core/Physics/v2/physicsShape';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { Fire, MatName, WaterOptions, WaterSurface, ZoneId } from '../core/contracts';
import { mergeByMaterial } from '../assets/Geometry';
import type { PropPart } from '../assets/PropsBuilder';
import type { TerrainSpec } from '../assets/props/wild';
import { FENCE } from '../gameplay/Rays';
import type { BodyMeta } from '../gameplay/CharacterController';
import { createFire } from '../shaders/FireShader';
import { createWater } from '../shaders/WaterShader';
import { CollapseTimer } from '../gameplay/PuzzleSystem';
import type { Build } from './Stages';
import type { Game, Interactable, World } from './World';
import { Den, type DenSpec } from '../gameplay/Beasts';

const FIRE_GOLD = new Color3(1, 0.72, 0.3);

export interface SlabOpts { mat: MatName; bevel?: number; moss?: number; wear?: number; meta?: BodyMeta; look?: 'block' | 'rock' | 'none'; shadow?: boolean }

/** Zone construction helpers: a visual and its collider are always made together, from the walkable top. */
export class LevelKit {
  readonly root: TransformNode;
  readonly world: World;
  private statics: Mesh[] = [];
  private noShadow = new Set<Mesh>();
  private seed: number;

  constructor(readonly g: Game, readonly zone: ZoneId, within?: LevelKit) {
    this.root = new TransformNode('zone' + zone, g.ctx.scene);
    this.world = g.world;
    if (within) this.root.parent = within.root; else this.world.roots.set(zone, this.root);
    this.seed = zone * 1000 + (within ? 500 : 0);
  }
  /** closed-off part of the zone whose visuals are only drawn while `shown`; needs its own finalize() */
  cell(shown: (p: Vector3) => boolean): LevelKit {
    const c = new LevelKit(this.g, this.zone, this);
    this.world.onUpdate(this.zone, () => { const on = shown(this.g.player.feet); if (on !== c.root.isEnabled(false)) c.root.setEnabled(on); });
    return c;
  }
  nextSeed(): number { return this.seed++; }
  /** the entry leaves the list together with the stage */
  private enlist<T>(list: T[], t: T): void { list.push(t); this.world.own(this.zone, () => { const i = list.indexOf(t); if (i >= 0) list.splice(i, 1); }); }

  // ───────── colliders ─────────
  private body(shape: PhysicsShape, at: Vector3, rot: Quaternion, motion: PhysicsMotionType, meta: BodyMeta): PhysicsBody {
    const n = new TransformNode('col', this.g.ctx.scene);
    n.position.copyFrom(at);
    n.rotationQuaternion = rot;
    n.metadata = meta;
    n.computeWorldMatrix(true);
    const b = new PhysicsBody(n, motion, false, this.g.ctx.scene);
    shape.filterMembershipMask = 1;
    shape.filterCollideMask = 0xffff;
    shape.material = { friction: 0.6, restitution: 0 };
    b.shape = shape;
    // a door that shuts and opens makes a new body each time: the old one must not leave its node and shape behind
    const end = b.dispose.bind(b);
    b.dispose = () => { if (b.isDisposed) return; end(); n.dispose(); shape.dispose(); };
    this.world.own(this.zone, () => b.dispose());
    return b;
  }
  /** centre based box */
  box(x: number, y: number, z: number, w: number, h: number, d: number, meta: BodyMeta = {}, rotY = 0, rotX = 0, rotZ = 0): PhysicsBody {
    const s = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(w, h, d), this.g.ctx.scene);
    const b = this.body(s, new Vector3(x, y, z), Quaternion.RotationYawPitchRoll(rotY, rotX, rotZ), PhysicsMotionType.STATIC, meta);
    b.disableSync = true;
    return b;
  }
  cyl(x: number, bottom: number, z: number, radius: number, height: number, meta: BodyMeta = {}): PhysicsBody {
    const s = new PhysicsShapeCylinder(Vector3.Zero(), new Vector3(0, height, 0), radius, this.g.ctx.scene);
    const b = this.body(s, new Vector3(x, bottom, z), Quaternion.Identity(), PhysicsMotionType.STATIC, meta);
    b.disableSync = true;
    return b;
  }
  /** kinematic or dynamic body carrying visuals: returns its node */
  moving(shape: 'box' | 'cyl', at: Vector3, size: Vector3, motion: PhysicsMotionType, meta: BodyMeta = {}): PhysicsBody {
    const sc = this.g.ctx.scene;
    const s = shape === 'box' ? new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), size, sc)
      : new PhysicsShapeCylinder(new Vector3(0, -size.y / 2, 0), new Vector3(0, size.y / 2, 0), size.x / 2, sc);
    const b = this.body(s, at, Quaternion.Identity(), motion, meta);
    b.transformNode.parent = null;
    return b;
  }
  wall(x: number, y: number, z: number, w: number, h: number, d: number): void { this.box(x, y, z, w, h, d, { noGrab: true }); }

  /** unseen barrier from `y0` to the sky over a wall or grating nobody may get past; the camera looks through it */
  fence(x: number, y0: number, z: number, w: number, d: number): void { this.box(x, (y0 + 60) / 2, z, w, 60 - y0, d, { noGrab: true }).shape!.filterMembershipMask = FENCE; }

  // ───────── visuals ─────────
  /** adds a decoration at a place; static ones are merged by material */
  put<T extends PropPart | Mesh>(p: T, x: number, y: number, z: number, rotY = 0, o: { live?: boolean; shadow?: boolean; /** scenery nobody comes near: cheap materials */ far?: boolean } = {}): T {
    const node: TransformNode = 'root' in p ? p.root : (p as Mesh), meshes = 'root' in p ? p.meshes : [p as Mesh];
    node.position.set(x, y, z);
    node.rotation.y = rotY;
    node.parent = this.root;
    for (const m of meshes) {
      m.receiveShadows = true;
      m.isPickable = false;
      if (o.far && m.material) m.material = this.g.mats.far(m.material.name as MatName);
      if (o.shadow === false) this.noShadow.add(m);
      if (o.live) { if (o.shadow !== false) this.g.env.addShadowCaster(m); } else this.statics.push(m);
    }
    return p;
  }
  /** block described by its walkable top */
  slab(x: number, top: number, z: number, w: number, h: number, d: number, o: SlabOpts): PhysicsBody {
    const seed = this.nextSeed();
    if (o.look === 'rock') this.put(this.g.props.rock({ w, h, d, mat: o.mat, seed, flatTop: true }), x, top - h / 2, z);
    else if (o.look !== 'none') this.put(this.g.props.block(w, h, d, { mat: o.mat, seed, bevel: o.bevel, moss: o.moss, wear: o.wear ?? (Math.min(w, d) > 5 ? 0.1 : undefined) }), x, top - h / 2, z, 0, { shadow: o.shadow });
    return this.box(x, top - h / 2, z, w, h, d, { surface: 'stone', ...o.meta });
  }
  column(x: number, y: number, z: number, height: number, radius: number, mat: MatName, broken = false): void {
    this.put(this.g.props.column({ height, radius, mat, broken, seed: this.nextSeed() }), x, y, z);
    this.cyl(x, y, z, radius, height, broken ? {} : { noGrab: true });
  }
  /** steps for the eye and the feet, a smooth ramp for the body; climbs along +dir from y0 to y1 */
  stairs(x: number, y0: number, z: number, width: number, run: number, y1: number, dir: 0 | 1 | 2 | 3, mat: MatName): void {
    const n = Math.max(2, Math.round(Math.abs(y1 - y0) / 0.28)), a = (dir * Math.PI) / 2, sx = Math.sin(a), sz = Math.cos(a), rise = (y1 - y0) / n, tread = run / n;
    for (let i = 0; i < n; i++) {
      const top = y0 + rise * (rise > 0 ? i + 1 : i), d = tread * (i + 0.5), h = 0.9;
      this.put(this.g.props.block(dir % 2 ? tread + 0.06 : width, h, dir % 2 ? width : tread + 0.06, { mat, seed: this.nextSeed(), bevel: 0.025 }), x + sx * d, top - h / 2, z + sz * d);
    }
    const len = Math.hypot(run, y1 - y0), pitch = Math.atan2(y1 - y0, run), t = 0.6;
    const cy = (y0 + y1) / 2 - (t / 2) * Math.cos(pitch), off = run / 2 + (t / 2) * Math.sin(pitch);
    this.box(x + sx * off, cy, z + sz * off, width, t, len, { noGrab: true, surface: 'stone', steps: { x, z, sx, sz, y0, rise, tread, n, half: width / 2 } }, a, -pitch);
  }
  arch(x: number, y: number, z: number, span: number, height: number, depth: number, thickness: number, mat: MatName, rotY = 0): void {
    this.put(this.g.props.arch({ span, height, depth, thickness, mat, seed: this.nextSeed() }), x, y, z, rotY);
    const c = Math.cos(rotY), s = Math.sin(rotY), o = (span + thickness) / 2;
    for (const k of [-1, 1]) this.box(x + c * o * k, y + height / 2, z - s * o * k, thickness, height, depth, { noGrab: true }, rotY);
    this.box(x, y + height + thickness / 2, z, span + thickness * 2, thickness, depth, { noGrab: true }, rotY);
  }

  /** loose slab: trembles under the feet, falls, comes back; `under` is a visual that goes down with it */
  collapse(x: number, top: number, z: number, size = 2.7, under?: PropPart): void {
    const g = this.g, t = new CollapseTimer(), vis = g.props.collapseTile({ size }), home = new Vector3(x, top - 0.2, z);
    this.put(vis, x, top, z, 0, { live: true });
    if (under) { this.put(under, 0, 0, 0, 0, { live: true }); under.root.parent = vis.root; under.root.position.set(0, -0.38, 0); }
    const body = this.moving('box', home, new Vector3(size, 0.4, size), PhysicsMotionType.ANIMATED, {
      surface: 'stone',
      onStand: () => { if (t.step()) { g.audio.play('tileShake', home); g.fx.dust(new Vector3(x, top - 0.4, z), 0.8); } },
    });
    body.disablePreStep = false;
    const n = body.transformNode.position;
    let vy = 0;
    this.world.onUpdate(this.zone, (dt) => {
      const e = t.update(dt);
      if (e === 'fall') { g.audio.play('tileFall', home); g.fx.dust(home, 2); vy = 0; }
      if (e === 'reset') n.copyFrom(home);
      if (t.state === 'fallen') { vy += 16 * dt; n.y = Math.max(-60, n.y - vy * dt); }
      const j = t.state === 'shaking' ? 0.02 + t.t * 0.025 : 0;
      vis.root.position.set(n.x + Math.sin(t.t * 71) * j, n.y + 0.2, n.z + Math.cos(t.t * 83) * j);
      vis.root.rotation.z = t.state === 'fallen' ? Math.min(1.4, (t.t - CollapseTimer.DELAY) * 0.8) : Math.sin(t.t * 60) * j * 0.3;
    });
  }
  /** creepers one can climb: x, z on the wall face, (nx, nz) = the way the wall looks, y0..y1 = reach of the hands */
  vines(x: number, z: number, nx: number, nz: number, half: number, y0: number, y1: number): void {
    this.put(this.g.props.climbVines({ width: half * 2, length: y1 - y0 + 0.5, seed: this.nextSeed() }), x, y1, z, Math.atan2(-nx, -nz), { shadow: false });
    this.enlist(this.world.vines, { x, z, nx, nz, half, y0, y1 });
  }

  // ───────── nature ─────────
  /** height field you can walk on; lies over the flat floor and disappears under it where lower than `cut` */
  terrain(o: TerrainSpec & { mat: MatName; shadow?: boolean }): void {
    const m = this.g.props.terrain(o) as Mesh | undefined, sc = this.g.ctx.scene;
    if (!m) return; // everything lies under the floor
    m.computeWorldMatrix(true);
    const s = new PhysicsShapeMesh(m, sc), b = this.body(s, Vector3.Zero(), Quaternion.Identity(), PhysicsMotionType.STATIC, { surface: 'dirt', noGrab: true });
    b.disableSync = true;
    this.put(m, 0, 0, 0, 0, { shadow: o.shadow });
  }
  /** rock whose collider is the very mesh one sees; origin at the centre */
  boulder(x: number, y: number, z: number, w: number, h: number, d: number, rotY = 0): void {
    const m = this.g.props.rock({ w, h, d, mat: 'cliff', seed: this.nextSeed() }), sc = this.g.ctx.scene;
    const b = this.body(new PhysicsShapeMesh(m, sc), new Vector3(x, y, z), Quaternion.RotationYawPitchRoll(rotY, 0, 0), PhysicsMotionType.STATIC, { surface: 'stone', noGrab: true });
    b.disableSync = true;
    this.put(m, x, y, z, rotY);
  }
  tree(x: number, y: number, z: number, height: number, o: { spread?: number; lean?: number; solid?: boolean } = {}): void {
    this.put(this.g.props.tree({ height, seed: this.nextSeed(), ...o }), x, y, z);
    if (o.solid !== false) this.cyl(x, y - 1, z, height * 0.04 + 0.14, 5, { noGrab: true });
  }
  palm(x: number, y: number, z: number, height: number, solid = true): void {
    this.put(this.g.props.palm({ height, seed: this.nextSeed() }), x, y, z);
    if (solid) this.cyl(x, y - 1, z, 0.24, 4, { noGrab: true });
  }
  bushes(list: readonly (readonly [number, number, number, number])[]): void {
    for (const [x, y, z, size] of list) this.put(this.g.props.bush({ size, seed: this.nextSeed() }), x, y, z, x * 3.1, { shadow: size > 1.2 });
  }

  // ───────── living things ─────────
  water(o: WaterOptions, bottom: number, hazard = false): WaterSurface & { /** moves the surface, for looks and for swimming; bed = depth used for the tint */ setLevel(y: number, bed: number): void } {
    const s = createWater(this.g.ctx, o);
    s.mesh.parent = this.root;
    this.enlist(this.world.surfaces, s);
    this.world.onUpdate(this.zone, (dt) => s.update(dt));
    this.world.onQuality((q) => s.setQuality(q));
    const v = { minX: o.center.x - o.width / 2, maxX: o.center.x + o.width / 2, minZ: o.center.z - o.depth / 2, maxZ: o.center.z + o.depth / 2, y: o.center.y, bottom, hazard };
    this.enlist(this.world.waters, v);
    return { mesh: s.mesh, ripple: s.ripple, update: s.update, setQuality: s.setQuality, setLevel: (y, bed) => { v.y = y; s.setLevel(y, bed); } };
  }
  fire(x: number, y: number, z: number, size: number, lit = true, smoke = true): Fire {
    const f = createFire(this.g.ctx, this.g.pool, { position: new Vector3(x, y, z), size, lit, smoke });
    this.world.own(this.zone, () => f.dispose());
    this.world.onUpdate(this.zone, (dt) => f.update(dt));
    this.world.onActive(this.zone, (on) => f.setActive(on));
    this.world.onQuality((q) => f.setQuality(q));
    const at = new Vector3(x, y, z);
    let loop: { stop(): void } | null = null;
    this.world.onUpdate(this.zone, () => {
      const near = f.lit && Vector3.DistanceSquared(at, this.g.player.feet) < 400;
      if (near && !loop) loop = this.g.audio.loop('fire', at, Math.min(1, 0.4 + size), 2.5);
      else if (!near && loop) { loop.stop(); loop = null; }
    });
    return f;
  }
  brazier(x: number, y: number, z: number, size: number, lit: boolean): Fire {
    const b = this.g.props.brazier({ size });
    this.put(b, x, y, z);
    this.cyl(x, y, z, size * 0.8, b.fireY, { noGrab: true });
    return this.fire(x, y + b.fireY, z, size, lit);
  }
  fireBowl(x: number, y: number, z: number, size: number): Fire {
    const b = this.g.props.greatBowl({ size });
    this.put(b, x, y, z);
    this.cyl(x, y, z, size * 0.9, b.fireY, { noGrab: true });
    return this.fire(x, y + b.fireY, z, size, true);
  }
  use(i: Omit<Interactable, 'zone'>): void { this.world.interactables.push({ ...i, zone: this.zone }); }
  checkpoint(id: string, x: number, y: number, z: number, yaw = 0, radius = 3.2, lamp: [number, number] | null = [1.9, 0]): void {
    let setLit = (_b: boolean): void => undefined;
    if (lamp) {
      const p = this.g.props.checkpoint();
      this.put(p, x + lamp[0], y, z + lamp[1], 0, { live: true });
      this.box(x + lamp[0], y + 0.6, z + lamp[1], 0.4, 1.2, 0.4, { noGrab: true });
      setLit = (b) => p.setLit(b);
    }
    this.world.checkpoints.push({ id, zone: this.zone, at: new Vector3(x, y, z), yaw, radius, lit: false, setLit });
  }
  secret(index: number, x: number, y: number, z: number, pedestal = true): void {
    const a = this.g.props.artifact(index), h = pedestal ? 0.8 : 0.15;
    if (pedestal) { this.put(this.g.props.pedestal({ height: h, radius: 0.32 }), x, y, z); this.cyl(x, y, z, 0.32, h, { noGrab: true }); }
    this.put(a, x, y + h + 0.3, z, 0, { live: true });
    const at = new Vector3(x, y + h + 0.3, z), light = this.g.pool.add({ position: at, color: FIRE_GOLD, intensity: 9, range: 5, flicker: 0, enabled: true });
    const w = this.world;
    w.onUpdate(this.zone, (dt) => {
      const taken = w.secrets[index];
      if (a.root.isEnabled() === taken) a.root.setEnabled(!taken);
      light.enabled = !taken;
      if (!taken) a.update(dt);
    });
    this.use({
      at, radius: 1.8, label: 'Podnieś artefakt', key: 'interact', reach: 0.8, enabled: () => !w.secrets[index],
      act: () => {
        w.secrets[index] = true;
        this.g.fx.pickup(at);
        this.g.audio.play('secret');
        this.g.bus.emit('secret', { index, total: w.secrets.filter(Boolean).length });
        this.g.saveNow();
      },
    });
  }

  /** a pack of wild animals on a flat piece of ground */
  den(o: Omit<DenSpec, 'zone'>): Den {
    const d = new Den(this.g, { ...o, zone: this.zone }), g = this.g;
    if (!g.ctx.headless) for (const b of d.beasts) {
      const m = (b.model = g.props.beasts.create(o.kind, (o.kind === 'bear' ? 1.12 : 0.96) + 0.08 * (((b.index * 37 + 11) % 10) / 10)));
      this.world.own(this.zone, () => m.dispose());
      m.root.parent = this.root; for (const s of m.solid) g.env.addShadowCaster(s); m.setQuality(g.ctx.quality); this.world.onQuality((q) => m.setQuality(q)); b.reset();
      const paw = new Vector3(), heavy = o.kind === 'bear';
      m.rig.onStep = (leg) => {
        if (o.kind === 'sentinel' || o.kind === 'mummy') { b.footfall(m.foot(leg, paw)); return; }
        if (b.speed < (heavy ? 2 : 5)) return; g.fx.dust(m.foot(leg, paw), heavy ? 0.4 : 0.16); if (heavy) g.audio.play('land', paw, 0.16);
      };
    }
    return d;
  }
  /** first aid: picked up by walking over it, only when it helps */
  medkit(key: string, x: number, y: number, z: number): void {
    const g = this.g, at = new Vector3(x, y, z), mesh = g.props.medkit(); let taken = false, t = x;
    this.put(mesh, x, y, z, x * 1.7, { live: true });
    const light = g.pool.add({ position: new Vector3(x, y + 0.7, z), color: new Color3(0.55, 1, 0.6), intensity: 3, range: 3.5, flicker: 0, enabled: true });
    const show = (): void => { mesh.setEnabled(!taken); light.enabled = !taken; };
    this.world.persist(key, { save: () => ({ taken }), load: (d) => { taken = !!(d as { taken?: boolean }).taken; } }, show);
    this.world.onUpdate(this.zone, (dt) => {
      if (taken) return;
      t += dt; light.intensity = 2.4 + Math.sin(t * 2.6);
      const f = g.player.feet;
      if (g.hp >= 95 || !g.playing() || Math.hypot(f.x - x, f.z - z) > 1 || Math.abs(f.y - y) > 1.2) return;
      taken = true; show(); g.heal(60); g.audio.play('heal', at); g.fx.pickup(at.add(new Vector3(0, 0.3, 0))); g.bus.emit('toast', { text: 'Apteczka: zdrowie wraca', seconds: 2 }); g.saveNow();
    });
  }

  /** merges static visuals in ~30 m chunks so frustum culling still works */
  *finalize(): Build {
    const chunks = new Map<string, Mesh[]>(), flat: Mesh[] = [];
    for (const m of this.statics) {
      if (this.noShadow.has(m)) { flat.push(m); continue; }
      m.computeWorldMatrix(true);
      const c = m.getBoundingInfo().boundingBox.centerWorld, k = `${Math.floor(c.x / 40)}_${Math.floor(c.z / 32)}`;
      const l = chunks.get(k);
      if (l) l.push(m); else chunks.set(k, [m]);
    }
    const finish = (list: Mesh[], shadow: boolean) => {
      for (const m of list) {
        m.receiveShadows = !m.material?.name.endsWith('Far');
        m.isPickable = false;
        m.setParent(this.root);
        m.freezeWorldMatrix();
        if (shadow && !m.hasThinInstances) this.g.env.addShadowCaster(m);
      }
    };
    for (const [k, l] of chunks) { finish(mergeByMaterial(l, `z${this.zone}_${k}`, this.g.ctx.lite, !!this.g.ctx.plain), true); yield 0.96; }
    if (flat.length) finish(mergeByMaterial(flat, `z${this.zone}_flat`, this.g.ctx.lite, !!this.g.ctx.plain), false);
    this.statics.length = 0;
  }
}


