// node dev/move-strip.mjs <act>@from@to[@n[@views[@zoom]]] ...  or  --check <act>@from@to ...   -> dev/shots/move-<act>.png (real controller in the gym, see dev/move.ts)
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2), check = args.includes('--check'), b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
try {
  const page = await b.newPage({ viewport: { width: 960, height: 540 } }), bad = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels|favicon/.test(m.text() + m.location().url)) bad.push(m.text().slice(0, 500)); });
  page.on('pageerror', (e) => bad.push(`${e.message} ${e.stack}`.slice(0, 600)));
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5213}/dev/move.html`);
  for (let i = 0; i < 160 && !bad.length && !(await page.evaluate('!!window.ready')); i++) await new Promise((r) => setTimeout(r, 500));
  mkdirSync('dev/shots', { recursive: true });
  if (!bad.length) for (const a of args.filter((x) => !x.startsWith('--'))) {
    const [name, f = 0.5, t = 2, n = 10, views = 'side,back', zoom = 0.9] = a.split('@');
    if (check) { console.log(name.padEnd(11), JSON.stringify(await page.evaluate(([q, x, y]) => window.measure(q, x, y), [name, +f, +t]))); continue; }
    const url = await page.evaluate(([q, o]) => window.strip(q, o), [name, { from: +f, to: +t, n: +n, views: views.split(','), w: 200, h: 270, zoom: +zoom }]);
    writeFileSync(`dev/shots/move-${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log(bad.length ? bad.join('\n') : 'console clean');
} finally { await b.close(); }
