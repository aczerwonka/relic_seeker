import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { LoopKind, Sfx, ZoneId } from '../../src/core/contracts';
import { AudioEngine } from '../../src/core/AudioEngine';
import { loudness } from '../../src/core/audio/dsp';
import { PALETTE, type Player, piece } from '../../src/core/audio/music';
import { LOOPS, SFX_NAMES, SURFACES, allKeys, bake } from '../../src/core/audio/sfx';

vi.setConfig({ testTimeout: 60000 }); // baking is CPU work, the default 5 s is too tight on a busy box
const at = (x: number, y = 0, z = 0): Vector3 => new Vector3(x, y, z);

/** Just enough Web Audio to run the engine: a clock, sources that end, and a count of live connections. */
class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state = 'suspended';
  destination = this.node();
  links = 0;
  sources = new Set<{ stopAt: number; onended: (() => void) | null }>();
  started = 0;
  param(value = 0) {
    const p = {
      value, setValueAtTime: (v: number) => { p.value = v; return p; }, linearRampToValueAtTime: (v: number) => { p.value = v; return p; },
      setTargetAtTime: (v: number) => { p.value = v; return p; }, cancelScheduledValues: () => p,
    };
    return p;
  }
  node(extra: object = {}) {
    let out = 0;
    return { connect: () => { out++; this.links++; }, disconnect: () => { this.links -= out; out = 0; }, ...extra };
  }
  listener = Object.fromEntries(['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'].map((k) => [k, this.param()]));
  createGain() { return this.node({ gain: this.param(1) }); }
  createWaveShaper() { return this.node({ curve: null }); }
  createConvolver() { return this.node({ buffer: null }); }
  createChannelMerger() { return this.node(); }
  createDelay() { return this.node({ delayTime: this.param() }); }
  createStereoPanner() { return this.node({ pan: this.param() }); }
  createBiquadFilter() { return this.node({ frequency: this.param(), Q: this.param() }); }
  createDynamicsCompressor() { return this.node({ threshold: this.param(), knee: this.param(), ratio: this.param(), attack: this.param(), release: this.param() }); }
  createPanner() { return this.node({ positionX: this.param(), positionY: this.param(), positionZ: this.param() }); }
  createBuffer(_c: number, length: number, sr: number) { return { length, duration: length / sr, copyToChannel: () => undefined }; }
  createBufferSource() {
    const s = Object.assign(this.node(), {
      buffer: null as { duration: number } | null, loop: false, playbackRate: this.param(1), stopAt: Infinity, onended: null as (() => void) | null,
      start: (t = 0) => { this.started++; this.sources.add(s); if (!s.loop) s.stopAt = Math.max(t, this.currentTime) + s.buffer!.duration; },
      stop: (t = 0) => { s.stopAt = Math.max(t, this.currentTime); },
    });
    return s;
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  advance(sec: number) {
    this.currentTime += sec;
    for (const s of [...this.sources]) if (s.stopAt <= this.currentTime) { this.sources.delete(s); s.onended?.(); }
  }
}
function setup() {
  const ctx = new FakeContext();
  const e = new AudioEngine({ createContext: () => ctx as unknown as AudioContext });
  vi.spyOn(e, 'prepare').mockResolvedValue(); // buffers are baked on demand here
  return { ctx, e };
}

describe('without Web Audio (Node)', () => {
  it('accepts every call before and after unlock', () => {
    const e = new AudioEngine();
    const all = () => {
      for (const s of SFX_NAMES) e.play(s, at(1), 0.5);
      for (const s of SURFACES) e.step(s, 5);
      const l = e.loop('fire', at(1));
      l.setGain(0.4); l.move(at(2)); l.stop(); l.stop();
      e.setZone(2); e.setListener(at(0), at(0, 0, 1)); e.setVolume(0.5, 0.5); e.suspend(true); e.suspend(false);
      e.pump(5);
    };
    expect(all).not.toThrow();
    expect(() => e.unlock()).not.toThrow();
    expect(all).not.toThrow();
    e.dispose();
  });
  it('survives a browser that refuses to create a context', () => {
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no audio device'); } });
    const e = new AudioEngine();
    expect(() => { e.unlock(); e.play('shot'); }).not.toThrow();
    vi.unstubAllGlobals();
  });
});

describe('with a fake context', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('creates the context only on unlock, once', () => {
    const ctx = new FakeContext(), make = vi.fn(() => ctx as unknown as AudioContext);
    const e = new AudioEngine({ createContext: make });
    vi.spyOn(e, 'prepare').mockResolvedValue();
    e.setZone(1); e.play('shot');
    expect(make).not.toHaveBeenCalled();
    e.unlock(); e.unlock();
    expect(make).toHaveBeenCalledTimes(1);
    expect(ctx.state).toBe('running');
    e.dispose();
  });
  it('starts loops requested before unlock, skips stopped, silent and distant ones', () => {
    const { ctx, e } = setup();
    e.loop('fire', at(1));
    e.loop('fire', at(2)).stop();
    e.loop('fire', at(500));
    const silent = e.loop('gears', at(1), 0);
    e.unlock();
    expect(e.stats.loops).toBe(1);
    silent.setGain(1);
    expect(e.stats.loops).toBe(2);
    e.setListener(at(500), at(0, 0, 1)); // walk away: near ones sleep, the far one wakes up
    vi.advanceTimersByTime(250);
    expect(e.stats.loops).toBe(1);
    ctx.advance(1);
    e.dispose();
  });
  it('limits simultaneous loops and identical effects', () => {
    const { e } = setup();
    for (let i = 0; i < 30; i++) e.loop('fire', at(i / 10));
    e.unlock();
    expect(e.stats.loops).toBe(10);
    for (let i = 0; i < 20; i++) e.play('uiMove');
    expect(e.stats.voices).toBe(6);
    e.dispose();
  });
  it('releases every node of finished sounds', () => {
    const { ctx, e } = setup();
    e.unlock();
    const base = ctx.links;
    for (let i = 0; i < 4; i++) { e.play('land', at(3)); e.step('stone', 4); }
    expect(ctx.links).toBeGreaterThan(base);
    const l = e.loop('beamHum', at(1));
    l.stop();
    ctx.advance(3);
    expect(e.stats.voices).toBe(0);
    expect(ctx.links).toBe(base);
    e.dispose();
  });
  it('zone changes do not accumulate nodes', () => {
    const { ctx, e } = setup();
    e.unlock();
    const settle = () => { for (let i = 0; i < 80; i++) { ctx.advance(0.25); vi.advanceTimersByTime(200); } };
    for (const z of [1, 2, 3, 4, 5, 6, 7, 8] as ZoneId[]) { e.setZone(z); settle(); }
    const first = ctx.links;
    for (let k = 0; k < 4; k++) for (const z of [1, 2, 3, 4, 5, 6, 7, 8] as ZoneId[]) { e.setZone(z); settle(); }
    expect(ctx.links).toBeLessThan(first + 60); // only the notes currently ringing may differ
    e.dispose();
  });
  it('pause suspends the context, menu clicks wake it briefly', () => {
    const { ctx, e } = setup();
    e.unlock();
    e.suspend(true);
    expect(ctx.state).toBe('running'); // fading
    vi.advanceTimersByTime(300);
    expect(ctx.state).toBe('suspended');
    e.play('shot');
    expect(e.stats.voices).toBe(0);
    e.play('uiMove');
    expect(ctx.state).toBe('running');
    vi.advanceTimersByTime(2000);
    expect(ctx.state).toBe('suspended');
    e.suspend(false);
    vi.advanceTimersByTime(2000);
    expect(ctx.state).toBe('running');
    e.dispose();
  });
  it('mirrors z for the right-handed Web Audio space and ignores NaN', () => {
    const { ctx, e } = setup();
    e.unlock();
    e.setListener(at(1, 2, 3), at(0, 0, 1));
    e.setListener(at(NaN), at(0, 0, 1));
    expect([ctx.listener.positionX!.value, ctx.listener.positionZ!.value, ctx.listener.forwardZ!.value]).toEqual([1, -3, -1]);
    e.dispose();
  });
});

describe('synthesis', () => {
  it('bakes clean, audible buffers', () => {
    const keys = allKeys().filter((k) => k.endsWith(':0') || k.startsWith('loop'));
    expect(keys.length).toBeGreaterThan(40);
    for (const k of keys) {
      const s = bake(k);
      let peak = 0, bad = 0;
      for (const d of s.ch) for (const x of d) { if (!Number.isFinite(x)) bad++; peak = Math.max(peak, Math.abs(x)); }
      expect(bad, k).toBe(0);
      expect(peak, k).toBeGreaterThan(0.01);
      expect(peak, k).toBeLessThan(0.96);
      expect(loudness(s), k).toBeGreaterThan(0.002);
    }
  });
  it('is deterministic and loops without a seam', () => {
    expect(bake('step:stone:1').ch[0]).toEqual(bake('step:stone:1').ch[0]);
    for (const k of Object.keys(LOOPS) as LoopKind[]) {
      const d = bake(`loop:${k}`).ch[0]!;
      let max = 0;
      for (let i = 1; i < d.length; i++) max = Math.max(max, Math.abs(d[i]! - d[i - 1]!));
      expect(Math.abs(d[0]! - d[d.length - 1]!), k).toBeLessThanOrEqual(max);
    }
  });
  it('music stays inside its bar, palette and a sane register', () => {
    for (const z of [0, 1, 2, 3, 4, 5, 6, 7, 8] as const) {
      const p = piece(z);
      let n = 0;
      const pl: Player = { detail: () => undefined, note: (i, m, t, v) => {
        n++;
        expect(PALETTE[z]).toContain(i);
        expect(m).toBeGreaterThan(24); expect(m).toBeLessThan(100);
        expect(t).toBeGreaterThanOrEqual(0); expect(t).toBeLessThan(p.bar * 1.01);
        expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(0.8);
      } };
      let seed = 1;
      const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let bar = 0; bar < p.play; bar++) p.write(pl, bar, 0, r);
      expect(n / p.play).toBeLessThan(40);
      expect(p.rest * p.bar).toBeGreaterThan(10);
    }
  });
  it('knows every sfx of the contract', () => {
    const some: Sfx[] = ['jump', 'gateOpen', 'victory', 'uiSelect', 'bell0', 'bell3'];
    expect(SFX_NAMES).toHaveLength(43);
    expect(SFX_NAMES).toEqual(expect.arrayContaining(some));
  });
});
