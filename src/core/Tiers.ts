/** Graphics levels and the memory of what this machine survived. */
import type { Quality } from './contracts';

export interface Tier {
  /** px of the seven big surfaces / of the rest */
  key: number; tex: number;
  /** highest render height */
  height: number;
  shadow: number; cascades: number; shadowFar: number;
  lights: number;
  /** share of grass blades and tufts, and how far they are drawn */
  grass: number; far: number;
  bloom: boolean;
  /** samples of ambient occlusion per pixel, 0 = off: it takes 15-25 % of a balanced frame on a weak GPU */
  ao: number;
  /** small textures of the heroine */
  lite: boolean;
  /** short shaders: stone without relief, puddles and close-up grain. For consoles, where every shader is translated at start */
  simple: boolean;
  particles: number;
}
export const TIERS: Record<Quality, Tier> = {
  mini: { key: 256, tex: 256, height: 720, shadow: 512, cascades: 2, shadowFar: 26, lights: 2, grass: 0.12, far: 0.4, bloom: false, ao: 0, lite: true, simple: true, particles: 0.3 },
  safe: { key: 256, tex: 256, height: 720, shadow: 512, cascades: 2, shadowFar: 32, lights: 2, grass: 0.2, far: 0.45, bloom: false, ao: 0, lite: true, simple: false, particles: 0.4 },
  low: { key: 512, tex: 256, height: 900, shadow: 1024, cascades: 2, shadowFar: 48, lights: 3, grass: 0.5, far: 0.7, bloom: true, ao: 0, lite: true, simple: false, particles: 0.7 },
  balanced: { key: 1024, tex: 512, height: 1080, shadow: 1024, cascades: 3, shadowFar: 70, lights: 4, grass: 1, far: 1, bloom: true, ao: 0, lite: false, simple: false, particles: 1 },
  ultra: { key: 1024, tex: 1024, height: 2160, shadow: 2048, cascades: 4, shadowFar: 110, lights: 6, grass: 1, far: 1, bloom: true, ao: 16, lite: false, simple: false, particles: 1.6 },
};
export const ORDER: readonly Quality[] = ['mini', 'safe', 'low', 'balanced', 'ultra'];
export const isQuality = (v: unknown): v is Quality => ORDER.includes(v as Quality);
export const lower = (q: Quality): Quality => ORDER[Math.max(0, ORDER.indexOf(q) - 1)];
export const cycle = (q: Quality, d = 1): Quality => ORDER[(ORDER.indexOf(q) + (d < 0 ? ORDER.length - 1 : 1)) % ORDER.length];
/** Edge on Xbox sends a plain Windows user agent, only the graphics driver gives the console away */
export const isConsole = (renderer: string, ua: string): boolean => /srakmd|xbox/i.test(renderer) || /xbox/i.test(ua);

interface Mem { booting: boolean; losses: number; at: number; /** steps below the lightest level */ bare?: number }
type Store = Pick<Storage, 'getItem' | 'setItem'> | null;
const KEY = 'relicseeker.gpu3'; // 3: earlier versions pushed consoles down for good, they start over
const WINDOW = 300_000;

export class GpuMemory {
  /** a machine seen for the first time */
  readonly fresh: boolean;
  /** the previous start died without a word: the browser or its GPU process went down */
  readonly died: boolean;
  private m: Mem = { booting: false, losses: 0, at: 0 };
  constructor(private store: Store) {
    let raw: string | null = null;
    try { raw = store?.getItem(KEY) ?? null; const d = JSON.parse(raw ?? '{}') as Partial<Mem>; this.m = { booting: d.booting === true, losses: Number(d.losses) || 0, at: Number(d.at) || 0, bare: d.bare }; } catch { /* unreadable: start over */ }
    this.fresh = raw === null;
    this.died = this.m.booting;
  }
  private save(): void { try { this.store?.setItem(KEY, JSON.stringify(this.m)); } catch { /* private mode */ } }
  booting(on: boolean): void { this.m.booting = on; this.save(); }
  /** how much is cut from the lightest level after it failed too, 0..3 */
  get bare(): number { return Math.min(3, Math.max(0, Number(this.m.bare) || 0)); }
  /** older versions did not write it: their failures say nothing about this one */
  get known(): boolean { return this.m.bare !== undefined; }
  sink(to = this.bare + 1): void { this.m.bare = Math.min(3, to); this.save(); }
  /** it has run well for a while: the next start may try a little more again */
  rise(): void { if (this.bare) this.m.bare = this.bare - 1; this.m.losses = 0; this.save(); }
  /** counts failures that follow each other within five minutes */
  lost(now: number): number {
    this.m = { ...this.m, booting: false, losses: now - this.m.at < WINDOW ? this.m.losses + 1 : 1, at: now };
    this.save();
    return this.m.losses;
  }
}
/** The lightest level failed on this machine: fewer lights and particles, then no shadows, resolution last. Lasts until `rise`. */
export function strip(t: Tier, bare: number): void {
  if (bare < 1) return;
  if (bare > 2) t.height = 540;
  t.grass = 0.04; t.particles = 0.15; t.lights = 1;
  if (bare > 1) t.shadow = 0;
}
export function startQuality(q: Quality, mem: { fresh: boolean; died: boolean }, console: boolean, handheld = false): Quality {
  if (mem.died) return lower(q);
  if (mem.fresh && console) return 'mini';
  return mem.fresh && handheld && ORDER.indexOf(q) > ORDER.indexOf('low') ? 'low' : q;
}
