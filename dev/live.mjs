// Wdrożona gra tak, jak widzi ją gracz: strona główna → kafelek → PLAY → pauza → wyjście
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 }, ignoreHTTPSErrors: true }), errs = [];
p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', (e) => errs.push(e.message)); p.on('response', (r) => r.status() >= 400 && errs.push(r.status() + ' ' + r.url()));
await p.goto(process.argv[2] ?? 'https://192.168.1.84/'); await p.getByText('Relic Seeker').first().waitFor();
await p.screenshot({ path: 'dev/shots/l-1.png' });
await p.getByText('Relic Seeker').first().click(); const t = Date.now();
const el = await p.waitForSelector('iframe'), f = await el.contentFrame();
await f.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 90000 }); console.log('ładowanie', Date.now() - t, 'ms');
await f.getByRole('button', { name: 'PLAY' }).click({ force: true }); await f.waitForFunction(() => __GAME_DEBUG__.state === 'PLAYING' && __GAME_DEBUG__.mode === 'ground', null, { timeout: 30000 });
const z = await f.evaluate(() => __GAME_DEBUG__.position[2]); await p.keyboard.down('KeyW'); await p.waitForTimeout(2500); await p.keyboard.up('KeyW');
console.log('ruch', (await f.evaluate(() => __GAME_DEBUG__.position[2]) - z).toFixed(2), 'm');
const ms = await f.evaluate(() => new Promise((r) => { let n = 0, t0 = performance.now(); const k = () => { if (++n < 60) requestAnimationFrame(k); else r((performance.now() - t0) / 60); }; requestAnimationFrame(k); })); console.log('klatka', ms.toFixed(0), 'ms');
await p.screenshot({ path: 'dev/shots/l-2.png' });
await p.keyboard.press('Escape'); await f.waitForFunction(() => __GAME_DEBUG__.state === 'PAUSED', null, { timeout: 15000 }); await f.getByText('Wyjdź do listy gier').last().click({ force: true });
await p.waitForSelector('iframe', { state: 'detached', timeout: 15000 }); console.log('wyjście ok; błędy:', errs); await b.close();
