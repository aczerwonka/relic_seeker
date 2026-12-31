// Co kosztuje start: programy shaderów, ich długość, pamięć JS i karty. node dev/boot-cost.mjs [jakość] ; URL0=adres
import { chromium } from '@playwright/test';
const q = process.argv[2] ?? 'safe', url = process.env.URL0 ?? 'http://localhost/gry/relicseeker/';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-precise-memory-info'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('BŁĄD', e.message));
await p.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype, M = (window.__m = { progs: 0, src: 0, biggest: 0, frames: [], tex: 0, buf: 0, peakJs: 0, seen: new WeakSet(), burst: 0, worst: 0, uses: 0 });
  const wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { const r = o.apply(this, a); f(a); return r; }; };
  wrap('shaderSource', ([, s]) => { M.src += s.length; M.biggest = Math.max(M.biggest, s.length); });
  wrap('linkProgram', () => { M.progs++; });
  let cur = null; wrap('useProgram', ([x]) => { cur = x; });
  // programs drawn for the first time between two waits for the card = one uninterrupted compile on Direct3D
  const draw = () => { if (cur && !M.seen.has(cur)) { M.seen.add(cur); M.uses++; M.worst = Math.max(M.worst, ++M.burst); } };
  for (const d of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) wrap(d, draw);
  wrap('fenceSync', () => { M.frames.push(M.burst); M.burst = 0; });
  const bpp = { 0x8058: 4, 0x8c43: 4, 0x881a: 8, 0x8814: 16 };
  wrap('texStorage2D', ([t, l, f, w, h]) => { M.tex += w * h * (bpp[f] ?? 4) * (l > 1 ? 4 / 3 : 1) * (t === 0x8513 ? 6 : 1); });
  wrap('bufferData', ([, s]) => { M.buf += typeof s === 'number' ? s : s?.byteLength ?? 0; });
  setInterval(() => { M.peakJs = Math.max(M.peakJs, performance.memory.usedJSHeapSize); }, 100);
});
const t0 = Date.now();
await p.goto(`${url}?shot&q=${q}`);
await p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 170000 });
const cdp = await p.context().newCDPSession(p); await cdp.send('HeapProfiler.collectGarbage');
console.log(q, `start ${Math.round((Date.now() - t0) / 1000)} s`, await p.evaluate(() => { const M = __m, mb = (n) => Math.round(n / 1048576), s = __GAME_DEBUG__.session.ctx.scene; return JSON.stringify({ programy: M.progs, uzyte: M.uses, najwiecejNaraz: M.worst, seria: M.frames.filter(Boolean).join(','), zrodlaKB: Math.round(M.src / 1024), najdluzszyKB: Math.round(M.biggest / 1024), teksturyMB: mb(M.tex), buforyMB: mb(M.buf), jsSzczytMB: mb(M.peakJs), jsMB: mb(performance.memory.usedJSHeapSize), siatki: s.meshes.length, materialy: s.materials.length }); }));
await b.close();
