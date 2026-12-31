// Nina: assembles skeleton, sculpted body, outfit and gear into a dozen skinned meshes.
// Every organic surface is a tube of rays cast onto shared signed-distance fields, so layers fit without gaps.
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Material } from '@babylonjs/core/Materials/material';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Nina, NinaPose, Ctx } from '../core/contracts';
import { createNinaMaterials } from './NinaMaterials';
import { GATHER, HEAD, buildHead, headF, paintFace } from './NinaHead';
import { type Field, Geo, PI, type V3, abs, add, detail, clamp, cos, min, sin, sub } from './NinaSculpt';
import { NinaAnimator, J, JOINTS, type NinaSockets } from './NinaAnimator';
import { Braid, BRAID_BONES, buildTailGeometry } from './Braid';
import { HALF, armF, armInv, bodyF, buildArm, buildBoot, buildBust, pelvisF, torsoF } from './NinaBody';
import { BOOT, BOOT_D, BRASS, GLOVE, HOLSTER_AT, LACE, SOLE, buildBelt, buildCompass, buildFlarePistol, buildHolster, buildMapTube, buildPack, buildTop, buildTorch, buildTrousers, packF } from './NinaGear';

export function createNina(ctx: Ctx): NinaHero { return new NinaHero(ctx); }

export class NinaHero implements Nina {
  readonly root: TransformNode;
  readonly meshes: AbstractMesh[] = [];
  readonly torchTip: TransformNode;
  /** centre between the raised palms (victory): parent the relic here */
  readonly relicHand: TransformNode;
  /** where a carried wheel hangs: centre, +Y = its face */
  readonly loadHands: TransformNode;
  readonly loadBack: TransformNode;
  readonly skeleton: Skeleton;
  readonly animator: NinaAnimator;
  onStep: ((at: Vector3) => void) | null = null;
  private braid: Braid;
  private readonly half: { node: TransformNode; joint: TransformNode; bind: Quaternion; out: Vector3 }[] = [];
  private readonly tmp = new Vector3();

  constructor(ctx: Ctx) {
    const { scene } = ctx;
    this.root = new TransformNode('nina', scene);
    this.root.rotationQuaternion = null;
    const nodes: TransformNode[] = [];
    this.skeleton = new Skeleton('ninaSkeleton', 'ninaSkeleton', scene);
    this.skeleton.useTextureToStoreBoneMatrices = true;
    const bones: Bone[] = [];
    const attach = (name: string, parent: number, p: V3, q: Quaternion): void => {
      const n = new TransformNode('nina_' + name, scene);
      n.parent = parent < 0 ? this.root : nodes[parent];
      n.position.set(p[0], p[1], p[2]);
      n.rotationQuaternion = q;
      const b = new Bone(name, this.skeleton, parent < 0 ? null : bones[parent], Matrix.Compose(Vector3.One(), q, n.position));
      b.linkTransformNode(n);
      nodes.push(n); bones.push(b);
    };
    for (const j of JOINTS) attach(j.name, j.parent, j.offset, new Quaternion(0, 0, sin(j.bindZ / 2), cos(j.bindZ / 2)));
    const tailBase = nodes.length;
    const G: V3 = add(HEAD, GATHER);
    for (let i = 0; i < BRAID_BONES; i++) attach('braid' + i, -1, [G[0], G[1] - i * Braid.LINK, G[2]], Quaternion.Identity());

    const local = (j: number, name: string, out: V3 = [0, 0, 0]): void => { const d = JOINTS[j]; attach(name, d.parent, d.offset, new Quaternion(0, 0, sin(d.bindZ / 2), cos(d.bindZ / 2))); const node = nodes[nodes.length - 1]; this.half.push({ node, joint: nodes[j], bind: node.rotationQuaternion!.clone(), out: new Vector3(...out) }); };
    // same order as HALF; a bent knee and elbow push their bone outward
    local(J.shinL, 'kneeL', [0, 0, 0.013]); local(J.shinR, 'kneeR', [0, 0, 0.013]); local(J.thighL, 'hipL', [0, 0, -0.016]); local(J.thighR, 'hipR', [0, 0, -0.016]);
    local(J.foreL, 'elbL', [0, 0, -0.01]); local(J.foreR, 'elbR', [0, 0, -0.01]); local(J.armL, 'shoL'); local(J.armR, 'shoR');

    const face = new Geo(), skin = new Geo(), cloth = new Geo(), leather = new Geo(), metal = new Geo(), hair = new Geo(), cards = new Geo(), eyes = new Geo();
    const all: Field = (x, y, z) => {
      const a = armInv(x, y, z);
      const far = abs(a[1] + 0.27) - 0.38, up = 1.42 - y, dn = y - 1.11;
      return min(dn > 0.1 ? dn : pelvisF(x, y, z), -dn > 0.1 ? -dn : torsoF(x, y, z), far > 0.1 ? far : armF(a[0], a[1], a[2]), up > 0.1 ? up : headF(x, y - HEAD[1], z - HEAD[2]), abs(y - 1.255) > 0.25 ? 0.1 : packF(x, y, z));
    };
    // occlusion baked from the sculpture itself
    const ao = (p: V3, n: V3): number => {
      let o = 0;
      for (const h of [0.025, 0.08]) o += clamp((h - all(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h)) / h) * 0.45;
      return 1 - 0.62 * clamp(o);
    };
    buildHead({ face, eyes, hair, cards }, ao, bodyF);
    detail.columns = ctx.lite ? 0.62 : 1;
    const mats = createNinaMaterials(ctx, paintFace);
    buildBust(skin, ao);
    buildTop(cloth, ao);
    // limbs and their gear are made once and mirrored
    const sided = [skin, cloth, leather, metal], marks = sided.map((g) => [g.pos.length / 3, g.idx.length]);
    buildArm(skin, leather, ao, GLOVE, BOOT_D);
    buildTrousers(cloth, ao); // boots and trousers hide the whole leg, so there is none
    buildBoot(leather, metal, { main: BOOT, dark: BOOT_D, sole: SOLE, lace: LACE, brass: BRASS }, ao);
    const swap = Int16Array.from(JOINTS, (j, i) => { const n = j.name, k = JOINTS.findIndex((o) => o.name === (n.endsWith('R') ? n.slice(0, -1) + 'L' : n.endsWith('L') ? n.slice(0, -1) + 'R' : n)); return k < 0 ? i : k; }), pairs = Int16Array.from({ length: nodes.length }, (_, i) => swap[i] ?? i);
    for (const [a, b] of [[HALF.kneeL, HALF.kneeR], [HALF.hipL, HALF.hipR], [HALF.elbL, HALF.elbR], [HALF.shoL, HALF.shoR]]) { pairs[a] = b; pairs[b] = a; }
    sided.forEach((g, i) => g.mirror(marks[i][0], marks[i][1], pairs));
    buildBelt(cloth, leather, metal, ao);
    buildPack(leather, metal, ao);
    buildHolster(leather, metal);
    buildMapTube(leather, metal);
    buildCompass(leather, metal);
    buildTailGeometry(hair, cards, tailBase, G);

    // ── skinned meshes ──
    const skinned: [string, Geo, Material][] = [['face', face, mats.face], ['skin', skin, mats.skin], ['cloth', cloth, mats.cloth], ['leather', leather, mats.leather], ['metal', metal, mats.metal], ['eyes', eyes, mats.eye]];
    skinned.push(['hair', hair, mats.hair], ['cards', cards, mats.cards]);
    for (const [name, geo, mat] of skinned) {
      const m = geo.toMesh('nina_' + name, ctx, mat);
      m.skeleton = this.skeleton; m.numBoneInfluencers = 4;
      m.parent = this.root;
      this.meshes.push(m);
    }

    // ── props that change hands ──
    const holster = this.socket('holster', nodes[J.hips], sub(HOLSTER_AT, [0, 0.975, 0]), PI / 2, 0, 0.05);
    const grip = this.socket('gripR', nodes[J.handR], [-0.021, -0.078, 0.012], PI / 2, 0, 0);
    const torchHand = this.socket('torchHand', nodes[J.handL], [0.025, -0.078, 0.005], PI / 2, 0, 0), torchPack = this.socket('torchPack', nodes[J.chest], sub([-0.119, 1.14, -0.156], [0, 1.18, -0.005]), -0.1, 0, 0.1);
    const pg = new Geo(); buildFlarePistol(pg);
    const pistol = pg.toMesh('nina_pistol', ctx, mats.metal);
    this.meshes.push(pistol);
    const tg = new Geo(); buildTorch(tg);
    const torch = tg.toMesh('nina_torch', ctx, mats.leather);
    this.meshes.push(torch);
    this.torchTip = new TransformNode('nina_torchTip', scene);
    this.torchTip.parent = torch; this.torchTip.position.set(0, 0.36, 0);
    this.relicHand = new TransformNode('nina_relicHand', scene);
    this.relicHand.parent = this.root;
    this.loadHands = new TransformNode('nina_loadHands', scene);
    this.loadHands.parent = this.root;
    // behind the pack and the map tube, the face of the wheel outwards
    this.loadBack = this.socket('loadBack', nodes[J.chest], sub([0, 1.27, -0.35], [0, 1.18, -0.005]), -PI / 2, 0, 0);
    const muzzle = new TransformNode('nina_muzzle', scene); muzzle.parent = pistol; muzzle.position.set(0, 0.036, 0.15);

    for (const m of this.meshes) { m.alwaysSelectAsActiveMesh = true; m.receiveShadows = true; m.isPickable = false; }

    const sockets: NinaSockets = { pistol, holster, grip, muzzle, torch, torchHand, torchPack, relicHand: this.relicHand, load: this.loadHands };
    this.animator = new NinaAnimator(this.root, nodes.slice(0, tailBase), sockets, (at) => this.onStep?.(at));
    this.braid = new Braid(this.root, nodes[J.head], nodes[J.chest], nodes[J.armL], nodes[J.armR], nodes.slice(tailBase, tailBase + BRAID_BONES), sub(G, [0, 1.53, -0.005]));
    this.animator.update(0, { state: 'idle', t: 0, speed: 0, vy: 0, side: 0, aiming: false, aimAt: null, torch: false });
    this.bend(); this.braid.reset();
  }

  update(dt: number, pose: NinaPose): void {
    this.animator.update(dt, pose); this.bend();
    this.braid.update(dt, pose.state === 'swim');
  }
  shoot(): Vector3 { return this.animator.shoot(); }
  resetPhysics(): void { this.animator.reset(); this.bend(); this.braid.reset(); }

  /** half-way joints: linear skinning folds flat at 90 degrees, two steps of 45 keep the volume of knee, hip, elbow and shoulder */
  private bend(): void {
    for (const h of this.half) {
      const q = h.node.rotationQuaternion!, r = h.joint.rotationQuaternion!;
      Quaternion.SlerpToRef(h.bind, r, 0.5, q);
      const c = Math.min(1, Math.abs(Quaternion.Dot(h.bind, r))), k = 1 - c * c; // sin² of half the angle: .5 at 90 degrees
      h.out.rotateByQuaternionToRef(q, this.tmp); h.node.position.copyFrom(h.joint.position).addInPlace(this.tmp.scaleInPlace(2 * k));
    }
  }

  private socket(name: string, parent: TransformNode, p: V3, rx: number, ry: number, rz: number): TransformNode {
    const n = new TransformNode('nina_' + name, parent.getScene());
    n.parent = parent; n.position.set(p[0], p[1], p[2]); n.rotation.set(rx, ry, rz);
    return n;
  }
}
