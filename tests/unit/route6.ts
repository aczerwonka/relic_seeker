import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { bladeAngle } from '../../src/gameplay/PuzzleSystem';
import { spikeReach } from '../../src/world/Mechanics';
import { bladeHits } from '../../src/world/Zone4_SunSanctum';
import { CALENDAR, CLIFF, ferry1, ferry2, ferry3, GEMS, HIGH, ISLE, LOOSE, MID, PIERS, POSTS, SNAKES, SNAKES2, SPIKES, STEPS, SWING } from '../../src/world/Zone6_PyramidHeart';
import type { Bot } from './headless';

type P2 = readonly [number, number];
const DT = 1 / 60;
/** tick until it holds */
function until(b: Bot, what: string, ok: () => boolean, seconds = 40): void { for (let t = 0; t < seconds; t += DT) { if (ok()) return; b.tick(); } b.fail(what); }
/** from the middle of one stone to the middle of the next: `q` = steps before the jump */
function hop(b: Bot, from: P2, to: P2, top: number, q = 0.7, o: { sprint?: boolean } = {}): void {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]), ux = (to[0] - from[0]) / d, uz = (to[1] - from[1]) / d;
  b.jump(from[0] + ux * q, from[1] + uz * q, to[0], to[1], top, o);
}
const spot = new Vector3();
/** wait for the ferry to come to rest near (x, z), hop on, ride until it rests near the other end */
function ride(b: Bot, path: (t: number, o: Vector3) => Vector3, from: P2, near: P2, far: P2, q = 0.7): void {
  const at = (d: number, x: number, z: number) => { path(b.s.world.time + d, spot); return Math.hypot(spot.x - x, spot.z - z); };
  until(b, 'prom nie przypływa', () => at(0, ...near) < 0.4 && at(1.3, ...near) < 0.4);
  path(b.s.world.time + 1, spot); hop(b, from, [spot.x, spot.z], spot.y - 0.1, q);
  until(b, 'prom nie dopływa', () => at(0, ...far) < 0.15);
  path(b.s.world.time, spot);
  if (Math.hypot(b.p.x - spot.x, b.p.z - spot.z) > 1.2) b.fail('prom jej nie niesie');
}

export const parts: readonly { name: string; from: readonly [number, number, number]; run: (b: Bot) => void }[] = [
  { name: 'szyb', from: [0, 0.05, 600], run: (b) => {
    b.walk(-3.2, 605.8); b.climb(-5, 605.8, 2.4); b.walk(-5.1, 605.8); b.use('Użyj'); b.wait(3);
    b.walk(-3.4, 605.8, { tol: 0.4 }); b.dir(-1, 606); until(b, 'zejście', () => { b.dir(-1, 606); return b.p.y < 0.1; }); b.walk(0, 609.6); b.walk(0, 613.8);
    SPIKES.z.forEach((z, i) => {
      b.walk(0, z - 1.7, { tol: 0.15 });
      until(b, 'kolce', () => { for (let t = 0; t < 1.3; t += 0.05) if (spikeReach(b.s.world.time + t, SPIKES.period, i * 0.3) > 0.4) return false; return true; });
      b.walk(0, z + 1.7, { tol: 0.2 });
    });
    b.walk(0, 636);
  } },
  { name: 'jaguary', from: [0, -2.95, 636], run: (b) => { b.walk(0, 640); b.fight('z6-cats'); b.wait(3); b.walk(-5, 655.6); b.walk(-5, 661.6); } },
  { name: 'cysterna', from: [-5, -2.95, 661.6], run: (b) => {
    b.walk(-10, 662.6); b.walk(-13, 662.4);
    b.jump(-13, 664, PIERS[0][0], PIERS[0][2], PIERS[0][1]);
    hop(b, [PIERS[0][0], PIERS[0][2]], [PIERS[1][0], PIERS[1][2]], PIERS[1][1]);
    let at: P2 = [PIERS[1][0], PIERS[1][2]];
    for (const [x, top, z] of LOOSE) { hop(b, at, [x, z], top); at = [x, z]; }
    hop(b, at, [PIERS[2][0], PIERS[2][2]], PIERS[2][1]);
    ride(b, ferry1, [PIERS[2][0], PIERS[2][2]], [-11.4, 688.4], [-2.2, 688.4]);
    hop(b, [b.p.x, 688.4], [ISLE.x - 2, 688.4], ISLE.top, 0.9);
    b.walk(5.4, 688.6); b.dir(5.4, 690, {}, 0.3); b.use('Zakręć'); b.wait(8);
    at = [6.8, 688.8];
    b.walk(...at);
    STEPS.forEach(([x, top, z], i) => { const d = Math.hypot(x - at[0], z - at[1]); b.walk(at[0] + ((x - at[0]) / d) * 0.6, at[1] + ((z - at[1]) / d) * 0.6, { tol: 0.2 }); hop(b, [b.p.x, b.p.z], [x, z], top, 0.1); if (i < 4) b.wait(0.2); at = [x, z]; });
    b.walk(-4, 690.4, { tol: 0.5 });
    b.walk(-4, 676); b.walk(1, 666.4); b.walk(2.6, 666.4, { tol: 0.2 }); b.climb(5, 666.4, -13.2); b.walk(6.6, 666.2, { tol: 0.2 }); b.climb(9, 666.2, -10.4); b.walk(10.2, 666, { tol: 0.2 }); b.climb(12, 666, -7.7);
    b.walk(13.2, 666.4, { tol: 0.2 }); b.dir(13.6, 665.4, {}, 0.2); b.use('Użyj'); b.wait(3);
    b.walk(11, 667.2, { tol: 0.3 }); b.walk(9, 667.4, { tol: 0.4 }); b.walk(6, 667.4, { tol: 0.4 }); b.walk(2, 668); b.walk(-3, 676); b.walk(-13, 684); b.walk(-17, 676); b.walk(-20.4, 676); b.use('Podnieś');
    b.walk(-17, 676); b.walk(-13, 686); b.walk(-6, 692.6); b.walk(-6, 699.8);
  } },
  { name: 'krypta', from: [-6, -15.55, 699.8], run: (b) => { b.fight('z6-stings'); b.wait(2.4); b.walk(-3, 709); b.walk(-3, 721.6); } },
  { name: 'kalendarz', from: [-3, -12.65, 721.6], run: (b) => {
    b.walk(-2, 730);
    const n = CALENDAR.goal, turns = [(n[0] - n[1] + n[2] + 6) % 6, (n[1] - n[2] + 6) % 6, n[2]];
    for (const i of [2, 1, 0]) { const [x, z] = POSTS[i]; b.walk(x, z - 2.2); b.walk(x, z - 1, { tol: 0.15 }); b.dir(x, z, {}, 0.2); for (let k = 0; k < turns[i]; k++) b.use('Obróć'); b.walk(x, z - 2.4); }
    b.wait(7);
    b.walk(-1.8, 735); b.walk(-1.8, 740); b.walk(0, 742); b.walk(0, 748.6);
  } },
  { name: 'wspinaczka', from: [0, -12.65, 748.6], run: (b) => {
    b.walk(0, 750.4); b.fight('z6-cats2'); b.wait(1);
    b.walk(-4, 758); b.walk(-4.2, 762, { tol: 0.2 }); b.climb(-7, 762, -9.9); b.walk(-7.2, 761); b.climb(-7.2, 758, -7.1);
    b.walk(-7.3, 754.4, { tol: 0.2 }); b.vineOn(-7.3, 752); b.vineUp(0, -1, -2);
    b.walk(-7, 748); b.walk(-6.1, 747.4, { tol: 0.15 });
    b.walk(-5.8, 747.3, { tol: 0.1 }); b.climb2(-5.2, 746.6); b.shimmy(1, 0, 9.4); b.tick({ crouch: true }); b.wait(0.8);
    b.walk(6.4, 749);
  } },
  { name: 'węże', from: [6.2, -1.65, 748.8], run: (b) => {
    let at: P2 = [7.6, 750.1]; b.walk(...at, { tol: 0.2 });
    SNAKES.forEach(([top, z], i) => { b.untilHead(i); hop(b, at, [7.7, z], top, i ? 0.55 : 0.7); at = [7.7, z]; });
    hop(b, at, [4.2, 762], 2.9, 0.8);
    at = [1, 761.4]; b.walk(...at, { tol: 0.2 });
    MID.forEach(([x, top, z], i) => { hop(b, at, [x, z], top, i ? 0.7 : 0.4); at = [x, z]; });
    hop(b, at, [-7, 752.4], 3.8);
    at = [-7.7, 752.8]; b.walk(...at, { tol: 0.2 });
    SNAKES2.forEach(([top, z], i) => { b.untilHead(i); hop(b, at, [-7.7, z], top, i ? 0.6 : 0.5); at = [-7.7, z]; });
    hop(b, at, [-7.7, 762.6], 5.4, 0.6);
    b.walk(-8, 762.6, { tol: 0.2 }); b.vineOn(-9, 762.6); b.vineClimb(-1, 0, 7.3); b.leap(1, 0); b.vineUp(1, 0, 11.4);
    b.walk(-5.2, 762.4, { tol: 0.2 }); b.jump(-4.7, 762.4, 0, 762.4, 9);
    b.walk(1.6, 762.3); b.jump(2.2, 762.3, 4.8, 762.3, 10.2);
    at = [5, 761.4]; b.walk(...at, { tol: 0.2 });
    HIGH.forEach(([x, top, z], i) => { hop(b, at, [x, z], top, i ? 0.7 : 0.4); at = [x, z]; });
    hop(b, at, [6, 748.6], 10.6); b.walk(7.2, 748.4, { tol: 0.2 }); b.dir(7.4, 747, {}, 0.2); b.use('Użyj'); b.wait(3.4);
    b.walk(8, 749); b.walk(8, 761.4); b.walk(6.2, 762); b.walk(6.2, 767.4);
  } },
  { name: 'przepaść', from: [6.2, 10.25, 767.4], run: (b) => {
    b.walk(4.2, 767.6);
    ride(b, ferry2, [4, 768], [4, 771.4], [-9, 773.2]);
    b.jump(-9.9, 772.2, -14.2, 769.4, 10.4, { sprint: true }); b.walk(-14.6, 768.8); b.use('Podnieś');
    b.walk(-14.4, 769, { tol: 0.2 });
    until(b, 'prom', () => { ferry2(b.s.world.time, spot); const x = spot.x; ferry2(b.s.world.time + 1.3, spot); return x < -8.7 && spot.x < -8.7; });
    b.jump(-13.7, 769.5, -9.4, 773, 10.3, { sprint: true });
    hop(b, [-9.4, 773.4], [-9.4, 777.4], SWING.y, 0.6);
    b.walk(-9, 778); b.shoot(GEMS.a); b.wait(3.4);
    b.walk(-7.4, 778, { tol: 0.15 });
    const pivot = SWING.y + 0.22 + SWING.length;
    SWING.x.forEach((x, i) => {
      b.walk(x - 1.2, 778, { tol: 0.15 });
      until(b, 'ostrze', () => { for (let t = 0; t < 0.75; t += 0.05) if (bladeHits({ x: 0, y: SWING.y, z: x }, pivot, x, bladeAngle(b.s.world.time + t, SWING.period, i * 0.3), SWING.length)) return false; return true; });
      b.walk(x + 1.4, 778, { tol: 0.3 });
    });
    b.walk(2, 778);
    ride(b, ferry3, [2.4, 778], [6.2, 778], [11.4, 773.6]);
    hop(b, [b.p.x, b.p.z], [15, 775], 10.8, 0.6); b.walk(15.2, 775);
  } },
  { name: 'wrota', from: [15.2, 10.85, 775], run: (b) => {
    b.walk(14.6, 777.4); b.shoot(GEMS.b); b.wait(3);
    b.walk(15.2, 776.6, { tol: 0.2 }); b.dir(16, 776.6, {}, 0.2); b.use('Użyj');
    b.walk(15.2, 780); b.walk(15.2, 783.2, { tol: 0.4 });
    let at: P2 = [15.2, 783.6];
    CLIFF.forEach(([x, top, z], i) => { hop(b, at, [x, z], top, i ? 0.7 : 0.2); at = [x, z]; });
    hop(b, at, [6, 786], 11); b.walk(4.4, 786.6); b.walk(4.4, 791.8);
    if (!b.s.world.solved('z6-pass')) b.fail('wrota na czas');
  } },
  { name: 'serce', from: [4.4, 11.05, 791.8], run: (b) => { b.walk(4, 794); b.fight('z6-boss'); b.wait(3); b.walk(0, 803.4); b.walk(0, 807.2, { tol: 0.2 }); b.use('Weź'); } },
];
/** checkpoint → chambers one plays from there */
export const FROM: Record<string, readonly string[]> = { heart: ['szyb'], 'z6-jaguars': ['jaguary'], 'z6-cistern': ['cysterna', 'krypta'], 'z6-calendar': ['kalendarz', 'wspinaczka'], 'z6-shaft': ['węże'], 'z6-abyss': ['przepaść'], 'z6-islet': ['wrota'], 'z6-guard': ['serce'] };
export function route6(b: Bot): void {
  for (const p of parts) { const t = b.s.save.time; p.run(b); b.log.push(`${p.name}: ${(b.s.save.time - t).toFixed(0)} s, hp ${b.s.hp.toFixed(0)}`); }
}
