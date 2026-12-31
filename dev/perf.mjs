// Koszt klatki na prawdziwym GPU: node dev/perf.mjs "x,y,z,yaw" ...
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
p.on('pageerror', (e) => console.log(e.message)); const t0 = Date.now();
await p.goto(`${process.env.URL0 ?? 'http://127.0.0.1:5200/'}?shot&q=${process.env.Q ?? 'balanced'}`);
await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 100000 }); console.log('ładowanie', Date.now() - t0, 'ms');
for (const at of process.argv.slice(2)) console.log(at, await p.evaluate((at) => {
  const G = __GAME_DEBUG__, s = G.session, sc = s.ctx.scene, e = sc.getEngine(), gl = document.getElementById('view').getContext('webgl2'), px = new Uint8Array(4);
  G.freeze(true); if (G.state === 'MENU') s.newGame(); G.teleport(...at.split(',').map(Number)); G.advance(0.8);
  const run = (n = 4) => { G.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const d = G.drawCalls, t = performance.now(); let js = 0; for (let i = 0; i < n; i++) { const a = performance.now(); G.render(); js += performance.now() - a; } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return `${((performance.now() - t) / n).toFixed(0)}ms (js ${(js / n).toFixed(0)}, ${((G.drawCalls - d) / n).toFixed(0)} rys)`; };
  const out = { base: run() };
  const sun = sc.lights.find((l) => l.name === 'sun'); 
  sun.shadowEnabled = false; const g = sun.getShadowGenerator(); const rl = g?.getShadowMap()?.renderList; if (g) g.getShadowMap().renderList = []; out.bezCieni = run(); sun.shadowEnabled = true; if (g) g.getShadowMap().renderList = rl;
  sc.particlesEnabled = false; out.bezCzasteczek = run(); sc.particlesEnabled = true;
  const pipes = sc.postProcessRenderPipelineManager; const en = sc.postProcessesEnabled; sc.postProcessesEnabled = false; out.bezPost = run(); sc.postProcessesEnabled = en;
  const h = e.getHardwareScalingLevel(); e.setHardwareScalingLevel(h * 4); out.cwiercRozdz = run(); e.setHardwareScalingLevel(h);
  const t = performance.now(); G.advance(1); out.symulacja = ((performance.now() - t) / 30).toFixed(1) + ' ms/kl';
  const m = sc.getActiveMeshes().data.slice(0, sc.getActiveMeshes().length).map((q) => [q.name, q.getTotalIndices() / 3 | 0]).sort((a, b) => b[1] - a[1]); out.meshe = m.length; out.naj = m.slice(0, 8).map((q) => q.join(':')).join(' '); out.trojkaty = m.reduce((a, q) => a + q[1], 0);
  return out;
}, at));
await b.close();
