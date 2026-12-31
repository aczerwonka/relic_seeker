// Movement in the real game, frame by frame: node dev/move-game.mjs <scene>[@side,game] ...  -> dev/shots/game-<scene>.png
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const F = { moveY: 1 }, W = { moveY: 0.4 }, N = Math.PI;
/** zone, x, y, z, yaw, script, seconds before, step, frames, ceiling cut for the side camera */
const S = {
  up1: [1, 0, 0.1, -34.4, N, () => F, 0.35, 0.1, 10], down1: [1, 0, 3.5, -45, 0, () => F, 0.35, 0.1, 10], downwalk1: [1, 0, 3.5, -44.4, 0, () => W, 0.7, 0.17, 10], stop1: [1, 0, 0.1, -34.4, N, (t) => (t < 1.1 ? F : {}), 0.9, 0.1, 10],
  dais: [1, 0, 0.1, 25, 0, () => F, 0.35, 0.1, 10], up5: [5, 0, 0.1, 443.5, 0, () => F, 0.45, 0.1, 10],
  mantle1: [1, 0, 0.1, -57.5, 0, (t) => ({ moveY: 1, jump: t > 0.75 && t < 0.79 }), 0.76, 0.08, 10], jump1: [1, -6, 0.1, 16, N / 2, (t) => ({ moveY: 1, sprint: true, jump: t > 0.7 && t < 0.74, jumpHeld: true }), 0.65, 0.12, 10],
  hill: [1, -20, 1, -20, -2.4, () => F, 0.35, 0.1, 10], over: [1, 12, 0.1, -16, 1.2, () => F, 0.5, 0.1, 10],
  lintel: [1, 0, 3.5, -46, N, (t) => ({ crouch: t < 0.03, moveY: t > 0.7 ? 1 : 0 }), 0.6, 0.4, 10], tunnel2: [2, -15.6, -5.8, 109.2, -N / 2, (t) => ({ crouch: t < 0.03, moveY: t > 0.7 ? 1 : 0 }), 0.6, 0.42, 12],
};
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
try {
  const p = await b.newPage({ viewport: { width: 400, height: 300 } }), bad = []; p.on('pageerror', (e) => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5213}/?shot&q=balanced`); await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
  await p.evaluate(() => { const G = __GAME_DEBUG__; document.querySelector('.load')?.remove(); G.freeze(true); G.session.newGame(); });
  mkdirSync('dev/shots', { recursive: true });
  for (const a of process.argv.slice(2)) {
    const [name, views = 'side,game'] = a.split('@'), own = name.split(':'), sc = S[own[0]], [, x, y, z, yaw, act, pre, step, n] = sc;
    const url = await p.evaluate(async ([x, y, z, yaw, src, pre, step, n, views]) => {
      const G = __GAME_DEBUG__, s = G.session, act = eval(src), cv = document.getElementById('view'), w = 400, h = 300, out = document.createElement('canvas'); out.width = w * n; out.height = h * views.length; const g = out.getContext('2d'); g.font = '14px sans-serif'; g.fillStyle = '#fff';
      G.teleport(x, y, z, yaw, 0.15); G.advance(0.3); let t = 0; const c = s.cam.camera;
      const run = (to) => { while (t < to - 1e-4) { G.advance(1 / 30, act(t)); t += 1 / 30; } };
      for (let i = 0; i < n; i++) {
        run(pre + i * step);
        views.forEach((v, row) => {
          const f = s.player.feet, k = [c.position.clone(), c.rotation.clone(), c.minZ];
          if (v !== 'game') { const a = yaw + (v === 'side' ? Math.PI / 2 : -Math.PI / 2), d = 3.2; c.position.set(f.x + Math.sin(a) * d, f.y + 1, f.z + Math.cos(a) * d); c.minZ = 1.6; const q = f.clone(); q.y += 0.85; c.setTarget(q); }
          G.render(); if (!i) G.render(); g.drawImage(cv, i * w, row * h, w, h); g.fillText(`${t.toFixed(2)} ${s.player.mode} ${s.player.pose.state} ${f.y.toFixed(2)} ${f.z.toFixed(1)}`, i * w + 5, row * h + 16);
          c.position.copyFrom(k[0]); c.rotation.copyFrom(k[1]); c.minZ = k[2];
        });
      }
      return out.toDataURL('image/png');
    }, [x, y, z, yaw, `(${act.toString().replace(/\bF\b/g, '({moveY:1})').replace(/\bW\b/g, '({moveY:0.4})')})`, pre, step, n, views.split(',')]);
    writeFileSync(`dev/shots/game-${own[0]}.png`, Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log(bad.length ? bad.join('\n') : 'console clean');
} finally { await b.close(); }
