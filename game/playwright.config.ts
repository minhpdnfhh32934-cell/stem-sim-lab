import { defineConfig } from '@playwright/test';

// Ports of their own for a second run beside this one (a shard run by a second agent, Phú
// 2026-11-05): SIMLAB_DEV_PORT and SIMLAB_PREVIEW_PORT, with --output to its own folder;
// SIMLAB_DEV_ONLY=1 starts no production build (one run builds dist/, never two at once).
const DEV_PORT = Number(process.env.SIMLAB_DEV_PORT ?? 5199);
const PREVIEW_PORT = Number(process.env.SIMLAB_PREVIEW_PORT ?? 5198);
// Specs that hold a key for a fixed time and check the distance walked: they measure real time,
// which parallel software-rendered browsers disturb, so they run after the rest, on their own.
const TIMED = /(game|grab)\.spec\.ts/;
const GPU = process.env.SIMLAB_E2E_GPU === '1';
// Phase N11 (docs/phase-n11-physics-wing.md §6): the Physics wing is rebuilt room by room, and the
// specs of the 26 experiments whose rooms are not built yet (parked with the old hall: pendulum,
// Atwood, Hooke, optics, …) are tagged `@planned` and left out of the default run until their room
// opens. SIMLAB_PLANNED=1 runs them anyway (they are written for the old hall's points: expected to
// fail until rewritten on their room's stations).
const PLANNED = process.env.SIMLAB_PLANNED === '1' ? undefined : /@planned/;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  ...(PLANNED && { grepInvert: PLANNED }),
  // Software WebGL is CPU-bound: with more browsers at once the shadowed Physics Lab fell below
  // 10 fps and specs ran in slow motion (Phase 6B: 7 → 4; Phase 6C.1: 4 → 3, after a laptop
  // warmed by long runs failed specs at 4 that pass alone — stability over speed).
  workers: 3,
  use: {
    // The installed Microsoft Edge, so no browser download is needed.
    channel: 'msedge',
    viewport: { width: 1280, height: 720 },
    // The game starts in Vietnamese on a first visit; keep the e2e suite in English by default
    // (specs that test the true first-visit default clear simlab.settings.language themselves).
    // No FPS cap either, as the suite was timed (the game's default is 60 since 2026-12-10; the FPS
    // limit spec clears this seed to see that default). Walking unless Shift is held, as the suite was
    // timed (the game auto-runs by default since 2026-12-18; the settings spec clears this seed).
    storageState: {
      cookies: [],
      origins: [DEV_PORT, PREVIEW_PORT].map((port) => ({
        origin: `http://localhost:${port}`,
        localStorage: [
          { name: 'simlab.settings.language', value: 'en' },
          { name: 'simlab.settings.frameCap', value: '0' },
          { name: 'simlab.settings.runMode', value: 'hold' },
        ],
      })),
    },
    // SwiftShader gives the headless renderer a software WebGL context. SIMLAB_E2E_GPU=1 gives it
    // the machine's GPU through D3D11 instead, still headless (Phú's RTX 5070, 2026-12-04).
    launchOptions: {
      args: GPU
        ? ['--use-angle=d3d11', '--ignore-gpu-blocklist']
        : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  projects: [
    {
      // Compiles every module once before the dev specs (e2e/warmup.setup.ts).
      name: 'warmup',
      testMatch: /warmup\.setup\.ts/,
      use: { baseURL: `http://localhost:${DEV_PORT}` },
    },
    {
      // Dev server: the debug panel exposes game state for detailed assertions.
      name: 'dev',
      testIgnore: [/production\.spec\.ts/, TIMED],
      dependencies: ['warmup'],
      use: { baseURL: `http://localhost:${DEV_PORT}` },
    },
    {
      name: 'dev-timed',
      testMatch: TIMED,
      dependencies: ['dev'],
      workers: 1,
      use: { baseURL: `http://localhost:${DEV_PORT}` },
    },
    {
      // The real production bundle (lazy chunks, minification) served by `vite preview`.
      name: 'production',
      testMatch: /production\.spec\.ts/,
      use: { baseURL: `http://localhost:${PREVIEW_PORT}` },
    },
  ],
  webServer: [
    {
      command: `npx vite --port ${DEV_PORT} --strictPort`,
      url: `http://localhost:${DEV_PORT}`,
      reuseExistingServer: true,
      // Chemistry and Biology, closed to players (content/openSubjects.ts), stay tested.
      env: { VITE_ALL_SUBJECTS: '1' },
    },
    ...(process.env.SIMLAB_DEV_ONLY
      ? []
      : [
          {
            command: `npm run build && npx vite preview --port ${PREVIEW_PORT} --strictPort`,
            url: `http://localhost:${PREVIEW_PORT}`,
            reuseExistingServer: false,
            timeout: 180_000,
          },
        ]),
  ],
});
