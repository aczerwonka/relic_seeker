// Nina animation bench. A kinematic copy of the controller drives scripted scenarios:
// window.strip(name, opts) returns a contact sheet, window.measure(name, fps) returns foot slide, penetration and pop numbers.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { NinaPose, NinaState } from '../src/core/contracts';
import '../src/core/Environment';
import { createNina } from '../src/assets/NinaModelBuilder';
import { J, JOINTS } from '../src/assets/NinaAnimator';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: false });
const scene = new Scene(engine);
scene.clearColor = new Color4(0.42, 0.47, 0.52, 1);
const cam = new FreeCamera('cam', new Vector3(0, 1, -4), scene); cam.minZ = 0.05; cam.fov = 0.6;
const hemi = new HemisphericLight('h', new Vector3(0, 1, 0), scene); hemi.intensity = 0.8; hemi.groundColor = new Color3(0.5, 0.45, 0.4);
const sun = new DirectionalLight('s', new Vector3(-0.5, -0.8, 0.35), scene); sun.shadowMinZ = 0.1; sun.shadowMaxZ = 16; sun.intensity = 2.2;
const sg = new ShadowGenerator(1024, sun); sg.usePercentageCloserFiltering = true; sg.bias = 0.002; sg.normalBias = 0.008;
const gm = new PBRMaterial('g', scene); gm.albedoColor = new Color3(0.16, 0.14, 0.12); gm.metallic = 0; gm.roughness = 0.95;
const ground = CreateGround('g', { width: 80, height: 80 }, scene); ground.material = gm; ground.receiveShadows = true;
const lines: Vector3[][] = [];
for (let i = -40; i <= 40; i++) for (const k of [0]) { lines.push([new Vector3(i + k, 0.002, -40), new Vector3(i + k, 0.002, 40)], [new Vector3(-40, 0.002, i + k), new Vector3(40, 0.002, i + k)]); }
const grid = CreateLineSystem('grid', { lines }, scene); grid.color = new Color3(0.2, 0.18, 0.16);
const box = CreateBox('w', { width: 3, height: 1, depth: 0.6 }, scene); box.material = gm; box.receiveShadows = true; box.isVisible = false;
const nina = createNina({ scene, quality: 'balanced', headless: false });
nina.meshes.forEach((m) => sg.addShadowCaster(m));

interface Cmd { x?: number; z?: number; v?: number; jump?: boolean; crouch?: boolean; aim?: number; torch?: boolean; state?: NinaState; t?: number; side?: number; lift?: number; drop?: number }
type Script = (t: number) => Cmd;
const run = (v: number, more: Cmd = {}): Cmd => ({ z: 1, v, ...more });
const at = (t: number, a: number): boolean => t >= a && t < a + 0.03;
const scripts: Record<string, Script> = {
  idle: () => ({}),
  walk: () => run(1.9), jog: () => run(3.2), run: () => run(5), sprint: () => run(7.2), torch: () => run(5, { torch: true }), torchwalk: () => run(1.9, { torch: true }),
  start: (t) => (t < 1 ? {} : run(5)), stop: (t) => (t < 1.5 ? run(5) : {}), stopwalk: (t) => (t < 1.5 ? run(1.9) : {}), startwalk: (t) => (t < 1 ? {} : run(1.9)),
  jump: (t) => ({ jump: at(t, 1) }), hop: (t) => run(1.9, { jump: at(t, 1) }), runjump: (t) => run(5, { jump: at(t, 1) }), runjump2: (t) => run(5, { jump: at(t, 1.3) }), sprintjump: (t) => run(7.2, { jump: at(t, 1) }),
  jumpstop: (t) => (t < 1.5 ? run(5, { jump: at(t, 1) }) : {}),
  drop: (t) => ({ lift: at(t, 1) ? 9 : 0 }), ledgeoff: (t) => run(5, { lift: at(t, 1) ? 1.5 : 0 }),
  crouch: (t) => ({ crouch: t > 1 && t < 2.2 }), crouched: () => ({ crouch: true }), crouchwalk: () => run(1.9, { crouch: true }), crouchgo: (t) => (t < 1 ? { crouch: true } : t < 2.2 ? run(1.9, { crouch: true }) : { crouch: true }), crouchrun: (t) => run(t < 1 ? 5 : 1.9, { crouch: t >= 1 }),
  turn: (t) => (t < 1 ? run(5) : { x: Math.sin((t - 1) * 2.2), z: Math.cos((t - 1) * 2.2), v: 5 }), corner: (t) => (t < 1 ? run(5) : { x: 1, v: 5 }), uturn: (t) => (t < 1 ? run(5) : { z: -1, v: 5 }),
  strafe: (t) => (t < 1 ? { aim: 0 } : { x: 1, v: 3, aim: 0 }), back: (t) => (t < 1 ? { aim: 0 } : { z: -1, v: 3, aim: 0 }), diag: () => ({ x: -1, z: 1, v: 3, aim: 0 }),
  push: () => ({ state: 'push', side: 1, v: 1.5 }), pull: () => ({ state: 'push', side: -1, v: 1.5 }), interact: (t) => (t > 1 && t < 1.8 ? { state: 'interact', t: (t - 1) / 0.8 } : {}),
  hurt: (t) => (t > 1 && t < 1.45 ? { state: 'hurt', t: (t - 1) / 0.45 } : {}), wade: () => run(3.1, { state: 'wade' }), swim: () => ({ state: 'swim', v: 2, z: 1 }), shimmy: (t) => (t < 0.5 ? { state: 'hang' } : { state: 'shimmy', side: 1 }),
  catch: (t) => (t < 0.25 ? { state: 'fall' } : { state: 'hang' }), hang: () => ({ state: 'hang' }),
  climb: (t) => (t < 1 ? { state: 'hang' } : t < 2.15 ? { state: 'climb', t: (t - 1) / 1.15 } : {}), victory: () => ({ state: 'victory' }),
};
const G_UP = 19, G_DN = 24, pose: NinaPose = { state: 'idle', t: 0, speed: 0, vy: 0, side: 0, aiming: false, aimAt: null, torch: false };
const pos = new Vector3(), vel = new Vector3(); let yaw = 0, air = false, land = 0, time = 0;
let mirror = false;
function begin(s: Script): void {
  Object.assign(nina.animator, { support: mirror ? -1 : 1, weight: mirror ? -1 : 1, shiftIn: 60, phase: 0, lead: 1 });
  pos.setAll(0); vel.setAll(0); yaw = 0; air = false; land = 0; time = 0;
  apply(s(0), 0); nina.resetPhysics();
  if (s(0).v) { const c = s(0); vel.set((c.x ?? 0) * c.v!, 0, (c.z ?? 0) * c.v!); }
}
function apply(c: Cmd, dt: number): void {
  const l = Math.hypot(c.x ?? 0, c.z ?? 0) || 1, tx = ((c.x ?? 0) / l) * (c.v ?? 0), tz = ((c.z ?? 0) / l) * (c.v ?? 0), wasAir = air;
  const hang = c.state === 'hang' || c.state === 'shimmy' || c.state === 'climb';
  if (!air) { const dx = tx - vel.x, dz = tz - vel.z, d = Math.hypot(dx, dz), q = d > 38 * dt ? (38 * dt) / d : 1; vel.x += dx * q; vel.z += dz * q; }
  if (c.lift) { pos.y += c.lift; air = true; vel.y = 0; }
  if (c.jump && !air) { vel.y = 7.3; air = true; } else if (air) vel.y -= (vel.y > 0 ? G_UP : G_DN) * dt;
  if (!c.state || c.state === 'swim' || c.state === 'wade') pos.addInPlaceFromFloats(vel.x * dt, vel.y * dt, vel.z * dt);
  if (c.state === 'push') { pos.z += c.v! * c.side! * dt; }
  if (c.state === 'shimmy') pos.x += 1.3 * c.side! * dt;
  if (c.state === 'climb') { const k = (a: number): number => { const x = Math.max(0, Math.min(1, a)); return x * x * (3 - 2 * x); }; pos.y = 2.05 * k(c.t! / 0.65); pos.z = 0.55 * k((c.t! - 0.5) / 0.5); }
  if (wasAir && pos.y <= 0) { if (vel.y < -4) land = Math.min(0.38, 0.12 - vel.y * 0.016); pos.y = 0; vel.y = 0; air = false; }
  land = Math.max(0, land - dt);
  if ((c.x || c.z) && c.v && c.aim === undefined && !hang) { const w = Math.atan2(c.x ?? 0, c.z ?? 0), d = Math.atan2(Math.sin(w - yaw), Math.cos(w - yaw)); yaw += d * Math.min(1, dt * (air ? 7 : 13)); }
  const speed = c.state === 'push' ? c.v! : Math.hypot(vel.x, vel.z);
  pose.speed = hang ? 0 : speed; pose.vy = vel.y; pose.side = c.side ?? 0; pose.torch = !!c.torch; pose.aiming = c.aim !== undefined; pose.aimAt = c.aim !== undefined ? new Vector3(pos.x, 1.3, pos.z + 20) : null; pose.t = 0;
  let s: NinaState = air ? (vel.y > 0.5 ? 'jump' : 'fall') : c.crouch ? 'crouch' : land > 0 && speed < 1.5 ? 'land' : speed > 0.25 ? 'move' : 'idle';
  if (s === 'land') pose.t = 1 - land / 0.38;
  if (c.state) { s = c.state; pose.t = c.t ?? 0; }
  pose.state = s;
  nina.root.position.copyFrom(pos); nina.root.rotation.y = yaw;
  nina.update(dt, pose); time += dt;
}
const sim = (s: Script, to: number, fps = 60): void => { while (time < to - 1e-6) apply(s(time), Math.min(1 / fps, to - time)); };

const VIEWS: Record<string, [number, number, number, number]> = { side: [Math.PI / 2, 0.06, 3.7, 0.88], back: [Math.PI + 0.45, 0.24, 3.9, 0.95], front: [0.35, 0.06, 3.7, 0.9], rear: [Math.PI, 0.2, 3.9, 0.95], top: [Math.PI * 0.75, 0.8, 4, 0.8] };
interface Opts { from: number; to: number; n: number; views: string[]; w: number; h: number; bones?: boolean; fixY?: boolean; zoom?: number }
async function strip(name: string, o: Opts): Promise<string> {
  engine.setSize(o.w, o.h); await scene.whenReadyAsync();
  const s = scripts[name], out = document.createElement('canvas'); out.width = o.w * o.n; out.height = o.h * o.views.length;
  const g = out.getContext('2d')!; g.font = '11px sans-serif'; begin(s);
  const hang = ['climb', 'shimmy', 'catch', 'hang'].includes(name); box.isVisible = hang || name === 'push' || name === 'pull';
  for (let i = 0; i < o.n; i++) {
    sim(s, o.from + ((o.to - o.from) * i) / Math.max(1, o.n - 1));
    if (hang) { box.scaling.set(1, 2.05, 1); box.position.set(0, 1.025, 0.6); } else if (box.isVisible) { box.scaling.set(0.5, 1.6, 2); box.position.set(0, 0.8, pos.z + 1.05); }
    o.views.forEach((v, row) => {
      const [a, h, d0, ty] = VIEWS[v], d = d0 * (o.zoom ?? 1), y = yaw + a, T = new Vector3(pos.x, (o.fixY ? 0.62 + pos.y * 0.15 : pos.y) + ty, pos.z);
      cam.position.set(T.x + Math.sin(y) * Math.cos(h) * d, T.y + Math.sin(h) * d, T.z + Math.cos(y) * Math.cos(h) * d); cam.setTarget(T);
      sun.position.set(pos.x + 3, pos.y + 5, pos.z - 2);
      scene.render(); if (!i && !row) scene.render();
      const x = i * o.w, yy = row * o.h; g.drawImage(canvas, 0, 0, o.w, o.h, x, yy, o.w, o.h);
      if (o.bones) {
        const vp = cam.viewport.toGlobal(o.w, o.h), m = scene.getTransformMatrix(), p = nina.animator.nodes.map((n) => Vector3.Project(n.getAbsolutePosition(), Matrix.IdentityReadOnly, m, vp));
        JOINTS.forEach((j, k) => { if (j.parent < 0 || k > J.toeR) return; g.strokeStyle = /R$/.test(j.name) ? '#f55' : /L$/.test(j.name) ? '#5bf' : '#ff5'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + p[j.parent].x, yy + p[j.parent].y); g.lineTo(x + p[k].x, yy + p[k].y); g.stroke(); });
      }
      g.fillStyle = '#fff'; g.fillText(`${name} ${time.toFixed(2)} ${pose.state}`, x + 4, yy + 12);
    });
  }
  return out.toDataURL('image/png');
}
/** contact points of a sole in world space: heel, ball, toe tip */
const pts = [new Vector3(), new Vector3(), new Vector3()], HEEL = new Vector3(0, -0.1, -0.065), BALL = new Vector3(0, -0.1, 0.108), TIP = new Vector3(0, -0.038, 0.055);
function sole(foot: number): Vector3[] {
  const n = nina.animator.nodes, f = n[foot].getWorldMatrix(), t = n[foot + 1].getWorldMatrix();
  Vector3.TransformCoordinatesToRef(HEEL, f, pts[0]); Vector3.TransformCoordinatesToRef(BALL, f, pts[1]); Vector3.TransformCoordinatesToRef(TIP, t, pts[2]); return pts;
}
function measure(name: string, from = 0.5, to = 2.5, fps = 60): Record<string, number | string> {
  mirror = name.endsWith('!'); const s = scripts[name.replace('!', '')]; begin(s); sim(s, from, fps);
  const n = nina.animator.nodes, R = 57.3, K = J.toeR + 1, prevQ = n.slice(0, K).map((x) => x.rotationQuaternion!.clone()), w0 = Array.from({ length: K }, () => new Vector3()), hold = [[0, 0, 0], [0, 0, 0]].map((a) => a.map(() => null as Vector3 | null));
  let low = 9, swing = 9, slide = 0, slideAt = 0, pop = 0, popAt = '', head = 0, headLow = 9, vmax = 0, vAt = '', ms = 0, frames = 0, gap = 0; const hip0 = new Vector3(), hipV = new Vector3(); let jerk = 0, jerkAt = 0, knee = 9;
  hip0.copyFrom(n[0].position);
  while (time < to) {
    const cmd = s(time), hung = /hang|shimmy|climb|swim/.test(cmd.state ?? ''), c0 = performance.now(); apply(cmd, 1 / fps); ms += performance.now() - c0; frames++;
    let lowest = 9;
    const st = (nina.animator as unknown as { feet: { on: boolean }[]; contact: number });
    [J.footR, J.footL].forEach((f, i) => { const on = !air && st.contact > 0 && st.feet[i].on, P = sole(f), L = Math.min(P[0].y, P[1].y, P[2].y) - Math.max(0, pos.y); if (!air && !hung) { low = Math.min(low, L); lowest = Math.min(lowest, L); if (!on) swing = Math.min(swing, L); }
      P.forEach((p, k) => { if (on && p.y - pos.y < 0.004) { const h = hold[i][k]; if (h) { const e = Math.hypot(p.x - h.x, p.z - h.z); if (e > slide) { slide = e; slideAt = time; } } else hold[i][k] = p.clone(); } else hold[i][k] = null; }); });
    if (!air) gap = Math.max(gap, lowest);
    for (let j = 0; j < K; j++) {
      const q = n[j].rotationQuaternion!, d = q.multiply(prevQ[j].conjugate()), sg2 = d.w < 0 ? -2 : 2, w = new Vector3(d.x * sg2, d.y * sg2, d.z * sg2), a = w.subtract(w0[j]).length() * R * (fps / 60), vv = w.length() * R * (fps / 60);
      if (frames > 2 && a > pop) { pop = a; popAt = `${JOINTS[j].name}@${time.toFixed(2)}`; } if (vv > vmax) { vmax = vv; vAt = `${JOINTS[j].name}@${time.toFixed(2)}`; }
      w0[j].copyFrom(w); prevQ[j].copyFrom(q);
    }
    if (!hung) knee = Math.min(knee, n[J.shinL].getAbsolutePosition().y - pos.y, n[J.shinR].getAbsolutePosition().y - pos.y);
    const hv = n[0].position.subtract(hip0), hj = hv.subtract(hipV).length(); if (frames > 2 && hj > jerk) { jerk = hj; jerkAt = time; } hipV.copyFrom(hv); hip0.copyFrom(n[0].position);
    const hy = n[J.head].getAbsolutePosition().y + 0.2 - pos.y; head = Math.max(head, hy); headLow = Math.min(headLow, hy);
  }
  const f2 = (x: number): number => Math.round(x * 100) / 100;
  return { slideCm: f2(slide * 100), slideAt: f2(slideAt), lowCm: f2(low * 100), swingLowCm: f2(swing * 100), gapCm: f2(gap * 100), popDeg: f2(pop), popAt, maxDegPerFrame: f2(vmax), vAt, hipJerkCm: f2(jerk * 100), jerkAt: f2(jerkAt), kneeLow: f2(knee), headTop: `${f2(headLow)}..${f2(head)}`, ms: Math.round((ms / frames) * 1000) / 1000 };
}
/** raw per-frame state of the contact layer, for hunting slides */
function trace(name: string, from: number, to: number): string[] {
  mirror = name.endsWith('!'); const s = scripts[name.replace('!', '')], out: string[] = [], a = nina.animator as unknown as { feet: Record<string, number | boolean>[]; phase: number; contact: number; speed: number; reversed: boolean; strafe: number };
  begin(s); sim(s, from);
  while (time < to) {
    apply(s(time), 1 / 60);
    out.push(`${time.toFixed(3)} c${a.contact} v${a.speed.toFixed(2)} ph${a.phase.toFixed(3)} ${a.reversed ? 'rev' : ''} st${a.strafe.toFixed(2)} ` + a.feet.map((f, i) => { const p = nina.animator.nodes[i ? J.toeL : J.toeR].getAbsolutePosition(); return `${i ? 'L' : 'R'} ${f.on ? 'on ' : 'off'} x${(f.x as number).toFixed(3)} z${(f.z as number).toFixed(3)} y${(f.y as number).toFixed(3)} p${(f.p as number).toFixed(2)} w${(f.w as number).toFixed(2)} oz${(f.oz as number).toFixed(3)} world ${p.x.toFixed(3)} ${p.z.toFixed(3)}`; }).join(' | '));
  }
  return out;
}
Object.assign(window, { strip, measure, trace, scripts: Object.keys(scripts), ready: true });
