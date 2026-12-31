// Procedural, tileable PBR texture sets. One tile = 4 m of world. Pure typed-array work; only `relief` uses a canvas for its motifs.
import { TIERS } from '../core/Tiers';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Scene } from '@babylonjs/core/scene';
import type { MatName, Quality } from '../core/contracts';

export interface TexSet { albedo: Texture; normal: Texture; orm: Texture }

export const MAT_NAMES: readonly MatName[] = [
  'sandstone', 'paving', 'cliff', 'caveRock', 'wetStone', 'templeStone', 'templeFloor', 'relief', 'sanctum',
  'mossStone', 'gold', 'bronze', 'iron', 'steel', 'wood', 'leaf', 'dirt', 'ashlar', 'bark', 'moss', 'sand', 'glyphs',
];
/** Small-scale surfaces stay at 512 in ultra as well (they are repeated more densely). */
const SMALL = new Set<MatName>(['gold', 'bronze', 'iron', 'steel', 'dirt', 'bark']);
/** What the eye rests on is always sharp: 256 px per metre. */
const KEY = new Set<MatName>(['leaf', 'ashlar', 'paving', 'cliff', 'caveRock', 'moss', 'templeFloor', 'sand', 'glyphs']);

type Job = MatName | 'noise' | 'detail';
/** paints textures off the main thread, on as many cores as are free */
class PaintPool {
  private readonly workers: Worker[] = [];
  private readonly idle: Worker[] = [];
  private readonly queue: { name: Job; n: number; done: (p: PixelSet) => void; fail: (e: unknown) => void }[] = [];
  constructor(most: number) {
    const n = Math.max(1, Math.min(most, (navigator.hardwareConcurrency || 4) - 1));
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./texture.worker.ts', import.meta.url), { type: 'module' });
      this.workers.push(w); this.idle.push(w);
    }
  }
  run(name: Job, n: number): Promise<PixelSet> {
    return new Promise((done, fail) => { this.queue.push({ name, n, done, fail }); this.pump(); });
  }
  private pump(): void {
    while (this.idle.length && this.queue.length) {
      const w = this.idle.pop()!, j = this.queue.shift()!;
      w.onmessage = (e: MessageEvent<{ px: PixelSet }>) => { this.idle.push(w); this.pump(); j.done(e.data.px); };
      w.onerror = (e) => { this.idle.push(w); this.pump(); j.fail(new Error(e.message)); };
      w.postMessage({ id: 0, name: j.name, n: j.n });
    }
  }
  dispose(): void { for (const w of this.workers) w.terminate(); }
}

import { clamp01, fbm, makeTables, paint, paintDetail, paintNoise, type PixelSet, type Tables } from './TexturePainter';

export class TextureBank {
  private sets = new Map<MatName, TexSet>();
  private size = new Map<MatName, number>();
  private token = 0;
  private small: Tables | null = null;
  private noiseTex: RawTexture | null = null;
  private detailTex: RawTexture | null = null;
  /** called whenever a set is (re)generated; the previous one is disposed right afterwards */
  onSet: ((name: MatName, set: TexSet) => void) | null = null;
  /** ms spent in the last complete generateAll */
  lastMs = 0;
  readonly timings: Record<string, number> = {};
  constructor(private scene: Scene) {}

  get(name: MatName): TexSet | undefined { return this.sets.get(name); }

  private tables512(): Tables { return (this.small ??= makeTables(512)); }

  private upload(px: Uint8ClampedArray, n: number, aniso = 8): RawTexture {
    while (px.length > n * n * 4) px = halve(px); // patterns are painted at 512 px at least
    const x = RawTexture.CreateRGBATexture(new Uint8Array(px.buffer), n, n, this.scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    x.wrapU = x.wrapV = Texture.WRAP_ADDRESSMODE;
    x.anisotropicFilteringLevel = aniso;
    return x;
  }
  /** RGBA noise for shaders: broad, mid, grain, cells. Tileable, linear. */
  noise(): RawTexture { return (this.noiseTex ??= this.linear(paintNoise(this.tables512()), 256, 4)); }
  /** Babylon detail map (R albedo, G normal y, B roughness, A normal x): fine stone grain for close-ups. */
  detail(): RawTexture { return (this.detailTex ??= this.linear(paintDetail(this.tables512()), 512, 8)); }
  private linear(px: Uint8ClampedArray, n: number, aniso: number): RawTexture {
    const t = this.upload(px, n, aniso);
    t.gammaSpace = false;
    return t;
  }

  /** Generates every set for the quality level, yielding between materials. A newer call supersedes a running one. */
  async generateAll(q: Quality, onProgress?: (f: number) => void): Promise<void> {
    const token = ++this.token;
    const start = performance.now();
    onProgress?.(0);
    let pool: PaintPool | null = null;
    try { pool = new PaintPool(q === 'mini' ? 2 : 4); } catch { /* no workers: paint here */ }
    const local = new Map<number, Tables>(), job = (name: Job, n: number): Promise<PixelSet> => pool!.run(name, n).catch(() => {
      let t = local.get(n);
      if (!t) local.set(n, (t = n === 512 ? this.tables512() : makeTables(n)));
      return name === 'noise' ? { size: 256, albedo: paintNoise(t) } as PixelSet : name === 'detail' ? { size: 512, albedo: paintDetail(t) } as PixelSet : paint(name, t);
    });
    if (!pool) pool = { run: () => Promise.reject(new Error('no workers')), dispose: () => undefined } as unknown as PaintPool;
    const tier = TIERS[q], size = (m: MatName) => (KEY.has(m) ? tier.key : SMALL.has(m) ? Math.min(512, tier.tex) : tier.tex);
    const todo = MAT_NAMES.filter((m) => this.size.get(m) !== size(m)).sort((a, b) => size(b) - size(a));
    let done = 0;
    const step = () => onProgress?.(++done / (todo.length + 2));
    const shared = [
      this.noiseTex ? null : job('noise', 512).then((p) => { this.noiseTex ??= this.linear(p.albedo, 256, 4); step(); }),
      this.detailTex ? null : job('detail', 512).then((p) => { this.detailTex ??= this.linear(p.albedo, 512, 8); step(); }),
    ];
    const paintOne = async (name: MatName): Promise<void> => {
      const n = size(name), t1 = performance.now(), set = await job(name, Math.max(512, n));
      if (token !== this.token) return;
      const orm = this.upload(set.orm, n), normal = this.upload(set.normal, n), albedo = this.upload(set.albedo, n);
      orm.gammaSpace = normal.gammaSpace = false;
      albedo.name = name + 'Albedo'; normal.name = name + 'Normal'; orm.name = name + 'Orm';
      const old = this.sets.get(name);
      const next: TexSet = { albedo, normal, orm };
      this.sets.set(name, next);
      this.size.set(name, n);
      this.onSet?.(name, next);
      if (old) { old.albedo.dispose(); old.normal.dispose(); old.orm.dispose(); }
      this.timings[name] = Math.round(performance.now() - t1);
      step();
    };
    await Promise.all([...shared, ...todo.map(paintOne)]);
    pool.dispose();
    if (token !== this.token) return;
    this.lastMs = performance.now() - start;
    onProgress?.(1);
  }

  dispose(): void {
    this.token++;
    for (const s of this.sets.values()) { s.albedo.dispose(); s.normal.dispose(); s.orm.dispose(); }
    this.sets.clear(); this.size.clear();
    this.noiseTex?.dispose(); this.detailTex?.dispose();
    this.noiseTex = this.detailTex = null;
  }
}

function halve(px: Uint8ClampedArray): Uint8ClampedArray {
  const n = Math.sqrt(px.length / 4), h = n / 2, out = new Uint8ClampedArray(h * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) for (let c = 0; c < 4; c++) { const i = (y * 2 * n + x * 2) * 4 + c; out[(y * h + x) * 4 + c] = (px[i] + px[i + 4] + px[i + n * 4] + px[i + n * 4 + 4]) / 4; }
  return out;
}

/** Standalone tileable RGBA noise (sky shader): broad fbm, mid fbm, grain, billow. */
export function createSkyNoise(scene: Scene): RawTexture {
  const n = 512;
  const a = fbm(n, 4, 4, 7, 301, 0.54), b = fbm(n, 8, 8, 5, 302, 0.55), c = fbm(n, 32, 32, 3, 303, 0.6);
  const px = new Uint8Array(n * n * 4);
  for (let i = 0; i < a.length; i++) {
    px[i * 4] = a[i] * 255; px[i * 4 + 1] = b[i] * 255; px[i * 4 + 2] = c[i] * 255;
    px[i * 4 + 3] = clamp01(1 - Math.abs(b[i] - 0.5) * 3.2) * 255;
  }
  const t = RawTexture.CreateRGBATexture(px, n, n, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  t.gammaSpace = false;
  return t;
}
