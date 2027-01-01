import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import type { Fire, MatName } from '../core/contracts';
import { clamp, type Geo, type Kit, lerp, noise3, rng, smooth, type V3 } from '../assets/Geometry';
import { EgyptProps, FERRY_ROPE } from '../assets/props/egypt';
import { SUN_DIR } from '../core/Environment';
import { bladeAngle, LeverPuzzle } from '../gameplay/PuzzleSystem';
import { boulderWay, ferry, type Gift, JarLock, Judgement, procession, TimedGate, waveOf } from '../gameplay/TombPuzzles';
import { SIGNS as SEALS, sign } from '../assets/props/sculpt';
import type { PropPart } from '../assets/PropsBuilder';
import type { Den } from '../gameplay/Beasts';
import { createGodRay } from '../shaders/GodRaysShader';
import { Tween } from './anim';
import { LevelKit } from './LevelKit';
import { Door, raft, spikes } from './Mechanics';
import { part } from './SkyCity';
import type { Game, Shot } from './World';
import { bladeHits } from './Zone4_SunSanctum';
import type { Build } from './Stages';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const TOMB = V(0, 0.05, 1080);
/** where she raises the relic for the last time; an altar stands here */
export const CROWN = V(0, 3, 1275);

// ───── levels and moving things, shared with the bot ─────
/** floor of the hall of jars, of the crypt, of the quays, surface of the river, top of the burial chamber */
export const LEVEL = { hall: -6, crypt: -8.4, quay: -8.6, water: -10.2, deck: -9, gallery: -8.2, throne: 3 } as const;
export const SPIKES = { z: [1090.6, 1094.4, 1098.2], depth: 2, period: 3.2 } as const;
export const SHAFT = {
  slabs: [[18.2, -5.6, 1155.4], [20.6, -5.2, 1150.8]], tiles: [[25.2, -5, 1149.4], [29.7, -4.8, 1150.2], [34.2, -4.6, 1149.4]],
  shuttle: { x: 40.2, y: -4.2, z0: 1155.6, z1: 1167.4, period: 11 }, blades: { x: [34.4, 30.6, 26.8], z: 1174, deck: -3.9, length: 6.4, period: 3 },
  lift: { x: 21.2, y0: -4.2, y1: -2, z: 1173.4, period: 7 },
} as const;
export const RIVER = { one: { z: 1215.4, x0: -11.5, x1: 12.5, period: 22, length: 6, low: [-5, 8], high: 2 }, two: { z: 1228.2, a: [15.5, 3.6], b: [-14.8, -3.4], period: 18, length: 4.6, low: 9.4, high: -9.6 }, three: { z: 1235.6, x0: 10.2, n: 5, gap: 6.6, speed: 1.5, afloat: 23.6, length: 4 } } as const;
export const GALLERY = { gates: [{ x: 9, seconds: 7 }, { x: -5, seconds: 10 }, { x: -16, seconds: 10 }], blades: { x: [-10.6, -13.4], z: 1246, deck: -7.6, length: 5.6, period: 2.8 }, lift: { x: 0.4, z: 1247.2, y0: 1.2, y1: 3.1, period: 7 }, tiles: [[-7, 0.8, 1251.9], [-4.2, 1.3, 1247.6]] } as const;
export const shuttleAt = (t: number): number => { const s = SHAFT.shuttle; return lerp(s.z0, s.z1, ferry(t, s.period, 0, 0.1)); };
export const barqueOne = (t: number): number => lerp(RIVER.one.x0, RIVER.one.x1, ferry(t, RIVER.one.period, 0));
export const barqueTwo = (t: number, b: 0 | 1): number => { const q = b ? RIVER.two.b : RIVER.two.a; return lerp(q[0], q[1], ferry(t, RIVER.two.period, 0, 0.1)); };
export const barqueThree = (t: number, i: number): { x: number; sunk: number } => { const q = RIVER.three, p = procession(t, i, q.n, q.speed, q.gap, q.afloat); return { x: q.x0 - p.way, sunk: p.sunk }; };
/** signs on the drums, in the order in which they turn up, and which one each jar wants: human, jackal, falcon, baboon */
const SIGNS = [1, 3, 5, 2], WANTED = [2, 0, 3, 1];
export const JARS = [[-4.2, 1155], [4.2, 1155], [-4.2, 1169.4], [4.2, 1169.4]] as const;
export const makeJarLock = (): JarLock => new JarLock([0, 1, 1, 2], WANTED);

// ───── walls ─────
type RGB = readonly [number, number, number];
type Skin = readonly [MatName, RGB?];
type Side = 'n' | 's' | 'e' | 'w';
interface Hole { at: number; w: number; h: number; base?: number }
const WHITE: RGB = [1, 1, 1], NIGHT: Skin = ['ashlar', [0.05, 0.1, 0.32]], LIME: RGB = [1.08, 0.98, 0.82], OCHRE: Skin = ['ashlar', [0.75, 0.4, 0.15]], DARK: Skin = ['templeStone', [0.42, 0.36, 0.3]];
const lines = (a: number, b: number, step: number, extra: readonly number[] = []): number[] => {
  const at = [a, b, ...extra.filter((v) => v > a + 0.01 && v < b - 0.01)].sort((p, q) => p - q).filter((v, i, l) => !i || v - l[i - 1] > 0.01), out: number[] = [];
  for (let i = 0; i + 1 < at.length; i++) { const n = Math.ceil((at[i + 1] - at[i]) / step - 0.01); for (let j = 0; j < n; j++) out.push(lerp(at[i], at[i + 1], j / n)); }
  return [...out, b];
};
/** patch between grid lines, seen from the side of `n`; no skin = a hole */
function sheet(q: Kit, us: readonly number[], vs: readonly number[], skin: (u: number, v: number) => Skin | null, at: (u: number, v: number) => V3, n: V3, shade: (u: number, v: number) => number = () => 1): void {
  const p = at(us[0], vs[0]), a = at(us[us.length - 1], vs[0]), b = at(us[0], vs[vs.length - 1]), d = [a[0] - p[0], a[1] - p[1], a[2] - p[2]], e = [b[0] - p[0], b[1] - p[1], b[2] - p[2]];
  const flip = (d[1] * e[2] - d[2] * e[1]) * n[0] + (d[2] * e[0] - d[0] * e[2]) * n[1] + (d[0] * e[1] - d[1] * e[0]) * n[2] < 0, seen = new Map<Skin, Map<number, number>>();
  for (let j = 0; j + 1 < vs.length; j++) for (let i = 0; i + 1 < us.length; i++) {
    const s = skin((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2);
    if (!s) continue;
    const g = q.g(s[0]), t = s[1] ?? WHITE;
    let ids = seen.get(s);
    if (!ids) { seen.set(s, (ids = new Map())); g.begin(30); }
    const v = (x: number, y: number): number => { const k = x + y * 1000; let id = ids.get(k); if (id === undefined) { const l = shade(us[x], vs[y]); g.tint(t[0] * l, t[1] * l, t[2] * l); ids.set(k, (id = g.v(...at(us[x], vs[y])))); } return id; };
    const A = v(i, j), B = v(i + 1, j), C = v(i + 1, j + 1), D = v(i, j + 1);
    if (flip) g.quad(A, D, C, B); else g.quad(A, B, C, D);
    g.tint(1);
  }
}
/** five-pointed star of gold leaf; e, f span the ceiling */
function star(g: Geo, p: V3, r: number, e: V3, f: V3, turn: number): void {
  const c = g.v(...p), ring = Array.from({ length: 10 }, (_, i) => { const a = turn + (i * Math.PI) / 5, q = i % 2 ? r * 0.4 : r, x = Math.cos(a) * q, y = Math.sin(a) * q; return g.v(p[0] + e[0] * x + f[0] * y, p[1] + e[1] * x + f[1] * y, p[2] + e[2] * x + f[2] * y); });
  const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
  for (let i = 0; i < 10; i++) if (n[1] > 0) g.tri(c, ring[(i + 1) % 10], ring[i]); else g.tri(c, ring[i], ring[(i + 1) % 10]);
}
interface Room {
  /** centre of the floor; length runs along z, or along x with `turn` */
  x: number; y: number; z: number; half: number; len: number; turn?: boolean;
  /** bands of the walls from the floor up: upper edge, skin */
  wall: readonly (readonly [number, ...Skin])[];
  /** the same for the end walls above that */
  gable?: readonly (readonly [number, ...Skin])[];
  /** half of the vault from the top of the wall to the crown: distance from the middle, height, skin of the piece that ends there */
  roof: readonly (readonly [number, number, ...Skin])[];
  /** openings: `at` = world x or z of their middle, base above the floor */
  holes?: Partial<Record<Side, readonly Hole[]>>;
  /** gradient of a passage: change of height over its length; such a passage has open ends */
  rise?: number; ends?: boolean;
  thick?: number; stars?: number; seed?: number;
  /** opening in the crown for the light: place along the length, half size */
  eye?: readonly [number, number];
}
/** painted chamber: what one sees from inside plus the bodies of its walls and of its vault */
function chamber(c: LevelKit, o: Room): void {
  const { half: H, len: L } = o, T = o.thick ?? 1, rise = o.rise ?? 0, ends = o.ends ?? true, top = o.wall[o.wall.length - 1][0], crown = Math.max(...o.roof.map((r) => r[1]));
  const outline: [number, number][] = [[H, top], ...o.roof.map((r): [number, number] => [r[0], r[1]])];
  const roofAt = (a: number): number => { a = Math.abs(a); let y = -Infinity; for (let i = 0; i + 1 < outline.length; i++) { const [p, q] = [outline[i], outline[i + 1]], lo = Math.min(p[0], q[0]), hi = Math.max(p[0], q[0]); if (a >= lo - 1e-6 && a <= hi + 1e-6) y = Math.max(y, hi - lo < 1e-6 ? Math.max(p[1], q[1]) : lerp(p[1], q[1], (a - p[0]) / (q[0] - p[0]))); } return y; };
  const skins = new Map<string, Skin>(), one = (m: MatName, t?: RGB): Skin => { const k = m + t; let s = skins.get(k); if (!s) skins.set(k, (s = [m, t])); return s; };
  const band = (y: number): Skin => { const b = [...o.wall, ...(o.gable ?? [])].find((w) => y < w[0]) ?? o.wall[o.wall.length - 1]; return one(b[1], b[2]); };
  // a = across, l = along
  const place = (a: number, y: number, l: number): V3 => { const h = y + rise * (l / L + 0.5); return o.turn ? [l, h, a] : [a, h, l]; };
  const light = (y: number, hi: number, corner: number): number => (0.5 + 0.5 * smooth(0, 1.5, y)) * (1 - 0.4 * smooth(hi - 1.8, hi, y)) * (0.7 + 0.3 * smooth(0, 1.6, corner));
  const holesOf = (s: Side): Hole[] => (o.holes?.[s] ?? []).map((h) => ({ ...h, at: h.at - (s === 'n' || s === 's' ? o.x : o.z) }));
  const inside = (h: Hole, u: number, v: number): boolean => Math.abs(u - h.at) < h.w / 2 && v > (h.base ?? 0) && v < (h.base ?? 0) + h.h;
  /** bodies of a wall with openings; put(u0, u1, y0, y1) */
  const solid = (list: Hole[], a: number, b: number, hi: number, put: (u0: number, u1: number, y0: number, y1: number) => void): void => {
    let u = a;
    for (const h of [...list].sort((p, q) => p.at - q.at)) { const base = h.base ?? 0; put(u, h.at - h.w / 2, -1, hi); put(h.at - h.w / 2, h.at + h.w / 2, base + h.h, hi); if (base > 0) put(h.at - h.w / 2, h.at + h.w / 2, -1, base); u = h.at + h.w / 2; }
    put(u, b, -1, hi);
  };
  const edges = (l: Hole[]): number[] => l.flatMap((h) => [h.at - h.w / 2, h.at + h.w / 2]), sills = (l: Hole[]): number[] => l.flatMap((h) => [h.base ?? 0, (h.base ?? 0) + h.h]);
  const r = rng((o.seed ?? 1) * 77 + 5);
  c.put(part(c, 'chamber', (q) => {
    const bands = o.wall.map((w) => w[0]), high = (o.gable ?? []).map((w) => w[0]);
    for (const s of [-1, 1] as const) {
      const list = holesOf(o.turn ? (s < 0 ? 's' : 'n') : s < 0 ? 'w' : 'e');
      sheet(q, lines(-L / 2, L / 2, 2.4, edges(list)), lines(0, top, 2.4, [...bands, ...sills(list)]), (u, v) => (list.some((h) => inside(h, u, v)) ? null : band(v)), (u, v) => place(s * H, v, u), o.turn ? [0, 0, -s] : [-s, 0, 0], (u, v) => light(v, crown > top + 4 ? 99 : top, L / 2 - Math.abs(u)));
      outline.slice(1).forEach((p, i) => { // the vault
        const from = outline[i], [, , m, t] = o.roof[i], sk = one(m, t), n: V3 = [-s * (p[1] - from[1]), Math.min(-0.01, -(Math.abs(from[0] - p[0]))), 0], len = Math.hypot(p[0] - from[0], p[1] - from[1]);
        if (len < 0.01) return;
        const eye = o.eye && i === outline.length - 2 ? o.eye : null, hole = eye ? 1 - eye[1] / Math.abs(from[0] - p[0]) : 2;
        sheet(q, lines(-L / 2, L / 2, 2.6, eye ? [eye[0] - eye[1], eye[0] + eye[1]] : []), lines(0, 1, clamp(2.4 / len, 0.12, 1), eye ? [hole] : []), (u, v) => (eye && v > hole && Math.abs(u - eye[0]) < eye[1] ? null : sk), (u, v) => place(s * lerp(from[0], p[0], v), lerp(from[1], p[1], v), u), o.turn ? [0, n[1], n[0]] : n, (u) => 0.55 + 0.3 * smooth(0, 2, L / 2 - Math.abs(u)));
        if (t !== NIGHT[1] || !o.stars) return;
        const g = q.g('gold').begin(20), along: V3 = o.turn ? [1, 0, 0] : [0, 0, 1], up = [(s * (p[0] - from[0])) / len, (p[1] - from[1]) / len], across: V3 = o.turn ? [0, up[1], up[0]] : [up[0], up[1], 0], k = Math.round(o.stars * L * len);
        for (let j = 0; j < k; j++) { const v = (j + 0.5) / k, u = ((j * 0.618 + 0.13) % 1) * (L - 0.6) - L / 2 + 0.3; if (eye && v > hole - 0.05 && Math.abs(u - eye[0]) < eye[1] + 0.3) continue; const w = place(s * lerp(from[0], p[0], v), lerp(from[1], p[1], v) - 0.03, u); star(g, w, 0.1 + 0.09 * r(), along, across, r() * 6); }
      });
      if (!ends) continue;
      const li = holesOf(o.turn ? (s < 0 ? 'w' : 'e') : s < 0 ? 's' : 'n'), knees = outline.flatMap((p) => [p[0], -p[0]]);
      sheet(q, lines(-H, H, 2.4, [...edges(li), ...knees]), lines(0, crown, 2.4, [...bands, ...high, ...sills(li)]), (u, v) => (li.some((h) => inside(h, u, v)) ? null : band(v)), (u, v) => place(u, Math.min(v, roofAt(u)), (s * L) / 2), o.turn ? [-s, 0, 0] : [0, 0, -s], (u, v) => light(v, 99, H - Math.abs(u)));
    }
  }), o.x, o.y, o.z);
  // bodies
  const box = (a: number, y: number, l: number, wa: number, h: number, wl: number): void => { if (wa > 0.02 && h > 0.02 && wl > 0.02) { if (o.turn) c.wall(o.x + l, o.y + y, o.z + a, wl, h, wa); else c.wall(o.x + a, o.y + y, o.z + l, wa, h, wl); } };
  for (const s of [-1, 1] as const) {
    const lo = Math.min(0, rise);
    solid(holesOf(o.turn ? (s < 0 ? 's' : 'n') : s < 0 ? 'w' : 'e'), -L / 2 - (ends ? T : 0), L / 2 + (ends ? T : 0), top + Math.abs(rise) + 0.6, (u0, u1, y0, y1) => box(s * (H + T / 2), (y0 + y1) / 2 + lo, (u0 + u1) / 2, T, y1 - y0, u1 - u0));
    if (ends) solid(holesOf(o.turn ? (s < 0 ? 'w' : 'e') : s < 0 ? 's' : 'n'), -H, H, crown + 0.6, (u0, u1, y0, y1) => box((u0 + u1) / 2, (y0 + y1) / 2, s * (L / 2 + T / 2), u1 - u0, y1 - y0, T));
    outline.slice(1).forEach((p, i) => {
      const f = outline[i], dx = p[0] - f[0], dy = p[1] - f[1], len = Math.hypot(dx, dy);
      if (len < 0.05) return;
      const a = s * ((f[0] + p[0]) / 2 + (dy / len) * 0.4), y = (f[1] + p[1]) / 2 - (dx / len) * 0.4 + rise / 2, ang = Math.atan2(dy, dx * s), ll = Math.hypot(L, rise);
      if (o.turn) c.box(o.x, o.y + y, o.z + a, ll, 0.8, len, { noGrab: true }, 0, -Math.atan2(dy, dx * s), rise ? Math.atan2(rise, L) : 0); else c.box(o.x + a, o.y + y, o.z, len, 0.8, ll, { noGrab: true }, 0, rise ? -Math.atan2(rise, L) : 0, rise ? 0 : ang);
    });
  }
}

// ───── carved things ─────
const BLUE_PANEL: Skin = ['ashlar', [0.04, 0.12, 0.3]];
const flat = (g: Geo, pts: readonly V3[], back = false): void => { const id = pts.map((p) => g.v(...p)); for (let i = 1; i + 1 < id.length; i++) if (back) g.tri(id[0], id[i + 1], id[i]); else g.tri(id[0], id[i], id[i + 1]); };
/** wings of the sun over a door, facing -z, centre at the origin */
function wingedSun(q: Kit, w: number): void {
  const g = q.g('gold'), r = w * 0.095;
  g.begin(50).push(0, 0, -0.04, Math.PI / 2, 0, 0, 1, 0.5, 1).ellipsoid(r, r, r, 14, 8).pop();
  for (const s of [-1, 1]) for (let row = 0; row < 3; row++) {
    const n = 9 - row * 2, len = w * 0.42 * (1 - row * 0.24), h = r * 0.52, b = row === 1 ? q.g('ashlar').tint(0.1, 0.3, 0.42) : g;
    for (let i = 0; i < n; i++) {
      const t = i / n, x0 = s * (r * 0.9 + len * t), x1 = s * (r * 0.9 + len * (t + 0.9 / n)), y = r * 0.9 - row * h * 1.02 + 0.025 * w * Math.sin(t * 2.4), z = -0.05 - 0.012 * (3 - row), d = h * (1.05 - 0.5 * t);
      const f: V3[] = [[x0, y, z], [x1, y, z], [x1, y - d * 0.8, z - 0.02], [(x0 + x1) / 2, y - d, z - 0.02], [x0, y - d * 0.8, z - 0.02]];
      b.begin(20); flat(b, f, s < 0);
    }
  }
  q.g('ashlar').tint(1);
}
/** one face of a door: jambs, lintel, hollow cornice and the winged sun; opening w x h, facing -z, origin on the threshold */
function portal(q: Kit, w: number, h: number): void {
  const g = q.g('templeStone').tint(1.05, 0.92, 0.72), J = 0.42, W = w + J * 2;
  for (const s of [-1, 1]) g.begin(25).push((s * (w + J)) / 2, h / 2, -0.09).box(J, h, 0.22, { bevel: 0.03, ao: 0.4 }).pop();
  g.begin(25).push(0, h + 0.36, -0.09).box(W, 0.72, 0.22, { bevel: 0.03, ao: 0 }).pop();
  g.begin(40).push(0, h + 0.75, -0.2, 0, 0, Math.PI / 2).ellipsoid(0.07, W / 2 + 0.05, 0.07, 8, 10).pop();
  const prof: [number, number][] = [[0.18, 0.8], [0.18, 0.98], [0.24, 1.16], [0.36, 1.3], [0.52, 1.38], [0.52, 1.52], [0, 1.52]];
  for (let i = 0; i + 1 < prof.length; i++) { const [a, y] = prof[i], [b, z] = prof[i + 1], n = Math.round(W / 0.34); g.begin(25); for (let k = 0; k < n; k++) { const x0 = -W / 2 + (W * k) / n, x1 = x0 + W / n, c: RGB = i > 3 ? [1.05, 0.9, 0.7] : k % 3 === 0 ? [0.95, 0.4, 0.2] : k % 3 === 1 ? [0.3, 0.55, 0.62] : [1.1, 0.95, 0.7]; const e = (p: number, u: number): number => (p === 0 ? 0 : 0.1 * ((u - 0.18) / 0.34)); g.tint(...c); g.face([x0 - (k ? 0 : e(a, a)), h + y, -a], [x0 - (k ? 0 : e(b, b)), h + z, -b], [x1 + (k === n - 1 ? e(b, b) : 0), h + z, -b], [x1 + (k === n - 1 ? e(a, a) : 0), h + y, -a]); } }
  g.tint(1);
  for (const s of [-1, 1]) { const pts = prof.map(([o, y]): V3 => [s * (W / 2 + (o ? 0.1 * ((o - 0.18) / 0.34) : 0)), h + y, -o]); g.begin(20); flat(g, [[s * W / 2, h + 0.8, 0], ...pts], s > 0); }
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const b = q.g(i === 1 ? 'gold' : 'ashlar'), x = s * (w / 2 + J * (0.25 + i * 0.25)); if (i !== 1) b.tint(0.12, 0.3, 0.4); b.begin(20); flat(b, [[x - 0.025, 0.2, -0.206], [x - 0.025, h * 1.04, -0.206], [x + 0.025, h * 1.04, -0.206], [x + 0.025, 0.2, -0.206]], true); b.tint(1); }
  q.g('gold'); g.push(0, 0, 0).pop();
  for (const m of ['gold', 'ashlar'] as const) q.g(m).push(0, h + 0.38, -0.2);
  wingedSun(q, W * 0.96);
  for (const m of ['gold', 'ashlar'] as const) q.g(m).pop();
}
/** bronze bowl on a bracket, back against the wall behind it (+z) */
function sconce(q: Kit): void {
  const b = q.g('bronze');
  b.begin(40).lathe([[0.02, -0.34], [0.05, -0.3], [0.07, -0.2], [0.2, -0.08], [0.25, 0], [0.22, 0], [0.1, -0.06]], 12);
  b.begin(20).push(0, -0.24, 0.24).box(0.09, 0.12, 0.44, { bevel: 0.02 }).pop().begin(20).push(0, -0.2, 0.46).box(0.24, 0.5, 0.06, { bevel: 0.02 }).pop();
}
export const COFFIN = { w: 1.3, h: 2.45, d: 0.95 };
/** upright case, open towards -z; the lid is shaped like the one who sleeps in it */
function coffinCase(q: Kit): void {
  const { w, h, d } = COFFIN, g = q.g('templeStone').tint(0.9, 0.72, 0.5), t = 0.12;
  for (const s of [-1, 1]) g.begin(25).push((s * (w - t)) / 2, h / 2, 0).box(t, h, d, { bevel: 0.025, ao: 0.4 }).pop();
  g.begin(25).push(0, h - t / 2, 0).box(w, t, d, { bevel: 0.025, ao: 0 }).pop();
  g.tint(0.2, 0.15, 0.1).begin(25).push(0, h / 2, d / 2 - 0.05).box(w - t, h - t, 0.1, { bevel: 0.01 }).pop();
  g.tint(0.9, 0.72, 0.5).begin(25).push(0, h + 0.07, -0.02).box(w + 0.16, 0.14, d + 0.12, { bevel: 0.03, ao: 0 }).pop().tint(1);
}
function coffinLid(q: Kit): void {
  const H = COFFIN.h - 0.16, W = COFFIN.w - 0.28;
  // half width and depth of the body from the feet to the crown
  const prof: [number, number, number][] = [[0, 0.3, 0.2], [0.06, 0.34, 0.24], [0.1, 0.3, 0.16], [0.24, 0.34, 0.15], [0.4, 0.4, 0.17], [0.55, 0.47, 0.2], [0.68, 0.5, 0.22], [0.74, 0.46, 0.2], [0.78, 0.37, 0.22], [0.86, 0.35, 0.27], [0.93, 0.31, 0.25], [0.98, 0.2, 0.17], [1, 0.05, 0.06]], n = 12;
  for (let j = 0; j + 1 < prof.length; j++) for (let k = 0; k < (j < 7 && j > 1 ? 3 : 1); k++) {
    const m = j < 7 && j > 1 ? 3 : 1, a = prof[j], b = prof[j + 1], blue = (j + k) % 2 === 1, g = q.g(blue ? 'ashlar' : 'gold');
    if (blue) g.tint(0.07, 0.2, 0.42); else g.tint(1);
    g.begin(45).grid(n, 1, (i, r, o) => { const t = (k + r) / m, an = (i / n - 0.5) * Math.PI, w = lerp(a[1], b[1], t), d = lerp(a[2], b[2], t); o[0] = Math.sin(an) * w * W * 1.08; o[1] = lerp(a[0], b[0], t) * H; o[2] = -Math.cos(an) * d; }, true).tint(1);
  }
  const g = q.g('gold');
  g.begin(50).push(0, H * 0.855, -0.24).ellipsoid(0.15, 0.2, 0.09, 12, 8).pop(); // face
  g.begin(40).push(0, H * 0.75, -0.27).box(0.055, 0.24, 0.07, { bevel: 0.02, ao: 0 }).pop(); // beard
  for (const s of [-1, 1]) { g.begin(40).tube([[s * 0.42, H * 0.6, -0.12], [s * 0.2, H * 0.57, -0.25], [-s * 0.16, H * 0.63, -0.27]], 0.06, 6); g.begin(40).tube([[-s * 0.16, H * 0.6, -0.29], [-s * 0.2, H * 0.74, -0.29]], 0.022, 5); }
  const back = q.g('templeStone').tint(0.7, 0.55, 0.36); back.begin(25).push(0, H / 2, 0.02).box(W, H, 0.09, { bevel: 0.02, ao: 0.2 }).pop().tint(1);
}
/** feather of truth, .75 m; heart of gold shaped like a small vase. Origin at the bottom */
const featherPart = (q: Kit): void => {
  const g = q.g('gold').begin(60), n = 14;
  for (const s of [1, -1]) g.grid(6, n, (i, j, o) => { const t = j / n, u = i / 6 - 0.5, w = 0.13 * Math.sin(Math.min(1, t * 1.5 + 0.12) * Math.PI * 0.5) * (t > 0.82 ? Math.sqrt(Math.max(0, 1 - ((t - 0.82) / 0.2) ** 2)) : 1); o[0] = u * 2 * w + 0.12 * smooth(0.72, 1.05, t); o[1] = 0.14 + t * 0.62 - Math.abs(u) * 0.05; o[2] = s * 0.012 + 0.03 * Math.abs(u) + (j % 2) * 0.004; }, s > 0);
  g.begin(50).tube([[0, 0, 0], [0, 0.3, 0], [0.01, 0.6, 0], [0.08, 0.78, 0]], (t) => 0.016 * (1 - t * 0.7), 6);
};
const heartPart = (q: Kit): void => {
  const g = q.g('gold');
  g.begin(50).push(0, 0, 0, 0, 0, 0, 1.15, 1, 0.8).lathe([[0, 0], [0.06, 0.01], [0.16, 0.12], [0.21, 0.26], [0.19, 0.36], [0.1, 0.42], [0.09, 0.47], [0.13, 0.5], [0.13, 0.54], [0, 0.55]], 18).pop();
  for (const s of [-1, 1]) g.begin(50).push(s * 0.235, 0.3, 0).ellipsoid(0.05, 0.075, 0.05, 8, 6).pop();
  q.g('ashlar').tint(0.5, 0.05, 0.04).begin(50).push(0, 0.27, -0.155).ellipsoid(0.055, 0.07, 0.035, 10, 6).pop().tint(1);
};
/** painted people walking along a wall towards +x, seen from -z; `h` tall */
function people(q: Kit, len: number, h: number, n: number, seed: number): void {
  const g = q.g('ashlar'), r = rng(seed);
  const shape = (x: number, c: RGB, pts: [number, number][], z = 0.02): void => { g.tint(...c).begin(20); flat(g, pts.map(([a, b]): V3 => [x + a * h, b * h, -z])); };
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + ((i + 0.5) * len) / n, skin: RGB = i % 2 ? [0.55, 0.2, 0.08] : [0.72, 0.42, 0.18], cloth: RGB = [1, 0.95, 0.82], hair: RGB = [0.04, 0.03, 0.03], k = Math.floor(r() * 4);
    for (const s of [-1, 1]) { shape(x, skin, [[s * 0.1 - 0.035, 0], [s * 0.1 + 0.09, 0], [s * 0.1 + 0.09, 0.03], [s * 0.1 + 0.03, 0.04], [s * 0.03 + 0.04, 0.42], [s * 0.03 - 0.04, 0.42]].reverse() as [number, number][]); }
    shape(x, cloth, [[-0.075, 0.5], [0.085, 0.5], [0.14, 0.24], [-0.11, 0.27]], 0.026);
    shape(x, skin, ([[-0.06, 0.49], [0.06, 0.49], [0.13, 0.76], [-0.13, 0.76]] as [number, number][]).reverse(), 0.024);
    shape(x, [0.12, 0.36, 0.46], [[-0.1, 0.77], [0.1, 0.77], [0.07, 0.71], [-0.07, 0.71]], 0.028);
    shape(x, skin, [[-0.03, 0.75], [-0.03, 0.83], [0.045, 0.83], [0.03, 0.75]], 0.026);
    shape(x, skin, [[-0.045, 0.81], [-0.045, 0.94], [0.05, 0.94], [0.075, 0.87], [0.05, 0.81]], 0.028);
    shape(x, hair, [[-0.085, 0.77], [-0.075, 0.95], [0, 0.985], [0.055, 0.95], [0.03, 0.905], [-0.02, 0.9], [-0.035, 0.77]], 0.032);
    shape(x, skin, [[0.12, 0.76], [0.3, 0.66], [0.29, 0.62], [0.09, 0.7]], 0.026); shape(x, skin, [[-0.13, 0.76], [-0.09, 0.73], [-0.14, 0.5], [-0.18, 0.5]], 0.022);
    if (k === 0) shape(x, [0.85, 0.6, 0.14], [[0.24, 0.67], [0.24, 0.72], [0.38, 0.72], [0.38, 0.67]], 0.03); else if (k === 1) shape(x, [0.2, 0.42, 0.18], [[0.29, 0.5], [0.24, 0.98], [0.3, 1.06], [0.36, 0.98], [0.31, 0.5]], 0.03); else if (k === 2) shape(x, [0.85, 0.6, 0.14], [[0.295, 0], [0.295, 1.04], [0.315, 1.04], [0.315, 0]], 0.03); else shape(x, [0.12, 0.36, 0.46], [[0.25, 0.66], [0.22, 0.78], [0.28, 0.84], [0.34, 0.78], [0.31, 0.66]], 0.03);
  }
  // ground line and a frieze above their heads
  for (const [y, t, c] of [[-0.05, 0.05, [0.1, 0.09, 0.08]], [1.1, 0.04, [0.1, 0.28, 0.4]], [1.15, 0.05, [0.78, 0.5, 0.14]]] as [number, number, RGB][]) shape(0, c, [[-len / 2 / h, y], [-len / 2 / h, y + t], [len / 2 / h, y + t], [len / 2 / h, y]], 0.015);
  g.tint(1);
}

export function* buildZone8(g: Game): Build {
  const k = new LevelKit(g, 8), P = g.props, E = new EgyptProps(g.ctx.scene, g.mats), w = g.world, head = g.ctx.headless;
  const Y = LEVEL.hall, feet = g.player.feet;

  // ───── parts of the tomb: only what can be seen from here is drawn ─────
  type Name = 'way' | 'hall' | 'shaft' | 'crypt' | 'court' | 'river' | 'gallery' | 'throne';
  // the limits lie in the middle of the doors: she can walk right up to a shut one
  const where = (p: Vector3): Name => (p.z < 1144.2 ? 'way' : p.z < 1180 ? (p.x > 13 ? 'shaft' : p.x < -13 ? 'crypt' : 'hall') : p.z < 1204.4 ? (p.x > 13 ? 'shaft' : 'court') : p.z < 1243 ? 'river' : p.z < 1256.2 ? 'gallery' : 'throne');
  const doors = {} as Record<'guard' | 'shaft' | 'crypt' | 'court' | 'river' | 'gallery' | 'throne', Door>;
  /** seconds for which a door still lets one look through: it takes a while to fall shut */
  const glimpse = new Map<string, number>();
  w.onUpdate(8, (dt) => { for (const key in doors) glimpse.set(key, doors[key as keyof typeof doors].open ? 3.2 : Math.max(0, (glimpse.get(key) ?? 0) - dt)); });
  /** which open door lets one look into a neighbour */
  const VIEW: Partial<Record<Name, Partial<Record<Name, keyof typeof doors>>>> = {
    way: { hall: 'guard' }, hall: { way: 'guard', shaft: 'shaft', crypt: 'crypt', court: 'court' }, shaft: { hall: 'shaft' }, crypt: { hall: 'crypt' },
    court: { hall: 'court', river: 'river' }, river: { court: 'river', gallery: 'gallery' }, gallery: { river: 'gallery', throne: 'throne' }, throne: { gallery: 'throne' },
  };
  const cell = (name: Name): LevelKit & { burn: (x: number, y: number, z: number, size: number, o?: { smoke?: boolean }) => Fire } => {
    const shown = (p: Vector3): boolean => { const at = where(p); const by = VIEW[at]?.[name]; return at === name || (!!by && (glimpse.get(by) ?? 0) > 0); };
    const c = k.cell(shown), fires: Fire[] = [];
    let was: boolean | null = null;
    w.onActive(8, () => { was = null; });
    w.onUpdate(8, () => { const on = shown(feet); if (on !== was) { was = on; for (const f of fires) f.setActive(on); } });
    const fire = c.fire.bind(c);
    c.fire = (x, y, z, size, lit, smoke) => { const f = fire(x, y, z, size, lit, smoke); fires.push(f); return f; };
    return Object.assign(c, { burn: (x: number, y: number, z: number, size: number, o: { smoke?: boolean } = {}) => c.fire(x, y, z, size, true, o.smoke ?? false) });
  };
  type Cell = ReturnType<typeof cell>;
  const way = cell('way'), hall = cell('hall'), shaft = cell('shaft'), crypt = cell('crypt'), court = cell('court'), river = cell('river'), gallery = cell('gallery'), throne = cell('throne');
  /** torch on a wall; `yaw` = the way the wall looks */
  const torch = (c: Cell, x: number, y: number, z: number, yaw: number, size = 0.15): void => { const s = Math.sin(yaw), d = Math.cos(yaw); c.put(part(c, 'sconce', sconce), x + s * 0.5, y, z + d * 0.5, yaw + Math.PI, { shadow: false }); c.burn(x + s * 0.5, y + 0.02, z + d * 0.5, size); };
  /** bronze bowl on three legs, with its body */
  const stand = (c: Cell, x: number, y: number, z: number, size: number): void => {
    c.put(part(c, 'stand', (q) => {
      const b = q.g('bronze'), h = size * 2.4;
      b.begin(45).lathe([[0, h * 0.7], [size * 0.5, h * 0.74], [size * 0.9, h * 0.88], [size, h], [size * 1.06, h * 1.02], [size * 0.9, h * 0.99], [size * 0.6, h * 0.88], [0, h * 0.84]], 16);
      for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3 + 0.4, u = Math.sin(a), v = Math.cos(a); b.begin(45).tube([[u * size * 0.75, h * 0.85, v * size * 0.75], [u * size * 0.4, h * 0.4, v * size * 0.4], [u * size * 0.85, 0.02, v * size * 0.85]], size * 0.08, 5); }
      q.g('ashlar').tint(0.08, 0.05, 0.04).begin(30).push(0, h * 0.9, 0).ellipsoid(size * 0.75, size * 0.2, size * 0.75, 9, 5).pop().tint(1);
    }), x, y, z, x + z);
    c.cyl(x, y, z, size * 0.9, size * 2.4, { noGrab: true });
    c.burn(x, y + size * 2.3, z, size * 0.75);
  };
  const facing = (c: Cell, x: number, y: number, z: number, yaw: number, fill: (q: Kit) => void, name = 'relief'): void => { c.put(part(c, name, fill), x, y, z, yaw + Math.PI, { shadow: false }); };
  const mural = (c: Cell, x: number, y: number, z: number, yaw: number, len: number, h: number, n: number): void => facing(c, x, y, z, yaw, (q) => people(q, len, h, n, c.nextSeed()), 'mural');
  const post = (c: Cell, x: number, y: number, z: number, height: number, radius: number): void => { c.put(E.lotusColumn({ height, radius, seed: c.nextSeed() }), x, y, z); c.cyl(x, y, z, radius * 1.05, height, { noGrab: true }); };
  const guard = (c: Cell, x: number, y: number, z: number, height: number, yaw: number): void => { c.put(E.anubis({ height, seed: c.nextSeed() }), x, y, z, yaw + Math.PI); const side = Math.abs(Math.sin(yaw)) > 0.7; c.box(x, y + height / 2, z, height * (side ? 0.34 : 0.3), height, height * (side ? 0.3 : 0.34), { noGrab: true }); };
  const say = (text: string, seconds = 4): void => g.bus.emit('toast', { text, seconds });
  const show = (shots: Shot[], text = '', done?: () => void): void => g.cutscene(shots, () => { if (text) say(text); done?.(); g.saveNow(); });

  /** plain slab with a golden sun, rises into the wall */
  const gate = (c: LevelKit, a: number, h: number): PropPart & { setOpen(t: number): void } => {
    const hung = new TransformNode('gate', g.ctx.scene), p = part(c, 'gate', (q) => { q.g('templeStone').tint(0.75, 0.55, 0.4).begin(25).push(0, h / 2, 0).box(a, h, 0.45, { bevel: 0.03, ao: 0.3 }).pop().tint(1); for (const e of [0, Math.PI]) { for (const m of ['gold', 'ashlar'] as const) q.g(m).push(0, h * 0.62, 0, 0, e).push(0, 0, -0.23); wingedSun(q, a * 0.95); for (const m of ['gold', 'ashlar'] as const) q.g(m).pop().pop(); } });
    p.root.parent = hung;
    return { root: hung, meshes: p.meshes, setOpen: (t) => { p.root.position.y = t * (h - 0.08); } };
  };
  /** stone door between two chambers with its passage; the walls of the chambers are its bodies */
  const passage = (key: keyof typeof doors, cells: Cell[], x: number, y: number, z: number, width: number, height: number, depth: number, turn: 0 | 1 = 0): void => {
    const a = (turn * Math.PI) / 2, s = Math.sin(a), q = Math.cos(a);
    k.slab(x, y, z, turn ? depth + 0.2 : width + 0.4, 0.8, turn ? width + 0.4 : depth + 0.2, { mat: 'templeStone', bevel: 0.02, look: 'none' });
    k.put(part(k, 'passage', (t) => {
      const D = depth / 2 + 0.02, W = width / 2, l = [-D, D], skin: Skin = ['glyphs', LIME], dim = (u: number): number => 0.5 + 0.3 * Math.abs(u / D);
      for (const e of [-1, 1]) sheet(t, l, lines(0, height, 2.4), () => skin, (u, v) => [e * W, v, u], [-e, 0, 0], dim);
      sheet(t, l, [-W, W], () => skin, (u, v) => [v, height, u], [0, -1, 0], dim); sheet(t, l, [-W, W], () => ['templeStone', LIME], (u, v) => [v, 0, u], [0, 1, 0], dim);
    }), x, y, z, a);
    cells.forEach((cc, i) => { const e = i ? 1 : -1; cc.put(part(cc, 'portal', (t) => portal(t, width, height)), x + s * e * depth / 2, y, z + q * e * depth / 2, a + (i ? Math.PI : 0), { shadow: false }); });
    doors[key] = new Door(k, key === 'guard' || key === 'gallery' ? gate(k, width, height) : E.stoneDoor({ width, height, seed: k.nextSeed() }), { x, y, z, width, height, turn });
  };


  yield 0.12;
  // ───────── 1. way in: buried hall, spikes, the boulder, the first guard ─────────
  const SKY = (top: number): readonly [number, number, ...Skin] => [0, top, ...NIGHT];
  chamber(way, { x: 0, y: 0, z: 1079, half: 6, len: 14, thick: 1.2, wall: [[0.7, ...DARK], [3.7, 'glyphs', LIME], [4.1, 'gold']], gable: [[9, 'ashlar', [0.5, 0.12, 0.06]]], roof: [[5.5, 4.5, ...OCHRE], [3, 5.3, ...NIGHT], SKY(5.5)], stars: 0.8, holes: { n: [{ at: 0, w: 4.2, h: 3.9 }] }, seed: 1 });
  way.slab(0, 0, 1079, 12.4, 2, 14.4, { mat: 'paving' });
  way.terrain({ mat: 'sand', x0: -6, x1: 6, z0: 1072, z1: 1086, step: 0.5, cut: -0.02, height: (x, z) => -0.06 + 3.4 * smooth(1078.6, 1071.6, z + 0.5 * noise3(x * 0.5, 1, 3) * 2) + 0.5 * smooth(2.6, 6, Math.abs(x)) * (0.6 + noise3(x * 0.4, 2, z * 0.4)) + 0.05 * noise3(x, 3, z) });
  for (const s of [-1, 1]) { guard(way, s * 3.6, 0, 1084.4, 3.4, Math.PI); way.brazier(s * 4.6, 0, 1080.8, 0.36, true); mural(way, s * 5.97, 1, 1079.6, -s * Math.PI / 2, 9, 1.9, 6); }
  way.put(E.pots({ count: 5, radius: 1, seed: 3 }), -4.7, 0, 1083, 0.4); way.put(E.pots({ count: 4, radius: 0.8, seed: 5 }), 4.9, 0.1, 1078, 1);

  chamber(way, { x: 0, y: 0, z: 1093.5, half: 2.1, len: 15, thick: 1.2, ends: false, wall: [[0.6, ...DARK], [3.2, 'glyphs', LIME], [3.4, 'gold']], roof: [[1.7, 3.4, 'templeStone', LIME], [1.7, 3.9, 'glyphs', LIME], [0, 3.9, 'templeStone', LIME]], seed: 2 });
  way.slab(0, 0, 1093.5, 4.4, 1.6, 15, { mat: 'templeStone' });
  SPIKES.z.forEach((z, i) => spikes(way, E.spikes({ width: 4.1, depth: SPIKES.depth }), { x: 0, y: 0.03, z, width: 4.1, depth: SPIKES.depth, period: SPIKES.period, phase: i / 3 }));
  for (const [s, z] of [[-1, 1088.6], [1, 1092.5], [-1, 1096.3], [1, 1100.2]] as const) torch(way, s * 2.1, 2.2, z, -s * Math.PI / 2, 0.13);

  // where two profiles of the passage meet
  for (const [y, z, n, low, w0, h0] of [[0, 1086.02, -1, 3.38, 1.7, 3.9], [0, 1100.98, 1, 3.38, 1.7, 3.9], [Y, 1125.18, -1, 3.88, 0, 0]] as const) way.put(part(way, 'collar', (q) => sheet(q, [-2.14, -1.7, 1.7, 2.14], [low, 3.9, n < 0 && w0 ? 3.9001 : 4.8], (u, v) => (Math.abs(u) < w0 && v < h0 ? null : ['templeStone', LIME]), (u, v) => [u, v, 0], [0, 0, n], () => 0.5)), 0, y, z, 0, { shadow: false });
  // the descent: a boulder falls behind her as soon as she is on the stairs
  const RUN = 21, TOP = 1101, FOOT = TOP + RUN, PIT = 3.2;
  way.stairs(0, 0, TOP, 4.2, RUN, Y, 0, 'templeStone');
  chamber(way, { x: 0, y: 0, z: TOP + RUN / 2, half: 2.1, len: RUN, rise: Y, thick: 1.2, ends: false, wall: [[0.5, ...DARK], [3.6, 'glyphs', LIME], [3.8, 'gold']], roof: [[1.5, 4.6, 'templeStone', LIME], [0, 4.6, 'templeStone', LIME]], seed: 3 });
  for (const [s, d] of [[1, 5], [-1, 11], [1, 17]] as const) torch(way, s * 2.1, 2.3 + (Y * d) / RUN, TOP + d, -s * Math.PI / 2, 0.13);
  // pit at the foot of the stairs that swallows it
  chamber(way, { x: 0, y: Y - 14, z: FOOT + PIT / 2, half: 2.1, len: PIT, thick: 1.2, ends: false, wall: [[6, 'caveRock', [0.4, 0.36, 0.32]], [13.4, ...DARK], [17.6, 'glyphs', LIME], [17.8, 'gold']], roof: [[1.5, 18.6, 'templeStone', LIME], [0, 18.6, 'templeStone', LIME]], seed: 4 });
  for (const s of [-1, 1]) way.put(part(way, 'pitWall', (q) => sheet(q, lines(-2.1, 2.1, 2.4), lines(0, 13.4, 2.4), () => DARK, (u, v) => [u, v, 0], [0, 0, -s], (_u, v) => 0.15 + 0.85 * smooth(3, 13, v))), 0, Y - 14, s < 0 ? FOOT : FOOT + PIT, 0, { shadow: false });
  way.slab(0, Y - 13.9, FOOT + PIT / 2, 4.4, 1, PIT + 0.4, { mat: 'caveRock', shadow: false });
  k.wall(0, Y - 7.6, FOOT - 0.6, 4.4, 13, 1.2); k.wall(0, Y - 7.6, FOOT + PIT + 0.6, 4.4, 13, 1.2);
  for (const [x, z, s] of [[-1.1, 0.8, 0.9], [0.9, 2.2, 1.1], [0.2, 0.7, 0.6]] as const) way.put(P.rock({ w: s, h: s, d: s, mat: 'templeStone', seed: way.nextSeed() }), x, Y - 13.6, FOOT + z);

  const ways = new LeverPuzzle(4); // 0 the boulder lies in the pit, 1 wheel at the river, 2 seal of the burial chamber, 3 the altar has risen
  const BR = 1.55, ball = P.rock({ w: BR * 2, h: BR * 2, d: BR * 2, mat: 'templeStone', seed: 81 });
  way.put(ball, 0, -60, TOP, 0, { live: true });
  ball.setEnabled(false);
  let rolling = -1, thud = false, rumble: { stop(): void } | null = null;
  const stopBall = (): void => { rolling = -1; thud = false; ball.setEnabled(false); rumble?.stop(); rumble = null; };
  w.onUpdate(8, (dt) => {
    if (ways.pulled[0]) return;
    if (rolling < 0) { if (g.playing() && feet.z > TOP + 1.6 && feet.z < TOP + 8) { rolling = 0; g.audio.play('tileShake', V(0, 3, TOP)); say('Głaz! Uciekaj!', 2.5); } return; }
    if (feet.z < TOP + 0.5 && rolling > 0.2 && !g.playing()) { stopBall(); return; }
    rolling += dt;
    const s = boulderWay(rolling, RUN + 1.6), z = TOP - 1.4 + s, fall = Math.max(0, rolling - 0.35), past = z > FOOT + 0.4;
    if (rolling > 0.35 && !ball.isEnabled()) { ball.setEnabled(true); g.audio.play('tileFall', V(0, 1, TOP)); g.fx.dust(V(0, 0.4, TOP - 1), 3); }
    if (s > 0 && !rumble && !past) rumble = g.audio.loop('gears', ball.position, 1, 6);
    const ground = (Y * clamp(z - TOP, 0, RUN)) / RUN + BR, floor = past ? -99 : ground;
    ball.position.set(0, past ? ball.position.y - dt * (6 + 14 * (rolling - drop)) : Math.max(floor, 4.6 - 14 * fall * fall), past ? Math.min(FOOT + PIT - BR, z) : z);
    if (!past) drop = rolling;
    ball.rotation.x = s / BR;
    if (past && !thud && ball.position.y < Y - 12.5) { thud = true; rumble?.stop(); rumble = null; g.audio.play('land', ball.position.clone(), 1); g.fx.dust(V(0, Y, FOOT + PIT / 2), 3); ways.pull(0); ball.position.y = Y - 12.6; g.saveNow(); }
    if (!past && g.playing() && Math.abs(feet.z - z) < BR + 0.25 && feet.z < FOOT + 0.3 && feet.y < ball.position.y + BR) g.setback('głaz', 30);
  });
  let drop = 0;

  const RZ = 1134.2; // room of the first guard
  chamber(way, { x: 0, y: Y, z: RZ, half: 8, len: 18, wall: [[0.9, ...DARK], [4, 'glyphs', LIME], [4.35, 'gold']], gable: [[5, 'templeStone', LIME], [9, 'ashlar', [0.5, 0.12, 0.06]]], roof: [[7.2, 5, ...OCHRE], [5, 5, 'templeStone', LIME], [5, 6.3, 'glyphs', LIME], [0, 6.6, ...NIGHT]], stars: 0.7, holes: { s: [{ at: 0, w: 4.2, h: 3.9 }], n: [{ at: 0, w: 3, h: 3.6 }] }, seed: 5 });
  way.slab(0, Y, RZ, 16.4, 2, 18.4, { mat: 'templeStone' });
  const lids: { den: Den; i: number; tween: Tween; open: boolean }[] = [];
  /** upright coffin; when `den` is given its sleeper `i` pushes the lid off */
  const coffin = (c: Cell, x: number, y: number, z: number, yaw: number, den?: Den, i = 0): void => {
    const { w: cw, h, d } = COFFIN, s = Math.sin(yaw), q = Math.cos(yaw), lid = part(c, 'lid', coffinLid), side = Math.abs(s) > 0.7;
    c.put(part(c, 'coffin', coffinCase), x, y, z, yaw + Math.PI);
    c.put(lid, x + s * (d / 2 - 0.12), y + 0.02, z + q * (d / 2 - 0.12), yaw + Math.PI, { live: !!den, shadow: false });
    if (!den) { c.box(x, y + h / 2, z, side ? d : cw, h, side ? cw : d, { noGrab: true }); return; }
    for (const e of [-1, 1]) c.box(x + q * e * (cw / 2 - 0.06), y + h / 2, z - s * e * (cw / 2 - 0.06), side ? d : 0.12, h, side ? 0.12 : d, { noGrab: true });
    c.box(x, y + h + 0.05, z, side ? d : cw, 0.2, side ? cw : d, { noGrab: true });
    let down = false;
    const tween = new Tween(w, 8, 0.9, (t) => { lid.root.rotation.x = -Math.PI / 2 * t * t; const on = t > 0.98; if (on && !down && w.time > 1) { g.fx.dust(V(x + s * 1.6, y + 0.1, z + q * 1.6), 2); g.audio.play('tileFall', V(x, y, z), 0.8); } down = on; });
    lids.push({ den, i, tween, open: false });
  };
  // a sleeper cannot be shot through the lid: it becomes a target when it wakes
  const tombs: Den[] = [], hidden = (d: Den): Den => { tombs.push(d); return d; };
  w.onUpdate(8, () => {
    for (const l of lids) { const b = l.den.beasts[l.i], open = !b.alive || b.awake; if (open !== l.open) { l.open = open; if (open && b.alive) { g.audio.play('stoneSlide', b.pos); l.tween.to(1); } else l.tween.snap(+open); } }
    for (const d of tombs) for (const b of d.beasts) { const at = w.targets.indexOf(b); if (b.awake && at < 0) w.targets.push(b); else if (!b.awake && at >= 0) w.targets.splice(at, 1); }
  });
  const first = hidden(way.den({ key: 'z8-guard', kind: 'mummy', y: Y, area: { x0: -6.4, x1: 6.4, z0: 1127.6, z1: 1141.4 }, wake: 8.5, spots: [{ x: -7.3, z: 1135.4, yaw: Math.PI / 2 }], hint: 'Mumia! Jest powolna, ale bije mocno. Strzelaj i nie daj się dosięgnąć' }));
  coffin(way, -7.4, Y, 1135.4, Math.PI / 2, first);
  coffin(way, 7.4, Y, 1135.4, -Math.PI / 2); coffin(way, 7.4, Y, 1130.2, -Math.PI / 2); coffin(way, -7.4, Y, 1130.2, Math.PI / 2);
  for (const s of [-1, 1]) { torch(way, s * 8, Y + 2.7, 1132.8, -s * Math.PI / 2); torch(way, s * 8, Y + 2.7, 1138.6, -s * Math.PI / 2); mural(way, s * 5.2, Y + 1.2, 1125.23, 0, 4.4, 2, 3); }
  way.put(E.pots({ count: 6, radius: 1.1, seed: 8 }), 6.4, Y, 1140.8, 2); way.put(P.rubble({ width: 5, depth: 3, count: 22, seed: 9, mat: 'templeStone' }), -5, Y, 1127.4);
  way.medkit('z8-kit-1', 5.8, Y, 1127.2);
  passage('guard', [way, hall], 0, Y, 1144.2, 3, 3.6, 2);

  yield 0.25;
  // ───────── 2. hall of the four jars ─────────
  const HZ = 1162, jars = makeJarLock();
  chamber(hall, { x: 0, y: Y, z: HZ, half: 12, len: 33.6, thick: 1.2, wall: [[1, ...DARK], [4.4, 'glyphs', LIME], [4.6, 'gold'], [5.4, 'templeStone', LIME], [5.8, 'gold']], gable: [[6.4, 'templeStone', LIME], [6.6, 'gold'], [9.6, 'ashlar', [0.5, 0.12, 0.06]], [9.8, 'gold'], [12, ...NIGHT]], roof: [[11.2, 6.4, ...OCHRE], [6.4, 6.4, 'templeStone', LIME], [6.4, 9.6, 'glyphs', LIME], [5.8, 10.2, 'gold'], [0, 10.6, ...NIGHT]], stars: 0.8, holes: { s: [{ at: 0, w: 3, h: 3.6 }], n: [{ at: 0, w: 3.4, h: 4 }], e: [{ at: HZ, w: 2.6, h: 3.4 }], w: [{ at: HZ, w: 2.6, h: 3.4 }] }, seed: 6 });
  hall.slab(0, Y, HZ, 24.4, 2, 34, { mat: 'templeFloor', bevel: 0.02 });
  for (const z of [1149.4, 1156, 1168, 1174.6]) for (const s of [-1, 1]) post(hall, s * 7.4, Y, z, 6.45, 0.72);
  for (const s of [-1, 1]) for (const z of [1152.6, 1171.4]) stand(hall, s * 7.4, Y, z, 0.42);
  for (const s of [-1, 1]) { torch(hall, s * 12, Y + 2.8, HZ - 3.2, -s * Math.PI / 2); torch(hall, s * 12, Y + 2.8, HZ + 3.2, -s * Math.PI / 2); mural(hall, s * 9.2, Y + 1.3, 1145.23, 0, 4.6, 2.1, 3); }
  // drum with a sign on every side, its jar on top, a golden pointer towards the aisle
  const drums = JARS.map(([x, z], i) => {
    const s = Math.sign(x), base = s > 0 ? Math.PI / 2 : -Math.PI / 2, drum = part(hall, 'drum', (q) => { const b = q.g('templeStone').tint(1.05, 0.9, 0.7); b.begin(25).box(1.02, 1.02, 1.02, { bevel: 0.05, ao: 0 }).pop().tint(1); for (const e of [-1, 1]) q.g('gold').begin(25).push(0, e * 0.49, 0).box(1.08, 0.07, 1.08, { bevel: 0.02, ao: 0 }).pop();
      SIGNS.forEach((n, j) => { // a sign on every side
        const a = (j * Math.PI) / 2, at = [-Math.sin(a) * 0.51, 0, -Math.cos(a) * 0.51] as const;
        q.g('ashlar').tint(0.04, 0.12, 0.3).push(...at, 0, a).begin(20); sheet(q, [-0.4, 0.4], [-0.38, 0.38], () => BLUE_PANEL, (u, v) => [u, v, -0.012], [0, 0, -1]); q.g('ashlar').pop().tint(1);
        q.g('gold').push(...at, 0, a).push(0, 0, -0.01, 0, Math.PI, 0, 0.6); sign(q.g('gold'), SEALS[n], 0.06); q.g('gold').pop().pop();
      });
    });
    hall.put(P.pedestal({ height: 0.42, radius: 0.72 }), x, Y, z);
    hall.put(drum, x, Y + 0.95, z, base, { live: true });
    hall.put(E.canopic({ height: 1.05, kind: i }), x, Y + 1.47, z, base);
    hall.put(part(hall, 'pointer', (q) => q.g('gold').begin(20).push(0, 1.62, -0.62, 0, 0, Math.PI).prism([[-0.12, 0], [0.12, 0], [0, 0.2]], 0.05, 0.01).pop()), x, Y, z, base);
    hall.cyl(x, Y, z, 0.78, 2.4, { noGrab: true });
    let angle = 0;
    const goal = (): number => (-jars.steps[i] * Math.PI) / 2;
    w.onUpdate(8, (dt) => { const d = Math.atan2(Math.sin(goal() - angle), Math.cos(goal() - angle)); if (Math.abs(d) < 1e-4) return; angle += Math.sign(d) * Math.min(Math.abs(d), dt * 3.2); drum.root.rotation.y = base + angle; });
    hall.use({
      at: V(x, Y + 1, z), radius: 2, label: 'Obróć bęben urny', key: 'interact', reach: 0.5, enabled: () => !jars.solved,
      act: () => {
        if (!jars.turn(i)) return;
        g.audio.play('mirrorTurn', V(x, Y + 1, z));
        if (!jars.solved) { g.saveNow(); return; }
        g.bus.emit('solved', { puzzle: 'z8-jars' }); g.audio.play('solve', V(0, Y + 1, HZ));
        show([{ eye: V(3, Y + 3.4, HZ - 3), look: V(12, Y + 2, HZ), seconds: 2.8, drift: V(1.6, -0.6, 1.4) }, { eye: V(-3, Y + 3.4, HZ + 3), look: V(-12, Y + 2, HZ), seconds: 2.8, drift: V(-1.6, -0.6, -1.4) }], 'Otwarto dwie komnaty: szyb pióra na wschodzie i kryptę serca na zachodzie');
        doors.shaft.unlock(); doors.crypt.unlock();
      },
    });
    return { snap: () => { angle = goal(); drum.root.rotation.y = base + angle; } };
  });
  // the paintings: which sign belongs to which jar; one in every corner of the aisles
  ([[-1, 1172.4], [1, 1151.6], [-1, 1151.6], [1, 1172.4]] as const).forEach(([s, z], i) => {
    const x = s * 12, yaw = -s * Math.PI / 2, d = E.dial({ radius: 0.55, sign: SIGNS[WANTED[i]] });
    facing(hall, x, Y + 1, z, yaw, (q) => { const b = q.g('ashlar'); b.tint(0.9, 0.78, 0.52).begin(25).push(0, 1.7, 0).box(2.4, 3.5, 0.12, { bevel: 0.03, ao: 0.1 }).pop(); b.tint(0.1, 0.24, 0.36); for (const e of [-1, 1]) b.begin(25).push(e * 1.16, 1.7, -0.05).box(0.12, 3.5, 0.1, { bevel: 0.02, ao: 0 }).pop(); q.g('gold').begin(25).push(0, 3.42, -0.06).box(2.5, 0.12, 0.14, { bevel: 0.02, ao: 0 }).pop().begin(25).push(0, 1.52, -0.08).box(1.7, 0.08, 0.3, { bevel: 0.02, ao: 0 }).pop(); b.tint(1); });
    hall.put(E.canopic({ height: 1.45, kind: i }), x - s * 0.24, Y + 2.56, z, yaw + Math.PI);
    hall.put(d, x - s * 0.16, Y + 1.78, z, yaw + Math.PI, { live: true, shadow: false }); d.setLit(true);
    k.box(x - s * 0.2, Y + 2, z, 0.5, 4, 2.4, { noGrab: true });
  });
  passage('shaft', [hall, shaft], 13.2, Y, HZ, 2.6, 3.4, 2.4, 1); passage('crypt', [crypt, hall], -13.2, Y, HZ, 2.6, 3.4, 2.4, 1); passage('court', [hall, court], 0, Y, 1180, 3.4, 4, 2.4);
  hall.den({ key: 'z8-scorpions', kind: 'scorpion', y: Y, area: { x0: -6.2, x1: 6.2, z0: 1148.6, z1: 1175 }, wake: 14, spots: [{ x: -2.6, z: 1170.6, yaw: Math.PI }, { x: 2.6, z: 1172, yaw: Math.PI }], hint: 'Skorpiony! Uważaj na żądło, odskakuj w bok' });
  hall.medkit('z8-kit-2', -10, Y, 1148);
  hall.put(P.sunRelief({ radius: 1.5, mat: 'gold' }), 0, Y + 8, 1178.7);
  // two seals over the great door show what she has found
  const seals = ([['feather', 4], ['heart', 2]] as const).map(([gift, sign], i) => { const d = E.dial({ radius: 0.62, sign }); hall.put(d, i ? -2.9 : 2.9, Y + 4.6, 1178.62, 0, { live: true, shadow: false }); return { gift, d }; });

  yield 0.33;
  // ───────── 3. shaft of the feather ─────────
  const S = SHAFT, SX = 29.2, SZ = 1163.5, SF = -26;
  chamber(shaft, { x: SX, y: SF, z: SZ, half: 14.8, len: 35, thick: 1.2, wall: [[9, 'caveRock', [0.5, 0.45, 0.4]], [16, ...DARK], [17, 'gold', [0.6, 0.6, 0.6]], [20.6, 'templeStone', [0.9, 0.7, 0.5]], [24.6, 'glyphs', [0.95, 0.78, 0.56]], [25, 'gold', [0.7, 0.7, 0.7]], [32, 'templeStone', [0.72, 0.56, 0.42]]], roof: [[12, 34.6, ...OCHRE], [8, 36.4, ...NIGHT], [0, 37, ...NIGHT]], stars: 0.35, holes: { w: [{ at: HZ, w: 2.6, h: 3.4, base: 20 }], e: [{ at: 1161.5, w: 3, h: 2.8, base: 21.8 }] }, seed: 7 });
  shaft.slab(SX, SF, SZ, 30, 1, 35.4, { mat: 'caveRock', shadow: false });
  // a giant stands on the bottom and looks at whoever jumps past
  guard(shaft, 27.6, SF, 1161.6, 21, -Math.PI / 2);
  /** ledge of masonry on a console that grows out of the wall */
  const ledge = (c: Cell, x: number, top: number, z: number, a: number, b: number, deep = 1.4): void => { c.put(E.slab({ w: a, h: 0.7, d: b, seed: c.nextSeed() }), x, top, z); c.put(P.block(a * 0.8, deep, b * 0.8, { mat: 'templeStone', seed: c.nextSeed(), bevel: 0.2, wear: 0.8 }), x, top - 0.68 - deep / 2, z); c.box(x, top - 0.35 - deep / 2, z, a, 0.7 + deep, b, { surface: 'stone' }); };
  /** slab on a pillar that rises from the depth */
  const pillar = (c: Cell, x: number, top: number, z: number, s: number, bottom: number): void => { c.put(E.slab({ w: s, h: 0.6, d: s, seed: c.nextSeed() }), x, top, z); c.box(x, top - 0.3, z, s, 0.6, s, { surface: 'stone' }); c.put(E.lotusColumn({ height: top - 0.58 - bottom, radius: s * 0.32, seed: c.nextSeed() }), x, bottom, z); c.box(x, (top - 0.6 + bottom) / 2, z, s * 0.6, top - 0.6 - bottom, s * 0.6, { noGrab: true }); };
  ledge(shaft, 16.7, Y, HZ, 4.8, 6);
  for (const [x, y, z] of S.slabs) pillar(shaft, x, y, z, 2.3, SF);
  for (const [x, y, z] of S.tiles) shaft.collapse(x, y, z, 2.5);
  ledge(shaft, 40.2, -4.4, 1150.4, 5.8, 6);
  const sh = S.shuttle;
  raft(shaft, E.slab({ w: 2.6, h: 0.5, d: 2.6, seed: 71 }), [2.6, 0.5, 2.6], (t, o) => o.set(sh.x, sh.y, lerp(sh.z0, sh.z1, ferry(t, sh.period, 0, 0.1))));
  ledge(shaft, 40, -4, 1174, 6, 6);
  // niche of the thief who got no further
  shaft.slab(45.4, -4.2, 1161.5, 3.6, 0.8, 3, { mat: 'templeStone' });
  shaft.put(part(shaft, 'niche', (q) => { const s: Skin = ['templeStone', LIME], f = (): number => 0.6; for (const e of [-1, 1]) sheet(q, [0, 3.2], lines(0, 2.8, 2.4), () => s, (u, v) => [u, v, e * 1.5], [0, 0, -e], f); sheet(q, [-1.5, 1.5], lines(0, 2.8, 2.4), () => s, (u, v) => [3.2, v, u], [-1, 0, 0], f); sheet(q, [0, 3.2], [-1.5, 1.5], () => s, (u, v) => [u, 2.8, v], [0, -1, 0], f); }), 44, -4.2, 1161.5);
  for (const e of [-1, 1]) k.wall(45.6, -2.8, 1161.5 + e * 2, 3.4, 4, 1); k.wall(47.6, -2.8, 1161.5, 1, 4, 5); k.wall(45.6, -1.2, 1161.5, 3.4, 0.4, 4);
  shaft.secret(12, 45.8, -4.2, 1161.5);
  // beam of the blades
  const bl = S.blades;
  shaft.put(P.block(14.2, 0.8, 1.9, { mat: 'templeStone', seed: 72, bevel: 0.08 }), 30, bl.deck - 0.4, bl.z); shaft.box(30, bl.deck - 0.4, bl.z, 14.2, 0.8, 1.9, { surface: 'stone' });
  for (const x of [25.4, 30, 34.6]) { shaft.put(P.column({ height: bl.deck - 0.8 - SF, radius: 0.55, mat: 'templeStone', broken: true, seed: shaft.nextSeed() }), x, SF, bl.z); }
  /** pendulum across a way that runs along x */
  const pendulum = (c: Cell, x: number, deck: number, z: number, length: number, period: number, phase: number): void => {
    const b = P.blade({ length }), pivot = deck + 0.22 + length, mid = V(x, deck, z), p = { x: 0, y: 0, z: 0 };
    c.put(b, x, pivot, z, Math.PI / 2, { live: true });
    c.put(P.block(0.5, 0.5, 5, { mat: 'bronze', seed: c.nextSeed(), bevel: 0.05 }), x, pivot + 0.2, z);
    let last = 0;
    w.onUpdate(8, () => {
      const a = bladeAngle(w.time, period, phase);
      b.root.rotation.z = a;
      if (Vector3.DistanceSquared(feet, mid) > 400) { last = a; return; }
      if (last * a < 0) g.audio.play('bladeWhoosh', mid);
      last = a;
      p.x = z - feet.z; p.y = feet.y; p.z = feet.x;
      if (bladeHits(p, pivot, x, a, length)) g.setback('ostrze', 25);
    });
  };
  bl.x.forEach((x, i) => pendulum(shaft, x, bl.deck, bl.z, bl.length, bl.period, i * 0.27));
  const li = S.lift;
  raft(shaft, E.slab({ w: 2.4, h: 0.5, d: 2.4, seed: 73 }), [2.4, 0.5, 2.4], (t, o) => o.set(li.x, lerp(li.y0, li.y1, ferry(t, li.period, 0, 0.12)), li.z));
  ledge(shaft, 16.9, -2, 1170.6, 5, 7, 0.5);
  const judge = new Judgement();
  /** treasure on a pedestal with its light, until she takes it */
  const gift = (c: Cell, what: Gift, x: number, y: number, z: number, text: string, open: () => boolean): void => {
    const vis = part(c, what, what === 'heart' ? heartPart : featherPart), at = V(x, y + 1.35, z), glow = g.pool.add({ position: at, color: new Color3(1, 0.76, 0.35), intensity: 26, range: 9, flicker: 0.05, enabled: true });
    c.put(P.pedestal({ height: 0.95, radius: 0.42 }), x, y, z); c.cyl(x, y, z, 0.42, 0.95, { noGrab: true });
    c.put(vis, x, y + 1.08, z, 0, { live: true });
    let t = 0;
    w.onUpdate(8, (dt) => { const on = judge[what] === 0; if (vis.root.isEnabled(false) !== on) vis.root.setEnabled(on); glow.enabled = on; if (!on) return; t += dt; vis.root.rotation.y = t * 0.8; vis.root.position.y = y + 1.1 + Math.sin(t * 1.7) * 0.05; });
    c.use({
      at, radius: 1.9, label: what === 'heart' ? 'Weź złote serce' : 'Weź złote pióro', key: 'interact', reach: 0.8, enabled: () => judge[what] === 0 && open(),
      act: () => {
        if (!judge.take(what)) return;
        g.audio.play('secret'); g.fx.pickup(at); marks();
        const back = w.checkpoints.find((q) => q.id === 'tomb-jars'); if (back) back.lit = false; // the way on begins there again
        if (!judge.found) { say(text, 5); g.saveNow(); return; }
        g.bus.emit('solved', { puzzle: 'z8-gifts' }); g.audio.play('solve');
        doors.court.unlock();
        show([{ eye: V(0, Y + 2.6, 1168), look: V(0, Y + 3, 1179), seconds: 3.6, drift: V(0, 0.4, 3) }], 'Masz serce i pióro. Sala wag jest otwarta');
      },
    });
  };
  const marks = (): void => seals.forEach((s) => s.d.setLit(judge[s.gift] > 0));
  gift(shaft, 'feather', 16.2, -2, 1172, 'Złote pióro prawdy. Zeskocz na półkę przy wejściu', () => true);
  for (const z of [1158.2, 1166]) torch(shaft, 14.4, -3, z, Math.PI / 2, 0.18);
  stand(shaft, 42, -4.4, 1148.2, 0.34); stand(shaft, 42, -4, 1176, 0.34); stand(shaft, 15.2, -2, 1168.6, 0.3);
  for (const [x, z, yaw] of [[24, 1146, 0], [33, 1146, 0], [22, 1181, Math.PI], [33, 1181, Math.PI]] as const) torch(shaft, x, -0.6, z, yaw, 0.2);
  g.pool.add({ position: V(31, -20, 1160), color: new Color3(1, 0.36, 0.1), intensity: 150, range: 26, flicker: 0.25, enabled: true });
  shaft.burn(34, SF + 0.2, 1155, 1.5); shaft.burn(23, SF + 0.2, 1169, 1.3);
  for (const [x, z] of [[27, 1156], [33, 1168]] as const) g.pool.add({ position: V(x, 2.5, z), color: new Color3(1, 0.66, 0.34), intensity: 320, range: 42, flicker: 0.08, enabled: true });
  for (const [x, z, s] of [[20, 1176, 4], [38, 1168, 5], [22, 1152, 3.4], [40, 1156, 4]] as const) shaft.put(P.rock({ w: s, h: s * 0.8, d: s, mat: 'caveRock', seed: shaft.nextSeed() }), x, SF + s * 0.2, z, x);
  mural(shaft, 29, -4.4, 1146.03, 0, 22, 3, 9); mural(shaft, 29, -2.6, 1180.97, Math.PI, 22, 3, 9);

  yield 0.45;
  // ───────── 4. crypt of the heart ─────────
  const CY = LEVEL.crypt, CX = -27.8, CH = 5.9;
  const barrel: [number, number, MatName, RGB?][] = []; // low barrel vault
  for (let i = 1; i <= 7; i++) { const a = (i / 7) * (Math.PI / 2); barrel.push([12 * Math.cos(a) + 0.001, 2.2 + (CH - 2.2) * Math.sin(a), ...(i === 1 ? (['gold'] as [MatName]) : i === 4 ? OCHRE : (['glyphs', [0.9, 0.78, 0.62]] as [MatName, RGB]))]); }
  chamber(crypt, { x: CX, y: CY, z: HZ, half: 12, len: 26.8, turn: true, thick: 1.2, wall: [[0.6, ...DARK], [2.2, 'glyphs', LIME]], roof: barrel, holes: { e: [{ at: HZ, w: 2.6, h: 3.4, base: Y - CY }] }, seed: 8 });
  crypt.slab(CX, CY, HZ, 27, 2, 24.4, { mat: 'paving' });
  crypt.stairs(-14.4, Y, HZ, 3, 5, CY, 3, 'templeStone');
  for (const s of [-1, 1]) crypt.slab(-16.8, Y + 0.3, HZ + s * 1.95, 5, 2.8, 0.9, { mat: 'glyphs', bevel: 0.04, meta: { noGrab: true } });
  for (const x of [-24.6, -32.4]) for (const s of [-1, 1]) { crypt.put(P.block(1.3, 5.6, 1.3, { mat: 'glyphs', seed: crypt.nextSeed(), bevel: 0.06 }), x, CY + 2.8, HZ + s * 6); crypt.box(x, CY + 2.8, HZ + s * 6, 1.3, 5.6, 1.3, { noGrab: true }); }
  const area = { x0: -38.4, x1: -20.4, z0: 1152.4, z1: 1171.6 }, N = HZ - 11.4, U = HZ + 11.4;
  const waves = ([[[-28.6, N, 0]], [[-21.8, U, Math.PI], [-35.6, N, 0]], [[-28.6, U, Math.PI], [-35.6, U, Math.PI]]] as const).map((list, i) => {
    const d = hidden(crypt.den({ key: `z8-crypt-${i}`, kind: 'mummy', y: CY, area, wake: 0, spots: list.map(([x, z, yaw]) => ({ x, z, yaw })) }));
    list.forEach(([x, z, yaw], j) => coffin(crypt, x, CY, z, yaw, d, j));
    return d;
  });
  coffin(crypt, -21.8, CY, N, 0);
  const alive = (d: Den): number => d.beasts.filter((b) => b.alive).length, beaten = (): boolean => waves.every((d) => !alive(d));
  crypt.slab(-28.6, CY + 0.85, HZ, 1.5, 0.85, 3, { mat: 'glyphs', bevel: 0.05 }); { const top = part(crypt, 'lid', coffinLid); crypt.put(top, -28.6, CY + 0.9, HZ + 1.15); top.root.rotation.x = -Math.PI / 2; } crypt.box(-28.6, CY + 0.55, HZ, 1.15, 1.1, 2.7, {});
  const cage = P.cage({ radius: 1.25, height: 3 }), HEART = V(-37.6, CY, HZ);
  crypt.put(cage, HEART.x, CY, HEART.z, 0, { live: true });
  let cageBody: PhysicsBody | null = null;
  const caged = (on: boolean): void => { cageBody?.dispose(); cageBody = on ? crypt.cyl(HEART.x, CY, HEART.z, 1.3, 3.2, { noGrab: true }) : null; };
  caged(true);
  const lift = new Tween(w, 8, 1.8, (t) => cage.setOpen(t));
  gift(crypt, 'heart', HEART.x, CY, HEART.z, 'Złote serce. Teraz znajdź pióro: szyb po drugiej stronie sali', beaten);
  let wave = -1, freed = false;
  w.onUpdate(8, () => {
    const n = waveOf(waves.map(alive)), inside = feet.x < -19.6 && where(feet) === 'crypt';
    waves.forEach((d, i) => { d.o.wake = i === n && inside ? 40 : 0; });
    if (n !== wave) { if (wave >= 0 && n > wave && n < waves.length) say(n === 1 ? 'Kolejne wieka drżą. Budzą się dwie następne' : 'Ostatnia straż wstaje z grobów', 3); wave = n; }
    if (n === waves.length && !freed) { freed = true; caged(false); lift.to(1); g.audio.play('gateOpen', HEART); g.bus.emit('solved', { puzzle: 'z8-crypt' }); show([{ eye: V(-31, CY + 2.6, HZ - 2.4), look: HEART.add(V(0, 1.2, 0)), seconds: 3, drift: V(-1.6, -0.6, 1.4) }], 'Krypta milczy. Klatka serca jest otwarta'); }
    // the door falls shut behind her until the crypt is quiet; from outside it is always open
    if (jars.solved) { const want = !(inside && n < waves.length); if (want !== doors.crypt.open) { if (want) doors.crypt.unlock(); else doors.crypt.lock(); } }
  });
  for (const [x, z, yaw] of [[-25.2, HZ - 12, 0], [-32.2, HZ - 12, 0], [-25.2, HZ + 12, Math.PI], [-32.2, HZ + 12, Math.PI]] as const) torch(crypt, x, CY + 1.9, z, yaw, 0.17);
  for (const s of [-1, 1]) stand(crypt, -39.6, CY, HZ + s * 3.2, 0.34);
  crypt.put(E.pots({ count: 7, radius: 1.3, seed: 15 }), -39.2, CY, HZ - 7);
  crypt.medkit('z8-kit-3', -19.4, CY, HZ + 5);

  yield 0.51;
  // ───────── 5. hall of scales ─────────
  const WZ = 1192.2, SCALE = V(0, Y, 1196.6);
  chamber(court, { x: 0, y: Y, z: WZ, half: 9, len: 22, thick: 1.2, wall: [[0.9, 'ashlar', [0.14, 0.12, 0.12]], [5, 'glyphs', LIME], [5.4, 'gold']], gable: [[6.4, 'templeStone', LIME], [6.6, 'gold'], [9, 'ashlar', [0.5, 0.12, 0.06]], [9.2, 'gold'], [12, ...NIGHT]], roof: [[6.4, 7.6, 'glyphs', [0.95, 0.8, 0.6]], [6.4, 8, 'gold'], [3.6, 9.6, ...NIGHT], [0, 10, ...NIGHT]], stars: 1, holes: { s: [{ at: 0, w: 3.4, h: 4 }], n: [{ at: 0, w: 4.2, h: 4.8 }] }, seed: 9 });
  court.slab(0, Y, WZ, 18.4, 2, 22.4, { mat: 'templeFloor', bevel: 0.02 });
  court.put(P.sunRelief({ radius: 1.15, mat: 'gold' }), 0, Y + 7.9, 1203.1);
  const scale = E.scales({ height: 3.4 });
  court.put(scale, SCALE.x, Y, SCALE.z, 0, { live: true });
  court.box(SCALE.x, Y + 1.7, SCALE.z, 0.7, 3.4, 0.7, { noGrab: true });
  let swing = 0;
  w.onUpdate(8, (dt) => { const want = judge.tilt; if (Math.abs(want - swing) < 1e-3) return; swing += (want - swing) * Math.min(1, dt * 1.8); scale.setTilt(-swing); });
  (['heart', 'feather'] as const).forEach((what, i) => {
    const x = (i ? 1 : -1) * 1.87, vis = part(court, what, what === 'heart' ? heartPart : featherPart);
    court.put(vis, x, Y + 1.5, SCALE.z, 0, { live: true });
    w.onUpdate(8, () => { const on = judge[what] === 2; if (vis.root.isEnabled(false) !== on) vis.root.setEnabled(on); if (on) vis.root.position.y = pan(i ? 1 : -1); });
    court.use({
      at: V(x, Y + 1.3, SCALE.z), radius: 1.8, label: what === 'heart' ? 'Połóż serce na szali' : 'Połóż pióro na szali', key: 'interact', reach: 0.8, enabled: () => judge[what] === 1,
      act: () => {
        if (!judge.lay(what)) return;
        g.audio.play('chainDrop', SCALE, 0.7); g.fx.pickup(V(x, Y + 1.6, SCALE.z));
        if (!judge.solved) { g.saveNow(); return; }
        g.bus.emit('solved', { puzzle: 'z8-scales' }); g.audio.play('solve', SCALE);
        show([{ eye: V(-3.4, Y + 2.4, 1191.4), look: V(0, Y + 2.2, SCALE.z), seconds: 2.6, drift: V(1.4, 0.3, 0.6) }, { eye: V(4, Y + 3, 1192), look: V(0, Y + 2.6, 1203), seconds: 3.4, drift: V(-2, 0.4, 3) }], 'Serce jest lekkie jak pióro. Droga do rzeki stoi otworem', );
        doors.river.unlock();
      },
    });
  });
  /** height of the bowl on one side */
  const pan = (s: number): number => Y + 1.72 - s * Math.sin(swing * 0.3) * 1.87;
  court.use({ at: V(0, Y + 1.3, SCALE.z), radius: 2.4, label: 'Zbadaj wagę', key: 'interact', enabled: () => !judge.found, act: () => say('Waga czeka na serce i na pióro', 4) });
  for (const s of [-1, 1]) { guard(court, s * 5, Y, 1200.6, 6, Math.PI); stand(court, s * 7.6, Y, 1188.4, 0.44); stand(court, s * 7.6, Y, 1197, 0.44); mural(court, s * 8.97, Y + 1.3, WZ, -s * Math.PI / 2, 17, 2.3, 9); }
  court.den({ key: 'z8-jackals', kind: 'jackal', y: Y, area: { x0: -7, x1: 7, z0: 1183.6, z1: 1195 }, wake: 11, spots: [{ x: -5, z: 1193.6, yaw: Math.PI }, { x: 5, z: 1194, yaw: Math.PI }, { x: 0.6, z: 1194.6, yaw: Math.PI }], hint: 'Szakale strzegą wagi' });
  court.medkit('z8-kit-4', -7.4, Y, 1193);
  passage('river', [court, river], 0, Y, 1204.4, 4.2, 4.8, 2.4);

  yield 0.57;
  // ───────── 6. river of the night ─────────
  const Q = LEVEL.quay, BED = -14.4, R = RIVER, D = LEVEL.deck, RC = 1223.8, rockWall = { noGrab: true };
  const shell = P.caveShell({ width: 46, depth: 36.4, height: 15, seed: 63, clear: 11, holes: [], doors: [{ side: 's', at: 0, width: 5.6, height: 5.8, base: Y - BED }, { side: 'n', at: 17, width: 4, height: 4, base: LEVEL.gallery - BED }] });
  for (const m of shell.meshes) { // the recesses of the rock must not reach into the chambers next door
    const at = m.getVerticesData('position');
    if (!at) continue;
    for (let i = 0; i < at.length; i += 3) { at[i] = clamp(at[i], -24.2, 24.2); at[i + 2] = clamp(at[i + 2], 1204.3 - RC, 1243.1 - RC); }
    m.setVerticesData('position', at);
  }
  river.put(shell, 0, BED, RC);
  for (const s of [-1, 1]) { k.wall(s * 24, -4, RC, 2, 24, 40); k.wall(s * 13.1, -4, 1204.6, 22, 24, 2); }
  k.wall(0, 3, 1204.6, 5, 8.4, 2); k.wall(-4.2, -4, 1243, 39.6, 24, 2); k.wall(21.4, -4, 1243, 6, 24, 2); k.wall(17, 1, 1243, 4, 12, 2); k.wall(17, -12, 1243, 4, 7.6, 2);
  k.wall(0, -11, 1204.1, 5, 8, 1.4);
  k.wall(0, 1.6, RC, 48, 1, 40);
  river.slab(0, BED, RC, 50, 1, 40, { mat: 'caveRock', shadow: false, meta: rockWall });
  for (const [x, y, z, a, b, wd, ht, n] of [[17, LEVEL.gallery, 1242.04, 7, 8, 2.6, 3.2, -1], [0, Y, 1205.56, 8, 9, 4.2, 4.8, 1]] as const) river.put(part(river, 'doorWall', (q) => sheet(q, lines(-a / 2, a / 2, 1.2, [-wd / 2, wd / 2]), lines(-1, b, 1.2, [0, ht]), (u, v) => (Math.abs(u) < wd / 2 && v > 0 && v < ht ? null : ['templeStone', [0.8, 0.64, 0.46]]), (u, v) => [u, v, 0], [0, 0, n])), x, y, z, 0, { shadow: false });
  // painted walls behind the quays; the rock begins above them
  for (const [x, y, z, a, yaw] of [[-10.1, Q, 1205.64, 11.8, 0], [8.2, Q, 1205.64, 8.4, 0], [22.96, Q, 1221.7, 7.8, -Math.PI / 2], [22.96, LEVEL.gallery, 1237.5, 9.2, -Math.PI / 2], [12.3, LEVEL.gallery, 1241.98, 2.4, Math.PI], [21.8, LEVEL.gallery, 1241.98, 2.6, Math.PI], [-22.96, LEVEL.gallery, 1234.8, 7.6, Math.PI / 2]] as const) facing(river, x, y, z, yaw, (q) => {
    const deep: Skin = [...DARK], text: Skin = ['glyphs', LIME];
    sheet(q, lines(-a / 2, a / 2, 2.4), lines(0, 3.4, 2.4, [0.7]), (_u, v) => (v < 0.7 ? deep : text), (u, v) => [u, v, 0], [0, 0, -1], (_u, v) => 0.6 + 0.4 * smooth(0, 1.4, v));
    q.g('templeStone').begin(25).push(0, 3.55, 0).box(a + 0.1, 0.34, 0.5, { bevel: 0.06, ao: 0 }).pop();
  }, 'lining');
  const flood = river.water({ center: V(0, LEVEL.water, RC), width: 48, depth: 38.4, shape: 'rect', shallow: new Color3(0.03, 0.2, 0.2), deep: new Color3(0.004, 0.035, 0.05), flow: { x: -0.5, z: 0.12 }, waveHeight: 0.05, bedDepth: 3.6, shoreFoam: false, emissive: 0.06 }, BED, true);
  flood.mesh.parent = river.root;
  /** big plain block: courses of the material, five faces */
  const bulk = (c: LevelKit, x: number, top: number, z: number, a: number, h: number, b: number, mat: MatName, tone: RGB = LIME): void => {
    c.put(part(c, 'bulk', (q) => { const X = a / 2, Z = b / 2, side: Skin = [mat, tone], up: Skin = ['templeFloor']; sheet(q, lines(-X, X, 3), lines(-Z, Z, 3), () => up, (u, v) => [u, 0, v], [0, 1, 0]); for (const e of [-1, 1]) { sheet(q, lines(-X, X, 3), lines(-h, 0, 3), () => side, (u, v) => [u, v, e * Z], [0, 0, e]); sheet(q, lines(-Z, Z, 3), lines(-h, 0, 3), () => side, (u, v) => [e * X, v, u], [e, 0, 0]); } }), x, top, z);
    c.box(x, top - h / 2, z, a, h, b, { surface: 'stone' });
  };
  /** quay of dressed stone that stands in the water */
  const quay = (x0: number, x1: number, z0: number, z1: number, top: number): void => { bulk(river, (x0 + x1) / 2, top, (z0 + z1) / 2, x1 - x0, top - BED, z1 - z0, 'templeStone', [0.7, 0.58, 0.44]); river.put(P.block(x1 - x0 + 0.16, 0.3, z1 - z0 + 0.16, { mat: 'glyphs', seed: river.nextSeed(), bevel: 0.05 }), (x0 + x1) / 2, top - 0.34, (z0 + z1) / 2); };
  quay(-16, 12.4, 1204.8, 1212, Q);
  river.stairs(0, Y, 1205.4, 4.2, 4.4, Q, 0, 'templeStone');
  // crawl to the hiding place behind the rock
  for (const [x, z, a, b, bottom] of [[5.4, 1206.1, 2.6, 2.6, Q], [5.4, 1210.8, 2.6, 2.4, Q], [5.4, 1208.5, 2.6, 2.3, Q + 1.35], [9.6, 1211.4, 6, 1.2, Q], [12.6, 1208.4, 1.4, 7.4, Q], [9.4, 1208.2, 6.6, 6.8, Q + 3.4]] as const) river.slab(x, -2.6 + (bottom > Q + 3 ? 0.3 : 0), z, a, -2.6 + (bottom > Q + 3 ? 0.3 : 0) - bottom, b, { mat: 'caveRock', look: 'rock', meta: rockWall });
  river.secret(13, 9.8, Q, 1207.6);
  river.put(E.pots({ count: 5, radius: 0.7, seed: 21 }), 10.8, Q, 1209.9); river.burn(8, Q + 0.12, 1206.2, 0.1);
  /** ferry lying along x; it hangs on a loop of rope, so it needs no crew */
  const barque = (length: number, path: (t: number, o: Vector3) => Vector3): void => { const vis = E.barque({ length, ferry: true }); raft(river, vis, [length, 0.6, 2.4], path, { surface: 'wood', noGrab: true }); vis.root.rotation.y = Math.PI / 2; };
  /** beam across the arm of the river: `low` ones are jumped, under the others she ducks */
  const beam = (x: number, z: number, low: boolean): void => {
    const y = low ? D + 0.26 : D + 1.52, h = low ? 0.42 : 0.6;
    river.put(part(river, 'beam', (q) => { const b = q.g('gold').begin(25); b.push(0, 0, 0).box(0.4, h, 4, { bevel: 0.06, ao: 0 }).pop(); q.g('ashlar').tint(0.1, 0.26, 0.4); for (const e of [-1.2, 0, 1.2]) q.g('ashlar').begin(25).push(0, 0, e).box(0.46, h + 0.06, 0.3, { bevel: 0.04, ao: 0 }).pop(); q.g('ashlar').tint(1); }), x, y, z);
    river.box(x, y, z, 0.4, h, 4, rockWall);
    for (const e of [-1, 1]) { river.put(P.column({ height: D + 2.6 - BED, radius: 0.42, mat: 'templeStone', broken: true, seed: river.nextSeed() }), x, BED, z + e * 2.05); river.cyl(x, BED, z + e * 2.05, 0.42, D + 2.6 - BED, rockWall); }
  };
  const one = R.one, two = R.two, three = R.three;
  /** two strands of rope along x, `drop` = how far they hang below their usual height */
  const strands = (z: number, x0: number, x1: number, drop: (x: number) => number = () => 0): void => {
    const n = Math.ceil((x1 - x0) / 0.5);
    river.put(part(river, 'rope', (q) => { const g = q.g('wood').tint(0.95, 0.78, 0.5); for (const e of [-1, 1]) g.begin(50).tube(Array.from({ length: n + 1 }, (_, i): V3 => { const x = lerp(x0, x1, i / n); return [x, D + FERRY_ROPE.y - drop(x), e * FERRY_ROPE.x]; }), 0.045, 6); g.tint(1); }), 0, 0, z, 0, { shadow: false });
  };
  /** the loop runs round a bronze wheel on a post at either end; the wheels turn as the boat moves */
  const haul = (z: number, x0: number, x1: number, at: (t: number) => number): void => {
    strands(z, x0, x1);
    for (const x of [x0, x1]) {
      river.put(P.column({ height: D - 0.62 - BED, radius: 0.34, mat: 'templeStone', seed: river.nextSeed() }), x, BED, z); river.cyl(x, BED, z, 0.5, D - BED, rockWall);
      const wheel = part(river, 'ropeWheel', (q) => {
        const b = q.g('bronze'), R0 = FERRY_ROPE.x;
        b.begin(40).lathe([[0, -0.3], [0.12, -0.3], [0.12, -0.12], [R0 + 0.1, -0.12], [R0 + 0.1, -0.07], [R0 - 0.03, -0.04], [R0 - 0.03, 0.04], [R0 + 0.1, 0.07], [R0 + 0.1, 0.12], [0.16, 0.13], [0.14, 0.3], [0, 0.34]], 20);
        for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; q.g('gold').begin(30).push(Math.sin(a) * 0.32, 0.14, Math.cos(a) * 0.32, 0, a).box(0.07, 0.05, 0.3, { bevel: 0.015, ao: 0 }).pop(); }
      });
      river.put(wheel, x, D + FERRY_ROPE.y, z, 0, { live: true });
      w.onUpdate(8, () => { wheel.root.rotation.y = at(w.time) / FERRY_ROPE.x; });
    }
  };
  haul(one.z, -16.9, 18.2, barqueOne); haul(two.z, -19.2, 20, (t) => barqueTwo(t, 0));
  // the third loop goes down into the river at both ends and takes the boats with it
  strands(three.z, three.x0 - three.afloat, three.x0, (x) => 3.2 * procession(0, (three.x0 - x) / three.gap, three.n, three.speed, three.gap, three.afloat).sunk);
  barque(one.length, (t, o) => o.set(barqueOne(t), D, one.z));
  for (const x of one.low) beam(x, one.z, true); beam(one.high, one.z, false);
  quay(14.6, 23, 1217.8, 1225.6, Q);
  barque(two.length, (t, o) => o.set(barqueTwo(t, 0), D, two.z)); barque(two.length, (t, o) => o.set(barqueTwo(t, 1), D, two.z));
  beam(two.low, two.z, true); beam(two.high, two.z, false);
  quay(-23, -15.1, 1231, 1238.6, LEVEL.gallery); // so near that a boat can be boarded well before it dives
  for (let i = 0; i < three.n; i++) barque(three.length, (t, o) => { const p = barqueThree(t, i); return o.set(p.x, D - 3.2 * p.sunk, three.z); });
  quay(11.2, 23, 1232.9, 1242.2, LEVEL.gallery);
  river.slab(17.4, -4.2, 1231.9, 12, -4.2 - BED, 1.9, { mat: 'caveRock', look: 'rock', meta: rockWall }); // no way round the third arm
  for (const [x, z, s, h] of [[-19, 1221, 3.6, 7], [-12, 1222.6, 2.4, 5.4], [-3, 1221.4, 3, 6.4], [6, 1222.6, 2.2, 5], [12, 1221.2, 2, 4.6], [-4, 1232, 2, 4.8], [4.4, 1231.8, 2.4, 5.4], [-21, 1212, 3, 6], [-20, 1241, 3, 6], [2, 1240.6, 3.4, 6.6]] as const) { const m = P.stalactite({ length: h, radius: s * 0.4, seed: river.nextSeed() }); river.put(m, x, BED, z); m.rotation.x = Math.PI; river.cyl(x, BED, z, s * 0.26, h * 0.8, rockWall); }
  for (const [x, z, l] of [[-8, 1218, 3], [9, 1226, 3.4], [-16, 1229, 4], [2, 1236, 3], [19, 1214, 4], [-2, 1212, 2.6]] as const) river.put(P.stalactite({ length: l, radius: l * 0.2, seed: river.nextSeed() }), x, 0.6, z);
  for (const [x, y, z] of [[-3.4, Q, 1210.8], [-14.8, Q, 1211], [22, Q, 1218.8], [-17, LEVEL.gallery, 1237.6], [13.2, LEVEL.gallery, 1241]] as const) stand(river, x, y, z, 0.34);
  const TEAL = new Color3(0.1, 0.75, 0.68);
  for (const [x, z] of [[-9, 1224], [8, 1218.6], [0, 1238.6]] as const) { river.put(P.crystalCluster({ size: 1.3, color: TEAL, seed: river.nextSeed() }), x, LEVEL.water - 0.4, z, x); g.pool.add({ position: V(x, LEVEL.water + 1, z), color: TEAL, intensity: 24, range: 13, flicker: 0.03, enabled: true }); }
  // wheel that opens the way into the gallery
  const wheel = P.lever(), WHEEL = V(20.6, LEVEL.gallery, 1240.4), wheelT = new Tween(w, 8, 0.8, (t) => wheel.setT(t));
  river.put(wheel, WHEEL.x, WHEEL.y, WHEEL.z, 0, { live: true }); river.box(WHEEL.x, WHEEL.y + 0.3, WHEEL.z, 0.6, 0.6, 0.5, rockWall);
  river.use({
    at: WHEEL.add(V(0, 0.9, 0)), radius: 1.9, label: 'Otwórz wrota galerii', key: 'interact', reach: 1, enabled: () => !ways.pulled[1],
    act: () => { if (!ways.pull(1)) return; wheelT.to(1); g.audio.play('lever', WHEEL); doors.gallery.unlock(); show([{ eye: V(15, LEVEL.gallery + 2.4, 1236.6), look: V(17, LEVEL.gallery + 1.6, 1242), seconds: 3, drift: V(0.8, 0.2, 1.4) }], 'Galeria: dźwignie otwierają wrota tylko na chwilę'); },
  });
  passage('gallery', [river, gallery], 17, LEVEL.gallery, 1243, 2.6, 3.2, 2);

  yield 0.67;
  // ───────── 7. the great gallery ─────────
  const GF = -23, GZ = 1249.5, GH = 5.5, GX = -1, G0 = LEVEL.gallery, steps: [number, number, ...Skin][] = [];
  for (let i = 0; i < 4; i++) steps.push([GH - 0.95 * (i + 1), 31 + i * 1.7, 'templeStone', LIME], [GH - 0.95 * (i + 1), 32.7 + i * 1.7, 'ashlar', [[0.62, 0.22, 0.1], [0.12, 0.3, 0.36], [0.75, 0.45, 0.16], [0.62, 0.22, 0.1]][i] as unknown as RGB]);
  chamber(gallery, { x: GX, y: GF, z: GZ, half: GH, len: 46, turn: true, thick: 1, wall: [[8, 'caveRock', [0.5, 0.45, 0.4]], [13.6, ...DARK], [17.4, 'templeStone', [0.95, 0.78, 0.56]], [20.4, 'glyphs', [0.95, 0.78, 0.56]], [20.8, 'gold'], [31, 'templeStone', [0.95, 0.76, 0.52]]], roof: [...steps, [0, 37.8, ...NIGHT]], stars: 1, holes: { s: [{ at: 17, w: 2.6, h: 3.2, base: G0 - GF }], n: [{ at: 0, w: 3, h: 3.8, base: LEVEL.throne - GF }] }, seed: 10 });
  gallery.slab(GX, GF, GZ, 47, 1, 11.4, { mat: 'caveRock', shadow: false });
  const shelf = (x0: number, x1: number, top: number, z0 = 1244, z1 = 1248.6): void => ledge(gallery, (x0 + x1) / 2, top, (z0 + z1) / 2, x1 - x0, z1 - z0, 1.2);
  shelf(14.6, 22, G0); shelf(9.4, 11.6, G0);
  shelf(5.8, 8.6, G0); gallery.collapse(3.1, -7.9, 1246, 2.5); shelf(-4.6, -0.6, -7.6);
  shelf(-8.6, -5.4, -7.6);
  gallery.put(P.block(6.9, 0.8, 1.8, { mat: 'templeStone', seed: 74, bevel: 0.08 }), -11.9, -8, 1246); gallery.box(-11.9, -8, 1246, 6.9, 0.8, 1.8, { surface: 'stone' });
  GALLERY.blades.x.forEach((x, i) => pendulum(gallery, x, GALLERY.blades.deck, 1246, GALLERY.blades.length, GALLERY.blades.period, i * 0.31));
  spikes(gallery, E.spikes({ width: 1.8, depth: 4.4 }), { x: -3.4, y: -7.57, z: 1246.3, width: 1.8, depth: 4.4, period: 3.2, phase: 0.2 });
  // three walls across, each with a door on a clock
  const gates = GALLERY.gates.map((o, i) => {
    const base = i ? -7.6 : G0, h = 2.9, W2 = 1.1, top = base + 6.2, vis = gate(gallery, W2 * 2, h), clock = new TimedGate(o.seconds);
    for (const [z0, z1, y0, y1] of [[1244, 1246 - W2, GF, top], [1246 + W2, 1255, GF, top], [1246 - W2, 1246 + W2, base + h, top], [1246 - W2, 1246 + W2, GF, base]] as const) gallery.box(o.x, (y0 + y1) / 2, (z0 + z1) / 2, 1.3, y1 - y0, z1 - z0, { noGrab: true, surface: 'stone' });
    gallery.put(part(gallery, 'bulkhead', (q) => {
      const MID = -3.5, skin: Skin = ['templeStone', [0.95, 0.78, 0.56]], low: Skin = [...DARK], door = (u: number, v: number): boolean => Math.abs(u - MID) < W2 && v > base && v < base + h;
      for (const e of [-1, 1]) sheet(q, lines(-5.5, 5.5, 2.4, [MID - W2, MID + W2]), lines(GF, top, 2.4, [base, base + h, -14]), (u, v) => (door(u, v) ? null : v < -14 ? low : skin), (u, v) => [e * 0.65, v, u], [e, 0, 0]);
      for (const e of [-1, 1]) sheet(q, [-0.65, 0.65], [base, base + h], () => skin, (u, v) => [u, v, MID + e * W2], [0, 0, -e], () => 0.6);
      sheet(q, [-0.65, 0.65], [MID - W2, MID + W2], () => skin, (u, v) => [u, base, v], [0, 1, 0], () => 0.8); sheet(q, [-0.65, 0.65], [MID - W2, MID + W2], () => skin, (u, v) => [u, base + h, v], [0, -1, 0], () => 0.5);
    }), o.x, 0, GZ);
    gallery.put(P.block(1.7, 0.3, 11, { mat: 'gold', seed: 88, bevel: 0.05 }), o.x, top - 0.1, 1249.5, 0, { shadow: false });
    const door = new Door(gallery, vis, { x: o.x, y: base, z: 1246, width: W2 * 2, height: h, turn: 1, seconds: 0.9 });
    for (const e of [-1, 1]) gallery.put(part(gallery, 'portal', (q) => portal(q, W2 * 2, h)), o.x + e * 0.65, base, 1246, (e * -Math.PI) / 2, { shadow: false });
    // lever in the compartment before the door
    const at = V([19.8, 7.2, -7][i], i === 2 ? -7.6 : G0, 1247.7), lever = P.lever(), arm = new Tween(w, 8, 0.4, (t) => lever.setT(t));
    gallery.put(lever, at.x, at.y, at.z, 0, { live: true }); gallery.box(at.x, at.y + 0.3, at.z, 0.6, 0.6, 0.5, rockWall);
    let tick = 0, taught = false, armed = false;
    w.onUpdate(8, (dt) => {
      if (armed || !clock.open) return;
      if (clock.update(dt, Math.abs(feet.x - o.x) < 1.1 && Math.abs(feet.z - 1246) < W2 + 0.3 && Math.abs(feet.y - base) < 2)) { door.lock(); arm.to(0); return; }
      if ((tick -= dt) < 0) { tick = clock.left < 3 ? 0.35 : 0.8; g.audio.play('button', at, 0.7, clock.left < 3 ? 1.5 : 1.1); }
    });
    gallery.use({
      at: at.add(V(0, 0.9, 0)), radius: 1.9, label: 'Otwórz wrota na chwilę', key: 'interact', reach: 0.6, enabled: () => !clock.open,
      act: () => {
        arm.to(1); g.audio.play('lever', at); door.unlock(); clock.start();
        if (taught) return; // shown once; the clock waits for the picture
        taught = armed = true;
        g.cutscene([{ eye: V(o.x + 5.2, base + 2.6, 1247.4), look: V(o.x, base + 1.5, 1246), seconds: 1.8, drift: V(-1, 0, 0) }], () => { armed = false; clock.start(); });
      },
    });
    return { snap: () => { clock.reset(); armed = false; door.snap(false); arm.snap(0); } };
  });
  // the pylon in the west with its creepers, then back along the north wall high above
  bulk(gallery, -22.4, 0, 1249.5, 3.4, -GF, 11, 'templeStone');
  gallery.put(P.block(0.14, 2.6, 10.9, { mat: 'glyphs', seed: 89, bevel: 0.03 }), -20.68, -4.4, 1249.5); gallery.put(P.block(0.3, 0.26, 10.9, { mat: 'gold', seed: 90, bevel: 0.05 }), -20.72, -0.5, 1249.5);
  shelf(-20.7, -16.6, -7.6);
  gallery.vines(-20.7, 1246.4, 1, 0, 1.4, -6, 0);
  gallery.slab(-16.6, 2.3, 1254.8, 11, 0.4, 0.4, { mat: 'gold', bevel: 0.03 });
  ledge(gallery, -11.2, 0.2, 1253.2, 3, 3.4);
  for (const [x, y, z] of GALLERY.tiles) gallery.collapse(x, y, z, 2.4);
  const gl = GALLERY.lift;
  raft(gallery, E.slab({ w: 2.5, h: 0.5, d: 2.5, seed: 75 }), [2.5, 0.5, 2.5], (t, o) => o.set(gl.x, lerp(gl.y0, gl.y1, ferry(t, gl.period, 0, 0.12)), gl.z));
  ledge(gallery, 0, 3, 1253.3, 6, 3.4, 1.6);
  stand(gallery, 2.4, 3, 1254.2, 0.3);
  for (const [x, y, z, yaw] of [[18.6, -4.8, 1244, 0], [12, -4.8, 1244, 0], [7.2, -4.8, 1244, 0], [-2.6, -4.2, 1244, 0], [-7, -4.2, 1244, 0], [-18.6, -4.2, 1244, 0], [-13, 3.6, 1255, Math.PI], [-6, 4.6, 1255, Math.PI], [10, 4.4, 1255, Math.PI]] as const) torch(gallery, x, y, z, yaw, 0.18);
  stand(gallery, -22.4, 0, 1244.8, 0.32);
  mural(gallery, 13, 1.6, 1254.97, Math.PI, 16, 4, 6); mural(gallery, 4, 1.6, 1244.03, 0, 32, 4, 11);
  g.pool.add({ position: V(2, -17, GZ), color: new Color3(1, 0.36, 0.1), intensity: 110, range: 18, flicker: 0.25, enabled: true });
  // seal of the burial chamber
  const seal = E.dial({ radius: 0.42, sign: 0 }), SEAL = V(-2.35, 4.35, 1254.86);
  gallery.put(seal, SEAL.x, SEAL.y, SEAL.z, 0, { live: true, shadow: false });
  const turn = new Tween(w, 8, 1.2, (t) => seal.setTurn(t * Math.PI));
  gallery.use({
    at: SEAL.add(V(0, 0, -0.2)), radius: 1.7, label: 'Przekręć pieczęć faraona', key: 'interact', reach: 0.8, enabled: () => !ways.pulled[2],
    act: () => { if (!ways.pull(2)) return; turn.to(1); seal.setLit(true); g.audio.play('mirrorTurn', SEAL); doors.throne.unlock(); g.bus.emit('solved', { puzzle: 'z8-seal' }); show([{ eye: V(2.4, 5.4, 1249.6), look: V(0, 5, 1255), seconds: 3.4, drift: V(-1.6, 0, 1) }], 'Komora grobowa jest otwarta'); },
  });
  passage('throne', [gallery, throne], 0, LEVEL.throne, 1256.2, 3, 3.8, 2.4);

  yield 0.78;
  // ───────── 8. burial chamber ─────────
  const TY = LEVEL.throne, TZ = 1273.4, HT = 17;
  chamber(throne, { x: 0, y: TY, z: TZ, half: HT, len: 32, thick: 1.2, wall: [[1.3, 'gold', [0.85, 0.85, 0.85]], [5, 'glyphs', [1.2, 1.02, 0.72]], [5.4, 'gold'], [6.7, 'templeStone', [1.2, 0.95, 0.6]], [7.3, 'gold']], gable: [[8.4, 'templeStone', [1.2, 0.92, 0.55]], [8.7, 'gold'], [11.4, 'ashlar', [0.5, 0.12, 0.06]], [11.7, 'gold'], [15, ...NIGHT]], roof: [[14.4, 8.4, ...OCHRE], [11.4, 8.4, 'templeStone', LIME], [11.4, 11.4, 'glyphs', LIME], [10.6, 12.2, 'gold'], [5, 13.6, ...NIGHT], [0, 14, ...NIGHT]], stars: 1, holes: { s: [{ at: 0, w: 3, h: 3.8 }] }, eye: [CROWN.z - TZ - 2.4, 1.5], seed: 11 });
  throne.slab(0, TY, TZ, 34.4, 2, 32.4, { mat: 'templeFloor', bevel: 0.02 });
  for (const z of [1262, 1270.6, 1279.2]) for (const s of [-1, 1]) post(throne, s * 12.8, TY, z, 8.5, 0.85);
  for (const s of [-1, 1]) {
    throne.put(E.pharaoh({ height: 9, seed: 31 }), s * 5.8, TY, 1285.8); throne.box(s * 5.8, TY + 4.5, 1286, 3.8, 9, 5.4, { noGrab: true });
    guard(throne, s * 10.6, TY, 1286.4, 6.4, Math.PI);
    throne.fireBowl(s * 12.8, TY, 1266.3, 0.5); throne.brazier(s * 12.8, TY, 1274.9, 0.5, true);
    torch(throne, s * 17, TY + 3.4, 1271, -s * Math.PI / 2, 0.2); torch(throne, s * 5, TY + 3.2, 1257.4, 0, 0.2);
    throne.put(E.treasure({ size: 4.2, seed: 32 + s }), s * 15, TY, 1286, s); throne.box(s * 15, TY + 0.6, 1286.4, 3, 1.2, 3, rockWall);
    throne.put(E.pots({ count: 6, radius: 1.1, seed: 40 + s }), s * 10, TY, 1258.6, s);
    mural(throne, s * 16.97, TY + 1.6, TZ, -s * Math.PI / 2, 28, 3.2, 11);
  }
  throne.put(P.sunRelief({ radius: 3, mat: 'gold' }), 0, TY + 9.4, 1289.2);
  throne.slab(0, TY + 0.5, 1285, 4.6, 0.5, 2.6, { mat: 'gold', bevel: 0.05, meta: rockWall }); throne.put(P.block(3.8, 0.9, 1.5, { mat: 'glyphs', seed: 45, bevel: 0.05 }), 0, TY + 0.95, 1285); { const top = part(throne, 'lid', coffinLid); throne.put(top, 1.6, TY + 1.46, 1285); top.root.rotation.set(-Math.PI / 2, Math.PI / 2, 0); top.root.scaling.setAll(1.35); } throne.box(0, TY + 1.2, 1285, 3.6, 1.4, 1.5, rockWall);
  for (const s of [-1, 1]) { throne.fireBowl(s * 2.6, TY, 1283.2, 0.42); g.pool.add({ position: V(s * 7, TY + 6.4, 1280), color: new Color3(1, 0.68, 0.3), intensity: 260, range: 26, flicker: 0.06, enabled: true }); }
  g.pool.add({ position: V(0, TY + 8, 1265), color: new Color3(1, 0.68, 0.32), intensity: 200, range: 26, flicker: 0.04, enabled: true });
  const boss = throne.den({ key: 'z8-sentinel', kind: 'sentinel', y: TY, area: { x0: -11, x1: 11, z0: 1260, z1: 1281.6 }, wake: 18, spots: [{ x: 0, z: 1279.6, yaw: Math.PI }], name: 'Strażnik faraona', hint: 'Strażnik faraona ożył! Uskakuj, gdy bierze zamach, i strzelaj' });
  const last = hidden(throne.den({ key: 'z8-guards', kind: 'mummy', y: TY, area: { x0: -11, x1: 11, z0: 1260, z1: 1281.6 }, wake: 0, spots: [{ x: -16.3, z: 1264.4, yaw: Math.PI / 2 }, { x: 16.3, z: 1264.4, yaw: -Math.PI / 2 }, { x: -16.3, z: 1277.6, yaw: Math.PI / 2 }] }));
  coffin(throne, -16.4, TY, 1264.4, Math.PI / 2, last, 0); coffin(throne, 16.4, TY, 1264.4, -Math.PI / 2, last, 1); coffin(throne, -16.4, TY, 1277.6, Math.PI / 2, last, 2); coffin(throne, 16.4, TY, 1277.6, -Math.PI / 2);
  throne.medkit('z8-kit-5', -9, TY, 1259.6); throne.medkit('z8-kit-6', 9, TY, 1282.6);
  // the altar comes up when the last of them has fallen
  const altar = P.altar({ width: 1.7, height: 1.05, depth: 1.1 }), DEEP = 1.5;
  throne.put(altar, CROWN.x, TY - DEEP, CROWN.z, 0, { live: true });
  let altarBody: PhysicsBody | null = null, risen = false;
  const raise = new Tween(w, 8, 3.2, (t) => { altar.root.position.y = TY - DEEP * (1 - t); altar.root.setEnabled(t > 0); });
  const solidAltar = (on: boolean): void => { altarBody?.dispose(); altarBody = on ? throne.box(CROWN.x, TY + 0.52, CROWN.z, 1.7, 1.05, 1.1, rockWall) : null; };
  const spot = CROWN.add(V(0, 1.5, 0)), fin = w.crown, halo = g.pool.add({ position: CROWN.add(V(0, 2.4, 0)), color: new Color3(1, 0.78, 0.4), intensity: 0, range: 16, flicker: 0.05, enabled: true, priority: 2 });
  w.onUpdate(8, () => {
    const inside = where(feet) === 'throne' && feet.z > 1259, fight = alive(boss) + alive(last) > 0;
    last.o.wake = !alive(boss) && inside ? 40 : 0;
    if (ways.pulled[2]) { const want = !(inside && fight); if (want !== doors.throne.open) { if (want) doors.throne.unlock(); else doors.throne.lock(); } }
    if (fight || risen) return;
    risen = true; ways.pull(3); raise.to(1, () => solidAltar(true)); halo.intensity = 60;
    if (Math.hypot(feet.x - CROWN.x, feet.z - CROWN.z) < 1.8) g.player.knock(V((feet.x - CROWN.x || 0.3) * 3, 3, -5));
    g.audio.play('gateOpen', CROWN); g.audio.play('solve', CROWN); g.bus.emit('solved', { puzzle: 'z8-throne' });
    show([{ eye: V(5, TY + 3.4, 1267), look: spot, seconds: 4.4, drift: V(-3, -0.8, 1.4) }], 'Ostatni strażnik padł. Połóż Relikt na ołtarzu słońca');
  });
  throne.use({ at: spot, radius: 2.1, label: 'Połóż Relikt', key: 'interact', reach: 1.1, enabled: () => risen && raise.t === 1 && (fin.step === 'climb' || fin.step === 'relic'), act: () => { fin.ready(); fin.takeRelic(); g.fx.goldBurst(spot); g.audio.play('victory'); } });
  const dir = SUN_DIR[8], eyeAt = V(CROWN.x, TY + 14.4, CROWN.z - 2.4), ray = createGodRay(g.ctx, { from: eyeAt.subtract(dir.scale(0.6)), dir, length: 15.6, radiusTop: 1.5, radiusBottom: 2.3, color: new Color3(1, 0.86, 0.58), intensity: 0.85 });
  ray.root.parent = throne.root; w.onUpdate(8, (dt) => ray.update(dt)); w.onQuality((q) => ray.setQuality(q));

  yield 0.85;
  // ───────── saving, order matters: everything is read before anything is shown ─────────
  w.persist('crown', fin, () => undefined);
  w.persist('z8-jars', jars, () => { drums.forEach((d) => d.snap()); });
  w.persist('z8-gifts', judge, () => { marks(); swing = judge.tilt; scale.setTilt(-swing); });
  w.persist('z8-ways', ways, () => {
    stopBall(); caged(!beaten()); freed = beaten(); lift.snap(+freed); wave = -1;
    wheelT.snap(+ways.pulled[1]); turn.snap(+ways.pulled[2]); seal.setLit(ways.pulled[2]); gates.forEach((q) => q.snap());
    doors.guard.snap(!alive(first)); doors.shaft.snap(jars.solved); doors.crypt.snap(jars.solved); doors.court.snap(judge.found); doors.river.snap(judge.solved); doors.gallery.snap(ways.pulled[1]); doors.throne.snap(ways.pulled[2]);
    risen = alive(boss) + alive(last) === 0; raise.snap(+risen); solidAltar(risen); halo.intensity = risen ? 60 : 0;
    for (const l of lids) { l.open = !l.den.beasts[l.i].alive; l.tween.snap(+l.open); }
  });
  w.onUpdate(8, () => { // the first guard holds the key
    if (doors.guard.open || alive(first)) return;
    doors.guard.unlock();
    show([{ eye: V(2, Y + 2.8, 1136), look: V(0, Y + 1.8, 1144), seconds: 3, drift: V(-1, 0.2, 2) }], 'Strażnik padł, wrota ustępują');
  });

  w.goal(8, () => {
    const p = feet, at = where(p);
    if (at === 'way') return p.z < 1125 ? V(0, Y + 1, 1127) : alive(first) ? V(-6, Y + 1.2, 1135.4) : V(0, Y + 1.4, 1144);
    if (at === 'shaft') {
      if (judge.feather) return V(13, Y + 1.4, HZ);
      if (p.y < -5.05) return p.z > 1158 ? V(...S.slabs[0]) : p.z > 1153 ? V(...S.slabs[1]) : V(...S.tiles[0]);
      if (p.z < 1154) return p.x < 37 ? V(40, -4, 1150.4) : V(sh.x, sh.y, 1157);
      return p.x > 37.4 ? (p.z < 1170 ? V(40, -3.6, 1174) : V(35, -3.4, bl.z)) : p.x > 23 ? V(li.x, -3, li.z) : V(16.2, -0.8, 1172);
    }
    if (at === 'crypt') { if (judge.heart) return V(-13.2, Y + 1.4, HZ); const b = waves.flatMap((d) => d.beasts).find((q) => q.alive); return b ? (b.awake ? b.at : V(-24, CY + 1, HZ + 3)) : HEART.add(V(0, 1.3, 0)); }
    if (!jars.solved) { const i = JARS.findIndex((_, n) => jars.left(n) > 0); return V(JARS[i][0], Y + 1.4, JARS[i][1]); }
    if (!judge.found) return judge.feather ? V(-13.2, Y + 1.6, HZ) : V(13.2, Y + 1.6, HZ);
    if (at === 'hall') return V(0, Y + 1.6, 1180);
    if (!judge.solved) return V(judge.heart === 1 ? -1.95 : 1.95, Y + 1.6, SCALE.z);
    if (at === 'court') return V(0, Y + 1.6, 1204.4);
    if (at === 'river') {
      if (ways.pulled[1]) return V(17, G0 + 1.4, 1243);
      if (p.z > 1232.6 && p.x > 11) return WHEEL.add(V(0, 1, 0));
      if (p.z < 1217.4) return p.x > 8 ? V(16, Q + 1, 1219) : V(barqueOne(w.time), D + 1, one.z);
      if (p.z > 1230) return V(13, G0 + 1, 1236);
      return p.x > 0 ? V(barqueTwo(w.time, p.z > 1226 ? 1 : 0), D + 1, two.z) : V(-17, G0 + 1, 1232);
    }
    if (at === 'gallery') {
      if (ways.pulled[2]) return V(0, TY + 1.5, 1256);
      if (p.y < -5) return p.x < -16.8 ? V(-20.7, -3, 1246.4) : V(GALLERY.gates.find((q) => p.x > q.x)!.x, -6.6, 1246);
      return p.x < -12.8 ? V(-14, 2.3, 1254.6) : p.x < -8 ? V(...GALLERY.tiles[0]) : p.y > 2.7 ? SEAL : V(gl.x, 2, gl.z);
    }
    const foe = [...boss.beasts, ...last.beasts].find((b) => b.alive);
    return foe ? foe.at : spot;
  });

  k.checkpoint('tomb', TOMB.x, 0, TOMB.z, 0, 3, null);
  way.checkpoint('tomb-guard', 0, Y, 1127, 0, 2.4, [-2.6, 0]);
  hall.checkpoint('tomb-jars', 0, Y, 1157.6, 0, 10.4, [2.4, 0]); // reaches both side doors, so that the way back out of them is saved
  shaft.checkpoint('tomb-shaft', 39.6, -4.4, 1150, 0, 2.4, [1.6, 1.6]);
  river.checkpoint('tomb-river', -3, Q, 1210.2, 0, 3, [-1.6, 0.4]);
  river.checkpoint('tomb-river-2', 18, Q, 1221.4, 0, 2.8, [2.2, -1]);
  gallery.checkpoint('tomb-gallery', 17, G0, 1246, -Math.PI / 2, 2.6, [3.4, -1.2]);
  gallery.checkpoint('tomb-gallery-2', -22.4, 0, 1248.6, 0, 2.4, [-0.9, 2]);
  gallery.checkpoint('tomb-throne', 0, 3, 1253, 0, 2.2, [1.4, 1.1]);

  // the desert above: keeps the sun out, but for the one shaft
  const lidZ = CROWN.z - 2.9;
  if (!head) for (const [x, z, a, b] of [[0, (1066 + lidZ - 3) / 2, 100, lidZ - 1069], [0, (1296 + lidZ + 3) / 2, 100, 1293 - lidZ], [-26.5, lidZ, 47, 6], [26.5, lidZ, 47, 6]] as const) k.put(P.block(a, 1, b, { mat: 'caveRock', seed: k.nextSeed(), bevel: 0.05 }), x, 20, z);
  for (const c of [way, hall, shaft, crypt, court, river, gallery, throne]) yield* c.finalize();
  yield* k.finalize();
}
