// Pierwszy bieg po starcie vite może paść na przeładowaniu strony: powtórz.
// Bot z testów gra etap 8 w prawdziwej przeglądarce, z obrazem: PORT=.. node dev/bot.mjs <odcinek> [odcinek...] ; Q=jakość, FLIP=1 przełącza jakość w biegu. Wypisuje wyjątki.
import { chromium } from '@playwright/test';
const PORT = process.env.PORT ?? 5200, legs = process.argv.slice(2).map(Number);
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 480, height: 270 } });
p.on('pageerror', (e) => console.log('WYJĄTEK', e.stack.slice(0, 1200))); p.on('console', (m) => { if (m.type() === 'error') console.log('KONSOLA', m.text().slice(0, 600)); });
await p.goto(`http://127.0.0.1:${PORT}/?shot&q=${process.env.Q ?? 'balanced'}&zones=8`);
await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
for (const leg of legs) console.log(await p.evaluate(async ([leg, flip]) => {
  const G = __GAME_DEBUG__, s = G.session, [{ Bot }, { LEGS }] = await Promise.all([import('/tests/unit/headless.ts'), import('/tests/unit/route8.ts')]), t0 = performance.now();
  G.freeze(true); s.startAt(8); for (let i = 0; i < 60; i++) G.advance(0.01);
  const c = s.world.checkpoints.find((c) => c.id === LEGS[leg][0]); s.teleport(s.player.feet.clone().set(c.at.x, c.at.y + 0.05, c.at.z), c.yaw);
  let n = 0; const tick = (dt, i) => { G.step(dt, i); if (++n % 8 === 0) G.render(); if (flip && n % 300 === 0) document.querySelector('.quality')?.click(); };
  const b = new Bot(new Proxy(s, { get: (o, k) => (k === 'tick' ? tick : Reflect.get(o, k, o)) }));
  try { b.wait(1.3); LEGS[leg][1](b); return `${LEGS[leg][0]}: przeszedł, ${n} kroków, ${((performance.now() - t0) / 1000).toFixed(0)} s ${s.state.current}`; } catch (e) { return `${LEGS[leg][0]}: ${e.stack.slice(0, 1500)}\n  krok ${n} ${b.where()}`; }
}, [leg, !!process.env.FLIP]));
await b.close();
