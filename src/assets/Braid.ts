// Nina's ponytail: a loose tail of hair skinned to a verlet chain that lives in world space.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Geo, V3 } from './NinaSculpt';
import { AWAY } from './NinaHead';
import { mulberry32 } from './NinaMaterials';

export const BRAID_BONES = 12;
const N = BRAID_BONES + 1, LINK = 0.037, H = 1 / 120, MAX_STEPS = 6;

export class Braid {
  static readonly LINK = LINK;
  private p = new Float64Array(N * 3);
  private q = new Float64Array(N * 3);
  private acc = 0;
  private time = 0;
  private anchor = new Vector3();
  private prevAnchor = new Vector3();
  private down = new Vector3();
  private back = new Vector3();
  private readonly tmp = new Vector3();
  private readonly loc = new Vector3();
  private readonly inv = new Matrix();
  private readonly chestInv = new Matrix();
  private readonly c = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  private readonly x = new Vector3();
  private readonly y = new Vector3();
  private readonly z = new Vector3();
  private readonly offset: Vector3;

  constructor(private root: TransformNode, private head: TransformNode, private chest: TransformNode, private armL: TransformNode, private armR: TransformNode, private bones: TransformNode[], offset: V3) {
    this.offset = new Vector3(offset[0], offset[1], offset[2]);
  }

  private frame(): void {
    const m = this.head.getWorldMatrix();
    Vector3.TransformCoordinatesToRef(this.offset, m, this.anchor);
    this.tmp.set(AWAY[0], AWAY[1], AWAY[2]); Vector3.TransformNormalToRef(this.tmp, m, this.down);
    this.chest.getWorldMatrix().invertToRef(this.chestInv);
  }
  reset(): void {
    this.frame();
    // laid out over the backpack: out behind the head first, then down
    this.tmp.set(0, 0, -1); Vector3.TransformNormalToRef(this.tmp, this.root.getWorldMatrix(), this.back);
    for (let i = 0, b = 0, d = 0; i < N; i++) {
      this.p[i * 3] = this.anchor.x + this.back.x * b; this.p[i * 3 + 1] = this.anchor.y - d; this.p[i * 3 + 2] = this.anchor.z + this.back.z * b;
      if (i < 5) { b += LINK * 0.92; d += LINK * 0.4; } else d += LINK;
    }
    this.q.set(this.p);
    this.prevAnchor.copyFrom(this.anchor);
    this.acc = 0;
    this.colliders();
    for (let k = 0; k < 90; k++) this.step(0, 0, 0, 0.8, 1);
    this.q.set(this.p);
    this.write();
  }
  private colliders(): void {
    const h = this.head.getWorldMatrix(), c = this.chest.getWorldMatrix(), [a, b, d, e, f] = this.c;
    this.tmp.set(0, 0.092, -0.012); Vector3.TransformCoordinatesToRef(this.tmp, h, a);
    this.tmp.set(0, 0.275, -0.02); Vector3.TransformCoordinatesToRef(this.tmp, c, b);
    this.tmp.set(0, 0.13, 0.0); Vector3.TransformCoordinatesToRef(this.tmp, c, d);
    e.copyFrom(this.armL.getWorldMatrix().getTranslationToRef(this.tmp)); f.copyFrom(this.armR.getWorldMatrix().getTranslationToRef(this.tmp));
  }
  /** one substep; anchor displacement (ax,ay,az) has already been applied by the caller through this.anchor */
  private step(wx: number, wy: number, wz: number, damp: number, gravity: number): void {
    const p = this.p, q = this.q, g = -9.8 * gravity * H * H;
    for (let i = 1; i < N; i++) for (let k = 0; k < 3; k++) {
      const j = i * 3 + k, v = Math.max(-0.06, Math.min(0.06, (p[j] - q[j]) * damp)), f = i / N;
      q[j] = p[j];
      p[j] += v + (k === 1 ? g + wy * f : k === 0 ? wx * f : wz * f);
    }
    p[0] = this.anchor.x; p[1] = this.anchor.y; p[2] = this.anchor.z;
    // the root of the plait leaves the head in a fixed direction and is stiff
    for (let i = 1; i < 3; i++) {
      const s = i === 1 ? 0.5 : 0.1, L = LINK * i;
      p[i * 3] += (this.anchor.x + this.down.x * L - p[i * 3]) * s; p[i * 3 + 1] += (this.anchor.y + this.down.y * L - p[i * 3 + 1]) * s; p[i * 3 + 2] += (this.anchor.z + this.down.z * L - p[i * 3 + 2]) * s;
    }
    // its own weight keeps it from ever rising above the shoulders of the arc: soft ceiling, no bounce
    if (gravity > 0.5) for (let i = 2; i < N; i++) {
      const j = i * 3 + 1, over = p[j] - (this.anchor.y + 0.03 - 0.012 * i);
      if (over > 0) { p[j] -= over * 0.35; q[j] += (p[j] - q[j]) * 0.35; }
    }
    for (let it = 0; it < 4; it++) {
      for (let i = 0; i < N - 2; i++) this.link(i, i + 2, LINK * 1.86, 0.35, true);
      for (let i = 0; i < N - 1; i++) this.link(i, i + 1, LINK, 1, false);
      for (let i = 2; i < N; i++) this.collide(i);
    }
  }
  private link(a: number, b: number, len: number, k: number, minOnly: boolean): void {
    const p = this.p, i = a * 3, j = b * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
    if (minOnly && d > len) return;
    const wa = a === 0 ? 0 : 0.5, wb = 1 - wa, s = ((d - len) / d) * k;
    p[i] += dx * s * wa; p[i + 1] += dy * s * wa; p[i + 2] += dz * s * wa;
    p[j] -= dx * s * wb; p[j + 1] -= dy * s * wb; p[j + 2] -= dz * s * wb;
  }
  private collide(i: number): void {
    const p = this.p, j = i * 3;
    for (let k = 0; k < 5; k++) {
      const c = this.c[k], r = k === 0 ? 0.108 : k === 1 ? 0.075 : k === 2 ? 0.128 : 0.075, dx = p[j] - c.x, dy = p[j + 1] - c.y, dz = p[j + 2] - c.z, d = Math.hypot(dx, dy, dz);
      if (d < r && d > 1e-6 && !(k === 0 && i < 3)) { const s = (r - d) / d; p[j] += dx * s; p[j + 1] += dy * s; p[j + 2] += dz * s; this.q[j] += dx * s * 0.9; this.q[j + 1] += dy * s * 0.9; this.q[j + 2] += dz * s * 0.9; }
    }
    // backpack: rounded box in chest space, pushed out through the lid or the back
    this.tmp.set(p[j], p[j + 1], p[j + 2]);
    const l = this.loc; Vector3.TransformCoordinatesToRef(this.tmp, this.chestInv, l);
    const top = 0.216 - l.y, bk = l.z + 0.252, side = 0.134 - Math.abs(l.x);
    if (l.y > -0.05 && top > 0 && bk > 0 && side > 0 && l.z < 0.02) {
      if (l.z > -0.105 || top < bk) l.y += top; else if (side < bk) l.x += side * Math.sign(l.x); else l.z -= bk;
      Vector3.TransformCoordinatesToRef(l, this.chest.getWorldMatrix(), this.tmp);
      const q = this.q; // contacts must not feed energy into the chain; a little friction on leather
      q[j] += (this.tmp.x - p[j]) * 0.92; q[j + 1] += (this.tmp.y - p[j + 1]) * 0.92; q[j + 2] += (this.tmp.z - p[j + 2]) * 0.92;
      p[j] = this.tmp.x; p[j + 1] = this.tmp.y; p[j + 2] = this.tmp.z;
      for (let k = 0; k < 3; k++) q[j + k] += (p[j + k] - q[j + k]) * 0.03;
    }
  }

  update(dt: number, inWater: boolean): void {
    this.frame();
    if (!(dt > 0)) { this.write(); return; }
    const ax = this.anchor.x, ay = this.anchor.y, az = this.anchor.z, o = this.prevAnchor;
    if (Math.hypot(ax - o.x, ay - o.y, az - o.z) > 1.6 || !Number.isFinite(this.p[N * 3 - 1])) { this.reset(); return; }
    this.colliders();
    this.acc += dt; this.time += Math.min(dt, 0.1);
    let n = Math.floor(this.acc / H);
    this.acc -= n * H;
    if (n > MAX_STEPS) {
      // a frame spike: carry the chain along rigidly for the time we refuse to simulate
      const k = 1 - MAX_STEPS / n, dx = (ax - o.x) * k, dy = (ay - o.y) * k, dz = (az - o.z) * k;
      for (let i = 0; i < N; i++) { this.p[i * 3] += dx; this.q[i * 3] += dx; this.p[i * 3 + 1] += dy; this.q[i * 3 + 1] += dy; this.p[i * 3 + 2] += dz; this.q[i * 3 + 2] += dz; }
      o.x += dx; o.y += dy; o.z += dz; n = MAX_STEPS;
    }
    const t = this.time, gust = 0.5 + 0.5 * Math.sin(t * 0.7) * Math.sin(t * 1.9 + 1), w = (0.6 + 1.5 * gust) * H * H;
    const wx = (Math.sin(t * 2.3) * 0.8 + 0.4) * w, wz = Math.sin(t * 1.7 + 2) * 0.7 * w, damp = inWater ? 0.95 : 0.985, gr = inWater ? 0.12 : 1;
    const sx = o.x, sy = o.y, sz = o.z;
    for (let s = 1; s <= n; s++) {
      const f = s / n;
      this.anchor.set(sx + (ax - sx) * f, sy + (ay - sy) * f, sz + (az - sz) * f);
      // most of the vertical motion is shared rigidly: a heavy plait trails in a fall, it does not stand on end
      const lift = ((ay - sy) / n) * (inWater ? 0.55 : 0.82);
      for (let i = 1; i < N; i++) { this.p[i * 3 + 1] += lift; this.q[i * 3 + 1] += lift; }
      this.step(wx, 0, wz, damp, gr);
    }
    this.anchor.set(ax, ay, az);
    if (n > 0) o.copyFrom(this.anchor);
    this.write();
  }

  /** verlet points → bone nodes in root space */
  private write(): void {
    const p = this.p, inv = this.inv, { x, y, z, tmp, loc } = this;
    this.root.getWorldMatrix().invertToRef(inv);
    // keep the chain glued to the head between substeps
    const ox = this.anchor.x - p[0], oy = this.anchor.y - p[1], oz = this.anchor.z - p[2];
    this.back.set(1, 0, 0); Vector3.TransformNormalToRef(this.back, this.head.getWorldMatrix(), tmp); Vector3.TransformNormalToRef(tmp, inv, x);
    for (let i = 0; i < BRAID_BONES; i++) {
      const j = i * 3;
      tmp.set(p[j] + ox, p[j + 1] + oy, p[j + 2] + oz); Vector3.TransformCoordinatesToRef(tmp, inv, loc);
      tmp.set(p[j] - p[j + 3], p[j + 1] - p[j + 4], p[j + 2] - p[j + 5]); Vector3.TransformNormalToRef(tmp, inv, y); y.normalize();
      const d = Vector3.Dot(x, y); x.set(x.x - y.x * d, x.y - y.y * d, x.z - y.z * d); x.normalize();
      Vector3.CrossToRef(x, y, z);
      const n = this.bones[i];
      n.position.copyFrom(loc);
      Quaternion.RotationQuaternionFromAxisToRef(x, y, z, n.rotationQuaternion!);
    }
  }
}

/** loose wavy ponytail in bind pose: hangs straight down from `g`, bones start at index `base`; strand cards fray the outline */
export function buildTailGeometry(geo: Geo, cards: Geo, base: number, g: V3): void {
  const L = LINK * BRAID_BONES, R = 56, S = 40, TAU = Math.PI * 2, r = mulberry32(77);
  const ss = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const w = (s: number): [number, number][] => { const f = Math.max(0, Math.min(BRAID_BONES - 1, s / LINK - 0.5)), i = Math.floor(f), k = f - i; return [[base + i, 1 - k], [base + Math.min(i + 1, BRAID_BONES - 1), k]]; };
  /** half width of the tail: tied, full, then running out to a point */
  const wide = (u: number): number => (0.0125 + 0.0185 * ss(0.02, 0.24, u)) * (1 - 0.35 * ss(0.4, 0.8, u)) * (1 - 0.88 * ss(0.72, 1, u));
  const wave = (s: number): [number, number] => { const k = ss(0.04, 0.16, s); return [0.0065 * k * Math.sin(s * 19 + 0.6), 0.005 * k * Math.sin(s * 23 + 2)]; };
  const at = (u: number, a: number): V3 => {
    const s = u * L * 0.97, q = wide(u), [wx, wz] = wave(s), k = ss(0.03, 0.2, u);
    const lock = 1 + k * (0.11 * Math.sin(a * 5 + s * 13 + 0.8 * Math.sin(s * 17)) + 0.06 * Math.sin(a * 11 - s * 21));
    return [g[0] + wx + Math.sin(a) * q * lock, g[1] - s, g[2] + wz + Math.cos(a) * q * 0.72 * lock];
  };
  const normal = (u: number, a: number): V3 => {
    const p = at(u, a + 0.02), q = at(u, a - 0.02), o = at(Math.min(1, u + 0.01), a), t = at(Math.max(0, u - 0.01), a), A = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], B = [o[0] - t[0], o[1] - t[1], o[2] - t[2]];
    let n: V3 = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]]; const l = Math.hypot(...n) || 1, d = n[0] * Math.sin(a) + n[2] * Math.cos(a) < 0 ? -l : l; n = [n[0] / d, n[1] / d, n[2] / d]; return n;
  };
  const first = geo.pos.length / 3;
  for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) {
    const u = i / R, a = (j / S) * TAU, p = at(u, a), s = u * L * 0.97, k = 0.86 + 1.5 * (Math.hypot(p[0] - g[0] - wave(s)[0], (p[2] - g[2] - wave(s)[1]) / 0.72) / wide(u) - 1);
    const c = Math.max(0.45, Math.min(1.12, k)) * (0.7 + 0.3 * ss(0, 0.1, u)); geo.vert(p, normal(u, a), (j / S) * 1.2, s * 2.6, [c, c, c], w(s));
  }
  geo.grid(first, R + 1, S + 1);
  // cards: v 0 = root, frayed at 1
  for (let i = 0; i < 64; i++) {
    const a0 = r() * TAU, u0 = 0.06 + r() * 0.5, u1 = Math.min(1.04, u0 + 0.36 + r() * 0.3), tw = (r() - 0.5) * 0.9, out = 0.0008 + r() * 0.0035, wd = 0.005 + r() * 0.005, col = r() < 0.7 ? Math.floor(r() * 2) : 3, tint = 0.86 + r() * 0.26, K = 12, f = cards.pos.length / 3;
    for (let k = 0; k <= K; k++) {
      const h = k / K, u = u0 + (u1 - u0) * h, a = a0 + tw * h, uu = Math.min(0.985, u), p = at(uu, a), n = normal(uu, a), l = out * Math.sin(Math.PI * Math.min(1, h * 0.8 + 0.05)) + 0.0006, drop = Math.max(0, u - uu) * L, ww = wd * (1 - 0.55 * h * h), ex = Math.cos(a), ez = -Math.sin(a), s = u * L * 0.97;
      for (const x of [-1, 0, 1]) cards.vert([p[0] + n[0] * l + ex * x * ww, p[1] - drop, p[2] + n[2] * l + ez * x * ww], [n[0] + ex * x * 0.3, n[1], n[2] + ez * x * 0.3], (col + 0.5 + x * 0.48) * 0.2, h, [tint, tint, tint], w(s));
    }
    cards.grid(f, K + 1, 3);
  }
  // leather tie
  const tie = geo.pos.length / 3, prof: [number, number][] = [[0.0115, -0.006], [0.0168, -0.004], [0.0182, 0.002], [0.0182, 0.012], [0.0168, 0.018], [0.0118, 0.02]];
  prof.forEach(([q, s], i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], dr = b[0] - a[0], ds = b[1] - a[1], l = Math.hypot(dr, ds) || 1;
    for (let j = 0; j <= 18; j++) { const t = (j / 18) * TAU, c = Math.cos(t), z = Math.sin(t); geo.vert([g[0] + c * q, g[1] - s, g[2] + z * q * 0.85], [(c * ds) / l, dr / l, (z * ds) / l], (j / 18) * 0.3, s * 3, [0.12, 0.09, 0.1], w(s)); } });
  geo.grid(tie, prof.length, 19);
}
