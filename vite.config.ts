/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { defaultClientConditions, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { gestureRecorderPlugin } from './scripts/gestures/recorderPlugin';

// Tauri sets TAURI_ENV_* variables while running `tauri dev` / `tauri build`.
const host = process.env.TAURI_DEV_HOST;
const isDebugBuild = Boolean(process.env.TAURI_ENV_DEBUG);
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};
/** Oldest desktop part this web part runs on: what web-bundle.mjs signs as `minNative`. */
const { version: minNative } = JSON.parse(
  readFileSync(new URL('./src-tauri/tauri.conf.json', import.meta.url), 'utf8'),
) as { version: string };

export default defineConfig({
  plugins: [
    react(),
    {
      // Dev only: ONNX Runtime (Gemma engine) imports its loader from /ort/ at run time. Vite
      // answers the `?import` form of a public file with an error, so serve the plain file —
      // exactly what the production build does.
      name: 'stemsim-ort-public-import',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url?.startsWith('/ort/') && req.url.includes('?')) {
            req.url = req.url.slice(0, req.url.indexOf('?'));
          }
          next();
        });
      },
    },
    gestureRecorderPlugin(),
    {
      // Version of the web part; the desktop app compares it with downloaded updates.
      name: 'stemsim-web-version',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'web-version.txt', source: `${pkg.version}\n` });
        // The app only installs "main" bundles (the pilot edition was removed in 0.5.0; the
        // file stays so the update check of installed apps keeps working).
        this.emitFile({ type: 'asset', fileName: 'web-edition.txt', source: 'main\n' });
      },
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __MIN_NATIVE__: JSON.stringify(minNative),
  },
  resolve: {
    // ONNX Runtime's own switch: the build without its loader inlined. The app always points
    // ONNX Runtime at public/ort/ (ortPaths()), so the inlined loader was never used, and it made
    // Vite copy a second 27 MB .wasm into assets/ for every installer and web update.
    conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions],
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@data': fileURLToPath(new URL('./data', import.meta.url)),
    },
  },

  // Tauri expects a fixed port and must be able to see Rust errors in the terminal.
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host ?? false,
    ...(host ? { ws: { protocol: 'ws', host, port: 1421 } } : {}),
    fs: {
      // Vite's own list (setting it replaces the defaults), the Android signing files .gitignore
      // keeps out, and people's hand recordings: they are in the project folder, so the dev server
      // would hand them out like any source file (to the LAN when TAURI_DEV_HOST is set).
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,key,p12,pfx,cer,der,jks,keystore}',
        'keystore.properties',
        '.npmrc',
        '.yarnrc.yml',
        '**/.git/**',
        '**/scripts/data/gesture_training/**',
      ],
    },
    watch: { ignored: ['**/src-tauri/**', '**/scripts/data/gesture_training/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],

  build: {
    // WebView2 (Windows) and WebKitGTK/WKWebView are evergreen, ES2022 is safe.
    target: 'es2022',
    minify: !isDebugBuild,
    sourcemap: isDebugBuild,
    // three.js (~620 kB) is one lazily loaded chunk, fetched only by the 3D chemistry topics.
    chunkSizeWarningLimit: 700,
  },

  worker: { format: 'es' },
  // Pre-bundled at dev start: otherwise the Gemma worker's first import makes Vite re-optimize
  // and reload the page in the middle of a model download (dev server only). The hand test room's
  // physics engine too: its page stayed empty the first time.
  optimizeDeps: { include: ['@huggingface/transformers', '@dimforge/rapier3d-compat'] },

  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    css: false,
    // The engine-checked learning tests take ~0.9 s alone but over 5 s (the default) when the
    // whole suite runs on 16 threads (seen 2026-10-14): a load wait, the assertions are unchanged.
    testTimeout: 15_000,
  },
});
