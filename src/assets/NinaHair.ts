// Hair keeps its sheen soft: a hard cave light would otherwise burn white patches into the smooth anisotropic sheet.
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';

export class HairPlugin extends MaterialPluginBase {
  constructor(m: PBRMaterial) { super(m, 'NinaHair', 190, {}, true, true); }
  override getClassName(): string { return 'NinaHairPlugin'; }
  override getCustomCode(type: string): Record<string, string> | null {
    return type !== 'fragment' ? null : {
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        #ifdef SPECULARTERM
        finalSpecularScaled *= mix(vec3(1.0), clamp(surfaceAlbedo * 6.0, 0.0, 1.0), 0.4) / (1.0 + 2.0 * max(finalSpecularScaled.r, max(finalSpecularScaled.g, finalSpecularScaled.b)));
        #endif
        #ifdef REFLECTION
        finalRadianceScaled /= 1.0 + 6.0 * max(finalRadianceScaled.r, max(finalRadianceScaled.g, finalRadianceScaled.b));
        #endif
      `,
    };
  }
}
