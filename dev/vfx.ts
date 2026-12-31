import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { SUN_DIR, createEnvironment } from '../src/core/Environment';
import { createPipeline } from '../src/core/RenderPipeline';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { LightPool } from '../src/core/LightPool';
import type { Ctx, Fx, Quality, ZoneId } from '../src/core/contracts';
import { createFx, mulberry } from '../src/shaders/Fx';
import { createWater } from '../src/shaders/WaterShader';
import { createWaterfall } from '../src/shaders/WaterfallShader';
import { createGodRay } from '../src/shaders/GodRaysShader';
import { createFire } from '../src/shaders/FireShader';

const q = new URLSearchParams(location.search), kind = q.get('scene') ?? 'pool', quality = (q.get('q') ?? 'ultra') as Quality;
const engine = new Engine(document.getElementById('c') as HTMLCanvasElement, true, { preserveDrawingBuffer: true, stencil: true });
const scene = new Scene(engine);
scene.useConstantAnimationDeltaTime = true;
scene.clearColor = new Color4(0, 0, 0, 1);
const cam = new FreeCamera('cam', new Vector3(0, 3, -14), scene);
cam.fov = 0.95; cam.minZ = 0.1; cam.maxZ = 400;
const ctx: Ctx = { scene, quality, headless: false }, pool = new LightPool(scene, quality);
const dark = kind !== 'pool';

const env = createEnvironment(ctx);
env.goTo((dark ? 2 : 1) as ZoneId, 0);
if (kind === 'fx') env.goTo(3, 0);
const zoneArg = Number(q.get('zone')) || 0;
if (zoneArg) env.goTo(zoneArg as ZoneId, 0);

function stone(name: string, base: [number, number, number], rough: number, blocks: boolean): PBRMaterial {
  const t = new DynamicTexture(name, 512, scene, true), g = t.getContext() as unknown as CanvasRenderingContext2D, r = mulberry(name.length * 77);
  g.fillStyle = `rgb(${base.join()})`; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const k = r() * 60 - 34, s = 1 + r() * 9; g.fillStyle = `rgba(${base.map((b) => Math.round(b + k)).join()},.16)`; g.fillRect(r() * 512, r() * 512, s, s); }
  if (blocks) for (let y = 0; y < 4; y++) for (let x = -1; x < 3; x++) { const X = x * 200 + (y % 2) * 90, k = r() * 26 - 13; g.fillStyle = `rgba(${k > 0 ? '255,230,190' : '0,0,0'},${Math.abs(k) / 100})`; g.fillRect(X, y * 128, 200, 128); g.strokeStyle = 'rgba(20,14,8,.75)'; g.lineWidth = 5; g.strokeRect(X, y * 128, 200, 128); }
  t.update();
  const m = new PBRMaterial(name, scene);
  m.albedoTexture = t; m.metallic = 0; m.roughness = rough; m.maxSimultaneousLights = 8;
  return m;
}
const wall = stone('sand', [186, 152, 108], 0.9, true), rock = stone('cliffy', dark ? [70, 74, 80] : [140, 118, 94], dark ? 0.42 : 0.92, false), floor = stone('floorst', dark ? [72, 76, 82] : [170, 146, 110], dark ? 0.4 : 0.85, true);
const bronze = new PBRMaterial('br', scene); bronze.albedoColor = new Color3(0.32, 0.17, 0.07); bronze.metallic = 0.8; bronze.roughness = 0.45; bronze.maxSimultaneousLights = 8;
const add = (m: Mesh, mat: PBRMaterial, cast = true) => { m.material = mat; m.receiveShadows = true; if (cast) env.addShadowCaster(m); m.freezeWorldMatrix(); return m; };
const box = (x: number, y: number, z: number, w: number, h: number, d: number, mat: PBRMaterial) => {
  const m = CreateBox('b', { width: w, height: h, depth: d }, scene), p = m.getVerticesData(VertexBuffer.PositionKind)!, n = m.getVerticesData(VertexBuffer.NormalKind)!, uv: number[] = [];
  for (let i = 0; i < p.length; i += 3) uv.push((Math.abs(n[i]) > 0.5 ? p[i + 2] : p[i]) / 4, (Math.abs(n[i + 1]) > 0.5 ? p[i + 2] : p[i + 1]) / 4);
  m.setVerticesData(VertexBuffer.UVKind, uv);
  m.position.set(x, y, z);
  return add(m, mat);
};
/** rough rock face looking at -z, with an optional notch for the fall */
const cliff = (x: number, z: number, w: number, h: number, rotY: number, notch: number, ny = 0) => {
  const nx = 60, nh = 40, pos: number[] = [], uv: number[] = [], idx: number[] = [], nor: number[] = [];
  const f = (a: number, b: number) => Math.sin(a * 0.9 + b * 0.35) * 0.6 + Math.sin(a * 2.3 - b * 1.3 + 2) * 0.3 + Math.sin(b * 3.1 + a * 0.4) * 0.28 + Math.abs(Math.sin(a * 0.45 + 1 + b * 0.1)) * 1.4;
  for (let j = 0; j <= nh; j++) for (let i = 0; i <= nx; i++) {
    const X = (i / nx - 0.5) * w, k = Math.min(1, Math.max(0, (Math.abs(X) - notch) / 1.5)), Y = (j / nh) * (h + (notch ? (k - 1) * (h - ny) : 0) + Math.sin(X * 1.1) * 0.6 * k);
    pos.push(X, Y, -f(X, Y) * (notch ? 0.25 + 0.75 * k : 1)); uv.push(X / 4, Y / 4);
  }
  for (let j = 0; j < nh; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, b + 1, b, a, a + 1, b + 1); }
  VertexData.ComputeNormals(pos, idx, nor);
  const m = new Mesh('cliff', scene), vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.normals = nor; vd.uvs = uv; vd.applyToMesh(m);
  m.position.set(x, -2, z); m.rotation.y = rotY;
  return add(m, rock);
};
const brazier = (x: number, y: number, z: number, s: number) => { const b = CreateCylinder('bowl', { height: s * 0.9, diameterTop: s * 2.7, diameterBottom: s * 0.9, tessellation: 24 }, scene); b.position.set(x, y - s * 0.4, z); add(b, bronze); const l = CreateCylinder('leg', { height: 1, diameter: s * 0.5 }, scene); l.position.set(x, y - s * 0.8 - 0.5, z); add(l, bronze); };

const ticks: ((dt: number) => void)[] = [], owned: { setQuality(q: Quality): void }[] = [];
const own = <T extends { update(dt: number): void; setQuality(q: Quality): void }>(o: T): T => { ticks.push((d) => o.update(d)); owned.push(o); return o; };
let fx: Fx | null = null, water: ReturnType<typeof createWater> | null = null;
const fire = (x: number, y: number, z: number, size: number, lit = true) => { const f = createFire(ctx, pool, { position: new Vector3(x, y, z), size, lit, smoke: true }); return own(f); };

if (kind === 'pool') {
  box(0, -2.25, 6, 22, 0.5, 22, floor);
  box(0, -0.7, -9.5, 60, 1.9, 9, floor); box(-15.5, -0.7, 6, 9, 1.9, 22, floor); box(15.5, -0.7, 6, 9, 1.9, 22, floor);
  cliff(0, 18.4, 60, 24, 0, 3.6, 18); cliff(-19, 4, 40, 15, -Math.PI / 2, 0); cliff(21, 6, 40, 20, Math.PI / 2, 0);
  for (const [x, z, h] of [[-7, 1, 5], [7, 4, 2.6], [-8.5, 9, 6.5]] as const) { const c = CreateCylinder('col', { height: h + 2, diameter: 1.3, tessellation: 20 }, scene); c.position.set(x, h / 2 - 1, z); add(c, wall); }
  box(3, -1.3, 2, 2.4, 1.5, 2, wall);
  water = createWater(ctx, { center: new Vector3(0, 0, 6), width: 22, depth: 22, shape: 'rect', shallow: new Color3(0.1, 0.42, 0.4), deep: new Color3(0.012, 0.1, 0.13), bedDepth: 2, foamSpots: [{ x: 0, z: 15.6, r: 6 }, { x: -7, z: 1, r: 1.1 }, { x: 7, z: 4, r: 1.1 }, { x: -8.5, z: 9, r: 1.1 }], shoreFoam: true, planarReflection: true });
  own(water);
  const wf = createWaterfall(ctx, { top: new Vector3(0, 16, 17.2), out: new Vector3(0, 0, -1), width: 7, height: 16 });
  own(wf);
  brazier(-6, 1.6, -6.5, 0.35); fire(-6, 1.6, -6.5, 0.35);
  fx = createFx(ctx, pool); fx.setAmbient((Number(q.get('zone')) || 1) as ZoneId);
} else if (kind === 'cave') {
  box(0, -1.6, 10, 60, 0.4, 60, floor);
  box(-11, -0.4, 10, 14, 2, 60, floor); box(11, -0.4, 10, 14, 2, 60, floor);
  cliff(0, 34, 60, 22, 0, 0); cliff(-15, 10, 60, 22, -Math.PI / 2, 0); cliff(15, 10, 60, 22, Math.PI / 2, 0);
  // roof with three real openings under the shafts
  const holes = [[1.5, 6, 0.9], [-3.5, 14, 1.3], [4, 22, 1.7]];
  let z0 = -20;
  for (const [x, z, r] of holes) {
    box(0, 17, (z0 + z - r) / 2, 60, 1, z - r - z0, rock);
    box((x - r - 30) / 2, 17, z, x - r + 30, 1, r * 2, rock); box((x + r + 30) / 2, 17, z, 30 - x - r, 1, r * 2, rock);
    z0 = z + r;
  }
  box(0, 17, (z0 + 40) / 2, 60, 1, 40 - z0, rock);
  water = createWater(ctx, { center: new Vector3(0, 0, 10), width: 8, depth: 50, shape: 'rect', shallow: new Color3(0.05, 0.2, 0.24), deep: new Color3(0.004, 0.03, 0.045), bedDepth: 1.4, flow: { x: 0, z: -1.3 }, shoreFoam: true, emissive: 0.02, foamSpots: [{ x: 0, z: 29, r: 4 }], planarReflection: q.get('mirror') === '1' });
  own(water);
  const wf = createWaterfall(ctx, { top: new Vector3(0, 11, 32), out: new Vector3(0, 0, -1), width: 5, height: 11 });
  own(wf);
  for (const [x, z, l, r] of [[-3.5, 14, 17, 1.1], [4, 22, 17, 1.5], [1.5, 6, 17, 0.75]] as const) { const g = createGodRay(ctx, { from: new Vector3(x, 16.6, z), dir: SUN_DIR[2], length: l, radiusTop: r, radiusBottom: r * 1.5, color: new Color3(0.6, 0.8, 1), intensity: 0.7 }); own(g); }
  for (const [x, z] of [[-5.6, 8], [5.6, 14], [-5.6, 24]] as const) { brazier(x, 1.75, z, 0.35); fire(x, 1.75, z, 0.35); }
  brazier(8, 1.8, 20, 0.8); fire(8, 1.8, 20, 0.8); fire(-7.5, 2.4, 3, 0.08); fire(5.2, 1.4, 5, 0.35, false);
  fx = createFx(ctx, pool); fx.setAmbient((Number(q.get('zone')) || 2) as ZoneId);
} else {
  box(0, -0.25, 6, 60, 0.5, 40, floor); box(0, 5, 14, 60, 12, 1, wall);
  fx = createFx(ctx, pool);
  for (const [i, s] of [0.08, 0.35, 0.8].entries()) { const x = -7 + i * 3; brazier(x, 1.2, 0, s); fire(x, 1.2, 0, s); }
  fire(1.2, 1.2, 0, 0.35, false);
}

createPipeline(ctx, cam);

const step = (n: number, dt = 1 / 60) => { for (let i = 0; i < n; i++) { pool.update(dt, cam.position); env.update(dt, cam); for (const t of ticks) t(dt); fx?.update(dt, cam); scene.render(); } };
const api = {
  ready: false, scene,
  look(p: number[], t: number[]) { cam.position.fromArray(p); cam.setTarget(Vector3.FromArray(t)); },
  step, warm(n: number) { for (let i = 0; i < n; i++) for (const t of ticks) t(1 / 60); },
  quality(v: Quality) { for (const o of owned) o.setQuality(v); env.setQuality(v); pool.setQuality(v); fx?.setQuality(v); },
  ripple: (x: number, z: number, s: number) => water?.ripple(x, z, s),
  fx: (name: 'dust' | 'splash' | 'shatter' | 'impact' | 'muzzle' | 'goldBurst' | 'pickup', at: number[], a?: number | number[]) => {
    const v = Vector3.FromArray(at);
    if (name === 'dust' || name === 'splash') fx![name](v, a as number);
    else if (name === 'shatter') fx!.shatter(v, Color3.FromArray(a as number[]));
    else if (name === 'impact' || name === 'muzzle') fx![name](v, Vector3.FromArray(a as number[]));
    else fx![name](v);
  },
  ms(n: number) { const gl = engine._gl, px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); sync(); const t = performance.now(); step(n); sync(); return (performance.now() - t) / n; },
};
(window as unknown as { __vfx: typeof api }).__vfx = api;
api.look([0, 3, -14], [0, 4, 10]);
const boot = (n: number) => { step(1); if (n > 2 && scene.isReady(false)) api.ready = true; else setTimeout(boot, 60, n + 1); };
boot(0);
