// Pamięć procesów przeglądarki w czasie startu: node dev/ram.mjs [jakość]   (karta + strona + workery, MB)
import { chromium } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
const q = process.argv[2] ?? 'mini', b = await chromium.launchServer({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] }), root = b.process().pid;
const c = await chromium.connect(b.wsEndpoint()), p = await c.newPage({ viewport: { width: 1280, height: 720 } }), marks = [], t0 = Date.now(); let stage = 'start';
p.on('request', (r) => { const m = r.url().match(/relic-(etap-[a-z]+\d?|gotowe)/); if (m) { stage = m[1]; marks.push(`${m[1]} ${((Date.now() - t0) / 1000).toFixed(0)}s`); } });
const mem = () => {
  const kids = {}, info = {};
  for (const d of readdirSync('/proc')) if (/^\d+$/.test(d)) try { const s = readFileSync(`/proc/${d}/stat`, 'utf8'), pp = +s.slice(s.lastIndexOf(')') + 2).split(' ')[1]; (kids[pp] ??= []).push(+d); info[d] = 1; } catch { /* gone */ }
  const out = { strona: 0, karta: 0 }, walk = (id) => { for (const k of kids[id] ?? []) { try { const cmd = readFileSync(`/proc/${k}/cmdline`, 'utf8'), a = +(readFileSync(`/proc/${k}/smaps_rollup`, 'utf8').match(/^Pss:\s+(\d+)/m)?.[1] ?? 0) / 1024; if (/type=renderer/.test(cmd)) out.strona = Math.max(out.strona, a); else if (/type=gpu-process/.test(cmd)) out.karta += a; } catch { /* gone */ } walk(k); } };
  walk(root); return out;
};
const peak = {}; const tick = setInterval(() => { const m = mem(), o = (peak[stage] ??= [0, 0]); o[0] = Math.max(o[0], m.strona); o[1] = Math.max(o[1], m.karta); }, 400);
await p.goto((process.env.URL0 ?? 'http://localhost/gry/relicseeker/') + '?shot&q=' + q);
await p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 100000 }); await p.waitForTimeout(6000); clearInterval(tick);
console.log(marks.join(', ')); for (const [k, v] of Object.entries(peak)) console.log(`po „${k}”: strona ${v[0].toFixed(0)} MB, karta ${v[1].toFixed(0)} MB`);
const e = mem(); console.log(`na końcu: strona ${e.strona.toFixed(0)}, karta ${e.karta.toFixed(0)}`); await c.close(); await b.close();
