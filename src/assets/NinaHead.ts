// Nina's head: sculpted field, face painting, eyes, lashes and layered hair (scalp cap, parted shells, strand cards).
import type { Field, V3, WeightFn, Row, Weights } from './NinaSculpt';
import { Geo, PI, abs, add, atan2, blend, clamp, cone, cos, cross, ell, exp, hypot, march, max, min, mirrorX, mix, norm, onto, sin, smax, smin, smooth, spline, sqrt, sub, tube } from './NinaSculpt';
import { EYE_AT, J } from './NinaAnimator';
import { mulberry32 } from './NinaMaterials';

export const HEAD: V3 = [0, 1.583, 0.004];
const EYE: V3 = EYE_AT, EYE_R = 0.015;
const X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1];
const one = (j: number): Weights => [[j, 1]];

// ───────────── sculpture, head-local (origin between the eyes) ─────────────
const gauss = (v: number, s: number): number => { const t = (v / s) * (v / s); return t > 7 ? 0 : exp(-t); };
/** half width and front depth of the face; below the mouth the jaw plane does the shaping */
const faceW = spline([[-0.108, 0.004], [-0.1045, 0.0145], [-0.1, 0.0225], [-0.092, 0.0315], [-0.08, 0.0405], [-0.066, 0.0492], [-0.052, 0.056], [-0.036, 0.0622], [-0.018, 0.0664], [0, 0.0678], [0.018, 0.068], [0.04, 0.0665], [0.07, 0.0575], [0.09, 0.044], [0.105, 0.024], [0.112, 0.005]]);
const faceF = spline([[-0.108, 0.04], [-0.1045, 0.0595], [-0.1, 0.0705], [-0.093, 0.0765], [-0.086, 0.0768], [-0.077, 0.0758], [-0.068, 0.0772], [-0.058, 0.0782], [-0.046, 0.0775], [-0.03, 0.0755], [-0.012, 0.0738], [0.002, 0.0742], [0.014, 0.0772], [0.026, 0.0795], [0.04, 0.0796], [0.056, 0.077], [0.072, 0.071], [0.088, 0.0595], [0.102, 0.041], [0.112, 0.01]]);
const LIP = 0.0232;
/** mouth line, upper and lower vermilion borders at |x| */
const seamY = (ax: number): number => { const t = min(1, ax / LIP); return -0.0602 + 0.0022 * t ** 2.4 - 0.0008 * gauss(ax, 0.004) + 0.0005 * gauss(ax - 0.009, 0.005); };
const lipTop = (ax: number): number => { const t = min(1, ax / LIP); return seamY(ax) + 0.0074 * (1 - t ** 1.55) ** 1.05 + 0.0009 * gauss(ax - 0.0055, 0.004) - 0.0011 * gauss(ax, 0.003); };
const lipLow = (ax: number): number => { const t = min(1, ax / LIP); return seamY(ax) - 0.0094 * (1 - t ** 2.7) ** 0.9; };

export const neckF: Field = blend(
  [cone([0, -0.05, -0.022], [0, -0.215, -0.034], 0.033, 0.0368), 0],
  [cone([0, -0.06, -0.01], [0, -0.185, -0.015], 0.0312, 0.032), 0.022],
  [mirrorX(cone([0.043, -0.048, -0.032], [0.0125, -0.178, 0.013], 0.0062, 0.008)), 0.028],
);
const skullF = ell([0, 0.032, -0.018], [0.0715, 0.081, 0.09]);
/** cranium and face mass without features: enough for everything that lies under or on the hair */
const massF: Field = (x, y, z) => {
  const ax = abs(x), w = faceW(y), d = z > 0 ? faceF(y) : 0.075, p = z > 0 ? 2.25 : 2, r = hypot(x, z), a = ax / w, b = abs(z) / d;
  const q = z > 0 ? (a ** p + b ** p) ** (1 / p) : sqrt(a * a + b * b);
  let f = q < 1e-5 ? -0.03 : max(r * (1 - 1 / q), -0.03);
  // underside: from the chin up to the corner of the jaw
  f = smax(f, (-0.1055 + 0.52 * max(0, 0.068 - z) - y) * 0.88, 0.02);
  f = max(f, y - 0.085);
  return smin(f, skullF(x, y, z), 0.025);
};
const noseF: Field = (() => {
  const base = cone([0, 0.006, 0.0665], [0, -0.0275, 0.0765], 0.006, 0.0089), ridge = cone([0, 0.013, 0.0735], [0, -0.023, 0.0868], 0.0042, 0.0043), tip = ell([0, -0.0302, 0.0892], [0.0062, 0.0056, 0.0062]);
  const ala = ell([0.0089, -0.0342, 0.0798], [0.0038, 0.0052, 0.0074]), colu = cone([0, -0.0345, 0.0893], [0, -0.0408, 0.0795], 0.0027, 0.0027), hole = ell([0.0053, -0.0408, 0.0828], [0.0021, 0.0029, 0.0044]);
  return (x, y, z) => {
    const ax = abs(x);
    let d = smin(base(x, y, z), ridge(x, y, z), 0.01);
    d = smin(d, tip(x, y, z), 0.0085); d = smin(d, ala(ax, y, z), 0.0055); d = smin(d, colu(x, y, z), 0.004);
    return smax(d, -hole(ax, y, z), 0.002);
  };
})();
const lidsF = ell(EYE, [EYE_R + 0.0018, EYE_R + 0.0013, EYE_R + 0.0016]);
export const headF: Field = (x, y, z) => {
  const ax = abs(x);
  let f = massF(x, y, z);
  if (z > 0 && f < 0.03 && y < 0.072 && y > -0.12) {
    const front = smooth(0, 0.035, z);
    let b = 0;
    if (y > -0.05) {
      b += -0.0054 * gauss(ax - 0.031, 0.017) * gauss(y - 0.002, 0.0115)   // socket
        - 0.0013 * gauss(ax - 0.0145, 0.0065) * gauss(y - 0.001, 0.009)  // hollow by the inner corner
        + 0.0012 * gauss(ax - 0.04, 0.015) * gauss(y - 0.0185, 0.0075)    // brow bone
        + 0.0018 * gauss(ax, 0.013) * gauss(y - 0.013, 0.011)             // between the brows
        - 0.0014 * gauss(ax - 0.062, 0.012) * gauss(y - 0.028, 0.016);     // temple
    }
    if (y < 0.016) {
      b += 0.0042 * gauss(ax - 0.046, 0.0165) * gauss(y + 0.0215, 0.0135)  // cheekbone
        + 0.0022 * gauss(ax - 0.032, 0.0145) * gauss(y + 0.03, 0.013)     // apple of the cheek
        - 0.0016 * gauss(ax - 0.0465, 0.014) * gauss(y + 0.053, 0.0145);   // hollow under it
    }
    if (y < -0.012) {
      b += 0.0014 * gauss(ax, 0.024) * gauss(y + 0.06, 0.018)             // muzzle
        - 0.0014 * gauss(ax, 0.0125) * gauss(y + 0.0775, 0.0045)          // fold over the chin
        + 0.0022 * gauss(ax, 0.0115) * gauss(y + 0.0915, 0.0085)
        - 0.0008 * gauss(ax, 0.0022) * gauss(y + 0.0475, 0.0045)           // philtrum
        + 0.0005 * gauss(ax - 0.0042, 0.0018) * gauss(y + 0.0485, 0.0045)
        - 0.0013 * gauss(ax - LIP - 0.0008, 0.0038) * gauss(y + 0.0588, 0.0038); // mouth corner
      if (ax < LIP + 0.002 && y < -0.045 && y > -0.08) {
        const s = seamY(ax), u = min(1, ax / LIP), full = (1 - u ** 2.4) ** 0.8, up = y > s, v = up ? (y - s) / max(lipTop(ax) - s, 1e-4) : (s - y) / max(s - lipLow(ax), 1e-4);
        if (v < 1.5) b += (up ? 0.0023 : 0.0034) * full * sin(PI * clamp(up ? 0.16 + v * 0.58 : 0.15 + v * 0.6)) * smooth(1.5, 0.75, v);
        b -= 0.0012 * gauss(y - s, 0.001) * smooth(1.05, 0.75, u);
      }
    }
    f -= b * front;
  }
  if (y < -0.03) f = smin(f, neckF(x, y, z), 0.018);
  if (z > 0.03 && y > -0.055 && y < 0.03) {
    if (y > -0.03) f = smin(f, lidsF(ax, y, z), mix(0.011, 0.005, smooth(-0.008, 0.002, y)));
    if (ax < 0.03) f = smin(f, noseF(x, y, z), mix(0.0065, 0.012, smooth(-0.034, -0.012, y)));
    if (y > -0.002 && y < 0.02 && ax > 0.012) f += 0.0007 * gauss(y - creaseY(ax), 0.0019) * smooth(0.014, 0.022, ax) * smooth(0.054, 0.046, ax); // lid fold
  }
  return f;
};

/** outline of the eye opening in head-local |x| / y, inner corner first */
const EYE_X0 = 0.0168, EYE_X1 = 0.0487;
const lidY = (up: 1 | -1, t: number, grow = 0): number => mix(-0.0038, -0.0005, t) + (up > 0 ? (0.0068 + grow) * sin(PI * t ** 0.86) ** 0.8 : -(0.0046 + grow) * sin(PI * t ** 1.25) ** 0.85);
function lidCurve(up: 1 | -1, n: number, grow = 0): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i): [number, number] => { const t = i / n; return [mix(EYE_X0 - grow, EYE_X1 + grow, t), lidY(up, t, grow)]; });
}
const creaseY = (ax: number): number => { const t = clamp((ax - EYE_X0) / (EYE_X1 - EYE_X0)); return lidY(1, t) + 0.0022 + 0.0022 * sin(PI * t); };

// ───────────── face painting ─────────────
const B0 = 1.6;
const gw = (t: number): number => (t * (1 + B0)) / (1 + B0 * abs(t));
/** the face texture follows the vertex grid: u = warped azimuth, v = row, looked up by height within the column */
const grid = { az: [] as number[], rows: 0, y: new Float32Array(0) };
function faceUV(p: V3): [number, number] {
  const { az, rows, y } = grid, W = az.length, a = atan2(p[0], p[2]);
  let c = 0; while (c < W - 2 && az[c + 1] < a) c++;
  const f = clamp((a - az[c]) / (az[c + 1] - az[c])), at = (r: number): number => mix(y[r * W + c], y[r * W + c + 1], f);
  let lo = 0, hi = rows - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at(m) > p[1]) lo = m; else hi = m; }
  return [0.5 + 0.5 * gw(a / PI), 1 - (lo + clamp((at(lo) - p[1]) / (at(lo) - at(hi) || 1))) / (rows - 1)];
}
const frontZ = (x: number, y: number): number => {
  let a = 0.116, b = a;
  while (a > 0 && headF(x, y, a) > 0) { b = a; a -= 0.004; }
  for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (headF(x, y, m) > 0) b = m; else a = m; }
  return (a + b) / 2;
};
export const SKIN = [218, 168, 139] as const;

const browX = (t: number): number => mix(0.0125, 0.0545, t);
const browY = (t: number): number => 0.0172 + 0.0056 * sin(PI * 0.74 * min(1, t)) ** 1.3 - 0.0052 * max(0, t - 0.62) ** 1.3 * 2.6;
const browW = (t: number): number => mix(0.0029, 0.0007, max(0, t - 0.15) ** 1.1) * smooth(-0.25, 0.16, t);

export function paintFace(g: CanvasRenderingContext2D, S: number, gloss?: CanvasRenderingContext2D): void {
  const zc = new Map<number, number>(), K = S / 1024, r = mulberry32(77);
  const px = (x: number, y: number): [number, number] => {
    const k = Math.round((abs(x) + 1) * 1e4) * 1e5 + Math.round((y + 1) * 1e4);
    let z = zc.get(k); if (z === undefined) { z = frontZ(abs(x), y); zc.set(k, z); }
    const [u, v] = faceUV([x, y, z]); return [u * S, (1 - v) * S];
  };
  const path = (pts: [number, number][], close = true): void => {
    g.beginPath(); pts.forEach(([x, y], i) => { const q = px(x, y); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); if (close) g.closePath();
  };
  /** blurred drawing inside a small frame: an unclipped filter costs a whole-canvas layer */
  const soft = (blur: number, x: number, y: number, w: number, h: number, draw: () => void): void => {
    const [ax, ay] = px(x - w, y + h), [bx, by] = px(x + w, y - h);
    g.save(); g.beginPath(); g.rect(min(ax, bx), min(ay, by), abs(bx - ax), abs(by - ay)); g.clip(); g.filter = `blur(${blur * K}px)`; draw(); g.restore();
  };
  /** soft elliptic dab, radii in metres */
  const dab = (x: number, y: number, rx: number, ry: number, c: string, a: number, rot = 0): void => {
    const [cx, cy] = px(x, y), e = px(x + (x < 0 ? -0.002 : 0.002), y), h = px(x, y + 0.002), sx = (abs(e[0] - cx) / 0.002) * rx, sy = (min(abs(h[1] - cy), 0.012 * S) / 0.002) * ry;
    g.save(); g.translate(cx, cy); g.rotate(x < 0 ? rot : -rot); g.scale(sx, sy);
    const q = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(0.35, `rgba(${c},${a * 0.72})`); q.addColorStop(0.7, `rgba(${c},${a * 0.22})`); q.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.restore();
  };
  const both = (x: number, y: number, rx: number, ry: number, c: string, a: number, rot = 0): void => { dab(x, y, rx, ry, c, a, rot); dab(-x, y, rx, ry, c, a, rot); };
  // mottling is soft: painted small and stretched
  const B = 512, mott = document.createElement('canvas'); mott.width = mott.height = B; const s = mott.getContext('2d', { willReadFrequently: true })!;
  s.fillStyle = `rgb(${SKIN})`; s.fillRect(0, 0, B, B);
  for (let i = 0; i < 900; i++) {
    const x = r() * B, y = r() * B, R = (3 + r() * 20) * B / 1024, q = s.createRadialGradient(x, y, 0, x, y, R), c = ['228,184,154', '204,142,116', '214,158,134'][Math.floor(r() * 3)];
    q.addColorStop(0, `rgba(${c},.13)`); q.addColorStop(1, `rgba(${c},0)`); s.fillStyle = q; s.fillRect(x - R, y - R, 2 * R, 2 * R);
  }
  g.drawImage(mott, 0, 0, S, S);
  // zones: golden forehead, blood in cheeks, nose and chin, cooler jaw and eye hollows
  const SH = '164,108,86', LT = '238,204,180', RED = '218,112,94';
  dab(0, 0.042, 0.05, 0.026, '226,180,142', 0.4);
  both(0.05, -0.066, 0.03, 0.016, '188,146,126', 0.32, 0.6); dab(0, -0.101, 0.03, 0.01, '192,148,126', 0.3); dab(0, -0.05, 0.02, 0.006, '200,152,130', 0.25);
  both(0.045, -0.025, 0.024, 0.0165, RED, 0.12, 0.45); both(0.036, -0.032, 0.014, 0.011, RED, 0.1); dab(0, -0.03, 0.0125, 0.0095, RED, 0.15); dab(0, -0.092, 0.012, 0.008, RED, 0.12);
  both(0.058, 0.034, 0.016, 0.026, SH, 0.16); both(0.0128, -0.034, 0.0035, 0.007, SH, 0.14); dab(0, -0.0775, 0.014, 0.004, SH, 0.18);
  both(0.0165, 0.001, 0.006, 0.009, '188,128,112', 0.22); both(0.031, -0.0125, 0.014, 0.0045, '190,136,124', 0.3); both(0.031, 0.0095, 0.019, 0.007, '172,110,90', 0.3); both(0.043, 0.0065, 0.01, 0.006, '150,94,76', 0.24);
  dab(0, -0.008, 0.0035, 0.02, LT, 0.22); dab(0, -0.0295, 0.0036, 0.0036, LT, 0.3); both(0.043, -0.0165, 0.013, 0.005, LT, 0.22, 0.4); both(0.036, 0.0155, 0.013, 0.0026, LT, 0.3, 0.15);
  both(0.0053, -0.0405, 0.0032, 0.0025, '34,14,12', 1); both(0.0058, -0.0408, 0.0036, 0.0026, '110,50,40', 0.6);
  // freckles thin out from the nose
  for (let i = 0; i < 300; i++) {
    const a = r() + r() - 1, x = a * 0.062, y = -0.006 - r() * 0.03 + abs(a) * 0.003, q = px(x, y);
    g.fillStyle = `rgba(158,96,66,${0.05 + r() * 0.15})`; g.beginPath(); g.ellipse(q[0], q[1], (0.7 + r() * 1.2) * K, (0.7 + r() * 0.9) * K, r() * 3, 0, 7); g.fill();
  }
  // lips: a stain that fades over the border instead of a pasted shape
  const M = 32, seam: [number, number][] = [], edge = (up: boolean, k: number): [number, number][] => Array.from({ length: M + 1 }, (_, i) => { const x = mix(-LIP, LIP, i / M), a = abs(x), y = seamY(a); return [x, mix(y, up ? lipTop(a) : lipLow(a), k)]; });
  for (let i = 0; i <= M; i++) { const x = mix(-LIP, LIP, i / M); seam.push([x, seamY(abs(x))]); }
  for (const [k, w, a] of [[1.1, 3.4, 0.2], [0.98, 1.6, 0.34], [0.8, 2.6, 0.22]] as const) {
    soft(w, 0, -0.06, 0.032, 0.018, () => {
      path([...edge(true, k), ...[...seam].reverse()]); g.fillStyle = `rgba(164,72,76,${a})`; g.fill();
      path([...edge(false, k), ...[...seam].reverse()]); g.fillStyle = `rgba(180,82,86,${a * 0.92})`; g.fill();
    });
  }
  dab(0, -0.0662, 0.0105, 0.0026, '236,166,150', 0.32); both(0.0055, -0.0535, 0.0045, 0.001, '232,170,154', 0.14); dab(0, -0.0608, 0.021, 0.0024, '120,44,44', 0.34);
  for (let i = 0; i < 110; i++) {
    const x = (r() * 2 - 1) * LIP * 0.86, a = abs(x), t = r() < 0.4, y0 = seamY(a), y1 = mix(y0, t ? lipTop(a) : lipLow(a), 0.5 + r() * 0.42), p = px(x, y0), q = px(x * 1.04, y1);
    g.strokeStyle = r() < 0.6 ? 'rgba(130,52,52,.15)' : 'rgba(250,196,182,.12)'; g.lineWidth = 0.8 * K; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke();
  }
  soft(0.7, 0, -0.06, 0.028, 0.008, () => { path(seam.slice(1, -1), false); g.strokeStyle = 'rgba(92,34,34,.78)'; g.lineWidth = 1.6 * K; g.lineCap = 'round'; g.stroke(); });
  both(LIP - 0.0002, seamY(LIP), 0.003, 0.002, '118,56,46', 0.45);
  // roughness (G) in the same layout: moist lips and lids, oily T-zone, matte cheeks
  if (gloss) {
    const main = g; g = gloss;
    g.fillStyle = 'rgb(255,136,0)'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) { const x = r() * S, y = r() * S, w = (8 + r() * 26) * K; g.fillStyle = r() < 0.5 ? 'rgba(255,156,0,.12)' : 'rgba(255,114,0,.12)'; g.beginPath(); g.arc(x, y, w, 0, 7); g.fill(); }
    both(0.05, -0.044, 0.03, 0.026, '255,158,0', 0.6); dab(0, -0.026, 0.009, 0.014, '255,96,0', 0.75); dab(0, 0.036, 0.034, 0.022, '255,112,0', 0.55); both(0.043, -0.0165, 0.014, 0.006, '255,104,0', 0.55); dab(0, -0.09, 0.01, 0.007, '255,114,0', 0.5);
    path([...edge(true, 0.95), ...edge(false, 0.95).reverse()]); g.fillStyle = 'rgb(255,100,0)'; g.fill();
    both(EYE[0], 0.004, 0.018, 0.006, '255,100,0', 0.6);
    g = main;
  }
  // brows: soft fill, then single hairs that fan from upright to lying
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 30; i++) { const t = i / 30; dab(s * browX(t), browY(t), 0.0036, browW(t) * 1.5, '104,66,46', 0.24 * smooth(-0.12, 0.25, t) * smooth(1.08, 0.8, t)); }
    for (let i = 0; i < 320; i++) {
      const t = r() ** 0.9, w = browW(t), k = (r() + r() - 1), x = browX(t), y = browY(t) + k * w, L = 0.0034 + r() * 0.0022, e = mix(0.95, -0.42, min(1, t * 1.5)) - k * 0.35, a = px(s * x, y), m = px(s * (x + L * 0.55 * cos(e)), y + L * 0.55 * sin(e)), b = px(s * (x + L * cos(e * 0.6)), y + L * sin(e * 0.6));
      g.strokeStyle = `rgba(${66 + r() * 30},${40 + r() * 18},${27 + r() * 12},${(0.3 + r() * 0.34) * smooth(-0.1, 0.16, t)})`; g.lineWidth = (0.6 + r() * 0.5) * K; g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(m[0], m[1], b[0], b[1]); g.stroke();
    }
  }
  // eyes: crease, fine liner, lashes; the opening is cut out so the real eyeball shows
  for (const s of [-1, 1]) {
    const N = 30, cv = (u: 1 | -1, gr = 0): [number, number][] => lidCurve(u, N, gr).map(([x, y]): [number, number] => [s * x, y]), top = cv(1), bot = cv(-1);
    g.lineJoin = 'round';
    soft(3.5, s * EYE[0], EYE[1], 0.022, 0.016, () => { path(top.slice(2).map(([x, y], i) => [x, y + 0.0014 * sin(((i + 2) / N) * PI)]), false); g.strokeStyle = 'rgba(112,64,52,.42)'; g.lineWidth = 11 * K; g.stroke(); });
    soft(1, s * EYE[0], EYE[1], 0.022, 0.016, () => {
      path(top.slice(3).map(([x]) => [x, creaseY(abs(x))]), false); g.strokeStyle = 'rgba(134,80,64,.5)'; g.lineWidth = 2.4 * K; g.stroke();
      path(bot.slice(10), false); g.strokeStyle = 'rgba(104,60,50,.5)'; g.lineWidth = 3 * K; g.stroke();
      path(bot, false); g.strokeStyle = 'rgba(214,142,126,.7)'; g.lineWidth = 2 * K; g.stroke();
    });
    for (let i = 1; i < N; i++) { path([top[i], top[i + 1]], false); g.strokeStyle = 'rgba(40,24,20,.78)'; g.lineWidth = mix(1.2, 3.4, (i / N) ** 1.3) * K; g.stroke(); }
    for (let i = 0; i < 34; i++) {
      const k = 0.3 + 0.7 * r(), q = bot[Math.round(k * N)], L = 0.0011 + r() * 0.0012, a = px(q[0], q[1]), b = px(q[0] + s * (k - 0.35) * 0.0022, q[1] - L);
      g.strokeStyle = 'rgba(56,34,28,.34)'; g.lineWidth = 0.7 * K; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
    }
    path([...top, ...bot.reverse()]);
    g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.fill(); g.restore();
  }
  // roots shaded into the scalp so the hairline never shows a hard edge
  // (one layer, blurred once: a filter per stroke costs seconds)
  const roots = document.createElement('canvas'); roots.width = roots.height = S;
  const h = roots.getContext('2d', { willReadFrequently: true })!; h.lineCap = 'round';
  for (const s of [-1, 1]) for (let i = 0; i < 460; i++) {
    const t = r() * 0.66, p = hairline(s, t), o = add(p, [0, 0, 0], 1), q = shell(s, 0.05 + r() * 0.06, min(1, t + 0.05), 0), [u0, v0] = faceUV(add(o, sub(o, q), 0.34 * r() ** 1.5)), [u1, v1] = faceUV(q);
    h.strokeStyle = `rgba(${104 + r() * 24},${74 + r() * 16},${46 + r() * 10},.42)`; h.lineWidth = (0.9 + r() * 1.8) * K; h.beginPath(); h.moveTo(u0 * S, (1 - v0) * S); h.lineTo(u1 * S, (1 - v1) * S); h.stroke();
  }
  g.save(); g.filter = `blur(${1.4 * K}px)`; g.drawImage(roots, 0, 0); g.restore();
}

// ───────────── hair ─────────────
const C2: V3 = [0, 0.004, -0.012];
/** where the ponytail starts, head-local, and the way it leaves the head */
export const GATHER: V3 = [0, 0.034, -0.121], AWAY: V3 = [0, -0.45, -0.893];
const PART: V3[] = [[0.013, 0.0675, 0.066], [0.0155, 0.097, 0.034], [0.0125, 0.112, -0.015], [0.004, 0.098, -0.066]];
const RIM: Record<string, V3[]> = {
  1: [PART[0], [0.0305, 0.0625, 0.064], [0.0465, 0.0495, 0.057], [0.0565, 0.032, 0.0475], [0.0635, 0.0185, 0.034], [0.07, 0.0128, 0.004], [0.072, -0.004, -0.03], [0.057, 0.008, -0.076], GATHER],
  [-1]: [PART[0], [-0.008, 0.0675, 0.0665], [-0.034, 0.0595, 0.0625], [-0.053, 0.0405, 0.0515], [-0.063, 0.02, 0.035], [-0.07, 0.0128, 0.004], [-0.072, -0.004, -0.03], [-0.057, 0.008, -0.076], GATHER],
};
const BACK: V3[] = [PART[3], [0.001, 0.08, -0.088], [0, 0.056, -0.104], GATHER];
export function catmull(P: readonly V3[], t: number): V3 {
  const n = P.length - 1, f = clamp(t) * n, k = min(Math.floor(f), n - 1), q = f - k, a = P[max(k - 1, 0)], b = P[k], c = P[k + 1], d = P[min(k + 2, n)];
  const cr = (j: 0 | 1 | 2): number => 0.5 * (2 * b[j] + (c[j] - a[j]) * q + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * q * q + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * q * q * q);
  return [cr(0), cr(1), cr(2)];
}
const onSkull = (p: V3, lift: number): V3 => { const d = norm(sub(p, C2)); return add(C2, d, march(massF, C2, d, 0.3) + lift); };
const hairline = (s: number, t: number): V3 => onSkull(catmull(RIM[s], t), 0);
const CL = (() => { const r = mulberry32(5); return Array.from({ length: 96 }, () => r()); })();
/** soft clumps of uneven width: 0 in the grooves, 1 on the ridge */
function clump(a: number, t: number, s: number): number {
  const one = (n: number, o: number): number => { const v = a * n + o + 0.7 * sin(t * 2.6 + o) * (0.4 + a) + 0.35 * sin(a * 17 + o), i = Math.floor(v), f = v - i, w = CL[(((i * 7 + o * 13) | 0) % 96 + 96) % 96]; return (1 - abs(2 * f - 1) ** 2) * (0.4 + 0.6 * w); };
  return one(6, s > 0 ? 3 : 11) * 0.45 + one(17, s > 0 ? 5 : 17) * 0.55 * (1 - 0.4 * a);
}
/** parted sheet: a = 0 hairline … 1 middle of the back, t = 0 parting … 1 plait */
function shell(s: number, a: number, t: number, lift: number): V3 {
  const tail = t; if (t > 0.74) t = 0.74 + (t - 0.74) * 0.4;
  const h = catmull(RIM[s], t), b = catmull(BACK, t), p = catmull(PART, a), k = (1 - t) ** 2, h0 = PART[0], b0 = PART[3], q: number[] = [];
  for (let j = 0; j < 3; j++) q.push(mix(h[j], b[j], a) + k * (p[j] - mix(h0[j], b0[j], a)));
  const o = onSkull(q as unknown as V3, lift), g = smooth(0.74, 1, tail);
  if (!g) return o;
  // the tail leaves the skull and closes around the root of the plait
  const x = mix(h[0], b[0], a) * 0.2 + s * (1 - a) * 0.02, y = 0.022 * (2 * a - 1), l = hypot(x, y) || 1;
  // (ring across the plait's own direction)
  const w = mix(0.0165, 0.008, smooth(0.88, 1, tail)), c = (y / l) * w, d = 0.016 * smooth(0.8, 1, tail); return [mix(o[0], GATHER[0] + (x / l) * w, g), mix(o[1], GATHER[1] - c * AWAY[2] + d * AWAY[1], g), mix(o[2], GATHER[2] + c * AWAY[1] + d * AWAY[2], g ** 1.4)];
}
const shellLift = (s: number, a: number, t: number): number => {
  const edge = smooth(0, 0.26, a) ** 0.8, root = 0.34 + 0.66 * smooth(0, 0.16, t), puff = 0.0045 * smooth(0.02, 0.3, t) * smooth(0.85, 0.4, t) * smooth(0, 0.3, a);
  return mix(-0.0012, 0.0005, max(smooth(0, 0.05, a), smooth(0.07, 0, t))) + (0.0058 + puff + 0.0021 * clump(a, t, s)) * edge * root;
};

/** skin behind this depth is covered by hair */
const scalpZ = spline([[-0.032, -0.14], [-0.018, -0.05], [0, -0.02], [0.02, 0.008], [0.05, 0.03], [0.07, 0.044], [0.112, 0.056]]);

export interface HeadGeos { face: Geo; eyes: Geo; hair: Geo; cards: Geo }
/** head-local point; the skin of the neck follows the same rule near the jaw */
export const wHead: WeightFn = (p) => { const nk = smooth(-0.075, -0.135, p[1] + max(0, p[2]) * 0.4), ch = smooth(-0.13, -0.19, p[1]) * 0.55; return [[J.head, 1 - nk], [J.neck, nk * (1 - ch)], [J.chest, nk * ch]]; };
export function buildHead({ face, eyes, hair, cards }: HeadGeos, ao: (p: V3, n: V3) => number, bodyF: Field): void {
  const toBind = (p: V3): V3 => add(HEAD, p), deg = PI / 180, rows: Row[] = [], az: number[] = [0];
  const row = (y: number, e: number): void => { rows.push({ o: [0, y, 0], u: Z, v: X, n: Y, tilt: e * deg }); };
  // each row aims at a height on the face (at z = .08) from its own angle, so undersides of nose and lips are met squarely
  for (let i = 0; i < 4; i++) row(0.012, mix(80, 38, i / 4));
  const AIM = [[0.066, 34, 4], [0.034, 15, 6], [0.0165, 5, 22], [-0.0105, -7, 9], [-0.028, -20, 13], [-0.0455, -34, 5], [-0.0525, -12, 15], [-0.0695, -6, 6], [-0.082, -12, 6], [-0.096, -32, 1]];
  AIM.slice(1).forEach(([y1, e1], i) => { const [y0, e0, n] = AIM[i]; for (let k = 0; k < n; k++) { const y = mix(y0, y1, k / n), e = mix(e0, e1, k / n); row(y - 0.08 * Math.tan(e * deg), e); } });
  for (let i = 0; i < 6; i++) row(-0.046, mix(-32, -62, i / 6));
  for (let i = 0; i <= 24; i++) rows.push({ o: [0, mix(-0.046, -0.14, i / 24), mix(0, -0.018, i / 24)], u: Z, v: X, n: Y, tilt: mix(-62, 0, i / 24) * deg });
  // dense where the eyes, nose and lips are, sparse under the hair
  for (const [to, n] of [[0.21, 15], [0.8, 34], [1.4, 12], [PI, 15]] as const) { const a = az[az.length - 1]; for (let i = 1; i <= n; i++) az.push(mix(a, to, i / n)); }
  const cols = [...az.slice(1).map((v) => -v).reverse(), ...az], seg = cols.length - 1;
  const i0 = face.idx.length, v0 = face.pos.length / 3;
  // the neck grows into the shoulders exactly like the skin below it, then dives under
  const joined: Field = (x, y, z) => (y > -0.045 ? headF(x, y, z) : min(headF(x, y, z), bodyF(x, y + HEAD[1], z + HEAD[2]) + 0.009 * smooth(-0.07, -0.045, y) + 0.0018 * smooth(-0.094, -0.106, y) + 0.004 * smooth(-0.102, -0.12, y)));
  tube(face, { rows, seg, field: joined, w: wHead, color: [1, 1, 1], warp: (t) => cols[Math.round(t * seg)] / (2 * PI) + 0.5, arc: [-PI, PI], uv: (p, _a, r) => [0.5 + 0.5 * gw(atan2(p[0], p[2]) / PI), 1 - r / (rows.length - 1)], xf: toBind, eps: 0.0006, ao: (p, n) => mix(1, ao(p, n), mix(0.7, 1, smooth(-0.05, -0.115, p[1] - HEAD[1]))) });
  // atan2 flips sign on the seam at the back: pin it
  for (let r = 0; r < rows.length; r++) { const f = v0 + r * (seg + 1); face.uv[f * 2] = 0; face.uv[(f + seg) * 2] = 1; }
  grid.az = cols; grid.rows = rows.length; grid.y = Float32Array.from({ length: rows.length * cols.length }, (_, i) => face.pos[(v0 + i) * 3 + 1] - HEAD[1]);
  // nothing of the scalp shows through the hair
  face.clip(i0, (p) => min(p[2] - HEAD[2] - scalpZ(p[1] - HEAD[1]), 0.08 - abs(p[0]), p[1] - 1.458));

  for (const sd of [-1, 1]) {
    ear(face, sd);
    const E: V3 = [sd * EYE[0], EYE[1], EYE[2]], luv = faceUV([0.012, 0.045, 0.08]);
    // blinking lid: a shell parked under the upper lid
    const lf = face.pos.length / 3, eye = one(sd < 0 ? J.eyeL : J.eyeR), lid = one(sd < 0 ? J.lidL : J.lidR);
    for (let r = 0; r <= 6; r++) for (let c = 0; c <= 10; c++) {
      const el = mix(2, 0.43, r / 6), a = mix(-1.25, 1.25, c / 10), nn = norm([sin(a) * cos(el) + sin(a) * 0.6 * sin(el), sin(el), cos(a) * cos(el)]), k = r === 6 ? 0.14 : 0.86;
      face.vert(add(add(HEAD, E), nn, EYE_R + 0.0011), nn, luv[0], luv[1], [k, k * 0.9, k * 0.86], lid);
    }
    face.grid(lf, 7, 11);
    // globe with a cornea; it goes past the equator so that a sideways glance never uncovers its rim
    const ef = eyes.pos.length / 3;
    for (let r = 0; r <= 14; r++) for (let c = 0; c <= 22; c++) {
      const e = (r / 14) * 1.95, a = (c / 22) * PI * 2, n: V3 = [sin(e) * cos(a), sin(e) * sin(a), cos(e)], sh = mix(0.62, 1, smooth(0.0085, 0.001, n[1] * EYE_R)) * mix(0.72, 1, smooth(0.0155, 0.008, abs(n[0]) * EYE_R)), q = min(1, sin(min(e, PI / 2)) * 0.5);
      eyes.vert(add(add(HEAD, E), n, EYE_R - 0.0004 + 0.0006 * smooth(0.52, 0.1, e)), n, 0.5 + cos(a) * q, 0.5 + sin(a) * q, [sh, sh * 0.985, sh * 0.97], eye);
    }
    eyes.grid(ef, 15, 23);
    // the lids have thickness: a dark upper rim that shades the eye, a wet pink lower one
    for (const up of [1, -1] as const) {
      const f = eyes.pos.length / 3, O = lidCurve(up, 18, 0.0003), I = lidCurve(up, 18, up > 0 ? -0.0011 : -0.0008);
      for (let k = 0; k <= 2; k++) for (let i = 0; i <= 18; i++) {
        const x = mix(O[i][0], I[i][0], k / 2), y = mix(O[i][1], I[i][1], k / 2), dx = x - EYE[0], dy = y - EYE[1], top = frontZ(x, y), zi = max(top - 0.0034, EYE[2] + sqrt(max(1e-6, (EYE_R + 0.00015) ** 2 - dx * dx - dy * dy))), z = k === 2 ? zi : mix(top - 0.0001, zi, k * 0.3), d = up > 0 ? [0.42, 0.3, 0.26][k] : [0.98, 1.0, 0.8][k];
        eyes.vert(add(HEAD, [sd * x, y, z]), norm([0, -up * 0.75, 0.65]), 0.985, 0.5, [d, d * (up > 0 ? 0.8 : 0.86), d * (up > 0 ? 0.75 : 0.84)], one(J.head));
      }
      eyes.grid(f, 3, 19);
    }
    // tear duct and the tissue behind the lids: grazing views never see through the corners
    const bf = eyes.pos.length / 3;
    for (const q of [0.45, 0.72, 1]) for (let c = 0; c <= 16; c++) {
      const a = (c / 16) * PI * 2, dx = cos(a) * 0.0185 * q, dy = sin(a) * 0.012 * q, sink = sqrt(max(0, (EYE_R - 0.0008) ** 2 - dx * dx - dy * dy)), z = q === 1 ? frontZ(EYE[0] + dx, EYE[1] + dy) - EYE[2] - 0.0035 : q > 0.6 ? max(sink, frontZ(EYE[0] + dx, EYE[1] + dy) - EYE[2] - 0.0045) : sink;
      eyes.vert(add(HEAD, [sd * (EYE[0] + dx), EYE[1] + dy, EYE[2] + z]), norm([-sd * dx * 0.4, -dy * 0.4, 0.02]), 0.93, 0.5, [0.98, 0.86, 0.83], one(J.head));
    }
    eyes.grid(bf, 3, 17);
    const tf = eyes.pos.length / 3, tx = EYE_X0 + 0.0014, ty = lidY(1, 0.03) - 0.0006;
    for (let k = 0; k <= 3; k++) for (let c = 0; c <= 8; c++) { const e = (k / 3) * 1.5, a = (c / 8) * PI * 2, n: V3 = [sin(e) * cos(a), sin(e) * sin(a), cos(e)]; eyes.vert(add(HEAD, [sd * (tx + n[0] * 0.0019), ty + n[1] * 0.0012, frontZ(tx, ty) - 0.0021 + n[2] * 0.0012]), [n[0] * sd, n[1], n[2]], 0.985, 0.5, [0.98, 0.66, 0.6], one(J.head)); }
    eyes.grid(tf, 4, 9);
    lashes(cards, sd, lid);
  }
  buildHair(hair, cards);
}

/** pinna as relief over an ellipse: helix, forked antihelix, bowl, tragus and lobe */
function ear(face: Geo, sd: number): void {
  const first = face.pos.length / 3, A = 30, Rn = [0, 0.16, 0.3, 0.42, 0.52, 0.61, 0.69, 0.76, 0.83, 0.89, 0.945, 0.985, 1, 0.98, 0.84], K = Rn.length, uv = faceUV([sd * 0.066, -0.024, 0.035]), W = A + 1, P: V3[] = [], S: number[] = [];
  const g2 = (v: number, s: number): number => exp(-((v / s) ** 2));
  Rn.forEach((rr, i) => {
    for (let k = 0; k <= A; k++) {
      // a = 0 back, PI/2 top, PI front
      const a = (k / A) * PI * 2, c = -cos(a), s = sin(a), low = smooth(-0.35, -0.85, s), front = smooth(0.25, 0.85, c) * smooth(0.75, 0.2, s);
      const ly = s * rr * 0.0268 * (s < 0 ? 1.08 : 1), lz = c * rr * 0.0165 * (1 - 0.26 * smooth(-0.1, 0.9, -s)) - ly * 0.22;
      const helix = (1 - low) * (1 - front), bowl = g2(hypot((c * rr - 0.18) / 0.44, (s * rr + 0.12) / 0.5), 1), y = s * rr, z = c * rr;
      const anti = g2(hypot(z - 0.12, (y + 0.08) * 0.86) - 0.56, 0.12) * smooth(0.25, -0.15, z) * smooth(-0.75, -0.45, y) + 0.6 * g2(y - 0.42 - 0.35 * z, 0.09) * smooth(-0.5, -0.2, z) * smooth(0.5, 0.2, z);
      let h = 0.0062 + 0.0046 * helix * g2(rr - 0.95, 0.075) - 0.0014 * helix * g2(rr - 0.78, 0.08) + 0.0034 * anti - 0.0066 * bowl + 0.0036 * g2(hypot(z - 0.72, (y + 0.12) * 0.8), 0.17) + 0.0024 * g2(hypot(z + 0.02, y + 0.52), 0.14) + 0.001 * low * (1 - rr * rr);
      h *= mix(1, 0.5 * (1 - rr ** 6), smooth(0.2, 0.7, c)); if (i === K - 2) h -= 0.003; if (i === K - 1) h = -0.006;
      const py = -0.0192 + ly, pz = -0.006 + lz, fr = smooth(-0.1, 0.55, c), hx = march(massF, [0, py, pz], X, 0.1); P.push([sd * (mix(0.0665 - lz * 0.3, hx - 0.001, fr) + h), py, pz]);
      S.push(clamp(0.5 + (h - 0.0005) / 0.0085 * 0.5 + 0.1 * low, 0.4, 1) * (i >= K - 2 ? 0.85 : 1));
    }
  });
  P.forEach((p, q) => {
    const i = Math.floor(q / W), k = q % W, u = P[i * W + ((k + 1) % A)], d = P[i * W + ((k + A - 1) % A)], o = P[min(i + 1, K - 1) * W + k], n0 = P[max(i - 1, 0) * W + k];
    let n = i ? norm(cross(sub(u, d), sub(o, n0))) : ([sd, 0, 0] as V3);
    if (i && i < K - 2 ? n[0] * sd < 0 : (n[1] * (p[1] + 0.0192) + n[2] * (p[2] + 0.006)) < 0 && i > 0) n = [-n[0], -n[1], -n[2]];
    const s = S[q]; face.vert(add(HEAD, p), n, uv[0], uv[1], [s, s * mix(0.86, 0.97, s), s * mix(0.8, 0.95, s)], one(J.head));
  });
  face.grid(first, K, W);
}

/** two fans of upper lashes standing off the lid edge, closing with it; the lash strip sits at u .82-1 of the card map */
function lashes(g: Geo, sd: number, lid: Weights): void {
  const L = lidCurve(1, 16, 0.0002);
  for (const k of [0, 1]) {
    const f = g.pos.length / 3;
    for (let q = 0; q <= 3; q++) L.forEach(([x, y], i) => {
      const t = i / 16, len = 0.0066 * (0.42 + 0.68 * t) * sin(PI * min(1, t * 0.9 + 0.05)) ** 0.7, h = q / 3;
      g.vert(add(HEAD, [sd * (x + h * len * (t - 0.34) * 0.9), y + len * (0.42 + k * 0.2) * h ** 1.9 - 0.0002, frontZ(x, y) + len * (0.82 - k * 0.22) * h ** 0.85]), norm([0, 0.5, 0.9]), 0.83 + 0.16 * h, t * 0.97 + k * 0.03, [0.16, 0.12, 0.11], lid);
    });
    g.grid(f, 4, 17);
  }
}

/** tapered ribbon with a slightly domed section; pts are head-local, `col` picks a strand card (0-3) */
function ribbon(g: Geo, P: V3[], w: (h: number) => number, col: number, tint: number, K = 12, dome = 0.3, round = 0.6, v0 = 0, v1 = 1, up?: V3): void {
  const f = g.pos.length / 3;
  for (let i = 0; i <= K; i++) {
    const h = i / K, p = catmull(P, h), q = catmull(P, min(1, h + 0.02)), r = catmull(P, max(0, h - 0.02)), T = norm(sub(q, r)), o = up ?? norm(sub(p, [0, clamp(p[1], -0.06, 0.03), -0.012])), s = norm(cross(T, o)), n = norm(cross(s, T)), ww = w(h);
    const N = n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0 ? ([-n[0], -n[1], -n[2]] as V3) : n;
    for (const x of [-1, 0, 1]) g.vert(add(HEAD, add(add(p, s, x * ww), N, x ? 0 : dome * ww)), norm(add(N, s, x * round)), (col + 0.5 + x * 0.48) * 0.2, mix(v0, v1, h), [tint, tint, tint], one(J.head));
  }
  g.grid(f, K + 1, 3);
}

function buildHair(g: Geo, cards: Geo): void {
  // scalp cap: dark under-layer on meridians from the hairline to the plait, visible at the nape and through gaps
  const C: V3 = [0, -0.012, 0], pole = norm(sub(GATHER, C)), up = norm(sub(Y, [pole[0] * pole[1], pole[1] * pole[1], pole[2] * pole[1]] as V3)), r = mulberry32(9);
  // (angles measured from the old, low gather and turned to the present one)
  const LOW: V3 = norm(sub([0, -0.03, -0.108], C)), LOW_UP = norm(sub(Y, [LOW[0] * LOW[1], LOW[1] * LOW[1], LOW[2] * LOW[1]] as V3));
  const HL = ([[0, 137], [14, 136], [30, 132], [46, 124], [58, 114], [68, 104], [72, 101], [82, 95], [92, 88], [106, 79], [122, 67], [150, 54], [180, 48]] as [number, number][]).map(([a, b]): [number, number] => {
    const p = a * PI / 180, t = b * PI / 180, d = [0, 1, 2].map((k) => LOW[k] * cos(t) + (LOW_UP[k] * cos(p) + (k ? 0 : sin(p))) * sin(t)), y = d[0] * up[0] + d[1] * up[1] + d[2] * up[2], c = d[0] * pole[0] + d[1] * pole[1] + d[2] * pole[2];
    return [atan2(abs(d[0]), y) * 180 / PI, atan2(hypot(d[0], y), c) * 180 / PI];
  }).sort((a, b) => a[0] - b[0]);
  const lim = (ph: number): number => { const a = (abs(ph) * 180) / PI; for (let i = 1; i < HL.length; i++) if (a <= HL[i][0]) return (mix(HL[i - 1][1], HL[i][1], smooth(HL[i - 1][0], HL[i][0], a)) * PI) / 180; return (47 * PI) / 180; };
  const sheet = (rowsN: number, colsN: number, at: (i: number, c: number) => V3, uv: (i: number, c: number) => [number, number], tint: (i: number, c: number, p: V3) => number, wrap: boolean): void => {
    const P: V3[] = [], W = colsN + 1, first = g.pos.length / 3;
    for (let i = 0; i <= rowsN; i++) for (let c = 0; c <= colsN; c++) P.push(at(i, c));
    for (let i = 0; i <= rowsN; i++) for (let c = 0; c <= colsN; c++) {
      const cx = (k: number): number => (wrap ? (k + colsN) % colsN : clamp(k, 0, colsN)), p = P[i * W + c];
      let n = norm(cross(sub(P[i * W + cx(c + 1)], P[i * W + cx(c - 1)]), sub(P[min(i + 1, rowsN) * W + c], P[max(i - 1, 0) * W + c])));
      const o = sub(p, C); if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) n = [-n[0], -n[1], -n[2]];
      if (hypot(...n) < 0.5) n = norm(o);
      const [u, v] = uv(i, c), k = tint(i, c, p); g.vert(add(HEAD, p), n, u, v, [k, k, k], one(J.head));
    }
    g.grid(first, rowsN + 1, W);
  };
  const R = 16, N = 56;
  sheet(R, N, (i, c) => {
    const ph = (c / N) * 2 * PI - PI, tm = lim(ph), th = i === 0 ? 0 : tm * (1 - (1 - i / R) ** 1.25), s = sin(th), k = cos(th), e = 1 - th / tm;
    const d = norm([pole[0] * k + (up[0] * cos(ph) + sin(ph)) * s, pole[1] * k + up[1] * cos(ph) * s, pole[2] * k + up[2] * cos(ph) * s]);
    return add(C, d, march(massF, C, d, 0.3) - 0.0014 + 0.0024 * smooth(0, 0.25, e) ** 0.5 * smooth(1, 1.35, abs(ph)) + 0.008 * exp(-((th / 0.2) ** 2)));
  }, (i, c) => [(c / N) * 4, i / R], (i) => 0.5 + 0.5 * smooth(0.3, 0.8, i / R), true);

  const A = 96, T = 34, warpA = (i: number): number => (i / A) ** 1.12;
  for (const s of [-1, 1]) {
    sheet(A, T, (i, c) => { const a = warpA(i), t = c / T; return shell(s, a, t, shellLift(s, a, t)); }, (i, c) => [warpA(i) * 1.6 + (s > 0 ? 0.3 : 0), c / T],
      (i, c) => { const a = warpA(i), t = c / T, k = clump(a, t, s); return (0.7 + 0.42 * k) * mix(0.5, 1, smooth(0, 0.05, t)) * mix(0.85, 1, smooth(0, 0.1, a)); }, false);
    const on = (a: number, t: number, l: number): V3 => shell(s, clamp(a), clamp(t), shellLift(s, clamp(a), clamp(t)) + l);
    // strand cards break the sheet up
    for (let i = 0; i < 90; i++) {
      const a = 0.015 + 0.95 * ((i + r() * 0.8) / 90) ** 1.1, t0 = r() * 0.34, t1 = 0.6 + r() * 0.38, dr = (r() - 0.5) * 0.05, l = 0.0005 + r() * 0.0011, W = 0.004 + r() * 0.005;
      ribbon(cards, Array.from({ length: 7 }, (_, k) => { const h = k / 6; return on(a + dr * h, mix(t0, t1, h), l * sin(PI * clamp(h * 0.9 + 0.08))); }), () => W, r() < 0.6 ? 3 : Math.floor(r() * 2), 0.9 + r() * 0.22, 11, 0.05, 0.15);
    }
    // baby hairs: short, sparse, leaning out of the hairline
    for (let i = 0; i < 46; i++) {
      const t = 0.012 + (0.6 * (i + r())) / 46, h0 = hairline(s, t), q = on(0.05, t + 0.07, 0.0008), o = add(h0, sub(h0, q), 0.12 + r() * 0.34), w = 0.0034 + r() * 0.002;
      ribbon(cards, [onto(massF, o, 0.0003, 3), onto(massF, h0, 0.0011, 3), q, on(0.08, t + 0.18, 0.0008)], () => w, 2, 0.85 + r() * 0.25, 6, 0.05, 0.15, 1, 0);
    }
    // nape: swept up into the plait
    for (let i = 0; i < 44; i++) {
      const ph = PI * mix(0.56, 0.99, (i + r()) / 44), tm = lim(ph), w = 0.003 + r() * 0.003, l = 0.0012 + r() * 0.0014, P = [0.97 + r() ** 1.5 * 0.22 * smooth(1.8, 2.3, ph), 0.92, 0.7, 0.42, 0.14].map((k, q): V3 => { const th = tm * k, d = norm([pole[0] * cos(th) + (up[0] * cos(ph) - s * sin(ph)) * sin(th), pole[1] * cos(th) + up[1] * cos(ph) * sin(th), pole[2] * cos(th) + up[2] * cos(ph) * sin(th)]), m = q < 1 ? headF : massF; return add(C, d, march(m, C, d, 0.3) + (q === 4 ? 0.018 : q ? l + 0.001 * q : 0.0003)); });
      ribbon(cards, P, (h) => w * min(1, 0.35 + h * 2), r() < 0.6 ? 2 : 3, 1 + r() * 0.25, 9, 0.05, 0.15, 0, 1);
    }
    // fine hairs lie along the hairline and blur it
    for (let i = 0; i < 48; i++) {
      const t = 0.005 + (0.6 * (i + r())) / 48, w = 0.0024 + r() * 0.002, dt = 0.1 + r() * 0.1, out = (0.0005 + r() * 0.0032) * smooth(0, 0.06, t), at = (tt: number, d: number, l: number): V3 => { const p = hairline(s, clamp(tt)), q = shell(s, 0.05, clamp(tt), 0), n = norm(sub(p, q)); return onto(massF, add(p, n, d), l, 3); };
      ribbon(cards, [at(t, out - 0.003, 0.0008), at(t + dt * 0.5, out, 0.0012), at(t + dt, out - 0.001, 0.0014), on(0.03, t + dt * 1.7, 0.001), on(0.06, t + dt * 2.5, 0.0004)], () => w, 3, 0.85 + r() * 0.25, 8, 0.05, 0.15, 0, 1);
    }
  }
  // a few flyaways break the outline
  for (let i = 0; i < 16; i++) {
    const s = i & 1 ? 1 : -1, a = 0.1 + r() * 0.8, t = 0.05 + r() * 0.3, L = 0.3 + r() * 0.25, l = 0.004 + r() * 0.007, w = 0.0016 + r() * 0.001;
    ribbon(cards, [0, 0.25, 0.5, 0.75, 1].map((k) => shell(s, clamp(a + 0.05 * k * s), t + L * k, shellLift(s, a, t + L * k) + l * sin(PI * k * 0.8))), () => w, 2, 1, 10, 0, 0.15);
  }
  // loose locks: they leave the parting inside the sheet, follow the temple and hang along the cheek
  const bundle = (G: V3[], n: number, spread: number, w0: number): void => {
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28, q = sqrt((i + 0.4) / n) * spread, dx = cos(a) * q, dz = sin(a) * q, cut = 0.62 + 0.38 * r() ** 0.7, tw = 1.2 * sin(i * 1.7), wv = 0.002 + 0.003 * r();
      const P = Array.from({ length: 11 }, (_, k): V3 => {
        const h = k / 10, c = catmull(G, h * cut), e = 0.2 + 1.0 * h, p: V3 = [c[0] + dx * e + wv * sin(h * 6.2 * cut + tw) * h, c[1] + dz * 0.2, c[2] + dz * e + wv * cos(h * 5.4 * cut + tw) * h];
        const d = massF(p[0], p[1], p[2]), lift = 0.0032 + 0.0015 * (i % 3); return d < lift && p[1] > -0.07 ? onto(massF, p, lift, 3) : p;
      });
      ribbon(cards, P, (h) => w0 * (i % 3 ? 0.8 : 1.2) * (0.55 + 0.45 * sin(PI * min(1, h * 0.8 + 0.2))) * (1 - 0.8 * h ** 2.2), i % 3 ? 3 : i % 2, 0.88 + r() * 0.24, 20, 0.25, 0.35);
    }
  };
  const lay = (x: number, y: number, z: number, l: number): V3 => onto(massF, [x, y, z], l, 4);
  bundle([shell(1, 0.12, 0.02, 0.003), shell(1, 0.06, 0.12, 0.004), lay(0.049, 0.05, 0.057, 0.005), lay(0.061, 0.026, 0.046, 0.0065), lay(0.0675, -0.003, 0.04, 0.0085), lay(0.0675, -0.032, 0.039, 0.011), [0.0705, -0.063, 0.046], [0.0635, -0.09, 0.055], [0.0555, -0.108, 0.059]], 13, 0.0052, 0.0031);
  bundle([shell(-1, 0.14, 0.02, 0.003), shell(-1, 0.05, 0.1, 0.005), lay(-0.034, 0.059, 0.065, 0.0075), lay(-0.0545, 0.036, 0.055, 0.0095), lay(-0.066, 0.006, 0.045, 0.0105), lay(-0.0685, -0.025, 0.042, 0.0115), [-0.073, -0.057, 0.047], [-0.0675, -0.088, 0.055], [-0.0605, -0.114, 0.059]], 16, 0.006, 0.0033);
  for (const s of [-1, 1]) bundle([shell(s, 0.02, 0.45, 0.001), lay(s * 0.068, 0.004, 0.028, 0.002), lay(s * 0.069, -0.02, 0.027, 0.003), [s * 0.069, -0.044, 0.028], [s * 0.066, -0.066, 0.032]], 4, 0.002, 0.0016);
}
