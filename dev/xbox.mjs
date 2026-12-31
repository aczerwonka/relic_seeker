// Udaje Xboksa: URL0=adres node dev/xbox.mjs <gra|petla>   gra = przejścia między etapami, petla = karta znika przy każdym starcie (LOSE=wzorzec kroku, domyślnie dane1)
import { chromium } from '@playwright/test';
const mode = process.argv[2] ?? 'gra', t0 = Date.now(), log = [];
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
p.on('pageerror', (e) => log.push('BŁĄD ' + e.stack.slice(0, 400)));
p.on('request', (r) => { const m = r.url().match(/\/log\?relic-(.*)/); if (!m) return; const t = decodeURIComponent(m[1]); if (!/^proba-\d/.test(t)) log.push(`${((Date.now() - t0) / 1000).toFixed(0)}s ${t.slice(0, 60)}`); if (mode === 'petla' && (process.env.LOSE ? new RegExp(process.env.LOSE) : /^dane1/).test(t)) void p.evaluate(() => document.getElementById('view').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()).catch(() => undefined); });
await p.addInitScript(() => { const P = WebGL2RenderingContext.prototype, o = P.getParameter; P.getParameter = function (x) { return x === 37446 ? 'ANGLE (Microsoft, SraKmd_arden (0x0000D000) Direct3D11 vs_5_0 ps_5_0, D3D11)' : o.call(this, x); }; });
await p.goto(process.env.URL0 ?? 'http://localhost/gry/relicseeker/');
if (mode === 'petla') { await p.waitForSelector('.load.bad', { timeout: 112000 }).catch(() => log.push('nie doszło do ekranu')); log.push(await p.locator('.load').first().innerText()); await p.screenshot({ path: 'dev/shots/xbox-petla.png' }); }
else {
  await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
  const at = async (name, x, y, z, yaw = 0) => { log.push(name + ' ' + await p.evaluate(async ([x, y, z, yaw]) => { const G = __GAME_DEBUG__, s = G.session; if (G.state === 'MENU') { s.newGame(); s.world.parts.get('levers').part.load([true, true, true]); s.world.parts.get('levers').apply(); } G.teleport(x, y, z, yaw); await new Promise((r) => setTimeout(r, 150)); const v = document.querySelectorAll('.load').length; const t = performance.now(); await G.settled(); await new Promise((r) => setTimeout(r, 900)); return `zasłona ${v}, czekanie ${Math.round(performance.now() - t - 900)} ms, strefa ${G.zone} ${G.state} ${G.quality()} widoczne ${[...s.world.roots].filter(([, r]) => r.isEnabled()).map(([i]) => i)}`; }, [x, y, z, yaw])); await p.screenshot({ path: `dev/shots/xbox-${name}.png` }); };
  await at('e1', 0, 0.1, -20); await at('e2', 0, -5.9, 60); await at('e2koniec', 0, 0.1, 146); await at('e3', 0, 0.1, 168); await at('e4', 0, 0.1, 250); await at('e1znowu', 0, 0.1, 10); await at('e5', 0, 0.1, 415);
}
console.log(log.join('\n')); await b.close();
