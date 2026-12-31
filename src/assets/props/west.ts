import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Material } from '@babylonjs/core/Materials/material';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { MaterialLibrary } from '../../core/contracts';
import { Kit, lerp, rng, type Geo } from '../Geometry';
import type { PropPart } from '../PropsBuilder';
import { shard } from './mechanisms';
import { rock } from './nature';
import { stone, vary } from './stone';
import { TONES } from './wild';

const TAU = Math.PI * 2;

/** things of zones 1 and 2: sluice wheel, sun disc, signs of the day, turntables, ringing crystals */
export class WestProps {
  private private = 0;
  constructor(private readonly scene: Scene, private readonly mats: MaterialLibrary) {}
  private part(name: string, fill: (k: Kit) => void, parent: TransformNode | null = null, tones = false): PropPart {
    const root = new TransformNode(name, this.scene), k = new Kit(this.scene, this.mats);
    root.parent = parent;
    if (tones) k.tones = TONES;
    fill(k);
    return { root, meshes: k.flush(name, root) };
  }

  /** bronze hand wheel on a stone stand, turned towards -z; hub 1.15 m high */
  sluiceWheel(): PropPart & { setT(t: number): void } {
    const base = this.part('sluice', (k) => {
      const g = k.g('sandstone'), b = k.g('bronze'), r = rng(5);
      g.push(0, 0.12, 0.1); stone(g, 1.1, 0.24, 0.9, r, { cap: 160, ao: 0.4 }); g.pop();
      g.push(0, 0.78, 0.2); stone(g, 0.62, 1.1, 0.5, r, { cap: 200 }); g.pop();
      g.push(0, 1.4, 0.2); stone(g, 0.78, 0.16, 0.64, r); g.pop();
      b.push(0, 1.05, 0, Math.PI / 2).begin(40).lathe([[0.17, -0.12], [0.17, 0.02], [0.1, 0.05], [0.055, 0.06], [0.055, 0.24]], 14).pop();
      // toothed rod going down into the masonry
      b.push(0.42, 0.75, 0.12).begin(30).box(0.09, 1.5, 0.07, { bevel: 0.01 }).pop();
      for (let i = 0; i < 9; i++) b.push(0.42, 0.18 + i * 0.15, 0.07).begin(30).box(0.09, 0.06, 0.05, { bevel: 0.01 }).pop();
    }, null, true);
    const wheel = this.part('sluiceWheel', (k) => {
      const b = k.g('bronze'), w = k.g('wood');
      const ring: [number, number, number][] = [];
      for (let i = 0; i <= 28; i++) { const a = ((i % 28) / 28) * TAU; ring.push([Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0]); }
      b.begin(60).tube(ring, 0.034, 8, false);
      b.push(0, 0, 0, Math.PI / 2).begin(40).lathe([[0, -0.07], [0.1, -0.07], [0.12, 0], [0.1, 0.07], [0, 0.07]], 14).pop();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        b.push(0, 0, 0, 0, 0, -a).begin(50).lathe([[0.028, 0.08], [0.02, 0.28], [0.028, 0.48]], 7).pop();
        w.push(Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0, 0, 0, -a).tint(0.7).begin(50).lathe([[0.03, 0.02], [0.04, 0.09], [0.03, 0.19], [0, 0.21]], 8).pop();
      }
    }, base.root);
    wheel.root.position.set(0, 1.05, -0.2);
    const setT = (t: number): void => { wheel.root.rotation.z = -t * TAU * 1.5; };
    return { root: base.root, meshes: [...base.meshes, ...wheel.meshes], setT };
  }

  private disc(g: Geo, R: number): void {
    g.begin(35).lathe([[0, -0.03], [R * 0.62, -0.035], [R * 0.66, 0], [R * 0.62, 0.035], [R * 0.52, 0.03], [R * 0.48, 0.012], [R * 0.36, 0.012], [R * 0.32, 0.04], [0, 0.07]], 32);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU, l = i % 2 ? 0.82 : 1, w = R * 0.075;
      g.push(0, 0, 0, 0, a).push(0, -0.018, 0, -Math.PI / 2).begin(25).prism([[w, -R * 0.6], [-w, -R * 0.6], [0, -R * l]], 0.036, 0.012, 0.01).pop().pop();
    }
  }
  /** the key of the gate: a golden sun as wide as a shield, lying flat with its axis on y */
  sunDisc(radius = 0.42): PropPart {
    return this.part('sunDisc', (k) => { this.disc(k.g('gold'), radius); k.g(this.mats.crystal(new Color3(1, 0.42, 0.06), 0.9) as Material).push(0, 0.055, 0).begin(50).lathe([[radius * 0.2, 0], [radius * 0.15, 0.04], [0, 0.055]], 14).pop(); });
  }

  /** dawn (0), noon (1), dusk (2) as inlaid gold: a sun over, high above or under a horizon. Lies in the xy plane, seen from -z, fits a 2 m circle times `size` */
  private sign(k: Kit, kind: number, size: number): void {
    // smouldering inlay: has to be legible in the dark crypt
    const g = k.g(this.mats.crystal(new Color3(1, 0.5, 0.1), 0.42) as Material).push(0, 0, 0, 0, Math.PI, 0, size);
    const y0 = kind === 1 ? 0.12 : -0.3, half = kind !== 1;
    if (kind < 2) { // sun above the line
      const n = half ? 16 : 32, a0 = half ? -Math.PI / 2 : 0, a1 = half ? Math.PI / 2 : TAU, pts: [number, number][] = [];
      for (let i = 0; i <= n - (half ? 0 : 1); i++) { const a = lerp(a0, a1, i / n); pts.push([-Math.sin(a) * 0.36, Math.cos(a) * 0.36]); }
      g.push(0, y0, 0).begin(25).prism(pts, 0.05, 0.015, 0.03).pop();
    } else {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 16; i++) { const a = lerp(Math.PI / 2, Math.PI * 1.5, i / 16); pts.push([-Math.sin(a) * 0.36, Math.cos(a) * 0.36]); }
      g.push(0, 0.3, 0).begin(25).prism(pts, 0.05, 0.015, 0.03).pop();
    }
    const c = kind === 1 ? 0.12 : kind === 0 ? -0.3 : 0.3;
    for (let i = 0; i < (kind === 1 ? 12 : 7); i++) {
      const a = kind === 1 ? (i / 12) * TAU : lerp(-1.25, 1.25, i / 6) + (kind === 2 ? Math.PI : 0), w = 0.055;
      g.push(0, c, 0, 0, 0, a).begin(25).prism([[-w, 0.46], [w, 0.46], [0, kind === 1 ? 0.72 : 0.78]], 0.04, 0.012).pop();
    }
    if (half) g.push(0, kind === 0 ? -0.38 : 0.38, 0.02).begin(30).box(1.5, 0.07, 0.04, { bevel: 0.01, ao: 0 }).pop();
    else g.push(0, -0.76, 0.02).begin(30).box(1.1, 0.07, 0.04, { bevel: 0.01, ao: 0 }).pop();
    g.pop();
  }
  /** round slab with a sign of the day, on a wall facing -z */
  daySign(kind: number, size = 0.6): PropPart {
    return this.part('daySign', (k) => {
      const g = k.g('sandstone');
      g.push(0, 0, 0, -Math.PI / 2); vary(g, rng(kind + 3), 0.4); g.begin(35).lathe([[1.12 * size, -0.2], [1.12 * size, 0.02], [1.04 * size, 0.07], [0.98 * size, 0.07], [0.94 * size, 0.02], [0, 0.02]], 36); g.pop();
      this.sign(k, kind, size);
    }, null, true);
  }
  /** floor mosaic: the three signs lie on the sides where the sun stands at that hour (east, south, west), top at y = 0 */
  sunFloor(radius: number): PropPart {
    return this.part('sunFloor', (k) => {
      const g = k.g('wetStone'), au = k.g('gold');
      g.tint(0.9).begin(20).lathe([[radius, -0.12], [radius, 0], [radius * 0.93, 0.012], [0, 0.012]], 48, { planar: true });
      for (const r of [0.97, 0.45]) au.begin(40).lathe([[radius * r, 0], [radius * r - 0.01, 0.024], [radius * r - 0.07, 0.024], [radius * r - 0.08, 0]], 64);
      for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, l = i % 2 ? 0.05 : 0.09; au.push(Math.sin(a) * radius * 0.87, 0.012, Math.cos(a) * radius * 0.87, 0, a).begin(20).box(0.04, 0.02, radius * l, { bevel: 0.006, ao: 0 }).pop(); }
      // read from the centre: the foot of every sign points inwards
      const pale = k.g('sandstone');
      for (const [kind, a] of [[0, Math.PI / 2], [1, Math.PI], [2, -Math.PI / 2]] as const) {
        const x = Math.sin(a) * radius * 0.66, z = Math.cos(a) * radius * 0.66;
        pale.push(x, 0, z).tint(1.1).begin(30).lathe([[radius * 0.29, 0], [radius * 0.285, 0.03], [0, 0.03]], 28, { planar: true }).pop();
        // the signs are drawn round the origin of their own geometry
        const ink = k.g(this.mats.crystal(new Color3(1, 0.5, 0.1), 0.42) as Material).push(x, 0.026, z, 0, a).push(0, 0, 0, Math.PI / 2);
        this.sign(k, kind, radius * 0.27);
        ink.pop().pop();
      }
    }, null, true);
  }
  /** round drum under a guardian, top at y = height */
  turntable(radius: number, height: number): PropPart {
    return this.part('turntable', (k) => {
      const g = k.g('wetStone'), b = k.g('bronze');
      vary(g, rng(9), 0.6).begin(35).lathe([[radius * 1.12, 0], [radius * 1.12, height * 0.3], [radius, height * 0.4], [radius, height * 0.86], [radius * 0.96, height], [0, height]], 32, { planar: true });
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; b.push(Math.sin(a) * radius, height * 0.62, Math.cos(a) * radius, 0, a).begin(40).box(0.12, height * 0.3, 0.1, { bevel: 0.015 }).pop(); }
    }, null, true);
  }

  /** tall ringing crystal grown out of a boulder; about 2.2 x size high, `at` = height of its heart. ring(1) = full light */
  echoCrystal(color: Color3, size: number, seed: number): PropPart & { heart: number; ring(v: number): void } {
    // the odd glow value keys a private material, so that every crystal can flash alone
    const mat = this.mats.crystal(color, 0.5 + 1e-4 * ++this.private) as Material & { emissiveIntensity: number }, heart = size * 1.25;
    const p = this.part('echoCrystal', (k) => {
      const r = rng(seed), g = k.g(mat);
      k.g('caveRock').push(0, size * 0.18, 0); rock(k.g('caveRock'), { w: size * 1.7, h: size * 0.75, d: size * 1.6, seed }); k.g('caveRock').pop();
      g.push(0, heart, 0); shard(g, size * 0.3, size * 1.9, seed); g.pop();
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + r() * 0.5, l = lerp(0.6, 1.2, r()) * size;
        g.push(Math.sin(a) * size * 0.42, size * 0.42 + l * 0.35, Math.cos(a) * size * 0.42, 0, a).push(0, 0, 0, lerp(0.3, 0.75, r())); shard(g, l * 0.14, l, seed + i); g.pop().pop();
      }
    });
    const ring = (v: number): void => { mat.emissiveIntensity = 0.55 + 5 * v; };
    ring(0);
    return { ...p, heart, ring };
  }
  /** what one listens to: a low round table of dark stone with golden waves around a small crystal; top 0.9 m */
  listeningStone(): PropPart & { ring(v: number): void } {
    const mat = this.mats.crystal(new Color3(0.9, 0.85, 0.7), 0.6 + 1e-4 * ++this.private) as Material & { emissiveIntensity: number };
    const p = this.part('listeningStone', (k) => {
      const g = k.g('wetStone'), au = k.g('gold');
      vary(g, rng(4), 0.5).begin(32).lathe([[0.95, 0], [0.95, 0.12], [0.6, 0.2], [0.48, 0.5], [0.62, 0.74], [0.8, 0.8], [0.8, 0.9], [0.72, 0.92], [0, 0.92]], 32, { planar: true });
      for (const r of [0.68, 0.52, 0.36]) au.begin(40).lathe([[r, 0.915], [r - 0.012, 0.94], [r - 0.035, 0.94], [r - 0.047, 0.915]], 40);
      const c = k.g(mat).push(0, 1.12, 0); shard(c, 0.1, 0.44, 3); c.pop();
    }, null, true);
    const ring = (v: number): void => { mat.emissiveIntensity = 0.5 + 3.5 * v; };
    ring(0);
    return { ...p, ring };
  }
  /** six-sided crystal plate to stand on, top at y = 0, root of crystal below */
  crystalStep(color: Color3, radius: number, seed: number): PropPart {
    return this.part('crystalStep', (k) => {
      const g = k.g(this.mats.crystal(color, 0.34) as Material), r = rng(seed), R = radius;
      g.tint(0.9).begin(12).lathe([[0, -1.7 - r() * 0.8], [R * 0.34, -0.9], [R * 0.86, -0.32], [R, -0.1], [R * 0.95, 0], [0, 0]], 6, { planar: true });
      for (let i = 0; i < 5; i++) { const a = i * 1.26 + r(), l = 0.5 + r() * 0.8; g.push(Math.sin(a) * R * 0.55, -0.45, Math.cos(a) * R * 0.55, 0, a).push(0, 0, 0, Math.PI - 0.35); shard(g, l * 0.16, l, seed + i); g.pop().pop(); }
    });
  }
}
