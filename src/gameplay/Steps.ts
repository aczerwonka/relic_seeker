// Stairs are a smooth ramp for the capsule and real steps for the eye. This describes the steps, so that feet can be put on them.

/** a flight that starts at (x, z) and runs along (sx, sz): `rise` per step (negative = down), `tread` deep, `n` steps, `half` wide each way */
export interface StairRun { x: number; z: number; sx: number; sz: number; y0: number; rise: number; tread: number; n: number; half: number }
/** place for a foot: height of the floor and the way to move the foot so that all of the sole is on it */
export interface Foothold { y: number; dx: number; dz: number }

/** blocks overlap by this much on both sides, the higher one wins */
const LIP = 0.03;
/** sole ahead of and behind the ankle, half of its width */
const TOE = 0.18, HEEL = -0.075, SIDE = 0.045;

/** step under a point `d` metres along the run: -1 = floor before the flight, n = floor after it */
export const stepAt = (s: StairRun, d: number): number => Math.max(-1, Math.min(s.n, Math.floor((d + (s.rise > 0 ? LIP : -LIP)) / s.tread)));
export const stepTop = (s: StairRun, i: number): number => s.y0 + s.rise * (s.rise > 0 ? Math.max(0, Math.min(s.n, i + 1)) : Math.max(0, Math.min(s.n, i)));
/** distance along the flight, NaN away from it */
export function alongStairs(s: StairRun, x: number, z: number, before = 0.7): number {
  const px = x - s.x, pz = z - s.z, d = px * s.sx + pz * s.sz;
  return Math.abs(px * s.sz - pz * s.sx) > s.half || d < -before || d > s.n * s.tread + before ? NaN : d;
}
/** nearest spot where a foot with this heading fits on one step */
export function foothold(s: StairRun, x: number, z: number, yaw: number, out: Foothold): boolean {
  const d = alongStairs(s, x, z);
  if (Number.isNaN(d)) return false;
  const c = Math.sin(yaw) * s.sx + Math.cos(yaw) * s.sz, w = SIDE * Math.sqrt(Math.max(0, 1 - c * c)), lo = Math.min(TOE * c, HEEL * c) - w, hi = Math.max(TOE * c, HEEL * c) + w;
  const i = stepAt(s, d + (lo + hi) / 2), lip = s.rise > 0 ? -LIP : LIP;
  // the floors at both ends are as wide as they come; one of them is level with the last step next to it
  const a = i < 0 || (s.rise < 0 && i === 0) ? -Infinity : i * s.tread + lip, b = i >= s.n || (s.rise > 0 && i === s.n - 1) ? Infinity : (i + 1) * s.tread + lip;
  const min = a + 0.012 - lo, max = b - 0.012 - hi, to = min > max ? (min + max) / 2 : Math.max(min, Math.min(max, d));
  out.y = stepTop(s, i); out.dx = s.sx * (to - d); out.dz = s.sz * (to - d);
  return true;
}
