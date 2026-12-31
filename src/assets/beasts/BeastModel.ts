// Animals: one skinned body lofted from cross-sections, a coat of real depth (shells of hair) and a hard part for claws, teeth and nose.
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Ctx, Quality } from '../../core/contracts';
import { type Col, Geo, PI, type V3, type Weights, abs, add, clamp, cos, cross, hypot, lerp3, max, min, mix, norm, sin, smooth, spline, sub } from '../NinaSculpt';
import { mulberry32 } from '../NinaMaterials';
import { noise3 } from '../Geometry';
import { B, BeastRig, type BeastPose, LEG, TAIL, joints } from './rig';
import { type Patch, type Region, paintCoat, sheetUv, tone } from './BeastCoat';
import { E, type Field, L, type Prim, field, grad, inward, smax } from './flesh';
import { type BeastKind, type FurKind, type Part, SPECIES, type Species } from './species';
import { type Body, Creature, CreatureMeshes, type Design, type StoneKind } from './Creatures';
import { SCORPION } from './Scorpion';
import { MUMMY } from './Mummy';
import { SENTINEL } from './Sentinel';

const DESIGNS: Partial<Record<StoneKind, Design>> = { scorpion: SCORPION, mummy: MUMMY, sentinel: SENTINEL };

const TUFTS: Record<Quality, number> = { mini: 0, safe: 0, low: 0.4, balanced: 1, ultra: 1.7 };
const SHELLS: Record<Quality, number> = { mini: 0, safe: 0, low: 4, balanced: 5, ultra: 10 };

/** base skin that remembers how long the hair is and where it lies */
class Coat extends Geo {
  hair: number[] = []; comb: number[] = []; /** where the fine hair texture lies */ tile: number[] = []; patches: Patch[] = []; /** covered by another part */ hid: number[] = [];
  override toMesh(name: string, ctx: Ctx, mat: PBRMaterial): Mesh { const m = super.toMesh(name, ctx, mat); m.setVerticesData('uv2', this.tile); return m; }
  /** last vertices once more on the other side */
  twin(v0: number, i0: number, swap: Int16Array): void {
    this.mirror(v0, i0, swap);
    for (let i = v0, n = this.hair.length; i < n; i++) { this.hair.push(this.hair[i]); this.hid.push(this.hid[i]); this.comb.push(-this.comb[i * 3], this.comb[i * 3 + 1], this.comb[i * 3 + 2]); this.tile.push(this.tile[i * 2], this.tile[i * 2 + 1]); }
  }
}
/** a ring of rays: where they start, which way the part runs, how far they lean towards it */
interface Ring { o: V3; t: V3; lean: number }
interface Chart {
  rings: Ring[]; seg: number; part: Part; region: Region; dir: 1 | -1; /** where column 0 lies */ down: V3; /** left half copies the right one */ even?: boolean;
  /** the part itself bounds the rays, the whole animal gives the surface */
  own: Field; full: Field; far: number; margin: number; sink?: (r: number) => number;
  hair?: (p: V3, n: V3) => number; round: number; k?: (r: number) => number;
}

export function build(s: Species, fine: number): { coat: Coat; hard: Geo; eyes: Geo; lay: { hair: (p: V3, n: V3, part: Part) => number; comb: (p: V3, part: Part) => V3 } } {
  const g = new Coat(), hard = new Geo(), eyes = new Geo(), tile = s.fur.tile, size = s.pelvis[1], H = s.head, span = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));
  const js = joints(s), swap = Int16Array.from(js, (j, i) => { const n = j.name, o = n.endsWith('R') ? n.slice(0, -1) + 'L' : n.endsWith('L') ? n.slice(0, -1) + 'R' : n, k = js.findIndex((e) => e.name === o); return k < 0 ? i : k; });

  // ── the flesh ──
  const q = s.paw, move = (p: Prim, o: V3): Prim => ('e' in p ? { ...p, e: add(p.e, o) } : { ...p, a: add(p.a, o), b: add(p.b, o) });
  const pawOf = (c: V3): Prim[] => [
    E([c[0], q.h * 0.62, c[2] - q.l * 0.12], [q.w * 0.8, q.h * 0.56, q.l * 0.62], q.h * 0.5), E([c[0], q.h * 0.42, c[2] + q.l * 0.2], [q.w * 0.95, q.h * 0.46, q.l * 0.55], q.h * 0.4),
    ...[-0.7, -0.25, 0.25, 0.7].map((x) => { const r = q.w * 0.29, l = abs(x) > 0.5 ? 0.74 : 0.98; return L([c[0] + x * q.w * 0.85, q.h * 0.66, c[2] + q.l * 0.22], [c[0] + x * q.w * 1.04, r * 1.05, c[2] + q.l * l - r], r * 1.02, r, r * 0.55); }),
  ];
  const floor = (f: Field): Field => (x, y, z) => { const d = f(x, y, z); return y < 0.03 ? smax(d, 0.003 - y, 0.012) : d; };
  // the mouth: everything below the lips is cut away in front of its corner
  const My = H[1] + s.mouth, Mz = H[2] + s.corner, bite = (f: Field): Field => (x, y, z) => { const d = f(x, y, z); return z > Mz - 0.12 * size && y < My + 0.08 ? smax(d, My - y - 0.3 * size * smooth(Mz, Mz - 0.05 * size, z), 0.004) : d; };
  const skullP = s.skull.map((p) => move(p, H)), faceP = s.face.map((b) => ({ ...b, c: add(b.c, H) }));
  const whole = [...s.trunk, ...s.hindM, ...s.foreM, ...pawOf(s.hind[3]), ...pawOf(s.fore[3]), ...skullP], full = bite(floor(field(whole, [...s.relief, ...faceP]))), head = bite(field(skullP, faceP)), trunk = field(s.trunk, s.relief), jawF = field(s.jaw.map((p) => move(p, H))), jawCut: Field = (x, y, z) => smax(jawF(x, y, z), y - My + 0.0015, 0.005);
  const limbs = [true, false].map((hind) => { const c = hind ? s.hind : s.fore; return { hind, c, own: field(hind ? s.hindM : s.foreM, [], false), sym: field(hind ? s.hindM : s.foreM) }; });

  // ── who carries the skin: a function of the place only, so parts that overlap move as one ──
  const line = [B.pelvis, B.spine, B.chest, B.neck, B.head].map((b) => ({ b, at: js[b].at })), planes = line.slice(1).map((e, i) => { const a = line[i].at, d = norm(sub(e.at, a)), f = i < 3 ? norm(sub(line[i + 2].at, e.at)) : ([0, 0, 1] as V3); return { b: e.b, at: e.at, n: norm(add(d, f)), soft: i === 3 ? 0.075 * size : 0.15 * size }; });
  const spineW = (p: V3): [number, number][] => { const out: [number, number][] = [[B.pelvis, 1]]; for (const e of planes) { const v = sub(p, e.at), t = smooth(-e.soft, e.soft, v[0] * e.n[0] + v[1] * e.n[1] + v[2] * e.n[2]); if (t <= 0) break; out[out.length - 1][1] *= 1 - t; out.push([e.b, t]); } return out; };
  const along = (c: readonly V3[], p: V3): number => { // place along the leg: 0 hip, 1 pad, below zero above the hip
    let best = 9, t = 0; const x = abs(p[0]);
    for (let i = -1; i < 3; i++) { const a = i < 0 ? add(c[0], sub(c[0], c[1]), 0.6) : c[i], b = c[i + 1], e = sub(b, a), v = sub([x, p[1], p[2]], a), f = clamp((v[0] * e[0] + v[1] * e[1] + v[2] * e[2]) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2)), d = hypot(v[0] - e[0] * f, v[1] - e[1] * f, v[2] - e[2] * f); if (d < best) { best = d; t = i < 0 ? (f - 1) * 0.2 : (i + f) / 3; } }
    return t;
  };
  const share = (p: V3, i: number, t: number): number => (t < -0.199 ? 0 : smooth(-0.2, 0.24, t) * smooth(0.24 * size, 0.02 * size, limbs[i].sym(p[0], p[1], p[2])) * smooth(0, 0.1 * size, abs(p[0])));
  const skinW = (p: V3, part: Part): Weights => {
    if (part === 'paw' || part === 'leg' || part === 'body') {
      const t0 = along(s.hind, p), t1 = along(s.fore, p), a = share(p, 0, t0), b = min(1 - a, share(p, 1, t1)), side = p[0] > 0 ? 1 : 0, out = spineW(p); for (const e of out) e[1] *= 1 - a - b;
      for (const [w, t, o, c] of [[a, t0, LEG[side], s.hind], [b, t1, LEG[2 + side], s.fore]] as const) if (w > 0.002) {
        const k1 = smooth(1 / 3 - 0.075, 1 / 3 + 0.075, t), k2 = smooth(2 / 3 - 0.075, 2 / 3 + 0.075, t), k3 = smooth(-0.55 * q.l, 0, p[2] - c[3][2]) * smooth(q.h * 1.9, q.h * 0.9, p[1]);
        out.push([o, w * (1 - k1)], [o + 1, w * k1 * (1 - k2)], [o + 2, w * k1 * k2 * (1 - k3)], [o + 3, w * k1 * k2 * k3]);
      }
      return out;
    }
    return spineW(p);
  };

  // ── how the coat lies ──
  const loc = (p: V3): V3 => sub(p, H), low = (p: V3): number => smooth(0.72 * size, 0.42 * size, p[1]) * smooth(H[2], H[2] - 0.2 * size, p[2]);
  const hairAt = (p: V3, n: V3, part: Part): number => {
    const h = loc(p), f = s.fur;
    if (part === 'paw') return p[1] < q.h * 0.25 ? 0 : f.leg * 0.45;
    let l = mix(f.body, f.belly, smooth(-0.2, -0.9, n[1])); l = mix(l, f.neck, smooth(s.fore[0][2] - 0.1 * size, s.neck[2] + 0.02, p[2]) * smooth(0.45 * size, 0.7 * size, p[1])); l = mix(l, f.leg * (1 + 1.4 * smooth(0.1, -0.7, n[2])), low(p));
    const e = hypot(abs(h[0]) - s.eye[0], h[1] - s.eye[1], h[2] - s.eye[2]) / s.eyeR; if (h[2] < -0.12 * size) return l;
    l = mix(l, f.head * mix(1, 0.16, smooth(s.eye[2] * 0.8, s.snout * 0.8, h[2])) * (1 + 1.6 * smooth(0.02 * size, -0.05 * size, h[1]) * smooth(s.eye[2] * 1.05, s.eye[2] * 0.5, h[2])), smooth(-0.1 * size, 0.05 * size, h[2]));
    return h[2] > s.snout - 0.03 * size || (h[2] > s.corner - 0.01 && h[1] < s.mouth + 0.006) ? 0 : l * smooth(1.35, 2.8, e);
  };
  const combAt = (p: V3, part: Part): V3 => { if (part === 'paw') return [0, -0.3, 1]; if (part === 'jaw') return [0, -0.4, -1]; const h = smooth(s.neck[2] - 0.1 * size, H[2], p[2]), l = low(p); return norm(lerp3([0, -0.28 - 0.75 * h, -1], [0, -1, -0.3], l)); };

  const chart = (o: Chart): void => {
    const half = Math.round((o.seg * fine) / 2), seg = half * 2, first = g.pos.length / 3, i0 = g.idx.length, P: V3[][] = [], N: V3[][] = [], K: number[][] = [];
    o.rings.forEach((r, ri) => {
      const t = r.t, dn = o.down[0] * t[0] + o.down[1] * t[1] + o.down[2] * t[2], down = norm(add(o.down, t, -dn)), side: V3 = norm(cross(t, down)), cl = cos(r.lean), sl = sin(r.lean), p: V3[] = [], nn: V3[] = [], k: number[] = [];
      for (let i = 0; i <= (o.even ? half : seg - 1); i++) {
        const a = (i / seg) * 2 * PI, u = add(down, [0, 0, 0]), c = cos(a) * cl, w = sin(a) * cl, d: V3 = [u[0] * c + side[0] * w + t[0] * sl, u[1] * c + side[1] * w + t[1] * sl, u[2] * c + side[2] * w + t[2] * sl];
        let R = o.margin ? inward(o.own, r.o, d, o.far) + o.margin : o.far; const inside = o.full(r.o[0] + d[0] * R, r.o[1] + d[1] * R, r.o[2] + d[2] * R); R = inward(o.full, r.o, d, R);
        let v: V3 = add(r.o, d, R); const n = grad(o.full, v[0], v[1], v[2], 0.0022), z = o.sink ? o.sink(ri) : 0; if (z) v = add(v, n, -z);
        if (o.even && (i === 0 || i === half)) v = [0, v[1], v[2]];
        p.push(v); nn.push(n); k.push(inside < -0.007 ? 1 : 0);
      }
      if (o.even) for (let i = half + 1; i < seg; i++) { const j = seg - i; p.push([-p[j][0], p[j][1], p[j][2]]); nn.push([-nn[j][0], nn[j][1], nn[j][2]]); k.push(k[j]); }
      p.push(p[0]); nn.push(nn[0]); k.push(k[0]); P.push(p); N.push(nn); K.push(k);
    });
    // length measured along the middle columns
    const at: number[] = [0], cols = [0.25, 0.5, 0.75].map((f) => Math.round(f * seg)); for (let r = 1; r < P.length; r++) at.push(at[r - 1] + max(0.001, cols.reduce((m, c) => { const d = sub(P[r][c], P[r - 1][c]); return m + hypot(d[0], d[1], d[2]); }, 0) / 3));
    const run = at[at.length - 1], reps = max(1, Math.round(o.round / tile)), patch: Patch = { region: o.region, part: o.part, cols: seg + 1, v: at.map((v) => v / run), p: [], n: [], k: [], h: [], len: run, round: o.round, dir: o.dir, hair: 0 };
    P.forEach((row, r) => row.forEach((p, i) => {
      const n = N[r][i], ao = 1.12 * (1 - 0.3 * smooth(0.1, -0.9, n[1])), f = 1.15 / tile, nz = noise3(p[0] * f + 5, p[1] * f, p[2] * f * 0.6, 3) * 0.65 + noise3(p[0] * f * 2.3, p[1] * f * 2.3 + 9, p[2] * f * 1.5, 5) * 0.35, tuft = o.part === 'paw' ? 0 : nz * s.tuft, sh = ao * (1 + tuft * 0.22), [U, V] = sheetUv(o.region, i / seg, patch.v[r]), k = o.k ? o.k(r) : 0;
      patch.p.push(p); patch.n.push(n); patch.k.push(k); g.vert(p, n, U, V, [sh, sh, sh], o.part === 'jaw' ? [[B.jaw, 1]] : skinW(p, o.part)); g.tile.push((i / seg) * reps, at[r] / tile);
      const len = o.hair ? o.hair(p, n) : hairAt(p, n, o.part); patch.hair = max(patch.hair, len); patch.h.push(len); g.hair.push(len * (1 + tuft)); const m = combAt(p, o.part); g.comb.push(m[0], m[1], m[2]); g.hid.push(K[r][i]);
    }));
    patch.hair = clamp(patch.hair * 1.1, 0.01, 0.05); g.patches.push(patch); g.grid(first, P.length, seg + 1);
    // what lies inside another part is never seen
    const keep = g.idx.splice(i0); for (let i = 0; i < keep.length; i += 3) if (!(g.hid[keep[i]] && g.hid[keep[i + 1]] && g.hid[keep[i + 2]])) g.idx.push(keep[i], keep[i + 1], keep[i + 2]);
  };
  /** points along a smooth line with their directions */
  const curve = (pts: readonly V3[]): ((t: number) => { p: V3; d: V3 }) => {
    const f = [0, 1, 2].map((i) => spline(pts.map((p, k) => [k / (pts.length - 1), p[i]] as const))), p = (t: number): V3 => [f[0](t), f[1](t), f[2](t)]; return (t) => ({ p: p(t), d: norm(sub(p(min(1, t + 0.01)), p(max(0, t - 0.01)))) });
  };
  const fan = (p: V3, t: V3, list: number[]): Ring[] => list.map((l) => ({ o: p, t, lean: l }));

  // ── trunk and neck ──
  {
    const c = curve(s.axis), a = c(0), n = Math.round(42 * fine);
    chart({ rings: [...fan(a.p, a.d, [-1.5, -1.25, -1, -0.76, -0.54, -0.34, -0.16]), ...span(0, 0.97, n).map((t) => { const e = c(t); return { o: e.p, t: e.d, lean: 0 }; })], seg: 40, part: 'body', region: 'body', dir: -1, down: [0, -1, 0], even: true, own: trunk, full, far: 0.95 * size, margin: 0.05 * size, round: 2 * PI * s.wide * 1.3 });
  }
  // ── head ──
  {
    const z0 = s.eye[2] * 0.25, z1 = s.snout - (s.snout - s.eye[2]) * 0.3, y = (z: number): number => mix(0.01, s.mouth * 0.38, smooth(s.eye[2] * 0.4, s.snout * 0.75, z)), o = (z: number): V3 => add(H, [0, y(z), z]), f: V3 = [0, 0, 1];
    chart({ rings: [...fan(o(z0), f, [-0.8, -0.55, -0.35, -0.16]), ...span(z0, z1, Math.round(34 * fine)).map((z) => ({ o: o(z), t: f, lean: 0 })), ...fan(o(z1), f, [0.12, 0.25, 0.4, 0.56, 0.74, 0.94, 1.15, 1.36, 1.54])], seg: 44, part: 'head', region: 'head', dir: -1, down: [0, -1, 0], even: true, own: head, full, far: 0.5 * size, margin: 0.055 * size, round: 2 * PI * s.eye[0] * 1.5, k: (r) => r });
    const J = add(H, [0, s.mouth - 0.012, 0]), j0 = s.jawAt[2], j1 = s.snout * 0.8;
    chart({ rings: [...fan(add(J, [0, 0, j0]), f, [-1.2, -0.6, -0.25]), ...span(j0, j1, Math.round(12 * fine)).map((z) => ({ o: add(J, [0, 0, z]), t: f, lean: 0 })), ...fan(add(J, [0, 0, j1]), f, [0.3, 0.6, 0.95, 1.3, 1.54])], seg: 24, part: 'jaw', region: 'jaw', dir: -1, down: [0, -1, 0], even: true, own: jawCut, full: jawCut, far: 0.3 * size, margin: 0, round: 0.16, hair: (p, n) => (n[1] > 0.3 || p[1] > My - 0.008 ? 0 : s.fur.head * mix(0.7, 0.35, smooth(j0, s.snout, p[2] - H[2]))) });
  }
  // the inside of the mouth is wet and dark
  for (let i = 0; i < g.pos.length / 3; i++) {
    const y = g.pos[i * 3 + 1] - My, z = g.pos[i * 3 + 2] - Mz, up = g.nor[i * 3 + 1], jaw = g.mi[i * 4] === B.jaw;
    if (z > -0.03 * size && abs(y) < 0.012 && (jaw ? up > 0.55 : up < -0.6)) { const l = 0.045 / max(0.03, s.coat('jaw', H, [0, 1, 0], 0, [0, 0, 0])[0]); g.col[i * 4] = l; g.col[i * 4 + 1] = l * 0.22; g.col[i * 4 + 2] = l * 0.2; g.hair[i] = 0; }
  }

  // ── ears: two leaves with a dark hollow, thick at the root ──
  for (const side of [1, -1]) for (const front of [1, 0]) {
    const patch: Patch = { region: front ? 'earF' : 'earB', part: 'ear', cols: 9, v: [], p: [], n: [], k: [], h: [], len: s.ear.h, round: s.ear.w * 2, dir: 1, hair: 0.018 }, first = g.pos.length / 3, N = 10, M = 8, r = s.ear, bone = side > 0 ? B.earR : B.earL;
    const leaf = (u: number, v: number): V3 => {
      const wide = r.w * mix(Math.sqrt(max(0, 1 - v * v)), max(0, 1 - v) ** 0.8 * (1 + 0.95 * v), r.round), x = u * wide, y = v * r.h - 0.16 * r.h, th = r.thick * (1 - u * u) * (1 - v * 0.6) * (front ? 0.35 : -1), z = -(1 - u * u) * wide * (0.9 - r.thick * 26) + th + 0.25 * r.w * (1 - v);
      const co = cos(r.out), so = sin(r.out), yaw = 0.35, X = x * cos(yaw) + z * sin(yaw), Z = -x * sin(yaw) + z * cos(yaw);
      return [H[0] + side * (r.at[0] + X * co + y * so), H[1] + r.at[1] - X * so + y * co, H[2] + r.at[2] + Z - y * r.back];
    };
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
      const v = (i / N) * 0.985, u = (j / M) * 2 - 1, p = leaf(u, v), a = sub(leaf(u + 0.05, v), leaf(u - 0.05, v)), b = sub(leaf(u, v + 0.02), leaf(u, v - 0.02));
      let n = norm(cross(a, b)); if (n[2] > 0 !== !!front) n = [-n[0], -n[1], -n[2]];
      const l = front ? 0.32 + 0.75 * abs(u) ** 1.5 + 0.25 * v : 1.1, [U, V] = sheetUv(patch.region, u * 0.5 + 0.5, i / N); if (!j) patch.v.push(i / N);
      patch.p.push(p); patch.n.push(n); patch.k.push(front); g.vert(p, n, U, V, [l, l, l], [[bone, smooth(0, 0.35, v)], [B.head, 1 - smooth(0, 0.35, v)]]); g.tile.push(u * 0.4, (v * r.h) / tile);
      g.hair.push(s.fur.head * (front ? 0.3 + 0.9 * abs(u) ** 3 : 0.75) * (1 - 0.5 * v)); g.comb.push(side * (front ? -0.5 * u : 0.2), 1, 0); g.hid.push(0);
    }
    g.grid(first, N + 1, M + 1); if (side > 0) g.patches.push(patch);
  }

  // ── legs ──
  const v0 = g.pos.length / 3, i0 = g.idx.length, h0 = hard.pos.length / 3, hi0 = hard.idx.length;
  for (const { hind, c, own } of limbs) {
    const bone = LEG[hind ? 1 : 3], up = add(c[0], sub(c[0], c[1]), 0.25), C = curve([up, c[0], lerp3(c[0], c[1], 0.5), c[1], lerp3(c[1], c[2], 0.5), c[2], lerp3(c[2], c[3], 0.6), add(c[3], [0, -0.004, 0])]), n = Math.round(34 * fine), ts = span(0.04, 0.985, n);
    chart({ rings: ts.map((t) => { const e = C(t); return { o: e.p, t: e.d, lean: 0 }; }), seg: 26, part: 'leg', region: hind ? 'hind' : 'fore', dir: 1, down: [0, 0, -1], own, full, far: 0.33 * size, margin: 0.05 * size, sink: (r) => 0.003 * smooth(0.4, 0.2, ts[r]), round: 2 * PI * 0.075 * size, k: (r) => ts[r] });
    // paw with four toes
    const f: V3 = [0, 0, 1], y = q.h * 0.42, za = c[3][2] - q.l * 0.25, zb = c[3][2] + q.l * 0.42, own2 = floor(field(pawOf(c[3]), [], false));
    chart({ rings: [...fan([c[3][0], y, za], f, [-1.5, -1.1, -0.7, -0.3]), ...span(za, zb, Math.round(7 * fine)).map((z) => ({ o: [c[3][0], y, z] as V3, t: f, lean: 0 })), ...fan([c[3][0], y, zb], f, [0.25, 0.5, 0.75, 1, 1.25, 1.5])], seg: 34, part: 'paw', region: 'paw', dir: 1, down: [0, -1, 0], own: own2, full, far: q.l * 1.6, margin: 0.006, round: 2 * PI * q.w });
    [-0.7, -0.25, 0.25, 0.7].forEach((x, t) => { const X = c[3][0] + x * q.w * 1.04, z = c[3][2] + q.l * (t % 3 ? 0.95 : 0.71), y1 = q.w * 0.3; cone(hard, [X, y1 * 1.1, z - q.claw * 0.25], [X, max(0.003, y1 * 1.1 - q.claw * 0.6), z + q.claw * 0.85], q.claw * 0.2, s.fur.body > 0.05 ? [0.16, 0.13, 0.1] : [0.05, 0.04, 0.035], [[bone + 3, 1]], q.claw * 0.22); });
  }
  g.twin(v0, i0, swap); hard.mirror(h0, hi0, swap);

  // ── tail ──
  {
    const T = s.tail, long = T.len > 0.3, ts = [-0.09, -0.05, ...span(0, 0.94, Math.round((long ? 22 : 6) * fine)), 0.985, 1], first = g.pos.length / 3, seg = 14, run = T.len * 1.09, patch: Patch = { region: 'tail', part: 'tail', cols: seg + 1, v: ts.map((t) => (t + 0.09) / 1.09), p: [], n: [], k: [], h: [], len: run, round: 0.2, dir: 1, hair: clamp(s.fur.tail * 1.1, 0.012, 0.05) };
    ts.forEach((t, r) => { for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * 2 * PI, R = T.r(clamp(t)) * (t > 0.94 ? Math.sqrt(max(0.001, 1 - ((t - 0.94) / 0.061) ** 2)) : 1), n = norm([sin(a), -cos(a), t > 0.94 ? -(t - 0.94) * 16 : 0]), p: V3 = [sin(a) * R, T.at[1] - cos(a) * R, T.at[2] - T.len * t], v = clamp(t) * TAIL, w: [number, number][] = [[B.pelvis, 1 - smooth(-0.1, 0.08, t)]];
      for (let b = 0; b < TAIL; b++) w.push([B.tail0 + b, max(0, smooth(b - 0.4, b + 0.4, v) - (b < TAIL - 1 ? smooth(b + 0.6, b + 1.4, v) : 0)) * smooth(-0.1, 0.08, t)]);
      const l = 1.1 * (1 - 0.25 * smooth(0, -1, n[1])), [U, V] = sheetUv('tail', i / seg, patch.v[r]); patch.p.push(p); patch.n.push(n); patch.k.push(clamp(t)); g.vert(p, n, U, V, [l, l, l], w); g.tile.push((i / seg) * max(1, Math.round((2 * PI * T.r(0.4)) / tile)), (run * patch.v[r]) / tile);
      g.hair.push(s.fur.tail * mix(0.35, 1, smooth(-0.05, 0.3, t)) * mix(1, 0.6, smooth(0.9, 1, t))); g.comb.push(0, -0.15, -1); g.hid.push(0);
    } });
    g.patches.push(patch); g.grid(first, ts.length, seg + 1);
  }

  // ── nose, teeth, tongue, eyes ──
  const bone: Weights = [[B.head, 1]], jawW: Weights = [[B.jaw, 1]], k = s.tooth, ivory: Col = [0.6, 0.52, 0.38];
  /** half width of the muzzle or jaw at the lips */
  const lipX = (f: Field, y: number, z: number): number => inward(f, add(H, [0, y, z]), [1, 0, 0], 0.3 * size);
  { // nose leather: a wide wedge sunk into the muzzle, with a groove and two nostrils
    const n0 = hard.pos.length / 3, a = s.nose[2], c0 = add(H, [0, s.nose[1], 0]), c: V3 = [0, c0[1], H[2] + inward(head, c0, [0, 0, 1], 0.8 * size) - a * 0.2]; blob(hard, c, [a, a * 0.72, a * 0.6], s.mark.nose, bone, 20);
    for (let i = n0; i < hard.pos.length / 3; i++) {
      const x = (hard.pos[i * 3] - c[0]) / a, y = (hard.pos[i * 3 + 1] - c[1]) / (a * 0.72), z = (hard.pos[i * 3 + 2] - c[2]) / (a * 0.6), narrow = mix(1, 0.5, smooth(0.1, -0.95, y)), hole = Math.exp(-(((abs(x) - 0.52) / 0.24) ** 2) - ((y + 0.02 - abs(x) * 0.1) / 0.3) ** 2) * smooth(0.1, 0.5, z), rib = Math.exp(-((x / 0.09) ** 2)) * smooth(0.4, -0.2, y);
      hard.pos[i * 3] = c[0] + x * a * narrow; hard.pos[i * 3 + 2] -= a * (0.3 * hole + 0.1 * rib); const d = 1 - 0.85 * max(hole, rib * 0.7); for (let e = 0; e < 3; e++) hard.col[i * 4 + e] *= d;
    }
  }
  for (const sx of [1, -1]) for (let i = 0; i < (s.mark.whisker ? 7 : 0); i++) {
    const z = s.snout - s.nose[2] * (1.6 + 0.55 * (i % 4)), y = s.mouth + s.nose[2] * (0.6 + 0.5 * (i % 3)), l = s.nose[2] * 5.4 * s.mark.whisker * (0.75 + 0.35 * ((i * 0.37) % 1)), a = add(H, [sx * (lipX(head, y, z) - 0.001), y, z]);
    cone(hard, a, add(a, [sx * l * 0.8, l * (0.12 - 0.16 * (i % 3)), -l * 0.45]), 0.0008, [0.5, 0.47, 0.42], bone, l * 0.03);
  }
  for (const sx of [1, -1]) {
    const zc = s.snout - s.nose[2] * 1.5, y0 = s.mouth + 0.004, jz = s.snout * 0.88 - s.nose[2] * 0.4, jy = s.mouth - 0.004;
    const upper = (z: number, h: number, r: number, inn = 0.7): void => { const x = lipX(head, s.mouth + 0.008, z) * inn; cone(hard, add(H, [sx * x, y0, z]), add(H, [sx * x * 0.98, y0 - h, z - h * 0.12]), r, ivory, bone, h * 0.1); };
    const lower = (z: number, h: number, r: number, inn = 0.7): void => { const x = lipX(jawCut, s.mouth - 0.01, z) * inn; cone(hard, add(H, [sx * x, jy, z]), add(H, [sx * x, jy + h, z + h * 0.05]), r, ivory, jawW, 0); };
    upper(zc, k, k * 0.2); lower(jz, k * 0.85, k * 0.18);
    for (let i = 0; i < 5; i++) { const h = k * (0.3 + 0.16 * (i % 2) + (i > 2 ? 0.1 : 0)); upper(mix(zc - k * 0.75, s.corner + 0.012, i / 4), h, h * 0.42); lower(mix(jz - k * 0.75, s.corner + 0.012, i / 4), h * 0.85, h * 0.4); }
    for (let i = 0; i < 3; i++) { const x = sx * (i + 0.5) * k * 0.21; cone(hard, add(H, [x, y0, zc + k * 0.42 - i * k * 0.08]), add(H, [x, y0 - k * 0.28, zc + k * 0.44 - i * k * 0.08]), k * 0.11, ivory, bone, 0); cone(hard, add(H, [x * 0.85, jy, jz + k * 0.3 - i * k * 0.08]), add(H, [x * 0.85, jy + k * 0.24, jz + k * 0.32 - i * k * 0.08]), k * 0.1, ivory, jawW, 0); }
    // the eyeball sits in its socket behind a dark rim and two lids
    const R = s.eyeR, look: V3 = norm([sx * 0.66, 0.06, 0.75]), e0 = add(H, [sx * s.eye[0], s.eye[1], s.eye[2]]), in0 = add(e0, look, -3 * R), c = add(in0, look, inward(head, in0, look, 7 * R) - R * 0.5), skin = tone(s, 'head', add(e0, [0, R * 3, 0]), [0, 1, 0], 0);
    blob(hard, c, [R * 1.03, R * 0.99, R * 1.03], [0.01, 0.008, 0.008], bone, 14); eyeball(eyes, add(c, look, R * 0.13), look, R * 0.93, s.eyeCol, bone, s.slit);
    blob(eyes, add(add(c, look, R * 1.0), norm(cross([0, 1, 0], look)), R * 0.24).map((v, i) => (i === 1 ? v + R * 0.3 : v)) as unknown as V3, [R * 0.09, R * 0.09, R * 0.09], [9, 9, 9], bone, 6);
    lid(hard, c, look, R * 1.14, [s.lid, 1.7], skin, bone, sx * 0.24); lid(hard, c, look, R * 1.12, [-0.5, -1.7], [0.05, 0.04, 0.035], bone, sx * 0.24);
  }
  const tz = s.snout * 0.6; blob(hard, add(H, [0, s.mouth + k * 0.05, tz]), [lipX(jawCut, s.mouth - 0.01, tz) * 0.62, k * 0.2, (s.snout - s.corner) * 0.52], [0.2, 0.06, 0.055], jawW, 12);
  return { coat: g, hard, eyes, lay: { hair: hairAt, comb: combAt } };
}

function cone(g: Geo, a: V3, b: V3, r: number, c: Col, w: Weights, bend: number): void {
  const first = g.pos.length / 3, d = norm(sub(b, a)), x: V3 = norm(cross(d, abs(d[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0])), y = cross(d, x), N = 6;
  for (let i = 0; i <= 3; i++) for (let j = 0; j <= N; j++) {
    const t = i / 3, q = (j / N) * 2 * PI, n = norm(add([x[0] * cos(q) + y[0] * sin(q), x[1] * cos(q) + y[1] * sin(q), x[2] * cos(q) + y[2] * sin(q)], d, 0.25)), p = add(lerp3(a, b, t), n, r * (1 - t * 0.94));
    g.vert([p[0], p[1] + bend * 4 * t * (1 - t), p[2]], n, 0, 0, c, w);
  }
  g.grid(first, 4, N + 1);
}
function blob(g: Geo, c: V3, r: V3, col: Col, w: Weights, N: number): void {
  const first = g.pos.length / 3, M = N >> 1;
  for (let i = 0; i <= M; i++) for (let j = 0; j <= N; j++) {
    const a = (i / M) * PI, b = (j / N) * 2 * PI, d: V3 = [sin(a) * cos(b), cos(a), sin(a) * sin(b)];
    g.vert([c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]], norm([d[0] / r[0], d[1] / r[1], d[2] / r[2]]), 0, 0, col, w);
  }
  g.grid(first, M + 1, N + 1);
}
function eyeball(g: Geo, c: V3, f: V3, r: number, col: Col, w: Weights, slit: number): void {
  const x = norm(cross([0, 1, 0], f)), y = cross(f, x), N = 16, dark: Col = [0.004, 0.004, 0.004];
  const ring: [number, Col][] = [[0, dark], [0.4, dark], [0.46, [col[0] * 1.15, col[1] * 1.1, col[2]]], [0.68, col], [0.84, [col[0] * 0.5, col[1] * 0.4, col[2] * 0.3]], [0.92, [0.012, 0.008, 0.006]], [1.5, [0.015, 0.01, 0.008]]], first = g.pos.length / 3;
  for (const [a, k] of ring) for (let j = 0; j <= N; j++) {
    const b = (j / N) * 2 * PI, s = sin(a), sq = a < 0.45 ? slit : 1, d: V3 = norm([f[0] * cos(a) + (x[0] * cos(b) * sq + y[0] * sin(b)) * s, f[1] * cos(a) + (x[1] * cos(b) * sq + y[1] * sin(b)) * s, f[2] * cos(a) + (x[2] * cos(b) * sq + y[2] * sin(b)) * s]);
    g.vert(add(c, d, r), d, 0, 0, k, w);
  }
  g.grid(first, ring.length, N + 1);
}

/** eyelid between two heights (angles over the eye), slanted towards the nose: the stare of a hunter instead of a doll */
function lid(g: Geo, c: V3, f: V3, r: number, [a0, a1]: readonly [number, number], col: Col, w: Weights, tilt: number): void {
  const x0 = norm(cross([0, 1, 0], f)), y0 = cross(f, x0), x = add([x0[0] * cos(tilt), x0[1] * cos(tilt), x0[2] * cos(tilt)], y0, sin(tilt)), y = cross(f, x), first = g.pos.length / 3, N = 12;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= N; j++) {
    const b = (j / N - 0.5) * PI * 0.96, a = mix(a0 * (0.55 + 0.45 * cos(b)), a1, i / 4), k = cos(a), q = sin(a), d = norm([f[0] * k * cos(b) + x[0] * sin(b) + y[0] * q * cos(b), f[1] * k * cos(b) + x[1] * sin(b) + y[1] * q * cos(b), f[2] * k * cos(b) + x[2] * sin(b) + y[2] * q * cos(b)]), m = i ? 0.6 : 0.08;
    g.vert(add(c, d, r), d, 0, 0, [col[0] * m, col[1] * m, col[2] * m], w);
  }
  g.grid(first, 5, N + 1);
}

/** hair as height in alpha: a shell keeps the texels taller than its own level */
function hairTexture(ctx: Ctx, S: number): RawTexture {
  const px = new Uint8Array(S * S * 4), h = new Float32Array(S * S), tone = new Float32Array(S * S).fill(0.8), r = mulberry32(77), N = Math.round(S / 5.6);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const cx = ((i + r()) / N) * S, cy = ((j + r()) / N) * S, top = 0.45 + 0.55 * r() ** 0.7, t = 0.72 + 0.4 * r(), R = 3.5;
    for (let y = Math.floor(cy - R * 3); y <= cy + R * 3; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) {
      const d = Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) / 3) / R; if (d >= 1) continue;
      const k = ((y + S) % S) * S + ((x + S) % S), v = top * (1 - d ** 1.4); if (v > h[k]) { h[k] = v; tone[k] = t; }
    }
  }
  for (let i = 0; i < S * S; i++) { const t = (0.55 + 0.45 * tone[i] * (0.6 + 0.4 * h[i])) * 262; px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = min(255, t); px[i * 4 + 3] = h[i] * 255; }
  const t = RawTexture.CreateRGBATexture(px, S, S, ctx.scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 4; t.hasAlpha = true;
  return t;
}
/** two locks of hair side by side, roots at v = 0, tips thinning out towards v = 1 */
function tuftTexture(ctx: Ctx, W: number): RawTexture {
  const H = W * 2, a = new Float32Array(W * H), r = mulberry32(91), h = W / 2;
  for (let half = 0; half < 2; half++) for (let i = 0; i < 17; i++) {
    const x0 = h * (0.12 + 0.76 * ((i + r()) / 17)), tip = h * (0.5 + (r() - 0.5) * 0.7), top = (i % 3 ? 0.55 : 0.78) + 0.2 * r(), fat = h * (0.032 + 0.026 * r()), bow = (r() - 0.5) * h * 0.16;
    for (let y = 0; y < H * top; y++) {
      const t = y / (H * top), x = mix(x0, mix(x0, tip, 0.75), t * t) + bow * sin(t * PI), w = fat * (1 - t ** 1.6) + 0.35;
      for (let k = max(0, Math.floor(x - w - 1)); k <= min(h - 1, x + w + 1); k++) { const o = y * W + half * h + k; a[o] = max(a[o], clamp(w + 0.5 - abs(k + 0.5 - x))); }
    }
  }
  const px = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255; px[i * 4 + 3] = 255 * a[i]; }
  const t = RawTexture.CreateRGBATexture(px, W, H, ctx.scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = 4; t.hasAlpha = true; return t;
}
const CUT = 0.3;

/** meshes and materials shared by all animals of one world */
export class BeastFactory {
  /** one promise per painted coat */ readonly ready: Promise<void>[] = [];
  private hard: PBRMaterial; private hair: RawTexture | null = null; private lock: RawTexture | null = null;
  private kinds = new Map<FurKind, { meshes: Mesh[]; eye: PBRMaterial }>();
  constructor(private ctx: Ctx) { this.hard = this.mat('hard', 0.3); }
  private mat(n: string, rough: number): PBRMaterial { const m = new PBRMaterial('beast_' + n, this.ctx.scene); m.metallic = 0; m.roughness = rough; m.maxSimultaneousLights = 8; m.metallicF0Factor = 0.5; return m; }
  /** the coat is painted in a worker; until it arrives the animal wears one plain colour */
  private coat(kind: FurKind, patches: Patch[], mats: PBRMaterial[]): void {
    const { scene } = this.ctx, half = !!this.ctx.lite, c = SPECIES[kind].coat('body', [0.1, SPECIES[kind].pelvis[1], 0], [1, 0, 0], 0, [0, 0, -1]).map((v) => 255 * v ** (1 / 2.2));
    const mk = (px: Uint8Array, w: number, h: number): RawTexture => { const t = RawTexture.CreateRGBATexture(px, w, h, scene, w > 1, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = half ? 2 : 8; return t; };
    const wear = (a: RawTexture, n: RawTexture): void => {
      for (const m of mats) { m.albedoTexture = a; if (!m.name.includes('tuft')) m.bumpTexture = n; }
      // a plain twin (PlainMaterials.ts) made before the coat was painted would keep the placeholder, which is thrown away: nothing would be drawn
      for (const m of mats) { const t = scene.getMaterialByName(m.name + '_plain') as StandardMaterial | null; if (t) t.diffuseTexture = a; }
    };
    const plain = [mk(new Uint8Array([c[0], c[1], c[2], 255]), 1, 1), mk(new Uint8Array([128, 128, 255, 255]), 1, 1)] as const; wear(...plain);
    this.ready.push(new Promise((done) => {
      const put = (m: ReturnType<typeof paintCoat>): void => { if (!scene.isDisposed) { wear(mk(m.albedo, m.w, m.h), mk(m.normal, m.w, m.h)); plain.forEach((t) => t.dispose()); } done(); };
      const here = (): void => put(paintCoat(SPECIES[kind], patches, half));
      try {
        const w = new Worker(new URL('./coat.worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent<ReturnType<typeof paintCoat>>) => { w.terminate(); put(e.data); }; w.onerror = () => { w.terminate(); here(); };
        w.postMessage({ kind, patches, half });
      } catch { here(); }
    }));
  }
  /** first animal of a kind is modelled, the others share its buffers */
  private model(kind: FurKind): { meshes: Mesh[]; eye: PBRMaterial } {
    const had = this.kinds.get(kind); if (had) return had;
    const s = SPECIES[kind], { ctx } = this, { coat, hard, eyes } = build(s, ctx.lite ? 0.7 : 1), eye = new PBRMaterial('beast_eye_' + kind, ctx.scene);
    eye.metallic = 0; eye.roughness = 0.08; eye.maxSimultaneousLights = 4; eye.emissiveColor = new Color3(...s.eyeCol).scale(0.03);
    const skin = this.mat('skin_' + kind, 0.88), fur = this.mat('fur_' + kind, 0.8), tuft = this.mat('tuft_' + kind, 0.78); tuft.backFaceCulling = false; skin.backFaceCulling = false; skin.twoSidedLighting = true; for (const m of [skin, fur, tuft]) { m.albedoColor = new Color3(...s.dye); m.metallicF0Factor = 0.22; }
    if (!ctx.headless) {
      this.coat(kind, coat.patches, [skin, fur, tuft]); this.hair ??= hairTexture(ctx, ctx.lite ? 128 : 256); this.hair.coordinatesIndex = 1;
      fur.opacityTexture = this.hair; fur.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST; fur.alphaCutOff = CUT;
      this.lock ??= tuftTexture(ctx, ctx.lite ? 64 : 128); this.lock.coordinatesIndex = 1; tuft.opacityTexture = this.lock; tuft.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST; tuft.alphaCutOff = 0.36;
    }
    const meshes = [coat.toMesh(kind + '_skin', ctx, skin), hard.toMesh(kind + '_hard', ctx, this.hard), eyes.toMesh(kind + '_eyes', ctx, eye)];
    const n = ctx.headless ? 0 : SHELLS[ctx.quality];
    if (n) {
      const f = shells(coat, max(3, Math.round(n * min(1, s.fur.body / 0.02)))).toMesh(kind + '_fur', ctx, fur); f.hasVertexAlpha = true; meshes.push(f);
      meshes.push(tufts(coat, s, Math.round(s.shag.n * TUFTS[ctx.quality])).toMesh(kind + '_tuft', ctx, tuft));
    }
    for (const m of meshes) { m.setEnabled(false); m.isPickable = false; }
    const made = { meshes, eye }; this.kinds.set(kind, made); return made;
  }
  private guards = new Map<StoneKind, CreatureMeshes>();
  create(k: BeastKind, scale = 1): Body {
    if (k !== 'scorpion' && k !== 'mummy' && k !== 'sentinel') return new BeastModel(this.ctx, k, this.model(k).meshes, scale);
    const d = DESIGNS[k]; if (!d) return new BeastModel(this.ctx, 'bear', this.model('bear').meshes, scale);
    let m = this.guards.get(k); if (!m) this.guards.set(k, (m = new CreatureMeshes(this.ctx, k, d))); return new Creature(this.ctx, m, scale);
  }
}
function shells(c: Coat, n: number): Coat {
  const g = new Coat(), N = c.hair.length;
  for (let l = 0; l < n; l++) {
    const h = (l + 1) / n, base = g.pos.length / 3, shade = mix(0.42, 1.3, h ** 0.8), level = mix(CUT * 1.02, 0.97, h ** 0.85), droop = 0.85 * h ** 1.6;
    for (let i = 0; i < N; i++) {
      const len = min(c.hair[i], 0.013 + c.hair[i] * 0.3), a = i * 3; // the locks carry the rest
      for (let k = 0; k < 3; k++) { g.pos.push(c.pos[a + k] + (c.nor[a + k] * h * (1 - droop * 0.35) + c.comb[a + k] * droop) * len); g.nor.push(c.nor[a + k]); }
      g.uv.push(c.uv[i * 2], c.uv[i * 2 + 1]); g.tile.push(c.tile[i * 2], c.tile[i * 2 + 1]); g.col.push(c.col[i * 4] * shade, c.col[i * 4 + 1] * shade, c.col[i * 4 + 2] * shade, CUT / level);
      for (let k = 0; k < 4; k++) { g.mi.push(c.mi[i * 4 + k]); g.mw.push(c.mw[i * 4 + k]); }
    }
    for (let i = 0; i < c.idx.length; i += 3) { const [a, b, d] = [c.idx[i], c.idx[i + 1], c.idx[i + 2]]; if (max(c.hair[a], c.hair[b], c.hair[d]) > 0.002 && !(c.hid[a] && c.hid[b]) && !c.hid[d]) g.idx.push(base + a, base + b, base + d); }
  }
  return g;
}
/** loose locks standing off the coat where it is long: they break the outline of ruff, belly, thighs and tail */
function tufts(c: Coat, s: Species, count: number): Coat {
  const g = new Coat(), rnd = mulberry32(515), T = c.idx.length / 3, sum = new Float64Array(T), at = (a: number[], i: number, k = 3): V3 => [a[i * k], a[i * k + 1], k > 2 ? a[i * k + 2] : 0]; let all = 0;
  for (let t = 0; t < T; t++) {
    const [i, j, k] = [c.idx[t * 3], c.idx[t * 3 + 1], c.idx[t * 3 + 2]], h = min(c.hair[i], c.hair[j], c.hair[k]);
    if (h > 0.006 && !c.hid[i] && !c.hid[j] && !c.hid[k]) { const n = cross(sub(at(c.pos, j), at(c.pos, i)), sub(at(c.pos, k), at(c.pos, i))); all += hypot(n[0], n[1], n[2]) * (0.25 + (h / s.fur.neck) ** 1.3) * (s.fur.tile > 0.15 || h > s.fur.body * 1.05 ? 1 : 0.5); } sum[t] = all;
  }
  for (let q = 0; q < count && all > 0; q++) {
    const v = rnd() * all; let a = 0, b = T - 1; while (a < b) { const m = (a + b) >> 1; if (sum[m] < v) a = m + 1; else b = m; }
    let u1 = rnd(), u2 = rnd(); if (u1 + u2 > 1) { u1 = 1 - u1; u2 = 1 - u2; } const u0 = 1 - u1 - u2, I = [c.idx[a * 3], c.idx[a * 3 + 1], c.idx[a * 3 + 2]], w = [u0, u1, u2];
    const lerp = (arr: number[], k: number): V3 => { const o = [0, 0, 0]; for (let e = 0; e < 3; e++) for (let d = 0; d < k; d++) o[d] += arr[I[e] * k + d] * w[e]; return o as unknown as V3; };
    const p = lerp(c.pos, 3), n = norm(lerp(c.nor, 3)), m = lerp(c.comb, 3), dot = m[0] * n[0] + m[1] * n[1] + m[2] * n[2], h = c.hair[I[0]] * w[0] + c.hair[I[1]] * w[1] + c.hair[I[2]] * w[2], uv = lerp(c.uv, 2);
    const down = norm(add(add(m, n, -dot), [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], 0.5)), roll = (rnd() - 0.5) * 1.7, flat = norm(cross(down, n)), side = norm(add([flat[0] * cos(roll), flat[1] * cos(roll), flat[2] * cos(roll)], n, sin(roll))), len = h * s.shag.len * (0.7 + 0.6 * rnd()), wide = len * s.shag.wide * (0.75 + 0.5 * rnd());
    // colours of the skin under the lock run across it
    const e1 = sub(at(c.pos, I[1]), at(c.pos, I[0])), e2 = sub(at(c.pos, I[2]), at(c.pos, I[0])), d11 = e1[0] ** 2 + e1[1] ** 2 + e1[2] ** 2, d12 = e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2], d22 = e2[0] ** 2 + e2[1] ** 2 + e2[2] ** 2, f1 = flat[0] * e1[0] + flat[1] * e1[1] + flat[2] * e1[2], f2 = flat[0] * e2[0] + flat[1] * e2[1] + flat[2] * e2[2], det = d11 * d22 - d12 * d12 || 1, x1 = (f1 * d22 - f2 * d12) / det, x2 = (f2 * d11 - f1 * d12) / det;
    const du = x1 * (c.uv[I[1] * 2] - c.uv[I[0] * 2]) + x2 * (c.uv[I[2] * 2] - c.uv[I[0] * 2]), dv = x1 * (c.uv[I[1] * 2 + 1] - c.uv[I[0] * 2 + 1]) + x2 * (c.uv[I[2] * 2 + 1] - c.uv[I[0] * 2 + 1]), lift = 0.35 + 0.35 * rnd(), edge = (rnd() - 0.5) * 0.5, pick = rnd() < 0.5 ? 0 : 0.5, tint = 0.85 + 0.3 * rnd(), big = w[0] > w[1] ? (w[0] > w[2] ? I[0] : I[2]) : w[1] > w[2] ? I[1] : I[2], first = g.pos.length / 3;
    for (let i = 0; i < 3; i++) {
      const t = i / 2, k = p[0] === 0 ? 0 : 1, o = add(add(add(p, n, h * 0.1), down, len * t * 0.92), n, len * lift * (t - 0.45 * t * t)), shade = mix(0.6, 1.2, t) * tint * c.col[big * 4];
      for (const z of [-0.5, 0.5]) {
        const v = add(o, side, z * wide * k), nn = norm(add(n, down, 0.25 * t)); g.pos.push(v[0], v[1], v[2]); g.nor.push(nn[0], nn[1], nn[2]); g.uv.push(uv[0] + clamp(du * z * wide, -0.02, 0.02), uv[1] + clamp(dv * z * wide, -0.01, 0.01)); g.tile.push(pick + (z + 0.5) * 0.49 + 0.005, t); const tone1 = shade * (1 + edge * z * 2); g.col.push(tone1, tone1, tone1, 1);
        for (let e = 0; e < 4; e++) { g.mi.push(c.mi[big * 4 + e]); g.mw.push(c.mw[big * 4 + e]); }
      }
      if (i) g.idx.push(first + i * 2 - 2, first + i * 2 - 1, first + i * 2, first + i * 2, first + i * 2 - 1, first + i * 2 + 1);
    }
  }
  return g;
}

export class BeastModel implements Body {
  readonly root: TransformNode; readonly meshes: Mesh[] = []; readonly solid: Mesh[] = [];
  readonly rig: BeastRig; readonly nodes: TransformNode[] = []; private skeleton: Skeleton;
  readonly species: Species;
  constructor(ctx: Ctx, readonly kind: FurKind, parts: Mesh[], scale: number) {
    const { scene } = ctx, s = (this.species = SPECIES[kind]), js = joints(s), bones: Bone[] = [];
    this.root = new TransformNode('beast_' + kind, scene); this.root.scaling.setAll(scale);
    this.skeleton = new Skeleton('beastSkeleton', 'beastSkeleton', scene); this.skeleton.useTextureToStoreBoneMatrices = true;
    js.forEach((j, i) => {
      const n = new TransformNode('beast_' + j.name, scene), o = j.parent < 0 ? j.at : sub(j.at, js[j.parent].at);
      n.parent = j.parent < 0 ? this.root : this.nodes[j.parent]; n.position.set(o[0], o[1], o[2]); n.rotationQuaternion = Quaternion.Identity();
      const b = new Bone(j.name, this.skeleton, j.parent < 0 ? null : bones[j.parent], Matrix.Translation(o[0], o[1], o[2])); b.linkTransformNode(n);
      this.nodes[i] = n; bones[i] = b;
    });
    for (const p of parts) {
      const m = p.clone(p.name, this.root); m.setEnabled(true); m.hasVertexAlpha = p.hasVertexAlpha; m.skeleton = this.skeleton; m.numBoneInfluencers = 4; m.isPickable = false; m.receiveShadows = true; m.alwaysSelectAsActiveMesh = false;
      m.setBoundingInfo(m.getBoundingInfo()); this.meshes.push(m); if (!/_fur$|_tuft$/.test(p.name)) this.solid.push(m);
    }
    this.rig = new BeastRig(s, this.nodes);
  }
  update(dt: number, p: BeastPose): void { this.rig.update(dt, p); }
  setQuality(q: Quality): void { for (const m of this.meshes) if (/_fur$|_tuft$/.test(m.name)) m.setEnabled(q !== 'safe' && q !== 'mini'); }
  dispose(): void { this.skeleton.dispose(); }
  /** far away the fine shells are too small to see, the locks stay */
  near(on: boolean): void { for (const m of this.meshes) if (m.name.endsWith('_fur')) m.isVisible = on; }
  foot(leg: number, out?: Vector3): Vector3 { return this.at(LEG[leg] + 3, out); }
  /** world position of a joint */
  at(j: number, out = new Vector3()): Vector3 { this.nodes[j].computeWorldMatrix(true); return out.copyFrom(this.nodes[j].getAbsolutePosition()); }
}
