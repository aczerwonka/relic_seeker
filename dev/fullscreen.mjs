// Przełącznik pełnego ekranu: telefon z API i udawany iPhone bez API: node dev/fullscreen.mjs [adres]
import { chromium } from '@playwright/test';
const url = process.argv[2] ?? 'http://127.0.0.1:4173/'; let bad = 0;
const ok = (n, v) => { if (!v) bad++; console.log(v ? 'ok ' : 'ŹLE', n); };
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
for (const mode of ['api', 'iphone', 'ikona']) {
  const c = await b.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true }), p = await c.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  if (mode !== 'api') await p.addInitScript((icon) => {
    for (const k of ['fullscreenEnabled', 'webkitFullscreenEnabled']) Object.defineProperty(Document.prototype, k, { get: () => undefined });
    delete Element.prototype.requestFullscreen; delete Element.prototype.webkitRequestFullscreen;
    if (icon) Object.defineProperty(navigator, 'standalone', { value: true });
  }, mode === 'ikona');
  await p.goto(url); await p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 90000 });
  const sw = p.getByRole('button', { name: /^Pełny ekran/ }), full = (v) => p.waitForFunction((x) => !!document.fullscreenElement === x, v, { timeout: 5000 }).then(() => true, () => false);
  const play = async () => { await p.getByRole('button', { name: 'PLAY' }).tap(); return p.waitForFunction(() => window.__GAME_DEBUG__.state === 'PLAYING', null, { timeout: 15000 }).then(() => true, () => false); };
  await p.screenshot({ path: `dev/shots/full-${mode}-menu.png` });
  if (mode === 'api') {
    await sw.tap(); ok('włącza', await full(true)); await p.waitForTimeout(300); ok('napis', /włączony/.test(await sw.textContent()));
    await sw.tap(); ok('wyłącza', await full(false)); ok('gra rusza', await play()); await p.waitForTimeout(500); ok('PLAY szanuje wyłączenie', await full(false));
    await p.waitForTimeout(800); await p.locator('.pad .menu').tap(); await p.locator('.pause').waitFor(); await sw.tap(); ok('włącza z pauzy', await full(true)); await p.waitForTimeout(500);
  } else if (mode === 'iphone') {
    await sw.tap(); ok('instrukcja', await p.locator('.help').isVisible()); await p.screenshot({ path: 'dev/shots/full-iphone-help.png' });
    await p.getByRole('button', { name: 'Rozumiem' }).tap(); ok('zamyka się', !(await p.locator('.help').count())); ok('gra rusza', await play());
  } else ok('z ikony bez przełącznika', !(await sw.count()));
  await p.screenshot({ path: `dev/shots/full-${mode}-koniec.png` });
  ok(`${mode}: bez błędów`, !errs.length); if (errs.length) console.log(errs); await c.close();
}
await b.close(); process.exit(bad ? 1 : 0);
