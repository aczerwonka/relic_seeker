// Numbers behind the pictures: how far planted soles slide, sink or hover, how abruptly joints turn, how high the body reaches.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { type NinaAnimator, J, JOINTS } from '../src/assets/NinaAnimator';
import type { CharacterController } from '../src/gameplay/CharacterController';

const HEEL = new Vector3(0, -0.1, -0.065), BALL = new Vector3(0, -0.1, 0.108);
export interface MoveStats { slideCm: number; slideAt: string; sinkCm: number; sinkAt: string; hoverCm: number; hoverAt: string; popDeg: number; popAt: string; hipJerkCm: number; hipAt: string; topY: number; ms: number }
export function measureMove(an: NinaAnimator, p: CharacterController, frame: () => void, seconds: number): MoveStats {
  const n = an.nodes, K = J.toeR + 1, r2 = (x: number): number => Math.round(x * 100) / 100, prev = n.slice(0, K).map((x) => x.rotationQuaternion!.clone()), w0 = prev.map(() => new Vector3());
  const s: MoveStats = { slideCm: 0, slideAt: '', sinkCm: 0, sinkAt: '', hoverCm: 0, hoverAt: '', popDeg: 0, popAt: '', hipJerkCm: 0, hipAt: '', topY: 0, ms: 0 }, at = (name: string, t: number): string => `${name}@${t.toFixed(2)}`;
  const feet = (an as unknown as { feet: { on: boolean }[]; contact: number }), hold: (Vector3 | null)[] = [null, null, null, null], out = { y: 0, dx: 0, dz: 0 }, q = new Vector3(), hip = n[0].getAbsolutePosition().clone(), hipV = new Vector3(), v = new Vector3();
  let frames = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const c0 = performance.now(); frame(); s.ms += performance.now() - c0; frames++;
    [J.footR, J.footL].forEach((f, i) => {
      const m = n[f].getWorldMatrix(), on = feet.contact > 0 && feet.feet[i].on;
      [HEEL, BALL].forEach((l, k) => {
        Vector3.TransformCoordinatesToRef(l, m, q); const h = i * 2 + k;
        const fw = Vector3.TransformNormal(Vector3.Forward(), m), yaw = Math.atan2(fw.x, fw.z);
        // the step the sole stands on, seen from the ankle
        if (feet.contact === 0 || !p.pose.ground!(n[f].getAbsolutePosition().x, n[f].getAbsolutePosition().z, yaw, out)) { hold[h] = null; return; }
        const gap = q.y - out.y; if (-gap * 100 > s.sinkCm) { s.sinkCm = r2(-gap * 100); s.sinkAt = at(JOINTS[f].name + (on ? '' : ' swing'), t); }
        if (on && gap < 0.012) { const a = hold[h]; if (a) { const e = Math.hypot(q.x - a.x, q.z - a.z) * 100; if (e > s.slideCm) { s.slideCm = r2(e); s.slideAt = at(JOINTS[f].name, t); } } else hold[h] = q.clone(); } else hold[h] = null;
      });
      if (on) { const m2 = Math.min(...[HEEL, BALL].map((l) => Vector3.TransformCoordinates(l, m).y)) - out.y; if (m2 * 100 > s.hoverCm) { s.hoverCm = r2(m2 * 100); s.hoverAt = at(JOINTS[f].name, t); } }
    });
    for (let j = 0; j < K; j++) {
      const a = n[j].rotationQuaternion!, d = a.multiply(prev[j].conjugate()), g = d.w < 0 ? -2 : 2, w = new Vector3(d.x * g, d.y * g, d.z * g), e = w.subtract(w0[j]).length() * 57.3;
      if (frames > 2 && e > s.popDeg) { s.popDeg = r2(e); s.popAt = at(JOINTS[j].name, t); }
      w0[j].copyFrom(w); prev[j].copyFrom(a);
    }
    n[0].getAbsolutePosition().subtractToRef(hip, v); const je = v.subtract(hipV).length() * 100; if (frames > 2 && je > s.hipJerkCm) { s.hipJerkCm = r2(je); s.hipAt = at('', t); } hipV.copyFrom(v); hip.copyFrom(n[0].getAbsolutePosition());
    // crown, shoulder blades with the pack, hips
    for (const [j, x, y, z] of [[J.head, 0, 0.2, 0], [J.head, 0, 0.14, -0.1], [J.chest, 0, 0.12, -0.26], [J.chest, 0, -0.06, -0.26], [J.hips, 0, 0, -0.14]] as const) s.topY = Math.max(s.topY, r2(Vector3.TransformCoordinates(new Vector3(x, y, z), n[j].getWorldMatrix()).y - p.feet.y));
  }
  s.ms = r2(s.ms / frames);
  return s;
}
