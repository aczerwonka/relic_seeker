import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorusKnot } from '@babylonjs/core/Meshes/Builders/torusKnotBuilder';
import type { Ctx, MatName, Quality, ZoneId } from '../src/core/contracts';
import { MAT_NAMES, TextureBank } from '../src/assets/ProceduralTextures';
import { Materials } from '../src/assets/ProceduralMaterials';
import { createEnvironment } from '../src/core/Environment';
import { createPipeline } from '../src/core/RenderPipeline';
import { LightPool } from '../src/core/LightPool';

const quality = (new URLSearchParams(location.search).get('q') ?? 'balanced') as Quality;
const engine = new Engine(document.getElementById('c') as HTMLCanvasElement, false, { preserveDrawingBuffer: true, stencil: false }, false);
const scene = new Scene(engine);
const ctx: Ctx = { scene, quality, headless: false };
const cam = new FreeCamera('cam', new Vector3(0, 2, -10), scene);
cam.minZ = 0.1; cam.maxZ = 600; cam.fov = 0.9;

const bank = new TextureBank(scene);
const mats = new Materials(ctx, bank);
const env = createEnvironment(ctx);
const pipe = createPipeline(ctx, cam);
const pool = new LightPool(scene, quality);

/** box with metre/4 UVs, origin bottom centre */
function box(w: number, h: number, d: number, x: number, y: number, z: number, mat: MatName, rot = 0): Mesh {
  const p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [];
  const face = (o: Vector3, u: Vector3, v: Vector3, nn: Vector3): void => {
    const b = p.length / 3, lu = u.length() / 4, lv = v.length() / 4;
    for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const q = o.add(u.scale(a)).add(v.scale(c)); p.push(q.x, q.y, q.z); n.push(nn.x, nn.y, nn.z); uv.push(a * lu, c * lv);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const X = w / 2, Z = d / 2, V = (a: number, b: number, c: number): Vector3 => new Vector3(a, b, c);
  face(V(-X, 0, -Z), V(w, 0, 0), V(0, h, 0), V(0, 0, -1));
  face(V(X, 0, Z), V(-w, 0, 0), V(0, h, 0), V(0, 0, 1));
  face(V(X, 0, -Z), V(0, 0, d), V(0, h, 0), V(1, 0, 0));
  face(V(-X, 0, Z), V(0, 0, -d), V(0, h, 0), V(-1, 0, 0));
  face(V(-X, h, -Z), V(w, 0, 0), V(0, 0, d), V(0, 1, 0));
  face(V(-X, 0, Z), V(w, 0, 0), V(0, 0, -d), V(0, -1, 0));
  const vd = new VertexData(); vd.positions = p; vd.normals = n; vd.uvs = uv; vd.indices = idx;
  const m = new Mesh('box', scene); vd.applyToMesh(m);
  m.position.set(x, y, z); m.rotation.y = rot; m.material = mats.get(mat); m.receiveShadows = true;
  env.addShadowCaster(m);
  return m;
}
function ball(x: number, y: number, z: number, r: number, mat: MatName): void {
  const m = CreateSphere('s', { diameter: r * 2, segments: 24 }, scene);
  const uv = m.getVerticesData('uv')!; // roughly metric
  for (let i = 0; i < uv.length; i += 2) { uv[i] *= (Math.PI * 2 * r) / 4; uv[i + 1] *= (Math.PI * r) / 4; }
  m.setVerticesData('uv', uv);
  m.position.set(x, y, z); m.material = mats.get(mat); m.receiveShadows = true; env.addShadowCaster(m);
}

const SETS: Partial<Record<ZoneId, { z: number; floor: MatName; walls: MatName[]; small: MatName[] }>> = {
  1: { z: 0, floor: 'paving', walls: ['sandstone', 'relief', 'mossStone', 'cliff'], small: ['gold', 'bronze', 'sandstone', 'iron', 'wood', 'steel'] },
  2: { z: 100, floor: 'wetStone', walls: ['caveRock', 'wetStone', 'mossStone', 'caveRock'], small: ['bronze', 'gold', 'wetStone', 'iron', 'wood', 'steel'] },
  3: { z: 190, floor: 'templeFloor', walls: ['templeStone', 'relief', 'templeStone', 'relief'], small: ['gold', 'bronze', 'templeStone', 'steel', 'iron', 'gold'] },
  4: { z: 284, floor: 'sanctum', walls: ['sanctum', 'relief', 'sanctum', 'sandstone'], small: ['gold', 'bronze', 'sanctum', 'iron', 'steel', 'dirt'] },
  5: { z: 440, floor: 'paving', walls: ['sandstone', 'relief', 'mossStone', 'cliff'], small: ['gold', 'bronze', 'sandstone', 'iron', 'wood', 'steel'] },
};
const flame = new Color3(1, 0.5, 0.16);
for (const k of [1, 2, 3, 4] as ZoneId[]) {
  const s = SETS[k]!, z = s.z;
  box(26, 1, 26, 0, -1, z, s.floor);
  s.walls.forEach((w, i) => box(4, k === 4 ? 3 : 6, 1, -6 + i * 4, 0, z + (k === 4 ? -9 : 7) + (i % 2) * 0.25, w));
  box(1, 6, 9, -9, 0, z + 2, s.walls[0]);
  for (let i = 0; i < 3; i++) box(1.1, 5, 1.1, 6.5, 0, z - 6 + i * 4, s.walls[i % 2 ? 1 : 0]);
  s.small.forEach((m, i) => { box(1.1, 0.9, 1.1, -5 + i * 2, 0, z + 2.2, m, 0.35); ball(-5 + i * 2, 1.45, z + 2.2, 0.55, m); });
  const kn = CreateTorusKnot('k', { radius: 0.45, tube: 0.16, radialSegments: 96, tubularSegments: 20 }, scene);
  kn.position.set(3.4, 0.9, z - 1.6); kn.material = mats.get('gold'); env.addShadowCaster(kn); kn.receiveShadows = true;
  const cr = CreateSphere('cr', { diameter: 0.8, segments: 2 }, scene); cr.convertToFlatShadedMesh();
  cr.position.set(-3.4, 1, z - 1.6); cr.scaling.y = 1.6; cr.material = mats.crystal(new Color3(0.1, 0.75, 1), 1);
  if (k === 2) { // roof with holes
    box(26, 1, 10, 0, 7, z + 8, 'caveRock'); box(26, 1, 9, 0, 7, z - 6, 'caveRock'); box(12, 1, 4.5, -7, 7, z + 0.75, 'caveRock'); box(10, 1, 4.5, 8, 7, z + 0.75, 'caveRock');
    box(1, 8, 26, -13, 0, z, 'caveRock'); box(1, 8, 26, 13, 0, z, 'caveRock'); box(26, 8, 1, 0, 0, z + 13, 'caveRock'); box(26, 8, 1, 0, 0, z - 13, 'caveRock');
  }
  pool.add({ position: new Vector3(-7.4, 2.6, z + 4.5), color: flame, intensity: 40, range: 14, flicker: 0, enabled: true });
  pool.add({ position: new Vector3(4.6, 2.2, z + 5.2), color: flame, intensity: 40, range: 14, flicker: 0, enabled: true });
}
// sample board: every material as a 4 m panel, far from the zones but inside zone 1
MAT_NAMES.forEach((n, i) => {
  const m = box(4, 4, 0.4, -10 + (i % 6) * 4.15, Math.floor(i / 6) * 4.15, -50, n);
  if (n === 'leaf') m.receiveShadows = false;
});
box(30, 1, 14, 0, -1, -56, 'dirt');

type Shot = { zone: ZoneId; pos: [number, number, number]; at: [number, number, number] };
const api = {
  ready: false, timings: {} as Record<string, number>, ms: 0, wait: 0, stuck: [] as string[],
  gl: () => { const g = (engine as unknown as { _gl: WebGL2RenderingContext })._gl; const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) as string : '?'; },
  async shot(s: Shot): Promise<number> {
    env.goTo(s.zone, 0);
    cam.position.set(...s.pos); cam.setTarget(new Vector3(...s.at));
    const t0 = performance.now();
    while (!scene.isReady() && performance.now() - t0 < 25000) await new Promise((r) => setTimeout(r, 50));
    api.wait = Math.round(performance.now() - t0);
    if (!scene.isReady()) api.stuck = scene.meshes.filter((m) => m.isEnabled() && !m.isReady(true)).map((m) => m.name + ':' + m.material?.name);
    let ms = 0;
    for (let i = 0; i < 6; i++) {
      const t = performance.now();
      env.update(0.2, cam); pool.update(0.2, cam.position); scene.render();
      const g = (engine as unknown as { _gl: WebGL2RenderingContext })._gl; g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4));
      ms = performance.now() - t;
      await new Promise((r) => setTimeout(r, 0));
    }
    return Math.round(ms);
  },
  env, pipe, mats, scene, engine, cam, pool, bank,
};
(window as unknown as { gfx: typeof api }).gfx = api;
void bank.generateAll(quality).then(() => { api.timings = bank.timings; api.ms = bank.lastMs; api.ready = true; });
