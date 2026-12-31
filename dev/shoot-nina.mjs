// node dev/shoot-nina.mjs <set> [<set> ...]   sets: body face loco air ledge misc aim cave check
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const F = 0, SIDE = Math.PI / 2, BK = Math.PI, q3 = 0.65;
const full = (yaw, x = {}) => ({ cam: [yaw, 0.06, 3.15, 0.9], ...x });
const st = (s, x = {}) => ({ s, cam: [1.25, 0.1, 3.9, 0.9], ...x });
const sets = {
  body: [4, 400, 640, [full(F, { label: 'front' }), full(q3), full(SIDE, { label: 'side' }), full(BK, { label: 'back' })]],
  back: [3, 480, 540, [full(BK, { cam: [BK, 0.15, 1.7, 1.2] }), full(2.5, { cam: [2.5, 0.12, 1.7, 1.1] }), full(BK, { cam: [2.7, 0.1, 1.7, 0.6] })]],
  detail: [3, 480, 540, [{ cam: [0.5, 0.1, 1.5, 1.2] }, { cam: [0.9, 0.05, 1.3, 0.75] }, { cam: [0.8, 0.25, 0.9, 0.15] }]],
  face: [3, 480, 540, [{ cam: [0.0, 0.0, 0.78, 1.6] }, { cam: [0.55, 0.03, 0.78, 1.6] }, { cam: [1.5, 0.0, 0.78, 1.6] }, { cam: [0.3, 0.05, 1.5, 1.5], label: '1.5 m' }, { cam: [-0.6, 0.05, 0.9, 1.58], cave: true }, { cam: [2.5, 0.15, 0.9, 1.58] }]],
  neck: [3, 560, 560, [{ cam: [1.5, 0.05, 0.6, 1.6], fov: 0.3 }, { cam: [-0.7, 0.1, 0.7, 1.48], fov: 0.35 }, { cam: [2.3, 0.1, 0.7, 1.5], fov: 0.35 }]],
  port: [3, 560, 640, [{ cam: [0.0, 0.02, 0.8, 1.59], fov: 0.42 }, { cam: [0.6, 0.03, 0.8, 1.59], fov: 0.42 }, { cam: [1.5, 0.0, 0.8, 1.59], fov: 0.42 }]],
  eyes: [2, 800, 520, [{ cam: [0.12, 0.02, 0.5, 1.585], fov: 0.3 }, { cam: [-0.7, 0.06, 0.5, 1.585], fov: 0.3 }]],
  lids: [4, 420, 320, [...[0.14, 0.08].map((blink) => ({ cam: [0.2, 0.0, 0.5, 1.585], fov: 0.32, blink })), { cam: [0.2, 0.0, 0.5, 1.585], fov: 0.4, aim: [14, 3, 12] }, { cam: [-0.2, 0.0, 0.5, 1.585], fov: 0.4, aim: [-14, -1, 12] }]],
  hairline: [4, 420, 420, [{ cam: [0.05, 0.5, 0.6, 1.64], fov: 0.3 }, { cam: [2.2, -0.1, 0.7, 1.55], fov: 0.4 }, { cam: [3.0, 0.1, 0.9, 1.5], fov: 0.45 }, { cam: [0.9, 0.1, 0.6, 1.52], fov: 0.35 }]],
  ear: [2, 640, 560, [{ cam: [1.5, 0.05, 0.6, 1.59], tx: 0, fov: 0.22 }, { cam: [1.9, 0.1, 0.6, 1.59], fov: 0.22 }]],
  strap: [3, 480, 480, [{ cam: [0.35, 0.25, 0.55, 1.4], tx: -0.06, fov: 0.5 }, { s: 'hang', cam: [1.4, 0.05, 1.3, 1.45], fov: 0.6 }, { s: 'move', v: 7.2, pre: 0.88, cam: [2.7, 0.15, 1.5, 1.1] }]],
  arm: [3, 480, 540, [{ s: 'fall', vy: -12, pre: 0.6, cam: [0.4, 0.1, 1.5, 1.2] }, { s: 'move', v: 7.2, cam: [0.3, 0.1, 1.5, 1.15] }, { s: 'move', v: 5, cam: [2.4, 0.15, 1.5, 1.2] }]],
  loco: [6, 270, 330, [...[0.8, 0.98, 1.16, 1.34].map((p) => st('move', { v: 1.8, pre: p })), st('move', { v: 1.8, cam: [2.6, 0.2, 3.9, 0.9] }), st('move', { v: 3.2 }), ...[0.8, 0.88, 0.96, 1.04, 1.12].map((p) => st('move', { v: 5, pre: p })), st('move', { v: 5, cam: [2.8, 0.2, 3.9, 0.9] }), ...[0.8, 0.88, 0.96, 1.04].map((p) => st('move', { v: 7.2, pre: p })), st('move', { v: 7.2, side: 1, cam: [3.1, 0.2, 3.9, 0.9] }), st('move', { v: 7.2, cam: [0, 0.1, 3.9, 0.9] })]],
  air: [6, 270, 330, [st('idle', { pre: 3 }), st('crouch'), st('crouch', { v: 1.5, pre: 1.1 }), st('crouch', { v: 1.5, cam: [0.4, 0.1, 3.9, 0.7] }), st('jump', { vy: 4, pre: 0.3 }), st('jump', { vy: 4, v: 5, pre: 0.3 }), st('fall', { vy: -4, pre: 0.5 }), st('fall', { vy: -12, pre: 0.6, cam: [0.4, 0.1, 3.9, 0.9] }), st('land', { t: 0.2, pre: 0.2 }), st('land', { t: 0.6, pre: 0.4 }), st('hurt', { t: 0.2, pre: 0.15 }), st('hurt', { t: 0.5, pre: 0.3 })]],
  ledge: [6, 270, 400, [st('hang', { cam: [1.5, 0.1, 4.4, 1.2] }), st('hang', { cam: [2.7, 0.2, 4.4, 1.2] }), st('shimmy', { side: 1, v: 0.8, pre: 0.9, cam: [3.0, 0.2, 4.4, 1.2] }), st('shimmy', { side: -1, v: 0.8, pre: 1.2, cam: [2.7, 0.4, 4.4, 1.2] }), ...[0.15, 0.3, 0.42, 0.52, 0.62, 0.72, 0.85, 1].map((t) => st('climb', { t, cam: [1.7, 0.1, 6.2, 2] }))]],
  misc: [6, 270, 330, [st('interact', { t: 0.3, pre: 0.4 }), st('interact', { t: 0.7, pre: 0.8 }), st('push', { side: 1, v: 0.8 }), st('push', { side: -1, v: 0.8 }), st('swim', { v: 0, pre: 1.2 }), st('swim', { v: 2, pre: 0.6 }), st('swim', { v: 2, pre: 1.1 }), st('swim', { v: 2, pre: 1.5, cam: [2.6, 0.4, 3.9, 0.9] }), st('wade', { v: 1.6 }), st('wade', { v: 0 }), st('victory', { pre: 2.5 }), st('victory', { pre: 2.5, cam: [0.1, 0, 3.9, 1.1] })]],
  aim: [6, 270, 330, [st('idle', { aim: [0, 1.4, 20] }), st('idle', { aim: [0, 1.4, 20], cam: [0.3, 0.1, 3.4, 1] }), st('idle', { aim: [20, 5, 3], cam: [0.6, 0.1, 3.4, 1] }), st('move', { v: 5, aim: [-15, 3, 20], cam: [0.2, 0.1, 3.9, 1] }), st('idle', { aim: [0, 1.4, 20], shoot: true }), st('move', { v: 5, aim: [8, 1, 20], torch: true, cam: [2.7, 0.2, 3.6, 1] }), st('idle', { torch: true, cam: [0.5, 0.1, 3.4, 1] }), st('move', { v: 5, torch: true }), st('move', { v: 5, torch: true, cam: [2.7, 0.2, 3.6, 1], cave: true }), st('idle', { torch: true, aim: [0, 1.4, 20], cam: [0.6, 0.1, 3.4, 1] }), st('crouch', { aim: [0, 1, 20] }), st('jump', { vy: 3, aim: [3, 0, 20] })]],
  neck: [3, 480, 540, [{ cam: [1.5, 0.1, 0.6, 1.5], fov: 0.4 }, { cam: [2.2, 0.3, 0.6, 1.5], fov: 0.4 }, { cam: [0.2, 0.3, 0.32, 1.46], tx: 0.08 }]],
  parts: [4, 400, 440, ['cloth', 'leather', 'skin', 'face'].map((only) => ({ s: 'fall', vy: -12, pre: 0.6, cam: [0.4, 0.1, 1.7, 1.2], only, label: only }))],
  swim: [4, 400, 360, [0.4, 0.9, 1.5, 2.0].map((pre) => st('swim', { v: 2, pre, cam: [1.4, 0.1, 3.9, 1.1] }))],
  boots: [3, 480, 420, [{ cam: [0.8, 0.25, 0.9, 0.15] }, { cam: [2.6, 0.1, 0.9, 0.15] }, { cam: [1.3, 0.1, 1.0, 0.75] }]],
  hands: [3, 480, 420, [{ cam: [1.2, 0.05, 0.75, 0.93], tx: 0.2 }, { s: 'idle', aim: [0, 1.4, 20], cam: [0.9, 0.2, 0.9, 1.4], tx: 0 }, { s: 'hang', cam: [2.8, 0.5, 1.2, 1.95] }]],
  cave: [3, 480, 540, [full(q3, { cave: true }), full(BK, { cave: true, torch: true }), st('move', { v: 5, cave: true, cam: [2.8, 0.2, 3.2, 1] })]],
};
Object.assign(sets, {
  limbs: [4, 440, 620, [{ cam: [0.6, 0.02, 1.15, 1.12], tx: 0.2, fov: 0.6 }, { cam: [1.5, 0.02, 1.15, 1.12], tx: 0.2, fov: 0.6 }, { cam: [2.6, 0.02, 1.15, 1.12], tx: 0.2, fov: 0.6 }, { s: 'move', v: 5, cam: [1.4, 0.05, 1.3, 1.2], fov: 0.6 }]],
  fingers: [4, 440, 440, [{ cam: [0.3, 0.05, 0.5, 0.8], tx: 0.27, fov: 0.6 }, { cam: [1.5, 0.05, 0.5, 0.8], tx: 0.27, fov: 0.6 }, { s: 'move', v: 5, cam: [0.7, 0.1, 0.8, 1.12], tx: 0.1, fov: 0.6 }, { s: 'fall', vy: -3, cam: [0.4, 0.1, 1.6, 1.1] }]],
  leg4: [4, 440, 620, [0, 0.8, 1.57, 2.7].map((a) => ({ cam: [a, 0.05, 1.5, 0.42], fov: 0.6 }))],

  legs: [4, 400, 540, [{ cam: [0, 0.05, 1.5, 0.6] }, { cam: [0.7, 0.05, 1.5, 0.6] }, { cam: [SIDE, 0.05, 1.5, 0.6] }, { cam: [BK, 0.05, 1.5, 0.6] }]],
  torso: [4, 400, 540, [{ cam: [0, 0.05, 1.5, 1.2] }, { cam: [0.7, 0.05, 1.5, 1.2] }, { cam: [SIDE, 0.05, 1.5, 1.2] }, { cam: [BK, 0.05, 1.5, 1.2] }]],
  near: [3, 520, 520, [{ cam: [0.35, 0.05, 0.62, 0.53], fov: 0.5 }, { cam: [2.7, 0.05, 0.75, 0.55], fov: 0.5 }, { cam: [0.9, 0.05, 0.8, 1.3], tx: 0.1, fov: 0.5 }]],
  palm: [3, 520, 520, [{ cam: [1.5, 0.0, 0.5, 0.83], tx: 0.2, fov: 0.5 }, { cam: [-0.4, 0.1, 0.5, 0.83], tx: 0.22, fov: 0.5 }, { s: 'hang', cam: [2.8, 0.3, 0.7, 2.0], tx: 0.18, fov: 0.45 }]],
  flex2: [3, 520, 520, [[1.57, 0.8], [0.5, 0.7], [2.7, 0.7]].map(([y, h]) => ({ s: 'crouch', bend: [1.65, 1.8], cam: [y, 0.1, 1.3, h - 0.25] }))],
  mix1: [5, 320, 420, [full(0.5, { cave: true }), full(2.4, { cave: true, torch: true }), full(-0.9), full(-2.2, { s: 'move', v: 5 }), { s: 'jump', vy: 4, v: 5, pre: 0.3, cam: [1.0, 0.1, 2.6, 0.9] }, { s: 'move', v: 7.2, cam: [0.5, 0.1, 2.6, 0.9] }, { s: 'move', v: 7.2, pre: 0.9, cam: [1.4, 0.05, 1.8, 0.7] }, { s: 'crouch', cam: [0.9, 0.1, 2.0, 0.6] }, { s: 'climb', t: 0.72, cam: [1.7, 0.1, 3, 2.1] }, { s: 'hang', cam: [2.4, 0.2, 2.6, 1.3] }]],
  hand2: [3, 520, 480, [{ cam: [1.3, 0.05, 0.6, 0.86], tx: 0.28, fov: 0.5 }, { cam: [0, 0.05, 0.6, 0.86], tx: 0.26, fov: 0.5 }, { cam: [0, 0.05, 0.6, 0.86], tx: -0.26, fov: 0.5 }]],
  flex: [5, 320, 400, ['crouch', 'crouch', 'crouch', 'crouch', 'crouch'].map((s, i) => ({ s, bend: [1.65, 1.8], cam: [[0.3, 1.2, 2.2, 3.1, 1.57][i], 0.15, i === 4 ? 1.2 : 2.6, 0.6] }))],
});
const want = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const page = await b.newPage({ viewport: { width: 960, height: 540 } });
const bad = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels|favicon/.test(m.text() + m.location().url)) bad.push(m.text().slice(0, 600) + ' ' + m.location().url); });
page.on('pageerror', (e) => bad.push(String(e.stack).slice(0, 600)));
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5203}/dev/nina.html${process.env.Q ? '?q=' + process.env.Q : ''}`);
await page.waitForFunction('window.ready', null, { timeout: 40000 }).catch((e) => bad.push(String(e)));
mkdirSync('dev/shots', { recursive: true });
if (!bad.length) for (const n of want) {
  if (n === 'check') { console.log(await page.evaluate('check()')); continue; }
  const [cols, w, h, shots] = sets[n];
  const url = await page.evaluate(([s, c, ww, hh]) => window.sheet(s, c, ww, hh), [shots, cols, w, h]);
  writeFileSync(`dev/shots/nina-${n}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
console.log(bad.length ? bad.join('\n') : 'console clean');
await b.close();
