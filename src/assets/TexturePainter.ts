// Pure painters of the procedural PBR sets: no Babylon, so they run in web workers. One tile = 4 m of world.
import type { MatName } from '../core/contracts';

const TILE = 4; // metres

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Periodic gradient noise, several octaves, normalised to roughly 0..1 (mean .5). */
export function fbm(n: number, fx: number, fy: number, octaves: number, seed: number, gain = 0.5): Float32Array {
  const out = new Float32Array(n * n);
  const rnd = mulberry(seed);
  let amp = 1;
  let total = 0;
  const xi = new Int32Array(n);
  const xj = new Int32Array(n);
  const xf = new Float32Array(n);
  const xs = new Float32Array(n);
  for (let o = 0; o < octaves && fx <= n / 2 && fy <= n / 2; o++, fx *= 2, fy *= 2, amp *= gain) {
    const gx = new Float32Array(fx * fy);
    const gy = new Float32Array(fx * fy);
    for (let i = 0; i < gx.length; i++) {
      const a = rnd() * Math.PI * 2;
      gx[i] = Math.cos(a) * amp;
      gy[i] = Math.sin(a) * amp;
    }
    const ox = rnd();
    const oy = rnd();
    for (let x = 0; x < n; x++) {
      const p = (x / n) * fx + ox;
      const i = Math.floor(p);
      const f = p - i;
      xi[x] = i % fx;
      xj[x] = (i + 1) % fx;
      xf[x] = f;
      xs[x] = f * f * f * (f * (f * 6 - 15) + 10);
    }
    for (let y = 0; y < n; y++) {
      const p = (y / n) * fy + oy;
      const i = Math.floor(p);
      const f = p - i;
      const s = f * f * f * (f * (f * 6 - 15) + 10);
      const r0 = (i % fy) * fx;
      const r1 = ((i + 1) % fy) * fx;
      const row = y * n;
      for (let x = 0; x < n; x++) {
        const a = r0 + xi[x], b = r0 + xj[x], c = r1 + xi[x], d = r1 + xj[x];
        const u = xf[x], w = xs[x];
        const v0 = gx[a] * u + gy[a] * f;
        const v1 = gx[b] * (u - 1) + gy[b] * f;
        const v2 = gx[c] * u + gy[c] * (f - 1);
        const v3 = gx[d] * (u - 1) + gy[d] * (f - 1);
        const top = v0 + (v1 - v0) * w;
        out[row + x] += top + (v2 + (v3 - v2) * w - top) * s;
      }
    }
    total += amp * amp;
  }
  const k = 0.95 / Math.sqrt(total);
  for (let i = 0; i < out.length; i++) out[i] = clamp01(0.5 + out[i] * k);
  return out;
}

/** Periodic Voronoi: distance to the nearest point and to the nearest cell border, both in cell units. */
function voronoi(n: number, cells: number, seed: number, jitter = 0.9): { f1: Float32Array; edge: Float32Array; id: Uint8Array } {
  const rnd = mulberry(seed);
  const px = new Float32Array(cells * cells);
  const py = new Float32Array(cells * cells);
  for (let i = 0; i < px.length; i++) { px[i] = 0.5 + (rnd() - 0.5) * jitter; py[i] = 0.5 + (rnd() - 0.5) * jitter; }
  const f1 = new Float32Array(n * n);
  const edge = new Float32Array(n * n);
  const id = new Uint8Array(n * n);
  const s = cells / n;
  for (let y = 0; y < n; y++) {
    const v = y * s;
    const cy = v | 0;
    for (let x = 0; x < n; x++) {
      const u = x * s;
      const cx = u | 0;
      let a = 9, b = 9, best = 0;
      for (let j = -1; j <= 1; j++) {
        const yy = cy + j;
        const wy = (yy < 0 ? yy + cells : yy >= cells ? yy - cells : yy) * cells;
        for (let i = -1; i <= 1; i++) {
          const xx = cx + i;
          const k = wy + (xx < 0 ? xx + cells : xx >= cells ? xx - cells : xx);
          const dx = xx + px[k] - u;
          const dy = yy + py[k] - v;
          const d = dx * dx + dy * dy;
          if (d < a) { b = a; a = d; best = k; } else if (d < b) b = d;
        }
      }
      const q = y * n + x;
      const r = Math.sqrt(a);
      f1[q] = r;
      edge[q] = Math.sqrt(b) - r;
      id[q] = best & 255;
    }
  }
  return { f1, edge, id };
}

export interface Tables {
  n: number; m: number;
  lo: Float32Array; // broad fbm, base 3 periods per tile
  mid: Float32Array; // base 9
  hi: Float32Array; // grain
  streak: Float32Array; // long along x
  big: { f1: Float32Array; edge: Float32Array; id: Uint8Array };
  small: { f1: Float32Array; edge: Float32Array; id: Uint8Array };
}

export function makeTables(n: number): Tables {
  return {
    n, m: n - 1,
    lo: fbm(n, 3, 3, 7, 11, 0.53),
    mid: fbm(n, 9, 9, 5, 23, 0.55),
    hi: fbm(n, 64, 64, n > 512 ? 3 : 2, 37, 0.7),
    streak: fbm(n, 3, 48, 3, 41, 0.6),
    big: voronoi(n, 7, 53),
    small: voronoi(n, 36, 67),
  };
}

interface Blocks {
  /** metres to the nearest joint, rounded corners */
  d: Float32Array;
  id: Uint8Array;
  /** per block random 0..1: tone, hue, height, tilt x, tilt y, wear */
  r: Float32Array;
  /** position inside the block -1..1 */
  u: Float32Array; v: Float32Array;
}

/** one unbroken face of stone: joints are laid by the shader (StonePlugin) */
function whole({ n }: Tables): Blocks {
  const z = new Float32Array(n * n);
  return { d: new Float32Array(n * n).fill(9), id: new Uint8Array(n * n), r: Float32Array.of(0.5, 0.5, 0.5, 0.5, 0.5, 1), u: z, v: z };
}

/** Separable wrapping box blur. */
function blur(src: Float32Array, n: number, r: number): Float32Array {
  const m = n - 1;
  const tmp = new Float32Array(n * n);
  const out = new Float32Array(n * n);
  const k = 1 / (2 * r + 1);
  for (let y = 0; y < n; y++) {
    const row = y * n;
    let s = 0;
    for (let i = -r; i <= r; i++) s += src[row + (i & m)];
    for (let x = 0; x < n; x++) {
      tmp[row + x] = s * k;
      s += src[row + ((x + r + 1) & m)] - src[row + ((x - r) & m)];
    }
  }
  // whole rows at a time keeps the vertical pass cache friendly
  const acc = new Float32Array(n);
  for (let i = -r; i <= r; i++) { const row = (i & m) * n; for (let x = 0; x < n; x++) acc[x] += tmp[row + x]; }
  for (let y = 0; y < n; y++) {
    const row = y * n, add = ((y + r + 1) & m) * n, sub = ((y - r) & m) * n;
    for (let x = 0; x < n; x++) { out[row + x] = acc[x] * k; acc[x] += tmp[add + x] - tmp[sub + x]; }
  }
  return out;
}

export interface PixelSet { size: number; albedo: Uint8ClampedArray; normal: Uint8ClampedArray; orm: Uint8ClampedArray }

/** Working surface: painters write height (metres), colour (0..255 sRGB), roughness and metalness (0..1). */
class Surface {
  readonly h: Float32Array;
  readonly albedo: Uint8ClampedArray;
  readonly orm: Uint8ClampedArray;
  constructor(readonly n: number) {
    this.h = new Float32Array(n * n);
    this.albedo = new Uint8ClampedArray(n * n * 4);
    this.orm = new Uint8ClampedArray(n * n * 4);
  }
  put(q: number, h: number, r: number, g: number, b: number, rough: number, metal = 0, alpha = 255): void {
    this.h[q] = h;
    const i = q * 4;
    const a = this.albedo;
    a[i] = r; a[i + 1] = g; a[i + 2] = b; a[i + 3] = alpha;
    this.orm[i + 1] = rough * 255;
    this.orm[i + 2] = metal * 255;
    this.orm[i + 3] = 255;
  }
  /** normals and cavity occlusion from the height field; `tile` is the physical size of the texture */
  finish(bump: number, aoRadius: number, aoStrength: number, tile = TILE): PixelSet {
    const { n, h, orm } = this;
    const m = n - 1;
    const normal = new Uint8ClampedArray(n * n * 4);
    const soft = blur(h, n, Math.max(1, Math.round((aoRadius * n) / tile)));
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < h.length; i += 7) { const v = h[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const span = 255 / Math.max(1e-6, hi - lo);
    const k = (bump * n) / (2 * tile);
    for (let y = 0; y < n; y++) {
      const row = y * n, up = ((y + 1) & m) * n, dn = ((y - 1) & m) * n;
      for (let x = 0; x < n; x++) {
        const q = row + x;
        const dx = (h[row + ((x + 1) & m)] - h[row + ((x - 1) & m)]) * k;
        const dy = (h[up + x] - h[dn + x]) * k;
        const l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
        const i = q * 4;
        normal[i] = 127.5 - dx * l;
        normal[i + 1] = 127.5 - dy * l;
        normal[i + 2] = 127.5 + l;
        normal[i + 3] = (h[q] - lo) * span;
        const c = (soft[q] - h[q]) * aoStrength;
        orm[i] = c > 0 ? 255 / (1 + c + c * c) : 255;
      }
    }
    return { size: n, albedo: this.albedo, normal, orm };
  }
}

interface MasonryStyle {
  a: number[]; b: number[]; // two block tones
  mortar: number[];
  joint: number; bevel: number; depth: number;
  offset: number; // height variation between blocks
  grain: number; pits: number; cracks: number;
  moss: number; // 0..1
  rough: number; chips: number;
  streaks: number; // dark run-off stains
  veins?: number; margin?: number; puddle?: number;
}

const MOSS_A = [58, 68, 32], MOSS_B = [100, 106, 52];

function masonry(t: Tables, bl: Blocks, s: MasonryStyle): Surface {
  const { n, m, lo, mid, hi, big, small, streak } = t;
  const out = new Surface(n);
  for (let y = 0; y < n; y++) {
    const y1 = ((y + 211) & m) * n, y2 = ((y * 2 + 77) & m) * n, y3 = ((y + 340) & m) * n;
    for (let x = 0; x < n; x++) {
      const q = y * n + x;
      const k = bl.id[q] * 6;
      const r = bl.r;
      const L = lo[q], M = mid[q], G = hi[q];
      const L2 = lo[y1 + ((x + 149) & m)];
      const M2 = mid[y2 + ((x * 2 + 33) & m)];
      // edges crumble where the broad noise says so
      const wear = r[k + 5];
      const chip = Math.max(0, M2 - 0.52 + (wear - 0.5) * 0.16) * s.chips * smooth(0.42, 0.62, L2);
      const d = bl.d[q] - chip;
      const face = smooth(s.joint, s.joint + s.bevel, d);
      // cracks follow warped Voronoi borders, only on some blocks
      const ce = big.edge[((y + ((M * 60) | 0)) & m) * n + ((x + ((M2 * 44) | 0) + bl.id[q] * 37) & m)];
      const crack = s.cracks > 0 && wear > 1 - s.cracks ? (1 - smooth(0.0, 0.045, ce)) * smooth(0.45, 0.56, L2) : 0;
      const pit = s.pits * smooth(0.62, 0.8, M2) * (1 - smooth(0.12, 0.42, small.f1[q]));
      let h = face * (s.depth + (r[k + 2] - 0.5) * s.offset + bl.u[q] * (r[k + 3] - 0.5) * s.offset * 0.9 + bl.v[q] * (r[k + 4] - 0.5) * s.offset * 0.9);
      h += (M - 0.5) * s.grain * 1.6 + (M2 - 0.5) * s.grain * 0.8 + (G - 0.5) * s.grain * 0.22 - pit * 0.012 - crack * 0.02 * face;
      if (s.margin) h -= s.margin * (1 - smooth(0.0, 0.014, Math.abs(d - 0.075))) * face;
      // colour
      const tone = clamp01(r[k] * 0.62 + (L - 0.5) * 1.5 + 0.19);
      const f = 1 + (M - 0.5) * 0.42 + (G - 0.5) * 0.3 + (r[k + 1] - 0.5) * 0.22;
      let R = mix(s.a[0], s.b[0], tone) * f, g = mix(s.a[1], s.b[1], tone) * f, B = mix(s.a[2], s.b[2], tone) * f;
      const hue = (r[k + 1] - 0.5) * 14 + (L2 - 0.5) * 34;
      R += hue; B -= hue * 0.8;
      if (s.veins) {
        const vn = Math.abs(lo[y3 + ((x + ((M * 50) | 0)) & m)] - 0.5);
        const ve = (1 - smooth(0.0, 0.028, vn)) * s.veins;
        R = mix(R, 118, ve); g = mix(g, 70, ve); B = mix(B, 46, ve);
      }
      const stain = s.streaks * smooth(0.5, 0.78, streak[((x + 60) & m) * n + (y & m)] * 0.6 + L2 * 0.45);
      const dirt = clamp01((1 - smooth(s.joint, s.joint + s.bevel * 4, d)) * 0.28 + pit * 0.55 + crack * 0.75 + stain * 0.6);
      R *= 1 - dirt * 0.72; g *= 1 - dirt * 0.74; B *= 1 - dirt * 0.74;
      // bright, freshly worn arrises
      const arris = face * (1 - smooth(s.joint + s.bevel, s.joint + s.bevel * 2.4, d)) * smooth(0.45, 0.7, M);
      R += arris * 26; g += arris * 23; B += arris * 18;
      const j = 1 - face;
      const mf = 0.7 + G * 0.6;
      R = mix(R, s.mortar[0] * mf, j); g = mix(g, s.mortar[1] * mf, j); B = mix(B, s.mortar[2] * mf, j);
      let rough = s.rough + (M - 0.5) * 0.24 + (G - 0.5) * 0.12 + j * 0.12;
      if (s.puddle) rough -= s.puddle * smooth(0.45, 0.62, L2 * 0.75 + (1 - M) * 0.25);
      if (s.moss > 0) {
        const cover = L2 * 0.72 + M2 * 0.3 + j * 0.1 + smooth(0.16, 0, d) * 0.07;
        const a = smooth(1.02 - s.moss * 0.72, 1.12 - s.moss * 0.72, cover);
        if (a > 0) {
          const clump = 1 - small.f1[((y * 2) & m) * n + ((x * 2 + 9) & m)];
          const tint = clamp01(clump * 0.6 + (G - 0.5) * 0.9 + (M - 0.5) * 1.1 + 0.12);
          const sh = 0.62 + clump * 0.5;
          R = mix(R, mix(MOSS_A[0], MOSS_B[0], tint) * sh, a);
          g = mix(g, mix(MOSS_A[1], MOSS_B[1], tint) * sh, a);
          B = mix(B, mix(MOSS_A[2], MOSS_B[2], tint) * sh, a);
          h += a * (0.006 + clump * 0.014 + (G - 0.5) * 0.008);
          rough = mix(rough, 0.95, a);
        }
      }
      out.put(q, h, R, g, B, clamp01(rough));
    }
  }
  return out;
}

function cliff(t: Tables): Surface {
  const { n, m, lo, mid, hi, big } = t;
  const out = new Surface(n);
  const rnd = mulberry(505);
  // 1D strata profile: protrusion, tone, hue per height
  const prof = new Float32Array(n), tone = new Float32Array(n), hue = new Float32Array(n);
  for (let y = 0; y < n;) {
    const th = Math.max(5, Math.round(n * mix(0.025, 0.17, rnd() ** 1.6)));
    const e = y + th > n - 8 ? n : y + th;
    const p = rnd(), c = rnd(), w = rnd();
    for (let i = y; i < e; i++) {
      const f = (i - y) / (e - y);
      prof[i] = p * 0.75 + 0.25 * f - 0.5 * smooth(0.8, 1, f) * 0.6 - 0.45 * (1 - smooth(0, 0.14, f));
      tone[i] = c; hue[i] = w;
    }
    y = e;
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const q = y * n + x;
      const L = lo[q], M = mid[q], G = hi[q];
      const L2 = lo[((y + 180) & m) * n + ((x + 260) & m)];
      const M2 = mid[((y * 2) & m) * n + ((x * 3 + 50) & m)];
      const w = y + (L - 0.5) * n * 0.13 + (M - 0.5) * n * 0.014;
      const i = Math.floor(w) & m;
      // tall fractures split the layers into blocks
      const e = big.edge[((y + ((M * 50) | 0)) & m) * n + ((x * 2 + ((L * 130) | 0)) & m)];
      const fr = (1 - smooth(0, 0.07, e)) * smooth(0.42, 0.6, L2 * 0.5 + tone[i] * 0.5);
      const cell = big.id[((y + ((M * 50) | 0)) & m) * n + ((x * 2 + ((L * 130) | 0)) & m)] * 0.618 % 1;
      const ridge = 1 - Math.abs(M2 - 0.5) * 3.4;
      const h = prof[i] * 0.11 + (cell - 0.5) * 0.05 + (L2 - 0.5) * 0.2 + ridge * 0.012 + (M - 0.5) * 0.035 + (G - 0.5) * 0.006 - fr * 0.03;
      const f = (0.8 + tone[i] * 0.26) * (1 + (M - 0.5) * 0.4 + (G - 0.5) * 0.34 + (cell - 0.5) * 0.16) * (1 - fr * 0.25) * (0.82 + clamp01(prof[i] + 0.2) * 0.3);
      const warm = hue[i] * 0.7 + (L2 - 0.5) * 1.4;
      let R = mix(140, 176, warm) * f, g = mix(124, 138, warm) * f, B = mix(106, 98, warm) * f;
      // lichen and dry moss sit on ledges
      const li = smooth(0.6, 0.72, L2 * 0.6 + M2 * 0.35 + clamp01(prof[i]) * 0.08) * 0.65;
      R = mix(R, 104, li); g = mix(g, 106, li); B = mix(B, 62, li);
      out.put(q, h, R, g, B, 0.88 + (M - 0.5) * 0.2);
    }
  }
  return out;
}

function caveRock(t: Tables): Surface {
  const { n, m, lo, mid, hi, big, small } = t;
  const out = new Surface(n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const q = y * n + x;
      const L = lo[q], M = mid[q], G = hi[q];
      const L2 = lo[((y + 99) & m) * n + ((x + 310) & m)];
      const wx = x + (((L - 0.5) * n * 0.22) | 0), wy = y + (((L2 - 0.5) * n * 0.22) | 0);
      const c = (wy & m) * n + (wx & m);
      const sc = big.f1[c]; // scalloped, water-worn hollows
      const e = big.edge[c];
      const M2 = mid[((y * 2 + 11) & m) * n + ((x * 2 + 70) & m)];
      const ridge = 1 - Math.abs(M - 0.5) * 3;
      // broken plates and grit washed into the hollows
      const pe = big.edge[((y * 2 + ((M2 * 60) | 0)) & m) * n + ((x * 2 + ((M * 80) | 0)) & m)], plate = (1 - smooth(0.0, 0.05, pe)) * smooth(0.44, 0.56, L2 * 0.6 + M * 0.4);
      const gq = ((y * 2 + ((G * 6) | 0)) & m) * n + ((x * 2 + ((M2 * 30) | 0)) & m), gid = (small.id[gq] * 0.754) % 1, grit = smooth(0.52, 0.62, (1 - L) * 0.6 + M2 * 0.4) * (gid > 0.35 ? 1 - smooth(0.24, 0.42, small.f1[gq]) : 0);
      const h = sc * sc * 0.16 - (1 - smooth(0, 0.07, e)) * 0.02 + (L - 0.5) * 0.24 + ridge * 0.03 + (M2 - 0.5) * 0.032 + (G - 0.5) * 0.004 + small.f1[c] * 0.008 - plate * 0.022 + grit * 0.014;
      const f = 1 + (M - 0.5) * 0.7 + (G - 0.5) * 0.3 + (M2 - 0.5) * 0.3 + sc * 0.25;
      const blue = clamp01(L2 * 1.5 - 0.25);
      let R = mix(108, 76, blue) * f, g = mix(100, 86, blue) * f, B = mix(90, 92, blue) * f;
      const lime = smooth(0.6, 0.74, L * 0.55 + M2 * 0.45) * 0.2; // calcite film
      R = mix(R, 158, lime); g = mix(g, 152, lime); B = mix(B, 134, lime);
      const ochre = smooth(0.62, 0.8, L2 * 0.6 + M * 0.4) * 0.4;
      R = mix(R, 118, ochre); g = mix(g, 82, ochre); B = mix(B, 50, ochre);
      const pt = (1 - plate * 0.55) * (1 - smooth(0.04, 0, e) * 0.3), gl = grit * 0.75, gc = 92 + gid * 50;
      R = mix(R * pt, gc, gl); g = mix(g * pt, gc * 0.94, gl); B = mix(B * pt, gc * 0.84, gl);
      const wet = smooth(0.42, 0.6, (1 - L) * 0.6 + M2 * 0.4);
      const dk = 1 - wet * 0.38;
      out.put(q, h, R * dk, g * dk, B * dk, clamp01(mix(0.82, 0.42, wet) + (M - 0.5) * 0.25));
    }
  }
  return out;
}

/** Polished marble, near white: the shader lays the slabs and gives them their colours. */
function marble(t: Tables): Surface {
  const { n, m, lo, mid, hi } = t, out = new Surface(n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = y * n + x, L = lo[q], M = mid[q], G = hi[q], L2 = lo[((y + 77) & m) * n + ((x + 190) & m)];
    const w = ((M - 0.5) * n * 0.09) | 0, v1 = Math.abs(lo[((y + 260 + w) & m) * n + ((x + 50 + w) & m)] - 0.5), v2 = Math.abs(mid[((y + 90 - w) & m) * n + ((x + 400 + w) & m)] - 0.5);
    const vein = (1 - smooth(0, 0.02, v1)) * 0.55 * smooth(0.35, 0.6, L2) + (1 - smooth(0, 0.016, v2)) * 0.22, cloud = clamp01(L * 1.5 - 0.25), scuff = smooth(0.5, 0.72, L2 * 0.7 + G * 0.3);
    const f = (1 + (M - 0.5) * 0.26 + (G - 0.5) * 0.12) * (1 - scuff * 0.14) * mix(1, 0.8, cloud);
    out.put(q, (M - 0.5) * 0.0024 + (G - 0.5) * 0.0004 - scuff * 0.0012 - vein * 0.0008, mix(214 * f, 240, vein), mix(208 * f, 234, vein), mix(198 * f, 220, vein), clamp01(0.16 + scuff * 0.3 + (M - 0.5) * 0.16));
  }
  return out;
}

/** Draws the carved motifs: white = raised. */
function reliefMask(n: number): Float32Array {
  const cv = new OffscreenCanvas(n, n);
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  const S = n / 4; // px per metre
  const rnd = mulberry(909);
  c.fillStyle = '#000'; c.fillRect(0, 0, n, n);
  c.scale(S, S);
  c.lineJoin = 'miter'; c.lineCap = 'butt';
  c.strokeStyle = c.fillStyle = '#fff';
  const rect = (x: number, y: number, w: number, h: number): void => c.fillRect(x, y, w, h);
  // horizontal fillets framing the bands
  for (const y of [0.0, 0.5, 3.44, 3.94]) rect(0, y, 4, 0.06);
  // meander bands (period .5 m)
  c.lineWidth = 0.05;
  for (const y0 of [0.11, 3.55]) {
    for (let i = 0; i < 8; i++) {
      const x = i * 0.5;
      c.beginPath();
      c.moveTo(x, y0 + 0.31); c.lineTo(x + 0.41, y0 + 0.31); c.lineTo(x + 0.41, y0 + 0.03); c.lineTo(x + 0.1, y0 + 0.03);
      c.lineTo(x + 0.1, y0 + 0.21); c.lineTo(x + 0.3, y0 + 0.21); c.lineTo(x + 0.3, y0 + 0.12); c.lineTo(x + 0.2, y0 + 0.12);
      c.stroke();
      c.beginPath(); c.moveTo(x + 0.41, y0 + 0.31); c.lineTo(x + 0.5, y0 + 0.31); c.stroke();
    }
  }
  // sun disc in the centre, half disc column across the seam
  const sun = (cx: number, cy: number, R: number, rays: number): void => {
    c.lineWidth = R * 0.07;
    c.beginPath(); c.arc(cx, cy, R * 0.52, 0, 7); c.stroke();
    c.beginPath(); c.arc(cx, cy, R * 0.4, 0, 7); c.stroke();
    c.beginPath(); c.arc(cx, cy, R * 0.27, 0, 7); c.fill();
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2;
      c.save(); c.translate(cx, cy); c.rotate(a);
      c.beginPath();
      if (i % 2) { c.moveTo(R * 0.6, -R * 0.03); c.lineTo(R * 0.86, -R * 0.02); c.arc(R * 0.9, 0, R * 0.055, -2.4, 2.4); c.lineTo(R * 0.6, R * 0.03); }
      else { c.moveTo(R * 0.59, -R * 0.095); c.lineTo(R, 0); c.lineTo(R * 0.59, R * 0.095); }
      c.fill(); c.restore();
    }
    c.save(); c.fillStyle = c.strokeStyle = '#000'; c.lineWidth = R * 0.03; // face-less eye of the sun
    c.beginPath(); c.arc(cx, cy, R * 0.17, 0, 7); c.stroke();
    c.beginPath(); c.arc(cx, cy, R * 0.07, 0, 7); c.fill();
    c.restore();
  };
  c.lineWidth = 0.05;
  c.beginPath(); c.arc(2, 2, 1.3, 0, 7); c.stroke();
  c.lineWidth = 0.022;
  c.beginPath(); c.arc(2, 2, 1.225, 0, 7); c.stroke();
  sun(2, 2, 1.13, 24);
  // glyph columns with vertical fillets
  for (const x of [0.03, 0.56, 3.39, 3.92]) { rect(x, 0.56, 0.05, 2.88); }
  const glyph = (cx: number, cy: number, s: number): void => {
    c.save(); c.translate(cx, cy); c.scale(s, s);
    c.lineWidth = 0.13; c.lineJoin = 'round';
    const kind = Math.floor(rnd() * 7);
    c.beginPath();
    if (kind === 0) { c.arc(0, 0.15, 0.55, Math.PI, 0); c.moveTo(-0.7, 0.15); c.lineTo(0.7, 0.15); c.stroke(); c.beginPath(); c.arc(0, 0.6, 0.15, 0, 7); c.fill(); }
    else if (kind === 1) { for (let i = 0; i < 3; i++) { const y = -0.5 + i * 0.5; c.moveTo(-0.75, y); for (let k = 0; k < 4; k++) c.lineTo(-0.55 + k * 0.37, y + (k % 2 ? 0.16 : -0.16)); } c.stroke(); }
    else if (kind === 2) { c.moveTo(-0.75, 0); c.quadraticCurveTo(0, -0.85, 0.75, 0); c.quadraticCurveTo(0, 0.85, -0.75, 0); c.stroke(); c.beginPath(); c.arc(0, 0, 0.2, 0, 7); c.fill(); }
    else if (kind === 3) { c.moveTo(0, -0.75); c.lineTo(0, 0.75); c.moveTo(-0.6, -0.35); c.lineTo(0.6, -0.35); c.moveTo(-0.4, 0.2); c.lineTo(0.4, 0.2); c.stroke(); c.beginPath(); c.arc(-0.55, 0.6, 0.13, 0, 7); c.arc(0.55, 0.6, 0.13, 0, 7); c.fill(); }
    else if (kind === 4) { c.moveTo(-0.7, 0.65); c.lineTo(-0.7, 0.2); c.lineTo(-0.25, 0.2); c.lineTo(-0.25, -0.25); c.lineTo(0.2, -0.25); c.lineTo(0.2, -0.7); c.lineTo(0.7, -0.7); c.stroke(); c.beginPath(); c.arc(0.45, 0.4, 0.2, 0, 7); c.fill(); }
    else if (kind === 5) { let a = 0; c.moveTo(0.08, 0); for (let i = 0; i < 40; i++) { a += 0.32; const r = 0.06 + a * 0.052; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.stroke(); }
    else { c.moveTo(-0.7, -0.5); c.lineTo(0, 0.1); c.lineTo(0.7, -0.5); c.moveTo(0, 0.1); c.lineTo(0, 0.7); c.stroke(); c.beginPath(); c.arc(0, -0.45, 0.2, 0, 7); c.fill(); }
    c.restore();
  };
  for (let i = 0; i < 6; i++) { glyph(0.325, 0.8 + i * 0.48, 0.19); glyph(3.685, 0.8 + i * 0.48, 0.19); }
  // spandrels: small suns and glyphs around the disc
  for (const [x, y] of [[0.93, 0.88], [3.07, 0.88], [0.93, 3.12], [3.07, 3.12]] as const) sun(x, y, 0.27, 12);
  const px = c.getImageData(0, 0, n, n).data;
  const out = new Float32Array(n * n);
  // canvas rows run downwards, texture v runs upwards
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[y * n + x] = px[((n - 1 - y) * n + x) * 4] / 255;
  return out;
}

function relief(t: Tables): Surface {
  const { n, m, lo, mid, hi, big, small } = t;
  const out = new Surface(n);
  const mask = reliefMask(n);
  const r = Math.max(1, Math.round(n / 340));
  const soft = blur(blur(mask, n, r), n, r);
  const wide = blur(blur(mask, n, r * 5), n, r * 5);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const q = y * n + x;
      const L = lo[q], M = mid[q], G = hi[q];
      const L2 = lo[((y + 122) & m) * n + ((x + 222) & m)];
      const M2 = mid[((y * 2 + 8) & m) * n + ((x * 2 + 99) & m)];
      const erode = smooth(0.6, 0.8, L2 * 0.6 + M2 * 0.4);
      const up = smooth(0.18, 0.82, soft[q]) * (1 - erode * 0.75);
      const e = big.edge[((y + ((M * 70) | 0)) & m) * n + ((x + ((M2 * 40) | 0)) & m)];
      const crack = (1 - smooth(0, 0.03, e)) * smooth(0.5, 0.58, L);
      const pit = smooth(0.62, 0.78, M2) * (1 - smooth(0.12, 0.4, small.f1[q]));
      const h = up * 0.055 + wide[q] * 0.012 + (M - 0.5) * 0.012 + (M2 - 0.5) * 0.006 + (G - 0.5) * 0.002 - crack * 0.022 - pit * 0.008;
      const f = 1 + (M - 0.5) * 0.36 + (G - 0.5) * 0.26;
      const tone = clamp01(L * 1.5 - 0.25);
      let R = mix(206, 180, tone) * f, g = mix(180, 148, tone) * f, B = mix(138, 104, tone) * f;
      // faded pigment survives in the sheltered ground
      const pig = (1 - up) * smooth(0.36, 0.52, M * 0.5 + L2 * 0.5) * clamp01(wide[q] * 2.6) * 0.62;
      const red = big.id[q] % 3 === 0;
      R = mix(R, red ? 138 : 70, pig); g = mix(g, red ? 62 : 98, pig); B = mix(B, red ? 40 : 92, pig);
      const shade = clamp01((1 - up) * (0.18 + clamp01(wide[q] * 1.4 - 0.1) * 0.55) + crack * 0.7 + pit * 0.5);
      R *= 1 - shade * 0.62; g *= 1 - shade * 0.66; B *= 1 - shade * 0.68;
      const edge = up * (1 - smooth(0.55, 0.95, soft[q] * 0.6 + wide[q] * 0.6));
      R += edge * 16; g += edge * 14; B += edge * 10;
      out.put(q, h, R, g, B, clamp01(0.78 + (M - 0.5) * 0.24 + shade * 0.1));
    }
  }
  return out;
}

function metal(t: Tables, kind: 'gold' | 'bronze' | 'iron' | 'steel'): Surface {
  const { n, m, lo, mid, hi, small, streak } = t;
  const out = new Surface(n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const q = y * n + x;
      const L = lo[q], M = mid[q], G = hi[q];
      const L2 = lo[((y + 140) & m) * n + ((x + 45) & m)];
      const M2 = mid[((y * 2 + 5) & m) * n + ((x * 2 + 64) & m)];
      if (kind === 'gold') {
        const d = small.f1[((y + ((M * 14) | 0)) & m) * n + ((x + ((M2 * 14) | 0)) & m)];
        const e = small.edge[q];
        const grime = clamp01(smooth(0.54, 0.8, M * 0.5 + L2 * 0.3 + M2 * 0.2) * 0.6 + (1 - smooth(0, 0.16, e)) * 0.16);
        const f = 0.94 + (M2 - 0.5) * 0.2 + (L - 0.5) * 0.22;
        out.put(q, d * d * 0.012 + (M2 - 0.5) * 0.004 + (G - 0.5) * 0.0006, mix(247, 128, grime) * f, mix(196, 84, grime) * f, mix(102, 36, grime) * f,
          clamp01(0.22 + grime * 0.4 + (M2 - 0.5) * 0.22 + (G - 0.5) * 0.1), 1 - grime * 0.25);
      } else if (kind === 'bronze') {
        const pat = smooth(0.44, 0.74, L * 0.3 + M * 0.3 + M2 * 0.28 + G * 0.12) * 0.85;
        const pit = (1 - smooth(0.1, 0.36, small.f1[q])) * smooth(0.5, 0.7, M);
        const f = 0.9 + (M2 - 0.5) * 0.3 + (G - 0.5) * 0.16;
        const lt = clamp01(M2 * 1.6 - 0.3);
        out.put(q, (M - 0.5) * 0.006 + (M2 - 0.5) * 0.003 + pat * 0.0018 + (G - 0.5) * 0.0008 * (1 + pat * 2) - pit * 0.005,
          mix(204, mix(60, 112, lt), pat) * f, mix(152, mix(98, 150, lt), pat) * f, mix(84, mix(84, 128, lt), pat) * f,
          clamp01(mix(0.34, 0.8, pat) + (M2 - 0.5) * 0.2), 1 - pat * 0.85);
      } else if (kind === 'iron') {
        const rust = smooth(0.36, 0.66, L * 0.3 + M * 0.3 + M2 * 0.25 + G * 0.15);
        const dk = clamp01(M2 * 1.7 - 0.35);
        const f = 0.85 + G * 0.3;
        const fl = small.f1[((y * 2) & m) * n + ((x * 2) & m)];
        out.put(q, (M - 0.5) * 0.008 + rust * (0.002 + fl * 0.003) + (G - 0.5) * 0.0016, mix(104, mix(74, 128, dk), rust) * f, mix(100, mix(48, 80, dk), rust) * f, mix(98, mix(36, 48, dk), rust) * f,
          clamp01(mix(0.46, 0.9, rust) + (M2 - 0.5) * 0.2), 1 - rust * 0.9);
      } else {
        const s1 = streak[q], s2 = streak[((x * 3 + y) & m) * n + ((y + 40) & m)];
        const scratch = (smooth(0.7, 0.84, s1) + smooth(0.74, 0.86, s2) * 0.6) * 0.6;
        const stain = smooth(0.56, 0.84, L * 0.4 + M * 0.3 + G * 0.3) * 0.6;
        const f = 0.95 + (s1 - 0.5) * 0.08;
        out.put(q, (M - 0.5) * 0.002 - scratch * 0.0008 + (L2 - 0.5) * 0.003, mix(206, 136, stain) * f, mix(208, 116, stain) * f, mix(212, 98, stain) * f,
          clamp01(0.2 + scratch * 0.14 + stain * 0.34 + (M2 - 0.5) * 0.14), 1 - stain * 0.35);
      }
    }
  }
  return out;
}

/** Grain runs along U; twelve boards across V. */
function wood(t: Tables): Surface {
  const { n, m, lo, mid, hi, streak } = t;
  const out = new Surface(n);
  const rnd = mulberry(77);
  const boards = 12;
  const joint: number[] = [], tone: number[] = [], off: number[] = [];
  for (let i = 0; i < boards; i++) { joint.push(rnd() * 4); tone.push(rnd()); off.push(Math.floor(rnd() * n)); }
  const px = TILE / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const q = y * n + x;
      const M = mid[q], G = hi[q];
      const yy = y + (lo[q] - 0.5) * n * 0.012;
      const pv = ((yy + n) % n) / n * boards;
      const b = Math.min(boards - 1, pv | 0);
      const fv = pv - b;
      const xo = (x + off[b]) & m;
      const s = streak[((y + off[b]) & m) * n + xo];
      const s2 = streak[((y * 2 + off[b]) & m) * n + xo];
      const knotField = lo[((y + off[b]) & m) * n + xo];
      const rings = Math.sin((fv * 7 + knotField * 16 + tone[b] * 9) * 3.1) * 0.5 + 0.5;
      const ev = Math.min(fv, 1 - fv) * (TILE / boards);
      let ex = Math.abs(x * px - joint[b]); ex = Math.min(ex, 4 - ex);
      const e = Math.min(ev, ex);
      const gap = 1 - smooth(0.004, 0.018, e);
      const nd = Math.min(Math.hypot(ex - 0.07, (fv - 0.25) * 0.333), Math.hypot(ex - 0.07, (fv - 0.75) * 0.333));
      const nail = 1 - smooth(0.011, 0.016, nd);
      const stain = 1 - smooth(0.012, 0.06, nd);
      const split = smooth(0.7, 0.78, s2) * smooth(0.45, 0.6, M);
      const f = (0.72 + tone[b] * 0.42) * (0.78 + rings * 0.22 + (s - 0.5) * 0.7 + (G - 0.5) * 0.24) * (1 - gap * 0.8) * (1 - split * 0.6) * (1 - stain * 0.35);
      const grey = clamp01(lo[((y + 200) & m) * n + ((x + 90) & m)] * 1.7 - 0.45);
      const R = mix(148, 136, grey) * f, g = mix(102, 116, grey) * f, B = mix(62, 94, grey) * f;
      const h = 0.02 * (1 - gap) + (s - 0.5) * 0.008 + rings * 0.0016 + (tone[b] - 0.5) * 0.008 - split * 0.01 + nail * 0.004;
      out.put(q, h, mix(R, 74, nail), mix(g, 60, nail), mix(B, 52, nail), clamp01(0.8 + (s - 0.5) * 0.3 - nail * 0.25), nail * 0.8);
    }
  }
  return out;
}

function dirt(t: Tables): Surface {
  const { n, m, lo, mid, hi, small } = t;
  const out = new Surface(n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const q = y * n + x;
      const L = lo[q], M = mid[q], G = hi[q];
      const wx = (x + ((M * 12) | 0)) & m, wy = (y + ((L * 16) | 0)) & m;
      const c = wy * n + wx;
      const id = (small.id[c] * 0.754) % 1;
      const peb = id > 0.62 ? 1 - smooth(0.2 + id * 0.12, 0.3 + id * 0.16, small.f1[c]) : 0;
      const M2 = mid[((y * 2 + 5) & m) * n + ((x * 2 + 64) & m)];
      const f = 1 + (M - 0.5) * 0.6 + (G - 0.5) * 0.6 + (M2 - 0.5) * 0.3;
      let R = mix(124, 94, L) * f, g = mix(94, 74, L) * f, B = mix(62, 50, L) * f;
      const pt = (0.8 + id * 0.35) * (0.85 + G * 0.3);
      R = mix(R, 126 * pt, peb); g = mix(g, 110 * pt, peb); B = mix(B, 88 * pt, peb);
      const gr = smooth(0.55, 0.7, lo[((y + 180) & m) * n + ((x + 260) & m)] * 0.7 + G * 0.3) * (1 - peb);
      R = mix(R, 84 * f, gr * 0.7); g = mix(g, 88 * f, gr * 0.7); B = mix(B, 40 * f, gr * 0.7);
      out.put(q, (L - 0.5) * 0.05 + (M - 0.5) * 0.03 + (G - 0.5) * 0.01 + peb * 0.022 * (1 - small.f1[c]), R, g, B, clamp01(0.93 - peb * 0.12));
    }
  }
  return out;
}

/** Foliage atlas, alpha cut, drawn on a canvas. Cells are uv rects [u0, v0, u1, v1] with v up. */
const cellOf = (x: number, y: number, w: number, h: number): [number, number, number, number] => [x / 4, 1 - (y + h) / 4, (x + w) / 4, 1 - y / 4];
export const LEAF_ATLAS = {
  /** leaf cluster seen from the front */ ivy: cellOf(0, 0, 2, 2),
  /** leafy branch, stem at the bottom centre */ twig: cellOf(2, 0, 2, 2),
  /** tall tuft, roots at the bottom */ grass: cellOf(0, 2, 2, 2),
  /** one frond, stalk at the bottom centre */ fern: cellOf(2, 2, 0.75, 2),
  /** creeper hanging from the top centre */ strand: cellOf(2.75, 2, 0.5, 2),
  /** one broad leaf, stalk at the bottom */ leaf: cellOf(3.25, 2, 0.75, 1),
  /** one palm frond, stalk at the bottom */ palm: cellOf(3.25, 3, 0.6, 1),
  /** opaque strip for modelled blades */ blade: cellOf(3.87, 3.02, 0.11, 0.96),
};

function leaf(t: Tables): Surface {
  const n = t.n, cv = new OffscreenCanvas(n, n), c = cv.getContext('2d', { willReadFrequently: true })!, rnd = mulberry(4242), TAU = 6.2832;
  const hsl = (h: number, s: number, l: number): string => `hsl(${h.toFixed(0)} ${s.toFixed(0)}% ${l.toFixed(1)}%)`;
  /** cell units: x 0..w/h, y 0..1 downwards */
  const cell = (x: number, y: number, w: number, h: number, f: (w: number) => void): void => {
    const u = n / 4; c.save(); c.beginPath(); c.rect(x * u, y * u, w * u, h * u); c.clip(); c.translate(x * u, y * u); c.scale(h * u, h * u); c.lineCap = 'round'; f(w / h); c.restore();
  };
  /** pointed leaf from its stalk along angle a (0 = up); two halves catch the light differently */
  const blade = (x: number, y: number, a: number, len: number, wid: number, hue: number, sat: number, l: number, veins = 0): void => {
    c.save(); c.translate(x, y); c.rotate(a); c.scale(len, len);
    const w = wid / len;
    for (const s of [-1, 1]) {
      const g = c.createLinearGradient(0, 0, s * w * 0.5, 0), k = s > 0 ? 1.14 : 0.86;
      g.addColorStop(0, hsl(hue, sat, l * k * 0.86)); g.addColorStop(1, hsl(hue - 5, sat, l * k * 1.08));
      c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(s * w * 0.62, -0.12, s * w * 0.62, -0.58, 0, -1); c.fill();
    }
    c.strokeStyle = hsl(hue - 12, sat * 0.8, Math.min(58, l * 1.55)); c.lineWidth = Math.min(0.03, w * 0.07); c.beginPath(); c.moveTo(0, 0.04); c.lineTo(0, -0.94); c.stroke();
    if (veins) {
      c.globalAlpha = 0.45; c.lineWidth *= 0.5; c.beginPath();
      for (let i = 1; i <= veins; i++) { const v = i / (veins + 1), e = w * 0.44 * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.1)) ** 0.7; for (const s of [-1, 1]) { c.moveTo(0, -v * 0.86); c.quadraticCurveTo(s * e * 0.6, -v * 0.88 - 0.03, s * e, -v * 0.88 - 0.1); } }
      c.stroke();
    }
    c.restore();
  };
  /** heart-shaped, lobed creeper leaf */
  const heart = (x: number, y: number, a: number, s: number, hue: number, sat: number, l: number): void => {
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
    for (const k of [-1, 1]) {
      const g = c.createLinearGradient(0, 0, k * 0.6, -0.4); g.addColorStop(0, hsl(hue, sat, l * (k > 0 ? 1.02 : 0.8))); g.addColorStop(1, hsl(hue - 6, sat, l * (k > 0 ? 1.22 : 0.94)));
      c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(k * 0.22, 0.2, k * 0.66, 0.08, k * 0.58, -0.24); c.quadraticCurveTo(k * 0.46, -0.36, k * 0.34, -0.5); c.quadraticCurveTo(k * 0.14, -0.72, 0, -1); c.fill();
    }
    c.strokeStyle = hsl(hue - 14, sat * 0.7, Math.min(56, l * 1.7)); c.lineWidth = 0.035; c.globalAlpha = 0.75; c.beginPath(); c.moveTo(0, 0.05); c.lineTo(0, -0.86); c.moveTo(0, -0.05); c.lineTo(0.4, -0.3); c.moveTo(0, -0.05); c.lineTo(-0.4, -0.3); c.moveTo(0, -0.35); c.lineTo(0.2, -0.56); c.moveTo(0, -0.35); c.lineTo(-0.2, -0.56); c.stroke();
    c.restore();
  };
  const hue = (): number => 74 + rnd() * 26, sat = (): number => 26 + rnd() * 18;
  cell(0, 0, 2, 2, () => {
    for (let i = 0; i < 150; i++) {
      const f = i / 149, a = rnd() * TAU, r = (0.42 - 0.1 * f) * Math.sqrt(rnd()) * (0.8 + 0.2 * Math.sin(a * 5)), old = rnd() < 0.05;
      heart(0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r, Math.PI + (rnd() - 0.5) * 2.2, 0.05 + rnd() * 0.05, old ? 44 : hue(), sat(), (9 + f * 17) * (0.85 + rnd() * 0.35));
    }
  });
  cell(2, 0, 2, 2, () => {
    const twigs: [number, number, number][] = [];
    c.strokeStyle = hsl(34, 22, 16);
    for (let i = 0; i < 14; i++) {
      const v = 0.08 + (i / 14) * 0.84, s = i % 2 ? 1 : -1, L = (0.2 + 0.28 * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.12))) * (0.55 + rnd() * 0.6), a = s * (1.15 - v * 0.75), x0 = 0.5 + Math.sin(v * 5) * 0.02, y0 = 1 - v * 0.95;
      c.lineWidth = 0.007; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x0 + Math.sin(a) * L * 0.5, y0 - Math.cos(a) * L * 0.5 - 0.02, x0 + Math.sin(a) * L, y0 - Math.cos(a) * L); c.stroke();
      for (let k = 0; k < 20; k++) { const q = (k + rnd()) / 20; twigs.push([x0 + Math.sin(a) * L * q, y0 - Math.cos(a) * L * q - 0.02 * Math.sin(q * 3.14), a + (k % 2 ? 1 : -1) * (0.75 - q * 0.4) + (rnd() - 0.5) * 0.5]); }
    }
    c.lineWidth = 0.013; c.beginPath(); c.moveTo(0.5, 1); c.quadraticCurveTo(0.53, 0.5, 0.5, 0.08); c.stroke();
    // tufts of small leaves round the branch: from afar a crown must not look like a heap of giant feathers
    for (let i = 0; i < 17; i++) {
      const b = i * 2.39996, q = 0.37 * Math.sqrt((i + 0.5) / 17), X = 0.5 + Math.sin(b) * q, Y = 0.5 - Math.cos(b) * q;
      for (let k = 0; k < 26; k++) { const e = rnd() * TAU, z = 0.1 * Math.sqrt(rnd()); twigs.push([X + Math.sin(e) * z, Y - Math.cos(e) * z, e + (rnd() - 0.5) * 1.3]); }
    }
    twigs.sort(() => rnd() - 0.5).forEach(([x, y, a], i) => blade(x, y, a, 0.036 + rnd() * 0.034, 0.018 + rnd() * 0.012, rnd() < 0.04 ? 46 : hue() - 4, sat(), (8 + (i / twigs.length) * 20) * (0.8 + rnd() * 0.4)));
  });
  cell(0, 2, 2, 2, () => {
    for (let i = 0; i < 120; i++) {
      const f = i / 119, x = 0.5 + (rnd() - 0.5) * 0.5, lean = (x - 0.5) * 0.9 + (rnd() - 0.5) * 0.45, ht = (0.4 + rnd() * 0.55) * (1 - Math.abs(lean) * 0.35), w = 0.0045 + rnd() * 0.006, dry = rnd() < 0.2, tip = Math.min(0.985, Math.max(0.015, x + lean));
      const g = c.createLinearGradient(0, 1, 0, 1 - ht), h = dry ? 44 : 66 + rnd() * 26, s = dry ? 30 : 26 + rnd() * 16;
      g.addColorStop(0, hsl(h - 14, s * 0.7, 9 + f * 6)); g.addColorStop(0.5, hsl(h, s, 17 + f * 12)); g.addColorStop(1, hsl(h - 10, s, (dry ? 40 : 28) + f * 14));
      c.fillStyle = g; c.beginPath(); c.moveTo(x - w, 1.01); c.quadraticCurveTo(x - w + lean * 0.1, 1 - ht * 0.72, tip, 1 - ht); c.quadraticCurveTo(x + w * 1.4 + lean * 0.1, 1 - ht * 0.66, x + w, 1.01); c.fill();
      if (i % 17 === 5) { c.strokeStyle = hsl(46, 30, 42); c.lineWidth = 0.003; c.beginPath(); c.moveTo(x, 1); c.quadraticCurveTo(x, 0.5, x + lean * 0.4, 0.12); c.stroke(); for (let k = 0; k < 9; k++) blade(x + lean * 0.4 - lean * 0.012 * k, 0.12 + k * 0.014, (k % 2 ? 1 : -1) * 0.5, 0.03, 0.009, 44, 30, 40); }
    }
  });
  const frond = (W: number, pairs: number, reach: number, fwd: number, body: (x: number, y: number, a: number, L: number, v: number) => void): void => {
    for (let i = 0; i < pairs; i++) for (const s of [-1, 1]) {
      const v = 0.07 + (i / pairs) * 0.91, L = reach * W * Math.sin(Math.PI * Math.min(1, 0.16 + v * 0.8)) ** 0.8 * (0.92 + rnd() * 0.14);
      body(W / 2, 0.995 - v * 0.985, s * (fwd - v * 0.35) + (rnd() - 0.5) * 0.08, L, v);
    }
  };
  cell(2, 2, 0.75, 2, (W) => {
    frond(W, 27, 0.49, 1.42, (x, y, a, L, v) => {
      const N = 11, l = 15 + v * 9 + rnd() * 3, h = 82 + rnd() * 10;
      for (let k = 0; k < N; k++) for (const s of [-1, 1]) { const q = (k + 0.5) / N; blade(x + Math.sin(a) * L * q, y - Math.cos(a) * L * q, a + s * 0.95, 0.024 * (1 - q * 0.7) + 0.007, 0.0135, h, 34, l * (0.9 + 0.3 * q)); }
      c.strokeStyle = hsl(70, 24, 24); c.lineWidth = 0.0018; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(a) * L, y - Math.cos(a) * L); c.stroke();
    });
    c.strokeStyle = hsl(52, 26, 26); c.lineWidth = 0.007; c.beginPath(); c.moveTo(W / 2, 1); c.lineTo(W / 2, 0.03); c.stroke();
  });
  cell(2.75, 2, 0.5, 2, (W) => {
    const X = (y: number) => W / 2 + Math.sin(y * 11) * W * 0.09;
    c.strokeStyle = hsl(38, 24, 18); c.lineWidth = 0.006; c.beginPath(); c.moveTo(X(0), 0); for (let i = 1; i < 40; i++) c.lineTo(X(i / 40), i / 40); c.stroke();
    for (let i = 0; i < 74; i++) { const y = rnd() ** 0.9 * 0.93, s = i % 2 ? 1 : -1, z = 0.034 + rnd() * 0.026 * (1.2 - y); heart(X(y) + s * W * (0.05 + rnd() * 0.16), y, Math.PI - s * (0.35 + rnd() * 0.7), z, hue(), sat(), 12 + (i / 74) * 15 + rnd() * 4); }
  });
  cell(3.25, 2, 0.75, 1, (W) => blade(W / 2, 0.995, 0, 0.98, W * 0.98, 92, 36, 22, 13));
  cell(3.25, 3, 0.6, 1, (W) => {
    frond(W, 44, 0.62, 0.95, (x, y, a, L, v) => blade(x, y, a, L * 1.02, 0.017, 74 + rnd() * 12, 30, 17 + v * 8 + rnd() * 6));
    c.strokeStyle = hsl(54, 32, 32); c.lineWidth = 0.013; c.beginPath(); c.moveTo(W / 2, 1); c.lineTo(W / 2, 0.02); c.stroke();
  });
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  { // modelled blades: length runs up, fibres along
    const u = n / 4, x0 = 3.86 * u, w = 0.14 * u;
    for (let i = 0; i < 26; i++) { const k = Math.abs(i / 25 - 0.5) * 2, g = c.createLinearGradient(0, 4 * u, 0, 3 * u), l = 30 + (1 - k) * 8 + rnd() * 6; g.addColorStop(0, hsl(62, 30, l * 0.5)); g.addColorStop(0.45, hsl(74, 32, l * 0.9)); g.addColorStop(1, hsl(62, 34, l * 1.25)); c.fillStyle = g; c.fillRect(x0 + (i / 26) * w, 3 * u, w / 26 + 1, u); }
  }
  c.restore();
  const px = c.getImageData(0, 0, n, n).data;
  const out = new Surface(n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = ((n - 1 - y) * n + x) * 4;
      const q = y * n + x;
      const a = px[i + 3];
      const f = 0.86 + t.mid[q] * 0.28;
      // colour bleeds into the transparent area so mip levels do not get dark fringes
      const R = a > 8 ? px[i] * f : 44, g = a > 8 ? px[i + 1] * f : 52, B = a > 8 ? px[i + 2] * f : 24;
      out.put(q, ((R + g) / 510) * 0.02 * (a / 255), R, g, B, 0.56 + (t.mid[q] - 0.5) * 0.3, 0, a);
    }
  }
  return out;
}

/** Weathered stone skin: pits, scratches, lichen, run-off. Near neutral, vertex colours give the hue. */
function plain(t: Tables): Surface {
  const { n, m, lo, mid, hi, big, small, streak } = t, out = new Surface(n), at = (f: Float32Array | Uint8Array, x: number, y: number) => f[(y & m) * n + (x & m)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = y * n + x, L = lo[q], M = mid[q], G = hi[q], L2 = at(lo, x + 149, y + 211), M2 = at(mid, x * 2 + 33, y * 2 + 77), G2 = at(hi, x * 2 + 5, y * 2 + 91), M4 = at(mid, x * 4 + 90, y * 4 + 17);
    // flaked faces: warped cells, each a slightly different plane
    const wx = x + (((M - 0.5) * n * 0.09) | 0), wy = y + (((M2 - 0.5) * n * 0.07) | 0), id = (at(big.id, wx, wy) * 0.618) % 1, ed = at(big.edge, wx, wy);
    const flake = (id - 0.5) * 0.016 * smooth(0, 0.1, ed), crack = (1 - smooth(0.004, 0.03, ed)) * smooth(0.52, 0.6, L2) * smooth(0.35, 0.5, M4);
    // bedding: thin horizontal layers that weather at different speed
    const bed = at(streak, y * 0 + x, y + (((L - 0.5) * n * 0.05) | 0)), soft = smooth(0.58, 0.72, bed) * smooth(0.45, 0.6, L);
    // travertine holes: small, sharp, in swarms
    const px = x * 3 + (((M4 - 0.5) * 40) | 0), py = y * 4 + (((M2 - 0.5) * 40) | 0), rad = 0.12 + 0.22 * ((at(small.id, px, py) * 0.754) % 1);
    const pit = (1 - smooth(rad * 0.55, rad, at(small.f1, px, py))) * smooth(0.5, 0.62, M * 0.45 + L2 * 0.55);
    const run = smooth(0.52, 0.8, at(streak, y, x + 60) * 0.65 + L * 0.35);
    // lichen crusts with ragged rims
    const lc = at(small.f1, x + (((M4 - 0.5) * 90) | 0), y + (((G - 0.5) * 26) | 0)), li = (1 - smooth(0.34, 0.42, lc + (M4 - 0.5) * 0.5)) * smooth(0.52, 0.6, at(lo, x + 400, y + 90)), warm = (at(small.id, x, y) * 0.37) % 1 > 0.72;
    const h = (M - 0.5) * 0.034 + (M2 - 0.5) * 0.02 + (M4 - 0.5) * 0.011 + (G - 0.5) * 0.006 + (G2 - 0.5) * 0.004 + flake - pit * 0.013 - crack * 0.014 - soft * 0.007 + li * 0.0022;
    const f = (1 + (M - 0.5) * 0.24 + (M4 - 0.5) * 0.2 + (G - 0.5) * 0.26 + (G2 - 0.5) * 0.2 + (L - 0.5) * 0.26 + (id - 0.5) * 0.1) * (1 - 0.62 * pit) * (1 - 0.55 * crack) * (1 - 0.1 * soft) * (1 - 0.3 * run);
    let R = 202 * f, g = 190 * f, B = 170 * f;
    R += (L2 - 0.5) * 30; B -= (L2 - 0.5) * 26;
    const k = li * (0.5 + G * 0.35), lf = 0.8 + M4 * 0.4;
    R = mix(R, (warm ? 190 : 176) * lf, k); g = mix(g, (warm ? 152 : 182) * lf, k); B = mix(B, (warm ? 74 : 150) * lf, k);
    out.put(q, h, R, g, B, clamp01(0.86 + (M4 - 0.5) * 0.2 + (G - 0.5) * 0.16 - run * 0.1));
  }
  return out;
}

function bark(t: Tables): Surface {
  const { n, m, mid, hi, lo, streak } = t, out = new Surface(n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = y * n + x, w = ((mid[q] - 0.5) * n * 0.07) | 0, s = streak[((x + w) & m) * n + ((y >> 1) & m)], s2 = streak[((x * 2 + w + 50) & m) * n + (y & m)];
    const ridge = smooth(0.3, 0.7, s * 0.65 + s2 * 0.35), f = (0.45 + ridge * 0.75) * (0.8 + hi[q] * 0.4), mo = smooth(0.52, 0.68, lo[q] * 0.7 + mid[q] * 0.3) * 0.7;
    out.put(q, ridge * 0.07 + (mid[q] - 0.5) * 0.02 + (hi[q] - 0.5) * 0.006, mix(138 * f, 84 * f, mo), mix(112 * f, 102 * f, mo), mix(84 * f, 42 * f, mo), 0.9);
  }
  return out;
}

function moss(t: Tables): Surface {
  const { n, m, lo, mid, hi, small } = t, out = new Surface(n), at = (f: Float32Array | Uint8Array, x: number, y: number) => f[(y & m) * n + (x & m)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = y * n + x, M4 = at(mid, x * 4 + 13, y * 4 + 70), M2 = at(mid, x * 2 + 31, y * 2 + 9), G = hi[q], G2 = at(hi, x * 2 + 40, y * 2 + 3), soil = smooth(0.46, 0.62, lo[q] * 0.55 + M2 * 0.45);
    // fallen leaves: scattered cells, each its own shade
    const lx = x * 2 + (((M4 - 0.5) * 50) | 0), ly = y * 3 + (((G - 0.5) * 20) | 0), id = (at(small.id, lx, ly) * 0.618) % 1, leaf = id > 0.74 ? 1 - smooth(0.3, 0.4, at(small.f1, lx, ly)) : 0;
    const f = 0.5 + M4 * 0.55 + (G - 0.5) * 0.75 + (G2 - 0.5) * 0.6, T = clamp01(mid[q] * 1.5 - 0.25), k = 0.7 + 0.5 * id;
    let R = mix(mix(62, 104, T), 108, soil) * f, g = mix(mix(76, 104, T), 88, soil) * f, B = mix(mix(32, 48, T), 62, soil) * f;
    R = mix(R, 150 * k, leaf * 0.8); g = mix(g, 112 * k, leaf * 0.8); B = mix(B, 62 * k, leaf * 0.8);
    out.put(q, (mid[q] - 0.5) * 0.05 + (M4 - 0.5) * 0.02 + (G - 0.5) * 0.016 + (G2 - 0.5) * 0.008 + leaf * 0.007, R, g, B, 0.95 - leaf * 0.15);
  }
  return out;
}

/** Invented hieroglyphs in a unit box, y down; the current fill is the paint, `cut` leaves stone standing inside a carved sign. */
const SIGNS = ['eye', 'owl', 'reed', 'water', 'sun', 'ankh', 'scarab', 'viper', 'loaf', 'mouth', 'basket', 'feather', 'djed', 'cobra', 'leg', 'house', 'sitter', 'falcon', 'jackal', 'star'] as const;
type Sign = (typeof SIGNS)[number];
const FLAT_SIGNS: Sign[] = ['eye', 'water', 'viper', 'mouth', 'basket', 'loaf', 'house'], TALL_SIGNS: Sign[] = ['reed', 'ankh', 'feather', 'djed', 'cobra', 'leg', 'sitter'], BIG_SIGNS: Sign[] = ['owl', 'falcon', 'scarab', 'jackal', 'sun', 'star', 'eye', 'sitter'];
function sign(c: OffscreenCanvasRenderingContext2D, k: Sign, x: number, y: number, w: number, h: number): void {
  const TAU = 6.2832, cut = (f: () => void): void => { c.save(); c.globalCompositeOperation = 'destination-out'; c.fillStyle = c.strokeStyle = '#000'; f(); c.restore(); };
  const poly = (...p: number[]): void => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); };
  const line = (lw: number, ...p: number[]): void => { c.lineWidth = lw; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
  const oval = (X: number, Y: number, a: number, b = a, t = 0): void => { c.beginPath(); c.ellipse(X, Y, a, b, t, 0, TAU); c.fill(); };
  const curve = (lw: number, x0: number, y0: number, ...b: number[]): void => { c.lineWidth = lw; c.beginPath(); c.moveTo(x0, y0); for (let i = 0; i < b.length; i += 6) c.bezierCurveTo(b[i], b[i + 1], b[i + 2], b[i + 3], b[i + 4], b[i + 5]); c.stroke(); };
  c.save(); c.translate(x, y); c.scale(w, h); c.lineCap = c.lineJoin = 'round';
  switch (k) {
    case 'eye':
      c.beginPath(); c.moveTo(-0.5, 0.02); c.bezierCurveTo(-0.25, -0.38, 0.2, -0.38, 0.5, 0.02); c.bezierCurveTo(0.2, 0.26, -0.25, 0.26, -0.5, 0.02); c.fill();
      cut(() => { c.lineWidth = 0.05; c.beginPath(); c.ellipse(0, -0.05, 0.17, 0.2, 0, 0, TAU); c.stroke(); });
      curve(0.07, -0.48, -0.28, -0.2, -0.52, 0.2, -0.52, 0.48, -0.26); curve(0.07, -0.04, 0.2, -0.06, 0.32, -0.1, 0.42, -0.14, 0.5); curve(0.06, 0.1, 0.2, 0.2, 0.42, 0.42, 0.44, 0.44, 0.3);
      break;
    case 'owl': case 'falcon': {
      const owl = k === 'owl';
      c.beginPath(); c.moveTo(-0.12, -0.28); c.bezierCurveTo(0.12, -0.3, 0.2, -0.1, 0.44, 0.42); c.lineTo(0.3, 0.44); c.bezierCurveTo(0.1, 0.4, -0.22, 0.3, -0.24, 0); c.bezierCurveTo(-0.26, -0.12, -0.2, -0.2, -0.12, -0.28); c.fill();
      oval(-0.12, -0.32, owl ? 0.19 : 0.15, owl ? 0.18 : 0.15);
      if (owl) { poly(-0.3, -0.5, -0.16, -0.44, -0.26, -0.36); poly(0.06, -0.5, -0.06, -0.44, 0.04, -0.36); cut(() => { oval(-0.19, -0.33, 0.045); oval(-0.05, -0.33, 0.045); }); }
      else { poly(-0.24, -0.36, -0.4, -0.24, -0.22, -0.24); cut(() => oval(-0.16, -0.34, 0.035)); }
      cut(() => { curve(0.03, -0.04, -0.12, 0.1, 0, 0.2, 0.2, 0.28, 0.36); curve(0.025, -0.08, 0.02, 0, 0.14, 0.08, 0.24, 0.16, 0.32); });
      line(0.055, -0.06, 0.3, -0.06, 0.48, -0.2, 0.48); line(0.055, 0.08, 0.34, 0.08, 0.48, -0.02, 0.48);
      break;
    }
    case 'reed':
      c.beginPath(); c.moveTo(0.02, 0.5); c.lineTo(-0.08, 0.5); c.lineTo(-0.1, 0.1); c.bezierCurveTo(-0.34, -0.1, -0.24, -0.4, 0.1, -0.5); c.bezierCurveTo(0.26, -0.3, 0.2, -0.05, 0.04, 0.1); c.fill();
      cut(() => { for (let i = 0; i < 4; i++) line(0.035, -0.12 + i * 0.02, 0.02 - i * 0.1, 0.12, -0.1 - i * 0.1); });
      break;
    case 'water': for (let j = 0; j < 3; j++) { const p: number[] = []; for (let i = 0; i <= 10; i++) p.push(-0.48 + i * 0.096, -0.3 + j * 0.3 + (i & 1 ? 0.09 : -0.09)); line(0.09, ...p); } break;
    case 'sun': oval(0, 0, 0.36); cut(() => { c.lineWidth = 0.05; c.beginPath(); c.arc(0, 0, 0.24, 0, TAU); c.stroke(); oval(0, 0, 0.06); }); break;
    case 'ankh': c.lineWidth = 0.13; c.beginPath(); c.ellipse(0, -0.25, 0.17, 0.2, 0, 0, TAU); c.stroke(); poly(-0.06, -0.06, 0.06, -0.06, 0.1, 0.5, -0.1, 0.5); poly(-0.4, -0.09, 0.4, -0.09, 0.4, 0.08, -0.4, 0.08); break;
    case 'scarab':
      oval(0, 0.1, 0.24, 0.32); oval(0, -0.24, 0.2, 0.12); oval(0, -0.38, 0.11, 0.08);
      for (const s of [-1, 1]) { line(0.05, s * 0.16, -0.2, s * 0.38, -0.32, s * 0.3, -0.5); line(0.05, s * 0.22, 0.02, s * 0.46, 0, s * 0.48, 0.14); line(0.05, s * 0.2, 0.22, s * 0.4, 0.3, s * 0.36, 0.48); }
      cut(() => { line(0.03, 0, -0.1, 0, 0.42); line(0.03, -0.2, -0.13, 0.2, -0.13); });
      break;
    case 'viper': curve(0.15, -0.4, -0.08, -0.2, -0.24, -0.1, 0.24, 0.1, 0.1, 0.24, 0, 0.34, 0.1, 0.48, 0.24); oval(-0.4, -0.08, 0.1, 0.14); line(0.05, -0.4, -0.18, -0.46, -0.44); line(0.05, -0.36, -0.18, -0.3, -0.44); break;
    case 'loaf': c.beginPath(); c.arc(0, 0.26, 0.38, Math.PI, 0); c.closePath(); c.fill(); break;
    case 'mouth': c.beginPath(); c.moveTo(-0.5, 0); c.quadraticCurveTo(0, -0.5, 0.5, 0); c.quadraticCurveTo(0, 0.5, -0.5, 0); c.fill(); cut(() => line(0.04, -0.3, 0, 0.3, 0)); break;
    case 'basket': c.beginPath(); c.ellipse(0, -0.18, 0.48, 0.5, 0, 0, Math.PI); c.closePath(); c.fill(); cut(() => { for (let i = -2; i < 3; i++) line(0.03, i * 0.15, -0.1, i * 0.11, 0.16); }); break;
    case 'feather':
      c.beginPath(); c.moveTo(-0.08, 0.5); c.bezierCurveTo(-0.2, 0, -0.26, -0.3, 0, -0.48); c.bezierCurveTo(0.26, -0.52, 0.28, -0.26, 0.12, -0.22); c.bezierCurveTo(0.16, 0.1, 0.12, 0.3, 0.04, 0.5); c.fill();
      cut(() => { curve(0.03, -0.02, 0.44, -0.06, 0.1, -0.08, -0.1, 0.02, -0.34); for (let i = 0; i < 4; i++) line(0.025, -0.04, 0.24 - i * 0.12, 0.1, 0.16 - i * 0.12); });
      break;
    case 'djed': poly(-0.2, 0.5, 0.2, 0.5, 0.1, 0.36, 0.09, -0.2, -0.09, -0.2, -0.1, 0.36); for (let i = 0; i < 4; i++) poly(-0.27, -0.5 + i * 0.13, 0.27, -0.5 + i * 0.13, 0.27, -0.42 + i * 0.13, -0.27, -0.42 + i * 0.13); break;
    case 'cobra': c.beginPath(); c.moveTo(-0.1, -0.5); c.bezierCurveTo(0.1, -0.56, 0.14, -0.4, 0.12, -0.3); c.bezierCurveTo(0.26, -0.1, 0.1, 0.12, 0.06, 0.28); c.lineTo(-0.12, 0.28); c.bezierCurveTo(-0.16, 0.1, -0.34, -0.1, -0.12, -0.34); c.lineTo(-0.28, -0.4); c.fill(); curve(0.12, -0.04, 0.26, 0, 0.5, 0.2, 0.44, 0.3, 0.36, 0.36, 0.3, 0.42, 0.34, 0.44, 0.46); cut(() => { for (let i = 0; i < 3; i++) line(0.03, -0.12, -0.12 + i * 0.12, 0.08, -0.12 + i * 0.12); }); break;
    case 'leg': poly(-0.14, -0.5, 0.1, -0.5, 0.06, 0.3, 0.34, 0.4, 0.36, 0.5, -0.12, 0.5); break;
    case 'house': c.lineWidth = 0.13; c.beginPath(); c.moveTo(-0.1, 0.32); c.lineTo(-0.42, 0.32); c.lineTo(-0.42, -0.32); c.lineTo(0.42, -0.32); c.lineTo(0.42, 0.32); c.lineTo(0.16, 0.32); c.stroke(); break;
    case 'sitter': oval(-0.03, -0.34, 0.13, 0.13); poly(-0.02, -0.46, 0.14, -0.44, 0.17, -0.16, 0.04, -0.2); poly(-0.12, -0.2, 0.16, -0.2, 0.26, 0.44, -0.08, 0.44, -0.18, 0.12); poly(-0.2, 0.06, -0.36, 0.1, -0.3, 0.5, 0.28, 0.5, 0.28, 0.36, -0.12, 0.34); line(0.06, -0.08, -0.12, -0.32, -0.02, -0.38, -0.2); cut(() => { line(0.03, -0.1, 0.3, 0.16, 0.3); line(0.025, -0.08, -0.18, 0.12, -0.18); }); break;
    case 'jackal': poly(-0.5, 0.36, 0.44, 0.36, 0.44, 0.5, -0.5, 0.5); c.beginPath(); c.moveTo(-0.44, 0.34); c.lineTo(-0.2, 0.22); c.lineTo(-0.24, -0.1); c.lineTo(-0.46, -0.16); c.lineTo(-0.24, -0.3); c.lineTo(-0.2, -0.5); c.lineTo(-0.08, -0.28); c.bezierCurveTo(0.02, 0, 0.3, 0, 0.36, 0.2); c.lineTo(0.42, 0.34); c.fill(); curve(0.06, 0.34, 0.2, 0.46, 0.2, 0.47, 0.32, 0.46, 0.44); cut(() => line(0.03, -0.18, 0.3, 0.3, 0.3)); break;
    case 'star': c.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - 1.5708, r = i & 1 ? 0.13 : 0.46; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); break;
  }
  c.restore();
}

/** Tile of 4 m: eight columns of .5 m in the lower three metres (v 0..0.75), two lines of large signs above. Alpha = carved, colour = paint. */
function glyphSheet(n: number): Uint8ClampedArray {
  const cv = new OffscreenCanvas(n, n), c = cv.getContext('2d', { willReadFrequently: true })!, rnd = mulberry(1922);
  const PAINT = ['rgb(204 148 62)', 'rgb(58 104 142)', 'rgb(158 66 44)', 'rgb(58 104 142)', 'rgb(94 124 92)', 'rgb(82 66 56)'];
  const pick = <T>(l: readonly T[]): T => l[Math.floor(rnd() * l.length)], ink = (): void => { c.fillStyle = c.strokeStyle = pick(PAINT); };
  c.scale(n / 4, n / 4);
  const put = (k: Sign, x: number, y: number, w: number, h: number): void => { ink(); if (k === 'sun') c.fillStyle = PAINT[2]; sign(c, k, x, y, w, h); };
  /** one group of signs around (x, y), s = size of the square */
  const group = (x: number, y: number, s: number): void => {
    const q = rnd(), h = s / 2;
    if (q < 0.3) put(pick(BIG_SIGNS), x, y, s * 0.94, s * 0.94);
    else if (q < 0.5) { put(pick(FLAT_SIGNS), x, y - h * 0.52, s * 0.96, h * 0.86); put(pick(FLAT_SIGNS), x, y + h * 0.52, s * 0.96, h * 0.86); }
    else if (q < 0.7) { put(pick(TALL_SIGNS), x - h * 0.48, y, h, s * 0.96); put(pick(TALL_SIGNS), x + h * 0.5, y, h, s * 0.96); }
    else if (q < 0.86) { put(pick(TALL_SIGNS), x - h * 0.55, y, h * 0.9, s * 0.96); put(pick(FLAT_SIGNS), x + h * 0.42, y - h * 0.5, h * 1.1, h * 0.72); put(pick(['loaf', 'sun', 'mouth', 'basket'] as const), x + h * 0.42, y + h * 0.5, h * 0.95, h * 0.72); }
    else { put(pick(['owl', 'falcon'] as const), x - h * 0.12, y, s * 0.8, s * 0.96); put('loaf', x + h * 0.7, y - h * 0.6, h * 0.55, h * 0.6); }
  };
  c.fillStyle = PAINT[5];
  for (let i = 0; i < 8; i++) for (const d of [-0.014, 0.014]) c.fillRect((((i * 0.5 + d) % 4) + 4) % 4 - 0.0055, 1.02, 0.011, 2.96);
  for (const y of [0.012, 0.5, 0.985]) for (const d of [-0.012, 0.014]) c.fillRect(0, y + d - 0.005, 4, 0.012);
  for (let i = 0; i < 8; i++) {
    const x = i * 0.5 + 0.25, ring = Math.floor(rnd() * 5);
    for (const y of [0.256, 0.744]) group(x, y, 0.4);
    for (let j = 0; j < 6; j++) {
      const y = 1.25 + j * 0.5;
      if (j === ring && i % 2 === 0) { // the name of a king inside a loop of rope
        c.strokeStyle = PAINT[0]; c.lineWidth = 0.026; c.beginPath(); c.roundRect(x - 0.19, y - 0.21, 0.38, 0.86, 0.18); c.stroke(); c.fillStyle = PAINT[0]; c.fillRect(x - 0.2, y + 0.675, 0.4, 0.03);
        put('sun', x, y - 0.06, 0.2, 0.2); put(pick(['scarab', 'cobra', 'feather'] as const), x, y + 0.2, 0.24, 0.28); put('basket', x, y + 0.48, 0.24, 0.16); j++;
      } else group(x, y, 0.41);
    }
  }
  return c.getImageData(0, 0, n, n).data;
}

/** Pale limestone with rows and columns of sunk, once painted signs. */
function glyphs(t: Tables): Surface {
  const { n, m, lo, mid, hi, big, small } = t, out = new Surface(n), px = glyphSheet(n), mask = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) mask[y * n + x] = px[((n - 1 - y) * n + x) * 4 + 3] / 255;
  const wide = blur(mask, n, Math.max(1, Math.round(n / 200)));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = y * n + x, i = ((n - 1 - y) * n + x) * 4, L = lo[q], M = mid[q], G = hi[q];
    const L2 = lo[((y + 122) & m) * n + ((x + 222) & m)], M2 = mid[((y * 2 + 8) & m) * n + ((x * 2 + 99) & m)], M4 = mid[((y * 4 + 31) & m) * n + ((x * 4 + 7) & m)];
    const worn = smooth(0.6, 0.76, L2 * 0.55 + M2 * 0.45), a = mask[q] * (1 - worn * 0.7);
    const crack = (1 - smooth(0, 0.022, big.edge[((y + ((M * 70) | 0)) & m) * n + ((x + ((M2 * 40) | 0)) & m)])) * smooth(0.54, 0.6, L);
    const pit = smooth(0.62, 0.76, M2 * 0.6 + M4 * 0.4) * (1 - smooth(0.12, 0.4, small.f1[q]));
    // sunk relief: steep at the outline, the figure swells back towards the face of the wall
    const swell = smooth(0.5, 1, wide[q]);
    const h = -a * (0.034 - 0.02 * swell) + (M - 0.5) * 0.007 + (M2 - 0.5) * 0.005 + (G - 0.5) * 0.002 - crack * 0.016 - pit * 0.009 - worn * 0.006;
    const f = 1 + (M - 0.5) * 0.2 + (M4 - 0.5) * 0.16 + (G - 0.5) * 0.2, tone = clamp01(L * 1.6 - 0.3), hue = (L2 - 0.5) * 26;
    let R = (mix(226, 204, tone) + hue) * f, g = mix(205, 176, tone) * f, B = (mix(168, 134, tone) - hue * 0.8) * f;
    const pig = a * mix(0.12, 0.76, smooth(0.38, 0.6, M * 0.45 + L2 * 0.55)) * (0.82 + G * 0.3);
    R = mix(R, px[i] * f, pig); g = mix(g, px[i + 1] * f, pig); B = mix(B, px[i + 2] * f, pig);
    // dust and shade gather along the cut
    const shade = clamp01(a * (1 - swell) * 0.5 + (1 - a) * wide[q] * 0.2 + crack * 0.7 + pit * 0.45);
    out.put(q, h, R * (1 - shade * 0.62), g * (1 - shade * 0.68), B * (1 - shade * 0.72), clamp01(0.82 + (M - 0.5) * 0.2 + (G - 0.5) * 0.12));
  }
  return out;
}

/** Wind ripples a hand wide on swells of a metre; crests of coarse pale grains, dark heavy ones in the troughs. */
function sand(t: Tables): Surface {
  const { n, m, lo, mid, hi } = t, out = new Surface(n), calm = blur(blur(lo, n, n >> 5), n, n >> 5);
  /** gentle windward side, steep lee */
  const wave = (p: number): number => { const f = p - Math.floor(p); return f < 0.66 ? smooth(0, 0.66, f) : 1 - smooth(0.66, 1, f); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = y * n + x, L = lo[q], M = mid[q], G = hi[q], L2 = lo[((y + 180) & m) * n + ((x + 260) & m)], G2 = hi[((y * 2 + 9) & m) * n + ((x * 2 + 41) & m)], v = y / n;
    const bend = (calm[q] - 0.5) * 5.5 + (L - 0.5) * 0.7 + (M - 0.5) * 0.35;
    // two sets that differ by two crests: where they swap, ripples fork and end
    const k = smooth(0.42, 0.58, calm[((y + 180) & m) * n + ((x + 260) & m)]), a = wave(v * 30 + bend), b = wave(v * 28 + bend * 0.9 + 0.4), rip = mix(a, b, k);
    const amp = 0.5 + 0.5 * smooth(0.36, 0.56, M * 0.45 + lo[((y + 60) & m) * n + ((x + 120) & m)] * 0.55), swell = wave(v * 4 + (calm[((y + 90) & m) * n + ((x + 300) & m)] - 0.5) * 4 + (L2 - 0.5) * 0.4);
    const f = 1 + (G - 0.5) * 0.24 + (G2 - 0.5) * 0.2 + (rip - 0.5) * 0.17 * amp + (swell - 0.5) * 0.05, dark = smooth(0.7, 0.8, G2 * 0.6 + G * 0.4) * 0.4, warm = (M - 0.5) * 16;
    out.put(q, rip * 0.0135 * amp + swell * 0.02 + (M - 0.5) * 0.006 + (G - 0.5) * 0.0022 + (G2 - 0.5) * 0.0016, mix(218 + warm, 150, dark) * f, mix(176, 112, dark) * f, mix(122 - warm, 74, dark) * f, clamp01(0.94 - (G2 - 0.5) * 0.12));
  }
  return out;
}

/** RGBA noise for shaders, 256 px */
export function paintNoise(t: Tables): Uint8ClampedArray {
  const px = new Uint8ClampedArray(256 * 256 * 4);
  for (let y = 0, i = 0; y < 256; y++) for (let x = 0; x < 256; x++, i += 4) {
    const q = y * 2 * 512 + x * 2;
    px[i] = t.lo[q] * 255; px[i + 1] = t.mid[q] * 255; px[i + 2] = t.hi[q] * 255; px[i + 3] = t.big.f1[q] * 255;
  }
  return px;
}
export function paintDetail({ lo, mid, hi, small, n, m }: Tables): Uint8ClampedArray {
  const h = new Float32Array(n * n), px = new Uint8ClampedArray(n * n * 4);
  for (let q = 0; q < h.length; q++) h[q] = mid[q] * 0.5 + hi[q] * 0.42 - (1 - smooth(0.08, 0.34, small.f1[q])) * 0.3 * (mid[q] > 0.52 ? 1 : 0) + lo[q] * 0.2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = y * n + x, i = q * 4;
    const dx = (h[y * n + ((x + 1) & m)] - h[y * n + ((x - 1) & m)]) * 3.2;
    const dy = (h[((y + 1) & m) * n + x] - h[((y - 1) & m) * n + x]) * 3.2;
    const l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
    px[i] = 128 + (h[q] - 0.56) * 210; px[i + 1] = 127.5 - dy * l; px[i + 2] = 128 + (hi[q] - 0.5) * 150; px[i + 3] = 127.5 - dx * l;
  }
  return px;
}

/** Pure generator, no Babylon and (except relief, glyphs and leaf) no DOM. */
export function paint(name: MatName, t: Tables): PixelSet {
  switch (name) {
    case 'sandstone':
      return masonry(t, whole(t), {
        a: [214, 178, 126], b: [178, 134, 86], mortar: [126, 104, 74], joint: 0.012, bevel: 0.036, depth: 0.045, offset: 0.034,
        grain: 0.017, pits: 0.35, cracks: 0.45, moss: 0.27, rough: 0.86, chips: 0.5, streaks: 0.22,
      }).finish(1.15, 0.06, 55);
    case 'paving':
      return masonry(t, whole(t), {
        a: [184, 168, 140], b: [148, 128, 100], mortar: [92, 84, 58], joint: 0.012, bevel: 0.03, depth: 0.03, offset: 0.03,
        grain: 0.015, pits: 0.7, cracks: 0.6, moss: 0.3, rough: 0.84, chips: 0.38, streaks: 0,
      }).finish(1.2, 0.05, 40);
    case 'wetStone':
      return masonry(t, whole(t), {
        a: [112, 110, 104], b: [78, 82, 84], mortar: [44, 46, 44], joint: 0.013, bevel: 0.05, depth: 0.055, offset: 0.04,
        grain: 0.018, pits: 0.7, cracks: 0.5, moss: 0.2, rough: 0.62, chips: 0.6, streaks: 0.6, puddle: 0.42,
      }).finish(1.1, 0.07, 48);
    case 'templeStone':
      return masonry(t, whole(t), {
        a: [222, 200, 162], b: [196, 168, 126], mortar: [142, 118, 86], joint: 0.005, bevel: 0.012, depth: 0.016, offset: 0.008,
        grain: 0.006, pits: 0.5, cracks: 0.3, moss: 0, rough: 0.7, chips: 0.12, streaks: 0.16, margin: 0.008, veins: 0.12,
      }).finish(1.2, 0.05, 110);
    case 'sanctum':
      return masonry(t, whole(t), {
        a: [232, 196, 156], b: [206, 150, 106], mortar: [150, 106, 74], joint: 0.007, bevel: 0.024, depth: 0.03, offset: 0.018,
        grain: 0.009, pits: 0.7, cracks: 0.5, moss: 0, rough: 0.78, chips: 0.26, streaks: 0.16, veins: 0.42, puddle: 0.14,
      }).finish(1.15, 0.06, 70);
    case 'mossStone':
      return masonry(t, whole(t), {
        a: [150, 138, 108], b: [112, 104, 84], mortar: [60, 58, 38], joint: 0.014, bevel: 0.045, depth: 0.05, offset: 0.04,
        grain: 0.018, pits: 0.6, cracks: 0.4, moss: 0.5, rough: 0.85, chips: 0.5, streaks: 0.4,
      }).finish(1.1, 0.06, 50);
    case 'cliff': return cliff(t).finish(1, 0.12, 16);
    case 'caveRock': return caveRock(t).finish(0.85, 0.08, 22);
    case 'templeFloor': return marble(t).finish(1.2, 0.03, 260);
    case 'relief': return relief(t).finish(1.25, 0.07, 42);
    case 'gold': return metal(t, 'gold').finish(0.7, 0.03, 45);
    case 'bronze': return metal(t, 'bronze').finish(1.3, 0.03, 90);
    case 'iron': return metal(t, 'iron').finish(1.8, 0.03, 110);
    case 'steel': return metal(t, 'steel').finish(1, 0.03, 100);
    case 'wood': return wood(t).finish(1.2, 0.03, 90);
    case 'dirt': return dirt(t).finish(1, 0.06, 40);
    case 'ashlar': return plain(t).finish(1.1, 0.06, 40);
    case 'bark': return bark(t).finish(1.1, 0.05, 40);
    case 'moss': return moss(t).finish(1, 0.05, 40);
    case 'sand': return sand(t).finish(1, 0.05, 34);
    case 'glyphs': return glyphs(t).finish(1.15, 0.05, 46);
    case 'leaf': return leaf(t).finish(1, 0.04, 60, 1);
  }
}
