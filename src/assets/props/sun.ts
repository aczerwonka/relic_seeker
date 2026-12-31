import type { MatName } from '../../core/contracts';
import { lerp, noise3, rng, smooth, type Geo, type Kit, type V3 } from '../Geometry';
import { stone, vary } from './stone';

const TAU = Math.PI * 2;
const bump = (x: number, w: number) => Math.exp(-(x * x) / (w * w));

/** height of a calm idealised face over the ellipse |x|<.8, |y|<1 (units of half height) */
export function faceHeight(x: number, y: number): number {
  const ax = Math.abs(x), r2 = (x * x) / 0.64 + y * y;
  let z = 0.5 * Math.pow(Math.max(0, 1 - r2), 0.55);
  z += 0.25 * bump(x, 0.1) * smooth(0.42, -0.08, y) * smooth(-0.2, -0.12, y); // nose
  z += 0.05 * bump(ax - 0.1, 0.05) * bump(y + 0.1, 0.06); // nostrils
  z += 0.11 * bump(y - 0.36 + 0.35 * (ax - 0.28) * (ax - 0.28), 0.055) * smooth(0.03, 0.12, ax) * smooth(0.62, 0.45, ax); // brow
  z -= 0.16 * bump(ax - 0.29, 0.17) * bump(y - 0.2, 0.12); // socket
  const lid = ((ax - 0.29) / 0.15) ** 2 + ((y - 0.18) / 0.075) ** 2;
  z += 0.12 * smooth(1.25, 0.75, lid); // closed almond eye
  z -= 0.02 * bump(y - 0.15 + 0.4 * (ax - 0.29) ** 2, 0.014) * smooth(0.16, 0.12, Math.abs(ax - 0.29));
  z += 0.05 * bump(ax - 0.38, 0.17) * bump(y + 0.12, 0.17); // cheek
  z += 0.11 * bump(x, 0.19) * (bump(y + 0.385 - 0.04 * bump(ax - 0.07, 0.05), 0.045) + 1.05 * bump(y + 0.49, 0.055)); // lips
  z -= 0.075 * bump(x, 0.24) * bump(y + 0.435, 0.018);
  z += 0.08 * bump(x, 0.2) * bump(y + 0.74, 0.13); // chin
  return z;
}

/** face relief, half height R, facing +z of the current transform */
export function face(g: Geo, R: number, su = 44, sv = 18, depth = 1): void {
  const [r, gg, b] = [g.r, g.g, g.b], e = 0.07;
  g.begin(60).grid(su, sv, (i, j, p) => {
    const a = ((i % su) / su) * TAU, t = j / sv, q = Math.max(0, 1 - t + 0.075 * Math.sin(TAU * t)), x = Math.sin(a) * q * 0.8, y = Math.cos(a) * q, h = faceHeight(x, y);
    // cavity shading: lower than the surroundings = dark
    const cav = q > 0.93 ? 0 : (faceHeight(x + e, y) + faceHeight(x - e, y) + faceHeight(x, y + e) + faceHeight(x, y - e)) / 4 - h;
    const l = Math.max(0.25, Math.min(1.25, 1 - cav * 16)) * lerp(1, 0.55, smooth(0.8, 1, q));
    g.tint(r * l, gg * l, b * l);
    p[0] = x * R; p[1] = y * R; p[2] = h * R * depth;
  }, true);
  g.tint(r, gg, b);
}

export interface SunOpts { a0?: number; a1?: number; rays: number; gold: MatName; stone: MatName; depth: number; face?: boolean; lod?: number }

/** carved sun with its face on the XY plane looking to -z; a0..a1 selects a sector (clockwise seen from the front, 0 = up) */
export function sun(k: Kit, R: number, o: SunOpts): void {
  const a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU, full = a1 - a0 > 6.28, D = o.depth;
  const lod = o.lod ?? 1, au = k.g(o.gold), st = k.g(o.stone), seg = (n: number) => Math.max(6, Math.round((n * lod * (a1 - a0)) / TAU));
  for (const g of [au, st]) g.push(0, 0, 0, -Math.PI / 2);
  const L = (g: Geo, prof: [number, number][], n: number, crease = 40) => g.begin(crease).lathe(prof, seg(n), { a0, a1 });
  // base dish and outer rope ring
  st.tint(0.8);
  L(st, [[R * 0.9, 0], [R * 0.9, D * 0.25], [0, D * 0.25]], 64);
  st.tint(1);
  L(st, [[R, 0], [R, D * 0.5], [R * 0.985, D * 0.6], [R * 0.93, D * 0.6], [R * 0.9, D * 0.5], [R * 0.9, D * 0.25]], 64);
  au.tint(1);
  L(au, [[R * 0.973, D * 0.58], [R * 0.955, D * 0.78], [R * 0.937, D * 0.58]], 64, 80);
  L(au, [[R * 0.47, D * 0.25], [R * 0.47, D * 0.6], [R * 0.45, D * 0.72], [R * 0.41, D * 0.72], [R * 0.39, D * 0.45]], 56);
  if (o.face && full) L(au, [[R * 0.39, D * 0.45], [0, D * 0.45]], 40);
  else L(au, [[R * 0.39, D * 0.45], [R * 0.33, D * 0.7], [R * 0.2, D * 0.93], [0, D]], 48, 70);
  for (const g of [au, st]) g.pop();
  const N = o.rays;
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * TAU;
    if (a < a0 || a > a1) continue;
    const big = i % 2 === 0, r0 = R * 0.485, r1 = R * (big ? 0.885 : 0.74), w = (TAU * r0) / N / 2.1;
    const g = big ? au : st;
    // prisms look along +z: half turn, then roll to the ray angle
    g.push(0, 0, -D * 0.2, 0, Math.PI, 0).push(0, 0, 0, 0, 0, a);
    g.begin(25).tint(big ? 1 : 0.95);
    g.prism(big
      ? [[-w, r0], [w, r0], [w * 1.25, lerp(r0, r1, 0.35)], [w * 0.55, lerp(r0, r1, 0.7)], [0, r1], [-w * 0.55, lerp(r0, r1, 0.7)], [-w * 1.25, lerp(r0, r1, 0.35)]]
      : [[-w * 0.8, r0], [w * 0.8, r0], [0, r1]], D * (big ? 0.38 : 0.3), D * 0.1, D * 0.2, false);
    g.pop().pop();
  }
  // beads between the rings
  const nb = lod < 1 ? 0 : Math.round(N * 1.5);
  for (let i = 0; i < nb; i++) {
    const a = ((i + 0.5) / nb) * TAU;
    if (a < a0 || a > a1) continue;
    au.push(Math.sin(a) * R * 0.9, Math.cos(a) * R * 0.9, -D * 0.3).begin(70).ellipsoid(R * 0.016, R * 0.016, D * 0.3, 5, 4).pop();
  }
  if (o.face && full) {
    au.push(0, 0, -D * 0.42, 0, Math.PI).tint(1);
    face(au, R * 0.37, 44, 18, Math.min(1, (D * 0.58) / (R * 0.37 * 0.72)));
    au.pop();
  }
}

export function sunRelief(k: Kit, o: { radius: number; mat: MatName }): void {
  for (const g of [k.g('gold'), k.g(o.mat)]) g.push(0, 0, o.radius * 0.1);
  sun(k, o.radius, { rays: 24, gold: 'gold', stone: o.mat, depth: o.radius * 0.2, face: true });
  k.g('gold').pop(); k.g(o.mat).pop();
}

/** flame-like lotus emblem facing +z, half extents w x h */
function emblem(g: Geo, w: number, h: number, d: number): void {
  g.begin(28).tint(0.95);
  g.prism([[-w * 0.14, -h], [w * 0.14, -h], [w * 0.2, 0], [0, h * 0.25], [-w * 0.2, 0]], d, d * 0.3, 0, false);
  for (const s of [-1, 1]) {
    const p: [number, number][] = [[0, -h * 0.2], [s * w * 0.7, h * 0.05], [s * w, h * 0.6], [s * w * 0.45, h * 0.32], [s * w * 0.2, h * 0.1]];
    g.prism(s > 0 ? p : p.reverse(), d * 0.8, d * 0.25, 0, false);
  }
  g.push(0, h * 0.62, 0, Math.PI / 2).lathe([[w * 0.36, 0], [w * 0.36, d * 0.6], [w * 0.26, d], [0, d * 1.1]], 18).pop();
}

/** one door leaf; s = -1 left, 1 right; split plane at x = 0 */
export function gateLeaf(k: Kit, s: number, W: number, H: number, T: number): void {
  const w = W / 2, core = T * 0.6, t = (T - core) / 2, g = k.g('templeStone'), rel = k.g('relief'), au = k.g('gold'), rnd = rng(s + 9);
  rel.offset(0.13, 0.31).tint(0.9).begin(40).push((s * w) / 2, H / 2, 0).box(w - 0.01, H, core, { bevel: 0.03, ao: 0.35, seg: [5, 6, 3] }).pop();
  const y = H * 0.56, R = Math.min(w * 0.8, H * 0.3), fr = Math.min(0.09 * H, 0.16 * w + 0.12);
  for (const f of [-1, 1]) {
    const bar = (cx: number, cy: number, bw: number, bh: number, th = t) => {
      g.push(s * cx, cy, f * (core / 2 + th / 2 - 0.004));
      stone(g, bw, bh, th, rnd, { bevel: Math.min(0.03, th * 0.3), chip: 0.5, ao: 0.15, cap: 160 });
      g.pop();
    };
    bar(w / 2, fr / 2, w - 0.02, fr);
    bar(w / 2, H - fr / 2, w - 0.02, fr);
    bar(w - fr * 0.4 - 0.01, H / 2, fr * 0.8, H - 2 * fr - 0.01);
    for (const yy of [y - R - fr * 0.4, y + R + fr * 0.4]) if (yy > fr * 1.6 && yy < H - fr * 1.6) bar((w - fr * 0.8) / 2, yy, w - fr * 0.8 - 0.02, fr * 0.5, t * 0.8);
    const n = Math.max(3, Math.round(w / 0.45));
    for (const yy of [fr / 2, H - fr / 2]) for (let i = 0; i < n; i++) {
      au.push(s * ((i + 0.5) * w) / n, yy, f * (T / 2 - 0.012), (f * Math.PI) / 2).begin(60).tint(1);
      au.lathe([[fr * 0.2, 0], [fr * 0.15, 0.03], [0, 0.045]], 10).pop();
    }
    const pb = fr * 1.2, pt = y - R - fr * 0.75, pw = w - fr * 0.8 - 0.1;
    if (pt - pb > 0.4) {
      const m = Math.max(1, Math.round(pw / 1.1));
      for (let i = 0; i < m; i++) {
        au.push(s * (0.08 + ((i + 0.5) * pw) / m), (pb + pt) / 2, (f * core) / 2, 0, f > 0 ? 0 : Math.PI);
        emblem(au, (pw / m) * 0.32, (pt - pb) * 0.42, t * 0.5);
        au.pop();
      }
    }
    for (const q of [au, g]) q.push(0, y, f * (core / 2 - 0.01), 0, f > 0 ? Math.PI : 0);
    const right = f > 0 ? s < 0 : s > 0;
    sun(k, R, { a0: right ? 0 : Math.PI, a1: right ? Math.PI : TAU, rays: 24, gold: 'gold', stone: 'templeStone', depth: t });
    au.pop(); g.pop();
  }
}

/** hooded guardian holding a sun disc, faces -z */
export function statue(k: Kit, o: { height: number; mat: MatName; seed: number }): void {
  const H = o.height, g = k.g(o.mat), au = k.g('gold'), rnd = rng(o.seed), sd = o.seed % 97;
  g.push(0, 0.028 * H, 0);
  stone(g, 0.46 * H, 0.056 * H, 0.42 * H, rnd, { cap: 180, bevel: 0.008 * H });
  g.pop().push(0, 0.077 * H, 0);
  stone(g, 0.39 * H, 0.044 * H, 0.35 * H, rnd, { cap: 160, bevel: 0.006 * H });
  g.pop();
  vary(g, rnd, 0.3);
  const [cr, cg, cb] = [g.r, g.g, g.b];
  // figure in unit height, modelled facing +z and turned round
  for (const q of [g, au]) { q.push(0, 0, 0, 0, Math.PI, 0, H); q.boxOnly = true; }
  const lit = (l: number) => { g.r = cr * l; g.g = cg * l; g.b = cb * l; };
  const key = (t: number, K: readonly (readonly number[])[], c: number): number => {
    let i = 0;
    while (i < K.length - 2 && t > K[i + 1][0]) i++;
    return lerp(K[i][c], K[i + 1][c], smooth(K[i][0], K[i + 1][0], t));
  };
  // robe: y, half width, half depth, z shift
  const robe = [[0.095, 0.165, 0.135, 0], [0.16, 0.148, 0.122, 0], [0.38, 0.122, 0.1, 0.005], [0.52, 0.108, 0.086, 0.002], [0.64, 0.128, 0.09, 0], [0.73, 0.125, 0.075, -0.004], [0.79, 0.055, 0.05, -0.004]];
  const su = 56, sv = 13;
  g.begin(48).grid(su, sv, (i, j, p) => {
    const a = ((i % su) / su) * TAU, y = lerp(0.095, 0.79, Math.pow(j / sv, 0.9));
    const fold = 1 - smooth(0.5, 0.72, y);
    const w = a + 0.16 * Math.sin(y * 9 + a * 2) * fold;
    const f = Math.pow(0.5 + 0.5 * Math.cos(w * 11 + Math.sin(a * 3 + sd) * 1.4), 1.5);
    const n = (1 - (1 - f) * lerp(0.05, 0.24, fold) * (y < 0.75 ? 1 : 0.2)) * (1 + 0.02 * noise3(Math.sin(a) * 3, y * 14, Math.cos(a) * 3, sd));
    const c = Math.cos(a), s = Math.sin(a), e = 0.88;
    p[0] = Math.sign(s) * Math.pow(Math.abs(s), e) * key(y, robe, 1) * n;
    p[1] = y;
    p[2] = Math.sign(c) * Math.pow(Math.abs(c), e) * key(y, robe, 2) * n + key(y, robe, 3);
    lit(lerp(0.3, 1.05, f * 0.85 + 0.15) * lerp(0.7, 1, smooth(0.09, 0.3, y)));
  });
  // stole with golden lozenges, feet
  lit(1);
  g.push(0, 0.33, 0.098, 0.06).begin(35).box(0.075, 0.42, 0.03, { seg: [4, 6, 3], bevel: 0.006, chip: 0.8, ao: 0.3 }).pop();
  for (let i = 0; i < 4; i++) au.push(0, 0.19 + i * 0.07, 0.121 - i * 0.0042, 0.06).tint(0.95).begin(30).prism([[0, -0.022], [0.02, 0], [0, 0.022], [-0.02, 0]], 0.006, 0.002, 0.003, false).pop();
  for (const s of [-1, 1]) g.push(s * 0.055, 0.112, 0.125).begin(60).ellipsoid(0.034, 0.024, 0.052, 12, 8).pop();
  // shoulder mantle with scalloped rim
  const mant = [[0.6, 0.198, 0.128], [0.68, 0.186, 0.114], [0.735, 0.156, 0.094], [0.77, 0.095, 0.068], [0.805, 0.05, 0.05]];
  for (const inner of [false, true]) g.begin(50).grid(48, inner ? 1 : 5, (i, j, p) => {
    const a = ((i % 48) / 48) * TAU, y0 = inner ? 0.6 : lerp(0.6, 0.805, j / 5), low = 1 - smooth(0.6, 0.72, y0), hid = inner && j === 1;
    const sc = Math.abs(Math.sin(a * 8)), q = (hid ? 0.88 : 1) * (1 + 0.05 * Math.cos(a * 16) * low);
    p[0] = Math.sin(a) * key(y0, mant, 1) * q; p[1] = y0 - 0.022 * sc * low + (hid ? 0.02 : 0); p[2] = Math.cos(a) * key(y0, mant, 2) * q;
    lit(hid ? 0.3 : lerp(0.5, 1.06, sc * low + (1 - low) * 0.8));
  }, inner);
  for (const s of [-1, 1]) {
    // arms, hanging sleeves, hands
    const hx = s * 0.105, hy = 0.475, hz = 0.15;
    const path: V3[] = [[s * 0.112, 0.69, 0.0], [s * 0.143, 0.6, 0.012], [s * 0.158, 0.505, 0.04], [s * 0.148, 0.477, 0.1], [hx + s * 0.018, 0.473, 0.13]];
    lit(0.95);
    g.begin(50).tube(path, t => lerp(0.036, 0.048, smooth(0.3, 1, t)), 10);
    lit(0.85);
    g.begin(40).grid(10, 5, (i, j, p) => {
      const a = ((i % 10) / 10) * TAU, t = j / 5, r = lerp(0.044, 0.01, t * t);
      p[0] = lerp(s * 0.15, s * 0.165, t) + Math.sin(a) * r * 0.62; p[1] = 0.47 - t * 0.2; p[2] = lerp(0.105, 0.075, t) + Math.cos(a) * r * 1.15;
    }, true);
    lit(1);
    g.push(hx, hy, hz, 0, s * -0.5, s * 0.35).begin(60).ellipsoid(0.02, 0.026, 0.028, 10, 7).pop();
    for (let f = 0; f < 3; f++) g.tube([[hx, hy + 0.02 - f * 0.013, hz + 0.012], [hx - s * 0.018, hy + 0.021 - f * 0.014, hz + 0.03], [hx - s * 0.036, hy + 0.02 - f * 0.014, hz + 0.028]], 0.0085, 5);
  }
  for (const q of [g, au]) q.push(0, 0.488, 0.152, 0.05, Math.PI);
  g.push(0, 0, 0, Math.PI / 2).tint(0.7).begin(40).lathe([[0.112, -0.004], [0.118, 0.006], [0.112, 0.016], [0, 0.016]], 28).pop().tint(cr, cg, cb);
  sun(k, 0.118, { rays: 16, gold: 'gold', stone: o.mat, depth: 0.026, lod: 0.45 });
  g.pop(); au.pop();
  // head: golden mask in the shadow of a deep hood
  lit(0.3);
  g.push(0, 0.862, -0.005).begin(60).ellipsoid(0.055, 0.075, 0.055, 14, 10).pop();
  au.push(0, 0.856, 0.03).tint(1);
  face(au, 0.056, 32, 12, 1);
  au.pop();
  const hood = (inner: number) => (i: number, j: number, p: Float64Array) => {
    const t = j / 10, half = 0.92 * lerp(1.05, 0.12, Math.pow(t, 3.5)), a = half + (i / 22) * (TAU - 2 * half);
    const prof = Math.pow(Math.max(0, 1 - Math.pow(t, 3.2)), 0.55);
    const r = lerp(0.088, 0.078, smooth(0, 0.35, t)) * prof - inner * Math.min(1, prof * 2), front = Math.max(0, Math.cos(a));
    const fo = 0.5 + 0.5 * Math.cos(a * 11 + t * 3), q = inner ? 1 : 1 + 0.03 * fo * (1 - t);
    p[0] = Math.sin(a) * r * q;
    p[1] = lerp(0.765, 0.968, Math.pow(t, 0.85)) - inner * 0.8 + 0.014 * front * smooth(0.6, 1, t);
    p[2] = (Math.cos(a) * r * (1.05 + 0.32 * front) - 0.008 + 0.014 * t) * q;
    lit(inner ? 0.28 : lerp(0.8, 1.04, fo));
  };
  g.begin(55).grid(22, 10, hood(0));
  g.begin(55).grid(22, 10, hood(0.012), true);
  const rim: V3[] = [], tmp = new Float64Array(5);
  for (let j = 0; j <= 10; j++) { hood(0.005)(0, j, tmp); rim.push([tmp[0], tmp[1], tmp[2]]); }
  for (let j = 9; j >= 0; j--) { hood(0.005)(22, j, tmp); rim.push([tmp[0], tmp[1], tmp[2]]); }
  lit(1.05);
  g.begin(70).tube(rim, 0.0085, 6);
  // halo of rays behind the hood: the silhouette read from far away
  for (let i = 0; i < 13; i++) {
    const L = i % 2 ? 0.165 : 0.2, q = i % 2 ? au : g;
    if (q === g) lit(0.95); else au.tint(0.95);
    q.push(0, 0.8, -0.062, 0, 0, ((6 - i) / 6) * 1.75).begin(28);
    q.prism([[-0.012, 0.085], [0.012, 0.085], [0.015, L * 0.78], [0, L], [-0.015, L * 0.78]], 0.018, 0.005, 0.004).pop();
  }
  lit(0.95);
  g.push(0, 0.8, -0.052, Math.PI / 2).begin(40).lathe([[0.118, -0.012], [0.124, -0.004], [0.124, 0.006], [0.116, 0.012], [0.1, 0.012], [0.09, 0.004]], 28).pop();
  g.push(0, 0.8, -0.0645, -Math.PI / 2).lathe([[0.118, 0], [0, 0.002]], 28).pop();
  for (const q of [g, au]) { q.pop(); q.boxOnly = false; }
}
