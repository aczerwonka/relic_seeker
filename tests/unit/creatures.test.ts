import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Bot, headlessSession } from './headless';
import type { Session } from '../../src/core/Session';
import { type Den, NATURE } from '../../src/gameplay/Beasts';
import { LevelKit } from '../../src/world/LevelKit';
import type { BeastKind } from '../../src/assets/beasts/species';
import type { Act, BeastPose } from '../../src/assets/beasts/rig';
import { SCORPION } from '../../src/assets/beasts/Scorpion';
import { MUMMY } from '../../src/assets/beasts/Mummy';
import { SENTINEL } from '../../src/assets/beasts/Sentinel';

const DT = 1 / 60, Z = -30, HALF = 7;
/** every kind has a floor of 14 x 14 m of its own, far beside the courtyard; there she stands and there they sleep */
const HALLS: readonly [string, BeastKind, number, (readonly [number, number])[]][] = [
  ['jaguar', 'jaguar', 200, [[0, 5]]], ['jackals', 'jackal', 250, [[-4, 5], [0, 5.5], [4, 5]]], ['scorpion', 'scorpion', 300, [[0, 5]]], ['scorpions', 'scorpion', 350, [[-4, 5], [4, 5]]],
  ['mummy', 'mummy', 400, [[0, 5]]], ['mummies', 'mummy', 450, [[-4, 5], [4, 5]]], ['sentinel', 'sentinel', 500, [[0, 5]]],
];
let s: Session, b: Bot;
const say = (t: string): void => { process.stdout.write(t + '\n'); };
const den = (k: string): Den => s.world.dens.find((d) => d.o.key === 't-' + k)!;
const hall = (k: string): number => HALLS.find((h) => h[0] === k)![2];
const enter = (k: string, dz = -4): Den => { s.newGame(); s.hp = 100; s.teleport(new Vector3(hall(k), 0.05, Z + dz)); return den(k); };
const each = HALLS.map((h) => [h[0], h[1]] as const);

describe('stwory z piramid', () => {
  beforeAll(async () => {
    s = await headlessSession(null, [1]); b = new Bot(s);
    const k = new LevelKit(s, 1); s.world.roots.set(1, k.root);
    for (const [key, kind, x, spots] of HALLS) {
      k.box(x, -0.5, Z, 24, 1, 24);
      k.den({ key: 't-' + key, kind, y: 0, area: { x0: x - HALF, x1: x + HALF, z0: Z - HALF, z1: Z + HALF }, wake: 10.5, spots: spots.map(([dx, dz]) => ({ x: x + dx, z: Z + dz, yaw: Math.PI })), name: kind === 'sentinel' ? 'Strażnik' : undefined });
    }
    s.ctx.scene.onBeforePhysicsObservable.notifyObservers(s.ctx.scene);
  }, 60000);

  it.each(each)('%s: śpi, dopóki ona nie podejdzie, i nie opuszcza swojego terenu', (k) => {
    const d = enter(k, -11), l = NATURE[d.o.kind].leash, a = d.o.area; b.wait(2); expect(d.awake).toBe(false);
    s.teleport(new Vector3(hall(k), 0.05, Z - 4)); let woke = false, out = 0;
    for (let t = 0; t < 25; t += DT) { // she runs in circles, also out of the ground and back
      s.hp = 100; b.dir(hall(k) + 11 * Math.sin(t * 0.7), Z + 11 * Math.cos(t * 0.7)); woke ||= d.awake;
      for (const e of d.beasts) { out = Math.max(out, a.x0 - e.pos.x, e.pos.x - a.x1, a.z0 - e.pos.z, e.pos.z - a.z1); expect(Math.abs(e.pos.y)).toBeLessThan(0.3); }
    }
    expect(woke).toBe(true); expect(out).toBeLessThan(l + 0.1);
  }, 60000);

  it.each(each)('%s: bierny gracz zostaje ranny, ale ma czas zareagować', (k) => {
    for (const [dx, dz] of [[0, -4], [5, -3], [-5, 1]]) {
      const d = enter(k); s.teleport(new Vector3(hall(k) + dx, 0.05, Z + dz)); let first = 0, dead = 0;
      for (let t = 0; t < 70 && !dead; t += DT) { b.tick(); if (!first && s.hp < 99) first = t; if (s.hp <= 0) dead = t; }
      say(`${k}: pierwsza rana ${first.toFixed(1)} s, śmierć ${dead.toFixed(1)} s`);
      expect(first).toBeGreaterThan(1.4); expect(first).toBeLessThan(9); expect(dead).toBeGreaterThan(8); expect(dead).toBeLessThan(60);
      b.wait(2); s.retry(); expect(d.awake).toBe(false); for (const e of d.beasts) expect(e.hp).toBe(e.n.hp);
    }
  }, 60000);

  it.each(each)('%s: gracz z padem wygrywa', (k) => {
    const left: number[] = [], time: number[] = [];
    for (let i = 0; i < 5; i++) { const d = enter(k); let t = 0; const tick = b.tick.bind(b); b.tick = (e) => { t += DT; tick(e); }; try { b.fight('t-' + k); } finally { b.tick = tick; } expect(d.beasts.every((e) => !e.alive)).toBe(true); left.push(Math.round(s.hp)); time.push(Math.round(t)); }
    say(`${k}: zostaje ${left} zdrowia po ${time} s`);
    for (const h of left) expect(h).toBeGreaterThanOrEqual(20);
  }, 90000);

  it.each(each)('%s: ginie od tylu kul, ile ma sił, i nie wraca po wczytaniu', (k) => {
    const d = enter(k); s.teleport(new Vector3(hall(k), 0.05, Z)); for (const e of d.beasts) for (let i = 0; i < e.n.hp; i++) { expect(e.alive).toBe(true); e.hit(); }
    expect(d.beasts.some((e) => e.alive)).toBe(false); s.retry(); b.wait(1); expect(d.beasts.some((e) => e.alive || e.awake)).toBe(false);
    s.newGame(); expect(d.beasts.every((e) => e.alive && e.hp === e.n.hp)).toBe(true);
  });

  it('mumia pada, wstaje raz, a na podłodze można ją dobić', () => {
    const d = enter('mummy'), e = d.beasts[0], n = e.n; b.wait(3); s.hp = 100;
    for (let i = 0; i < n.hp - n.fall!; i++) e.hit();
    expect(e.mind).toBe('fallen'); expect(e.alive).toBe(true); const hp = s.hp;
    for (let t = 0; t < 3.5; t += DT) { b.tick(); expect(e.mind).toBe('fallen'); expect(s.hp).toBeGreaterThanOrEqual(hp); }
    for (let t = 0; t < 1; t += DT) b.tick(); expect(e.awake && e.mind !== 'fallen').toBe(true);
    for (let i = 0; i < n.fall! - 1; i++) { e.hit(); expect(e.mind).not.toBe('fallen'); } e.hit(); expect(e.alive).toBe(false);
    const again = enter('mummy').beasts[0]; for (let i = 0; i < n.hp; i++) again.hit(); expect(again.alive).toBe(false);
  });

  /** she stands still until the blow comes, then does what `act` says */
  const smash = (act: (t: number) => boolean): { hurt: number; seen: boolean } => {
    const e = enter('sentinel').beasts[0]; s.teleport(new Vector3(hall('sentinel'), 0.05, Z)); let seen = false, hurt = 0;
    e.blows = 1;
    for (let t = 0; t < 14; t += DT) {
      const on = e.mind === 'swipe' && e.heavy; if (seen && !on) break; if (on && !seen) { seen = true; s.player.teleport(new Vector3(e.pos.x + Math.sin(e.yaw) * 4.6, 0.05, e.pos.z + Math.cos(e.yaw) * 4.6), 0); } // out from under the axe, only the wave comes
      const was = s.hp; b.tick({ jump: on && act(e.t) }); if (on) hurt += Math.max(0, was - s.hp); else s.hp = 100;
      if (!on && e.mind === 'charge') { e.set('chase'); s.player.teleport(new Vector3(e.pos.x, 0.05, e.pos.z - 2.8), 0); }
    }
    return { hurt, seen };
  };
  it('gracz, który przegapia co drugi atak, wygrywa ze wszystkim, a strażnik jest najtrudniejszy', () => {
    const left: Record<string, number> = {};
    for (const [k] of each) {
      const got: number[] = []; for (let i = 0; i < 4; i++) {
        const d = enter(k), tick = b.tick.bind(b); let n = 0, was = false;
        b.tick = (e) => { const on = d.beasts.some((x) => x.mind === 'leap' || x.mind === 'charge' || x.mind === 'swipe'); if (on && !was) n++; was = on; tick(n % 2 ? { ...e, jump: false, moveX: 0 } : e); };
        try { b.fight('t-' + k); } catch { s.hp = 0; } finally { b.tick = tick; } got.push(Math.round(s.hp));
      }
      left[k] = got.reduce((a, c) => a + c) / got.length; say(`${k}: niezdarny gracz kończy z ${got}`);
    }
    for (const [k, v] of Object.entries(left)) { expect(v, k).toBeGreaterThan(5); if (k !== 'sentinel') expect(v, k).toBeGreaterThan(left.sentinel); }
  }, 90000);
  it('falę po ciosie strażnika w podłogę da się przeskoczyć, stojącą rani', () => {
    const still = smash(() => false); expect(still.seen).toBe(true); expect(still.hurt).toBeGreaterThan(5);
    const T = NATURE.sentinel.smash!; let ok = 0; for (const k of [0, 0.05, 0.1]) { const j = smash((t) => Math.abs(t - T.T * T.at - 0.02 - k) < DT / 1.9); expect(j.seen).toBe(true); if (!j.hurt) ok++; }
    expect(ok).toBeGreaterThan(0);
  }, 60000);
  it('każdy cios strażnika jest zapowiedziany, a poniżej połowy sił jest szybszy', () => {
    const n = NATURE.sentinel; expect(n.blow!.T * n.blow!.from / n.rage!).toBeGreaterThan(0.6); expect(n.smash!.T * n.smash!.at / n.rage!).toBeGreaterThan(0.8); expect(n.charge!.ready).toBeGreaterThan(0.6);
    const e = enter('sentinel').beasts[0]; s.teleport(new Vector3(hall('sentinel'), 0.05, Z)); for (let i = 0; i < n.hp / 2; i++) e.hit(); expect(e.fury).toBe(true); expect(s.world.boss?.name).toBe('Strażnik: szał');
  });
  it('skorpion chodzi bokiem, twarzą do niej', () => {
    const e = enter('scorpion').beasts[0]; let side = 0, face = 0, n = 0;
    for (let t = 0; t < 12; t += DT) { b.tick(); s.hp = 100; if (e.mind !== 'circle' || e.t < 0.4 || e.speed < 1) continue; const f = s.player.feet, d = Math.atan2(f.x - e.pos.x, f.z - e.pos.z) - e.yaw; n++; if (Math.cos(d) > 0.75) face++; if (Math.abs(Math.sin(e.course - e.yaw)) > 0.6) side++; }
    expect(n).toBeGreaterThan(20); expect(face / n).toBeGreaterThan(0.85); expect(side / n).toBeGreaterThan(0.6);
  });
});

/** the puppets alone: name, design, height of the head, speeds it walks at, moves it knows */
const BODIES = [['scorpion', SCORPION, [1.1, 2.8, 5], ['sting', 'rear', 'hit', 'dead']], ['mummy', MUMMY, [0.9, 1.9, 2.6], ['swipe', 'rear', 'fall', 'hit', 'dead']], ['sentinel', SENTINEL, [1.4, 2.5, 7], ['swipe', 'smash', 'charge', 'rear', 'hit', 'dead']]] as const;
describe('ciała stworów', () => {
  const nodes = (n: number): never[] => Array.from({ length: n }, () => ({ position: { set() {} }, scaling: { set() {} }, rotationQuaternion: { set() {} } })) as never[];
  const pose = (o: Partial<BeastPose> = {}): BeastPose => ({ speed: 0, turn: 0, low: 0, act: '', t: 0, lookY: 0, lookP: 0, snarl: 1, ...o });
  it.each(BODIES)('%s: siatki są całe, przypięte do kości i zawsze takie same', (_, d) => {
    const one = d.build(1.4), two = d.build(1.4), top = d.joints.length;
    for (const g of [one.solid, one.glow, ...(one.crack ? [one.crack] : [])]) { expect(g.idx.length).toBeGreaterThan(60); expect(g.pos.every(Number.isFinite) && g.nor.every(Number.isFinite)).toBe(true); expect(Math.max(...g.idx.slice(0, 60000))).toBeLessThan(g.pos.length / 3); expect(g.mi.every((j) => j >= 0 && j < top) && g.mw.every(Number.isFinite)).toBe(true); }
    expect(two.solid.pos).toEqual(one.solid.pos); expect(two.solid.idx).toEqual(one.solid.idx);
  }, 60000);
  it.each(BODIES)('%s: stopy nie ślizgają się po ziemi ani w niej nie toną', (name, d, speeds) => {
    const worst: string[] = [];
    for (const v of [0, ...speeds]) {
      const r = d.puppet(nodes(d.joints.length)), p = pose({ speed: v }), slides: number[] = []; for (let i = 0; i < 120; i++) r.update(DT, p);
      const was = d.feet.map((f) => [...r.place(f)]), prev = d.feet.map(() => false); let under = 9;
      for (let i = 0; i < 240; i++) {
        r.update(DT, p); const down = (r as unknown as { down: boolean[] }).down;
        d.feet.forEach((f, l) => { const q = r.place(f); expect(q.every(Number.isFinite)).toBe(true); under = Math.min(under, q[1] - d.joints[f].at[1]); if (down[l] && prev[l] && !(name === 'mummy' && l === 1)) slides.push(Math.abs((q[2] - was[l][2]) / DT + v)); prev[l] = down[l]; was[l] = [...q]; });
      }
      // the mummy drags its other foot on purpose
      const slide = slides.sort((a, c) => a - c)[Math.floor(slides.length * 0.85)] ?? 0; if (v) expect(slides.length).toBeGreaterThan(20); say(`${name} v ${v}: poślizg ${slide.toFixed(2)} m/s, najniżej ${under.toFixed(3)} m`);
      if (slide > 0.35 + v * 0.15) worst.push(`v ${v}: poślizg ${slide.toFixed(2)}`); if (under < -0.05) worst.push(`v ${v}: stopa ${under.toFixed(3)} m w ziemi`);
    }
    expect(worst).toEqual([]);
  });
  it.each(BODIES)('%s: ruchy płyną bez skoków, a martwe ciało leży nisko', (name, d, _, acts) => {
    const seconds: Partial<Record<Act, number>> = { sting: 1.25, swipe: name === 'mummy' ? 1.3 : 1.7, smash: 2.3, charge: 0.85, fall: 3.7, rear: 1.8, hit: 0.4, dead: NATURE[name].dying };
    for (const act of acts as readonly Act[]) {
      const r = d.puppet(nodes(d.joints.length)), all = d.joints.map((_, j) => j).filter((j) => d.joints[j].name !== 'wave'); for (let i = 0; i < 90; i++) r.update(DT, pose());
      let was = all.map((j) => [...r.place(j)]), jump = 0, where = ''; const n = Math.round(seconds[act]! / DT), high = Math.max(...was.map((q) => q[1]));
      for (let i = 1; i <= n + 30; i++) { r.update(DT, pose(i <= n || act === 'dead' ? { act, t: Math.min(1, i / n) } : {})); all.forEach((j, k) => { const q = r.place(j), m = Math.hypot(q[0] - was[k][0], q[1] - was[k][1], q[2] - was[k][2]) / DT; expect(q.every(Number.isFinite)).toBe(true); if (m > jump) { jump = m; where = `${d.joints[j].name} t ${(i / n).toFixed(2)}`; } was[k] = [...q]; }); }
      say(`${name} ${act}: najszybciej ${jump.toFixed(1)} m/s (${where})`); expect(jump, `${act}: ${where}`).toBeLessThan(act === 'sting' ? 30 : 24);
      if (act === 'dead') expect(Math.max(...was.map((q) => q[1]))).toBeLessThan(high * (name === 'scorpion' ? 0.62 : 0.45)); // its dead legs curl up over the body
    }
  });
});
