import type { Bot } from './headless';
import { bladeAngle } from '../../src/gameplay/PuzzleSystem';
import { ferry } from '../../src/gameplay/TombPuzzles';
import { spikeReach } from '../../src/world/Mechanics';
import { bladeHits } from '../../src/world/Zone4_SunSanctum';
import { barqueOne, barqueThree, barqueTwo, CROWN, GALLERY, JARS, LEVEL, makeJarLock, RIVER, SHAFT, shuttleAt, SPIKES } from '../../src/world/Zone8_PharaohTomb';

const DT = 1 / 60, S = SHAFT, G = GALLERY, R = RIVER;
/** waits for a moment that a player can see coming */
const until = (b: Bot, what: string, ok: (time: number) => boolean, seconds = 40, keep: () => void = () => b.tick()): void => { for (let t = 0; t < seconds; t += DT) { if (ok(b.s.world.time)) return; keep(); } b.fail(`czekanie: ${what}`); };
/** stays at a place of a moving deck */
const stay = (b: Bot, x: () => number, z: () => number): void => { const dx = x() - b.p.x, dz = z() - b.p.z, d = Math.hypot(dx, dz); if (d > 0.3) b.dir(x(), z(), {}, Math.min(0.55, d * 0.6)); else b.tick(); };
/** jump at something that moves: steers after it until she stands */
function hop(b: Bot, x: () => number, z: () => number, minY: number): void {
  b.dir(x(), z(), { jump: true });
  for (let t = 0; t < 4; t += DT) {
    const m = b.s.player.mode, d = Math.hypot(x() - b.p.x, z() - b.p.z);
    if (m === 'ground' && t > 0.2) break;
    b.dir(x(), z(), { jump: m === 'hang' && Math.round(t / DT) % 20 === 0 }, d > 0.35 ? Math.min(1, Math.max(0.3, d * 0.8)) : 0.02);
  }
  if (b.s.player.mode !== 'ground' || b.p.y < minY - 0.2 || Math.hypot(x() - b.p.x, z() - b.p.z) > 4) b.fail(`hop -> (${x().toFixed(1)}, ${z().toFixed(1)}) y>=${minY}`);
}
/** past a pendulum that hangs across a way along x */
function past(b: Bot, x: number, z: number, dir: number, o: { deck: number; length: number; period: number }, phase: number): void {
  b.walk(x - dir * 1.25, z, { tol: 0.2 });
  until(b, 'ostrze', (time) => { for (let t = 0; t < 0.75; t += 0.05) if (bladeHits({ x: 0, y: o.deck, z: x }, o.deck + 0.22 + o.length, x, bladeAngle(time + t, o.period, phase), o.length)) return false; return true; });
  b.walk(x + dir * 1.3, z, { tol: 0.3 });
}

export function way(b: Bot): void {
  b.walk(0, 1088);
  SPIKES.z.forEach((z, i) => {
    b.walk(0, z - 1.5, { tol: 0.2 });
    until(b, 'kolce', (time) => { for (let t = 0; t < 0.95; t += 0.05) if (spikeReach(time + t, SPIKES.period, i / 3) > 0.5) return false; return true; });
    b.walk(0, z + 1.6, { tol: 0.35 });
  });
  b.walk(0, 1101);
  b.jump(0, 1121.4, 0, 1127, LEVEL.hall);
}
export function guard(b: Bot): void {
  b.walk(0, 1127.4);
  b.walk(-1, 1131);
  b.fight('z8-guard');
  b.walk(0, 1140); b.wait(3); b.walk(0, 1149);
}
export function hall(b: Bot): void {
  b.walk(0, 1148.4); b.walk(0, 1158); b.fight('z8-scorpions');
  const lock = makeJarLock();
  for (const i of [0, 1, 3, 2]) {
    const [x, z] = JARS[i];
    b.walk(0, z); b.walk(x - Math.sign(x) * 1.6, z, { tol: 0.2 }); b.dir(x, z, {}, 0.3);
    for (let n = lock.left(i); n > 0; n--) b.use('Obróć');
  }
  if (!b.s.world.solved('z8-jars')) b.fail('urny');
  b.wait(3);
}
export function shaft(b: Bot): void {
  b.walk(0, 1162); b.walk(16.6, 1162);
  const [a, c] = S.slabs, [t0, t1, t2] = S.tiles;
  b.walk(17.6, 1160.4);
  b.jump(17.8, 1159.5, a[0], a[2], a[1]);
  b.jump(18.8, 1154.6, c[0], c[2], c[1]);
  b.jump(21.4, 1150.6, t0[0], t0[2], t0[1]);
  b.jump(26.1, 1149.5, t1[0], t1[2], t1[1]);
  b.jump(30.6, 1150.1, t2[0], t2[2], t2[1]);
  b.jump(35.1, 1149.6, 39, 1150.4, -4.4);
}
export function shaft2(b: Bot): void {
  b.walk(40.2, 1152.6, { tol: 0.2 });
  const on = { x: () => S.shuttle.x, z: () => shuttleAt(b.s.world.time) };
  until(b, 'prom', (t) => shuttleAt(t) < 1155.7 && shuttleAt(t + 1) < 1155.9);
  hop(b, on.x, on.z, S.shuttle.y);
  // the thief's niche on the way, then on with the next crossing
  until(b, 'nisza', () => on.z() > 1161 && on.z() < 1161.8, 20, () => stay(b, () => 41, on.z));
  hop(b, () => 44.6, () => 1161.5, -4.2);
  b.walk(44.7, 1161.5); b.dir(46, 1161.5, {}, 0.3); b.use('Podnieś');
  b.walk(44, 1161.5, { tol: 0.2 });
  until(b, 'prom z niszy', (t) => shuttleAt(t + 0.5) > 1160.8 && shuttleAt(t + 0.5) < 1162.2 && shuttleAt(t + 0.6) > shuttleAt(t));
  hop(b, on.x, on.z, S.shuttle.y);
  until(b, 'koniec promu', () => on.z() > 1167.2, 20, () => stay(b, () => S.shuttle.x, on.z));
  hop(b, () => 40, () => 1172.6, -4);
  b.walk(38.4, S.blades.z);
  S.blades.x.forEach((x, i) => past(b, x, S.blades.z, -1, S.blades, i * 0.27));
  b.walk(23.7, S.blades.z, { tol: 0.2 });
  const y = (t: number): number => S.lift.y0 + (S.lift.y1 - S.lift.y0) * ferry(t, S.lift.period, 0, 0.12);
  until(b, 'winda', (t) => y(t) < -4.1 && y(t + 0.6) < -3.8);
  hop(b, () => S.lift.x, () => S.lift.z, S.lift.y0);
  until(b, 'winda w górze', (t) => y(t) > -2.1);
  hop(b, () => 18.4, () => 1172, -2);
  b.walk(17.6, 1172); b.dir(16.2, 1172, {}, 0.3); b.use('Weź');
  b.walk(17.4, 1168); b.jump(17.4, 1166.9, 17.2, 1163.6, LEVEL.hall);
  b.walk(16, 1162); b.walk(0, 1162);
}
export function crypt(b: Bot): void {
  b.walk(-10, 1162); b.walk(-19, 1162); b.walk(-23, 1165);
  for (let i = 0; i < 3; i++) b.fight(`z8-crypt-${i}`);
  b.wait(2.5);
  b.walk(-31, 1165); b.walk(-34, 1162.4); b.walk(-36.3, 1162, { tol: 0.2 }); b.dir(-37.6, 1162, {}, 0.3); b.use('Weź');
  b.walk(-34, 1162.4); b.walk(-31, 1165); b.walk(-24, 1165); b.walk(-20, 1162); b.walk(-12, 1162); b.walk(0, 1162);
}
export function court(b: Bot): void {
  b.walk(0, 1174); b.wait(2); b.walk(0, 1184.4);
  b.fight('z8-jackals');
  b.walk(-1.95, 1195.3, { tol: 0.2 }); b.dir(-1.95, 1196.6, {}, 0.3); b.use('Połóż serce');
  b.walk(-1.95, 1194); b.walk(1.95, 1194); b.walk(1.95, 1195.3, { tol: 0.2 }); b.dir(1.95, 1196.6, {}, 0.3); b.use('Połóż pióro');
  b.wait(3);
  b.walk(2.6, 1199); b.walk(0, 1201.4); b.walk(-2, 1210.2);
}
/** jump over a low beam, duck under a high one, always on a moving deck */
function beams(b: Bot): { over: (deck: () => number, z: number, x: number, v: number) => void; under: (deck: () => number, z: number, x: number, dir: number) => void } {
  const D = LEVEL.deck;
  const over = (deck: () => number, z: number, x: number, v: number): void => { // jump when the beam is one stride ahead
    until(b, `belka ${x}`, () => Math.abs(x - b.p.x) < v * 0.42 + 0.25, 30, () => stay(b, deck, () => z));
    b.tick({ jump: true }); for (let t = 0; t < 1.4 && (t < 0.2 || b.s.player.mode !== 'ground'); t += DT) b.tick();
    if (b.p.y < D - 0.1) b.fail(`belka ${x}`);
  };
  const under = (deck: () => number, z: number, x: number, dir: number): void => { until(b, `strop ${x}`, () => (x - b.p.x) * dir < 2.6, 30, () => stay(b, deck, () => z)); b.crouch(); until(b, `pod stropem ${x}`, () => (b.p.x - x) * dir > 1); b.crouch(); b.wait(0.1); if (b.s.player.crouching) b.crouch(); };
  return { over, under };
}
export function river(b: Bot): void {
  const w = b.s.world, D = LEVEL.deck, Q = LEVEL.quay;
  b.walk(0, 1210.4);
  b.walk(3.2, 1208.5, { tol: 0.2 }); b.crouch(); b.walk(7.6, 1208.5); b.crouch(); b.wait(0.2);
  b.walk(8.6, 1207.8); b.dir(9.8, 1207.6, {}, 0.3); b.use('Podnieś');
  b.walk(7.4, 1208.5, { tol: 0.2 }); b.crouch(); b.walk(3.2, 1208.5); b.crouch(); b.wait(0.2);
  b.walk(-3, 1210.4); b.walk(-10.6, 1211.2, { tol: 0.2 });
  // first arm
  const z1 = (): number => R.one.z, x1 = (): number => barqueOne(w.time);
  until(b, 'barka 1', (t) => barqueOne(t) < R.one.x0 + 0.05 && barqueOne(t + 0.8) < R.one.x0 + 0.3);
  hop(b, x1, z1, D);
  const { over, under } = beams(b);
  over(x1, R.one.z, R.one.low[0], 2.9); under(x1, R.one.z, R.one.high, 1); over(x1, R.one.z, R.one.low[1], 2.9);
  until(b, 'brzeg', () => x1() > R.one.x1 - 0.1, 20, () => stay(b, () => x1() + 1.8, z1));
  hop(b, () => 16.4, () => 1219.4, Q);
  b.walk(18, 1221.4); b.walk(15.8, 1224.9 - 0.4, { tol: 0.6 });
}
export function river2(b: Bot): void {
  // second arm: from barque to barque
  const w = b.s.world, D = LEVEL.deck, { over, under } = beams(b);
  const a = (): number => barqueTwo(w.time, 0), c = (): number => barqueTwo(w.time, 1), z2 = (): number => R.two.z;
  b.walk(16.6, 1225, { tol: 0.2 });
  until(b, 'barka 2', (t) => barqueTwo(t, 0) > 15.4 && barqueTwo(t + 0.8, 0) > 15.2);
  hop(b, a, z2, D);
  over(a, R.two.z, R.two.low, 1.7);
  until(b, 'spotkanie', () => a() - c() < 7.1, 20, () => stay(b, () => a() - 1.6, z2));
  hop(b, () => c() + 0.9, z2, D);
  under(c, R.two.z, R.two.high, -1);
  until(b, 'brzeg zachodni', () => c() < -14.7, 20, () => stay(b, () => c() - 1.2, z2));
  hop(b, () => -17.2, () => 1232.4, LEVEL.gallery);
  // third arm: against the procession
  b.walk(-15.7, R.three.z, { tol: 0.2 });
  const at = (i: number, t = w.time): { x: number; sunk: number } => barqueThree(t, i), z3 = (): number => R.three.z;
  let i = -1;
  until(b, 'procesja', (t) => { i = [0, 1, 2, 3, 4].find((n) => { const p = at(n, t + 0.7), q = at(n, t + 1.6); return p.x > -11.4 && p.x < -10.4 && q.sunk < 0.05; }) ?? -1; return i >= 0; });
  hop(b, () => at(i).x, z3, D);
  for (let n = 0; n < 14; n++) {
    const x = at(i).x;
    if (x > 5.9) break;
    const next = [0, 1, 2, 3, 4].map((m) => ({ m, p: at(m), q: at(m, w.time + 0.9) })).filter((o) => o.p.x > x + 3 && o.p.x < x + 8 && o.p.sunk < 0.05 && o.q.sunk < 0.05)[0];
    if (!next) { for (let t = 0; t < 0.2; t += DT) stay(b, () => at(i).x + 1.2, z3); n--; if (at(i).x < -11) b.fail('procesja uciekła'); continue; }
    for (let t = 0; t < 1.5 && b.p.x < at(i).x + 1.35; t += DT) b.dir(at(i).x + 2, z3());
    i = next.m; hop(b, () => at(i).x - 0.5, z3, D);
  }
  for (let t = 0; t < 1.5 && b.p.x < at(i).x + 1.4; t += DT) b.dir(at(i).x + 2, z3());
  hop(b, () => 13.6, () => 1236, LEVEL.gallery);
  b.walk(19, 1239); b.walk(20.6, 1239.3, { tol: 0.3 }); b.dir(20.6, 1240.4, {}, 0.3); b.use('Otwórz wrota');
  b.wait(2.5); b.walk(17, 1240.4); b.walk(17, 1245.6);
}
export function gallery(b: Bot): void {
  const Y = LEVEL.gallery;
  const pull = (x: number): void => { b.walk(x, 1246.7, { tol: 0.2 }); b.dir(x, 1247.7, {}, 0.3); b.use('Otwórz wrota na'); };
  pull(19.8);
  b.walk(17, 1246); b.jump(14.9, 1246, 10.9, 1246, Y); b.walk(7.4, 1246);
  pull(7.2);
  b.walk(6.8, 1246); b.jump(6, 1246, 3.1, 1246, -7.9);
  b.jump(2.1, 1246, -1.3, 1246, -7.6);
  until(b, 'kolce galerii', (time) => { for (let t = 0; t < 1; t += 0.05) if (spikeReach(time + t, 3.2, 0.2) > 0.5) return false; return true; });
  b.walk(-6.6, 1246);
  pull(-7);
  G.blades.x.forEach((x, i) => past(b, x, 1246, -1, G.blades, i * 0.31));
  b.walk(-18.4, 1246.2);
  b.walk(-19.8, 1246.4); b.vineOn(-20.7, 1246.4); b.vineUp(-1, 0, 0);
  b.walk(-22.4, 1248.6);
}
export function gallery2(b: Bot): void {
  const w = b.s.world;
  b.walk(-22.4, 1248.6); b.walk(-21.4, 1253.6);
  b.climb2(-21.4, 1254.8); b.shimmy(1, 0, 9.4); b.tick({ crouch: true }); b.wait(0.7);
  if (b.p.y < 0) b.fail('gzyms');
  b.walk(-10.6, 1253);
  const [p, q] = G.tiles, L = G.lift, y = (t: number): number => L.y0 + (L.y1 - L.y0) * ferry(t, L.period, 0, 0.12);
  b.walk(-10.3, 1252.9, { tol: 0.2 });
  until(b, 'winda galerii', (t) => y(t + 1.9) < 1.5 && y(t + 2.8) < 1.9); // both slabs give way: set out so that the lift is low in time
  b.jump(-10, 1252.8, p[0], p[2], p[1]);
  b.jump(-6.3, 1250.9, q[0], q[2], q[1]);
  hop(b, () => L.x, () => L.z, L.y0);
  until(b, 'winda w górze', () => y(w.time) > 3);
  hop(b, () => 0, () => 1252.8, 3);
  b.walk(-2.2, 1254, { tol: 0.25 }); b.dir(-2.35, 1254.9, {}, 0.3); b.use('Przekręć');
  b.wait(3); b.walk(0, 1254); b.walk(0, 1258);
}
export function throne(b: Bot): void {
  b.walk(0, 1263.5);
  b.fight('z8-sentinel');
  b.fight('z8-guards');
  b.wait(6);
  const { x, z } = CROWN;
  b.walk(b.p.x < 0 ? -3 : 3, 1270); b.walk(x, z - 2.4); b.walk(x, z - 1.4, { tol: 0.25 }); b.dir(x, z, {}, 0.3);
  b.use('Połóż Relikt');
}

/** legs of the way, each with the checkpoint at which a loaded game goes on */
export const LEGS: readonly (readonly [string, (b: Bot) => void])[] = [
  ['tomb', way], ['tomb-guard', guard], ['tomb-jars', hall], ['tomb-jars', shaft], ['tomb-shaft', shaft2], ['tomb-jars', crypt], ['tomb-jars', court],
  ['tomb-river', river], ['tomb-river-2', river2], ['tomb-gallery', gallery], ['tomb-gallery-2', gallery2], ['tomb-throne', throne],
];
export function route8(b: Bot, each: (i: number) => void = () => undefined): void { LEGS.forEach(([, run], i) => { each(i); run(b); }); }
