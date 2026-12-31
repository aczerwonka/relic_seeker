import { describe, expect, it } from 'vitest';
import { ATTEMPTS, BootError, explain, openWebGL2 } from '../../src/core/GpuBoot';
import { cycle, GpuMemory, isConsole, lower, startQuality, strip, TIERS } from '../../src/core/Tiers';

const canvas = (answer: (n: number, a: WebGLContextAttributes) => unknown) => {
  let n = 0;
  return { getContext: (_: string, a: WebGLContextAttributes) => answer(n++, a), addEventListener: () => undefined, removeEventListener: () => undefined } as unknown as HTMLCanvasElement;
};
const ok = { isContextLost: () => false }, wait = async () => undefined;

describe('start grafiki', () => {
  it('bierze pierwszy kontekst, gdy wszystko działa', async () => {
    expect(await openWebGL2(canvas(() => ok), { known: true, wait })).toMatchObject({ attempt: 0, round: 0 });
  });
  it('schodzi do łagodniejszych ustawień', async () => {
    expect(await openWebGL2(canvas((_, a) => (a.powerPreference ? null : ok)), { known: true, wait })).toMatchObject({ attempt: ATTEMPTS.length - 1, round: 0 });
  });
  it('czeka, aż proces grafiki wróci', async () => {
    expect((await openWebGL2(canvas((n) => (n < 9 ? null : ok)), { known: true, wait })).round).toBe(2);
  });
  it('odróżnia brak grafiki od starej przeglądarki', async () => {
    let t = 0;
    await expect(openWebGL2(canvas(() => null), { known: true, wait, now: () => (t += 1000) })).rejects.toMatchObject({ kind: 'gpu' });
    await expect(openWebGL2(canvas(() => null), { known: false, wait })).rejects.toMatchObject({ kind: 'old' });
    expect(new BootError('gpu', 'x')).toBeInstanceOf(Error);
    expect(explain('gpu', true)).toContain('Zakończ');
  });
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  const ARDEN = 'ANGLE (Microsoft, SraKmd_arden (0x0000D000) Direct3D11 vs_5_0 ps_5_0, D3D11)';
  it('rozpoznaje Xboksa po karcie i zaczyna od najlżejszej grafiki', () => {
    expect(isConsole(ARDEN, 'Windows NT 10.0')).toBe(true); expect(isConsole('ANGLE (NVIDIA)', 'Windows NT 10.0')).toBe(false);
    const s = store(), m = new GpuMemory(s);
    expect(startQuality('balanced', m, true)).toBe('mini'); expect(startQuality('safe', m, true)).toBe('mini'); expect(startQuality('balanced', m, false)).toBe('balanced');
    expect(startQuality('balanced', m, false, true)).toBe('low'); expect(startQuality('safe', m, false, true)).toBe('safe'); // telefon
    m.booting(true); m.booting(false);
    expect(startQuality('ultra', new GpuMemory(s), true)).toBe('ultra'); // the player's later choice stays
  });
  it('po nagłej śmierci karty startuje poziom niżej i liczy awarie', () => {
    const s = store(); new GpuMemory(s).booting(true);
    const again = new GpuMemory(s);
    expect(again.died).toBe(true); expect(startQuality('low', again, true)).toBe('safe'); expect(lower('safe')).toBe('mini'); expect(lower('mini')).toBe('mini');
    expect(again.lost(1e6)).toBe(1); expect(again.lost(1e6 + 5000)).toBe(2); expect(again.lost(1e6 + 900_000)).toBe(1);
    expect(new GpuMemory(null).fresh).toBe(true); expect(cycle('ultra')).toBe('mini'); expect(cycle('mini', -1)).toBe('ultra');
  });
  it('gdy pada też najlżejszy poziom, każda następna próba jest lżejsza', () => {
    const s = store(), m = new GpuMemory(s);
    expect(m.known).toBe(false); expect(m.bare).toBe(0);
    m.sink(0); expect(new GpuMemory(s).known).toBe(true);
    m.lost(1e6); m.sink(); expect(new GpuMemory(s).bare).toBe(1);
    for (let i = 0; i < 5; i++) m.sink();
    expect(new GpuMemory(s).bare).toBe(3);
    const look = [0, 1, 2, 3].map((n) => { const t = { ...TIERS.mini }; strip(t, n); return t; });
    expect(look[0]).toEqual(TIERS.mini);
    expect(look[1].height).toBe(720); expect(look[2].height).toBe(720); expect(look[1].lights).toBeLessThan(look[0].lights); expect(look[1].shadow).toBeGreaterThan(0); expect(look[2].shadow).toBe(0); expect(look[3].height).toBeLessThan(look[2].height);
  });
  it('po spokojnej grze cięcia się cofają, a awarie liczą od nowa', () => {
    let kept: string | null = null;
    const store = { getItem: () => kept, setItem: (_: string, v: string) => { kept = v; } }, m = new GpuMemory(store);
    m.sink(3); m.lost(1000); m.rise();
    expect(new GpuMemory(store).bare).toBe(2); expect(new GpuMemory(store).lost(2000)).toBe(1);
    for (let i = 0; i < 4; i++) m.rise();
    expect(new GpuMemory(store).bare).toBe(0);
  });
});
