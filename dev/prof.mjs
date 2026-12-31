// Gdzie idzie czas startu: node dev/prof.mjs [swift|gpu] sekundy
import { chromium } from '@playwright/test';
const sw = process.argv[2] === 'swift', S = +(process.argv[3] ?? 45);
const b = await chromium.launch({ channel: 'chromium', args: sw ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } }), c = await p.context().newCDPSession(p), t0 = Date.now();
await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 2000 }); await c.send('Profiler.start');
p.goto((process.env.URL0 ?? 'http://127.0.0.1:4173/') + '?shot&q=balanced').catch(() => 0);
p.on('crash', () => console.log('KRASZ KARTY', Date.now() - t0)); b.on('disconnected', () => console.log('PRZEGLĄDARKA PADŁA', Date.now() - t0));
let up = 0; p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 0 }).then(() => { up = Date.now() - t0; }).catch(() => 0);
await new Promise((r) => setTimeout(r, S * 1000));
const { profile } = await c.send('Profiler.stop'), self = new Map(), total = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n])), par = new Map();
for (const n of profile.nodes) for (const k of n.children ?? []) par.set(k, n.id);
const nm = (n) => `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`;
profile.samples.forEach((id, i) => { const d = profile.timeDeltas[i] / 1000, seen = new Set(); let n = byId.get(id); self.set(nm(n), (self.get(nm(n)) ?? 0) + d); for (let q = id; q; q = par.get(q)) { const s = nm(byId.get(q)); if (!seen.has(s)) { seen.add(s); total.set(s, (total.get(s) ?? 0) + d); } } });
const top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([a, b]) => `${b.toFixed(0)} ms ${a}`).join('\n');
console.log('gotowe po', up, '\nSELF\n' + top(self, 16) + '\nTOTAL\n' + top(total, 34)); process.exit(0);
