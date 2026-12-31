// Migotanie: trójkąty dwóch brył w tej samej płaszczyźnie, zwrócone w tę samą stronę. PORT=52xx node dev/fight.mjs [strefa=1] [tolerancja m=0.006]
import { chromium } from '@playwright/test';
const zone = +(process.argv[2] ?? 1), tol = +(process.argv[3] ?? 0.006);
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.on('pageerror', (e) => console.log(e.stack.slice(0, 400)));
await p.route(/src\/(main|assets\/Geometry)\.ts/, async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace(/(scene|m\.geometry)\.clearCached(Vertex)?Data\(\)/g, 'void 0') }); }); // geometria zostaje w pamięci
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5200}/?shot&q=safe`); await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
console.log(await p.evaluate(([zone, tol]) => {
  const G = __GAME_DEBUG__, s = G.session; G.freeze(true); if (zone === 1) s.newGame(); else s.startAt(zone);
  const skip = {}, T = [], root = s.world.roots.get(zone);
  for (const m of root.getChildMeshes()) {
    if (m.hasThinInstances || !m.geometry || /leaf|foliage|water|vine|canopy|grass|fern|flame|glow/i.test(m.name + (m.material?.name ?? ''))) continue;
    const P = m.getVerticesData('position'), I = m.getIndices(), M = m.computeWorldMatrix(true).m; if (!P || !I) { skip[m.name.slice(0, 5)] = (skip[m.name.slice(0, 5)] ?? 0) + 1; continue; }
    const at = (i) => { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; return [x * M[0] + y * M[4] + z * M[8] + M[12], x * M[1] + y * M[5] + z * M[9] + M[13], x * M[2] + y * M[6] + z * M[10] + M[14]]; };
    for (let i = 0; i < I.length; i += 3) {
      const a = at(I[i]), b = at(I[i + 1]), c = at(I[i + 2]), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
      if (l < 0.004) continue; const q = n.map((v) => v / l); T.push({ a, b, c, n: q, d: q[0] * a[0] + q[1] * a[1] + q[2] * a[2], s: l / 2, m: m.material?.name ?? m.name, o: [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3) });
    }
  }
  const cells = new Map(), key = (x, y, z) => `${x},${y},${z}`;
  T.forEach((t, i) => { const lo = [0, 1, 2].map((k) => Math.floor(Math.min(t.a[k], t.b[k], t.c[k]) - 0.01)), hi = [0, 1, 2].map((k) => Math.floor(Math.max(t.a[k], t.b[k], t.c[k]) + 0.01)); if ((hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) > 3000) return; for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key(x, y, z), l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); } });
  const inside = (p, t) => { const e = (a, b) => { const u = b.map((v, k) => v - a[k]), w = p.map((v, k) => v - a[k]); return (u[1] * w[2] - u[2] * w[1]) * t.n[0] + (u[2] * w[0] - u[0] * w[2]) * t.n[1] + (u[0] * w[1] - u[1] * w[0]) * t.n[2]; }, x = e(t.a, t.b), y = e(t.b, t.c), z = e(t.c, t.a), m = 1e-3; return x > m && y > m && z > m; };
  const spots = new Map(); let sum = 0;
  T.forEach((t, i) => {
    for (const j of cells.get(key(...t.o.map(Math.floor))) ?? []) {
      const q = T[j]; if (j === i || q.s < t.s || q.s === t.s && j < i) continue;
      if (t.n[0] * q.n[0] + t.n[1] * q.n[1] + t.n[2] * q.n[2] < 0.9995 || Math.abs(t.o[0] * q.n[0] + t.o[1] * q.n[1] + t.o[2] * q.n[2] - q.d) > tol || !inside(t.o, q)) continue;
      const k = t.o.map((v) => Math.round(v / 3) * 3).join(',') + ' n ' + t.n.map((v) => v.toFixed(1)) + ' ' + [t.m, q.m].sort().join('+'), c = spots.get(k) ?? { s: 0, o: t.o }; c.s += t.s; spots.set(k, c); sum += t.s; break;
    }
  });
  return `bez danych ${JSON.stringify(skip)}, ${T.length} trójkątów, ${sum.toFixed(1)} m2 nakładających się\n` + [...spots].sort((a, b) => b[1].s - a[1].s).slice(0, 45).map(([k, c]) => `${c.s.toFixed(2)} m2  ${c.o.map((v) => v.toFixed(2))}  ${k.split(' n ')[1]}`).join('\n');
}, [zone, tol]));
await b.close();
