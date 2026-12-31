// Ile geometrii i rysowań kosztuje każda strefa: node dev/zone-cost.mjs [jakość] ; URL0=adres
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('BŁĄD', e.message));
await p.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype, M = (window.__m = { buf: 0, peak: 0, tex: 0, rt: 0, progs: 0, draws: 0, tris: 0, by: {} }), size = new WeakMap(), bound = {};
  const w = (n, f) => { const o = P[n]; P[n] = function (...a) { f.call(this, a, o); return o.apply(this, a); }; };
  w('bindBuffer', (a) => { bound[a[0]] = a[1]; }); w('bindVertexArray', () => { bound[34963] = null; });
  w('bufferData', function (a) { const n = typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0, x = bound[a[0]] ?? this.getParameter(a[0] === 34963 ? 34965 : 34964); if (x) { M.buf += n - (size.get(x) ?? 0); size.set(x, n); M.peak = Math.max(M.peak, M.buf); } });
  w('deleteBuffer', (a) => { if (a[0]) { M.buf -= size.get(a[0]) ?? 0; size.delete(a[0]); } });
  w('createProgram', () => { M.progs++; }); w('texStorage2D', (a) => { M.tex += a[3] * a[4] * 4; }); w('texImage2D', (a) => { if (a.length > 6) M.tex += a[3] * a[4] * 4; });
  w('drawElements', (a) => { M.draws++; M.tris += a[1] / 3; }); w('drawElementsInstanced', (a) => { M.draws++; M.tris += (a[1] / 3) * a[4]; });
});
const t0 = Date.now(); p.on('request', async (r) => { const m = r.url().match(/relic-((etap|utrata|gotowe|blad|stab)[^?]*)/); if (m) { const s = await p.evaluate(() => { const m = { ...window.__m }; return m; }).catch(() => null); if (s) console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3) + 's', decodeURIComponent(m[1]).slice(0, 40).padEnd(30), `bufory ${(s.buf / 1048576).toFixed(0)} MB (szczyt ${(s.peak / 1048576).toFixed(0)}), tekstury ${(s.tex / 1048576).toFixed(0)}, programy ${s.progs}, rysowań ${s.draws}`); } });
await p.goto((process.env.URL0 ?? 'http://localhost/gry/relicseeker/') + '?shot&q=' + (process.argv[2] ?? 'mini') + (process.env.ZONES ? '&zones=' + process.env.ZONES : ''));
await p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 100000 });
console.log(await p.evaluate(async () => {
  const G = __GAME_DEBUG__, s = G.session, out = []; G.freeze(true);
  const weigh = (z) => { const r = s.world.roots.get(z);
    let n = 0, v = 0, b = 0, thin = 0; const seen = new Set(), kinds = {};
    for (const m of r.getChildMeshes(false)) { const g = m.geometry; if (!g || seen.has(g)) continue; seen.add(g); n++; v += g.getTotalVertices(); if (m.thinInstanceCount) thin += m.thinInstanceCount; const ix = m.getTotalIndices(); let bytes = ix * (g.getTotalVertices() > 65535 ? 4 : 2); for (const k of g.getVerticesDataKinds()) { const q = g.getVertexBuffer(k), t = q.byteStride * g.getTotalVertices(); bytes += t; kinds[k] = (kinds[k] ?? 0) + t; } b += bytes; }
    out.push(`strefa ${z}: siatek ${n}, wierzchołków ${(v / 1000).toFixed(0)}k, ${(b / 1048576).toFixed(0)} MB, instancji ${thin} ` + Object.entries(kinds).map(([k, x]) => `${k}:${(x / 1048576).toFixed(0)}`).join(' '));
  };
  for (const [z, x, y, zz] of [[1, 0, 1, -20], [2, 0, -5.9, 60], [3, 0, 0.1, 176], [4, 0, 0.1, 250], [5, 0, 0.1, 415], [6, 0, 0.1, 602], [7, 0, 0.1, 842], [8, 0, 0.1, 1082]]) { if (G.state === 'MENU') s.newGame(); G.teleport(x, y, zz); G.advance(0.3); await G.settled?.(); G.advance(0.1); weigh(z); window.__m.draws = window.__m.tris = 0; s.scene.render(); out.push(`klatka strefy ${z}: ${__m.draws} rysowań, ${(__m.tris / 1000).toFixed(0)}k trójkątów, aktywnych ${s.scene.getActiveMeshes().length}, bufory ${(__m.buf / 1048576).toFixed(0)} MB (szczyt ${(__m.peak / 1048576).toFixed(0)}), zbudowane ${[...s.world.roots.keys()]}`); }
  return out.join('\n');
}));
await b.close();
