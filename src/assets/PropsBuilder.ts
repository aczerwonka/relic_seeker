import { TIERS } from '../core/Tiers';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { Ctx, MaterialLibrary, MatName } from '../core/contracts';
import { Geo, Kit, clamp, lerp, noise3, rng, smooth } from './Geometry';
import * as stone from './props/stone';
import * as sun from './props/sun';
import * as nature from './props/nature';
import * as wild from './props/wild';
import * as aztec from './props/aztec';
import * as mech from './props/mechanisms';
import { rotunda } from './props/rotunda';
import { ARTIFACTS, RELIC, type Gems } from './props/treasures';
import { BeastFactory } from './beasts/BeastModel';
import { Geo as SolidGeo, block as solidBlock, mat4 } from './NinaSculpt';
import { WindPlugin } from './props/wind';

export { mergeByMaterial } from './Geometry';

export interface PropPart { root: TransformNode; meshes: Mesh[] }
export interface BlockOpts { mat: MatName; seed?: number; bevel?: number; wear?: number; moss?: number; /** crumbled skyline 0..1 (decorative walls only) */ ruin?: number; faces?: string; /** average stone height */ course?: number }
export interface ColumnOpts { height: number; radius: number; mat: MatName; broken?: boolean; seed?: number }
/** height = clear height under the keystone; thickness = pier width and voussoir ring height (total height = height + thickness) */
export interface ArchOpts { span: number; height: number; depth: number; thickness: number; mat: MatName; seed?: number }
export interface RockOpts { w: number; h: number; d: number; mat: MatName; seed: number; flatTop?: boolean; /** upper limit of detail for distant rock */ quads?: number }
export interface CliffOpts { width: number; height: number; depth: number; mat: MatName; seed: number }
export interface CaveOpts {
  width: number; depth: number; height: number; seed: number;
  /** the width x depth box stays free of rock up to this height above the origin, default 3 */
  clear?: number;
  holes: { x: number; z: number; r: number }[];
  /** at = position along the wall (x for n/s, z for e/w); n = +z, s = -z, e = +x, w = -x; base = sill height above the origin, default 0 */
  doors: { side: 'n' | 's' | 'e' | 'w'; at: number; width: number; height: number; base?: number }[];
}
export interface TunnelOpts { width: number; height: number; length: number; mat: MatName; seed: number }
/** oculus = radius of the opening; door angle 0 = +Z, clockwise from above, in radians (values beyond +-2 PI are read as degrees); top of the dome = wallHeight + domeHeight */
export interface RotundaOpts { radius: number; wallHeight: number; domeHeight: number; oculus: number; seed: number; doors: { angle: number; width: number; height: number }[]; breach?: { angle: number; half: number; sill: number } }
export interface VinesOpts { width: number; length: number; count: number; seed: number }
export interface FoliageOpts { width: number; depth: number; count: number; seed: number; kind: 'grass' | 'fern' | 'mixed'; /** local height of the ground; NaN = nothing grows */ ground?: (x: number, z: number) => number }
export interface RubbleOpts { width: number; depth: number; count: number; seed: number; mat: MatName }

export interface GearOpts { radius: number; thickness: number; teeth: number; mat: MatName }

type Setter = PropPart & { setT(t: number): void };
type Opener = PropPart & { setOpen(t: number): void };
type Breakable = PropPart & { setBroken(b: boolean): void };
type Fired = PropPart & { fireY: number };
type Animated = PropPart & { update(dt: number): void };

const CARVED = new Set(['column', 'arch', 'statue', 'altar', 'pedestal', 'checkpoint', 'collapseTile', 'gear', 'pushBlock', 'counterweight']);

/** All decorative and interactive models. See docs/CONTRACTS.md, "Props API". */
export class Props {
  private readonly glass: PBRMaterial;
  private readonly gems: Gems;
  private charges = 0;
  /** wild animals */
  readonly beasts: BeastFactory;
  private kitPaint: PBRMaterial | null = null;

  constructor(private readonly ctx: Ctx, private readonly mats: MaterialLibrary) {
    const g = (this.glass = new PBRMaterial('mirrorGlass', ctx.scene));
    g.maxSimultaneousLights = 8;
    g.metallic = 1;
    g.roughness = 0.04;
    g.albedoColor = new Color3(0.93, 0.9, 0.82);
    this.gems = {
      ruby: mats.crystal(new Color3(0.75, 0.02, 0.03), 0.35), lapis: mats.crystal(new Color3(0.02, 0.1, 0.62), 0.3),
      emerald: mats.crystal(new Color3(0.01, 0.42, 0.13), 0.35), amber: mats.crystal(new Color3(1, 0.42, 0.06), 0.6),
    };
    this.beasts = new BeastFactory(ctx);
    if (!ctx.headless) {
      const leaf = mats.get('leaf');
      if (!leaf.pluginManager?.getPlugin(WindPlugin.NAME)) new WindPlugin(leaf);
    }
  }

  private node(name: string, parent: TransformNode | null = null): TransformNode {
    const n = new TransformNode(name, this.ctx.scene);
    n.parent = parent;
    return n;
  }
  private part(name: string, fill: (k: Kit) => void, parent: TransformNode | null = null): PropPart {
    const root = this.node(name, parent), k = new Kit(this.ctx.scene, this.mats);
    if (CARVED.has(name)) k.tones = wild.TONES;
    fill(k);
    return { root, meshes: k.flush(name, root) };
  }
  private one(name: string, fill: (k: Kit) => void): Mesh {
    const k = new Kit(this.ctx.scene, this.mats);
    if (name === 'rubble') k.tones = wild.TONES;
    fill(k);
    return k.flush(name)[0];
  }

  /** field case with a green cross, standing on the ground */
  medkit(): Mesh {
    const m = (this.kitPaint ??= Object.assign(new PBRMaterial('medkit', this.ctx.scene), { metallic: 0, roughness: 0.55, maxSimultaneousLights: 8 })), g = new SolidGeo(), w = [[0, 1]] as const;
    const box = (x: number, y: number, z: number, a: number, b: number, c: number, col: readonly [number, number, number], r = 0.012): void => solidBlock(g, mat4([x, y, z]), [a, b, c], r, col, w, [0.5, 0.5]);
    box(0, 0.13, 0, 0.2, 0.13, 0.085, [0.72, 0.7, 0.62], 0.03); box(0, 0.165, 0, 0.204, 0.006, 0.089, [0.2, 0.19, 0.16], 0.003);
    for (const s of [1, -1]) { box(0, 0.12, s * 0.088, 0.062, 0.02, 0.004, [0.02, 0.36, 0.1], 0.002); box(0, 0.12, s * 0.088, 0.02, 0.062, 0.004, [0.02, 0.36, 0.1], 0.002); box(s * 0.13, 0.17, 0.09, 0.016, 0.024, 0.006, [0.35, 0.3, 0.2], 0.003); box(s * 0.065, 0.28, 0, 0.009, 0.022, 0.012, [0.16, 0.1, 0.06], 0.004); }
    box(0, 0.302, 0, 0.074, 0.009, 0.013, [0.16, 0.1, 0.06], 0.005);
    return g.toMesh('medkit', this.ctx, m);
  }

  // ───────────── static ─────────────
  /** large blocks become real masonry or sculpted rock with the same envelope */
  block(w: number, h: number, d: number, o: BlockOpts): PropPart | Mesh {
    const seed = o.seed ?? Math.round(w * 131 + h * 717 + d * 1931), side = Math.max(w, d), floor = Math.min(w, d) > 11;
    if ((o.mat === 'caveRock' || o.mat === 'cliff') && side > 2 && h > 1) return this.one('ledge', k => wild.crag(k.g(o.mat), { w, h, d, seed, ledge: true, green: o.mat === 'cliff' ? 1 : 0 }));
    if (wild.TONES[o.mat] && h >= 2 && side >= 1.5 && !floor) return this.part('ruinWall', k => wild.ruinWall(k, { w, h, d, mat: o.mat, seed, moss: o.moss ?? (o.mat === 'mossStone' ? 0.7 : o.mat === 'sandstone' ? 0.2 : 0), ruin: o.ruin, faces: o.faces, course: o.course }));
    return this.one('block', k => stone.block(k, w, h, d, o));
  }
  crystalCluster(o: { size: number; color: Color3; seed: number }): PropPart {
    return this.part('crystals', k => {
      const r = rng(o.seed), m = this.mats.crystal(o.color, 0.42), g = k.g(m as Material);
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4 + r(), t = i / 8, L = o.size * lerp(1.1, 0.4, t) * lerp(0.8, 1.15, r()), w = L * 0.13;
        g.push(Math.sin(a) * o.size * 0.34 * t, -0.08, Math.cos(a) * o.size * 0.34 * t, lerp(0.05, 0.75, t), a, 0).tint(0.8 + r() * 0.3).begin(12);
        g.lathe([[w * 0.8, 0], [w, L * 0.25], [w * 0.92, L * 0.78], [0, L]], 6).pop();
      }
    });
  }
  tree(o: { height: number; seed: number; spread?: number; lean?: number; roots?: number }): PropPart { return this.part('tree', k => wild.tree(k, o)); }
  palm(o: { height: number; seed: number; lean?: number }): PropPart { return this.part('palm', k => wild.palm(k, o)); }
  bush(o: { size: number; seed: number }): PropPart { return this.part('bush', k => wild.bush(k, o)); }
  /** world space height field */
  terrain(o: wild.TerrainSpec & { mat: MatName }): Mesh { return this.one('terrain', k => wild.terrain(k.g(o.mat), o)); }
  /** jungle seen from outside: a crown of leaves on every dome of a dark carpet */
  canopy(o: wild.CanopySpec): PropPart {
    const root = this.node('canopy'), base = this.one('canopy', k => wild.canopy(k.g('moss'), o)), meshes = [base];
    base.parent = root;
    if (this.ctx.headless) return { root, meshes };
    const near = o.step < 2, tier = TIERS[this.ctx.quality], n = Math.round((near ? 24 : 9) * lerp(0.45, 1, Math.min(1, tier.grass))), S = (near ? 32 : 64) * (this.ctx.plain ? 3 : 1), bins = new Map<string, { m: number[]; c: number[] }>();
    wild.crowns(o, (x, y, z, size, tone, turn) => {
      const key = `${Math.floor(x / S)},${Math.floor(z / S)}`, b = bins.get(key) ?? { m: [], c: [] }, l = lerp(0.62, 1.12, tone), c = Math.cos(turn) * size, s = Math.sin(turn) * size;
      bins.set(key, b);
      b.m.push(c, 0, -s, 0, 0, size * lerp(0.85, 1.3, tone), 0, 0, s, 0, c, 0, x, y, z, 1);
      b.c.push(l * lerp(0.82, 1.2, (tone * 7) % 1), l, l * lerp(0.6, 0.95, (tone * 13) % 1), 1);
    });
    let i = 0;
    const shapes = [0, 1].map(q => this.one('crowns', k => wild.crown(k.g('leaf'), [0, 0, 0], 1, n, rng(61 + q), 0.8)));
    for (const b of bins.values()) {
      const q = i++, m = q < 2 ? shapes[q] : shapes[q % 2].clone(`crowns${q}`, null)!;
      m.makeGeometryUnique();
      m.thinInstanceSetBuffer('matrix', new Float32Array(b.m), 16, true);
      m.thinInstanceSetBuffer('color', new Float32Array(b.c), 4, true);
      m.thinInstanceRefreshBoundingInfo();
      m.parent = root;
      meshes.push(m);
    }
    for (const q of shapes) if (!meshes.includes(q)) q.dispose();
    return { root, meshes };
  }
  /** plinth and abacus are 2.6 x radius wide */
  column(o: ColumnOpts): PropPart { return this.part('column', k => stone.column(k, o)); }
  arch(o: ArchOpts): PropPart { return this.part('arch', k => stone.arch(k, o)); }
  rock(o: RockOpts): Mesh {
    return this.one('rock', k => Math.max(o.w, o.h, o.d) >= 3.2 ? wild.crag(k.g(o.mat), { ...o, ledge: o.flatTop, green: o.mat === 'caveRock' ? 0 : 1 }) : nature.rock(k.g(o.mat), o));
  }
  cliff(o: CliffOpts): Mesh { return this.one('cliff', k => nature.cliff(k.g(o.mat), o)); }
  /** meshes[0] = visible rock, meshes[1] = coarse outer lid facing outwards: add both to the shadow casters */
  caveShell(o: CaveOpts): PropPart {
    const root = this.node('caveShell'), g = new Geo(), lid = new Geo(), m = this.mats.get('caveRock');
    nature.caveShell(g, lid, o);
    const meshes = [g.build('caveShell', this.ctx.scene, m), lid.build('caveLid', this.ctx.scene, m)];
    for (const q of meshes) q.parent = root;
    meshes[0].receiveShadows = true;
    return { root, meshes };
  }
  /** the width x height section is free over the whole length; put a floor at least 1.4 x width wide under it */
  tunnel(o: TunnelOpts): PropPart { return this.part('tunnel', k => nature.tunnel(k.g(o.mat), o)); }
  /** half columns protrude 1.35 x clamp(radius x .021, .3, .6) m from the wall; wall and dome are 1.5 m thick */
  rotunda(o: RotundaOpts): PropPart { return this.part('rotunda', k => rotunda(k, o)); }
  vines(o: VinesOpts): PropPart { return this.part('vines', k => nature.vines(k.g('leaf'), k.g('bark'), o)); }
  /** living ground: modelled grass blades in 8 m chunks that are only drawn near by, tall tufts and ferns between them */
  foliage(o: FoliageOpts): PropPart {
    const root = this.node('foliage'), meshes: Mesh[] = [], r = rng(o.seed), sd = o.seed % 50, C = 8, nx = Math.max(1, Math.round(o.width / C)), nz = Math.max(1, Math.round(o.depth / C)), cw = o.width / nx, cd = o.depth / nz;
    if (this.ctx.headless) return { root, meshes };
    const drift = (x: number, z: number) => noise3(x * 0.32, 1, z * 0.32, sd) + 0.45 * noise3(x * 1.1, 3, z * 1.1, sd);
    const scatter = (make: () => Mesh, n: number, far: number, at: (x: number, z: number, y: number) => number, x0: number, z0: number, lo: number, hi: number, sink: boolean): void => {
      const M: number[] = [], K: number[] = [];
      for (let i = 0; i < n; i++) {
        const x = x0 + (r() - 0.5) * cw, z = z0 + (r() - 0.5) * cd, y = o.ground ? o.ground(x, z) : 0, want = Number.isNaN(y) ? 0 : at(x, z, y);
        if (r() > want) continue;
        const s = lerp(lo, hi, r()) * lerp(0.7, 1.15, want), a = r() * 6.2832, c = Math.cos(a) * s, q = Math.sin(a) * s, l = lerp(0.78, 1.12, r()), w = lerp(0.92, 1.2, r());
        M.push(c, 0, -q, 0, 0, s * lerp(0.8, 1.2, r()), 0, 0, q, 0, c, 0, x - x0, y, z - z0, 1);
        K.push(l * w, l, l * 0.92, sink ? 2 : 1); // alpha 2 marks grass that sinks into the ground far away
      }
      if (!M.length) return;
      const m = make();
      m.thinInstanceSetBuffer('matrix', new Float32Array(M), 16, true);
      m.thinInstanceSetBuffer('color', new Float32Array(K), 4, true);
      m.thinInstanceRefreshBoundingInfo();
      m.parent = root; m.position.set(x0, 0, z0);
      m.addLODLevel(far * TIERS[this.ctx.quality].far, null);
      meshes.push(m);
    };
    const tier = TIERS[this.ctx.quality], thick = (o.count / (o.width * o.depth)) * Math.sqrt(tier.grass);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x0 = ((i + 0.5) / nx - 0.5) * o.width, z0 = ((j + 0.5) / nz - 0.5) * o.depth, A = cw * cd;
      const soil = (y: number) => (o.ground ? smooth(0.0, 0.12, y) : 0.45);
      if (o.kind !== 'fern') {
        scatter(() => this.one('grass', k => nature.blades(k.g('leaf'), 16, o.seed + i * 7 + j)), Math.round(A * 18 * tier.grass), 36, (x, z, y) => clamp(0.2 + drift(x, z) * 1.3 + soil(y) * 0.75 - 0.15, 0, 1), x0, z0, 0.75, 1.5, true);
        scatter(() => this.one('tuft', k => nature.tuft(k.g('leaf'))), Math.round(A * thick * 1.5), 60, (x, z, y) => clamp(drift(x, z) * 1.2 + soil(y) * 0.5 - 0.1, 0, 0.8), x0, z0, 0.6, 1.25, false);
      }
      if (o.kind !== 'grass') scatter(() => this.one('fern', k => nature.fernPlant(k.g('leaf'), 9, r, 0.62)), Math.round(A * thick * (o.kind === 'fern' ? 0.9 : 0.4)), 60, (x, z, y) => clamp(0.35 + drift(x + 40, z) + soil(y) * 0.2, 0, 1), x0, z0, 0.55, 1.35, false);
    }
    return { root, meshes };
  }
  rubble(o: RubbleOpts): Mesh { return this.one('rubble', k => nature.rubble(k.g(o.mat), o)); }
  chain(o: { length: number }): Mesh { return this.one('chain', k => mech.chain(k.g('iron'), o.length)); }
  /** root at y = 0, hangs down */
  stalactite(o: { length: number; radius: number; seed: number }): Mesh { return this.one('stalactite', k => nature.stalactite(k.g('caveRock').offset(o.seed * 0.37, 0), o.length, o.radius, o.seed)); }
  /** plinth .46 x .42 of the height */
  statue(o: { height: number; mat: MatName; seed: number }): PropPart { return this.part('statue', k => sun.statue(k, o)); }
  /** centre at the origin, back plane at z = +.1 radius */
  sunRelief(o: { radius: number; mat: MatName }): PropPart { return this.part('sunRelief', k => sun.sunRelief(k, o)); }
  /** round floor, top at y = 0 */
  dais(o: { radius: number; height: number }): PropPart { return this.part('dais', k => stone.dais(k, o)); }
  altar(o: { width: number; height: number; depth: number }): PropPart { return this.part('altar', k => stone.altar(k, o.width, o.height, o.depth)); }
  pedestal(o: { height: number; radius: number }): PropPart { return this.part('pedestal', k => stone.pedestal(k, o)); }

  // ───────────── jungle temple ─────────────
  /** centre at the origin, walkable top at h / 2; the band of frets sticks out .24 m */
  tier(o: { w: number; h: number; d: number; seed: number; faces?: string; band?: boolean }): PropPart { return this.part('tier', k => aztec.tier(k, o)); }
  /** reaches out along +z, flat top at y = 0, 1.9 m wide */
  serpent(o: { reach: number; seed: number }): PropPart { return this.part('serpent', k => { k.tones = wild.TONES; aztec.serpent(k, o); }); }
  mask(o: { radius: number; seed: number }): PropPart { return this.part('mask', k => aztec.mask(k, o)); }
  ceiba(o: { height: number; radius: number; seed: number; spread: number; bare?: number }): PropPart { return this.part('ceiba', k => aztec.ceiba(k, o)); }
  canyonShell(o: { halfX: number; halfZ: number; height: number; seed: number }): PropPart { return this.part('canyonShell', k => aztec.canyonShell(k, o)); }
  perch(o: { radius: number; seed: number; to: [number, number, number] }): PropPart { return this.part('perch', k => aztec.perch(k, o, this.mats.crystal(new Color3(0.12, 0.95, 0.72), 1.5))); }
  climbVines(o: { width: number; length: number; seed: number }): PropPart { return this.part('climbVines', k => aztec.climbVines(k, o, this.mats.crystal(new Color3(0.86, 0.1, 0.36), 0.22))); }
  scaffold(o: { size: number; h: number; seed: number }): PropPart { return this.part('scaffold', k => aztec.scaffold(k, o)); }

  // ───────────── interactive ─────────────
  lever(): Setter {
    const p = this.part('lever', k => mech.leverBase(k)), arm = this.part('leverArm', k => mech.leverArm(k), p.root);
    arm.root.position.y = 0.5;
    const setT = (t: number) => { arm.root.rotation.x = -0.7 + 1.4 * clamp(t, 0, 1); };
    setT(0);
    return { root: p.root, meshes: [...p.meshes, ...arm.meshes], setT };
  }
  /** origin at the centre of the stone; the chain rises `chain` m (default 3) above its top */
  counterweight(o: { size: number; chain?: number }): PropPart { return this.part('counterweight', k => mech.counterweight(k, o.size, o.chain ?? 3)); }
  gate(o: { width: number; height: number; thickness: number }): Opener {
    const root = this.node('gate'), leaves = [-1, 1].map(s => this.part('gateLeaf', k => sun.gateLeaf(k, s, o.width, o.height, o.thickness), root));
    return { root, meshes: leaves.flatMap(l => l.meshes), setOpen: t => leaves.forEach((l, i) => { l.root.position.x = ((i * 2 - 1) * o.width * clamp(t, 0, 1)) / 2; }) };
  }
  private sinking(name: string, h: number, fill: (k: Kit) => void): Opener {
    const root = this.node(name), p = this.part(`${name}Body`, fill, root);
    return { root, meshes: p.meshes, setOpen: t => { p.root.position.y = -(h + 0.05) * clamp(t, 0, 1); } };
  }
  bars(o: { width: number; height: number }): Opener { return this.sinking('bars', o.height, k => mech.bars(k, o.width, o.height)); }
  cage(o: { radius: number; height: number }): Opener { return this.sinking('cage', o.height, k => mech.cage(k, o.radius, o.height)); }
  /** size = bowl radius, rim at 2 x size */
  brazier(o: { size: number }): Fired { let y = 0; const p = this.part('brazier', k => { y = mech.brazier(k, o.size); }); return { ...p, fireY: y }; }
  /** size = bowl radius, rim at 1.1 x size */
  greatBowl(o: { size: number }): Fired { let y = 0; const p = this.part('greatBowl', k => { y = mech.greatBowl(k, o.size); }); return { ...p, fireY: y }; }
  private hinged(name: string, o: { width: number; length: number }, th: number, heavy: boolean): { root: TransformNode; deck: PropPart; setT(t: number): void } {
    const root = this.node(name), deck = this.part(`${name}Deck`, k => mech.deck(k, o.width, o.length, th, heavy), root);
    const setT = (t: number) => { deck.root.rotation.x = (-Math.PI / 2) * (1 - clamp(t, 0, 1)); };
    return { root, deck, setT };
  }
  /** chains run from the free end to wall anchors at (+-width/2, .8 length, 0) and get shorter while it rises */
  drawbridge(o: { width: number; length: number }): Setter {
    const { root, deck, setT } = this.hinged('drawbridge', o, 0.3, true), H = o.length * 0.8, reach = o.length - 0.35, max = Math.hypot(H, reach) + 0.2;
    let per = 0;
    const chains = [-1, 1].map(s => {
      const m = this.one('drawbridgeChain', k => { per = mech.chain(k.g('iron'), max); });
      m.parent = root;
      m.position.set((s * o.width) / 2, H, 0);
      return m;
    });
    const n = Math.round(max / mech.LINK_PITCH), pitch = max / n;
    const set = (t: number) => {
      setT(t);
      const a = (Math.PI / 2) * (1 - clamp(t, 0, 1)), y = Math.sin(a) * reach - H, z = Math.cos(a) * reach, d = Math.hypot(y, z), c = clamp(Math.round(d / pitch), 1, n);
      for (const m of chains) { m.rotation.x = Math.atan2(-z, -y); m.scaling.y = d / (c * pitch); m.subMeshes[0].indexCount = c * per; }
    };
    set(0);
    return { root, meshes: [...deck.meshes, ...chains], setT: set };
  }
  plankBridge(o: { width: number; length: number }): Setter {
    const { root, deck, setT } = this.hinged('plankBridge', o, 0.16, false);
    setT(0);
    return { root, meshes: deck.meshes, setT };
  }
  /** origin at the crystal centre, clamp mounts on a wall at z = +.75 size */
  crystalTarget(o: { color: Color3; size: number }): Breakable {
    const p = this.part('crystalTarget', k => mech.crystalClamp(k, o.size));
    const mat = this.mats.crystal(o.color, 2);
    const whole = this.part('crystal', k => { const g = k.g(mat); mech.shard(g, o.size * 0.27, o.size, 2); for (const s of [-1, 1]) { g.push(s * o.size * 0.17, -o.size * 0.18, 0.02, 0.1, s, -s * 0.42); mech.shard(g, o.size * 0.12, o.size * 0.5, 3 + s); g.pop(); } }, p.root);
    const stub = this.part('crystalStub', k => { const g = k.g(this.mats.crystal(o.color, 0.12)); for (let i = 0; i < 5; i++) { g.push(Math.sin(i * 1.3) * o.size * 0.13, -o.size * 0.33 + (i % 2) * o.size * 0.03, Math.cos(i * 1.3) * o.size * 0.1, 0.3, i, (i - 2) * 0.22); mech.shard(g, o.size * 0.08, o.size * 0.26, i); g.pop(); } }, p.root);
    const setBroken = (b: boolean) => { whole.root.setEnabled(!b); stub.root.setEnabled(b); };
    setBroken(false);
    return { root: p.root, meshes: [...p.meshes, ...whole.meshes, ...stub.meshes], setBroken };
  }
  /** disc front at about z = -.1 radius, wall plane at z = +.42 radius */
  shieldTarget(o: { radius: number }): Breakable {
    const p = this.part('shieldTarget', k => mech.shieldMount(k, o.radius)), d = this.part('shieldDisc', k => mech.shield(k, o.radius), p.root);
    return {
      root: p.root, meshes: [...p.meshes, ...d.meshes],
      setBroken: b => { d.root.rotation.set(b ? -0.42 : 0, 0, b ? 0.5 : 0); d.root.position.set(b ? o.radius * 0.12 : 0, b ? -o.radius * 0.3 : 0, b ? -o.radius * 0.1 : 0); },
    };
  }
  plate(o: { size: number }): Setter {
    const f = this.part('plate', k => mech.plateFrame(k, o.size)), p = this.part('plateTop', k => mech.plateTop(k, o.size), f.root);
    return { root: f.root, meshes: [...f.meshes, ...p.meshes], setT: t => { p.root.position.y = -0.068 * clamp(t, 0, 1); } };
  }
  pushBlock(o: { size: number }): PropPart { return this.part('pushBlock', k => stone.pushBlock(k, o.size)); }
  /** reflecting disc radius .56 m; footprint radius .46 m */
  mirror(): PropPart & { head: TransformNode } {
    const p = this.part('mirror', k => mech.mirrorBase(k)), h = this.part('mirrorHead', k => mech.mirrorHead(k, this.glass), p.root);
    h.root.position.y = 1.6;
    return { root: p.root, meshes: [...p.meshes, ...h.meshes], head: h.root };
  }
  /** wall plane at z = -.55 */
  emitter(): PropPart & { setOn(b: boolean): void } {
    const p = this.part('emitter', k => mech.emitter(k)), off = this.mats.crystal(new Color3(0.5, 0.24, 0.05), 0.12), on = this.mats.crystal(new Color3(1, 0.66, 0.22), 5);
    const l = this.part('emitterLens', k => mech.lens(k.g(off)), p.root);
    return { root: p.root, meshes: [...p.meshes, ...l.meshes], setOn: b => { l.meshes[0].material = b ? on : off; } };
  }
  altarCrystal(): Animated & { setCharge(t: number): void } {
    const p = this.part('altarCrystal', k => mech.altarCrystalBase(k));
    // the odd glow value keys a private material whose emission may be animated
    const mat = this.mats.crystal(new Color3(1, 0.6, 0.18), 1 + 1e-4 * ++this.charges) as Material & { emissiveIntensity: number };
    const c = this.part('altarCrystalStone', k => { const g = k.g(mat); mech.shard(g, 0.15, 0.56, 7); for (let i = 0; i < 3; i++) { const a = i * 2.1; g.push(Math.sin(a) * 0.11, -0.08, Math.cos(a) * 0.11, Math.cos(a) * 0.35, a, -Math.sin(a) * 0.35); mech.shard(g, 0.055, 0.28, i); g.pop(); } }, p.root);
    const ring = this.part('altarCrystalRing', k => {
      const g = k.g('gold');
      g.begin(40).lathe([[0.3, -0.012], [0.325, -0.012], [0.325, 0.012], [0.3, 0.012], [0.3, -0.012]], 48);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; g.push(Math.sin(a) * 0.325, 0, Math.cos(a) * 0.325, 0, a).push(0, 0, 0, Math.PI / 2).begin(20).lathe([[0.022, 0], [0, 0.05]], 4).pop().pop(); }
    }, p.root);
    let charge = 0, time = 0;
    const setCharge = (t: number) => { charge = clamp(t, 0, 1); mat.emissiveIntensity = 0.3 + 3 * charge * charge; };
    const update = (dt: number) => {
      time += dt * (1 + 2.5 * charge);
      c.root.position.y = 1.6 + Math.sin(time * 1.3) * 0.03;
      c.root.rotation.y = time * 0.5;
      ring.root.position.y = 1.6;
      ring.root.rotation.set(0.35 * Math.sin(time * 0.7), -time * 0.4, 0.35 * Math.cos(time * 0.6));
    };
    setCharge(0); update(0);
    return { root: p.root, meshes: [...p.meshes, ...c.meshes, ...ring.meshes], setCharge, update };
  }
  /** radius = tooth tips; see gearDims() for the pitch radius. Engravings are at most 3.5 cm deep */
  gear(o: GearOpts): Mesh { return this.one('gear', k => mech.gear(k.g(o.mat), o)); }
  collapseTile(o: { size: number }): PropPart { return this.part('collapseTile', k => stone.collapseTile(k, o.size)); }
  blade(o: { length: number }): PropPart { return this.part('blade', k => mech.blade(k, o.length)); }
  private spinning(name: string, fill: (k: Kit) => void): Animated {
    const root = this.node(name), p = this.part(`${name}Body`, fill, root);
    let time = 0;
    return { root, meshes: p.meshes, update: dt => { time += dt; p.root.rotation.y = time * 0.8; p.root.position.y = Math.sin(time * 1.6) * 0.04; } };
  }
  relic(): Animated { return this.spinning('relic', k => RELIC(k, this.gems)); }
  artifact(i: number): Animated { return this.spinning(`artifact${i}`, k => ARTIFACTS[clamp(i | 0, 0, ARTIFACTS.length - 1)](k, this.gems)); }
  checkpoint(): PropPart & { setLit(b: boolean): void } {
    const p = this.part('checkpoint', k => mech.checkpoint(k)), col = new Color3(1, 0.62, 0.2), off = this.mats.crystal(col, 0.08), on = this.mats.crystal(col, 2);
    const c = this.part('checkpointCrystal', k => { const g = k.g(off).push(0, 1.2, 0); mech.shard(g, 0.085, 0.26, 4); g.pop(); }, p.root);
    return { root: p.root, meshes: [...p.meshes, ...c.meshes], setLit: b => { c.meshes[0].material = b ? on : off; } };
  }
}

export { gearDims } from './props/mechanisms';
export { MIRROR_R } from './props/mechanisms';
