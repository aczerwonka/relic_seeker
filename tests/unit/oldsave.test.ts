import { describe, expect, it } from 'vitest';
import { emptyInput } from '../../src/core/InputManager';
import { headlessSession } from './headless';

describe('zapisy sprzed maszynowni, dzwonów i ogni', () => {
  it('hala zostaje uruchomiona, nowe zagadki są nierozwiązane, a Nina stoi na ziemi', async () => {
    const s = await headlessSession();
    s.startAt(4);
    const old = JSON.parse(JSON.stringify(s.save)) as typeof s.save;
    old.puzzles = { ...s.world.savePuzzles(), shutter: [true] };
    for (const k of ['engine', 'bells', 'fires']) delete old.puzzles[k];
    old.pos = [0, 9.65, 322.8]; old.zone = 4; old.checkpoint = 'sanctum-top';
    (s as unknown as { store: { load: () => unknown } }).store.load = () => old;
    expect(s.continueGame()).toBe(true);
    expect(s.world.solved('shutter')).toBe(true);
    expect(s.world.solved('engine')).toBe(true);
    expect(s.world.solved('bells')).toBe(false);
    expect(s.world.solved('fires')).toBe(false);
    for (let i = 0; i < 60; i++) s.tick(1 / 60, emptyInput());
    expect(s.player.feet.y).toBeGreaterThan(9.4);
  }, 60000);
});
