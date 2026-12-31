// Porównanie wariantów renderowania (minimum z kilku prób): node dev/variants.mjs "x,y,z,yaw" ...
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
p.on('pageerror', (e) => console.log(e.message));
await p.goto(`${process.env.URL0 ?? 'http://127.0.0.1:4173/'}?shot&q=${process.env.Q ?? 'balanced'}`);
await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
for (const at of process.argv.slice(2)) console.log(at, JSON.stringify(await p.evaluate((at) => {
  const G = __GAME_DEBUG__, s = G.session, sc = s.ctx.scene, gl = document.getElementById('view').getContext('webgl2'), px = new Uint8Array(4);
  G.freeze(true); if (G.state === 'MENU') s.newGame(); G.teleport(...at.split(',').map(Number)); G.advance(0.8);
  const run = (n = 7) => { let best = 1e9; for (let i = 0; i <= n; i++) { const t = performance.now(); G.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i) best = Math.min(best, performance.now() - t); } return +best.toFixed(0); };
  const out = { base: run() }, g = sc.lights.find((l) => l.name === 'sun').getShadowGenerator();
  const cmp = (a, b) => a._distanceToCamera - b._distanceToCamera;
  sc.setRenderingOrder(0, cmp); out.sort = run();
  g.filteringQuality = 2; out.sortLowPcf = run(); g.filteringQuality = 1;
  const far = s.world.zone; for (const [id, r] of s.world.roots) if (id !== far) r.setEnabled(false); out.sortBezSasiadow = run(); for (const [id, r] of s.world.roots) r.setEnabled(s.world.near(id));
  const L = sc.lights.filter((l) => l.name.startsWith('pool')); L.forEach((l) => l.setEnabled(false)); run(1); out.sortBezLamp = run(); L.forEach((l) => l.setEnabled(true)); run(1);
  sc.setRenderingOrder(0, null); out.base2 = run();
  return out;
}, at)));
await b.close();
