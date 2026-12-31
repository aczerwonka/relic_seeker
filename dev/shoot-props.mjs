// usage: node dev/shoot-props.mjs vignette[:cam,cam] ... [--ultra] [--wire] [--merge]; needs: npx vite --config dev/props.vite.mjs --port 5204 --strictPort --host 127.0.0.1
import { chromium } from '@playwright/test';
const av = process.argv.slice(2), flag = f => av.includes('--' + f), list = av.filter(a => !a.startsWith('--'));
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const page = await b.newPage({ viewport: { width: 960, height: 540 } }), bad = [];
page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver Message/.test(m.text())) bad.push(m.text().slice(0, 500)); });
page.on('pageerror', e => bad.push('PAGEERROR ' + e.stack));
await page.goto(`http://127.0.0.1:5204/dev/props.html?q=${flag('ultra') ? 'ultra' : 'balanced'}`);
try {
  await page.waitForFunction(() => window.props?.ready, null, { timeout: 60000 });
  for (const it of list.length ? list : await page.evaluate(() => props.names)) {
    const [n, cs] = it.split(':');
    await page.evaluate(([n, m]) => props.build(n, m), [n, flag('merge')]);
    for (const c of cs ? cs.split(',') : await page.evaluate(n => props.cams(n), n)) {
      await page.evaluate(([n, c, w]) => props.shot(n, c, w), [n, c, flag('wire')]);
      await page.screenshot({ path: `dev/shots/props-${n}-${c}.png` });
    }
    console.log(n, await page.evaluate(() => `${props.tris} tris, built in ${props.buildMs.toFixed(0)} ms`));
  }
} catch (e) { console.log('FAIL', String(e).slice(0, 500)); }
console.log(bad.length ? `PROBLEMS ${bad.length}\n${[...new Set(bad)].slice(0, 8).join('\n---\n')}` : 'console clean');
await b.close();
