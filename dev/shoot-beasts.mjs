// K=kind,kind chooses who is built
// node dev/shoot-beasts.mjs <out> <cols> <w> <h> '<json shots>'  (dev server on 5203)  -> dev/shots/<out>.png
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const [out, cols, w, h, shots] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
try {
  const page = await b.newPage({ viewport: { width: 960, height: 540 } }), bad = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels|favicon/.test(m.text() + m.location().url)) bad.push(m.text().slice(0, 600)); });
  page.on('pageerror', (e) => bad.push(String(e.stack).slice(0, 600)));
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5203}/dev/beasts.html?q=${process.env.Q ?? 'balanced'}&k=${process.env.K ?? 'wolf,puma,bear'}`);
  await page.waitForFunction('window.ready', null, { timeout: 40000 }).catch((e) => bad.push(String(e).slice(0, 200)));
  mkdirSync('dev/shots', { recursive: true });
  if (!bad.length) { const url = await page.evaluate(([s, c, x, y]) => window.beasts.sheet(s, c, x, y), [JSON.parse(shots), +cols, +w, +h]); writeFileSync(`dev/shots/${out}.png`, Buffer.from(url.split(',')[1], 'base64')); console.log(await page.evaluate('window.beasts.info()')); }
  console.log(bad.length ? bad.join('\n') : 'console clean');
} finally { await b.close(); }
