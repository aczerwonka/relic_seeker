// node dev/anim-strip.mjs [--bones] <strip> ...   or   node dev/anim-strip.mjs --check <script> ...   or   --trace <script>@from@to   -> dev/shots/anim-<strip>.png
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const two = ['side', 'back'];
const cycle = (L, v, o = {}) => ({ from: 1, to: 1 + (L / v) * (9 / 10), n: 10, views: two, w: 190, h: 280, zoom: 0.84, ...o });
const strips = {
  walk: cycle(1.5, 1.9), jog: cycle(2.2, 3.2), run: cycle(3.1, 5), sprint: cycle(3.95, 7.2), torch: cycle(3.1, 5), crouchwalk: cycle(1.32, 1.9, { zoom: 0.85 }), wade: cycle(1.8, 3.1),
  runfront: ['run', cycle(3.1, 5, { views: ['front', 'rear'] })], walkfront: ['walk', cycle(1.5, 1.9, { views: ['front', 'rear'] })],
  start: { from: 1, to: 1.6, n: 10 }, stop: { from: 1.45, to: 2.3, n: 10 }, stopwalk: { from: 1.45, to: 2.3, n: 10 },
  jump: { from: 1, to: 2.2, n: 12, fixY: true, zoom: 1.25, h: 340 }, runjump: { from: 0.98, to: 2.05, n: 12, fixY: true, zoom: 1.25, h: 340 }, runjump2: { from: 1.28, to: 2.3, n: 12, fixY: true, zoom: 1.25, h: 340 }, jumpstop: { from: 1.5, to: 2.5, n: 11, fixY: true, zoom: 1.25, h: 340 }, hop: { from: 1, to: 2.1, n: 12, fixY: true, zoom: 1.25, h: 340 },
  drop: { from: 1.1, to: 2.6, n: 11 }, ledgeoff: { from: 0.98, to: 1.7, n: 11, fixY: true },
  crouch: { from: 1, to: 1.7, n: 9 }, uncrouch: ['crouch', { from: 2.18, to: 2.9, n: 9 }], crouched: { from: 2, to: 5, n: 4, views: ['side', 'front', 'back'] }, crouchgo: { from: 0.95, to: 2.9, n: 12 }, crouchrun: { from: 0.95, to: 1.8, n: 11 },
  turn: { from: 1, to: 2.4, n: 10, views: ['side', 'rear'] }, corner: { from: 1, to: 1.6, n: 10, views: ['side', 'rear'] }, uturn: { from: 1, to: 1.9, n: 11, views: ['side', 'rear'] },
  strafe: { from: 1.4, to: 2.1, n: 10, views: ['front', 'back'] }, back: { from: 1.4, to: 2.1, n: 10 }, diag: { from: 1.4, to: 2.1, n: 10, views: ['front', 'back'] },
  idle: { from: 1, to: 19, n: 10, views: ['front', 'back'] }, push: { from: 1, to: 1.6, n: 9 }, pull: { from: 1, to: 1.6, n: 9 }, interact: { from: 1, to: 2, n: 10 }, hurt: { from: 1, to: 1.8, n: 9 }, swim: { from: 2, to: 3.12, n: 9, fixY: true, zoom: 1.5, w: 260 },
  shimmy: { from: 0.45, to: 1.6, n: 10, views: ['back', 'side'], h: 330, zoom: 1.3 }, climb: { from: 1.02, to: 2.4, n: 14, h: 300, zoom: 1.05 }, catch: { from: 0.24, to: 1.3, n: 12, views: ['side', 'back'], h: 330, zoom: 1.3 }, hang: { from: 2, to: 9, n: 8, views: ['side', 'back'], h: 330, zoom: 1.3 }, victory: { from: 0.2, to: 2, n: 6 },
};
const args = process.argv.slice(2), check = args.includes('--check'), bones = args.includes('--bones'), want = args.filter((a) => !a.startsWith('--'));
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
try {
  const page = await b.newPage({ viewport: { width: 960, height: 540 } }), bad = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels|favicon/.test(m.text() + m.location().url)) bad.push(m.text().slice(0, 500)); });
  page.on('pageerror', (e) => bad.push(String(e.stack).slice(0, 600)));
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5203}/dev/anim.html`);
  await page.waitForFunction('window.ready', null, { timeout: 40000 }).catch((e) => bad.push(String(e).slice(0, 200)));
  mkdirSync('dev/shots', { recursive: true });
  if (!bad.length) for (const n of want.length ? want : check ? ['walk', 'jog', 'run', 'sprint', 'crouchwalk', 'start', 'stop', 'jump', 'runjump', 'runjump2', 'jumpstop', 'drop', 'crouch', 'crouchgo', 'crouchrun', 'uturn', 'turn', 'strafe', 'back', 'push', 'pull', 'interact', 'climb', 'shimmy'] : ['run']) {
    if (args.includes('--trace')) { const [a, f, t] = n.split('@'); console.log((await page.evaluate(([q, x, y]) => window.trace(q, x, y), [a, +f, +t])).join('\n')); continue; }
    if (check) { const [s, fps] = n.split('@'); console.log(n.padEnd(11), JSON.stringify(await page.evaluate(([a, f]) => window.measure(a, 0.5, 3, f), [s, +(fps ?? 60)]))); continue; }
    const d = strips[n], [s, o] = Array.isArray(d) ? d : [n, d];
    const url = await page.evaluate(([a, c]) => window.strip(a, c), [s, { views: two, w: 180, h: 280, zoom: 0.9, ...o, bones }]);
    writeFileSync(`dev/shots/anim-${n}.png`, Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log(bad.length ? bad.join('\n') : 'console clean');
} finally { await b.close(); }
