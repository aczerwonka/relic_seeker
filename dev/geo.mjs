// Które siatki zajmują pamięć: node dev/geo.mjs [jakość]
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] }), p = await b.newPage({ viewport: { width: 640, height: 360 } });
await p.goto((process.env.URL0 ?? 'http://localhost/gry/relicseeker/') + '?shot&q=' + (process.argv[2] ?? 'safe'));
await p.waitForFunction(() => window.__GAME_DEBUG__ && !document.querySelector('.load'), null, { timeout: 120000 });
console.log(await p.evaluate(() => {
  const s = __GAME_DEBUG__.session.ctx.scene, by = {}, kinds = {}, seen = new Set(); let inst = 0;
  for (const m of s.meshes) {
    const g = m.geometry; if (m.thinInstanceCount) inst += m.thinInstanceCount * 64; if (!g || seen.has(g)) continue; seen.add(g);
    let bytes = g.getTotalIndices() * (g.getTotalVertices() > 65535 ? 4 : 2); const ks = g.getVerticesDataKinds(), bufs = new Set();
    for (const k of ks) { const vb = g.getVertexBuffer(k); const n = g.getTotalVertices() * vb.byteStride; if (bufs.has(vb._buffer)) continue; bufs.add(vb._buffer); bytes += n; kinds[k] = (kinds[k] ?? 0) + n / 1048576; }
    const z = Math.round(m.getBoundingInfo().boundingSphere.centerWorld.z), key = (m.material?.name ?? '-') + ' | ' + m.name.replace(/[\d.]+/g, '#').slice(0, 30), o = (by[key] ??= [0, 0, 0]); o[0]++; o[1] += bytes / 1048576; o[2] += g.getTotalVertices();
  }
  return Object.entries(by).sort((a, b) => b[1][1] - a[1][1]).slice(0, 32).map(([k, v]) => `${v[1].toFixed(1)} MB ${v[0]}× ${v[2]} w. ${k}`).join('\n') + '\n' + JSON.stringify(kinds) + ' inst ' + (inst / 1048576).toFixed(1);
}));
await b.close();
