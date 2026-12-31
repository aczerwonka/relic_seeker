import type { Scene } from '@babylonjs/core/scene';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { MirrorTexture } from '@babylonjs/core/Materials/Textures/mirrorTexture';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Plane } from '@babylonjs/core/Maths/math.plane';
import { Vector2, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Ctx, Quality, WaterOptions, WaterSurface } from '../core/contracts';
import { VFX_GLSL, asVfx, getVfx } from './Fx';

// direction x, z, wave number, relative amplitude; shared by GLSL and waterHeightAt
const WAVES: readonly [number, number, number, number][] = [[0.8, 0.6, 1.15, 0.42], [-0.45, 0.89, 1.9, 0.27], [0.97, -0.24, 2.9, 0.18], [-0.7, -0.71, 4.3, 0.13]];
const speed = (k: number) => Math.sqrt(9.81 * k) * 0.55;
const f = (n: number) => n.toFixed(4);

/** Same swell as the vertex shader (normal-map detail and ripples excluded). */
export function waterHeightAt(o: WaterOptions, x: number, z: number, time: number): number {
  const a = o.waveHeight ?? 0.04;
  let y = o.center.y;
  for (const [dx, dz, k, w] of WAVES) y += a * w * Math.sin((dx * x + dz * z) * k - time * speed(k));
  return y;
}

const HEAD = VFX_GLSL + /* glsl */ `
uniform vec3 cameraPosition; uniform float time;
uniform vec4 area; // half width, half depth, circle, wave height
uniform vec4 body; // bed depth, emissive, shore foam, foam spot count
uniform vec2 flow;
varying vec3 vP; varying vec2 vL; varying vec4 vClip; varying vec2 vG;
float edgeDist(vec2 l){ return area.z>.5?area.x-length(l):min(area.x-abs(l.x),area.y-abs(l.y)); }
`;
const VERTEX = HEAD + /* glsl */ `
attribute vec3 position; uniform mat4 world; uniform mat4 viewProjection;
void main(void){
  vec3 p=(world*vec4(position,1.)).xyz; vL=position.xz; vG=vec2(0.);
  float e=smoothstep(0.,1.2,edgeDist(vL)); vec3 q=p;
${WAVES.map(([x, z, k, w]) => `  { vec2 d=vec2(${f(x)},${f(z)}); float ph=dot(d,p.xz)*${f(k)}-time*${f(speed(k))}; q.y+=area.w*${f(w)}*sin(ph); q.xz+=d*cos(ph)*area.w*${f(w * 0.8)}*e; vG+=d*${f(k * w)}*area.w*cos(ph); }`).join('\n')}
  vP=q; vClip=viewProjection*vec4(q,1.); gl_Position=vClip;
}`;
const FRAGMENT = HEAD + /* glsl */ `
uniform sampler2D waveTex;
#ifdef MIRROR
uniform sampler2D mirrorTex;
#endif
uniform vec3 shallow; uniform vec3 deep; uniform vec4 spots[8]; uniform vec4 rings[8];
vec2 slope(vec2 uv){ vec3 n=texture(waveTex,uv).xyz*2.-1.; return -n.xy/max(n.z,.3); }
float lace(vec2 p){ return texture(noiseTex,p).b; }
void main(void){
  vec3 toCam=cameraPosition-vP; float dist=length(toCam); vec3 V=toCam/dist;
  vec2 p=vP.xz, q=p-flow*time; float fs=length(flow), edge=edgeDist(vL);
  // surface detail
  vec2 big=slope(q*.083+vec2(.011,.014)*time), mid=slope(q.yx*vec2(-.21,.21)+vec2(-.021,.017)*time).yx*vec2(-1.,1.), fine=slope(q*.61+vec2(.05,-.043)*time);
  float rough=1.+min(fs,2.)*1.1;
  vec2 g=vG+(big*.05+mid*.055+fine*.035)*rough;
  // foam sources
  float foam=0.; vec2 push=vec2(0.);
  if(body.z>.5) foam+=smoothstep(.55,0.,edge+(texture(noiseTex,p*.16+time*.012).r-.5)*.55)*(.62+.14*sin(time*.9+p.x*1.3+p.y));
  int ns=int(body.w);
  for(int i=0;i<8;i++){
    if(i>=ns) break;
    vec2 d=p-spots[i].xy; float l=length(d), r=spots[i].z, k=sat(1.-l/r);
    foam+=k*k*1.25+k*.35; push+=d/max(l,.05)*k;
    float w=l*4.2-time*5.5; g+=d/max(l,.05)*cos(w)*.10*smoothstep(1.7,.4,l/r)*smoothstep(0.,.4,l/r);
    g+=(fine*.16+mid*.1)*k;
  }
  for(int i=0;i<8;i++){
    vec4 r=rings[i]; if(r.w<=0.) continue;
    vec2 d=p-r.xy; float l=length(d), x=l-r.z*1.15-.05, s=r.w*exp(-r.z*1.5);
    float w=exp(-x*x/(.02+.05*r.z))*s; g+=d/max(l,.03)*cos(x*17.)*w*.5; foam+=w*.28*step(-.12,x);
  }
  if(fs>.05){
    vec2 dir=flow/fs, a=vec2(dot(q,dir),dot(p,vec2(-dir.y,dir.x)));
    a.y+=(texture(noiseTex,vec2(a.x*.03,a.y*.05)).g-.5)*1.4;
    float st=texture(noiseTex,vec2(a.x*.045,a.y*.21)).r*.65+texture(noiseTex,vec2(a.x*.13,a.y*.6)).g*.35;
    foam+=smoothstep(.5,.76,st)*.56*min(fs,1.5);
  }
  vec3 N=normalize(vec3(-g.x,1.,-g.y)), Ns=normalize(vec3(-g.x*.55,1.,-g.y*.55));
  float nv=max(dot(Ns,V),.02), F=.02+.98*pow(1.-nv,5.);
  float vis=sunVis(vP);
  // body: absorption along the refracted path, bed stays visible looking down
  vec3 rd=refract(-V,normalize(mix(vec3(0.,1.,0.),N,.35)),.75); float path=body.x/max(-rd.y,.2);
  float T=exp(-.62*path/body.x-.1*path);
  vec3 bed=vP+rd*path;
  vec3 amb=ambientAt(vec3(0.,1.,0.)), pts=pointsAt(vP,vec3(0.,1.,0.),.5), sunL=vfxSunCol.rgb*.3183;
  vec3 L=amb+sunL*vis*(.35+.65*vfxSun.y)+pts;
  vec3 tone=mix(shallow,deep,smoothstep(.75,.12,T));
  vec3 col=tone*L*(1.-T);
  // low sun shining through small crests
  col+=shallow*sunL*vis*pow(max(dot(-V,normalize(vfxSun.xyz+vec3(0.,-.2,0.))),0.),3.)*sat(.25+(big.x+mid.y)*.6)*.5;
  // caustics land on the bed, so they get proper parallax
  vec2 cu=bed.xz*.13-flow*time*.02;
  float c=min(texture(noiseTex,cu+vec2(.013,.009)*time).a,texture(noiseTex,cu.yx*1.13-vec2(.011,.015)*time).a);
  c=c*c*3.4+c*.7;
  col+=shallow*c*T*(sunL*sunVis(bed)*sat(vfxSun.y*1.6+.1)*2.6+pointsAt(bed,vec3(0.,1.,0.),0.)*1.6);
  col+=mix(deep,shallow,.35+c*1.6)*body.y*(1.-T*.5);
  // reflection
  vec3 R=reflect(-V,Ns); R.y=abs(R.y);
  vec3 refl=skyAt(R,1.);
#ifdef MIRROR
  vec2 mu=vClip.xy/vClip.w*.5+.5+N.xz*vec2(.32,.5)*min(1.,6./dist+.25);
  refl=min(texture(mirrorTex,clamp(mu,.002,.998)).rgb,vec3(30.));
#endif
  col+=refl*F;
  // sun and torch glints; the lobe widens with distance to stay calm
  float gl=mix(900.,160.,sat(dist/45.));
  vec3 Ng=normalize(vec3(-g.x*1.25,1.,-g.y*1.25)), H=normalize(V+vfxSun.xyz);
  vec3 spec=vfxSunCol.rgb*vis*pow(max(dot(Ng,H),0.),gl)*(gl+8.)*.0398*(.02+.98*pow(1.-max(dot(H,V),0.),5.));
  for(int i=0;i<6;i++){
    vec3 d=vfxLP[i].xyz-vP; vec3 h=normalize(normalize(d+1e-5)+V);
    spec+=vfxLC[i].rgb*lightFall(d,vfxLP[i].w)*pow(max(dot(Ng,h),0.),220.)*9.*(.02+.98*pow(1.-max(dot(h,V),0.),5.));
  }
  col+=min(spec,vec3(14.));
  float alpha=1.-T*(1.-F);
  // foam: lace dissolving into bubbles, advected outward from falls in two crossfaded phases
  foam=min(foam,1.25);
  if(foam>.01){
    float a0=fract(time*.35), a1=fract(time*.35+.5), sp=dot(push,push)>0.?2.4:0.;
    float b=mix(lace((q-push*sp*a0)*.3+.37*floor(time*.35)),lace((q-push*sp*a1)*.3+.61*floor(time*.35+.5)),abs(a0*2.-1.));
    float d=lace(q*.93-push*time*.0+vec2(time*.02,0.)); b=b*.72+d*.42;
    float m=smoothstep(.98-foam*.88,1.75-foam*.88,b+.14)*sat(foam*3.);
    vec3 fc=vec3(.86,.9,.9)*(amb*.7+sunL*vis*(.3+.7*sat(dot(N,vfxSun.xyz)))*1.1+pts)*(.6+.5*b);
    col=mix(col,fc,m*.93); alpha=mix(alpha,1.,m*.93);
  }
  float k=fogK(dist);
  gl_FragColor=vec4(mix(vfxFogCol.rgb*alpha,col,k),alpha);
}`;

function grid(o: WaterOptions): VertexData {
  const vd = new VertexData(), pos: number[] = [], idx: number[] = [], hw = o.width / 2, hd = o.depth / 2;
  if (o.shape === 'circle') {
    const rings = Math.max(4, Math.min(40, Math.round(hw / 0.45))), seg = Math.max(24, Math.min(96, Math.round((hw * 6.28) / 0.6)));
    pos.push(0, 0, 0);
    for (let r = 1; r <= rings; r++) for (let s = 0; s < seg; s++) { const a = (s / seg) * Math.PI * 2, R = (r / rings) * hw; pos.push(Math.cos(a) * R, 0, Math.sin(a) * R); }
    const at = (r: number, s: number) => 1 + (r - 1) * seg + (s % seg);
    for (let s = 0; s < seg; s++) {
      idx.push(0, at(1, s), at(1, s + 1));
      for (let r = 1; r < rings; r++) idx.push(at(r, s), at(r + 1, s), at(r + 1, s + 1), at(r, s), at(r + 1, s + 1), at(r, s + 1));
    }
  } else {
    const nx = Math.max(2, Math.min(90, Math.round(o.width / 0.45))), nz = Math.max(2, Math.min(90, Math.round(o.depth / 0.45)));
    for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) pos.push((x / nx) * o.width - hw, 0, (z / nz) * o.depth - hd);
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) { const a = z * (nx + 1) + x, b = a + nx + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  vd.positions = pos;
  vd.indices = idx;
  vd.normals = pos.map((_, i) => (i % 3 === 1 ? 1 : 0));
  return vd;
}

export function createWater(ctx: Ctx, o: WaterOptions): WaterSurface & { heightAt(x: number, z: number): number; setLevel(y: number, bed: number): void } {
  const scene: Scene = ctx.scene, mesh = asVfx(new Mesh('water', scene));
  grid(o).applyToMesh(mesh);
  mesh.position.copyFrom(o.center);
  mesh.freezeWorldMatrix();
  mesh.alphaIndex = 10;
  let time = 0;
  const heightAt = (x: number, z: number) => waterHeightAt(o, x, z, time);
  const moveTo = (y: number) => { o.center.y = mesh.position.y = y; mesh.unfreezeWorldMatrix(); mesh.computeWorldMatrix(true); mesh.freezeWorldMatrix(); };
  if (ctx.headless) return { mesh, heightAt, setLevel: moveTo, ripple() {}, setQuality() {}, update(dt) { time += dt; } };

  const vfx = getVfx(scene);
  const mat: ShaderMaterial = vfx.material('vfxWater', VERTEX, FRAGMENT, ['time', 'area', 'body', 'flow', 'shallow', 'deep', 'spots', 'rings'], ['waveTex', 'mirrorTex']);
  const spots = new Array<number>(32).fill(0), rings = new Array<number>(32).fill(0), given = (o.foamSpots ?? []).slice(0, 8);
  given.forEach((s, i) => { spots[i * 4] = s.x; spots[i * 4 + 1] = s.z; spots[i * 4 + 2] = s.r; });
  mat.setTexture('waveTex', vfx.wave);
  mat.setVector4('area', new Vector4(o.width / 2, o.depth / 2, o.shape === 'circle' ? 1 : 0, o.waveHeight ?? 0.04));
  const body = new Vector4(Math.max(0.1, o.bedDepth), o.emissive ?? 0, o.shoreFoam ? 1 : 0, given.length);
  mat.setVector4('body', body);
  mat.setVector2('flow', new Vector2(o.flow?.x ?? 0, o.flow?.z ?? 0));
  mat.setColor3('shallow', o.shallow);
  mat.setColor3('deep', o.deep);
  mat.setArray4('spots', spots);
  mat.setArray4('rings', rings);
  mesh.material = mat;

  let mirror: MirrorTexture | null = null, shown = false, next = 0, live = 0;
  const show = (on: boolean) => {
    if (!mirror || on === shown) return;
    shown = on;
    const list = scene.customRenderTargets, i = list.indexOf(mirror);
    if (on && i < 0) list.push(mirror); else if (!on && i >= 0) list.splice(i, 1);
  };
  const setQuality = (q: Quality) => {
    const want = q === 'ultra' && !!o.planarReflection;
    if (want === !!mirror) return;
    if (want) {
      mirror = new MirrorTexture('waterMirror', 512, scene, false, Constants.TEXTURETYPE_HALF_FLOAT);
      mirror.mirrorPlane = new Plane(0, -1, 0, o.center.y);
      mirror.refreshRate = 2;
      mirror.renderListPredicate = (m) => m !== mesh && !m.metadata?.vfx && !m.metadata?.noReflect;
      mat.setTexture('mirrorTex', mirror);
    } else {
      show(false);
      mirror!.dispose();
      mirror = null;
      mat.removeTexture('mirrorTex');
    }
    mat.setDefine('MIRROR', want);
  };
  setQuality(ctx.quality);
  mesh.onDisposeObservable.addOnce(() => { show(false); mirror?.dispose(); mat.dispose(); });

  return {
    mesh, heightAt, setQuality,
    setLevel(y, bed) { moveTo(y); body.x = Math.max(0.1, bed); mat.setVector4('body', body); if (mirror) mirror.mirrorPlane = new Plane(0, -1, 0, y); },
    ripple(x, z, strength) {
      const i = next * 4;
      rings[i] = x; rings[i + 1] = z; rings[i + 2] = 0; rings[i + 3] = strength;
      next = (next + 1) % 8;
      live = 8;
    },
    update(dt) {
      time += dt;
      mat.setFloat('time', time);
      if (live) {
        live = 0;
        for (let i = 0; i < 32; i += 4) if (rings[i + 3] > 0) { rings[i + 2] += dt; if (rings[i + 2] > 4) rings[i + 3] = 0; else live++; }
        mat.setArray4('rings', rings);
      }
      if (mirror) { const cam = scene.activeCamera; show(mesh.isEnabled() && !!cam && cam.globalPosition.y > o.center.y && cam.isInFrustum(mesh)); }
    },
  };
}
