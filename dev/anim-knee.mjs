// node dev/anim-knee.mjs [speed ...]: thigh / knee / foot pitch and ankle path of one leg over a cycle, straight from the gait model
import { G, Gait, UPRIGHT, UPSTAIRS, DOWNSTAIRS, PUSHING, PULLING, WADE, rollY, rollZ } from '../src/assets/NinaGait.ts';
const sets = { up: UPRIGHT, su: UPSTAIRS, sd: DOWNSTAIRS, push: PUSHING, pull: PULLING, wade: WADE };
for (const a of process.argv.slice(2)) {
  const [n, sp] = a.includes(':') ? a.split(':') : ['up', a], v = +sp, g = new Gait(), S = sets[n], R = 57.3; g.load(S, v);
  console.log(`${n} ${v} m/s duty ${g.duty.toFixed(2)} cadence ${((2 * v) / g.g[G.L] * 60).toFixed(0)}/min`);
  let p0 = 0;
  for (let i = 0; i < 25; i++) {
    const u = i / 24.001; g.eval(u);
    const z = g.on ? g.z + rollZ(g.pitch) : g.z, y = g.on ? 0.1 + rollY(g.pitch) : g.y, hy = 0.955 + g.g[G.Y] - g.g[G.BOB] * Math.cos(4 * Math.PI * (u - g.duty / 2)), hz = S.hipZ + 0.085 * g.g[G.YAW] * Math.cos(2 * Math.PI * (u - 0.03));
    const dz = z - hz, dy = y - hy, d = Math.hypot(dz, dy), c = (0.44 ** 2 + 0.415 ** 2 - d * d) / (2 * 0.44 * 0.415), k = 180 - Math.acos(Math.max(-1, Math.min(1, c))) * R;
    const t = Math.atan2(dz, -dy) * R + Math.acos(Math.max(-1, Math.min(1, (0.44 ** 2 + d * d - 0.415 ** 2) / (2 * 0.44 * d)))) * R;
    console.log(u.toFixed(2), g.on ? 'on ' : '   ', `ankle ${z.toFixed(3)} ${y.toFixed(3)} thigh ${t.toFixed(0)} knee ${k.toFixed(0)}${d > 0.853 ? ' OVER ' + (d - 0.855).toFixed(3) : ''} dk ${(k - p0).toFixed(0)} pitch ${(g.pitch * R).toFixed(0)} flex ${(g.pitch * R + t - k).toFixed(0)}`); p0 = k;
  }
}
