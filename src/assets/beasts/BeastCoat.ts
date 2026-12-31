// Paints the coat of an animal: tens of thousands of single hairs laid like shingles from tail to nose, with markings, clumps and a relief map.
// No Babylon in here: it runs in a web worker.
import type { Col, V3 } from '../NinaSculpt';
import type { Part, Species } from './species';

const { abs, hypot, max, min, sin } = Math;
const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mulberry32 = (a: number) => (): number => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export type Region = 'body' | 'head' | 'hind' | 'fore' | 'tail' | 'jaw' | 'paw' | 'earF' | 'earB';
/** x, y, width, height on a 1024 x 2048 sheet */
const SHEET: Record<Region, readonly [number, number, number, number]> = {
  body: [0, 0, 1024, 1024], head: [0, 1024, 512, 512], hind: [512, 1024, 256, 512], fore: [768, 1024, 256, 512],
  tail: [0, 1536, 192, 512], jaw: [192, 1536, 192, 256], paw: [192, 1792, 256, 256], earF: [448, 1536, 128, 128], earB: [576, 1536, 128, 128],
};
const PAD = 6;
export const sheetUv = (r: Region, u: number, v: number): [number, number] => { const s = SHEET[r]; return [(s[0] + PAD + u * (s[2] - 2 * PAD)) / 1024, (s[1] + PAD + v * (s[3] - 2 * PAD)) / 2048]; };

/** surface of one part: rows of points round it, at growing distance v (0..1) along it */
export interface Patch { region: Region; part: Part; cols: number; v: number[]; p: V3[]; n: V3[]; k: number[]; /** length of the hair, where it differs */ h: number[]; len: number; round: number; /** +1: hair tips point to growing v */ dir: 1 | -1; hair: number }

/** eye rims, lips, nose leather and whisker spots over the plain colour of the head */
function face(s: Species, part: Part, q: V3, c: Col): Col {
  const ink: Col = [0.012, 0.01, 0.009], r = s.eyeR, x = abs(q[0]), up = q[1] - s.mouth;
  if (part === 'jaw') return lerp3(c, ink, smooth(-0.7 * r, -0.1 * r, up) * s.mark.lip);
  const dx = x - s.eye[0], dy = q[1] - s.eye[1], dz = q[2] - s.eye[2], d = hypot(dx, dy * 1.35, dz * 0.8) / r;
  c = lerp3(c, ink, smooth(1.5, 1.2, d));
  // the tear line runs from the inner corner down along the muzzle
  c = lerp3(c, ink, smooth(0.5, 0.15, abs(dy + dz * 0.5) / r) * smooth(0, 1, dz / r) * smooth(3.2, 1.4, dz / r) * 0.75);
  if (q[2] > s.corner - r) {
    c = lerp3(c, ink, smooth(0.8 * r * s.mark.lip, 0.1 * r, up) * 0.95 * smooth(s.corner - r, s.corner + r, q[2]));
    // rows of dots the whiskers grow from
    const z0 = s.snout - s.nose[2] * 4, a = (q[2] - z0) / (s.snout - z0), row = up / (r * 0.6) - 0.9;
    if (a > 0 && a < 0.62 && row > 0.2 && row < 3.3) { const i = Math.round(row), z = (q[2] / (r * 0.75) + i * 0.5) % 1; c = lerp3(c, ink, smooth(0.34, 0.14, hypot(row - i, abs(z) - 0.5)) * s.mark.dots); }
    // leather round the nose and the groove below it
    const nz = s.snout - s.nose[2] * 0.9; c = lerp3(c, s.mark.nose, smooth(nz - 0.3 * s.nose[2], nz, q[2]) * smooth(1.25, 0.9, hypot(x, (q[1] - s.nose[1]) * 1.2) / s.nose[2])); c = lerp3(c, ink, smooth(0.0035, 0.001, x) * smooth(nz - s.nose[2] * 0.5, nz, q[2]) * smooth(s.nose[1], s.nose[1] - s.nose[2] * 0.5, q[1]));
  }
  return c;
}
/** colour of the coat without single hairs */
export function tone(s: Species, part: Part, p: V3, n: V3, k: number): Col {
  const q = sub(p, s.head), c = s.coat(part, p, n, k, q); return part === 'head' || part === 'jaw' ? face(s, part, q, c) : c;
}

export function paintCoat(s: Species, patches: Patch[], half: boolean): { albedo: Uint8Array; normal: Uint8Array; w: number; h: number } {
  const Q = half ? 0.5 : 1, W = 1024 * Q, H = 2048 * Q, albedo = new Uint8Array(W * H * 4), normal = new Uint8Array(W * H * 4), rnd = mulberry32(4242), gam = new Uint8Array(4097);
  for (let i = 0; i <= 4096; i++) gam[i] = Math.round(255 * (i / 4096) ** (1 / 2.2));
  const srgb = (v: number): number => gam[(clamp(v) * 4096) | 0];
  for (const m of patches) {
    const [X, Y, RW, RH] = SHEET[m.region].map((v) => v * Q), pad = PAD * Q, w = RW - 2 * pad, h = RH - 2 * pad, N = w * h, rgb = new Float32Array(N * 3), hgt = new Float32Array(N);
    const at = (u: number, v: number): Col => {
      let r = 0; while (r < m.v.length - 2 && m.v[r + 1] < v) r++;
      const f = clamp((v - m.v[r]) / max(1e-6, m.v[r + 1] - m.v[r])), x = clamp(u, 0, 0.9999) * (m.cols - 1), c = x | 0, g = x - c, a = r * m.cols + c, b = a + m.cols, l = <T extends V3>(q: T[]): V3 => lerp3(lerp3(q[a], q[a + 1], g), lerp3(q[b], q[b + 1], g), f);
      if (m.h.length) short[lat] = clamp(mix(mix(m.h[a], m.h[a + 1], g), mix(m.h[b], m.h[b + 1], g), f) / m.hair, 0.12, 1);
      return tone(s, m.part, l(m.p), l(m.n), mix(m.k[a], m.k[b], f));
    };
    // colours of the markings on a lattice, a dark ground coat under the hairs
    const GX = Math.round(min(160, SHEET[m.region][2] / 3)), GY = Math.round(min(200, SHEET[m.region][3] / 3)), base = new Float32Array((GX + 1) * (GY + 1) * 3), short = new Float32Array((GX + 1) * (GY + 1)).fill(1); let lat = 0;
    for (let j = 0, o = 0; j <= GY; j++) for (let i = 0; i <= GX; i++, o += 3) { lat = o / 3; base.set(at(i / GX, j / GY), o); }
    const pick = (u: number, v: number): number => (Math.round(clamp(v) * GY) * (GX + 1) + Math.round(clamp(u) * GX)) * 3;
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 3) { const c = pick(x / w, y / h), d = mix(0.92, 0.45, smooth(0.15, 0.7, short[c / 3])); rgb[o] = base[c] * d; rgb[o + 1] = base[c + 1] * d; rgb[o + 2] = base[c + 2] * d; }
    const mean = 0.35 + 0.65 * (short.reduce((q, v) => q + v, 0) / short.length), long = clamp((m.hair / m.len) * h * s.grain.long, 7 * Q + 2, 58 * Q), fat = (1.15 * Q + 0.35) * s.grain.fat, total = Math.round((N / (long * mean * fat * 2)) * 3.4), cw = max(8 * Q, long * 0.42), cells = Math.ceil(w / cw), flow = [rnd() * 6, rnd() * 6, rnd() * 6];
    for (let i = 0; i < total; i++) {
      // from the far end towards the root of the coat, so each hair covers the roots behind it
      const e = (i + rnd() * total * 0.012) / total, v = m.dir > 0 ? 1.03 - e * 1.06 : e * 1.06 - 0.03, u = rnd(), ci = pick(u + (rnd() - 0.5) / GX, v + (rnd() - 0.5) / GY), c: Col = [base[ci], base[ci + 1], base[ci + 2]], g = s.grain, sh = smooth(0.1, 0.65, short[ci / 3]), y0 = v * h, x0 = u * w;
      const cx = Math.floor(x0 / cw), cy = Math.floor(y0 / (cw * 1.9) + (cx % 2) * 0.5), id = Math.sin((((cx + cells) % cells) * 127.1 + cy * 311.7)) * 43758.5, r1 = id - Math.floor(id), r2 = (r1 * 57.3) % 1;
      const lean = 0.2 * sin(u * 12.566 + flow[0]) * sin(v * 9 + flow[1]) + 0.12 * sin(v * 23 + flow[2] + u * 6.283), pull = ((cx + 0.2 + r1 * 0.6) * cw - x0) * 0.75, curl = (rnd() - 0.5) * 0.22 * long;
      const L = max(4, long * short[ci / 3] * (0.6 + 0.6 * rnd())), kind = rnd(), val = (1 + (rnd() - 0.5) * 0.5 * g.vary * mix(0.5, 1, sh)) * (1 + (r2 - 0.5) * 0.4 * g.vary * sh), top = 0.35 + 0.65 * rnd(), warm = 1 + (rnd() - 0.5) * 0.12;
      const dark = kind < g.dark * mix(0.35, 1, sh), light = !dark && kind > 1 - g.light, tip: Col = dark ? [c[0] * g.tip, c[1] * g.tip, c[2] * g.tip] : light ? lerp3(c, g.pale, 0.42) : [c[0] * 1.12, c[1] * 1.1, c[2] * 1.06];
      for (let j = 0; j < L; j++) {
        const t = j / L, y = Math.round(y0 + m.dir * j); if (y < 0 || y >= h) continue;
        const x = x0 + lean * j + pull * t * t + curl * t * (1 - t) * 2, z = mix(1 - 0.5 * g.vary * mix(0.3, 1, sh), 1.12, smooth(0, 0.45, t)) * val, b = smooth(0.35, 0.75, t), q = 1 - 0.55 * t, hh = top * (0.45 + 0.55 * sin(t * 2.6));
        const R = (c[0] + (tip[0] - c[0]) * b) * z * warm, Gn = (c[1] + (tip[1] - c[1]) * b) * z, Bl = (c[2] + (tip[2] - c[2]) * b) * z, x1 = Math.floor(x - fat / 2), x2 = Math.ceil(x + fat / 2);
        for (let xx = x1; xx <= x2; xx++) {
          const cov = clamp(fat * q + 0.5 - abs(xx - x)); if (cov < 0.05) continue;
          const o = y * w + ((xx % w) + w) % w, a = cov * 0.86, i3 = o * 3;
          rgb[i3] += (R - rgb[i3]) * a; rgb[i3 + 1] += (Gn - rgb[i3 + 1]) * a; rgb[i3 + 2] += (Bl - rgb[i3 + 2]) * a;
          hgt[o] += (hh - hgt[o]) * a;
        }
      }
    }
    const wrap = m.part !== 'ear', deep = 1.5 * s.grain.vary * (half ? 0.7 : 1);
    for (let y = -pad; y < h + pad; y++) for (let x = -pad; x < w + pad; x++) {
      const yy = clamp(y, 0, h - 1), xx = wrap ? (x + w) % w : clamp(x, 0, w - 1), o = yy * w + xx, d = ((Y + pad + y) * W + X + pad + x) * 4;
      const gx = (hgt[yy * w + (wrap ? (xx + 1) % w : min(w - 1, xx + 1))] - hgt[yy * w + (wrap ? (xx + w - 1) % w : max(0, xx - 1))]) * deep, gy = (hgt[min(h - 1, yy + 1) * w + xx] - hgt[max(0, yy - 1) * w + xx]) * deep, l = 127 / hypot(gx, gy, 1);
      // gaps between the hairs are in shadow
      const ao = mix(1 - 0.32 * s.grain.vary * smooth(0.1, 0.65, short[pick(xx / w, yy / h) / 3]), 1.06, smooth(0.08, 0.6, hgt[o]));
      for (let k = 0; k < 3; k++) albedo[d + k] = srgb(rgb[o * 3 + k] * ao);
      albedo[d + 3] = 255; normal[d] = 128 - gx * l; normal[d + 1] = 128 - gy * l; normal[d + 2] = 128 + l; normal[d + 3] = 255;
    }
  }
  return { albedo, normal, w: W, h: H };
}
