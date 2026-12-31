// Pamięć strony po etapach, przed i po odśmieceniu: node dev/heap.mjs [jakość]
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] }), p = await b.newPage({ viewport: { width: 640, height: 360 } }), c = await p.context().newCDPSession(p);
await p.addInitScript(() => {
  window.__wasm = []; for (const k of ['instantiate', 'instantiateStreaming']) { const o = WebAssembly[k]; WebAssembly[k] = async (...a) => { const r = await o.apply(WebAssembly, a); const e = (r.instance ?? r).exports; for (const v of Object.values(e ?? {})) if (v instanceof WebAssembly.Memory) __wasm.push(v); return r; }; }
  window.__big = {}; for (const T of [Float32Array, Float64Array, Uint8Array, Uint32Array, Uint16Array, Int32Array, Uint8ClampedArray]) { const n = T.name; window[n] = new Proxy(T, { construct(t, a, nt) { const r = Reflect.construct(t, a, nt); if (r.byteLength > 1e6 && !(a[0] instanceof ArrayBuffer)) { const s = (new Error().stack.split('\n')[2] ?? '').replace(/.*\/assets\//, '').slice(0, 60) + ' ' + n; (__big[s] ??= [0, 0]); __big[s][0]++; __big[s][1] += r.byteLength / 1048576; } return r; } }); }
});
let busy = Promise.resolve(); const mb = (n) => Math.round(n / 1048576);
p.on('request', (r) => { const m = r.url().match(/relic-(etap-[a-z]+\d?|gotowe)/); if (m) busy = busy.then(async () => { const a = await c.send('Runtime.getHeapUsage'); await c.send('HeapProfiler.collectGarbage'); const z = await c.send('Runtime.getHeapUsage'); const w = await p.evaluate(() => __wasm.map((x) => Math.round(x.buffer.byteLength / 1048576))); console.log(m[1], `przed: js ${mb(a.usedSize)}/${mb(a.totalSize)} bufory ${mb(a.backingStorageSize)}  po: js ${mb(z.usedSize)}/${mb(z.totalSize)} bufory ${mb(z.backingStorageSize)} wasm ${w}`); }).catch((e) => console.log(e.message)); });
await p.goto((process.env.URL0 ?? 'http://localhost/gry/relicseeker/') + '?shot&q=' + (process.argv[2] ?? 'mini'));
await p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 130000 }); await busy;
console.log(await p.evaluate(() => Object.entries(__big).sort((a, b) => b[1][1] - a[1][1]).slice(0, 14).map(([k, v]) => `${v[1].toFixed(0)} MB ${v[0]}× ${k}`).join('\n'))); await b.close();
