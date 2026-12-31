// Nina z bliska w prawdziwej grze
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('pageerror', (e) => console.log(e.message));
await p.goto('http://127.0.0.1:4173/?shot&q=balanced'); await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
let i = 0;
for (const [x, y, z, yaw, d, h] of [[0, 0.1, 18, 0.3, 1.1, 1.6], [0, 0.1, 18, -0.5, 3.4, 1.4], [-1.5, -5.95, 62, 0.4, 2.2, 1.5], [0, 0.1, 235, 0.3, 3, 1.4]]) {
  await p.evaluate(([x, y, z, yaw, d, h]) => { const G = __GAME_DEBUG__, s = G.session; G.freeze(true); if (G.state !== 'PLAYING') s.newGame(); G.teleport(x, y, z, 0, 0); G.advance(1);
    document.querySelector('.load')?.remove(); s.cam.cutscene ? 0 : 0; const c = s.cam.camera, f = s.player.feet, a = s.player.yaw ?? 0;
    c.position.set(f.x + Math.sin(a + yaw) * d, f.y + h, f.z + Math.cos(a + yaw) * d); const t = c.position.clone(); t.set(f.x, f.y + (d < 2.5 ? 1.52 : 0.95), f.z); c.setTarget(t); G.render(); }, [x, y, z, yaw, d, h]);
  await p.screenshot({ path: `dev/shots/f-${++i}.png` });
}
await b.close();
