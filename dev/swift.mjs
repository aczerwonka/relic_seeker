// Start gry na SwiftShaderze: gdzie idzie czas
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +(process.env.W ?? 960), height: Math.round((process.env.W ?? 960) * 0.5625) } }), t0 = Date.now(), t = () => ((Date.now() - t0) / 1000).toFixed(1);
p.on('console', (m) => console.log(t(), m.type(), m.text().slice(0, 200))); p.on('pageerror', (e) => console.log(t(), e.message));
await p.addInitScript(() => { let last = ''; new MutationObserver(() => { const l = document.querySelector('.load'); const s = l ? l.innerHTML.replace(/\s+/g, ' ').slice(0, 200) : 'brak'; if (s !== last) { last = s; console.log('L', s); } }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true }); });
await p.goto('http://127.0.0.1:4173/?shot&q=balanced', { waitUntil: 'commit' });
await new Promise((r) => setTimeout(r, +(process.env.T ?? 75) * 1000)); process.exit(0);
