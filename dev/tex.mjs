// Podgląd malowanych tekstur: node dev/tex.mjs leaf [raw] | ashlar,moss
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium' }), p = await b.newPage({ viewport: { width: 1600, height: 1024 } });
p.on('pageerror', (e) => console.log(e.stack)); const m = process.argv[2], k = m.split(',').length;
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5203}/dev/tex.html?m=${m}&s=${k > 1 ? 800 : 1024}${process.argv[3] ? '&raw' : ''}`); await p.waitForFunction(() => window.done, null, { timeout: 60000 });
console.log(await p.evaluate(() => window.done)); await (await p.$('canvas')).screenshot({ path: 'dev/shots/tex.png' }); await b.close();
