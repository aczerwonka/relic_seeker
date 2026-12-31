// Wolne wywołania WebGL na SwiftShaderze
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } }), t0 = Date.now();
p.on('console', (m) => console.log(((Date.now() - t0) / 1000).toFixed(1), m.text().slice(0, 700)));
await p.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype; let n = 0, last = performance.now();
  for (const k of Object.getOwnPropertyNames(P)) { const d = Object.getOwnPropertyDescriptor(P, k); if (typeof d.value !== 'function') continue; const f = d.value; P[k] = function (...a) { n++; const t = performance.now(); if (/^(get(?!Extension|UniformLoc|Attrib|ActiveU)|check|read|finish|is|clientWait)/.test(k)) console.log('sync ' + k + ' #' + n + ' ' + new Error().stack.split('\n').slice(2, 8).map((s) => s.trim().split(' ')[1]).join(' < ')); if (t - last > 700) console.log(`przerwa JS ${(t - last).toFixed(0)} ms przed ${k} (#${n})`); const r = f.apply(this, a); const e = performance.now(); last = e; if (e - t > 300) console.log(`GL ${k} ${(e - t).toFixed(0)} ms (#${n}) ` + new Error().stack.split('\n').slice(2, 9).map((s) => s.trim().split(' ')[1]).join(' < ')); return r; }; }
});
p.goto(process.env.URL0 ?? 'http://127.0.0.1:4180/?shot&q=balanced').catch(() => 0);
await new Promise((r) => setTimeout(r, +(process.argv[2] ?? 60) * 1000)); process.exit(0);
