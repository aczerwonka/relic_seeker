import { defineConfig, mergeConfig } from 'vite';
import base from '../vite.config.ts';
// own dependency cache: several dev servers run on this project at the same time
export default mergeConfig(base, defineConfig({ root: new URL('..', import.meta.url).pathname, cacheDir: 'node_modules/.vite-props' }));
