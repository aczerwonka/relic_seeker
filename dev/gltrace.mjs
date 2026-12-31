// Pełny ślad WebGL od wywołania FROM, z czekaniem na GPU po każdym cięższym
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } }), t0 = Date.now();
p.on('console', (m) => console.log(((Date.now() - t0) / 1000).toFixed(1), m.text().slice(0, 500))); p.on('pageerror', (e) => console.log(e.stack));
await p.addInitScript((from) => {
  const P = WebGL2RenderingContext.prototype, rp = P.readPixels, px = new Uint8Array(4); let n = 0;
  for (const k of Object.getOwnPropertyNames(P)) { const d = Object.getOwnPropertyDescriptor(P, k); if (typeof d.value !== 'function') continue; const f = d.value; P[k] = function (...a) { n++;
    if (n > from) console.log(`#${n} ${k} ${a.map((v) => typeof v === 'object' ? v?.constructor.name : String(v).slice(0, 20)).join(',')} | ` + new Error().stack.split('\n').slice(2, 12).map((s) => s.trim().split(' ')[1]).filter((s) => !/ThinEngine|_bindTex/.test(s)).join(' < '));
    const r = f.apply(this, a); if (/^(tex(Sub)?Image|texStor|generateM|draw|blit|clear$|linkP|compileS)/.test(k)) { const t = performance.now(); rp.call(this, 0, 0, 1, 1, this.RGBA, this.UNSIGNED_BYTE, px); const e = performance.now() - t; if (e > 200) console.log(`WOLNE #${n} ${k} ${e.toFixed(0)} ms`); } return r; }; }
}, +(process.argv[2] ?? 0));
p.goto('http://127.0.0.1:4180/?shot&q=balanced').catch(() => 0);
await new Promise((r) => setTimeout(r, +(process.argv[3] ?? 30) * 1000)); process.exit(0);
