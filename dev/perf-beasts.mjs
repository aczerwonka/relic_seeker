// Koszt zwierząt w kadrze: naprzemiennie z nimi i bez nich, najkrótsze klatki. node dev/perf-beasts.mjs den,x,y,z ...
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5203}/?shot&q=${process.env.Q ?? 'balanced'}`); await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 180000 });
for (const at of process.argv.slice(2)) console.log(at, await p.evaluate(async (at) => {
  const G = __GAME_DEBUG__, S = G.session, [key, x, y, z] = at.split(','); G.freeze(true); if (G.state !== 'PLAYING') S.newGame(); G.teleport(+x, +y, +z, 0, 0.12); G.advance(1.5); G.render(); await G.settled?.();
  const den = S.world.dens.find((d) => d.o.key === key), n = den.beasts[0].pos.subtract(S.player.feet); S.cam.yaw = Math.atan2(n.x, n.z); G.advance(0.1);
  const gl = document.getElementById('view').getContext('webgl2'), px = new Uint8Array(4), frame = () => { const t = performance.now(); G.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; }, on = [], off = [];
  const show = (v) => den.beasts.forEach((e) => e.model.root.setEnabled(v)); for (let i = 0; i < 24; i++) { show(true); frame(); on.push(frame()); show(false); frame(); off.push(frame()); } show(true);
  const m = (a) => a.sort((q, w) => q - w)[4].toFixed(1); return `z ${m(on)} ms, bez ${m(off)} ms`;
}, at));
await b.close();
