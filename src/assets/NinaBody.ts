// Nina's body: sculpted fields in bind space, skin weights, bare skin, gloves and boots.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Col, Field, Row, V3, WeightFn, Weights } from './NinaSculpt';
import { Geo, PI, abs, add, ball, blend, box, clamp, cone, cos, cross, ell, exp, grad, hide, hypot, lathe, lerp3, limb, loft, march, max, min, mirrorX, mix, norm, onto, sin, smax, smin, smooth, spline, strap, sub, trimOf, tube } from './NinaSculpt';
import { ARM_TILT, J, JOINTS } from './NinaAnimator';
import { BRAID_BONES } from './Braid';
import { ARM_Y, skinUv } from './NinaSkin';
import { HEAD, neckF, wHead } from './NinaHead';

export type Ao = (p: V3, n: V3) => number;
export const X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1];
export const BX = 0.085;
const g2 = (d: number, s: number): number => { const t = d / s; return t * t > 9 ? 0 : exp(-t * t); };
/** distance in the xy plane to a segment: soft ridges and grooves are pressed into a field with it */
const segXY = (x: number, y: number, ax: number, ay: number, bx: number, by: number): number => { const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)); return hypot(x - ax - dx * t, y - ay - dy * t); };

// ───────────── fields (bind pose, metres) ─────────────
const legX = spline([[0.1, 0.085], [0.3, 0.0852], [0.5, 0.0855], [0.6, 0.0878], [0.75, 0.0925], [0.9, 0.0935]]), legZ = spline([[0.1, -0.008], [0.3, -0.007], [0.44, -0.002], [0.55, 0.001], [0.9, 0]]);
const legTube = limb(0.92, 0.1, [
  [0.1, 0.0255, 0.0255, 0.027, 0.031], [0.13, 0.0255, 0.0258, 0.0265, 0.0315], [0.18, 0.0264, 0.0272, 0.0275, 0.0332], [0.24, 0.0318, 0.0335, 0.0302, 0.0425], [0.3, 0.0392, 0.0425, 0.033, 0.0545],
  [0.355, 0.0442, 0.0482, 0.0345, 0.0615], [0.405, 0.0436, 0.0472, 0.0355, 0.0585], [0.45, 0.0402, 0.0415, 0.038, 0.0485], [0.485, 0.0385, 0.0382, 0.0405, 0.0405], [0.52, 0.0402, 0.039, 0.0415, 0.0385], [0.555, 0.0412, 0.0402, 0.0452, 0.0402],
  [0.6, 0.0465, 0.048, 0.0545, 0.0465], [0.66, 0.056, 0.0605, 0.065, 0.0565], [0.72, 0.0655, 0.0695, 0.0715, 0.065], [0.78, 0.072, 0.0725, 0.0705, 0.069], [0.84, 0.081, 0.0775, 0.0725, 0.0765], [0.9, 0.088, 0.0795, 0.071, 0.08],
], legX, legZ);
/** muscle and bone relief of the leg: kneecap with its planes, tendon, teardrop of the thigh, hamstring cords round the hollow of the knee */
const legBase: Field = (x, y, z) => {
  let f = legTube(x, y, z); if (y < 0.4 || y > 0.86) return f;
  const dx = x - legX(y), side = smooth(0.0, 0.02, abs(dx));
  if (z > -0.01) {
    const fr = smooth(0.004, 0.026, z);
    if (y < 0.62) {
      const e = y - 0.523, r = hypot(dx / 0.0205, e / (e > 0 ? 0.024 : 0.027)); // patella: flat plate with a rounded rim, narrow below
      f -= fr * (0.0062 * smooth(1.45, 0.62, r + max(0, -e) * abs(dx) * 260) + 0.0026 * g2(dx, 0.0085) * smooth(0.505, 0.49, y) * smooth(0.445, 0.462, y) + 0.0022 * g2(hypot(dx, (y - 0.459) * 0.8), 0.012));
      f += fr * (0.0024 * g2(abs(dx) - 0.0275, 0.0075) * g2(y - 0.512, 0.024) + 0.0016 * g2(dx, 0.016) * g2(y - 0.563, 0.012));
    }
    if (y > 0.52) f -= fr * (0.0052 * g2(hypot((dx + 0.0245) / 0.0155, (y - 0.574) / 0.031), 1) + 0.0034 * g2(hypot((dx - 0.0285) / 0.014, (y - 0.612) / 0.042), 1) + 0.0026 * g2(dx - 0.002, 0.017) * smooth(0.575, 0.64, y) * smooth(0.86, 0.76, y)) - fr * 0.0016 * g2(dx + 0.013 + (y - 0.6) * 0.1, 0.006) * smooth(0.57, 0.61, y) * smooth(0.74, 0.66, y);
  }
  if (z < 0.01) {
    const bk = smooth(0.0, -0.02, z);
    f += bk * (0.0042 * g2(dx, 0.013) * g2(y - 0.524, 0.036) - 0.0036 * g2(abs(dx) - 0.0235, 0.0068) * smooth(0.49, 0.525, y) * smooth(0.62, 0.55, y) + 0.0019 * g2(dx, 0.007) * smooth(0.56, 0.62, y) * smooth(0.78, 0.7, y) + 0.002 * g2(dx, 0.0065) * smooth(0.47, 0.43, y));
  }
  // flat band along the outside of the thigh, sartorius hollow inside
  return f + side * 0.0013 * g2(z + 0.012, 0.009) * smooth(0.55, 0.62, y) * smooth(0.82, 0.74, y);
};
export const legF: Field = (x, y, z) => legBase(abs(x), y, z);
const hipW = spline([[0.82, 0.118], [0.865, 0.1525], [0.905, 0.1665], [0.945, 0.161], [0.99, 0.1385], [1.035, 0.1105], [1.08, 0.0945], [1.115, 0.0905], [1.155, 0.0945], [1.21, 0.1045], [1.27, 0.1135], [1.33, 0.1145], [1.375, 0.105], [1.4, 0.092], [1.43, 0.066]]);
const hipFr = spline([[0.82, 0.056], [0.9, 0.079], [0.95, 0.082], [1.0, 0.0785], [1.06, 0.07], [1.11, 0.0655], [1.16, 0.0695], [1.22, 0.0775], [1.29, 0.0795], [1.35, 0.068], [1.4, 0.049], [1.43, 0.035]]);
const hipBk = spline([[0.82, 0.074], [0.9, 0.104], [0.945, 0.094], [0.995, 0.069], [1.05, 0.05], [1.1, 0.046], [1.16, 0.0555], [1.24, 0.0785], [1.31, 0.0885], [1.38, 0.08], [1.43, 0.056]]);
const trunk = loft({ w: hipW, f: hipFr, b: hipBk, pf: () => 2.2, z: -0.004, bot: 0.86, top: 1.41 });
const glutes = mirrorX(ell([0.0735, 0.896, -0.052], [0.079, 0.082, 0.083]));
export const pelvisF: Field = blend([trunk, 0], [glutes, 0.035], [legF, 0.035]);
const girdle = blend(
  [cone([-0.098, 1.394, -0.016], [0.098, 1.394, -0.016], 0.029, 0.029), 0],
  [mirrorX(cone([0.1, 1.401, -0.024], [0.016, 1.466, -0.028], 0.0185, 0.0255)), 0.042],
  [(x, y, z) => neckF(x, y - HEAD[1], z - HEAD[2]), 0.04],
);
const bust = mirrorX(blend([ell([0.0545, 1.2445, 0.057], [0.0525, 0.0515, 0.052]), 0], [ell([0.0525, 1.29, 0.043], [0.044, 0.062, 0.038]), 0.035]));
export const torsoF: Field = (x, y, z) => {
  let f = smin(trunk(x, y, z), glutes(x, y, z), 0.035);
  if (y > 1.15) f = smin(f, bust(x, y, z), 0.02);
  if (y > 1.25) f = smin(f, girdle(x, y, z), 0.05);
  const ax = abs(x);
  if (z < 0 && y > 0.98) f += 0.0052 * g2(ax, 0.015) * smooth(0.98, 1.06, y) * smooth(1.44, 1.36, y) - 0.0024 * g2(ax - 0.031, 0.015) * smooth(1.0, 1.06, y) * smooth(1.25, 1.14, y)
    - 0.0062 * g2(hypot(ax - 0.066 - (1.33 - y) * 0.12, (y - 1.325) * 0.62), 0.024) + 0.003 * g2(segXY(ax, y, 0.05, 1.275, 0.1, 1.265), 0.012); // spine between its muscles, shoulder blades and the hollow below them
  if (z > 0) {
    if (y < 1.2) f += 0.0007 * g2(ax, 0.012) * smooth(1.0, 1.05, y) * smooth(1.2, 1.15, y);
    if (y > 1.36) { // collarbones with the hollows above and below, notch between them
      const c = min(segXY(ax, y, 0.014, 1.4195, 0.058, 1.4255), segXY(ax, y, 0.058, 1.4255, 0.112, 1.4315));
      f += -0.0062 * g2(c, 0.0062) + 0.0042 * g2(hypot(ax - 0.066, (y - 1.4455) * 1.5), 0.021) + 0.0022 * g2(hypot(ax - 0.08, (y - 1.405) * 1.6), 0.02) + 0.0042 * g2(hypot(ax, y - 1.4275), 0.0095);
    }
  }
  return f;
};

const SH: V3 = [0.15, 1.402, -0.014];
/** arm-local sculpture: shoulder at the origin, arm along -Y, palm toward -X (right arm) */
const armTube = limb(-0.03, -0.56, [ // inner side faces the ribs
  [-0.03, 0.0295, 0.0285, 0.0332, 0.0335], [-0.06, 0.0308, 0.0322, 0.0358, 0.0362], [-0.095, 0.0302, 0.0308, 0.0358, 0.037], [-0.13, 0.0288, 0.0282, 0.0398, 0.0378], [-0.165, 0.0278, 0.0268, 0.0406, 0.0346], [-0.205, 0.0256, 0.0248, 0.0334, 0.0286],
  [-0.245, 0.0248, 0.0242, 0.0272, 0.0262], [-0.275, 0.0262, 0.0262, 0.0262, 0.0268], [-0.305, 0.0282, 0.0298, 0.0298, 0.0274], [-0.34, 0.0276, 0.0302, 0.0314, 0.0272], [-0.38, 0.0246, 0.0262, 0.0288, 0.0248], [-0.42, 0.0199, 0.0206, 0.0242, 0.0212],
  [-0.46, 0.016, 0.0162, 0.0204, 0.0184], [-0.5, 0.0138, 0.0139, 0.0187, 0.0173], [-0.56, 0.0138, 0.0139, 0.0186, 0.0174],
], () => 0, spline([[-0.56, 0], [-0.3, -0.001], [-0.17, 0.001], [-0.03, 0]]));
const armTop = blend([armTube, 0], [ell([0.0022, -0.046, 0], [0.0318, 0.066, 0.0362]), 0.016], [ball([-0.002, -0.009, 0], 0.0255), 0.02]);
export const armF: Field = (x, y, z) => {
  let f = y > -0.13 ? armTop(x, y, z) : armTube(x, y, z);
  const side = smooth(0.006, 0.017, abs(x)); // grooves run on the two flanks
  if (y > -0.26) {
    f += side * 0.0044 * g2(z + 0.003, 0.0075) * smooth(-0.085, -0.13, y) * smooth(-0.255, -0.21, y); // biceps | triceps
    if (x > 0) f += 0.0034 * g2(segXY(z, y, 0.034, -0.045, 0.002, -0.128), 0.0075) + 0.003 * g2(segXY(z, y, -0.034, -0.06, -0.004, -0.128), 0.0075); // V of the deltoid
    if (z < 0) f += 0.0014 * smooth(0, -0.015, z) * g2(x - 0.001, 0.006) * smooth(-0.1, -0.14, y) * smooth(-0.24, -0.2, y);
  }
  if (y < -0.2 && y > -0.36) {
    if (z < 0) f -= smooth(0, -0.014, z) * (0.0072 * g2(hypot(x / 0.0105, (y + 0.272) / 0.0145), 1) - 0.0018 * g2(abs(x) - 0.0165, 0.006) * g2(y + 0.268, 0.018)); // olecranon
    else f += smooth(0, 0.014, z) * (0.0024 * g2(hypot(x * 0.9, (y + 0.272) * 0.8), 0.0135) + 0.0014 * g2(x - 0.004 + (y + 0.3) * 0.12, 0.005) * smooth(-0.27, -0.3, y));
    f -= side * 0.0022 * g2(hypot(y + 0.262, z + 0.006), 0.011);
  }
  if (y < -0.45) f -= 0.0022 * g2(hypot(x - 0.013, (y + 0.488) * 0.9, z + 0.011), 0.0095); // ulna at the wrist
  return f;
};
/** arm-local (right) → bind space; the left arm mirrors x */
const CT = cos(ARM_TILT), ST = sin(ARM_TILT);
export const armP = (p: V3): V3 => [SH[0] + p[0] * CT - p[1] * ST, SH[1] + p[0] * ST + p[1] * CT, SH[2] + p[2]];
export const armN = (n: V3): V3 => [n[0] * CT - n[1] * ST, n[0] * ST + n[1] * CT, n[2]];
export const armInv = (x: number, y: number, z: number): V3 => { const a = abs(x) - SH[0], b = y - SH[1]; return [a * CT + b * ST, -a * ST + b * CT, z - SH[2]]; };
/** torso with arms attached */
export const bodyF: Field = (x, y, z) => {
  const t = torsoF(x, y, z); if (y < 1.25) return t;
  const q = armInv(x, y, z); return smin(t, armF(q[0], q[1], q[2]), 0.034);
};

const WR = -0.515;
const FINGERS = [ // z offset, knuckle y, length scale, radius, joint of first phalanx group
  { z: 0.0222, y: -0.084, l: 0.95, r: 0.0067, idx: true },
  { z: 0.0076, y: -0.0885, l: 1.06, r: 0.0069, idx: false },
  { z: -0.007, y: -0.0855, l: 0.99, r: 0.0065, idx: false },
  { z: -0.0205, y: -0.0785, l: 0.79, r: 0.0057, idx: false },
];
const TH0: V3 = [-0.006, -0.028, 0.0255], TH1: V3 = [-0.013, -0.058, 0.0485], TH2: V3 = [-0.0155, -0.083, 0.061], TH3: V3 = [-0.0145, -0.106, 0.068];
const palmF: Field = blend(
  [box([0.0005, -0.052, 0.0008], [0.0092, 0.04, 0.0275], 0.0088), 0],
  [ell([-0.0055, -0.043, 0.0225], [0.0115, 0.032, 0.013]), 0.012], // thumb base, heel of the hand
  [ell([-0.005, -0.04, -0.0165], [0.0095, 0.034, 0.011]), 0.012],
  [cone(TH0, TH1, 0.0112, 0.0088), 0.012],
  [cone([0, 0.03, 0], [0, -0.03, 0], 0.0146, 0.0146), 0.024],
  ...FINGERS.map((k): [Field, number] => [ell([0.0052, k.y + 0.0035, k.z * 0.98], [0.0066, 0.0098, 0.0072]), 0.0075]),
);
const shoe = blend(
  [ell([BX, 0.066, -0.031], [0.0285, 0.052, 0.0365]), 0],
  [cone([BX, 0.115, -0.004], [BX + 0.001, 0.056, 0.106], 0.0285, 0.0225), 0.032],
  [ell([BX + 0.001, 0.043, 0.122], [0.0318, 0.0245, 0.05]), 0.028],
  [box([BX + 0.001, 0.036, 0.045], [0.0225, 0.018, 0.1], 0.016), 0.028],
);
/** fitted shaft over the calf, soft creases at the ankle, shaped foot */
export const bootF: Field = (x, y, z) => {
  const shaft = legBase(x, max(y, 0.12), z) - 0.005 - 0.001 * smooth(0.3, 0.12, y) + 0.0016 * sin(y * 150 + z * 40) * g2(y - 0.15, 0.032);
  const f = smin(y > 0.06 ? shaft + max(0, 0.12 - y) * 0.6 : 0.05, shoe(x, y, z), 0.03);
  return smax(f, 0.024 - y, 0.008);
};

// ───────────── skin weights ─────────────
type W2 = [number, number][];
/** joints that bend halfway (see NinaModelBuilder): a deep knee keeps its cap and a raised thigh its volume */
const H0 = JOINTS.length + BRAID_BONES;
export const HALF = { kneeL: H0, kneeR: H0 + 1, hipL: H0 + 2, hipR: H0 + 3, elbL: H0 + 4, elbR: H0 + 5, shoL: H0 + 6, shoR: H0 + 7 } as const;
const spineW = (p: V3): W2 => {
  const sp = smooth(0.99, 1.1, p[1]), ch = smooth(1.1, 1.24, p[1]), nk = smooth(1.425, 1.475, p[1]) * (1 - smooth(0.05, 0.1, abs(p[0])));
  const cl = smooth(0.045, 0.14, abs(p[0])) * smooth(1.28, 1.4, p[1]) * 0.8, up = ch * (1 - nk);
  return [[J.hips, 1 - sp], [J.spine, sp * (1 - ch)], [J.chest, up * (1 - cl)], [J.neck, nk * ch], [p[0] < 0 ? J.claL : J.claR, up * cl]];
};
/** one rule for skin, cloth and straps around the shoulder, so layers never slide through each other */
export const wUpper: WeightFn = (p) => {
  const q = armInv(p[0], p[1], p[2]), side = smooth(-0.078, -0.045, q[0]) * smooth(0.09, 0.13, abs(p[0])), t = q[1] - q[0] * 0.4, a = smooth(0.04, -0.035, t) * side, base = spineW(p);
  if (a <= 0) return base;
  const b = min(a, smooth(-0.005, -0.085, t) * side), L = p[0] < 0;
  return [...base.map((e): [number, number] => [e[0], e[1] * (1 - a)]), [L ? HALF.shoL : HALF.shoR, a - b], [L ? J.armL : J.armR, b]];
};
export const wLeg: WeightFn = (p) => {
  const y = p[1], fr = smooth(-0.02, 0.055, p[2]), back = smooth(0.0, -0.05, p[2]), sw = mix(0.012, 0.04, smooth(0.76, 0.87, y)), side = smooth(-sw, sw, p[0]);
  const h1 = 1 - smooth(mix(0.9, 0.865, fr), mix(1.005, 0.965, fr), y), h2 = min(h1, 1 - smooth(mix(0.79, 0.755, fr), mix(0.925, 0.865, fr), y));
  const k1 = 1 - smooth(0.527, 0.592 - 0.012 * back, y), k2 = min(k1, 1 - smooth(0.45 + 0.012 * back, 0.515, y)), an = 1 - smooth(0.085, 0.165, y - max(0, p[2]) * 0.35), toe = an * smooth(0.075, 0.125, p[2]);
  const w: W2 = [[J.hips, 1 - h1]];
  for (const [s, h, a, k, b, c, d] of [[1 - side, HALF.hipL, J.thighL, HALF.kneeL, J.shinL, J.footL, J.toeL], [side, HALF.hipR, J.thighR, HALF.kneeR, J.shinR, J.footR, J.toeR]]) if (s > 0) w.push([h, s * (h1 - h2)], [a, s * (h2 - k1)], [k, s * (k1 - k2)], [b, s * k2 * (1 - an)], [c, s * an * (1 - toe)], [d, s * toe]);
  return w;
};
export const one = (j: number): Weights => [[j, 1]];
/** right arm, arm-local point. The bend is short over the point of the elbow and wide in its crease, or the arm curves like a hose */
export const wArm: WeightFn = (p) => {
  const c = smooth(-0.014, 0.022, p[2]), e = smooth(mix(-0.24, -0.214, c), -0.268, p[1]), f = smooth(-0.273, mix(-0.302, -0.328, c), p[1]), h = smooth(-0.46, -0.53, p[1]);
  if (e <= 0) return wUpper(armP(p));
  return [[J.armR, 1 - e], [HALF.elbR, e - f], [J.foreR, f * (1 - h)], [J.handR, f * h]];
};

export const rowsY = (n: number, f: (t: number) => Row): Row[] => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
/** fan of rows that closes over the shoulders toward the neck */
export const shoulderFan = (y: number, n: number, to: number): Row[] => rowsY(n, (t) => ({ o: [0, y, -0.012], u: Z, v: X, n: Y, tilt: (to * t * PI) / 180 }));

// ───────────── bare skin ─────────────
const wNeck: WeightFn = (p) => {
  const k = smooth(1.435, 1.465, p[1]); if (k <= 0) return wUpper(p);
  return [...wUpper(p).map((e): [number, number] => [e[0], e[1] * (1 - k)]), ...wHead(sub(p, HEAD)).map((e): [number, number] => [e[0], e[1] * k])];
};
/** broad tones in bind space: sun on the outer side and the shoulders, occlusion that bleeds red */
const flesh = (p: V3, n: V3, ao: Ao, sun: number): Col => { const k = ao(p, n), t = 0.075 * sun; return [k ** 0.92 * (1 - t), k * (1 - t * 1.6), k ** 1.05 * (1 - t * 2.3)]; };
const sunny = (p: V3, n: V3): number => smooth(0.1, 0.17, abs(p[0])) * smooth(-0.5, 0.7, n[0] * (p[0] < 0 ? -1 : 1) * 0.8 + n[1] * 0.5);
export function buildBust(g: Geo, ao: Ao): void {
  const i0 = g.idx.length;
  tube(g, { rows: shoulderFan(1.335, 40, 80), seg: 80, field: (x, y, z) => bodyF(x, y, z) + 0.0016 * smooth(1.487, 1.507, y), w: wNeck, color: (p, n) => flesh(p, n, ao, sunny(p, n)), uv: (_p, a, r) => skinUv('bust', (a / (2 * PI) + 0.5) % 1.0001, r / 39), arc: [-PI, PI] });
  g.clip(i0, (p) => { const q = armInv(p[0], p[1], p[2]); return min(q[1] - q[0] * 0.35 + 0.02, 0.112 - abs(p[0])); });
}
export function buildArm(skin: Geo, leather: Geo, ao: Ao, GLOVE: Col, DARK: Col): void {
  const field: Field = (x, y, z) => { const a = armF(x, y, z); if (y < -0.17) return a; const p = armP([x, y, z]); return smin(torsoF(p[0], p[1], p[2]), a, 0.034); };
  const rows: Row[] = []; // starts inside the shoulder, clipped against the bust
  for (let i = 0; i < 16; i++) rows.push({ o: [0, -0.012, 0], u: Z, v: X, n: Y, tilt: (mix(89.5, 6, i / 16) * PI) / 180 });
  for (let i = 0; i <= 58; i++) rows.push({ o: [0, mix(-0.012, -0.535, i / 58), 0], u: Z, v: X });
  const i0 = skin.idx.length;
  tube(skin, { rows, seg: 44, field, w: wArm, xf: armP, xn: armN, rMax: 0.075, color: (p, n) => { const q = armP(p), m = armN(n); return flesh(q, m, ao, sunny(q, m)); }, uv: (p, a) => skinUv('arm', a / (2 * PI), clamp((ARM_Y[0] - p[1]) / (ARM_Y[0] - ARM_Y[1]))) });
  skin.clip(i0, (p) => { const q = armInv(p[0], p[1], p[2]); return max(-q[1] - 0.1, abs(p[0]) - 0.094); }); // the bust carries the rest

  const [hj, i1, i2, f1, f2, t1, t2, fj] = [J.handR, J.idx1R, J.idx2R, J.fin1R, J.fin2R, J.th1R, J.th2R, J.foreR];
  const hp = (p: V3): V3 => armP([p[0], p[1] + WR, p[2]]);
  const wPalm: WeightFn = (p) => {
    const b = smooth(0.045, -0.015, p[1]), k = smooth(-0.078, -0.095, p[1]) * 0.6, th = smooth(0.026, 0.045, p[2]) * smooth(-0.02, -0.04, p[1]);
    return [[fj, 1 - b], [hj, b * (1 - k) * (1 - th)], [p[2] > 0.018 ? i1 : f1, b * k * (1 - th)], [t1, b * th]];
  };
  const palm: Row[] = [{ o: [0, 0.05, 0], u: Z, v: X, r: 0.9 }];
  for (let i = 0; i <= 16; i++) palm.push({ o: [0, mix(0.052, -0.078, i / 16), 0.001], u: Z, v: X });
  for (let i = 1; i <= 3; i++) palm.push({ o: [0, -0.078, 0.001], u: Z, v: X, n: [0, -1, 0], tilt: (mix(0, 88, i / 3) * PI) / 180 });
  const gloveF: Field = (x, y, z) => smin(palmF(x, y, z), armF(x, y + WR, z) + 0.012 * smooth(0, -0.03, y), 0.008) - 0.0013 - 0.0012 * smooth(0.012, 0.03, y);
  tube(leather, { rows: palm, seg: 34, field: gloveF, w: wPalm, xf: hp, xn: armN, ao, color: (p) => { const s = 1 - 0.35 * g2(p[1] + 0.012, 0.003) - 0.3 * g2(abs(p[2]) - 0.017, 0.0022) * smooth(-0.015, -0.03, p[1]) * smooth(0, 0.006, p[0]); return [GLOVE[0] * s, GLOVE[1] * s, GLOVE[2] * s]; }, uv: (p, a) => hide(abs(a - PI) * 0.028, p[1]) });
  const gb: Field = (x, y, z) => { const q = armInv(x, y, z); return gloveF(q[0], q[1] - WR, q[2]); };
  const band = (y: number, width: number, color: Col, geo: Geo, uv?: (x: number, r: number) => [number, number], tilt = 0): void => { strap(geo, gb, Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * PI * 2; return hp([sin(a) * 0.022, y + tilt * cos(a), cos(a) * 0.026]); }), { width, thick: 0.0022, w: () => [[hj, y > 0.03 ? 0.15 : 0.7], [fj, y > 0.03 ? 0.85 : 0.3]], color, closed: true, steps: 1, uv, ao }); };
  band(0.006, 0.013, DARK, leather); band(0.047, 0.01, DARK, leather);
  // knuckle guard
  strap(leather, gb, [[0.02, -0.083, 0.031], [0.024, -0.087, 0.01], [0.024, -0.085, -0.01], [0.02, -0.078, -0.029]].map((p) => hp(p as unknown as V3)), { width: 0.014, thick: 0.0024, w: () => one(hj), color: DARK, steps: 3 });
  const digit = (g: Geo, a: V3, b: V3, c: V3, ra: number, rc: number, j0: number, j1: number, bare: boolean, color: Col): void => {
    // rings along a bent axis: knuckles, soft pads on the palm side, tapered tip with a nail
    const d1 = norm(sub(b, a)), d2 = norm(sub(c, b)), first = g.pos.length / 3, S = bare ? 12 : 10;
    const st: [number, number][] = bare ? [[0.6, 0.93], [0.86, 0.98], [1, 1.05], [1.12, 1], [1.3, 0.93], [1.46, 0.98], [1.54, 1], [1.68, 0.95], [1.82, 0.88], [1.92, 0.7], [1.98, 0.4], [2, 0.03]] : [[0, 1], [0.45, 1], [0.78, 1.01], [0.84, 1.07], [0.9, 1.06], [0.905, 0.86]];
    const ring = (t: number, rr: number, an: number): { p: V3; n: V3 } => {
      const ctr = t <= 1 ? lerp3(a, b, t) : lerp3(b, c, t - 1), dir = norm(lerp3(d1, d2, smooth(0.7, 1.3, t))), rad = mix(ra, rc, t / 2) * rr, e1 = norm(cross(dir, X)), e2 = cross(dir, e1), ca = cos(an), sa = sin(an); // sa < 0: back of the finger
      const pad = bare && sa > 0 ? 1 + 0.1 * sa * (g2(t - 1.74, 0.16) + g2(t - 1.26, 0.14)) : 1, flat = mix(0.96, 0.8, smooth(1.2, 2, t)) * pad;
      return { p: add(add(ctr, e1, rad * ca), e2, rad * sa * flat), n: norm(add(add([0, 0, 0], e1, ca * flat), e2, sa)) };
    };
    const w = (t: number): Weights => { const k = smooth(0.75, 1.25, t); return [[j0, 1 - k], [j1, k]]; };
    st.forEach(([t, rr]) => {
      const dir = norm(lerp3(d1, d2, smooth(0.7, 1.3, t))), cap = t > 1.7 ? (t - 1.7) / 0.3 : 0;
      for (let s = 0; s <= S; s++) {
        const q = ring(t, rr, (s / S) * PI * 2), shade = bare ? 1 - 0.3 * smooth(0.95, 0.7, t) : 1;
        g.vert(hp(q.p), armN(norm(add(q.n, dir, cap * 1.4))), ...(bare ? skinUv('digit', s / S, t / 2) : hide(abs(s / S - 0.5) * 0.05, t * 0.04)), [color[0] * shade, color[1] * shade, color[2] * shade], w(t));
      }
    });
    g.grid(first, st.length, S + 1);
    if (!bare) return;
    const n0 = g.pos.length / 3; // nail plate: slightly proud of the finger, curved both ways
    for (let i = 0; i <= 4; i++) for (let k = 0; k <= 4; k++) {
      const x = k / 2 - 1, t = mix(1.66 + 0.05 * x * x, 2.02 - 0.05 * x * x, i / 4), q = ring(t, mix(0.96, 0.86, i / 4), -PI / 2 + x * 0.92), out = i === 0 || abs(x) === 1 ? -0.0002 : 0.0004;
      g.vert(hp(add(q.p, q.n, out)), armN(q.n), ...skinUv('nail', k / 4, i / 4), i === 4 ? [1.12, 1.16, 1.2] : [1.03, 0.98, 0.99], w(t));
    }
    g.grid(n0, 5, 5);
  };
  for (const f of FINGERS) {
    const a: V3 = [0, f.y + 0.012, f.z * 0.94], b: V3 = [-0.001, f.y - 0.039 * f.l, f.z * 1.04], c: V3 = [-0.0045, f.y - 0.079 * f.l, f.z * 1.05], [j0, j1] = f.idx ? [i1, i2] : [f1, f2];
    digit(skin, a, b, c, f.r, f.r * 0.78, j0, j1, true, [1, 0.97, 0.95]);
    digit(leather, a, b, c, f.r + 0.0013, f.r + 0.001, j0, j1, false, GLOVE);
  }
  digit(skin, TH1, TH2, TH3, 0.0079, 0.0062, t1, t2, true, [1, 0.97, 0.95]);
  digit(leather, lerp3(TH0, TH1, 0.7), lerp3(TH1, TH2, 0.75), TH3, 0.0101, 0.0088, t1, t1, false, GLOVE);
}
// ───────────── boots ─────────────
export interface BootColors { main: Col; dark: Col; sole: Col; lace: Col; brass: Col }
export function buildBoot(g: Geo, metal: Geo, C: BootColors, ao: Ao): void {
  const c = BX, f = bootF, TOP = 0.322;
  const rows: Row[] = [{ o: [c, TOP - 0.03, -0.01], u: Z, v: X, r: 0.88 }, { o: [c, TOP - 0.001, -0.01], u: Z, v: X, r: 0.93 }, { o: [c, TOP + 0.002, -0.01], u: Z, v: X, r: 0.975 }];
  for (let i = 0; i <= 11; i++) rows.push({ o: [c, mix(TOP, 0.17, i / 11), -0.01], u: Z, v: X });
  const P: V3 = [c, 0.17, 0.078];
  for (let i = 1; i <= 10; i++) { const a = (i / 10) * (PI / 2), d: V3 = [0, -sin(a), -cos(a)]; rows.push({ o: add(P, d, mix(0.088, 0.114, i / 10)), u: [0, -d[1], -d[2]], v: X }); }
  for (let i = 1; i <= 6; i++) rows.push({ o: [c, mix(0.056, 0.048, i / 6), mix(0.078, 0.142, i / 6)], u: Y, v: X });
  for (let i = 1; i <= 5; i++) rows.push({ o: [c, 0.047, 0.142], u: Y, v: X, n: Z, tilt: (i / 5) * 1.5 });
  const color = (p: V3): Col => {
    const lx = abs(p[0] - BX), toe = smooth(0.122, 0.127, p[2]), heel = smooth(-0.034, -0.04, p[2]) * smooth(0.128, 0.122, p[1]), tongue = smooth(0.019, 0.014, lx) * smooth(-0.005, 0.01, p[2]) * (1 - toe) * smooth(0.06, 0.07, p[1]);
    const t = max(toe, heel) * 0.7, m = (1 - 0.45 * tongue) * (1 + 0.25 * smooth(0.15, 0.175, p[2]) * smooth(0.05, 0.06, p[1])) * mix(0.72, 1, smooth(0.03, 0.055, p[1]));
    return [mix(C.main[0], C.dark[0], t) * m, mix(C.main[1], C.dark[1], t) * m, mix(C.main[2], C.dark[2], t) * m];
  };
  tube(g, { rows, seg: 52, field: f, w: wLeg, color, ao, uv: (p, a) => hide(abs(((a + PI) % (2 * PI)) - PI) * 0.045, p[2] - p[1]) });
  const face = (y: number, z: number, x: number): V3 => [c + x, y, z], ringAt = (y: number, r: number, tilt = 0): V3[] => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * PI * 2; return [c + sin(a) * r, y + tilt * cos(a), cos(a) * r - 0.012]; });
  strap(g, f, ringAt(TOP - 0.009, 0.05), { width: 0.017, thick: 0.0032, w: wLeg, color: C.dark, closed: true, steps: 1, ao });
  strap(g, f, ringAt(0.128, 0.045, 0.014), { width: 0.015, thick: 0.0034, w: wLeg, color: C.dark, closed: true, steps: 1, ao });
  // toe cap and heel counter seams
  strap(g, f, [[c - 0.036, 0.034, 0.108], [c - 0.026, 0.066, 0.118], [c, 0.078, 0.122], [c + 0.026, 0.066, 0.118], [c + 0.036, 0.034, 0.108]], { width: 0.007, thick: 0.0018, w: wLeg, color: C.dark, steps: 3 });
  for (const s of [-1, 1]) strap(g, f, [[c + s * 0.03, 0.036, -0.014], [c + s * 0.034, 0.08, -0.026], [c + s * 0.024, 0.118, -0.045], [c, 0.128, -0.058]], { width: 0.006, thick: 0.0018, w: wLeg, color: C.dark, steps: 3 });
  // eyelet facings, laces, bow
  const st: [number, number][] = [[0.298, 0.045], [0.272, 0.043], [0.246, 0.04], [0.22, 0.038], [0.194, 0.037], [0.169, 0.041], [0.147, 0.052], [0.127, 0.066], [0.109, 0.082], [0.094, 0.099]];
  for (const s of [-1, 1]) strap(g, f, st.map(([y, z]) => face(y, z, s * 0.0205)), { width: 0.011, thick: 0.0018, w: wLeg, color: C.main, steps: 1 });
  const cord = (pts: V3[], lift = 0.002, steps = 1): void => { strap(g, f, pts, { width: 0.0042, thick: 0.0028, w: wLeg, color: C.lace, steps, lift, uv: (_x, run) => trimOf('rope')(0.5, run) }); };
  for (let i = 0; i < st.length - 1; i++) for (const s of [-1, 1]) { const [y0, z0] = st[i], [y1, z1] = st[i + 1]; cord([face(y0, z0, s * 0.0195), face((y0 + y1) / 2, (z0 + z1) / 2 + 0.004, 0), face(y1, z1, -s * 0.0195)], 0.0025, 1); }
  for (const [y, z] of st) for (const s of [-1, 1]) {
    const p = onto(f, face(y, z, s * 0.0205), 0.0024), n = grad(f, p, 0.003), q = new Quaternion(); Quaternion.FromUnitVectorsToRef(new Vector3(0, 1, 0), new Vector3(n[0], n[1], n[2]), q);
    lathe(metal, Matrix.Compose(Vector3.One(), q, new Vector3(p[0], p[1], p[2])), [[0.0033, -0.001], [0.0031, 0.0014], [0.0012, 0.0016]], 6, C.brass, wLeg(p), [0, 0.2]);
  }
  for (const s of [-1, 1]) { cord([face(0.3, 0.045, 0), face(0.311, 0.05, s * 0.016), face(0.3, 0.05, s * 0.03), face(0.29, 0.05, s * 0.013), face(0.299, 0.046, 0)], 0.0045); cord([face(0.299, 0.045, 0), face(0.285, 0.048, s * 0.012), face(0.262, 0.046, s * 0.021)], 0.004); }
  // sole: welt, heel block and lugs follow the outline of the boot
  const N = 34, O: V3[] = [], first0 = g.pos.length / 3;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * PI * 2, zc = clamp(cos(a) * 0.1 + 0.045, -0.02, 0.13), o: V3 = [c, 0.034, zc], d = norm([sin(a), 0, cos(a) * smooth(0.45, 1, abs(cos(a))) * 1.6]);
    O.push(add(o, d, march(f, o, d, 0.5)));
  }
  const prof: [number, number, number][] = [[0.001, 0.037, 0], [0.0042, 0.036, 0], [0.005, 0.0315, 0], [0.0036, 0.029, 0], [0.0046, 0.0265, 0], [0.0044, 0.017, 1], [0.0034, 0.002, 1], [0.0002, 0, 1], [-0.012, 0, 1]];
  prof.forEach(([off, y, lug], k) => O.forEach((p, i) => {
    const q = O[(i + 1) % N], r = O[(i + N - 1) % N], t = norm(sub(q, r)), n: V3 = t[2] * (p[0] - c) - t[0] * (p[2] - 0.045) > 0 ? [t[2], 0, -t[0]] : [-t[2], 0, t[0]];
    const arch = smooth(-0.005, 0.008, p[2]) * smooth(0.075, 0.045, p[2]), cut = lug && i % 2 === 0 && arch < 0.2 ? 0.003 : 0;
    const v: V3 = [p[0] + n[0] * (off - cut - arch * 0.004 * lug), y + (lug ? arch * 0.0125 : 0), p[2] + n[2] * (off - cut)], nn = norm([n[0], k === 0 ? 1 : k >= 7 ? -1.2 : 0, n[2]]), s = (cut ? 0.55 : 1) * (k === 2 ? 2.2 : 1);
    g.vert(v, nn, ...hide(0, (i / N) * 0.5), [C.sole[0] * s, C.sole[1] * s, C.sole[2] * s], wLeg(v));
  }));
  g.grid(first0, prof.length, N + 1);
  const b0 = g.pos.length / 3;
  for (let i = 0; i <= N; i++) { const p = O[i]; for (const s of [1, 0]) { const v: V3 = [mix(c, p[0], s * 0.86), 0.0015, p[2] * (s ? 0.95 : 1)]; g.vert(v, [0, -1, 0], ...hide(v[0], v[2]), [C.sole[0] * 0.7, C.sole[1] * 0.7, C.sole[2] * 0.7], wLeg(v)); } }
  g.grid(b0, N + 1, 2);
}
