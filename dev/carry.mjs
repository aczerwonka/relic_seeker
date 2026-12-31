// Niesienie kół z maszynowni: PORT=.. node dev/carry.mjs -> dev/shots/carry-*.png (duże w rękach, małe na plecach, odłożone na X)
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 800, height: 600 } }), errs = new Set();
p.on('pageerror', (e) => errs.add(e.stack.slice(0, 700)));
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5200}/?shot&q=balanced`);
await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 90000 });
await p.evaluate(() => { const G = __GAME_DEBUG__; G.freeze(true); G.session.newGame(); document.querySelector('.load')?.remove(); });
const only = process.argv.slice(2);
for (const [name, wheel, input, side, t] of [
  ['idle-side', 3, {}, 1.4, 1], ['idle-front', 3, {}, 2.6, 1], ['idle-back', 3, {}, 0, 1], ['walk-a', 3, { moveY: 1 }, 1.4, 0.9], ['walk-b', 3, { moveY: 1 }, 1.4, 1.2], ['walk2', 2, { moveY: 1 }, 2.2, 1.05],
  ['back0', 0, {}, 0.5, 1], ['back1', 1, { moveY: 1 }, 0, 0.8], ['back1-side', 1, {}, 1.4, 1], ['drop', 3, { drop: true }, 0.9, 1.6], ['drop-mid', 3, { drop: true }, 1.4, 0.6]]) {
  if (only.length && !only.includes(name)) continue;
  const info = await p.evaluate(async ([wheel, input, side, t]) => {
    const G = __GAME_DEBUG__, s = G.session, e = s.world.parts.get('engine');
    G.teleport(36.5, -2.9, input.moveY ? 192 : 190, Math.PI / 2, 0.12);
    for (let i = 0; i < 20 && (i < 1 || G.state === 'CUTSCENE'); i++) G.advance(1);
    e.part.load([-1, -1, -1]); e.apply(); e.part.pick(wheel); e.apply();
    G.advance(0.8);
    if (input.drop) { G.advance(0.02, { drop: true }); G.advance(t); } else G.advance(t, input);
    s.cam.yaw += side; for (let i = 0; i < 3; i++) G.advance(0.02, input.drop ? {} : { moveX: -(input.moveY ?? 0) * Math.sin(side), moveY: (input.moveY ?? 0) * Math.cos(side) });
    G.render(); await new Promise((r) => requestAnimationFrame(r)); G.render();
    return `${G.position.map((v) => v.toFixed(2))} niesie ${e.part.carried} leży ${JSON.stringify(e.part.rest)} v ${s.player.pose.speed.toFixed(2)} | ${document.querySelector('.prompt')?.textContent}`;
  }, [wheel, input, side, t]);
  await p.screenshot({ path: `dev/shots/carry-${name}.png` });
  console.log(name, info);
}
if (errs.size) console.log([...errs].join('\n'));
await b.close();
