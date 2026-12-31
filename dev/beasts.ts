// Animal harness: window.sheet(shots, cols, w, h) renders poses one by one and returns a contact sheet; window.check() measures contacts.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import '@babylonjs/core/Engines/Extensions/engine.rawTexture';
import type { Quality } from '../src/core/contracts';
import '../src/core/Environment'; // its import works around a shadow-include compile failure in ANGLE
import { BeastFactory } from '../src/assets/beasts/BeastModel';
import type { Body } from '../src/assets/beasts/Creatures';
import type { Act, BeastPose } from '../src/assets/beasts/rig';
import type { BeastKind } from '../src/assets/beasts/species';

interface Shot { k: BeastKind; act?: Act; t?: number; v?: number; low?: number; snarl?: number; turn?: number; look?: [number, number]; pre?: number; cam?: [number, number, number, number, number?]; cave?: boolean; bare?: boolean; side?: number; fury?: number; wave?: number; label?: string }
const canvas = document.getElementById('c') as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: false });
const scene = new Scene(engine);
scene.clearColor = new Color4(0.30, 0.34, 0.38, 1);
scene.imageProcessingConfiguration.toneMappingEnabled = true;
scene.imageProcessingConfiguration.toneMappingType = 1;
const cam = new ArcRotateCamera('cam', 0, 1.3, 3, new Vector3(0, 0.95, 0), scene);
cam.minZ = 0.05; cam.fov = 0.6;
const env = (k: number): RawCubeTexture => {
  const S = 32, faces: Uint8Array[] = [];
  for (let f = 0; f < 6; f++) {
    const a = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S * 2 - 1, v = 1 - (y + 0.5) / S * 2, d = [[1, v, -u], [-1, v, u], [u, 1, -v], [u, -1, v], [u, v, 1], [-u, v, -1]][f], l = Math.hypot(d[0], d[1], d[2]), h = d[1] / l, i = (y * S + x) * 4, side = Math.max(0, d[0] / l);
      const sky = Math.max(0, Math.min(1, h * 1.6 + 0.35));
      a[i] = k * (70 + 60 * sky + 90 * side); a[i + 1] = k * (62 + 78 * sky + 60 * side); a[i + 2] = k * (52 + 118 * sky + 30 * side); a[i + 3] = 255;
    }
    faces.push(a);
  }
  const t = new RawCubeTexture(scene, faces, S, 5, 0, true, false, 3); t.gammaSpace = true; return t;
};
const day = env(1), dark = env(0.12);
scene.environmentTexture = day;
const hemi = new HemisphericLight('h', new Vector3(0, 1, 0), scene); hemi.intensity = 0.35; hemi.groundColor = new Color3(0.25, 0.2, 0.15);
const sun = new DirectionalLight('s', new Vector3(-0.55, -0.75, -0.6), scene); sun.position.set(4, 6, 5); sun.shadowMinZ = 0.1; sun.shadowMaxZ = 16; sun.intensity = 3.4; sun.diffuse = new Color3(1, 0.86, 0.68);
const pl = [0, 1].map((i) => { const l = new PointLight('p' + i, new Vector3(i ? -1.6 : 1.5, i ? 1.2 : 2.1, i ? -1.8 : 1.6), scene); l.diffuse = i ? new Color3(0.35, 0.6, 1) : new Color3(1, 0.55, 0.22); l.intensity = 0; l.range = 12; return l; });
const sg = new ShadowGenerator(2048, sun); sg.usePercentageCloserFiltering = true; sg.bias = 0.002; sg.normalBias = 0.008;
const gm = new PBRMaterial('g', scene); gm.albedoColor = new Color3(0.2, 0.17, 0.14); gm.metallic = 0; gm.roughness = 0.9;
const ground = CreateGround('g', { width: 60, height: 60 }, scene); ground.material = gm; ground.receiveShadows = true;
const wall = CreateBox('w', { width: 3, height: 2.05, depth: 0.6 }, scene); wall.material = gm; wall.receiveShadows = true;
const q = (new URLSearchParams(location.search).get('q') ?? 'balanced') as Quality;
wall.setEnabled(false);
const KINDS = (new URLSearchParams(location.search).get('k')?.split(',') ?? ['wolf', 'puma', 'bear']) as BeastKind[]; // ?k=jaguar,mummy
const t0 = performance.now(), factory = new BeastFactory({ scene, quality: q, headless: false, lite: q === 'low' || q === 'safe' }), all = {} as Record<BeastKind, Body>;
for (const k of KINDS) { all[k] = factory.create(k); all[k].solid.forEach((m) => sg.addShadowCaster(m)); }
const buildMs = performance.now() - t0;
function run(s: Shot): void {
  for (const k of KINDS) all[k].root.setEnabled(k === s.k);
  const b = all[s.k], dt = 1 / 60, p: BeastPose = { speed: s.v ?? 0, turn: s.turn ?? 0, low: s.low ?? 0, act: '', t: 0, lookY: s.look?.[0] ?? 0, lookP: s.look?.[1] ?? 0, snarl: s.snarl ?? 0, side: s.side ?? 0, fury: s.fury ?? 0, wave: s.wave ?? 0 };
  for (const m of b.meshes) if (/_fur|_tuft/.test(m.name)) m.isVisible = !s.bare;
  b.rig.reset(); b.root.position.set(0, 0, 0); (b.rig as unknown as { phase: number; time: number }).phase = s.act ? 0 : (s.t ?? 0); (b.rig as unknown as { time: number }).time = 1;
 const L = 90; for (let i = 0; i < L; i++) b.update(dt, p);
  if (!s.act) (b.rig as unknown as { phase: number }).phase = s.t ?? 0;
  if (s.act) { p.act = s.act; for (let i = 1; i <= 40; i++) { p.t = ((s.t ?? 0) * i) / 40; b.update(dt, p); } } else b.update(0, p);
}
function frame(s: Shot): void {
  const big = ({ bear: 1.75, scorpion: 1.3, mummy: 1.9, sentinel: 3.3 } as Partial<Record<BeastKind, number>>)[s.k] ?? 1, [yaw, h, dist, ty, tz] = s.cam ?? [1.15, 0.12, 3.4 * big, 0.42 * big, 0], cave = !!s.cave;
  cam.setTarget(new Vector3(0, ty, tz ?? 0)); cam.alpha = Math.PI / 2 - yaw; cam.beta = Math.PI / 2 - h; cam.radius = dist;
  scene.environmentTexture = cave ? dark : day; hemi.intensity = cave ? 0.05 : 0.35; sun.intensity = cave ? 0 : 3.4; pl[0].intensity = cave ? 40 : 0; pl[1].intensity = cave ? 14 : 0;
  pl.forEach((l, i) => l.position.set(i ? -1.6 : 1.8, i ? 1.2 : 2.4, i ? -1.8 : 2)); scene.clearColor.set(cave ? 0.02 : 0.3, cave ? 0.025 : 0.34, cave ? 0.035 : 0.38, 1); sun.position.set(3, 5, 3.4);
  scene.render();
}
async function sheet(shots: Shot[], cols: number, w: number, h: number): Promise<string> {
  engine.setSize(w, h); for (const s of shots.slice(0, 3)) { run(s); frame(s); } for (const k of KINDS) all[k].root.setEnabled(true); await Promise.all(factory.ready); await scene.whenReadyAsync();
  const out = document.createElement('canvas'); out.width = cols * w; out.height = Math.ceil(shots.length / cols) * h; const g = out.getContext('2d')!; g.font = '13px sans-serif';
  shots.forEach((s, i) => { run(s); frame(s); frame(s); const x = (i % cols) * w, y = Math.floor(i / cols) * h; g.drawImage(canvas, 0, 0, w, h, x, y, w, h); g.fillStyle = '#fff'; g.fillText(s.label ?? `${s.k} ${s.act ?? ''} v${s.v ?? 0} t${s.t ?? ''}`, x + 6, y + 15); });
  return out.toDataURL('image/png');
}
const info = (): string => `${buildMs.toFixed(0)} ms; ` + Object.entries(all).map(([k, b]) => `${k} ${b.meshes.map((m) => `${m.name}:${m.getTotalIndices() / 3}`).join(' ')}`).join('; ');
(window as unknown as { beasts: object }).beasts = { sheet, info };
(window as unknown as { ready: boolean }).ready = true;
