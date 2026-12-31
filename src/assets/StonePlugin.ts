// Stone in the shader: slab and course layouts are computed per pixel from the uv in metres, so no two square metres of a floor are alike.
// The painted textures only carry the skin of the stone; every slab reads them at its own offset and turn.
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { Material } from '@babylonjs/core/Materials/material';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';

type N4 = readonly [number, number, number, number];
/** Live values shared by every world material. */
export interface WorldState { waterline: [number, number]; /** x, z and radius of the round temple floor */ hall: [number, number, number] }
export interface StoneLook { vary: number; moss: number; wet: number; damp: number }
export interface SlabSpec {
  /** cell width and height in m, chance to split it lengthwise, chance to split each part across */
  floor: N4; wall: N4;
  /** half width of the joint, bevel, depth, waviness, all in m */
  joint: N4;
  /** tone, hue, share of missing floor slabs, moss in joints */
  tint: N4;
  /** broken corners 0..1, corner radius m, puddles 0..1, worn trail down the middle 0..1 */
  wear: N4;
  /** linear colour of the earth or mortar between stones */
  earth: readonly [number, number, number];
}

const HASH = `
vec4 stHash(vec2 p) {
  vec4 q = fract(p.xyxy * vec4(.1031, .1030, .0973, .1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
float stHash1(vec2 p) { vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`;

const SLABS = `
// irregular grid: every boundary is moved by up to a quarter of a cell. Returns lo, hi in cells and the index
vec3 stSpan(float x, float seed) {
  float i = floor(x), a = i + (stHash1(vec2(i, seed)) - .5) * .5, b = i + 1. + (stHash1(vec2(i + 1., seed)) - .5) * .5;
  if (x < a) { b = a; i -= 1.; a = i + (stHash1(vec2(i, seed)) - .5) * .5; }
  else if (x > b) { a = b; i += 1.; b = i + 1. + (stHash1(vec2(i + 1., seed)) - .5) * .5; }
  return vec3(a, b, i);
}
/** box of the slab under p: lo.xy, hi.xy; id is unique per slab */
vec4 stSlab(vec2 p, vec4 cell, out vec2 id) {
  vec3 y = stSpan(p.y / cell.y, 7.), x = stSpan(p.x / cell.x + stHash1(vec2(y.z, 3.)), y.z * 1.7 + 11.);
  float sh = stHash1(vec2(y.z, 3.));
  vec2 lo = vec2(x.x - sh, y.x) * cell.xy, hi = vec2(x.y - sh, y.y) * cell.xy;
  id = vec2(x.z, y.z) * 4.;
  vec4 r = stHash(id + 19.);
  if (r.x < cell.z) {
    float m = mix(lo.y, hi.y, mix(.34, .66, r.y));
    if (p.y < m) { hi.y = m; id.y += 1.; } else { lo.y = m; id.y += 2.; }
  }
  r = stHash(id + 5.);
  if (r.x < cell.w) {
    float m = mix(lo.x, hi.x, mix(.3, .7, r.y));
    if (p.x < m) { hi.x = m; id.x += 1.; } else { lo.x = m; id.x += 2.; }
  }
  return vec4(lo, hi);
}
/** metres to the edge of the box, rounded and here and there broken corners; g points inwards */
float stEdge(vec2 p, vec4 b, vec2 id, out vec2 g) {
  vec2 l = p - b.xy, h = b.zw - p, q = min(l, h), s = vec2(l.x < h.x ? 1. : -1., l.y < h.y ? 1. : -1.);
  float d;
  if (q.x < stWear.y && q.y < stWear.y) { vec2 c = stWear.y - q; float n = max(length(c), 1e-4); d = stWear.y - n; g = c / n * s; }
  else if (q.x < q.y) { d = q.x; g = vec2(s.x, 0.); } else { d = q.y; g = vec2(0., s.y); }
  float k = stHash1(id * 1.3 + s * .7 + 40.);
  float cut = (q.x + q.y - (.1 + k * .22)) * .7071;
  if (k < stWear.x && cut < d) { d = cut; g = s * .7071; }
  return d;
}`;

const HALL = `
float stLine(float d, float w, float f) { return (1. - smoothstep(w, w + f, abs(d))) * min(1., w * 2.6 / f); }
const vec3 stCream = vec3(.78, .66, .47), stOchre = vec3(.6, .4, .2), stRed = vec3(.23, .055, .038), stGreen = vec3(.075, .115, .075);
/** inlaid floor of the round temple. q = metres from its centre. Fills the slab globals, returns the direction from the edge inwards */
vec2 stHall(vec2 q, float f) {
  float r = length(q), a = atan(q.x, q.y) + 3.14159265;
  vec2 er = q / max(r, 1e-3), et = vec2(er.y, -er.x);
  float r0 = 5.9, w = 1.34;
  if (r > 23.4) { r0 = 23.4; w = 1.5; } else if (r > 15.45) { r0 = 15.45; w = 1.37; }
  float k = floor((r - r0) / w), n = floor(6.2831853 * (r0 + (k + .5) * w) / 1.75 + .5), s = a / 6.2831853 * n + stHash1(vec2(k, r0));
  vec2 id = vec2(mod(floor(s), n), k + r0 * 8.), g = vec2(0.);
  float arc = 6.2831853 * r / n;
  float d = stEdge(vec2(fract(s) * arc, fract((r - r0) / w) * w), vec4(0., 0., arc, w), id, g);
  stRnd = stHash(id + 3.);
  stMarble = mix(stCream, stOchre, step(.72, stRnd.x) * .75 + step(r, 15.) * step(.4, stRnd.y) * .22);
  stGold = 0.;
  float band = 0.;
  if (r < 5.9) {
    // the sun: sixteen flames around a porphyry disc
    float t = abs(fract(a / 6.2831853 * 16.) - .5) * 2., ds = r * .19635, edge = (mix(2.7, 4.85, t) - r) / sqrt(1. + 4.6 / max(ds * ds, .01));
    stMarble = r < 2.45 ? stRed : edge > 0. ? mix(stOchre, stCream, .45) : stGreen;
    if (r > 5.2) stMarble = mix(stRed, stCream, step(.5, fract(a / 6.2831853 * 48.)));
    stGold = max(max(stLine(edge, .022, f) * step(2.45, r) * step(r, 5.), stLine(r - 2.45, .035, f)), max(stLine(r - 2.05, .014, f), max(stLine(r - 5.2, .03, f), stLine(r - 5.86, .03, f))));
    if (r < 2.05) { float p = abs(fract(a / 6.2831853 * 8.) - .5) * 2.; stGold = max(stGold, stLine((mix(.75, 1.75, p * p) - r) * .6, .012, f)); }
    band = 1.;
  } else if (abs(r - 14.7) < .75) {
    // ring of medallions
    float c = a / 6.2831853 * 44.; vec2 m = vec2((fract(c) - .5) * 6.2831853 * 14.7 / 44., r - 14.7); float l = length(m), z = abs(m.x) + abs(m.y);
    stMarble = l < .2 ? stCream : l < .5 ? stRed : stGreen;
    stGold = max(max(stLine(l - .5, .02, f), stLine(l - .2, .012, f)), max(stLine(abs(r - 14.7) - .7, .028, f), stLine(z - .86, .012, f)));
    band = 1.;
  } else if (abs(r - 22.85) < .55) {
    // border of facing triangles
    float t = abs(fract(a / 6.2831853 * 120.) - .5) * 2., e = (t * .84 - .42 - (r - 22.85)) * .55;
    stMarble = e > 0. ? stRed : mix(stGreen, stCream, .12);
    stGold = max(stLine(e, .011, f) * step(abs(r - 22.85), .42), stLine(abs(r - 22.85) - .46, .026, f));
    band = 1.;
  } else {
    // eight spokes run through the pavement
    float sp = abs(fract(a / 6.2831853 * 8. + .5) - .5) * 6.2831853 * r / 8.;
    if (r < 22.3) { stGold = stLine(sp - .3, .02, f); if (sp < .3) { stMarble = stGreen; d = max(d, .3 - sp); } }
  }
  if (band > .5) { d = .4; g = vec2(0.); stRnd = vec4(.5, .5, .5, .5); }
  stD = d;
  return et * g.x + er * g.y;
}
/** square tiles with small set-in diamonds, everywhere else */
vec2 stTiles(vec2 p, float f) {
  vec2 c = p / 1.4, i = floor(c), u = (c - i - .5) * 1.4, q = .7 - abs(u), g;
  stRnd = stHash(i + 3.);
  float z = q.x + q.y, dia = (z - .3) * .7071;
  stMarble = dia < 0. ? (stHash1(floor(c + .5)) > .5 ? stRed : stGreen) : mix(stCream, stOchre, step(.5, fract((i.x + i.y) * .5)) * .5 + stRnd.x * .2);
  stGold = stLine(dia, .012, f);
  stD = dia < 0. ? .3 : min(q.x, q.y);
  g = q.x < q.y ? vec2(-sign(u.x), 0.) : vec2(0., -sign(u.y));
  return dia < 0. ? vec2(0.) : g;
}`;

const DEFS = `
#ifdef STONELITE
uniform sampler2D wsNoise;
vec4 wsA; float wsUp, stFace = 1.; vec2 stOff = vec2(0.); vec4 stRnd = vec4(.5);
#if defined(STONESLABS) && defined(BUMP)
${HASH}
${SLABS}
#undef TEXRD
#define TEXRD(s, uv) texture2D(s, (uv) + stOff)
void stLite(vec2 uv) {
  if (uv.x > 32. || uv.y > 32.) return;
  vec2 p = uv * 4., id, f = fwidth(p);
  vec4 b = stSlab(p, wsUp > .6 ? stFloor : stWall, id);
  vec2 q = min(p - b.xy, b.zw - p);
  float px = max(f.x, f.y), w = max(stJoint.y, px * 1.4);
  stRnd = stHash(id + 3.);
  stOff = stRnd.zw;
  stFace = 1. - (1. - smoothstep(stJoint.x, stJoint.x + w, min(q.x, q.y))) * min(1., (stJoint.x * 2. + stJoint.y * .4) / max(px, 1e-5));
}
#endif
#elif defined(WORLDSTONE)
uniform sampler2D wsNoise;
float wsTone, wsHue, wsMoss, wsWet, wsGrain, wsUp, wsStreak;
vec4 wsA, wsB, wsC;
#if defined(STONEMAPS) && defined(BUMP)
#define STONE_ON
vec2 stUv, stDx, stDy, stSlope = vec2(0.);
mat2 stTurn = mat2(1., 0., 0., 1.);
float stFace = 1., stD = 1., stPud = 0., stAo = 1., stFw = 0., stArris = 0., stGone = 0., stGold = 0., stTrail = 0.;
vec4 stRnd = vec4(.5);
vec3 stMarble = vec3(1.);
${HASH}
#ifdef STONESLABS
${SLABS}
#ifdef STONEHALL
${HALL}
#endif
#ifdef STONEDEEP
vec4 stTex(sampler2D s) { return textureGrad(s, stUv, stDx, stDy); }
#else
// explicit gradients are slow on small GPUs; the seam of the offsets lies in the dark of the joint
vec4 stTex(sampler2D s) { return texture2D(s, stUv); }
#endif
#else
vec2 stAlt; float stMix = 0.;
vec4 stTex(sampler2D s) {
  if (stMix < .01) return textureGrad(s, stUv, stDx, stDy);
  if (stMix > .99) return textureGrad(s, stAlt, stDx, stDy);
  return mix(textureGrad(s, stUv, stDx, stDy), textureGrad(s, stAlt, stDx, stDy), stMix);
}
#endif
#undef TEXRD
#define TEXRD(s, uv) stTex(s)

void stSetup(vec3 V, vec3 N, vec2 uv) {
  stUv = uv; stDx = dFdx(uv); stDy = dFdy(uv);
#ifdef STONESLABS
  vec3 px = dFdx(vPositionW), py = dFdy(vPositionW);
  float det = stDx.x * stDy.y - stDx.y * stDy.x, sg = det < 0. ? -1. : 1.;
  vec3 T = (px * stDy.y - py * stDx.y) * sg, B = (py * stDx.x - px * stDy.x) * sg;
  T *= inversesqrt(max(dot(T, T), 1e-20)); B *= inversesqrt(max(dot(B, B), 1e-20));
  vec2 p = uv * 4., dx = stDx * 4., dy = stDy * 4., id = vec2(0.), g = vec2(0.);
  stFw = max(length(dx), length(dy));
  bool lies = wsUp > .6;
  // a far away u, v or both mark narrow blocks: joints run only across them, or there are none at all
  bvec2 far = greaterThan(uv, vec2(32.));
  float single = far.x && far.y ? 1. : 0.;
  vec2 warp = ((wsC.rg - .5) * .8 + (wsB.gr - .5) * .7) * stJoint.w;
  float chip = max(0., wsC.r * .5 + wsC.b * .5 - .5) * .09 * stWear.x;
  float jungle = step(395., vPositionW.z);
#ifdef STONEHALL
  if (lies && single < .5) {
    float f = max(abs(dot(dx, vec2(.7071))) + abs(dot(dy, vec2(.7071))), .004);
    vec2 q = vPositionW.xz - stHallAt.xy;
    if (length(q) < stHallAt.z) { vec2 w = stHall(q, f); g = vec2(dot(vec3(w.x, 0., w.y), T), dot(vec3(w.x, 0., w.y), B)); }
    else { vec2 w = stTiles(vPositionW.xz, f); g = vec2(dot(vec3(w.x, 0., w.y), T), dot(vec3(w.x, 0., w.y), B)); }
    stGold *= smoothstep(.36, .46, wsC.g * .5 + wsB.r * .5);
    id = floor(stRnd.xy * 900.);
    stD -= chip * .3;
  } else { stMarble = stCream; stD = 1.; }
#else
  vec4 cell = lies ? stFloor : stWall;
  if (lies) cell.xy *= 1. + .25 * jungle;
  bool beam = far.x || far.y;
  if (single < .5) {
#ifdef STONEDEEP
    // relief is marched over the layout itself: no texture is read, so there are no gradients to go wrong
    if (lies && !beam && stFw < .03) {
      vec3 v = vec3(dot(V, T), dot(V, B), max(dot(V, N), .22));
      vec2 run = -v.xy / v.z * stJoint.z * 1.5, at = p, last = p; float was = 0., here = 0., t = 0.;
      for (int i = 0; i < 9; i++) {
        at = p + run * t; vec2 q2, g2; vec4 b2 = stSlab(at + warp, cell, q2);
        here = 1. - smoothstep(stJoint.x, stJoint.x + stJoint.y, stEdge(at + warp, b2, q2, g2) - chip) * (1. - .35 * stHash1(q2 + 71.));
        if (here <= t) { float o = t - here; at = mix(at, last, clamp(o / max(o + was, 1e-3), 0., 1.)); break; }
        was = here - t; last = at; t += .125;
      }
      stUv += (at - p) * .25; p = at;
    }
#endif
    vec4 b;
    if (beam) {
      // steps, copings, lintels
      bool alongY = lies && far.y; float c = (alongY ? p.y + warp.y : p.x + warp.x) / 1.35; vec3 k = stSpan(c, 23.);
      id = vec2(k.z, 77.);
      b = alongY ? vec4(p.x - 9., k.x * 1.35, p.x + 9., k.y * 1.35) : vec4(k.x * 1.35, p.y - 9., k.y * 1.35, p.y + 9.);
      if (alongY) warp.x = 0.; else warp.y = 0.;
    } else b = stSlab(p + warp, cell, id);
    stD = stEdge(p + warp, b, id, g) - chip;
    stRnd = stHash(id + 3.);
    if (lies && !beam) stGone = step(1. - stTint.z * (1. + jungle), stRnd.w);
  }
#endif
  // every slab is cut from another part of the quarry
  if (single < .5) {
    vec4 o = stHash(id + 57.);
    float turn = floor(o.x * 4.) * 1.5707963, c = cos(turn), s = sin(turn);
    stTurn = lies ? mat2(c, s, -s, c) : mat2(1., 0., 0., 1.);
    stUv = stTurn * stUv + o.yz; stDx = stTurn * stDx; stDy = stTurn * stDy;
  }
  // joint profile, widened to the pixel and faded where joints get thinner than that
  stD -= stJoint.x * 1.6 * smoothstep(.45, .7, wsC.g) * (1. - single);
  float fd = abs(dot(g, dx)) + abs(dot(g, dy)), w = max(stJoint.y, fd * 1.4), k = min(1., (stJoint.x * 2. + stJoint.y * .4) / max(fd, 1e-5));
  float t = clamp((stD - stJoint.x + (w - stJoint.y) * .5) / w, 0., 1.);
  stFace = 1. - (1. - t * t * (3. - 2. * t)) * k;
  stSlope = -g * stJoint.z * 6. * t * (1. - t) / w * k;
  float calm = 1. - smoothstep(.12, .6, stFw);
  stSlope += (stHash(id + 91.).xy - .5) * .07 * calm * (1. - single) * float(lies); // slabs have settled unevenly
  stArris = t * smoothstep(stJoint.x + w * 2.6, stJoint.x + w, stD) * k * (1. - single);
  float rim = exp(-max(stD - stJoint.x, 0.) * 13.), sunk = lies ? smoothstep(.22, .05, stRnd.z) : 0.;
  stAo = mix(1., mix(.55, 1., stFace) * (1. - .22 * rim * calm) * (1. - .3 * sunk * exp(-max(stD, 0.) * 5.)), 1. - single);
  if (stGone > .5) {
    stSlope *= -1.4; stSlope += (wsC.rg - .5) * .5; stFace = 0.;
    stAo = mix(.45, 1., smoothstep(0., .22, stD));
  }
  stTrail = lies ? stWear.w * smoothstep(3.4, 1.1, abs(vPositionW.x + 1.6 * sin(vPositionW.z * .13) + (wsB.r - .5) * 5.)) : 0.;
  if (lies && stWear.z > 0.) {
    float lvl = wsA.g * .34 + wsB.r * .38 + wsC.r * .16 + sunk * .06 + (1. - stFace) * .035 + stGone * .03;
    stPud = smoothstep(.0, .035, lvl - .585 + stWear.z * .12) * step(.002, stWear.z);
  }
#else
  // two copies shifted by a slowly changing index: the tile never lines up with itself
  float n = texture2D(wsNoise, uv * .043 + .13).r * 9., i0 = floor(n), i1 = i0 + 1., f = n - i0;
  stAlt = uv + sin(vec2(3., 7.) * i1) * .5; stUv = uv + sin(vec2(3., 7.) * i0) * .5;
  stMix = smoothstep(.72, .86, f);
  if (stWear.z > 0. && wsUp > .75) stPud = smoothstep(.0, .05, wsA.g * .3 + wsB.r * .4 + wsC.r * .25 - .585 + stWear.z * .12);
#endif
}
/** normal of the skin turned back with its slab, plus the relief of the layout */
vec3 stBump(sampler2D s) {
  vec4 t = stTex(s);
  vec3 n = t.xyz * 2. - 1.;
  n.xy = n.xy * stTurn; // transpose = inverse turn
  n.xy = n.xy * mix(.55, 1., stFace) + stSlope * n.z;
  stPud *= smoothstep(1., .55, t.w * .5 + stFace * .25 * (1. - stPud));
  n.xy *= 1. - stPud * .96;
  return normalize(n);
}
#endif
#endif`;

const MAIN = `
#ifdef STONELITE
wsUp = normalize(vNormalW).y;
wsA = texture2D(wsNoise, vec2(vPositionW.x + vPositionW.y * .37, vPositionW.z - vPositionW.y * .29) * .031);
#elif defined(WORLDSTONE)
{
  vec3 p = vPositionW;
#ifdef NORMAL
  wsUp = normalize(vNormalW).y;
#else
  wsUp = 0.;
#endif
  wsA = texture2D(wsNoise, vec2(p.x + p.y * .37, p.z - p.y * .29) * .017);
  wsB = texture2D(wsNoise, vec2(p.x * .83 + p.z * .37 - p.y * .55, p.z * .83 - p.x * .37 + p.y * .8) * .071 + .31);
  wsC = texture2D(wsNoise, vec2(p.x + p.y * .6, p.z + p.y * .5) * .31);
  // rain runs down every wall
  float wall = 1. - smoothstep(.25, .6, abs(wsUp));
  wsStreak = wall > .01 ? wall * smoothstep(.5, .7, texture2D(wsNoise, vec2((p.x * .9 + p.z * 1.13) * .16, p.y * .013)).g * .7 + wsB.r * .3) : 0.;
  wsTone = (wsA.r - .5) * 1.5 + (wsB.r - .5) * 1.1;
  wsHue = (wsA.g - .5) * 1.2 + (wsB.g - .5) * .8;
  wsGrain = wsC.b;
  float ledge = smoothstep(.35, .85, wsUp);
  wsMoss = ledge * wsLook.y * smoothstep(.5, .66, wsA.g * .35 + wsB.r * .4 + wsC.g * .3);
  float h = p.y - (p.z < 44. ? wsWater.x : wsWater.y);
  float reach = .22 + wsB.r * .75 + wsC.r * .25;
  float band = (1. - smoothstep(reach * .35, reach, h)) * wsLook.w;
  // algae collar right above the surface
  wsMoss = max(wsMoss, wsLook.y > 0. ? band * smoothstep(-.6, .05, h) * (1. - smoothstep(.1, .5, h)) * smoothstep(.42, .6, wsC.r * .6 + wsB.g * .4) * .8 : 0.);
  float seep = smoothstep(.5, .66, wsB.g * .55 + wsA.r * .45) * (.55 + .45 * smoothstep(.4, .6, wsC.g));
  wsWet = max(band, max(seep, wsStreak * .8) * wsLook.z);
}
#endif`;

const ALBEDO = `
#ifdef STONELITE
#ifdef STONEHALL
surfaceAlbedo *= mix(vec3(.94, .79, .56), vec3(.72, .48, .24), step(.6, stRnd.x));
#endif
surfaceAlbedo *= (1. + (stRnd.x - .5) * stTint.x) * max(.35, 1. + (wsA.r - .5) * 2.4 * wsLook.x);
#ifdef STONESLABS
surfaceAlbedo = mix(stEarth.rgb * .8, surfaceAlbedo, stFace);
#endif
surfaceAlbedo = mix(surfaceAlbedo, vec3(.05, .075, .014), smoothstep(.35, .85, wsUp) * wsLook.y * smoothstep(.5, .66, wsA.g) * .85);
#elif defined(WORLDSTONE)
#if defined(STONE_ON) && defined(STONESLABS)
{
  float calm = 1. - smoothstep(.4, 1.6, stFw);
#ifdef STONEHALL
  surfaceAlbedo *= stMarble * 1.2;
#endif
  surfaceAlbedo *= 1. + (stRnd.x - .5) * stTint.x * calm;
  surfaceAlbedo *= 1. + vec3(.5, .04, -.5) * (stRnd.y - .5) * stTint.y * calm;
  // feet polish the middle, dirt stays along the joints
  surfaceAlbedo *= 1. - .3 * exp(-max(stD, 0.) * 11.) * calm * (1. - stGold);
  surfaceAlbedo *= 1. + stArris * .4 * wsC.g;
  surfaceAlbedo *= 1. + stTrail * .16;
  float jungle = step(395., vPositionW.z);
  surfaceAlbedo *= mix(vec3(1.), vec3(.66, .72, .56), jungle);
  // ragged carpets of moss, thick in the jungle; they start in the joints and thin out on the crowns of the slabs
  float rug = smoothstep(.5, .6, wsA.g * .3 + wsB.r * .4 + wsC.g * .3 + jungle * .05 + (1. - stFace) * .05 - stArris * .04 + (wsC.b - .5) * .12);
  if (wsUp > .6) wsMoss = max(wsMoss, rug * min(1., wsLook.y * 1.3) * step(.01, stTint.w));
  wsMoss *= 1. - stTrail * .85;
  float grow = stTint.w * smoothstep(.36 - .1 * jungle, .56 - .1 * jungle, wsB.g * .55 + wsC.g * .45 + stGone * .06) * (1. - stTrail * .6);
  // earth: crumbs, pebbles, tufts
  float bits = texture2D(wsNoise, vPositionW.xz * 1.37 + vPositionW.y * .8).b;
  vec3 soil = mix(stEarth.rgb, vec3(.085, .115, .026), grow * smoothstep(.3, .6, bits * .6 + wsC.b * .4)) * (.45 + wsC.b * .6 + bits * 1.3);
  surfaceAlbedo = mix(soil, surfaceAlbedo, stFace);
  // moss creeps out of the joints
  wsMoss = max(wsMoss, grow * wsLook.y * smoothstep(.1, .0, stD - wsC.r * (.12 + .16 * jungle)) * .85);
  surfaceAlbedo = mix(surfaceAlbedo, vec3(1., .66, .24) * (.8 + wsC.b * .3), stGold);
}
#endif
surfaceAlbedo *= max(.35, 1. + wsTone * wsLook.x) * (vec3(1.) + vec3(.5, .02, -.5) * wsHue * wsLook.x);
surfaceAlbedo *= 1. - wsStreak * .34;
surfaceAlbedo = mix(surfaceAlbedo, vec3(.052, .078, .014) * (.45 + wsGrain * 1.6 + wsHue), wsMoss);
surfaceAlbedo *= 1. - wsWet * .5;
#ifdef STONE_ON
surfaceAlbedo *= 1. - stPud * .55;
#endif
#endif`;

const ROUGH = `
#if defined(WORLDSTONE) && !defined(STONELITE)
metallicRoughness.g = clamp(metallicRoughness.g + wsTone * .16, .04, 1.);
metallicRoughness.g = mix(metallicRoughness.g, .95, wsMoss);
metallicRoughness.g = mix(metallicRoughness.g, max(metallicRoughness.g * .62, .36), wsWet);
#ifdef STONE_ON
metallicRoughness.g = mix(metallicRoughness.g, metallicRoughness.g * .82, stTrail);
#ifdef STONESLABS
metallicRoughness.g = mix(.96, metallicRoughness.g + (stRnd.z - .5) * .14, stFace);
#endif
#ifdef STONEHALL
metallicRoughness = mix(metallicRoughness, vec2(1., .3), stGold);
#endif
metallicRoughness.g = mix(metallicRoughness.g, .07, stPud);
#ifdef AOSTOREINMETALMAPRED
outParams.ambientOcclusionColor *= stAo;
#endif
#endif
#endif`;

/** World-space variation, moss on ledges, damp above the water, plus slab layouts (`slabs`) or stochastic tiling (without). */
export class StonePlugin extends MaterialPluginBase {
  private deepOn = false;
  private lite = false;
  constructor(material: Material, private noise: BaseTexture, private world: WorldState, private look: StoneLook, private slabs: SlabSpec | null, private o: { hall?: boolean; maps?: boolean; puddles?: number } = {}) {
    super(material, 'WorldStone', 210, { WORLDSTONE: false, STONEMAPS: false, STONESLABS: false, STONEHALL: false, STONEDEEP: false, STONELITE: false });
    this._enable(true);
  }
  /** real parallax in the joints */
  set deep(on: boolean) { if (on !== this.deepOn) { this.deepOn = on; this.markAllDefinesAsDirty(); } }
  /** the same stone on a material with the classic shader */
  cloneFor(m: Material): void { new StonePlugin(m, this.noise, this.world, this.look, this.slabs, this.o).simple = true; }
  /** flat joints and one read of noise: a fraction of the shader */
  set simple(on: boolean) { if (on !== this.lite) { this.lite = on; this.markAllDefinesAsDirty(); } }
  override getClassName(): string { return 'StonePlugin'; }
  override prepareDefines(defines: Record<string, unknown>): void {
    defines.WORLDSTONE = true;
    defines.STONEMAPS = this.o.maps !== false;
    defines.STONESLABS = !!this.slabs;
    defines.STONEHALL = !!this.o.hall;
    defines.STONELITE = this.lite;
    defines.STONEDEEP = this.deepOn && !!this.slabs && !this.o.hall;
  }
  override getSamplers(samplers: string[]): void { samplers.push('wsNoise'); }
  override getActiveTextures(list: BaseTexture[]): void { list.push(this.noise); }
  override hasTexture(t: BaseTexture): boolean { return t === this.noise; }
  override isReadyForSubMesh(): boolean { return this.noise.isReady(); }
  override getUniforms(): { ubo: { name: string; size: number; type: string }[]; fragment: string } {
    const v4 = ['wsLook', 'stFloor', 'stWall', 'stJoint', 'stTint', 'stWear', 'stEarth', 'stHallAt'];
    return {
      ubo: [...v4.map((name) => ({ name, size: 4, type: 'vec4' })), { name: 'wsWater', size: 2, type: 'vec2' }],
      fragment: `#ifdef WORLDSTONE\nuniform vec4 ${v4.join(', ')};\nuniform vec2 wsWater;\n#endif\n`,
    };
  }
  override bindForSubMesh(ubo: UniformBuffer): void {
    const l = this.look, s = this.slabs, w = this.world;
    ubo.updateFloat4('wsLook', l.vary, l.moss, l.wet, l.damp);
    if (s) {
      ubo.updateFloat4('stFloor', ...s.floor); ubo.updateFloat4('stWall', ...s.wall); ubo.updateFloat4('stJoint', ...s.joint); ubo.updateFloat4('stTint', ...s.tint);
      ubo.updateFloat4('stEarth', s.earth[0], s.earth[1], s.earth[2], 1);
    }
    const e = s?.wear;
    ubo.updateFloat4('stWear', e?.[0] ?? 0, e?.[1] ?? 0, this.o.puddles ?? e?.[2] ?? 0, e?.[3] ?? 0);
    ubo.updateFloat4('stHallAt', w.hall[0], w.hall[1], w.hall[2], 0);
    ubo.updateFloat2('wsWater', w.waterline[0], w.waterline[1]);
    ubo.setTexture('wsNoise', this.noise);
  }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: DEFS,
      CUSTOM_FRAGMENT_MAIN_BEGIN: MAIN,
      '!vec2 uvOffset=vec2\\(0\\.0,0\\.0\\);': `vec2 uvOffset=vec2(0.0,0.0);
#ifdef STONE_ON
stSetup(viewDirectionW, normalW, vBumpUV);
#elif defined(STONELITE) && defined(STONESLABS) && defined(BUMP)
stLite(vBumpUV);
#endif`,
      '!vec3 bumpNormal=TEXRD\\(bumpSampler,vBumpUV\\+uvOffset\\)\\.xyz\\*2\\.0-1\\.0;': `
#ifdef STONE_ON
vec3 bumpNormal=stBump(bumpSampler);detailNormal.xy*=1.-stPud*.95;
#else
vec3 bumpNormal=TEXRD(bumpSampler,vBumpUV+uvOffset).xyz*2.0-1.0;
#endif`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: ALBEDO,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
#ifdef STONELITE
vec3 surfaceAlbedo=baseColor.rgb;
#endif${ALBEDO}
#ifdef STONELITE
baseColor.rgb=surfaceAlbedo;
#endif`,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: ROUGH,
    };
  }
}
