import { BOAT, boatX, GUARDS, SHAKY, SHUTTLE, shuttleX, SIDE, SLED, sledX, STONES, STUMPS } from '../../src/world/Zone7_SphinxAvenue';
import { makeSunCourt } from '../../src/gameplay/DesertPuzzles';
import type { Bot } from './headless';

type Spot = readonly [number, number, number];
const until = (b: Bot, what: string, ok: () => boolean, seconds = 40): void => { for (let n = 0; n < seconds * 60; n++) { if (ok()) return; b.tick(); } b.fail(what); };
/** from top to top: x, top, z; `a`, `c` = half sizes along the way, so that she takes off near the rim */
const hop = (b: Bot, from: Spot, to: Spot, a = 0.85, o: { sprint?: boolean } = {}): void => { const d = Math.hypot(to[0] - from[0], to[2] - from[2]), ux = (to[0] - from[0]) / d, uz = (to[2] - from[2]) / d; b.jump(from[0] + ux * a, from[2] + uz * a, to[0], to[2], to[1], o); };
/** onto something that slides along x: goes when it will hang where she lands */
const board = (b: Bot, jx: number, jz: number, at: (t: number) => number, o: { y: number; z: number }, want: number): void => {
  until(b, 'przystań', () => { const t = b.s.world.time; return Math.abs(at(t) - want) < 0.08 && Math.abs(at(t + 0.9) - want) < 0.5; });
  b.jump(jx, jz, want, o.z, o.y);
};
const turnTo = (b: Bot, label: string, x: number, z: number, n: number): void => { for (let i = 0; i < n; i++) { b.dir(x, z, {}, 0.3); b.tick(); b.use(label); } };
/** over the rim without a jump */
const stepDown = (b: Bot, x: number, y: number, z: number): void => { b.walk(x, z, { tol: 0.5 }); b.wait(0.4); if (Math.abs(b.p.y - y) > 0.3) b.fail(`stopień ${y}`); };
const lever = (b: Bot, label: string): void => { b.use(label); b.wait(0.4); };

/** one part per checkpoint: each can start from a save made there */
export const PARTS: readonly (readonly [string, (b: Bot) => void])[] = [
  ['desert', (b) => {
    b.walk(0.6, 848.4);
    b.fight('z7-jackals');
    b.walk(-2.2, 861);
    b.climb(-4.7, 860.2, 1.2);
    b.jump(-5.2, 859.6, -6.9, 857, 2.7);
    b.jump(-7.1, 855.7, -7.6, 853, 4.9);
    b.walk(-7.4, 852.2); b.dir(-8.4, 852.2, {}, 0.3);
    lever(b, 'Pociągnij');
    b.wait(3);
    b.walk(-3.4, 853, { tol: 0.6 });
    b.walk(0, 864); b.walk(0, 872.4);
  }],
  ['desert-1', (b) => {
    b.walk(3.6, 872); b.dir(5, 872.6, {}, 0.3); b.use('Czytaj');
    b.walk(0, 876.6);
    b.fight('z7-scorp-1');
    const [g1, g2, g3] = GUARDS;
    b.walk(5, 885.3); b.walk(8.8, 885.3);
    turnTo(b, 'Obróć', g1[0], g1[2], 1);
    b.walk(4.6, 885.4); b.walk(-5, 885.2); b.walk(-10.8, 885.6);
    b.climb(-10.8, 888.4, 3.04);
    hop(b, [-10.8, 3.04, 888.4], [-10.8, 3.04, 894.6], 1.1);
    hop(b, [-10.8, 3.04, 894.6], [-10.8, 4.3, 901], 1.1);
    b.walk(-11.2, 901.4);
    turnTo(b, 'Obróć', g2[0], g2[2], 2);
    b.walk(-8.4, 901); b.walk(-5, 901.6, { tol: 0.6 });
    b.fight('z7-scorp-2');
    b.walk(0, 900); b.walk(9, 899.6, { tol: 0.6 }); b.walk(14, 903.8); // pod palmami leży apteczka
    b.walk(9, 899.6, { tol: 0.6 }); b.walk(0, 900.4); b.walk(-1, 908); b.walk(-3, 910.6);
    turnTo(b, 'Obróć', g3[0], g3[2], 3);
    b.wait(3);
    b.walk(0, 913); b.walk(0, 920.6);
  }],
  ['desert-2', (b) => {
    b.walk(-1, 923);
    hop(b, [-1.4, 0, 923], STUMPS[0], 1.4);
    hop(b, STUMPS[0], STUMPS[1]);
    hop(b, STUMPS[1], SIDE[0]);
    hop(b, SIDE[0], SIDE[1]);
    hop(b, SIDE[1], [-17.8, 1.2, 940]);
    b.walk(-18.7, 940.4); b.dir(-20, 940.4, {}, 0.3);
    b.use('Podnieś');
    b.walk(-17.4, 939.4);
    hop(b, [-17, 1.2, 939], SIDE[1], 0.5);
    hop(b, SIDE[1], SIDE[0]);
    hop(b, SIDE[0], STUMPS[1]);
    until(b, 'łódź', () => { const t = b.s.world.time % BOAT.period; return t > BOAT.period - 3.6 && t < BOAT.period - 3.4; });
    hop(b, STUMPS[1], SHAKY[0]);
    hop(b, SHAKY[0], SHAKY[1], 0.9);
    b.jump(SHAKY[1][0] + 0.2, SHAKY[1][2] + 0.95, boatX(b.s.world.time + 0.8), 941.4, BOAT.y);
    b.walk(boatX(b.s.world.time) + 0.2, 943.4, { tol: 0.6 });
    until(b, 'rejs', () => boatX(b.s.world.time) > BOAT.x1 - 0.1);
    b.jump(b.p.x + 0.7, 944, 14, 945.8, 0.6);
    b.walk(15.4, 946.4);
  }],
  ['desert-3', (b) => {
    b.walk(16.8, 947.6); b.dir(18.2, 948, {}, 0.3);
    lever(b, 'Pociągnij');
    b.wait(3.6);
    b.walk(14, 948.4);
    b.jump(12.8, 948.6, STONES[0][0], STONES[0][2], STONES[0][1]);
    hop(b, STONES[0], STONES[1]); hop(b, STONES[1], STONES[2]); hop(b, STONES[2], STONES[3]);
    b.jump(-4.6, 954.1, -4.4, 958.6, 0);
    b.walk(-3, 960.4);
  }],
  ['desert-4', (b) => {
    b.walk(1, 962);
    b.fight('z7-scorp-3');
    b.walk(6.4, 961.6);
    b.walk(-10, 966); b.walk(-18, 969.8);
    b.vineOn(-18, 972); b.vineUp(0, 1, 8.6);
    b.walk(-17.4, 973, { tol: 0.15 });
    b.climb2(-17.4, 974.4);
    b.shimmy(1, 0, 7.6);
    b.tick({ crouch: true }); b.wait(0.6);
    b.climb(-6.5, 973.4, 11.8);
    b.jump(-7.6, 974.2, -10.6, 975, 14.9);
    b.walk(-11.6, 974.6);
    b.climb(-11.6, 977.4, 18);
    b.walk(-12, 977.4); b.dir(-12, 978.6, {}, 0.3);
    lever(b, 'Zwolnij');
    b.wait(1.6);
    b.walk(-4.6, 978);
    b.jump(-2.9, 978, 0, 978, 17.3);
    // na nadproże za posąg i z powrotem
    b.walk(0, 979, { tol: 0.6 }); b.walk(1.2, 979.9, { tol: 0.4 });
    b.wait(0.4); b.dir(1.7, 980, {}, 0.3); b.use('Podnieś');
    b.climb(0.4, 978.4, 17.3);
    b.jump(0.6, 978, 4.4, 978, 18);
    b.walk(9, 977.4); b.dir(9, 978.6, {}, 0.3);
    lever(b, 'Zwolnij');
    b.wait(4);
    b.walk(16.8, 976);
    b.walk(16.8, 974.2); b.walk(15.6, 974);
    // schodzi krok po kroku, bez rozbiegu
    for (const [x, y, z] of [[12.2, 11.7, 973.8], [16.8, 8.5, 973.6], [12.2, 5.4, 973.6], [16.6, 2.5, 973]] as const) stepDown(b, x, y, z);
    b.walk(14.4, 970.8); b.walk(12, 967.4); b.walk(0, 967.4); b.walk(0, 981.6);
  }],
  ['desert-5', (b) => {
    b.walk(0, 986.6);
    b.fight('z7-court-pack');
    const c = makeSunCourt(), m = c.mirrors, turns = (i: number, to: number) => (to - m[i].step + 8) % 8;
    b.walk(8, 986); turnTo(b, 'Obróć', m[0].x, m[0].z, turns(0, 7));
    b.walk(8, 997); turnTo(b, 'Obróć', m[1].x, m[1].z, turns(1, 5));
    b.walk(-3.6, 997); turnTo(b, 'Obróć', m[2].x, m[2].z, turns(2, 1));
    b.wait(3);
    b.walk(8, 1000.4); b.walk(12, 998.5); b.walk(23, 998.5); b.walk(22.8, 1001); b.walk(26.8, 998.5); b.dir(28, 998.5, {}, 0.3);
    lever(b, 'Podnieś ukryte');
    b.wait(2.6);
    b.walk(12, 998.5); b.walk(8, 1000.4); b.walk(5.4, 999); turnTo(b, 'Obróć', m[3].x, m[3].z, turns(3, 1));
    b.wait(4);
    b.walk(0, 1003); b.walk(0, 1012.4); b.walk(2, 1012.4); b.walk(15.4, 1012.4); b.walk(16.8, 1012.4);
  }],
  ['desert-6', (b) => {
    b.walk(16.6, 1014);
    b.jump(16.6, 1015.3, 16.6, 1019.4, 7.4);
    b.walk(16.2, 1019.8, { tol: 0.15 });
    board(b, 15.7, 1020.3, sledX, SLED, SLED.x1);
    until(b, 'rejs po dachach', () => sledX(b.s.world.time) < SLED.x0 + 0.15);
    b.jump(b.p.x - 0.5, 1022.6, 0.9, 1022.6, 8.2);
    b.walk(0, 1022.9);
    b.jump(-0.2, 1023, -2.4, 1023, 12.4);
    b.walk(-3.3, 1025.6, { tol: 0.4 }); b.walk(-6.8, 1025.8, { tol: 0.4 });
    b.jump(-7.1, 1025.4, -11.4, 1024.6, 12);
    b.walk(-11.6, 1023.8);
  }],
  ['desert-7', (b) => {
    b.walk(-12.4, 1024.6); b.dir(-13.6, 1024.6, {}, 0.3);
    // dźwignię ciągnie wtedy, gdy płyta wahadłowa zdąży podejść
    until(b, 'wahadło', () => Math.abs((b.s.world.time % SHUTTLE.period) - 2.4) < 0.05);
    b.use('Otwórz');
    b.walk(-12.2, 1025.6);
    b.jump(-12.2, 1026.4, -12.2, 1029.8, 12.3);
    b.walk(-12, 1029.8, { tol: 0.4 });
    hop(b, [-12.2, 12.3, 1029.8], [-6.6, 12.5, 1029.8], 1.05);
    b.walk(-5.8, 1029.8, { tol: 0.2 });
    board(b, -5.6, SHUTTLE.z, shuttleX, SHUTTLE, SHUTTLE.x0 + 0.1);
    until(b, 'przejazd', () => shuttleX(b.s.world.time) > SHUTTLE.x1 - 0.2);
    b.jump(b.p.x + 0.4, SHUTTLE.z, 8, 1029.8, 12);
    b.walk(9, 1030); b.walk(9, 1033.8);
    if (!b.s.world.solved('z7-timed')) b.fail('brama na czas');
  }],
  ['desert-8', (b) => {
    b.walk(9.4, 1035.2, { tol: 0.4 }); b.walk(12.8, 1034.6, { tol: 0.6 });
    b.walk(6, 1036.6);
    b.fight('z7-boss');
    b.wait(6);
    b.walk(0.2, 1043.4); b.walk(0, 1049.6);
    b.use('Wejdź');
    b.wait(1.5);
  }],
];
export function route7(b: Bot, from = 0, to = PARTS.length): void { for (const [, f] of PARTS.slice(from, to)) f(b); }
