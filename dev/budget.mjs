// Budżet konsoli etap po etapie na udawanym Xboksie: bufory, tekstury, programy, największa porcja rysowania przy ładowaniu, koszt klatki.
// URL0=adres node dev/budget.mjs [etapy] [jakość ustawiona w grze, np. low]
import { chromium } from '@playwright/test';
const list = (process.argv[2] ?? '12345678').split('').map(Number), later = process.argv[3], errs = [], t0 = Date.now();
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.route('**/log?*', (r) => r.fulfill({ status: 204 })); // nie zaśmieca logu serwera, z którego czytamy prawdziwą konsolę
p.on('pageerror', (e) => errs.push(e.stack.slice(0, 400))); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/404/.test(m.text()) && errs.push(m.text().slice(0, 300)));
await p.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype, M = (window.__b = { buf: 0, peak: 0, sent: 0, made: 0, tex: 0, prog: 0, made2: 0, draws: 0, tris: 0, top: 0, topD: 0, audio: 0, js: 0, n: 0, nTop: 0 }), size = new WeakMap(), tsize = new WeakMap(), par = P.getParameter, o = {};
  for (const k of ['bufferData', 'deleteBuffer', 'createBuffer', 'texStorage2D', 'texImage2D', 'deleteTexture', 'createProgram', 'deleteProgram', 'fenceSync']) o[k] = P[k];
  P.getParameter = function (x) { return x === 37446 ? 'ANGLE (Microsoft, SraKmd_arden (0x0000D000) Direct3D11 vs_5_0 ps_5_0, D3D11)' : par.call(this, x); };
  const bound = {}; const bb = P.bindBuffer; P.bindBuffer = function (t, x) { bound[t] = x; return bb.call(this, t, x); }; const bv = P.bindVertexArray; P.bindVertexArray = function (v) { bound[34963] = null; return bv.call(this, v); };
  P.bufferData = function (...a) { const n = typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0, x = bound[a[0]] ?? par.call(this, a[0] === 34963 ? 34965 : 34964); if (x) { M.buf += n - (size.get(x) ?? 0); size.set(x, n); M.peak = Math.max(M.peak, M.buf); M.sent += n; M.made++; } return o.bufferData.apply(this, a); };
  P.createBuffer = function () { M.nTop = Math.max(M.nTop, ++M.n); return o.createBuffer.call(this); };
  P.deleteBuffer = function (x) { if (x) { M.n--; M.buf -= size.get(x) ?? 0; size.delete(x); } return o.deleteBuffer.call(this, x); };
  const bt = P.bindTexture; let tex = null; P.bindTexture = function (t, x) { tex = x; return bt.call(this, t, x); };
  const grow = (n, base) => { if (!tex) return; const s = tsize.get(tex) ?? 0; if (base && s) return; M.tex += n; tsize.set(tex, s + n); };
  P.texStorage2D = function (t, l, f, w, h) { let n = 0; for (let i = 0; i < l; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i) * 4; grow(n, true); return o.texStorage2D.call(this, t, l, f, w, h); };
  P.texImage2D = function (...a) { if (a.length > 6 && a[1] === 0) grow(a[3] * a[4] * 4 * 1.33, a[0] === 3553); return o.texImage2D.apply(this, a); };
  P.deleteTexture = function (x) { if (x) { M.tex -= tsize.get(x) ?? 0; tsize.delete(x); } return o.deleteTexture.call(this, x); };
  P.createProgram = function () { M.prog++; M.made2++; return o.createProgram.call(this); }; P.deleteProgram = function (x) { if (x) M.prog--; return o.deleteProgram.call(this, x); };
  let g = 0, gd = 0; const d = (n) => { M.draws++; M.tris += n; g += n; gd++; if (g > M.top) M.top = g; if (gd > M.topD) M.topD = gd; };
  P.fenceSync = function (...a) { g = gd = 0; return o.fenceSync.apply(this, a); };
  for (const [k, c, i] of [['drawElements', 1, 0], ['drawArrays', 2, 0], ['drawElementsInstanced', 1, 4], ['drawArraysInstanced', 2, 3]]) { const f = P[k]; P[k] = function (...a) { d((a[c] / 3) * (i ? a[i] : 1)); return f.apply(this, a); }; }
  const cb = BaseAudioContext.prototype.createBuffer; BaseAudioContext.prototype.createBuffer = function (c, n, r) { M.audio += c * n * 4; return cb.call(this, c, n, r); };
  const wm = WebAssembly.Memory; setInterval(() => { M.js = Math.max(M.js, performance.memory.usedJSHeapSize); }, 40);
});
await p.goto(process.env.URL0 ?? 'http://localhost/gry/relicseeker/');
await p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 110000 });
const AT = { 1: [0, 0.1, -24, 0], 2: [0, -5.9, 60, 0], 3: [0, 0.1, 170, 0], 4: [0, 0.1, 236, 0], 5: [0, 0.1, 430, 0], 6: [0, 0.1, 604, 0], 7: [0, 0.1, 844, 0], 8: [0, 0.1, 1084, 0] };
console.log('etap | ładowanie s | bufory MB (szczyt, wysłane) | buforów sztuk (szczyt, utworzone) | tekstury MB | programy (nowe) | największa porcja tys. trójk./rys. | js MB (szczyt) | dźwięk MB | klatka: rys., tys. trójk., js ms, logika ms | siatki, aktywne, materiały');
for (const z of list) {
  await p.evaluate(() => { const M = __b; window.gc?.(); M.peak = M.buf; M.nTop = M.n; M.sent = M.made = M.made2 = M.top = M.topD = M.js = 0; });
  const r = await p.evaluate(async ([z, at, later]) => {
    const G = __GAME_DEBUG__, s = G.session, M = __b, mb = (x) => (x / 1048576).toFixed(0), t = performance.now(); G.freeze(true);
    if (G.state === 'MENU') s.newGame();
    const V = s.player.feet.clone(); V.set(at[0], at[1], at[2]); s.teleport(V, at[3]); await new Promise((r) => setTimeout(r, 50)); await G.settled();
    if (later && G.quality() !== later) for (let i = 0; i < 6 && G.quality() !== later; i++) document.querySelector('.quality').click();
    const load = ((performance.now() - t) / 1000).toFixed(1), top = [M.top, M.topD], js = M.js, was = [M.peak, M.sent, M.made, M.made2, M.nTop]; window.gc?.();
    G.advance(1.2); G.render(); const n = 6, gl = document.getElementById('view').getContext('webgl2'), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); sync();
    M.draws = M.tris = 0; const f = []; for (let i = 0; i < n; i++) { const a = performance.now(); G.render(); f.push(performance.now() - a); sync(); } f.sort((a, b) => a - b); const dr = M.draws / n, tr = M.tris / n;
    const a = performance.now(); G.advance(0.5); const lo = (performance.now() - a) / 15, sc = s.ctx.scene;
    return `${G.zone} ${G.quality()} | ${load} | ${mb(M.buf)} (${mb(was[0])}, ${mb(was[1])}) | ${M.n} (${was[4]}, ${was[2]}) | ${mb(M.tex)} | ${M.prog} (${was[3]}) | ${(top[0] / 1000).toFixed(0)}/${top[1]} | ${mb(performance.memory.usedJSHeapSize)} (${mb(js)}) | ${mb(M.audio)} | ${dr.toFixed(0)}, ${(tr / 1000).toFixed(0)}, ${f[2].toFixed(1)}, ${lo.toFixed(1)} | ${sc.meshes.length}, ${sc.getActiveMeshes().length}, ${sc.materials.length}`;
  }, [z, AT[z], later]);
  console.log(r); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}-${z}.png` });
}
console.log(((Date.now() - t0) / 1000).toFixed(0), 's, błędy:', errs.length ? [...new Set(errs)].slice(0, 5) : 'brak'); await b.close();
