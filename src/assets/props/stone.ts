import type { MatName } from '../../core/contracts';
import { clamp, hash3, lerp, noise3, rng, smooth, type BoxOpts, type Geo, type Kit, type V3 } from '../Geometry';

const TAU = Math.PI * 2;

/** random texture offset and slight tint so neighbouring blocks differ */
export function vary(g: Geo, r: () => number, strength = 1): Geo {
  const l = 1 - 0.17 * r() * strength, w = (r() - 0.5) * 0.07 * strength;
  return g.offset(r(), r()).tint(l * (1 + w), l, l * (1 - w));
}

/** lattice density by size within a triangle cap */
export function segFor(w: number, h: number, d: number, cap: number, step = 0.5): V3 {
  const n: V3 = [3, 3, 3], l = [w, h, d];
  for (;;) {
    let k = 0;
    for (let i = 1; i < 3; i++) if (l[i] / (n[i] - 2) > l[k] / (n[k] - 2)) k = i;
    if (l[k] / (n[k] - 2) < step) return n;
    n[k]++;
    if (4 * (n[0] * n[1] + n[1] * n[2] + n[0] * n[2]) > cap) { n[k]--; return n; }
  }
}

/** worn stone at the current transform */
export function stone(g: Geo, w: number, h: number, d: number, r: () => number, o: BoxOpts & { cap?: number } = {}): void {
  vary(g.begin(50), r);
  // a far away u or v tells the shader that joints only run across this block, both: that it is one stone (StonePlugin)
  const long = Math.max(w, d);
  if (Math.min(w, d) < 1.6 && (h < 1.6 || long < 1.6)) { const one = long < 2.6; if (one || w >= d) g.ou += 64; if (one || w < d) g.ov += 64; }
  g.box(w, h, d, {
    seg: segFor(w, h, d, o.cap ?? 108), bevel: clamp(Math.min(w, h, d) * 0.07, 0.012, 0.06), chip: 0.7, rough: 0.012,
    seed: (r() * 1e6) | 0, ...o,
  });
}

export function block(k: Kit, w: number, h: number, d: number, o: { mat: MatName; seed?: number; bevel?: number; wear?: number; moss?: number }): void {
  const seed = o.seed ?? Math.round(w * 131 + h * 717 + d * 1931), wear = o.wear ?? 0.6;
  const b = Math.min(w, d) > 11 ? 0.015 : o.bevel ?? clamp(Math.min(w, h, d) * 0.08, 0.015, 0.07); // wide floors meet without a lit seam
  stone(k.g(o.mat), w, h, d, rng(seed), { cap: 300, bevel: b, chip: wear * 1.1, rough: 0.03 * wear, moss: o.moss });
}

/** moulding ring with darker undercuts */
export function moulding(g: Geo, prof: [number, number][], seg: number, crease = 40): void {
  g.begin(crease).lathe(prof, seg);
}

export function column(k: Kit, o: { height: number; radius: number; mat: MatName; broken?: boolean; seed?: number }): void {
  const { height: H, radius: r } = o, rnd = rng(o.seed ?? 3), g = k.g(o.mat);
  const s = Math.min(1, H / (r * 5)) * r; // squat columns get flatter mouldings
  g.push(0, 0.17 * s, 0);
  stone(g, 2.5 * r, 0.34 * s, 2.5 * r, rnd, { bevel: 0.05 * s, ao: 0.35 });
  g.pop();
  vary(g, rnd, 0.5);
  g.shade = (_x, y) => lerp(0.72, 1, smooth(0.34 * s, 0.7 * s, y));
  moulding(g, [[r * 1.18, 0.34 * s], [r * 1.24, 0.42 * s], [r * 1.2, 0.53 * s], [r * 1.07, 0.58 * s], [r * 1.09, 0.68 * s], [r * 0.98, 0.74 * s]], 28, 55);
  g.shade = null;
  const y0 = 0.74 * s, y1 = o.broken ? H : H - 1.12 * s;
  const FL = 14, NF = 4, seg = FL * NF, frac = [0, 0.22, 0.44, 0.78], cut = [1, 1, 0.9, 0.9];
  const nd = clamp(Math.round((y1 - y0) / (r * 2.8)), 1, 3);
  const rad = (y: number) => r * (1 - 0.1 * smooth(y0, H, y)); // entasis
  for (let q = 0; q < nd; q++) {
    const a = lerp(y0, y1, q / nd), b = lerp(y0, y1, (q + 1) / nd), last = o.broken && q === nd - 1;
    const turn = (rnd() - 0.5) * 0.09, sd = (rnd() * 1e5) | 0, e = Math.min(0.05 * r + 0.012, (b - a) * 0.2);
    vary(g.begin(38), rnd, 0.8);
    const [cr, cg, cb] = [g.r, g.g, g.b];
    const ys = last ? [a, a + e, b - r * 0.55, b] : [a, a + e, b - e, b];
    const bite = (ang: number) => clamp(noise3(Math.sin(ang) * 2.2, sd, Math.cos(ang) * 2.2) * 0.5 + 0.16, 0.02, 0.42);
    g.grid(seg, 3, (i, j, p) => {
      const ii = i % seg, f = ii % NF, ang = ((((ii / NF) | 0) + frac[f]) / FL) * TAU + turn;
      let y = ys[j], R = rad(y) * cut[f];
      const h = hash3(ii, j, sd);
      if (j === 0 || (j === 3 && !last)) R *= 0.955;
      else if (f < 2 && h > 0.86) R *= 0.965; // knocked-off arrises
      if (last && j === 2) y = Math.max(a + e, b - r * (0.1 + bite(ang) * 1.6));
      if (last && j === 3) R = rad(y) * (1 - bite(ang)) - (f > 1 ? 0 : 0.02 * r);
      const l = (f > 1 ? 0.76 : 1.05) * (j === 0 || (j === 3 && !last) ? 0.62 : 1) * lerp(0.82, 1, smooth(y0, y0 + 1.5, y));
      g.r = cr * l; g.g = cg * l; g.b = cb * l;
      p[0] = Math.sin(ang) * R; p[1] = y; p[2] = Math.cos(ang) * R;
      p[3] = ((i / seg) * Math.max(1, Math.round((TAU * r) / 4))) + g.ou; p[4] = y / 4 + g.ov;
    });
    g.tint(cr, cg, cb);
    if (last) {
      g.begin(20).grid(24, 2, (i, j, p) => {
        const ang = ((i % 24) / 24) * TAU + turn, R = rad(H) * (1 - bite(ang)) * [1, 0.55, 0][j];
        p[0] = Math.sin(ang) * R; p[1] = H; p[2] = Math.cos(ang) * R;
      });
    }
  }
  if (o.broken) return;
  // capital: necking, two tiers of leaves, abacus
  const c0 = y1, R = rad(y1);
  vary(g, rnd, 0.5);
  moulding(g, [[R * 0.94, c0], [R * 1.09, c0 + 0.04 * s], [R * 1.09, c0 + 0.1 * s], [R * 0.95, c0 + 0.14 * s]], 32, 60);
  const [cr, cg, cb] = [g.r, g.g, g.b], lit = (l: number) => g.tint(cr * l, cg * l, cb * l);
  lit(0.62);
  g.begin(60).lathe([[R * 0.94, c0 + 0.14 * s], [R * 0.98, c0 + 0.45 * s], [R * 1.16, c0 + 0.72 * s], [R * 1.3, c0 + 0.86 * s]], 20);
  // two tiers of leaves that bend outwards, volutes under the corners
  for (let q = 0; q < 16; q++) {
    const hi = q > 7, y = hi ? 0.36 : 0.13, len = hi ? 0.5 : 0.36, w = hi ? 0.25 : 0.27;
    g.push(0, 0, 0, 0, ((q % 8) + (hi ? 0.5 : 0)) * (TAU / 8)).begin(50).grid(2, 4, (i, j, p) => {
      const t = j / 4, u = i - 1, wd = w * Math.sin(Math.PI * (0.2 + 0.66 * t)) * (j === 4 ? 0.5 : 1);
      const out = 0.99 + (hi ? 0.12 : 0.03) * t + 0.3 * t ** 4 - 0.07 * Math.abs(u) + (i === 1 ? 0.05 : 0);
      lit((0.6 + 0.5 * t) * (i & 1 ? 1.06 : 0.84));
      p[0] = u * wd * R; p[1] = c0 + (y + len * (t - 0.22 * t ** 6)) * s; p[2] = out * R;
    }).pop();
  }
  for (let q = 0; q < 4; q++) for (const d of [-1, 1]) {
    lit(0.95);
    g.push(0, c0 + 0.72 * s, 0, 0, q * (Math.PI / 2) + Math.PI / 4).push(d * 0.1 * R, 0, 1.5 * R, 0, d * 0.75 * Math.PI, 0).push(0, 0, 0, Math.PI / 2);
    g.begin(40).lathe([[0.2 * R, -0.06 * R], [0.2 * R, 0.05 * R], [0.13 * R, 0.02 * R], [0, 0.09 * R]], 9).pop().pop().pop();
  }
  g.tint(cr, cg, cb);
  g.push(0, H - 0.14 * s, 0);
  stone(g, 2.64 * r, 0.28 * s, 2.64 * r, rnd, { bevel: 0.06 * s, ao: 0.3 });
  g.pop();
}

export function arch(k: Kit, o: { span: number; height: number; depth: number; thickness: number; mat: MatName; seed?: number }): void {
  const { span, height, depth, thickness: th } = o, g = k.g(o.mat), rnd = rng(o.seed ?? 5);
  const R = span / 2, cy = Math.max(0, height - R), sy = (height - cy) / R;
  const n = clamp(Math.round((Math.PI * (R + th / 2)) / Math.max(0.55, th * 0.8)) | 1, 7, 17), da = Math.PI / n, Rm = R + th / 2;
  for (let i = 0; i < n; i++) {
    const key = i === (n - 1) / 2, a0 = -Math.PI / 2 + (i + 0.5) * da;
    const w = da * Rm * 0.997, d = depth * (key ? 1.1 : 1 - rnd() * 0.03);
    const pop = key ? th * 0.16 : 0;
    stone(g, w, th + pop, d, rnd, {
      bevel: Math.min(0.035, w * 0.09), ao: 0.3,
      warp: p => {
        const a = a0 + p[0] / Rm, q = Rm + pop / 2 + p[1];
        p[0] = Math.sin(a) * q; p[1] = cy + Math.cos(a) * (R * sy + (q - R));
      },
    });
  }
  if (cy < 0.15) return;
  const imp = Math.min(0.24, cy * 0.3), body = cy - imp, m = Math.max(1, Math.round(body / 0.72));
  for (const s of [-1, 1]) {
    for (let i = 0; i < m; i++) {
      const h = body / m, q = rnd() * 0.02;
      g.push(s * (R + th / 2 + q / 2), (i + 0.5) * h, 0);
      stone(g, th - q, h, depth * (0.97 + (i & 1) * 0.03), rnd, { ao: i ? 0.12 : 0.4 });
      g.pop();
    }
    g.push(s * (R + th * 0.56), cy - imp / 2, 0);
    stone(g, th * 1.12, imp, depth * 1.08, rnd, { ao: 0.3 });
    g.pop();
  }
}

export function pedestal(k: Kit, o: { height: number; radius: number }, mat: MatName = 'templeStone'): void {
  const { height: H, radius: r } = o, g = k.g(mat), rnd = rng(H * 97 + r * 31), u = Math.min(r * 0.24, H * 0.18);
  vary(g, rnd, 0.5);
  g.shade = (_x, y) => lerp(0.66, 1, smooth(0, H * 0.6, y));
  g.begin(35).lathe([[r, 0], [r, u], [r * 0.93, u * 1.25], [r * 0.93, u * 1.6], [r * 0.8, u * 2]], 32);
  g.begin(35).lathe([[r * 0.8, u * 2], [r * 0.74, u * 2.3], [r * 0.72, H - u * 1.8], [r * 0.8, H - u * 1.4]], 48, { mod: (a, j, q) => q * (j === 1 || j === 2 ? 1 - 0.07 * Math.max(0, Math.cos(12 * a)) : 1) });
  g.begin(35).lathe([[r * 0.8, H - u * 1.4], [r * 0.94, H - u * 0.9], [r * 0.94, H - 0.025], [r * 0.91, H]], 32);
  g.begin(20).lathe([[r * 0.91, H], [0, H]], 32, { planar: true });
  g.shade = null;
  k.g('gold').begin(50).lathe([[r * 0.94, H - u * 0.75], [r * 0.975, H - u * 0.65], [r * 0.975, H - u * 0.4], [r * 0.94, H - u * 0.3]], 40);
}

/** round arena floor: top at y = 0, moulded rim, two inlaid rings */
export function dais(k: Kit, o: { radius: number; height: number }, mat: MatName = 'sanctum'): void {
  const { radius: R, height: H } = o, g = k.g(mat), n = 72;
  g.shade = (_x, y) => lerp(0.55, 1, smooth(-H, -0.3, y));
  g.begin(35).lathe([[R - 0.5, -H], [R - 0.3, -H * 0.55], [R - 0.3, -0.62], [R - 0.1, -0.5], [R, -0.42], [R, -0.05], [R - 0.05, 0]], n);
  g.shade = null;
  const ring = (a: number, b: number) => {
    g.tint(1).begin(20).lathe([[a, 0], [(a + b) / 2, 0], [b, 0]], n, { planar: true });
  };
  const groove = (r: number) => {
    g.tint(0.5).begin(20).lathe([[r + 0.09, 0], [r + 0.07, -0.04], [r - 0.07, -0.04], [r - 0.09, 0]], n, { planar: true });
    k.g('gold').begin(20).lathe([[r + 0.05, -0.03], [r + 0.04, -0.008], [r - 0.04, -0.008], [r - 0.05, -0.03]], n);
  };
  ring(R - 0.05, R - 1.91); groove(R - 2); ring(R - 2.09, 4.59); groove(4.5); ring(4.41, 0);
  g.tint(1);
}

export function altar(k: Kit, w: number, H: number, d: number): void {
  const g = k.g('templeStone'), rel = k.g('relief'), au = k.g('gold'), rnd = rng(w * 91 + H), a = H * 0.16, b = H * 0.14;
  g.push(0, a / 2, 0); stone(g, w, a, d, rnd, { cap: 220, ao: 0.4 }); g.pop();
  rel.begin(40).tint(0.9).push(0, (a + H - b) / 2, 0).box(w * 0.88, H - a - b + 0.02, d * 0.84, { bevel: 0.02, ao: 0.35 }).pop();
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    g.push(x * w * 0.43, (a + H - b) / 2, z * d * 0.41); stone(g, w * 0.09, H - a - b, w * 0.09, rnd); g.pop();
  }
  g.push(0, H - b / 2, 0); stone(g, w, b, d, rnd, { cap: 260, ao: 0.2 }); g.pop();
  for (const f of [-1, 1]) {
    au.begin(40).tint(1).push(0, H - b - 0.012, f * d * 0.425).box(w * 0.9, 0.03, 0.03, { bevel: 0.008, ao: 0 }).pop();
  }
}

export function pushBlock(k: Kit, size: number): void {
  const g = k.g('templeStone'), au = k.g('gold'), S = size, rnd = rng(41), q = S * 0.5, b = S * 0.09;
  // recessed core, raised stone frame, bronze corners
  g.tint(0.72).begin(40).box(S - b, S - b, S - b, { bevel: 0.01, ao: 0.2 });
  const bar = S - 2 * b;
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) for (const t of [-1, 1]) {
    const c = q - b * 0.55, w = b * 1.05;
    const pos: V3 = ax === 0 ? [0, s * c, t * c] : ax === 1 ? [s * c, 0, t * c] : [s * c, t * c, 0];
    g.push(...pos);
    stone(g, ax === 0 ? bar : w, ax === 1 ? bar : w, ax === 2 ? bar : w, rnd, { bevel: S * 0.014, ao: 0.1 });
    g.pop();
  }
  const z = k.g('bronze');
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const c = q - b * 0.68;
    z.begin(40).tint(0.95).push(sx * c, sy * c, sz * c).box(b * 1.36, b * 1.36, b * 1.36, { bevel: S * 0.02, ao: 0 }).pop();
  }
  for (let i = 0; i < 5; i++) {
    const rx = i === 4 ? -Math.PI / 2 : 0, ry = i === 4 ? 0 : (i * Math.PI) / 2;
    for (const m of [g, au]) m.push(0, 0, 0, rx, ry).push(0, 0, q - b * 0.5);
    g.tint(0.98).begin(30);
    for (let j = 0; j < 8; j++) {
      g.push(0, 0, 0, 0, 0, (-j / 8) * TAU).prism([[-S * 0.04, S * 0.19], [S * 0.04, S * 0.19], [0, S * (j & 1 ? 0.29 : 0.34)]], b * 0.35, b * 0.1, 0, false).pop();
    }
    g.push(0, 0, 0, Math.PI / 2).begin(35).lathe([[S * 0.17, 0], [S * 0.17, b * 0.42], [S * 0.14, b * 0.42], [S * 0.13, b * 0.2], [0, b * 0.2]], 24).pop();
    au.push(0, 0, b * 0.15, Math.PI / 2).begin(50).lathe([[S * 0.1, 0], [S * 0.085, b * 0.28], [S * 0.05, b * 0.32], [0, b * 0.34]], 20).pop();
    for (const m of [g, au]) m.pop().pop();
  }
}

/** cracked slab: 4 shards around an off-centre point with thin gaps */
export function collapseTile(k: Kit, size: number): void {
  const g = k.g('templeStone'), rnd = rng(size * 77), h = size / 2, gap = 0.01;
  type P2 = [number, number];
  const c = () => (rnd() - 0.5) * size * 0.45;
  const N: P2 = [c(), h], E: P2 = [h, c()], S: P2 = [c(), -h], W: P2 = [-h, c()], C: P2 = [c() * 0.6, c() * 0.6];
  const kink = (a: P2, s: number): P2 => {
    const dx = C[0] - a[0], dy = C[1] - a[1], n = 0.09 * s;
    return [a[0] + dx * 0.5 - dy * n, a[1] + dy * 0.5 + dx * n];
  };
  const kn = kink(N, 1), ke = kink(E, -1), ks = kink(S, 1), kw = kink(W, -1);
  const shards: P2[][] = [
    [C, ke, E, [h, h], N, kn], [C, kn, N, [-h, h], W, kw], [C, kw, W, [-h, -h], S, ks], [C, ks, S, [h, -h], E, ke],
  ];
  for (const s of shards) {
    vary(g.begin(35), rnd);
    const cx = s.reduce((a, q) => a + q[0], 0) / 6, cy = s.reduce((a, q) => a + q[1], 0) / 6;
    g.shade = (_x, _y, z) => (z > 0.385 ? 1 : 0.6);
    g.push(0, -0.4, 0, -Math.PI / 2).prism(s.map(([x, y]) => [x + Math.sign(cx - x) * gap, y + Math.sign(cy - y) * gap] as P2), 0.4, 0.022).pop();
    g.shade = null;
  }
}
