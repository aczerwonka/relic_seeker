// Ruch w prawdziwej grze, klatka po klatce: bieg, skok z biegu, lądowanie, kucanie, chód w przysiadzie, zwis
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', (e) => console.log(e.message));
await p.goto('http://127.0.0.1:4173/?shot&q=balanced'); await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 60000 });
await p.evaluate(() => { const G = __GAME_DEBUG__; document.querySelector('.load')?.remove(); document.querySelectorAll('.hud,.toast').forEach((e) => (e.style.display = 'none')); G.freeze(true); G.session.newGame(); });
const cell = { x: 200, y: 60, width: 240, height: 280 }, rows = { run: [], jump: [], crouch: [], ledge: [] };
const snap = async (r, side) => { await p.evaluate((side) => { const G = __GAME_DEBUG__, s = G.session, c = s.cam.camera, f = s.player.feet, keep = [c.position.clone(), c.rotation.clone()]; const a = side; c.position.set(f.x + Math.sin(a) * 3.1, f.y + 1.15, f.z + Math.cos(a) * 3.1); const t = f.clone(); t.y += 0.95; c.setTarget(t); G.render(); c.position.copyFrom(keep[0]); c.rotation.copyFrom(keep[1]); }, side); rows[r].push((await p.screenshot({ clip: cell })).toString('base64')); };
const go = (s, k) => p.evaluate(([s, k]) => __GAME_DEBUG__.advance(s, k), [s, k]);
await p.evaluate(() => { __GAME_DEBUG__.teleport(-6, 0.1, 16, 1.57, 0.1); }); await go(0.6, { moveY: 1 });
for (let i = 0; i < 8; i++) { await go(1 / 12, { moveY: 1 }); await snap('run', i < 4 ? Math.PI : -2.3); }
await p.evaluate(() => { __GAME_DEBUG__.teleport(-6, 0.1, 16, 1.57, 0.1); }); await go(0.7, { moveY: 1 }); await go(0.034, { moveY: 1, jump: true, jumpHeld: true });
for (let i = 0; i < 8; i++) { await snap('jump', Math.PI); await go(0.125, { moveY: 1, jumpHeld: true }); }
await p.evaluate(() => { __GAME_DEBUG__.teleport(-6, 0.1, 16, 1.57, 0.1); }); await go(0.5, {}); await go(0.017, { crouch: true });
for (let i = 0; i < 8; i++) { await go(i < 3 ? 0.12 : 0.25, i < 4 ? {} : { moveY: 1 }); await snap('crouch', i % 2 && i > 3 ? -2.3 : Math.PI); }
await p.evaluate(() => { __GAME_DEBUG__.teleport(-28.4, 5.6, 23, 0, 0.1); }); await go(0.4, {}); await go(0.25, { moveY: 1 }); await go(0.034, { moveY: 1, jump: true, jumpHeld: true });
const mode = () => p.evaluate(() => __GAME_DEBUG__.session.player.mode);
for (let i = 0; i < 40 && (await mode()) !== 'hang'; i++) await go(0.034, { moveY: 1, jumpHeld: true });
console.log('tryb po skoku:', await mode());
for (let i = 0; i < 3; i++) { await snap('ledge', -2.2); await go(0.2, {}); }
await go(0.034, { jump: true }); for (let i = 0; i < 5; i++) { await go(0.2, {}); await snap('ledge', -2.2); }
console.log('tryb po wspięciu:', await mode());
const s = await b.newPage({ viewport: { width: 1920, height: 1120 } });
await s.setContent('<body style="margin:0;font-size:0">' + Object.values(rows).map((r) => r.map((d) => `<img src="data:image/png;base64,${d}">`).join('')).join('<br>'));
await s.screenshot({ path: 'dev/shots/moves.png' }); await b.close();
