import { expect, test, type Page } from '@playwright/test';

type Debug = {
  state: string; position: number[]; camera: number[]; cameraYaw: number; torch: boolean; shots: number; aiming: boolean; zone: number; mode: string;
  teleport(x: number, y: number, z: number, yaw?: number, pitch?: number): void; freeze(on: boolean): void; advance(s: number, keys?: object): void; render(): void;
  session: { world: { targets: { hit(): void }[] } };
};
declare global { interface Window { __GAME_DEBUG__: Debug } }

function watch(page: Page): string[] {
  const errs: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e.stack)));
  page.on('response', (r) => { if (r.status() >= 400) errs.push(`${r.status()} ${r.url()}`); });
  page.on('request', (r) => { if (!/^(data|blob):/.test(r.url()) && new URL(r.url()).host !== new URL(page.url() === 'about:blank' ? r.url() : page.url()).host) errs.push(`na zewnątrz: ${r.url()}`); });
  return errs;
}
async function boot(page: Page): Promise<void> {
  await page.goto('./?shot&q=balanced');
  await page.waitForFunction(() => !!window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 300_000 });
}
const get = <T>(page: Page, f: (d: Debug) => T) => page.evaluate(`(${f.toString()})(window.__GAME_DEBUG__)`) as Promise<T>;
const until = (page: Page, f: (d: Debug) => boolean, ms = 60_000) => page.waitForFunction(`(${f.toString()})(window.__GAME_DEBUG__)`, null, { timeout: ms });
const dist = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));
/** time stops, the game advances deterministically, one frame is drawn */
async function shot(page: Page, name: string, prep: () => void): Promise<void> {
  await page.evaluate(`window.__GAME_DEBUG__.freeze(true); (${prep.toString()})(); window.__GAME_DEBUG__.render(); window.__GAME_DEBUG__.render();`);
  await page.screenshot({ path: `test-screenshots/${name}.png`, timeout: 90_000 });
}

test('ładowanie, prawdziwe wejście i kadry z ośmiu etapów bez błędów', async ({ page }) => {
  const errs = watch(page);
  await boot(page);
  expect(await get(page, (d) => d.state)).toBe('MENU');
  await expect(page.getByRole('button', { name: 'PLAY' })).toBeVisible();
  await shot(page, '01-title-courtyard', () => { window.__GAME_DEBUG__.advance(1.5); });
  await page.evaluate(() => window.__GAME_DEBUG__.freeze(false));

  await page.getByRole('button', { name: 'PLAY' }).click({ force: true });
  await until(page, (d) => d.state === 'PLAYING' && d.mode === 'ground');
  const p0 = await get(page, (d) => d.position), c0 = await get(page, (d) => d.camera);

  await page.keyboard.down('KeyW');
  await until(page, (d) => d.position[2] > -67.5);
  await page.keyboard.up('KeyW');
  const x1 = await get(page, (d) => d.position[0]);
  await page.keyboard.down('KeyD');
  await page.waitForFunction((x) => window.__GAME_DEBUG__.position[0] > x + 0.5, x1, { timeout: 60_000 });
  await page.keyboard.up('KeyD');
  await until(page, (d) => d.mode === 'ground');
  await page.keyboard.press('Space');
  await until(page, (d) => d.mode === 'air');
  await until(page, (d) => d.mode === 'ground');
  const p1 = await get(page, (d) => d.position), c1 = await get(page, (d) => d.camera);
  expect(dist(p0, p1)).toBeGreaterThan(1);
  expect(dist(c0, c1)).toBeGreaterThan(0.8);

  await page.keyboard.press('KeyF');
  await until(page, (d) => d.torch);
  await page.keyboard.down('KeyQ');
  await until(page, (d) => d.aiming);
  await page.mouse.click(480, 270);
  if (!(await get(page, (d) => d.shots))) await page.mouse.click(480, 270); // the first click may only capture the pointer
  await until(page, (d) => d.shots > 0);
  await page.keyboard.up('KeyQ');

  await shot(page, '02-courtyard-gameplay', () => { const d = window.__GAME_DEBUG__; d.teleport(-3, 0.05, -28, 0.3, 0.12); d.advance(1.4, { moveY: 1 }); });
  await shot(page, '03-cascade-caverns', () => { const d = window.__GAME_DEBUG__; d.teleport(-1.5, -5.95, 62, 0.1, 0.08); d.advance(1); if (!d.torch) d.advance(0.03, { torch: true }); d.advance(1.4); });
  expect(await get(page, (d) => d.zone)).toBe(2);
  await shot(page, '04-hall-of-gears', () => {
    const d = window.__GAME_DEBUG__ as unknown as { session: { world: { interactables: { label: string; act(): void }[] }; cutscene: unknown } } & Debug;
    d.teleport(4, 0.05, 168, 0.05, 0.02);
    const act = (l: string, n = 1) => { const all = d.session.world.interactables.filter((i) => i.label === l); for (let k = 0; k < n; k++) all[0].act(); return all; };
    const keep = d.session.cutscene; d.session.cutscene = () => undefined;
    act('Otwórz soczewkę'); act('Obróć lustro', 2);
    d.session.cutscene = keep;
    d.advance(3);
  });
  expect(await get(page, (d) => d.zone)).toBe(3);
  await shot(page, '05-sun-sanctum', () => { const d = window.__GAME_DEBUG__; d.teleport(0, 0.05, 235, 0, 0.04); d.advance(2.4); });
  expect(await get(page, (d) => d.zone)).toBe(4);
  await shot(page, '06-canyon-temple', () => { const d = window.__GAME_DEBUG__; d.teleport(0, 0.05, 430, 0, -0.35); d.advance(2.4); });
  expect(await get(page, (d) => d.zone)).toBe(5);
  await shot(page, '07-pyramid-heart', () => { const d = window.__GAME_DEBUG__; d.teleport(0, 0.05, 604, 0, 0.04); d.advance(2.4); });
  expect(await get(page, (d) => d.zone)).toBe(6);
  await shot(page, '08-sphinx-avenue', () => { const d = window.__GAME_DEBUG__; d.teleport(0, 0.05, 844, 0, 0.02); d.advance(2.4); });
  expect(await get(page, (d) => d.zone)).toBe(7);
  await shot(page, '09-pharaoh-tomb', () => { const d = window.__GAME_DEBUG__; d.teleport(0, 0.05, 1084, 0, 0.04); d.advance(2.4); });
  expect(await get(page, (d) => d.zone)).toBe(8);
  expect(errs).toEqual([]);
});

test('pauza, jakość Ultra i pad Xbox', async ({ page }) => {
  const errs = watch(page);
  await page.addInitScript(() => {
    const pad = { connected: true, mapping: 'standard', id: 'Xbox', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.assign(window, { PAD: pad });
    navigator.getGamepads = () => [pad as unknown as Gamepad];
  });
  await boot(page);
  const btn = (i: number, v: boolean) => page.evaluate(([n, on]) => { (window as unknown as { PAD: { buttons: object[] } }).PAD.buttons[n as number] = { pressed: on, value: on ? 1 : 0 }; }, [i, v] as const);
  const stick = (x: number, y: number) => page.evaluate(([a, b]) => { (window as unknown as { PAD: { axes: number[] } }).PAD.axes = [a, b, 0, 0]; }, [x, y]);
  await btn(0, true);
  await until(page, (d) => d.state === 'PLAYING' && d.mode === 'ground');
  await btn(0, false);
  await expect(page.getByRole('img', { name: 'Pad podłączony' })).toBeVisible();
  const z = await get(page, (d) => d.position[2]);
  await stick(0, -1);
  await page.waitForFunction((a) => window.__GAME_DEBUG__.position[2] > a + 0.8, z, { timeout: 60_000 });
  await stick(0, 0);
  await btn(3, true);
  await until(page, (d) => d.torch);
  await btn(3, false);
  await btn(9, true);
  await until(page, (d) => d.state === 'PAUSED');
  await btn(9, false);
  await expect(page.getByText('Pauza', { exact: true })).toBeVisible();
  const at = await get(page, (d) => d.position);
  await page.waitForTimeout(1500);
  expect(await get(page, (d) => d.position)).toEqual(at);
  await page.evaluate(() => { document.querySelectorAll<HTMLButtonElement>('.pause button')[0].click(); });
  await until(page, (d) => d.state === 'PLAYING');
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('.quality')!.click());
  await expect(page.locator('.quality')).toHaveText('Ultra');
  await page.waitForTimeout(4000);
  expect(errs).toEqual([]);
});
