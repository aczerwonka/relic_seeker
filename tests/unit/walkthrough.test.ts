import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import type { ZoneId } from '../../src/core/contracts';
import { SECRETS_TOTAL } from '../../src/core/GameState';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Bot, headlessSession } from './headless';
import { route1, route2, route3, route4, route5, zigzag } from './route';
import { route6 } from './route6';
import { route7 } from './route7';
import { route8 } from './route8';
import { ENTRY, CHAPTERS } from '../../src/core/Session';

// ZONE=3 or ZONE=34 runs chosen neighbouring zones from their entrance (level design work)
const only = process.env.ZONE ?? '';

describe('przejście gry na prawdziwej fizyce', () => {
  it('bot przechodzi od startu do reliktu i zbiera wszystkie sekrety', async () => {
    const s = await headlessSession(), b = new Bot(s);
    s.newGame();
    b.wait(0.5);
    const routes = [route1, route2, route3, route4, route5, route6, route7, route8];
    const marks: string[] = [];
    for (let i = 0; i < CHAPTERS.length; i++) {
      if (only && !only.includes(String(i + 1))) continue;
      if (only[0] === String(i + 1)) { s.teleport(new Vector3(...ENTRY[(i + 1) as ZoneId])); b.wait(0.4); if (i > 1 && i < 4) s.combat.torch = true; }
      const t = s.save.time;
      if (i > 3 && !only) { b.wait(i < 6 ? 13 : 3); expect(s.world.zone).toBe(i + 1); }
      routes[i](b);
      marks.push(`strefa ${i + 1}: ${(s.save.time - t).toFixed(0)} s, hp ${s.hp.toFixed(0)}`);
    }
    console.log(marks.join('\n'));
    if (process.env.FIGHTS) fs.appendFileSync(process.env.FIGHTS, `${b.log.join('\n')}\n`);
    if (only) return;
    b.wait(14);
    expect(s.state.current).toBe('VICTORY');
    expect(s.world.secrets).toEqual(Array(SECRETS_TOTAL).fill(true));
    expect(s.save.deaths).toBe(0);
  }, 900000);
  it.runIf(!only || only.includes('5'))('etap 5: krótsza droga po lianach', async () => {
    const s = await headlessSession(), b = new Bot(s);
    s.startAt(5);
    s.teleport(new Vector3(13, 24.05, 480.4));
    b.wait(0.4);
    zigzag(b);
    expect(b.p.y).toBeGreaterThan(31.9);
  }, 60000);
});
