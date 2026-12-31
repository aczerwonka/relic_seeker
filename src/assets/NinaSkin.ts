// Skin of Nina: a painted atlas (blood, tan, veins, scratches, dust) and a cheap subsurface response on top of PBR.
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { type MapSet, Patch, empty, every2, noise } from './NinaCloth';
import { mulberry32 } from './NinaMaterials';

/** Light wraps round the form, red furthest, so the terminator is soft and warm; a faint velvet rim replaces the plastic edge. */
export class SkinPlugin extends MaterialPluginBase {
  constructor(m: PBRMaterial) { super(m, 'NinaSkin', 190, {}, true, true); }
  override getClassName(): string { return 'NinaSkinPlugin'; }
  override getCustomCode(type: string): Record<string, string> | null {
    return type !== 'fragment' ? null : {
      // point, spot and sun light all pass through this one line of the direct lighting include
      '!return diffuseTerm\\*info\\.attenuation\\*info\\.NdotL\\*lightColor;': `
        vec3 csW = vec3(0.2, 0.125, 0.095);
        vec3 csN = clamp((vec3(info.NdotLUnclamped) + csW) / ((1.0 + csW) * (1.0 + csW)), 0.0, 1.0);
        return diffuseTerm*info.attenuation*csN*lightColor;`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        float csL = dot(finalDiffuse, vec3(0.35, 0.45, 0.2)) / max(dot(surfaceAlbedo, vec3(0.35, 0.45, 0.2)), 0.02);
        float csF = pow(1.0 - clamp(dot(normalW, viewDirectionW), 0.0, 1.0), 3.0);
        finalDiffuse += surfaceAlbedo * vec3(0.95, 0.62, 0.48) * csF * csL * 0.2;
      `,
    };
  }
}

/** rectangles of the skin atlas [u0, v0, u1, v1]; within each one u runs round the limb and v along it */
export const SKIN = { leg: [0, 0, 0.56, 0.74], arm: [0.565, 0, 0.93, 0.74], bust: [0, 0.75, 1, 1], digit: [0.935, 0, 1, 0.5], nail: [0.935, 0.51, 1, 0.74] } as const;
/** heights covered by the leg and arm (arm-local) patches, top first */
export const LEG_Y = [0.79, 0.38] as const, ARM_Y = [0.04, -0.54] as const;
export const skinUv = (k: keyof typeof SKIN, u: number, v: number): [number, number] => {
  const [a, b, c, d] = SKIN[k], g = 0.006; return [a + g + (c - a - 2 * g) * u, b + g + (d - b - 2 * g) * v];
};
/** sRGB skin without blood or tan; the painted face starts from the same tone */
export const SKIN_BASE = [0.845, 0.65, 0.542] as const;

export function skinAtlas(S: number): MapSet {
  const set = empty(S, S); set.orm = new Uint8Array(S * S * 4);
  const r = mulberry32(601), n1 = every2(noise(5, 6, 602)), n2 = every2(noise(19, 22, 603)), n3 = noise(80, 90, 604), n4 = noise(170, 190, 605);
  /** blood and dust are painted as heights of a second patch so the same strokes serve both */
  const part = (k: keyof typeof SKIN, mx: number, my: number, paint: (h: Patch, blood: Patch, dust: Patch) => void, gloss = 0): void => {
    const [u0, v0, u1, v1] = SKIN[k], x0 = Math.round(u0 * S), y0 = Math.round(v0 * S), w = Math.round(u1 * S) - x0, hh = Math.round(v1 * S) - y0, h = new Patch(w, hh, mx, my), b = new Patch(w, hh, mx, my), d = new Patch(w, hh, mx, my), H = h.H, N2 = new Float32Array(w * hh), N3 = new Float32Array(w * hh), N4 = new Float32Array(w * hh);
    paint(h, b, d);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const u = x / w, v = y / hh, i = y * w + x; H[i] += 0.00016 * (N3[i] = n3(u, v) - 0.5) + 0.00009 * (N4[i] = n4(u, v) - 0.5) + 0.0004 * (N2[i] = n2(u, v, x) - 0.5); }
    const sx = (w / mx) * 0.5, sy = (hh / my) * 0.5;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, u = x / w, v = y / hh, o = ((y + y0) * S + x + x0) * 4, xr = y * w + ((x + 1) % w), xl = y * w + ((x + w - 1) % w), dx = (H[xr] - H[xl]) * sx, dy = (H[Math.min(hh - 1, y + 1) * w + x] - H[Math.max(0, y - 1) * w + x]) * sy, l = 127 / Math.sqrt(dx * dx + dy * dy + 1);
      set.normal[o] = 128 - dx * l; set.normal[o + 1] = 128 - dy * l; set.normal[o + 2] = 128 + l; set.normal[o + 3] = 255;
      const a = n1(u, v, x) - 0.5, m = N2[i], f = N3[i], g = N4[i], dust = Math.max(0, d.H[i] * (1 + 1.7 * m + 1.3 * f));
      const blood = 0.06 * a + 0.07 * m + 0.04 * f + b.H[i], mel = 0.05 * m - 0.04 * a + 0.05 * f + 0.04 * g + (1 - h.T[i]) + dust * 0.55;
      set.albedo[o] = 255 * Math.min(1, SKIN_BASE[0] * Math.exp(-0.42 * mel - 0.12 * blood)); set.albedo[o + 1] = 255 * Math.min(1, SKIN_BASE[1] * Math.exp(-0.78 * mel - 0.62 * blood)); set.albedo[o + 2] = 255 * Math.min(1, SKIN_BASE[2] * Math.exp(-(1.05 - 0.25 * Math.min(1, dust)) * mel - 0.5 * blood)); set.albedo[o + 3] = 255;
      set.orm![o] = set.orm![o + 3] = 255; set.orm![o + 1] = 255 * Math.min(0.92, Math.max(0.2, 0.56 - gloss + 0.12 * a + 0.16 * m + 0.14 * f + 0.1 * g + 0.3 * dust));
    }
  };
  const jig = (k: number): number => (r() - 0.5) * k;
  const wander = (u: number, v: number, u1: number, v1: number, n: number, k: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [u + ((u1 - u) * i) / n + jig(k), v + ((v1 - v) * i) / n + jig(k * 0.6)]);
  const freckles = (h: Patch, n: number, at: () => [number, number]): void => { for (let i = 0; i < n; i++) { const [u, v] = at(); h.stroke([[u, v], [u + 0.001, v]], 0.0006 + r() * 0.0008, 0, -0.05 - r() * 0.13); } };
  const vein = (h: Patch, b: Patch, p: [number, number][]): void => { h.stroke(p, 0.0024, 0.0002, -0.035, false, true); b.stroke(p, 0.002, -0.05, 0, false, true); };
  const scratch = (h: Patch, b: Patch, p: [number, number][]): void => { b.stroke(p, 0.0026, 0.1, 0, false, true); b.stroke(p, 0.0006, 0.42, 0, false, true); h.stroke(p, 0.0006, 0.0002, -0.12, false, true); };
  part('leg', 0.36, LEG_Y[0] - LEG_Y[1], (h, b, d) => {
    const V = (y: number): number => (LEG_Y[0] - y) / (LEG_Y[0] - LEG_Y[1]), k = V(0.52);
    b.stroke([[-0.025, k], [0.025, k + 0.02]], 0.034, 0.08); b.stroke([[-0.05, k + 0.05], [0.04, k - 0.05]], 0.02, 0.05); b.stroke([[-0.04, V(0.468)], [0.04, V(0.468)]], 0.014, 0.08); b.stroke([[0.44, k], [0.56, k]], 0.02, 0.1); // knee, shin edge, hollow of the knee
    d.stroke([[-0.03, k], [0.03, k + 0.03]], 0.026, 0.07); d.stroke([[0, 1.0], [0.5, 1.0], [1, 1.0]], 0.04, 0.34);
    for (let i = 0; i < 11; i++) { const v = V(0.558 - i * 0.0072 + jig(0.004)), c = jig(0.07), w = 0.018 + r() * 0.035; h.stroke(wander(c - w, v, c + w, v + jig(0.03), 4, 0.008), 0.0011 + r() * 0.0008, -0.0001 - r() * 0.0001, -0.015, false, true); } // creases over the kneecap
    for (const y of [0.532, 0.519, 0.51]) h.stroke(wander(0.41, V(y), 0.59, V(y) + jig(0.02), 5, 0.008), 0.0012, -0.00036, -0.06, false, true);
    vein(h, b, wander(0.62, 0.05, 0.55, 0.95, 9, 0.014)); vein(h, b, wander(0.8, 0.25, 0.7, 0.75, 7, 0.016)); vein(h, b, wander(0.38, 0.55, 0.45, 1, 6, 0.014));
    scratch(h, b, wander(0.1, V(0.6), 0.19, V(0.563), 5, 0.004)); scratch(h, b, wander(-0.09, V(0.482), -0.05, V(0.445), 4, 0.004));
    freckles(h, 90, () => [r(), r()]);
  });
  part('arm', 0.21, ARM_Y[0] - ARM_Y[1], (h, b, d) => {
    const V = (y: number): number => (ARM_Y[0] - y) / (ARM_Y[0] - ARM_Y[1]), e = V(-0.272);
    b.stroke([[0.46, e], [0.54, e]], 0.019, 0.17); b.stroke([[-0.05, e], [0.05, e]], 0.012, 0.1); b.stroke([[0.1, V(-0.01)], [0.4, V(-0.01)]], 0.03, 0.05);
    d.stroke([[0.47, e], [0.53, e]], 0.013, 0.22); d.stroke([[0, 1], [0.5, 1], [1, 1]], 0.05, 0.3); d.stroke([[0.36, V(-0.36)], [0.42, V(-0.45)]], 0.016, 0.16);
    for (let i = 0; i < 7; i++) h.stroke(wander(0.4 + jig(0.04), V(-0.252 - i * 0.0062), 0.6 + jig(0.04), V(-0.252 - i * 0.0062) + jig(0.006), 5, 0.008), 0.0009, -0.0003, -0.06, false, true);
    for (const y of [-0.266, -0.276]) h.stroke(wander(-0.13, V(y), 0.13, V(y) + jig(0.008), 5, 0.006), 0.001, -0.00025, -0.03, false, true);
    vein(h, b, wander(0.92, V(-0.14), 0.04, V(-0.27), 5, 0.02)); vein(h, b, wander(0.04, V(-0.27), -0.14, V(-0.46), 7, 0.016)); vein(h, b, wander(-0.04, V(-0.28), -0.2, V(-0.47), 7, 0.018)); vein(h, b, wander(0.1, V(-0.3), 0.2, V(-0.5), 7, 0.018));
    scratch(h, b, wander(0.27, V(-0.34), 0.38, V(-0.385), 5, 0.004)); scratch(h, b, wander(0.3, V(-0.335), 0.385, V(-0.37), 4, 0.004));
    freckles(h, 170, () => [0.05 + r() * 0.4, r() ** 1.6]);
  });
  part('bust', 0.8, 0.26, (h, b) => { b.stroke([[0.4, 0.5], [0.6, 0.5]], 0.05, 0.04); freckles(h, 260, () => [r(), 0.1 + r() * 0.7]); });
  part('digit', 0.045, 0.08, (h, b, d) => { b.stroke([[0, 0.5], [1, 0.5]], 0.006, 0.14); b.stroke([[0, 1], [1, 1]], 0.012, 0.16); d.stroke([[0, 0.5], [1, 0.5]], 0.01, 0.12); for (const v of [0.46, 0.5, 0.54]) h.stroke([[0, v], [1, v + 0.01]], 0.0005, -0.00025, -0.1); });
  part('nail', 0.01, 0.01, (_h, b) => { b.stroke([[0, 0.5], [1, 0.5]], 0.004, 0.12); }, 0.24);
  return set;
}
