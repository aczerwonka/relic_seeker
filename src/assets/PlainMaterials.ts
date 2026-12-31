// Consoles: the physically based shaders are too much for the shader translator of Edge on Xbox. Every PBR material gets a twin with Babylon's
// small classic shader, taught to work in linear light so that colours, tone mapping and fog stay what they were.
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Material } from '@babylonjs/core/Materials/material';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import { StonePlugin } from './StonePlugin';
import { WindPlugin } from './props/wind';

/** Same maths as the PBR path: textures to linear, no clamp at white, emission not multiplied by the texture. */
class LinearPlugin extends MaterialPluginBase {
  constructor(m: Material) { super(m, 'LinearLight', 100, { LINEARLIGHT: false }); this._enable(true); }
  override getClassName(): string { return 'LinearPlugin'; }
  override prepareDefines(d: Record<string, unknown>): void { d.LINEARLIGHT = true; }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_UPDATE_ALPHA: 'baseColor.rgb=toLinearSpace(baseColor.rgb);',
      '!vec3 finalDiffuse=clamp\\(diffuseBase\\*diffuseColor\\+emissiveColor\\+vAmbientColor,0\\.0,1\\.0\\)\\*baseColor\\.rgb;': 'vec3 finalDiffuse=diffuseBase*diffuseColor*baseColor.rgb+emissiveColor;',
      CUSTOM_FRAGMENT_BEFORE_FOG: 'color.rgb=toGammaSpace(max(color.rgb,vec3(0.)));',
    };
  }
}

function twin(p: PBRMaterial): StandardMaterial {
  const m = new StandardMaterial(p.name + '_plain', p.getScene()), stone = p.pluginManager?.getPlugin<StonePlugin>('WorldStone'), metal = /^(gold|bronze|iron|steel)|nina_metal|mirrorGlass/.test(p.name);
  m.diffuseTexture = p.albedoTexture; m.diffuseColor = p.albedoColor.scale(metal ? 0.8 : 1);
  m.specularColor = metal ? p.albedoColor.scale(0.5) : Color3.Black(); m.specularPower = 28;
  if (/^crystal/.test(p.name)) { m.specularColor = new Color3(0.5, 0.5, 0.5); m.specularPower = 60; }
  m.useSpecularOverAlpha = false;
  m.opacityTexture = p.opacityTexture;
  if (stone && !p.name.endsWith('Far')) m.bumpTexture = p.bumpTexture;
  if (p.useAlphaFromAlbedoTexture && p.albedoTexture) { p.albedoTexture.hasAlpha = true; m.useAlphaFromDiffuseTexture = true; }
  m.transparencyMode = p.transparencyMode; m.alphaCutOff = p.alphaCutOff; m.alpha = p.alpha; m.alphaMode = p.alphaMode;
  m.backFaceCulling = p.backFaceCulling; m.twoSidedLighting = p.twoSidedLighting; m.zOffset = p.zOffset; m.disableDepthWrite = p.disableDepthWrite; m.forceDepthWrite = p.forceDepthWrite;
  m.maxSimultaneousLights = p.name.endsWith('Far') ? 2 : 4;
  new LinearPlugin(m);
  stone?.cloneFor(m);
  if (p.pluginManager?.getPlugin(WindPlugin.NAME)) new WindPlugin(m);
  return m;
}

/** From now on nothing is drawn with a PBR material, not even one assigned later. */
export function usePlainMaterials(scene: Scene): void {
  const twins = new Map<Material, StandardMaterial>();
  const swap = (): void => {
    for (const m of scene.meshes) {
      const p = m.material;
      if (!(p instanceof PBRMaterial)) continue;
      let t = twins.get(p);
      if (!t) { const made = (t = twin(p)); twins.set(p, made); p.onDisposeObservable.addOnce(() => { twins.delete(p); made.dispose(); }); }
      m.material = t;
    }
    for (const [p, t] of twins) { const b = p as PBRMaterial; b.emissiveColor.scaleToRef(b.emissiveIntensity, t.emissiveColor); t.alpha = b.alpha; }
  };
  swap();
  scene.onBeforeRenderObservable.add(swap, undefined, true);
}
