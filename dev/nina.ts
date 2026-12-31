// Nina harness: window.sheet(shots, cols, w, h) renders poses one by one and returns a contact sheet; window.check() measures contacts.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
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
import type { NinaPose, NinaState, Quality } from '../src/core/contracts';
import '../src/core/Environment'; // its import works around a shadow-include compile failure in ANGLE
import { createNina } from '../src/assets/NinaModelBuilder';
import { J } from '../src/assets/NinaAnimator';

interface Shot { s?: NinaState; t?: number; v?: number; vy?: number; side?: number; aim?: [number, number, number]; torch?: boolean; pre?: number; cam?: [number, number, number, number]; cave?: boolean; label?: string; shoot?: boolean; blink?: number; fov?: number; tx?: number; bend?: [number, number]; only?: string }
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
const t0 = performance.now();
const nina = createNina({ scene, quality: q, headless: false, lite: location.search.includes('lite') });
const buildMs = performance.now() - t0;
nina.meshes.forEach((m) => { sg.addShadowCaster(m); });

const pose: NinaPose = { state: 'idle', t: 0, speed: 0, vy: 0, side: 0, aiming: false, aimAt: null, torch: false };
/** simulate a controller long enough for blends and the plait to settle */
function run(s: Shot): void {
  const r = nina.root, st = s.s ?? 'idle', dt = 1 / 60;
  Object.assign(pose, { state: st === 'climb' ? 'hang' : st, t: 0, speed: s.v ?? 0, vy: s.vy ?? 0, side: s.side ?? 0, aiming: !!s.aim, aimAt: s.aim ? new Vector3(...s.aim) : null, torch: !!s.torch });
  const hang = st === 'hang' || st === 'shimmy' || st === 'climb', wallOn = hang || st === 'push';
  r.position.set(0, 0, 0); r.rotation.y = 0;
  nina.update(dt, pose); nina.resetPhysics();
  const n = Math.round((s.pre ?? 1) * 60), oneShot = ['climb', 'interact', 'land', 'hurt'].includes(st);
  for (let i = 1; i <= n; i++) {
    if (oneShot && st !== 'climb') pose.t = (s.t ?? 0) * i / n;
    const v = st === 'push' ? pose.speed * Math.sign(pose.side || 1) : pose.speed;
    if (st === 'shimmy') r.position.x += pose.speed * pose.side * dt; else if (!hang) r.position.z += v * dt;
    if (st === 'jump' || st === 'fall') { r.position.y += pose.vy * dt * 0.3; }
    nina.update(dt, pose);
  }
  if (st === 'climb') {
    pose.state = 'climb'; const m = Math.max(1, Math.round((s.t ?? 0) * 66));
    for (let i = 1; i <= m; i++) { pose.t = (s.t ?? 0) * i / m; r.position.y = 2.05 * Math.min(1, pose.t / 0.65); r.position.z = 0.55 * Math.max(0, (pose.t - 0.55) / 0.45); nina.update(dt, pose); }
  }
  if (s.blink) { (nina.animator as unknown as { blink: number }).blink = s.blink + dt; nina.update(dt, pose); }
  if (s.shoot) { nina.shoot(); nina.update(dt, pose); nina.update(dt, pose); }
  if (s.bend) { // test of skinning: hands and knees angles forced on both legs, arms forward
    const n = nina.animator.nodes, x = Vector3.RightReadOnly;
    n[J.hips].rotationQuaternion = Quaternion.RotationAxis(x, 1.2); n[J.hips].position.y = 0.6;
    for (const [t, k, a, f] of [[J.thighL, J.shinL, J.armL, J.foreL], [J.thighR, J.shinR, J.armR, J.foreR]]) { n[t].rotationQuaternion = Quaternion.RotationAxis(x, -s.bend[0]); n[k].rotationQuaternion = Quaternion.RotationAxis(x, s.bend[1]); n[a].rotationQuaternion = Quaternion.RotationAxis(x, -1.5); n[f].rotationQuaternion = Quaternion.RotationAxis(x, -0.3); }
    (nina as unknown as { bend(): void }).bend();
  }
  wall.isVisible = wallOn;
  if (st === 'push') { wall.scaling.set(0.5, 0.8, 2); wall.position.set(0, 0.82, r.position.z + 0.45 + 0.6); } else { wall.scaling.set(1, 1, 1); wall.position.set(r.position.x, 1.025, 0.6); }
}
function frame(s: Shot): void {
  nina.meshes.forEach((m) => { m.isVisible = !s.only || m.name === 'nina_' + s.only; });
  const [yaw, h, dist, ty] = s.cam ?? [0.6, 0.1, 3.4, 0.9], p = nina.root.position, hangs = s.s === 'climb';
  // yaw 0 = looks at the face
  const target = new Vector3(p.x + (s.tx ?? 0), (hangs ? 0 : p.y) + ty, p.z);
  cam.fov = s.fov ?? 0.6; cam.setTarget(target); cam.alpha = Math.PI / 2 - yaw; cam.beta = Math.PI / 2 - h; cam.radius = dist;
  const cave = !!s.cave;
  scene.environmentTexture = cave ? dark : day; hemi.intensity = cave ? 0.05 : 0.35; sun.intensity = cave ? 0 : 3.4;
  pl[0].intensity = cave ? 40 : 0; pl[1].intensity = cave ? 14 : 0;
  pl.forEach((l, i) => l.position.set(p.x + (i ? -1.6 : 1.5), p.y + (i ? 1.2 : 2.1), p.z + (i ? -1.8 : 1.6)));
  scene.clearColor.set(cave ? 0.02 : 0.3, cave ? 0.025 : 0.34, cave ? 0.035 : 0.38, 1);
  sun.position.set(p.x + 3, p.y + 5, p.z + 3.4);
  scene.render();
}
async function sheet(shots: Shot[], cols: number, w: number, h: number): Promise<string> {
  engine.setSize(w, h);
  await scene.whenReadyAsync();
  const out = document.createElement('canvas'); out.width = cols * w; out.height = Math.ceil(shots.length / cols) * h;
  const g = out.getContext('2d')!; g.font = '13px sans-serif';
  shots.forEach((s, i) => {
    run(s); frame(s); if (!i) frame(s);
    const x = (i % cols) * w, y = Math.floor(i / cols) * h;
    g.drawImage(canvas, 0, 0, w, h, x, y, w, h);
    g.fillStyle = '#fff'; g.fillText(s.label ?? `${s.s ?? ''} ${s.t ?? ''} ${s.v ?? ''}`, x + 6, y + 15);
  });
  return out.toDataURL('image/png');
}
/** lowest skinned boot height: sample toe and heel in foot space */
function footLow(foot: number): number {
  const n = nina.animator.nodes, f = n[foot].computeWorldMatrix(true), t = n[foot + 1].computeWorldMatrix(true), v = new Vector3();
  return Math.min(Vector3.TransformCoordinatesToRef(new Vector3(0, -0.1, -0.06), f, v).y, Vector3.TransformCoordinatesToRef(new Vector3(0, -0.1, 0.1), f, v).y, Vector3.TransformCoordinatesToRef(new Vector3(0, -0.037, 0.05), t, v).y);
}
function check(): Record<string, number | string> {
  const out: Record<string, number | string> = {}, n = nina.animator.nodes;
  run({ s: 'hang' });
  let worst = 0;
  for (const j of [J.fin1L, J.fin1R]) { const p = n[j].getAbsolutePosition(); worst = Math.max(worst, Math.hypot(p.y - 2.05, p.z - 0.3)); }
  out.hangHandErr = worst;
  for (const [name, v] of [['walk', 1.8], ['run', 5], ['sprint', 7.2]] as const) {
    run({ s: 'move', v });
    let steps = 0, low = 0, slide = 0, high = 0; nina.onStep = (): void => { steps++; };
    const prev = [new Vector3(), new Vector3()], hold = [false, false];
    for (let i = 0; i < 240; i++) {
      nina.root.position.z += v / 60; nina.update(1 / 60, pose);
      const lows = [footLow(J.footL), footLow(J.footR)], both = Math.min(...lows); low = Math.min(low, both);
      if (v < 2) high = Math.max(high, both);
      [J.toeL, J.toeR].forEach((j, k) => { const p = n[j].getAbsolutePosition(), on = p.y < 0.045; if (on && hold[k]) slide = Math.max(slide, Math.abs(p.z - prev[k].z) * 60); hold[k] = on; prev[k].copyFrom(p); });
    }
    nina.onStep = null;
    out[name + 'StepsPerSec'] = steps / 4; out[name + 'Penetration'] = low; out[name + 'SlideMps'] = slide; if (v < 2) out.walkGap = high;
    if (v > 2) { // stance contact error
      let err = 0; for (let i = 0; i < 120; i++) { nina.root.position.z += v / 60; const s0 = steps; nina.onStep = (): void => { steps++; }; nina.update(1 / 60, pose); if (steps > s0) err = Math.max(err, Math.abs(Math.min(footLow(J.footL), footLow(J.footR)))); } nina.onStep = null; out[name + 'ContactErr'] = err;
    }
  }
  run({ s: 'swim', v: 2 }); let head = 9; for (let i = 0; i < 180; i++) { nina.update(1 / 60, pose); head = Math.min(head, n[J.head].getAbsolutePosition().y); }
  out.swimHeadJointMinY = head; // chin is about level with this joint, water surface 1.35
  run({ s: 'climb', t: 0.25 }); let ce = 0; for (const j of [J.fin1L, J.fin1R]) { const p = n[j].getAbsolutePosition(); ce = Math.max(ce, Math.hypot(p.y - 2.05, p.z - 0.3)); } out.climbHandErr = ce;
  run({ s: 'idle' });
  // scarf survives spikes and teleports
  for (const dt of [0.5, 0.001, 2, 0.016, 0.3]) { nina.root.position.x += 1; nina.root.rotation.y += 2; nina.update(dt, pose); }
  for (let i = 0; i < 150; i++) nina.update(1 / 60, pose);
  const at = (i: number): Vector3 => { const m = scene.getTransformNodeByName('nina_braid' + i)!; m.computeWorldMatrix(true); return m.getAbsolutePosition(); };
  const b = nina.skeleton.bones.length, len = at(11).subtract(at(0)).length();
  nina.root.rotation.y = 0;
  const c0 = performance.now(); pose.aiming = true; pose.aimAt = new Vector3(0, 1, 90); for (let i = 0; i < 600; i++) nina.update(1 / 60, pose);
  out.updateMs = (performance.now() - c0) / 600;
  out.scarfLen = len; out.bones = b; out.buildMs = buildMs;
  out.tris = nina.meshes.reduce((a, m) => a + m.getTotalIndices() / 3, 0); out.draws = nina.meshes.length;
  out.each = nina.meshes.map((m) => `${m.name}:${m.getTotalIndices() / 3}`).join(' ');
  return out;
}
Object.assign(window, { sheet, check, ready: true, nina });
if (!navigator.webdriver) { let a = 0; engine.runRenderLoop(() => { a += 0.005; run({ s: 'idle', pre: 0.02 }); frame({ cam: [a, 0.1, 3.4, 0.9] }); }); }
