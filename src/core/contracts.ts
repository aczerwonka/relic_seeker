// Shared contracts between modules. Units: metres, seconds, radians. Babylon default left-handed, Y up, +Z = forward/north.
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Material } from '@babylonjs/core/Materials/material';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';

export type ZoneId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type Quality = 'mini' | 'safe' | 'low' | 'balanced' | 'ultra';

/** Everything visual must become a cheap no-op / plain mesh when headless (NullEngine in Vitest: no DOM, no canvas, no textures, no particles). */
export interface Ctx {
  scene: Scene;
  quality: Quality;
  headless: boolean;
  /** the GPU ran out of memory earlier: small textures */
  lite?: boolean;
  /** decided at start: classic shaders and one plain shadow map instead of PBR and cascades */
  plain?: boolean;
}

// ───────────── Materials (src/assets/ProceduralMaterials.ts) ─────────────
export type MatName =
  | 'sandstone' // warm big ashlar blocks with mortar, chips, a little moss (zone 1 walls)
  | 'paving' // cracked irregular floor slabs with grass/moss in joints
  | 'cliff' // rough natural layered rock (warm grey-brown)
  | 'caveRock' // dark wet rock, glossy patches
  | 'wetStone' // dark worn wet stone blocks (zone 2 masonry, pillars)
  | 'templeStone' // pale fine-carved temple blocks (zone 3)
  | 'templeFloor' // polished inlaid stone floor with thin gold lines
  | 'relief' // carved relief: sun discs, glyphs, meanders (deep normal map)
  | 'sanctum' // orange-tinted weathered marble blocks (zone 4)
  | 'mossStone' // block mostly covered with moss
  | 'gold' // hammered old gold
  | 'bronze' // patinated bronze (gears, braziers)
  | 'iron' // rusty iron (chains, bars, blades' frames)
  | 'steel' // worn polished steel (blade edges)
  | 'wood' // old planks
  | 'leaf' // vines / foliage: alpha-tested, two-sided
  | 'dirt'
  | 'ashlar' // plain weathered stone without joints, for modelled masonry; tinted by vertex colours
  | 'bark' // ridged tree bark
  | 'moss' // soft jungle floor: moss, short grass, soil
  | 'sand' // wind-rippled desert sand
  | 'glyphs'; // limestone with rows of painted hieroglyphs (deep normal map)

export interface MaterialLibrary {
  /** Shared, frozen where possible. All PBR; tileable: 1 UV unit = 1 texture repeat = 4 m of world (geometry builders emit UVs in metres / 4). Vertex colours multiply albedo. */
  get(name: MatName): Material;
  /** crystal with emissive glow; cached per colour */
  crystal(color: Color3, glow?: number): Material;
  setQuality(q: Quality): void;
}

// ───────────── Water (src/shaders/WaterShader.ts, WaterfallShader.ts) ─────────────
export interface WaterOptions {
  /** centre x,z and surface y */
  center: Vector3;
  width: number;
  depth: number; // extents along x and z
  shape: 'rect' | 'circle';
  shallow: Color3;
  deep: Color3;
  /** current in uv m/s, x and z */
  flow?: { x: number; z: number };
  waveHeight?: number; // default .04
  /** bed distance under the surface (m), used for depth tint */
  bedDepth: number;
  /** permanent foam areas in world space (waterfall base, pillars) */
  foamSpots?: { x: number; z: number; r: number }[];
  /** foam along the outline */
  shoreFoam?: boolean;
  /** 0..1 how strongly it glows in dark (0 default) */
  emissive?: number;
  /** ultra only: planar reflection of these meshes may be used */
  planarReflection?: boolean;
}
export interface WaterSurface {
  mesh: Mesh;
  /** expanding ring + small normal disturbance; keeps last 8 */
  ripple(x: number, z: number, strength: number): void;
  update(dt: number): void;
  setQuality(q: Quality): void;
}
export interface WaterfallOptions {
  /** centre of top edge */
  top: Vector3;
  /** direction the water is thrown (unit, horizontal) */
  out: Vector3;
  width: number;
  height: number;
  /** m of horizontal bulge at the lip */
  bulge?: number;
}
export interface Waterfall {
  root: TransformNode;
  update(dt: number): void;
  setQuality(q: Quality): void;
  setActive(on: boolean): void;
}

// ───────────── Light volumes, fire, fx ─────────────
export interface GodRayOptions {
  /** centre of the opening */
  from: Vector3;
  /** unit direction the light travels */
  dir: Vector3;
  length: number;
  radiusTop: number;
  radiusBottom: number;
  color: Color3;
  intensity?: number; // 0..1
}
export interface GodRay {
  root: TransformNode;
  update(dt: number): void;
  setIntensity(v: number): void;
  setQuality(q: Quality): void;
}
export interface FireOptions {
  position: Vector3;
  /** radius of flame base in m: torch .08, brazier .35, great bowl .8 */
  size: number;
  lit: boolean;
  smoke?: boolean;
  /** follow this node instead of static position */
  parent?: TransformNode;
}
export interface Fire {
  readonly lit: boolean;
  setLit(on: boolean): void;
  update(dt: number): void;
  setQuality(q: Quality): void;
  /** zone visibility */
  setActive(on: boolean): void;
  /** world-space light source registered in LightPool by the fire itself */
  dispose(): void;
}
export interface Fx {
  dust(at: Vector3, amount: number): void; // footstep .2, landing 1, falling block 3
  splash(at: Vector3, amount: number): void;
  muzzle(at: Vector3, dir: Vector3): void; // flash sprite + sparks + pool light flash
  impact(at: Vector3, normal: Vector3): void;
  shatter(at: Vector3, color: Color3): void; // crystal breaking
  goldBurst(at: Vector3): void; // finale
  pickup(at: Vector3): void;
  /** ambient floating motes / petals / embers, box around camera; one preset per zone */
  setAmbient(zone: ZoneId): void;
  update(dt: number, camera: Camera): void;
  setQuality(q: Quality): void;
}

// ───────────── Lights (src/core/LightPool.ts) ─────────────
/** A constant number of real PointLights is moved between the most relevant sources, so shaders never recompile when torches light up. */
export interface LightSource {
  position: Vector3; // live reference, may move
  color: Color3;
  intensity: number; // PBR units as used by the pool: torch ~ 40, brazier ~ 90, great bowl ~ 160
  range: number;
  flicker: number; // 0..1
  enabled: boolean;
  priority?: number; // bigger wins irrespective of distance (player torch 5, muzzle 10)
}
export interface ILightPool {
  add(s: LightSource): LightSource;
  remove(s: LightSource): void;
}

// ───────────── Environment (src/core/Environment.ts) ─────────────
export interface EnvironmentRig {
  sun: DirectionalLight;
  /** blend sky, fog, sun, ibl intensity, exposure toward the zone; t seconds */
  goTo(zone: ZoneId, seconds: number): void;
  ibl: BaseTexture | null;
  update(dt: number, camera: Camera): void;
  addShadowCaster(m: AbstractMesh): void;
  removeShadowCaster(m: AbstractMesh): void;
  setQuality(q: Quality): void;
  /** daylight that gets in: 1 = open air, less in vaults of an open-air zone */
  setShade?(v: number): void;
  /** finale: warm bloom push 0..1 */
  setGlory(v: number): void;
}

// ───────────── Nina (src/assets/NinaModelBuilder.ts + NinaAnimator.ts) ─────────────
export type NinaState =
  | 'idle' | 'move' | 'crouch' | 'jump' | 'fall' | 'land'
  | 'hang' | 'shimmy' | 'vine' | 'climb' | 'interact' | 'push' | 'swim' | 'wade' | 'hurt' | 'victory';
export interface NinaPose {
  state: NinaState;
  /** normalised progress for one-shot states (climb, interact, land, hurt), else 0 */
  t: number;
  /** horizontal speed m/s; walk ~1.8, run ~5, sprint ~7.2 */
  speed: number;
  /** vertical speed */
  vy: number;
  /** vertical climbing speed on vines is vy; -1..1 shimmy direction / turn lean / push direction (state push: + forward, - pull) */
  side: number;
  aiming: boolean;
  /** world-space aim target when aiming */
  aimAt: Vector3 | null;
  torch: boolean;
  /** world point on the ledge edge in front of the body; set for climbs that do not start from the hanging pose */
  ledge?: Vector3 | null;
}
export interface Nina {
  /** origin at the feet, faces +Z; controller sets position and rotation.y */
  root: TransformNode;
  meshes: AbstractMesh[];
  update(dt: number, pose: NinaPose): void;
  /** recoil + alternates pistols; returns muzzle world position */
  shoot(): Vector3;
  /** fires on footfall; foot world pos */
  onStep: ((at: Vector3) => void) | null;
  /** node at the torch flame (tip); valid even when stowed */
  torchTip: TransformNode;
  /** teleports: reset braid verlet */
  resetPhysics(): void;
}

// ───────────── Audio (src/core/AudioEngine.ts) ─────────────
export type Surface = 'stone' | 'water' | 'wood' | 'dirt';
export type Sfx =
  | 'jump' | 'land' | 'grab' | 'climb' | 'hurt' | 'death' | 'splash'
  | 'lever' | 'gateOpen' | 'stoneSlide' | 'chainDrop' | 'button' | 'mirrorTurn' | 'beamHit'
  | 'torchOn' | 'torchOff' | 'brazier' | 'shot' | 'dryRicochet' | 'crystalBreak' | 'draw' | 'holster'
  | 'secret' | 'checkpoint' | 'solve' | 'victory' | 'tileShake' | 'tileFall' | 'bladeWhoosh' | 'uiMove' | 'uiSelect'
  | 'growl' | 'howl' | 'yelp' | 'bite' | 'snarl' | 'roar' | 'grunt' | 'heal'
  | 'bell0' | 'bell1' | 'bell2' | 'bell3';
export type LoopKind = 'waterfall' | 'river' | 'fire' | 'gears' | 'beamHum' | 'wind';
export interface AudioApi {
  /** must be called from a user gesture; safe to call repeatedly; never throws */
  unlock(): void;
  play(s: Sfx, at?: Vector3, gain?: number, pitch?: number): void;
  step(surface: Surface, speed: number): void;
  /** spatial loop. Returns handle */
  loop(kind: LoopKind, at: Vector3, gain?: number, refDistance?: number): { stop(): void; setGain(g: number): void };
  /** ambience, reverb and generative music mood per zone, crossfades */
  setZone(z: ZoneId | 0): void; // 0 = title
  setListener(pos: Vector3, forward: Vector3): void;
  setVolume(master: number, music: number): void;
  suspend(on: boolean): void; // pause menu
}

// ───────────── Props (src/assets/PropsBuilder.ts) ─────────────
// see dev notes in docs/CONTRACTS.md
