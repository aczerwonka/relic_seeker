// The tunnels between the stages of the sanctuary. Only one stage is in memory at a time, so each tunnel is built by both of its
// neighbours: the floor stays under her feet while the stage behind her goes and the next one comes.
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import type { ZoneId } from '../core/contracts';
import type { LevelKit } from './LevelKit';

/** What closes the far end: a few veils one behind the other, so that the tunnel fades away, and a wall for body and camera.
 * Seen only when looking that way: the camera may stand among them. dir = the way out, +1 north */
function veil(k: LevelKit, z: number, dir: 1 | -1, y: number, w: number, h: number, [low, high]: readonly [Color3, Color3], layers = 4): void {
  if (k.world.fixed.includes((k.zone + dir) as ZoneId)) return;
  for (let i = 0; i < layers; i++) {
    const m = new StandardMaterial(`veil${i}`, k.g.ctx.scene), p = CreatePlane('veil', { width: w, height: h }, k.g.ctx.scene);
    p.setVerticesData(VertexBuffer.ColorKind, [low, low, high, high].flatMap((c) => [c.r, c.g, c.b, 1]));
    m.emissiveColor = Color3.White(); m.disableLighting = true; m.fogEnabled = false; m.alpha = i ? 0.45 : 1;
    p.material = m;
    k.put(p, 0, y + h / 2, z - dir * i * 0.9, dir > 0 ? 0 : Math.PI, { live: true, shadow: false });
    p.receiveShadows = false;
  }
  k.wall(0, y + h / 2, z + dir * 0.8, w, h, 1.4);
}
const plain = (c: Color3) => [c, c] as const, NIGHT = plain(new Color3(0.006, 0.012, 0.016)), DUSK = plain(new Color3(0.05, 0.036, 0.02));
/** warm haze over the ground, sky above */
const DAY = [new Color3(1, 0.88, 0.62), new Color3(0.66, 0.84, 1)] as const;

/** courtyard and caves: a landing behind the gate, then stairs down */
export function passage12(k: LevelKit): void {
  const P = k.g.props, F = -6;
  k.put(P.tunnel({ width: 7, height: 9.6, length: 4, mat: 'sandstone', seed: 3 }), 0, 1, 38);
  k.slab(0, 1, 39.5, 8, 2, 5, { mat: 'paving' });
  k.stairs(0, 1, 42, 7, 13, F, 0, 'wetStone');
  k.put(P.tunnel({ width: 7.4, height: 15, length: 14, mat: 'caveRock', seed: 5 }), 0, F - 1, 41.5);
  for (const s of [-1, 1]) k.wall(s * 4.4, 0, 46, 1.6, 22, 17);
  k.wall(0, 11.5, 46, 10, 2, 17);
  if (k.zone === 1) veil(k, 52.4, 1, F - 1, 9.6, 17, NIGHT); else veil(k, 38.1, -1, 1, 8.4, 11, DAY);
}
/** caves and hall: a straight corridor behind the grate */
export function passage23(k: LevelKit): void {
  const P = k.g.props;
  k.slab(0, 0, 156.85, 7, 2, 13.3, { mat: 'wetStone' });
  k.put(P.tunnel({ width: 6, height: 7, length: 16, mat: 'templeStone', seed: 8 }), 0, 0, 149.6);
  for (const s of [-1, 1]) k.wall(s * 3.6, 4, 157.4, 1.6, 12, 16);
  k.wall(0, 7.8, 157.4, 8, 1.4, 16);
  for (const s of [-1, 1]) k.fire(s * 2.6, 2.4, 157, 0.12, true, false);
  if (k.zone === 2) veil(k, 163.4, 1, 0, 7.4, 8.6, DUSK); else veil(k, 150.2, -1, 0, 7.4, 8.6, NIGHT);
}
/** hall and city in the sky: a corridor behind the gate; on the far side that gate stands shut (see zone 4) */
export function passage34(k: LevelKit): void {
  const P = k.g.props;
  k.slab(0, 0, 224.25, 9, 2, 15.5, { mat: 'templeFloor' });
  k.put(P.tunnel({ width: 6, height: 7, length: 14.2, mat: 'templeStone', seed: 14 }), 0, 0, 217.4);
  for (const s of [-1, 1]) k.wall(s * 3.6, 4, 224.6, 1.6, 12, 14.6);
  k.wall(0, 7.8, 224.6, 8, 1.4, 14.6);
  if (k.zone === 3) veil(k, 231.4, 1, 0, 7.4, 8.6, DAY); else veil(k, 216.9, -1, 0, 7.4, 8.6, NIGHT, 1);
}
