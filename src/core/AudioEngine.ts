import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AudioApi, LoopKind, Sfx, Surface, ZoneId } from './contracts';
import { type Sample, range, rng } from './audio/dsp';
import { type InstrumentName, LOOP_FROM, basesOf, isSustained, nearestBase } from './audio/instruments';
import { type NoteOpt, PALETTE, type Piece, type Player, piece } from './audio/music';
import { SPACES, ringGain } from './audio/reverb';
import { DETAILS, type Detail, type Key, LOOPS, SFX, STEP_VARIANTS, allKeys, bake, stepWet } from './audio/sfx';

type P3 = { x: number; y: number; z: number };
type Ctx = AudioContext | OfflineAudioContext;
export interface AudioEngineOptions {
  /** tests and offline rendering inject their own context */
  createContext?: () => Ctx;
}
export interface LoopHandle { stop(): void; setGain(g: number): void; move(at: Vector3): void }

const MAX_VOICES = 36; // one-shot sfx
const MAX_SAME = 6; // same sfx within 100 ms
const MAX_LOOPS = 10; // audible spatial loops
const MAX_HRTF = 2;
const LOOKAHEAD = 1.7; // s; background tabs throttle timers to 1 Hz
const HEAR = 0.015; // loops quieter than this are not rendered at all

const isUi = (s: Sfx): boolean => s === 'uiMove' || s === 'uiSelect';
const finite = (v: number, or: number): number => (Number.isFinite(v) ? v : or);

interface Graph {
  ctx: Ctx;
  /** everything that freezes with the game */
  world: GainNode; ui: GainNode; master: GainNode;
  sfx: GainNode; amb: GainNode; music: GainNode; duck: GainNode; send: GainNode; echo: GainNode;
}
interface Loop {
  kind: LoopKind; pos: P3; gain: number; ref: number;
  live: { out: GainNode; pan: PannerNode; src: AudioBufferSourceNode[]; nodes: AudioNode[]; hrtf: boolean; level: number } | null;
}
interface Layer {
  zone: ZoneId | 0; piece: Piece; out: GainNode; amb: GainNode; beds: AudioBufferSourceNode[];
  bar: number; next: number; notes: Set<AudioBufferSourceNode>;
}

/** every pair of samples averaged; impulse responses keep their rate, the convolver insists on it */
export function halfRate(s: Sample): Sample {
  return { ...s, sr: s.sr / 2, ch: s.ch.map((c) => { const o = new Float32Array(c.length >> 1); for (let i = 0; i < o.length; i++) o[i] = (c[i * 2] + c[i * 2 + 1]) / 2; return o; }) };
}

export class AudioEngine implements AudioApi {
  private g: Graph | null = null;
  private dead = false;
  private zone: ZoneId | 0 = 0;
  private zoneSet = false;
  private layer: Layer | null = null;
  private verb: { zone: ZoneId | 0; node: ConvolverNode; gain: GainNode; nodes: AudioNode[] } | null = null;
  private readonly loops = new Set<Loop>();
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly recent = new Map<Sfx, number[]>();
  private readonly lastVariant = new Map<string, number>();
  private readonly ear: P3 = { x: 0, y: 0, z: 0 };
  private readonly look: P3 = { x: 0, y: 0, z: 1 };
  private voices = 0;
  private vol = { master: 1, music: 1 };
  private paused = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private sleep: ReturnType<typeof setTimeout> | null = null;
  private duckUntil = 0;
  private readonly r = rng(0x5eed);
  private readonly player: Player = {
    note: (i, m, t, v, o) => this.note(i, m, t, v, o),
    detail: (d, t, v) => this.detail(d, t, v),
  };

  constructor(private readonly opt: AudioEngineOptions = {}) {}

  // ───────────── public API ─────────────
  unlock(): void {
    this.safe(() => {
      if (this.dead) return;
      if (!this.g) {
        const ctx = this.createContext();
        if (!ctx) { this.dead = true; return; }
        this.g = this.build(ctx);
        if (!this.offline(ctx)) void this.prepare();
        this.applyVolume(0);
        this.applyListener();
        this.enterZone(this.zoneSet ? this.zone : 0, 1.5);
        this.updateLoops();
        this.startTimer();
      }
      if (!this.paused) this.resume();
    });
  }

  play(s: Sfx, at?: Vector3, gain = 1, pitch = 1): void {
    this.safe(() => {
      const g = this.g, def = SFX[s];
      if (!g || !def || (this.paused && !isUi(s)) || !(gain > 0)) return;
      const now = g.ctx.currentTime;
      const hits = (this.recent.get(s) ?? []).filter((t) => now - t < 0.1);
      // while the context is not running time stands still: do not let a burst pile up for later
      const waiting = this.stalled(g.ctx);
      if (hits.length >= (waiting ? 1 : MAX_SAME) || (this.voices >= MAX_VOICES && !def.duck)) return;
      hits.push(now);
      this.recent.set(s, hits);
      if (this.paused) this.uiBlip();
      const level = Math.min(2, gain) / Math.sqrt(hits.length);
      const rate = pitch * (1 + (this.r() * 2 - 1) * (pitch === 1 ? def.vary : 0));
      const trim = def.vary ? range(this.r, 0.86, 1.06) : 1;
      const key: Key = `sfx:${s}:${this.variant(s, def.n)}`;
      this.voice(key, { level: level * trim, rate, wet: isUi(s) ? 0 : def.wet, at, ref: def.ref ?? 5, bus: isUi(s) ? g.ui : g.sfx });
      if (def.duck) this.duckMusic(this.buffer(key).duration);
    });
  }

  step(surface: Surface, speed: number): void {
    this.safe(() => {
      const g = this.g;
      if (!g || this.paused || this.voices >= MAX_VOICES || this.stalled(g.ctx)) return;
      const k = Math.min(1, Math.max(0, finite(speed, 2) / 7.2));
      this.voice(`step:${surface}:${this.variant('step' + surface, STEP_VARIANTS)}`, {
        level: (0.38 + 0.72 * k) * range(this.r, 0.82, 1.08), rate: range(this.r, 0.93, 1.07) * (0.96 + 0.08 * k),
        wet: stepWet(surface), ref: 5, bus: g.sfx, lowpass: 2200 + 11000 * k * k,
      });
    });
  }

  loop(kind: LoopKind, at: Vector3, gain = 1, refDistance?: number): LoopHandle {
    const l: Loop = { kind, pos: { x: finite(at?.x, 0), y: finite(at?.y, 0), z: finite(at?.z, 0) }, gain: Math.max(0, finite(gain, 1)), ref: Math.max(0.1, finite(refDistance ?? NaN, LOOPS[kind].ref)), live: null };
    this.loops.add(l);
    this.safe(() => this.updateLoops());
    return {
      stop: () => this.safe(() => { this.loops.delete(l); this.stopLoop(l, 0.35); }),
      setGain: (v) => this.safe(() => {
        const silent = l.gain === 0;
        l.gain = Math.max(0, finite(v, 0));
        // cheap enough to be called every frame; sleeping loops are re-evaluated by the timer
        if (l.live) {
          const level = this.reach(l);
          if (Math.abs(level - l.live.level) > 0.01 || level === 0) { l.live.level = level; this.glide(l.live.out.gain, level, 0.12); }
        } else if (silent && l.gain > 0 && this.loops.has(l)) this.updateLoops();
      }),
      move: (p) => this.safe(() => {
        l.pos.x = finite(p.x, l.pos.x); l.pos.y = finite(p.y, l.pos.y); l.pos.z = finite(p.z, l.pos.z);
        if (l.live) this.place(l.live.pan, l.pos);
      }),
    };
  }

  setZone(z: ZoneId | 0): void {
    this.safe(() => {
      if (this.zoneSet && z === this.zone) return;
      const first = !this.layer;
      this.zone = z;
      this.zoneSet = true;
      if (this.g && (first || this.layer)) this.enterZone(z, 3.5);
    });
  }

  setListener(pos: Vector3, forward: Vector3): void {
    if (!Number.isFinite(pos.x + pos.y + pos.z + forward.x + forward.y + forward.z)) return;
    const { ear, look } = this;
    ear.x = pos.x; ear.y = pos.y; ear.z = pos.z;
    if (forward.x * forward.x + forward.z * forward.z > 1e-6) { look.x = forward.x; look.y = forward.y; look.z = forward.z; }
    if (this.g) this.safe(() => this.applyListener());
  }

  setVolume(master: number, music: number): void {
    this.vol = { master: Math.min(1, Math.max(0, finite(master, 1))), music: Math.min(1, Math.max(0, finite(music, 1))) };
    this.safe(() => this.applyVolume(0.06));
  }

  suspend(on: boolean): void {
    this.safe(() => {
      if (on === this.paused) return;
      this.paused = on;
      const g = this.g;
      if (!g) return;
      this.glide(g.world.gain, on ? 0 : 1, on ? 0.04 : 0.12);
      if (on) { this.stopTimer(); this.sleepIn(220); } else { this.resume(); this.startTimer(); }
    });
  }

  // ───────────── extras ─────────────
  /** half the sample rate: half the memory, for consoles */
  light = false;
  /** Bakes every buffer in small slices. Optional: call it during loading (works before unlock); unlock() calls it anyway. */
  prepare(onProgress?: (p: number) => void): Promise<void> {
    if (this.warm) return this.warm;
    const { bed } = piece(this.zone), common: readonly Sfx[] = ['uiSelect', 'uiMove', 'jump', 'land', 'shot'];
    const rank = (k: Key): number => {
      const [kind, name] = k.split(':') as [string, string];
      if ((kind === 'bed' && name === bed) || (kind === 'ir' && name === String(this.zone))) return 0;
      if (kind === 'inst') return PALETTE[this.zone].some((i) => i === name) ? 1 : 5;
      if (kind === 'step' || common.some((s) => s === name)) return 2;
      return kind === 'loop' ? 3 : 4;
    };
    const jobs = allKeys(this.g?.ctx.sampleRate).filter((k) => !this.buffers.has(k) && !this.raws.has(k)).sort((a, b) => rank(a) - rank(b));
    const total = jobs.length;
    let done = 0;
    return (this.warm = new Promise((resolve) => {
      const accept = (k: Key, s: Sample): void => {
        if (this.light && !k.startsWith('ir:')) s = halfRate(s);
        this.safe(() => { if (!this.buffers.has(k)) { if (this.g) this.upload(k, s); else this.raws.set(k, s); } });
        done++;
        onProgress?.(done / total);
        if (done === total) finished();
      };
      const finished = (): void => { this.baking = false; this.worker?.terminate(); this.worker = null; resolve(); };
      const inline = (): void => {
        this.worker?.terminate();
        this.worker = null;
        const slice = (): void => {
          if (this.dead) return finished();
          const t0 = performance.now();
          while (done < total && performance.now() - t0 < 6) { const k = jobs[done]!; accept(k, bake(k)); }
          if (done < total) setTimeout(slice, 12);
        };
        slice();
      };
      this.baking = true;
      if (!total) return finished();
      if (typeof Worker === 'undefined') return inline();
      try {
        this.worker = new Worker(new URL('./audio/worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (e: MessageEvent<{ key: Key; sample: Sample }>) => accept(e.data.key, e.data.sample);
        this.worker.onerror = (e) => { e.preventDefault(); inline(); };
        this.worker.postMessage(jobs);
      } catch { inline(); }
    }));
  }
  private warm: Promise<void> | null = null;
  private worker: Worker | null = null;
  private baking = false;
  /** while baking runs elsewhere, loops and music wait for their buffers instead of blocking a frame */
  private ready(k: Key): boolean { return !this.baking || this.buffers.has(k) || this.raws.has(k); }

  /** Schedules music and ambience up to context time `until`; the internal timer does this in the game, tests call it for offline rendering. */
  pump(until: number): void {
    const g = this.g, l = this.layer;
    if (!g || !l) return;
    const now = g.ctx.currentTime;
    this.enterRoom();
    this.startBed(l);
    if (!PALETTE[l.zone].every((i) => basesOf(i).every((b) => this.ready(`inst:${i}:${b}`)))) return;
    if (l.next < now) l.next = now + 0.06;
    while (l.next < until) {
      const p = l.piece, cycle = (l.bar - p.intro) % (p.play + p.rest);
      if (l.bar >= p.intro && cycle < p.play) p.write(this.player, l.bar - p.intro, l.next, this.r);
      if (p.detail) {
        const [d, n, gain] = p.detail;
        for (let k = Math.floor(n + this.r()); k > 0; k--) this.detail(d, l.next + this.r() * p.bar, gain * range(this.r, 0.35, 1));
      }
      l.next += p.bar;
      l.bar++;
    }
  }

  get stats(): { voices: number; loops: number; notes: number; state: string } {
    let loops = 0;
    for (const l of this.loops) if (l.live) loops++;
    return { voices: this.voices, loops, notes: this.layer?.notes.size ?? 0, state: this.g?.ctx.state ?? 'locked' };
  }

  dispose(): void {
    this.safe(() => {
      this.stopTimer();
      this.worker?.terminate();
      this.worker = null;
      if (this.sleep) clearTimeout(this.sleep);
      for (const l of this.loops) this.stopLoop(l, 0);
      this.loops.clear();
      const c = this.g?.ctx;
      this.g = null;
      this.layer = null;
      this.dead = true;
      if (c && 'close' in c) void c.close().catch(() => undefined);
    });
  }

  // ───────────── graph ─────────────
  private createContext(): Ctx | null {
    if (this.opt.createContext) return this.opt.createContext();
    const w = globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const C = w.AudioContext ?? w.webkitAudioContext;
    return C ? new C({ latencyHint: 'interactive' }) : null;
  }
  private offline(c: Ctx): boolean { return 'startRendering' in c; }
  private stalled(c: Ctx): boolean { return c.state !== 'running' && !this.offline(c); }

  private build(ctx: Ctx): Graph {
    const gain = (to: AudioNode, v = 1): GainNode => { const n = ctx.createGain(); n.gain.value = v; n.connect(to); return n; };
    // limiter, then a curve that is linear up to .7 and can never exceed .97
    const clip = ctx.createWaveShaper(), curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = i / 1024 - 1, a = Math.abs(x);
      curve[i] = a < 0.7 ? x : Math.sign(x) * (0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27));
    }
    clip.curve = curve;
    clip.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -9; comp.knee.value = 6; comp.ratio.value = 10; comp.attack.value = 0.003; comp.release.value = 0.18;
    comp.connect(clip);
    const master = gain(comp), world = gain(master), sfx = gain(world), amb = gain(world);
    const duck = gain(world), music = gain(duck), send = gain(world, 0);
    send.disconnect(); // the zone convolver is attached in enterZone
    send.gain.value = 1;
    // music has its own ping-pong echo, so changing zones never cuts a phrase
    const echo = gain(music, 0.22), dl = ctx.createDelay(1), dr = ctx.createDelay(1), lp = ctx.createBiquadFilter(), fb = ctx.createGain();
    echo.disconnect();
    dl.delayTime.value = 0.37; dr.delayTime.value = 0.51; lp.type = 'lowpass'; lp.frequency.value = 2100; fb.gain.value = 0.36;
    echo.connect(lp); lp.connect(dl); dl.connect(dr); dr.connect(fb); fb.connect(lp);
    const merge = ctx.createChannelMerger(2);
    dl.connect(merge, 0, 0); dr.connect(merge, 0, 1); merge.connect(music);
    return { ctx, world, ui: gain(master), master, sfx, amb, music, duck, send, echo };
  }
  private safe(fn: () => void): void {
    // sound must never take the game down, whatever the browser does
    try { fn(); } catch (e) { if (this.opt.createContext) console.warn('audio', e); }
  }
  private glide(p: AudioParam, v: number, tau: number): void {
    const t = this.g!.ctx.currentTime;
    p.cancelScheduledValues(t);
    if (tau <= 0) p.setValueAtTime(v, t);
    else { p.setValueAtTime(p.value, t); p.setTargetAtTime(v, t, tau); }
  }
  private applyVolume(tau: number): void {
    if (!this.g) return;
    this.glide(this.g.master.gain, this.vol.master ** 1.6, tau);
    this.glide(this.g.music.gain, this.vol.music ** 1.6 * 0.4, tau);
  }
  private resume(): void {
    if (this.sleep) { clearTimeout(this.sleep); this.sleep = null; }
    const c = this.g?.ctx;
    if (c && c.state !== 'closed' && this.stalled(c)) void c.resume().catch(() => undefined);
  }
  private sleepIn(ms: number): void {
    if (this.sleep) clearTimeout(this.sleep);
    this.sleep = setTimeout(() => {
      this.sleep = null;
      const c = this.g?.ctx;
      if (this.paused && c && !this.offline(c)) void (c as AudioContext).suspend().catch(() => undefined);
    }, ms);
  }
  /** menu clicks stay audible in the pause menu: wake the context for a moment, the world bus is muted */
  private uiBlip(): void { this.resume(); this.sleepIn(1500); }
  private startTimer(): void {
    if (this.timer || !this.g || this.paused || this.offline(this.g.ctx)) return;
    this.timer = setInterval(() => this.safe(() => {
      const g = this.g;
      if (!g || g.ctx.state !== 'running') return;
      this.updateLoops();
      this.pump(g.ctx.currentTime + LOOKAHEAD);
    }), 200);
    (this.timer as { unref?: () => void }).unref?.();
  }
  private stopTimer(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  // ───────────── buffers ─────────────
  private readonly raws = new Map<Key, Sample>();
  private upload(id: string, s: Sample): AudioBuffer {
    const b = this.g!.ctx.createBuffer(s.ch.length, s.ch[0]!.length, s.sr);
    s.ch.forEach((d, i) => b.copyToChannel(d, i));
    this.buffers.set(id, b);
    return b;
  }
  private buffer(k: Key): AudioBuffer {
    const b = this.buffers.get(k);
    if (b) return b;
    const s = this.raws.get(k) ?? bake(k);
    this.raws.delete(k);
    return this.upload(k, s);
  }
  private variant(id: string, n: number): number {
    if (n < 2) return 0;
    const v = ((this.lastVariant.get(id) ?? 0) + 1 + Math.floor(this.r() * (n - 1))) % n; // never twice in a row
    this.lastVariant.set(id, v);
    return v;
  }

  // ───────────── one-shots ─────────────
  private voice(key: Key, o: { level: number; rate: number; wet: number; ref: number; bus: AudioNode; at?: Vector3 | undefined; lowpass?: number; pan?: number; when?: number; layer?: Layer }): void {
    const { ctx, send } = this.g!;
    const src = ctx.createBufferSource();
    src.buffer = this.buffer(key);
    src.playbackRate.value = o.rate;
    const out = ctx.createGain();
    out.gain.value = o.level;
    const nodes: AudioNode[] = [src, out];
    let head: AudioNode = src;
    if (o.lowpass) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = o.lowpass; f.Q.value = 0.4;
      head.connect(f); nodes.push(f); head = f;
    }
    head.connect(out);
    let wet = o.wet;
    if (o.at && Number.isFinite(o.at.x + o.at.y + o.at.z)) {
      const p = this.panner('equalpower', o.ref, 1.1);
      this.place(p, o.at);
      out.connect(p); p.connect(o.bus); nodes.push(p);
      wet *= Math.sqrt(this.falloff(o.at, o.ref, 1.1)); // the room carries further than the direct sound
    } else if (o.pan !== undefined && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      out.connect(p); p.connect(o.bus); nodes.push(p);
    } else out.connect(o.bus);
    if (wet > 0.004) {
      const w = ctx.createGain();
      w.gain.value = wet;
      out.connect(w); w.connect(send); nodes.push(w);
    }
    const { layer } = o; // scheduled ambience belongs to its zone and does not eat the sfx voice budget
    if (layer) layer.notes.add(src); else this.voices++;
    src.onended = () => {
      if (layer) layer.notes.delete(src); else this.voices--;
      src.onended = null;
      for (const n of nodes) n.disconnect();
    };
    src.start(o.when ?? 0);
  }
  private duckMusic(sec: number): void {
    const g = this.g!, t = g.ctx.currentTime;
    this.duckUntil = Math.max(this.duckUntil, t + sec * 0.8);
    const p = g.duck.gain;
    p.cancelScheduledValues(t);
    p.setValueAtTime(p.value, t);
    p.setTargetAtTime(0.12, t, 0.08);
    p.setTargetAtTime(1, this.duckUntil, 1.1);
  }

  // ───────────── space ─────────────
  // Babylon is left-handed, Web Audio right-handed: mirroring z keeps left and right correct.
  private place(p: PannerNode, at: P3): void {
    if (p.positionX) { p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = -at.z; }
    else p.setPosition(at.x, at.y, -at.z);
  }
  private panner(model: PanningModelType, ref: number, rolloff: number): PannerNode {
    const p = this.g!.ctx.createPanner();
    p.panningModel = model; p.distanceModel = 'inverse';
    p.refDistance = ref; p.rolloffFactor = rolloff; p.maxDistance = 400;
    return p;
  }
  private falloff(at: P3, ref: number, rolloff: number): number {
    const d = Math.hypot(at.x - this.ear.x, at.y - this.ear.y, at.z - this.ear.z);
    return ref / (ref + rolloff * (Math.max(d, ref) - ref));
  }
  private applyListener(): void {
    const l = this.g!.ctx.listener, { ear, look } = this;
    if (l.positionX) {
      l.positionX.value = ear.x; l.positionY.value = ear.y; l.positionZ.value = -ear.z;
      l.forwardX.value = look.x; l.forwardY.value = look.y; l.forwardZ.value = -look.z;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else {
      l.setPosition(ear.x, ear.y, -ear.z);
      l.setOrientation(look.x, look.y, -look.z, 0, 1, 0);
    }
  }

  // ───────────── loops ─────────────
  /** Only the loudest loops at the listener are rendered; the rest cost nothing. */
  private updateLoops(): void {
    if (!this.g) return;
    const loud: { l: Loop; v: number }[] = [];
    for (const l of this.loops) {
      const def = LOOPS[l.kind];
      const level = this.reach(l), v = level * this.falloff(l.pos, l.ref, def.rolloff) * 10 ** ((def.db + 26) / 20);
      if (l.live && Math.abs(level - l.live.level) > 0.01) { l.live.level = level; this.glide(l.live.out.gain, level, 0.12); }
      if (v > (l.live ? HEAR * 0.7 : HEAR)) loud.push({ l, v: l.live ? v * 1.25 : v }); // hysteresis
      else this.stopLoop(l, 0.5);
    }
    loud.sort((a, b) => b.v - a.v);
    let hrtf = 0;
    for (const { l } of loud) if (l.live?.hrtf) hrtf++;
    loud.forEach(({ l }, i) => {
      if (i >= MAX_LOOPS) this.stopLoop(l, 0.5);
      else if (!l.live && this.ready(`loop:${l.kind}`)) this.startLoop(l, LOOPS[l.kind].hrtf && hrtf++ < MAX_HRTF);
    });
  }
  /** inverse distance never reaches silence, so loops fade out between 9 and 14 reference distances: rock and corners do the rest */
  private reach(l: Loop): number {
    const d = Math.hypot(l.pos.x - this.ear.x, l.pos.y - this.ear.y, l.pos.z - this.ear.z) / l.ref;
    return l.gain * Math.min(1, Math.max(0, (14 - d) / 5));
  }
  private startLoop(l: Loop, hrtf: boolean): void {
    const { ctx, sfx, send } = this.g!, def = LOOPS[l.kind], t = ctx.currentTime;
    const buf = this.buffer(`loop:${l.kind}`), out = ctx.createGain(), wet = ctx.createGain();
    const pan = this.panner(hrtf ? 'HRTF' : 'equalpower', l.ref, def.rolloff);
    this.place(pan, l.pos);
    out.gain.setValueAtTime(0, t);
    const level = this.reach(l);
    out.gain.setTargetAtTime(level, t, 0.25);
    const mix = ctx.createGain();
    mix.gain.value = 1 / Math.sqrt(def.layers.length);
    const src = def.layers.map((rate) => {
      const s = ctx.createBufferSource();
      s.buffer = buf; s.loop = true;
      s.playbackRate.value = rate * range(this.r, 0.985, 1.015);
      s.connect(mix);
      s.start(t, this.r() * buf.duration);
      return s;
    });
    wet.gain.value = def.wet;
    mix.connect(out); out.connect(pan); pan.connect(sfx); pan.connect(wet); wet.connect(send);
    l.live = { out, pan, src, nodes: [...src, mix, out, pan, wet], hrtf, level };
  }
  private stopLoop(l: Loop, fade: number): void {
    const v = l.live;
    if (!v) return;
    l.live = null;
    this.glide(v.out.gain, 0, fade / 4);
    const end = this.g!.ctx.currentTime + fade;
    v.src[0]!.onended = () => { for (const n of v.nodes) n.disconnect(); };
    for (const s of v.src) s.stop(end);
  }

  // ───────────── zones, ambience, music ─────────────
  private enterZone(z: ZoneId | 0, fade: number): void {
    this.zone = z;
    const g = this.g!, { ctx } = g, t = ctx.currentTime;
    this.enterRoom();
    const old = this.layer;
    if (old) {
      this.glide(old.out.gain, 0, fade / 4);
      this.glide(old.amb.gain, 0, fade / 4);
      const end = t + fade * 1.4;
      for (const n of [...old.notes, ...old.beds]) n.stop(end);
      this.later(fade * 1.4 + 0.3, () => { old.out.disconnect(); old.amb.disconnect(); });
    }
    const p = piece(z), out = ctx.createGain(), amb = ctx.createGain();
    out.connect(g.music); out.connect(g.echo); amb.connect(g.amb);
    amb.gain.setValueAtTime(0, t);
    amb.gain.linearRampToValueAtTime(p.bedGain, t + fade);
    this.layer = { zone: z, piece: p, out, amb, beds: [], bar: 0, next: t + (old ? fade * 0.6 : 0.25), notes: new Set() };
  }
  /** reverb: the old room keeps ringing while the new one fades in */
  private enterRoom(): void {
    const g = this.g!, { ctx } = g, z = this.zone, t = ctx.currentTime, key: Key = `ir:${z}:${ctx.sampleRate}`, old = this.verb;
    if (old?.zone === z || !this.ready(key)) return;
    const node = ctx.createConvolver(), gain = ctx.createGain();
    node.buffer = this.buffer(key);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(SPACES[z].wet, t + (old ? 1.2 : 0.02));
    g.send.connect(node); node.connect(gain); gain.connect(g.world);
    const nodes: AudioNode[] = [node, gain], { ring } = SPACES[z];
    if (ring) {
      const d = ctx.createDelay(1), lp = ctx.createBiquadFilter(), fb = ctx.createGain();
      d.delayTime.value = ring; lp.type = 'lowpass'; lp.frequency.value = SPACES[z].lo * 3; lp.Q.value = 0; fb.gain.value = ringGain(SPACES[z]);
      node.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); fb.connect(gain);
      nodes.push(d, lp, fb);
    }
    this.verb = { zone: z, node, gain, nodes };
    if (!old) return;
    this.glide(old.gain.gain, 0, 0.5);
    this.later(3, () => { g.send.disconnect(old.node); for (const n of old.nodes) n.disconnect(); });
  }
  private startBed(l: Layer): void {
    const key: Key = `bed:${l.piece.bed}`;
    if (l.beds.length || !this.ready(key)) return;
    const { ctx } = this.g!, bed = this.buffer(key);
    l.beds = BED_RATES.map((rate) => {
      const s = ctx.createBufferSource();
      s.buffer = bed; s.loop = true; s.playbackRate.value = rate;
      s.connect(l.amb);
      s.start(0, this.r() * bed.duration);
      s.onended = () => s.disconnect();
      return s;
    });
  }
  /** cleanup on the audio clock, so it also waits while the game is paused */
  private later(sec: number, fn: () => void): void {
    const { ctx } = this.g!, s = ctx.createBufferSource();
    s.buffer = this.buffers.get('silence') ?? this.upload('silence', { ch: [new Float32Array(64)], sr: 8000 });
    s.loop = true;
    s.connect(this.g!.world);
    s.onended = () => { s.disconnect(); this.safe(fn); };
    s.start();
    s.stop(ctx.currentTime + sec);
  }
  private note(name: InstrumentName, m: number, t: number, vel: number, o: NoteOpt = {}): void {
    const l = this.layer!, { ctx } = this.g!;
    const base = nearestBase(name, m);
    const src = ctx.createBufferSource(), env = ctx.createGain();
    src.buffer = this.buffer(`inst:${name}:${base}`);
    src.playbackRate.value = 2 ** ((m - base) / 12);
    src.connect(env);
    const nodes: AudioNode[] = [src, env];
    if (o.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      env.connect(p); p.connect(l.out); nodes.push(p);
    } else env.connect(l.out);
    if (isSustained(name)) {
      const a = o.attack ?? 0.05, rel = o.release ?? 0.5, end = t + Math.max(a, o.dur ?? 1);
      src.loop = true;
      src.loopStart = LOOP_FROM[name] ?? 0;
      src.loopEnd = src.buffer.duration;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(vel, t + a);
      env.gain.setValueAtTime(vel, end);
      env.gain.linearRampToValueAtTime(0, end + rel);
      // pads enter at a random place of the ensemble; the flute needs its breath onset
      src.start(t, name === 'flute' ? 0 : this.r() * src.buffer.duration);
      src.stop(end + rel + 0.05);
    } else {
      env.gain.value = vel;
      src.start(t);
    }
    l.notes.add(src);
    src.onended = () => { l.notes.delete(src); src.onended = null; for (const n of nodes) n.disconnect(); };
  }
  private detail(d: Detail, t: number, vel: number): void {
    const l = this.layer!, wet = d === 'drip' ? 0.9 : 0.4;
    this.voice(`det:${d}:${this.variant(d, DETAILS[d].n)}`, { level: vel, rate: range(this.r, 0.85, 1.15), wet: wet * vel, ref: 5, bus: l.amb, pan: range(this.r, -0.8, 0.8), when: t, layer: l });
  }
}
const BED_RATES = [0.92, 1.08] as const;
