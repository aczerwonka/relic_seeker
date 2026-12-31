// Rendery Niny prosto z gry na Ultra: node dev/portrait.mjs -> dev/shots/nina/*.png
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 1000, height: 1250 } }); p.on('pageerror', (e) => console.log(e.message));
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 4173}/?shot&q=${process.env.Q ?? 'ultra'}`); await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 110000 });
await p.evaluate(() => { const G = __GAME_DEBUG__; G.freeze(true); document.getElementById('ui').style.display = 'none'; G.session.newGame(); G.advance(0.3); });
// nazwa, ruch, czas, kąt kamery względem postaci (0 = twarz), wysokość kamery, odległość, cel, kąt widzenia
const S = [['twarz', {}, 1.5, 0.35, 1.62, 1.15, 1.55, 0.42], ['popiersie', {}, 1.5, -0.5, 1.5, 1.7, 1.3, 0.5], ['przod', {}, 1.5, 0.3, 1.15, 3.6, 0.88, 0.55], ['tyl', {}, 1.5, 2.7, 1.3, 3.6, 0.88, 0.55],
  ['bieg', { moveY: 1 }, 1.25, 1.1, 1.1, 3.7, 0.9, 0.55], ['skok', { moveY: 1 }, 1.0, 0.9, 1.0, 4, 1.0, 0.55, 1], ['kucanie', {}, 1.0, 0.6, 1.0, 2.9, 0.6, 0.55, 2]];
for (const [n, keys, t, a, h, d, ty, fov, x] of S) {
  await p.evaluate(([keys, t, a, h, d, ty, fov, x]) => {
    const G = __GAME_DEBUG__, s = G.session; G.teleport(-6, 0.1, 14, 1.2, 0.1); G.advance(t, keys);
    if (x === 1) { G.advance(0.03, { ...keys, jump: true, jumpHeld: true }); G.advance(0.3, { ...keys, jumpHeld: true }); }
    if (x === 2) { G.advance(0.03, { crouch: true }); G.advance(1.2); }
    const c = s.cam.camera, f = s.player.feet, w = s.player.yaw + a; c.fov = fov;
    c.position.set(f.x + Math.sin(w) * d, f.y + h, f.z + Math.cos(w) * d); const g = f.clone(); g.y += ty; c.setTarget(g); G.render(); G.render();
  }, [keys, t, a, h, d, ty, fov, x]);
  await p.screenshot({ path: `dev/shots/nina/${n}.png` });
}
await b.close();
