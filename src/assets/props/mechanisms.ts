import type { Material } from '@babylonjs/core/Materials/material';
import { hash3, lerp, rng, smooth, type Geo, type Kit, type V3 } from '../Geometry';
import { rock } from './nature';
import { pedestal, stone, vary } from './stone';

const TAU = Math.PI * 2;
type P2 = [number, number];

export const LINK_PITCH = 0.19;
/** heavy links hanging down from y = 0; returns indices per link (links are consecutive in the index buffer) */
export function chain(g: Geo, L: number, s = 1): number {
  const pitch = LINK_PITCH * s, n = Math.max(1, Math.round(L / pitch)), wr = 0.024 * s, hw = 0.042 * s, hl = pitch * L / (n * pitch) / 2 + wr * 0.85 - hw;
  const path: V3[] = [];
  for (let i = 0; i <= 8; i++) { const a = ((i % 8) / 8) * TAU + TAU / 16; path.push([Math.cos(a) * hw, Math.sin(a) * hw + Math.sign(Math.sin(a)) * hl, 0]); }
  let per = 0;
  for (let i = 0; i < n; i++) {
    const at = g.ni, l = 0.85 + 0.15 * hash3(i, 3, 5);
    g.tint(l).push(0, (-(i + 0.5) * L) / n, 0, 0, (i & 1 ? Math.PI / 2 : 0) + 0.2, 0).begin(70).tube(path, wr, 4).pop();
    per = g.ni - at;
  }
  g.tint(1);
  return per;
}

export function gearDims(radius: number, teeth: number): { root: number; pitch: number } {
  const d = Math.min(radius * 0.2, (0.85 * TAU * radius) / teeth / 1.6);
  return { root: radius - d, pitch: radius - d / 2 };
}

export function gear(g: Geo, o: { radius: number; thickness: number; teeth: number }): void {
  const { radius: R, thickness: T, teeth: N } = o, h = T / 2, { root } = gearDims(R, N), ch = Math.min(0.04, T * 0.12, R * 0.02), cap = Math.min(0.035, T * 0.15);
  const fr = [0, 0.3, 0.42, 0.88], rd = [root, root, R, R];
  // toothed rim
  g.offset(0.2, 0.4).begin(30).grid(N * 4, 5, (i, j, p) => {
    const q = i % (N * 4), a = ((((q / 4) | 0) + fr[q % 4] + 0.06) / N) * TAU, tip = q % 4 > 1;
    const r = j === 0 || j === 5 ? root * 0.95 : j === 1 || j === 4 ? rd[q % 4] - ch : rd[q % 4];
    p[0] = Math.sin(a) * r; p[1] = [-h, -h, -h + ch, h - ch, h, h][j]; p[2] = Math.cos(a) * r;
    g.tint(tip ? (j === 1 || j === 4 ? 1.15 : 1) : j === 0 || j === 5 ? 0.92 : 0.62);
  });
  const S = N >= 20 ? 8 : 6, sub = 9, n = S * sub;
  // spoke pattern: 0 and 7,8 on the spoke, 1..6 in the sunken panel
  const ang = (i: number) => { const s = (i / sub) | 0, f = i % sub, e = 0.012; return ((s + (f === 0 ? 0 : f === 1 ? e : f <= 6 ? e + ((f - 1) / 5) * (0.74 - e) : f === 7 ? 0.74 + e : 0.88)) / S) * TAU; };
  const prof: [number, number, number][] = [
    [0.955, -0.001, 0.92], [0.925, 0, 0.98], [0.918, -0.8, 0.5], [0.888, -0.8, 0.5], [0.881, 0, 1], [0.79, 0, 1], [0.783, -0.8, 0.5], [0.765, -0.8, 0.5], [0.758, 0, 1],
    [0.735, 0, 1.03], [0.727, -1, 0.62], [0.37, -1, 0.66], [0.362, 0, 1.03], [0.3, 0, 1], [0.293, -0.8, 0.5], [0.27, -0.8, 0.5], [0.263, 0, 1.05], [0.13, 0, 1.05], [0.12, -0.8, 0.45], [0, -0.8, 0.45],
  ];
  g.begin(35).grid(n, prof.length - 1, (i, j, p) => {
    const q = i % n, a = ang(q), f = q % sub, [r, dy, l] = prof[j], panel = j === 10 || j === 11, solid = panel && (f === 0 || f > 6);
    p[0] = Math.sin(a) * r * root; p[1] = h + (solid ? 0 : dy) * cap; p[2] = Math.cos(a) * r * root;
    g.tint(solid ? 1.03 : l);
  });
  g.tint(0.7).begin(20).grid(n, 1, (i, j, p) => { const a = ang(i % n), r = j ? 0 : root * 0.955; p[0] = Math.sin(a) * r; p[1] = -h + 0.001; p[2] = Math.cos(a) * r; }, true);
  // raised ticks in the outer groove, rivets on the spokes
  g.tint(1.05);
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * TAU, r = root * 0.835, w = root * 0.02, l = root * (i % 2 ? 0.022 : 0.034);
    g.push(Math.sin(a) * r, h - 0.001, Math.cos(a) * r, -Math.PI / 2, 0, 0).push(0, 0, 0, 0, 0, a).begin(25).prism([[-w, 0], [0, -l], [w, 0], [0, l]], cap * 0.55, cap * 0.2, 0, false).pop().pop();
  }
  for (let i = 0; i < S; i++) for (const r of [0.33, 0.68]) {
    const a = ((i + 0.875) / S) * TAU;
    g.push(Math.sin(a) * r * root, h, Math.cos(a) * r * root).begin(60).lathe([[root * 0.022, 0], [root * 0.016, cap * 0.6], [0, cap * 0.8]], 8).pop();
  }
  g.tint(1);
}

export function leverBase(k: Kit): void {
  const g = k.g('templeStone'), b = k.g('bronze'), rnd = rng(12);
  g.push(0, 0.09, 0); stone(g, 0.7, 0.18, 0.62, rnd, { cap: 160, ao: 0.4 }); g.pop();
  g.push(0, 0.29, 0); stone(g, 0.5, 0.24, 0.44, rnd); g.pop();
  // two cheeks holding the axle, quadrant arc between them
  for (const s of [-1, 1]) {
    b.push(s * 0.09, 0.41, 0, 0, Math.PI / 2, 0).push(0, 0, -0.025).begin(35).tint(1);
    const o: P2[] = [[-0.19, 0], [0.19, 0]];
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; o.push([Math.cos(a) * 0.16, 0.13 + Math.sin(a) * 0.12]); }
    b.prism(o, 0.05, 0.012).pop().pop();
    k.g('gold').push(s * 0.118, 0.5, 0, 0, 0, (-s * Math.PI) / 2).begin(50).lathe([[0.06, 0], [0.05, 0.02], [0.025, 0.035], [0, 0.04]], 14).pop();
  }
  b.push(0, 0.405, 0).begin(40).box(0.42, 0.025, 0.4, { bevel: 0.008 }).pop();
}
export function leverArm(k: Kit): void {
  const b = k.g('bronze'), au = k.g('gold');
  b.push(0, 0, 0, 0, 0, Math.PI / 2).begin(40).lathe([[0, -0.06], [0.07, -0.06], [0.07, 0.06], [0, 0.06]], 16).pop();
  b.begin(50).lathe([[0.036, 0.04], [0.032, 0.18], [0.04, 0.2], [0.04, 0.23], [0.028, 0.25], [0.022, 0.5], [0.034, 0.52]], 12);
  k.g('wood').begin(50).tint(0.7).lathe([[0.034, 0.52], [0.04, 0.6], [0.036, 0.68], [0.03, 0.7]], 12);
  au.begin(60).lathe([[0.03, 0.695], [0.05, 0.71], [0.03, 0.725], [0.045, 0.745], [0.056, 0.775], [0.045, 0.805], [0, 0.822]], 14);
}

export function counterweight(k: Kit, S: number, chainLen: number): void {
  const g = k.g('templeStone'), i = k.g('iron'), rnd = rng(S * 31), h = S / 2;
  stone(g, S, S, S, rnd, { cap: 300, bevel: S * 0.05, chip: 1 });
  for (const y of [-0.28, 0.28]) i.push(0, y * S, 0).begin(40).tint(0.95).box(S * 1.025, S * 0.1, S * 1.025, { bevel: 0.008, ao: 0 }).pop();
  for (const y of [-0.28, 0.28]) for (let f = 0; f < 4; f++) for (const x of [-0.35, 0, 0.35]) i.push(0, y * S, 0, 0, (f * Math.PI) / 2).push(x * S, 0, h * 1.02, Math.PI / 2).begin(60).lathe([[S * 0.028, 0], [S * 0.02, S * 0.018], [0, S * 0.025]], 8).pop().pop();
  i.push(0, h, 0).begin(50).lathe([[S * 0.16, 0], [S * 0.15, 0.03], [S * 0.07, 0.05], [0.04, 0.1], [0, 0.11]], 16).pop();
  i.push(0, h + chainLen, 0); chain(i, chainLen - 0.06); i.pop();
}

export function bars(k: Kit, W: number, H: number): void {
  const g = k.g('iron'), n = Math.max(2, Math.round(W / 0.24)), rails = Math.max(2, Math.round(H / 1.3));
  for (let i = 0; i <= n; i++) {
    const x = (i / n - 0.5) * (W - 0.08), sd = hash3(i, 1, 1);
    g.tint(0.85 + sd * 0.15).push(x, 0, 0, 0, sd).begin(50).lathe([[0.03, 0], [0.03, H - 0.22], [0.02, H - 0.2], [0.05, H - 0.15], [0, H]], 6).pop();
  }
  for (let j = 0; j <= rails; j++) {
    const y = lerp(0.12, H - 0.26, j / rails);
    g.tint(1).push(0, y, 0).begin(40).box(W, 0.07, 0.1, { bevel: 0.012, chip: 0.6, ao: 0, seg: [6, 3, 3] }).pop();
    for (let i = 0; i <= n; i++) g.push((i / n - 0.5) * (W - 0.08), y, -0.05, -Math.PI / 2).begin(60).lathe([[0.022, 0], [0, 0.018]], 6).pop();
  }
}

export function cage(k: Kit, R: number, H: number): void {
  const g = k.g('iron'), au = k.g('gold'), n = Math.max(10, Math.round((TAU * R) / 0.3));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    g.tint(0.85 + 0.15 * hash3(i, 2, 2)).push(Math.sin(a) * R, 0, Math.cos(a) * R).begin(50).lathe([[0.032, 0], [0.032, H - 0.16], [0, H - 0.12]], 6).pop();
    au.push(Math.sin(a) * R, H - 0.18, Math.cos(a) * R).begin(50).tint(1).lathe([[0.03, 0], [0.05, 0.05], [0.02, 0.09], [0.03, 0.11], [0, 0.18]], 6).pop();
  }
  for (const y of [0.1, H * 0.5, H - 0.22]) g.tint(1).begin(40).lathe([[R - 0.05, y - 0.035], [R + 0.05, y - 0.035], [R + 0.05, y + 0.035], [R - 0.05, y + 0.035], [R - 0.05, y - 0.035]], 40);
}

function coals(k: Kit, r: number, y: number, seed: number): void {
  const g = k.g('iron'), q = rng(seed), big = r > 0.7;
  g.shade = () => 0.16; // charred
  for (let i = 0; i < (big ? 26 : 13); i++) {
    const a = q() * TAU, d = Math.sqrt(q()) * r * 0.72, s = r * (big ? 0.62 : 1) * lerp(0.28, 0.45, q());
    g.push(Math.sin(a) * d, y + q() * s * 0.25 + (1 - d / r) * r * 0.12, Math.cos(a) * d, q() * 3, q() * 3);
    rock(g, { w: s, h: s * 0.7, d: s * 0.8, seed: seed + i * 7 }, 2);
    g.pop();
  }
  g.shade = null;
}

/** size = outer radius of the bowl, rim at 2 x size */
export function brazier(k: Kit, S: number): number {
  const b = k.g('bronze'), au = k.g('gold'), H = S * 2, y = H - S * 0.62;
  b.tint(1).begin(45).lathe([[0, y], [S * 0.35, y + S * 0.05], [S * 0.72, y + S * 0.22], [S * 0.92, y + S * 0.45], [S, H - S * 0.05], [S * 1.0, H]], 32);
  b.tint(0.55).begin(45).lathe([[0, y + S * 0.08], [S * 0.62, y + S * 0.24], [S * 0.84, y + S * 0.46], [S * 0.9, H - 0.004]], 32, { flip: true });
  b.tint(1.05).begin(45).lathe([[S, H - S * 0.09], [S * 1.07, H - S * 0.04], [S * 1.05, H], [S * 0.9, H]], 32);
  au.tint(1).begin(60).lathe([[S * 0.9, y + S * 0.38], [S * 0.985, y + S * 0.43], [S * 0.955, y + S * 0.49]], 32);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.3;
    b.push(0, 0, 0, 0, a).begin(50).tint(0.95);
    b.tube([[0, y + S * 0.3, S * 0.86], [0, y - S * 0.1, S * 0.8], [0, H * 0.32, S * 0.42], [0, H * 0.14, S * 0.52], [0, S * 0.07, S * 0.86]], t => S * lerp(0.075, 0.05, smooth(0, 0.6, t)), 8);
    b.push(0, S * 0.05, S * 0.88).ellipsoid(S * 0.11, S * 0.05, S * 0.15, 10, 6).pop();
    au.push(0, 0, 0, 0, a).push(0, y + S * 0.34, S * 0.93).begin(60).ellipsoid(S * 0.09, S * 0.11, S * 0.07, 10, 6).pop().pop();
    b.pop();
  }
  b.begin(40).lathe([[S * 0.36, H * 0.3], [S * 0.45, H * 0.3], [S * 0.45, H * 0.34], [S * 0.36, H * 0.34], [S * 0.36, H * 0.3]], 24);
  b.lathe([[0, y - S * 0.12], [S * 0.1, y - S * 0.08], [S * 0.06, y], [S * 0.2, y + S * 0.04]], 12);
  coals(k, S * 0.85, H - S * 0.2, 5);
  return H - S * 0.12;
}

/** size = outer radius, rim at 1.1 x size, stone foot */
export function greatBowl(k: Kit, S: number): number {
  const b = k.g('bronze'), au = k.g('gold'), g = k.g('sanctum'), H = S * 1.1, y = S * 0.34, rnd = rng(8);
  for (let i = 0; i < 8; i++) {
    g.push(0, 0, 0, 0, (i / 8) * TAU).push(0, y * 0.3, S * 0.42); stone(g, S * 0.36, y * 0.6, S * 0.42, rnd, { ao: 0.35 }); g.pop().pop();
  }
  vary(g, rnd).begin(35).lathe([[S * 0.6, y * 0.6], [S * 0.6, y * 0.78], [S * 0.46, y * 0.86], [S * 0.42, y * 1.15]], 32);
  b.tint(1).begin(45).lathe([[S * 0.3, y], [S * 0.55, y + S * 0.08], [S * 0.82, y + S * 0.28], [S * 0.96, y + S * 0.54], [S * 0.98, H - S * 0.05]], 48, { mod: (a, j, r) => r * (j > 0 && j < 4 ? 1 - 0.035 * Math.abs(Math.sin(a * 12)) : 1) });
  b.tint(0.5).begin(45).lathe([[0, y + S * 0.14], [S * 0.6, y + S * 0.24], [S * 0.84, y + S * 0.5], [S * 0.88, H - 0.01]], 40, { flip: true });
  b.tint(1.05).begin(40).lathe([[S * 0.96, H - S * 0.1], [S, H - S * 0.08], [S, H - S * 0.01], [S * 0.98, H], [S * 0.88, H]], 48);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    au.push(Math.sin(a) * S * 0.985, H - S * 0.22, Math.cos(a) * S * 0.985, 0, a).begin(28).tint(1);
    const s: P2[] = [];
    for (let e = 0; e < 16; e++) { const t = (e / 16) * TAU, r = S * (e & 1 ? 0.05 : 0.1); s.push([Math.cos(t) * r, Math.sin(t) * r]); }
    au.prism(s, S * 0.02, S * 0.008, S * 0.025, false).pop();
  }
  coals(k, S * 0.85, H - S * 0.22, 9);
  return H - S * 0.14;
}

export function deck(k: Kit, W: number, L: number, th: number, heavy: boolean): void {
  const g = k.g('wood'), i = k.g('iron'), r = rng(W * 13 + L), pw = heavy ? 0.36 : 0.3, n = Math.max(3, Math.round(L / pw));
  for (let q = 0; q < n; q++) {
    const d = L / n, gap = heavy ? 0.012 : 0.03, w = W - (heavy ? 0 : r() * 0.12);
    const l = 0.78 + r() * 0.24;
    g.begin(50).offset(r(), r()).tint(l, l * (0.96 + r() * 0.04), l * 0.95).push(heavy ? 0 : (r() - 0.5) * 0.06, -th * 0.3, (q + 0.5) * d, 0, heavy ? 0 : (r() - 0.5) * 0.025);
    // grain runs along x: rotate the box so its uv follows the plank
    g.box(w, th * 0.6, d - gap, { seg: [6, 3, 3], bevel: 0.016, chip: 1, rough: 0.008, seed: (r() * 1e6) | 0, ao: 0.1 }).pop();
  }
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.2);
    g.tint(0.7).push(x, -th * 0.78, L / 2).begin(50).box(0.18, th * 0.44, L, { seg: [3, 3, 6], bevel: 0.02, chip: 0.8, rough: 0.01 }).pop();
    if (heavy) {
      i.tint(1).push(x, 0.002, L / 2).begin(40).box(0.12, 0.022, L - 0.04, { bevel: 0.008, ao: 0 }).pop();
      for (let q = 0; q < n; q++) i.push(x, 0.01, ((q + 0.5) * L) / n).begin(60).lathe([[0.026, 0], [0, 0.018]], 6).pop();
      i.push(s * (W / 2 - 0.02), -0.04, L - 0.35, 0, Math.PI / 2, 0).begin(70);
      const p: V3[] = [];
      for (let e = 0; e <= 12; e++) { const a = ((e % 12) / 12) * TAU; p.push([Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0]); }
      i.tube(p, 0.018, 6).pop();
      i.push(x, -0.03, 0).push(0, 0, 0, 0, 0, Math.PI / 2).begin(40).lathe([[0, -0.12], [0.06, -0.12], [0.06, 0.12], [0, 0.12]], 10).pop().pop();
    } else {
      // rope lashings
      for (let q = 0; q < n; q += 2) k.g('wood').tint(0.95, 0.85, 0.6).push(x, -th * 0.45, ((q + 0.5) * L) / n).begin(60).box(0.24, th * 1.02, 0.05, { bevel: 0.02, ao: 0 }).pop();
    }
  }
  if (heavy) i.push(0, -th * 0.3, L - 0.03).begin(40).box(W + 0.02, th * 0.66, 0.06, { bevel: 0.01, ao: 0 }).pop();
}

/** pointed hexagonal crystal along y */
export function shard(g: Geo, r: number, h: number, seed = 1): void {
  const t = 0.2 + 0.12 * hash3(seed, 1, 1), n = 6;
  g.begin(8).lathe([[0, -h / 2], [r * 0.8, -h / 2 + h * 0.2], [r, -h * 0.05], [r * 0.86, h / 2 - h * t], [0, h / 2]], n, { mod: (a, j, q) => q * (j === 0 || j === 4 ? 1 : 0.88 + 0.24 * hash3(Math.round((a / TAU) * n) % n, 4, seed)) });
}

/** origin at the crystal, mount towards +z, wall plane at z = .75 size */
export function crystalClamp(k: Kit, S: number): void {
  const i = k.g('iron'), w = S * 0.75;
  i.push(0, 0, w, -Math.PI / 2).begin(40).tint(0.95).lathe([[S * 0.46, 0], [S * 0.46, S * 0.05], [S * 0.36, S * 0.09], [S * 0.2, S * 0.1], [S * 0.16, S * 0.26], [0, S * 0.26]], 20).pop();
  for (let q = 0; q < 4; q++) {
    const a = (q / 4) * TAU + TAU / 8, c = Math.cos(a), s = Math.sin(a);
    const P = (r: number, z: number): V3 => [c * r * S, s * r * S, z * S];
    i.begin(60).tube([P(0.18, 0.6), P(0.44, 0.45), P(0.5, 0.15), P(0.44, -0.12), P(0.29, -0.2)], t => S * lerp(0.05, 0.022, t), 6);
    i.push(c * S * 0.38, s * S * 0.38, w - S * 0.06, -Math.PI / 2).lathe([[S * 0.045, 0], [0, S * 0.035]], 6).pop();
  }
  const ring: V3[] = [];
  for (let e = 0; e <= 24; e++) { const a = ((e % 24) / 24) * TAU; ring.push([Math.cos(a) * S * 0.47, Math.sin(a) * S * 0.47, S * 0.12]); }
  i.begin(70).tube(ring, S * 0.03, 6);
}

export function shield(k: Kit, R: number): void {
  const b = k.g('bronze'), au = k.g('gold');
  b.push(0, 0, R * 0.12, -Math.PI / 2).begin(40).tint(1);
  b.lathe([[R * 0.98, -R * 0.02], [R, R * 0.03], [R * 0.97, R * 0.07], [R * 0.9, R * 0.075], [R * 0.87, R * 0.04], [R * 0.62, R * 0.09], [R * 0.6, R * 0.12], [R * 0.56, R * 0.12], [R * 0.54, R * 0.09], [R * 0.3, R * 0.12]], 48);
  b.tint(0.55).lathe([[R * 0.98, -R * 0.02], [0, R * 0.04]], 32, { flip: true }).tint(1).pop();
  au.push(0, 0, R * 0.12, -Math.PI / 2).begin(55).lathe([[R * 0.31, R * 0.1], [R * 0.29, R * 0.15], [R * 0.22, R * 0.2], [R * 0.1, R * 0.25], [0, R * 0.26]], 28).pop();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    au.push(0, 0, R * 0.045, 0, Math.PI).push(0, 0, 0, 0, 0, a).begin(25).prism([[-R * 0.045, R * 0.33], [R * 0.045, R * 0.33], [0, R * (i & 1 ? 0.45 : 0.53)]], R * 0.03, R * 0.01, R * 0.02, false).pop().pop();
    b.push(Math.sin(a) * R * 0.75, Math.cos(a) * R * 0.75, R * 0.06, -Math.PI / 2).begin(60).lathe([[R * 0.035, 0], [R * 0.025, R * 0.025], [0, R * 0.035]], 8).pop();
  }
}
export function shieldMount(k: Kit, R: number): void {
  const i = k.g('iron');
  i.push(0, 0, R * 0.42, -Math.PI / 2).begin(40).lathe([[R * 0.3, 0], [R * 0.3, R * 0.05], [R * 0.08, R * 0.08], [R * 0.08, R * 0.34]], 16).pop();
}

export function plateFrame(k: Kit, S: number): void {
  const au = k.g('gold'), h = S / 2, w = S * 0.055;
  for (let i = 0; i < 4; i++) au.push(0, 0, 0, 0, (i * Math.PI) / 2).push(0, 0.0, h - w / 2).begin(40).tint(1).box(S - (i & 1 ? 2 * w : 0), 0.045, w, { bevel: 0.01, ao: 0 }).pop().pop();
}
export function plateTop(k: Kit, S: number): void {
  const g = k.g('templeStone'), au = k.g('gold'), s = S * 0.88, r = rng(5);
  g.push(0, -0.02, 0); stone(g, s, 0.2, s, r, { cap: 200, bevel: 0.025, chip: 0.4 }); g.pop();
  au.push(0, 0.0795, 0).begin(40).tint(1);
  au.lathe([[s * 0.4, 0], [s * 0.39, 0.007], [s * 0.36, 0.007], [s * 0.35, 0]], 40);
  au.lathe([[s * 0.15, 0], [s * 0.13, 0.008], [0, 0.01]], 24);
  for (let i = 0; i < 12; i++) au.push(0, 0, 0, -Math.PI / 2).push(0, 0, 0, 0, 0, (i / 12) * TAU).begin(25).prism([[-s * 0.028, s * 0.17], [s * 0.028, s * 0.17], [0, s * (i & 1 ? 0.25 : 0.32)]], 0.006, 0.002, 0.002, false).pop().pop();
  au.pop();
}

export const MIRROR_R = 0.56;
export function mirrorBase(k: Kit): void {
  pedestal(k, { height: 0.72, radius: 0.46 });
  const b = k.g('bronze');
  b.push(0, 0.72, 0).begin(45).tint(1).lathe([[0.2, 0], [0.2, 0.05], [0.12, 0.08], [0.09, 0.14], [0, 0.14]], 24).pop();
}
/** origin at the disc centre, +z is the mirror normal */
export function mirrorHead(k: Kit, glass: Material): void {
  const au = k.g('gold'), R = MIRROR_R, m = k.g(glass);
  m.push(0, 0, 0, Math.PI / 2).begin(60).lathe([[R, 0.015], [R * 0.9, 0.022], [R * 0.6, 0.034], [R * 0.3, 0.041], [0, 0.043]], 48).pop();
  for (const f of [0, Math.PI]) {
    au.push(0, 0, 0, 0, f).push(0, 0, 0, Math.PI / 2).tint(1).begin(50);
    au.lathe([[R * 1.13, 0], [R * 1.13, 0.03], [R * 1.08, 0.06], [R * 1.03, 0.065], [R, 0.05], [R * 0.97, 0.018]], 48);
    au.pop();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      au.push(Math.sin(a) * R * 1.055, Math.cos(a) * R * 1.055, 0.058).begin(70).ellipsoid(0.016, 0.016, 0.014, 6, 4).pop();
    }
    if (f) { // engraved sun on the back
      au.push(0, 0, 0, Math.PI / 2).tint(0.8).begin(35).lathe([[R, 0.012], [R * 0.6, 0.02], [0, 0.03]], 40).pop().tint(1);
      for (let i = 0; i < 16; i++) au.push(0, 0, 0.016, 0, 0, (i / 16) * TAU).begin(25).prism([[-0.03, R * 0.32], [0.03, R * 0.32], [0, R * (i & 1 ? 0.66 : 0.9)]], 0.016, 0.005, 0.006, false).pop();
      au.push(0, 0, 0.02, Math.PI / 2).begin(50).lathe([[R * 0.28, 0], [R * 0.25, 0.02], [0, 0.04]], 24).pop();
    }
    au.pop();
  }
  // flame rays around the frame, thinner where the yoke holds it
  for (let i = 0; i < 28; i++) {
    const a = ((i + 0.5) / 28) * TAU;
    if (Math.cos(a) < -0.55 || Math.abs(Math.sin(a)) > 0.98) continue;
    const L = R * (i & 1 ? 1.27 : 1.42);
    au.push(0, 0, -0.018, 0, 0, a).begin(28).prism([[-0.034, R * 1.11], [0.034, R * 1.11], [0.026, R * 1.2], [0, L], [-0.026, R * 1.2]], 0.036, 0.01, 0.004).pop();
  }
  // yoke down to the pedestal socket
  const b = k.g('bronze'), y: V3[] = [];
  for (let i = 0; i <= 14; i++) { const a = Math.PI / 2 + (i / 14) * Math.PI; y.push([Math.sin(a) * R * 1.26, Math.cos(a) * R * 1.26, 0]); }
  b.tint(1).begin(60).tube(y, t => 0.028 + 0.016 * Math.sin(t * Math.PI), 8);
  b.push(0, -0.88 + 0.14, 0).lathe([[0.075, 0], [0.085, 0.03], [0.05, 0.06], [0.06, 0.09]], 16).pop();
  for (const s of [-1, 1]) au.push(s * R * 1.2, 0, 0, 0, 0, (-s * Math.PI) / 2).begin(50).lathe([[0.05, -0.06], [0.055, 0.02], [0.065, 0.05], [0.04, 0.085], [0, 0.095]], 14).pop();
}

/** origin where the beam leaves (front of the lens), wall plane at z = -.55 */
export function emitter(k: Kit): void {
  const au = k.g('gold'), g = k.g('templeStone'), rnd = rng(17);
  g.push(0, 0, -0.5); 
  for (let i = 0; i < 12; i++) { g.push(0, 0, 0, 0, 0, (i / 12) * TAU).push(0, 0.72, 0); stone(g, 0.42, 0.34, 0.16, rnd, { warp: p => { p[0] *= 1 + p[1] * 0.75; } }); g.pop().pop(); }
  g.pop();
  au.push(0, 0, -0.55, Math.PI / 2).begin(40).tint(1);
  au.lathe([[0.62, 0], [0.62, 0.1], [0.56, 0.16], [0.5, 0.17], [0.46, 0.13], [0.42, 0.13], [0.4, 0.28], [0.36, 0.34], [0.36, 0.42], [0.39, 0.46], [0.38, 0.52], [0.33, 0.53], [0.3, 0.47]], 48).pop();
  for (let i = 0; i < 20; i++) {
    const L = i & 1 ? 0.78 : 0.96;
    au.push(0, 0, -0.44, 0, 0, (i / 20) * TAU).begin(26).prism([[-0.055, 0.6], [0.055, 0.6], [0.07, 0.68], [0, L], [-0.07, 0.68]], 0.07, 0.02, 0.02).pop();
    const a = ((i + 0.5) / 20) * TAU;
    au.push(Math.sin(a) * 0.53, Math.cos(a) * 0.53, -0.37).begin(70).ellipsoid(0.022, 0.022, 0.018, 7, 5).pop();
  }
}
export function lens(g: Geo): void {
  g.push(0, 0, -0.1, Math.PI / 2).begin(60).lathe([[0.31, 0], [0.24, 0.045], [0.12, 0.08], [0, 0.092]], 32).pop();
}

/** pivot at the origin, lowest point at -L; plane of the blade is XY */
export function blade(k: Kit, L: number): void {
  const i = k.g('iron'), s = k.g('steel'), W = 0.8, bh = 0.6;
  i.push(0, 0, 0, Math.PI / 2).begin(40).lathe([[0, -0.16], [0.13, -0.16], [0.15, -0.13], [0.15, 0.13], [0.13, 0.16], [0, 0.16]], 20).pop();
  const y1 = -L + bh * 0.72;
  i.begin(45).tint(0.95).lathe([[0.055, y1], [0.05, y1 * 0.55], [0.07, y1 * 0.53], [0.07, y1 * 0.5], [0.05, y1 * 0.48], [0.06, -0.08]], 10);
  i.push(0, y1 + 0.04, 0).begin(35).tint(1).box(0.34, 0.3, 0.13, { bevel: 0.03, chip: 0.6 }).pop();
  for (const x of [-0.1, 0.1]) for (const f of [-1, 1]) i.push(x, y1 + 0.02, f * 0.06, (f * Math.PI) / 2).begin(60).lathe([[0.03, 0], [0.02, 0.02], [0, 0.026]], 8).pop();
  const n = 28;
  for (const f of [0, 1]) s.begin(28).grid(n, 4, (q, j, p) => {
    const u = (q / n) * 2 - 1, a = Math.abs(u), low = -L + 0.42 * a * a, up = -L + bh - 0.12 * Math.cos(u * 3.1) * (1 - a) + (0.42 - bh) * Math.pow(a, 1.5);
    const nick = a < 0.97 && a > 0.05 ? 0.022 * smooth(0.75, 1, hash3(q, 3, 7)) : 0;
    const t = [0, 0.26, 0.3, 0.88, 1][j];
    p[0] = u * W; p[1] = lerp(low + nick, Math.max(low, up), t); p[2] = (f ? -1 : 1) * [0, 0.024, 0.03, 0.03, 0.016][j] * (1 - a ** 6);
    s.tint([1.15, 1.05, 0.62, 0.72, 0.8][j]);
  }, f === 1);
  s.tint(1);
}

export function checkpoint(k: Kit): void {
  const g = k.g('templeStone'), au = k.g('gold'), rnd = rng(23);
  g.push(0, 0.07, 0); stone(g, 0.62, 0.14, 0.62, rnd, { ao: 0.4 }); g.pop();
  vary(g, rnd, 0.3).begin(28);
  // tapered four-sided shaft with chamfered corners
  g.shade = (_x, y) => lerp(0.7, 1, smooth(0.1, 0.7, y));
  g.push(0, 0, 0, 0, TAU / 16).lathe([[0.27, 0.14], [0.27, 0.22], [0.225, 0.27], [0.175, 0.92], [0.23, 0.96], [0.23, 1.02]], 8, { mod: (a, _j, r) => r * (Math.round(a / (TAU / 8)) % 2 ? 0.985 : 1) }).pop();
  g.push(0, 0, 0, 0, TAU / 16).lathe([[0.23, 1.02], [0, 1.02]], 8, { planar: true }).pop();
  g.shade = null;
  for (let i = 0; i < 4; i++) {
    au.push(0, 0, 0, 0, (i / 4) * TAU).tint(1);
    au.push(0, 0.62, 0.178, -0.07).push(0, 0, 0, Math.PI / 2).begin(50).lathe([[0.045, 0], [0.035, 0.015], [0, 0.026]], 14).pop();
    for (let q = 0; q < 8; q++) au.push(0, 0, 0, 0, 0, (q / 8) * TAU).begin(25).prism([[-0.012, 0.052], [0.012, 0.052], [0, 0.085]], 0.01, 0.003, 0, false).pop();
    au.pop();
    au.push(0, 0, 0, 0, TAU / 8).begin(60).tube([[0, 1.02, 0.12], [0, 1.1, 0.165], [0, 1.22, 0.16], [0, 1.31, 0.11]], t => lerp(0.02, 0.007, t), 6).pop();
    au.pop();
  }
  au.begin(50).lathe([[0.2, 1.015], [0.215, 1.035], [0.15, 1.06], [0.07, 1.07], [0, 1.07]], 24);
}

/** pedestal with claws; the crystal floats at 1.6 m */
export function altarCrystalBase(k: Kit): void {
  pedestal(k, { height: 1.0, radius: 0.72 });
  const au = k.g('gold');
  au.tint(1).push(0, 1, 0).begin(45).lathe([[0.5, 0], [0.5, 0.03], [0.42, 0.06], [0.3, 0.05], [0.16, 0.09], [0, 0.1]], 40).pop();
  for (let i = 0; i < 6; i++) {
    au.push(0, 1, 0, 0, (i / 6) * TAU).begin(60).tube([[0, 0.02, 0.44], [0, 0.18, 0.53], [0, 0.38, 0.5], [0, 0.52, 0.4], [0, 0.58, 0.33]], t => lerp(0.035, 0.008, t), 8);
    au.push(0, 0.06, 0.5).ellipsoid(0.05, 0.05, 0.05, 8, 6).pop().pop();
  }
}
