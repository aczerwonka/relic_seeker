import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { Material } from '@babylonjs/core/Materials/material';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';

/** Gentle sway of foliage. Vertex colour alpha stores 1 - weight in metres. */
export class WindPlugin extends MaterialPluginBase {
  static readonly NAME = 'FoliageWind';
  constructor(material: Material) {
    super(material, WindPlugin.NAME, 220, { FOLIAGEWIND: false });
    this._enable(true);
  }
  override getClassName(): string { return 'WindPlugin'; }
  override prepareDefines(defines: Record<string, unknown>): void { defines.FOLIAGEWIND = true; }
  override getUniforms(): { ubo: { name: string; size: number; type: string }[]; vertex: string } {
    return { ubo: [{ name: 'windTime', size: 1, type: 'float' }], vertex: '#ifdef FOLIAGEWIND\nuniform float windTime;\n#endif\n' };
  }
  override bindForSubMesh(ubo: UniformBuffer): void {
    ubo.updateFloat('windTime', (performance.now() / 1000) % 1000);
  }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type !== 'vertex') return null;
    return {
      CUSTOM_VERTEX_UPDATE_WORLDPOS: `
#if defined(FOLIAGEWIND) && defined(VERTEXCOLOR)
{
  float w = 1. - color.a;
#ifdef INSTANCESCOLOR
  if (instanceColor.a > 1.5) { // grass far away sinks into the ground instead of popping
    float far = distance(worldPos.xz, vEyePosition.xz);
    worldPos.y -= .5 * smoothstep(20., 33., far);
  }
#endif
  float ph = worldPos.x * .7 + worldPos.z * .9 + worldPos.y * .5;
  worldPos.x += w * (.11 * sin(windTime * 1.1 + ph) + .035 * sin(windTime * 3.7 + ph * 3.1));
  worldPos.z += w * (.08 * sin(windTime * .9 + ph * 1.3) + .03 * sin(windTime * 4.3 + ph * 2.7));
}
#endif`,
    };
  }
}
