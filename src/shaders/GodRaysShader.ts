import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Ctx, GodRay, GodRayOptions, Quality } from '../core/contracts';
import { CLOUD_FRAGMENT, CLOUD_VERTEX_HEAD, VFX_GLSL, asVfx, getVfx, quadCloud } from './Fx';

const FRAME = /* glsl */ `uniform vec3 org; uniform vec3 ax; uniform vec3 az; uniform vec3 ad; uniform vec4 cone; uniform vec4 tint; // cone: r top, r bottom, length, time seed; tint.a intensity
`;
const VERTEX = `precision highp float; attribute vec3 position; uniform mat4 world; uniform mat4 viewProjection; varying vec3 vP;
void main(void){ vP=(world*vec4(position,1.)).xyz; gl_Position=viewProjection*vec4(vP,1.); }`;
const FRAGMENT = VFX_GLSL + FRAME + /* glsl */ `
uniform vec3 cameraPosition; uniform float time; uniform float steps; varying vec3 vP;
void main(void){
  vec3 w=cameraPosition-org, rd=normalize(vP-cameraPosition);
  vec3 o=vec3(dot(w,ax),dot(w,ad),dot(w,az)), d=vec3(dot(rd,ax),dot(rd,ad),dot(rd,az));
  float a=cone.x, b=(cone.y-cone.x)/cone.z, L=cone.z;
  // analytic entry/exit, so no polygon edge is ever visible
  float t0=0., t1=1e4, dy=abs(d.y)<1e-4?1e-4:d.y, s0=-o.y/dy, s1=(L-o.y)/dy;
  t0=max(t0,min(s0,s1)); t1=min(t1,max(s0,s1));
  float A=dot(d.xz,d.xz)-b*b*d.y*d.y, k=a+b*o.y, B=dot(o.xz,d.xz)-b*d.y*k, C=dot(o.xz,o.xz)-k*k;
  if(A>1e-4){ float D=B*B-A*C; if(D<=0.) discard; D=sqrt(D); t0=max(t0,(-B-D)/A); t1=min(t1,(-B+D)/A); }
  else { float R=max(cone.x,cone.y); float a2=max(dot(d.xz,d.xz),1e-5), b2=dot(o.xz,d.xz), D=b2*b2-a2*(dot(o.xz,o.xz)-R*R); if(D<=0.) discard; D=sqrt(D); t0=max(t0,(-b2-D)/a2); t1=min(t1,(-b2+D)/a2); }
  if(t1<=t0) discard;
  float dt=(t1-t0)/steps, j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), sum=0.;
  for(float i=0.;i<steps;i+=1.){
    float t=t0+(i+j)*dt; vec3 p=o+d*t; float y=p.y/L, r=max(a+b*p.y,.01); vec2 q=p.xz/r; float rr=sat(1.-dot(q,q));
    float shaft=texture(noiseTex,q*.17+cone.w+vec2(time*.004,0.)).r; // constant along the beam: distinct sub-shafts
    float dust=texture(noiseTex,vec2(p.x*.09+p.z*.05+time*.011,p.y*.045-time*.017+cone.w)).g;
    sum+=rr*rr*smoothstep(.22,.72,shaft)*(.35+1.3*dust*dust*1.6)*smoothstep(0.,.05,y)*smoothstep(1.,.62,y)*mix(1.25,.65,y)*smoothstep(.4,4.,t);
  }
  float thick=sum*dt/(.5*(cone.x+cone.y)+.3);
  float ph=.75+.9*pow(max(dot(rd,-ad),0.),3.);
  vec3 c=tint.rgb*tint.a*(1.-exp(-thick*1.15))*ph*mix(fogK(t0),1.,.4);
  gl_FragColor=vec4(c+(j-.5)*.004*c,1.);
}`;
const MOTES = CLOUD_VERTEX_HEAD + FRAME + /* glsl */ `
void main(void){
  float ph=uv.x*6.283, y=fract(uv2.x+time*.006*(.5+uv2.y)), r=mix(cone.x,cone.y,y)*sqrt(uv.y)*.9, an=ph+sin(time*.07+uv2.y*30.)*.5;
  vec3 p=org+ad*y*cone.z+(ax*cos(an)+az*sin(an))*r+vec3(sin(time*.3+ph),sin(time*.23+ph*2.),cos(time*.27+ph))*.18;
  float d=distance(p,cameraPosition), tw=.5+.5*sin(time*(.6+uv2.y*1.6)+ph*3.), s=.008+.014*uv2.y*uv2.y;
  vQ=position.xy; vInfo=vec4(1.,1.,uv.x,0.);
  vCol=vec4(tint.rgb*3.2,tint.a*tw*tw*smoothstep(0.,.1,y)*smoothstep(1.,.75,y)*(1.-uv.y*.7)*smoothstep(.4,1.6,d)*smoothstep(38.,18.,d));
  gl_Position=viewProjection*vec4(p+(camR()*vQ.x+camU()*vQ.y)*s*(1.+d*.05),1.);
}`;

export function createGodRay(ctx: Ctx, o: GodRayOptions): GodRay {
  const { scene } = ctx, root = new TransformNode('godRay', scene), dir = o.dir.normalizeToNew();
  root.position.copyFrom(o.from);
  // local -Y looks along the beam
  root.rotationQuaternion = Quaternion.FromUnitVectorsToRef(new Vector3(0, -1, 0), dir, new Quaternion());
  let intensity = o.intensity ?? 0.6;
  if (ctx.headless) return { root, update() {}, setQuality() {}, setIntensity(v) { intensity = v; } };

  const vfx = getVfx(scene), U = ['org', 'ax', 'az', 'ad', 'cone', 'tint', 'time'];
  const beam = asVfx(CreateCylinder('godRayBeam', { height: o.length, diameterTop: o.radiusTop * 2.12, diameterBottom: o.radiusBottom * 2.12, tessellation: 20 }, scene));
  beam.position.y = -o.length / 2;
  beam.parent = root;
  beam.alphaIndex = 60;
  const bm = vfx.material('vfxGodRay', VERTEX, FRAGMENT, [...U, 'steps'], [], true), mm = vfx.material('vfxGodMote', MOTES, CLOUD_FRAGMENT, U);
  const motes = quadCloud('godRayMotes', scene, Math.min(160, Math.round(o.length * (o.radiusTop + o.radiusBottom) * 2.2)), 77);
  const R = Math.max(o.radiusTop, o.radiusBottom);
  motes.setBoundingInfo(new BoundingInfo(new Vector3(-R, -o.length, -R), new Vector3(R, 0, R)));
  motes.parent = root;
  motes.alphaIndex = 61;
  beam.material = bm;
  motes.material = mm;
  bm.backFaceCulling = true;

  const ax = Vector3.Cross(dir, Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize(), az = Vector3.Cross(ax, dir);
  const seed = Math.abs(Math.sin(o.from.x * 12.9 + o.from.z * 78.2)) % 1, tint = new Vector4(o.color.r, o.color.g, o.color.b, intensity);
  const cone = new Vector4(o.radiusTop, o.radiusBottom, o.length, seed);
  for (const m of [bm, mm]) { m.setVector3('org', o.from); m.setVector3('ax', ax); m.setVector3('az', az); m.setVector3('ad', dir); m.setVector4('cone', cone); m.setVector4('tint', tint); }
  let time = seed * 50, inside = false;
  const setQuality = (q: Quality) => { bm.setFloat('steps', q === 'ultra' ? 18 : 9); motes.setEnabled(q === 'ultra'); };
  setQuality(ctx.quality);
  return {
    root, setQuality,
    setIntensity(v) { intensity = v; tint.w = v; root.setEnabled(v > 0.002); },
    update(dt) {
      time += dt;
      bm.setFloat('time', time);
      mm.setFloat('time', time);
      const cam = scene.activeCamera;
      if (!cam) return;
      // from within, front faces are behind the eye: draw the back faces without depth test instead
      const p = cam.globalPosition, x = p.x - o.from.x, y = p.y - o.from.y, z = p.z - o.from.z, s = x * dir.x + y * dir.y + z * dir.z;
      const r = (o.radiusTop + ((o.radiusBottom - o.radiusTop) * s) / o.length) * 1.12 + 0.6, now = s > -0.6 && s < o.length + 0.6 && x * x + y * y + z * z - s * s < r * r;
      if (now !== inside) {
        inside = now;
        bm.cullBackFaces = !now;
        bm.depthFunction = now ? Constants.ALWAYS : 0;
      }
    },
  };
}
