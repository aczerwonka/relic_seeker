import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Bot } from './headless';
import { bladeAngle, wheelSeat } from '../../src/gameplay/PuzzleSystem';
import { HEADS, PERCHES, PILLARS, pillarTop, TILES } from '../../src/world/Zone5_JungleTemple';
import { BELLS, bladeHits, BLADES } from '../../src/world/Zone4_SunSanctum';
import { WHEEL } from '../../src/world/SkyCity';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

export function route1(b: Bot): void {
  b.walk(0, -62);
  b.jump(0, -60, 0, -55.6, 0);
  b.jump(0, -53.9, 0, -51.4, 1);
  b.walk(0, -50);
  b.climb(0, -46, 3.4);
  b.crouch();
  b.walk(0, -43.4);
  b.walk(0, -33);
  b.walk(-1, -23);
  b.fight('wolves-1');
  // aqueduct: over the rocks to the sluice, one pillar gives way
  b.walk(19.4, -30.6, { tol: 0.5 });
  b.walk(21.6, -33.2);
  b.climb(23.6, -33.3, 2.5);
  b.walk(24.4, -33.6);
  b.climb(26.4, -34, 4.4);
  b.walk(26.3, -33.9);
  b.climb(26.3, -32, 6.3);
  b.walk(26.3, -23);
  b.jump(26.3, -21.9, 26.3, -19.2, 6.3);
  b.jump(26.3, -18.3, 26.3, -15.6, 6.3);
  b.walk(26.5, -12.9);
  b.use('Zakręć');
  b.wait(8);
  b.walk(24.6, -14.6);
  // secret 1: swim behind the waterfall
  b.walk(12, -10);
  b.walk(12, -5);
  b.walk(18.6, 2, { tol: 0.6 });
  b.climb(24, 2, 0);
  b.walk(23.4, 2);
  b.use('Podnieś');
  // the water is gone: through the door in the wall of the pool, down to the guardians
  b.walk(16, 1, { tol: 0.6 });
  b.walk(3.4, -6, { tol: 0.6 });
  b.walk(-6, -3.5);
  b.walk(-13.6, -3.5);
  b.walk(-21, -3.5);
  b.walk(-22, -2.6);
  b.use('Odczytaj');
  route1b(b);
}
/** from the crypt on */
export function route1b(b: Bot): void {
  b.guardians();
  b.walk(-24, -2.4);
  b.wait(3.2);
  b.jump(-24.7, -0.7, -25.4, 1.2, -6.6);
  b.walk(-25.6, 1.8);
  b.face(-25.8, 3);
  b.use('Weź');
  b.floodOut();
  b.walk(-22, 11.6);
  // west tower
  b.walk(-12, 16.4);
  b.jump(-13.6, 16.4, -15.6, 16.4, 1.1);
  b.jump(-16.6, 16.8, -19, 17.4, 2.2);
  b.jump(-20, 17.5, -22.6, 17.6, 3.3);
  b.jump(-23.6, 17.7, -26.4, 17.8, 4.4);
  b.jump(-27.2, 18.7, -28.2, 21.4, 5.5);
  b.walk(-28.4, 22.6);
  b.climb(-28.4, 25.6, 7.6);
  b.walk(-27.6, 25.6);
  b.climb(-22, 25.6, 10);
  b.walk(-22, 23.6);
  b.walk(-22, 24.1);
  b.use('Użyj dźwigni');
  // east tower, along the cornice
  b.walk(-19, 21);
  b.walk(-14, 24, { tol: 0.6 });
  b.walk(0, 22);
  b.fight('wolves-1b');
  b.walk(14.6, 26.2);
  b.climb(17.4, 26.2, 2.7);
  b.walk(17.1, 25.6);
  b.climb2(18, 25.6);
  b.shimmy(0, -1, 4.1);
  b.pullUp();
  b.walk(19.6, 21.3);
  b.climb(22, 21.3, 7.7);
  b.walk(22, 21.3);
  b.climb(24.5, 21.3, 10);
  b.walk(23, 24.4);
  b.walk(22.2, 24.5);
  b.use('Użyj dźwigni');
  b.wait(5);
  b.walk(20, 25, { tol: 0.6 });
  b.walk(15, 25, { tol: 0.8 });
  b.walk(6, 26);
  b.walk(2.2, 27);
  b.walk(2.2, 32.4);
  b.use('Osadź');
  b.wait(5.5);
  b.walk(0, 33);
  b.walk(0, 40);
}

export function route2(b: Bot): void {
  b.walk(0, 57);
  b.fight('wolves-2');
  b.tick({ torch: true });
  b.walk(8.2, 60);
  b.use('Zapal');
  b.walk(-1, 63);
  b.jump(-1, 65.8, -1, 69.4, -6);
  b.jump(-0.7, 70.1, 2, 73.4, -5.5);
  b.jump(1.5, 74.1, -1.4, 77.4, -5.2);
  b.jump(-1.4, 78.2, -1, 82.2, -6);
  b.walk(0, 85);
  b.fight('bear');
  // west shelf + secret 2
  b.walk(-12.4, 86);
  b.jump(-14.4, 86, -16.2, 86, -4.9);
  b.climb(-20, 86, -2.4);
  b.walk(-21, 86.4);
  b.use('Zapal');
  b.walk(-25.4, 88.6);
  b.climb(-25.6, 92, 0.4);
  b.walk(-25.8, 91.6);
  b.use('Podnieś');
  b.walk(-22, 90, { tol: 0.6 });
  b.walk(-16, 89, { tol: 0.6 });
  // crystal, plank, east brazier
  b.walk(5, 87);
  b.shoot(V(11.6, 3.6, 87));
  b.wait(1.2);
  b.walk(11, 87);
  b.walk(22.4, 87);
  b.use('Zapal');
  b.walk(21, 87);
  b.walk(10, 87);
  b.wait(1);
  b.walk(0, 92);
  b.walk(0, 108);
  // secret 3: crawl
  b.walk(-16.5, 109.2);
  b.crouch();
  b.walk(-24, 109.2);
  if (b.s.player.crouching) b.crouch();
  b.use('Podnieś');
  b.crouch();
  b.walk(-16, 109.2);
  b.crouch();
  // pillars, cornice, second plank
  b.walk(4.4, 110);
  b.jump(5, 112.2, 6, 115.4, -5.7);
  b.jump(6.9, 115.8, 11, 117.6, -5.2);
  b.jump(11.9, 118, 16, 119.8, -4.8);
  b.jump(16.9, 120.3, 20.6, 122.6, -4.4);
  b.walk(20.6, 122.9);
  b.jump(20.6, 123.5, 20.6, 126.4, -4.5, { climb: false });
  b.shimmy(-1, 0, 6.3);
  b.pullUp();
  b.walk(14, 127.6);
  b.shoot(V(3.6, 1.6, 131.5));
  b.wait(1.2);
  b.walk(13.6, 128.4);
  b.walk(2, 128.4);
  route2b(b);
}
/** from the last ledge: the ringing cave, back, out */
export function route2b(b: Bot): void {
  b.walk(-3.4, 129);
  b.jump(-4.3, 129, -7.4, 129, -2.4);
  b.jump(-8.2, 129, -11, 129, -2.4);
  b.jump(-11.8, 129, -14.6, 129, -2.4);
  b.jump(-15.4, 129, -18.2, 129, -2.4);
  b.jump(-19, 129, -22, 129, -2.4);
  b.walk(-38, 129);
  b.walk(-42.4, 129);
  b.fight('pumas-2');
  b.walk(-47, 135.4, { tol: 0.6 });
  b.walk(-48.6, 136.3);
  b.use('Posłuchaj');
  b.echo([V(-39.4, -4.44, 118.2), V(-46, -4.12, 115.6), V(-53.8, -4.31, 115.6), V(-60.6, -4.06, 119)]);
  b.wait(4);
  b.walk(-57, 126.6, { tol: 0.6 });
  b.jump(-58.2, 127, -60.2, 127.4, -4.75);
  b.jump(-60.6, 128.2, -61.8, 131, -3.5);
  b.jump(-61.5, 131.9, -60.4, 134.6, -2.25);
  b.jump(-60.7, 135.5, -61.6, 138.2, -1);
  b.climb(-61, 142, 0.5);
  b.walk(-51, 142.4);
  b.walk(-46.4, 142.4);
  b.use('Zakręć');
  b.walk(-42.4, 141);
  b.walk(-40.4, 139.4);
  b.walk(-41, 135);
  b.walk(-44.4, 127, { tol: 0.6 });
  b.walk(-40.4, 123.8);
  b.climb(-37, 124.2, -4.3);
  b.walk(-37, 124.8);
  b.climb(-37, 128, -2.4);
  b.walk(-38, 129);
  b.walk(-22, 129);
  b.jump(-21.2, 129, -18.2, 129, -2.4);
  b.jump(-17.4, 129, -14.6, 129, -2.4);
  b.jump(-13.8, 129, -11, 129, -2.4);
  b.jump(-10.2, 129, -7.4, 129, -2.4);
  b.jump(-6.6, 129, -3.6, 129, -2.4);
  b.walk(0, 133);
  b.climb(0, 137, 0);
  b.walk(0, 143);
  b.walk(0, 158);
}

export function route3(b: Bot): void {
  b.walk(0, 168);
  b.walk(8, 178);
  // engine room: four wheels for three axles
  b.walk(14, 189);
  b.walk(26, 190); b.walk(35, 190);
  b.walk(36.6, 192.4); b.walk(38.4, 196.6); b.dir(39.6, 197.6, {}, 0.3);
  b.use('Weź');
  b.walk(38, 193.2); b.walk(44, 193.4); b.walk(44, 197); b.walk(46.9, 198.6);
  b.dir(47, 199.6, {}, 0.3);
  b.use('Załóż');
  b.walk(44, 197); b.walk(44, 193.4); b.walk(38, 193.2); b.walk(36, 196.5); b.walk(36, 199.2);
  b.crouch(); b.walk(36, 202.3); if (b.s.player.crouching) b.crouch(); b.use('Weź'); b.crouch();
  b.walk(36, 199); b.walk(36, 198); if (b.s.player.crouching) b.crouch();
  b.walk(38, 193.2); b.walk(44, 193.4); b.walk(44, 197); b.walk(46.1, 198.6);
  b.dir(46.1, 199.6, {}, 0.3);
  b.use('Załóż');
  b.walk(44, 197); b.walk(44, 193.4); b.walk(38, 193.2); b.walk(36, 188); b.walk(38.2, 183.6);
  b.climb(38.2, 181.6, -1.5); b.walk(38.6, 181.4); b.climb(41, 181.3, 1.6); b.walk(45.6, 181.2);
  b.use('Weź');
  b.walk(40.5, 181.3); b.walk(38.4, 181.4); b.walk(38.4, 184, { tol: 0.6 }); b.walk(36, 188);
  b.walk(38, 193.2); b.walk(44, 193.4); b.walk(44.9, 198.6);
  b.dir(45, 199.6, {}, 0.3);
  b.use('Załóż');
  b.wait(6);
  b.walk(44, 193.4); b.walk(38, 193.2); b.walk(35, 190); b.walk(26, 190); b.walk(15, 188); b.walk(14, 180);
  // gears to the lens lever
  b.walk(16.2, 178);
  b.jump(16.9, 179.2, 17.4, 181.4, 1);
  b.jump(18.4, 182.7, 20.3, 186, 2.05);
  b.jump(19.7, 187.4, 18.4, 190.8, 3.1);
  b.jump(19.1, 192.2, 20.6, 195.4, 4.15);
  b.climb(20.4, 199.4, 6.6);
  b.walk(19.4, 203.4);
  b.walk(14.2, 208.9);
  b.use('Otwórz');
  // down, block, plate
  b.walk(11, 205.6, { tol: 0.6 });
  b.walk(2, 196);
  b.walk(-4.6, 195);
  b.use2('Pchaj');
  b.push(-1, 0, () => b.block().x <= -10.98);
  b.tick({ crouch: true });
  b.walk(-8, 192.4);
  b.walk(-11, 193.6);
  b.use2('Pchaj');
  b.push(0, 1, () => b.s.player.mode !== 'push');
  b.wait(1);
  // secret 4 over block and column
  b.walk(-10.6, 200.6);
  b.climb(-11, 203, 1.6);
  b.walk(-11.2, 203.1);
  b.climb(-13.6, 204.3, 4.2);
  b.walk(-13.7, 204.4);
  b.climb(-16.8, 207.4, 6.6);
  b.walk(-17.4, 206.4);
  b.walk(-20.2, 201.4);
  b.use('Podnieś');
  b.walk(-17, 198, { tol: 0.6 });
  // mirrors
  b.walk(-8, 197);
  b.walk(6, 197);
  b.walk(1, 202.9);
  b.turn(0, 204, 3);
  b.walk(6, 197);
  b.walk(13, 202.9);
  b.turn(14, 204, 3);
  b.walk(8, 192);
  b.walk(8, 180);
  b.walk(13, 177.1);
  b.turn(14, 176, 2);
  b.wait(5);
  b.walk(8, 184);
  b.walk(6, 206);
  b.walk(0, 209);
  b.walk(0, 230);
}

/** one aimed shot at a bell; bells stay targets after a hit */
function ring(b: Bot, i: number): void {
  const at = b.s.world.targets.filter((t) => t.zone === 4)[i].at;
  for (let k = 0; k < 60; k++) {
    b.s.cam.update(1 / 60, b.s.player, null);
    const d = at.subtract(b.s.cam.camera.position);
    b.s.cam.yaw = Math.atan2(d.x, d.z);
    b.s.cam.pitch = -Math.atan2(d.y, Math.hypot(d.x, d.z));
    b.tick({ aim: true, shoot: k === 50 });
  }
}

export function route4(b: Bot): void {
  b.walk(0, 236.5);
  // secret 5
  b.walk(-5, 238);
  b.jump(-8.2, 238, -13.4, 238, 1.2, { sprint: true });
  b.use('Podnieś');
  b.jump(-12.7, 238, -7, 238, 0, { sprint: true });
  b.walk(0, 239);
  b.jump(0, 241.8, 0, 245, 0);
  b.jump(0.8, 246, 3.2, 248.9, 0.3);
  b.jump(2.4, 249.9, 0.4, 252.8, 0.6);
  b.jump(-0.4, 253.8, -3, 256.6, 0.9);
  b.jump(-2.2, 257.6, 0, 260.4, 1.2);
  b.jump(0, 261.5, 0, 265.2, 1.5);
  b.walk(0, 267.5);
  // bells
  b.walk(-4.6, 268);
  b.jump(-5.4, 268, -9.5, 268, 1.7);
  b.jump(-10.1, 268, -14, 268, 2.4);
  b.walk(-16.1, 268);
  b.use('Rozkołysz');
  b.wait(0.95 * BELLS.tune.length + 2);
  for (const i of BELLS.tune) ring(b, i);
  if (!b.s.world.solved('bells')) throw new Error('bells');
  b.wait(4);
  b.walk(-13.8, 268);
  b.jump(-13.4, 268, -9.5, 268, 1.7);
  b.jump(-8.9, 268, -5, 268, 1.5);
  b.walk(0, 268);
  b.walk(0, 273.5);
  const pivot = BLADES.deck + 0.22 + BLADES.length;
  BLADES.z.forEach((z, i) => {
    b.walk(0, z - 1.3, { tol: 0.2 });
    // go when the blade will stay clear for the whole crossing
    for (let n = 0; n < 600; n++) {
      let ok = true;
      for (let t = 0; t < 0.7; t += 0.05) if (bladeHits({ x: 0, y: BLADES.deck, z }, pivot, z, bladeAngle(b.s.world.time + t, BLADES.period, i * 0.27), BLADES.length)) ok = false;
      if (ok) break;
      b.tick();
    }
    b.walk(0, z + 1.4, { tol: 0.3 });
  });
  b.walk(0, 300);
  for (const p of [V(-11, 5.4, 309), V(11.5, 6.6, 311), V(-3.5, 10.2, 317.2)]) b.shoot(p);
  b.wait(2);
  b.jump(0, 304.9, 0, 308.6, 2.6);
  b.jump(0.9, 309.3, 3.6, 311.4, 3.7);
  b.jump(2.8, 312.2, 0.4, 314, 4.8);
  b.climb(0.2, 318, 7);
  b.walk(0, 319.6);
  b.climb(0, 323, 9.6);
  b.walk(0, 322.8);
  // aqueduct
  b.walk(2.6, 322.2);
  b.jump(4.1, 322.15, 9.2, 322.15, 8.6, { sprint: true });
  b.walk(9.8, 322.2);
  b.climb2(9.8, 323.4);
  b.shimmy(1, 0, 8);
  b.tick({ crouch: true });
  b.wait(0.6);
  b.walk(18.6, 322.2);
  b.jump(19.4, 322.3, 22.05, 322.4, 8.5);
  b.jump(23, 322.4, 25.6, 322.6, 8.5);
  // wind wheel: on at the near side, off at the far side
  b.walk(26.1, 323.6);
  const seat = (from: number, ok: (p: { out: number; y: number }) => boolean): number => {
    for (let n = 0; n < 900; n++) {
      for (let i = 0; i < WHEEL.n; i++) if ((from < 0 || i === from) && ok(wheelSeat(b.s.world.time, WHEEL.period, i, WHEEL.n, WHEEL.r))) return i;
      b.tick();
    }
    throw new Error('wheel');
  };
  const on = seat(-1, (p) => p.out < 0 && p.y > -1.3 && p.y < -1.1);
  b.jump(26.1, 323.9, 26.1, 325.9, 8.4);
  seat(on, (p) => p.out > 0 && p.y < 1.75);
  b.jump(26.1, b.p.z + 0.4, 26.1, 335.6, 10.8);
  // the way of the sun
  if (!b.s.combat.torch) b.tick({ torch: true });
  b.walk(28.6, 338); b.walk(29, 340.2); b.dir(30, 341, {}, 0.3); b.use('Zapal');
  b.walk(27.4, 338); b.dir(26, 337, {}, 0.3); b.use('Zapal');
  b.walk(24, 338.6); b.walk(22.9, 339.8); b.dir(22, 341, {}, 0.3); b.use('Zapal');
  b.walk(23.4, 343.4); b.walk(24.8, 344.6); b.dir(26, 345.2, {}, 0.3); b.use('Zapal');
  b.wait(5);
  b.walk(22, 345);
  b.jump(20.4, 345.6, 17.73, 345.99, 11.2);
  b.jump(16.9, 346.1, 14.97, 346.45, 11.6);
  b.jump(14.2, 346.6, 11.4, 347, 12);
  b.walk(0, 347.6);
  b.use('Sięgnij');
}

export function route5(b: Bot): void {
  b.walk(0, 437);
  b.fight('pumas');
  // artifact on the rock in the pool
  b.walk(14, 440); b.walk(22, 452);
  b.walk(28.4, 458, { tol: 0.6 });
  b.climb(31.5, 461.5, 0.35);
  b.walk(31.4, 461.2);
  b.use('Podnieś');
  b.walk(25.2, 455, { tol: 0.6 });
  b.climb(22, 455, 0);
  // second seal: up the pillars over the pool
  b.walk(20, 442); b.walk(25.6, 441.4);
  let at: readonly [number, number] = [26.6, 443.2];
  PILLARS.forEach(([x, top, z, rise], i) => {
    const d = Math.hypot(x - at[0], z - at[1]), q = i ? 0.7 : 0.4, ux = (x - at[0]) / d, uz = (z - at[1]) / d;
    if (rise) for (let n = 0; ; n++) { if (n > 1200) b.fail(`filar ${i}`); const y = (t: number) => pillarTop(b.s.world.time + t, i); if (Math.abs(y(0.8) - b.p.y) < 0.8 && y(1.2) > y(0.6) + 0.05) break; b.tick(); }
    b.jump(at[0] + ux * q, at[1] + uz * q, x, z, top);
    if (rise) for (let n = 0; b.p.y < top + rise - 0.05; n++) { if (n > 1200) b.fail(`filar ${i} nie wjechał`); b.tick(); }
    at = [x, z];
  });
  b.jump(36.5, 460.5, 36.8, 463.4, 7);
  b.walk(37, 464.1); b.use('Złam');
  b.wait(4);
  // first seal: the jaguars behind the temple
  b.walk(34.6, 464.4); b.dir(28, 464.4, { jump: true });
  for (let n = 0; n < 150; n++) b.dir(25, 455);
  b.walk(25.2, 455, { tol: 0.6 });
  b.climb(22, 455, 0);
  b.walk(23, 470); b.walk(23.4, 500); b.walk(16, 503.6); b.walk(0, 506);
  b.fight('z5-jaguars');
  b.walk(-3, 516.6); b.walk(-3, 518.5); b.use('Złam');
  b.wait(6);
  b.walk(-10.4, 503.6); b.walk(-18, 504); b.walk(-23.6, 499); b.walk(-23.6, 462); b.walk(-19, 452); b.walk(-13, 445); b.walk(0, 444);
  // stairs, first creepers
  b.walk(0, 455);
  b.vineOn(0, 458); b.vineUp(0, 1, 8);
  b.walk(-4, 459.8);
  b.walk(-15, 459.8);
  b.walk(-20, 462);
  b.tick({ torch: true });
  b.walk(-20.2, 463.4);
  b.use('Zapal');
  // tree
  b.walk(-19.8, 466.6); b.walk(-20, 473);
  let from: readonly [number, number, number] = [-22.6, 8, 473.4];
  PERCHES.forEach((p, i) => {
    const d = Math.hypot(p[0] - from[0], p[2] - from[2]), q = i ? 0.95 : 0.7, ux = (p[0] - from[0]) / d, uz = (p[2] - from[2]) / d;
    if (i) b.jump(from[0] + ux * q, from[2] + uz * q, p[0], p[2], p[1]); else b.jump(-21.8, 473.5, p[0], p[2], p[1]);
    from = p;
    if (i === 3) {
      b.jump(p[0] - 0.8, p[2] + 0.6, -39.6, 478, 13.3); b.use('Podnieś');
      b.jump(-38.7, 477.5, p[0], p[2], p[1]);
    }
  });
  b.jump(-29.9, 484.1, -26.4, 485.2, 15.6);
  b.jump(-21.7, 485.2, -16.6, 485.2, 16);
  b.walk(-16.6, 488.6);
  b.walk(-16.4, 495.2);
  b.use('Zapal');
  b.walk(-15, 497.6); b.walk(-14.2, 496);
  // serpents
  let x0 = -13.3;
  HEADS.forEach(([x, y], i) => {
    b.untilHead(i);
    b.jump(x0, 496, x, 496, y);
    x0 = x + 0.65;
  });
  b.climb(4.7, 493, 24);
  b.walk(9, 493); b.walk(12.6, 492.6);
  b.use('Zapal');
  b.walk(13, 488); b.walk(13, 480.4);
  // zigzag up the creepers
  b.vineOn(11.2, 480.4); b.vineClimb(-1, 0, 25.8);
  b.leap(1, 0.5); b.vineClimb(1, 0, 28.9);
  b.vineUp(1, 0, 31);
  b.walk(16.6, 484);
  b.use('Podnieś');
  b.walk(15.6, 483.2);
  b.jump(15.2, 483.2, 10, 483.2, 32);
  b.walk(9.4, 478.6);
  b.walk(9.6, 474.2);
  // scaffolding
  b.jump(10.9, 473.6, TILES[0][0], TILES[0][2], 32);
  b.jump(13.4, 471.5, TILES[1][0], TILES[1][2], 32.4);
  b.jump(12.2, 467.3, TILES[2][0], TILES[2][2], 32.8);
  b.jump(8.5, 465.1, TILES[3][0], TILES[3][2], 33.1);
  b.jump(4.6, 465.6, 2.4, 470.4, 32);
  b.walk(0, 470.4);
  b.walk(0, 474.4);
  for (let t = 0; t < 12 && b.p.y < 39.9; t += 1 / 60) b.tick();
  if (b.p.y < 39.9) b.fail('winda');
  b.wait(0.5);
  b.walk(0, 478);
  b.fight('puma-top');
  b.walk(0, 482.3);
  b.use('Unieś');
}
/** the shorter way: from the pylon back to the wall */
export function zigzag(b: Bot): void {
  b.vineOn(11.2, 480.4); b.vineClimb(-1, 0, 25.8);
  b.leap(1, 0.5); b.vineClimb(1, 0, 28.6);
  b.leap(-1, 0); b.vineUp(-1, 0, 32);
}
