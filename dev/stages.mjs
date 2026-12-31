// skacze po etapach jak gracz z menu: czas doczytania, pamięć i to, co zostaje w scenie. node dev/stages.mjs [jakość] [okrążenia] [etapy]
import { chromium } from '@playwright/test';
const q = process.argv[2] ?? 'balanced', laps = +(process.argv[3] ?? 1), list = (process.argv[4] ?? '2345678').split('').map(Number), errs = [];
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-precise-memory-info', '--js-flags=--expose-gc'] }), p = await b.newPage({ viewport: { width: 960, height: 540 } });
p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/404/.test(m.text()) && errs.push(m.text().slice(0, 300)));
await p.addInitScript(() => { // pamięć buforów na karcie
  const P = WebGL2RenderingContext.prototype, M = (window.__m = { buf: 0, peak: 0 }), size = new WeakMap(), data = P.bufferData, del = P.deleteBuffer;
  P.bufferData = function (...a) { const n = typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0, x = this.getParameter(a[0] === 34963 ? 34965 : a[0] === 35345 ? 35368 : 34964); if (x) { M.buf += n - (size.get(x) ?? 0); size.set(x, n); M.peak = Math.max(M.peak, M.buf); } return data.apply(this, a); };
  P.deleteBuffer = function (b) { if (b) { M.buf -= size.get(b) ?? 0; size.delete(b); } return del.call(this, b); };
});
const t0 = Date.now(); await p.goto((process.env.URL0 ?? `http://127.0.0.1:${process.env.PORT ?? 5200}/`) + '?shot&q=' + q);
await p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 100000 }); console.log('start', ((Date.now() - t0) / 1000).toFixed(1), 's');
for (let l = 0; l < laps; l++) for (const z of list) {
  const r = await p.evaluate(async (z) => {
    __m.peak = __m.buf; const G = __GAME_DEBUG__, s = G.session, t = performance.now(), sc = s.ctx.scene; if (G.state !== 'MENU') s.title(); await G.settled(); const t1 = performance.now();
    s.startAt(z); await new Promise((r) => setTimeout(r, 60)); await G.settled(); const t2 = performance.now(); await new Promise((r) => setTimeout(r, 1500)); await G.settled(); window.gc?.();
    return `etap ${G.zone} ${G.state} ${G.mode} doczytanie ${((t2 - t1) / 1000).toFixed(1)} s (tytuł ${((t1 - t) / 1000).toFixed(1)} s), js ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB, karta ${Math.round(__m.buf / 1048576)} MB (szczyt ${Math.round(__m.peak / 1048576)}), siatki ${sc.meshes.length}, materiały ${sc.materials.length}, tekstury ${sc.textures.length}, geometrie ${sc.geometries.length}, są: ${[1, 2, 3, 4, 5, 6, 7, 8].filter((k) => s.built(k)).join('')}, y ${G.position[1].toFixed(2)}, ${G.drawCalls} rys.`;
  }, z);
  console.log(r); if (process.env.SHOTS) await p.screenshot({ path: `dev/shots/stage${z}-${q}.png` });
}
console.log('błędy:', errs.length ? [...new Set(errs)].slice(0, 6) : 'brak'); await b.close();
