// Nina na lianach z bliska: node dev/vine.mjs   (vite na 5203) -> dev/shots/vine.png
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 1500, height: 520 } }), cells = [];
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5203}/?shot&q=balanced`); await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
await p.evaluate(() => { const G = __GAME_DEBUG__; document.querySelector('.load')?.remove(); G.freeze(true); G.session.startAt(5); for (let i = 0; i < 20 && (i < 1 || G.state === 'CUTSCENE'); i++) G.advance(1); G.teleport(15, 24.05, 482.8, 1.57, 0); G.session.player.teleport(G.session.player.feet.clone().set(14.6, 26.3, 482.8), 1.57); G.advance(0.02, { moveY: 1 }); G.advance(0.3, { moveY: 1 }); });
for (const [dt, side] of [[0.08, 0], [0.08, 0], [0.08, 0], [0.08, 0], [0.08, 1], [0.08, 1], [0.08, 1], [0.6, 2], [0.1, 2], [0.1, 2]]) {
  const m = await p.evaluate(([dt, side]) => { const G = __GAME_DEBUG__; G.advance(dt, side === 2 ? { moveX: 1 } : { moveY: 1 }); const c = G.session.cam.camera, f = G.session.player.feet, k = [c.position.clone(), c.rotation.clone()]; const a = side === 1 ? Math.PI * 1.02 : -Math.PI / 2 - 0.35; c.position.set(f.x + Math.sin(a) * (side === 1 ? 0 : 2.2), f.y + 1.2, f.z + (side === 1 ? -2.4 : Math.cos(a) * 2.2)); const t = f.clone(); t.y += 1; c.setTarget(t); G.render(); c.position.copyFrom(k[0]); c.rotation.copyFrom(k[1]); return G.mode; }, [dt, side]);
  cells.push((await p.screenshot({ clip: { x: 570, y: 0, width: 360, height: 520 } })).toString('base64')); if (m !== 'vine') console.log('tryb', m);
}
await p.setViewportSize({ width: 1800, height: 1040 }); await p.setContent(`<body style="margin:0;font-size:0">${cells.map((c) => `<img src="data:image/png;base64,${c}">`).join('')}`); await p.screenshot({ path: 'dev/shots/vine.png' }); await b.close();
