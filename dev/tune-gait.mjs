// node dev/tune-gait.mjs : kąt kolana (dotknięcie, środek podporu, wybicie, wymach), sięg nogi i pochylenie dla wierszy chodu; wzorce z biomechaniki biegu w nawiasach
import { G, Gait, UPRIGHT, rollY, rollZ } from '../src/assets/NinaGait.ts';
for (const [v, want] of [[1.9, '5 / 18 / 40 / 60'], [3.2, '18 / 42 / 18 / 90'], [5, '18 / 44 / 18 / 108'], [7.2, '20 / 42 / 18 / 122']]) {
  const g = new Gait(), R = 57.3; g.load(UPRIGHT, v); const o = []; let over = 0, mid = 0, top = 0;
  for (let i = 0; i <= 200; i++) {
    const u = i / 200.01; g.eval(u); const z = g.on ? g.z + rollZ(g.pitch) : g.z, y = g.on ? 0.1 + rollY(g.pitch) : g.y, hy = 0.955 + g.g[G.Y] - g.g[G.BOB] * Math.cos(4 * Math.PI * (u - g.duty / 2)), hz = 0.085 * g.g[G.YAW] * Math.cos(2 * Math.PI * (u - 0.03));
    const d = Math.hypot(z - hz, y - hy), k = 180 - Math.acos(Math.max(-1, Math.min(1, (0.44 ** 2 + 0.415 ** 2 - d * d) / (2 * 0.44 * 0.415)))) * R;
    over = Math.max(over, d - 0.855); if (g.on) mid = u > 0.03 && u < g.duty - 0.03 ? Math.max(mid, k) : mid; else top = Math.max(top, k); o.push([u, k]);
  }
  const at = (u) => o.reduce((a, b) => (Math.abs(b[0] - u) < Math.abs(a[0] - u) ? b : a))[1].toFixed(0);
  console.log(`${v} m/s podpór ${g.duty.toFixed(2)} kolano ${at(0)} / ${mid.toFixed(0)} / ${at(g.duty)} / ${top.toFixed(0)} (${want}) za daleko ${(over * 100).toFixed(1)} cm, tułów ${((g.g[G.LEAN] + g.g[G.TOR]) * R).toFixed(0)}°`);
}
