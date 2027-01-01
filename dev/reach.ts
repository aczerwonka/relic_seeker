// Dokąd gracz może dojść: liczy to promieniami fizyki, bez obrazu. Używa tego dev/holes.ts i test tests/unit/bypass.test.ts.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { ZoneId } from '../src/core/contracts';
import type { Session } from '../src/core/Session';
import { FENCE, Rays, type RayHit } from '../src/gameplay/Rays';

export type Cell = { x: number; y: number; z: number; edge: boolean; /** where she came from */ from?: Cell };

export class Reach {
  protected rays: Rays;
  cells: Cell[] = [];
  constructor(protected s: Session, readonly zone: ZoneId, protected step = 0.9) { this.rays = new Rays(s.ctx.scene); this.rays.mask |= FENCE; }
  protected hit(ax: number, ay: number, az: number, bx: number, by: number, bz: number): RayHit | null { return this.rays.cast(this.a.set(ax, ay, az), this.b.set(bx, by, bz)); }
  private a = new Vector3();
  private b = new Vector3();

  /** every place to stand: cells joined by walking, dropping, jumping, climbing and swimming. `only`: start from `extra` alone, not from every checkpoint and lever */
  flood(extra: number[][] = [], only = false): number {
    const w = this.s.world, st = this.step, seen = new Map<string, Cell>(), queue: Cell[] = [], limit = [[-90, 44], [36, 158], [150, 226], [218, 400], [400, 560], [580, 815], [822, 1056], [1064, 1400]][this.zone - 1];
    const key = (x: number, y: number, z: number) => `${Math.round(x / st)},${Math.round(z / st)},${Math.round(y / 1.2)}`;
    let from: Cell | undefined;
    const add = (x: number, y: number, z: number) => {
      if (z < limit[0] || z > limit[1]) return false;
      const at = this.fit(x, y, z);
      if (!at) return false;
      [x, z] = at;
      const k = key(x, y, z);
      if (seen.has(k)) return true;
      const c: Cell = { x, y, z, edge: false, from };
      seen.set(k, c); queue.push(c);
      return true;
    };
    const wet = (x: number, y: number, z: number) => w.waters.find((q) => x > q.minX && x < q.maxX && z > q.minZ && z < q.maxZ && y < q.y - 1.3 && y > q.bottom - 1);
    /** highest and lower floors in a column, from `from` down to `to` */
    const floors = (x: number, z: number, from: number, to: number): { y: number; grab: boolean }[] => {
      const out: { y: number; grab: boolean }[] = [];
      let y = from;
      for (let i = 0; i < 6 && y > to; i++) {
        const h = this.hit(x, y, z, x, to, z);
        if (!h) break;
        const top = h.point.y, up = h.normal.y, grab = !(h.body?.transformNode.metadata as { noGrab?: boolean } | null)?.noGrab;
        const q = wet(x, top, z);
        if (q) { if (!out.length) out.push({ y: q.y - 1.35, grab: true }); break; } // the bed of a pool
        if (up > 0.64 && !this.hit(x, top + 0.1, z, x, top + 1.0, z)) out.push({ y: top, grab });
        y = top - 0.35;
      }
      return out;
    };
    const seeds = only ? extra : [this.s.player.feet.asArray(), ...w.checkpoints.filter((c) => c.zone === this.zone).map((c) => c.at.asArray()), ...w.interactables.filter((c) => c.zone === this.zone).map((c) => [c.at.x, c.at.y + 0.6, c.at.z - 1]), ...w.vines.filter((v) => v.z > limit[0] && v.z < limit[1]).map((v) => [v.x - v.nx * 0.8, v.y1 + 1, v.z - v.nz * 0.8]), ...extra];
    for (const [x, y, z] of seeds) { const f = floors(x, z, y + 0.6, y - 4)[0]; if (f) add(x, f.y, z); }
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.71, 0.71], [-0.71, 0.71], [0.71, -0.71], [-0.71, -0.71]];
    while (queue.length && seen.size < 30000) {
      const c = (from = queue.pop()!), swim = !!wet(c.x, c.y - 0.1, c.z);
      let near = 0;
      const reach = (dx: number, dz: number, d: number, jump: boolean): boolean => {
        const x = c.x + dx * d, z = c.z + dz * d, top = swim ? 1.35 + 1.9 : jump ? 1.2 : 3.2;
        let any = false;
        const ceil = this.hit(c.x, c.y + 0.5, c.z, c.x, c.y + top + 1, c.z), room = ceil ? ceil.point.y - c.y : 9;
        for (const f of floors(x, z, c.y + Math.min(top, room - 0.4) + 0.1, c.y - 13)) {
          const dy = f.y - c.y;
          if (dy > 1.3 && !f.grab) continue;
          const m = Math.max(f.y, c.y) + (jump ? 1 : 0.6);
          if (m - c.y > room) continue;
          if (this.hit(c.x, m, c.z, x, m, z)) continue;
          if (this.hit(x, m, z, x, f.y + 0.06, z)) continue;
          add(x, f.y, z);
          if (Math.abs(dy) < 0.8) any = true;
        }
        return any;
      };
      for (const [dx, dz] of DIRS.slice(0, 4)) if (reach(dx, dz, st, false)) near++;
      if (near < 4) { c.edge = true; if (!swim) for (const [dx, dz] of DIRS) for (const d of [2, 2.9, 3.8]) reach(dx, dz, d, true); }
    }
    this.cells = [...seen.values()];
    return this.cells.length;
  }

  /** the nearest place where a body 0.6 m wide fits, null when there is none */
  protected fit(x: number, y: number, z: number): [number, number] | null {
    const R = 0.36;
    for (let n = 0; n < 4; n++) {
      let ok = true;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) for (const h of [0.5, 0.9]) {
        const q = this.hit(x, y + h, z, x + dx * R, y + h, z + dz * R), d = q ? q.distance : this.hit(x + dx * R, y + h, z + dz * R, x, y + h, z) ? 0 : R;
        if (d > R - 0.02) continue;
        x -= dx * (R - d); z -= dz * (R - d); ok = false;
      }
      if (ok) return [x, z];
    }
    return null;
  }
}
