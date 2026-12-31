import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Rays } from '../../src/gameplay/Rays';
import type { Session } from '../../src/core/Session';
import { Bot, headlessSession } from './headless';
import { LEGS, route8 } from './route8';

class Memory { data = new Map<string, string>(); getItem(k: string): string | null { return this.data.get(k) ?? null; } setItem(k: string, v: string): void { this.data.set(k, v); } removeItem(k: string): void { this.data.delete(k); } }
const store = new Memory();
/** what lies in the memory at the start of every leg */
const saves: string[] = [];
const doorsOf = (s: Session): string => JSON.stringify(s.world.savePuzzles());
let s: Session, b: Bot;
describe('etap 8', () => {
  beforeAll(async () => { s = await headlessSession(store as unknown as Storage, [8]); b = new Bot(s); }, 60000);
  it('bot przechodzi cały etap, zbiera sekrety i kończy grę', () => {
    s.startAt(8); s.saveNow(); b.wait(0.5);
    route8(b, (i) => { saves[i] = [...store.data.values()][0]; });
    console.log(`etap 8: ${s.save.time.toFixed(0)} s, hp ${s.hp.toFixed(0)}\n${b.log.join('\n')}`);
    expect(s.save.deaths).toBe(0);
    expect(s.world.secrets.slice(12, 14)).toEqual([true, true]);
    b.wait(16);
    expect(s.state.current).toBe('VICTORY');
  }, 240000);
  it.each(LEGS.map(([at], i) => [i, at] as const))('wczytany zapis %i (%s) prowadzi dalej', (i, at) => {
    const d = JSON.parse(saves[i]) as { checkpoint: string; pos: number[]; puzzles: unknown };
    expect(d.checkpoint).toBe(at);
    store.data.set('relicseeker.save', saves[i]);
    expect(s.continueGame()).toBe(true);
    b.wait(0.5);
    expect(Math.hypot(b.p.x - d.pos[0], b.p.y - d.pos[1], b.p.z - d.pos[2])).toBeLessThan(0.5);
    expect(JSON.parse(doorsOf(s))).toMatchObject(d.puzzles as object);
    LEGS[i][1](b);
    expect(s.save.deaths).toBe(0);
  }, 60000);
  const go = (i: number): void => { store.data.set('relicseeker.save', saves[i]); s.continueGame(); s.hp = 100; b.wait(1.4); };
  const door = (x: number, y: number, z: number, dx: number, dz: number): boolean => !new Rays(s.cam.camera.getScene()).cast(new Vector3(x - dx * 2, y + 1.2, z - dz * 2), new Vector3(x + dx * 2, y + 1.2, z + dz * 2));
  it('głaz dopada tego, kto stoi, a potem znowu daje szansę', () => {
    go(0); b.walk(0, 1088); s.teleport(new Vector3(0, 0.05, 1099)); b.wait(1.4);
    b.walk(0, 1103.4); const hp = s.hp;
    for (let t = 0; t < 600 && s.hp >= hp; t++) b.tick();
    expect(s.hp).toBeLessThan(hp);
    b.wait(4); expect(b.p.z).toBeLessThan(1101);
    b.walk(0, 1101); b.jump(0, 1121.4, 0, 1127, -6);
  }, 60000);
  it('krypta zamyka się na czas walki, a po porażce znów jest otwarta', () => {
    go(5); b.walk(-10, 1162); b.walk(-22, 1162); b.wait(1);
    expect(door(-13.2, -6, 1162, 1, 0)).toBe(false);
    s.setback('test', 10); b.wait(6);
    expect(s.state.current).toBe('PLAYING'); expect(b.p.x).toBeGreaterThan(-10);
    expect(door(-13.2, -6, 1162, 1, 0)).toBe(true);
  }, 60000);
  it('komora grobowa zamyka się na czas walki, a po porażce znów jest otwarta', () => {
    go(11); b.walk(0, 1261.5); b.wait(1);
    expect(door(0, 3, 1256.2, 0, 1)).toBe(false);
    s.setback('test', 10); b.wait(6);
    expect(b.p.z).toBeLessThan(1256);
    expect(door(0, 3, 1256.2, 0, 1)).toBe(true);
  }, 60000);
  it('wrota na zegarze opadają i dają się otworzyć ponownie', () => {
    go(9); const pull = (): void => { b.walk(19.8, 1246.7, { tol: 0.2 }); b.dir(19.8, 1247.7, {}, 0.3); b.use('Otwórz wrota na'); };
    pull(); expect(door(9, -8.2, 1246, 1, 0)).toBe(true);
    b.wait(8); expect(door(9, -8.2, 1246, 1, 0)).toBe(false);
    pull(); expect(door(9, -8.2, 1246, 1, 0)).toBe(true);
  }, 60000);
  it.each(Array.from({ length: 15 }, (_, i) => i))('przeprawa przez rzekę udaje się w każdej chwili zegara (%i)', (n) => {
    go(8); s.world.time += 2400 + n * 13.2; b.wait(0.2);
    const deaths = s.save.deaths; LEGS[8][1](b);
    expect(s.save.deaths).toBe(deaths);
  }, 60000);
});
