import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Bot, headlessSession } from './headless';
import type { Session } from '../../src/core/Session';
import type { Den } from '../../src/gameplay/Beasts';

const DT = 1 / 60;
let s: Session, b: Bot;
const den = (k: string): Den => s.world.dens.find((d) => d.o.key === k)!;
const go = (x: number, y: number, z: number): void => { s.newGame(); s.hp = 100; s.teleport(new Vector3(x, y, z)); };

describe('zwierzęta', { timeout: 60000 }, () => {
  beforeAll(async () => { s = await headlessSession(); b = new Bot(s); }, 60000);

  it('śpią, dopóki gracz nie wejdzie na ich teren, i nigdy go nie opuszczają', () => {
    go(0, 0.05, -69); b.wait(1);
    expect(s.world.dens.some((d) => d.awake)).toBe(false);
    for (const [k, x, y, z] of [['wolves-1', 0, 0.05, -22], ['bear', 0, -5.9, 86], ['pumas', 0, 0.05, 437], ['puma-top', 0, 40.05, 478]] as const) {
      go(x, y, z); const d = den(k), a = d.o.area; let woke = false;
      for (let t = 0; t < 7; t += DT) {
        b.tick(); woke ||= d.awake;
        for (const e of d.beasts) if (e.mind !== 'rest' && e.mind !== 'drop' && e.mind !== 'home') {
          expect(e.pos.x).toBeGreaterThanOrEqual(a.x0); expect(e.pos.x).toBeLessThanOrEqual(a.x1); expect(e.pos.z).toBeGreaterThanOrEqual(a.z0); expect(e.pos.z).toBeLessThanOrEqual(a.z1);
          expect(Math.abs(e.pos.y - d.o.y)).toBeLessThan(1.6);
        }
      }
      expect(woke, k).toBe(true);
    }
  }, 60000);

  it.each([['wolves-1', 0, 0.05, -22], ['bear', 0, -5.9, 86], ['pumas', 0, 0.05, 437]] as const)('%s: bierny gracz zostaje ranny, ale ma czas zareagować', (k, x, y, z) => {
    go(x, y, z); let first = 0, dead = 0;
    for (let t = 0; t < 60 && !dead; t += DT) { b.tick(); if (!first && s.hp < 99) first = t; if (s.hp <= 0) dead = t; }
    b.log.push(`${k}: pierwsza rana ${first.toFixed(1)} s, śmierć ${dead.toFixed(1)} s`);
    expect(first).toBeGreaterThan(1.4); expect(first).toBeLessThan(9);
    expect(dead).toBeGreaterThan(8); expect(dead).toBeLessThan(60);
    expect(den(k).awake || s.state.current === 'GAME_OVER').toBe(true);
    // a new attempt: everybody is back in the lair with full strength
    b.wait(2); s.retry();
    expect(den(k).awake).toBe(false);
    for (const e of den(k).beasts) expect(e.hp).toBe(e.n.hp);
  }, 60000);

  it('zabite zwierzę nie wraca po wczytaniu zapisu, ranne wraca zdrowe', () => {
    go(-13, 0.05, -20); const [p, q] = den('wolves-1').beasts; // within reach of the pistols
    for (let i = 0; i < p.n.hp; i++) p.hit(); q.hit();
    expect(p.alive).toBe(false); expect(q.hp).toBe(q.n.hp - 1);
    s.retry();
    expect(p.alive).toBe(false); expect(q.alive && q.hp === q.n.hp).toBe(true);
    s.newGame();
    expect(p.alive && p.hp === p.n.hp).toBe(true);
  });

  it('unik w bok przenosi w bok i chroni przed zębami, zwykły skok celującego do przodu zostaje skokiem', () => {
    go(20, 0.05, -52); s.teleport(new Vector3(0, 0.05, 14)); b.wait(1.6);
    const from = b.p.clone(), yaw = s.cam.yaw;
    for (let i = 0; i < 20; i++) b.tick({ aim: true });
    b.tick({ aim: true, moveX: 1, jump: true }); b.tick({ aim: true, moveX: 1 });
    expect(s.player.dodging).toBe(true);
    let top = 0; for (let t = 0; t < 0.6; t += DT) { b.tick({ aim: true }); top = Math.max(top, b.p.y - from.y); }
    const side = (b.p.x - from.x) * Math.cos(yaw) - (b.p.z - from.z) * Math.sin(yaw);
    expect(side).toBeGreaterThan(1.8); expect(top).toBeLessThan(0.5); expect(s.player.dodging).toBe(false);
    for (let i = 0; i < 20; i++) b.tick({ aim: true });
    b.tick({ aim: true, moveY: 1, jump: true }); b.tick({ aim: true, moveY: 1 });
    expect(s.player.dodging).toBe(false); expect(s.player.vel.y).toBeGreaterThan(5);
  });

  it('poza zasięgiem zwierząt nic nie rani', () => {
    go(-20, -2.35, 86); b.wait(0.3); den('bear').beasts[0].hit(); // up on the rocks of the west shelf
    const y = b.p.y; expect(y).toBeGreaterThan(-3);
    for (let t = 0; t < 12; t += DT) b.tick();
    expect(s.hp).toBe(100);
  }, 30000);

  it('apteczka leczy raz i tylko rannego', () => {
    go(-13, 0.05, -20); den('wolves-1').beasts.forEach((e) => { for (let i = 0; i < 9; i++) e.hit(); }); expect(den('wolves-1').beasts.some((e) => e.alive)).toBe(false); s.teleport(new Vector3(8.6, 0.3, -27));
    b.wait(1.6); expect(s.world.savePuzzles()['kit-1']).toEqual({ taken: false });
    s.damage(70); b.wait(0.1);
    expect(s.hp).toBe(90); expect(s.world.savePuzzles()['kit-1']).toEqual({ taken: true });
    s.damage(50); b.wait(0.2); expect(s.hp).toBe(40);
  });

  /** keeps the sights on an animal and the trigger down */
  const fire = (e: Den['beasts'][number], time: number, each: () => void = () => {}): void => {
    for (let t = 0, k = 0; t < time; t += DT, k++) {
      s.cam.update(DT, s.player, null); const d = e.at.subtract(s.cam.camera.position);
      s.cam.yaw = Math.atan2(d.x, d.z); s.cam.pitch = -Math.atan2(d.y, Math.hypot(d.x, d.z)); b.tick({ aim: true, shoot: k % 15 === 0 }); each();
    }
  };
  it('strzały z 40 m nie ranią i nie dają namierzyć, ale budzą', () => {
    go(-9, -5.9, 52); const e = den('bear').beasts[0], shots = s.combat.shots; fire(e, 6, () => expect(s.combat.lock === e).toBe(false));
    expect(s.combat.shots).toBeGreaterThan(shots + 10); expect(e.hp).toBe(e.n.hp);
    for (let i = 0; i < 40; i++) e.hit(); expect(e.alive).toBe(true); expect(e.hp).toBe(e.n.hp); expect(e.awake).toBe(true);
    s.newGame(); s.teleport(new Vector3(0, 0.05, 18)); const w = den('wolves-1').beasts[0]; for (let i = 0; i < 9; i++) w.hit(); expect(w.hp).toBe(w.n.hp);
  }, 60000);
  it('spoza legowiska nie da się ubić niedźwiedzia: kryje się, zdrowieje i wraca do walki, gdy ona zejdzie', () => {
    go(-20, -2.35, 86); s.hp = 100; const e = den('bear').beasts[0]; let hidden = false, low = 99, stood = 0; // up on the rocks of the west shelf
    b.wait(0.3); fire(e, 25, () => { hidden ||= e.mind === 'hide'; low = Math.min(low, e.hp); if (s.combat.lock === e && e.mind === 'pace') stood += DT; });
    expect(hidden).toBe(true); expect(e.alive).toBe(true); expect(low).toBeGreaterThan(e.n.hp * 0.7); expect(stood).toBeLessThan(6); expect(s.hp).toBe(100);
    b.wait(6); expect(e.hp).toBe(e.n.hp);
    s.teleport(new Vector3(0, -5.9, 87)); let back = false; for (let t = 0; t < 5; t += DT) { b.tick(); back ||= ['chase', 'charge', 'swipe', 'rear'].includes(e.mind); } expect(back).toBe(true);
  }, 60000);
  it('krok za legowisko po równej ziemi nie chroni: niedźwiedź idzie za nią, a w przepaść nie spada', () => {
    let out = 0, hurt = false;
    for (const [x, z] of [[-14.6, 87], [12.6, 87], [0, 82]] as const) {
      go(x, -5.9, z); const e = den('bear').beasts[0], a = den('bear').o.area; b.wait(0.2); e.hit(); // every new game builds the caves anew
      for (let t = 0; t < 9; t += DT) { b.tick(); hurt ||= s.hp < 99; s.hp = 100; out = Math.max(out, a.x0 - e.pos.x, e.pos.x - a.x1, a.z0 - e.pos.z, e.pos.z - a.z1); expect(Math.abs(e.pos.y - den('bear').o.y)).toBeLessThan(1.6); }
      b.log.push(`${x},${z}: poza legowiskiem ${out.toFixed(1)} m, ${e.mind} gracz ${b.where()}`);
    }
    console.log(b.log.join('\n')); expect(out).toBeGreaterThan(0.8); expect(out).toBeLessThan(10.1); expect(hurt).toBe(true);
  }, 60000);
  it('ranny poniżej połowy wpada w szał i jest szybszy', () => {
    go(0, -5.9, 87); const e = den('bear').beasts[0]; for (let i = 0; i < 12; i++) e.hit(); expect(e.fury).toBe(true); expect(e.mind).toBe('rear');
    let top = 0; for (let t = 0; t < 14; t += DT) { b.dir(t % 8 < 4 ? 8 : -8, 86, {}); s.hp = 100; top = Math.max(top, e.speed); } expect(top).toBeGreaterThan(e.n.run);
  }, 30000);
});
