import { defineConfig } from '@playwright/test';

// SwiftShader renders on the CPU: generous timeouts, a single worker
const base = process.env.BASE_URL;
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 420_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: base ?? 'http://127.0.0.1:4173/',
    viewport: { width: 960, height: 540 },
    ignoreHTTPSErrors: true,
    actionTimeout: 90_000,
    launchOptions: {
      args: process.env.GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
    channel: 'chromium',
  },
  webServer: base ? undefined : { command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort', url: 'http://127.0.0.1:4173/', reuseExistingServer: true },
});
