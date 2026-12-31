// usage: node dev/shoot-gfx.mjs [names,comma] [balanced|ultra] [gpu|swift] [extraQuery]
import { chromium } from '@playwright/test';
const [names = 'all', q = 'balanced', gpu = 'gpu', extra = ''] = process.argv.slice(2);
const SHOTS = {
  board: { zone: 1, pos: [0.4, 6, -64.5], at: [0.4, 6, -50] },
  boardL: { zone: 1, pos: [-6, 4.2, -57.5], at: [-6, 4.2, -50] },
  boardR: { zone: 1, pos: [6, 4.2, -57.5], at: [6, 4.2, -50] },
  boardT: { zone: 1, pos: [0, 9.5, -58], at: [0, 9.5, -50] },
  z1: { zone: 1, pos: [2.5, 2.4, -9], at: [-0.5, 2.1, 4] },
  z1sky: { zone: 1, pos: [0, 4, -12], at: [-20, 11, -32] },
  z1wall: { zone: 1, pos: [-3.6, 1.9, 2.9], at: [-4.6, 2.1, 7] },
  z2: { zone: 2, pos: [2.5, 2.4, 91], at: [-0.5, 2.1, 104] },
  z2wall: { zone: 2, pos: [-4, 1.8, 103.2], at: [-7.5, 2.2, 107] },
  z3: { zone: 3, pos: [2.5, 2.4, 181], at: [-0.5, 1.7, 194] },
  z3floor: { zone: 3, pos: [0, 3.4, 183], at: [0, 0, 188.5] },
  z4: { zone: 4, pos: [2.5, 2.4, 277], at: [0, 3.2, 290] },
  z4sky: { zone: 4, pos: [-11, 5, 294], at: [40, -8, 394] },
  z4back: { zone: 4, pos: [2, 2.2, 283], at: [-1, 1.6, 275] },
};
const args = gpu === 'swift' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'];
const b = await chromium.launch({ channel: 'chromium', args });
const page = await b.newPage({ viewport: { width: 960, height: 540 } });
const bad = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver Message/.test(m.text())) bad.push(...m.text().split('\n').filter((l) => /ERROR|Error|rror:|404|warn/i.test(l) || !m.text().startsWith('BJS')).map((l) => l.slice(0, 400))); });
page.on('pageerror', (e) => bad.push('PAGEERROR ' + e.stack));
await page.goto(`http://127.0.0.1:5201/dev/gfx.html?q=${q}${extra}`);
try {
  await page.waitForFunction(() => window.gfx?.ready, null, { timeout: 90000 });
  console.log(await page.evaluate(() => JSON.stringify({ gl: gfx.gl(), ms: Math.round(gfx.ms), t: gfx.timings })));
  for (const n of names === 'all' ? Object.keys(SHOTS) : names.split(',')) {
    const ms = await page.evaluate((s) => gfx.shot(s), SHOTS[n]);
    const file = `dev/shots/gfx-${n}${q === 'ultra' ? '-ultra' : ''}${gpu === 'swift' ? '-swift' : ''}.png`;
    await page.screenshot({ path: file });
    console.log(n, ms + ' ms/frame', await page.evaluate(() => `ready after ${gfx.wait} ms ${[...new Set(gfx.stuck)]}`));
  }
} catch (e) { console.log('FAIL', String(e).slice(0, 400)); }
console.log(bad.length ? 'PROBLEMS ' + bad.length + '\n' + [...new Set(bad)].slice(0, 15).join('\n---\n') : 'console clean');
await b.close();
