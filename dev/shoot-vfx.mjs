// node dev/shoot-vfx.mjs [names,comma] [balanced|ultra] [swift]
import { chromium } from '@playwright/test';
const [want = 'all', quality = 'ultra', swift] = process.argv.slice(2);
const args = swift ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'];
const V = {
  pool: { scene: 'pool', p: [-3, 2.6, -11], t: [0, 4.2, 12], pre: (a) => { a.ripple(1, -2, 1); a.step(9, 1/12); a.ripple(-3, -1, 1); a.step(4, 1/12); } },
  poolnear: { scene: 'pool', p: [4, 2.2, 7], t: [-0.5, 5, 17] },
  pooldown: { scene: 'pool', p: [1, 5, -6], t: [0, -1, 3], pre: (a) => { a.ripple(0, 0, 1); a.step(9, 1/12); } },
  poolsun: { scene: 'pool', p: [9, 1.8, 14], t: [-6, 0, -4] },
  poolfar: { scene: 'pool', p: [-9, 6, -30], t: [0, 6, 12] },
  cave: { scene: 'cave', p: [-2, 3.2, -6], t: [0.5, 3.4, 16] },
  caveriver: { scene: 'cave', p: [3, 1.9, 2], t: [-3, 0, 12] },
  cavefall: { scene: 'cave', p: [-3, 2.4, 19], t: [0.5, 4, 32] },
  caveray: { scene: 'cave', p: [-6, 2, 9], t: [-1.5, 6, 15] },
  fires: { scene: 'fx', p: [-2.8, 2.2, -6.5], t: [-2.8, 1.9, 0] },
  torch: { scene: 'fx', p: [-7, 1.6, -1.6], t: [-7, 1.4, 0] },
  shots: { scene: 'fx', p: [7, 2, -6], t: [7, 1.3, 0], pre: (a) => { a.fx('goldBurst', [40, 1, 0]); a.step(6); a.fx('dust', [2.5, 0, 0], 3); a.fx('splash', [5.2, 0, 0], 1.5); a.step(10); a.fx('shatter', [8, 1.6, 0], [0.1, 0.6, 1]); a.fx('pickup', [11, 1.4, 0]); a.step(8); a.fx('dust', [6.6, 0, -2], 0.2); a.step(6); a.fx('impact', [9.6, 1.6, 0], [0, 0, -1]); a.step(4); a.fx('muzzle', [6.5, 2.2, -1], [1, 0, 0]); a.step(1); } },
  gold: { scene: 'fx', p: [6, 2.4, -9], t: [6, 3, 0], pre: (a) => { a.fx('goldBurst', [6, 1.4, 0]); a.step(24, 1/30); } },
  amb1: { scene: 'pool', p: [-6, 2.4, -9], t: [6, 3.4, 6], pre: (a) => a.step(16, 1/10) },
  amb3: { scene: 'cave', q: '&zone=3', p: [-2, 3, 0], t: [0.5, 5, 16], pre: (a) => a.step(16, 1/10) },
  amb4: { scene: 'pool', q: '&zone=4', p: [-6, 2.4, -9], t: [6, 3.4, 6], pre: (a) => a.step(16, 1/10) },
};
const names = want === 'all' ? Object.keys(V) : want.split(',');
const b = await chromium.launch({ channel: 'chromium', args });
const page = await b.newPage({ viewport: swift ? { width: 320, height: 180 } : { width: 960, height: 540 } });
const bad = [];
page.on('console', (m) => { const t = m.text(); if (['error', 'warning'].includes(m.type()) && !/ReadPixels|404|^BJS - \[.{8}\]: (Uniforms|Attributes|Defines|Vertex code|Fragment code|#version)/.test(t)) bad.push(t.slice(0, 500)); });
page.on('pageerror', (e) => bad.push(String(e)));
let open = '';
for (const n of names) {
  const v = V[n], url = `http://127.0.0.1:5202/dev/vfx.html?scene=${v.scene}&q=${quality}${v.q ?? ''}`;
  if (url !== open) { await page.goto(url); await page.waitForFunction(() => window.__vfx?.ready, null, { timeout: 75000 }).catch(() => bad.push('not ready: ' + url)); open = url; }
  await page.evaluate(([p, t, sw]) => { const a = window.__vfx; a.look(p, t); a.warm(200); a.step(sw ? 1 : 5, 1/20); }, [v.p, v.t, !!swift]);
  if (v.pre) await page.evaluate(`(${v.pre})(window.__vfx)`);
  await page.evaluate(() => window.__vfx.step(1));
  await page.screenshot({ path: `dev/shots/vfx-${n}${quality === 'ultra' ? '' : '-bal'}${swift ? '-sw' : ''}.png`, timeout: 90000 });
  console.log(n, swift ? '' : `${(await page.evaluate(() => window.__vfx.ms(6))).toFixed(1)} ms`);
}
console.log(bad.length ? 'PROBLEMS\n' + [...new Set(bad)].slice(0, 8).join('\n---\n') : 'console clean');
await b.close();
