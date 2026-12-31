import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import type { Scene } from '@babylonjs/core/scene';

/** meshes sharing this key share a shader */
export const shaderKey = (m: AbstractMesh): string => {
  const thin = (m as Mesh).thinInstanceCount > 0;
  return [m.material?.uniqueId ?? '-', ((m as Mesh).geometry?.getVerticesDataKinds() ?? []).sort().join(), m.skeleton ? 's' : '', thin ? 't' : '', m.receiveShadows ? 'r' : '', m.hasVertexAlpha ? 'a' : ''].join('|');
};

/** triangles one draw of the mesh takes. Not getTotalIndices(): that is 0 once the copy in main memory is gone */
const weight = (m: AbstractMesh): number => ((m.subMeshes ?? []).reduce((n, s) => n + s.indexCount, 0) / 3) * Math.max(1, (m as Mesh).thinInstanceCount || 1);

/**
 * Compiles shaders a few at a time and lets the card finish in between. Direct3D translates a shader when it is first drawn;
 * all of them in one frame block the graphics process for so long that Edge on Xbox kills it.
 */
export class Warmup {
  private readonly seen = new Set<string>();
  private batch = 1;
  private count = 0;
  constructor(private scene: Scene, private rest: () => Promise<void>, /** shaders in one go at most */ private most = 8, private tell?: (what: string) => void) {}

  /** draws one mesh of every kind that is enabled now and was not drawn before */
  async run(): Promise<void> {
    const { scene } = this, todo: AbstractMesh[] = [];
    for (const m of scene.meshes) {
      if (!m.isEnabled() || !m.isVisible || !m.material || !m.subMeshes?.length || !m.getTotalVertices()) continue;
      const k = shaderKey(m);
      if (!this.seen.has(k)) { this.seen.add(k); todo.push(m); }
    }
    await this.staged(async (draw) => {
      this.tell?.('proba-obraz');
      draw([]); // post-processing alone
      await this.rest();
      for (let i = 0; i < todo.length;) {
        const list = todo.slice(i, i + this.batch), t0 = performance.now();
        i += list.length;
        this.tell?.(`proba-${++this.count}-${list.map((m) => m.material!.name.slice(0, 40)).join('+')}`);
        while (list.some((m) => !m.isDisposed() && !m.isReady(true)) && performance.now() - t0 < 20_000) await new Promise<void>((r) => setTimeout(r, 4));
        draw(list);
        await this.rest();
        const ms = performance.now() - t0;
        this.batch = ms < 120 ? Math.min(this.most, this.batch * 2) : ms > 400 ? 1 : this.batch;
      }
    });
  }

  /** draws all of these once in small groups: the driver converts a buffer at its first use, hundreds in one frame hang the card */
  async touch(meshes: readonly AbstractMesh[]): Promise<void> {
    const todo = meshes.filter((m) => m.isEnabled() && m.isVisible && m.material && m.subMeshes?.length && m.getTotalVertices());
    await this.staged(async (draw) => {
      let told = 0;
      for (let i = 0; i < todo.length;) {
        const list: AbstractMesh[] = [], t0 = performance.now();
        for (let tris = 0; i < todo.length && list.length < 10 && tris < 80_000; i++) { list.push(todo[i]); tris += weight(todo[i]); }
        draw(list);
        await this.rest();
        if (i / todo.length >= told / 4) this.tell?.(`rysowanie-${i}z${todo.length}-${told++}`);
        const ms = performance.now() - t0;
        if (ms > 500) this.tell?.(`wolno-${Math.round(ms)}ms-${list.map((m) => m.name.slice(0, 24)).join('+')}`);
      }
    });
  }

  /** the same for shadows: every caster in reach, a few at a time */
  async shadows(): Promise<void> {
    await this.staged(async (draw) => {
      if (!this.cast.size) return;
      for (let from = 0, more = true; more; from = this.next) {
        more = false; this.next = from;
        for (const [map, pick] of this.cast) map.getCustomRenderList = (layer, list, n) => {
          const every = (pick ? pick(layer, list, n) : list) ?? list ?? [], out: AbstractMesh[] = [];
          let i = from;
          for (let tris = 0; i < every.length && out.length < 10 && tris < 80_000; i++) { out.push(every[i]); tris += weight(every[i]); }
          if (i < every.length) more = true;
          this.next = Math.max(this.next, from + 1, i);
          return out;
        };
        draw([]);
        await this.rest();
      }
      this.tell?.('cienie');
    });
  }
  private next = 0;
  /** shadow maps and how they choose what to draw; while a stage is prepared they stay empty */
  private cast = new Map<RenderTargetTexture, RenderTargetTexture['getCustomRenderList']>();
  /** while `work` runs the scene consists only of what it draws */
  private async staged(work: (draw: (list: AbstractMesh[]) => void) => Promise<void>): Promise<void> {
    const { scene } = this, candidates = scene.getActiveMeshCandidates, lod = scene.customLODSelector;
    let now: AbstractMesh[] = [];
    for (const l of scene.lights) { const m = l.getShadowGenerator()?.getShadowMap(); if (m) { this.cast.set(m, m.getCustomRenderList); m.getCustomRenderList = () => []; } }
    scene.getActiveMeshCandidates = () => ({ data: now, length: now.length });
    scene.customLODSelector = (m) => m;
    try {
      await work((list) => {
        const always = list.map((m) => m.alwaysSelectAsActiveMesh);
        for (const m of list) m.alwaysSelectAsActiveMesh = true;
        now = list;
        scene.render();
        list.forEach((m, k) => { m.alwaysSelectAsActiveMesh = always[k]; });
      });
    } finally {
      scene.getActiveMeshCandidates = candidates;
      scene.customLODSelector = lod;
      for (const [m, pick] of this.cast) m.getCustomRenderList = pick;
      this.cast.clear();
    }
  }
}
