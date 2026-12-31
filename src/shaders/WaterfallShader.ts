import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Ctx, Quality, Waterfall, WaterfallOptions } from '../core/contracts';
import { CLOUD_FRAGMENT, CLOUD_VERTEX_HEAD, VFX_GLSL, asVfx, getVfx, quadCloud } from './Fx';

const G = 9.81, V0 = 1.6;
const fallTime = (y: number) => (Math.sqrt(V0 * V0 + 2 * G * Math.max(0, y)) - V0) / G;

const VERTEX = VFX_GLSL + /* glsl */ `
attribute vec3 position; attribute vec3 normal; attribute vec2 uv; attribute vec2 uv2;
uniform mat4 world; uniform mat4 viewProjection; uniform float time; uniform vec4 size;
varying vec3 vP; varying vec3 vN; varying vec3 vT; varying vec4 vF; // metres across, fall time, fall 0..1, layer
void main(void){
  vF=vec4(uv,uv2);
  vec3 p=(world*vec4(position,1.)).xyz; vN=normalize((world*vec4(normal,0.)).xyz); vT=normalize((world*vec4(1.,0.,0.,0.)).xyz);
  p.y+=(sin(uv.x*1.7+uv2.y)*.09+sin(uv.x*4.3+1.)*.05)*smoothstep(.25,0.,uv2.x);
  p+=vN*(sin((uv.y-time)*5.+uv.x*1.3+uv2.y*2.)*.07+sin((uv.y-time)*11.+uv.x*2.9)*.03)*smoothstep(0.,.3,uv2.x);
  vP=p; gl_Position=viewProjection*vec4(p,1.);
}`;
const FRAGMENT = VFX_GLSL + /* glsl */ `
uniform vec3 cameraPosition; uniform float time; uniform vec4 size; // width, height, layer count
varying vec3 vP; varying vec3 vN; varying vec3 vT; varying vec4 vF;
void main(void){
  // a parcel keeps its pattern while it falls: sampling by release time stretches and accelerates the streaks like real water
  float x=vF.x, rel=vF.y-time, h=vF.z, la=vF.w, hs=sat(h);
  float wob=(texture(noiseTex,vec2(x*.05+la*.3,rel*.11)).g-.5)*hs;
  x+=wob*1.1;
  vec2 u1=vec2(x*.31+la*.37,rel*.5), u2=vec2(x*1.05-la*.23,rel*.95+la*.5), u3=vec2(x*.11+la*.71,rel*.42);
  float n1=texture(noiseTex,u1).r, n2=texture(noiseTex,u2).g, n3=texture(noiseTex,u3).r;
  float nx=texture(noiseTex,u1+vec2(.012,0.)).r-n1, nx2=texture(noiseTex,u2+vec2(.015,0.)).g-n2;
  // the rock lip divides the flow into thick ropes and thin veils that stay in place
  float rope=texture(noiseTex,vec2(vF.x*.085+la*.13+.21,.37+la*.21)).r*.65+texture(noiseTex,vec2(vF.x*.27-la*.2,.71)).g*.35;
  float d=n1*.42+n2*.26+n3*.4-.04+(rope-.5)*mix(.35,.85,hs);
  float open=la<.5?mix(.02,.36,smoothstep(.0,.9,h)):mix(.34,.5,smoothstep(0.,.55,h))+.03*la;
  float a=smoothstep(open,open+.2,d);
  // ragged sides
  float e=1.-abs(vF.x)/(size.x*.5);
  a*=smoothstep(.0,.16,e-(1.-n1)*.2*(.3+hs)-(1.-n3)*.2*hs-(1.-rope)*.12);
  a*=smoothstep(-.02,.0,h+.004)*mix(1.,.72,smoothstep(.85,1.,h));
  if(a<.004) discard;
  vec3 V=normalize(cameraPosition-vP); float dist=distance(cameraPosition,vP);
  vec3 N=normalize(vN-vT*(nx*3.2+nx2*2.2)+vec3(0.,.12,0.));
  float vis=sunVis(vP+vN*.15), nl=dot(N,vfxSun.xyz), aer=smoothstep(-.03,.2,h+(n2-.5)*.22);
  vec3 sunL=vfxSunCol.rgb*.3183*vis;
  // aerated water scatters: wrapped front light plus light bleeding through from behind
  vec3 L=ambientAt(N)*.85+sunL*(sat(nl*.72+.28)+.35*pow(max(dot(-V,vfxSun.xyz),0.),3.))+pointsAt(vP,N,.45);
  vec3 white=mix(vec3(.2,.31,.35),vec3(.86,.89,.88),smoothstep(open,open+.46,d+(n1-.5)*.5+(n2-.5)*.35));
  vec3 glass=vec3(.16,.3,.31);
  vec3 col=mix(glass,white,aer)*L;
  float F=.02+.98*pow(1.-max(dot(N,V),0.),5.);
  col+=skyAt(reflect(-V,N),2.)*F*(1.-aer*.75)*.8;
  col+=vfxSunCol.rgb*vis*pow(max(dot(N,normalize(V+vfxSun.xyz)),0.),70.)*mix(.55,.1,aer);
  a*=mix(.78,mix(.96,.8,la*.5),aer);
  gl_FragColor=vec4(mix(vfxFogCol.rgb,col,fogK(dist))*a,a);
}`;

const FOAM_VERTEX = VFX_GLSL + /* glsl */ `
attribute vec3 position; uniform mat4 world; uniform mat4 viewProjection; varying vec3 vP; varying vec2 vL;
void main(void){ vL=position.xz; vP=(world*vec4(position,1.)).xyz; gl_Position=viewProjection*vec4(vP,1.); }`;
const FOAM_FRAGMENT = VFX_GLSL + /* glsl */ `
uniform vec3 cameraPosition; uniform float time; uniform vec4 size; varying vec3 vP; varying vec2 vL;
void main(void){
  vec2 q=vL/vec2(size.x*.5,1.); float side=max(abs(vL.x)-size.x*.42,0.); vec2 o=vec2(sign(vL.x)*side,vL.y); float r=length(o)/2.3;
  vec2 dir=o/max(length(o),.05);
  float a0=fract(time*.55), a1=fract(time*.55+.5);
  vec4 A=texture(noiseTex,(vL-dir*a0*1.7)*.33+floor(time*.55)*.37), B=texture(noiseTex,(vL-dir*a1*1.7)*.33+floor(time*.55+.5)*.61);
  vec4 n=mix(A,B,abs(a0*2.-1.)); float fine=texture(noiseTex,vL*.9-dir*time*.02+time*vec2(.31,.23)).r;
  float d=n.b*.6+n.r*.5+fine*.3;
  float a=smoothstep(r*1.1+.02,r*1.1+.42,d)*smoothstep(1.,.7,r);
  if(a<.004) discard;
  vec3 N=normalize(vec3((n.r-.5)*1.4,1.,(n.g-.5)*1.4));
  vec3 L=ambientAt(N)+vfxSunCol.rgb*.3183*sunVis(vP+vec3(0.,.3,0.))*(.35+.65*sat(dot(N,vfxSun.xyz)))+pointsAt(vP,N,.4);
  vec3 c=vec3(.93,.96,.95)*L*(.62+.5*d);
  gl_FragColor=vec4(mix(vfxFogCol.rgb,c,fogK(distance(cameraPosition,vP)))*a*.95,a*.95);
}`;

const SPRAY_VERTEX = CLOUD_VERTEX_HEAD + /* glsl */ `
uniform mat4 world; uniform vec4 size; uniform vec4 part; // counts: mist, spray crown, falling drops; bulge
void main(void){
  float i=position.z; vec3 X=normalize(world[0].xyz), O=normalize(world[2].xyz), top=world[3].xyz;
  vec3 base=top-vec3(0.,size.y,0.)+O*part.w; vec3 p; float s,a,w=size.x; vQ=position.xy; vCol=vec4(0.);
  if(i<part.x){ // mist rolling out of the plunge zone
    float T=3.4+uv2.x*2.6, k=fract(time/T+uv2.y), kk=1.-(1.-k)*(1.-k);
    p=base+X*(uv.x-.5)*w*(.95+.75*kk*uv2.y)+O*(uv.y*.9-.1+kk*(1.1+uv2.x*3.6))+vec3(0.,.25+kk*(.5+uv.y*2.6)*(.4+size.y*.045),0.);
    p+=vec3(sin(time*.5+uv.x*20.),0.,cos(time*.4+uv.y*20.))*.25*k;
    s=(.55+uv2.x*.7+kk*1.7)*min(1.,.35+w*.11); a=smoothstep(0.,.12,k)*(1.-k)*(1.-k*.4)*.13; vInfo=vec4(0.,0.,uv.x+uv2.y,0.);
    p+=(camR()*vQ.x+camU()*vQ.y)*s;
  } else if(i<part.x+part.y){ // crown of drops thrown up by the impact
    float T=.55+uv2.x*.55, k=fract(time/T+uv2.y)*T; vec3 v=X*(uv.x-.5)*2.6+O*(uv.y*2.6-.3)+vec3(0.,1.6+uv2.x*3.4,0.);
    p=base+X*(fract(uv.x*7.3)-.5)*w*.95+O*(fract(uv.y*5.7)-.4)*.7+v*k-vec3(0.,4.9*k*k,0.);
    vec3 vel=v-vec3(0.,9.8*k,0.); s=.016+uv2.y*.022; a=.75*smoothstep(0.,.05,k); vInfo=vec4(2.,.15,uv.x,0.);
    p=stretched(p,normalize(vel),vQ,s,s*1.5+length(vel)*.012);
  } else if(i<part.x+part.y+part.z){ // drops torn off the sheet
    float T=${(1 / G).toFixed(5)}*(sqrt(${(V0 * V0).toFixed(3)}+19.62*size.y)-${V0.toFixed(2)}), k=fract(time/T+uv2.y)*T, y=${V0.toFixed(2)}*k+4.905*k*k;
    float side=uv.x<.5?-1.:1., f=y/size.y;
    float ax=uv.y<.55?side*(w*.5-.35+fract(uv.x*9.1)*(.2+.9*f)):(fract(uv.x*9.1)-.5)*w*.95;
    p=top+X*ax+O*(part.w*sqrt(max(f,0.))+.12+uv2.x*.55*f)-vec3(0.,y,0.);
    s=.014+uv2.x*.018; a=.6*smoothstep(0.,.15,f)*smoothstep(1.,.93,f); vInfo=vec4(2.,.15,uv.x,0.);
    p=stretched(p,vec3(0.,1.,0.),vQ,s,.05+(${V0.toFixed(2)}+9.8*k)*.016);
  } else { gl_Position=vec4(2.,2.,2.,1.); return; }
  float d=distance(p,cameraPosition);
  a*=smoothstep(.4,i<part.x?8.:2.,d);
  float vis=sunVis(p+O*.2), fwd=pow(max(dot(normalize(p-cameraPosition),vfxSun.xyz),0.),3.);
  vec3 L=ambientAt(vec3(0.,1.,0.))*.85+vfxSunCol.rgb*.3183*vis*(.6+.5*fwd)+pointsAt(p,vec3(0.,1.,0.),1.);
  vCol=vec4(mix(vfxFogCol.rgb,vec3(.93,.96,.97)*L,fogK(d)),a);
  gl_Position=viewProjection*vec4(p,1.);
}`;

const LAYERS = 3;
/** local space: x across, y up, z = out; origin at the top edge */
function sheet(o: WaterfallOptions, bulge: number): VertexData {
  const nx = 16, ny = 30, pos: number[] = [], nor: number[] = [], uv: number[] = [], uv2: number[] = [], idx: number[] = [];
  for (let l = 0; l < LAYERS; l++) {
    const off = l * 0.17, wide = o.width * (1 - l * 0.05);
    for (let j = 0; j <= ny; j++) {
      const lead = j < 3, v = lead ? 0 : (j - 2) / (ny - 2), y = o.height * v * v * (0.35 + 0.65 * v); // denser rows at the curved lip
      const fr = y / o.height, z = lead ? -0.7 + j * 0.3 : Math.sqrt(fr) * bulge, slope = lead ? 4 : bulge / (2 * Math.sqrt(Math.max(fr, 0.002)) * o.height);
      const ny0 = slope / Math.hypot(slope, 1), nz0 = 1 / Math.hypot(slope, 1);
      for (let i = 0; i <= nx; i++) {
        const u = (i / nx) * 2 - 1, back = u * u * 0.45 * Math.min(1, fr * 4 + 0.1);
        pos.push(u * wide * 0.5, -y + ny0 * off * 0.3 + (lead ? 0.05 : 0), z + off * Math.min(1, fr * 6) - back);
        const nl = 1 / Math.hypot(u * 0.35, 1);
        nor.push(u * 0.35 * nl, ny0 * nl, nz0 * nl);
        uv.push(u * o.width * 0.5, lead ? -(3 - j) * 0.14 : fallTime(y));
        uv2.push(lead ? 0 : fr, l);
      }
    }
    const base = l * (nx + 1) * (ny + 1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, b = a + nx + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  const vd = new VertexData();
  vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.uvs2 = uv2; vd.indices = idx;
  return vd;
}

export function createWaterfall(ctx: Ctx, o: WaterfallOptions): Waterfall {
  const { scene } = ctx, root = new TransformNode('waterfall', scene), bulge = o.bulge ?? 0.8;
  root.position.copyFrom(o.top);
  root.rotation.y = Math.atan2(o.out.x, o.out.z);
  const fall = asVfx(new Mesh('waterfallSheet', scene));
  sheet(o, bulge).applyToMesh(fall);
  fall.parent = root;
  fall.alphaIndex = 30;
  let active = true;
  if (ctx.headless) return { root, update() {}, setQuality() {}, setActive(on) { root.setEnabled(on); } };

  const vfx = getVfx(scene), size = new Vector4(o.width, o.height, LAYERS, 0), part = new Vector4(0, 0, 0, bulge);
  const mats: ShaderMaterial[] = [
    vfx.material('vfxFall', VERTEX, FRAGMENT, ['time', 'size']),
    vfx.material('vfxFallFoam', FOAM_VERTEX, FOAM_FRAGMENT, ['time', 'size']),
    vfx.material('vfxFallSpray', SPRAY_VERTEX, CLOUD_FRAGMENT, ['time', 'size', 'part']),
  ];
  mats.forEach((m) => m.setVector4('size', size));
  mats[2].setVector4('part', part);
  fall.material = mats[0];

  const foam = asVfx(new Mesh('waterfallFoam', scene)), fd = new VertexData(), hw = o.width / 2 + 2.2;
  fd.positions = [-hw, 0, -2.3, hw, 0, -2.3, hw, 0, 2.3, -hw, 0, 2.3];
  fd.indices = [0, 1, 2, 0, 2, 3];
  fd.applyToMesh(foam);
  foam.parent = root;
  foam.position.set(0, -o.height + 0.07, bulge);
  foam.material = mats[1];
  foam.alphaIndex = 20;

  const spray = quadCloud('waterfallSpray', scene, 420, 1234);
  spray.setBoundingInfo(new BoundingInfo(new Vector3(-hw, -o.height - 1, -2), new Vector3(hw, 1, bulge + 6)));
  spray.parent = root;
  spray.material = mats[2];
  spray.alphaIndex = 40;

  const indices = fall.getTotalIndices(); // CPU copies are dropped after loading
  const setQuality = (q: Quality) => {
    const k = Math.max(0.35, Math.min(1.2, o.width / 7)) * (q === 'ultra' ? 1 : 0.6);
    part.x = Math.round(70 * k); part.y = Math.round(120 * k); part.z = Math.round(150 * k);
    // the front veil is the most expensive overdraw
    fall.subMeshes[0].indexCount = (indices / LAYERS) * (q === 'ultra' ? 3 : 2);
  };
  setQuality(ctx.quality);
  root.computeWorldMatrix(true);
  let time = 20;
  return {
    root, setQuality,
    update(dt) { if (!active) return; time += dt; for (const m of mats) m.setFloat('time', time); },
    setActive(on) { active = on; root.setEnabled(on); },
  };
}
