// Co widać przed kamerą: node dev/probe.mjs "x,y,z,yaw,pitch"
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 480, height: 270 } });
await p.goto('http://127.0.0.1:4173/?shot&q=balanced');
await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
for (const at of process.argv.slice(2)) console.log(at, JSON.stringify(await p.evaluate((at) => {
  const G = __GAME_DEBUG__, s = G.session, sc = s.ctx.scene; G.freeze(true); if (G.state === 'MENU') s.newGame();
  G.teleport(...at.split(',').map(Number)); G.advance(0.8); G.render();
  const c = sc.activeCamera, e = c.globalPosition, f = p => [p.x, p.y, p.z].map((v) => +v.toFixed(2));
  const hit = [], dirv = sc.activeCamera.getDirection(new e.constructor(0, 0, 1));
  const tri = (o, d, A, B, C) => { const e1 = B.subtract(A), e2 = C.subtract(A), P = d.cross(e2), det = e1.dot(P); if (Math.abs(det) < 1e-9) return -1; const T = o.subtract(A), u = T.dot(P) / det; if (u < 0 || u > 1) return -1; const Q = T.cross(e1), v = d.dot(Q) / det; return v < 0 || u + v > 1 ? -1 : e2.dot(Q) / det; };
  const V = e.constructor;
  for (const [n, o, d] of [['przod', e.clone(), dirv], ['tyl', e.clone(), dirv.scale(-1)], ['gora', e.clone(), new V(0, 1, 0)], ['od gracza w tyl', s.player.feet.add(new V(0, 1.5, 0)), dirv.scale(-1)]])
    for (const m of sc.meshes) {
      if (!m.isEnabled() || !m.isVisible || !/^z2|cave/i.test(m.name)) continue;
      const ps = m.getVerticesData('position'), ix = m.getIndices(); if (!ps || !ix) continue;
      const w = m.getWorldMatrix(), g = (i) => V.TransformCoordinates(new V(ps[i * 3], ps[i * 3 + 1], ps[i * 3 + 2]), w), inv = w.clone().invert(), lo = V.TransformCoordinates(o, inv), ld = V.TransformNormal(d, inv);
      let best = 99; for (let i = 0; i < ix.length; i += 3) { const L = (q) => new V(ps[q * 3], ps[q * 3 + 1], ps[q * 3 + 2]); const t = tri(lo, ld, L(ix[i]), L(ix[i + 1]), L(ix[i + 2])); if (t > 0 && t < best) best = t; }
      if (best < 14) hit.push([n, m.name, m.material?.name, +best.toFixed(2)]);
    }
  return { cam: f(e), player: f(s.player.feet), close: s.cam.tooClose, hit: hit.sort((a, b) => a[3] - b[3]).slice(0, 10) };
}, at)));
await b.close();
