import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Material } from '@babylonjs/core/Materials/material';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Ctx, MatName, MaterialLibrary, Quality } from '../core/contracts';
import { StonePlugin, type SlabSpec, type StoneLook, type WorldState } from './StonePlugin';
import { TIERS } from '../core/Tiers';
import { MAT_NAMES, type TexSet, type TextureBank } from './ProceduralTextures';

/** Fake depth for crystals: bright core veins, saturated rim. */
class CrystalPlugin extends MaterialPluginBase {
  constructor(material: PBRMaterial, private noise: BaseTexture) {
    super(material, 'CrystalGlow', 211, { CRYSTALGLOW: false });
    this._enable(true);
  }
  override getClassName(): string { return 'CrystalPlugin'; }
  override prepareDefines(defines: Record<string, unknown>): void { defines.CRYSTALGLOW = true; }
  override getSamplers(samplers: string[]): void { samplers.push('cgNoise'); }
  override getActiveTextures(list: BaseTexture[]): void { list.push(this.noise); }
  override hasTexture(t: BaseTexture): boolean { return t === this.noise; }
  override isReadyForSubMesh(): boolean { return this.noise.isReady(); }
  override bindForSubMesh(ubo: UniformBuffer): void { ubo.setTexture('cgNoise', this.noise); }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: '\n#ifdef CRYSTALGLOW\nuniform sampler2D cgNoise;\n#endif',
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
#ifdef CRYSTALGLOW
{
  float nv = clamp(dot(normalW, viewDirectionW), 0., 1.);
  vec3 q = vPositionW - viewDirectionW * .16; // sample behind the surface: parallax reads as volume
  float v = texture2D(cgNoise, vec2(q.x + q.y * .7, q.z - q.y * .6) * .22).r;
  float vein = smoothstep(.035, .0, abs(v - .5));
  finalEmissive *= .25 + nv * nv * .75 + vein * .9 + pow(1. - nv, 3.) * 1.4;
}
#endif`,
    };
  }
}

interface Spec {
  color?: [number, number, number]; // linear tint (or flat colour when headless)
  repeat?: number; // extra texture repeats per UV unit
  bump?: number;
  look?: StoneLook;
  slabs?: SlabSpec; // layout computed in the shader
  puddles?: number; // for ground without slabs
  hall?: boolean; // inlaid temple floor
  detail?: number; // detail normal strength
  parallax?: number; // ultra only
  metal?: boolean;
}

const EARTH = [0.15, 0.104, 0.058] as const, DARK = [0.035, 0.034, 0.03] as const, DUST = [0.2, 0.13, 0.07] as const;
const SPECS: Record<MatName, Spec> = {
  sandstone: { look: { vary: 0.42, moss: 0.85, wet: 0, damp: 1 }, detail: 0.55, slabs: { floor: [1.9, 1.7, 0.6, 0.6], wall: [1.15, 0.66, 0, 0.12], joint: [0.011, 0.034, 0.034, 0.05], tint: [0.34, 0.26, 0, 0.5], wear: [0.3, 0.07, 0, 0], earth: EARTH } },
  paving: { look: { vary: 0.4, moss: 0.6, wet: 0, damp: 1 }, detail: 0.5, slabs: { floor: [2, 1.75, 0.6, 0.66], wall: [1.1, 0.5, 0, 0.15], joint: [0.011, 0.034, 0.036, 0.13], tint: [0.6, 0.45, 0.035, 0.95], wear: [0.45, 0.1, 0.3, 0.8], earth: EARTH } },
  cliff: { look: { vary: 0.4, moss: 0.9, wet: 0, damp: 1 }, detail: 0.8 },
  caveRock: { color: [0.92, 0.84, 0.74], look: { vary: 0.45, moss: 0.5, wet: 0.7, damp: 1 }, detail: 0.8, puddles: 0.55 },
  wetStone: { look: { vary: 0.36, moss: 0.35, wet: 0.6, damp: 1 }, detail: 0.45, slabs: { floor: [2.2, 1.8, 0.55, 0.6], wall: [1.2, 0.6, 0, 0.1], joint: [0.013, 0.045, 0.04, 0.09], tint: [0.46, 0.2, 0.02, 0.45], wear: [0.4, 0.09, 0.62, 0.3], earth: DARK } },
  templeStone: { look: { vary: 0.3, moss: 0, wet: 0, damp: 0 }, detail: 0.35, slabs: { floor: [1.8, 1.6, 0.4, 0.4], wall: [1.5, 0.82, 0, 0.1], joint: [0.005, 0.014, 0.016, 0.012], tint: [0.26, 0.2, 0, 0], wear: [0.12, 0.014, 0, 0], earth: DUST } },
  templeFloor: { look: { vary: 0.2, moss: 0, wet: 0, damp: 0 }, detail: 0.05, hall: true, slabs: { floor: [1.4, 1.4, 0, 0], wall: [1.5, 0.7, 0, 0], joint: [0.004, 0.007, 0.006, 0], tint: [0.3, 0.16, 0, 0], wear: [0.1, 0.012, 0, 0], earth: DUST } },
  relief: { look: { vary: 0.3, moss: 0.2, wet: 0, damp: 0.6 }, detail: 0.4, parallax: 0.03 },
  sanctum: { color: [0.9, 0.86, 0.8], look: { vary: 0.34, moss: 0, wet: 0, damp: 0 }, detail: 0.35, slabs: { floor: [1.9, 1.25, 0.12, 0.45], wall: [1.4, 0.6, 0, 0.1], joint: [0.008, 0.024, 0.026, 0.035], tint: [0.4, 0.34, 0.015, 0.25], wear: [0.35, 0.035, 0.2, 0.7], earth: DUST } },
  mossStone: { look: { vary: 0.36, moss: 1, wet: 0.15, damp: 1 }, detail: 0.6, slabs: { floor: [2, 1.8, 0.6, 0.6], wall: [1.1, 0.7, 0, 0.12], joint: [0.014, 0.045, 0.04, 0.09], tint: [0.4, 0.24, 0.02, 1], wear: [0.4, 0.09, 0.2, 0], earth: EARTH } },
  gold: { repeat: 3, metal: true },
  bronze: { repeat: 2, metal: true },
  iron: { repeat: 3, metal: true },
  steel: { repeat: 2, metal: true },
  wood: { look: { vary: 0.25, moss: 0, wet: 0, damp: 1 }, detail: 0.2 },
  leaf: { color: [1.4, 1.35, 1.15] },
  dirt: { look: { vary: 0.4, moss: 0.7, wet: 0, damp: 1 }, detail: 0.7, puddles: 0.3 },
  ashlar: { look: { vary: 0.4, moss: 0.35, wet: 0, damp: 1 }, detail: 0.6 },
  bark: { repeat: 2, look: { vary: 0.3, moss: 0.3, wet: 0, damp: 0 } },
  moss: { look: { vary: 0.45, moss: 0, wet: 0, damp: 0 }, detail: 0.5 },
  sand: { look: { vary: 0.3, moss: 0, wet: 0, damp: 0 }, detail: 0.5 },
  glyphs: { look: { vary: 0.25, moss: 0, wet: 0, damp: 0 }, detail: 0.35, parallax: 0.025 },
};
/** their own tile would show, the rest is either offset per block or a drawing that must stay whole */
const LOOSE = new Set<MatName>(['cliff', 'caveRock', 'dirt', 'moss', 'sand']);

/** Average linear colours for headless / texture-less use. */
const FLAT: Record<MatName, [number, number, number]> = {
  sandstone: [0.52, 0.34, 0.17], paving: [0.4, 0.28, 0.16], cliff: [0.28, 0.21, 0.15], caveRock: [0.1, 0.1, 0.1], wetStone: [0.12, 0.12, 0.11],
  templeStone: [0.6, 0.48, 0.3], templeFloor: [0.45, 0.35, 0.22], relief: [0.52, 0.38, 0.2], sanctum: [0.65, 0.4, 0.22], mossStone: [0.12, 0.15, 0.04],
  gold: [0.9, 0.55, 0.13], bronze: [0.4, 0.22, 0.09], iron: [0.1, 0.08, 0.07], steel: [0.6, 0.6, 0.62], wood: [0.2, 0.11, 0.05], leaf: [0.06, 0.1, 0.02], dirt: [0.14, 0.09, 0.05], ashlar: [0.55, 0.48, 0.38], bark: [0.18, 0.13, 0.08], moss: [0.1, 0.13, 0.04],
  sand: [0.62, 0.43, 0.23], glyphs: [0.6, 0.45, 0.27],
};

export class Materials implements MaterialLibrary {
  private mats = new Map<MatName, PBRMaterial>();
  private distant = new Map<MatName, PBRMaterial>();
  private crystals = new Map<string, PBRMaterial>();
  private world: WorldState = { waterline: [-1000, -1000], hall: [0, 190, 27] };
  private stones: StonePlugin[] = [];
  private quality: Quality;
  /** resolves when the last requested texture resolution is in place */
  ready: Promise<void> = Promise.resolve();

  constructor(private ctx: Ctx, private textures: TextureBank | null) {
    this.quality = ctx.quality;
    if (ctx.headless) this.textures = null;
    if (this.textures) {
      this.textures.onSet = (name, set) => {
        const m = this.mats.get(name);
        if (m) this.applySet(name, m, set);
        const d = this.distant.get(name);
        if (d) this.applySet(name, d, set);
      };
    }
    for (const n of MAT_NAMES) this.mats.set(n, this.create(n));
  }

  get(name: MatName): PBRMaterial { return this.mats.get(name)!; }

  /** the same surface for scenery nobody comes near: sun and sky only, no close-up detail. Layouts of slabs have no cheap version */
  far(name: MatName): PBRMaterial {
    if (!LOOSE.has(name) && name !== 'leaf') return this.get(name);
    let m = this.distant.get(name);
    if (!m) this.distant.set(name, (m = this.create(name, true)));
    return m;
  }

  /** Water surface heights used for the damp band: zone 1 (z < 44) and the caverns (z >= 44). */
  setWaterline(courtyard: number, caverns: number): void {
    this.world.waterline[0] = courtyard;
    this.world.waterline[1] = caverns;
  }

  /** centre and radius of the round temple floor, drawn into 'templeFloor' */
  setHall(x: number, z: number, radius: number): void { this.world.hall = [x, z, radius]; }

  private create(name: MatName, far = false): PBRMaterial {
    const s = SPECS[name];
    const m = new PBRMaterial(far ? name + 'Far' : name, this.ctx.scene);
    m.maxSimultaneousLights = far ? 2 : 8;
    m.metallic = s.metal ? 1 : 0;
    m.roughness = s.metal ? 0.4 : name === 'templeFloor' ? 0.35 : 0.85;
    m.albedoColor = Color3.FromArray(FLAT[name]);
    if (name === 'leaf') m.backFaceCulling = false; // normals are bent outwards or up, so both sides are lit alike
    const bank = this.textures;
    if (!bank) return m;
    // normal-mapped ambient: without this the shaded sides look flat
    m.forceIrradianceInFragment = true;
    m.enableSpecularAntiAliasing = true;
    if (name === 'leaf') {
      m.useAlphaFromAlbedoTexture = true;
      m.transparencyMode = Material.MATERIAL_ALPHATEST;
      m.alphaCutOff = 0.34;
      m.metallicF0Factor = far ? 0 : 0.2; // waxy, but no white cards against the sun
      m.subSurface.isTranslucencyEnabled = true; // light glows through leaves against the low sun
      m.subSurface.translucencyIntensity = 0.45;
      m.subSurface.tintColor = new Color3(0.55, 0.8, 0.12);
    }
    if (s.look) this.stones.push(new StonePlugin(m, bank.noise(), this.world, s.look, s.slabs ?? null, { hall: s.hall, puddles: s.puddles, maps: !far && (!!s.slabs || LOOSE.has(name)) }));
    if (s.detail && !far) {
      const d = bank.detail();
      m.detailMap.texture = this.detailFor(d);
      m.detailMap.isEnabled = true;
      m.detailMap.diffuseBlendLevel = name === 'templeFloor' ? 0.06 : 0.22;
      m.detailMap.bumpLevel = s.detail;
      m.detailMap.roughnessBlendLevel = 0.2;
    }
    this.applyTier(name, m, far);
    const set = bank.get(name);
    if (set) this.applySet(name, m, set);
    return m;
  }

  /** the shortest shaders for the lightest level */
  private applyTier(name: MatName, m: PBRMaterial, far: boolean): void {
    const rich = !TIERS[this.quality].simple;
    m.forceIrradianceInFragment = m.enableSpecularAntiAliasing = rich;
    if (SPECS[name].detail && !far) m.detailMap.isEnabled = rich;
    if (name === 'leaf') m.subSurface.isTranslucencyEnabled = rich;
    for (const t of this.stones) t.simple = !rich;
  }

  private detailTex: Texture | null = null;
  private detailFor(src: Texture): Texture {
    if (!this.detailTex) {
      this.detailTex = src;
      src.uScale = src.vScale = 5; // .8 m repeat; coprime with the block layout so it never lines up
    }
    return this.detailTex;
  }

  private applySet(name: MatName, m: PBRMaterial, set: TexSet): void {
    const s = SPECS[name];
    const k = s.repeat ?? 1;
    for (const t of [set.albedo, set.normal, set.orm]) { t.uScale = k; t.vScale = k; }
    m.albedoColor = s.color ? Color3.FromArray(s.color) : Color3.White();
    m.albedoTexture = set.albedo;
    m.bumpTexture = set.normal;
    set.normal.level = s.bump ?? 1;
    m.metallicTexture = set.orm;
    m.metallic = 1;
    m.roughness = 1;
    m.useRoughnessFromMetallicTextureAlpha = false;
    m.useRoughnessFromMetallicTextureGreen = true;
    m.useMetallnessFromMetallicTextureBlue = true;
    m.useAmbientOcclusionFromMetallicTextureRed = true;
    this.applyParallax(name, m);
  }

  private applyParallax(name: MatName, m: PBRMaterial): void {
    const p = SPECS[name].parallax;
    const on = !!p && this.quality === 'ultra' && !m.name.endsWith('Far');
    m.useParallax = on;
    m.useParallaxOcclusion = on;
    if (p) m.parallaxScaleBias = p;
    for (const t of this.stones) t.deep = this.quality === 'ultra';
  }

  crystal(color: Color3, glow = 1): Material {
    const key = `${color.toHexString()}|${glow}`;
    let m = this.crystals.get(key);
    if (!m) {
      m = new PBRMaterial('crystal' + key, this.ctx.scene);
      m.maxSimultaneousLights = 8;
      m.metallic = 0;
      m.roughness = 0.07;
      m.indexOfRefraction = 2;
      m.albedoColor = color.scale(0.25);
      m.emissiveColor = color.clone();
      m.emissiveIntensity = glow * 1.6;
      if (this.textures) new CrystalPlugin(m, this.textures.noise());
      this.crystals.set(key, m);
    }
    return m;
  }

  setQuality(q: Quality): void {
    this.quality = q;
    const bank = this.textures;
    if (!bank) return;
    for (const [n, m] of this.mats) { this.applyParallax(n, m); this.applyTier(n, m, false); }
    for (const [n, m] of this.distant) this.applyTier(n, m, true);
    this.ready = bank.generateAll(q);
  }

  dispose(): void {
    if (this.textures) this.textures.onSet = null;
    for (const m of this.mats.values()) m.dispose();
    for (const m of this.distant.values()) m.dispose();
    for (const m of this.crystals.values()) m.dispose();
    this.mats.clear(); this.crystals.clear();
  }
}
