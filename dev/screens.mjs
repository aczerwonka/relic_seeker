// Ekrany i pozy w grze: node dev/screens.mjs [balanced|ultra]
import { chromium } from '@playwright/test';
const q = process.argv[2] ?? 'balanced', b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } }), errs = new Set();
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text())) errs.add(m.text().slice(0, 500)); }); p.on('pageerror', (e) => errs.add(e.stack.slice(0, 500)));
await p.goto(`http://127.0.0.1:4173/?shot&q=${q}`); await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
const shot = async (n, f) => { await p.evaluate(f); await p.evaluate(() => { document.querySelector('.load')?.remove(); __GAME_DEBUG__.render(); }); await p.screenshot({ path: `dev/shots/s-${n}.png` }); console.log(n, await p.evaluate(() => `${__GAME_DEBUG__.state} ${__GAME_DEBUG__.mode} ${__GAME_DEBUG__.position.map((v) => v.toFixed(1))}`)); };
await shot('aim', () => { const G = __GAME_DEBUG__; G.freeze(true); G.session.newGame(); G.teleport(0, 0.1, 18, 0.2, 0.05); G.advance(1.5, { aim: true }); });
await shot('swim', () => { const G = __GAME_DEBUG__; G.teleport(12, 0.1, -4, 0.4, 0.3); G.advance(2.4, { moveY: 1 }); });
await shot('hang', () => { const G = __GAME_DEBUG__; G.teleport(0, 1.05, -50, 0, 0.2); G.advance(0.7, { moveY: 1 }); G.advance(0.04, { jump: true, moveY: 1 }); G.advance(0.7); });
await shot('run', () => { const G = __GAME_DEBUG__; G.teleport(6, 0.1, 17, -1.4, 0.15); G.advance(1.1, { moveY: 1 }); });
await shot('pause', () => { const G = __GAME_DEBUG__; G.advance(1); G.advance(0.03, { pause: true }); G.advance(0.3); });
await shot('finale', () => { const G = __GAME_DEBUG__; G.advance(0.03, { pause: true }); const s = G.session, f = s.world.finale; for (let i = 0; i < 3; i++) f.hitTarget(i); G.teleport(0, 12.3, 347.7, 0, 0.1); G.advance(1); f.step = 'relic'; G.advance(1); G.advance(0.03, { interact: true }); G.advance(6); });
await shot('end', () => __GAME_DEBUG__.advance(9));
console.log(errs.size ? 'BŁĘDY\n' + [...errs].join('\n') : 'konsola czysta'); await b.close();
