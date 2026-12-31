// Udaje Xboksa: druga dźwignia, otwarta brama, tunel tam i z powrotem; pamięć strony i karty na każdym kroku. URL0=adres SHOTS=przedrostek node dev/tunnel.mjs [gora|dol]
// dol = tunele 2-3 i 3-4 zamiast bramy
import { chromium } from '@playwright/test';
const part = process.argv[2] ?? 'gora', shots = process.env.SHOTS, log = [], errs = [], t0 = Date.now(); let n = 0;
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
p.on('pageerror', (e) => errs.push(e.stack.slice(0, 300))); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/404/.test(m.text()) && errs.push(m.text().slice(0, 200)));
await p.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype, M = (window.__m = { buf: 0, peak: 0, js: 0 }), size = new WeakMap(), data = P.bufferData, del = P.deleteBuffer, par = P.getParameter;
  P.getParameter = function (x) { return x === 37446 ? 'ANGLE (Microsoft, SraKmd_arden (0x0000D000) Direct3D11 vs_5_0 ps_5_0, D3D11)' : par.call(this, x); };
  P.bufferData = function (...a) { const n = typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0, x = par.call(this, a[0] === 34963 ? 34965 : a[0] === 35345 ? 35368 : 34964); if (x) { M.buf += n - (size.get(x) ?? 0); size.set(x, n); M.peak = Math.max(M.peak, M.buf); } return data.apply(this, a); };
  P.deleteBuffer = function (b) { if (b) { M.buf -= size.get(b) ?? 0; size.delete(b); } return del.call(this, b); };
  setInterval(() => { M.js = Math.max(M.js, performance.memory.usedJSHeapSize); }, 50);
});
await p.goto(process.env.URL0 ?? 'http://localhost/gry/relicseeker/');
await p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 100000 });
const note = async (what) => {
  await p.evaluate(() => new Promise((r) => setTimeout(r, 300))); await p.evaluate(() => __GAME_DEBUG__.settled());
  log.push(`${((Date.now() - t0) / 1000).toFixed(0).padStart(3)} s  ${what.padEnd(34)} ` + await p.evaluate(() => { const top = Math.max(__m.js, performance.memory.usedJSHeapSize); window.gc?.(); const G = __GAME_DEBUG__, s = G.session, mb = (x) => Math.round(x / 1048576), r = `w pamięci ${[1, 2, 3, 4].filter((k) => s.built(k)).join('+')}, strefa ${G.zone}, js ${mb(performance.memory.usedJSHeapSize)} MB (szczyt ${mb(top)}), karta ${mb(__m.buf)} MB (szczyt ${mb(__m.peak)}), siatek ${s.ctx.scene.meshes.length}, z ${G.position[2].toFixed(1)} y ${G.position[1].toFixed(1)} ${G.mode} ${G.quality()}`; __m.peak = __m.buf; __m.js = 0; return r; }));
  if (shots) await p.screenshot({ path: `${shots}-${part}-${++n}.png` });
};
const put = (x, y, z, yaw = 0) => p.evaluate(async ([x, y, z, yaw]) => { const G = __GAME_DEBUG__; G.session.teleport({ x, y, z, clone() { return this; } }, yaw); await new Promise((r) => setTimeout(r, 60)); await G.settled(); }, [x, y, z, yaw]);
/** prawdziwy klawisz, aż minie z albo zacznie się ładowanie i skończy */
const walk = async (z, yaw) => { await p.evaluate((y) => { __GAME_DEBUG__.session.cam.yaw = y; }, yaw); await p.keyboard.down('KeyW'); await p.waitForFunction(([z, north]) => { const at = __GAME_DEBUG__.position[2]; return north ? at > z : at < z; }, [z, !yaw], { timeout: 45000 }).catch(() => log.push(`NIE DOSZŁA do ${z}`)); await p.keyboard.up('KeyW'); };
await p.evaluate(() => { const s = __GAME_DEBUG__.session; s.newGame(); });
await note('dziedziniec');
if (part === 'gora') {
  await p.evaluate(() => { const w = __GAME_DEBUG__.session.world, q = w.parts.get('levers'); q.part.load([true, false, true]); q.apply(); });
  await put(20.5, 10.05, 24); await note('wschodnia wieża');
  await p.evaluate(() => __GAME_DEBUG__.session.world.interactables.filter((i) => i.label === 'Użyj dźwigni')[1].act());
  await p.waitForTimeout(3500); await note('brama się otwiera');
  await p.waitForFunction(() => __GAME_DEBUG__.state === 'PLAYING', null, { timeout: 30000 }); await note('po otwarciu bramy');
  await put(0, 1.05, 31); await note('przed bramą');
  await walk(42, 0); await note('w tunelu, przed granicą');
  await walk(45.5, 0); await note('w tunelu, za granicą');
  await p.evaluate((y) => { __GAME_DEBUG__.session.cam.yaw = y; }, Math.PI); await note('spojrzenie wstecz');
  await walk(39.5, Math.PI); await note('powrót na dziedziniec');
  await walk(45.5, 0); await note('znowu do grot');
} else {
  for (const [name, solve, a, on, z, back] of [['grota', 'winch', 146, 155, 158.5, 151], ['sala', 'mirrors', 213, 220.5, 228, 219.5]]) {
    await put(0, 0.05, a); await p.evaluate((k) => { const q = __GAME_DEBUG__.session.world.parts.get(k), d = q.part.save(); if (k === 'winch') q.part.load([true]); else q.part.load({ ...d, on: true, steps: [7, 5, 3], solved: true }); q.apply(); const G = __GAME_DEBUG__; G.session.saveNow(); }, solve).catch((e) => log.push(String(e).slice(0, 200)));
    await note(name + ' przed tunelem'); await walk(on, 0); await note(name + ' w tunelu'); await walk(z, 0); await note(name + ' za granicą');
    await p.evaluate((y) => { __GAME_DEBUG__.session.cam.yaw = y; }, Math.PI); await note(name + ' wstecz'); await walk(back, Math.PI); await note(name + ' powrót');
  }
}
console.log(log.join('\n')); console.log('błędy:', errs.length ? [...new Set(errs)].slice(0, 6) : 'brak'); await b.close();
