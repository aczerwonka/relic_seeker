// Anatomy of the animals (metres, standing, nose towards +z, paws on y = 0) and the painting of their coats.
import type { Col } from '../NinaSculpt';
import { type Bump, E, G, L, type Prim, type V3 } from './flesh';

/** animals with a coat, all on one four-legged skeleton */
export type FurKind = 'wolf' | 'puma' | 'bear' | 'jaguar' | 'jackal';
/** the rest is modelled in Creatures.ts */
export type BeastKind = FurKind | 'scorpion' | 'mummy' | 'sentinel';
export type Part = 'body' | 'head' | 'jaw' | 'ear' | 'leg' | 'tail' | 'paw';
export interface Species {
  /** joints on the middle line */
  pelvis: V3; spine: V3; chest: V3; neck: V3; head: V3;
  /** right side: hip, knee, hock, pad / shoulder, elbow, wrist, pad */
  hind: readonly V3[]; fore: readonly V3[];
  /** line inside the trunk from the rump into the skull: the skin is measured from it */
  axis: readonly V3[];
  trunk: readonly Prim[]; relief: readonly Bump[];
  /** bones and muscles of the right legs below the trunk */
  hindM: readonly Prim[]; foreM: readonly Prim[];
  // head: relative to its joint
  skull: readonly Prim[]; face: readonly Bump[]; jaw: readonly Prim[]; jawAt: V3;
  /** height of the lips, place of the corner of the mouth, tip of the snout */
  mouth: number; corner: number; snout: number;
  eye: V3; eyeR: number; eyeCol: Col; /** how far the upper lid stays open */ lid: number; /** round or upright pupil */ slit: number; /** place and size */ nose: readonly [number, number, number];
  ear: { at: V3; w: number; h: number; round: number; out: number; back: number; thick: number };
  tail: { at: V3; len: number; r: (t: number) => number; drop: number };
  paw: { w: number; l: number; h: number; claw: number };
  /** half the width of the trunk, for an animal lying on its side */
  wide: number;
  /** length of the coat, size of its hair pattern */
  fur: { body: number; neck: number; belly: number; leg: number; head: number; tail: number; tile: number };
  /** loose tufts that break the outline: how many on the animal, their length and width compared with the coat */
  shag: { n: number; len: number; wide: number};
  tooth: number;
  /** unevenness of the coat */
  tuft: number;
  /** share of black-tipped and pale hairs, darkness of a dark tip, colour of the pale ones */
  grain: { dark: number; light: number; tip: number; pale: Col; /** thickness, length and unevenness of a hair */ fat: number; long: number; vary: number };
  /** tint over the painted coat, tuned in the light of the game */
  dye: Col;
  mark: { dots: number; lip: number; nose: Col; whisker: number };
  /** p on the animal, n its normal, k along the part (ears: 1 inside, 0 outside), q relative to the head joint */
  coat: (part: Part, p: V3, n: V3, k: number, q: V3) => Col;
  gait: { walk: number; trot: number; run: number; stride: readonly [number, number, number]; lift: number };
}

const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
export const sm = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: Col, b: Col, t: number): Col => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** cheap smooth noise for patches of colour */
const patch = (p: V3, f: number, s: number): number => (Math.sin(p[0] * f * 1.3 + p[1] * f + s) + Math.sin(p[2] * f * 0.9 - p[1] * f * 1.7 + s * 2.3) + Math.sin(p[2] * f * 2.1 + p[0] * f * 2.7 + s * 0.7)) / 3;
const spot = (q: V3, c: V3, r: number): number => sm(r, r * 0.35, Math.hypot(Math.abs(q[0]) - c[0], q[1] - c[1], q[2] - c[2]));

/** one function of the place for trunk, legs and head, so no part shows where it begins */
const wolfCoat: Species['coat'] = (part, p, n, k, q) => {
  const black: Col = [0.035, 0.032, 0.03], grey: Col = [0.2, 0.185, 0.165], tan: Col = [0.34, 0.235, 0.14], cream: Col = [0.66, 0.6, 0.5], w = patch(p, 15, 1) * 0.16;
  if (part === 'ear') return k > 0.5 ? [0.34, 0.27, 0.21] : mix(tan, black, 0.45);
  if (part === 'tail') return mix(mix(grey, cream, sm(0.1, -0.8, n[1]) * 0.6), black, sm(0.74, 0.93, k) * 0.9 + sm(0.1, 0.9, n[1]) * 0.5 * (1 - k * 0.6));
  if (part === 'jaw') return mix(cream, grey, 0.1);
  const inner = -Math.sign(p[0]) * n[0], low = sm(0.5, 0.3, p[1]);
  // trunk: black-tipped saddle and shoulder cape, grey flanks, cream belly and chest
  let c = mix(grey, tan, sm(0.65, 0.5, p[1] + w * 0.2) * 0.45);
  c = mix(c, cream, sm(-0.15 + w, -0.75, n[1]) * 0.85 * (1 - low));
  c = mix(c, black, sm(0.0 + w, 0.75 + w, n[1]) * 0.93 * sm(0.58, 0.45, p[2]));
  const cape = Math.exp(-(((p[2] - 0.26 - w * 0.2) / 0.075) ** 2)) * sm(0.52, 0.66, p[1]); c = mix(c, black, cape * 0.6);
  c = mix(c, cream, Math.exp(-(((p[2] - 0.13 - w * 0.25) / 0.05) ** 2)) * sm(0.45, 0.55, p[1]) * sm(0.72, 0.62, p[1]) * 0.35);
  // legs: tawny outside, pale inside and towards the paws, a dark stripe down the front
  c = mix(c, mix(mix(tan, cream, 0.28 + sm(0.3, 0.05, p[1]) * 0.35), black, sm(0.75, 0.98, n[2]) * 0.35 * sm(0.1, 0.2, p[1])), low * 0.9);
  c = mix(c, cream, sm(0.1, 0.8, inner) * 0.6 * low);
  // head: dark forehead and bridge, tawny snout, white cheeks, throat and lips
  const h = sm(-0.09, 0.03, q[2] - Math.max(0, -q[1]) * 0.3); if (h > 0) {
    let f = mix(mix(grey, tan, 0.35), black, sm(0.35, 0.95, n[1]) * 0.55);
    f = mix(f, tan, sm(0.15, 0.2, q[2]) * sm(0.2, 0.7, n[1]) * 0.75);
    f = mix(f, cream, Math.max(sm(0.0, -0.045, q[1] + Math.max(0, q[2] - 0.12) * 0.12), sm(0.16, 0.2, q[2]) * sm(0.6, 0.15, n[1])) * 0.95);
    f = mix(f, cream, spot(q, [0.034, 0.05, 0.125], 0.018) * 0.8);
    f = mix(f, black, spot(q, [0.075, 0.0, 0.07], 0.045) * 0.35);
    c = mix(c, f, h);
  }
  return c;
};
const pumaCoat: Species['coat'] = (part, p, n, k, q) => {
  const back: Col = [0.3, 0.165, 0.08], side: Col = [0.47, 0.3, 0.165], cream: Col = [0.8, 0.7, 0.57], dark: Col = [0.04, 0.028, 0.022], w = patch(p, 9, 4) * 0.12;
  if (part === 'ear') return k > 0.5 ? [0.5, 0.38, 0.29] : mix(side, dark, 0.86);
  if (part === 'tail') return mix(mix(back, side, sm(0.5, -0.6, n[1])), dark, sm(0.82, 0.9, k));
  if (part === 'jaw') return cream;
  const inner = -Math.sign(p[0]) * n[0], low = sm(0.46, 0.28, p[1]);
  let c = mix(side, back, sm(0.05 + w, 0.85, n[1]) * 0.9);
  c = mix(c, cream, sm(-0.25 + w, -0.8, n[1]) * 0.9 * (1 - low));
  c = mix(c, mix(side, cream, 0.12 + sm(0.1, 0.9, inner) * 0.62), low);
  if (part === 'paw') c = mix(c, cream, 0.25);
  // faint bars inside the forelegs
  c = mix(c, back, low * sm(0.55, 0.95, Math.sin(p[1] * 62 + p[2] * 9)) * sm(0, 0.5, Math.abs(n[0])) * 0.3);
  const h = sm(-0.07, 0.03, q[2] - Math.max(0, -q[1]) * 0.3); if (h > 0) {
    let f = mix(side, back, sm(0.2, 0.9, n[1]) * 0.75);
    f = mix(f, cream, sm(-0.012, -0.045, q[1]) * 0.95);
    f = mix(f, cream, spot(q, [0.03, 0.048, 0.125], 0.02) * 0.35); f = mix(f, cream, spot(q, [0.05, -0.012, 0.125], 0.02) * 0.6);
    const muz = sm(0.142, 0.158, q[2]) * sm(0.012, 0.0, q[1]);
    f = mix(f, dark, spot(q, [0.048, -0.012, 0.146], 0.026) * 0.95); f = mix(f, cream, muz * sm(0.05, 0.04, Math.abs(q[0])));
    c = mix(c, f, h);
  }
  return c;
};
const bearCoat: Species['coat'] = (part, p, n, k, q) => {
  const dark: Col = [0.045, 0.028, 0.018], brown: Col = [0.125, 0.074, 0.043], gold: Col = [0.3, 0.185, 0.1], w = patch(p, 6, 2) * 0.22;
  if (part === 'ear') return k > 0.5 ? mix(brown, gold, 0.3) : mix(brown, gold, 0.25);
  if (part === 'tail') return brown;
  if (part === 'jaw') return mix(brown, gold, 0.45);
  const low = sm(0.75, 0.35, p[1]);
  let c = mix(brown, gold, sm(0.1, 0.9, n[1] + w) * 0.55 + Math.exp(-(((p[2] - 0.34) / 0.2) ** 2)) * sm(0.85, 1.1, p[1]) * 0.35);
  c = mix(c, dark, Math.max(sm(0, -0.8, n[1]) * 0.6, low * 0.8));
  const h = sm(-0.12, 0.08, q[2] - Math.max(0, -q[1]) * 0.3); if (h > 0) {
    let f = mix(brown, gold, 0.4 + w * 0.8 + sm(0.3, 0.9, n[1]) * 0.2);
    f = mix(f, dark, spot(q, [0.062, 0.03, 0.235], 0.07) * 0.75);
    f = mix(f, [0.33, 0.225, 0.14], sm(0.235, 0.31, q[2]) * 0.85);
    c = mix(c, f, h);
  }
  return c;
};

/** bones of a leg: radii at both ends of the three segments, then the muscles */
const leg = (j: readonly V3[], r: readonly (readonly [number, number])[], flat: number, k: number, ...more: Prim[]): Prim[] => [...r.map((e, i) => L(j[i], j[i + 1], e[0], e[1], k, i ? mix1(flat, 1, 0.5) : flat)), ...more];
const mix1 = (a: number, b: number, t: number): number => a + (b - a) * t;

const wolfHind: V3[] = [[0.085, 0.585, -0.36], [0.1, 0.42, -0.25], [0.09, 0.215, -0.475], [0.09, 0.035, -0.435]], wolfFore: V3[] = [[0.085, 0.57, 0.3], [0.097, 0.415, 0.2], [0.088, 0.15, 0.24], [0.088, 0.035, 0.265]];
const pumaHind: V3[] = [[0.085, 0.57, -0.42], [0.105, 0.38, -0.28], [0.095, 0.2, -0.53], [0.095, 0.03, -0.475]], pumaFore: V3[] = [[0.082, 0.55, 0.3], [0.1, 0.385, 0.18], [0.09, 0.12, 0.245], [0.09, 0.03, 0.28]];
const bearHind: V3[] = [[0.17, 0.74, -0.54], [0.205, 0.44, -0.37], [0.195, 0.15, -0.61], [0.195, 0.06, -0.5]], bearFore: V3[] = [[0.17, 0.77, 0.4], [0.21, 0.49, 0.28], [0.21, 0.14, 0.35], [0.21, 0.06, 0.41]];

const FIRST: Record<'wolf' | 'puma' | 'bear', Species> = {
  wolf: {
    pelvis: [0, 0.645, -0.34], spine: [0, 0.65, -0.05], chest: [0, 0.645, 0.17], neck: [0, 0.685, 0.35], head: [0, 0.815, 0.545],
    hind: wolfHind, fore: wolfFore,
    axis: [[0, 0.625, -0.42], [0, 0.625, -0.2], [0, 0.6, 0.05], [0, 0.62, 0.25], [0, 0.7, 0.4], [0, 0.79, 0.52], [0, 0.835, 0.61]],
    trunk: [
      E([0, 0.575, 0.13], [0.128, 0.185, 0.27], 0.06, -0.1), L([0, 0.665, -0.34], [0, 0.675, 0.24], 0.078, 0.1, 0.08), E([0, 0.605, -0.15], [0.098, 0.1, 0.24], 0.06, -0.12), E([0, 0.625, -0.37], [0.108, 0.1, 0.13], 0.06, -0.25),
      E([0, 0.575, 0.33], [0.1, 0.145, 0.11], 0.07), L([0, 0.665, 0.29], [0, 0.8, 0.52], 0.142, 0.106, 0.08), E([0, 0.69, 0.42], [0.142, 0.16, 0.135], 0.08, 0.4), E([0, 0.75, 0.5], [0.135, 0.12, 0.08], 0.06, 0.5),
      E([0.078, 0.655, 0.25], [0.05, 0.12, 0.075], 0.045, 0.35), E([0.092, 0.53, 0.235], [0.052, 0.1, 0.085], 0.045), E([0.085, 0.53, -0.325], [0.062, 0.145, 0.115], 0.055, -0.3),
    ],
    relief: [G([0.12, 0.6, 0.12], [0.05, 0.09, 0.045], -0.008), G([0.1, 0.62, -0.22], [0.05, 0.06, 0.06], -0.012), G([0, 0.78, 0.22], [0.05, 0.04, 0.09], 0.012)],
    hindM: leg(wolfHind, [[0.08, 0.056], [0.05, 0.025], [0.026, 0.028]], 0.8, 0.03, E([0.093, 0.34, -0.335], [0.034, 0.075, 0.05], 0.03, 0.75), E([0.09, 0.222, -0.492], [0.018, 0.024, 0.018], 0.02)),
    foreM: leg(wolfFore, [[0.066, 0.05], [0.044, 0.03], [0.03, 0.032]], 0.85, 0.03, E([0.097, 0.43, 0.165], [0.03, 0.045, 0.04], 0.03), E([0.095, 0.34, 0.215], [0.033, 0.08, 0.042], 0.03)),
    skull: [
      E([0, 0.018, 0.05], [0.078, 0.07, 0.1], 0.04), E([0, 0.036, 0.1], [0.056, 0.04, 0.062], 0.035), E([0.058, -0.012, 0.09], [0.034, 0.036, 0.07], 0.035), E([0.082, -0.03, 0.03], [0.05, 0.075, 0.05], 0.05, 0.3),
      L([0, -0.004, 0.12], [0, -0.013, 0.26], 0.053, 0.035, 0.04), L([0, 0.02, 0.13], [0, 0.004, 0.274], 0.032, 0.021, 0.03), E([0.018, -0.02, 0.254], [0.023, 0.026, 0.038], 0.02), E([0, -0.055, 0.06], [0.075, 0.05, 0.08], 0.05),
    ],
    face: [G([0.05, 0.022, 0.138], [0.016, 0.012, 0.02], -0.008), G([0.042, 0.047, 0.125], [0.022, 0.01, 0.02], 0.0075), G([0, 0.05, 0.125], [0.012, 0.03, 0.05], -0.006), G([0.05, -0.004, 0.17], [0.02, 0.016, 0.04], -0.005), G([0.064, 0.0, 0.115], [0.02, 0.012, 0.03], 0.005)],
    jaw: [L([0.036, -0.052, 0.07], [0.013, -0.056, 0.246], 0.027, 0.018, 0.02), E([0, -0.054, 0.236], [0.029, 0.022, 0.032], 0.02), E([0, -0.058, 0.13], [0.04, 0.02, 0.08], 0.02)], jawAt: [0, -0.035, 0.06],
    mouth: -0.037, corner: 0.115, snout: 0.297,
    eye: [0.049, 0.025, 0.14], eyeR: 0.0142, eyeCol: [0.95, 0.55, 0.09], lid: 0.2, slit: 1, nose: [0.287, 0.001, 0.0185],
    ear: { at: [0.056, 0.066, 0.025], w: 0.043, h: 0.112, round: 0.72, out: 0.3, back: 0.05, thick: 0.007 },
    tail: { at: [0, 0.64, -0.455], len: 0.5, r: (t) => 0.026 + 0.04 * Math.sin(Math.PI * Math.min(1, t * 0.78 + 0.1)) * (1 - sm(0.75, 1, t) * 0.85), drop: 1.0 },
    paw: { w: 0.049, l: 0.074, h: 0.048, claw: 0.018 }, wide: 0.135,
    fur: { body: 0.03, neck: 0.055, belly: 0.04, leg: 0.012, head: 0.014, tail: 0.05, tile: 0.12 }, shag: { n: 3600, len: 1.5, wide: 0.4 },
    tooth: 0.023, tuft: 0.5, coat: wolfCoat, dye: [0.66, 0.66, 0.67],
    grain: { dark: 0.24, light: 0.22, tip: 0.3, pale: [0.72, 0.65, 0.53], fat: 0.9, long: 0.9, vary: 0.8 }, mark: { dots: 0.5, lip: 0.9, nose: [0.018, 0.016, 0.016], whisker: 0.7 },
    gait: { walk: 1.4, trot: 3.2, run: 7.2, stride: [1.0, 1.5, 2.7], lift: 0.09 },
  },
  puma: {
    pelvis: [0, 0.6, -0.41], spine: [0, 0.605, -0.08], chest: [0, 0.6, 0.18], neck: [0, 0.62, 0.38], head: [0, 0.7, 0.545],
    hind: pumaHind, fore: pumaFore,
    axis: [[0, 0.585, -0.49], [0, 0.58, -0.27], [0, 0.56, 0], [0, 0.565, 0.24], [0, 0.625, 0.4], [0, 0.69, 0.52], [0, 0.715, 0.6]],
    trunk: [
      E([0, 0.55, 0.12], [0.125, 0.155, 0.3], 0.06, -0.06), L([0, 0.625, -0.4], [0, 0.615, 0.24], 0.082, 0.088, 0.08), E([0, 0.545, -0.16], [0.104, 0.115, 0.27], 0.06, -0.04), E([0, 0.6, -0.42], [0.112, 0.1, 0.145], 0.06, -0.2), E([0, 0.465, -0.2], [0.05, 0.045, 0.14], 0.06, -0.12),
      E([0, 0.545, 0.33], [0.1, 0.125, 0.105], 0.07), L([0, 0.6, 0.29], [0, 0.69, 0.53], 0.118, 0.088, 0.07), E([0, 0.635, 0.45], [0.096, 0.1, 0.1], 0.06, 0.4),
      E([0.07, 0.65, 0.26], [0.036, 0.105, 0.07], 0.03, 0.35), E([0.1, 0.52, 0.235], [0.05, 0.105, 0.09], 0.04), E([0.092, 0.515, -0.385], [0.064, 0.155, 0.13], 0.045, -0.3),
    ],
    relief: [G([0.115, 0.58, 0.12], [0.05, 0.1, 0.045], -0.01), G([0.1, 0.6, -0.24], [0.05, 0.07, 0.07], -0.014), G([0, 0.725, 0.25], [0.022, 0.05, 0.08], -0.012), G([0.105, 0.56, 0.03], [0.05, 0.12, 0.02], 0.003), G([0.105, 0.56, -0.04], [0.05, 0.11, 0.02], 0.003), G([0.1, 0.59, 0.36], [0.05, 0.1, 0.03], -0.007)],
    hindM: leg(pumaHind, [[0.09, 0.062], [0.056, 0.032], [0.034, 0.036]], 0.8, 0.03, E([0.098, 0.32, -0.37], [0.042, 0.09, 0.056], 0.03, 0.75), E([0.095, 0.21, -0.547], [0.022, 0.028, 0.02], 0.02)),
    foreM: leg(pumaFore, [[0.072, 0.056], [0.05, 0.038], [0.038, 0.04]], 0.88, 0.03, E([0.1, 0.405, 0.15], [0.034, 0.05, 0.045], 0.03), E([0.1, 0.31, 0.205], [0.042, 0.09, 0.05], 0.03)),
    skull: [
      E([0, 0.02, 0.055], [0.076, 0.066, 0.085], 0.035), E([0, 0.032, 0.1], [0.05, 0.036, 0.045], 0.03), E([0.05, -0.006, 0.085], [0.036, 0.036, 0.05], 0.03), E([0.046, -0.042, 0.05], [0.042, 0.042, 0.06], 0.04),
      E([0, -0.012, 0.145], [0.044, 0.034, 0.05], 0.03), L([0, 0.026, 0.11], [0, 0.008, 0.178], 0.024, 0.017, 0.025), E([0.022, -0.019, 0.172], [0.027, 0.023, 0.028], 0.014), E([0, -0.045, 0.03], [0.066, 0.05, 0.08], 0.05),
    ],
    face: [G([0.044, 0.024, 0.13], [0.018, 0.014, 0.018], -0.0085), G([0.036, 0.046, 0.12], [0.022, 0.009, 0.02], 0.006), G([0, 0.055, 0.12], [0.012, 0.03, 0.04], -0.004), G([0.055, -0.002, 0.112], [0.018, 0.012, 0.022], 0.006), G([0, -0.028, 0.2], [0.004, 0.018, 0.03], -0.006), G([0.05, -0.004, 0.158], [0.012, 0.016, 0.014], -0.004)],
    jaw: [L([0.036, -0.054, 0.05], [0.014, -0.055, 0.165], 0.026, 0.017, 0.02), E([0, -0.052, 0.163], [0.033, 0.025, 0.027], 0.02), E([0, -0.058, 0.1], [0.042, 0.02, 0.06], 0.02)], jawAt: [0, -0.034, 0.045],
    mouth: -0.036, corner: 0.09, snout: 0.203,
    eye: [0.044, 0.024, 0.133], eyeR: 0.0125, eyeCol: [0.6, 0.5, 0.16], lid: 0.02, slit: 1, nose: [0.194, -0.001, 0.0155],
    ear: { at: [0.056, 0.064, 0.02], w: 0.037, h: 0.066, round: 0.2, out: 0.5, back: 0.05, thick: 0.007 },
    tail: { at: [0, 0.605, -0.53], len: 0.86, r: (t) => 0.034 - 0.008 * t + 0.007 * sm(0.7, 0.9, t), drop: 0.95 },
    paw: { w: 0.056, l: 0.076, h: 0.052, claw: 0.013 }, wide: 0.13,
    fur: { body: 0.011, neck: 0.013, belly: 0.018, leg: 0.007, head: 0.007, tail: 0.013, tile: 0.1 }, shag: { n: 1000, len: 1.35, wide: 0.7 },
    tooth: 0.025, tuft: 0.2, coat: pumaCoat, dye: [0.8, 0.73, 0.65],
    grain: { dark: 0.1, light: 0.2, tip: 0.55, pale: [0.85, 0.68, 0.46], fat: 0.72, long: 0.8, vary: 0.36 }, mark: { dots: 0.8, lip: 0.55, nose: [0.24, 0.095, 0.08], whisker: 1.4 },
    gait: { walk: 1.3, trot: 3, run: 8, stride: [1.05, 1.6, 2.9], lift: 0.09 },
  },
  bear: {
    pelvis: [0, 0.83, -0.52], spine: [0, 0.86, -0.1], chest: [0, 0.86, 0.24], neck: [0, 0.88, 0.52], head: [0, 0.89, 0.78],
    hind: bearHind, fore: bearFore,
    axis: [[0, 0.79, -0.62], [0, 0.79, -0.35], [0, 0.79, 0], [0, 0.82, 0.3], [0, 0.85, 0.55], [0, 0.885, 0.75], [0, 0.89, 0.9]],
    trunk: [
      E([0, 0.77, 0.12], [0.29, 0.32, 0.46], 0.12), L([0, 0.87, -0.5], [0, 0.89, 0.15], 0.215, 0.23, 0.15), E([0, 0.735, -0.25], [0.28, 0.3, 0.4], 0.12), E([0, 0.8, -0.58], [0.25, 0.25, 0.25], 0.12), E([0, 1.03, 0.31], [0.15, 0.19, 0.24], 0.16),
      E([0, 0.76, 0.5], [0.21, 0.25, 0.18], 0.12), L([0, 0.89, 0.42], [0, 0.89, 0.8], 0.265, 0.2, 0.14), E([0, 0.81, 0.68], [0.2, 0.19, 0.18], 0.1, 0.15),
      E([0.165, 0.94, 0.34], [0.09, 0.21, 0.15], 0.09, 0.3), E([0.2, 0.68, 0.36], [0.105, 0.2, 0.16], 0.08), E([0.18, 0.66, -0.55], [0.125, 0.25, 0.21], 0.1, -0.2),
    ],
    relief: [G([0.27, 0.8, 0.1], [0.1, 0.18, 0.09], -0.02), G([0.25, 0.86, -0.28], [0.1, 0.12, 0.12], -0.025), G([0, 1.17, 0.08], [0.16, 0.08, 0.12], -0.025)],
    hindM: leg(bearHind, [[0.17, 0.14], [0.13, 0.095], [0.09, 0.095]], 0.85, 0.06, E([0.2, 0.33, -0.48], [0.09, 0.14, 0.1], 0.06, 0.6)),
    foreM: leg(bearFore, [[0.155, 0.13], [0.125, 0.1], [0.098, 0.105]], 0.92, 0.06, E([0.21, 0.5, 0.23], [0.08, 0.1, 0.09], 0.06), E([0.212, 0.36, 0.3], [0.112, 0.16, 0.115], 0.06)),
    skull: [
      E([0, 0.025, 0.1], [0.15, 0.13, 0.17], 0.07), E([0, 0.06, 0.17], [0.1, 0.07, 0.09], 0.06), E([0.1, -0.015, 0.16], [0.07, 0.07, 0.1], 0.06), E([0.115, -0.05, 0.05], [0.09, 0.115, 0.11], 0.08),
      L([0, -0.015, 0.22], [0, -0.03, 0.375], 0.082, 0.056, 0.06), L([0, 0.036, 0.22], [0, 0.014, 0.395], 0.05, 0.034, 0.05), E([0.03, -0.046, 0.365], [0.036, 0.036, 0.052], 0.03), E([0, -0.09, 0.08], [0.13, 0.09, 0.14], 0.08),
    ],
    face: [G([0.068, 0.034, 0.262], [0.024, 0.02, 0.026], -0.011), G([0.062, 0.068, 0.24], [0.034, 0.017, 0.032], 0.012), G([0, 0.1, 0.23], [0.02, 0.05, 0.07], -0.007), G([0.075, -0.01, 0.285], [0.03, 0.03, 0.05], -0.01), G([0, -0.05, 0.44], [0.005, 0.03, 0.04], -0.007)],
    jaw: [L([0.065, -0.095, 0.13], [0.022, -0.096, 0.35], 0.045, 0.028, 0.035), E([0, -0.092, 0.345], [0.05, 0.037, 0.05], 0.03), E([0, -0.1, 0.22], [0.07, 0.035, 0.12], 0.03)], jawAt: [0, -0.06, 0.12],
    mouth: -0.067, corner: 0.195, snout: 0.425,
    eye: [0.066, 0.037, 0.267], eyeR: 0.0175, eyeCol: [0.5, 0.25, 0.07], lid: 0.2, slit: 1, nose: [0.41, 0.002, 0.034],
    ear: { at: [0.112, 0.145, 0.075], w: 0.064, h: 0.115, round: 0.05, out: 0.55, back: 0.02, thick: 0.016 },
    tail: { at: [0, 0.86, -0.79], len: 0.1, r: (t) => 0.045 * (1 - t * 0.5), drop: 0.9 },
    paw: { w: 0.112, l: 0.17, h: 0.088, claw: 0.065 }, wide: 0.29,
    fur: { body: 0.055, neck: 0.07, belly: 0.07, leg: 0.04, head: 0.024, tail: 0.05, tile: 0.18 }, shag: { n: 4200, len: 1.35, wide: 0.38 },
    tooth: 0.037, tuft: 0.6, coat: bearCoat, dye: [0.5, 0.44, 0.39],
    grain: { dark: 0.2, light: 0.28, tip: 0.4, pale: [0.55, 0.36, 0.19], fat: 0.9, long: 1, vary: 0.8 }, mark: { dots: 0.2, lip: 0.8, nose: [0.016, 0.014, 0.014], whisker: 0 },
    gait: { walk: 1.3, trot: 3, run: 6.6, stride: [1.35, 1.9, 2.9], lift: 0.12 },
  },
};
/** golden coat with rosettes: broken dark rings round a browner middle on the trunk, full spots on head and legs, bars on the belly */
const cell = (i: number, j: number, k: number): number => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5; return v - Math.floor(v); };
/** nearest of the jittered points on a plane: distance, direction, a number of its own */
const nearest = (u: number, v: number, size: number): [number, number, number] => {
  const a = u / size, b = v / (size * 0.88), out: [number, number, number] = [9, 0, 0];
  for (let j = Math.floor(b) - 1; j <= Math.floor(b) + 1; j++) for (let i = Math.floor(a) - 1; i <= Math.floor(a) + 1; i++) {
    const x = i + 0.5 + ((j & 1) - 0.5) * 0.5 + (cell(i, j, 1) - 0.5) * 0.42 - a, y = (j + 0.5 + (cell(i, j, 2) - 0.5) * 0.4 - b) * 0.88, d = Math.hypot(x, y); if (d < out[0]) { out[0] = d; out[1] = Math.atan2(y, x); out[2] = cell(i, j, 3); }
  }
  return out;
};
const jaguarCoat: Species['coat'] = (part, p, n, k, q) => {
  const back: Col = [0.46, 0.235, 0.075], side: Col = [0.62, 0.37, 0.14], cream: Col = [0.82, 0.72, 0.56], dark: Col = [0.018, 0.013, 0.011], w = patch(p, 9, 4) * 0.12;
  if (part === 'ear') return k > 0.5 ? [0.5, 0.38, 0.28] : mix(dark, cream, 0.12);
  if (part === 'jaw') return cream;
  if (part === 'tail') { const c = mix(mix(back, side, sm(0.5, -0.6, n[1])), cream, sm(0.72, 0.8, k) * 0.7), r = nearest(k * 0.62, Math.atan2(n[0], n[1]) * 0.035, 0.055); return mix(c, dark, Math.max(sm(0.36, 0.26, r[0]) * sm(0.75, 0.62, k), sm(0.2, 0.5, Math.sin(k * 74)) * sm(0.62, 0.7, k), sm(0.94, 0.97, k))); }
  const x = Math.abs(p[0]), inner = -Math.sign(p[0]) * n[0], low = sm(0.4, 0.26, p[1]), H = sm(-0.05, 0.03, q[2] - Math.max(0, -q[1]) * 0.3);
  let c = mix(side, back, sm(0.05 + w, 0.85, n[1]) * 0.9);
  c = mix(c, cream, sm(-0.25 + w, -0.8, n[1]) * 0.92 * (1 - low));
  c = mix(c, mix(side, cream, 0.1 + sm(0.1, 0.9, inner) * 0.6), low);
  const v = Math.atan2(x, p[1] - 0.44) * 0.155, limb = sm(0.42, 0.33, p[1]), neck = sm(0.3, 0.4, p[2]);
  if (H < 1) {
    const r = nearest(p[2] + 0.02 * patch(p, 14, 2), v, 0.122), R = 0.37 + 0.07 * (r[2] - 0.5), gap = 0.6 + 0.5 * Math.sin(r[1] * (r[2] > 0.4 ? 4 : 3) + r[2] * 20), ring = sm(0.105, 0.06, Math.abs(r[0] - R)) * sm(0.05, 0.35, gap), dot = r[2] > 0.45 ? sm(0.085, 0.05, r[0]) : 0;
    const f = nearest(p[2] * 1.05 + p[1] * 0.2, p[1] * 0.9 + p[0] * 0.5, 0.058), full = sm(0.4, 0.3, f[0]), line = sm(0.013, 0.007, x) * sm(0.5, 0.8, n[1]) * sm(-0.35, 0.1, Math.sin(p[2] * 46));
    const body = (1 - limb) * (1 - neck);
    c = mix(c, [back[0] * 0.72, back[1] * 0.62, back[2] * 0.55], sm(R, R - 0.1, r[0]) * 0.6 * body * sm(-0.5, 0, n[1]));
    c = mix(c, dark, Math.max(Math.max(ring, dot) * body, full * (1 - body), line * (1 - neck)) * 0.96);
  }
  if (H > 0) {
    let f = mix(side, back, sm(0.2, 0.9, n[1]) * 0.75);
    f = mix(f, cream, sm(-0.012, -0.05, q[1]) * 0.95);
    f = mix(f, cream, spot(q, [0.036, 0.052, 0.145], 0.02) * 0.6); f = mix(f, cream, spot(q, [0.06, -0.012, 0.14], 0.022) * 0.6);
    const e = nearest(q[2] * 1.1 + 0.3, Math.atan2(Math.abs(q[0]), q[1] + 0.03) * 0.09, 0.03); f = mix(f, dark, sm(0.36, 0.24, e[0]) * sm(0.13, 0.1, q[2]) * 0.92);
    const muz = sm(0.16, 0.175, q[2]) * sm(0.012, 0.0, q[1]);
    f = mix(f, dark, spot(q, [0.06, -0.018, 0.158], 0.024) * 0.8); f = mix(f, cream, muz * sm(0.06, 0.05, Math.abs(q[0])));
    c = mix(c, f, H);
  }
  return c;
};
const jackalCoat: Species['coat'] = (part, p, n, k, q) => {
  const black: Col = [0.028, 0.024, 0.021], sand: Col = [0.56, 0.36, 0.175], rust: Col = [0.47, 0.235, 0.085], cream: Col = [0.8, 0.68, 0.5], w = patch(p, 17, 3) * 0.14;
  if (part === 'ear') return k > 0.5 ? [0.6, 0.44, 0.31] : mix(rust, black, 0.12);
  if (part === 'tail') return mix(mix(mix(sand, cream, sm(0.1, -0.8, n[1]) * 0.5), black, sm(0.1, 0.9, n[1]) * 0.35 * (1 - k)), black, sm(0.66, 0.84, k) * 0.95);
  if (part === 'jaw') return cream;
  const inner = -Math.sign(p[0]) * n[0], low = sm(0.42, 0.18, p[1]);
  let c = mix(sand, cream, sm(-0.1 + w, -0.7, n[1]) * 0.85 * (1 - low));
  // the saddle hangs down the flanks like a cloth, with a pale seam below
  const edge = 0.505 + w * 0.12 + 0.03 * Math.cos((p[2] + 0.02) * 9), cloth = sm(edge - 0.015, edge + 0.02, p[1]) * sm(0.36, 0.25, p[2] + w * 0.2) * sm(-0.46, -0.34, p[2]);
  c = mix(c, cream, Math.exp(-(((p[1] - edge + 0.035) / 0.02) ** 2)) * 0.4 * sm(0.3, 0.2, p[2]) * (1 - low)); c = mix(c, mix(black, [0.42, 0.38, 0.33], sm(0.35, 0.9, Math.sin(p[2] * 120 + p[1] * 40 + w * 30)) * 0.4), cloth * 0.93);
  c = mix(c, mix(rust, cream, sm(0.1, 0.9, inner) * 0.7 + sm(0.14, 0.02, p[1]) * 0.25), low);
  const h = sm(-0.07, 0.03, q[2] - Math.max(0, -q[1]) * 0.3); if (h > 0) {
    let f = mix(sand, rust, sm(0.1, 0.9, n[1]) * 0.65 + sm(0.13, 0.19, q[2]) * 0.3);
    f = mix(f, cream, Math.max(sm(0.0, -0.035, q[1]), sm(0.15, 0.19, q[2]) * sm(0.55, 0.1, n[1])) * 0.95); f = mix(f, black, spot(q, [0.03, 0.045, 0.1], 0.016) * 0.4);
    c = mix(c, f, h);
  }
  return c;
};
/** another animal from the same bones: places and thicknesses of trunk, legs and head are scaled on their own */
interface Reshape { at: V3; fat: V3; /** legs */ limb: number; skull: V3 }
function reshape(s: Species, o: Reshape): Species {
  const by = (p: V3, k: V3): V3 => [p[0] * k[0], p[1] * k[1], p[2] * k[2]], mid = (k: V3): number => Math.cbrt(k[0] * k[1] * k[2]);
  const prim = (at: V3, fat: V3) => (p: Prim): Prim => ('e' in p ? { ...p, e: by(p.e, at), r: by(p.r, fat), k: p.k * mid(fat) } : { ...p, a: by(p.a, at), b: by(p.b, at), ra: p.ra * mid(fat), rb: p.rb * mid(fat), k: p.k * mid(fat) });
  const bump = (at: V3, fat: V3) => (b: Bump): Bump => ({ c: by(b.c, at), r: by(b.r, fat), amp: b.amp * mid(fat) }), P = (p: V3): V3 => by(p, o.at), S = (p: V3): V3 => by(p, o.skull), L3: V3 = [o.limb, o.at[1], o.limb], h = mid(o.skull);
  return {
    ...s, pelvis: P(s.pelvis), spine: P(s.spine), chest: P(s.chest), neck: P(s.neck), head: P(s.head), hind: s.hind.map(P), fore: s.fore.map(P), axis: s.axis.map(P),
    trunk: s.trunk.map(prim(o.at, o.fat)), relief: s.relief.map(bump(o.at, o.fat)), hindM: s.hindM.map(prim(o.at, L3)), foreM: s.foreM.map(prim(o.at, L3)),
    skull: s.skull.map(prim(o.skull, o.skull)), face: s.face.map(bump(o.skull, o.skull)), jaw: s.jaw.map(prim(o.skull, o.skull)), jawAt: S(s.jawAt), mouth: s.mouth * o.skull[1], corner: s.corner * o.skull[2], snout: s.snout * o.skull[2],
    eye: S(s.eye), nose: [s.nose[0] * o.skull[2], s.nose[1] * o.skull[1], s.nose[2] * h], ear: { ...s.ear, at: S(s.ear.at) }, tail: { ...s.tail, at: P(s.tail.at) }, wide: s.wide * o.fat[0],
  };
}
/** heavy shoulders on short legs, the broadest head of all cats */
const jaguar: Species = {
  ...reshape(FIRST.puma, { at: [1.16, 0.9, 0.95], fat: [1.26, 1.1, 1.04], limb: 1.2, skull: [1.32, 1.18, 1.14] }), eyeR: 0.0132, eyeCol: [0.82, 0.56, 0.12], lid: 0.12,
  tooth: 0.032, coat: jaguarCoat, dye: [0.82, 0.76, 0.68], paw: { w: 0.066, l: 0.084, h: 0.058, claw: 0.015 }, gait: { walk: 1.3, trot: 3, run: 8, stride: [0.98, 1.5, 2.75], lift: 0.085 },
};
jaguar.ear = { ...jaguar.ear, w: 0.04, h: 0.06, out: 0.62 }; jaguar.tail = { ...jaguar.tail, len: 0.62, r: (t) => 0.038 - 0.008 * t }; jaguar.fur = { ...jaguar.fur, tile: 0.1 };
/** a light runner of the desert: thin trunk on long legs, a fox's muzzle, ears like sails */
const jackal: Species = {
  ...reshape(FIRST.wolf, { at: [0.76, 0.86, 0.78], fat: [0.66, 0.66, 0.76], limb: 0.72, skull: [0.76, 0.76, 0.86] }), eyeR: 0.0122, eyeCol: [0.85, 0.5, 0.1],
  tooth: 0.017, coat: jackalCoat, dye: [0.78, 0.74, 0.7], paw: { w: 0.036, l: 0.058, h: 0.036, claw: 0.012 }, gait: { walk: 1.4, trot: 3.1, run: 7.4, stride: [0.86, 1.3, 2.35], lift: 0.08 },
};
jackal.ear = { ...jackal.ear, w: 0.046, h: 0.165, round: 0.8, out: 0.2, back: 0.02, thick: 0.006 }; jackal.tail = { ...jackal.tail, len: 0.36, r: (t) => 0.02 + 0.032 * Math.sin(Math.PI * Math.min(1, t * 0.78 + 0.1)) * (1 - sm(0.75, 1, t) * 0.8) };
jackal.fur = { body: 0.018, neck: 0.028, belly: 0.02, leg: 0.007, head: 0.008, tail: 0.036, tile: 0.1 }; jackal.shag = { n: 2200, len: 1.35, wide: 0.42 };
export const SPECIES: Record<FurKind, Species> = { ...FIRST, jaguar, jackal };
