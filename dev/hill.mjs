// Bieg po nierównym terenie w prawdziwej grze: stany animacji i ruch stóp klatka po klatce. PORT=52xx node dev/hill.mjs
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.on('pageerror', (e) => console.log(e.stack.slice(0, 500)));
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5200}/?shot&q=safe`); await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
const runs = [[-20, -20, -2.4], [-18, -26, -2], [20, -22, 1.8], [24, -20, 2.4], [-24, -14, -1], [20, -8.8, 2.4], [-10, 28, -0.6], [9, 29, 0.6], [22, 30, 1.4], [-24, 30, -0.9], [-22, 10, 0.8], [0, -66, 1.2], [0, -68, -1.6], [0, -66, 0], [12, -16, 1.2]];
for (const hz of [60, 30]) for (const sprint of [false, true]) for (const r of runs) console.log(hz, sprint ? 'sprint' : 'bieg  ', await p.evaluate(([[x, z, yaw], hz, sprint]) => {
  const G = __GAME_DEBUG__, s = G.session, P = s.player; G.freeze(true); if (G.state === 'MENU') { G.session.newGame(); for (let i = 0; i < 12; i++) G.advance(0.5); }
  G.teleport(x, 3, z, yaw, 0.1); G.advance(0.9);
  const c = {}, seq = []; let y0 = 99, y1 = -99, d = 0, last = '', px = P.feet.x, pz = P.feet.z;
  for (let i = 0; i < hz * 2; i++) { G.advance(1 / hz, { moveY: 1, sprint }); const k = `${P.mode}/${P.pose.state}`; c[k] = (c[k] ?? 0) + 1; if (k !== last) seq.push(`${i}:${k}`), (last = k); y0 = Math.min(y0, P.feet.y); y1 = Math.max(y1, P.feet.y); d += Math.hypot(P.feet.x - px, P.feet.z - pz); px = P.feet.x; pz = P.feet.z; }
  return `${x},${z},${yaw} y ${y0.toFixed(2)}..${y1.toFixed(2)} droga ${d.toFixed(1)} ${JSON.stringify(c)} ${seq.slice(0, 14).join(' ')}`;
}, [r, hz, sprint]));
await b.close();
