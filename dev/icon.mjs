// Ikona na ekran początkowy telefonu (iOS chce PNG): node dev/icon.mjs
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium' }), p = await b.newPage();
for (const s of [180, 512]) {
  await p.setViewportSize({ width: s, height: s });
  await p.setContent(`<style>body{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 32 32"><rect width="32" height="32" fill="#123b3f"/><g transform="translate(16 16) scale(.82) translate(-16 -16)" stroke="#e9b44c" stroke-width="2.4" stroke-linecap="round"><circle cx="16" cy="16" r="5.4" fill="#e9b44c"/><path d="M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2 2M22.5 22.5l2 2M24.5 7.5l-2 2M9.5 22.5l-2 2"/></g></svg>`);
  await p.screenshot({ path: `public/icon-${s}.png` });
}
await b.close();
