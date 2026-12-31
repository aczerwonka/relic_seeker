import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

/** side = one hand, legs swing past; kong = two hands, legs tucked between them; step = up with one foot; mantle = hands, then a foot */
export type VaultKind = 'side' | 'kong' | 'step' | 'mantle';
/** what the rays found in front of a running body; heights relative to its feet */
export interface Obstacle {
  height: number; depth: number; speed: number;
  /** floor on the far side, null when there is none to land on */
  behind: number | null;
  /** nothing in the way right above the top, up to the landing place */
  over: boolean;
  /** room to stand on the top */
  stand: boolean;
}
export const VAULT = { low: 0.45, high: 1.22, minSpeed: 2.6, sideDepth: 0.95, sideHigh: 1.1, kongDepth: 1.9, kongSpeed: 4, stepHigh: 0.78, standDepth: 0.55 } as const;

export function chooseVault(o: Obstacle): VaultKind | null {
  if (o.height < VAULT.low || o.height > VAULT.high || o.speed < VAULT.minSpeed) return null;
  const across = o.over && o.behind !== null && o.behind < Math.min(0.4, o.height - 0.3);
  if (across && o.depth <= VAULT.sideDepth && o.height <= VAULT.sideHigh) return 'side';
  if (across && o.depth <= VAULT.kongDepth && o.height >= 0.6 && o.speed >= VAULT.kongSpeed) return 'kong';
  if (!o.stand || o.depth < VAULT.standDepth) return null;
  return o.height <= VAULT.stepHigh ? 'step' : 'mantle';
}

/** a vault in progress: the root follows a fixed curve, hands and feet are pinned to `edge` */
export interface VaultMove {
  kind: VaultKind;
  /** hand that carries: 1 right, -1 left */
  side: 1 | -1;
  t: number; seconds: number;
  /** near edge of the top on the line of travel, and the heading */
  edge: Vector3; dx: number; dz: number; depth: number;
  from: Vector3; to: Vector3;
  /** highest point of the root and where on the way it is (0..1) */
  crest: number; at: number;
  /** speed at both ends */
  v0: number; v1: number;
  /** ends above a lower floor and goes on falling */
  air: boolean;
}
/** place of the root at t = 0..1: speed is continuous at both ends, up like a jump, down like a fall */
export function vaultPath(m: VaultMove, t: number, out: Vector3): number {
  const len = Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z) || 1e-6, a = Math.min(2.4, (m.v0 * m.seconds) / len), b = Math.min(2.4, (m.v1 * m.seconds) / len), t2 = t * t, t3 = t2 * t;
  const s = Math.max(0, Math.min(1, (t3 - 2 * t2 + t) * a + 3 * t2 - 2 * t3 + (t3 - t2) * b));
  const y = s < m.at ? m.from.y + (m.crest - m.from.y) * Math.sin((Math.PI / 2) * (s / m.at)) : m.to.y + (m.crest - m.to.y) * Math.cos((Math.PI / 2) * ((s - m.at) / Math.max(1e-6, 1 - m.at)));
  out.set(m.from.x + (m.to.x - m.from.x) * s, y, m.from.z + (m.to.z - m.from.z) * s);
  return s;
}
