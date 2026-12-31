import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AudioApi, Ctx, EnvironmentRig, Fx, ILightPool, Quality, WaterSurface, ZoneId } from '../core/contracts';
import type { EventBus } from '../core/EventBus';
import { SECRETS_TOTAL, type SaveData } from '../core/GameState';
import type { CharacterController, Pushable, VineWall, WaterVolume } from '../gameplay/CharacterController';
import { FinaleSequence, type PuzzlePart } from '../gameplay/PuzzleSystem';
import type { Den } from '../gameplay/Beasts';
import type { Materials } from '../assets/ProceduralMaterials';
import type { Props } from '../assets/PropsBuilder';

export interface Shot { eye: Vector3; look: Vector3; seconds: number; /** slow drift of the eye during the shot */ drift?: Vector3 }
export interface Interactable {
  zone: ZoneId;
  at: Vector3;
  radius: number;
  label: string;
  key: 'interact' | 'torch';
  enabled: () => boolean;
  act: () => void;
  /** seconds of the reaching animation, 0 = none */
  reach?: number;
  push?: Pushable;
}
export interface Target { zone: ZoneId; at: Vector3; radius: number; readonly alive: boolean; /** a living, moving target: easier to lock on */ beast?: boolean; hit: () => void }
export interface Checkpoint { id: string; zone: ZoneId; at: Vector3; yaw: number; radius: number; lit: boolean; setLit: (b: boolean) => void }

/** Services zones may use. Runtime callbacks run after the player exists. */
export interface Game {
  ctx: Ctx;
  mats: Materials;
  props: Props;
  env: EnvironmentRig;
  pool: ILightPool;
  fx: Fx;
  audio: AudioApi;
  bus: EventBus;
  world: World;
  player: CharacterController;
  torchLit: () => boolean;
  /** node of the model a load hangs on: both hands or the back */
  mount(hands: boolean): TransformNode | null;
  cutscene(shots: Shot[], onDone?: () => void): void;
  /** hazard: lose health, return to the checkpoint */
  setback(reason: string, damage: number): void;
  /** a wound */
  damage(n: number): void;
  heal(n: number): void;
  readonly hp: number;
  /** the player is alive and in control */
  playing(): boolean;
  saveNow(): void;
  /** cut to the entrance of another stage: fades out, saves, fades in. Safe to call from `act` */
  travel(zone: ZoneId): void;
}

interface Part { zone: ZoneId; part: PuzzlePart; apply: () => void; /** as it is in a new game */ initial: unknown }
const purge = <T>(list: T[], gone: (t: T) => boolean): void => { for (let i = list.length - 1; i >= 0; i--) if (gone(list[i])) list.splice(i, 1); };

/** Runtime registry of everything interactive in the stages that exist now. Zones fill it, the game loop ticks it. */
export class World {
  waters: WaterVolume[] = [];
  vines: VineWall[] = [];
  surfaces: WaterSurface[] = [];
  interactables: Interactable[] = [];
  targets: Target[] = [];
  checkpoints: Checkpoint[] = [];
  dens: Den[] = [];
  /** big opponent on screen: name and share of strength left */
  boss: { name: string; k: number } | null = null;
  secrets: boolean[] = Array<boolean>(SECRETS_TOTAL).fill(false);
  /** taking the relic: the way to the jungle opens */
  finale = new FinaleSequence(3);
  /** raising it on the temple in the jungle: the pyramid opens */
  summit = new FinaleSequence(0);
  /** the heart of the tomb: the end of the game */
  crown = new FinaleSequence(0);
  roots = new Map<ZoneId, TransformNode>();
  time = 0;
  private parts = new Map<string, Part>();
  private owned = new Map<ZoneId, (() => void)[]>();
  /** the stage under construction */
  private making: ZoneId | null = null;
  private byZone = new Map<ZoneId, ((dt: number) => void)[]>();
  private activators: { zone: ZoneId; set: (on: boolean) => void }[] = [];
  private quality: { zone: ZoneId | null; set: (q: Quality) => void }[] = [];
  private goals = new Map<ZoneId, () => Vector3 | null>();
  zone: ZoneId = 1;
  /** level design work: these stages stand side by side for good */
  fixed: readonly ZoneId[] = [];

  onUpdate(zone: ZoneId, f: (dt: number) => void): void { const l = this.byZone.get(zone); if (l) l.push(f); else this.byZone.set(zone, [f]); }
  onActive(zone: ZoneId, set: (on: boolean) => void): void { this.activators.push({ zone, set }); }
  onQuality(f: (q: Quality) => void): void { this.quality.push({ zone: this.making, set: f }); }
  setQuality(q: Quality): void { this.quality.forEach((f) => f.set(q)); }
  /** `free` runs when the stage goes */
  own(zone: ZoneId, free: () => void): void { const l = this.owned.get(zone); if (l) l.push(free); else this.owned.set(zone, [free]); }
  goal(zone: ZoneId, f: () => Vector3 | null): void { this.goals.set(zone, f); }
  objective(): Vector3 | null { return this.goals.get(this.zone)?.() ?? null; }

  persist(key: string, part: PuzzlePart, apply: () => void): void { this.parts.set(key, { zone: this.making ?? this.zone, part, apply, initial: this.making ? null : part.save() }); }
  /** a stage that is not there counts as solved: one gets past it only that way */
  solved(key: string): boolean { return (this.parts.get(key)?.part as { solved?: boolean } | undefined)?.solved ?? true; }
  savePuzzles(): Record<string, unknown> { return Object.fromEntries([...this.parts].map(([k, v]) => [k, v.part.save()])); }
  load(d: SaveData): void {
    this.secrets = [...d.secrets];
    this.restore([...this.parts], d.puzzles);
  }
  /** everything is read before anything is shown */
  private restore(parts: [string, Part][], saved: Record<string, unknown>): void {
    for (const [k, v] of parts) v.part.load(k in saved ? saved[k] : v.initial);
    for (const [, v] of parts) v.apply();
  }

  // ───────── stages come and go ─────────
  begin(z: ZoneId): void { this.making = z; }
  finish(z: ZoneId, saved: Record<string, unknown>): void {
    const mine = [...this.parts].filter(([, v]) => v.zone === z);
    this.making = null;
    for (const [, v] of mine) v.initial = v.part.save();
    this.restore(mine, saved);
    for (const a of this.activators) if (a.zone === z) a.set(this.near(z));
  }
  release(z: ZoneId): void {
    for (const a of this.activators) if (a.zone === z) a.set(false);
    // sequences like the finale outlive their stage
    for (const [k, v] of [...this.parts]) if (v.zone === z) { v.part.load(v.initial); this.parts.delete(k); }
    for (const free of this.owned.get(z) ?? []) free();
    this.owned.delete(z); this.byZone.delete(z); this.goals.delete(z); this.roots.delete(z);
    for (const list of [this.interactables, this.targets, this.checkpoints, this.activators, this.quality]) purge<{ zone: ZoneId | null }>(list, (o) => o.zone === z);
    purge(this.dens, (d) => d.o.zone === z);
    if (z === this.zone) this.boss = null;
  }

  setZone(z: ZoneId): void {
    this.zone = z;
    for (const [id, root] of this.roots) root.setEnabled(this.near(id));
    for (const a of this.activators) a.set(this.near(a.zone));
  }
  /** stages 1-4 are one connected place; with `zones` (level design work) neighbours really stand side by side */
  near(id: ZoneId, from = this.zone): boolean { return id === from || Math.abs(id - from) <= 1 && id <= 4 && from <= 4; }
  update(dt: number): void {
    this.time += dt;
    for (const [z, list] of this.byZone) if (this.near(z)) for (const f of list) f(dt);
  }
}

export const FIRE_COLOR = new Color3(1, 0.5, 0.16);
