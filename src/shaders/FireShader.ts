import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Ctx, Fire, FireOptions, ILightPool, LightSource, Quality } from '../core/contracts';
import { VFX_GLSL, getVfx, quadCloud } from './Fx';

const SMOKE = 9, FLAMES = 3, EMBERS = 16, QUADS = SMOKE + 1 + FLAMES + EMBERS;

// every fire in the scene is one thin instance of the same quad cloud; its "matrix" carries parameters instead of a transform
const VERTEX = VFX_GLSL + /* glsl */ `
attribute vec3 position; attribute vec2 uv; attribute vec2 uv2;
#ifdef INSTANCES
attribute vec4 world0; attribute vec4 world1; attribute vec4 world2; attribute vec4 world3;
#endif
uniform mat4 view; uniform mat4 viewProjection; uniform vec3 cameraPosition;
varying vec2 vQ; varying vec4 vC; varying vec4 vK; // kind, seed, time, detail
void main(void){
#ifdef INSTANCES
  vec3 o=world0.xyz; float size=world0.w, lit=world1.x, seed=world1.y, smoke=world1.z, t=world1.w, H=world2.z, rich=world2.w; vec2 lean=world2.xy;
#else
  vec3 o=vec3(0.); float size=0., lit=0., seed=0., smoke=0., t=0., H=0., rich=0.; vec2 lean=vec2(0.);
#endif
  float i=position.z; vQ=position.xy; vC=vec4(0.); vK=vec4(0.,seed,t,sat(size*1.4));
  vec3 R=vec3(view[0][0],view[1][0],view[2][0]), U=vec3(view[0][1],view[1][1],view[2][1]), p=o;
  float d=distance(o,cameraPosition), fk=fogK(d); vec4 r=fract(vec4(uv,uv2)+seed*vec4(1.7,3.1,5.3,7.7));
  if(i<${SMOKE}.){ // smoke; an unlit fire keeps three thin wisps
    float on=lit*smoke+(1.-lit)*smoke*step(i,2.5)*.6; if(on<.01||rich<.5&&i>5.5){ gl_Position=vec4(2.); return; }
    float T=2.6+r.x*1.6, k=fract(t/T+r.y), h=mix(size*.4,H*.82,lit)+k*(H*1.5+.5);
    p+=vec3(lean.x,0.,lean.y)*h*.8+vec3(sin(t*.7+r.z*9.+k*4.),0.,cos(t*.6+r.w*9.+k*3.))*(.05+k*.32)*(size+.12)*1.6+vec3(0.,h,0.);
    float s=(size*.8+.05)*(.6+k*2.6);
    p+=(R*vQ.x+U*vQ.y)*s;
    vec3 L=ambientAt(vec3(0.,1.,0.))*.5+min(pointsAt(p,vec3(0.,-1.,0.),1.)*.2,vec3(.9))*(1.-k*.6);
    vC=vec4(mix(vfxFogCol.rgb,vec3(.23,.21,.2)*L,fk),smoothstep(0.,.2,k)*(1.-k)*(1.-k)*.24*on*smoothstep(.4,1.8,d));
    vK.x=0.; vK.y=r.x*9.;
  } else if(lit<.01){ gl_Position=vec4(2.); return; }
  else if(i<${SMOKE + 1}.){ // glow in the surrounding air
    p.y+=H*.42; p+=(R*vQ.x+U*vQ.y)*H*1.5; p+=normalize(cameraPosition-p)*size;
    vC=vec4(vec3(1.,.36,.09)*lit*(.9+.1*sin(t*11.+seed*40.))*mix(fk,1.,.5),.12); vK.x=1.;
  } else if(i<${SMOKE + 1 + FLAMES}.){
    float n=i-${SMOKE + 1}.; if(rich<.5&&n>1.5){ gl_Position=vec4(2.); return; }
    vec3 V=cameraPosition-o; vec3 up=normalize(vec3(0.,1.,0.)+U*.45); vec3 side=normalize(cross(up,V));
    float h=H*(n<.5?1.:.74-.1*n)*(.35+.65*lit), w=size*1.75*(n<.5?1.:.85);
    float an=n*2.4+seed*6.; vec3 off=(side*cos(an)+normalize(vec3(V.x,0.,V.z))*sin(an))*size*.42*step(.5,n);
    float y=vQ.y*.5+.5; p+=off+side*vQ.x*w+up*(y*h-size*.12);
    p+=vec3(lean.x,0.,lean.y)*y*y*h*1.4;
    vC=vec4(vec3(mix(fk,1.,.35))*(n<.5?1.:.6),lit); vK.x=2.; vK.y=seed+n*.37;
  } else { // embers
    float n=i-${SMOKE + 1 + FLAMES}.; if(n>(rich>.5?${EMBERS}.:9.)*sat(.35+size*2.)){ gl_Position=vec4(2.); return; }
    float T=.9+r.x*1.5, k=fract(t/T+r.y), cyc=floor(t/T+r.y); float a=fract(r.z+cyc*.618)*6.283;
    float h=H*(.25+k*(1.1+r.w*1.5));
    p+=vec3(cos(a),0.,sin(a))*size*(.35+k*(.5+r.w))+vec3(sin(t*3.+a*3.),0.,cos(t*2.6+a*5.))*k*(.05+size*.22)+vec3(lean.x*h*1.3,h,lean.y*h*1.3);
    float s=(.0055+.007*r.w)*(.8+size*1.1); p+=(R*vQ.x+U*vQ.y)*s*(1.-k*.5)*(1.+d*.06);
    vC=vec4(vec3(5.5,1.55,.24)*lit,smoothstep(1.,.35,k)*(.45+.55*sin(t*19.+a*7.))*fk); vK.x=3.;
  }
  gl_Position=viewProjection*vec4(p,1.);
}`;
const FRAGMENT = VFX_GLSL + /* glsl */ `
varying vec2 vQ; varying vec4 vC; varying vec4 vK;
void main(void){
  float r=length(vQ);
  if(vK.x<.5){
    vec2 u=vQ*.12+vK.y; float n=texture(noiseTex,u).r*.65+texture(noiseTex,u*2.3).g*.35;
    float a=smoothstep(1.,.05,r+(n-.5)*1.5)*smoothstep(1.,.6,r)*vC.a; gl_FragColor=vec4(vC.rgb*a,a);
  } else if(vK.x<1.5){ float a=1.-sat(r); gl_FragColor=vec4(vC.rgb*vC.a*a*a*a,0.); }
  else if(vK.x<2.5){
    float y=vQ.y*.5+.5, t=vK.z*mix(1.35,.72,vK.w), s=vK.y, f=mix(1.,1.9,vK.w);
    float sway=(texture(noiseTex,vec2(s*.7,t*.13-y*.16)).g-.5)*1.5*y; float x=vQ.x+sway;
    vec2 wa=(texture(noiseTex,vec2(x*.09*f+s,y*.13-t*.34)).rg-.5);
    float n1=texture(noiseTex,vec2(x*.13*f+s*1.3,y*.17-t*.42)+wa*.13).r, n2=texture(noiseTex,vec2(x*.31*f-s,y*.36-t*.78)+wa*.2).g;
    float n=(n1*.68+n2*.32-.5)*2.;
    float w=.74*pow(y+.015,.2)*pow(max(1.-y,0.),.72)+.02;
    float b=1.-abs(x)/w; b+=n*(.35+1.75*y)-y*.22; // tongues tear apart toward the tip
    float h=sat(b*1.05)*smoothstep(1.,.86,abs(vQ.x))*smoothstep(1.,.86,y)*smoothstep(0.,.17,y-vQ.x*vQ.x*.2);
    h=h*h*(3.-2.*h);
    float core=h*(1.-y*.62);
    vec3 c=vec3(2.7,.5,.04)*h+vec3(1.5,1.25,.17)*pow(core,2.2)+vec3(.4,.85,.5)*pow(core,6.);
    c+=vec3(.03,.09,.5)*smoothstep(.2,.02,y)*h*.7;
    gl_FragColor=vec4(c*vC.rgb*vC.a,h*.42*vC.a);
  } else { float a=exp(-r*r*4.)*smoothstep(1.,.7,r)*max(vC.a,0.); gl_FragColor=vec4(vC.rgb*a,0.); }
}`;

interface Entry { pos: Vector3; size: number; height: number; lit: number; seed: number; smoke: number; time: number; lx: number; lz: number; rich: number; on: boolean; dist: number }

class FireBatch {
  readonly list: Entry[] = [];
  private cap = 32;
  private data = new Float32Array(32 * 16);
  private mesh: Mesh;
  constructor(scene: Scene) {
    this.mesh = quadCloud('fires', scene, QUADS, 4242);
    this.mesh.material = getVfx(scene).material('vfxFire', VERTEX, FRAGMENT, []);
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.doNotSyncBoundingInfo = true;
    this.mesh.alphaIndex = 50;
    this.mesh.isVisible = false;
    this.mesh.thinInstanceSetBuffer('matrix', this.data, 16, false);
    scene.onBeforeRenderObservable.add(() => this.flush(scene));
  }
  private flush(scene: Scene): void {
    const cam = scene.activeCamera, l = this.list;
    if (l.length > this.cap) {
      while (this.cap < l.length) this.cap *= 2;
      this.data = new Float32Array(this.cap * 16);
      this.mesh.thinInstanceSetBuffer('matrix', this.data, 16, false);
    }
    if (cam) for (const e of l) e.dist = Vector3.DistanceSquared(e.pos, cam.globalPosition);
    // far to near; almost sorted every frame, so insertion sort is linear
    for (let i = 1; i < l.length; i++) { const e = l[i]; let j = i - 1; while (j >= 0 && l[j].dist < e.dist) { l[j + 1] = l[j]; j--; } l[j + 1] = e; }
    let n = 0;
    const d = this.data;
    for (const e of l) {
      if (!e.on || (e.lit <= 0 && !e.smoke) || e.dist > 19600) continue;
      const k = n++ * 16;
      d[k] = e.pos.x; d[k + 1] = e.pos.y; d[k + 2] = e.pos.z; d[k + 3] = e.size;
      d[k + 4] = e.lit; d[k + 5] = e.seed; d[k + 6] = e.smoke; d[k + 7] = e.time;
      d[k + 8] = e.lx; d[k + 9] = e.lz; d[k + 10] = e.height; d[k + 11] = e.rich; d[k + 15] = 1;
    }
    this.mesh.isVisible = n > 0;
    if (n) { this.mesh.thinInstanceCount = n; this.mesh.thinInstanceBufferUpdated('matrix'); }
  }
}
const batches = new WeakMap<Scene, FireBatch>();
let serial = 0;

/** `light` is the pool source: raise `light.priority` to 5 for the torch in the player's hand. */
export function createFire(ctx: Ctx, pool: ILightPool, o: FireOptions): Fire & { readonly light: LightSource } {
  const { scene } = ctx, height = 3.3 * Math.pow(o.size, 0.8), k = Math.max(0, o.size - 0.08);
  const e: Entry = {
    pos: o.position.clone(), size: o.size, height, lit: o.lit ? 1 : 0, seed: (++serial * 0.61803) % 1, smoke: o.smoke ? 1 : 0, time: serial * 3.7,
    lx: 0, lz: 0, rich: ctx.quality === 'ultra' ? 1 : 0, on: true, dist: 0,
  };
  const light = pool.add({ position: new Vector3(), color: new Color3(1, 0.5, 0.17), intensity: 40 + k * 167, range: 12 + k * 22, flicker: 1, enabled: o.lit });
  const base = light.intensity, prev = new Vector3();
  let lit = o.lit, first = true;
  const place = (dt: number) => {
    if (o.parent) e.pos.copyFrom(o.parent.getAbsolutePosition());
    // moving flames trail behind the hand
    if (!first && dt > 1e-4) {
      const f = Math.min(1, dt * 9), c = (v: number) => Math.max(-0.7, Math.min(0.7, v * -0.16));
      e.lx += (c((e.pos.x - prev.x) / dt) - e.lx) * f;
      e.lz += (c((e.pos.z - prev.z) / dt) - e.lz) * f;
    }
    first = false;
    prev.copyFrom(e.pos);
    light.position.set(e.pos.x, e.pos.y + height * 0.45, e.pos.z);
  };
  place(0);
  let batch: FireBatch | null = null;
  if (!ctx.headless) {
    batch = batches.get(scene) ?? null;
    if (!batch) batches.set(scene, (batch = new FireBatch(scene)));
    batch.list.push(e);
  }
  const sync = () => { light.enabled = e.on && e.lit > 0.02; light.intensity = base * e.lit; };
  return {
    light,
    get lit() { return lit; },
    setLit(on) { lit = on; },
    update(dt) {
      if (!e.on) return;
      e.time += dt;
      const goal = lit ? 1 : 0;
      if (e.lit !== goal) e.lit = goal ? Math.min(1, e.lit + dt * 2.5) : Math.max(0, e.lit - dt * 3.5);
      place(dt);
      sync();
    },
    setQuality(q: Quality) { e.rich = q === 'ultra' ? 1 : 0; },
    setActive(on) { e.on = on; first = true; sync(); },
    dispose() { pool.remove(light); const i = batch?.list.indexOf(e) ?? -1; if (i >= 0) batch!.list.splice(i, 1); },
  };
}
