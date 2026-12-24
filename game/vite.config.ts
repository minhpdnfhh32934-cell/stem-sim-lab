/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { roomsPlugin } from './src/multiplayer/roomsPlugin.ts';
import { rapierWasmFile } from './src/physics/rapierWasmPlugin.ts';

export default defineConfig({
  server: {
    port: 5173,
    // Build outputs are not sources. Watched, their folders could not be emptied by the next build
    // while a dev server ran (Windows keeps a watched folder until its watcher lets go: the
    // desktop app's build failed so, 2026-11-14).
    watch: { ignored: ['**/dist/**', '**/dist-app/**', '**/dist-wallpaper/**'] },
  },
  // Ultra's WebGPU chunk (render/gpu, Phase G2): found only when it is first imported, the dev
  // server's dependencies were bundled again then, and that import failed (504, Outdated Optimize Dep).
  optimizeDeps: {
    // The game's page only: wallpaper.html imports virtual:wallpaper-city, which only
    // vite.wallpaper.config.ts provides. Scanned, it failed the whole scan, nothing was pre-bundled
    // and pages reloaded mid-run (504, Outdated Optimize Dep; 2026-11-30).
    entries: ['index.html'],
    include: [
      'three/webgpu',
      'three/tsl',
      'three/examples/jsm/tsl/display/BloomNode.js',
      'three/examples/jsm/tsl/display/GaussianBlurNode.js',
      'three/examples/jsm/tsl/display/SSGINode.js',
      'three/examples/jsm/tsl/display/TRAANode.js',
    ],
  },
  plugins: [
    // LAN rooms (Phase M) on the dev server's own WebSocket: npm run dev:lan.
    roomsPlugin(),
    // Production builds: Rapier's WebAssembly as its own file, streamed, not base64 (N11, 2026-12-13);
    // inside SimLab without the base64 beside it (#481).
    rapierWasmFile(process.env.VITE_SIMLAB_EMBED === '1'),
    {
      name: 'simlab:no-cached-globs',
      // Vitest's fsModuleCache keys a module by its own source only, so a cached
      // import.meta.glob (content/lab.ts) would miss experiment files added since.
      configureVitest({ defineCacheKeyGenerator }) {
        defineCacheKeyGenerator(({ sourceCode }) =>
          sourceCode.includes('import.meta.glob') ? false : undefined,
        );
      },
    },
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Measured on the 16-core / 32-thread laptop (2026-11-30): 12 workers (40 %) ran the suite in
    // 83–97 s with heavy tests at 5–7 s (random timeouts); 8 (25 %) in 64–72 s, none past 3.7 s
    // but those with their own timeout. More workers only fight over the cores and memory.
    maxWorkers: '25%',
  },
});
