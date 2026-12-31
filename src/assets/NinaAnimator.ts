// Procedural animation. Each state writes a full target pose in root space (gait model, key poses, FK, two-bone IK). A change of
// state is never cross-faded: the difference to the body on screen (with its momentum) is kept as an offset that decays like a
// critically damped spring. Feet on the ground are owned by a contact layer: a planted foot stays where it is in the world while
// the body travels over it, and it only moves by stepping. Torch / pistol overlays go on top. No allocations after construction.
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { NinaPose, NinaState } from '../core/contracts';
import type { Foothold, StairRun } from '../gameplay/Steps';
import type { VaultMove } from '../gameplay/Vault';
import { AIR, AIR_COLS, G, Gait, type GaitSet, KEY_COLS, KEYS, type KeySet, PLUNGE, PULLING, PUSHING, UPRIGHT, WADE, keyed, rollY, rollZ } from './NinaGait';

/** what the controller knows beyond the shared contract */
export interface MovePose extends NinaPose {
  /** floor under a foot at a world place, pointing along yaw; false = nothing near */
  ground?: (x: number, z: number, yaw: number, out: Foothold) => boolean;
  /** flight of steps under the feet or right ahead */
  stair?: StairRun | null;
  /** rise of open ground along the way she goes */
  slope?: number;
  vault?: VaultMove | null;
  /** progress of a landing roll, negative = none */
  roll?: number;
  /** going down for a jump from standing */
  wind?: boolean;
  /** edge in the way of a jump, about to be caught */
  reach?: Vector3 | null;
  /** radius of a wheel carried in both hands, 0 = none */
  hold?: number;
}

export const ARM_TILT = 0.73;
/** eyeball centre, head-local (origin between the eyes) */
export const EYE_AT: readonly [number, number, number] = [0.0325, -0.001, 0.0538];
const UP = 0.27, FO = 0.245, TH = 0.44, SHN = 0.415;

interface JointDef { name: string; parent: number; offset: readonly [number, number, number]; bindZ: number }
const NAMES = ['hips', 'spine', 'chest', 'neck', 'head',
  'claL', 'armL', 'foreL', 'handL', 'idx1L', 'idx2L', 'fin1L', 'fin2L', 'th1L', 'th2L',
  'claR', 'armR', 'foreR', 'handR', 'idx1R', 'idx2R', 'fin1R', 'fin2R', 'th1R', 'th2R',
  'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR', 'eyeL', 'eyeR', 'lidL', 'lidR'] as const;
type JName = (typeof NAMES)[number];
export const J = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<JName, number>;
export const JOINTS: JointDef[] = (() => {
  const d: JointDef[] = [], put = (n: JName, p: JName | null, x: number, y: number, z: number, bindZ = 0): void => { d[J[n]] = { name: n, parent: p ? J[p] : -1, offset: [x, y, z], bindZ }; };
  put('hips', null, 0, 0.975, 0); put('spine', 'hips', 0, 0.095, 0); put('chest', 'spine', 0, 0.11, -0.005); put('neck', 'chest', 0, 0.262, -0.01); put('head', 'neck', 0, 0.066, 0.01);
  for (const S of ['L', 'R'] as const) {
    const s = S === 'L' ? -1 : 1;
    put(`cla${S}`, 'chest', s * 0.025, 0.225, 0); put(`arm${S}`, `cla${S}`, s * 0.125, -0.003, -0.009, s * ARM_TILT);
    put(`fore${S}`, `arm${S}`, 0, -UP, 0); put(`hand${S}`, `fore${S}`, 0, -FO, 0);
    put(`idx1${S}`, `hand${S}`, 0, -0.084, 0.027); put(`idx2${S}`, `idx1${S}`, 0, -0.0395, 0.001);
    put(`fin1${S}`, `hand${S}`, 0, -0.084, -0.008); put(`fin2${S}`, `fin1${S}`, 0, -0.0395, 0);
    put(`th1${S}`, `hand${S}`, s * -0.006, -0.028, 0.026); put(`th2${S}`, `th1${S}`, s * -0.009, -0.055, 0.036);
    put(`thigh${S}`, 'hips', s * 0.085, -0.02, 0); put(`shin${S}`, `thigh${S}`, 0, -TH, 0); put(`foot${S}`, `shin${S}`, 0, -SHN, -0.008); put(`toe${S}`, `foot${S}`, 0, -0.062, 0.108);
    for (const n of ['eye', 'lid'] as const) put(`${n}${S}`, 'head', s * EYE_AT[0], 0.075 + EYE_AT[1], 0.009 + EYE_AT[2]);
  }
  return d;
})();
const N = NAMES.length;

export interface NinaSockets {
  pistol: TransformNode; holster: TransformNode; grip: TransformNode; muzzle: TransformNode;
  torch: TransformNode; torchHand: TransformNode; torchPack: TransformNode; relicHand: TransformNode; /** centre of a wheel in the hands, +Y = its face */ load: TransformNode;
}

// ───────────── tiny maths on flat arrays ─────────────
const { sin, cos, abs, min, max, sqrt, PI, exp, acos, atan2, hypot } = Math;
const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const damp = (cur: number, to: number, rate: number, dt: number): number => to + (cur - to) * exp(-rate * dt);
type A = Float64Array;
const SIDES = [1, -1] as const, EYES = [J.eyeL, J.eyeR] as const, LIDS = [J.lidL, J.lidR] as const, PAIR = [0, 1] as const;
function qMul(o: A, oi: number, a: A, ai: number, b: A, bi: number): void {
  const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** o = conj(a) * b */
function qInvMul(o: A, oi: number, a: A, ai: number, b: A, bi: number): void {
  const ax = -a[ai], ay = -a[ai + 1], az = -a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** yaw, then pitch, then roll (Babylon order) */
function qEuler(o: A, i: number, x: number, y: number, z: number): void {
  const sx = sin(x / 2), cx = cos(x / 2), sy = sin(y / 2), cy = cos(y / 2), sz = sin(z / 2), cz = cos(z / 2);
  o[i] = cy * sx * cz + sy * cx * sz; o[i + 1] = sy * cx * cz - cy * sx * sz; o[i + 2] = cy * cx * sz - sy * sx * cz; o[i + 3] = cy * cx * cz + sy * sx * sz;
}
function qSlerp(o: A, oi: number, a: A, ai: number, b: A, bi: number, t: number): void {
  let d = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3], s = 1;
  if (d < 0) { d = -d; s = -1; }
  let u = 1 - t, v = t;
  if (d < 0.9995) { const w = acos(d), q = 1 / sin(w); u = sin(u * w) * q; v = sin(v * w) * q; }
  v *= s;
  const x = a[ai] * u + b[bi] * v, y = a[ai + 1] * u + b[bi + 1] * v, z = a[ai + 2] * u + b[bi + 2] * v, w = a[ai + 3] * u + b[bi + 3] * v, l = 1 / (hypot(x, y, z, w) || 1);
  o[oi] = x * l; o[oi + 1] = y * l; o[oi + 2] = z * l; o[oi + 3] = w * l;
}
/** rotation whose columns are x, y, z */
function qBasis(o: A, i: number, xx: number, xy: number, xz: number, yx: number, yy: number, yz: number, zx: number, zy: number, zz: number): void {
  const t = xx + yy + zz;
  if (t > 0) { const s = 0.5 / sqrt(t + 1); o[i + 3] = 0.25 / s; o[i] = (yz - zy) * s; o[i + 1] = (zx - xz) * s; o[i + 2] = (xy - yx) * s; }
  else if (xx > yy && xx > zz) { const s = 2 * sqrt(1 + xx - yy - zz); o[i + 3] = (yz - zy) / s; o[i] = 0.25 * s; o[i + 1] = (yx + xy) / s; o[i + 2] = (zx + xz) / s; }
  else if (yy > zz) { const s = 2 * sqrt(1 + yy - xx - zz); o[i + 3] = (zx - xz) / s; o[i] = (yx + xy) / s; o[i + 1] = 0.25 * s; o[i + 2] = (zy + yz) / s; }
  else { const s = 2 * sqrt(1 + zz - xx - yy); o[i + 3] = (xy - yx) / s; o[i] = (zx + xz) / s; o[i + 1] = (zy + yz) / s; o[i + 2] = 0.25 * s; }
}
/** rotation vector (axis * angle) of a * conj(b), shortest way */
function qDiff(o: A, oi: number, a: A, b: A, i: number): void {
  const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = -b[i], by = -b[i + 1], bz = -b[i + 2], bw = b[i + 3];
  let x = aw * bx + ax * bw + ay * bz - az * by, y = aw * by - ax * bz + ay * bw + az * bx, z = aw * bz + ax * by - ay * bx + az * bw, w = aw * bw - ax * bx - ay * by - az * bz;
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const n = hypot(x, y, z), k = n < 1e-7 ? 2 : (2 * atan2(n, w)) / n;
  o[oi] = x * k; o[oi + 1] = y * k; o[oi + 2] = z * k;
}
/** o = exp(rotation vector) * b */
const E = new Float64Array(4);
function qAdd(o: A, i: number, r: A, ri: number, b: A): void {
  const x = r[ri], y = r[ri + 1], z = r[ri + 2], a = hypot(x, y, z), k = a < 1e-7 ? 0.5 : sin(a / 2) / a;
  E[0] = x * k; E[1] = y * k; E[2] = z * k; E[3] = cos(a / 2);
  qMul(o, i, E, 0, b, i);
}
const wrap = (a: number): number => atan2(sin(a), cos(a));

/** how a state is animated; several controller states can share one family and then flow without any transition */
const enum Fam { Idle, Gait, Wade, Crawl, Kneel, Air, Hang, Shimmy, Climb, Interact, Brace, Push, Swim, Hurt, Victory, Vine, Vault, Roll }
/** blend stiffness (1/s) when entering a family: about 4 / stiffness seconds until settled */
const STIFF: readonly number[] = [11, 17, 14, 16, 13, 26, 20, 20, 22, 14, 13, 14, 9, 28, 8, 17, 24, 24];
const GROUND: ReadonlySet<NinaState> = new Set<NinaState>(['idle', 'move', 'land', 'crouch', 'wade']);
/** states that need the left hand: the torch goes back to the pack */
const BOTH_HANDS: Partial<Record<NinaState, true>> = { hang: true, shimmy: true, vine: true, climb: true, push: true, swim: true, victory: true };
/** how far a carried wheel leans away from upright */
const HOLD_LEAN = 0.72;
const NO_AIM: Partial<Record<NinaState, true>> = { ...BOTH_HANDS, interact: true, hurt: true };


/** channels of the transition filter: joints except the legs and the eyes, then both feet (root space) */
const FL = N, FR = N + 1, CH = N + 2;
const TURNS: readonly number[] = [...NAMES.map((_, i) => i).filter((i) => !/^(thigh|shin|foot|eye|lid)/.test(NAMES[i])), FL, FR];
/** vector channels: pelvis, ankles, knee directions */
const PEL = 0, ANK = 3, POLE = 9, VEC = 15;

/** a foot on the ground: flat-sole reference point, lift, pitch, yaw */
class Foot {
  x = 0; z = 0; y = 0; p = 0; w = 0; toe = 0; on = true;
  // gait: difference to the ideal path, frozen at the start of a swing
  ox = 0; oz = 0; oy = 0; op = 0; ow = 0; bx = 0; bz = 0; by = 0; bp = 0; bw = 0; k0 = 0; k1 = 1;
  // standing: target spot and running step
  vx = 0; vz = 0; vy = 0; vp = 0;
  /** world height of the floor under it, at the start of a swing and where it will come down; shift of that place (root space) */
  gw = 0; g0 = 0; g1 = 0; ex = 0; ez = 0;
  tx = 0; tz = 0; tp = 0; tw = 0; thr = 0.06; k = -1; dur = 0.25; fx = 0; fz = 0; fy = 0; fp = 0; fw = 0;
  constructor(readonly s: 1 | -1) {}
  aim(x: number, z: number, pitch: number, yaw: number, thr = 0.06): void { this.tx = x; this.tz = z; this.tp = pitch; this.tw = yaw; this.thr = thr; }
}
const enum Feet { Free, Stand, Gait }
/** knee or hand of a crawling body: contact point in root space, resting place, moment of the cycle */
class Limb {
  x = 0; z = 0; y = 0; w = 0; lift = 0; k = -1; dur = 0.26; fx = 0; fz = 0; fy = 0;
  constructor(readonly s: 1 | -1, readonly hand: boolean, readonly rx: number, readonly rz: number, readonly off: number) {}
}
/** knee joint over the ground when kneeling, wrist over a flat hand */
const KNEE_Y = 0.068, WRIST_Y = 0.052;

export class NinaAnimator {
  private readonly T = new Float64Array(CH * 4); // target of the current state
  private readonly T1 = new Float64Array(CH * 4);
  private readonly B = new Float64Array(CH * 4); // body on screen, before the arm overlays
  private readonly B1 = new Float64Array(CH * 4);
  private readonly VT = new Float64Array(VEC);
  private readonly VT1 = new Float64Array(VEC);
  private readonly VB = new Float64Array(VEC);
  private readonly VB1 = new Float64Array(VEC);
  /** decaying offsets and their speeds */
  private readonly rO = new Float64Array(CH * 3);
  private readonly rV = new Float64Array(CH * 3);
  private readonly vO = new Float64Array(VEC);
  private readonly vV = new Float64Array(VEC);
  private readonly d = new Float64Array(3);
  private readonly O = new Float64Array(CH * 4); // final local rotations
  private readonly WQ = new Float64Array(N * 4);
  private readonly WP = new Float64Array(N * 3);
  private readonly off = new Float64Array(N * 3);
  private readonly hipT = [0, 0, 0];
  private readonly hipO = [0, 0, 0];
  private readonly q = new Float64Array(16);
  private readonly hq = new Float64Array(8);
  private buf: Float64Array;
  private readonly gait = new Gait();
  /** right, left (as in SIDES) */
  private readonly feet = [new Foot(1), new Foot(-1)] as const;
  private contact = Feet.Free;
  private fam = Fam.Idle;
  private state: NinaState = 'idle';
  private fresh = true;
  private capture = false;
  private pending = false;
  private dtPrev = 1 / 60;
  private time = 0;
  private inState = 0;
  private held = 0;
  private phase = 0;
  private speed = 0;
  // motion measured from the root: travel and turn of this frame in root space, turn rate, delayed speed
  private readonly last = new Vector3();
  private lastYaw = 0;
  private dx = 0; private dz = 0; private dw = 0;
  private turn = 0;
  private slow = 0;
  private surge = 0;
  private bank = 0;
  /** direction of travel relative to the facing while aiming; reversed = walking backwards */
  private strafe = 0;
  private reversed = false;
  private path: GaitSet = UPRIGHT;
  private backward = false;
  /** landing compression (m) and its speed */
  private comp = 0;
  private compV = 0;
  /** crouched for a jump: arms swing back */
  private wind = 0; private wound = false;
  private settled = 1;
  private drop = 0; private dropV = 0;
  // jump
  private airTime = 0;
  private lead: 1 | -1 = 1;
  private jumped = false;
  /** height of the root when it took off */
  private offY = 0;
  private airRun = 0; private airSprint = 0;
  private airVy = 0;
  private readonly air = new Float64Array(AIR_COLS);
  // idle life
  private support: 1 | -1 = 1;
  private weight = 1;
  private shiftIn = 6;
  private glanceIn = 2;
  private lookYaw = 0; private lookPitch = 0; private lookYawTo = 0; private lookPitchTo = 0;
  /** 0 on the feet .. 1 on hands and knees */
  private crawl = 0;
  private vx = 0; private vz = 0; private vw = 0;
  private readonly limbs = [new Limb(1, false, 0.095, -0.26, 0), new Limb(-1, false, -0.095, -0.26, 0.5), new Limb(1, true, 0.18, 0.25, 0.57), new Limb(-1, true, -0.18, 0.25, 0.07)] as const;
  /** floor: height the pelvis is lifted by, share of the gaits for steps, treads per stride */
  private base = 0; private up = 0; private down = 0; private treads = 1; private stairL = 0; private stairW = 0; private rootY = 0; private last0 = 0; private uneven = 0;
  private readonly hold: Foothold = { y: 0, dx: 0, dz: 0 };
  private mp: MovePose | null = null;
  private readonly keys = new Float64Array(KEY_COLS);
  private readonly reach = new Vector3(); private reachW = 0;
  /** hanging body as a pendulum below the hands: swing towards the wall and sideways, sag of the shoulders (each with its speed) */
  private swF = 0; private swFV = 0; private swS = 0; private swSV = 0; private sag = 0; private sagV = 0;
  private travel = 0; private footIn = 3; private footUp = 0; private footSlip = 0;
  private leanX = 0; private leanZ = 0;
  private seed = 11;
  private aim = 0;
  private torchW = 0;
  private holdW = 0;
  private holdR = 0.7;
  private aimYaw = 0;
  private aimPitch = 0;
  private recoil = 0;
  private armed = false;
  private torchOut = false;
  private blink = 2.2;
  private readonly ledge = new Vector3();
  private readonly v = new Vector3();
  private readonly v2 = new Vector3();
  private readonly inv = new Matrix();
  /** ledge edge in root space while climbing */
  private lx = 0; private ly = 2.05; private lz = 0.3;

  constructor(private root: TransformNode, readonly nodes: TransformNode[], private sk: NinaSockets, private step: (at: Vector3) => void) {
    JOINTS.forEach((j, i) => this.off.set(j.offset, i * 3));
    for (const a of [this.T, this.T1, this.B, this.B1, this.O]) for (let i = 0; i < CH; i++) a[i * 4 + 3] = 1;
    this.buf = this.T;
    sk.pistol.parent = sk.holster;
    sk.torch.parent = sk.torchPack;
  }

  /** teleport: the next frame shows its pose at once */
  reset(): void {
    this.fresh = true; this.contact = Feet.Free;
    this.speed = this.slow = this.surge = this.bank = this.turn = this.comp = this.compV = this.drop = this.strafe = 0;
    this.recoil = this.crawl = this.base = this.up = this.down = this.reachW = this.swF = this.swFV = this.swS = this.swSV = this.sag = this.sagV = this.travel = 0; this.reversed = false;
  }
  private rnd(): number { this.seed = (this.seed * 16807 + 11) % 2147483647; return (this.seed % 10007) / 10007; }

  // ───────────── pose helpers (write into this.buf) ─────────────
  private e(j: number, x: number, y: number, z: number): void { qEuler(this.buf, j * 4, x, y, z); }
  /** add a rotation in the joint's own frame */
  private bend(j: number, x: number, z = 0): void { qEuler(this.q, 12, x, 0, z); qMul(this.buf, j * 4, this.buf, j * 4, this.q, 12); }
  private fk(from = 0): void { for (let i = from; i < N; i++) this.fkJ(i); }
  private fkJ(i: number): void {
    const b = this.buf, WQ = this.WQ, WP = this.WP, off = this.off, p = JOINTS[i].parent, i3 = i * 3, i4 = i * 4;
    if (p < 0) { const hip = b === this.T ? this.hipT : this.hipO; for (let k = 0; k < 3; k++) WP[i3 + k] = off[i3 + k] + hip[k]; for (let k = 0; k < 4; k++) WQ[i4 + k] = b[i4 + k]; return; }
    const x = off[i3], y = off[i3 + 1], z = off[i3 + 2], p4 = p * 4, qx = WQ[p4], qy = WQ[p4 + 1], qz = WQ[p4 + 2], qw = WQ[p4 + 3];
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    WP[i3] = WP[p * 3] + x + qw * tx + qy * tz - qz * ty; WP[i3 + 1] = WP[p * 3 + 1] + y + qw * ty + qz * tx - qx * tz; WP[i3 + 2] = WP[p * 3 + 2] + z + qw * tz + qx * ty - qy * tx;
    qMul(WQ, i4, WQ, p4, b, i4);
  }
  private setWorld(j: number, src: A, si: number): void {
    qInvMul(this.buf, j * 4, this.WQ, JOINTS[j].parent * 4, src, si);
    for (let k = 0; k < 4; k++) this.WQ[j * 4 + k] = src[si + k];
  }
  /** bone axes from its direction v and the pole e: -Y along the bone, Z in the bending plane (knee forward / elbow crease forward) */
  private bone(o: number, vx: number, vy: number, vz: number, ex: number, ey: number, ez: number, bend: number): void {
    const n = ex * vx + ey * vy + ez * vz;
    let zx = (ex - vx * n) * bend, zy = (ey - vy * n) * bend, zz = (ez - vz * n) * bend;
    const l = hypot(zx, zy, zz) || 1e-6; zx /= l; zy /= l; zz /= l;
    qBasis(this.q, o, -vy * zz + vz * zy, -vz * zx + vx * zz, -vx * zy + vy * zx, -vx, -vy, -vz, zx, zy, zz);
  }
  /** two-bone IK; bend = +1 knee (lower part folds backwards), -1 elbow. (px,py,pz) = direction the middle joint points to */
  private ik(up: number, tx: number, ty: number, tz: number, px: number, py: number, pz: number, bend: 1 | -1): void {
    const WP = this.WP, u3 = up * 3, a = bend > 0 ? TH : UP, b = bend > 0 ? SHN : FO;
    let dx = tx - WP[u3], dy = ty - WP[u3 + 1], dz = tz - WP[u3 + 2];
    const raw = hypot(dx, dy, dz) || 1e-6, d = clamp(raw, abs(a - b) + 0.05, (a + b) * 0.9985);
    dx /= raw; dy /= raw; dz /= raw;
    const k = px * dx + py * dy + pz * dz;
    let ex = px - dx * k, ey = py - dy * k, ez = pz - dz * k;
    const el = hypot(ex, ey, ez) || 1e-6; ex /= el; ey /= el; ez /= el;
    const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = sqrt(1 - ca * ca);
    const ux = dx * ca + ex * sa, uy = dy * ca + ey * sa, uz = dz * ca + ez * sa;
    this.bone(0, ux, uy, uz, ex, ey, ez, bend);
    const mx = ux * a, my = uy * a, mz = uz * a, gx = dx * d - mx, gy = dy * d - my, gz = dz * d - mz, gl = hypot(gx, gy, gz);
    // lower bone shares the bending plane: its Z is square to it there, also when the joint is folded past the pole
    const c2 = (gx * dx + gy * dy + gz * dz) / gl, s2 = -(gx * ex + gy * ey + gz * ez) / gl;
    this.bone(4, gx / gl, gy / gl, gz / gl, ex * c2 + dx * s2, ey * c2 + dy * s2, ez * c2 + dz * s2, bend);
    this.setWorld(up, this.q, 0);
    WP[u3 + 3] = WP[u3] + mx; WP[u3 + 4] = WP[u3 + 1] + my; WP[u3 + 5] = WP[u3 + 2] + mz;
    this.setWorld(up + 1, this.q, 4);
    WP[u3 + 6] = WP[u3 + 3] + gx; WP[u3 + 7] = WP[u3 + 4] + gy; WP[u3 + 8] = WP[u3 + 5] + gz;
  }
  /** hand orientation from finger and palm directions (root space), written to hq[o] */
  private hand(o: number, s: number, fx: number, fy: number, fz: number, px: number, py: number, pz: number): void {
    const fl = hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    const k = px * fx + py * fy + pz * fz; px -= fx * k; py -= fy * k; pz -= fz * k;
    const pl = (hypot(px, py, pz) || 1) * -s, xx = px / pl, xy = py / pl, xz = pz / pl, yx = -fx, yy = -fy, yz = -fz;
    qBasis(this.hq, o, xx, xy, xz, yx, yy, yz, xy * yz - xz * yy, xz * yx - xx * yz, xx * yy - xy * yx);
  }
  private grip(s: number, i1: number, i2: number, f1: number, f2: number, t1 = 0.2, t2 = 0.2): void {
    const o = s < 0 ? J.idx1L : J.idx1R;
    this.e(o, 0, 0, -s * i1); this.e(o + 1, 0, 0, -s * i2); this.e(o + 2, 0, 0, -s * f1); this.e(o + 3, 0, 0, -s * f2);
    this.e(o + 4, t1 * 0.3, 0, -s * t1); this.e(o + 5, -t2 * 0.6, 0, -s * t2 * 0.6);
  }
  private arm(s: number, x: number, y: number, z: number, ex: number, ey: number, ez: number): void {
    this.ik(s < 0 ? J.armL : J.armR, x, y, z, ex, ey, ez, -1);
  }
  private setHand(s: number, o = 0): void { this.setWorld(s < 0 ? J.handL : J.handR, this.hq, o); }
  private hips(x: number, y: number, z: number, rx: number, ry: number, rz: number): void { const h = this.hipT; h[0] = x; h[1] = y; h[2] = z; this.e(J.hips, rx, ry, rz); }
  /** spread a torso rotation over spine and chest */
  private torso(x: number, y: number, z: number): void { this.e(J.spine, x * 0.45, y * 0.45, z * 0.45); this.e(J.chest, x * 0.55, y * 0.55, z * 0.55); }
  private look(x: number, y: number, z: number): void { this.e(J.neck, x * 0.4, y * 0.4, z * 0.4); this.e(J.head, x * 0.6, y * 0.6, z * 0.6); }
  /** hold the head at a root-space attitude whatever the trunk does; w < 1 lets some of the body motion through */
  private gaze(x: number, y: number, z: number, w = 0.88): void {
    this.fkJ(J.hips); this.fkJ(J.spine); this.fkJ(J.chest);
    qEuler(this.q, 8, x, y, z);
    this.toward2(J.neck, w * 0.5); this.toward2(J.head, w);
  }
  private toward2(j: number, w: number): void { qSlerp(this.q, 12, this.WQ, J.chest * 4, this.q, 8, w); this.setWorld(j, this.q, 12); }
  /** arm by angles: forward swing, abduction, inward twist, elbow flexion, shoulder lift, shoulder blade forward, wrist lag */
  private armFk(s: number, fwd: number, abd: number, twist: number, flex: number, shrug = 0, reach = 0, wrist = 0): void {
    const o = s < 0 ? J.claL : J.claR;
    this.e(o, 0, -s * reach, s * (shrug + max(0, abd - 0.9) * 0.35)); this.e(o + 1, -fwd, -s * twist, s * abd); this.e(o + 2, -flex, 0, 0); this.e(o + 3, wrist, 0, 0);
  }

  // ───────────── ground contact ─────────────
  /** travel and turn of the root since the last frame */
  private measure(dt: number, p: NinaPose): void {
    const r = this.root.position, yaw = this.root.rotation.y, v = abs(p.speed);
    this.last0 = this.fresh ? r.y : this.rootY; this.rootY = r.y;
    if (hypot(r.x - this.last.x, r.y - this.last.y, r.z - this.last.z) > 1.5) this.fresh = true; // put somewhere else: contacts of the old place mean nothing
    if (dt <= 0 || this.fresh) { this.last.copyFrom(r); this.lastYaw = yaw; this.dx = this.dz = this.dw = 0; return; }
    const wx = r.x - this.last.x, wz = r.z - this.last.z, c = cos(yaw), s = sin(yaw), m = hypot(wx, wz) / dt;
    this.dw = wrap(yaw - this.lastYaw); this.last.copyFrom(r); this.lastYaw = yaw;
    // a moving platform or a teleport shows up as a mismatch: then only the controller's own speed counts
    if (abs(m - v) < 0.4 + 0.2 * v) { this.dx = wx * c - wz * s; this.dz = wx * s + wz * c; }
    else { this.dx = 0; this.dz = v * dt * (p.state === 'push' && p.side < -0.05 ? -1 : 1); }
  }
  private readFeet(): void {
    const Q = this.B, V = this.VB;
    for (const i of PAIR) {
      const f = this.feet[i], c = (i ? FL : FR) * 4, a = ANK + (i ? 0 : 3), x = Q[c], y = Q[c + 1], z = Q[c + 2], w = Q[c + 3];
      const gx = 2 * (x * z + w * y), gy = 2 * (y * z - w * x), gz = 1 - 2 * (x * x + y * y);
      // a trailing foot can be pitched beyond the vertical: its toes then point backwards
      const over = gz < 0 ? -1 : 1, p = Math.asin(clamp(-gy, -1, 1));
      f.p = over < 0 ? PI - p : p; f.w = hypot(gx, gz) < 0.2 ? 0 : atan2(gx * over, gz * over);
      const r = rollZ(f.p); f.x = V[a] - sin(f.w) * r; f.z = V[a + 2] - cos(f.w) * r; f.gw = this.floor(f.x, f.z, f.w); f.y = max(0, V[a + 1] - 0.1 - rollY(f.p) - f.gw + this.rootY); f.on = false; f.vx = f.vz = f.vy = f.vp = 0;
    }
  }
  /** world height of the floor at a place in root space; the shift that puts the whole sole on it stays in `hold` (root space) */
  private floor(x: number, z: number, w: number): number {
    const r = this.root.position, y = this.root.rotation.y, c = cos(y), s = sin(y), h = this.hold;
    if (!this.mp?.ground?.(r.x + x * c + z * s, r.z - x * s + z * c, y + w, h)) { h.dx = h.dz = 0; return r.y; }
    const dx = h.dx; h.dx = dx * c - h.dz * s; h.dz = dx * s + h.dz * c;
    return h.y;
  }
  /** pelvis over feet on different levels */
  private ride(dt: number): void {
    const [a, b] = this.feet, to = min(a.gw, b.gw) + abs(a.gw - b.gw) * 0.32 - this.rootY; // mostly over the lower one, or that leg would have to stretch
    this.uneven = abs(a.gw - b.gw);
    this.base = this.fresh ? to : damp(this.base, to, 16, dt); this.hipT[1] += this.base;
  }
  /** the ground slides back under the body */
  private carry(f: Foot): void {
    const c = cos(this.dw), s = sin(this.dw), x = f.x * c - f.z * s - this.dx, z = f.x * s + f.z * c - this.dz;
    f.x = x; f.z = z; f.w -= this.dw;
  }
  private footfall(f: Foot): void {
    this.v.set(f.x, f.gw - this.rootY, f.z + 0.04); Vector3.TransformCoordinatesToRef(this.v, this.root.getWorldMatrix(), this.v2);
    this.step(this.v2);
  }
  /** standing: planted feet stay, a foot too far from its spot takes a step */
  private stand(dt: number, busy = false): void {
    const feet = this.feet;
    this.enterStand();
    for (let i = 0; i < 2; i++) {
      const f = feet[i], o = feet[1 - i];
      const floor = this.floor(f.tx, f.tz, f.tw); f.tx += this.hold.dx; f.tz += this.hold.dz;
      if (this.fresh) { f.x = f.tx; f.z = f.tz; f.p = f.tp; f.w = f.tw; f.y = 0; f.k = -1; f.on = true; f.gw = floor; }
      this.carry(f);
      if (f.k < 0) {
        f.gw = damp(f.gw, this.floor(f.x, f.z, f.w), 32, dt);
        f.y = damp(f.y, 0, 32, dt); f.p = damp(f.p, f.tp, 11, dt);
        const far = hypot(f.x - f.tx, f.z - f.tz) + abs(f.w - f.tw) * 0.12;
        const oFar = hypot(o.x - o.tx, o.z - o.tz);
        if (o.k < 0 && !busy && far > f.thr && (far >= oFar || oFar < o.thr)) this.lift(f);
      } else {
        const c = cos(this.dw), s = sin(this.dw), x = f.fx * c - f.fz * s - this.dx; f.fz = f.fx * s + f.fz * c - this.dz; f.fx = x;
        f.k += dt / f.dur;
        const k = min(1, f.k), t = k * k * (3 - 2 * k), dist = hypot(f.fx - f.tx, f.fz - f.tz);
        const m = k * (1 - k) * (1 - k) * f.dur; // Hermite share of the starting speed
        f.x = mix(f.fx, f.tx, t) + f.vx * m; f.z = mix(f.fz, f.tz, t) + f.vz * m; f.w = mix(f.fw, f.tw, t);
        f.y = max(0, f.fy * (1 - t) + f.vy * m) + (0.035 + min(0.09, dist * 0.22)) * sin(PI * k) ** 1.5 + abs(floor - f.g0) * 0.35 * sin(PI * k);
        f.gw = mix(f.g0, floor, floor > f.g0 ? smooth(0, 0.6, k) : smooth(0.4, 1, k));
        f.p = mix(f.fp, f.tp, t) + f.vp * m + min(0.55, dist * 1.6) * sin(PI * min(1, k * 1.5)) * (1 - k);
        if (k >= 1) { f.k = -1; f.y = 0; f.on = true; f.vx = f.vz = f.vy = f.vp = 0; if (dist > 0.12) this.footfall(f); }
      }
      f.toe = -clamp(f.p, 0, 1);
    }
    this.ride(dt); this.place(0.1);
  }
  private enterStand(): void {
    if (this.contact === Feet.Stand) return;
    if (this.contact === Feet.Free && !this.fresh) this.readFeet();
    for (const f of this.feet) { f.k = -1; if (this.contact === Feet.Gait && (!f.on || f.y > 0.015)) this.lift(f); f.on = f.k < 0; }
    this.contact = Feet.Stand;
  }
  /** start a step; a foot caught in mid-swing keeps its momentum */
  private lift(f: Foot): void {
    f.fx = f.x; f.fz = f.z; f.fy = f.y; f.fp = f.p; f.fw = f.w; f.g0 = f.gw; f.on = false; f.k = 0;
    f.dur = clamp(0.21 + 0.3 * hypot(f.x - f.tx, f.z - f.tz), 0.22, 0.38);
  }
  /** the moment of the cycle that fits the feet as they stand: planted near their ideal spots, the lifted or trailing one early in its swing */
  private pick(back: boolean): number {
    const g = this.gait, c = cos(this.strafe), n = sin(this.strafe); let best = 9, at = 0;
    for (let i = 0; i < 40; i++) {
      const ph = i / 40; let cost = 0;
      for (const f of this.feet) {
        g.eval((ph + (f.s < 0 ? 0.5 : 0)) % 1);
        const d = f.z * c + f.x * n - g.z;
        cost += g.on ? d * d + (f.on ? 0 : 0.2) : 0.03 * (back ? 1 - g.k : g.k) ** 2 + (f.on ? 0.004 : 0);
      }
      if (cost < best) { best = cost; at = ph; }
    }
    return at;
  }
  private ownL = 1.5; private dtNow = 0;
  private readonly length = (l: number): number => { this.ownL = l; return mix(l, this.stairL || l, this.stairW); };
  /** advance the stride by the distance really covered */
  private stride(set: GaitSet, v: number): void {
    const g = this.gait, s = set === UPRIGHT ? this.mp?.stair : null;
    if (s) { // whole treads per step, as many as the legs manage
      const a = this.root.rotation.y + this.strafe, along = sin(a) * s.sx + cos(a) * s.sz, d = s.tread / max(0.45, abs(along)), slope = clamp(along * (this.reversed ? -1 : 1) * Math.sign(s.rise) * 1.4, -1, 1);
      this.up = damp(this.up, max(0, slope), 9, this.dtNow); this.down = damp(this.down, max(0, -slope), 9, this.dtNow);
      this.stairW = damp(this.stairW, abs(along) > 0.35 ? 1 : 0, 9, this.dtNow);
      const own = this.ownL / 2 / d, most = max(1, Math.floor(0.62 / abs(s.rise)));
      if (abs(own - this.treads) > 0.62) this.treads = Math.round(own);
      this.treads = clamp(this.treads, 1, most); this.stairL = 2 * d * this.treads;
    } else { // a hillside takes something of the gait for steps
      const h = set === UPRIGHT ? (this.mp?.slope ?? 0) * (this.reversed ? -1 : 1) : 0;
      this.up = damp(this.up, clamp(h - 0.08, 0, 0.55), 7, this.dtNow); this.down = damp(this.down, clamp(-h - 0.08, 0, 0.45), 7, this.dtNow); this.stairW = damp(this.stairW, 0, 10, this.dtNow); }
    g.load(set, v, this.up, this.down, this.length);
    const back = this.reversed || (set === PULLING), go = (hypot(this.dx, this.dz) / g.g[G.L]) * (back ? -1 : 1);
    if (this.contact !== Feet.Gait) {
      if (this.contact === Feet.Free) { if (!this.fresh) this.readFeet(); this.phase = this.lead > 0 ? 0.01 : 0.51; }
      else this.phase = this.pick(back);
    }
    this.phase = (((this.phase + go) % 1) + 1) % 1;
  }
  private walkFeet(dt: number, set: GaitSet, back: boolean): void {
    // another way of walking continues from wherever the feet are
    const g = this.gait, start = this.contact !== Feet.Gait || this.path !== set || this.backward !== back, c = cos(this.strafe), n = sin(this.strafe), air = (1 - g.duty) * g.g[G.L]; let late = 0;
    for (const f of this.feet) {
      g.eval((this.phase + (f.s < 0 ? 0.5 : 0)) % 1);
      const roll = g.on ? 0 : rollZ(g.pitch), z = g.z - roll, y = g.on ? 0 : g.y - 0.1 - rollY(g.pitch);
      const x = f.s * (g.g[G.W] + (g.on ? 0 : 0.022 * sin(PI * g.k))) - this.bank * 0.32;
      const X = x * c + z * n, Z = -x * n + z * c, W = this.strafe + f.s * 0.05, k = back ? 1 - g.k : g.k;
      if (this.fresh || g.on && start && !f.on) f.gw = this.floor(X, Z, W);
      if (!g.on) { // where it is going to come down: on which step, how far from the ideal place
        const zl = back ? g.g[G.C] - g.g[G.S] - g.k * air : g.g[G.C] + (1 - g.k) * air, xl = f.s * g.g[G.W], first = f.on || start || this.fresh, a = first ? 1 : 1 - exp(-(k < 0.75 ? 22 : 13) * dt);
        if (first) f.g0 = f.gw;
        if (a > 0) { const y1 = this.floor(xl * c + zl * n, -xl * n + zl * c, W); f.g1 += (y1 - f.g1) * a; f.ex += (this.hold.dx - f.ex) * a; f.ez += (this.hold.dz - f.ez) * a; }
      }
      if (this.fresh) { f.ox = f.oz = f.oy = f.op = f.ow = 0; f.on = g.on; f.bx = f.bz = f.by = f.bp = f.bw = 0; f.k0 = 0; }
      else {
        // braking lengthens the stance: a foot that has only just left goes back down where it is
        const back1 = g.on && !f.on && f.k1 < 0.5, was = f.on || back1;
        if (was) this.carry(f);
        if (back1) { f.oy = f.y; f.op = f.p - g.pitch; }
        if (start) { f.oy = f.y - y; f.op = f.p - g.pitch; }
        if (start || (g.on && was)) { f.ox = clamp(f.x - X, -0.5, 0.5); f.oz = clamp(f.z - Z, -0.5, 0.5); f.ow = clamp(wrap(f.w - W), -0.7, 0.7); }
        if (g.on) {
          f.gw = damp(f.gw, this.floor(f.x, f.z, f.w), 34, dt); late += (f.x - X) * n + (f.z - Z) * c;
          const a = exp(-30 * dt); f.oy *= a; f.op *= exp(-13 * dt);
          if (!was && !start && dt > 0) { f.x = X + f.ox; f.z = Z + f.oz; this.footfall(f); }
        } else {
          if (was || start) { f.bx = f.ox; f.bz = f.oz; f.by = f.oy; f.bp = f.op; f.bw = f.ow; f.k0 = min(k, 0.6); }
          const w = 1 - smooth(f.k0, 0.97, k); f.ox = f.bx * w + f.ex * (1 - w); f.oz = f.bz * w + f.ez * (1 - w); f.oy = f.by * w; f.op = f.bp * w; f.ow = f.bw * w;
          const d = f.g1 - f.g0; f.gw = f.g0 + d * (d > 0 ? smooth(0, 0.62, k) : smooth(0.36, 1, k)); f.oy += abs(d) * (d > 0 ? 0.14 : 0.24) * sin(PI * k) ** 2;
        }
        f.on = g.on; f.k1 = k;
      }
      const px = f.x, pz = f.z, py = f.y, pp = f.p;
      f.x = X + f.ox; f.z = Z + f.oz; f.y = max(0, y + f.oy); f.p = g.pitch + f.op;
      if (dt > 0 && !start && !this.fresh) { // speed over the ground
        f.vx = clamp((f.x - px + this.dx) / dt, -4, 4); f.vz = clamp((f.z - pz + this.dz) / dt, -8, 8); f.vy = clamp((f.y - py) / dt, -3, 3); f.vp = clamp((f.p - pp) / dt, -12, 12);
        if (g.on) f.vx = f.vz = f.vy = f.vp = 0;
      } f.w = W + f.ow; f.toe = damp(f.toe, g.on ? -clamp(f.p, 0, 1.05) : g.toe, g.on ? 140 : back ? 60 : 22, dt);
    }
    this.contact = Feet.Gait; this.path = set; this.backward = back;
    // the cycle settles so that the feet meet the middle of the steps
    if (this.stairW > 0.2 && !this.fresh) this.phase = (((this.phase - (late / g.g[G.L]) * 2.6 * dt * this.stairW) % 1) + 1) % 1;
    this.ride(dt); this.place(mix(0.1, 0.02, smooth(2, 5, this.speed)));
  }
  /** hand the feet over as leg targets */
  private place(knee: number): void {
    const V = this.VT, WP = this.WP;
    this.fkJ(J.hips); this.fkJ(J.thighL); this.fkJ(J.thighR);
    for (const f of this.feet) {
      const L = f.s < 0, o = (L ? J.thighL : J.thighR) * 3, a = ANK + (L ? 0 : 3), b = POLE + (L ? 0 : 3), r = rollZ(f.p), sy = sin(f.w), cy = cos(f.w);
      V[a] = f.x + sy * r; V[a + 1] = 0.1 + f.y + f.gw - this.rootY + rollY(f.p); V[a + 2] = f.z + cy * r;
      const over = V[a + 1] - WP[o + 1] + 0.46; if (over > 0) V[a + 1] -= over - 0.16 * (1 - exp(-over / 0.16)); // on stairs the heel kick must stay below the seat
      V[b] = f.s * knee + sy; V[b + 1] = 0.05; V[b + 2] = cy;
      qEuler(this.T, (L ? FL : FR) * 4, f.p, f.w, 0); this.e(L ? J.toeL : J.toeR, f.toe, 0, 0);
    }
  }
  /** legs posed by angles or IK: read ankles, feet and knee directions back from the pose */
  private freeLegs(): void {
    this.contact = Feet.Free;
    const V = this.VT, WQ = this.WQ;
    this.fkJ(J.hips);
    for (const s of SIDES) {
      const o = s < 0 ? J.thighL : J.thighR, a = ANK + (s < 0 ? 0 : 3), b = POLE + (s < 0 ? 0 : 3), c = (s < 0 ? FL : FR) * 4, f = o + 2;
      this.fkJ(o); this.fkJ(o + 1); this.fkJ(f);
      for (let k = 0; k < 3; k++) V[a + k] = this.WP[f * 3 + k];
      for (let k = 0; k < 4; k++) this.T[c + k] = WQ[f * 4 + k];
      const x = WQ[o * 4], y = WQ[o * 4 + 1], z = WQ[o * 4 + 2], w = WQ[o * 4 + 3];
      V[b] = 2 * (x * z + w * y); V[b + 1] = 2 * (y * z - w * x); V[b + 2] = 1 - 2 * (x * x + y * y);
    }
  }

  // ───────────── states ─────────────
  /** landing compression and the body's lag behind changes of speed, added after the blend so that a transition cannot swallow them */
  private settle(): void {
    const w = this.settled, c = this.comp * w * mix(1, 0.3, this.crawl), a = this.surge * w, h = this.hipO;
    const g = this.wind * w;
    if (abs(c) + abs(a) + g < 1e-4) return;
    h[1] -= c + abs(a) * 0.12; h[2] += a * 0.12 - c * 0.28;
    this.bend(J.hips, c * 1.1 + a * 0.45); this.bend(J.spine, c + a * 0.3); this.bend(J.chest, c * 0.9 + a * 0.3);
    this.bend(J.neck, -c * 0.9 - a * 0.35); this.bend(J.head, -c * 1.3 - a * 0.5);
    for (const s of SIDES) { const o = s < 0 ? J.armL : J.armR; this.bend(o, -c * 0.6 - a * 0.5 + g * 1.05, s * (c * 1.3 + abs(a) * 0.3)); this.bend(o + 1, -c * 1.4); }
  }
  /** pelvis, trunk, arms and head of a stride */
  private body(back: boolean, hipZ: number): void {
    const g = this.gait.g, ph = this.phase, d = this.gait.duty, T2 = 2 * PI, c2 = cos(T2 * (ph - d / 2)), sc = cos(this.strafe), sn = sin(this.strafe);
    const hx = g[G.SWAY] * c2 + this.bank * 0.12, list = g[G.LIST] * c2;
    this.hips(hx * sc + hipZ * sn, g[G.Y] - g[G.BOB] * cos(2 * T2 * (ph - d / 2)), hipZ * sc - hx * sn,
      back ? g[G.LEAN] * 0.3 : g[G.LEAN], this.strafe - g[G.YAW] * cos(T2 * (ph - 0.03)), list - this.bank);
    this.torso(g[G.TOR] + 0.02 * cos(2 * T2 * (ph - d / 2 - 0.05)), g[G.CHY] * cos(T2 * (ph - 0.06)) - this.strafe * 0.85, -list * 0.8 - this.bank * 0.15);
    const run = smooth(2.2, 4.5, this.speed);
    for (const s of SIDES) {
      // the arm goes with the opposite leg; the elbow opens on the way down and closes in front, the hand trails the forearm
      const x = T2 * (ph + 0.07) + (s > 0 ? PI : 0), c = cos(x), f = max(0, c), lag = cos(x - 0.55);
      this.armFk(s, g[G.AC] + g[G.AA] * (c + 0.1 * cos(2 * x) * run), g[G.AB] + 0.05 * max(0, -c) * run, g[G.TW] + f * 0.2 * run,
        g[G.FC] + g[G.FA] * lag + 0.16 * run * cos(2 * (x - 0.35)), 0.03 * run * -c, 0.16 * c * mix(0.6, 1, run), 0.16 * sin(x - 0.3) * mix(0.6, 1, run));
      this.grip(s, mix(0.32, 0.72, run), mix(0.38, 0.8, run), mix(0.42, 0.95, run), mix(0.48, 1.0, run), 0.22, 0.36);
    }
  }
  private poseGait(dt: number, set: GaitSet): void {
    const back = this.reversed;
    this.stride(set, this.speed); this.body(back, set.hipZ);
    this.gaze(0.03, clamp(this.turn * 0.09, -0.4, 0.4), -this.bank * 0.35);
    this.walkFeet(dt, set, back);
  }
  private spots(rx: number, rz: number, rp: number, rw: number, lx: number, lz: number, lp: number, lw: number, thr = 0.06): void {
    this.feet[0].aim(rx, rz, rp, rw, thr); this.feet[1].aim(lx, lz, lp, lw, thr);
  }
  private life(dt: number): void {
    // now and then the weight goes over to the other leg, the freed foot then finds a new spot
    this.shiftIn -= dt;
    if (this.shiftIn < 0 && this.fam === Fam.Idle && this.aim === 0) { this.support = -this.support as 1 | -1; this.shiftIn = 6 + 7 * this.rnd(); }
    this.weight = damp(this.weight, this.support, 2.6, dt);
    this.glanceIn -= dt;
    if (this.glanceIn < 0) {
      const away = this.rnd() > 0.45; this.lookYawTo = away ? (this.rnd() - 0.5) * 1.25 : 0; this.lookPitchTo = away ? (this.rnd() - 0.55) * 0.3 : 0; this.glanceIn = 1.4 + 3 * this.rnd();
    }
    this.lookYaw = damp(this.lookYaw, this.lookYawTo, 3.6, dt); this.lookPitch = damp(this.lookPitch, this.lookPitchTo, 3.6, dt);
  }
  /** contrapposto: the pelvis rides over the loaded leg and tips toward the free one, the ribcage answers the other way */
  private idleBody(): void {
    const t = this.time, w = this.weight, br = sin(t * 1.55), sway = sin(t * 0.42), sh = 0.55 + 0.45 * sway, lift = 1 - w * w;
    this.hips(w * (0.042 + 0.008 * sh), 0.002 - 0.002 * br - 0.014 * lift, 0.006, 0.02, -0.1 * w, w * (0.075 + 0.02 * sh));
    this.e(J.spine, br * 0.007, 0.05 * w, -w * (0.075 + 0.02 * sh)); this.e(J.chest, -0.05 - br * 0.017, 0.05 * w, -w * (0.045 + 0.015 * sh));
    this.look(0.03 + this.lookPitch - 0.02 * sin(t * 0.31), this.lookYaw, 0.05 * w - this.lookYaw * 0.12);
    for (const s of SIDES) {
      const k = (1 + s * w) / 2; // 1 on the loaded side
      this.armFk(s, mix(0.1, -0.02, k) + s * 0.015 * sway, mix(0.15, 0.23, k) + 0.008 * br, mix(0.42, 0.3, k), mix(0.42, 0.34, k), 0.014 * br + mix(0.02, -0.02, k));
      this.grip(s, mix(0.3, 0.22, k), mix(0.42, 0.28, k), mix(0.55, 0.42, k) + 0.04 * sway, mix(0.62, 0.5, k), mix(0.15, 0.2, k), 0.3);
    }
  }
  /** the body stays over the feet while they are away from their spots */
  private follow(dt: number, k = 0.75): void {
    if (this.fresh) { this.leanX = this.leanZ = 0; return; }
    const first = this.contact !== Feet.Stand, [r, l] = this.feet;
    this.enterStand();
    const x = clamp((r.x - r.tx + l.x - l.tx) * 0.5 * k, -0.12, 0.12), z = clamp((r.z - r.tz + l.z - l.tz) * 0.5 * k, -0.14, 0.14);
    this.leanX = first ? x : damp(this.leanX, x, 9, dt); this.leanZ = first ? z : damp(this.leanZ, z, 9, dt);
    this.hipT[0] += this.leanX; this.hipT[2] += this.leanZ;
  }
  private idleSpots(): void {
    const w = this.support, moved = this.weight * w > 0.35;
    for (const f of this.feet) if (f.s === w) f.aim(f.s * 0.078, -0.03, 0, f.s * 0.2, 0.2); else f.aim(f.s * 0.125, 0.085, 0, f.s * 0.34, moved ? 0.055 : 0.3);
  }
  private poseIdle(dt: number): void {
    this.idleBody(); this.idleSpots(); this.follow(dt);
    this.stand(dt, this.comp > 0.1);
  }
  /** On hands and knees. The way down: fold, hands to the floor, one knee back, the other; the same way up again, last knee first.
   *  Contacts stay where they are in the world; opposite hand and knee move together, on the spot each one steps back when the body has turned or drifted away. */
  private poseCrawl(dt: number, p: NinaPose): void {
    const c = this.crawl, t = this.time, V = this.VT, WP = this.WP, torch = p.torch, fold = smooth(0, 0.42, c), low = smooth(0.34, 0.95, c);
    const part = (l: Limb): number => (l.hand ? smooth(0.1, 0.46, c) : l.s > 0 ? smooth(0.34, 0.76, c) : smooth(0.54, 0.98, c));
    if (dt > 0) { this.vx = damp(this.vx, this.dx / dt, 14, dt); this.vz = damp(this.vz, this.dz / dt, 14, dt); this.vw = damp(this.vw, this.dw / dt, 12, dt); }
    const v = hypot(this.vx, this.vz), s = v + abs(this.vw) * 0.36, L = mix(0.6, 0.88, smooth(0.4, 1.7, s)), duty = 0.56, go = s > 0.16, lead = go ? (duty * L) / s / 2 : 0;
    if (go && this.still) this.phase = duty + 0.005; // the right knee sets off at once
    this.still = !go; this.gone = go ? this.gone + s * dt : 0;
    if (go) this.phase = (this.phase + (s * dt) / L) % 1;
    let busy = -1;
    this.limbs.forEach((l, i) => { if (l.k >= 0) busy = i; });
    this.limbs.forEach((l, i) => {
      const q = part(l), w = this.vw, tx = l.rx + (l.rz * w + this.vx) * lead, tz = l.rz + (this.vz - l.rx * w) * lead;
      if (q < 1 || this.fresh) { l.x = tx; l.z = tz; l.w = 0; l.k = -1; l.lift = 0; l.y = this.floor(l.x, l.z, 0); return; }
      const co = cos(this.dw), si = sin(this.dw), x = l.x * co - l.z * si - this.dx; l.z = l.x * si + l.z * co - this.dz; l.x = x; l.w -= this.dw;
      const u = (this.phase + l.off) % 1;
      if (l.k < 0) {
        l.lift = 0; l.y = damp(l.y, this.floor(l.x, l.z, 0), 30, dt);
        const far = hypot(l.x - tx, l.z - tz), alone = busy < 0 || busy === (i ^ 3);
        if (go ? u > duty && u < duty + 0.3 || alone && far > (this.gone < 0.6 ? 0.34 : 0.62) * L : alone && far + abs(l.w) * 0.2 > 0.075) { l.k = 0; busy = i; l.fx = l.x; l.fz = l.z; l.fy = l.y; }
      } else {
        const fx = l.fx * co - l.fz * si - this.dx; l.fz = l.fx * si + l.fz * co - this.dz; l.fx = fx;
        l.dur = go ? clamp(((1 - duty) * L) / s, 0.13, 0.24) : 0.26; l.k += dt / l.dur;
        const k = min(1, l.k), e = smooth(0, 1, k), y = this.floor(tx, tz, 0);
        l.x = mix(l.fx, tx, e); l.z = mix(l.fz, tz, e); l.w *= 1 - e; l.y = mix(l.fy, y, e); l.lift = sin(PI * k) * (l.hand ? 0.085 : 0.03) + abs(y - l.fy) * 0.4 * sin(PI * k);
        if (l.k >= 1) { l.k = -1; l.lift = 0; if (!l.hand && go) { this.v.set(l.x, l.y - this.rootY, l.z); Vector3.TransformCoordinatesToRef(this.v, this.root.getWorldMatrix(), this.v2); this.step(this.v2); } }
      }
    });
    const m = smooth(0.15, 1, s) * low, a = 2 * PI * (this.phase - duty / 2), swing = cos(a), br = sin(t * 1.6), rest = (1 - m) * low;
    // on steps the trunk lies along the flight
    let knees = 0, hands = 0; for (const l of this.limbs) if (l.hand) hands += l.y / 2; else knees += l.y / 2;
    const split = abs(this.limbs[0].y - this.limbs[1].y), to = clamp((hands - knees) * 1.5, -0.45, 0.6);
    this.kneeY = this.fresh || this.capture ? knees : damp(this.kneeY, knees, 12, dt); this.tilt = this.fresh || this.capture ? to : damp(this.tilt, to, 8, dt);
    const tilt = this.tilt * low, floor = this.kneeY - this.rootY;
    // the pelvis goes over the kneeling leg and turns after the knee that moves; the ribcage answers
    this.hips(0.028 * swing * m + 0.012 * sin(t * 0.5) * rest, mix(-0.4 * fold, -0.462, low) + floor, mix(-0.17 * fold, -0.26, low), mix(0.95 * fold, 1.5, low) - tilt, 0.1 * sin(a) * m, 0.07 * swing * m);
    this.torso(mix(0.62 * fold, 0.03 + 0.015 * br, low), 0, 0); this.bend(J.spine, 0, 0.09 * swing * m); this.bend(J.chest, 0, -0.17 * swing * m);
    this.fkJ(J.hips); this.fkJ(J.thighL); this.fkJ(J.thighR);
    let fall = 0, n = 0;
    for (const l of this.limbs) {
      if (l.hand || l.k >= 0 || part(l) < 1) continue;
      const o = (l.s < 0 ? J.thighL : J.thighR) * 3, d = l.y - this.rootY + KNEE_Y + sqrt(max(0.06, TH * TH - (l.x - WP[o]) ** 2 - (l.z - WP[o + 2]) ** 2)) - WP[o + 1];
      fall = n++ ? min(fall, d) : d;
    }
    this.kneeFall = this.fresh ? fall : damp(this.kneeFall, clamp(fall, -0.12, 0.05), mix(24, 9, smooth(0.02, 0.2, split)), dt); this.hipT[1] += this.kneeFall * low;
    this.gaze(mix(0.35 * fold, -0.06 + this.lookPitch * 0.5 + 0.05 * swing * m, low), this.lookYaw * 0.8 * rest + clamp(this.vw * 0.12, -0.35, 0.35), 0, mix(0.6, 0.9, low));
    for (const i of PAIR) this.fkJ(i ? J.neck : J.chest);
    for (const l of this.limbs) {
      const sd = l.s, q = part(l), y = l.y - this.rootY;
      if (l.hand) {
        const fist = torch && sd < 0;
        this.armFk(sd, 0.9 * fold, 0.24, 0.25, 0.45, -0.05 * low, 0.1 * low); const o = sd < 0 ? J.claL : J.claR, h = (o + 3) * 3;
        for (let j = o; j < o + 4; j++) this.fkJ(j);
        for (let k = 0; k < 4; k++) this.hq[4 + k] = this.WQ[(o + 3) * 4 + k];
        const hx = WP[h], hy = WP[h + 1], hz = WP[h + 2], arc = 0.05 * sin(PI * q);
        const ax = mix(hx, l.x, q), ay = mix(hy, y + (fist ? 0.115 : WRIST_Y) + l.lift, q) + arc, az = mix(hz, l.z, q), sh = (o + 1) * 3, down = max(0.08, WP[sh + 1] - ay), ahead = az - WP[sh + 2], al = hypot(down, ahead);
        this.arm(sd, ax, ay, az, sd * 0.5, (-0.9 * ahead) / al, (-0.9 * down) / al);
        const up = l.lift * 5;
        if (fist) this.hand(0, sd, 0.1, -1, 0.42, 1, 0.1, 0); else this.hand(0, sd, -sd * 0.08, -up, 1, 0, -1, -up);
        qSlerp(this.hq, 0, this.hq, 4, this.hq, 0, q); this.setHand(sd);
        if (!fist) this.grip(sd, mix(0.3, -0.05, q) + up * 0.4, 0.06 + up * 0.5, mix(0.35, -0.05, q) + up * 0.5, 0.08 + up * 0.5, 0.05, 0);
        continue;
      }
      // shin flat behind the knee, instep on the ground; a foot that still stands stays where it is
      const f = this.feet[sd > 0 ? 0 : 1], A = ANK + (sd < 0 ? 0 : 3), B = POLE + (sd < 0 ? 0 : 3), sy = sin(l.w), cy = cos(l.w), arc = sin(PI * q), o = (sd < 0 ? J.thighL : J.thighR) * 3;
      if (q === 1 || this.fresh) { f.x = sd * 0.1; f.z = sd > 0 ? -0.02 : 0.08; f.w = sd * 0.12; f.p = 0; f.gw = this.floor(f.x, f.z, f.w); } else this.carry(f);
      const ax = l.x - sy * 0.41, az = l.z - cy * 0.41, ay = y + 0.088 + l.lift, p0 = f.p + 0.55 * fold * (1 - q);
      V[A] = mix(f.x, ax, q); V[A + 1] = mix(f.gw - this.rootY + 0.1 + rollY(p0), ay, q) + 0.07 * arc; V[A + 2] = mix(f.z + rollZ(p0), az, q);
      const kx = l.x - (WP[o] + ax) / 2, ky = y + KNEE_Y + l.lift - (WP[o + 1] + ay) / 2, kz = l.z - (WP[o + 2] + az) / 2, kl = hypot(kx, ky, kz) || 1;
      V[B] = mix(sd * 0.25, kx / kl, q); V[B + 1] = mix(0.05, ky / kl, q); V[B + 2] = mix(1, kz / kl, q);
      qEuler(this.T, (sd < 0 ? FL : FR) * 4, mix(p0, 2.72 - l.lift * 3, q), mix(f.w, l.w - sd * 0.08, q), 0); this.e(sd < 0 ? J.toeL : J.toeR, mix(-p0, 0.12, q) - 0.8 * arc, 0, 0);
    }
    this.contact = Feet.Free;
  }
  private kneeFall = 0; private kneeY = 0; private tilt = 0; private still = true; private gone = 0;
  /** drawn pistol down low: right knee on the ground, left foot in front, trunk upright */
  private poseKneel(): void {
    const br = sin(this.time * 1.6), V = this.VT, r = this.root.position.y, g0 = this.floor(0.1, -0.05, 0) - r, g1 = this.floor(-0.13, 0.36, 0) - r;
    this.hips(0.01, -0.462 + g0 + 0.003 * br, -0.03, 0.06, -0.12, 0); this.torso(0.06 + 0.012 * br, 0.1, 0); this.look(0.02, 0, 0);
    for (const s of SIDES) { this.armFk(s, 0.35, 0.24, 0.3, 0.9); this.grip(s, 0.3, 0.4, 0.45, 0.5); }
    V[ANK] = -0.135; V[ANK + 1] = 0.1 + g1; V[ANK + 2] = 0.36; V[ANK + 3] = 0.11; V[ANK + 4] = 0.115 + g0; V[ANK + 5] = -0.47;
    V[POLE] = -0.15; V[POLE + 1] = 0.6; V[POLE + 2] = 0.8; V[POLE + 3] = 0.05; V[POLE + 4] = -0.75; V[POLE + 5] = 0.65;
    qEuler(this.T, FL * 4, 0, -0.18, 0); qEuler(this.T, FR * 4, 1.85, 0.05, 0); this.e(J.toeL, 0, 0, 0); this.e(J.toeR, -0.75, 0, 0);
    this.contact = Feet.Free;
  }
  /** whole-body keys: pelvis, trunk, both legs and arms; s = side of the carrying hand */
  private poseKeys(set: KeySet, t: number, s: number): Float64Array {
    const k = this.keys; keyed(set, t, k);
    this.hips(k[0] * s, k[1], k[2], k[3], k[4] * s, k[5] * s); this.torso(k[6], k[7] * s, k[8] * s);
    for (const sd of SIDES) {
      const outer = sd !== s, i = outer ? 10 : 14, m = outer ? 21 : 18, o = sd < 0 ? J.thighL : J.thighR;
      this.e(o, -k[i], 0, sd * k[i + 1]); this.e(o + 1, max(0.03, k[i + 2]), 0, 0); this.e(o + 2, k[i + 3], 0, 0); this.e(o + 3, -0.1, 0, 0);
      this.armFk(sd, k[m], k[m + 1], 0.18, k[m + 2], 0.02, 0.05); this.grip(sd, 0.22, 0.3, 0.32, 0.4, 0.08, 0.12);
    }
    return k;
  }
  private poseVault(m: VaultMove): void {
    const s = m.side, k = this.poseKeys(KEYS[m.kind], m.t, s), t = m.t, WP = this.WP, b = this.buf;
    this.gaze(k[9], 0, k[5] * s * -0.35, 0.85); this.fk();
    this.root.computeWorldMatrix(true).invertToRef(this.inv); Vector3.TransformCoordinatesToRef(m.edge, this.inv, this.v);
    const { x, y, z } = this.v, two = m.kind !== 'side', inn = m.kind === 'mantle' ? 0.09 : min(m.depth * 0.5, m.kind === 'side' ? 0.26 : 0.4);
    if (m.kind !== 'step') for (const sd of SIDES) {
      if (!two && sd !== s) continue;
      // on the stone from the moment it can be reached until the body has gone past
      const o = (sd < 0 ? J.armL : J.armR) * 4, zz = z + inn, w = m.kind === 'mantle' ? smooth(0, 0.16, t) * (1 - smooth(sd === s ? 0.62 : 0.54, sd === s ? 0.8 : 0.7, t)) : smooth(0.78, 0.5, zz) * smooth(-0.62, -0.36, zz);
      if (w <= 0) continue;
      for (let j = 0; j < 12; j++) this.S2[j] = b[o + j];
      this.arm(sd, x + sd * (m.kind === 'side' ? 0.3 : 0.19), y + WRIST_Y, zz, sd * 0.7, 0.1, -0.75);
      this.hand(0, sd, sd * (two ? -0.05 : 0.55), 0, 1, 0, -1, 0); this.setHand(sd); this.grip(sd, 0, 0.1, 0, 0.12, 0, 0);
      if (w < 1) for (let j = 0; j < 3; j++) qSlerp(b, o + j * 4, this.S2, j * 4, b, o + j * 4, w);
    }
    if (two && m.kind !== 'kong') {
      const o = s > 0 ? J.thighL : J.thighR, up = m.kind === 'step' ? smooth(0.02, 0.34, t) : smooth(0.24, 0.5, t), off = smooth(0.86, 1, t), w = up * (1 - off), f = (o + 2) * 3;
      if (w > 0) {
        const fx = mix(WP[f], x - s * 0.1, w), fy = mix(WP[f + 1], y + 0.1, w) + 0.13 * sin(PI * up), fz = mix(WP[f + 2], z + 0.16, w);
        this.ik(o, fx, fy, fz, -s * 0.2, 0.15, 1, 1); qEuler(this.q, 8, 0.25 * (1 - up) + 0.5 * smooth(0.6, 1, t), -s * 0.1, 0); this.setWorld(o + 2, this.q, 8);
      }
    }
    this.freeLegs();
  }
  private poseRoll(t: number): void {
    const k = this.poseKeys(KEYS.roll, t, 1); this.look(k[9], 0, 0);
    this.hipT[1] += this.floor(0, 0, 0) - this.rootY;
    this.freeLegs();
  }

  private key(k: ArrayLike<number>, w: number): void { if (w > 0) for (let i = 0; i < AIR_COLS; i++) this.air[i] += k[i] * w; }
  private flight(set: KeySet, arc: number, w: number): void { if (w > 0) { keyed(set, arc, this.keys, AIR_COLS); this.key(this.keys, w); } }
  private poseAir(p: NinaPose): void {
    // the place on the arc comes from the vertical speed: the pose never waits, whatever the height of the jump
    const t = this.time, a = this.air, run = this.airRun, vy = p.vy, deep = smooth(10.5, 16, -vy), fast = this.airSprint, still = 1 - deep;
    const arc = vy > 0 ? 0.5 * clamp(1 - vy / 7.3) : this.jumped ? 0.5 + 0.5 * clamp(-vy / 8) : 0.7 + 0.3 * clamp(-vy / 8);
    a.fill(0);
    this.flight(AIR.stand, arc, still * (1 - run)); this.flight(AIR.run, arc, still * run * (1 - fast)); this.flight(AIR.sprint, arc, still * run * fast);
    this.key(PLUNGE, deep);
    const L = this.lead, wind = t * 7.5, cyc = (deep * 0.24 + 0.1 * still * smooth(7.5, 10, -vy)) * sin(wind);
    this.hips(0, a[0], 0, a[1], -L * a[3] * 0.5 * (1 - deep), -this.bank * 0.5); this.torso(a[2], L * a[3] * 1.5, 0.05 * deep * sin(wind * 0.5)); this.look(a[4], 0, 0);
    for (const s of SIDES) {
      const ld = s === L, o = s < 0 ? J.thighL : J.thighR, i = ld ? 5 : 8, h = ld ? cyc : -cyc, m = ld ? 12 : 15;
      this.e(o, -(a[i] + h), 0, s * a[11]); this.e(o + 1, max(0.03, a[i + 1] - h * 0.8), 0, 0); this.e(o + 2, a[i + 2], 0, 0); this.e(o + 3, -0.1, 0, 0);
      // windmilling arms on a long drop
      this.armFk(s, a[m] + deep * 0.75 * sin(wind + (ld ? 0 : 2.2)), a[m + 1] + deep * 0.3 * cos(wind + (ld ? 0 : 2.2)), 0.12, a[m + 2] + 0.1 * deep * sin(wind), 0.06, 0.1);
      this.grip(s, 0.18, 0.25, 0.28, 0.36, 0.05, 0.1);
    }
    // the jump has already left the ground, the legs have not: knees give and stretch over the first tenth of a second
    if (this.jumped) this.hipT[1] -= mix(0.24, 0.12, run) * (1 - smooth(0.02, 0.12, this.airTime)) + max(0, this.rootY - this.offY) * (1 - smooth(0.03, mix(0.16, 0.12, run), this.airTime));
    const to = (p as MovePose).reach;
    if (to) this.reach.copyFrom(to);
    if (this.reachW > 0.01) {
      this.fk(); this.root.computeWorldMatrix(true).invertToRef(this.inv); Vector3.TransformCoordinatesToRef(this.reach, this.inv, this.v);
      const { x, y, z } = this.v;
      for (const s of SIDES) {
        const o = (s < 0 ? J.armL : J.armR) * 4;
        for (let j = 0; j < 12; j++) this.S2[j] = this.buf[o + j];
        this.arm(s, x + s * 0.2, y + 0.03, z, s * 0.6, -0.5, -0.4); this.hand(0, s, 0, 0.75, 0.65, 0, -0.65, 0.75); this.setHand(s);
        for (let j = 0; j < 3; j++) qSlerp(this.buf, o + j * 4, this.S2, j * 4, this.buf, o + j * 4, this.reachW);
      }
    }
    this.freeLegs();
    for (const f of this.feet) {
      if (!f.on) continue;
      this.carry(f);
      const L = f.s < 0, A = ANK + (L ? 0 : 3), o = (L ? J.thighL : J.thighR) * 3, pitch = max(f.p, 1.15 * smooth(0, 0.1, this.airTime)), z = f.z + rollZ(pitch), y = 0.1 + f.gw - this.rootY + rollY(pitch);
      if (hypot(f.x - this.WP[o], y - this.WP[o + 1], z - this.WP[o + 2]) > (TH + SHN) * 0.995 || this.airTime > 0.2) { f.on = false; this.capture = true; continue; }
      this.VT[A] = f.x; this.VT[A + 1] = y; this.VT[A + 2] = z; qEuler(this.T, (L ? FL : FR) * 4, pitch, f.w, 0); this.e(L ? J.toeL : J.toeR, -clamp(pitch, 0, 1.05), 0, 0);
    }
  }
  /** the body hangs from the hands: sag and swing come from springs, the legs trail the pelvis */
  private poseHang(dt: number, p: NinaPose, moving: boolean): void {
    const t = this.time, side = moving ? clamp(p.side, -1, 1) : 0, L = 0.72;
    if (moving) this.phase = (((this.phase + (max(p.speed, 1.3) * Math.sign(side) * dt) / L) % 1) + 1) % 1;
    const ph = 2 * PI * this.phase, m = abs(this.travel), c = moving ? cos(ph) : 0, up = smooth(0.12, 0.7, this.inState), fresh = this.fam === Fam.Hang ? 1 - smooth(0.04, 0.24, this.inState) : 0;
    const br = sin(t * 1.6), shift = sin(t * 0.47) * (1 - m), sf = this.swF, ss = this.swS;
    // dead hang on straight arms first, then the shoulders take the load; on the move the pelvis dips between two reaches
    const y = 0.078 * up - this.sag * 0.75 + 0.006 * br * (1 - m) + m * (0.024 * cos(2 * ph) - 0.012);
    this.hips(0.03 * shift + 0.045 * c * m + ss * 0.16, y - 0.02 * abs(ss), -0.005 + 0.03 * up - 0.05 * max(0, sf) + 0.12 * min(0, sf), -0.02 - sf * 0.55, 0.12 * shift + 0.1 * c * m, 0.09 * shift + ss * 0.95 + 0.07 * c * m);
    this.torso(-0.06 + sf * 0.3 + 0.04 * up, -0.1 * shift - 0.16 * c * m, -0.07 * shift - ss * 0.6 - 0.05 * c * m);
    this.gaze(mix(-0.42, -0.26, up) + 0.12 * m + this.lookPitch * 0.4, this.travel * 0.62 + this.lookYaw * 0.7 * (1 - m), 0.05 * shift, 0.8);
    for (const s of SIDES) this.e(s < 0 ? J.claL : J.claR, 0, -s * 0.1, s * (0.5 - 0.14 * up + this.sag * 2 + 0.06 * s * shift + 0.1 * s * c * m));
    this.fk();
    // idle legs: now and then the braced foot looks for a better hold
    this.footIn -= dt;
    if (this.footIn < 0) { this.footIn = 2.6 + 3 * this.rnd(); this.footSlip = this.inState > 1 ? 1 : 0; }
    this.footSlip = max(0, this.footSlip - dt * 1.7); this.footUp = damp(this.footUp, this.inState > 0.16 ? 1 : 0, 7, dt);
    for (const s of SIDES) {
      let x = s * 0.2 - s * 0.012 * (s > 0 ? 1 : 0), lift = s === this.lead ? 0 : 0.085 * fresh;
      if (moving) { // each hand sticks to the stone while the body passes, then reaches on
        const u = (this.phase + (s < 0 ? 0.5 : 0)) % 1, d = 0.62, A2 = (d * L) / 2;
        if (u < d) x += A2 * (1 - (2 * u) / d); else { const k = smooth(d, 0.97, u); x += A2 * (2 * k - 1); lift = 0.075 * sin(PI * k) ** 0.8; }
      }
      this.ledgeHand(s, x, 2.05, 0.3, 0, lift);
      const brace = s > 0, o = s < 0 ? J.thighL : J.thighR, step = moving ? max(0, sin(ph + (s < 0 ? PI : 0))) : 0, slip = brace ? sin(PI * this.footSlip) : 0;
      // the right boot stands on the wall with a bent knee, the left leg hangs long and swings after the body
      const fx = s * 0.1 + ss * (brace ? 0.4 : 0.85) - this.travel * 0.1 + 0.05 * c * m, hy = this.WP[o * 3 + 1];
      const wy = hy - mix(0.8, brace ? 0.6 : 0.79, this.footUp) + 0.12 * step + 0.075 * slip + 0.05 * max(0, sf), wz = mix(-0.06 + sf * 0.5, brace ? 0.05 : -0.015 + 0.012 * sin(t * 1.1) + sf * 0.35, this.footUp) - 0.05 * step - 0.045 * slip;
      this.ik(o, fx, wy, min(0.06, wz), s * (brace ? 0.45 : 0.18) + this.travel * 0.2, 0.1, 1, 1);
      qEuler(this.q, 8, brace ? mix(0.95, 0.5, this.footUp) + 0.2 * slip : 0.85 + 0.12 * sin(t * 1.1 - 0.7) + sf * 0.4, s * 0.14, ss * 0.5); this.setWorld(o + 2, this.q, 8); this.e(o + 3, brace ? -0.4 * this.footUp : -0.05, 0, 0);
    }
  }
  private vineUp = 0;
  private vineSide = 0;
  /** opposite hand and foot travel together; a gripping hand stays on its liana while the body goes past it */
  private poseVine(dt: number, p: NinaPose): void {
    this.vineUp = damp(this.vineUp, clamp(p.vy / 1.8, -1.4, 1.6), 12, dt); this.vineSide = damp(this.vineSide, clamp(p.side, -1, 1), 10, dt);
    const u = this.vineUp, v = this.vineSide, move = min(1, hypot(u, v)), L = 0.92, t = this.time;
    if (dt > 0) this.phase = (((this.phase + ((p.vy + (abs(p.vy) < 0.2 ? abs(p.side) * 1.5 : 0)) * dt) / L) % 1) + 1) % 1;
    const c = cos(2 * PI * this.phase), sn = sin(2 * PI * this.phase), br = sin(t * 1.7);
    // hips close to the wall, swaying towards the arm that carries
    this.hips(0.045 * c * move + 0.03 * v, 0.005 * br - 0.03 + 0.02 * move * abs(sn), 0.02 - 0.015 * br * (1 - move), 0.13, 0.1 * c * move, -0.08 * c * move - 0.08 * v);
    this.torso(-0.06, -0.13 * c * move, 0.1 * c * move);
    this.gaze(-0.42 * smooth(-0.1, 0.5, u) + 0.35 * smooth(-0.2, -0.8, u) - 0.12 + this.lookPitch * 0.3, v * 0.6 + this.lookYaw * 0.5 * (1 - move), 0, 0.8);
    const rest = 1 - move;
    for (const s of SIDES) this.e(s < 0 ? J.claL : J.claR, 0, -s * 0.08, s * (0.26 + 0.14 * s * -c * move));
    this.fk();
    /** where a limb is in its cycle: -1..1 along the climb, lift off the wall */
    const cyc = (off: number): [number, number] => { const q = (this.phase + off) % 1, d = 0.6; if (q < d) return [1 - (2 * q) / d, 0]; const k = smooth(d, 0.98, q); return [2 * k - 1, sin(PI * k)]; };
    for (const s of SIDES) {
      const [a, up] = cyc(s < 0 ? 0.5 : 0), A = (0.6 * L) / 2, w = smooth(0.05, 0.25, abs(u)), sideW = min(1, abs(v)) * (1 - w), idle = s > 0 ? 0.12 : -0.1;
      const x = s * 0.17 + sideW * v * a * 0.2 + 0.02 * s, y = 1.63 + mix(idle, a * A, w) + 0.02 * rest * br, z = 0.36 - 0.14 * up * move;
      this.arm(s, x, y, z, s * 0.85, -0.75, -0.35);
      this.hand(0, s, -s * 0.25, 1, 0.18, s * -0.1, -0.15, 1); this.setHand(s);
      const g = 1 - 0.75 * up * move; this.grip(s, 1.25 * g, 1.1 * g, 1.3 * g, 1.15 * g, 0.5 * g, 0.6 * g);
      const [b, fu] = cyc(s < 0 ? 0 : 0.5), o = s < 0 ? J.thighL : J.thighR, fi = s > 0 ? -0.09 : 0.13;
      this.ik(o, s * (0.13 + 0.05 * fu * move) + sideW * v * b * 0.17, 0.36 + mix(fi, b * A * 0.92, w), 0.27 - 0.13 * fu * move, s * (0.62 + 0.25 * fu * move), 0.1, 1, 1);
      qEuler(this.q, 8, 0.12 + 0.35 * fu * move, s * 0.42, 0); this.setWorld(o + 2, this.q, 8); this.e(o + 3, -0.3, 0, 0);
    }
  }
  /** press 0 = fingers hooked over the edge, 1 = palm flat on top */
  private ledgeHand(s: number, x: number, y: number, z: number, press: number, lift = 0): void {
    this.arm(s, x, mix(y - 0.076, y + 0.052, press) + lift, mix(z - 0.028, z + 0.035, press) - lift * 0.4, s * (mix(0.75, 0.55, press) + 0.9 * sin(PI * press)), mix(-0.6, 0.15, press), mix(-0.5, -0.9, press));
    this.hand(0, s, 0, 1, 0.12, 0, -0.12, 1); this.hand(4, s, -s * 0.35, -0.1, 1, 0, -1, -0.1);
    qSlerp(this.hq, 0, this.hq, 0, this.hq, 4, press); this.setHand(s);
    this.grip(s, mix(1.35, 0.05, press), mix(0.15, 0.1, press), mix(1.35, 0.05, press), mix(0.15, 0.1, press), 0.1, 0.1);
  }
  /** dip, pull with a kick off the wall, one elbow over after the other, right knee up, step through, rise with a late trunk */
  private poseClimb(p: NinaPose): void {
    const t = clamp(p.t), { lx, ly, lz } = this, dip = sin(PI * clamp(t / 0.18)) ** 2, pull = smooth(0.06, 0.4, t), over = smooth(0.46, 0.7, t), stand = smooth(0.7, 0.98, t), late = smooth(0.8, 1, t);
    const pr = (s: number): number => (s > 0 ? smooth(0.21, 0.46, t) : smooth(0.29, 0.56, t)), press = (pr(1) + pr(-1)) / 2, crouch = over * (1 - stand), hook = smooth(0.38, 0.56, t) * (1 - smooth(0.66, 0.86, t)), kick = sin(PI * clamp((t - 0.1) / 0.32));
    // the pelvis swings out to the left to let the right knee through, then travels over the standing foot
    this.hips(-0.055 * hook + 0.035 * crouch, mix(0.076, -0.02, pull) - 0.022 * dip - 0.33 * crouch - 0.09 * press * (1 - over), mix(0.025, 0, pull) - 0.03 * dip - 0.1 * kick * (1 - over) + 0.05 * crouch,
      mix(-0.04 + 0.14 * dip, 0.62, press) * (1 - stand), 0.3 * hook - 0.12 * kick * (1 - hook), -0.2 * hook + 0.07 * kick * (1 - hook));
    this.torso(mix(-0.1 * kick, 0.52, press) * (1 - late), -0.26 * hook + 0.2 * (pr(1) - pr(-1)), 0.15 * hook - 0.14 * (pr(1) - pr(-1)));
    this.gaze(mix(-0.35, 0.22, press) * (1 - late) + 0.03 * late, 0.08 * hook, 0.04 * hook, 0.75);
    for (const s of SIDES) this.e(s < 0 ? J.claL : J.claR, 0, 0, s * (0.46 * (1 - pr(s)) + 0.16 * dip + 0.2 * pr(s) * (1 - over)));
    this.fk();
    for (const s of SIDES) {
      const release = s > 0 ? smooth(0.6, 0.78, t) : smooth(0.68, 0.88, t);
      this.armFkInto(s, stand, crouch);
      if (release < 1) {
        const o = (s < 0 ? J.armL : J.armR) * 4;
        for (let k = 0; k < 12; k++) this.S2[k] = this.buf[o + k];
        this.ledgeHand(s, lx + s * 0.2, ly, lz, pr(s));
        if (release > 0) { for (let k = 0; k < 3; k++) qSlerp(this.buf, o + k * 4, this.buf, o + k * 4, this.S2, k * 4, release); }
      }
      // the boots run two short steps up the wall; the right one is hooked on to the edge, the left one trails long and steps through
      const R = s > 0, o = R ? J.thighR : J.thighL, st = R ? smooth(0.38, 0.58, t) : smooth(0.56, 0.82, t), run = sin(PI * clamp((t - (R ? 0.06 : 0.17)) / 0.26)), trail = R ? 0 : smooth(0.36, 0.5, t) * (1 - st);
      const wallY = (R ? 0.3 : 0.14) + 0.2 * run - 0.05 * dip + 0.04 * trail, arc = sin(PI * st), topY = max(0, ly) + 0.1 + (R ? 0.15 : 0.13) * arc;
      const fx = s * (0.1 + (R ? 0.13 : 0.05) * arc), fy = mix(wallY, topY, st), fz = mix(min(0.05, lz - 0.25) - 0.05 * run - 0.2 * trail, max(lz + 0.07, R ? 0.075 : -0.07) - 0.045 * stand * (R ? 1 : 0), st) - (R ? 0.05 : 0.08) * arc;
      this.ik(o, fx, fy, fz, s * (0.35 + (R ? 0.75 : 0.2) * arc), 0.15, 1, 1);
      qEuler(this.q, 8, mix(0.55 + 0.35 * run + 0.6 * trail, 0, smooth(0.45, 1, st)), s * (0.12 + 0.25 * arc), 0); this.setWorld(o + 2, this.q, 8); this.e(o + 3, -0.45 * (1 - st), 0, 0);
    }
  }
  private readonly S2 = new Float64Array(12);
  private armFkInto(s: number, stand: number, crouch: number): void {
    const o = s < 0 ? J.claL : J.claR, b = this.buf;
    const c0 = b[o * 4], c1 = b[o * 4 + 1], c2 = b[o * 4 + 2], c3 = b[o * 4 + 3];
    this.armFk(s, 0.35 * crouch + 0.05, 0.22 + 0.15 * crouch, 0.25, 0.35 + 0.4 * crouch);
    b[o * 4] = c0; b[o * 4 + 1] = c1; b[o * 4 + 2] = c2; b[o * 4 + 3] = c3;
    this.grip(s, 0.24, 0.3, 0.4, 0.5 * max(stand, 0.5));
  }
  private poseInteract(dt: number, p: NinaPose): void {
    const t = clamp(p.t), reach = smooth(0, 0.3, t) * (1 - smooth(0.8, 1, t)), pull = smooth(0.36, 0.74, t);
    this.idleBody();
    this.hips(0, -0.02 - 0.09 * reach * pull, 0.05 * reach, 0.1 * reach, -0.18 * reach, 0);
    this.torso(reach * mix(0.12, 0.3, pull), -reach * mix(0.3, 0.1, pull), 0); this.look(reach * mix(0.12, 0.2, pull), reach * 0.18, 0);
    this.armFk(1, 0.05, 0.2, 0.28, 0.3); this.fk();
    const k = J.armR * 4, b = this.buf;
    for (let i = 0; i < 12; i++) this.S2[i] = b[k + i];
    this.arm(1, 0.1, mix(1.13, 0.86, pull), mix(0.44, 0.36, pull), 0.7, -0.75, -0.2);
    this.hand(0, 1, -0.15, mix(0.35, -0.35, pull), 1, -0.6, -1, -0.2); this.setHand(1);
    for (let i = 0; i < 3; i++) qSlerp(b, k + i * 4, this.S2, i * 4, b, k + i * 4, reach);
    const g = smooth(0.24, 0.36, t) * (1 - smooth(0.76, 0.88, t)); this.grip(1, mix(0.24, 1.2, g), mix(0.3, 1.2, g), mix(0.4, 1.35, g), mix(0.5, 1.3, g), 0.3, 0.5);
    this.armFk(-1, 0.1 - 0.3 * reach, 0.24 + 0.12 * reach, 0.3, 0.4 + 0.3 * reach);
    if (t < 0.82) this.spots(0.105, -0.14, 0.25, 0.16, -0.112, 0.2, 0, -0.16); else this.idleSpots();
    this.stand(dt);
  }
  private poseBrace(dt: number, p: NinaPose, moving: boolean): void {
    const dir = p.side < -0.05 ? -1 : 1, m = moving ? 1 : 0, back = dir < 0 ? m : 0, strain = 0.006 * sin(this.time * 7) * m, set = back ? PULLING : PUSHING;
    if (moving) {
      this.stride(set, this.speed); const c = cos(2 * PI * this.phase), g = this.gait.g;
      this.hips(g[G.SWAY] * cos(2 * PI * (this.phase - 0.33)), g[G.Y] - g[G.BOB] * cos(4 * PI * (this.phase - 0.33)), set.hipZ, mix(0.32, -0.12, back), -0.07 * c, 0); this.torso(mix(0.3, 0.12, back) + strain, 0.09 * c, 0);
    } else { this.hips(0, -0.1, -0.15, 0.26, 0, 0); this.torso(0.24, 0, 0); this.spots(0.11, -0.4, 0.35, 0.12, -0.11, -0.04, 0, -0.1, 0.08); }
    this.look(mix(-0.4, 0.05, back), 0, 0);
    this.e(J.claL, 0, back * -0.2, -0.05); this.e(J.claR, 0, back * 0.2, 0.05);
    this.fkJ(J.hips); this.fkJ(J.spine); this.fkJ(J.chest);
    for (const s of SIDES) {
      this.fkJ(s < 0 ? J.claL : J.claR); this.fkJ(s < 0 ? J.armL : J.armR);
      this.arm(s, s * 0.2, 1.045 + strain, 0.418, s * 0.9, -0.55, -0.35);
      this.hand(0, s, -s * 0.12, 1, 0.1, 0, -0.1, 1); this.setHand(s); this.grip(s, 0.08 + 0.2 * back, 0.1 + 0.4 * back, 0.08 + 0.2 * back, 0.12 + 0.4 * back, -0.1, 0);
    }
    if (moving) this.walkFeet(dt, set, back > 0); else this.stand(dt);
  }
  private poseSwim(dt: number): void {
    const v = this.speed, go = smooth(0.15, 1.1, v), t = this.time;
    this.phase = (this.phase + dt * mix(0.55, 0.42 + v * 0.16, go)) % 1;
    // moving: front crawl with the face forward, arms half a cycle apart, shoulders rolling into the reach, a six-beat flutter kick;
    // on the spot: treading water, sculling hands and an egg-beater kick
    const u = this.phase, w = 2 * PI * u, roll = cos(w), bob = sin(w);
    this.hips(0, mix(-0.15 + 0.025 * bob, 0.235 + 0.012 * sin(2 * w), go), mix(0, -0.36, go), mix(0.12, 1.36, go), 0, 0.04 * bob * (1 - go) + 0.05 * roll * go);
    this.torso(mix(0.05, -0.2, go), -0.62 * roll * go, 0); this.gaze(mix(0, 0.3, go), 0.12 * sin(t * 0.5) * (1 - go) - 0.1 * roll * go, 0.1 * roll * go, 0.92);
    for (const s of SIDES) {
      const eg = 2 * w + (s < 0 ? PI : 0), kick = 3 * w + (s < 0 ? PI : 0), o = s < 0 ? J.thighL : J.thighR;
      this.e(o, -mix(0.62 + 0.28 * sin(eg), 0.05 + 0.2 * sin(kick), go), s * mix(0.2, -0.05, go), s * mix(0.32, 0.035, go));
      this.e(o + 1, mix(0.95 + 0.4 * cos(eg), 0.2 + 0.24 * sin(kick + 1.15), go), 0, 0); this.e(o + 2, mix(0.35, 0.8 + 0.12 * sin(kick - 0.7), go), s * -0.12 * go, 0); this.e(o + 3, 0.1, 0, 0);
      // the shoulder blade follows the reaching arm
      this.e(s < 0 ? J.claL : J.claR, 0, 0, s * mix(0.05, 0.22 + 0.2 * s * roll, go));
    }
    this.fk();
    const WP = this.WP;
    for (const s of SIDES) {
      const b = (s < 0 ? J.armL : J.armR) * 3, c = w + (s < 0 ? PI : 0), sc = 2 * w;
      // hand on a flattened loop round the shoulder: reach, long pull under the body, bent elbow carries it back over the water
      const f = cos(c), d = sin(c), pull = max(0, d), over = max(0, -d);
      const gx = WP[b] + s * (0.02 - 0.12 * pull + 0.13 * over), gy = WP[b + 1] - 0.05 - 0.4 * pull + 0.14 * over, gz = WP[b + 2] + 0.06 + 0.46 * f;
      const tx = s * (0.4 + 0.12 * cos(sc)), ty = 1.1 + 0.03 * sin(sc * 2), tz = 0.26 + 0.09 * sin(sc);
      this.arm(s, mix(tx, gx, go), mix(ty, gy, go), mix(tz, gz, go), s * mix(0.8, 0.75, go), mix(-0.7, 0.45 + 0.75 * over, go), -0.25);
      // fingers lead the reach, the palm presses back in the pull and hangs loose in the recovery
      this.hand(0, s, mix(s * 0.6, 0, go), mix(-0.12, -0.18 - 0.95 * pull - 0.3 * over, go), mix(1, 0.35 + 0.65 * abs(f), go), 0, mix(-1, -0.75, go), mix(0, -0.9 * pull - 0.3 * over, go)); this.setHand(s); this.grip(s, 0.08 + 0.15 * over, 0.1, 0.1 + 0.15 * over, 0.12, 0, 0);
    }
  }
  private poseHurt(dt: number, p: NinaPose): void {
    const t = clamp(p.t), k = t < 0.18 ? smooth(0, 0.18, t) : 1 - smooth(0.18, 1, t);
    this.idleBody();
    this.hips(-0.02 * k, -0.02 - 0.12 * k, -0.07 * k, -0.18 * k, 0.25 * k, 0.05 * k);
    this.torso(0.5 * k, 0.35 * k, -0.18 * k); this.look(0.3 * k, -0.25 * k, 0.2 * k);
    this.armFk(1, 0.1 + 0.6 * k, 0.24 + 0.2 * k, 0.28 + 0.9 * k, 0.3 + 1.35 * k, 0.1 * k); this.armFk(-1, 0.05 - 0.2 * k, 0.24 + 0.75 * k, 0.3, 0.36 + 0.5 * k, 0.1 * k);
    for (const s of SIDES) this.grip(s, mix(0.3, 0.9, k), 0.6, mix(0.4, 1, k), 0.7);
    this.spots(0.11, t < 0.6 ? -0.22 : -0.04, t < 0.6 ? 0.35 : 0, 0.2, -0.112, 0.055, 0, -0.2); this.stand(dt);
  }
  private poseVictory(dt: number): void {
    const t = this.time, up = smooth(0.15, 1.5, this.inState), br = sin(t * 1.6);
    this.idleBody();
    this.hips(0.01, -0.004, 0.02 * up, -0.05 * up, 0, 0.02);
    this.torso(-0.16 * up - 0.01 * br, 0, 0); this.look(-0.34 * up, 0, 0);
    this.e(J.claL, 0, 0, -0.38 * up); this.e(J.claR, 0, 0, 0.38 * up); this.fk();
    for (const s of SIDES) {
      this.arm(s, s * 0.125, mix(1.12, 1.875, up) + 0.006 * br, mix(0.3, 0.13, up) + 0.08 * sin(PI * up), s * 1, -0.1, mix(-0.5, 0.35, up));
      this.hand(0, s, s * 0.1, mix(0.25, 1, up), mix(1, 0.1, up), -s, 0.35, 0.1); this.setHand(s); this.grip(s, 0.35, 0.35, 0.35, 0.35, 0.2, 0.1);
    }
    this.spots(0.115, -0.03, 0, 0.2, -0.12, 0.05, 0, -0.24); this.stand(dt);
  }

  // ───────────── transitions ─────────────
  /** target pose + decaying offset = pose on screen; a planted foot has no offset, so nothing slides */
  private blend(dt: number): void {
    const { T, T1, B, B1, VT, VT1, VB, VB1, rO, rV, vO, vV, d } = this, w = STIFF[this.fam], owned = this.contact !== Feet.Free;
    VT[PEL] = this.hipT[0]; VT[PEL + 1] = this.hipT[1]; VT[PEL + 2] = this.hipT[2];
    if (this.fresh) { rO.fill(0); rV.fill(0); vO.fill(0); vV.fill(0); this.capture = this.pending = false; }
    const start = this.capture && dt > 0, second = !start && this.pending && dt > 0, ex = exp(-w * dt);
    for (let n = 0; n < TURNS.length; n++) {
      const j = TURNS[n], q = j * 4, o = j * 3;
      if (start) {
        qDiff(rO, o, B, T, q); qDiff(d, 0, B, B1, q);
        const l = hypot(d[0], d[1], d[2]) / this.dtPrev, k = min(1, 12 / (l + 1e-9)) / this.dtPrev;
        for (let c = 0; c < 3; c++) { rV[o + c] = d[c] * k; rO[o + c] += rV[o + c] * dt; }
        if (owned && j >= N) for (let c = 0; c < 3; c++) rO[o + c] = rV[o + c] = 0;
      } else {
        if (second && !(owned && j >= N)) { qDiff(d, 0, T, T1, q); for (let c = 0; c < 3; c++) rV[o + c] -= clamp(d[c] / dt, -12, 12); }
        for (let c = 0; c < 3; c++) { const x = rO[o + c], v = rV[o + c], m = v + x * w; rO[o + c] = (x + m * dt) * ex; rV[o + c] = (v - m * w * dt) * ex; }
      }
      for (let c = 0; c < 4; c++) { B1[q + c] = B[q + c]; T1[q + c] = T[q + c]; }
      qAdd(B, q, rO, o, T);
    }
    for (let c = 0; c < VEC; c++) {
      if (start) {
        const lim = c < 3 ? 2.5 : 7;
        vV[c] = clamp((VB[c] - VB1[c]) / this.dtPrev, -lim, lim); vO[c] = VB[c] - VT[c] + vV[c] * dt;
        if (owned && c >= ANK && c < POLE) vO[c] = vV[c] = 0;
      } else {
        if (second && !(owned && c >= ANK && c < POLE)) vV[c] -= clamp((VT[c] - VT1[c]) / dt, -7, 7);
        const x = vO[c], v = vV[c], m = v + x * w; vO[c] = (x + m * dt) * ex; vV[c] = (v - m * w * dt) * ex;
      }
      VB1[c] = VB[c]; VT1[c] = VT[c]; VB[c] = VT[c] + vO[c];
    }
    if (dt > 0) { this.pending = start; this.capture = false; this.dtPrev = dt; }
  }
  /** pelvis low enough for every planted foot, then both legs by IK */
  private legs(dt: number): void {
    const V = this.VB, h = this.hipO, WP = this.WP, R = (TH + SHN) * 0.997;
    this.fkJ(J.hips); this.fkJ(J.thighL); this.fkJ(J.thighR);
    let need = 0;
    if (this.contact !== Feet.Free) for (const f of this.feet) {
      if (!f.on) continue;
      const o = (f.s < 0 ? J.thighL : J.thighR) * 3, a = ANK + (f.s < 0 ? 0 : 3), flat = (V[a] - WP[o]) ** 2 + (V[a + 2] - WP[o + 2]) ** 2;
      need = max(need, WP[o + 1] - V[a + 1] - sqrt(max(0.05, R * R - flat)));
    }
    need = min(need, 0.16 + this.uneven);
    if (this.fresh) { this.drop = need; this.dropV = 0; }
    else { const w = need > this.drop ? 34 : 11, x = this.drop - need, m = this.dropV + x * w, ex = exp(-w * dt); this.drop = need + (x + m * dt) * ex; this.dropV = (this.dropV - m * w * dt) * ex; }
    if (this.drop > 1e-4) { h[1] -= this.drop; this.fkJ(J.hips); this.fkJ(J.thighL); this.fkJ(J.thighR); }
    for (const s of SIDES) {
      const o = s < 0 ? J.thighL : J.thighR, a = ANK + (s < 0 ? 0 : 3), b = POLE + (s < 0 ? 0 : 3);
      let px = V[b], py = V[b + 1], pz = V[b + 2];
      if (this.contact !== Feet.Free) { // the knee points square to the leg: a heel up behind the seat would otherwise flip a knee that aims straight ahead
        const w = this.feet[s < 0 ? 1 : 0].w, sy = sin(w), cy = cos(w), q = 1 - smooth(0.2, 0.6, px * sy + pz * cy); px = mix(px, sy, q); pz = mix(pz, cy, q); // from a kneeling pose it still points at the floor
        const l0 = hypot(px, pz) || 1, down = max(0.05, WP[o * 3 + 1] - V[a + 1]), ahead = ((V[a] - WP[o * 3]) * px + (V[a + 2] - WP[o * 3 + 2]) * pz) / l0, l = hypot(down, ahead);
        py = ahead / l; px *= down / l; pz *= down / l;
      }
      this.ik(o, V[a], V[a + 1], V[a + 2], px, py, pz, 1); this.setWorld(o + 2, this.B, (s < 0 ? FL : FR) * 4);
    }
  }

  // ───────────── frame ─────────────
  private family(s: NinaState, v: number): Fam {
    const go = v > (this.contact === Feet.Gait ? 0.12 : 0.2);
    switch (s) {
      case 'idle': case 'land': return Fam.Idle;
      case 'move': return Fam.Gait;
      case 'wade': return go ? Fam.Wade : Fam.Idle;
      case 'crouch': return Fam.Crawl;
      case 'jump': case 'fall': return Fam.Air;
      case 'hang': return Fam.Hang;
      case 'shimmy': return Fam.Shimmy;
      case 'vine': return Fam.Vine;
      case 'climb': return Fam.Climb;
      case 'interact': return Fam.Interact;
      case 'push': return go ? Fam.Push : Fam.Brace;
      case 'swim': return Fam.Swim;
      case 'hurt': return Fam.Hurt;
      case 'victory': return Fam.Victory;
    }
  }
  /** one-frame dips (reversing direction, a small step down) must not restart the animation */
  private steady(s: NinaState, vy: number, dt: number): NinaState {
    const was = this.state, blip = (s === 'idle' && was === 'move') || (s === 'fall' && GROUND.has(was) && vy > -2.4);
    if (blip && this.held < 0.085) { this.held += dt; return was; }
    this.held = 0; return s;
  }
  update(dtRaw: number, p: NinaPose): void {
    const dt = clamp(dtRaw, 0, 0.1), state = this.steady(p.state, p.vy, dt);
    this.time += dt; this.inState += dt; this.dtNow = dt;
    this.measure(dt, p);
    // braking: the stride keeps its shape while the ground runs out under it
    this.speed = this.fresh ? abs(p.speed) : damp(this.speed, abs(p.speed), abs(p.speed) < this.speed ? 7 : 14, dt);
    if (abs(this.speed - abs(p.speed)) < 0.02) this.speed = abs(p.speed);
    const m = this.mp = p as MovePose, low = p.state === 'crouch';
    let fam = this.family(state, abs(p.speed));
    if (m.vault) fam = Fam.Vault; else if ((m.roll ?? -1) >= 0) fam = Fam.Roll; else if (low && p.aiming) { fam = Fam.Kneel; this.crawl = 0.6; }
    if (low && !p.aiming) { this.crawl = min(1, this.crawl + dt / 0.55); fam = Fam.Crawl; }
    else if (this.crawl > 0 && fam <= Fam.Gait) { this.crawl = this.speed > 2.4 ? 0 : max(0, this.crawl - dt / 0.48); if (this.crawl > 0) fam = Fam.Crawl; }
    else if (fam !== Fam.Kneel) this.crawl = 0;
    const airborne = fam === Fam.Air;
    this.reachW = airborne ? damp(this.reachW, m.reach ? 1 : 0, 16, dt) : 0;
    if (airborne) {
      const again = this.fam === Fam.Air && state === 'jump' && p.vy > this.airVy + 2.5; // coyote jump out of a fall
      if (this.fam !== Fam.Air || again || this.fresh) {
        this.airTime = 0; this.jumped = state === 'jump'; this.offY = this.last0; this.airRun = smooth(1.2, 4.2, this.speed); this.airSprint = smooth(5.5, 6.9, this.speed);
        // the leg on the ground pushes, the other one leads
        this.lead = this.contact === Feet.Gait ? (this.phase < 0.5 ? -1 : 1) : this.contact === Feet.Stand ? (-this.support as 1 | -1) : 1;
        if (!this.jumped || this.fam !== Fam.Idle && this.fam !== Fam.Gait || this.fresh) for (const f of this.feet) f.on = false;
        if (again) this.capture = true;
      }
      this.airTime += dt; this.airVy = p.vy;
    }
    if (fam !== this.fam) {
      if (this.fam === Fam.Air && !this.fresh && (fam <= Fam.Kneel || fam === Fam.Hurt)) {
        const hit = max(0, -this.airVy - 1.5); this.compV += min(12.5, hit * mix(1.8, 0.95, smooth(1.5, 4.5, this.speed)));
      }
      if (this.fam === Fam.Vault) this.compV += 2.2;
      if (fam === Fam.Vault) this.lead = (m.vault!.kind === 'side' ? -m.vault!.side : m.vault!.side) as 1 | -1;
      if (fam === Fam.Roll) this.lead = 1;
      if (fam === Fam.Climb) { this.grabLedge(); if (p.ledge) this.ledge.copyFrom(p.ledge); }
      if (fam === Fam.Hang && this.fam === Fam.Air) { // the fall is caught by the arms: the body drops into the shoulders and the legs swing on to the wall
        this.sagV = 0.55 + min(0.9, max(0, -this.airVy) * 0.13); this.swFV = 1.5 + min(2.2, this.speed * 0.45); this.swSV = 0.7 * this.lead; this.footUp = 0; this.footIn = 0.34;
      }
      this.fam = fam; this.inState = 0; this.capture = true;
    }
    this.state = state;
    if (fam === Fam.Climb) this.trackLedge();
    this.dynamics(dt, p, airborne);
    this.life(dt);

    this.buf = this.T;
    switch (fam) {
      case Fam.Idle: this.poseIdle(dt); if (state === 'wade') this.wadeArms(); break;
      case Fam.Gait: this.poseGait(dt, UPRIGHT); break;
      case Fam.Wade: this.poseGait(dt, WADE); break;
      case Fam.Crawl: this.poseCrawl(dt, p); break;
      case Fam.Kneel: this.poseKneel(); break;
      case Fam.Vault: this.poseVault(m.vault!); break;
      case Fam.Roll: this.poseRoll(m.roll!); break;
      case Fam.Air: this.poseAir(p); break;
      case Fam.Hang: this.poseHang(dt, p, false); this.freeLegs(); break;
      case Fam.Shimmy: this.poseHang(dt, p, abs(p.side) > 0.05); this.freeLegs(); break;
      case Fam.Climb: this.poseClimb(p); this.freeLegs(); break;
      case Fam.Vine: this.poseVine(dt, p); this.freeLegs(); break;
      case Fam.Interact: this.poseInteract(dt, p); break;
      case Fam.Brace: this.poseBrace(dt, p, false); break;
      case Fam.Push: this.poseBrace(dt, p, true); break;
      case Fam.Swim: this.poseSwim(dt); this.freeLegs(); break;
      case Fam.Hurt: this.poseHurt(dt, p); break;
      case Fam.Victory: this.poseVictory(dt); break;
    }
    this.blend(dt);
    this.O.set(this.B); for (let k = 0; k < 3; k++) this.hipO[k] = this.VB[k];
    this.buf = this.O;
    this.settle(); this.legs(dt);
    this.fresh = false;
    this.overlays(dt, p);
    this.face(dt);
    const O = this.O;
    for (let i = 0; i < N; i++) { const n = this.nodes[i], i4 = i * 4; n.rotationQuaternion!.set(O[i4], O[i4 + 1], O[i4 + 2], O[i4 + 3]); }
    const h = this.nodes[0].position; h.set(this.off[0] + this.hipO[0], this.off[1] + this.hipO[1], this.off[2] + this.hipO[2]);
    this.root.computeWorldMatrix(true);
    for (let i = 0; i < N; i++) this.nodes[i].computeWorldMatrix(true);
    const a = this.nodes[J.fin1L].getAbsolutePosition(), b = this.nodes[J.fin1R].getAbsolutePosition();
    if (p.state === 'victory') { this.v.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.03, (a.z + b.z) / 2); this.root.getWorldMatrix().invertToRef(this.inv); Vector3.TransformCoordinatesToRef(this.v, this.inv, this.sk.relicHand.position); }
    else this.sk.relicHand.position.set(0, 1.2, 0.3);
  }
  /** lean, bank, travel direction and landing spring */
  private dynamics(dt: number, p: NinaPose, airborne: boolean): void {
    const v = this.speed * (this.reversed ? -1 : 1), aiming = p.aiming && !airborne;
    this.slow = this.fresh ? v : damp(this.slow, v, 6.5, dt);
    this.surge = airborne ? damp(this.surge, 0, 8, dt) : damp(this.surge, clamp((v - this.slow) * 0.085, -0.3, 0.32), 26, dt);
    this.turn = dt > 0 ? damp(this.turn, clamp(this.dw / dt, -9, 9), 9, dt) : this.turn;
    this.bank = damp(this.bank, aiming ? 0 : clamp(this.turn * this.speed * 0.024, -0.4, 0.4), 9, dt);
    // springs are advanced in small steps, a long frame must not blow them up
    const n = max(1, Math.ceil(dt / 0.012)), h = dt / n, side = this.fam === Fam.Shimmy ? clamp(p.side, -1, 1) : 0, pull = clamp((side - this.travel) * 9, -6, 6);
    if (dt > 0) this.travel = damp(this.travel, side, 7, dt);
    for (let i = 0; i < n; i++) {
      this.swFV += (-this.swF * 24 - this.swFV * 2.7) * h; this.swF += this.swFV * h;
      this.swSV += (-this.swS * 21 - this.swSV * 2.3 - pull * 0.55) * h; this.swS += this.swSV * h;
      this.sagV += (-this.sag * 105 - this.sagV * 11) * h; this.sag += this.sagV * h;
    }
    this.settled = damp(this.settled, this.fam <= Fam.Kneel || this.fam === Fam.Hurt || this.fam === Fam.Interact ? 1 : 0, 14, dt);
    let way = 0;
    if (aiming && hypot(this.dx, this.dz) > 0.35 * dt && dt > 0) {
      const a = atan2(this.dx, this.dz);
      if (this.reversed ? abs(a) < 1.25 : abs(a) > 1.9) this.reversed = !this.reversed;
      way = clamp(this.reversed ? wrap(a - PI) : a, -1.25, 1.25);
    } else if (!aiming) this.reversed = false;
    this.strafe = damp(this.strafe, way, 9, dt);
    const down = !!this.mp?.wind && !airborne;
    if (down && !this.wound) this.compV += 4.2;
    this.wound = down; this.wind = damp(this.wind, down ? 1 : 0, down ? 26 : 10, dt);
    const w = 11, m = this.compV + this.comp * w, x = exp(-w * dt);
    this.comp = min(0.42, (this.comp + m * dt) * x); this.compV = (this.compV - m * w * dt) * x;
  }
  private wadeArms(): void {
    const t = this.time;
    for (const s of SIDES) { this.armFk(s, 0.3 + 0.06 * sin(t * 1.3 + s), 0.66 + 0.05 * sin(t * 1.1 + s), 0.2, 0.95, 0.06); this.grip(s, 0.2, 0.25, 0.3, 0.3); }
  }
  /** the ledge is world-fixed while the controller lifts the root */
  private grabLedge(): void {
    this.v.set(0, 2.05, 0.3); Vector3.TransformCoordinatesToRef(this.v, this.root.computeWorldMatrix(true), this.ledge);
  }
  private trackLedge(): void {
    this.root.computeWorldMatrix(true).invertToRef(this.inv);
    Vector3.TransformCoordinatesToRef(this.ledge, this.inv, this.v);
    this.lx = this.v.x; this.ly = this.v.y; this.lz = this.v.z;
  }

  private overlays(dt: number, p: NinaPose): void {
    const wantTorch = p.torch && !BOTH_HANDS[p.state], wantAim = p.aiming && !NO_AIM[p.state];
    this.torchW = damp(this.torchW, wantTorch ? 1 : 0, 9, dt); this.aim = damp(this.aim, wantAim ? 1 : 0, wantAim ? 16 : 9, dt);
    if (abs(this.torchW - (wantTorch ? 1 : 0)) < 0.004) this.torchW = wantTorch ? 1 : 0;
    if (abs(this.aim - (wantAim ? 1 : 0)) < 0.004) this.aim = wantAim ? 1 : 0;
    this.recoil *= exp(-11 * dt);
    const aw = this.aim, tw = this.torchW, q = this.q, O = this.O;
    if (aw > 0) {
      let yaw = this.aimYaw, pit = this.aimPitch;
      if (p.aimAt && wantAim) {
        this.root.computeWorldMatrix(true).invertToRef(this.inv); Vector3.TransformCoordinatesToRef(p.aimAt, this.inv, this.v);
        const dx = this.v.x, dy = this.v.y - 1.4 - this.hipO[1], dz = this.v.z;
        yaw = clamp(atan2(dx, dz), -1.396, 1.396); pit = clamp(atan2(dy, hypot(dx, dz)), -1.1, 1.2);
      } else if (wantAim) { yaw = 0; pit = 0; }
      const f = aw < 0.1 ? 60 : 20;
      this.aimYaw = damp(this.aimYaw, yaw, f, dt); this.aimPitch = damp(this.aimPitch, pit, f, dt);
      const y = this.aimYaw, v = this.aimPitch;
      // torso takes most of the twist in root space, whatever the hips do underneath
      const body = y * (p.torch ? 0.75 : 0.72);
      this.fk();
      qEuler(q, 8, 0.03 - v * 0.12, body * 0.45, 0); this.toward(J.spine, q, 8, aw * 0.85); this.fk(J.spine);
      qEuler(q, 8, 0.02 - v * 0.3, body, 0); this.toward(J.chest, q, 8, aw * 0.92); this.fk(J.chest);
      qEuler(q, 8, -v * 0.6, mix(body, y, 0.6), 0); this.toward(J.neck, q, 8, aw); this.fk(J.neck);
      qEuler(q, 8, -v * 0.85, y, 0); this.toward(J.head, q, 8, aw);
      this.e(J.claL, 0, 0, 0); this.e(J.claR, 0, 0, 0); this.fk(J.neck);
    } else { this.aimYaw = this.aimPitch = 0; this.fk(); }
    if (tw > 0 && this.fam !== Fam.Vault) {
      const o = J.armL, w3 = J.armL * 3, WP = this.WP, sw = this.speed * 0.006 * sin(4 * PI * this.phase), cx = aw * 0.5, cyw = cos(this.aimYaw * cx), syw = sin(this.aimYaw * cx);
      for (let k = 0; k < 12; k++) this.S2[k] = O[o * 4 + k];
      const rx = -0.15, rz = 0.275; // relative to the shoulder, turned with the aim
      this.arm(-1, WP[w3] + rx * cyw + rz * syw, WP[w3 + 1] - 0.03 + sw + 0.02 * sin(this.time * 1.5), WP[w3 + 2] - rx * syw + rz * cyw, -0.75, -0.8, -0.35);
      this.hand(0, -1, 0.25 * cyw + syw, 0.22, cyw, 1, 0.12, -0.25); this.setHand(-1);
      for (let k = 0; k < 3; k++) qSlerp(O, (o + k) * 4, this.S2, k * 4, O, (o + k) * 4, tw * (1 - smooth(0.05, 0.4, this.crawl)));
      if (tw > 0.4) this.grip(-1, 1.3, 1.25, 1.35, 1.3, 0.5, 0.7);
    }
    if (aw > 0) {
      const y = this.aimYaw, v = this.aimPitch, dx = sin(y) * cos(v), dy = sin(v), dz = cos(y) * cos(v), WP = this.WP;
      for (const s of SIDES) {
        if (s < 0 && tw > 0.02) continue;
        const o = s < 0 ? J.armL : J.armR, r = this.recoil, a3 = J.armR * 3, inw = s > 0 ? -0.118 : -0.155, reach = (s > 0 ? 0.452 : 0.446) - r * 0.075;
        for (let k = 0; k < 12; k++) this.S2[k] = O[o * 4 + k];
        this.arm(s, WP[a3] + dx * reach + cos(y) * inw, WP[a3 + 1] + dy * reach + r * 0.05 - (s < 0 ? 0.03 : 0), WP[a3 + 2] + dz * reach - sin(y) * inw, s * 0.6 * cos(y), -0.8, -s * 0.6 * sin(y));
        // muzzle climbs with recoil
        const kv = v + r * 0.42, fx = sin(y) * cos(kv), fy = sin(kv), fz = cos(y) * cos(kv);
        if (s > 0) this.hand(0, s, fx, fy, fz, -cos(y), 0, sin(y)); else this.hand(0, s, fx * 0.9 + 0.35 * cos(y), fy + 0.12, fz * 0.9 - 0.35 * sin(y), cos(y), 0.1, -sin(y));
        this.setHand(s);
        for (let k = 0; k < 3; k++) qSlerp(O, (o + k) * 4, this.S2, k * 4, O, (o + k) * 4, aw);
        if (this.armed) { if (s > 0) this.grip(s, 0.35, 0.75 + r * 0.3, 1.45, 1.35, 0.35, 0.3); else this.grip(s, 1.15, 0.9, 1.2, 1.0, 0.3, 0.2); }
      }
    }
    this.haul(dt, p);
    // who holds what
    const on = aw > 0.42;
    if (on !== this.armed) { this.armed = on; this.sk.pistol.parent = on ? this.sk.grip : this.sk.holster; }
    const out = tw > 0.45;
    if (out !== this.torchOut) { this.torchOut = out; this.sk.torch.parent = out ? this.sk.torchHand : this.sk.torchPack; }
  }
  /** a heavy wheel: the lower rim lies in both hands at the belt, the disc leans away and the trunk leans back against it */
  private haul(dt: number, p: NinaPose): void {
    const R = this.mp?.hold ?? 0, on = R > 0 && !BOTH_HANDS[p.state];
    if (R > 0) this.holdR = R;
    this.holdW = damp(this.holdW, on ? 1 : 0, 9, dt);
    if (abs(this.holdW - +on) < 0.004) this.holdW = +on;
    const w = this.holdW, O = this.O, WP = this.WP, q = this.q;
    if (w <= 0) return;
    this.fk();
    const sway = this.speed > 0.2 ? sin(2 * PI * this.phase) * 0.02 : 0, breath = 0.006 * sin(this.time * 1.7);
    qEuler(q, 8, -0.13, 0, sway); this.toward(J.spine, q, 8, w * 0.8); this.fk(J.spine);
    qEuler(q, 8, -0.1, 0, -sway); this.toward(J.chest, q, 8, w * 0.9); this.fk(J.chest);
    qEuler(q, 8, 0.04, 0, 0); this.toward(J.neck, q, 8, w * 0.7); this.fk(J.neck);
    qEuler(q, 8, 0.08, 0, 0); this.toward(J.head, q, 8, w * 0.6); this.fk(J.chest);
    const c3 = J.chest * 3, x = 0.29, cp = cos(HOLD_LEAN), sp = sin(HOLD_LEAN), chord = sqrt(R > 0 ? R * R - x * x : this.holdR ** 2 - x * x);
    const gx = WP[c3], gy = WP[c3 + 1] - 0.155 + breath, gz = WP[c3 + 2] + 0.37;
    this.sk.load.position.set(gx, gy + cp * chord, gz + sp * chord);
    this.sk.load.rotation.set(HOLD_LEAN - PI / 2, 0, sway);
    for (const s of SIDES) {
      const o = s < 0 ? J.armL : J.armR, fx = -s * 0.3, fy = -0.35, fz = 0.88;
      for (let k = 0; k < 12; k++) this.S2[k] = O[o * 4 + k];
      this.arm(s, gx + s * x - fx * 0.09, gy - cp * 0.035 - fy * 0.09, gz - sp * 0.035 - fz * 0.09, s * 0.75, -0.35, -0.6);
      this.hand(0, s, fx, fy, fz, 0, cp, sp); this.setHand(s);
      for (let k = 0; k < 3; k++) qSlerp(O, (o + k) * 4, this.S2, k * 4, O, (o + k) * 4, w);
      if (w > 0.4) this.grip(s, 0.75, 0.6, 0.75, 0.6, 0.35, 0.3);
    }
  }
  /** pull a joint's root-space rotation toward src */
  private toward(j: number, src: A, si: number, w: number): void { qSlerp(this.q, 12, this.WQ, j * 4, src, si, w); this.setWorld(j, this.q, 12); }

  private face(dt: number): void {
    this.blink -= dt;
    if (this.blink < 0) this.blink = 2 + this.rnd() * 3.4;
    // the eyes arrive before the head does
    const shut = this.blink < 0.16 ? sin((this.blink / 0.16) * PI) : 0, t = this.time, g = this.fam === Fam.Idle ? 1 - this.aim : 0;
    const ex = 0.03 * sin(t * 0.9) * (1 - this.aim), ey = clamp((this.lookYawTo - this.lookYaw) * 0.6, -0.3, 0.3) * g + clamp(this.turn * 0.04, -0.2, 0.2) * (1 - this.aim);
    for (const j of EYES) this.e(j, ex, ey, 0);
    for (const j of LIDS) this.e(j, shut * 0.78, 0, 0);
  }

  shoot(): Vector3 {
    this.recoil = 1;
    const m = this.sk.muzzle;
    // the pistol may have been re-parented this frame
    m.parent!.parent!.computeWorldMatrix(true); (m.parent as TransformNode).computeWorldMatrix(true); m.computeWorldMatrix(true);
    return m.getAbsolutePosition().clone();
  }
}
