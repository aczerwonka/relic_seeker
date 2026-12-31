// Ile pamięci karty zajmuje gra: node dev/gpumem.mjs [jakość]
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] }), q = process.argv[2] ?? 'balanced';
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on('pageerror', (e) => console.log(e.message));
await p.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype, M = (window.__mem = { tex: new Map(), buf: new Map(), rb: new Map(), peak: 0 }), bound = {}; let unit = 0;
  const wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { const r = o.apply(this, a); f(a, r, this); return r; }; };
  const bpp = (f) => ({ 0x8058: 4, 0x8C43: 4, 0x881A: 8, 0x8814: 16, 0x822D: 2, 0x822F: 4, 0x8229: 1, 0x822B: 2, 0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8CAD: 8, 0x8C3A: 4, 0x822E: 4, 0x8230: 8, 0x8051: 3, 0x8C41: 3, 0x881B: 6 })[f] ?? 4;
  const face = (t) => (t >= 0x8515 && t <= 0x851A ? 0x8513 : t), key = (t) => unit + ':' + face(t);
  const total = () => { let s = 0; for (const m of [M.tex, M.buf, M.rb]) for (const v of m.values()) s += v.bytes ?? v; M.now = s; M.peak = Math.max(M.peak, s); };
  wrap('activeTexture', ([u]) => { unit = u; }); wrap('bindTexture', ([t, x]) => { bound[key(t)] = x; });
  const put = (t, l, f, w, h, d) => { const x = bound[key(t)]; if (!x) return; const e = M.tex.get(x) ?? { bytes: 0, lv: {} }; const k = t + ':' + l; e.bytes += w * h * d * bpp(f) - (e.lv[k] ?? 0); e.lv[k] = w * h * d * bpp(f); if (!l) e.d = `${w}x${h}x${d}/${f.toString(16)}`; M.tex.set(x, e); total(); };
  wrap('texImage2D', (a) => { if (a.length >= 9) put(a[0], a[1], a[2], a[3], a[4], 1); else { const s = a[5]; put(a[0], a[1], a[2], s.width, s.height, 1); } });
  wrap('texImage3D', (a) => put(a[0], a[1], a[2], a[3], a[4], a[5]));
  wrap('generateMipmap', ([t]) => { const e = M.tex.get(bound[key(t)]); if (e && !e.mip) { e.mip = 1; e.bytes *= 4 / 3; total(); } });
  wrap('texStorage2D', ([t, l, f, w, h]) => { const x = bound[key(t)]; M.tex.set(x, { bytes: w * h * bpp(f) * (l > 1 ? 4 / 3 : 1) * (t === 0x8513 ? 6 : 1), d: `${w}x${h}/${f.toString(16)}`, lv: {} }); total(); });
  wrap('texStorage3D', ([t, l, f, w, h, d]) => { const x = bound[key(t)]; M.tex.set(x, { bytes: w * h * d * bpp(f) * (l > 1 ? 4 / 3 : 1), d: `${w}x${h}x${d}/${f.toString(16)}`, lv: {} }); total(); });
  wrap('deleteTexture', ([x]) => { M.tex.delete(x); });
  const bb = {}; wrap('bindBuffer', ([t, x]) => { bb[t] = x; });
  wrap('bufferData', ([t, s]) => { if (bb[t]) { M.buf.set(bb[t], typeof s === 'number' ? s : s.byteLength); total(); } }); wrap('deleteBuffer', ([x]) => { M.buf.delete(x); });
  let rb; wrap('bindRenderbuffer', ([, x]) => { rb = x; });
  wrap('renderbufferStorage', ([, f, w, h]) => { M.rb.set(rb, w * h * bpp(f)); total(); }); wrap('renderbufferStorageMultisample', ([, s, f, w, h]) => { M.rb.set(rb, w * h * bpp(f) * Math.max(1, s)); total(); }); wrap('deleteRenderbuffer', ([x]) => { M.rb.delete(x); });
});
const t0 = Date.now(); await p.goto((process.env.URL0 ?? 'http://127.0.0.1:4173/') + '?shot&q=' + q); await p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 100000 });
console.log(q, 'start', Date.now() - t0, 'ms'); console.log(await p.evaluate(() => {
  const M = __mem, mb = (n) => +(n / 1048576).toFixed(1), sum = (m) => { let s = 0; for (const v of m.values()) s += v.bytes ?? v; return mb(s); }, by = {};
  for (const e of M.tex.values()) { const o = (by[e.d] ??= [0, 0]); o[0]++; o[1] += e.bytes; }
  const h = performance.memory, sc = __GAME_DEBUG__.session.ctx.scene; let v = 0, i = 0; for (const g of sc.geometries) { v += g.getTotalVertices(); i += g.getTotalIndices(); }
  return JSON.stringify({ szczyt: mb(M.peak), teraz: mb(M.now), tekstury: sum(M.tex), bufory: sum(M.buf), rb: sum(M.rb), wierzcholki: v, trojkaty: i / 3, siatki: sc.meshes.length, materialy: sc.materials.length, js: mb(h.usedJSHeapSize), top: Object.entries(by).sort((a, b) => b[1][1] - a[1][1]).slice(0, 14).map(([k, x]) => `${x[0]}× ${k} = ${mb(x[1])}`) }, null, 1);
}));
await b.close();
