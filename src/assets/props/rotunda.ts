import { clamp, hash3, lerp, noise3, rng, smooth, type Geo, type Kit } from '../Geometry';
import { stone, vary } from './stone';
import { sun } from './sun';

const TAU = Math.PI * 2;
export interface RotundaSpec { radius: number; wallHeight: number; domeHeight: number; oculus: number; seed: number; doors: { angle: number; width: number; height: number }[]; /** collapsed sector: centre angle, half width, sill height at the wall */ breach?: { angle: number; half: number; sill: number } }

const wrap = (a: number) => a - TAU * Math.round(a / TAU);

export function rotunda(k: Kit, o: RotundaSpec): void {
  const { radius: R, wallHeight: H, domeHeight: DH, oculus: Oc } = o, rnd = rng(o.seed), shell = 1.5;
  const st = k.g('templeStone'), rel = k.g('relief'), au = k.g('gold');
  const doors = o.doors.map(d => ({ ...d, a: wrap(Math.abs(d.angle) > TAU + 0.01 ? (d.angle * Math.PI) / 180 : d.angle) }));
  const rep = Math.round((TAU * R) / 4) / TAU; // whole number of texture repeats around
  const inDoor = (a: number, r: number, pad = 0) => doors.find(d => Math.abs(wrap(a - d.a)) < Math.asin((d.width / 2 + pad) / r) - 1e-6);
  const yF0 = H * 0.77, yF1 = H * 0.9;

  /** cylinder wall with exact door cut-outs */
  const wall = (g: Geo, r: number, top: number, n: number, inward: boolean): void => {
    const cuts: number[] = [];
    for (let i = 0; i < n; i++) cuts.push((i / n) * TAU - Math.PI);
    for (const d of doors) { const h = Math.asin(d.width / 2 / r); cuts.push(wrap(d.a - h), wrap(d.a + h)); }
    cuts.sort((a, b) => a - b);
    cuts.push(cuts[0] + TAU);
    const rows = [...new Set([0, H * 0.06, H * 0.38, top, ...doors.map(d => d.height)])].filter(y => y <= top).sort((a, b) => a - b);
    g.begin(30);
    const [cr, cg, cb] = [g.r, g.g, g.b];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1];
      if (b - a < 1e-5) continue;
      const d = inDoor((a + b) / 2, r);
      const P = (q: number, y: number) => {
        const l = inward ? lerp(0.62, 1, smooth(0, H * 0.3, y)) * lerp(1, 0.8, smooth(top - 1.2, top, y)) : 0.6;
        g.tint(cr * l, cg * l, cb * l);
        return g.v(Math.sin(q) * r, y, Math.cos(q) * r, q * rep, y / 4);
      };
      for (let j = 0; j + 1 < rows.length; j++) {
        if (d && rows[j] < d.height - 1e-4) continue;
        const A = P(a, rows[j]), B = P(b, rows[j]), C = P(b, rows[j + 1]), D = P(a, rows[j + 1]);
        if (inward) g.quad(A, D, C, B); else g.quad(A, B, C, D);
      }
    }
    g.tint(cr, cg, cb);
  };
  st.tint(0.84);
  wall(st, R, yF0, 72, true);
  wall(st, R + shell, H, 36, false);

  // inward ring mouldings; p = protrusion from the wall
  const ring = (g: Geo, prof: [number, number][], n = 80, crease = 40) => g.begin(crease).lathe(prof.map(([p, y]) => [R - p, y] as [number, number]), n, { flip: true });
  st.tint(0.8);
  ring(st, [[0, yF0 - 0.5], [0.14, yF0 - 0.42], [0.14, yF0 - 0.2], [0.26, yF0 - 0.08], [0.26, yF0], [0.1, yF0]]);
  rel.tint(1).offset(0, -yF0 / (yF1 - yF0));
  // sun discs and glyph columns of the relief texture (its middle 2.9 m) fill the frieze height
  const fr = Math.max(8, Math.round((TAU * R * 0.72) / (yF1 - yF0)));
  rel.begin(30).grid(96, 1, (i, j, p) => {
    const a = (i / 96) * TAU, r = R - 0.08;
    p[0] = Math.sin(a) * r; p[1] = j ? yF1 : yF0; p[2] = Math.cos(a) * r; p[3] = (i / 96) * fr; p[4] = 0.14 + j * 0.72;
  }, true);
  rel.offset(0, 0);
  const cw = Math.min(1.1, R * 0.05);
  st.tint(0.92);
  ring(st, [[0.08, yF1], [0.22, yF1 + 0.06], [0.22, yF1 + 0.2], [0.34, yF1 + 0.24], [0.34, H - 0.62], [cw * 0.8, H - 0.58], [cw * 0.8, H - 0.3], [cw, H - 0.16], [cw, H], [0, H + 0.02]]);
  au.tint(1);
  const bead = (p: number, y: number, s: number) => ring(au, [[p, y - s], [p + s * 0.8, y], [p, y + s]], 60, 90);
  bead(0.14, yF0 - 0.31, 0.11); bead(0.08, yF0 + 0.12, 0.11); bead(0.08, yF1 - 0.12, 0.11); bead(cw * 0.8, H - 0.44, 0.13);
  const nd = Math.round((TAU * R) / 1), ds = 0.35;
  st.tint(0.95);
  for (let i = 0; i < nd; i++) {
    const a = (i / nd) * TAU;
    st.push(Math.sin(a) * (R - 0.34), H - 0.62 - 0.2, Math.cos(a) * (R - 0.34), 0, a + Math.PI).begin(10);
    const x = ds * 0.72, z = Math.min(0.32, cw * 0.4), h = 0.2;
    st.face([-x, -h, z], [x, -h, z], [x, h, z], [-x, h, z]).face([x, -h, z], [x, -h, 0], [x, h, 0], [x, h, z]).face([-x, -h, 0], [-x, -h, z], [-x, h, z], [-x, h, 0]).face([-x, -h, 0], [x, -h, 0], [x, -h, z], [-x, -h, z]);
    st.pop();
  }

  // half columns; those colliding with a doorway move to its sides
  const N = 24, pr = clamp(R * 0.021, 0.3, 0.6), pH = yF0 - 0.5, taken: number[] = [];
  const pil: number[] = [];
  for (let i = 0; i < N; i++) {
    let a = ((i + 0.5) / N) * TAU;
    const d = inDoor(a, R, pr * 2.1);
    if (d) a = d.a + Math.sign(wrap(a - d.a) || 1) * Math.asin((d.width / 2 + pr * 2.2) / R);
    if (taken.some(t => Math.abs(wrap(t - a)) < 0.03)) continue;
    taken.push(a); pil.push(a);
  }
  /** square bevelled slab */
  const slab = (w: number, y0: number, y1: number) => {
    const q = w * Math.SQRT1_2, b = 0.04;
    st.push(0, 0, 0, 0, Math.PI / 4).begin(30);
    st.boxOnly = true;
    st.lathe([[0, y0], [q - b, y0], [q, y0 + b], [q, y1 - b], [q - b, y1], [0, y1]], 4);
    st.boxOnly = false;
    st.pop();
  };
  for (const a of pil) {
    for (const g of [st, au]) g.push(Math.sin(a) * R, 0, Math.cos(a) * R, 0, a + Math.PI);
    vary(st, rnd, 0.5);
    st.tint(st.r * 1.18, st.g * 1.16, st.b * 1.12);
    const [cr, cg, cb] = [st.r, st.g, st.b], half = { a0: -Math.PI / 2, a1: Math.PI / 2 };
    slab(pr * 2.7, 0, pr * 0.9);
    st.begin(50).lathe([[pr * 1.22, pr * 0.9], [pr * 1.28, pr * 1.05], [pr * 1.05, pr * 1.3], [pr, pr * 1.45]], 14, half);
    st.begin(42).grid(18, 3, (i, j, p) => {
      const f = i % 3, q = -Math.PI / 2 + ((((i / 3) | 0) + [0, 0.24, 0.62][f]) / 6) * Math.PI, y = [pr * 1.45, H * 0.25, pH * 0.6, pH - pr * 1.5][j];
      const r = pr * (f === 2 ? 0.89 : 1) * (1 - 0.1 * (y / pH)), l = (f === 2 ? 0.76 : 1.03) * lerp(0.7, 1, smooth(0, H * 0.25, y));
      st.tint(cr * l, cg * l, cb * l);
      p[0] = Math.sin(q) * r; p[1] = y; p[2] = Math.cos(q) * r; p[3] = (i / 18) * 0.5 + st.ou; p[4] = y / 4;
    });
    st.tint(cr, cg, cb);
    au.begin(70).tint(1).lathe([[pr * 0.92, pH - pr * 1.5], [pr * 1.08, pH - pr * 1.38], [pr * 0.92, pH - pr * 1.26]], 12, half);
    st.begin(45).lathe([[pr * 0.9, pH - pr * 1.3], [pr * 0.98, pH - pr * 0.95], [pr * 1.4, pH - pr * 0.5], [pr * 1.2, pH - pr * 0.45]], 16, { ...half, mod: (q, j, r) => r * (j === 2 ? 0.92 + 0.14 * Math.abs(Math.cos(q * 4)) : 1) });
    slab(pr * 2.8, pH - pr * 0.45, pH);
    for (const g of [st, au]) g.pop();
  }

  // blind arches with an emblem between the half columns
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU, bw = (TAU * R) / N;
    if (inDoor(a, R, bw * 0.62)) continue;
    const w = bw * 0.29, top = pH * 0.8, cy = top - w, z = R - 0.02 - (R - Math.sqrt(R * R - w * w));
    for (const g of [st, rel, au]) g.push(0, 0, 0, 0, a).push(0, 0, z, 0, Math.PI);
    // frame: jambs + half ring, protruding into the room
    const T = 0.42, D = 0.3;
    const [r0, r1] = [w - T, w];
    vary(st, rnd, 0.5).begin(35);
    st.grid(12, 4, (q, j, p) => {
      const b = q === 0 ? -Math.PI / 2 : q === 12 ? Math.PI / 2 : ((q - 1) / 10 - 0.5) * Math.PI, y = q === 0 || q === 12 ? pr * 0.9 : cy + Math.cos(b) * [r1, r1, r1 - 0.06, r0 + 0.06, r0][j];
      p[0] = Math.sin(b) * [r1, r1, r1 - 0.06, r0 + 0.06, r0][j]; p[1] = y; p[2] = [-0.4, D - 0.06, D, D, 0][j];
      const l = [0.7, 1, 1.05, 1, 0.6][j];
      st.tint(l);
    }, true);
    rel.tint(0.74).begin(30);
    // the sun disc of the texture is centred in the lunette
    const uv = (x: number, y: number) => rel.v(x, y, 0.05, 0.5 + (x * 0.29) / r0, 0.5 + ((y - cy) * 0.29) / r0);
    const c0 = uv(0, cy);
    const ids: number[] = [];
    for (let q = 0; q <= 14; q++) { const b = (q / 14 - 0.5) * Math.PI; ids.push(uv(Math.sin(b) * r0, cy + Math.cos(b) * r0)); }
    for (let q = 0; q < 14; q++) rel.tri(c0, ids[q + 1], ids[q]);
    rel.quad(uv(-r0, pr * 0.9), uv(r0, pr * 0.9), uv(r0, cy), uv(-r0, cy));
    // golden half sun in the lunette
    au.push(0, cy, 0.05).begin(35);
    au.push(0, 0, 0, Math.PI / 2).lathe([[r0 * 0.3, 0], [r0 * 0.3, 0.06], [r0 * 0.24, 0.1], [r0 * 0.2, 0.07], [r0 * 0.12, 0.12], [0, 0.14]], 12).pop();
    for (let q = 0; q < 12; q++) {
      const L = r0 * (q & 1 ? 0.55 : 0.7);
      au.push(0, 0, 0, 0, 0, (q / 12) * TAU).prism([[-0.08, r0 * 0.34], [0.08, r0 * 0.34], [0, L]], 0.07, 0, 0.06, false).pop();
    }
    au.pop();
    for (const g of [st, rel, au]) g.pop().pop();
  }

  // portals
  for (const d of doors) {
    for (const g of [st, au]) g.push(0, 0, 0, 0, d.a);
    const x = d.width / 2, zi = Math.sqrt(R * R - (x + 0.7) ** 2) - 0.2, zo = R + shell, h = d.height;
    st.tint(0.7).begin(20);
    st.face([-x, 0, zi], [-x, h, zi], [-x, h, zo], [-x, 0, zo]).face([x, 0, zo], [x, h, zo], [x, h, zi], [x, 0, zi]).face([-x, h, zi], [x, h, zi], [x, h, zo], [-x, h, zo]);
    for (const s of [-1, 1]) {
      const n = Math.max(3, Math.round(h / 1.1));
      for (let i = 0; i < n; i++) { st.push(s * (x + 0.36), ((i + 0.5) * h) / n, zi + 0.18); stone(st, 0.7, h / n, 0.75, rnd, { ao: i ? 0.1 : 0.4 }); st.pop(); }
      au.push(s * (x + 0.14), h / 2, zi - 0.2).tint(1).begin(40).box(0.09, h, 0.07, { bevel: 0.02, ao: 0.2 }).pop();
    }
    const nl = Math.max(3, Math.round(d.width / 1.3)) | 1, lw = (d.width + 1.44) / nl;
    for (let i = 0; i < nl; i++) { st.push((i - (nl - 1) / 2) * lw, h + 0.45, zi + 0.14); stone(st, lw, 0.88, i === (nl - 1) / 2 ? 0.95 : 0.83, rnd); st.pop(); }
    au.push(0, h + 0.14, zi - 0.27).tint(1).begin(40).box(d.width + 0.36, 0.09, 0.09, { bevel: 0.02, ao: 0 }).pop();
    const sr = clamp((yF0 - 0.6 - h - 0.95) * 0.5, 0, Math.min(1.5, x * 0.7));
    if (sr > 0.35) {
      for (const g of [st, au]) g.push(0, h + 0.98 + sr, R - 0.05);
      sun(k, sr, { rays: 20, gold: 'gold', stone: 'templeStone', depth: 0.32, lod: 0.6 });
      for (const g of [st, au]) g.pop();
    }
    for (const g of [st, au]) g.pop();
  }

  // dome: coffers in 24 columns and 5 rows, each with two steps and a golden rosette
  const pe = Math.acos(Oc / R), se = Math.sin(pe);
  const P = (a: number, f: number, dep: number, mid: number, cm: number): [number, number, number, number, number] => {
    const c = Math.cos(f), s = Math.sin(f), r = R * c + dep * c;
    return [Math.sin(a) * r, H + (DH * s) / se + dep * s, Math.cos(a) * r, (a - mid) * rep * cm + mid * 2.7, (f * (R + DH)) / 8 + H / 4];
  };
  const f0 = pe * 0.05, f1 = pe * 0.93, rows = 5, da = TAU / N;
  const fs: number[] = [f0];
  { // rows shrink with the circumference so that coffers stay near square
    const w: number[] = [];
    let f = f0;
    for (let j = 0; j < rows; j++) { w.push(Math.cos(f) + 0.12); f += (f1 - f0) / rows; }
    const t = w.reduce((a, b) => a + b);
    for (let j = 0; j < rows; j++) fs.push(fs[j] + ((f1 - f0) * w[j]) / t);
  }
  st.tint(0.95).begin(30);
  const band = (g: Geo, a: number, b: number) => g.grid(72, 1, (i, j, p) => { const cm = Math.max(1, Math.round(TAU * rep * Math.cos((a + b) / 2))) / (TAU * rep); p.set(P((i / 72) * TAU, j ? b : a, 0, 0, cm)); }, true);
  band(st, 0, f0);
  band(st, f1, pe);
  const SQ = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
  for (let j = 0; j < rows; j++) for (let i = 0; i < N; i++) {
    const a = i * da, f = (fs[j] + fs[j + 1]) / 2, hf = (fs[j + 1] - fs[j]) / 2, tone = 0.94 + 0.08 * hash3(i, j, 3, o.seed);
    const wm = R * Math.cos(f) * (da / 2), hm = hf * (R + DH) * 0.5, rib = Math.min(0.42, wm * 0.2, hm * 0.25);
    const lp = (g: Geo, inset: number, dep: number, l: number) => {
      const kx = 1 - inset / wm, ky = 1 - inset / hm;
      return SQ.map(([x, y]) => { const p = P(a + x * kx * (da / 2), f + y * ky * hf, dep, a, Math.cos(f)); g.tint(l * tone); return g.v(...p); });
    };
    const link = (g: Geo, A: number[], B: number[]) => { for (let q = 0; q < 8; q++) { const n = (q + 1) % 8; g.quad(A[q], B[q], B[n], A[n]); } };
    const d1 = 0.28, d2 = 0.52, s1 = rib + Math.min(0.55, wm * 0.25);
    st.begin(20);
    const A = lp(st, 0, 0, 1.12), B = lp(st, rib, 0, 1.12);
    link(st, A, B);
    link(st, B, lp(st, rib + 0.04, d1, 0.6));
    au.begin(20);
    link(au, lp(au, rib + 0.04, d1, 0.95), lp(au, rib + 0.24, d1 + 0.02, 1.1));
    const C = lp(st, rib + 0.24, d1, 0.74), D = lp(st, s1, d1, 0.82), E = lp(st, s1 + 0.04, d2, 0.45);
    link(st, C, D); link(st, D, E);
    const c = st.v(...P(a, f, d2, a, Math.cos(f))), E2 = lp(st, s1 + 0.04, d2, 0.55);
    for (let q = 0; q < 8; q++) st.tri(c, E2[(q + 1) % 8], E2[q]);
    // rosette looking at the centre of the hall
    const q = P(a, f, d2 - 0.02, 0, 1), sz = Math.min(wm, hm) - s1;
    if (sz > 0.25) {
      au.push(q[0], q[1], q[2], 0, a + Math.PI).push(0, 0, 0, f * 0.85).begin(30).tint(1);
      const star: [number, number][] = [];
      for (let e = 0; e < 12; e++) { const t = (e / 12) * TAU, r = sz * (e & 1 ? 0.42 : 0.85); star.push([Math.cos(t) * r, Math.sin(t) * r]); }
      au.prism(star, 0.08, 0, 0.16, false).pop().pop();
    }
  }
  st.tint(1);
  // oculus: golden lip and flared stone throat
  const top = H + DH;
  au.tint(1).begin(60).lathe([[Oc + 0.5, top - 0.05 - 0.5 * (DH / R)], [Oc + 0.25, top - 0.36], [Oc, top - 0.16], [Oc, top + 0.06]], 72, { flip: true });
  st.tint(0.9).begin(40).lathe([[Oc, top + 0.06], [Oc + 0.35, top + 0.7]], 48, { flip: true });
  // outer skin: keeps the sun out
  const out: [number, number][] = [[R + shell, H]];
  for (let i = 1; i <= 8; i++) { const f = (i / 8) * pe; out.push([(R + shell * 0.9) * Math.cos(f) + 0.1, H + (DH * Math.sin(f)) / se + 0.7 * Math.sin(f)]); }
  out.push([Oc + 0.35, top + 0.7]);
  st.tint(0.75).begin(40).lathe(out, 40);
  st.tint(1);
  if (!o.breach) return;
  const b = o.breach, open = (x: number, y: number, z: number, slack: number): boolean => {
    const da = Math.abs(wrap(Math.atan2(x, z) - b.angle)), n = noise3(x * 0.33, y * 0.33, z * 0.33, 7) * 0.16;
    return y > b.sill + 5 * (da / b.half) ** 3 + n * 8 - slack && da < b.half * lerp(0.62, 1, smooth(b.sill, H + 2, y)) + n + slack * 0.05;
  };
  for (const g of [st, rel, au]) g.cut((x, y, z) => open(x, y, z, 0));
  // torn masonry along the rim
  for (let i = 0; i < 900; i++) {
    const a = b.angle + (rnd() * 2 - 1) * b.half * 1.25, t = rnd(), f = Math.max(0, t * 1.5 - 0.5) * pe, up = t < 0.334;
    const y = up ? lerp(b.sill - 1, H, t * 3) : H + (DH * Math.sin(f)) / se, r = (up ? R : R * Math.cos(f)) + 0.55, x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (open(x, y, z, 0) || !open(x, y, z, 1.3)) continue;
    const s = lerp(0.5, 1.25, rnd());
    st.push(x, y, z, up ? 0 : f * 0.8, a, (rnd() - 0.5) * 0.4);
    stone(st, s * 1.4, s * 0.75, 1.5, rnd, { chip: 1.4, cap: 40 });
    st.pop();
  }
  st.tint(1);
}
