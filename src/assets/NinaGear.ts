// Nina's clothes and equipment: checked shirt, trousers, flare pistol, pack with map tube, torch.
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Col, Field, V3, Weights } from './NinaSculpt';
import { type Row, Geo, PI, abs, add, atan2, blend, block, box, clamp, cos, duck, ell, grad, hide, hypot, lathe, lerp3, march, mat4, max, min, mix, norm, onto, plain, sin, smin, smooth, sqrt, strap, sub, trimStrap, tube } from './NinaSculpt';
import { J } from './NinaAnimator';
import { type Ao, BX, X, Z, armF, armInv, armN, armP, bodyF, bootF, legF, one, pelvisF, rowsY, shoulderFan, wArm, wLeg, wUpper } from './NinaBody';

export const SHIRT_D: Col = [0.093, 0.012, 0.009], TROUSERS_D: Col = [0.037, 0.033, 0.03];
export const BELT: Col = [0.05, 0.03, 0.02], BOOT: Col = [0.16, 0.082, 0.042], BOOT_D: Col = [0.06, 0.034, 0.022], SOLE: Col = [0.03, 0.026, 0.024], LACE: Col = [0.2, 0.135, 0.08];
export const WHITE: Col = [1, 1, 1], STEEL: Col = [0.62, 0.63, 0.65], DARK: Col = [0.03, 0.03, 0.033], BRASS: Col = [0.78, 0.53, 0.22];
const HOLSTER: Col = [0.036, 0.025, 0.019], PACK: Col = [0.17, 0.105, 0.052], PACK_D: Col = [0.115, 0.07, 0.036], TRIMC: Col = [0.15, 0.075, 0.035];
const scale = (c: Col, k: number): Col => [c[0] * k, c[1] * k, c[2] * k];

// ───────────── checked shirt ─────────────
const bridge = ell([0, 1.245, 0.056], [0.05, 0.06, 0.042]), drape = ell([0, 1.1, 0.0], [0.116, 0.2, 0.08]);
/** flannel hangs from the bust and the shoulder blades, worn over the trousers */
export const topF: Field = (x, y, z) => {
  let f = smin(smin(bodyF(x, y, z), bridge(x, y, z), 0.035), drape(x, y, z), 0.03);
  if (y < 1.07) f = smin(f, trousersF(x, y, z) + 0.05 * smooth(1.02, 1.07, y), 0.03);
  const low = smooth(1.2, 1.05, y), a = atan2(x, z);
  return f - 0.0046 - 0.0075 * low * (1 - 0.6 * smooth(1.03, 0.97, y)) - 0.0015 * smooth(0.96, 0.93, y)
    - low * (0.0017 * sin(a * 7 + y * 9 + 1) + 0.0013 * sin(a * 4 - y * 31)) - 0.0012 * sin(y * 62 + 9 * x + 1.5 * sin(a * 3)) * smooth(1.13, 1.06, y) * smooth(0.94, 1.0, y);
};
const neckKeep = (p: V3): number => { const ry = mix(0.026, 0.05, smooth(-0.05, 0.03, p[2])); return (sqrt((p[0] / 0.066) ** 2 + (min(0, p[1] - 1.457) / ry) ** 2) - 1) * 0.05; };
const armX = (y: number): number => mix(0.118, 0.15, smooth(1.37, 1.285, y));
const TOP_LOW = 0.928, TOP_FAN = 1.335, SLEEVE = -0.196;
/** the hem moves with the hips and the thighs, the rest with the spine */
const wTee = (p: V3): Weights => { const k = smooth(1.01, 0.95, p[1]); return k <= 0 ? wUpper(p) : [...wUpper(p).map((e): [number, number] => [e[0], e[1] * (1 - k)]), ...wLeg(p).map((e): [number, number] => [e[0], e[1] * k])]; };
export function buildTop(g: Geo, ao: Ao): void {
  const i0 = g.idx.length, uv = (s: number) => (_p: V3, a: number): [number, number] => [a / (2 * PI) + 0.5, 0.507 + 0.486 * s];
  const body: Row[] = [[TOP_LOW + 0.02, 0.965], [TOP_LOW + 0.001, 0.985], ...Array.from({ length: 60 }, (_, i): [number, number] => [mix(TOP_LOW, TOP_FAN, i / 59), 1])].map(([y, r]) => ({ o: [0, y, -0.012], u: Z, v: X, r }));
  tube(g, { rows: body, seg: 112, arc: [-PI, PI], field: topF, w: wTee, color: WHITE, ao, uv: (p, a, r) => uv(0.012 + (max(0, r - 2) / 59) * 0.668)(p, a) });
  tube(g, { rows: shoulderFan(TOP_FAN, 34, 72), seg: 112, arc: [-PI, PI], field: topF, w: wUpper, color: WHITE, ao, uv: (p, a, r) => uv(0.68 + (r / 33) * 0.32)(p, a) });
  g.clip(i0, (p) => { // the sleeve takes over at the armhole, and below it wherever the surface belongs to the arm
    const q = armInv(p[0], p[1], p[2]); return min(neckKeep(p), p[1] < 1.06 ? 1 : armX(p[1]) - abs(p[0]), q[1] < -0.075 && p[1] > 1.06 ? -0.036 - q[0] : 1);
  });
  const O: V3 = [0, TOP_FAN, -0.012], neck = Array.from({ length: 40 }, (_, i): V3 => {
    const a = (i / 40) * 2 * PI; let lo = 0.05, hi = 1.4, p: V3 = O;
    for (let k = 0; k < 11; k++) { const e = (lo + hi) / 2, d: V3 = [sin(a) * cos(e), sin(e), cos(a) * cos(e)]; p = add(O, d, march(topF, O, d, 0.3)); if (neckKeep(p) > 0) lo = e; else hi = e; }
    return p;
  });
  strap(g, topF, neck, { width: 0.012, thick: 0.0022, w: wUpper, color: SHIRT_D, steps: 2, closed: true, uv: plain, ao });
  const check = (u0: number, s0: number, half: number) => (x: number, run: number): [number, number] => [u0 + (x * half) / 0.74, 0.507 + 0.486 * (s0 + run * 1.64)];
  // button placket
  const front = Array.from({ length: 12 }, (_, i): V3 => [0, mix(TOP_LOW + 0.003, 1.4, i / 11), 0.12]);
  strap(g, topF, front, { width: 0.03, thick: 0.0015, w: wTee, color: [0.86, 0.86, 0.86], steps: 3, uv: check(0.5, 0.012, 0.015), ao });
  for (let i = 0; i < 6; i++) {
    const p = onto(topF, [0, 0.965 + i * 0.08, 0.12], 0.0014), n = grad(topF, p);
    lathe(g, mat4(p, PI / 2 - Math.asin(clamp(n[1], -1, 1))), [[0.0056, 0], [0.0054, 0.0017], [0.0036, 0.0021], [0.0004, 0.0015]], 10, [0.62, 0.5, 0.36], wTee(p), plain());
  }
  // collar, folded flat, open at the throat
  const half: V3[] = [[0.05, 1.376, 0.085], [0.05, 1.408, 0.066], [0.07, 1.44, 0.03], [0.079, 1.456, -0.012], [0.066, 1.464, -0.05], [0.036, 1.466, -0.07]];
  strap(g, topF, [...half, [0, 1.466, -0.076], ...[...half].reverse().map((p): V3 => [-p[0], p[1], p[2]])], { width: 0.036, thick: 0.0036, w: wUpper, color: [0.92, 0.92, 0.92], steps: 5, lift: 0.0022, uv: (x, run) => [0.5 + run / 0.74, 0.7 + x * 0.018 * 0.8], ao });
}
/** right sleeve, mirrored: shares the field of the shirt, so the seam closes; wide at the hem */
export function buildSleeve(g: Geo, ao: Ao): void {
  const field: Field = (x, y, z) => { const p = armP([x, y, z]), k = smooth(-0.05, -0.09, y), own = armF(x, y, z) - 0.0046; return (k >= 1 ? own : mix(topF(p[0], p[1], p[2]), own, k)) - 0.0085 * smooth(-0.05, SLEEVE, y) - 0.0016 * smooth(-0.07, -0.11, y) * sin(atan2(x, z) * 3 + y * 55); };
  const ys = Array.from({ length: 26 }, (_, i) => mix(-0.012, SLEEVE, i / 25)), rows: Row[] = [];
  for (let i = 0; i < 16; i++) rows.push({ o: [0, -0.012, 0], u: Z, v: X, n: [0, 1, 0], tilt: (mix(89.5, 6, i / 16) * PI) / 180 });
  for (const y of ys) rows.push({ o: [0, y, 0], u: Z, v: X });
  rows.push({ o: [0, SLEEVE - 0.001, 0], u: Z, v: X, r: 0.97 }, { o: [0, SLEEVE + 0.022, 0], u: Z, v: X, r: 0.9 });
  const i0 = g.idx.length;
  tube(g, { rows, seg: 48, field, w: wArm, xf: armP, xn: armN, rMax: 0.085, color: WHITE, ao, uv: (p, a) => [0.38 + 0.24 * abs(a / PI - 1), 0.507 + 0.486 * clamp(0.7 + p[1] * 2, 0.26, 0.7)] });
  g.clip(i0, (p) => max(abs(p[0]) - armX(p[1]) + 0.0015, -0.075 - armInv(p[0], p[1], p[2])[1]));
  // rolled cuff
  const ring = Array.from({ length: 20 }, (_, i): V3 => { const a = (i / 20) * 2 * PI; return armP([sin(a) * 0.045, SLEEVE + 0.014, cos(a) * 0.045]); });
  strap(g, (x, y, z) => { const q = armInv(x, y, z); return field(q[0], q[1], q[2]); }, ring, { width: 0.034, thick: 0.0042, w: (p) => wArm(armInv(p[0], p[1], p[2])), color: [0.9, 0.9, 0.9], steps: 2, closed: true, uv: (x, run) => [0.5 + run / 0.74, 0.7 + x * 0.014], ao });
}

// ───────────── trousers (right leg, mirrored) ─────────────
const gs = (d: number, k: number): number => { const t = d / k; return t * t > 9 ? 0 : Math.exp(-t * t); };
/** easy over the thigh, straight from the knee down over the shaft of the boot, breaking on the instep */
export const trousersF: Field = (x, y, z) => {
  const ax = abs(x), low = smooth(0.92, 0.74, y), az = atan2(z + 0.004, ax - BX), leg = smooth(0.8, 0.7, y), shin = smooth(0.47, 0.36, y), stack = smooth(0.27, 0.16, y);
  const inn = smooth(0.0, 0.05, BX - ax) * smooth(0.86, 0.83, y) * (1 - shin); // cloth lies close on the inside of the thigh: daylight between the legs
  const ease = 0.0042 * (1 - 0.4 * inn) + 0.0022 * low * (1 - inn) + 0.0035 * leg * (1 - 0.6 * inn) + 0.0035 * smooth(0.5, 0.42, y) - 0.0045 * shin;
  const folds = 0.0016 * low * (1 - leg) * sin(az * 4 + y * 26) + 0.0014 * sin(y * 85 + z * 40) * smooth(0.96, 0.9, y) * (1 - low)
    + 0.0022 * gs(y - 0.535, 0.055) * sin(y * 150 + 1.4 * sin(az * 2)) * smooth(0.03, -0.03, z) // stacked behind the knee
    + 0.0012 * gs(y - 0.5, 0.07) * sin(y * 105 - az * 1.5) + 0.0024 * stack * sin(y * 125 + 1.5 * sin(az * 2 + 1)) + 0.0014 * leg * sin(az * 3 + y * 19);
  const body = pelvisF(x, y, z), f = y < 0.5 ? smin(body, bootF(ax, y, z) - 0.0085 + 0.045 * smooth(0.31, 0.5, y), 0.03) : body;
  return f - ease - 0.003 * smooth(0.96, 1.0, y) + 0.004 * gs(ax, 0.011) * smooth(0.93, 0.85, y) * smooth(0.0, 0.03, abs(z)) - folds;
};
const WAIST = 1.004, LOW = 0.105;
export function buildTrousers(g: Geo, ao: Ao): void {
  // the hem dips at the heel and rides up on the instep; the last rows turn it inside
  const ys = Array.from({ length: 76 }, (_, i) => mix(WAIST, LOW, i / 75)), vs = [...ys, LOW, LOW, LOW + 0.03];
  const row = (y: number, r = 1): Row => ({ o: [mix(0.066, BX, smooth(0.98, 0.86, y)), y, mix(0, -0.012, smooth(0.5, 0.3, y))], u: norm([0, 0.3 * smooth(0.24, LOW, y), 1]), v: X, r });
  const rows = [...ys.map((y) => row(y)), row(LOW - 0.001, 0.985), row(LOW + 0.002, 0.95), row(LOW + 0.03, 0.9)];
  tube(g, { rows, seg: 48, field: trousersF, side: 1, w: wLeg, color: (p) => { const k = 1 - 0.55 * smooth(0.034, 0.008, p[0]) * smooth(0.875, 0.835, p[1]); return [k, k * 0.98, k * 0.96]; }, ao, uv: (_p, a, r) => [a / (2 * PI), 0.012 + 0.464 * clamp((vs[r] - LOW) / (WAIST - LOW))] });
  // cargo pocket with a buttoned flap
  const c = onto(trousersF, [0.17, 0.805, -0.012], 0.0035), w = wLeg(c), m = mat4(c, 0, 0, -0.05);
  const twill = (a: number, b: number): [number, number] => [0.35 + a / 0.5, 0.2 + b / 0.6], bow = (p: V3): V3 => [p[0] - 6 * p[2] * p[2] - 2.2 * max(0, -p[1]) * 0.05, p[1], p[2]]; // follows the thigh
  block(g, m, [0.006, 0.043, 0.04], 0.005, WHITE, w, twill, bow, 4);
  block(g, Matrix.Translation(0.0032, 0.034, 0).multiply(m), [0.0055, 0.0155, 0.0422], 0.004, [0.84, 0.83, 0.82], w, twill, bow, 4);
  // pocket flap on the thigh and back pocket flap stand proud of the cloth
  strap(g, trousersF, [[0.045, 0.921, -0.13], [0.08, 0.926, -0.13], [0.115, 0.921, -0.11]], { width: 0.024, thick: 0.0028, w: wLeg, color: TROUSERS_D, steps: 3, uv: plain, ao });
  strap(g, trousersF, [[0.074, 0.985, 0.09], [0.105, 0.957, 0.085], [0.128, 0.918, 0.06], [0.137, 0.9, 0.04]], { width: 0.0075, thick: 0.0024, w: wLeg, color: TROUSERS_D, steps: 2, uv: plain });
}
/** elastic brace with a leather cap, right knee only */
export function buildKneeBrace(g: Geo, ao: Ao): void {
  const rows = rowsY(12, (t) => ({ o: [BX, mix(0.572, 0.466, t), 0], u: Z, v: X }));
  tube(g, { rows, seg: 32, field: (x, y, z) => legF(x, y, z) - 0.0034 - 0.0012 * sin(y * 420) * smooth(0.04, 0, z), w: wLeg, color: (p) => scale([0.055, 0.05, 0.045], ao(p, [0, 0, 1])), uv: (p, a) => duck(a * 0.05, p[1]) });
  strap(g, (x, y, z) => legF(x, y, z) - 0.0034, [[BX, 0.556, 0.06], [BX, 0.538, 0.07], [BX, 0.518, 0.07], [BX, 0.498, 0.07], [BX, 0.48, 0.06]], { width: 0.058, thick: 0.005, w: wLeg, color: TRIMC, steps: 4, ao });
  for (const y of [0.564, 0.474]) strap(g, (x, q, z) => legF(x, q, z) - 0.0034, Array.from({ length: 16 }, (_, i): V3 => { const a = (i / 16) * 2 * PI; return [BX + sin(a) * 0.05, y, cos(a) * 0.055]; }), { width: 0.013, thick: 0.0026, w: wLeg, color: HOLSTER, closed: true, steps: 2 });
}

// ───────────── buckles ─────────────
const frame = (g: Geo, m: Matrix, w: number, h: number, t: number, c: Col, wt: Weights, uv: [number, number], pin = true): void => {
  const parts: [number, number, number, number][] = [[0, h, w, t], [0, -h, w, t], [-w + t, 0, t, h], [w - t, 0, t, h]]; if (pin) parts.push([w * 0.15, 0, w * 0.85, t * 0.6]);
  for (const [x, y, hx, hy] of parts) block(g, Matrix.Translation(x, y, 0).multiply(m), [hx, hy, t * 0.9], 0.001, c, wt, uv, undefined, 0);
};
// ───────────── belt holster of the flare pistol (right hip only) ─────────────
export const HOLSTER_AT: V3 = [0.19, 0.921, -0.034];
export function buildHolster(g: Geo, metal: Geo): void {
  const w = one(J.hips), m = mat4([HOLSTER_AT[0], HOLSTER_AT[1] - 0.069, -0.019], 0, 0, 0.05), at = (x: number, y: number, z: number): Matrix => Matrix.Translation(x, y, z).multiply(m);
  block(g, m, [0.0205, 0.086, 0.041], 0.009, HOLSTER, w, hide, (p) => { const t = (p[1] + 0.086) / 0.172; return [p[0] * mix(0.9, 1.03, t), p[1], p[2] * mix(0.74, 1.04, t) + mix(0.009, 0, t)]; }, 2);
  block(g, at(-0.019, 0.02, 0), [0.0032, 0.07, 0.03], 0.003, BELT, w, hide, undefined, 2);
  block(g, at(0.0195, 0.03, 0), [0.0022, 0.012, 0.044], 0.002, TRIMC, w, hide, undefined, 1);
  lathe(metal, Matrix.RotationZ(-PI / 2).multiply(at(0.022, 0.03, 0)), [[0.005, 0], [0.0045, 0.0026], [0.001, 0.003]], 8, BRASS, w, [0, 0.4]);
}

// ───────────── backpack ─────────────
const packBox: Field = blend([box([0, 1.262, -0.17], [0.112, 0.118, 0.056], 0.035), 0], [box([0, 1.225, -0.22], [0.08, 0.056, 0.03], 0.022), 0.012]);
/** the pack is modelled full size, then drawn in toward its shoulder edge: waist and shoulders stay visible from behind */
const PK: V3 = [0.86, 0.84, 0.86];
const fit = (p: V3): V3 => [p[0] * PK[0], 1.392 + (p[1] - 1.392) * PK[1], -0.106 + (p[2] + 0.112) * PK[2]];
export const packF: Field = (x, y, z) => packBox(x / PK[0], 1.392 + (y - 1.392) / PK[1], -0.112 + (z + 0.106) / PK[2]) * 0.85;
export function buildPack(g: Geo, metal: Geo, ao: Ao): void {
  const w = one(J.chest), W = (): Weights => w, c: V3 = [0, 1.262, -0.17], H = 0.118, g0 = g.pos.length, m0 = metal.pos.length;
  const slouch = (p: V3): V3 => { // stuffed canvas: bulges between the seams
    const y = p[1] / H, x = p[0] / 0.112, k = 1 + 0.06 * (1 - y * y) - 0.07 * max(0, y);
    return [p[0] * k, p[1] - 0.005 * x * x, p[2] * (1 + 0.14 * (1 - y * y) * (1 - 0.5 * x * x)) + 0.0018 * sin(p[1] * 95 + p[0] * 40)];
  };
  block(g, mat4(c), [0.112, H, 0.056], 0.026, PACK, w, duck, slouch, 5);
  block(g, mat4([0, 1.166, -0.172]), [0.114, 0.026, 0.059], 0.018, TRIMC, w, hide, (p) => [p[0], p[1] + 0.006 * (p[0] / 0.114) ** 2, p[2]], 3);
  block(g, mat4([0, 1.222, -0.237]), [0.072, 0.05, 0.02], 0.014, PACK, w, duck, (p) => [p[0] * (1 - (0.06 * p[1]) / 0.05), p[1], p[2] * (1 + 0.22 * (1 - (p[1] / 0.05) ** 2))], 3);
  for (const s of [-1, 1]) {
    block(g, mat4([s * 0.12, 1.222, -0.168]), [0.017, 0.05, 0.035], 0.012, PACK_D, w, duck, undefined, 3);
    block(g, mat4([s * 0.1225, 1.262, -0.168]), [0.018, 0.016, 0.037], 0.007, TRIMC, w, hide, undefined, 2);
  }
  const drape = (pts: V3[], half: number, th: number, col: Col, uvf: (x: number, y: number) => [number, number]): void => {
    const f = g.pos.length / 3, K = 14; let run = 0, prev = pts[0];
    for (let i = 0; i <= K; i++) {
      const t = (i / K) * (pts.length - 1), k = min(Math.floor(t), pts.length - 2), q = smooth(0, 1, t - k) * 0.4 + (t - k) * 0.6, p = lerp3(pts[k], pts[k + 1], q), d = norm(sub(pts[k + 1], pts[k])), n: V3 = norm([0, -d[2], d[1]]), nn: V3 = n[2] > 0 && n[1] <= 0 ? [0, -n[1], -n[2]] : n;
      run += hypot(...sub(p, prev)); prev = p;
      const tip = i / K, hw = half * (tip > 0.84 ? sqrt(max(0, 1 - ((tip - 0.84) / 0.22) ** 2)) : 1);
      for (const [x, h, nx] of [[-1, -th, -1], [-1, th * 0.4, -0.7], [-0.96, th, -0.1], [-0.5, th * 1.35, -0.05], [0, th * 1.5, 0], [0.5, th * 1.35, 0.05], [0.96, th, 0.1], [1, th * 0.4, 0.7], [1, -th, 1]]) {
        const v = add([p[0] + x * hw, p[1], p[2]], nn, h + 0.0012 * sin(run * 60 + x * 3)), e = (abs(x) > 0.94 ? 0.7 : 1) * (tip > 0.93 ? 0.72 : 1) * ao(v, nn);
        g.vert(v, norm([nx, nn[1], nn[2]]), ...uvf(x * hw, run), scale(col, e), w);
      }
    }
    g.grid(f, K + 1, 9);
  };
  drape([[0, 1.37, -0.112], [0, 1.388, -0.15], [0, 1.385, -0.19], [0, 1.356, -0.228], [0, 1.322, -0.2395], [0, 1.284, -0.2425]], 0.109, 0.0042, scale(PACK, 0.86), duck);
  // leather lip along the edge of the lid
  strap(g, null, [[-0.1, 1.322, -0.2465], [-0.092, 1.295, -0.2485], [-0.05, 1.281, -0.2495], [0, 1.2785, -0.25], [0.05, 1.281, -0.2495], [0.092, 1.295, -0.2485], [0.1, 1.322, -0.2465]], { width: 0.013, thick: 0.003, w: W, color: TRIMC, steps: 3, normal: [0, 0.05, -1] });
  drape([[0, 1.272, -0.246], [0, 1.262, -0.2605], [0, 1.238, -0.2655], [0, 1.216, -0.266]], 0.07, 0.0032, TRIMC, hide);
  for (const x of [-0.052, 0.052]) {
    strap(g, null, [[x, 1.391, -0.145], [x, 1.391, -0.19], [x, 1.361, -0.2345], [x, 1.32, -0.2485], [x, 1.272, -0.2535], [x, 1.255, -0.262]], { width: 0.0175, thick: 0.0028, w: W, color: TRIMC, steps: 3, axis: X, from: c });
    frame(metal, mat4([x, 1.309, -0.2555], 0.08, PI), 0.0145, 0.0135, 0.0024, BRASS, w, [0, 0.7]);
  }
  lathe(metal, mat4([0, 1.228, -0.2705], -PI / 2), [[0.0085, 0], [0.0075, 0.003], [0.002, 0.004]], 10, BRASS, w, [0, 0.1]);
  strap(g, null, [[-0.024, 1.387, -0.125], [-0.018, 1.411, -0.125], [0.018, 1.411, -0.125], [0.024, 1.387, -0.125]], { width: 0.013, thick: 0.004, w: W, color: TRIMC, steps: 3, axis: Z, from: [0, 1.38, -0.125] });
  for (const [q, i0] of [[g.pos, g0], [metal.pos, m0]] as const) for (let i = i0; i < q.length; i += 3) { const p = fit([q[i], q[i + 1], q[i + 2]]); q[i] = p[0]; q[i + 1] = p[1]; q[i + 2] = p[2]; }
  for (const s of [-1, 1]) {
    const st = strap(g, topF, [[s * 0.055, 1.345, -0.118], [s * 0.072, 1.402, -0.098], [s * 0.0855, 1.436, -0.062], [s * 0.0895, 1.44, -0.012], [s * 0.0855, 1.405, 0.045], [s * 0.092, 1.35, 0.088], [s * 0.108, 1.28, 0.08], [s * 0.115, 1.225, 0.045], [s * 0.112, 1.2, -0.02], [s * 0.092, 1.198, -0.085], [s * 0.076, 1.2, -0.118]], { width: 0.025, thick: 0.0045, w: wUpper, color: TRIMC, steps: 6, lift: 0.0034, ao });
    for (const [i, hw] of [[32, 0.018], [38, 0.016]]) { const { p: q, n: qn } = st[i]; frame(metal, mat4(add(q, qn, 0.0062), -Math.asin(clamp(qn[1], -1, 1)), atan2(qn[0], qn[2])), hw * 0.85, i === 32 ? 0.0105 : 0.004, 0.0024, i === 32 ? BRASS : STEEL, wUpper(q), [0, 0.9], i === 32); }
  }
}
/** leather map tube slung across the back of the pack */
export function buildMapTube(g: Geo, metal: Geo): void {
  const w = one(J.chest), m = mat4([0.02, 1.262, -0.272], 0, 0, -0.95), R = 0.031, H = 0.225;
  lathe(g, m, [[0.0006, -H], [R * 0.9, -H], [R, -H + 0.006], [R, H - 0.05]], 18, [0.24, 0.115, 0.05], w, (t, y) => hide(abs(t - 0.5) * 0.16, y));
  lathe(g, m, [[R, H - 0.055], [R + 0.0035, H - 0.053], [R + 0.0035, H - 0.004], [R * 0.93, H + 0.002], [0.0006, H + 0.003]], 18, TRIMC, w, (t, y) => hide(abs(t - 0.5) * 0.16, y));
  for (const y of [-H + 0.012, H - 0.06]) lathe(metal, m, [[R, y - 0.005], [R + 0.0032, y - 0.004], [R + 0.0032, y + 0.004], [R, y + 0.005]], 18, BRASS, w, [0, 0.3]);
  for (const y of [-0.09, 0.07]) lathe(g, m, [[R, y - 0.01], [R + 0.004, y - 0.008], [R + 0.004, y + 0.008], [R, y + 0.01]], 18, HOLSTER, w, (t, v) => hide(abs(t - 0.5) * 0.16, v));
}
/** compass strapped to the left wrist */
export function buildCompass(leather: Geo, metal: Geo): void {
  const w = one(J.foreL), flip = (p: V3): V3 => [-p[0], p[1], p[2]], f: Field = (x, y, z) => { const q = armInv(x, y, z); return armF(q[0], q[1], q[2]); };
  strap(leather, f, Array.from({ length: 12 }, (_, i): V3 => { const a = (i / 12) * 2 * PI; return flip(armP([sin(a) * 0.02, -0.43, cos(a) * 0.022])); }), { width: 0.02, thick: 0.0026, w: () => w, color: TRIMC, closed: true, steps: 2, lift: 0.001 });
  const p = onto(f, flip(armP([0.03, -0.43, 0])), 0.004), n = norm(sub(p, flip(armP([0, -0.43, 0])))), t = Math.acos(clamp(n[1], -1, 1));
  const m = Matrix.RotationAxis(new Vector3(n[2], 0, -n[0]).normalize(), t).multiply(Matrix.Translation(p[0], p[1], p[2]));
  lathe(metal, m, [[0.0165, -0.003], [0.0175, 0], [0.0175, 0.006], [0.015, 0.0075], [0.0145, 0.006]], 18, BRASS, w, [0, 0.2]);
  lathe(metal, m, [[0.0147, 0.0058], [0.0004, 0.0058]], 18, [0.7, 0.68, 0.58], w, [0.5, 0.2]);
  block(metal, Matrix.Translation(0, 0.0064, 0).multiply(m), [0.0014, 0.0005, 0.0115], 0.0004, [0.6, 0.05, 0.03], w, [0.5, 0.2], undefined, 0);
}

// ───────────── hand props ─────────────
/** break-action flare pistol: barrel +Z, up +Y, origin in the grip where the palm closes */
export function buildFlarePistol(g: Geo): void {
  const w: Weights = [], S: [number, number] = [0, 0.1], K: [number, number] = [0.5, 0.1], WOOD: Col = [0.16, 0.062, 0.026], GUN: Col = [0.2, 0.2, 0.21];
  const b = (p: V3, h: V3, r: number, c: Col, uv: [number, number], rx = 0): void => block(g, mat4(p, rx), h, r, c, w, uv, undefined, r < 0.002 ? 0 : 1);
  lathe(g, mat4([0, 0.036, 0.02], PI / 2), [[0.015, 0], [0.0168, 0.002], [0.0168, 0.03], [0.0148, 0.033], [0.0148, 0.112], [0.0172, 0.115], [0.0172, 0.128], [0.0128, 0.128], [0.0122, 0.02], [0.0005, 0.02]], 16, BRASS, w, S);
  b([0, 0.026, 0.004], [0.0105, 0.021, 0.026], 0.004, GUN, S); b([0, -0.021, -0.006], [0.0095, 0.044, 0.0175], 0.005, GUN, S, 0.24);
  for (const s of [-1, 1]) b([s * 0.0092, -0.021, -0.006], [0.0038, 0.037, 0.0155], 0.003, WOOD, K, 0.24);
  b([0, -0.0135, 0.04], [0.0032, 0.0022, 0.02], 0.001, STEEL, S); b([0, 0.0, 0.059], [0.0032, 0.0145, 0.0022], 0.001, STEEL, S);
  b([0, 0.002, 0.036], [0.0024, 0.0105, 0.0022], 0.001, BRASS, S, -0.25); b([0, 0.051, -0.024], [0.0034, 0.011, 0.005], 0.001, STEEL, S, -0.5);
  g.mi.length = g.mw.length = 0;
}
/** shaft along +Y, held near the origin */
export function buildTorch(g: Geo): void {
  const w: Weights = [], wood = (t: number, y: number): [number, number] => trimStrap(0.12 * sin(t * 2 * PI), y * 1.7);
  lathe(g, Matrix.Identity(), [[0.001, -0.125], [0.012, -0.122], [0.0128, -0.06], [0.0118, 0.05], [0.0135, 0.2], [0.0145, 0.24]], 10, [0.24, 0.135, 0.068], w, wood);
  lathe(g, Matrix.Identity(), [[0.0165, 0.215], [0.019, 0.222], [0.019, 0.236], [0.022, 0.25], [0.0275, 0.285], [0.0285, 0.32], [0.022, 0.35], [0.0008, 0.36]], 12, [0.07, 0.05, 0.035], w, (t, y) => duck(abs(t - 0.5) * 0.2, y));
  for (let i = 0; i < 4; i++) lathe(g, mat4([0, 0.257 + i * 0.022, 0], 0.16 * (i % 2 ? 1 : -1)), [[0.024, -0.007], [0.031, -0.004], [0.031, 0.004], [0.024, 0.007]], 12, [0.2, 0.15, 0.095], w, (t, y) => duck(abs(t - 0.5) * 0.2, y));
  lathe(g, Matrix.Identity(), [[0.0125, -0.04], [0.0155, -0.037], [0.0155, 0.033], [0.0125, 0.036]], 10, BOOT_D, w, (t, y) => hide(abs(t - 0.5) * 0.1, y));
  g.mi.length = g.mw.length = 0;
}
