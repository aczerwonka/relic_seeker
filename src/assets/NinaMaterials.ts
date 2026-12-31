// Small generated PBR texture set for Nina. Fabric and leather maps are near-grey: hue comes from (linear) vertex colours,
// so one material dresses many parts and the whole heroine stays around ten draw calls.
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Ctx } from '../core/contracts';
import { type MapSet, clothAtlas, gearSheet } from './NinaCloth';
import { SkinPlugin, skinAtlas } from './NinaSkin';
import { HairPlugin } from './NinaHair';

/** canvas painted on the CPU: an accelerated one replays every stroke on the GPU, which stalls weak or emulated ones */
function cpuCanvas(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size; c.getContext('2d', { willReadFrequently: true });
  return c;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** metres covered by the two halves of the cloth atlas: [around, up] */
export const clothSize = { top: [0.74, 0.5], trousers: [0.46, 0.922] } as const;

export interface NinaMaterialSet {
  face: PBRMaterial; skin: PBRMaterial; cloth: PBRMaterial; leather: PBRMaterial; metal: PBRMaterial; hair: PBRMaterial; cards: PBRMaterial; eye: PBRMaterial;
}
/** Painter hooks: the model knows where features sit on its own surface. */
export interface FacePainter { (g: CanvasRenderingContext2D, size: number, gloss?: CanvasRenderingContext2D): void }

type Fn = (u: number, v: number) => number;

/** tileable value noise, `n` cells per texture */
function tileNoise(n: number, seed: number, ny = n): Fn {
  const r = mulberry32(seed), g = new Float32Array(n * ny).map(() => r());
  const s = (t: number) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * n, y = (((v % 1) + 1) % 1) * ny;
    const x0 = Math.floor(x) % n, y0 = Math.floor(y) % ny, x1 = (x0 + 1) % n, y1 = (y0 + 1) % ny;
    const fx = s(x - Math.floor(x)), fy = s(y - Math.floor(y));
    const a = g[y0 * n + x0] * (1 - fx) + g[y0 * n + x1] * fx, b = g[y1 * n + x0] * (1 - fx) + g[y1 * n + x1] * fx;
    return a * (1 - fy) + b * fy;
  };
}
/** tileable cellular distance F2-F1 (0 on borders) */
function tileCells(n: number, seed: number): Fn {
  const r = mulberry32(seed), px = new Float32Array(n * n).map(() => r()), py = new Float32Array(n * n).map(() => r());
  const wrap = Array.from({ length: n + 2 }, (_, i) => (i + n - 1) % n);
  return (u, v) => {
    const x = (u - Math.floor(u)) * n, y = (v - Math.floor(v)) * n, cx = Math.floor(x), cy = Math.floor(y);
    let a = 9, b = 9;
    for (let j = 0; j < 3; j++) { const row = wrap[cy + j] * n, oy = cy + j - 1 - y; for (let i = 0; i < 3; i++) {
      const k = row + wrap[cx + i], dx = cx + i - 1 + px[k] - x, dy = oy + py[k], d = dx * dx + dy * dy;
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    } }
    return Math.min(1, Math.sqrt(b) - Math.sqrt(a));
  };
}

export function createNinaMaterials(ctx: Ctx, paintFace: FacePainter): NinaMaterialSet {
  const { scene, headless } = ctx;
  const big = ctx.lite ? 1024 : 2048, sheet = ctx.quality === 'ultra' && !ctx.lite ? 2048 : 1024;

  const mk = (name: string, metallic: number, roughness: number): PBRMaterial => {
    const m = new PBRMaterial('nina_' + name, scene);
    m.metallic = metallic; m.roughness = roughness;
    m.albedoColor = Color3.White();
    m.maxSimultaneousLights = 8;
    return m;
  };
  const raw = (px: Uint8Array, w: number, h: number, srgb: boolean): RawTexture => {
    const t = RawTexture.CreateRGBATexture(px, w, h, scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 8;
    t.gammaSpace = srgb;
    return t;
  };
  const normal = (h: Fn, w: number, hh: number, k: number): RawTexture => {
    const H = new Float32Array(w * hh), px = new Uint8Array(w * hh * 4);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) H[y * w + x] = h(x / w, y / hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const dx = (H[y * w + ((x + 1) % w)] - H[y * w + ((x + w - 1) % w)]) * k, dy = (H[((y + 1) % hh) * w + x] - H[((y + hh - 1) % hh) * w + x]) * k;
      const l = 127 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
      px[i] = 128 - dx * l; px[i + 1] = 128 - dy * l; px[i + 2] = 128 + l; px[i + 3] = 255;
    }
    return raw(px, w, hh, false);
  };
  /** Babylon detail layout: R albedo, G normal y, B roughness, A normal x */
  const detail = (h: Fn, w: number, k: number): RawTexture => {
    const px = new Uint8Array(w * w * 4), H = new Float32Array(w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) H[y * w + x] = h(x / w, y / w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const dx = (H[y * w + ((x + 1) % w)] - H[y * w + ((x + w - 1) % w)]) * k, dy = (H[((y + 1) % w) * w + x] - H[((y + w - 1) % w) * w + x]) * k, l = 127 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
      px[i] = 70 + 110 * Math.min(1, H[y * w + x]); px[i + 1] = 128 - dy * l; px[i + 2] = 128; px[i + 3] = 128 - dx * l;
    }
    return raw(px, w, w, false);
  };
  const image = (w: number, h: number, srgb: boolean, f: (u: number, v: number, o: number[]) => void): RawTexture => {
    const px = new Uint8Array(w * h * 4), o = [0, 0, 0, 1];
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      o[3] = 1; f(x / w, y / h, o);
      for (let c = 0; c < 4; c++) px[i + c] = Math.max(0, Math.min(255, o[c] * 255));
    }
    return raw(px, w, h, srgb);
  };
  /** glTF style packing: G roughness, B metallic, R occlusion */
  const orm = (m: PBRMaterial, t: Texture): void => {
    m.metallicTexture = t; m.metallic = 1; m.roughness = 1;
    m.useRoughnessFromMetallicTextureGreen = true; m.useRoughnessFromMetallicTextureAlpha = false;
    m.useMetallnessFromMetallicTextureBlue = true;
  };

  const face = mk('face', 0, 0.5), skin = mk('skin', 0, 0.52), cloth = mk('cloth', 0, 0.96), leather = mk('leather', 0, 0.6);
  const metal = mk('metal', 1, 0.34), hair = mk('hair', 0, 0.55), cards = mk('cards', 0, 0.55), eye = mk('eye', 0, 0.07);
  face.metallicF0Factor = skin.metallicF0Factor = 0.7;
  // eyes and lips keep a readable glint even without strong lights
  eye.environmentIntensity = 1;
  // open collars, hems and straps show their inside; so does the armpit fold when the arms go up
  for (const m of [skin, hair, cards, cloth, leather]) { m.backFaceCulling = false; m.twoSidedLighting = true; }
  if (headless) return { face, skin, cloth, leather, metal, hair, cards, eye };

  // ── skin ──
  new SkinPlugin(face); new SkinPlugin(skin);
  const pores = tileCells(64, 13), pn = tileNoise(90, 14), body = skinAtlas(ctx.lite ? 512 : 1024);
  skin.albedoTexture = raw(body.albedo, body.w, body.h, true); skin.bumpTexture = raw(body.normal, body.w, body.h, false); orm(skin, raw(body.orm!, body.w, body.h, false));
  // pores and the fine net of lines, about 3 cm a tile
  const net = tileCells(22, 15), grain = tileNoise(120, 16);
  skin.detailMap.texture = detail((u, v) => Math.min(1, pores(u, v) * 2.4) * 0.3 + Math.min(1, net(u, v) * 3) * 0.26 + grain(u, v) * 0.22, 256, 1.5); skin.detailMap.isEnabled = true;
  (skin.detailMap.texture as Texture).uScale = 24; (skin.detailMap.texture as Texture).vScale = 20;
  skin.detailMap.diffuseBlendLevel = 0.12; skin.detailMap.roughnessBlendLevel = 0; skin.detailMap.bumpLevel = 0.55;

  const FS = big;
  const ft = new DynamicTexture('ninaFace', cpuCanvas(FS), scene, true, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
  const gt = new DynamicTexture('ninaGloss', cpuCanvas(256), scene, true, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE), gg = gt.getContext() as unknown as CanvasRenderingContext2D;
  gg.scale(256 / FS, 256 / FS);
  paintFace(ft.getContext() as unknown as CanvasRenderingContext2D, FS, gg);
  gt.update(true); gt.wrapU = gt.wrapV = Texture.CLAMP_ADDRESSMODE; orm(face, gt);
  ft.update(true);
  ft.wrapU = ft.wrapV = Texture.CLAMP_ADDRESSMODE;
  ft.anisotropicFilteringLevel = 8;
  ft.hasAlpha = true;
  face.albedoTexture = ft;
  face.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
  face.useAlphaFromAlbedoTexture = true;
  face.alphaCutOff = 0.5;

  const fp = normal((u, v) => Math.min(1, pores(u, v) * 2.2) * 0.6 + pn(u, v) * 0.5, 256, 256, 0.17);
  fp.uScale = 9; fp.vScale = 7; face.bumpTexture = fp;

  // ── clothes: painted atlas with a fine weave on top; gear: trim sheet tinted by vertex colours ──
  const dress = (m: PBRMaterial, t: MapSet): void => { m.albedoTexture = raw(t.albedo, t.w, t.h, true); m.bumpTexture = raw(t.normal, t.w, t.h, false); if (t.orm) orm(m, raw(t.orm, t.w, t.h, false)); };
  dress(cloth, clothAtlas(big, clothSize.top, clothSize.trousers));
  dress(leather, gearSheet(sheet, tileCells));
  const th = 24, fuzz = tileNoise(60, 22), weave: Fn = (u, v) => {
    const p = Math.sin(u * th * Math.PI * 2), q = Math.sin(v * th * Math.PI * 2), over = (Math.floor(u * th * 2) + Math.floor(v * th * 2)) & 1;
    return (over ? Math.abs(p) : Math.abs(q)) * 0.7 + fuzz(u, v) * 0.6;
  };
  cloth.detailMap.texture = detail(weave, 256, 1.1); cloth.detailMap.isEnabled = true;
  (cloth.detailMap.texture as Texture).uScale = 13; (cloth.detailMap.texture as Texture).vScale = 16;
  cloth.detailMap.diffuseBlendLevel = 0.25; cloth.detailMap.roughnessBlendLevel = 0; cloth.detailMap.bumpLevel = 0.7;
  cloth.metallicF0Factor = 0.22; leather.metallicF0Factor = 0.8; (cloth.bumpTexture as Texture).level = 0.6;

  // ── metal: u < .5 brushed steel, u > .5 black polymer / dark finish ──
  const brush = tileNoise(6, 41, 128), smudge = tileNoise(8, 42);
  orm(metal, image(256, 256, false, (u, v, o) => {
    const m = u < 0.5;
    o[0] = 1; o[1] = (m ? 0.27 : 0.5) + (smudge(u, v) - 0.4) * 0.2 + (brush(u, v) - 0.5) * 0.1; o[2] = m ? 1 : 0;
  }));

  // ── hair: strands run along v ──
  const s1 = tileNoise(16, 51, 2), s2 = tileNoise(52, 52, 2), s3 = tileNoise(170, 53, 3);
  const strand: Fn = (u, v) => s1(u, v) * 0.35 + s2(u, v) * 0.4 + s3(u, v) * 0.35;
  const tone = (k: number, w: number, o: number[]): void => { k = 0.4 + 0.6 * k; o[0] = (0.49 + 0.12 * w) * k; o[1] = (0.375 + 0.11 * w) * k; o[2] = (0.245 + 0.09 * w) * k; };
  hair.albedoTexture = image(512, 128, true, (u, v, o) => tone(0.55 + strand(u, v) * 0.85, s1(u, v), o));
  hair.bumpTexture = normal(strand, 512, 128, 2.4);
  cards.albedoTexture = raw(strandCards(tone), 1024, 1024, true);
  cards.albedoTexture.hasAlpha = true;
  cards.useAlphaFromAlbedoTexture = true; cards.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST; cards.alphaCutOff = 0.32;
  for (const m of [hair, cards]) { new HairPlugin(m); m.anisotropy.isEnabled = true; m.anisotropy.intensity = 0.85; m.indexOfRefraction = 1.6; m.metallicReflectanceColor.set(1, 0.74, 0.52); m.anisotropy.direction.set(0, 1); m.metallicF0Factor = 1; }

  // ── eyeball: planar map around the gaze axis ──
  const ES = 512, et = new DynamicTexture('ninaEye', cpuCanvas(ES), scene, true, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
  const g = et.getContext() as unknown as CanvasRenderingContext2D, r = mulberry32(61), C = ES / 2, R = ES * 0.213;
  const ball = g.createRadialGradient(C, C, R * 0.9, C, C, C);
  ball.addColorStop(0, '#e9e4de'); ball.addColorStop(0.5, '#ddd1c9'); ball.addColorStop(0.85, '#c79f92'); ball.addColorStop(1, '#c08a7c');
  g.fillStyle = ball; g.fillRect(0, 0, ES, ES);
  for (let i = 0; i < 26; i++) { // veins creep in from the corners
    let a = (i & 1 ? Math.PI : 0) + (r() - 0.5) * 1.3, q = C * 0.99; g.strokeStyle = `rgba(186,92,82,${0.08 + r() * 0.12})`; g.lineWidth = 0.9; g.beginPath(); g.moveTo(C + Math.cos(a) * q, C + Math.sin(a) * q);
    for (let k = 0; k < 6; k++) { q -= C * 0.06; a += (r() - 0.5) * 0.12; g.lineTo(C + Math.cos(a) * q, C + Math.sin(a) * q); } g.stroke();
  }
  const disc = (rad: number, stops: [number, string][]): void => { const q = g.createRadialGradient(C, C, 0, C, C, rad); for (const [t, c] of stops) q.addColorStop(t, c); g.fillStyle = q; g.beginPath(); g.arc(C, C, rad, 0, 7); g.fill(); };
  disc(R * 1.06, [[0, '#1a2126'], [0.36, '#6f7870'], [0.5, '#6f8a8e'], [0.72, '#4c6c79'], [0.86, '#2f4753'], [0.93, 'rgba(24,32,38,.95)'], [1, 'rgba(40,44,48,0)']]);
  for (let i = 0; i < 420; i++) {
    const a = r() * 6.283, r0 = R * (0.38 + r() * 0.14), r1 = R * (0.58 + r() * 0.34), w = (r() - 0.5) * 0.08;
    g.strokeStyle = r() < 0.5 ? `rgba(190,210,208,${0.1 + r() * 0.2})` : `rgba(18,32,42,${0.1 + r() * 0.24})`; g.lineWidth = 0.6 + r() * 0.9;
    g.beginPath(); g.moveTo(C + Math.cos(a) * r0, C + Math.sin(a) * r0); g.lineTo(C + Math.cos(a + w) * r1, C + Math.sin(a + w) * r1); g.stroke();
  }
  disc(R * 0.42, [[0, '#040302'], [0.86, '#040302'], [1, 'rgba(4,3,2,0)']]);
  // shade of the upper lid, light gathered low in the iris, a small catch light
  const lid = g.createLinearGradient(0, C - R * 1.1, 0, C + R * 0.2); lid.addColorStop(0, 'rgba(14,9,8,.78)'); lid.addColorStop(1, 'rgba(14,9,8,0)');
  g.fillStyle = lid; g.fillRect(0, 0, ES, C + R * 0.2);
  g.fillStyle = 'rgba(206,222,214,.16)'; g.beginPath(); g.ellipse(C - R * 0.2, C + R * 0.52, R * 0.5, R * 0.24, 0.35, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(C + R * 0.3, C - R * 0.3, R * 0.12, R * 0.14, 0.3, 0, 7); g.fill();
  et.update(true);
  et.wrapU = et.wrapV = Texture.CLAMP_ADDRESSMODE;
  eye.albedoTexture = et;

  return { face, skin, cloth, leather, metal, hair, cards, eye };
}

/** 1024² RGBA: four strand cards (u 0-.8, roots at v 0, fraying tips) and a strip of eyelashes (u .82-1, across v) */
function strandCards(tone: (k: number, w: number, o: number[]) => void): Uint8Array {
  const S = 1024, px = new Uint8Array(S * S * 4), r = mulberry32(91), o = [0, 0, 0], wide = S * 0.2;
  tone(0.95, 0.4, o);
  for (let i = 0; i < S * S; i++) { px[i * 4] = o[0] * 255; px[i * 4 + 1] = o[1] * 255; px[i * 4 + 2] = o[2] * 255; }
  const dot = (x: number, y: number, a: number): void => {
    if (x < 0 || x >= S) return;
    const i = (y * S + x) * 4; if (a * 255 < px[i + 3] * 0.6) return;
    px[i] = o[0] * 255; px[i + 1] = o[1] * 255; px[i + 2] = o[2] * 255; px[i + 3] = Math.max(px[i + 3], Math.min(255, a * 255));
  };
  for (let c = 0; c < 4; c++) for (let n = 0; n < [120, 120, 20, 46][c]; n++) {
    const u = r(), side = Math.abs(u - 0.5) * 2, x0 = (c + 0.06 + u * 0.88) * wide, end = 1 - r() ** 1.5 * (0.16 + 0.2 * side), sw = (r() - 0.5) * 0.12, ph = r() * 6.28, W = (c > 1 ? 1.9 : 2.4) + r() * 2.6, root = r() ** 1.5 * 0.13;
    tone(0.68 + r() * 0.66, r(), o);
    for (let y = Math.floor(S * root); y < S * end; y++) {
      const v = y / S, mid = (c + 0.5) * wide, x = mid + (x0 - mid) * (1 - 0.35 * v * v) + wide * sw * Math.sin(v * 4 + ph) * v, w = W * Math.min(1, (end - v) * 7 + 0.25, (v - root) * 14 + 0.3), a0 = Math.floor(x - w / 2);
      for (let k = 0; k <= Math.ceil(w) + 1; k++) dot(a0 + k, y, Math.max(0, Math.min(1, w / 2 + 0.7 - Math.abs(a0 + k + 0.5 - x))));
    }
  }
  o.fill(0.12);
  const u0 = Math.round(S * 0.83), L = S * 0.16;
  for (let n = 0; n < 62; n++) {
    const y0 = ((n + 0.2 + r() * 0.6) / 62) * S, len = L * (0.6 + 0.4 * r()), lean = (r() - 0.4) * 32;
    for (let x = -4; x < len; x++) {
      const t = Math.max(0, x / len), y = y0 + lean * t * t, w = 7.5 * (1 - t) + 1.6, a0 = Math.floor(y - w / 2);
      for (let k = 0; k <= Math.ceil(w) + 1; k++) { const yy = a0 + k; if (yy >= 0 && yy < S) dot(u0 + x, yy, Math.min(1, Math.max(0, w / 2 + 0.7 - Math.abs(yy + 0.5 - y)))); }
    }
  }
  return px;
}
