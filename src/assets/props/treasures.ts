import type { Material } from '@babylonjs/core/Materials/material';
import { hash3, lerp, smooth, spline, type Geo, type Kit, type V3 } from '../Geometry';
import { arcOf, ball, bone, brick, disc, kingFace, nemes, plate, pour, sign, smax, smin, stroke, type Clay } from './sculpt';
import { face } from './sun';

const TAU = Math.PI * 2;
type P2 = [number, number];
export interface Gems { ruby: Material; lapis: Material; emerald: Material; amber: Material }

/** faceted stone facing +z */
function gem(g: Geo, x: number, y: number, z: number, r: number, ry = 0, rx = 0): void {
  g.push(x, y, z, rx, ry).push(0, 0, 0, Math.PI / 2).begin(8).tint(1).lathe([[r, 0], [r * 0.95, r * 0.25], [r * 0.6, r * 0.55], [0, r * 0.6]], 7).pop().pop();
}
/** gem in a golden bezel */
function set(au: Geo, g: Geo, x: number, y: number, z: number, r: number, ry = 0, rx = 0): void {
  au.push(x, y, z, rx, ry).push(0, 0, 0, Math.PI / 2).begin(50).lathe([[r * 1.35, -r * 0.3], [r * 1.35, r * 0.1], [r * 1.12, r * 0.3], [r * 0.95, r * 0.15]], 9).pop().pop();
  gem(g, x, y, z, r, ry, rx);
}
const star = (n: number, r0: number, r1: number): P2[] => Array.from({ length: n * 2 }, (_, e) => {
  const t = (e / (n * 2)) * TAU, r = e & 1 ? r0 : r1;
  return [Math.cos(t) * r, Math.sin(t) * r] as P2;
});

function relic(k: Kit, m: Gems): void {
  const au = k.g('gold'), am = k.g(m.amber);
  for (const f of [0, Math.PI]) {
    au.push(0, 0, 0, 0, f).push(0, 0, 0, Math.PI / 2).tint(1);
    au.begin(45).lathe([[0.152, 0], [0.152, 0.012], [0.144, 0.021], [0.134, 0.021], [0.128, 0.01], [0.112, 0.01], [0.108, 0.02], [0.098, 0.026], [0.088, 0.022], [0.084, 0.008]], 40);
    au.tint(0.55).lathe([[0.084, 0.008], [0, 0.004]], 32).tint(1).pop();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      au.push(Math.sin(a) * 0.12, Math.cos(a) * 0.12, 0.012).begin(70).ellipsoid(0.006, 0.006, 0.006, 5, 3).pop();
    }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; set(au, am, Math.sin(a) * 0.141, Math.cos(a) * 0.141, 0.02, 0.0055); }
    // claws over the heart stone
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; au.begin(60).tube([[Math.sin(a) * 0.09, Math.cos(a) * 0.09, 0.02], [Math.sin(a) * 0.075, Math.cos(a) * 0.075, 0.036], [Math.sin(a) * 0.05, Math.cos(a) * 0.05, 0.043]], t => lerp(0.0065, 0.002, t), 4); }
    au.pop();
  }
  am.tint(1).begin(12);
  for (const f of [0, Math.PI]) am.push(0, 0, 0, 0, f).push(0, 0, 0, Math.PI / 2).lathe([[0.084, 0.006], [0.074, 0.024], [0.044, 0.04], [0, 0.043]], 10).pop().pop();
  // rays: long flames with a ridge, short ones between
  for (let i = 0; i < 24; i++) {
    const big = i % 2 === 0, L = big ? 0.25 : 0.2, w = big ? 0.0175 : 0.011, a = (i / 24) * TAU;
    for (const f of [0, Math.PI]) au.push(0, 0, 0, 0, f).push(0, 0, 0, 0, 0, a).begin(20).tint(big ? 1 : 0.85).prism([[-w * 0.8, 0.15], [w * 0.8, 0.15], [w * 1.15, 0.172], [w * 0.45, lerp(0.17, L, 0.55)], [0, L], [-w * 0.45, lerp(0.17, L, 0.55)], [-w * 1.15, 0.172]], 0.006, 0.0035, 0.006, false).pop().pop();
  }
  au.tint(1);
}

function chalice(k: Kit, m: Gems): void {
  const au = k.g('gold');
  au.push(0, -0.175, 0).tint(1);
  au.begin(50).lathe([[0, 0], [0.078, 0], [0.08, 0.008], [0.074, 0.016], [0.062, 0.02], [0.034, 0.036], [0.02, 0.06], [0.017, 0.085]], 40);
  au.begin(60).lathe([[0.017, 0.085], [0.034, 0.1], [0.036, 0.112], [0.03, 0.124], [0.015, 0.136]], 32, { mod: (a, j, r) => r * (j > 0 && j < 4 ? 1 - 0.1 * Math.abs(Math.sin(a * 5)) : 1) });
  au.begin(55).lathe([[0.015, 0.136], [0.03, 0.148], [0.062, 0.17], [0.084, 0.205], [0.092, 0.24]], 60, { mod: (a, j, r) => r * (j > 0 && j < 4 ? 1.03 - 0.06 * Math.abs(Math.sin(a * 6)) : 1) });
  au.begin(45).lathe([[0.092, 0.24], [0.097, 0.244], [0.097, 0.252], [0.092, 0.256], [0.092, 0.292], [0.096, 0.297], [0.101, 0.33], [0.104, 0.345], [0.103, 0.35], [0.099, 0.35]], 60);
  au.tint(0.6).begin(60).lathe([[0, 0.17], [0.05, 0.18], [0.08, 0.215], [0.09, 0.26], [0.099, 0.35]], 40, { flip: true }).tint(1);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, q = [m.ruby, m.emerald][i & 1]; set(au, k.g(q).push(0, -0.175, 0), Math.sin(a) * 0.0925, 0.274, Math.cos(a) * 0.0925, 0.0105, a); k.g(q).pop(); }
  for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; au.push(Math.sin(a) * 0.072, 0.0165, Math.cos(a) * 0.072).begin(70).ellipsoid(0.0045, 0.0045, 0.0045, 6, 4).pop(); }
  for (const s of [-1, 1]) {
    au.begin(60).tube(spline([[s * 0.095, 0.325, 0], [s * 0.128, 0.345, 0], [s * 0.153, 0.315, 0], [s * 0.144, 0.265, 0], [s * 0.112, 0.228, 0], [s * 0.076, 0.192, 0]], 4), t => 0.0062 + 0.0022 * Math.sin(t * Math.PI), 8);
    au.push(s * 0.131, 0.349, 0).ellipsoid(0.0095, 0.0095, 0.0095, 8, 6).pop();
    au.tube(spline([[s * 0.15, 0.29, 0], [s * 0.128, 0.278, 0], [s * 0.118, 0.29, 0], [s * 0.127, 0.3, 0]], 4), t => 0.0045 - 0.002 * t, 6);
  }
  au.pop();
}

function mask(k: Kit, m: Gems): void {
  const au = k.g('gold'), la = k.g(m.lapis), ru = k.g(m.ruby);
  for (const g of [au, la, ru]) g.push(0, -0.005, 0, 0, Math.PI, 0);
  au.push(0, 0, 0).tint(1);
  face(au, 0.115, 60, 24, 1);
  au.tint(0.4).push(0, 0, 0.002, 0, Math.PI).begin(60).ellipsoid(0.09, 0.112, 0.012, 20, 6).pop().pop();
  // headdress: striped fan of feathers
  for (let i = 0; i < 15; i++) {
    const a = ((i - 7) / 7) * 1.5, L = 0.176 - 0.028 * Math.abs(Math.sin(a)), g = i & 1 ? la : au;
    g.push(0, 0.005, -0.012, 0, 0, -a).begin(28).tint(1);
    g.prism([[-0.0085, 0.088], [0.0085, 0.088], [0.0155, L - 0.016], [0.008, L], [-0.008, L], [-0.0155, L - 0.016]], 0.011, 0.004, 0.003).pop();
  }
  const band = (r: number, w: number, z: number) => {
    const p: V3[] = [];
    for (let i = 0; i <= 20; i++) { const a = ((i / 20) * 2 - 1) * 1.62; p.push([Math.sin(a) * r * 0.86, Math.cos(a) * r + 0.004, z]); }
    au.tint(1).begin(60).tube(p, w, 6);
  };
  band(0.108, 0.0075, 0.012); band(0.122, 0.0045, 0.004);
  set(au, ru, 0, 0.112, 0.022, 0.0125);
  for (const s of [-1, 1]) {
    // ear discs with pendants
    au.push(s * 0.098, -0.012, 0.008, Math.PI / 2).begin(45).lathe([[0.024, 0], [0.024, 0.008], [0.018, 0.013], [0.014, 0.009], [0, 0.009]], 20).pop();
    gem(la, s * 0.098, -0.012, 0.018, 0.009);
    for (let q = 0; q < 3; q++) au.push(s * 0.098 + (q - 1) * 0.011, -0.05, 0.01).begin(60).lathe([[0, -0.018], [0.005, -0.008], [0.0025, 0.014]], 8).pop();
  }
  // collar in three rows
  for (let r = 0; r < 3; r++) for (let i = 0; i < 13; i++) {
    const a = Math.PI + ((i - 6) / 6) * 0.95, R = 0.118 + r * 0.0185, g = (i + r) & 1 ? la : au;
    g.push(Math.sin(a) * R * 0.98, Math.cos(a) * R, 0.012 - r * 0.004).begin(40).tint(1).push(0, 0, 0, 0, 0, -a).prism([[-0.0088, -0.0082], [0.0088, -0.0082], [0.0088, 0.0082], [-0.0088, 0.0082]], 0.009, 0.003, 0.002).pop().pop();
  }
  for (const g of [au, la, ru]) g.pop();
}

function scarab(k: Kit, m: Gems): void {
  const au = k.g('gold'), la = k.g(m.lapis), ru = k.g(m.ruby);
  for (const g of [au, la, ru]) g.push(0, -0.03, 0, 0, Math.PI, 0);
  la.push(0, -0.035, 0.006).begin(60).tint(1);
  // wing cases: split ellipsoid in lapis, framed in gold
  for (const s of [-1, 1]) la.push(s * 0.004, 0, 0, 0, 0, s * 0.05).ellipsoid(0.05, 0.075, 0.042, 22, 14, p => { if (p[0] * s < 0) p[0] = 0; p[2] = p[2] < 0 ? p[2] * 0.25 : p[2]; const q = Math.abs(p[0]) / 0.05; p[2] *= 1 - 0.05 * Math.max(0, Math.cos(q * 22)); }).pop();
  la.pop();
  au.tint(1).begin(60).tube([[0, 0.03, 0.036], [0, 0, 0.049], [0, -0.04, 0.05], [0, -0.08, 0.035], [0, -0.108, 0.006]], 0.0045, 6);
  const rim: V3[] = [];
  for (let i = 0; i <= 32; i++) { const a = ((i % 32) / 32) * TAU; rim.push([Math.sin(a) * 0.055, -0.035 + Math.cos(a) * 0.077, 0.005]); }
  au.tube(rim, 0.006, 6);
  au.push(0, 0.048, 0.01).begin(60).ellipsoid(0.05, 0.027, 0.034, 22, 10).pop();
  au.push(0, 0.08, 0.012).ellipsoid(0.03, 0.02, 0.022, 16, 8).pop();
  for (let i = 0; i < 5; i++) au.push(0, 0.082, 0.008, 0, 0, ((i - 2) / 2) * 0.75).begin(25).prism([[-0.006, 0.01], [0.006, 0.01], [0, 0.03]], 0.008, 0.002, 0.002).pop();
  for (const s of [-1, 1]) {
    ru.push(s * 0.022, 0.086, 0.024).begin(60).tint(1).ellipsoid(0.005, 0.005, 0.005, 8, 6).pop();
    // legs
    au.begin(60);
    au.tube([[s * 0.04, 0.055, 0.008], [s * 0.066, 0.09, 0.012], [s * 0.052, 0.125, 0.012], [s * 0.032, 0.14, 0.01]], t => lerp(0.0065, 0.003, t), 6);
    au.tube([[s * 0.05, -0.05, 0.004], [s * 0.078, -0.07, 0.01], [s * 0.074, -0.115, 0.006], [s * 0.06, -0.135, 0.002]], t => lerp(0.0065, 0.003, t), 6);
    // outstretched feathered wing: three rows
    for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) {
      const t = i / 8, a = s * lerp(1.95, 1.2, t), r0 = 0.055 + r * 0.036, L = [0.036, 0.036, lerp(0.05, 0.035, t)][r], g = r === 1 ? la : i & 1 && r === 2 ? ru : au;
      if (g === ru && r !== 2) continue;
      const w = 0.0052 + r * 0.0021;
      (g === ru ? la : g).push(0, 0.03 + t * 0.012, 0.004 - r * 0.0025, 0, 0, -a).begin(30).tint(lerp(0.8, 1, hash3(i, r, 1))).prism([[-w, r0], [w, r0], [w * 1.2, r0 + L * 0.8], [0, r0 + L], [-w * 1.2, r0 + L * 0.8]], 0.007, 0.002, 0.002).pop();
    }
    au.tint(1).begin(60).tube([[s * 0.04, 0.05, 0.006], [s * 0.1, 0.082, 0.006], [s * 0.15, 0.093, 0.004], [s * 0.172, 0.085, 0.002]], t => lerp(0.0075, 0.004, t), 7);
  }
  // sun held between the front legs
  for (const f of [0, Math.PI]) au.push(0, 0.166, 0.01, 0, f).push(0, 0, 0, Math.PI / 2).begin(50).lathe([[0.036, 0], [0.036, 0.004], [0.031, 0.008], [0.026, 0.006]], 28).pop().pop();
  for (const f of [0, Math.PI]) ru.push(0, 0.166, 0.01, 0, f).push(0, 0, 0, Math.PI / 2).begin(60).lathe([[0.027, 0.003], [0.019, 0.011], [0, 0.015]], 20).pop().pop();
  for (const g of [au, la, ru]) g.pop();
}

function idol(k: Kit, m: Gems): void {
  const au = k.g('gold'), em = k.g(m.emerald), ru = k.g(m.ruby);
  for (const g of [au, em, ru]) g.push(0, -0.175, 0, 0, Math.PI, 0);
  au.tint(0.9).push(0, 0.013, 0).begin(40).box(0.15, 0.026, 0.12, { bevel: 0.005, ao: 0.3 }).pop();
  au.push(0, 0.033, 0).box(0.125, 0.016, 0.1, { bevel: 0.004, ao: 0 }).pop().tint(1);
  // crossed legs, belly, chest
  for (const s of [-1, 1]) {
    au.begin(60).tube([[s * 0.022, 0.066, -0.01], [s * 0.058, 0.062, 0.016], [s * 0.04, 0.052, 0.046], [-s * 0.012, 0.05, 0.05]], t => lerp(0.021, 0.0125, t), 12);
    au.push(s * 0.058, 0.062, 0.016).ellipsoid(0.021, 0.02, 0.022, 12, 8).pop();
    au.tube([[s * 0.046, 0.152, -0.006], [s * 0.066, 0.12, -0.004], [s * 0.062, 0.092, 0.016], [s * 0.05, 0.084, 0.032]], t => lerp(0.0145, 0.009, t), 10);
    au.push(s * 0.049, 0.083, 0.036).ellipsoid(0.011, 0.008, 0.013, 10, 6).pop();
    au.push(s * 0.045, 0.152, -0.005).ellipsoid(0.018, 0.016, 0.017, 12, 8).pop();
    em.push(s * 0.065, 0.118, -0.003, 0, 0, s * 0.1).begin(50).tint(1).lathe([[0.0135, -0.004], [0.0158, 0], [0.0135, 0.004]], 14).pop();
  }
  au.begin(60).lathe([[0.034, 0.045], [0.04, 0.075], [0.036, 0.1], [0.042, 0.13], [0.046, 0.148], [0.03, 0.164], [0.016, 0.172], [0.016, 0.185]], 28, { mod: (a, _j, r) => r * (1 - 0.22 * Math.abs(Math.cos(a)) ** 2) });
  // big head with stern face, headdress and halo
  au.push(0, 0.222, -0.004).begin(60).ellipsoid(0.04, 0.048, 0.034, 20, 12).pop();
  au.push(0, 0.22, 0.012);
  face(au, 0.047, 44, 20, 0.95);
  au.pop();
  au.begin(45).lathe([[0.04, 0.25], [0.049, 0.254], [0.049, 0.266], [0.043, 0.27], [0.046, 0.3], [0.052, 0.304], [0.05, 0.312], [0, 0.316]], 28);
  for (let i = 0; i < 9; i++) {
    const a = ((i - 4) / 4) * 1.35, g = i & 1 ? em : au;
    g.push(0, 0.262, -0.026, 0, 0, -a).begin(28).tint(1).prism([[-0.008, 0.03], [0.008, 0.03], [0.012, 0.072], [0, 0.088], [-0.012, 0.072]], 0.009, 0.003, 0.002).pop();
  }
  for (const s of [-1, 1]) au.push(s * 0.043, 0.205, 0).begin(50).lathe([[0, -0.026], [0.008, -0.016], [0.004, 0.004], [0.009, 0.012], [0, 0.018]], 12).pop();
  set(au, ru, 0, 0.262, 0.049, 0.007);
  // sun disc pectoral
  au.push(0, 0.13, 0.034, -0.12).begin(28).prism(star(12, 0.012, 0.02), 0.005, 0.0015, 0.002).pop();
  gem(ru, 0, 0.13, 0.039, 0.008, 0, -0.12);
  for (const g of [au, em, ru]) g.pop();
}

function crown(k: Kit, m: Gems): void {
  const au = k.g('gold'), R = 0.135, y0 = -0.1;
  au.push(0, y0, 0).tint(1);
  au.begin(45).lathe([[R - 0.004, 0], [R + 0.006, 0], [R + 0.009, 0.007], [R + 0.006, 0.014], [R, 0.016], [R + 0.002, 0.056], [R + 0.008, 0.059], [R + 0.01, 0.066], [R + 0.006, 0.072]], 72);
  // band with eight pointed leaves, curved outwards: outer and inner sheet
  const h = (a: number) => { const q = Math.abs((((a / TAU) * 8 + 0.5) % 1) - 0.5) * 2; return 0.07 + 0.102 * Math.pow(1 - q, 1.25) + 0.022 * Math.pow(q, 6); };
  for (const inner of [false, true]) au.begin(50).tint(inner ? 0.6 : 1).grid(80, 5, (i, j, p) => {
    const a = ((i % 80) / 80) * TAU, t = j / 5, top = h(a), y = lerp(inner ? 0 : 0.07, top, t), r = R + 0.004 + 0.45 * Math.max(0, y - 0.06) ** 1.5 * 1.6 - (inner ? 0.006 * (1 - smooth(0.85, 1, t)) : 0);
    p[0] = Math.sin(a) * r; p[1] = y; p[2] = Math.cos(a) * r;
  }, inner);
  au.tint(1);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, r = R + 0.004 + 0.72 * 0.11 ** 1.5, big = i % 2 === 0;
    au.push(Math.sin(a) * r, 0.172, Math.cos(a) * r).begin(70).ellipsoid(0.0105, 0.0105, 0.0105, 6, 5).pop();
    const g = k.g(big ? m.ruby : m.lapis), q = k.g(m.emerald);
    for (const e of [g, q]) e.push(0, y0, 0);
    set(au, g, Math.sin(a) * (R + 0.006), 0.036, Math.cos(a) * (R + 0.006), big ? 0.0135 : 0.0105, a);
    set(au, q, Math.sin(a) * (R + 0.0215), 0.108, Math.cos(a) * (R + 0.0215), 0.0075, a, -0.25);
    const b = a + TAU / 16;
    au.push(Math.sin(b) * (R + 0.002), 0.036, Math.cos(b) * (R + 0.002), 0, b).begin(28).prism(star(6, 0.006, 0.013), 0.005, 0.0015, 0.002, false).pop();
    for (const e of [g, q]) e.pop();
  }
  for (let i = 0; i < 40; i++) { const a = ((i + 0.5) / 40) * TAU; au.push(Math.sin(a) * (R + 0.009), 0.0655, Math.cos(a) * (R + 0.009)).begin(70).ellipsoid(0.0048, 0.0048, 0.0048, 5, 3).pop(); }
  au.pop();
}

/** jade serpent coiled round a golden egg */
function jadeSerpent(k: Kit, m: Gems): void {
  const au = k.g('gold'), em = k.g(m.emerald), ru = k.g(m.ruby), p: V3[] = [];
  for (let i = 0; i <= 64; i++) { const t = i / 64, a = t * TAU * 2.6, R = lerp(0.135, 0.05, t); p.push([Math.sin(a) * R, -0.15 + t * 0.24, Math.cos(a) * R]); }
  const e = p[64];
  p.push([e[0] * 0.6, e[1] + 0.04, e[2] * 0.6 + 0.02], [0, e[1] + 0.075, 0.06]);
  em.begin(60).tint(1).tube(p, t => 0.026 * Math.min(1, t * 9 + 0.12) * (1 + 0.05 * Math.sin(t * 190)), 9);
  em.push(0, 0.17, 0.085, 0.15).ellipsoid(0.032, 0.023, 0.05, 14, 9).pop();
  for (const s of [-1, 1]) { ru.push(s * 0.02, 0.183, 0.1).begin(60).ellipsoid(0.007, 0.007, 0.007, 8, 6).pop(); au.begin(28).tint(1); for (let i = 0; i < 4; i++) au.push(0, 0.17, 0.05, 0, 0, -s * (0.45 + i * 0.42)).prism([[-0.007, 0.02], [0.007, 0.02], [0.011, 0.062], [0, 0.078], [-0.011, 0.062]], 0.007, 0.002, 0.002).pop(); }
  au.push(0, -0.03, 0).begin(60).tint(0.95).ellipsoid(0.05, 0.1, 0.05, 20, 14).pop();
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; gem(ru, Math.sin(a) * 0.048, -0.03, Math.cos(a) * 0.048, 0.007, a); }
}
/** sun stone: disc of rings, day signs and four arrows with the face in the middle */
function sunStone(k: Kit, m: Gems): void {
  const au = k.g('gold'), la = k.g(m.lapis), am = k.g(m.amber);
  for (const q of [0, Math.PI]) {
    for (const g of [la, am]) g.push(0, 0, 0, 0, q);
    au.push(0, 0, 0, 0, q).push(0, 0, 0, Math.PI / 2).tint(1).begin(40).lathe([[0.18, 0], [0.18, 0.014], [0.17, 0.02], [0.158, 0.02], [0.154, 0.01], [0.122, 0.01], [0.118, 0.018], [0.108, 0.018], [0.104, 0.008], [0, 0.008]], 56).pop();
    au.push(0, 0, 0.004); face(au, 0.062, 40, 16, 0.7); au.pop();
    for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; (i % 2 ? la : au).push(Math.sin(a) * 0.138, Math.cos(a) * 0.138, 0.009, 0, 0, -a).begin(25).prism([[-0.012, -0.011], [0.012, -0.011], [0.012, 0.011], [-0.012, 0.011]], 0.009, 0.003, 0.002, false).pop(); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, w = i % 2 ? 0.009 : 0.015; au.push(0, 0, 0.007, 0, 0, -a).begin(22).prism([[-w, 0.068], [w, 0.068], [0, i % 2 ? 0.1 : 0.122]], 0.011, 0.003, 0.003, false).pop(); gem(am, Math.sin(a + 0.39) * 0.088, Math.cos(a + 0.39) * 0.088, 0.008, 0.0065); }
    for (const g of [au, la, am]) g.pop();
  }
}
/** sacrificial knife that never saw a sacrifice: lapis blade, golden eagle grip */
function tecpatl(k: Kit, m: Gems): void {
  const au = k.g('gold'), la = k.g(m.lapis), ru = k.g(m.ruby);
  for (const q of [0, Math.PI]) la.push(0, 0.03, 0, 0, q).begin(14).tint(1).prism([[-0.03, -0.02], [0.03, -0.02], [0.048, 0.05], [0.04, 0.11], [0, 0.175], [-0.04, 0.11], [-0.048, 0.05]], 0.011, 0.008, 0.007, false).pop();
  au.begin(55).tint(1).lathe([[0, -0.185], [0.02, -0.18], [0.027, -0.165], [0.019, -0.15], [0.017, -0.06], [0.024, -0.03], [0.036, -0.005], [0.034, 0.02], [0, 0.024]], 22, { mod: (a, j, r) => r * (j > 2 && j < 6 ? 1 + 0.08 * Math.cos(a * 6) : 1) });
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) au.push(s * 0.02, -0.005 + i * 0.004, 0, 0, 0, -s * (1.0 + i * 0.24)).begin(25).prism([[-0.008, 0.01], [0.008, 0.01], [0.012, 0.065 - i * 0.006], [0, 0.08 - i * 0.006], [-0.012, 0.065 - i * 0.006]], 0.009, 0.003, 0.002).pop();
  for (const q of [0, Math.PI]) set(au, ru, 0, 0, q ? -0.034 : 0.034, 0.011, q);
}

/** seated jaguar without its jewels, half height .175, looks to -z */
const cat = (): Clay => ({
  lo: [-0.095, -0.16, -0.16], hi: [0.095, 0.165, 0.15], cell: 0.0074,
  f: (x, y, z) => {
    const a = Math.abs(x);
    let d = smin(bone(x, y, z, [0, -0.075, 0.05], [0, 0.035, -0.022], 0.064, 0.045), ball(x, y, z, 0, 0.0, -0.045, 0.045, 0.055, 0.035), 0.03);
    d = smin(d, ball(a, y, z, 0.046, -0.092, 0.045, 0.034, 0.05, 0.06), 0.008); // haunch
    d = smin(d, brick(a, y, z, 0.053, -0.138, -0.02, 0.021, 0.013, 0.045, 0.012), 0.012);
    d = smin(d, ball(a, y, z, 0.036, 0.005, -0.04, 0.026, 0.045, 0.03), 0.012); // shoulder
    d = smin(d, bone(a, y, z, [0.034, 0.0, -0.052], [0.031, -0.128, -0.066], 0.02, 0.0165), 0.014);
    let paw = brick(a, y, z, 0.031, -0.137, -0.082, 0.021, 0.014, 0.027, 0.012);
    paw = smax(paw, -(Math.hypot(Math.abs(a - 0.031) - 0.0075, z + 0.11) - 0.0045), 0.004);
    d = smin(d, paw, 0.01);
    // broad head, open jaws, round ears
    let h = smin(ball(x, y, z, 0, 0.098, -0.046, 0.05, 0.042, 0.048), brick(x, y, z, 0, 0.09, -0.096, 0.025, 0.019, 0.026, 0.015), 0.022);
    h = smin(h, ball(a, y, z, 0.03, 0.082, -0.06, 0.025, 0.024, 0.03), 0.014);
    h = smin(h, brick(x, y, z, 0, 0.054, -0.083, 0.019, 0.008, 0.03, 0.007), 0.01);
    h = smin(h, bone(a, y, z, [0.006, 0.12, -0.088], [0.035, 0.118, -0.07], 0.009, 0.008), 0.01);
    h = smax(h, -ball(a, y, z, 0.021, 0.104, -0.099, 0.0085), 0.005);
    d = smin(d, h, 0.016);
    const ear = smax(ball(a, y, z, 0.037, 0.137, -0.036, 0.018, 0.021, 0.011), -ball(a, y, z, 0.038, 0.139, -0.049, 0.012, 0.014, 0.01), 0.004);
    d = smin(d, ear, 0.006);
    // tail laid round the left paw
    d = smin(d, bone(x, y, z, [0.02, -0.135, 0.105], [0.082, -0.137, 0.05], 0.0125, 0.0115), 0.01);
    return smin(d, bone(x, y, z, [0.082, -0.137, 0.05], [0.082, -0.137, -0.035], 0.0115, 0.0135), 0.008);
  },
});
/** jaguar of green jade with golden rosettes on a stepped golden foot */
function jadeJaguar(k: Kit, m: Gems): void {
  const au = k.g('gold'), em = k.g(m.emerald), am = k.g(m.amber), ru = k.g(m.ruby);
  au.tint(0.9).push(0, -0.1675, -0.005).begin(40).box(0.2, 0.015, 0.27, { bevel: 0.003, ao: 0.2 }).pop().tint(1).push(0, -0.156, -0.005).box(0.182, 0.01, 0.25, { bevel: 0.002, ao: 0 }).pop();
  em.tint(0.42, 0.4, 0.42); pour(em, 'jadeJaguar', cat, { ao: 0.85 }); em.tint(1);
  // rosettes, pressed into the coat: position, direction of the surface
  for (const s of [-1, 1]) {
    for (const [x, y, z, ry, rx, q] of [[0.079, -0.085, 0.05, 1.5, 0, 1.2], [0.071, -0.07, 0.085, 2.1, 0, 0.9], [0.066, -0.055, 0.02, 1.35, -0.3, 0.9], [0.0555, -0.02, 0.02, 1.6, -0.35, 1], [0.043, 0.012, 0.035, 2.0, -0.6, 0.9], [0.0605, 0.005, -0.04, 1.35, 0, 0.9], [0.034, 0.045, 0.012, 2.2, -0.75, 0.75]] as const) {
      au.push(s * x, y, z, rx, s * ry, 0).begin(45);
      for (let i = 0; i < 4; i++) { const a = i * 1.571 + x * 40; stroke(au, arcOf(0, 0, 0.0105 * q, 0.0105 * q, a, a + 1.05, 3).map(([u, v]) => [u, v, 0.0027 * q] as const), -0.005, 0.0034); }
      au.pop();
    }
    am.tint(1).push(s * 0.0205, 0.1045, -0.092).begin(60).ellipsoid(0.0072, 0.0068, 0.006, 9, 6).pop();
    for (const [y, r, h] of [[0.076, Math.PI, 0.017], [0.0605, 0, 0.011]] as const) au.tint(1).push(s * 0.013, y, -0.108, r).begin(35).lathe([[0.0035, 0], [0.0022, h * 0.6], [0, h]], 7).pop();
  }
  au.push(0, 0.1, -0.1215).begin(60).ellipsoid(0.0095, 0.006, 0.004, 9, 5).pop();
  // collar with a ruby
  const ring: V3[] = []; for (let i = 0; i <= 26; i++) { const a = ((i % 26) / 26) * TAU; ring.push([Math.sin(a) * 0.046, 0.054 - Math.cos(a) * -0.012, -0.036 + Math.cos(a) * 0.044]); }
  au.begin(60).tube(ring, 0.0068, 8); for (let i = 0; i < 26; i += 2) gem(i % 4 ? em : ru, ring[i][0] * 1.13, ring[i][1], -0.036 + (ring[i][2] + 0.036) * 1.13, 0.0042, (i / 26) * TAU);
  set(au, ru, 0, 0.026, -0.0835, 0.0105, Math.PI, 0.35);
}
/** black mirror of the smoking god in a golden sun, serpent for a handle */
function obsidianMirror(k: Kit, m: Gems): void {
  const au = k.g('gold'), ob = k.g('steel'), em = k.g(m.emerald), ru = k.g(m.ruby), Y = 0.058;
  for (const q of [0, Math.PI]) {
    for (const g of [au, ob, em, ru]) g.push(0, Y, 0, 0, q);
    ob.tint(0.035, 0.036, 0.045).push(0, 0, 0, Math.PI / 2).begin(60).lathe([[0.076, 0.004], [0.06, 0.0075], [0.03, 0.0095], [0, 0.0102]], 40).pop();
    au.push(0, 0, 0, Math.PI / 2).tint(1).begin(45).lathe([[0.1, 0], [0.1, 0.006], [0.096, 0.011], [0.086, 0.011], [0.082, 0.016], [0.076, 0.014], [0.0745, 0.004]], 48).pop();
    for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; gem(i % 5 ? em : ru, Math.sin(a) * 0.0915, Math.cos(a) * 0.0915, 0.009, 0.0052); }
    // rays: stepped points and feathers in turn, none where the handle sits
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; if (Math.abs(a - Math.PI) < 0.5) continue; au.tint(i & 1 ? 0.8 : 1).push(0, 0, 0, 0, 0, -a); if (i & 1) plate(au, [[-0.007, 0.094], [0.007, 0.094], [0.0085, 0.107], [0, 0.117], [-0.0085, 0.107]], 0, 0.006, 0.002); else plate(au, [[-0.013, 0.094], [0.013, 0.094], [0.013, 0.103], [0.0085, 0.103], [0.0085, 0.11], [0.0045, 0.11], [0, 0.121], [-0.0045, 0.11], [-0.0085, 0.11], [-0.0085, 0.103], [-0.013, 0.103]], 0, 0.008, 0.0025); au.pop(); }
    au.tint(1);
    for (const g of [au, ob, em, ru]) g.pop();
  }
  const grip: V3[] = []; for (let i = 0; i <= 44; i++) { const t = i / 44, a = t * TAU * 2.5; grip.push([Math.sin(a) * lerp(0.013, 0.009, t), lerp(-0.045, -0.15, t), Math.cos(a) * lerp(0.013, 0.009, t)]); }
  au.tint(0.75).begin(50).lathe([[0, -0.165], [0.009, -0.162], [0.009, -0.05], [0.02, -0.036], [0.026, -0.03], [0, -0.028]], 16).tint(1).begin(60).tube(grip, (t) => 0.0068 * (1 + 0.06 * Math.sin(t * 260)), 8);
  au.push(0, -0.163, 0.006, 0.6).begin(60).ellipsoid(0.013, 0.0115, 0.017, 12, 8).pop();
  for (const s of [-1, 1]) { ru.tint(1).push(s * 0.0085, -0.157, 0.0165).begin(60).ellipsoid(0.0032, 0.0032, 0.0032, 6, 5).pop(); for (let i = 0; i < 3; i++) (i & 1 ? em : au).tint(1).push(0, -0.158, -0.002, 0, 0, s * (1.1 + i * 0.5)).begin(28).prism([[-0.0035, 0.009], [0.0035, 0.009], [0.005, 0.022], [0, 0.029], [-0.005, 0.022]], 0.005, 0.0015, 0.001).pop(); }
}
/** breast ornament shaped like a shrine: lapis scarab between two cobras, lotus fringe below */
function pectoral(k: Kit, m: Gems): void {
  const au = k.g('gold'), la = k.g(m.lapis), ru = k.g(m.ruby), em = k.g(m.emerald), all = [au, la, ru, em];
  for (const g of all) g.push(0, 0.02, 0, 0, Math.PI);
  au.tint(0.55).push(0, 0.02, -0.003).begin(40).box(0.27, 0.19, 0.006, { bevel: 0.002, ao: 0 }).pop().tint(1);
  for (const q of [1, -1]) {
    // frame, cavetto with leaves, both faces alike
    for (const g of all) g.push(0, 0, 0, 0, q < 0 ? Math.PI : 0);
    au.tint(1); for (const s of [-1, 1]) stroke(au, [[s * 0.137, -0.08, 0.0105], [s * 0.128, 0.112, 0.0095]], -0.002, 0.011);
    stroke(au, [[-0.148, -0.079, 0.0105], [0.148, -0.079, 0.0105]], -0.002, 0.012); stroke(au, [[-0.137, 0.112, 0.006], [0.137, 0.112, 0.006]], -0.002, 0.014);
    for (let i = 0; i < 25; i++) { const x = (i - 12) * 0.0116, g = [la, au, ru, au, em, au][(i + 3) % 6]; g.tint(1); plate(g, [[x - 0.0046, 0.119], [x + 0.0046, 0.119], [x * 1.09 + 0.0052, 0.143], [x * 1.09 - 0.0052, 0.143]], 0, 0.009, 0.003); }
    au.tint(1); stroke(au, [[-0.157, 0.147, 0.0055], [0.157, 0.147, 0.0055]], -0.002, 0.014);
    for (let i = 0; i < 17; i++) gem(i % 2 ? ru : la, (i - 8) * 0.0166, -0.079, 0.0105, 0.0046);
    if (q > 0) {
      la.tint(1).push(0, 0.004, 0.002, 0, 0, 0, 0.062); sign(la, 'scarab', 0.26); la.pop();
      au.begin(60).tube([[0, 0.02, 0.028], [0, -0.02, 0.029], [0, -0.05, 0.02]], 0.0022, 5); stroke(au, [[-0.026, 0.0185, 0.0018], [0, 0.0215, 0.0018], [0.026, 0.0185, 0.0018]], 0.01, 0.0245);
      set(au, ru, 0, 0.083, 0.008, 0.0155);
      for (const s of [-1, 1]) {
        // short wings in three colours
        for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { const t = i / 5, a = -s * lerp(1.95, 0.75, t), g = r ? [la, ru, em][i % 3] : au; g.push(s * 0.02, 0.012, 0.001, 0, 0, a).begin(28).tint(1); const r0 = 0.02 + r * 0.021, L = r ? lerp(0.036, 0.024, t) : 0.02, w = 0.0045 + r * 0.0018; g.prism([[-w, r0], [w, r0], [w * 1.2, r0 + L * 0.75], [0, r0 + L], [-w * 1.2, r0 + L * 0.75]], 0.006, 0.002, 0.001, false).pop(); }
        // cobras with sun discs guard the shrine
        au.tint(1); stroke(au, [[s * 0.07, -0.058, 0.004], [s * 0.098, -0.06, 0.006], [s * 0.114, -0.045, 0.007], [s * 0.106, -0.022, 0.008], [s * 0.1, 0.006, 0.0125], [s * 0.102, 0.032, 0.0105], [s * 0.1, 0.05, 0.006], [s * 0.086, 0.056, 0.005], [s * 0.076, 0.052, 0.002]], 0, 0.013);
        for (let i = 0; i < 3; i++) stroke(i % 2 ? ru : la, [[s * 0.093, 0.0 + i * 0.013, 0.003], [s * 0.11, 0.0 + i * 0.013, 0.003]], 0.008, 0.0155);
        ru.tint(1); disc(ru, s * 0.098, 0.074, 0.0115, 0, 0.012, 14);
      }
    } else { au.tint(0.95).push(0, 0.012, 0.001, 0, 0, 0, 0.064); sign(au, 'eye', 0.13); au.pop(); }
    for (const g of all) g.pop();
  }
  // fringe of blossoms and drops
  for (let i = 0; i < 9; i++) { const x = (i - 4) * 0.031, g = [la, ru, em][i % 3]; for (const f of [0, Math.PI]) { for (const e of [au, g]) e.push(x, -0.1, 0, 0, f); au.tint(1); plate(au, [[-0.004, 0.012], [0.004, 0.012], [0.0105, -0.012], [0.005, -0.008], [0, -0.016], [-0.005, -0.008], [-0.0105, -0.012]], 0, 0.006, 0.002); for (const e of [au, g]) e.pop(); } g.tint(1).push(x, -0.128 - (i % 2) * 0.004, 0).begin(60).ellipsoid(0.0058, 0.012, 0.0058, 9, 6).pop(); au.tint(1).push(x, -0.143 - (i % 2) * 0.004, 0).begin(60).ellipsoid(0.0035, 0.0035, 0.0035, 6, 4).pop(); }
  for (const g of all) g.pop();
}
/** rearing royal cobra on its coils */
function cobra(k: Kit, m: Gems): void {
  const au = k.g('gold'), la = k.g(m.lapis), ru = k.g(m.ruby), p: V3[] = [];
  for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * TAU * 2.15 + 0.6, R = lerp(0.1, 0.052, t); p.push([Math.sin(a) * R, -0.158 + t * 0.046, Math.cos(a) * R]); }
  const e = p[60]; p.push(...spline([e, [e[0] * 0.35, -0.085, 0.045], [0, -0.03, 0.035], [0, 0.04, 0.0], [0, 0.105, -0.012], [0, 0.142, -0.03]], 7).slice(1));
  au.tint(1).begin(60).tube(p, (t) => lerp(0.006, 0.019, Math.min(1, t * 5)) * (t > 0.75 ? lerp(1, 0.78, (t - 0.75) / 0.25) : 1) * (1 + 0.035 * Math.sin(t * 420)), 11);
  // hood: thin shield, hollow in front, ladder of inlays down the middle
  const wide = (v: number) => 0.074 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + v * 0.92)), 0.72), mid = (v: number): [number, number] => [lerp(-0.045, 0.128, v), lerp(0.03, -0.022, smooth(0, 0.8, v))];
  for (const back of [false, true]) au.begin(60).grid(16, 18, (i, j, q) => { const v = j / 18, u = (i / 16) * 2 - 1, [y, z] = mid(v), rib = back ? 0 : 0.0012 * Math.sin(v * 75); au.tint(back ? 0.85 : lerp(1, 0.62, 0.5 + 0.5 * Math.cos(v * 75))); q[0] = u * wide(v); q[1] = y; q[2] = z - 0.017 * (1 - u * u) - (back ? -0.026 * (1 - u * u) : 0) + rib - 0.012 * u * u; }, !back);
  for (let i = 0; i < 8; i++) { const v = 0.14 + i * 0.093, [y, z] = mid(v), w = wide(v), g = i & 1 ? ru : la; g.tint(1).push(0, y, z - 0.0185, 0.24 * (v < 0.75 ? 1 : 0.2), Math.PI).begin(28); plate(g, [[-w * 0.2, -0.0052], [w * 0.2, -0.0052], [w * 0.22, 0.0052], [-w * 0.22, 0.0052]], 0, 0.004, 0.0015); g.pop(); for (const s of [-1, 1]) if (i && i < 7) gem(i & 1 ? la : ru, s * w * 0.58, y, z - 0.0165 + 0.002, 0.0062, Math.PI); }
  // head, tongue, crest with the sun
  au.tint(1).push(0, 0.146, -0.05, 0.18).begin(60).ellipsoid(0.0215, 0.0145, 0.034, 16, 10, (q) => { if (q[2] < 0) q[0] *= 1 + q[2] * 9; }).pop();
  for (const s of [-1, 1]) { ru.tint(1).push(s * 0.0155, 0.153, -0.057).begin(60).ellipsoid(0.0048, 0.0048, 0.0048, 8, 6).pop(); au.begin(60).tube([[s * 0.002, 0.139, -0.082], [s * 0.003, 0.136, -0.094], [s * 0.007, 0.137, -0.1]], 0.0011, 4); }
  for (const f of [0, Math.PI]) { for (const g of [au, ru]) g.push(0, 0.1695, -0.03, 0, f).push(0, 0, 0, Math.PI / 2); au.begin(50).lathe([[0.0155, 0], [0.0155, 0.004], [0.0125, 0.0055], [0.011, 0.003]], 20); ru.tint(1).begin(60).lathe([[0.0115, 0.002], [0.007, 0.0055], [0, 0.0065]], 14); for (const g of [au, ru]) g.pop().pop(); }
  au.tint(0.9).push(0, -0.175, 0).begin(45).lathe([[0, 0], [0.118, 0], [0.12, 0.004], [0.112, 0.011], [0, 0.011]], 36).pop().tint(1);
}
/** key of life with inlaid arms */
function ankh(k: Kit, m: Gems): void {
  const au = k.g('gold'), la = k.g(m.lapis), ru = k.g(m.ruby), em = k.g(m.emerald);
  for (const f of [0, Math.PI]) {
    for (const g of [au, la, ru, em]) g.push(0, 0, 0, 0, f);
    const loop = (w: number, a0 = 0, a1 = 1) => arcOf(0, 0.0885, 0.05, 0.07, lerp(-Math.PI / 2, Math.PI * 1.5, a0), lerp(-Math.PI / 2, Math.PI * 1.5, a1), a1 - a0 > 0.9 ? 40 : 3).map(([x, y]) => [x, y, w] as const);
    au.tint(1); stroke(au, loop(0.0165), 0, 0.0145, 60); stroke(au, [[0, 0.02, 0.016], [0, -0.07, 0.0185], [0, -0.168, 0.031]], 0, 0.0145);
    for (const s of [-1, 1]) stroke(au, [[0, 0, 0.016], [s * 0.05, 0, 0.0185], [s * 0.112, 0, 0.031]], 0, 0.0145);
    // enamel cells between golden bars
    for (let i = 0; i < 18; i++) { const g = [la, em, la, ru][i % 4]; g.tint(1); stroke(g, loop(0.0078, (i + 0.62) / 19, (i + 1.38) / 19), 0.008, 0.0178); }
    for (let i = 0; i < 6; i++) { const t = i / 5, g = [la, ru, la, em][i % 4], y = lerp(-0.038, -0.15, t), w = lerp(0.0085, 0.0185, t); g.tint(1); plate(g, [[-w, y - 0.0085], [w, y - 0.0085], [w * 0.95, y + 0.0085], [-w * 0.95, y + 0.0085]], 0.01, 0.0178, 0.002); }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const t = i / 3, g = [la, em, la, ru][i], x = s * lerp(0.038, 0.099, t), w = lerp(0.0082, 0.0185, t); g.tint(1); plate(g, [[x - 0.0075, -w], [x + 0.0075, -w], [x + 0.0075, w], [x - 0.0075, w]], 0.01, 0.0178, 0.002); }
    set(au, ru, 0, 0, 0.0145, 0.0165);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; au.tint(1).push(Math.sin(a) * 0.027, Math.cos(a) * 0.027, 0.0145).begin(70).ellipsoid(0.0028, 0.0028, 0.0028, 5, 4).pop(); }
    for (const g of [au, la, ru, em]) g.pop();
  }
}
/** burial mask of the pharaoh */
function pharaohMask(k: Kit, m: Gems): void {
  const au = k.g('gold'), la = k.g(m.lapis), ru = k.g(m.ruby), em = k.g(m.emerald), R = 0.094;
  for (const g of [au, la, ru, em]) g.push(0, 0.052, -0.012, 0, 0, 0, R).tint(1);
  // broad collar behind the lappets
  for (let q = 0; q < 6; q++) { const g = [au, la, au, ru, au, em][q]; g.begin(50).grid(26, 2, (i, j, p) => { const a = lerp(-1.42, 1.42, i / 26), t = (q + j / 2) / 6, r = lerp(0.55, 1.42, t); p[0] = Math.sin(a) * r; p[1] = -1.02 - Math.cos(a) * r * 0.86; p[2] = lerp(-0.12, -0.3, t) * Math.cos(a) + 0.12 - (j === 1 ? 0.03 : 0); }); }
  au.tint(0.6).begin(40).grid(26, 1, (i, j, p) => { const a = lerp(-1.42, 1.42, i / 26), r = j * 1.42; p[0] = Math.sin(a) * r; p[1] = -1.02 - Math.cos(a) * r * 0.86; p[2] = j ? -0.3 * Math.cos(a) + 0.13 : 0.22; }, true);
  au.tint(1).begin(60).tube([[0, -0.7, 0.05], [0, -1.35, 0.02]], (t) => lerp(0.44, 0.5, t), 16);
  kingFace(au, 72, 30, [[0.03, 0.04, 0.12], [1.5, 1.5, 1.6], [0.02, 0.02, 0.03], [0.92, 0.78, 0.66]]);
  nemes(au, la, au, { seg: 36, rows: 17, lap: 9, to: -2.12, z: -0.36 });
  // cobra and vulture side by side on the brow, ruby eyes
  for (const s of [-1, 1]) gem(ru, s * 0.05, 1.145, -1.09, 0.02, Math.PI);
  for (let i = 0; i < 3; i++) (i & 1 ? ru : la).tint(1).push(0, 0.83 + i * 0.075, -0.875, 0, 0, 0).begin(50).ellipsoid(0.06, 0.026, 0.02, 8, 5).pop();
  for (const g of [au, la, ru, em]) g.pop();
}

/** fine hammering on small gold */
const fine = (f: (k: Kit, m: Gems) => void) => (k: Kit, m: Gems): void => {
  const g = k.g('gold');
  g.boxOnly = true;
  g.boxScale = 4;
  f(k, m);
};
export const RELIC = fine(relic);
export const ARTIFACTS = [chalice, mask, scarab, idol, crown, jadeSerpent, sunStone, tecpatl, jadeJaguar, obsidianMirror, pectoral, cobra, ankh, pharaohMask].map(fine);
