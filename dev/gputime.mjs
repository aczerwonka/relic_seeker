// Czas GPU tych samych widoków z kilku serwerów (przed i po): node dev/gputime.mjs 5200,5220 x,y,z,yaw ...
import { chromium } from '@playwright/test';
const [ports, ...views] = process.argv.slice(2), b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl-developer-extensions', '--enable-privileged-webgl-extension'] });
const all = {};
for (const port of ports.split(',')) {
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on('pageerror', (e) => console.log(port, e.message));
  const t0 = Date.now(); await p.goto(`http://127.0.0.1:${port}/?shot&q=balanced`);
  await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 300000 }); console.log(port, 'ładowanie ms', Date.now() - t0);
  try { for (const v of views) {
    const r = await p.evaluate(async (v) => {
      const G = __GAME_DEBUG__; G.freeze(true); if (G.state === 'MENU') G.session.newGame();
      G.teleport(...v.split(',').map(Number)); G.advance(0.8); G.render();
      const gl = document.getElementById('view').getContext('webgl2'), x = gl.getExtension('EXT_disjoint_timer_query_webgl2'); if (!x) return 'no timer';
      const out = [];
      for (let i = 0; i < 10; i++) {
        const q = gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, q); G.render(); gl.endQuery(x.TIME_ELAPSED_EXT); gl.flush();
        for (let k = 0; k < 400 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await new Promise((r) => setTimeout(r, 5));
        if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(x.GPU_DISJOINT_EXT)) out.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      }
      return [gl.drawingBufferWidth, ...out];
    }, v);
    if (typeof r === 'string') { console.log(r); continue; }
    ((all[v] ??= {})[port] ??= []).push(...r.slice(1)); { const a = r.slice(1).sort((x, y) => x - y); console.log(port, v, 'w', r[0], 'min', a[0].toFixed(1), 'med', a[a.length >> 1].toFixed(1)); }
  } } catch (e) { console.log(port, 'RELOAD', String(e).slice(0, 90)); }
  await p.close();
}
for (const [v, o] of Object.entries(all)) console.log(v, Object.entries(o).map(([k, a]) => { a.sort((x, y) => x - y); return `${k}: min ${a[0]?.toFixed(1)} q1 ${a[a.length >> 2]?.toFixed(1)} med ${a[a.length >> 1]?.toFixed(1)}`; }).join(' | '));
await b.close();
