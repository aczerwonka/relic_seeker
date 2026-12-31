import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import fs from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import HavokPhysics from '@babylonjs/havok';
import { Session } from '../../src/core/Session';
import { LightPool } from '../../src/core/LightPool';
import { createEnvironment } from '../../src/core/Environment';
import { AudioEngine } from '../../src/core/AudioEngine';
import { Materials } from '../../src/assets/ProceduralMaterials';
import { createFx } from '../../src/shaders/Fx';
import { EchoPuzzle, headReach } from '../../src/gameplay/PuzzleSystem';
import { HEAD_PERIOD } from '../../src/world/Zone5_JungleTemple';
import { emptyInput, type InputFrame } from '../../src/core/InputManager';
import { wrapAngle } from '../../src/gameplay/CharacterController';
import type { Ctx, ZoneId } from '../../src/core/contracts';

export async function headlessSession(storage: Storage | null = null, zones?: readonly ZoneId[]): Promise<Session> {
  const scene = new Scene(new NullEngine());
  const ctx: Ctx = { scene, quality: 'balanced', headless: true };
  const pool = new LightPool(scene, 'balanced');
  const wasm = fs.readFileSync('node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm');
  const hk = await HavokPhysics({ wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer });
  const s = new Session(ctx, { mats: new Materials(ctx, null), env: createEnvironment(ctx), pool, fx: createFx(ctx, pool), audio: new AudioEngine(), nina: null, storage, zones });
  s.build(hk);
  return s;
}

const DT = 1 / 60;
/** Plays through the public input only: walks, jumps, grabs, shoots like a person with a pad. */
export class Bot {
  log: string[] = [];
  constructor(readonly s: Session) {}
  get p(): Vector3 { return this.s.player.feet; }
  tick(i: Partial<InputFrame> = {}): void { this.s.tick(DT, { ...emptyInput(), jumpHeld: true, ...i }); }
  wait(t: number): void { for (let k = 0; k < t / DT; k++) this.tick(); }
  where(): string { const p = this.p; return `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}) ${this.s.player.mode} hp=${this.s.hp.toFixed(0)} ${this.s.state.current}`; }
  fail(m: string): never { throw new Error(`${m} @ ${this.where()}`); }
  /** full stick toward a point, camera looks there too */
  dir(x: number, z: number, extra: Partial<InputFrame> = {}, k = 1): void {
    this.s.cam.yaw = Math.atan2(x - this.p.x, z - this.p.z);
    this.tick({ moveY: k, ...extra });
  }
  walk(x: number, z: number, o: { tol?: number; sprint?: boolean; time?: number } = {}): void {
    const tol = o.tol ?? 0.25;
    for (let t = 0; t < (o.time ?? 30); t += DT) {
      const d = Math.hypot(x - this.p.x, z - this.p.z);
      if (d < tol) return;
      this.dir(x, z, { sprint: o.sprint }, d < 1 ? 0.45 : 1);
    }
    this.fail(`walk(${x}, ${z})`);
  }
  /** run along a line and jump at (jx, jz), steer to the landing point; climbs if an edge gets caught */
  jump(jx: number, jz: number, x: number, z: number, minY: number, o: { sprint?: boolean; climb?: boolean } = {}): void {
    const d0 = Math.hypot(x - jx, z - jz), ux = (x - jx) / d0, uz = (z - jz) / d0;
    for (let t = 0; t < 6; t += DT) {
      const along = (this.p.x - jx) * ux + (this.p.z - jz) * uz;
      if (along >= -0.08) break;
      this.dir(jx + ux * 0.5, jz + uz * 0.5, { sprint: o.sprint });
    }
    this.dir(x, z, { jump: true, sprint: o.sprint });
    for (let t = 0; t < 5; t += DT) {
      const d = Math.hypot(x - this.p.x, z - this.p.z), m = this.s.player.mode;
      if (m === 'ground' && t > 0.15) break;
      if (m === 'hang') { if (o.climb === false) return; this.dir(x, z, { jump: this.s.player.pose.state === 'hang' && Math.round(t / DT) % 20 === 0 }); continue; }
      if (d > 0.35) this.dir(x, z, { sprint: o.sprint }, Math.min(1, d)); else this.tick();
    }
    if (this.p.y < minY - 0.15 || this.s.player.mode !== 'ground') this.fail(`jump (${jx}, ${jz}) -> (${x}, ${z}) y>=${minY}`);
  }
  /** jump up at a wall in front, catch the edge, climb */
  climb(x: number, z: number, topY: number): void {
    this.dir(x, z, { jump: true });
    for (let t = 0; t < 5; t += DT) {
      const m = this.s.player.mode;
      if (m === 'ground' && t > 0.15) break;
      this.dir(x, z, { jump: m === 'hang' && Math.round(t / DT) % 20 === 0 });
    }
    if (Math.abs(this.p.y - topY) > 0.2) this.fail(`climb to ${topY}`);
  }
  /** jump and stay hanging */
  climb2(x: number, z: number): void {
    this.dir(x, z, { jump: true });
    for (let t = 0; t < 2 && this.s.player.mode !== 'hang'; t += DT) this.dir(x, z);
    if (this.s.player.mode !== 'hang') this.fail('climb2: no grab');
    this.wait(0.3);
  }
  block(): Vector3 { return this.s.world.interactables.find((i) => i.push)!.at; }
  use2(label: string): void {
    this.tick();
    if (!this.s.combat.current?.label.startsWith(label)) this.fail(`use2 "${label}", got "${this.s.combat.current?.label}"`);
    this.tick({ interact: true });
  }
  push(dx: number, dz: number, until: () => boolean): void {
    for (let t = 0; t < 25; t += DT) {
      if (until()) return;
      this.dir(this.p.x + dx, this.p.z + dz);
    }
    this.fail(`push, block ${this.block()}`);
  }
  /** rotate a mirror n times */
  turn(x: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) { this.dir(x, z, {}, 0.3); this.tick(); this.use('Obróć'); }
  }
  shimmy(dx: number, dz: number, meters: number): void {
    const from = this.p.clone();
    for (let t = 0; t < 14; t += DT) {
      if (this.s.player.mode !== 'hang') this.fail('shimmy: not hanging');
      if (Vector3.Distance(from, this.p) >= meters) return;
      this.dir(this.p.x + dx, this.p.z + dz);
    }
    this.fail(`shimmy ${meters} m, moved ${Vector3.Distance(from, this.p).toFixed(2)}`);
  }
  pullUp(): void {
    this.tick({ jump: true });
    for (let t = 0; t < 2 && this.s.player.mode !== 'ground'; t += DT) this.tick();
    if (this.s.player.mode !== 'ground') this.fail('pullUp');
  }
  use(label: string): void {
    this.tick(); // refresh context
    const c = this.s.combat.current;
    if (!c?.label.startsWith(label)) this.fail(`use "${label}", got "${c?.label}"`);
    const found = () => this.s.world.secrets.filter(Boolean).length, n = found();
    this.tick({ interact: true });
    this.wait(1.3);
    if (label === 'Podnieś' && found() !== n + 1) this.fail(`secret not collected, ${JSON.stringify(this.s.world.secrets)} current=${this.s.combat.current?.label}`);
  }
  /** wait for the pack to come and shoot it like a player: turn, aim, fire, step aside */
  fight(key: string): void {
    const den = this.s.world.dens.find((d) => d.o.key === key)!; let t = 0, wounds = 0, hp = this.s.hp;
    for (; t < 70; t += DT) {
      const k = Math.round(t / DT), f = this.p, living = den.beasts.filter((b) => b.alive);
      if (this.s.hp < hp - 1) wounds++; hp = this.s.hp;
      if (!living.length) { this.log.push(`${key}: ${t.toFixed(0)} s, ran ${wounds}, hp ${hp.toFixed(0)}`); this.wait(0.4); return; }
      if (t > 8 && !den.awake) this.fail(`fight ${key}: asleep`);
      if (this.s.state.current !== 'PLAYING') this.fail(`fight ${key}: lost`);
      const b = living.sort((x, y) => Vector3.Distance(x.pos, f) - Vector3.Distance(y.pos, f))[0];
      this.s.cam.update(DT, this.s.player, null);
      const c = this.s.cam.camera.position, d = b.at.subtract(c), near = Vector3.Distance(b.pos, f) < 4.5 && (b.mind === 'leap' || b.mind === 'charge' || b.mind === 'swipe');
      this.s.cam.yaw = Math.atan2(d.x, d.z); this.s.cam.pitch = -Math.atan2(d.y, Math.hypot(d.x, d.z));
      const a = den.o.area, right = Math.cos(this.s.cam.yaw), side = (f.x - (a.x0 + a.x1) / 2) * right - (f.z - (a.z0 + a.z1) / 2) * Math.sin(this.s.cam.yaw) > 0 ? -1 : 1;
      this.tick({ aim: true, shoot: den.awake && k % 24 === 0, moveX: near ? side : 0, jump: near && b.t > 0.2 && k % 10 === 0 });
    }
    this.fail(`fight ${key}: ${den.beasts.map((b) => `${b.mind} ${b.hp} (${b.pos.x.toFixed(1)}, ${b.pos.y.toFixed(1)}, ${b.pos.z.toFixed(1)})`).join('; ')}`);
  }
  shoot(at: Vector3): void {
    const still = () => this.s.world.targets.filter((t) => t.alive && !t.beast).length, before = still();
    for (let k = 0; k < 90; k++) {
      this.s.cam.update(DT, this.s.player, null);
      const c = this.s.cam.camera.position, d = at.subtract(c);
      this.s.cam.yaw = Math.atan2(d.x, d.z);
      this.s.cam.pitch = -Math.atan2(d.y, Math.hypot(d.x, d.z));
      this.tick({ aim: true, shoot: k > 40 && k % 20 === 0 });
      if (still() < before) { this.wait(0.3); return; }
    }
    this.fail(`shoot ${at} lock=${!!this.s.combat.lock}`);
  }
  /** answers the ringing crystals, round after round */
  echo(at: Vector3[]): void {
    const e = new EchoPuzzle(at.length);
    e.rounds.forEach((_, r) => {
      const seq = e.notes(r);
      this.wait(1.4 + seq.length * EchoPuzzle.NOTE);
      for (const i of seq) for (let k = 0; k < 45; k++) {
        this.s.cam.update(DT, this.s.player, null);
        const d = at[i].subtract(this.s.cam.camera.position);
        this.s.cam.yaw = Math.atan2(d.x, d.z);
        this.s.cam.pitch = -Math.atan2(d.y, Math.hypot(d.x, d.z));
        this.tick({ aim: true, shoot: k === 40 });
      }
    });
    if (!this.s.world.solved('echo')) this.fail('echo');
  }
  crouch(): void { this.wait(0.15); this.tick({ crouch: true }); }
  /** turn on the spot */
  face(x: number, z: number): void { for (let k = 0; k < 14; k++) this.dir(x, z, {}, 0.06); }
  /** crypt: turns the statues until each looks where the inscription says; the middle one first, it drags the others along */
  guardians(): void {
    const turn = (i: number, n: number): void => { if (!n) return; this.walk([-29.4, -26, -22.6][i], -3.9); this.dir([-29.4, -26, -22.6][i], -5.7, {}, 0.3); for (let k = 0; k < n; k++) this.use('Obróć'); };
    turn(1, 1); turn(0, 2); turn(2, 3);
  }
  /** carried up by the water to the hatch, out into the courtyard */
  floodOut(): void {
    for (let t = 0; t < 40 && this.p.y < -3.4; t += DT) { const d = Math.hypot(-27.6 - this.p.x, 5.6 - this.p.z); if (d > 0.5) this.dir(-27.6, 5.6, {}, 0.6); else this.tick(); }
    this.walk(-27.6, 6.9, { tol: 0.3 });
    this.climb(-27.6, 10, -1.5);
    this.walk(-27.4, 9.4);
    this.climb(-24, 9.4, 0);
  }
  /** jump at creepers in front and hold on */
  vineOn(x: number, z: number): void {
    this.dir(x, z, { jump: true });
    for (let t = 0; t < 2 && this.s.player.mode !== 'vine'; t += DT) this.dir(x, z);
    if (this.s.player.mode !== 'vine') this.fail('vineOn: no grab');
  }
  /** climb with the stick toward (dx, dz) until the feet are at y */
  vineClimb(dx: number, dz: number, y: number): void {
    for (let t = 0; t < 12; t += DT) {
      if (this.p.y >= y - 0.05) return;
      if (this.s.player.mode !== 'vine') this.fail(`vineClimb to ${y}`);
      this.dir(this.p.x + dx, this.p.z + dz);
    }
    this.fail(`vineClimb to ${y}: stuck`);
  }
  /** over the top edge */
  vineUp(dx: number, dz: number, top: number): void {
    for (let t = 0; t < 12 && this.s.player.mode !== 'ground'; t += DT) this.dir(this.p.x + dx, this.p.z + dz);
    if (this.s.player.mode !== 'ground' || Math.abs(this.p.y - top) > 0.2) this.fail(`vineUp to ${top}`);
  }
  /** off one wall of creepers to the one opposite */
  leap(dx: number, dz: number): void {
    this.wait(0.2);
    this.dir(this.p.x + dx, this.p.z + dz, { jump: true });
    for (let t = 0; t < 2; t += DT) { this.dir(this.p.x + dx, this.p.z + dz); if (t > 0.1 && this.s.player.mode !== 'air') break; }
    if (this.s.player.mode !== 'vine') this.fail('leap');
  }
  /** wait until a serpent has just come out */
  /** waits until the head has just come out, or stays out long enough (looking at the end alone would miss it going in and out again) */
  untilHead(i: number): void {
    for (let n = 0; n < 900; n++) { const out = (d: number) => headReach(this.s.world.time + d, HEAD_PERIOD, i) === 1; if (out(0) && (!out(-0.25) || out(1.3) && out(2.6))) return; this.tick(); }
    this.fail(`head ${i}`);
  }
  yawError(): number { return wrapAngle(this.s.cam.yaw - this.s.player.yaw); }
}

/** runs and jumps outwards from every place, along many bearings */
export async function edges(spots: [number, number, number][], bearings: number, floor: number, seconds: number, under?: (p: Vector3) => boolean): Promise<string[]> {
  const s = await headlessSession(), b = new Bot(s), out: string[] = [];
  s.newGame(); b.wait(0.2);
  for (const [x, y, z] of spots) for (let i = 0; i < bearings; i++) {
    const a = (i / bearings) * Math.PI * 2 + 0.13;
    s.teleport(new Vector3(x, y, z)); s.hp = 100;
    for (let k = 0; k < seconds * 60; k++) {
      b.dir(b.p.x + Math.sin(a) * 5, b.p.z + Math.cos(a) * 5, { jump: k % 24 === 12, sprint: i % 2 === 0 });
      if (b.p.y < floor || under?.(b.p)) { out.push(`${x},${z} kierunek ${i}: ${b.where()}`); break; }
    }
  }
  return out;
}
