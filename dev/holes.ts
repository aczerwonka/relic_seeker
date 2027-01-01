// Szuka dziur w świecie: liczy zasięg gracza promieniami fizyki, potem ogląda brzegi tego obszaru
// w fałszywych kolorach (tyły ścian = purpura, pustka pod horyzontem = turkus). Używa tego dev/holes.mjs.
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Effect } from '@babylonjs/core/Materials/effect';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { ZoneId } from '../src/core/contracts';
import type { Session } from '../src/core/Session';
import { Reach, type Cell } from './reach';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const W = 128, H = 72, FAR = 640;
export interface Spot { kind: 'tył' | 'pustka' | 'niewidzialna ściana'; at: number[]; score: number; views: number; share: number; from: number[]; cam: number[] }

Effect.ShadersStore.holesVertexShader = 'precision highp float; attribute vec3 position; attribute vec3 normal; uniform mat4 world; uniform mat4 viewProjection; varying vec3 vP; varying vec3 vN; void main(){ vec4 p = world * vec4(position, 1.); vP = p.xyz; vN = mat3(world) * normal; gl_Position = viewProjection * p; }';
Effect.ShadersStore.holesFragmentShader = `precision highp float; varying vec3 vP; varying vec3 vN; uniform vec3 eye; uniform float two;
void main(){ vec3 e = eye - vP; float d = length(e), k = dot(normalize(vN), e / d), q = sqrt(min(d / ${FAR.toFixed(1)}, 1.)) * 255.;
  gl_FragColor = vec4(two > .5 ? .5 : gl_FrontFacing ? 1. : .25, k > .35 ? 1. : k < -.35 ? 0. : .5, floor(q) / 255., fract(q)); }`;

export class Holes extends Reach {
  private cam: FreeCamera;
  private rtt: RenderTargetTexture;
  private px = new Uint8Array(W * H * 4);
  private one: ShaderMaterial;
  private two: ShaderMaterial;
  private invert: boolean | null = null;
  constructor(s: Session, zone: ZoneId, step = 0.9) {
    super(s, zone, step);
    const sc = s.ctx.scene;
    this.cam = new FreeCamera('holes', Vector3.Zero(), sc);
    this.cam.minZ = 0.12; this.cam.maxZ = 900; this.cam.fov = 0.95;
    const mat = (two: number) => { const m = new ShaderMaterial('holes', sc, 'holes', { attributes: ['position', 'normal'], uniforms: ['world', 'viewProjection', 'eye', 'two'] }); m.backFaceCulling = false; m.setFloat('two', two); return m; };
    this.one = mat(0); this.two = mat(1);
    this.rtt = new RenderTargetTexture('holes', { width: W, height: H }, sc, { generateMipMaps: false });
    this.rtt.samples = 1;
    this.rtt.activeCamera = this.cam;
    this.rtt.clearColor = new Color4(0, 0, 0, 0);
    const list: AbstractMesh[] = [];
    // cells that are only drawn while she is inside (LevelKit.cell)
    for (const root of s.world.roots.values()) for (const n of root.getChildTransformNodes(true)) if (n.name === root.name) n.setEnabled(true);
    for (const [id, root] of s.world.roots) for (const m of root.getChildMeshes(false)) {
      const n = m.material?.name ?? '', c = m.material?.getClassName() ?? '';
      if (m.skeleton || m.hasThinInstances || !m.getTotalVertices() || /leaf|fire|flame|ray|caveLid/i.test(n + m.name) || !m.isVerticesDataPresent('normal')) continue;
      const water = s.world.surfaces.some((w) => w.mesh === m);
      if (!water && c !== 'PBRMaterial') continue;
      void id;
      list.push(m);
      this.rtt.setMaterialForRendering(m, water || m.material!.backFaceCulling === false ? this.two : this.one);
    }
    this.rtt.renderList = list;
  }
  get meshes(): number { return this.rtt.renderList!.length; }

  private shoot(eye: Vector3, dir: Vector3, fov = 0.95): void {
    this.cam.fov = fov;
    this.cam.position.copyFrom(eye);
    this.cam.setTarget(eye.add(dir));
    this.cam.computeWorldMatrix();
    this.cam.getViewMatrix(true); this.cam.getProjectionMatrix(true);
    this.one.setVector3('eye', eye); this.two.setVector3('eye', eye);
    const e = this.s.ctx.scene.getEngine() as unknown as { bindFramebuffer(t: unknown): void; unBindFramebuffer(t: unknown): void; _gl: WebGL2RenderingContext };
    this.s.ctx.scene.incrementRenderId();
    this.rtt.render(false);
    const t = (this.rtt as unknown as { renderTarget: unknown }).renderTarget, gl = e._gl;
    e.bindFramebuffer(t); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, this.px); e.unBindFramebuffer(t);
    if (this.invert === null) { // which way the driver counts "front" in a target
      let ok = 0, bad = 0;
      for (let i = 0; i < this.px.length; i += 4) { const r = this.px[i], k = this.px[i + 1]; if (k > 200) { if (r > 200) ok++; else if (r > 30 && r < 100) bad++; } }
      if (ok + bad > 500) this.invert = bad > ok;
    }
  }
  /** 0 nothing, 1 front, 2 back, 3 two-sided */
  private kind(i: number): number { const r = this.px[i]; return r < 30 ? 0 : r > 200 ? (this.invert ? 2 : 1) : r < 100 ? (this.invert ? 1 : 2) : 3; }
  private dist(i: number): number { const q = (this.px[i + 2] + this.px[i + 3] / 255) / 255; return q * q * FAR; }

  /** in-game spring arm: where the camera ends up behind a player at p */
  private arm(p: Cell, yaw: number, pitch: number): Vector3 {
    const cp = Math.cos(pitch), sx = Math.sin(yaw), sz = Math.cos(yaw), L = V(p.x + sz * 0.32, p.y + 1.62, p.z - sx * 0.32);
    let free = 4.1;
    for (const [ox, oy] of [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.2], [0, -0.2]]) {
      const x = L.x + sz * ox, y = L.y + oy, z = L.z - sx * ox, h = this.hit(x, y, z, x - sx * cp * 4.35, y + Math.sin(pitch) * 4.35, z - sz * cp * 4.35);
      if (h) free = Math.min(free, h.distance - 0.25);
    }
    free = Math.max(0.35, free);
    return L.add(V(-sx * cp * free, Math.sin(pitch) * free, -sz * cp * free));
  }
  private ray(cam: FreeCamera, col: number, row: number): Vector3 {
    const f = cam.getDirection(V(0, 0, 1)), r = cam.getDirection(V(1, 0, 0)), u = cam.getDirection(V(0, 1, 0)), t = Math.tan(cam.fov / 2);
    return f.add(r.scale(((col + 0.5) / W * 2 - 1) * t * (W / H))).add(u.scale(((row + 0.5) / H * 2 - 1) * t)).normalize();
  }

  /** looks around from edge cells, spaced by `gap` metres */
  look(gap: number, from: number, to: number, solved = true): { spots: Spot[]; views: number; points: number } {
    const picked: Cell[] = [], acc = new Map<string, Spot & { best: number }>(), indoor = this.zone === 2 || this.zone === 3 || this.zone === 6 || this.zone === 8, w = this.s.world;
    for (const c of this.cells) if (c.edge && !picked.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < gap && Math.abs(q.y - c.y) < 1.6)) picked.push(c);
    picked.sort((a, b) => ((a.x * 73.1 + a.z * 37.7) % 1 + 1) % 1 - ((b.x * 73.1 + b.z * 37.7) % 1 + 1) % 1); // a part of them still covers the whole zone
    let views = 0;
    const put = (kind: Spot['kind'], at: Vector3, share: number, c: Cell, yaw: number, pitch: number, eye: Vector3, size: number) => {
      const k = `${kind}${Math.round(at.x / size)},${Math.round(at.y / size)},${Math.round(at.z / size)}`, o = acc.get(k), v = { from: [c.x, c.y, c.z, yaw, pitch].map((n) => +n.toFixed(2)), cam: eye.asArray().map((n) => +n.toFixed(1)) };
      if (!o) acc.set(k, { kind, at: at.asArray().map((n) => +n.toFixed(1)), score: share, views: 1, share, best: share, ...v });
      else { o.score += share; o.views++; if (share > o.best) { o.best = o.share = share; o.from = v.from; o.cam = v.cam; o.at = at.asArray().map((n) => +n.toFixed(1)); } }
    };
    void solved;
    for (const c of picked.slice(from, to)) {
      w.setZone(this.zone);
      for (let y = 0; y < 8; y++) for (const pitch of [-0.35, 0.2, 0.75]) {
        const yaw = (y / 8) * Math.PI * 2, eye = this.arm(c, yaw, pitch);
        this.shoot(eye, V(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)));
        views++;
        const back = new Map<string, { n: number; p: Vector3 }>(), hole = new Map<string, { n: number; p: Vector3 }>();
        for (let row = 0; row < H; row += 2) for (let col = 0; col < W; col += 2) {
          const i = (row * W + col) * 4, k = this.kind(i);
          if (k === 1 || k === 3) continue;
          const d = this.ray(this.cam, col, row);
          if (k === 0 && !indoor && d.y > -0.035) continue;
          if (k === 0 && indoor && d.y > 0.25) continue; // light falls in through the roof on purpose
          const p = k === 2 ? eye.add(d.scale(this.dist(i))) : eye.add(d.scale(d.y < -0.02 ? Math.min(60, (eye.y - c.y + 1) / -d.y) : 40)), m = k === 2 ? back : hole, q = `${Math.round(p.x / 3)},${Math.round(p.y / 3)},${Math.round(p.z / 3)}`, o = m.get(q);
          if (o) { o.n++; o.p.addInPlace(p); } else m.set(q, { n: 1, p });
        }
        const all = (W * H) / 4;
        for (const [m, kind] of [[back, 'tył'], [hole, 'pustka']] as const) for (const o of m.values()) if (o.n / all > 0.002) put(kind, o.p.scale(1 / o.n), (o.n / all) * 100, c, yaw, pitch, eye, 3);
      }
      // something stops the body where the eye sees nothing
      for (let y = 0; y < 8; y++) {
        const yaw = (y / 8) * Math.PI * 2, sx = Math.sin(yaw), sz = Math.cos(yaw);
        let phys = 9;
        for (const hy of [0.7, 1.2, 1.6]) { const h = this.hit(c.x, c.y + hy, c.z, c.x + sx * 3.5, c.y + hy, c.z + sz * 3.5); phys = h ? Math.min(phys, h.distance) : 99; if (!h) break; }
        if (phys > 3.4) continue;
        this.shoot(V(c.x, c.y + 1.2, c.z), V(sx, 0, sz), 0.12);
        views++;
        let far = 0, n = 0;
        for (let i = 0; i < this.px.length; i += 64) { n++; const k = this.kind(i); if (k === 0 || k === 2 || this.dist(i) > phys + 1.3) far++; }
        if (far / n > 0.55) put('niewidzialna ściana', V(c.x + sx * phys, c.y + 1.2, c.z + sz * phys), (far / n) * 100, c, yaw, 0.2, V(c.x, c.y + 1.2, c.z), 2);
      }
    }
    return { spots: [...acc.values()].map(({ best: _b, ...s }) => s), views, points: picked.length };
  }
  /** false-colour picture of one view: green front, magenta back, cyan nothing, blue two-sided */
  picture(c: number[]): string {
    const p = { x: c[0], y: c[1], z: c[2], edge: true }, [yaw, pitch] = [c[3], c[4]], eye = this.arm(p, yaw, pitch), cv = document.createElement('canvas');
    this.s.world.setZone(this.zone);
    this.shoot(eye, V(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)));
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d')!, im = g.createImageData(W, H);
    for (let r = 0; r < H; r++) for (let q = 0; q < W; q++) {
      const i = (r * W + q) * 4, o = ((H - 1 - r) * W + q) * 4, k = this.kind(i), l = 60 + 190 / (1 + this.dist(i) / 12), a = this.px[i + 1] / 255 * 0.5 + 0.5;
      im.data.set(k === 0 ? [0, 220, 220, 255] : k === 2 ? [255, 0, 255, 255] : k === 3 ? [40, 60, l, 255] : [l * a * 0.8, l * a, l * a * 0.7, 255], o);
    }
    g.putImageData(im, 0, 0);
    return cv.toDataURL('image/png');
  }
  map(): string {
    const cs = this.cells, x0 = Math.min(...cs.map((c) => c.x)) - 2, x1 = Math.max(...cs.map((c) => c.x)) + 2, z0 = Math.min(...cs.map((c) => c.z)) - 2, z1 = Math.max(...cs.map((c) => c.z)) + 2, k = 7, cv = document.createElement('canvas');
    cv.width = (x1 - x0) * k; cv.height = (z1 - z0) * k;
    const g = cv.getContext('2d')!; g.fillStyle = '#111'; g.fillRect(0, 0, cv.width, cv.height);
    for (const c of [...cs].sort((a, b) => a.y - b.y)) { g.fillStyle = c.edge ? '#f55' : `hsl(${120 + c.y * 9} 60% 45%)`; g.fillRect((c.x - x0) * k - 3, cv.height - (c.z - z0) * k - 3, 5, 5); }
    g.fillStyle = '#fff'; g.font = '11px sans-serif';
    for (let x = Math.ceil(x0 / 10) * 10; x < x1; x += 10) g.fillText(String(x), (x - x0) * k, 10);
    for (let z = Math.ceil(z0 / 10) * 10; z < z1; z += 10) g.fillText(String(z), 0, cv.height - (z - z0) * k);
    return cv.toDataURL('image/png');
  }
}
