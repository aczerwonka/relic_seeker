// Gait model: speed-indexed key poses for one leg, the pelvis and the arms. Stance is a foot rolling heel - sole - toe over a fixed
// ground point; swing is a C1 spline through ankle positions derived from biomechanical hip / knee angles. No allocations after load.
const { sin, cos, min, max, PI } = Math;
/** ankle height over a flat sole, toe joint and heel in the sagittal plane of the foot (relative to the ankle) */
const ANKLE = 0.1, BALL_Z = 0.108, BALL_Y = -0.062, HEEL_Z = -0.065, THIGH = 0.44, SHIN = 0.415, HIP_H = 0.955;

/** columns of a gait row; angles of the swing keys are given in degrees and converted once */
export const G = {
  v: 0, /** metres per full cycle (two steps) */ L: 1, /** ground travel of a planted foot */ S: 2, /** ankle ahead of the root at contact */ C: 3, /** half track width */ W: 4,
  /** pelvis: mean height, bob (+ = lowest at mid-stance), sway, list, yaw */ Y: 5, BOB: 6, SWAY: 7, LIST: 8, YAW: 9,
  /** chest counter-yaw, pelvis pitch, trunk pitch */ CHY: 10, LEAN: 11, TOR: 12,
  /** foot pitch at heel strike and push-off, sole flat from / heel lifts from (fraction of stance) */ HS: 13, TO: 14, FE: 15, HL: 16,
  /** arms: swing centre and amplitude, elbow centre and amplitude, abduction, inward twist */ AC: 17, AA: 18, FC: 19, FA: 20, AB: 21, TW: 22,
  K: 23,
} as const;
const COLS = G.K + 15;
type Row = readonly number[];
/** swing key moments (fraction of swing): heel recovery, tuck, knee drive, reach, extension */
const KT = [0, 0.18, 0.38, 0.58, 0.76, 0.9, 1];

export interface GaitSet { rows: readonly Row[]; hipZ: number }
const set = (hipZ: number, rows: Row[]): GaitSet => ({ hipZ, rows: rows.map((r) => r.map((x, i) => (i < G.K ? x : (x * PI) / 180))) });

//  v    L     S     C     W      Y       BOB    SWAY   LIST   YAW   CHY   LEAN  TOR   HS    TO    FE    HL    AC    AA    FC    FA    AB    TW     swing keys: thigh, knee, ankle (deg)
export const UPRIGHT = set(0, [
  [0, 0.5, 0.3, 0.12, 0.07, -0.014, -0.003, 0.015, 0.03, 0.04, 0.05, 0.02, 0.01, 0.08, 0.35, 0.14, 0.6, 0.02, 0.1, 0.3, 0.05, 0.19, 0.25, 4, 20, 0, 8, 25, -6, 10, 22, -8, 9, 13, -6, 6, 5, 0],
  [1, 1.02, 0.62, 0.25, 0.055, -0.024, -0.011, 0.024, 0.07, 0.1, 0.16, 0.02, 0.015, 0.25, 0.7, 0.15, 0.57, 0.02, 0.24, 0.3, 0.1, 0.19, 0.25, -1, 40, 4, 11, 48, -5, 19, 42, -11, 21, 26, -10, 18, 9, -2],
  [1.9, 1.5, 0.83, 0.35, 0.042, -0.031, -0.016, 0.028, 0.085, 0.14, 0.26, 0.03, 0.02, 0.32, 0.95, 0.17, 0.5, -0.08, 0.33, 0.34, 0.17, 0.19, 0.25, -4, 56, 4, 14, 62, -6, 25, 53, -12, 30, 32, -11, 26, 11, -3],
  [3.2, 2.2, 0.78, 0.29, 0.034, -0.055, 0.022, 0.018, 0.07, 0.15, 0.34, 0.07, 0.075, 0.16, 1.05, 0.13, 0.44, -0.08, 0.54, 1.15, 0.18, 0.2, 0.3, -5, 54, 14, 12, 88, 4, 33, 78, -2, 40, 50, -6, 32, 24, -7],
  [5, 3.1, 0.78, 0.27, 0.024, -0.055, 0.032, 0.012, 0.06, 0.2, 0.44, 0.1, 0.125, 0.05, 1.05, 0.1, 0.4, -0.16, 0.78, 1.5, 0.22, 0.2, 0.24, -8, 60, 18, 13, 106, 8, 43, 99, 0, 51, 62, -6, 39, 28, -6],
  [7.2, 3.95, 0.76, 0.26, 0.018, -0.05, 0.036, 0.01, 0.055, 0.23, 0.52, 0.14, 0.18, 0.0, 1.05, 0.1, 0.36, -0.14, 1.0, 1.62, 0.26, 0.21, 0.26, -10, 72, 18, 17, 122, 8, 56, 114, 0, 66, 74, -5, 47, 31, -5],
  [9, 4.6, 0.78, 0.27, 0.018, -0.045, 0.038, 0.01, 0.05, 0.23, 0.54, 0.15, 0.18, 0.0, 1.15, 0.1, 0.36, -0.14, 1.04, 1.65, 0.26, 0.21, 0.26, -10, 82, 18, 20, 128, 8, 60, 116, 0, 70, 76, -5, 49, 32, -5],
]);
/** knees lifted high out of the water, short steps */
export const WADE = set(0, [
  [0, 0.5, 0.3, 0.12, 0.08, -0.02, -0.004, 0.015, 0.03, 0.04, 0.05, 0.03, 0.02, 0.06, 0.35, 0.14, 0.6, 0.35, 0.1, 1.0, 0.05, 0.72, 0.2, 8, 35, 5, 18, 45, 0, 24, 42, -5, 22, 28, -5, 14, 12, 0],
  [2, 1.35, 0.74, 0.28, 0.06, -0.062, 0.012, 0.03, 0.07, 0.13, 0.24, 0.07, 0.05, 0.15, 0.85, 0.15, 0.5, 0.35, 0.28, 1.0, 0.12, 0.74, 0.2, 2, 62, 12, 28, 86, 8, 48, 86, 4, 48, 58, -4, 32, 26, -6],
  [4.5, 2.3, 0.82, 0.28, 0.045, -0.078, 0.03, 0.02, 0.07, 0.15, 0.34, 0.12, 0.08, 0.06, 1.0, 0.12, 0.42, 0.3, 0.45, 1.15, 0.16, 0.66, 0.25, -4, 76, 16, 28, 108, 8, 60, 104, 0, 60, 66, -5, 40, 30, -6],
]);
/** climbing steps: the whole front of the foot is put down flat, the knee comes up high, the trunk leans in, the rear leg pushes off the toes */
export const UPSTAIRS = set(0, [
  [0, 0.6, 0.36, 0.2, 0.065, -0.02, -0.004, 0.02, 0.05, 0.06, 0.08, 0.06, 0.08, 0.0, 0.5, 0.14, 0.55, 0.08, 0.14, 0.45, 0.08, 0.2, 0.25, 12, 40, 4, 28, 62, 2, 42, 74, 0, 46, 64, 0, 38, 46, 0],
  [1.5, 1.2, 0.68, 0.33, 0.052, -0.035, -0.012, 0.032, 0.075, 0.1, 0.18, 0.09, 0.12, 0.0, 0.85, 0.14, 0.5, 0.05, 0.3, 0.6, 0.18, 0.2, 0.25, 6, 48, 6, 30, 80, 4, 54, 92, 0, 60, 80, 0, 49, 56, -2],
  [3.4, 2.1, 0.7, 0.35, 0.038, -0.065, 0.018, 0.02, 0.07, 0.14, 0.32, 0.16, 0.17, 0.0, 1.0, 0.12, 0.42, -0.02, 0.52, 1.25, 0.2, 0.2, 0.28, -4, 70, 14, 26, 108, 8, 58, 108, 0, 68, 86, 0, 56, 60, -3],
  [5.4, 2.9, 0.74, 0.35, 0.028, -0.075, 0.03, 0.013, 0.06, 0.16, 0.42, 0.2, 0.2, 0.0, 1.05, 0.1, 0.38, -0.08, 0.72, 1.5, 0.24, 0.2, 0.26, -8, 76, 18, 26, 116, 8, 60, 112, 0, 72, 88, 0, 58, 58, -4],
]);
/** going down: the toes feel for the step first, the standing knee gives, the trunk stays back, the arms come away from the body */
export const DOWNSTAIRS = set(0, [
  [0, 0.6, 0.36, 0.17, 0.07, -0.035, 0.004, 0.02, 0.05, 0.05, 0.06, 0.0, 0.03, -0.2, 0.35, 0.14, 0.62, 0.04, 0.1, 0.45, 0.06, 0.28, 0.2, 8, 30, 4, 14, 38, 8, 20, 36, 12, 20, 28, 16, 17, 20, 18],
  [1.5, 1.2, 0.66, 0.26, 0.06, -0.055, 0.012, 0.03, 0.08, 0.08, 0.14, -0.01, 0.04, -0.34, 0.55, 0.16, 0.6, 0.02, 0.2, 0.55, 0.12, 0.32, 0.2, 4, 34, 4, 15, 42, 8, 24, 40, 14, 25, 30, 20, 20, 18, 24],
  [3.6, 2.2, 0.66, 0.25, 0.046, -0.1, 0.034, 0.018, 0.075, 0.12, 0.26, 0.0, 0.07, -0.3, 0.8, 0.14, 0.52, 0.0, 0.36, 1.05, 0.16, 0.4, 0.22, -2, 60, 12, 14, 84, 10, 34, 74, 10, 40, 48, 14, 31, 27, 20],
  [6.4, 3.3, 0.72, 0.27, 0.034, -0.11, 0.04, 0.012, 0.06, 0.15, 0.36, 0.05, 0.1, -0.22, 0.95, 0.12, 0.44, -0.04, 0.55, 1.35, 0.2, 0.36, 0.24, -8, 68, 16, 14, 100, 8, 42, 90, 6, 50, 56, 8, 38, 28, 14],
]);
const HEAVE: Row = [0, 0.92, 0.6, 0.05, 0.1, -0.13, 0.006, 0.012, 0.02, 0.06, 0.08, 0.32, 0.3, 0.02, 0.75, 0.15, 0.3, 0.3, 0, 0.5, 0, 0.2, 0.2, 6, 60, 0, 20, 78, -14, 30, 76, -20, 37, 66, -22, 36, 54, -16];
export const PUSHING = set(-0.17, [HEAVE, HEAVE.with(0, 3)]);
export const PULLING = set(-0.03, [HEAVE.with(G.C, 0.3), HEAVE.with(0, 3).with(G.C, 0.3)]);

const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** how far the ankle moves when the foot pitches about the ball (pitch > 0) or the heel (pitch < 0) */
export const rollZ = (p: number): number => { const z = p > 0 ? BALL_Z : HEEL_Z, y = p > 0 ? BALL_Y : -ANKLE; return z - (y * sin(p) + z * cos(p)); };
export const rollY = (p: number): number => { const z = p > 0 ? BALL_Z : HEEL_Z, y = p > 0 ? BALL_Y : -ANKLE; return y - (y * cos(p) - z * sin(p)); };
/** lowest point of the sole below the ankle at a given pitch */
const soleLow = (p: number): number => ANKLE * cos(p) + max(HEEL_Z * sin(p), BALL_Z * sin(p));

export class Gait {
  readonly g = new Float64Array(COLS);
  duty = 0.6;
  // result of eval(): planted -> z is the flat-foot reference, swinging -> z, y are the ankle itself
  on = false; z = 0; y = 0; pitch = 0; toe = 0;
  /** progress within the current stance or swing */
  k = 0;
  private readonly kz = new Float64Array(7);
  private readonly ky = new Float64Array(7);
  private readonly kp = new Float64Array(7);
  private readonly t0 = new Float64Array(3);
  private readonly t1 = new Float64Array(3);

  /** row for a speed, added into the current one with weight w */
  private mix(s: GaitSet, v: number, w: number): void {
    const r = s.rows, g = this.g; let i = 1;
    while (i < r.length - 1 && v > r[i][0]) i++;
    const a = r[i - 1], b = r[i], t = clamp((v - a[0]) / (b[0] - a[0]));
    for (let c = 0; c < COLS; c++) g[c] += (a[c] + (b[c] - a[c]) * t - g[c]) * w;
  }
  /** up, down = share of the gaits for steps; length replaces the stride (0 = keep) */
  load(s: GaitSet, v: number, up = 0, down = 0, length: (own: number) => number = (l) => l): void {
    const g = this.g;
    this.mix(s, v, 1);
    if (up > 0.001) this.mix(UPSTAIRS, v, up);
    if (down > 0.001) this.mix(DOWNSTAIRS, v, down);
    const L = length(g[G.L]);
    if (L !== g[G.L]) { g[G.S] = min(g[G.S], (g[G.S] / g[G.L]) * L * 1.04); g[G.L] = L; }
    this.duty = g[G.S] / g[G.L];
    // swing nodes: ends come from the stance roll, so position is continuous and speed nearly so (the leg starts and ends its swing a little early)
    const e = 0.004, dz = g[G.S], q = (1 - this.duty) / this.duty / e; // stance fraction -> swing fraction
    const p0 = this.roll(1), p0b = this.roll(1 - e), p1 = this.roll(0), p1b = this.roll(e);
    this.kz[0] = g[G.C] - dz + rollZ(p0); this.ky[0] = ANKLE + rollY(p0); this.kp[0] = p0;
    this.kz[6] = g[G.C] + rollZ(p1); this.ky[6] = ANKLE + rollY(p1); this.kp[6] = p1;
    this.t0[0] = (rollZ(p0) - rollZ(p0b) - dz * e) * q * 0.5; this.t0[1] = (rollY(p0) - rollY(p0b)) * q; this.t0[2] = (p0 - p0b) * q;
    this.t1[0] = (rollZ(p1b) - rollZ(p1) - dz * e) * q * 0.6; this.t1[1] = (rollY(p1b) - rollY(p1)) * q; this.t1[2] = (p1b - p1) * q;
    for (let n = 0; n < 5; n++) {
      // the knee angles are meant for the pelvis height at that very moment
      const hy = HIP_H + g[G.Y] - g[G.BOB] * cos(4 * PI * (this.duty / 2 + (1 - this.duty) * KT[n + 1]));
      const th = g[G.K + n * 3], sh = th - g[G.K + n * 3 + 1], p = -sh + g[G.K + n * 3 + 2];
      this.kz[n + 1] = s.hipZ + THIGH * sin(th) + SHIN * sin(sh);
      this.ky[n + 1] = max(hy - THIGH * cos(th) - SHIN * cos(sh), soleLow(p) + 0.018);
      this.kp[n + 1] = p;
    }
  }
  /** pitch of a planted foot, k = 0 touch-down .. 1 toe-off */
  private roll(k: number): number {
    const g = this.g, h = clamp((k - g[G.HL]) / (1 - g[G.HL]));
    return -g[G.HS] * (1 - smooth(0, g[G.FE], k)) + g[G.TO] * h ** 1.7;
  }
  private spline(p: Float64Array, c: number, i: number, k: number): number {
    const h = KT[i + 1] - KT[i], t = (k - KT[i]) / h, t2 = t * t, t3 = t2 * t;
    const m0 = i === 0 ? this.t0[c] : this.tan(p, i), m1 = i === 5 ? this.t1[c] : this.tan(p, i + 1);
    return p[i] * (2 * t3 - 3 * t2 + 1) + p[i + 1] * (3 * t2 - 2 * t3) + (m0 * (t3 - 2 * t2 + t) + m1 * (t3 - t2)) * h;
  }
  private tan(p: Float64Array, i: number): number {
    const a = KT[i] - KT[i - 1], b = KT[i + 1] - KT[i], u = (p[i] - p[i - 1]) / a, v = (p[i + 1] - p[i]) / b;
    return (u * b + v * a) / (a + b);
  }
  eval(u: number): void {
    const g = this.g, d = this.duty;
    this.on = u < d;
    if (this.on) {
      const k = (this.k = u / d);
      this.z = g[G.C] - g[G.S] * k; this.y = 0; this.pitch = this.roll(k); this.toe = max(-1.05, -max(0, this.pitch));
      return;
    }
    const k = (this.k = (u - d) / (1 - d)); let i = 0;
    while (i < 5 && k > KT[i + 1]) i++;
    this.z = this.spline(this.kz, 0, i, k); this.pitch = this.spline(this.kp, 2, i, k);
    const low = soleLow(this.pitch) + 0.02 * min(1, k * 8, (1 - k) * 8);
    this.y = max(this.spline(this.ky, 1, i, k), low);
    this.toe = -max(0, this.kp[0]) * (1 - smooth(0, 0.3, k)) - 0.12 * smooth(0.5, 1, k);
  }
}

/** keyed whole-body moves (vaults, roll), root space. Columns: pelvis x, y, z, pitch, yaw, roll; trunk pitch, yaw, roll; gaze pitch (roll: chin); outer leg: thigh, spread, knee,
 *  ankle; inner leg the same; free arm on the carrying side: swing, abduction, elbow; other arm: the same. Written for the right hand carrying. */
export const KEY_COLS = 24;
export interface KeySet { t: readonly number[]; k: readonly (readonly number[])[] }
export const KEYS = {
  // run-up foot pushes, the body rolls over the carrying arm, the outer leg swings past first, the inner one follows tucked
  side: { t: [0, 0.2, 0.42, 0.62, 0.82, 1], k: [
    [0, -0.08, 0, 0.2, 0, 0, 0.15, 0.1, 0, 0, 0.9, 0.05, 1.1, 0.3, -0.4, 0.03, 0.35, 0.8, 0.6, 0.2, 0.7, -0.4, 0.3, 1.1],
    [-0.03, -0.06, 0, 0.36, 0.1, -0.4, 0.3, 0.12, -0.1, 0.06, 1.3, 0.4, 0.9, 0.5, 0.15, 0.0, 1.35, 0.9, 0.9, 0.25, 0.35, -0.3, 0.7, 0.9],
    [-0.12, -0.16, -0.04, 0.34, 0.22, -1.0, 0.22, 0.18, 0.12, 0.02, 1.15, 0.62, 0.35, 0.6, 1.3, -0.1, 1.5, 0.7, 1.0, 0.3, 0.2, 0.2, 1.15, 0.6],
    [-0.07, -0.14, 0.02, 0.06, 0.12, -0.58, 0.16, 0, 0.18, 0.06, 1.15, 0.34, 0.25, 0.35, 1.45, 0.0, 1.45, 0.5, 0.3, 0.45, 0.3, 0.6, 0.95, 0.6],
    [-0.01, -0.07, 0, 0.06, 0, -0.12, 0.16, -0.1, 0.04, 0.14, 0.66, 0.05, 0.3, 0.2, 0.95, 0.03, 1.2, 0.5, -0.2, 0.42, 0.6, 0.65, 0.5, 0.9],
    [0, -0.07, 0, 0.11, 0, 0, 0.14, -0.12, 0, 0.1, 0.38, 0.03, 0.36, 0.05, 0.45, 0.03, 1.1, 0.5, -0.5, 0.3, 0.95, 0.65, 0.3, 1.1],
  ] },
  // a dive on to both hands, knees pulled through between the arms, feet first on the other side
  kong: { t: [0, 0.22, 0.45, 0.64, 0.84, 1], k: [
    [0, -0.08, 0, 0.25, 0, 0, 0.2, 0, 0, 0, 0.8, 0.05, 1.1, 0.3, -0.45, 0.04, 0.3, 0.8, 0.9, 0.2, 0.7, 0.7, 0.25, 0.8],
    [0, 0.0, 0, 0.82, 0, 0, 0.3, 0, 0, 0.1, -0.1, 0.08, 0.75, 0.9, -0.5, 0.06, 0.4, 1.0, 1.9, 0.2, 0.25, 1.9, 0.2, 0.25],
    [0, 0.0, -0.02, 1.18, 0, 0, 0.35, 0, 0, 0.18, 1.55, 0.16, 2.0, 0.6, 1.4, 0.14, 2.1, 0.7, 1.7, 0.2, 0.2, 1.7, 0.2, 0.2],
    [0, -0.1, 0.02, 0.42, 0, 0, 0.42, 0, 0, 0.16, 1.65, 0.1, 1.45, 0.3, 1.5, 0.1, 1.7, 0.4, 0.6, 0.35, 0.3, 0.6, 0.35, 0.3],
    [0, -0.1, -0.03, -0.04, 0, 0, 0.3, 0.05, 0, 0.16, 0.95, 0.05, 0.5, 0.05, 0.6, 0.05, 1.05, 0.35, -0.1, 0.6, 0.5, 0.2, 0.6, 0.5],
    [0, -0.1, 0, 0.12, 0, 0, 0.2, -0.05, 0, 0.12, 0.45, 0.03, 0.42, 0.02, -0.05, 0.03, 0.95, 0.6, -0.35, 0.4, 0.85, 0.5, 0.35, 0.9],
  ] },
  // one long stride up, the leading foot is pinned to the top by IK
  step: { t: [0, 0.3, 0.6, 1], k: [
    [0, -0.08, 0, 0.2, 0, 0, 0.18, 0.1, 0, 0, 1.0, 0.04, 1.2, 0.2, -0.4, 0.03, 0.3, 0.8, -0.6, 0.25, 1.0, 1.0, 0.2, 1.2],
    [0.02, -0.1, 0.02, 0.3, 0, 0, 0.26, 0.16, 0, 0.06, 1.3, 0.05, 1.3, 0.1, -0.55, 0.03, 0.35, 1.0, -0.8, 0.35, 0.8, 1.3, 0.3, 1.0],
    [0.02, -0.07, 0.04, 0.24, 0, 0, 0.2, 0, 0, 0.04, 0.6, 0.04, 0.7, 0, 0.3, 0.04, 1.4, 0.6, 0.2, 0.35, 1.0, 0.2, 0.35, 1.0],
    [0, -0.06, 0, 0.13, 0, 0, 0.13, -0.14, 0, 0.03, -0.25, 0.03, 0.3, 0.5, 0.75, 0.03, 1.0, 0.1, 1.0, 0.25, 1.3, -0.65, 0.25, 1.1],
  ] },
  // both hands on the edge, a hop on to straight arms, a foot between them, up and on
  mantle: { t: [0, 0.2, 0.45, 0.7, 1], k: [
    [0, -0.1, 0, 0.25, 0, 0, 0.2, 0, 0, 0, 0.5, 0.05, 0.7, 0.3, -0.3, 0.04, 0.3, 0.8, 1.0, 0.2, 0.7, 1.0, 0.2, 0.7],
    [0, -0.06, -0.06, 0.42, 0, 0, 0.36, 0, 0, 0.05, 0.3, 0.08, 0.6, 0.8, -0.15, 0.06, 0.4, 1.0, 1.0, 0.25, 0.4, 1.0, 0.25, 0.4],
    [-0.05, -0.14, -0.04, 0.72, 0.16, -0.1, 0.42, -0.1, 0.08, 0.14, 1.5, 0.3, 1.9, 0.3, 0.1, 0.05, 0.6, 0.9, 1.0, 0.25, 0.3, 1.0, 0.25, 0.3],
    [-0.02, -0.22, 0.06, 0.5, 0.08, -0.04, 0.4, 0, 0, 0.1, 1.2, 0.1, 1.5, 0, 0.7, 0.05, 1.6, 0.7, 0.3, 0.35, 0.8, 0.3, 0.35, 0.8],
    [0, -0.06, 0, 0.12, 0, 0, 0.12, -0.1, 0, 0.03, -0.15, 0.03, 0.25, 0.4, 0.6, 0.03, 0.85, 0.1, 0.7, 0.25, 1.0, -0.5, 0.25, 0.9],
  ] },
  // over the right shoulder: the pelvis turns a full circle, the trunk stays curled around it
  roll: { t: [0, 0.14, 0.3, 0.46, 0.62, 0.76, 0.9, 1], k: [
    [0, -0.3, -0.05, 0.7, 0, 0, 0.7, 0.2, 0, 0.1, 1.1, 0.06, 1.3, 0, 0.5, 0.06, 1.4, 0.5, 1.4, 0.3, 0.5, 1.2, 0.3, 0.6],
    [0.02, -0.4, 0.0, 1.55, 0.25, 0.1, 1.1, 0.3, 0.1, 0.5, 1.2, 0.1, 1.4, 0.4, 0.7, 0.1, 1.2, 0.8, 1.9, 0.3, 0.9, 1.7, 0.4, 0.9],
    [0.03, -0.42, 0.05, 2.75, 0.35, 0.15, 1.35, 0.25, 0.1, 0.7, 1.7, 0.12, 1.7, 0.6, 1.3, 0.12, 1.7, 0.7, 1.3, 0.35, 1.7, 1.3, 0.35, 1.7],
    [0.02, -0.62, 0.02, 3.9, 0.25, 0.1, 1.3, 0.1, 0.05, 0.7, 2.0, 0.12, 2.1, 0.5, 1.8, 0.12, 2.2, 0.5, 1.1, 0.35, 1.8, 1.1, 0.35, 1.8],
    [0, -0.77, -0.04, 5.0, 0.1, 0, 1.15, 0, 0, 0.6, 2.0, 0.1, 2.2, 0.2, 1.7, 0.12, 2.3, 0.3, 1.1, 0.35, 1.5, 1.1, 0.35, 1.5],
    [0, -0.6, -0.12, 5.95, 0, 0, 1.0, 0, 0, 0.45, 2.0, 0.08, 2.2, 0, 1.4, 0.12, 2.2, 0.4, 1.2, 0.4, 0.9, 0.9, 0.45, 0.9],
    [0, -0.32, -0.04, 6.68, 0, 0, 0.5, 0.05, 0, 0.1, 1.25, 0.05, 1.5, 0, 0.4, 0.06, 1.5, 0.7, 0.2, 0.4, 0.9, 0.7, 0.35, 0.9],
    [0, -0.08, 0, 6.43, 0, 0, 0.16, -0.1, 0, 0.05, 0.5, 0.03, 0.6, 0, -0.2, 0.03, 0.9, 0.7, -0.6, 0.25, 1.1, 0.8, 0.25, 1.2],
  ] },
} as const satisfies Record<string, KeySet>;
/** smooth curve through the keys, flat nowhere but at the ends */
export function keyed(s: KeySet, t: number, out: Float64Array, cols = KEY_COLS): void {
  const T = s.t, K = s.k, n = T.length; let i = 0;
  while (i < n - 2 && t > T[i + 1]) i++;
  const h = T[i + 1] - T[i], u = clamp((t - T[i]) / h), u2 = u * u, u3 = u2 * u, a = K[i], b = K[i + 1], p = K[max(0, i - 1)], q = K[min(n - 1, i + 2)], ha = T[i + 1] - T[max(0, i - 1)], hb = T[min(n - 1, i + 2)] - T[i];
  for (let c = 0; c < cols; c++) out[c] = a[c] * (2 * u3 - 3 * u2 + 1) + b[c] * (3 * u2 - 2 * u3) + ((b[c] - p[c]) / ha) * h * (u3 - 2 * u2 + u) + ((q[c] - a[c]) / hb) * h * (u3 - u2);
}

/** Flight of a jump as one curve: t = 0 take-off, 0.5 top, 1 touch-down (from the vertical speed, so any height fits). No key is held: the legs scissor
 *  through the whole arc and come down the way the next stride needs them. Columns: pelvis height, pelvis pitch, trunk pitch, trunk yaw (towards the lead side),
 *  gaze pitch, lead thigh, knee, ankle, trail thigh, knee, ankle, leg spread, lead-side arm: swing, abduction, elbow, other arm: swing, abduction, elbow */
export const AIR_COLS = 18;
export const AIR = {
  // arms throw the body up, the legs hang long, fold under the top and reach for the ground again
  stand: { t: [0, 0.2, 0.5, 0.78, 1], k: [
    [0.03, 0.02, -0.02, 0, -0.16, 0.04, 0.08, 0.95, -0.1, 0.06, 0.95, 0.05, 0.95, 0.38, 1.35, 0.75, 0.4, 1.4],
    [0.03, 0.0, -0.08, 0.03, -0.16, 0.34, 0.62, 0.85, -0.04, 0.42, 0.9, 0.06, 1.8, 0.62, 1.15, 1.55, 0.68, 1.25],
    [0.04, 0.12, 0.12, 0.04, 0.1, 0.86, 1.3, 0.5, 0.56, 1.28, 0.6, 0.08, 1.05, 1.05, 1.05, 0.8, 1.12, 1.1],
    [0.02, 0.1, 0.16, 0.02, 0.26, 0.62, 0.72, 0.32, 0.36, 0.78, 0.42, 0.08, 0.3, 1.02, 0.85, 0.14, 1.08, 0.85],
    [0.0, 0.08, 0.14, 0, 0.22, 0.4, 0.42, 0.26, 0.24, 0.5, 0.36, 0.08, 0.12, 0.62, 0.7, 0.02, 0.66, 0.7],
  ] },
  // a long stride through the air: knee drive, split, then the trailing knee comes through under the seat
  run: { t: [0, 0.2, 0.5, 0.78, 1], k: [
    [0.02, 0.08, 0.05, -0.2, -0.04, 1.05, 1.6, 0.2, -0.5, 0.14, 0.95, 0.03, -0.75, 0.28, 1.25, 1.1, 0.2, 1.5],
    [0.03, 0.08, 0.03, -0.22, -0.04, 1.34, 1.42, 0.25, -0.58, 0.5, 0.9, 0.04, -0.5, 0.5, 1.05, 1.3, 0.34, 1.2],
    [0.03, 0.1, 0.1, -0.08, 0.08, 1.16, 0.8, 0.25, -0.38, 1.05, 0.75, 0.05, -0.12, 0.98, 1.15, 0.72, 0.8, 1.5],
    [0.01, 0.08, 0.13, -0.04, 0.2, 0.78, 0.44, 0.1, 0.04, 1.5, 0.55, 0.05, -0.28, 0.76, 1.25, 0.55, 0.66, 1.55],
    [0.0, 0.07, 0.12, -0.12, 0.14, 0.5, 0.34, 0.08, 0.32, 1.66, 0.4, 0.04, -0.45, 0.46, 1.35, 0.62, 0.38, 1.5],
  ] },
  sprint: { t: [0, 0.2, 0.5, 0.78, 1], k: [
    [0.02, 0.12, 0.08, -0.26, -0.04, 1.25, 1.6, 0.2, -0.62, 0.12, 1.0, 0.03, -0.95, 0.3, 1.25, 1.35, 0.2, 1.45],
    [0.04, 0.12, 0.05, -0.28, -0.04, 1.6, 1.2, 0.2, -0.76, 0.45, 0.95, 0.05, -0.7, 0.6, 0.9, 1.6, 0.36, 1.0],
    [0.04, 0.15, 0.14, -0.12, 0.08, 1.4, 0.55, 0.15, -0.6, 1.05, 0.85, 0.06, -0.15, 1.02, 0.6, 1.05, 0.78, 0.65],
    [0.01, 0.12, 0.17, -0.04, 0.2, 0.98, 0.34, 0.0, -0.04, 1.62, 0.6, 0.05, -0.3, 0.9, 1.0, 0.6, 0.8, 1.1],
    [0.0, 0.09, 0.15, -0.14, 0.14, 0.58, 0.34, 0.02, 0.36, 1.8, 0.4, 0.04, -0.55, 0.5, 1.25, 0.75, 0.44, 1.3],
  ] },
} as const satisfies Record<string, KeySet>;
export const PLUNGE: readonly number[] = [0.02, 0.1, -0.05, 0, 0.3, 0.52, 0.75, 0.3, 0.16, 0.62, 0.45, 0.14, 0.6, 1.55, 0.45, 0.45, 1.6, 0.4];
