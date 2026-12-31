import { describe, expect, it } from 'vitest';
import { B, BeastRig, type Act, type BeastPose, LEG, joints } from '../../src/assets/beasts/rig';
import { SPECIES, type FurKind } from '../../src/assets/beasts/species';

const nodes = (): never[] => Array.from({ length: Object.keys(B).length }, () => ({ position: { set() {} }, rotationQuaternion: { set() {} } })) as never[];
const pose = (o: Partial<BeastPose> = {}): BeastPose => ({ speed: 0, turn: 0, low: 0, act: '', t: 0, lookY: 0, lookP: 0, snarl: 0, ...o });
const kinds = Object.keys(SPECIES) as FurKind[];

describe('szkielet zwierząt', () => {
  it.each(kinds)('%s: stoi na łapach, w biegu nie ślizga się i nie wystawia kolan ponad grzbiet', (k) => {
    const s = SPECIES[k], worst: string[] = [];
    for (const [v, low] of [[0, 0], [0, 1], [s.gait.walk, 0], [s.gait.walk, 1], [s.gait.trot, 0.6], [s.gait.run, 0], [s.gait.run, 0.3]]) {
      const r = new BeastRig(s, nodes()), P = (r as unknown as { P: number[][] }).P, p = pose({ speed: v, low }), H = s.pelvis[1]; const slides: number[] = [], prev = [false, false, false, false]; let knee = -9, under = 9, n = 0;
      for (let i = 0; i < 90; i++) r.update(1 / 60, p);
      let was = P.map((q) => [...q]);
      for (let i = 0; i < 180; i++) {
        r.update(1 / 60, p);
        const down = (r as unknown as { down: boolean[] }).down;
        LEG.forEach((o, l) => {
          const y = P[o + 3][1], pad = (l < 2 ? s.hind : s.fore)[3][1]; under = Math.min(under, y - pad);
          if (down[l] && prev[l]) { slides.push(Math.abs((P[o + 3][2] - was[o + 3][2]) * 60 + v)); n++; }
          prev[l] = down[l];
          if (l < 2) knee = Math.max(knee, P[o + 1][1] - P[B.pelvis][1]);
          for (const q of P[o + 3]) expect(Number.isFinite(q)).toBe(true);
        });
        was = P.map((q) => [...q]);
      }
      expect(n).toBeGreaterThan(20); const slide = slides.sort((a, c) => a - c)[Math.floor(slides.length * 0.85)];
      if (slide > 0.35 + v * 0.15) worst.push(`v ${v} low ${low}: poślizg ${slide.toFixed(2)} m/s`);
      if (knee > 0.02 * H) worst.push(`v ${v} low ${low}: kolano ${knee.toFixed(3)} m nad biodrem`);
      if (under < -0.03) worst.push(`v ${v} low ${low}: łapa ${under.toFixed(3)} m w ziemi`);
    }
    expect(worst).toEqual([]);
  });
  it.each(kinds)('%s: każdy ruch zaczyna się i kończy blisko postawy, bez skoków między klatkami', (k) => {
    const s = SPECIES[k], at = joints(s);
    for (const act of ['bite', 'leap', 'swipe', 'rear', 'howl', 'hit', 'dead'] as Act[]) {
      const r = new BeastRig(s, nodes()), P = (r as unknown as { P: number[][] }).P; for (let i = 0; i < 60; i++) r.update(1 / 60, pose());
      let was = P.map((q) => [...q]), jump = 0, where = '';
      for (let i = 1; i <= 90; i++) { r.update(1 / 60, pose({ act, t: i / 90 })); P.forEach((q, j) => { const d = Math.hypot(q[0] - was[j][0], q[1] - was[j][1], q[2] - was[j][2]); if (d > jump) { jump = d; where = `${at[j].name} t ${(i / 90).toFixed(2)}`; } }); was = P.map((q) => [...q]); }
      expect(jump, `${act}: ${where}`).toBeLessThan(0.17 * s.pelvis[1] + 0.05);
      const head = P[B.head]; if (act === 'dead') expect(head[1]).toBeLessThan(s.pelvis[1] * 0.75); else expect(Math.abs(head[1] - at[B.head].at[1])).toBeLessThan(0.3 * s.pelvis[1]);
    }
  });
});
