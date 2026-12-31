// arkusz z wielu zrzutów: node dev/sheet.mjs nazwa1 nazwa2 ... -> dev/shots/sheet.png
import { chromium } from '@playwright/test'; import fs from 'node:fs';
export async function sheet(names, cols = 2, w = 800) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: cols * w, height: 400 } });
  await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},1fr)">${names.map((n) => `<img style="width:100%;display:block" src="data:image/png;base64,${fs.readFileSync(`dev/shots/${n}.png`).toString('base64')}">`).join('')}`);
  await p.screenshot({ path: 'dev/shots/sheet.png', fullPage: true }); await b.close();
}
if (process.argv[1].endsWith('sheet.mjs')) await sheet(process.argv.slice(2));
