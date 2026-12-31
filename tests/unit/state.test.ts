import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { headReach, LiftCycle } from '../../src/gameplay/PuzzleSystem';
import { formatTime, GameState, newSave, SaveStore, SECRETS_TOTAL, zoneAt } from '../../src/core/GameState';
import { loadPrefs, storePrefs } from '../../src/ui/QualitySettings';

const memory = (): Storage => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as unknown as Storage;
};

describe('stany gry', () => {
  it('przechodzi tylko dozwolonymi drogami i ogłasza zmianę', () => {
    const bus = new EventBus(), s = new GameState(bus), seen = vi.fn();
    bus.on('state', seen);
    expect(s.go('PAUSED')).toBe(false);
    expect(s.go('PLAYING')).toBe(true);
    expect(s.go('PLAYING')).toBe(false);
    for (const to of ['PAUSED', 'PLAYING', 'CUTSCENE', 'VICTORY', 'MENU'] as const) expect(s.go(to)).toBe(true);
    expect(seen).toHaveBeenCalledTimes(6);
    expect(seen).toHaveBeenLastCalledWith({ from: 'VICTORY', to: 'MENU' });
  });
  it('z GAME_OVER wraca do gry albo menu', () => {
    const s = new GameState(new EventBus());
    s.go('PLAYING'); s.go('GAME_OVER');
    expect(s.can('CUTSCENE')).toBe(false);
    expect(s.go('PLAYING')).toBe(true);
  });
  it('odpięty słuchacz milknie', () => {
    const bus = new EventBus(), f = vi.fn(), off = bus.on('zone', f);
    bus.emit('zone', { zone: 2 }); off(); bus.emit('zone', { zone: 3 });
    expect(f).toHaveBeenCalledTimes(1);
  });
});
describe('strefy', () => {
  it('wynikają z położenia', () => { expect([-69, 0, 40.9, 41, 150, 160, 221, 230, 349, 411, 600, 840, 1080].map(zoneAt)).toEqual([1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6, 7, 8]); });
});
describe('zapis', () => {
  it('odtwarza stan i odrzuca uszkodzone dane', () => {
    const mem = memory(), st = new SaveStore(mem), d = { ...newSave(), checkpoint: 'hall', time: 321, secrets: Array.from({ length: SECRETS_TOTAL }, (_, i) => i === 0 || i === 3 || i === 7) };
    expect(st.load()).toBeNull();
    st.store(d);
    expect(st.load()).toEqual(d);
    // a save from before the canyon had five treasures
    mem.setItem('relicseeker.save', JSON.stringify({ ...d, secrets: [true, false, false, true, false] }));
    expect(st.load()?.secrets).toEqual(Array.from({ length: SECRETS_TOTAL }, (_, i) => i === 0 || i === 3));
    mem.setItem('relicseeker.save', JSON.stringify({ ...d, secrets: Array(8).fill(true) }));
    expect(st.load()?.secrets).toEqual(Array.from({ length: SECRETS_TOTAL }, (_, i) => i < 8));
    for (const bad of ['{', '{}', JSON.stringify({ ...d, pos: [0, null, 1] }), JSON.stringify({ ...d, secrets: [true] }), JSON.stringify({ ...d, version: 0 })]) { mem.setItem('relicseeker.save', bad); expect(st.load()).toBeNull(); }
    st.store(d); st.clear();
    expect(st.load()).toBeNull();
  });
  it('działa bez localStorage', () => { const st = new SaveStore(null); st.store(newSave()); expect(st.load()).toBeNull(); });
  it('czas', () => { expect([0, 65, 3725].map(formatTime)).toEqual(['0:00', '1:05', '1:02:05']); });
  it('ustawienia są zapamiętane i przycinane do zakresu', () => {
    const mem = memory(), p = loadPrefs(mem);
    expect(p.quality).toBe('balanced');
    storePrefs(mem, { ...p, quality: 'ultra', master: 9 });
    expect(loadPrefs(mem)).toMatchObject({ quality: 'ultra', master: 1 });
  });
});

describe('świątynia w kanionie', () => {
  it('głowy węży wysuwają się falą i dają czas na skok', () => {
    let out = 0;
    for (let t = 0; t < 6; t += 0.01) { const h = headReach(t, 6, 0); expect(h).toBeGreaterThanOrEqual(0); expect(h).toBeLessThanOrEqual(1); if (h === 1) out += 0.01; }
    expect(out).toBeGreaterThan(3.5);
    expect(headReach(1.96, 6, 1)).toBeCloseTo(headReach(1, 6, 0), 5);
  });
  it('winda wozi pasażera na szczyt i wraca po następnego', () => {
    const l = new LiftCycle(32, 40), run = (s: number, on: boolean, up: boolean) => { for (let t = 0; t < s; t += 1 / 60) l.update(1 / 60, on, up); };
    run(2, false, false); expect(l.y).toBe(32);
    run(9, true, false); expect(l.y).toBe(40);
    run(5, false, true); expect(l.y).toBe(40);
    run(9, false, false); expect(l.y).toBe(32);
  });
});
