import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Ctx, MatName, Quality, ZoneId } from '../src/core/contracts';
import { TextureBank } from '../src/assets/ProceduralTextures';
import { Materials } from '../src/assets/ProceduralMaterials';
import { createEnvironment, SUN_DIR } from '../src/core/Environment';
import { createPipeline } from '../src/core/RenderPipeline';
import { LightPool } from '../src/core/LightPool';
import { createGodRay } from '../src/shaders/GodRaysShader';
import { mergeByMaterial, Props } from '../src/assets/PropsBuilder';
import { EgyptProps } from '../src/assets/props/egypt';

const quality = (new URLSearchParams(location.search).get('q') ?? 'balanced') as Quality;
const engine = new Engine(document.getElementById('c') as HTMLCanvasElement, false, { preserveDrawingBuffer: true, stencil: false }, false);
const scene = new Scene(engine);
const ctx: Ctx = { scene, quality, headless: false };
const cam = new FreeCamera('cam', new Vector3(0, 2, -10), scene);
cam.minZ = 0.05; cam.maxZ = 600; cam.fov = 0.9;
const bank = new TextureBank(scene), mats = new Materials(ctx, bank), env = createEnvironment(ctx);
createPipeline(ctx, cam);
const pool = new LightPool(scene, quality), P = new Props(ctx, mats), E = new EgyptProps(scene, mats);

type Thing = Mesh | { root: TransformNode; meshes: Mesh[] };
let live: Mesh[] = [], ticks: ((dt: number) => void)[] = [];
const put = <T extends Thing>(t: T, x = 0, y = 0, z = 0, ry = 0): T => {
  const n = 'meshes' in t ? t.root : (t as Mesh), ms = 'meshes' in t ? t.meshes : [t as Mesh];
  n.position.set(x, y, z);
  n.rotation.y = ry;
  for (const m of ms) { m.receiveShadows = true; env.addShadowCaster(m); live.push(m); }
  return t;
};
const lamp = (x: number, y: number, z: number, intensity = 40, range = 14) => pool.add({ position: new Vector3(x, y, z), color: new Color3(1, 0.5, 0.16), intensity, range, flicker: 0, enabled: true });
const floor = (mat: MatName, w = 24, d = 24) => { for (let i = 0; i < w / 4; i++) for (let j = 0; j < d / 4; j++) put(P.block(4, 1, 4, { mat, seed: i * 31 + j }), i * 4 - w / 2 + 2, -0.5, j * 4 - d / 2 + 2); };

const dunes = (y0 = 0) => put(P.terrain({ mat: 'sand', x0: -60, x1: 60, z0: -44, z1: 60, step: 1.5, height: (x, z) => { const q = Math.max(0, Math.hypot(x, z * 0.8) - 16); return y0 + Math.sin(x * 0.11 + z * 0.05) * Math.min(2.4, q * 0.12) + Math.sin(z * 0.17) * Math.min(1, q * 0.06) - 0.02; } }));

const V: Record<string, { zone: ZoneId; build: () => void; cams: Record<string, [number[], number[]]> }> = {
  wild: {
    zone: 1, build: () => {
      put(P.terrain({ mat: 'moss', x0: -30, x1: 30, z0: -20, z1: 24, step: 1.2, height: (x, z) => Math.sin(x * 0.3) * 0.3 + Math.sin(z * 0.4) * 0.3 - 0.3 }), 0, 0, 0);
      put(P.block(12, 8, 2.4, { mat: 'sandstone', seed: 1, ruin: 0.8, moss: 0.3 }), -9, 4, 10);
      put(P.block(8, 10, 8, { mat: 'sandstone', seed: 2, moss: 0.3 }), 5, 5, 12);
      put(P.rock({ w: 12, h: 22, d: 11, mat: 'cliff', seed: 3 }), 17, 9, 14);
      put(P.rock({ w: 4, h: 3, d: 3.4, mat: 'cliff', seed: 5, flatTop: true }), 0, 0.6, 3);
      put(P.block(9, 5, 6, { mat: 'caveRock', seed: 6 }), 10, 1, 1);
      put(P.tree({ height: 14, seed: 4 }), -17, 0, 6);
      put(P.palm({ height: 7, seed: 7 }), -3.4, 0, 6);
      put(P.palm({ height: 5, seed: 9 }), -5, 0, 5);
      for (let i = 0; i < 6; i++) put(P.bush({ size: 1.4, seed: i }), -9 + i * 2.4, 0, 4 + (i % 2));
    }, cams: { wide: [[0, 3, -14], [0, 4, 8]], left: [[-9, 2, -4], [-11, 4, 9]], right: [[6, 3, -8], [10, 4, 9]], wall: [[-7, 2, 4], [-9, 4, 10]] },
  },
  stone: {
    zone: 1, build: () => {
      floor('paving');
      put(P.block(2, 1, 1.5, { mat: 'sandstone', seed: 1 }), -4, 0.5, -1, 0.4);
      put(P.block(1.2, 0.8, 1, { mat: 'sandstone', seed: 2, moss: 0.8, wear: 1 }), -3.8, 1.4, -1, 0.1);
      put(P.column({ height: 6, radius: 0.6, mat: 'sandstone', seed: 3 }), -1, 0, 1);
      put(P.column({ height: 2.2, radius: 0.6, mat: 'sandstone', seed: 4, broken: true }), 1.2, 0, -1);
      put(P.arch({ span: 3, height: 4, depth: 1, thickness: 0.7, mat: 'sandstone' }), 4.5, 0, 2);
      put(P.rock({ w: 2, h: 1.4, d: 1.8, mat: 'cliff', seed: 5 }), -6.5, 0.6, 0.5);
      put(P.rock({ w: 3, h: 1.6, d: 2.4, mat: 'cliff', seed: 6, flatTop: true }), -5, 0.7, 3.5);
      put(P.rubble({ width: 4, depth: 2, count: 40, seed: 1, mat: 'sandstone' }), 2.5, 0, -2.6);
      put(P.pushBlock({ size: 1.4 }), 3.6, 0.7, -1.2, 0.3);
      put(P.pedestal({ height: 1, radius: 0.5 }), 6, 0, -2);
      put(P.foliage({ width: 9, depth: 5, count: 60, seed: 3, kind: 'mixed' }), -5, 0, 4);
      put(P.vines({ width: 3, length: 3.4, count: 14, seed: 3 }), 4.5, 5, 1.4);
    }, cams: { wide: [[0, 2.6, -9.5], [0, 1.8, 1]], left: [[-5, 1.8, -5], [-4, 1, 0]], cap: [[-1.8, 5, -2.2], [-1, 5.2, 1]], right: [[3.6, 1.8, -5.8], [3.4, 1.2, 0]] },
  },
  arcade: {
    zone: 1, build: () => {
      floor('paving');
      for (let i = 0; i < 4; i++) {
        put(P.arch({ span: 3, height: 4.4, depth: 1, thickness: 0.8, mat: 'sandstone', seed: i }), -7.6 + i * 4.6, 0, 5);
        put(P.block(4.6, 1, 1.3, { mat: 'sandstone', seed: 60 + i }), -7.6 + i * 4.6, 5.7, 5);
        put(P.column({ height: 5.2, radius: 0.42, mat: 'sandstone', seed: i }), -9.9 + i * 4.6, 0, 3.6);
        for (let j = 0; j < 4; j++) put(P.block(4.6, 1.8, 0.8, { mat: j === 2 ? 'relief' : 'sandstone', seed: i * 9 + j }), -7.6 + i * 4.6, 0.9 + j * 1.8, 9);
      }
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) put(P.block(1, 1.6, 4, { mat: 'mossStone', seed: i * 7 + j + 200, moss: 0.3 }), 11, 0.8 + j * 1.6, 6 - i * 4);
      put(P.vines({ width: 5, length: 5, count: 24, seed: 3 }), -5, 6.2, 4.3);
      put(P.vines({ width: 3, length: 3, count: 14, seed: 8 }), 5, 6.2, 4.3);
      put(P.statue({ height: 5, mat: 'sandstone', seed: 2 }), 6.2, 0, 0.5, 0.35);
      put(P.foliage({ width: 16, depth: 3, count: 90, seed: 3, kind: 'mixed' }), 0, 0, 3);
      put(P.rubble({ width: 5, depth: 3, count: 50, seed: 1, mat: 'sandstone' }), -2, 0, 0.6);
      put(P.column({ height: 1.6, radius: 0.42, mat: 'sandstone', seed: 8, broken: true }), 1.5, 0, 0.5);
      put(P.cliff({ width: 44, height: 18, depth: 8, mat: 'cliff', seed: 3 }), 0, 0, 16);
    }, cams: { wide: [[-4, 2.4, -8], [1, 2.8, 5]], close: [[-6, 1.8, 0], [-3.5, 3, 5]], cliff: [[-3, 3, -18], [0, 8, 16]] },
  },
  statue: {
    zone: 1, build: () => { floor('paving'); put(P.statue({ height: 8, mat: 'sandstone', seed: 1 }), 0, 0, 0); put(P.sunRelief({ radius: 1.8, mat: 'sandstone' }), 5.5, 2.6, 1, 0.5); put(P.block(3, 5, 0.6, { mat: 'sandstone' }), 5.7, 2.5, 1.6, 0.5); put(P.gate({ width: 6, height: 7, thickness: 0.8 }), -8, 0, 2, -0.35).setOpen(0.0); },
    cams: { front: [[2.5, 2.2, -10], [0, 3.8, 0]], up: [[-1.4, 1.7, -4.2], [0, 6, 0]], bust: [[1.2, 6.6, -3.6], [0, 6.2, 0]], gate: [[-5, 2, -7.5], [-7.4, 3.5, 2]], gateClose: [[-6.4, 3, -1.8], [-7.4, 3.8, 2]], relief: [[3.6, 2.4, -3.2], [5.5, 2.6, 1]] },
  },
  cave: {
    zone: 2, build: () => {
      const holes = [{ x: 5, z: 8, r: 2.4 }, { x: -12, z: -8, r: 1.9 }];
      put(P.caveShell({ width: 52, depth: 56, height: 14, seed: 5, holes, doors: [{ side: 's', at: 0, width: 5, height: 5 }, { side: 'n', at: 8, width: 4, height: 4.5 }] }));
      for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) put(P.block(7, 1, 7, { mat: 'caveRock', seed: i * 9 + j }), i * 7 - 28, -0.5, j * 7 - 28);
      put(P.tunnel({ width: 4, height: 4.5, length: 12, mat: 'caveRock', seed: 1 }), 8, 0, 31);
      put(P.rock({ w: 4, h: 2.4, d: 3, mat: 'caveRock', seed: 3 }), -3, 0.9, 2);
      put(P.rock({ w: 3, h: 1.6, d: 3, mat: 'caveRock', seed: 9, flatTop: true }), 6, 0.8, 5);
      put(P.stalactite({ length: 2.6, radius: 0.7, seed: 4 }), -6, 0, 4).rotation.x = Math.PI;
      for (const h of holes) createGodRay(ctx, { from: new Vector3(h.x, 14.5, h.z), dir: SUN_DIR[2], length: 17, radiusTop: h.r, radiusBottom: h.r * 1.3, color: new Color3(0.7, 0.85, 1), intensity: 0.8 });
      lamp(-20, 4, 12, 160, 30); lamp(12, 4, 24, 160, 30); lamp(-6, 5, -14, 160, 30); lamp(20, 5, 0, 160, 30);
    }, cams: { wide: [[-2, 2.2, -22], [2, 5, 10]], up: [[0, 1.8, -2], [5, 12, 8]], door: [[6, 2, 13], [8, 2.8, 28]], wall: [[14, 2, -8], [26, 5, 2]], wire: [[0, 1.8, -8], [-26, 8, 10]] },
  },
  rotunda: {
    zone: 3, build: () => {
      put(P.rotunda({ radius: 26, wallHeight: 14, domeHeight: 12, oculus: 5, seed: 2, doors: [{ angle: 180, width: 6, height: 7 }, { angle: 0, width: 6, height: 7 }] }));
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) put(P.block(7, 1, 7, { mat: 'templeFloor', seed: i * 9 + j, wear: 0.1 }), i * 7 - 24.5, -0.5, j * 7 - 24.5);
      createGodRay(ctx, { from: new Vector3(0, 26, 0), dir: SUN_DIR[3], length: 26, radiusTop: 5, radiusBottom: 5.5, color: new Color3(1, 0.85, 0.6), intensity: 0.6 });
      put(P.gear({ radius: 3.4, thickness: 0.6, teeth: 24, mat: 'bronze' }), 6, 1.4, 6);
      put(P.mirror(), -3, 0, -6, 2.4);
      put(P.altarCrystal(), 0, 0, 0).setCharge(0.8);
      put(P.emitter(), 0, 9, 25.4, Math.PI);
      lamp(-12, 4, 18, 90, 20); lamp(12, 4, 18, 90, 20);
    }, cams: { wide: [[-4, 2.2, -21], [2, 8, 12]], dome: [[0, 1.8, -10], [0, 24, 3]], wall: [[12, 3, 8], [22, 5, 14]], door: [[-3, 2.2, 10], [0, 4.5, 26]], frieze: [[16, 9, 8], [23, 12, 13]] },
  },
  mech: {
    zone: 3, build: () => {
      floor('templeFloor');
      put(P.gear({ radius: 2.2, thickness: 0.4, teeth: 20, mat: 'bronze' }), -5, 0.6, 2);
      put(P.gear({ radius: 1.4, thickness: 0.3, teeth: 14, mat: 'gold' }), -1.8, 1.6, 3.4).rotation.x = -1.4;
      put(P.lever(), -3.2, 0, -2.4, 0.4).setT(0.2);
      put(P.mirror(), -1.2, 0, -1.4, 2.7);
      put(P.emitter(), 1.8, 1.6, 2, Math.PI - 0.2).setOn(true);
      put(P.altarCrystal(), 1.2, 0, -1.6).setCharge(0.5);
      put(P.checkpoint(), 2.8, 0, -2.6).setLit(true);
      put(P.plate({ size: 1.6 }), -0.2, 0, -4);
      put(P.collapseTile({ size: 2 }), 2.4, 0.3, -4.6);
      put(P.crystalTarget({ color: new Color3(0.05, 0.6, 1), size: 0.6 }), 4.2, 1.6, 0);
      put(P.shieldTarget({ radius: 0.6 }), 5.6, 1.6, 0, -0.2);
      put(P.pushBlock({ size: 1.4 }), 4.8, 0.7, -2.6, 0.5);
      put(P.counterweight({ size: 1.3 }), 7, 1.6, 2);
      lamp(-3, 4, -4, 60, 16); lamp(4, 4, -4, 60, 16);
    }, cams: { wide: [[0, 3, -9.5], [0, 1.2, 1]], gear: [[-5, 3.2, -2], [-4.4, 0.8, 2.2]], mirror: [[-2.2, 1.9, -4], [-1.2, 1.4, -1.4]], altar: [[1.6, 1.9, -4.2], [1.6, 1.4, -1]], targets: [[4.6, 1.8, -2.4 - 1], [4.9, 1.5, 0]], block: [[3.2, 1.6, -5], [4.6, 0.7, -2.6]], lever: [[-3.8, 1.5, -4.6], [-3.2, 0.7, -2.4]] },
  },
  fire: {
    zone: 4, build: () => {
      floor('sanctum');
      put(P.brazier({ size: 0.45 }), -3, 0, -2); put(P.greatBowl({ size: 1.5 }), 0.5, 0, 0);
      put(P.cage({ radius: 1.1, height: 2.6 }), 4, 0, 0); put(P.bars({ width: 3, height: 3 }), -5.5, 0, 1);
      put(P.drawbridge({ width: 3, length: 5 }), -4, 0.5, 4).setT(0.75); put(P.plankBridge({ width: 2, length: 5 }), 3, 0.5, 3).setT(1);
      put(P.blade({ length: 4.5 }), 1, 5.4, 3).root.rotation.z = 0.3;
      put(P.altar({ width: 2.4, height: 1.1, depth: 1.2 }), 6.5, 0, -2);
      lamp(-3, 1.6, -2, 60); lamp(0.5, 2.4, 0, 120, 18);
    }, cams: { wide: [[0, 2.8, -9], [0, 1.6, 1]], bowl: [[-1.6, 2, -4], [-0.8, 1, 0]], iron: [[3.4, 1.8, -4], [4, 1.4, 0]], blade: [[0.4, 2.4, -1.5], [0.6, 2, 3]], bridge: [[-7, 2.6, 8], [-3.5, 1, 4.6]] },
  },
  gold: {
    zone: 1, build: () => {
      floor('sandstone');
      for (let i = 0; i < 6; i++) {
        put(P.pedestal({ height: 1, radius: 0.32 }), (i - 2.5) * 0.9, 0, 0);
        const a = put(i < 5 ? P.artifact(i) : P.relic(), (i - 2.5) * 0.9, 1.32, 0, 0.75);
        a.update(0);
      }
      put(P.block(8, 3, 0.6, { mat: 'relief' }), 0, 1.5, 1.6);
    }, cams: { all: [[0, 1.6, -3], [0, 1.25, 0]], a0: [[-2.25, 1.45, -0.62], [-2.25, 1.32, 0]], a1: [[-1.35, 1.4, -0.62], [-1.35, 1.32, 0]], a2: [[-0.45, 1.42, -0.62], [-0.45, 1.32, 0]], a3: [[0.45, 1.42, -0.62], [0.45, 1.32, 0]], a4: [[1.35, 1.55, -0.62], [1.35, 1.3, 0]], r: [[2.25, 1.4, -0.75], [2.25, 1.32, 0]] },
  },
  // ───────────── Egypt ─────────────
  sphinx: {
    zone: 7, build: () => { dunes(); put(E.sphinx({ length: 12, seed: 3 }), 0, 0, 0); put(E.sphinx({ length: 12, seed: 8 }), 11, 0, 0); },
    cams: { front: [[-5.5, 2.4, -13], [0, 3.6, -1]], side: [[-13, 3, -3], [0, 3, 0]], face: [[-0.9, 5.6, -6.6], [0, 6.3, -3]], back: [[-6, 6.5, 9], [0, 3.4, 0]], far: [[-14, 2, -38], [4, 3, 0]] },
  },
  temple: {
    zone: 7, build: () => {
      dunes(); put(E.pylon({ width: 26, height: 14, depth: 4.5, gate: { width: 4, height: 6.5 }, seed: 4 }), 0, 0, 10);
      put(E.obelisk({ height: 13, seed: 2 }), -6.5, 0, 3); put(E.obelisk({ height: 13, seed: 5 }), 6.5, 0, 3);
      put(E.pharaoh({ height: 7, seed: 1 }), -10.5, 0, 4); put(E.pharaoh({ height: 7, seed: 2 }), 10.5, 0, 4);
      put(E.farPyramid({ base: 120, height: 76, seed: 1 }), -110, 0, 190);
    }, cams: { wide: [[-7, 2, -20], [0, 5.5, 8]], gate: [[1.5, 2, 1], [0, 5.5, 9]], tower: [[-3, 3, -2], [-7.5, 7, 9]], back: [[6, 3, 30], [0, 6, 10]], obelisk: [[-5, 2, 0.2], [-6.5, 3.4, 3]], tip: [[-3, 12.4, -1], [-6.5, 11.8, 3]], pyramid: [[-20, 3, -20], [-80, 30, 150]] },
  },
  colossus: {
    zone: 7, build: () => { dunes(); put(E.pharaoh({ height: 7, seed: 1 }), 0, 0, 0); put(E.anubis({ height: 5, seed: 1 }), 6, 0, 0); },
    cams: { front: [[-3, 2.4, -9.5], [0, 3.6, 0]], side: [[-9, 3.4, -1.5], [0, 3.5, 0]], back: [[5, 5, 8], [0, 3.5, 0]], face: [[-0.7, 6.1, -2.9], [0, 6.25, 0]], anubis: [[4.4, 2.2, -5.4], [6, 2.6, 0]], anubisBack: [[8.6, 3, 4.5], [6, 2.6, 0]], jackal: [[4.9, 4.6, -1.9], [6, 4.4, 0]] },
  },
  columns: {
    zone: 7, build: () => {
      floor('templeStone', 24, 24); for (let i = 0; i < 4; i++) put(E.lotusColumn({ height: 8, radius: 0.8, seed: i }), -6 + i * 4, 0, 3); put(E.lotusColumn({ height: 3, radius: 0.8, seed: 7, broken: true }), -2.5, 0, -2.4);
      put(E.glyphWall({ w: 16, h: 7, d: 1.2, seed: 3 }), 0, 3.5, 7); put(E.glyphWall({ w: 4, h: 3, d: 0.8, seed: 5 }), 6.5, 1.5, -1, -0.5);
      put(E.wingedLintel({ width: 5, height: 1.6, depth: 1.2, seed: 1 }), 4, 5.2, -3); put(E.fallenObelisk({ length: 12, seed: 2 }), -8.5, 0, -3, 0.3);
    }, cams: { wide: [[-1, 2.4, -11], [0, 3.6, 4]], capital: [[-0.6, 5.4, -1.6], [-2, 6.6, 3]], wall: [[2.2, 2, 2.8], [4.4, 2.6, 7]], panel: [[4.8, 1.7, -4.2], [6.4, 1.5, -1]], foot: [[-4, 1.8, -5], [-2.4, 1.2, -1.6]], fallen: [[-6, 2.4, -9], [-8.6, 0.6, -3]], lintel: [[3, 5, -8], [4, 6, -3]] },
  },
  tomb: {
    zone: 8, build: () => {
      floor('templeStone', 24, 24); const a = put(E.sarcophagus({ length: 2.6, seed: 1 }), -4, 0, 0, -0.5); a.setOpen(0); put(E.sarcophagus({ length: 2.6, seed: 2 }), 0, 0, 0.6, -0.5).setOpen(1);
      put(E.stoneDoor({ width: 3, height: 4, seed: 1 }), 5, 0, 4); put(E.wallPainting({ w: 7, h: 3.6, seed: 3 }), -4, 0, 5); put(E.scales({ height: 1.9 }), 2.6, 0, 1.6).setTilt(0.7);
      put(E.starCeiling({ w: 10, d: 5, seed: 1 }), 0, 4.8, 3); put(E.glyphWall({ w: 14, h: 5, d: 0.8, seed: 4 }), 0, 2.5, 6);
      for (let i = 0; i < 4; i++) put(E.canopic({ height: 0.62, kind: i }), 1.2 + i * 0.55, 0, -2.4);
      lamp(-5, 3, -3, 70, 18); lamp(3, 3, -4, 70, 18); lamp(0, 3.4, 2, 50, 14);
    }, cams: { wide: [[-1, 2.6, -8], [0, 1.8, 3]], mummy: [[-5.4, 2.4, -2.6], [-4, 0.8, 0.1]], lid: [[-5, 2.2, 0.1], [-3.55, 1.0, 0.85]], open: [[2.2, 2.2, -1.9], [0.2, 0.6, 0.6]], door: [[4, 1.8, -1], [5, 2.1, 4]], scarab: [[4.7, 2.4, 1.7], [5, 2.3, 4]], paint: [[-4, 1.8, 0.4], [-4, 1.8, 5]], paintClose: [[-2.8, 1.8, 3.2], [-3.4, 1.7, 5]], jars: [[1.75, 0.75, -3.75], [2, 0.42, -2.4]], scales: [[2.2, 1.5, -1.5], [2.6, 1.2, 1.6]], ceiling: [[0, 1.7, -1], [0.6, 4.8, 3]] },
  },
  loot: {
    zone: 7, build: () => {
      dunes(); for (let i = 0; i < 6; i++) { const d = put(E.dial({ radius: 0.7, sign: i }), -4.4 + i * 1.75, 1.6, 1); d.setLit(i % 2 === 1); d.setTurn(i === 4 ? 0.5 : 0); }
      put(P.block(12, 3, 0.6, { mat: 'templeStone' }), 0, 1.5, 1.5);
      put(E.spikes({ width: 2, depth: 2 }), -5, 0.02, -2).setT(1); put(E.pots({ count: 9, radius: 1, seed: 2 }), -2, 0, -2); put(E.treasure({ size: 2, seed: 4 }), 1, 0, -2.4);
      put(E.slab({ w: 3, h: 0.6, d: 3, seed: 2 }), 4.4, 1, -2); put(E.brokenHead({ size: 3, seed: 2 }), 9, 0, -1); put(E.sandDrift({ width: 7, height: 1.3, depth: 3, seed: 1 }), 2.6, 0, 1.2);
    }, cams: { wide: [[0, 2.8, -10], [0.5, 1, 0]], dials: [[-3, 1.7, -2.4], [-2.6, 1.6, 1]], dials2: [[1.6, 1.8, -2.2], [2.6, 1.6, 1]], spikes: [[-6.4, 1.5, -5], [-5, 0.4, -2]], pots: [[-2.6, 1.2, -4.4], [-2, 0.3, -2]], gold: [[0.6, 1.3, -4.6], [1, 0.3, -2.4]], slab: [[3.4, 1.9, -5.6], [4.4, 0.8, -2]], head: [[7.4, 1.9, -5], [9, 1, -1]], headBack: [[11, 2, 3], [9, 1, -1]], drift: [[-1.6, 2, -5], [2.4, 0.6, 1]] },
  },
  barque: {
    zone: 7, build: () => { dunes(-1.2); put(E.barque({ length: 9 }), 0, 0, 0, 0.9); }, cams: { side: [[-5, 2.6, -9], [0, 0.6, 0]], deck: [[5.4, 2.4, 3.6], [-1, 0.4, -1]], under: [[7, -0.4, -5], [0, 0, 0]] },
  },
  ground: {
    zone: 7, build: () => { dunes(); put(P.block(12, 8, 1, { mat: 'glyphs' }), 0, 4, 12); }, cams: { near: [[0, 1.7, -3], [0.4, 0, 1.2]], far: [[0, 3, -20], [0, 0, 4]], wall: [[-1.5, 2, 7], [0.6, 2.4, 12]], wallFar: [[-7, 3, -4], [0, 3, 12]] },
  },
  gold2: {
    zone: 7, build: () => {
      floor('templeStone'); for (let i = 0; i < 6; i++) { put(P.pedestal({ height: 1, radius: 0.32 }), (i - 2.5) * 0.9, 0, 0); put(P.artifact(i + 8), (i - 2.5) * 0.9, 1.32, 0, 0.35).update(0); }
      put(P.block(8, 3, 0.6, { mat: 'glyphs' }), 0, 1.5, 1.6);
    }, cams: Object.fromEntries([['all', [[0, 1.6, -3], [0, 1.25, 0]]], ...[0, 1, 2, 3, 4, 5].flatMap((i) => { const x = (i - 2.5) * 0.9; return [[`a${i}`, [[x, 1.42, -0.62], [x, 1.32, 0]]], [`b${i}`, [[x + 0.45, 1.5, 0.45], [x, 1.32, 0]]]]; })]) as Record<string, [number[], number[]]>,
  },
};

const api = {
  ready: false, tris: 0, buildMs: 0,
  build(name: string, merge = false): void {
    for (const m of live) { env.removeShadowCaster(m); m.dispose(); }
    live = []; ticks = [];
    const t = performance.now();
    V[name].build();
    api.buildMs = performance.now() - t;
    if (merge) { for (const m of live) env.removeShadowCaster(m); live = mergeByMaterial(live, name); for (const m of live) env.addShadowCaster(m); }
    api.tris = live.reduce((a, m) => a + m.getTotalIndices() / 3, 0);
  },
  async shot(name: string, c: string, wire = false): Promise<void> {
    env.goTo(V[name].zone, 0);
    const [p, a] = V[name].cams[c];
    cam.position.set(p[0], p[1], p[2]); cam.setTarget(new Vector3(a[0], a[1], a[2]));
    const t0 = performance.now();
    while (!scene.isReady() && performance.now() - t0 < 20000) await new Promise(r => setTimeout(r, 50));
    scene.forceWireframe = wire;
    for (let i = 0; i < 5; i++) { env.update(0.2, cam); pool.update(0.2, cam.position); for (const f of ticks) f(0.2); scene.render(); await new Promise(r => setTimeout(r, 0)); }
  },
  P, cams: (n: string) => Object.keys(V[n].cams), names: Object.keys(V), scene,
};
(window as unknown as { props: typeof api }).props = api;
void bank.generateAll(quality).then(() => { api.ready = true; });
