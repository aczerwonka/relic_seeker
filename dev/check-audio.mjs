// Renders every sound through the real engine graph (OfflineAudioContext) and checks it. Needs: npx vite --port 5205 --strictPort
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--autoplay-policy=user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 1220, height: 800 } });
const only = process.argv[2]; // sfx | loop | zone | live
const errors = [], fails = [];
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
p.on('pageerror', (e) => errors.push(String(e)));
const ok = (c, m) => { if (!c) fails.push(m); };
try {
  await p.goto('http://127.0.0.1:5205/dev/audio.html');
  await p.waitForFunction(() => window.ready);
  const range = { sfx: [-37, -8], loop: [-34, -14], zone: [-46, -14] };
  const longest = { victory: 14.5, gateOpen: 6 };
  for (const [kind, fn] of [['sfx', 'sfxStats'], ['loop', 'loopStats'], ['zone', 'musicStats']]) {
    if (only && only !== kind) continue;
    const t = Date.now(), rows = await p.evaluate((f) => window[f](), fn);
    console.log(`\n${kind} (${Date.now() - t} ms)`);
    console.table(rows);
    for (const r of rows) {
      ok(!r.nan, r.name + ' NaN');
      ok(r.peak < 1 && r.peak > 0.005, `${r.name} peak ${r.peak}`);
      ok(r.loud > range[kind][0] && r.loud < range[kind][1], `${r.name} loudness ${r.loud}`);
      ok(r.clicks === 0, `${r.name} ${r.clicks} discontinuities`);
      if (kind === 'sfx') ok(r.dur > 0.05 && r.dur < (longest[r.name] ?? 5.5), `${r.name} duration ${r.dur}`);
    }
    if (kind === 'sfx') {
      const names = rows.map((r) => r.name.replace(/^step (\w+) /, '$1'));
      await p.evaluate(([n]) => window.draw(n.filter((x) => x !== 'victory'), 3), [names]);
    } else await p.evaluate(([n, s]) => window.draw(n, s), [rows.map((r) => r.name).concat(kind === 'zone' ? ['victory'] : []), kind === 'zone' ? 60 : 12]);
    await p.locator('canvas').screenshot({ path: `dev/shots/audio-${kind}.png` });
  }
  if (!only || only === 'space') {
  const s = await p.evaluate(() => window.specials());
  console.table(Object.values(s));
  ok(s.right.lr < -3, 'source at +X must be on the right when facing +Z');
  ok(s.rightFacingBack.lr > 3, 'and on the left when facing -Z');
  ok(s.far.loud < s.right.loud - 10, 'distance attenuation');
  ok(s.chaos.peak < 1 && !s.chaos.nan, 'limiter');
  const rt = await p.evaluate(() => window.rt60());
  console.log('decay to -60 dB', rt);
  ok(rt.zone2 > 2.5 && rt.zone2 < 5 && rt.zone3 > 1.6 && rt.zone3 < rt.zone2 && rt.zone1 < 1.8 && rt.zone4 < 1.6, 'reverb lengths');
  const times = await p.evaluate(() => window.bakeTimes());
  console.log('bake total', times.reduce((a, x) => a + x.ms, 0), 'ms; slowest', times.sort((a, x) => x.ms - a.ms).slice(0, 8).map((x) => `${x.key} ${x.ms}`).join(', '));

  }
  if (!only || only === 'live') {
  // live context: gesture, pause, zone change, leak check
  await p.reload();
  await p.waitForFunction(() => window.ready);
  await p.evaluate(() => { live.setZone(1); const u = live.unlock.bind(live); live.unlock = () => { const t = performance.now(); u(); window.unlockMs ??= performance.now() - t; }; live.loop('waterfall', { x: 3, y: 0, z: 3 }); });
  const click = Date.now();
  await p.getByRole('button', { name: 'uiSelect' }).click();
  await p.waitForFunction(() => live.stats.state === 'running');
  console.log('unlock to running', Date.now() - click, 'ms, unlock() blocked for', await p.evaluate(() => Math.round(window.unlockMs)), 'ms');
  await p.waitForFunction(() => live.stats.notes > 0 && live.stats.loops === 1, null, { timeout: 15000 });
  console.log('first music', Date.now() - click, 'ms');
  await p.evaluate(() => live.prepare());
  console.log('all baked', Date.now() - click, 'ms');
  const run = await p.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {};
    out.playing = live.stats;
    for (let i = 0; i < 30; i++) { live.play('shot'); live.step('stone', 5); live.play('land'); await wait(50); }
    out.busy = live.stats;
    for (const z of [2, 3, 4]) { live.setZone(z); await wait(300); }
    await wait(1500);
    out.after = live.stats;
    live.suspend(true); await wait(500); out.paused = live.stats;
    live.play('uiMove'); await wait(300); out.blip = live.stats;
    await wait(1800); out.pausedAgain = live.stats;
    live.suspend(false); await wait(400); out.resumed = live.stats;
    return out;
  });
  console.log(run);
  ok(run.playing.loops === 1 && run.playing.notes > 0, 'loop and music after unlock');
  ok(run.after.voices === 0, 'voices released');
  ok(run.paused.state === 'suspended' && run.blip.state === 'running' && run.pausedAgain.state === 'suspended' && run.resumed.state === 'running', 'pause cycle');
  }
} finally { await b.close(); }
ok(!errors.length, 'console: ' + errors.join(' | '));
console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'ALL OK');
process.exit(fails.length ? 1 : 0);
