// Gra bez rozsądku przy wrotach na czas (etap 8), z obrazem i dźwiękiem; wypisuje pierwszy wyjątek. PORT=.. SEED=.. SEC=.. node dev/chaos.mjs
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 480, height: 270 } });
p.on('pageerror', (e) => console.log('WYJĄTEK', e.stack.slice(0, 1200))); p.on('console', (m) => { if (m.type() === 'error') console.log('KONSOLA', m.text().slice(0, 600)); });
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5200}/?shot&q=${process.env.Q ?? 'balanced'}&zones=8`);
await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
await p.mouse.click(200, 130);
console.log(await p.evaluate(async ([seed, sec]) => {
  const G = __GAME_DEBUG__, s = G.session, { emptyInput } = await import('/src/core/InputManager.ts'), log = {}, note = (k) => { log[k] = (log[k] ?? 0) + 1; };
  let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  G.freeze(true); s.startAt(8); for (const k of ['damage', 'death', 'state']) s.bus.on(k, (e) => note(k + (e.to ?? e.reason ?? '')));
  s.audio.unlock(); await s.audio.prepare();
  const end = performance.now() + sec * 1000; let n = 0, keys = emptyInput(), hold = 0, stuck = 0; const at = s.player.feet.clone();
  const spots = [[-6.6, -7.5, 1246], [-9, -7.5, 1246], [7.2, -8.1, 1246], [-19, -7.5, 1246.4], [18, -8.1, 1246]];
  const put = () => { const q = spots[Math.floor(rnd() * spots.length)]; G.teleport(q[0], q[1], q[2], -Math.PI / 2); note('start'); };
  for (let i = 0; i < 60; i++) G.step(1 / 60, emptyInput()); put();
  try {
    while (performance.now() < end) {
      if (s.state.current === 'GAME_OVER') { s.retry(); put(); }
      if (n % 1500 === 1499) put();
      if (--hold < 0) { hold = 5 + rnd() * 50; keys = { ...emptyInput(), moveY: rnd() < 0.75 ? 1 : 0, moveX: rnd() < 0.3 ? rnd() * 2 - 1 : 0, sprint: rnd() < 0.3, jumpHeld: rnd() < 0.5, aim: rnd() < 0.1 }; if (rnd() < 0.4) s.cam.yaw = -Math.PI / 2 + (rnd() - 0.5); }
      const k = { ...keys, jump: rnd() < 0.02, interact: rnd() < 0.08, crouch: rnd() < 0.005, torch: rnd() < 0.003, shoot: keys.aim && rnd() < 0.1 }, label = s.combat.current?.label;
      if (k.interact && label) note(label);
      G.step(1 / (30 + rnd() * 60), k); if (++n % 6 === 0) { G.render(); if (n % 60 === 0) await new Promise((q) => setTimeout(q)); }
      const f = s.player.feet; if (![f.x, f.y, f.z].every(Number.isFinite)) throw new Error('pozycja NaN');
      if (s.state.current === 'PLAYING' && s.player.mode === 'locked') { if (++stuck > 600) throw new Error('zablokowana postać'); } else stuck = 0;
    }
    return `bez wyjątku, ${n} kroków ${JSON.stringify(log)}`;
  } catch (e) { const f = s.player.feet; return `PADŁO po ${n} krokach, ${s.state.current} ${s.player.mode} (${[f.x, f.y, f.z].map((v) => v.toFixed(1))})\n${e.stack.slice(0, 1800)}\n${JSON.stringify(log)}`; }
}, [+(process.env.SEED ?? 7), +(process.env.SEC ?? 45)]));
await b.close();
