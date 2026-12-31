// Z czego składa się klatka: node dev/frame-cost.mjs [jakość]; wywołania rysowania, trójkąty, czas z kolejnymi rzeczami wyłączonymi
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.addInitScript(() => { window.__d = [0, 0]; const P = WebGL2RenderingContext.prototype; for (const [k, c, i] of [['drawElements', 1, 0], ['drawArrays', 2, 0], ['drawElementsInstanced', 1, 4], ['drawArraysInstanced', 2, 3]]) { const o = P[k]; P[k] = function (...a) { __d[0]++; __d[1] += (a[c] / 3) * (i ? a[i] : 1); return o.apply(this, a); }; } });
await p.goto((process.env.URL0 ?? 'http://localhost/gry/relicseeker/') + '?shot&q=' + (process.argv[2] ?? 'mini'));
await p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 100000 });
console.log(await p.evaluate(async () => {
  const G = __GAME_DEBUG__, s = G.session.ctx.scene, gl = document.getElementById('view').getContext('webgl2'), px = new Uint8Array(4), out = [];
  G.freeze(true); G.session.newGame(); for (let i = 0; i < 20 && (i < 1 || G.state === 'CUTSCENE'); i++) G.advance(1);
  const once = () => { __d[0] = __d[1] = 0; const t = performance.now(); G.render(); const cpu = performance.now() - t; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [cpu, performance.now() - t]; };
  const run = (name) => { once(); const r = []; for (let i = 0; i < 9; i++) r.push(once()); const q = (k) => r.map((x) => x[k]).sort((a, b) => a - b)[3].toFixed(0); out.push(`${name}: cpu ${q(0)} ms, razem ${q(1)} ms, ${__d[0]} rys., ${(__d[1] / 1000).toFixed(0)}k trójk.`); };
  const map = s.lights.map((l) => l.getShadowGenerator()?.getShadowMap()).find(Boolean);
  for (const [z, at] of [[1, [0, 1, -24]], [3, [0, 1, 176]], [5, [0, 3, 430]]]) {
    G.teleport(...at); G.advance(1); run(`etap ${z}`); if (z === 3) continue;
    const t = performance.now(); G.advance(0.5); out.push(`  logika ${((performance.now() - t) / 15).toFixed(1)} ms na krok`);
    if (map) { map.refreshRate = 0; run('  bez rysowania cieni'); map.refreshRate = 1; }
    const e = document.getElementById('view'), en = s.getEngine(), l = en.getHardwareScalingLevel(); en.setHardwareScalingLevel(l * 2); run('  połowa rozdzielczości'); en.setHardwareScalingLevel(l);
  }
  return out.join('\n');
}));
await b.close();
