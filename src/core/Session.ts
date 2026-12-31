import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { HavokPhysicsWithBindings } from '@babylonjs/havok';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import type { AudioApi, Nina, Ctx, EnvironmentRig, Fx, ILightPool, LightSource, ZoneId } from './contracts';
import { AZTEC, SUMMIT } from '../world/Zone5_JungleTemple';
import { HEART } from '../world/Zone6_PyramidHeart';
import { DESERT } from '../world/Zone7_SphinxAvenue';
import { CROWN, TOMB } from '../world/Zone8_PharaohTomb';
import { EventBus } from './EventBus';
import { crossing, GameState, newSave, SaveStore, zoneAt, type SaveData } from './GameState';
import { emptyInput, type InputFrame } from './InputManager';
import type { Materials } from '../assets/ProceduralMaterials';
import { Props } from '../assets/PropsBuilder';
import { CameraController } from '../gameplay/CameraController';
import { CharacterController } from '../gameplay/CharacterController';
import { CombatAndInteract } from '../gameplay/CombatAndInteract';
import { FIRE_COLOR, World, type Checkpoint, type Game, type Shot } from '../world/World';
import { START, TITLE_SPOT } from '../world/Zone1_Courtyard';
import { ARENA } from '../world/Zone4_SunSanctum';
import { Stages, type Build } from '../world/Stages';

export interface Services {
  mats: Materials; env: EnvironmentRig; pool: ILightPool; fx: Fx; audio: AudioApi;
  nina: (Nina & Partial<Record<'loadHands' | 'loadBack', TransformNode>>) | null;
  storage: Storage | null;
  /** level design work: only these stages exist, from the start and for good */
  zones?: readonly ZoneId[];
  /** the host brings missing stages itself, a step at a time behind a loading screen; otherwise they are built on the spot */
  deferred?: boolean;
  /** just before a stage is thrown away */
  onDrop?: (z: ZoneId) => void;
  rumble?: (ms: number, s: number) => void;
}
const STEP = 1 / 60;
const RESPAWN = 0.75;
export const CHAPTERS = ['Zatopiony dziedziniec', 'Groty Kaskad', 'Sala Kół', 'Sanktuarium Słońca', 'Świątynia w kanionie', 'Serce piramidy', 'Aleja sfinksów', 'Grobowiec faraona'] as const;
export const ENTRY: Record<ZoneId, readonly [number, number, number]> = { 1: [START.x, START.y, START.z], 2: [0, 1.05, 41.4], 3: [0, 0.05, 158], 4: [0, 0.05, 230], 5: [AZTEC.x, AZTEC.y, AZTEC.z], 6: [HEART.x, HEART.y, HEART.z], 7: [DESERT.x, DESERT.y, DESERT.z], 8: [TOMB.x, TOMB.y, TOMB.z] };
/** stages reached by a cut: id of their first checkpoint and the words on arrival */
const ARRIVAL: Partial<Record<ZoneId, readonly [string, string]>> = {
  5: ['aztec', 'Relikt wskazał drogę: świątynia na dnie kanionu. Unieś go na szczycie'],
  6: ['heart', 'Szczyt się rozstąpił. Pod nim jest serce piramidy: otwieraj kolejne komnaty'],
  7: ['desert', 'Złota mapa prowadzi za ocean, na pustynię. Przejdź aleję sfinksów do świątyni'],
  8: ['tomb', 'Grobowiec faraona. Każda komnata ma własny zamek'],
};

/** The whole game without rendering or DOM: the browser and the headless walkthrough test run exactly this code. */
export class Session implements Game {
  readonly bus = new EventBus();
  readonly state = new GameState(this.bus);
  readonly world = new World();
  readonly props: Props;
  readonly store: SaveStore;
  mats: Materials; env: EnvironmentRig; pool: ILightPool; fx: Fx; audio: AudioApi;
  player!: CharacterController;
  cam!: CameraController;
  combat!: CombatAndInteract;
  save: SaveData = newSave();
  hp = 100;
  /** black screen 0..1 */
  fade = 0;
  private fadeGoal = 0;
  private respawnT = 0;
  private overT = 0;
  private safeT = 0;
  private regenT = 0;
  private lastGround = 0;
  private stepSurfaceT = 0;
  private torchLight: LightSource;
  private pendingShots: { shots: Shot[]; done?: () => void }[] = [];
  private scene: Scene;
  /** seconds since this cutscene began, for skipping */
  private cutT = 0;

  constructor(readonly ctx: Ctx, private s: Services) {
    this.scene = ctx.scene;
    this.mats = s.mats; this.env = s.env; this.pool = s.pool; this.fx = s.fx; this.audio = s.audio;
    this.props = new Props(ctx, s.mats);
    this.store = new SaveStore(s.storage);
    this.torchLight = this.pool.add({ position: new Vector3(), color: FIRE_COLOR.clone(), intensity: 46, range: 17, flicker: 0.8, enabled: false, priority: 5 });
  }

  build(hk: HavokPhysicsWithBindings): void {
    const scene = this.scene;
    scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, hk));
    scene.physicsEnabled = false; // stepped by hand together with the player
    this.cam = new CameraController(scene);
    this.player = new CharacterController(scene, START, {
      sfx: (n, at, v) => {
        this.audio.play(n, at, v);
        if (n === 'land') { this.fx.dust(at, v); if (v > 0.6) { this.cam.kick(v * 0.5); this.rumble(120, v * 0.5); } }
        if (n === 'splash') { this.fx.splash(at, v); this.ripple(at, 1); }
      },
      hazard: (k) => this.setback(k, 20),
      damage: (n) => this.damage(n),
    });
    this.combat = new CombatAndInteract(scene, this, this.cam, this.s.nina, (ms, v) => this.rumble(ms, v));
    this.world.fixed = this.s.zones ?? [];
    for (const z of this.world.fixed) for (const _ of this.stages.build(z, () => this.save.puzzles));
    this.player.waters = this.world.waters;
    this.player.vines = this.world.vines;
    const c = this.s.nina;
    if (c) {
      for (const m of c.meshes) { m.receiveShadows = true; m.isPickable = false; this.env.addShadowCaster(m); }
      c.onStep = (at) => this.footstep(at);
    }
    this.scene.onBeforePhysicsObservable.notifyObservers(this.scene);
    this.title();
  }

  // ───────── stages on demand ─────────
  private readonly stages = new Stages(this);
  /** where she is going; the rest of the jump happens on arrival */
  private jump: { zone: ZoneId; walk: boolean; then: () => void } | null = null;
  private job: { zone: ZoneId; steps: Build } | null = null;
  /** the stage the game is waiting for; nothing moves before `load` has brought it */
  get missing(): ZoneId | null { return this.job?.zone ?? this.jump?.zone ?? null; }
  /** whether the wait is a jump to another place rather than the next door */
  get jumping(): boolean { return !this.jump?.walk; }
  built(z: ZoneId): boolean { return this.stages.has(z) && this.job?.zone !== z; }
  /** one portion of the missing stage; returns the share that is done */
  load(): number {
    const z = this.missing;
    if (z === null) return 1;
    this.job ??= { zone: z, steps: this.replace(z) };
    const r = this.job.steps.next();
    if (!r.done) return r.value;
    this.job = null;
    this.scene.onBeforePhysicsObservable.notifyObservers(this.scene);
    this.settle();
    if (this.jump && this.stages.has(this.jump.zone)) { const { then } = this.jump; this.jump = null; then(); }
    return 1;
  }
  /** everything else goes first: two stages never add up in memory */
  private *replace(z: ZoneId): Build {
    if (!this.s.zones) for (const old of this.stages.all) if (old !== z) this.drop(old);
    yield 0;
    yield* this.stages.build(z, () => this.save.puzzles);
    for (const c of this.world.checkpoints) if (c.zone === z && this.lit.has(c.id)) { c.lit = true; c.setLit(true); }
  }
  private drop(z: ZoneId): void {
    this.save.puzzles = { ...this.save.puzzles, ...this.world.savePuzzles() };
    this.s.onDrop?.(z);
    this.stages.drop(z);
  }
  /** on foot through a tunnel: she stays where she is, the world around her changes */
  private pass(): void {
    const z = crossing(this.player.feet.z, this.world.zone);
    if (z === this.world.zone) return;
    this.enter(z, () => { this.player.groundBody = null; this.combat.reset(); this.setZone(z, 2.5); }, true);
  }
  private enter(zone: ZoneId, then: () => void, walk = false): void {
    if (this.s.zones || this.built(zone)) { this.jump = null; then(); return; }
    this.jump = { zone, walk, then };
    this.hurry();
  }
  private hurry(): void { if (!this.s.deferred) this.loadNow(); }
  loadNow(): void { while (this.missing !== null) this.load(); }
  /** checkpoints reached in this game; they stay lit when their stage comes back */
  private readonly lit = new Set<string>();

  // ───────── flow ─────────
  title(): void {
    if (this.state.current !== 'MENU') this.state.go('MENU');
    this.applySave(newSave());
    this.enter(1, () => {
      this.player.teleport(TITLE_SPOT, -2.5);
      this.player.lock(true);
      this.setZone(1, 0);
      this.audio.setZone(0);
      this.cam.setOrbit({ center: TITLE_SPOT, radius: 4.6, height: 1.35, speed: 0.045, angle: -2.45, look: 1.35 });
      this.settle();
    });
  }
  newGame(): void {
    this.applySave({ ...newSave(), pos: [START.x, START.y, START.z] });
    this.begin();
    this.bus.emit('toast', { text: 'Zatopione Sanktuarium. Idź ku złotej bramie', seconds: 5 });
  }
  /** any stage straight from the title screen */
  startAt(zone: ZoneId): void {
    if (zone === 1) { this.newGame(); return; }
    const [x, y, z] = ENTRY[zone], names = CHAPTERS;
    this.applySave({ ...newSave(), checkpoint: `etap-${zone}`, zone, pos: [x, y, z] });
    this.begin();
    if (zone === 3) this.combat.torch = true;
    this.bus.emit('toast', { text: names[zone - 1], seconds: 4 });
  }
  continueGame(): boolean {
    const d = this.store.load();
    if (!d) return false;
    this.applySave(d);
    this.begin();
    return true;
  }
  private begin(): void {
    this.state.go('PLAYING');
    this.respawn(true);
    this.fade = 1;
    this.fadeGoal = 0;
  }
  private applySave(d: SaveData): void {
    this.save = { ...d, secrets: [...d.secrets], puzzles: { ...d.puzzles } };
    this.hp = Math.max(30, d.hp);
    this.world.load(this.save);
    this.pendingShots.length = 0;
    this.leaving = null;
    this.env.setGlory(0);
    this.combat.reset();
    this.combat.torch = false;
    this.lit.clear();
    for (const c of this.world.checkpoints) { c.lit = false; c.setLit(false); }
    this.settle();
  }
  /** let teleported kinematic bodies reach their places */
  private settle(): void { for (let i = 0; i < 3; i++) this.physics(STEP); }

  saveNow(): void {
    if (this.state.current === 'MENU') return;
    this.save.puzzles = { ...this.save.puzzles, ...this.world.savePuzzles() }; // stages that are away stay as they were left
    this.save.secrets = [...this.world.secrets];
    this.save.hp = this.hp;
    this.save.zone = this.world.zone;
    this.store.store(this.save);
  }
  private reach(c: Checkpoint): void {
    c.lit = true;
    this.lit.add(c.id);
    if (this.save.checkpoint === c.id) return;
    const first = c.id !== 'start';
    this.save.checkpoint = c.id;
    this.save.pos = [c.at.x, c.at.y + 0.05, c.at.z];
    this.save.yaw = c.yaw;
    if (first) {
      c.setLit(true);
      this.hp = Math.min(100, this.hp + 50);
      this.audio.play('checkpoint', c.at);
      this.bus.emit('checkpoint', { id: c.id });
    }
    this.saveNow();
  }
  private respawn(first = false, then?: () => void): void { this.enter(zoneAt(this.save.pos[2]), () => { this.place(first); then?.(); }); }
  private place(first: boolean): void {
    const [x, y, z] = this.save.pos;
    this.player.teleport(new Vector3(x, y, z), this.save.yaw);
    this.setZone(zoneAt(z), first ? 0 : 0.6);
    this.cam.snap(this.player);
    this.s.nina?.resetPhysics();
    this.lastGround = y;
    this.safeT = 1.2;
    this.combat.reset();
    for (const d of this.world.dens) d.reset();
  }
  teleport(p: Vector3, yaw = 0): void {
    this.save.pos = [p.x, p.y, p.z];
    this.save.yaw = yaw;
    this.respawn(true);
  }
  damage(n: number): void {
    if (this.state.current !== 'PLAYING' || n <= 0 || this.hp <= 0) return;
    this.hp = Math.max(0, this.hp - n);
    this.regenT = 6;
    this.player.hurt();
    this.cam.kick(0.6);
    this.rumble(220, 0.8);
    this.audio.play('hurt', this.player.feet);
    this.bus.emit('damage', { amount: n, hp: this.hp });
    if (this.hp <= 0) this.die('obrażenia');
  }
  heal(n: number): void { this.hp = Math.min(100, this.hp + n); }
  playing = (): boolean => this.state.current === 'PLAYING' && this.respawnT <= 0 && this.overT <= 0 && this.safeT <= 0;
  setback(reason: string, damage: number): void {
    if (this.state.current !== 'PLAYING' || this.respawnT > 0 || this.overT > 0 || this.safeT > 0 && reason === 'ostrze') return;
    this.damage(damage);
    if (this.overT > 0) return;
    this.player.die();
    this.respawnT = RESPAWN;
    this.fadeGoal = 1;
  }
  private die(reason: string): void {
    this.player.die();
    this.save.deaths++;
    this.overT = 1.5;
    this.audio.play('death', this.player.feet);
    this.bus.emit('death', { reason });
  }
  retry(): void {
    this.hp = 100;
    this.overT = 0;
    this.state.go('PLAYING');
    this.respawn();
    this.fade = 1;
    this.fadeGoal = 0;
  }
  cutscene(shots: Shot[], onDone?: () => void): void {
    if (this.ctx.headless) { this.pendingShots.push({ shots: [], done: onDone }); return; }
    this.pendingShots.push({ shots, done: onDone });
  }
  private runCutscenes(): void {
    if (this.cam.inCutscene || this.player.mode === 'interact' || this.state.current !== 'PLAYING' || !this.pendingShots.length) return;
    const c = this.pendingShots.shift()!;
    if (!c.shots.length) { c.done?.(); return; }
    this.state.go('CUTSCENE');
    this.player.lock(true);
    this.cutT = 0;
    this.cam.play(c.shots, () => {
      this.player.lock(false);
      if (this.state.current === 'CUTSCENE') this.state.go('PLAYING');
      c.done?.();
    });
  }
  torchLit = (): boolean => this.combat.torch;
  rumble(ms: number, v: number): void { this.s.rumble?.(ms, v); }

  private setZone(z: ZoneId, seconds: number): void {
    this.world.setZone(z);
    this.env.goTo(z, seconds);
    this.fx.setAmbient(z);
    if (this.state.current !== 'MENU') this.audio.setZone(z);
    this.bus.emit('zone', { zone: z });
  }
  private ripple(at: Vector3, v: number): void { for (const s of this.world.surfaces) if (Math.abs(s.mesh.getAbsolutePosition().y - at.y) < 1.2) s.ripple(at.x, at.z, v); }
  mount(hands: boolean): TransformNode | null { return (hands ? this.s.nina?.loadHands : this.s.nina?.loadBack) ?? null; }
  private footstep(at: Vector3): void {
    const p = this.player;
    if (p.mode !== 'ground' && p.mode !== 'push') return;
    if (p.waterDepth > 0.08) { this.audio.step('water', p.pose.speed); const w = new Vector3(at.x, p.waterSurface, at.z); this.fx.splash(w, 0.25); this.ripple(w, 0.6); return; }
    this.audio.step(p.surface, p.pose.speed);
    if (p.pose.speed > 4) this.fx.dust(at, p.pose.speed > 6 ? 0.35 : 0.18);
  }

  // ───────── tick ─────────
  private physics(h: number): void { this.scene._advancePhysicsEngineStep(h * 1000); }

  tick(dt: number, input: InputFrame): void {
    const st = this.state.current;
    if (st === 'PAUSED' || st === 'GAME_OVER' || this.jump || this.job) return;
    dt = Math.min(dt, 0.1);
    const playing = st === 'PLAYING' && this.respawnT <= 0 && this.overT <= 0;
    let frame = playing ? input : emptyInput();
    if (st === 'CUTSCENE') {
      this.cutT += dt;
      if (this.cam.inCutscene && this.cutT > 0.8 && (input.confirm || input.back)) this.cam.skip();
    }
    if (st === 'PLAYING' || st === 'CUTSCENE') this.save.time += dt;
    const n = Math.max(1, Math.ceil(dt / STEP - 0.01)), h = dt / n;
    if (playing) this.combat.update(dt, frame);
    for (let i = 0; i < n; i++) {
      this.player.update(h, frame, this.cam.yaw);
      this.physics(h);
      this.world.update(h);
      if (i === 0 && n > 1) frame = { ...frame, jump: false, crouch: false, interact: false, drop: false, torch: false, shoot: false };
      if (st === 'PLAYING') this.rules(h);
    }
    if (playing) this.runCutscenes();
    this.finale(dt);
    if (this.leaving && this.state.current === 'PLAYING' && this.fade >= 1) this.arrive(this.leaving);
    this.fade += Math.sign(this.fadeGoal - this.fade) * Math.min(Math.abs(this.fadeGoal - this.fade), dt * 3);
    this.torchLight.enabled = this.combat.torch;
    const p = this.player.feet;
    if (this.s.nina) this.torchLight.position.copyFrom(this.s.nina.torchTip.getAbsolutePosition()).addInPlaceFromFloats(0, 0.12, 0);
    else this.torchLight.position.set(p.x, p.y + 1.7, p.z);
    if (this.state.current === 'PLAYING' && this.respawnT <= 0 && this.overT <= 0) this.pass();
  }

  private rules(h: number): void {
    const p = this.player, f = p.feet;
    this.safeT = Math.max(0, this.safeT - h);
    if (this.overT > 0) { this.overT -= h; if (this.overT <= 0) this.state.go('GAME_OVER'); return; }
    if (this.respawnT > 0) {
      this.respawnT -= h;
      if (this.respawnT <= 0) { this.respawn(); this.fadeGoal = 0; }
      return;
    }
    if (p.mode === 'ground' || p.mode === 'hang' || p.mode === 'vine') this.lastGround = f.y;
    const floor = this.world.zone >= 4 ? this.lastGround - 11 : this.world.zone === 1 && f.z < -36 ? -6 : -13.5;
    if (f.y < floor) { this.setback('przepaść', 20); return; }
    for (const c of this.world.checkpoints)
      if (!c.lit && p.mode === 'ground' && Math.hypot(f.x - c.at.x, f.z - c.at.z) < c.radius && Math.abs(f.y - c.at.y) < 1.5) this.reach(c);
    this.regenT = Math.max(0, this.regenT - h);
    if (this.regenT === 0 && this.hp < 100) this.hp = Math.min(100, this.hp + 5 * h);
    // ripples while moving through water
    if (p.waterDepth > 0.1 && p.pose.speed > 0.6 && (this.stepSurfaceT -= h) <= 0) { this.stepSurfaceT = 0.32; this.ripple(new Vector3(f.x, p.waterSurface, f.z), 0.5); }
  }

  /** endings: relic in hand, camera around her; the first two lead on to the next place, the last closes the game */
  private finale(dt: number): void {
    const w = this.world, last = w.crown.step === 'orbit', high = last || w.summit.step === 'orbit', fin = last ? w.crown : high ? w.summit : w.finale;
    if (fin.step !== 'orbit') return;
    const at = this.stage.copyFrom(last ? CROWN : high ? SUMMIT : ARENA).addInPlaceFromFloats(0, high ? 0 : 0.4, -1.7);
    if (this.state.current === 'PLAYING') {
      if (this.player.mode === 'interact') return;
      this.state.go('CUTSCENE');
      this.player.lock(true);
      this.player.teleport(at, Math.PI);
      this.player.lock(true);
      this.cam.setOrbit({ center: at.clone(), radius: high ? 6.4 : 5.4, height: high ? 2.3 : 1.7, speed: 0.42, angle: Math.PI, look: 1.4 });
      this.s.nina?.resetPhysics();
    }
    this.env.setGlory(Math.min(high ? 0.35 : 1, (this.glory += dt * 0.4)));
    if ((this.burst -= dt) <= 0) { this.burst = 1.6; this.fx.goldBurst(new Vector3(at.x, at.y + 2.2, at.z)); }
    if (!fin.update(dt)) return;
    this.glory = 0;
    if (last) { this.state.go('VICTORY'); this.store.clear(); return; }
    this.arrive(high ? 6 : 5);
  }
  private leaving: ZoneId | null = null;
  travel(zone: ZoneId): void {
    if (this.leaving || this.state.current !== 'PLAYING') return;
    this.leaving = zone;
    this.safeT = 9;
    this.player.lock(true);
    this.fadeGoal = 1;
  }
  /** the next place: a cut, not a walk */
  private arrive(zone: ZoneId): void {
    const [checkpoint, text] = ARRIVAL[zone] ?? [`etap-${zone}`, CHAPTERS[zone - 1]];
    this.leaving = null;
    this.env.setGlory(0);
    this.cam.setOrbit(null);
    this.player.lock(false);
    this.state.go('PLAYING');
    this.save.checkpoint = checkpoint;
    this.save.pos = [...ENTRY[zone]];
    this.save.yaw = 0;
    this.hp = 100;
    this.respawn(true, () => this.saveNow());
    this.fade = 1;
    this.fadeGoal = 0;
    this.bus.emit('toast', { text, seconds: 6 });
  }
  private stage = new Vector3();
  private glory = 0;
  private burst = 1.2;
  get celebrating(): boolean { return this.state.current === 'VICTORY' || [this.world.finale, this.world.summit, this.world.crown].some((f) => f.step === 'orbit') && this.state.current === 'CUTSCENE'; }
}
