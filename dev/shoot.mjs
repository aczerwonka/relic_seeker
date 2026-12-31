// Zrzuty gry na prawdziwym GPU: node dev/shoot.mjs nazwa:x,y,z,yaw,pitch[,opcje] ...   opcje: v=łapie lianę, t=pochodnia a=celowanie g=biegnie
import { chromium } from '@playwright/test';
const PORT = process.env.PORT ?? 5200, W = +(process.env.W ?? 960), shots = process.argv.slice(2);
// CDP=9333 : gra zostaje w jednej karcie między wywołaniami (start raz, potem sekundy). Przeglądarkę trzyma: CDP=9333 node dev/shoot.mjs --keep
const CDP = process.env.CDP, keep = shots[0] === '--keep';
const b = CDP && !keep ? await chromium.connectOverCDP(`http://127.0.0.1:${CDP}`) : await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', ...(keep ? [`--remote-debugging-port=${CDP}`] : [])] });
if (keep) { console.log('przeglądarka czeka na porcie', CDP); await new Promise(() => {}); }
const old = CDP ? b.contexts()[0]?.pages().find((x) => x.url().includes(`:${PORT}/?shot`)) : null;
const p = old ?? await (CDP ? b.contexts()[0] ?? await b.newContext() : b).newPage(), errs = new Set();
await p.setViewportSize({ width: W, height: Math.round(W * 0.5625) });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text())) errs.add(m.text().slice(0, 700)); });
p.on('pageerror', (e) => errs.add(e.stack.slice(0, 700)));
const t0 = Date.now();
if (!old || process.env.RELOAD) await p.goto(`http://127.0.0.1:${PORT}/?shot&q=${process.env.Q ?? 'balanced'}${process.env.ZONES ? `&zones=${process.env.ZONES}` : ''}`); // ZONES=67 buduje tylko te etapy: start trwa kilka sekund
try { await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: +(process.env.WAIT ?? 90000) }); } catch { console.log('NIE WSTAŁO', [...errs].join('\n')); await p.screenshot({ path: 'dev/shots/g-fail.png' }); process.exit(1); }
console.log('start', Date.now() - t0, 'ms');
await p.evaluate((set) => { const G = __GAME_DEBUG__; G.freeze(true); if (!set) return; G.session.newGame(); G.session.save.puzzles = { ...G.session.world.savePuzzles(), ...set }; G.session.world.load(G.session.save); }, process.env.SET ? JSON.parse(process.env.SET) : null); // SET='{"levers":[true,true,true]}' = stan zagadek
if (process.env.EVAL) console.log(await p.evaluate(process.env.EVAL)); // dowolny kod na scenie przed zrzutami, np. próba innych ustawień cieni
for (const s of shots) {
  const [name, at] = s.split(':');
  const info = await p.evaluate(async ([name, at]) => {
    const G = __GAME_DEBUG__;
    document.querySelector('.load')?.remove();
    if (name !== 'title') {
      const a = at.split(','), n = a.slice(0, 5).map(Number), o = a[5] ?? '';
      if (G.state === 'MENU') G.session.newGame();
      G.teleport(n[0], n[1], n[2], n[3] || 0, n[4] ?? 0.2);
      for (let i = 0; i < 20 && (i < 1 || G.state === 'CUTSCENE'); i++) G.advance(1);
      G.session.combat.torch = o.includes('t');
      await G.settled?.(); G.advance(o.includes('l') ? 4 : 1.2, { moveY: o.includes('g') ? 1 : 0, aim: o.includes('a'), lookX: 0, lookY: 0 });
      if (o.includes('v')) { G.advance(0.03, { moveY: 1, jump: true, jumpHeld: true }); G.advance(+(o.match(/[\d.]+/)?.[0] ?? 1), { moveY: 1, jumpHeld: true }); }
    } else G.advance(1);
    G.render(); await new Promise((r) => requestAnimationFrame(r)); G.advance(0.05);
    const t = performance.now(); G.render();
    const px = new Uint8Array(4), gl = document.getElementById('view').getContext('webgl2'); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return `${(performance.now() - t).toFixed(0)} ms, ${G.drawCalls} rys., ${(G.triangles / 1000).toFixed(0)}k, ${G.position.map((v) => v.toFixed(1))} ${G.mode} ${G.state}`;
  }, [name, at ?? '']);
  await p.screenshot({ path: `dev/shots/g-${name}.png` });
  console.log(name, info);
}
if (errs.size) console.log('BŁĘDY:\n' + [...errs].slice(0, 8).join('\n---\n'));
if (CDP) process.exit(0);
await b.close();
