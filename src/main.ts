import './ui/style.css';
import { Engine } from '@babylonjs/core/Engines/engine';
import '@babylonjs/core/Engines/Extensions/engine.multiRender';
import '@babylonjs/core/Rendering/prePassRendererSceneComponent';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import HavokPhysics from '@babylonjs/havok';
import wasmUrl from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import { createNina } from './assets/NinaModelBuilder';
import { Materials } from './assets/ProceduralMaterials';
import { TextureBank } from './assets/ProceduralTextures';
import { AudioEngine } from './core/AudioEngine';
import type { Ctx, ZoneId } from './core/contracts';
import { createEnvironment } from './core/Environment';
import { BootError, drained, explain, openWebGL2, report } from './core/GpuBoot';
import { cycle, GpuMemory, isConsole, isQuality, lower, startQuality, strip, TIERS } from './core/Tiers';
import { InputManager } from './core/InputManager';
import { LightPool } from './core/LightPool';
import { usePlainMaterials } from './assets/PlainMaterials';
import { Resolution } from './core/Resolution';
import { Uploads } from './core/Uploads';
import { Warmup } from './core/Warmup';
import { createPipeline } from './core/RenderPipeline';
import { CHAPTERS, Session } from './core/Session';
import { createFire } from './shaders/FireShader';
import { createFx } from './shaders/Fx';
import { el } from './ui/dom';
import { EndScreen, TitleScreen } from './ui/EndScreen';
import { HUD } from './ui/HUD';
import { PauseMenu } from './ui/PauseMenu';
import { Fullscreen } from './ui/Fullscreen';
import { TouchPad } from './ui/TouchPad';
import { loadPrefs, storePrefs } from './ui/QualitySettings';

const canvas = document.getElementById('view') as HTMLCanvasElement, ui = document.getElementById('ui')!;
const params = new URLSearchParams(location.search);
const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const prefs = loadPrefs(storage);
const asked = params.get('q');
/** level design work: ?shot&zones=67 builds only these stages */
const only = params.get('zones')?.split('').map(Number) as ZoneId[] | undefined;
if (isQuality(asked)) prefs.quality = asked;

const load = el('div', 'load', '<h1>RELIC SEEKER</h1><p>Odkopywanie sanktuarium…</p><div class="bar"><i></i></div>');
ui.append(load);
const bar = load.querySelector<HTMLElement>('i')!;
const breathe = () => new Promise<void>((r) => setTimeout(r));
const progress = async (f: number): Promise<void> => { bar.style.transform = `scaleX(${f})`; await breathe(); };
// Edge on Xbox: ask for raw pad input instead of the cursor
try { if ('gamepadInputEmulation' in navigator) (navigator as { gamepadInputEmulation: string }).gamepadInputEmulation = 'gamepad'; } catch { /* unsupported */ }

const embedded = window.parent !== window;
const leave = () => {
  if (embedded) window.parent.postMessage('wyjscie', location.origin);
  else location.href = new URL('../../', location.href.split(/[?#]/)[0]).href;
};
/** GitHub Pages has no list of games to go back to: that build (VITE_STANDALONE) hides the exit unless a parent page embeds the game */
const exit = embedded || !import.meta.env.VITE_STANDALONE ? leave : undefined;
/** phone or tablet: starts with lighter graphics and the on-screen pad */
const handheld = params.has('touch') || (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches && !/xbox/i.test(navigator.userAgent));
const memory = new GpuMemory(storage), born = performance.now();
const say = (t: string): void => { load.querySelector('p')!.textContent = t; };
let stage = 'grafika', leaving = false, gl: WebGL2RenderingContext | null = null;

async function start(): Promise<void> {
  let waited = false;
  const shot = params.has('shot'), opened = await openWebGL2(canvas, {
    extra: { preserveDrawingBuffer: shot },
    onWait: (sec) => {
      if (sec < 3) return;
      if (!waited) report(`czekam-na-grafike-${prefs.quality}`);
      waited = true;
      say(sec < 170 ? `Przeglądarka zrobiła przerwę w grafice 3D. Czekam, gra ruszy sama (${Math.round(sec)} s, zwykle do 3 minut). B: wyjdź` : explain('gpu', true));
    },
  });
  say('Odkopywanie sanktuarium…');
  gl = opened.gl;
  const info = gl.getExtension('WEBGL_debug_renderer_info'), card = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '?';
  if (memory.died && memory.known && prefs.quality === 'mini') memory.sink(); // nothing lighter to fall back to: cut this one
  else if (!memory.known) memory.sink(0);
  strip(TIERS.mini, memory.bare);
  if (!asked) prefs.quality = startQuality(prefs.quality, memory, isConsole(card, navigator.userAgent), handheld);
  storePrefs(storage, prefs);
  memory.booting(true); // cleared after a while of stable play; if the browser dies first, the next start is lighter
  report(`start-${prefs.quality}${memory.bare || ''}${memory.died ? '-po-zgonie' : ''}${waited ? '-po-czekaniu' : ''}-${card}`);
  if (typeof WebAssembly === 'undefined') throw new BootError('wasm', 'no WebAssembly');
  const engine = new Engine(canvas, false, { stencil: true, powerPreference: 'high-performance', audioEngine: false, preserveDrawingBuffer: shot, doNotHandleContextLost: true }, false);
  if (engine.webGLVersion < 2) throw new BootError('old', 'WebGL1 only');
  const scene = new Scene(engine), card3d = gl, weak = isConsole(card, navigator.userAgent), thrifty = weak || prefs.quality === 'mini';
  /** waits for the card; once it is lost nothing more is loaded, the handler of the loss takes over */
  const rest = async (): Promise<void> => { await drained(card3d); if (card3d.isContextLost()) await new Promise<never>(() => undefined); };
  scene.clearColor = new Color4(0.02, 0.03, 0.035, 1);
  scene.skipPointerMovePicking = true;
  scene.detachControl();
  const ctx: Ctx = { scene, quality: prefs.quality, headless: false, lite: weak || TIERS[prefs.quality].lite, plain: thrifty }; // a console keeps the small shaders whatever level the player picks

  // resolution: 1080p (balanced) or native up to 4K (ultra), then adapts to the frame rate
  const pixels = new Resolution(weak ? 1.25 : 2);
  const applyScale = () => {
    const dpr = window.devicePixelRatio || 1, cap = TIERS[ctx.quality].height, h = canvas.clientHeight * dpr;
    engine.setHardwareScalingLevel((1 / dpr) * Math.max(1, h / cap) * pixels.scale);
  };
  applyScale();
  addEventListener('resize', () => { applyScale(); engine.resize(); });

  /** milestones for the server log: a console that dies leaves no other trace */
  const step = (what: string): void => { const h = (performance as { memory?: { usedJSHeapSize: number } }).memory; report(`etap-${what}-${Math.round((performance.now() - born) / 1000)}s${h ? `-${Math.round(h.usedJSHeapSize / 1048576)}MB` : ''}`); };
  const hkReady = HavokPhysics({ locateFile: () => wasmUrl });
  hkReady.catch(() => undefined); // reported when awaited below
  stage = 'tekstury';
  const textures = new TextureBank(scene);
  await textures.generateAll(prefs.quality, (f) => { bar.style.transform = `scaleX(${f * 0.5})`; });
  await rest();
  step('tekstury');
  stage = 'świat';
  const mats = new Materials(ctx, textures);
  mats.setWaterline(-0.45, -9.4);
  const pool = new LightPool(scene, prefs.quality, ctx.plain ? 0.065 : 1), env = createEnvironment(ctx), fx = createFx(ctx, pool), audio = new AudioEngine();
  audio.light = thrifty;
  await progress(0.55);
  const nina = createNina(ctx);
  await progress(0.62);
  const touch = new TouchPad(ui);
  const realPads = () => { try { return [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected); } catch { return []; } };
  // a real pad wins over the one on the screen
  const input = new InputManager({ win: window, getPads: () => { const real = realPads(); return real.length || !touch.on ? real : [touch.pad]; }, locked: () => document.pointerLockElement === canvas });
  const uploads = new Uploads(engine, card3d);
  // earlier versions kept geometry on the browser's disk
  void indexedDB.databases?.().then((l) => l.forEach((d) => { if (d.name?.startsWith('relicseeker-zones-')) indexedDB.deleteDatabase(d.name); })).catch(() => undefined);
  const warmup = new Warmup(scene, rest, thrifty ? 1 : 8, weak ? report : undefined);
  const session = new Session(ctx, { mats, env, pool, fx, audio, nina, storage, zones: only, deferred: true, rumble: (ms, v) => input.rumble(ms, v, v * 0.8) });
  /** builds the stage the game waits for, a portion at a time, and puts it on the card */
  const bring = async (show: (f: number) => Promise<void>): Promise<void> => {
    for (let z = session.missing; z !== null; z = session.missing) {
      let shown = 0;
      while (session.missing === z) {
        const f = uploads.hold(() => session.load());
        if (!shown && thrifty) { await rest(); await new Promise((r) => setTimeout(r, 300)); } // the old stage has just gone: time to really get its memory back
        if (performance.now() - shown > 60) { await show(f * 0.8); await rest(); shown = performance.now(); }
      }
      step(`zbudowany${z}`);
      const root = session.world.roots.get(z);
      if (!root) continue;
      await show(0.85);
      const sent = await uploads.flush(root.getChildMeshes(false), rest);
      if (weak) report(`dane${z}-${Math.round(sent / 1048576)}MB`);
      scene.clearCachedVertexData(); // the card has it now; the copies in main memory are only ballast
      // shaders are compiled behind the loading screen, otherwise doors would open with a stutter
      root.setEnabled(true);
      await show(0.9);
      await warmup.run();
      if (thrifty) { await warmup.touch(root.getChildMeshes(false)); await show(0.95); }
      session.world.setZone(session.world.zone);
      await warmup.shadows();
      step(`gotowy${z}`);
    }
    scene.render();
    await rest();
    await show(1);
  };
  session.build(await hkReady);
  if (ctx.plain) usePlainMaterials(scene);
  const camera = session.cam.camera, pipeline = createPipeline(ctx, camera);

  // ───────── UI and flow ─────────
  const grab = () => {
    if (input.lastDevice === 'pad' || touch.on) return;
    canvas.focus();
    try { (canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => undefined); } catch { /* not allowed here */ }
  };
  const screenMode = new Fullscreen(ui, embedded, () => touch.on);
  const fullscreen = () => { if (touch.on || input.lastDevice === 'pad') screenMode.auto(); };
  const hud = new HUD(ui, session);
  const applyPrefs = () => {
    audio.setVolume(prefs.master, prefs.music);
    input.mouseSensitivity = 0.0023 * prefs.sensitivity;
    input.stickSpeed = 2.6 * prefs.sensitivity;
    input.invertY = prefs.invertY;
    hud.compassOn = prefs.compass;
    hud.setQuality(prefs.quality);
    if (ctx.quality !== prefs.quality) {
      const q = (ctx.quality = prefs.quality);
      pixels.reset();
      applyScale();
      pool.setQuality(q); mats.setQuality(q); env.setQuality(q); fx.setQuality(q); pipeline.setQuality(q); session.world.setQuality(q);
      session.bus.emit('quality', { quality: q });
    }
    storePrefs(storage, prefs);
  };
  const toTitle = () => { end.hide(); pause.show(false); audio.suspend(false); document.exitPointerLock?.(); session.title(); };
  const resume = () => { pause.show(false); audio.suspend(false); session.state.go('PLAYING'); grab(); };
  const pauseGame = () => { if (session.state.current !== 'PLAYING' || session.fade > 0.2) return; session.state.go('PAUSED'); pause.show(true); audio.suspend(true); document.exitPointerLock?.(); };
  const title = new TitleScreen(ui, {
    play: () => { grab(); fullscreen(); session.newGame(); },
    resume: () => { grab(); fullscreen(); session.continueGame(); },
    chapter: (z) => { grab(); fullscreen(); session.startAt(z); },
    exit, screen: screenMode,
  });
  const pause = new PauseMenu(ui, prefs, { resume, checkpoint: () => { resume(); session.retry(); }, title: toTitle, exit, screen: screenMode, changed: applyPrefs });
  screenMode.onChange = () => { title.refresh(); pause.refresh(); };
  const end = new EndScreen(ui);
  for (const m of [title.menu, pause.menu, end.menu]) { m.onMove = () => audio.play('uiMove'); m.onPick = () => { audio.unlock(); audio.play('uiSelect'); }; }
  hud.onQuality = () => { memory.sink(0); prefs.quality = cycle(prefs.quality); applyPrefs(); };
  session.bus.on('state', ({ to }) => {
    screenMode.closeHelp();
    title.show(to === 'MENU', session.store.load());
    if (to !== 'VICTORY' && to !== 'GAME_OVER') end.hide();
    if (to === 'VICTORY') { document.exitPointerLock?.(); end.victory(session.save, session.world.secrets.filter(Boolean).length, () => { grab(); session.newGame(); }, toTitle); }
    if (to === 'GAME_OVER') { document.exitPointerLock?.(); end.gameOver(() => { grab(); session.retry(); }, toTitle); }
  });
  touch.onLook = (x, y) => input.drag(x, y);
  ui.append(el('p', 'turn', 'Obróć telefon poziomo, będzie wygodniej'));
  if (handheld) touch.use(true);
  input.onPad = () => { const on = realPads().length > 0; hud.setPad(on); session.bus.emit('pad', { connected: on }); };
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && input.lastDevice === 'keyboard') pauseGame(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
  canvas.addEventListener('pointerdown', () => { audio.unlock(); if (touch.on && session.state.current === 'CUTSCENE') input.tap(); if (session.state.current === 'PLAYING' && !document.pointerLockElement) grab(); });
  addEventListener('keydown', () => audio.unlock());
  // B on the pad means "back" in Edge: keep the player in the game
  const arm = () => { try { history.pushState(1, ''); } catch { /* unimportant */ } };
  addEventListener('pointerup', arm, { once: true });
  addEventListener('popstate', arm);

  // ───────── frame ─────────
  const fpsBox = params.has('debug') ? el('div', 'fps') : null;
  if (fpsBox) ui.append(fpsBox);
  let holdSim = false;
  const dir = new Vector3();
  const simulate = (dt: number, f = input.poll(dt)) => {
    if (f.confirm || f.jump || f.shoot) audio.unlock();
    const st = session.state.current;
    touch.frame(st === 'PLAYING' && realPads().length === 0);
    if (st === 'MENU') title.menu.input(f.navX, f.navY, f.confirm);
    else if (st === 'PAUSED') { if (f.pause || f.back) { resume(); return; } pause.menu.input(f.navX, f.navY, f.confirm); }
    else if (st === 'VICTORY' || st === 'GAME_OVER') end.menu.input(f.navX, f.navY, f.confirm);
    else if (f.pause) { pauseGame(); return; }
    if (session.state.current !== st) return; // the key that picked a menu item must not also jump
    session.tick(dt, f);
    const now = session.state.current, frozen = now === 'PAUSED' || now === 'GAME_OVER', step = frozen ? 0 : Math.min(dt, 0.1), p = session.player;
    nina.root.position.set(p.feet.x, p.feet.y - p.stepLag - 0.02, p.feet.z);
    nina.root.rotation.y = p.yaw;
    if (step) {
      p.pose.torch = session.combat.torch;
      if (session.celebrating) { p.pose.state = 'victory'; p.pose.aiming = false; }
      nina.update(step, p.pose);
      if (trophy.root.isEnabled() !== session.celebrating) trophy.root.setEnabled(session.celebrating);
      if (session.celebrating) trophy.update(step);
    }
    session.cam.update(step, p, now === 'PLAYING' ? f : null);
    for (const m of nina.meshes) m.visibility = session.cam.tooClose ? 0 : 1;
    env.update(step, camera);
    pool.update(step, now === 'MENU' || p.mode !== 'locked' ? p.feet : camera.position);
    fx.update(step, camera);
    torchFire(step);
    camera.getDirectionToRef(Vector3.Forward(), dir);
    audio.setListener(camera.position, dir);
    hud.update(dt);
    pipeline.setHurt(Math.max(0, 0.35 - session.hp / 100));
  };
  const flame = createFire(ctx, { add: (s) => s, remove: () => undefined }, { position: Vector3.Zero(), size: 0.075, lit: false, parent: nina.torchTip, smoke: false });
  session.world.onQuality((q) => flame.setQuality(q));
  const STOWED = new Set(['hang', 'shimmy', 'vine', 'climb', 'push', 'swim', 'victory']); // the torch goes to the backpack
  const torchFire = (dt: number) => { const on = session.combat.torch && !STOWED.has(session.player.pose.state); if (flame.lit !== on) flame.setLit(on); flame.update(dt); };
  const trophy = session.props.relic();
  trophy.root.parent = nina.relicHand;
  trophy.root.setEnabled(false);
  const adapt = (ms: number) => {
    if (session.state.current !== 'PLAYING' || document.hidden || ms > 400) return;
    if (pixels.frame(ms)) applyScale();
  };

  stage = 'etap';
  applyPrefs();
  title.show(true, session.store.load());
  await bring((f) => progress(0.62 + f * 0.36));
  simulate(0.016);
  const DEBUG = {
    session,
    get state() { return session.state.current; },
    get position() { const f = session.player.feet; return [f.x, f.y, f.z]; },
    get camera() { const c = camera.position; return [c.x, c.y, c.z]; },
    get cameraYaw() { return session.cam.yaw; },
    get torch() { return session.combat.torch; },
    get shots() { return session.combat.shots; },
    get aiming() { return session.player.aiming; },
    get zone() { return session.world.zone; },
    get mode() { return session.player.mode; },
    get fps() { return engine.getFps(); },
    get drawCalls() { return (engine as unknown as { _drawCalls: { current: number } })._drawCalls.current; },
    get triangles() { return scene.getActiveIndices() / 3; },
    quality: () => ctx.quality,
    teleport(x: number, y: number, z: number, yaw = 0, pitch = 0.2) { session.teleport(new Vector3(x, y, z), yaw); session.loadNow(); session.cam.pitch = pitch; },
    /** stop real time; advance() then moves the game deterministically */
    freeze(on: boolean) { holdSim = on; },
    advance(seconds: number, keys: Partial<ReturnType<InputManager['poll']>> = {}) { for (let t = 0; t < seconds; t += 1 / 30) { session.loadNow(); simulate(1 / 30, { ...input.poll(1 / 30), ...keys }); } session.loadNow(); },
    render() { scene.render(); },
    /** one frame of the whole game with this input, for a bot that plays in the browser */
    step(dt: number, keys: ReturnType<InputManager['poll']>) { session.loadNow(); simulate(dt, keys); },
    /** waits until the stage in sight is built and on the card */
    async settled() { while (loading || session.missing) await new Promise((r) => setTimeout(r, 20)); },
  };
  (window as unknown as { __GAME_DEBUG__: typeof DEBUG }).__GAME_DEBUG__ = DEBUG;
  let last = performance.now(), loading: Promise<void> | null = null;
  const veil = el('div', 'load', '<h2></h2><p></p><div class="bar"><i></i></div>'), veilBar = veil.querySelector<HTMLElement>('i')!;
  /** the game waits while the next stage is built */
  const fetchStage = async (): Promise<void> => {
    const z = session.missing!;
    veil.querySelector('h2')!.textContent = CHAPTERS[z - 1];
    veil.querySelector('p')!.textContent = session.jumping ? 'Odkopywanie etapu…' : 'Wczytuję dalszą część…';
    veilBar.style.transform = 'scaleX(0)';
    ui.append(veil);
    memory.booting(true);
    await breathe();
    await bring(async (f) => { veilBar.style.transform = `scaleX(${f})`; await breathe(); });
    memory.booting(false);
    veil.remove();
    last = performance.now();
    pace = { ms: 0, n: 0, js: 0 };
    loading = null;
  };
  /** how each stage runs on a console, for the server log: frame rate and the processor's share after 20 s of play */
  let pace: { ms: number; n: number; js: number } | null = { ms: 0, n: 0, js: 0 };
  const tempo = (ms: number, js: number): void => {
    if (!pace || session.state.current !== 'PLAYING' || ms > 400) return;
    pace.ms += ms; pace.js += js; pace.n++;
    if (pace.ms < 20_000) return;
    report(`tempo${session.world.zone}-${Math.round(1000 / (pace.ms / pace.n))}kl-procesor${(pace.js / pace.n).toFixed(1)}ms-${engine.getRenderHeight()}p-${ctx.quality}`);
    pace = null;
  };
  let broken = 0;
  const frame = (): void => {
    if (!loading && session.missing) loading = fetchStage().catch((e: unknown) => fail('other', String(e)));
    if (holdSim || loading) return;
    const now = performance.now(), ms = now - last;
    last = now;
    simulate(Math.min(0.1, ms / 1000));
    adapt(ms);
    scene.render();
    if (weak) tempo(ms, performance.now() - now);
    if (fpsBox) fpsBox.textContent = `${engine.getFps().toFixed(0)} kl./s  ${engine.getRenderWidth()}x${engine.getRenderHeight()}  ${DEBUG.drawCalls} rys.  ${(DEBUG.triangles / 1000).toFixed(0)}k trójk.`;
  };
  // one bad frame must not stop the game for good: it is logged and the next one is tried
  engine.runRenderLoop(() => {
    try { frame(); broken = 0; } catch (e) {
      const p = session.player;
      oops(e, `${session.world.zone}-${session.state.current}-${p.mode}-${[p.feet.x, p.feet.y, p.feet.z].map((v) => v.toFixed(1)).join('_')}`);
      if (++broken === 60) { try { session.retry(); } catch (x) { oops(x, 'powrot'); } } // back to the checkpoint
      else if (broken > 180) fail('other', e instanceof Error ? e.message : String(e));
    }
  });
  await progress(1);
  void audio.prepare(); // sounds are synthesised in a worker while the title screen is up
  stage = 'gra';
  report(`gotowe-${Math.round((performance.now() - born) / 1000)}s`);
  let calm = 0;
  const steady = setInterval(() => { if (!document.hidden && ++calm === 25) { memory.booting(false); report(`stabilnie-${ctx.quality}-${Math.round(engine.getFps())}kl-${engine.getRenderHeight()}p`); } if (calm === 180) { clearInterval(steady); memory.rise(); } }, 1000);
  load.style.opacity = '0';
  setTimeout(() => load.remove(), 900);
  canvas.focus();
}

/** Error screen that also works with a pad: A tries again, B goes back to the list of games (where there is one). */
/** every different error goes to the server log once, with the place where it happened */
const told = new Set<string>();
function oops(e: unknown, where: string): void {
  const text = e instanceof Error ? `${e.message}-${(e.stack ?? '').split('\n').slice(1, 4).map((l) => /([\w$.]+) \(.*?(:\d+:\d+)\)/.exec(l)?.slice(1).join('') ?? /:\d+:\d+/.exec(l)?.[0] ?? '').join('<')}` : String(e);
  if (told.has(text) || told.size >= 8) return;
  told.add(text);
  console.error(e);
  report(`wyjatek-${where}-${text}`);
}
addEventListener('error', (e) => { if (e.error) oops(e.error, stage); });
addEventListener('unhandledrejection', (e) => oops(e.reason, stage));
function fail(kind: ConstructorParameters<typeof BootError>[0], detail: string): void {
  if (leaving || load.classList.contains('bad')) return;
  report(`blad-${kind}-${stage}-${detail}`);
  load.classList.add('bad');
  load.style.opacity = '1';
  load.querySelector('p')!.textContent = explain(kind, /xbox/i.test(navigator.userAgent) || [...(navigator.getGamepads?.() ?? [])].some(Boolean));
  load.querySelector('.bar')?.remove();
  const again = el('button', '', 'Spróbuj ponownie <kbd>A</kbd>'), out = exit && el('button', '', 'Wyjdź do listy gier <kbd>B</kbd>'), row = el('div', 'row');
  again.onclick = () => location.reload();
  row.append(again);
  if (out) { out.onclick = leave; row.append(out); }
  load.append(row, el('small', '', ''));
  load.querySelector('small')!.textContent = `${stage}: ${detail}`;
  ui.append(load);
  again.focus();
  let held = true; // a button still pressed from the previous screen does not count
  const poll = setInterval(() => {
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => !!p), a = pads.some((p) => p.buttons[0]?.pressed), b = !!out && pads.some((p) => p.buttons[1]?.pressed);
    if (!held && (a || b)) { clearInterval(poll); (a ? again : out!).click(); }
    held = a || b;
  }, 50);
}

canvas.addEventListener('webglcontextlost', () => {
  if (leaving) return;
  leaving = true;
  const n = memory.lost(Date.now()), was = prefs.quality;
  if (was === 'mini') memory.sink();
  prefs.quality = lower(was);
  storePrefs(storage, prefs);
  report(`utrata-grafiki-${n}-${stage}-${was}-po-${Math.round((performance.now() - born) / 1000)}s`);
  if (n > 3) { leaving = false; fail('lost', `${n}x`); return; }
  load.style.opacity = '1';
  say('Dopasowuję grafikę do tego urządzenia. Zaraz wracamy…');
  ui.append(load);
  setTimeout(() => location.reload(), 1500 * 2 ** (n - 1));
});
// give the video memory back at once: consoles have little of it and a removed frame would hold it until garbage collection
addEventListener('pagehide', () => { if (!leaving) memory.booting(false); leaving = true; gl?.getExtension('WEBGL_lose_context')?.loseContext(); });
// B leaves the loading screen as well
const early = setInterval(() => {
  if (stage === 'gra' || load.classList.contains('bad')) { clearInterval(early); return; }
  if (exit && stage === 'grafika' && [...(navigator.getGamepads?.() ?? [])].some((p) => p?.buttons[1]?.pressed)) { clearInterval(early); leave(); }
}, 100);
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

start().catch((e: unknown) => {
  console.error(e);
  if (gl?.isContextLost()) return; // the handler above takes over
  const text = e instanceof Error ? e.message : String(e);
  fail(e instanceof BootError ? e.kind : /WebAssembly|wasm/i.test(text) ? 'wasm' : 'other', text);
});
