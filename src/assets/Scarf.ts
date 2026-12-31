// The loose end of the scarf: a pleated ribbon skinned to a verlet chain that lives in world space.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { type Geo, type V3, duck } from './NinaSculpt';

export const SCARF_BONES = 12;
const N = SCARF_BONES + 1, LINK = 0.046, H = 1 / 120, MAX_STEPS = 6;

export class Scarf {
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
    const m = this.chest.getWorldMatrix();
    Vector3.TransformCoordinatesToRef(this.offset, m, this.anchor);
    this.tmp.set(0, -0.62, -0.78); Vector3.TransformNormalToRef(this.tmp, m, this.down);
    this.chest.getWorldMatrix().invertToRef(this.chestInv);
  }
  reset(): void {
    this.frame();
    // laid out over the pack: out behind the knot first, then down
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
    // the cloth slides off the pack backwards and never stands above the knot
    const m = this.chest.getWorldMatrix().m, b = -3.2 * H * H;
    for (let i = 1; i < N; i++) { p[i * 3] += m[8] * b; p[i * 3 + 1] += Math.min(0, m[9] * b); p[i * 3 + 2] += m[10] * b; const o = p[i * 3 + 1] - this.anchor.y - 0.05; if (o > 0) { p[i * 3 + 1] -= o * 0.25; q[i * 3 + 1] = Math.max(q[i * 3 + 1], p[i * 3 + 1]); } }
    p[0] = this.anchor.x; p[1] = this.anchor.y; p[2] = this.anchor.z;
    // the root of the tail leaves the knot in a fixed direction and is stiff
    for (let i = 1; i < 3; i++) {
      const s = i === 1 ? 0.5 : 0.1, L = LINK * i;
      p[i * 3] += (this.anchor.x + this.down.x * L - p[i * 3]) * s; p[i * 3 + 1] += (this.anchor.y + this.down.y * L - p[i * 3 + 1]) * s; p[i * 3 + 2] += (this.anchor.z + this.down.z * L - p[i * 3 + 2]) * s;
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
    // the tail belongs on the back: nothing passes the plane of the shoulder blades
    const front = l.z + 0.1, high = l.y - 0.3;
    if (front > 0 || high > 0) {
      if (front > 0) l.z -= front; if (high > 0) l.y -= high * 0.5;
      Vector3.TransformCoordinatesToRef(l, this.chest.getWorldMatrix(), this.tmp);
      for (let k = 0; k < 3; k++) { const v = k === 0 ? this.tmp.x : k === 1 ? this.tmp.y : this.tmp.z; this.q[j + k] += (v - p[j + k]) * 0.95; p[j + k] = v; }
    }
    const top = 0.216 - l.y, bk = l.z + 0.292, side = 0.134 - Math.abs(l.x);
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
    const t = this.time, gust = 0.5 + 0.5 * Math.sin(t * 0.7) * Math.sin(t * 1.9 + 1), w = (1.1 + 3.4 * gust) * H * H;
    const wx = (Math.sin(t * 2.3) * 0.8 + 0.4) * w, wz = Math.sin(t * 1.7 + 2) * 0.7 * w, damp = inWater ? 0.95 : 0.978, gr = inWater ? 0.08 : 0.8;
    const sx = o.x, sy = o.y, sz = o.z;
    for (let s = 1; s <= n; s++) {
      const f = s / n;
      this.anchor.set(sx + (ax - sx) * f, sy + (ay - sy) * f, sz + (az - sz) * f);
      // half of the vertical motion is shared rigidly: the cloth trails in a fall, it does not stand on end
      const lift = ((ay - sy) / n) * 0.8;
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
    // keep the chain glued to the knot between substeps
    const ox = this.anchor.x - p[0], oy = this.anchor.y - p[1], oz = this.anchor.z - p[2];
    this.back.set(1, 0, 0); Vector3.TransformNormalToRef(this.back, this.chest.getWorldMatrix(), tmp); Vector3.TransformNormalToRef(tmp, inv, x);
    for (let i = 0; i < SCARF_BONES; i++) {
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

/** ribbon in bind pose: hangs straight down from `g`, bones start at index `base` */
export function buildScarfTail(geo: Geo, base: number, g: V3, color: V3): void {
  const L = LINK * SCARF_BONES, R = 48, S = 12;
  const w = (s: number): [number, number][] => { const f = Math.max(0, Math.min(SCARF_BONES - 1, s / LINK - 0.5)), i = Math.floor(f), k = f - i; return [[base + i, 1 - k], [base + Math.min(i + 1, SCARF_BONES - 1), k]]; };
  const half = (u: number): number => 0.017 + 0.041 * Math.min(1, u * 2.2) ** 0.8;
  // pleats are deep at the knot and open towards the hem
  const at = (u: number, x: number): V3 => { const p = 0.011 * (1 - u) ** 0.7 + 0.0035; return [x * half(u), -u * L - 0.012 * u * Math.abs(x), p * Math.sin(x * 5.2 + u * 3.2) + 0.004 * Math.sin(u * 15 + x * 1.4)]; };
  for (const side of [1, -1]) {
    const first = geo.pos.length / 3;
    for (let r = 0; r <= R; r++) for (let j = 0; j <= S; j++) {
      const u = r / R, x = (j / S) * 2 - 1, p = at(u, x), a = at(u, x + 0.02), b = at(u + 0.004, x), d1 = [a[0] - p[0], a[1] - p[1], a[2] - p[2]], d2 = [b[0] - p[0], b[1] - p[1], b[2] - p[2]];
      let n = [d1[1] * d2[2] - d1[2] * d2[1], d1[2] * d2[0] - d1[0] * d2[2], d1[0] * d2[1] - d1[1] * d2[0]]; const l = (Math.hypot(n[0], n[1], n[2]) || 1) * (n[2] < 0 ? -side : side); n = n.map((v) => v / l);
      // two woven stripes and a dark hem
      const stripe = (u > 0.8 && u < 0.835) || (u > 0.87 && u < 0.89), k = 0.82 + 18 * p[2], c: V3 = stripe ? [0.05, 0.075, 0.13] : [color[0] * k, color[1] * k, color[2] * k];
      geo.vert([g[0] + p[0], g[1] + p[1], g[2] + p[2] + side * 0.0012], [n[0], n[1], n[2]], ...duck(p[0], u * L), c, w(u * L));
    }
    geo.grid(first, R + 1, S + 1);
  }
}
