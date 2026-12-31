// Awarie startu grafiki: node dev/bootfail.mjs brak|wraca|utrata|konsola|zgon
import { chromium } from '@playwright/test';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] }), kind = process.argv[2];
const p = await b.newPage({ viewport: { width: 1280, height: 720 }, userAgent: UA }), logs = [];
p.on('request', (r) => { const i = r.url().indexOf('/log?'); if (i > 0) logs.push(decodeURIComponent(r.url().slice(i + 5))); });
await p.addInitScript((kind) => {
  const o = HTMLCanvasElement.prototype.getContext; let n = 0;
  const G = WebGL2RenderingContext.prototype.getParameter; if (kind !== 'wraca') WebGL2RenderingContext.prototype.getParameter = function (p) { return p === 0x9246 ? 'ANGLE (Microsoft, SraKmd_arden (0x0000D000) Direct3D11 vs_5_0 ps_5_0, D3D11)' : G.call(this, p); };
  if (kind === 'zgon' && !sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem('relicseeker.gpu2', '{"booting":true,"losses":0,"at":0}'); localStorage.setItem('relicseeker.prefs', '{"quality":"low"}'); }
  const T = performance.now(); HTMLCanvasElement.prototype.getContext = function (t, a) { if (t === 'webgl2' && (kind === 'brak' || (kind === 'wraca' && performance.now() - T < 12000))) return null; return o.call(this, t, a); };
  if (kind === 'brak') { window.__pad = false; navigator.getGamepads = () => [{ connected: true, mapping: 'standard', id: 'x', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 1 && window.__pad, value: 0 })) }]; }
}, kind);
await p.goto(process.env.URL0 ?? 'http://127.0.0.1:4173/');
const ready = () => p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 120000 });
const q = () => p.evaluate(() => __GAME_DEBUG__.quality());
if (kind === 'brak') {
  await p.waitForFunction(() => /Czekam/.test(document.querySelector('.load p')?.textContent), null, { timeout: 15000 }); await p.screenshot({ path: 'dev/shots/bootfail.png' });
  await p.waitForTimeout(6000); console.log('nadal czeka bez przeładowań:', await p.evaluate(() => document.querySelector('.load p').textContent));
  const nav = p.waitForEvent('framenavigated', { timeout: 5000 }); await p.evaluate(() => { window.__pad = true; }); await nav; console.log('B wychodzi');
} else if (kind === 'utrata') {
  for (const want of ['mini', 'mini']) { await ready(); console.log('działa na', await q(), 'oczekiwane', want); if (logs.some((l) => /utrata/.test(l))) break; const nav = p.waitForNavigation({ timeout: 15000 }); await p.evaluate(() => document.getElementById('view').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()); await nav; }
} else { await ready(); console.log('działa na', await q()); await p.waitForTimeout(27000); console.log(await p.evaluate(() => localStorage['relicseeker.gpu2'])); }
console.log(kind, logs); await b.close();
