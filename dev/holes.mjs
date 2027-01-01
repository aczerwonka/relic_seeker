// Dziury w świecie: PORT=52xx node dev/holes.mjs <strefa> [odstęp m=5] [ile zdjęć=8]
// Potrzebuje dev/holes.ts i dev/reach.ts (kopiuj wszystkie trzy). Pierwszy bieg po starcie vite może paść na przeładowaniu strony: powtórz.
// Obchodzi wszystko, dokąd da się dojść, i wypisuje miejsca, gdzie widać tyły ścian, pustkę pod horyzontem albo niewidzialne ściany.
// `from` to x,y,z,yaw,pitch gracza: wklej do dev/shoot.mjs, żeby zobaczyć prawdziwy obraz. Obrazy: dev/shots/holes-<strefa>-*.png (purpura = tył, turkus = pustka).
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const PORT = process.env.PORT ?? 5200, zone = +(process.argv[2] ?? 1), gap = +(process.argv[3] ?? 5), pics = +(process.argv[4] ?? 8);
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 480, height: 270 } });
p.on('pageerror', (e) => console.log(e.stack.slice(0, 600)));
p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 600)); });
await p.goto(`http://127.0.0.1:${PORT}/?shot&q=safe&zones=${zone}`);
await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 100000 });
const save = (name, url) => fs.writeFileSync(`dev/shots/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
const extra = (process.env.SEEDS ?? '').split(';').filter(Boolean).map((s) => s.split(',').map(Number)); // more starting places: "x,y,z;x,y,z"
console.log(await p.evaluate(async ([zone, extra, open]) => {
  const G = __GAME_DEBUG__, { Holes } = await import('/dev/holes.ts');
  G.freeze(true); if (zone === 1) G.session.newGame(); else G.session.startAt(zone);
  for (let i = 0; i < 12; i++) G.advance(1, { confirm: i % 2 === 1 }); // arrival cutscene
  if (open) for (const { part, apply } of G.session.world.parts.values()) { if (Array.isArray(part.pulled)) { part.pulled.fill(true); apply(); } }
  G.advance(0.2);
  window.H = new Holes(G.session, zone);
  const t = performance.now(), n = H.flood(extra);
  return `${H.meshes} siatek, zasięg: ${n} pól, ${((performance.now() - t) / 1000).toFixed(1)} s`;
}, [zone, extra, !process.env.CLOSED]));
save(`holes-${zone}-map`, await p.evaluate(() => H.map()));
const all = new Map(), t0 = Date.now(), budget = +(process.env.SEC ?? 60) * 1000; let views = 0;
for (let i = 0; ; i += 12) {
  const r = await p.evaluate(([gap, i]) => H.look(gap, i, i + 12), [gap, i]);
  views += r.views;
  for (const s of r.spots) { const k = s.kind + s.at.map((v) => Math.round(v / 4)), o = all.get(k); if (!o) all.set(k, s); else { if (s.share > o.share) Object.assign(o, { at: s.at, from: s.from, cam: s.cam, share: s.share }); o.score += s.score; o.views += s.views; } }
  if (i + 12 >= r.points || Date.now() - t0 > budget) { console.log(`${Math.min(i + 12, r.points)} z ${r.points} miejsc, ${views} widoków, ${((Date.now() - t0) / 1000).toFixed(0)} s`); break; }
}
const list = [...all.values()].sort((a, b) => b.score - a.score);
for (const kind of ['tył', 'pustka', 'niewidzialna ściana']) {
  const l = list.filter((s) => s.kind === kind);
  console.log(`\n${kind}: ${l.length} skupisk, suma ${l.reduce((a, s) => a + s.score, 0).toFixed(0)}`);
  for (const s of l.slice(0, 30)) console.log(`  ${s.at.join(', ').padEnd(22)} suma ${s.score.toFixed(0).padStart(5)}  widoków ${String(s.views).padStart(3)}  max ${s.share.toFixed(1).padStart(5)}%  from ${s.from.join(',')}`);
}
const shown = list.filter((s) => s.kind !== 'niewidzialna ściana').slice(0, pics);
for (let i = 0; i < shown.length; i++) save(`holes-${zone}-${i}`, await p.evaluate((c) => H.picture(c), shown[i].from));
await b.close();
