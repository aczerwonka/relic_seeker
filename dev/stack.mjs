// Stos głównego wątku co kilka sekund
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: process.argv[2] === 'swift' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } }), c = await p.context().newCDPSession(p), t0 = Date.now();
await c.send('Debugger.enable'); c.on('Debugger.paused', (e) => { console.log(((Date.now() - t0) / 1000).toFixed(1), e.callFrames.slice(0, 9).map((f) => `${f.functionName}:${f.location.lineNumber + 1}`).join(' < ')); c.send('Debugger.resume').catch(() => 0); });
p.goto(process.env.URL0 ?? 'http://127.0.0.1:4180/?shot&q=balanced').catch(() => 0);
const iv = setInterval(() => c.send('Debugger.pause').catch(() => 0), 2500);
await new Promise((r) => setTimeout(r, +(process.argv[3] ?? 45) * 1000)); clearInterval(iv); process.exit(0);
