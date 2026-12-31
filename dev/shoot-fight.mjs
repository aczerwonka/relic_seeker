// Sceny walki w grze: node dev/shoot-fight.mjs nazwa:den,x,y,z,stan,ułamek[,opcje] ...  stan = umysł zwierzęcia (leap, circle, rear, swipe, charge, drop, dead), opcje: t=pochodnia a=celuje s=z boku z=zbliżenie
import { chromium } from '@playwright/test';
const PORT = process.env.PORT ?? 5203, W = +(process.env.W ?? 1280);
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: W, height: Math.round(W * 0.5625) } }), errs = new Set();
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text())) errs.add(m.text().slice(0, 700)); });
p.on('pageerror', (e) => errs.add(e.stack.slice(0, 700)));
await p.goto(`http://127.0.0.1:${PORT}/?shot&q=${process.env.Q ?? 'balanced'}`);
await p.waitForFunction(() => window.__GAME_DEBUG__, null, { timeout: 180000 });
await p.evaluate(() => { __GAME_DEBUG__.freeze(true); document.querySelector('.load')?.remove(); __GAME_DEBUG__.session.newGame(); });
for (const s of process.argv.slice(2)) {
  const [name, at] = s.split(':');
  const info = await p.evaluate(async (at) => {
    const G = __GAME_DEBUG__, S = G.session, [key, x, y, z, mind, k, o = ''] = at.split(',');
    S.hp = 100; if (G.state !== 'PLAYING') S.newGame();
    const den = S.world.dens.find((d) => d.o.key === key); for (const e of den.beasts) if (e.mind === 'dead') { e.gone = false; e.mind = 'rest'; }
    G.teleport(+x, +y, +z, 0, 0.12); for (let i = 0; i < 20 && (i < 1 || G.state === 'CUTSCENE'); i++) G.advance(1);
    G.render(); await G.settled?.(); // mini wczytuje etap dopiero, gdy ma go pokazać
    S.combat.torch = o.includes('t'); let hit = null, n = 0;
    const near = () => den.beasts.filter((e) => !e.gone).sort((a, c) => a.pos.subtract(S.player.feet).length() - c.pos.subtract(S.player.feet).length())[0];
    for (; n < 900 && !hit; n++) {
      S.hp = 100; const e = den.beasts.find((q) => q.mind === mind) ?? near(), d = e.pos.subtract(S.player.feet);
      const want = Math.atan2(d.x, d.z) + (o.includes('s') ? 0.7 : 0.12); S.cam.yaw = want;
      if (mind === 'dead' && den.awake && n > 60) { const q = near(); while (q.alive) q.hit(); }
      G.advance(1 / 30, { aim: o.includes('a') });
      hit = den.beasts.find((q) => q.mind === mind && (mind === 'dead' ? q.deadFor : q.t) >= +k) ?? null;
    }
    G.render(); await new Promise((r) => requestAnimationFrame(r)); G.render();
    if (o.includes('z')) { // zbliżenie na zwierzę
      const e = hit ?? near(), r = e.model.root, c = r.getScene().activeCamera, q = c.position.clone(), fov = c.fov, rot = c.rotationQuaternion?.clone(), eu = c.rotation.clone(), d = S.player.feet.subtract(e.pos).normalize(), big = { bear: 1.7, mummy: 1.7, sentinel: 2.6, scorpion: 1.2 }[den.o.kind] ?? 1;
      const t = e.pos.clone(); t.y += 0.5 * big; c.position.set(t.x + d.x * 2.1 * big + d.z * 1.7 * big, t.y + 0.45 * big, t.z + d.z * 2.1 * big - d.x * 1.7 * big); c.setTarget(t); c.fov = 0.6; G.render(); G.render(); globalThis.__back = () => { c.position.copyFrom(q); c.fov = fov; c.rotation.copyFrom(eu); if (rot) c.rotationQuaternion = rot; };
    }
    return `${hit ? 'ok' : 'NIE ZŁAPANO'} po ${n}, yaw ${S.cam.yaw.toFixed(2)} gracz ${S.player.feet.x.toFixed(1)},${S.player.feet.z.toFixed(1)} zwierz ${den.beasts.map((e) => e.pos.x.toFixed(1) + ',' + e.pos.z.toFixed(1))}, ${den.beasts.map((e) => e.mind)} ${G.drawCalls} rys. ${(G.triangles / 1000).toFixed(0)}k`;
  }, at);
  await p.screenshot({ path: `dev/shots/g-${name}.png` }); console.log(name, info); await p.evaluate(() => { globalThis.__back?.(); globalThis.__back = null; });
}
if (errs.size) console.log('BŁĘDY:\n' + [...errs].slice(0, 8).join('\n---\n'));
await b.close();
