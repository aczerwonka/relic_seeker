// Movement bench: real controller, physics and stairs in a bare gym. window.strip(name, opts) = contact sheet, window.measure(name) = slide, sinking, pops, ceiling.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import HavokPhysics from '@babylonjs/havok';
import wasm from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import '../src/core/Environment';
import { createNina } from '../src/assets/NinaModelBuilder';
import { type Act, acts, Arena } from './arena';
import { measureMove } from './measure';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: false }), scene = new Scene(engine);
scene.clearColor = new Color4(0.42, 0.47, 0.52, 1);
const cam = new FreeCamera('cam', new Vector3(0, 1, -4), scene); cam.minZ = 0.05; cam.fov = 0.6;
const hemi = new HemisphericLight('h', new Vector3(0, 1, 0), scene); hemi.intensity = 0.8; hemi.groundColor = new Color3(0.5, 0.45, 0.4);
const sun = new DirectionalLight('s', new Vector3(-0.5, -0.8, 0.35), scene); sun.shadowMinZ = 0.1; sun.shadowMaxZ = 16; sun.intensity = 2.2;
const sg = new ShadowGenerator(1024, sun); sg.usePercentageCloserFiltering = true; sg.bias = 0.002; sg.normalBias = 0.008;
const gm = new PBRMaterial('g', scene); gm.albedoColor = new Color3(0.2, 0.18, 0.15); gm.metallic = 0; gm.roughness = 0.95;
const arena = new Arena({ scene, quality: 'balanced', headless: false }, await HavokPhysics({ locateFile: () => wasm }));
const gm2 = gm.clone('g2'); gm2.albedoColor = new Color3(0.34, 0.31, 0.26);
arena.visuals.forEach((m, i) => { m.material = i % 2 ? gm : gm2; m.receiveShadows = true; });
const nina = createNina({ scene, quality: 'balanced', headless: false });
nina.meshes.forEach((m) => sg.addShadowCaster(m));

let time = 0, act: Act = () => ({}), aimZ = 0;
const aim = new Vector3();
function frame(): void {
  arena.step(act(time)); time += 1 / 60;
  const p = arena.player;
  if (p.aiming) { aim.set(p.feet.x + 2, 1.2, p.feet.z + aimZ + 12); p.pose.aimAt = aim; } else p.pose.aimAt = null;
  nina.root.position.set(p.feet.x, p.feet.y - p.stepLag - 0.02, p.feet.z); nina.root.rotation.y = p.yaw;
  nina.update(1 / 60, p.pose);
}
function begin(name: string): void {
  const [spot, z, a, d] = acts[name.replace('+torch', '')]; act = a; aimZ = d ?? 0; time = 0; arena.go(spot, z); arena.player.pose.torch = name.endsWith('+torch');
  const p = arena.player; nina.root.position.set(p.feet.x, p.feet.y - 0.02, p.feet.z); nina.root.rotation.y = 0; nina.resetPhysics(); frame();
}
const VIEWS: Record<string, [number, number, number, number]> = { side: [Math.PI / 2, 0.06, 3.7, 0.88], left: [-Math.PI / 2, 0.06, 3.7, 0.88], back: [Math.PI + 0.45, 0.24, 3.9, 0.95], front: [0.35, 0.06, 3.7, 0.9], rear: [Math.PI, 0.2, 3.9, 0.95], top: [Math.PI * 0.75, 0.8, 4, 0.8] };
interface Opts { from: number; to: number; n: number; views: string[]; w: number; h: number; zoom?: number }
async function strip(name: string, o: Opts): Promise<string> {
  engine.setSize(o.w, o.h); await scene.whenReadyAsync();
  const out = document.createElement('canvas'); out.width = o.w * o.n; out.height = o.h * o.views.length;
  const g = out.getContext('2d')!; g.font = '11px sans-serif'; begin(name);
  for (let i = 0; i < o.n; i++) {
    while (time < o.from + ((o.to - o.from) * i) / Math.max(1, o.n - 1) - 1e-4) frame();
    const f = nina.root.position;
    o.views.forEach((v, row) => {
      const [a, h, d0, ty] = VIEWS[v], d = d0 * (o.zoom ?? 1), T = new Vector3(f.x, f.y + ty * (o.zoom && o.zoom < 0.8 ? 0.6 : 1), f.z);
      cam.position.set(T.x + Math.sin(a) * Math.cos(h) * d, T.y + Math.sin(h) * d, T.z + Math.cos(a) * Math.cos(h) * d); cam.setTarget(T); cam.minZ = v === 'side' || v === 'left' ? d - 1.4 : 0.05;
      sun.position.set(f.x + 3, f.y + 5, f.z - 2);
      scene.render(); if (!i && !row) scene.render();
      g.drawImage(canvas, 0, 0, o.w, o.h, i * o.w, row * o.h, o.w, o.h);
      g.fillStyle = '#fff'; g.fillText(`${name} ${time.toFixed(2)} ${arena.player.mode} ${arena.player.pose.state}`, i * o.w + 4, row * o.h + 12);
    });
  }
  return out.toDataURL('image/png');
}
const measure = (name: string, from: number, to: number): unknown => { begin(name); while (time < from) frame(); return measureMove(nina.animator, arena.player, frame, to - from); };
Object.assign(window, { strip, measure, acts: Object.keys(acts), ready: true });
