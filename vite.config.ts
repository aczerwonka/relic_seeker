import { defineConfig } from 'vite';

// base './' : ta sama paczka działa pod /gry/relicseeker/ na Apache i pod vite preview
export default defineConfig({
  base: './',
  optimizeDeps: { exclude: ['@babylonjs/havok'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 6000, assetsInlineLimit: 0 },
  server: { host: '127.0.0.1' },
});
