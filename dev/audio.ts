import type { LoopKind, Sfx, Surface, ZoneId } from '../src/core/contracts';
import { AudioEngine } from '../src/core/AudioEngine';
import { bake, allKeys, LOOPS, SFX_NAMES, SURFACES } from '../src/core/audio/sfx';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

const ui = document.getElementById('ui')!, live = new AudioEngine();
const row = (title: string, names: readonly (string | number)[], fn: (n: never) => void): void => {
  const d = ui.appendChild(document.createElement('div'));
  d.append(title);
  for (const n of names) {
    const b = d.appendChild(document.createElement('button'));
    b.textContent = String(n);
    b.onclick = () => { live.unlock(); fn(n as never); };
  }
};
const running = new Map<LoopKind, { stop(): void }>();
row('sfx', SFX_NAMES, (s: Sfx) => live.play(s));
row('step', SURFACES, (s: Surface) => { for (let i = 0; i < 6; i++) setTimeout(() => live.step(s, 1.5 + i), i * 330); });
row('loop', Object.keys(LOOPS), (k: LoopKind) => { const r = running.get(k); if (r) { r.stop(); running.delete(k); } else running.set(k, live.loop(k, new Vector3(2, 0, 3))); });
row('zone', [0, 1, 2, 3, 4, 5], (z: ZoneId | 0) => live.setZone(z));
row('pause', ['on', 'off'], (s: string) => live.suspend(s === 'on'));

interface Stat { name: string; dur: number; peak: number; rms: number; loud: number; nan: boolean; clicks: number; lr: number }
const RATE = 48000;
/** renders through the complete engine graph, master limiter included */
async function render(sec: number, drive: (e: AudioEngine) => void): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, sec * RATE, RATE);
  const e = new AudioEngine({ createContext: () => ctx });
  drive(e);
  return ctx.startRendering();
}
function stat(name: string, b: AudioBuffer): Stat {
  const L = b.getChannelData(0), R = b.getChannelData(1);
  let peak = 0, sum = 0, nan = false, best = 0, acc = 0, last = 0, clicks = 0, l2 = 0, r2 = 0, n = 0;
  const win = 4800;
  for (let i = 0; i < L.length; i++) {
    const a = L[i]!, c = R[i]!, p = (a * a + c * c) / 2;
    if (!Number.isFinite(a + c)) nan = true;
    peak = Math.max(peak, Math.abs(a), Math.abs(c));
    if (Math.max(Math.abs(a), Math.abs(c)) > 0.001) last = i;
    if (i && Math.abs(a - L[i - 1]!) > 0.6) clicks++;
    sum += p; acc += p; l2 += a * a; r2 += c * c;
    if (++n === win) { best = Math.max(best, acc / win); acc = n = 0; }
  }
  const db = (x: number): number => +(10 * Math.log10(x + 1e-12)).toFixed(1);
  return { name, dur: +(last / RATE).toFixed(2), peak: +peak.toFixed(3), rms: db(sum / L.length), loud: db(best), nan, clicks, lr: +(db(l2) - db(r2)).toFixed(1) };
}
function mute(e: AudioEngine): void { // sfx alone: no zone ambience
  const g = (e as unknown as { g: { amb: GainNode } }).g;
  g.amb.gain.value = 0;
}
const at = (x: number, z: number): Vector3 => new Vector3(x, 0, z);
const kept = new Map<string, AudioBuffer>();
Object.assign(window, {
  async sfxStats(): Promise<Stat[]> {
    const out: Stat[] = [];
    for (const s of SFX_NAMES) { const b = await render(s === 'victory' ? 15 : 6, (e) => { e.setZone(1); e.unlock(); mute(e); e.play(s); }); kept.set(s, b); out.push(stat(s, b)); }
    for (const s of SURFACES) for (const v of [1.8, 7.2]) { const b = await render(2, (e) => { e.setZone(1); e.unlock(); mute(e); e.step(s, v); }); kept.set(s + v, b); out.push(stat(`step ${s} ${v}`, b)); }
    return out;
  },
  async loopStats(): Promise<Stat[]> {
    const out: Stat[] = [];
    for (const k of Object.keys(LOOPS) as LoopKind[]) { const b = await render(12, (e) => { e.setZone(1); e.loop(k, at(0, 2)); e.unlock(); mute(e); }); kept.set(k, b); out.push(stat(k, b)); }
    return out;
  },
  async musicStats(): Promise<Stat[]> {
    const out: Stat[] = [];
    for (const z of [0, 1, 2, 3, 4, 5] as const) { const b = await render(60, (e) => { e.setZone(z); e.unlock(); e.pump(60); }); kept.set('zone' + z, b); out.push(stat('zone' + z, b)); }
    return out;
  },
  async specials(): Promise<Record<string, Stat>> {
    return {
      right: stat('right', await render(1, (e) => { e.unlock(); mute(e); e.setListener(at(0, 0), at(0, 1)); e.play('uiSelect'); e.play('lever', at(6, 0)); })),
      rightFacingBack: stat('back', await render(1, (e) => { e.unlock(); mute(e); e.setListener(at(0, 0), at(0, -1)); e.play('lever', at(6, 0)); })),
      far: stat('far', await render(2, (e) => { e.unlock(); mute(e); e.play('lever', at(0, 80)); })),
      chaos: stat('chaos', await render(5, (e) => {
        e.setZone(3); for (let i = 0; i < 20; i++) e.loop('fire', at(i, 2)); e.loop('waterfall', at(1, 1)); e.unlock(); e.pump(5);
        for (let i = 0; i < 12; i++) { e.play('shot'); e.play('gateOpen'); e.play('crystalBreak'); e.play('chainDrop'); }
      })),
    };
  },
  /** seconds until the reverb of a shot has dropped by 60 dB */
  async rt60(): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const z of [1, 2, 3, 4, 5] as const) {
      const d = (await render(6, (e) => { e.setZone(z); e.unlock(); mute(e); e.play('shot'); })).getChannelData(0), w = 4800, lv: number[] = [];
      for (let i = 0; i + w <= d.length; i += w) { let a = 0; for (let j = 0; j < w; j++) a += d[i + j]! ** 2; lv.push(10 * Math.log10(a / w + 1e-14)); }
      const top = Math.max(...lv);
      out['zone' + z] = lv.findLastIndex((v) => v > top - 60) / 10;
    }
    return out;
  },
  bakeTimes(): { key: string; ms: number }[] {
    return allKeys().map((k) => { const t = performance.now(); bake(k); return { key: k, ms: Math.round(performance.now() - t) }; });
  },
  /** log-frequency spectrograms of the kept renders */
  draw(names: string[], sec: number): void {
    document.getElementById('spec')?.remove();
    const W = 300, H = 128, cols = 4, c = document.createElement('canvas');
    c.id = 'spec'; c.width = W * cols; c.height = (H + 16) * Math.ceil(names.length / cols);
    document.body.replaceChildren(c);
    const g = c.getContext('2d')!, N = 2048, re = new Float32Array(N), im = new Float32Array(N);
    names.forEach((name, k) => {
      const b = kept.get(name)!, d = b.getChannelData(0), x0 = (k % cols) * W, y0 = Math.floor(k / cols) * (H + 16) + 14;
      const img = g.createImageData(W - 4, H), len = Math.min(sec, b.duration) * RATE;
      for (let x = 0; x < W - 4; x++) {
        const s = Math.floor((x / (W - 4)) * len);
        for (let i = 0; i < N; i++) { re[i] = (d[s + i - N / 2] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); im[i] = 0; }
        fft(re, im);
        for (let y = 0; y < H; y++) {
          const f = 30 * (16000 / 30) ** (1 - y / H), q = Math.max(1, Math.round((f * N) / RATE));
          const v = Math.max(0, Math.min(1, (20 * Math.log10(Math.hypot(re[q]!, im[q]!) / N * 4 + 1e-9) + 90) / 75)), o = (y * (W - 4) + x) * 4;
          img.data[o] = 255 * Math.min(1, v * 1.6); img.data[o + 1] = 255 * v * v; img.data[o + 2] = 120 * Math.sin(v * 3.14); img.data[o + 3] = 255;
        }
      }
      g.putImageData(img, x0, y0);
      g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.fillText(name, x0 + 2, y0 - 3);
    });
  },
});
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let l = 2; l <= n; l <<= 1) for (let i = 0; i < n; i += l) for (let k = 0; k < l / 2; k++) {
    const a = (-2 * Math.PI * k) / l, c = Math.cos(a), s = Math.sin(a), p = i + k, q = p + l / 2;
    const x = re[q]! * c - im[q]! * s, y = re[q]! * s + im[q]! * c;
    re[q] = re[p]! - x; im[q] = im[p]! - y; re[p] = re[p]! + x; im[p] = im[p]! + y;
  }
}
Object.assign(window, { ready: true, live });
