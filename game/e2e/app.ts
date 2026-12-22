import { mkdtemp, rm } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';

/** The port the app's own server listens on in its specs (not the e2e suite's 5197–5199). */
export const APP_PORT = Number(process.env.SIMLAB_APP_PORT ?? 5195);
const PROD = process.env.SIMLAB_APP_PROD === '1';

export interface LaunchedApp {
  readonly app: ElectronApplication;
  readonly page: Page;
  readonly close: () => Promise<void>;
}

/**
 * The desktop app from this folder (as `npm run app:dev`), on the real GPU, with a fresh profile
 * (no save, default settings) unless `init` writes some before the page's scripts run.
 * SIMLAB_APP_PROD=1: as `npm run app` instead (the production build, no debug panel; measures).
 */
export async function launchApp(init?: (page: Page) => Promise<void>): Promise<LaunchedApp> {
  const profile = await mkdtemp(join(tmpdir(), 'simlab-app-'));
  const app = await electron.launch({
    args: [resolve('.')],
    env: {
      ...process.env,
      SIMLAB_APP_DEV: PROD ? '0' : '1',
      SIMLAB_APP_PORT: String(APP_PORT),
      SIMLAB_USER_DATA: profile,
    },
  });
  // The game's window (a build first shows a small window of its own).
  const page = await gameWindow(app);
  if (init) {
    await page.waitForLoadState('domcontentloaded');
    await init(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
  }
  return {
    app,
    page,
    close: async () => {
      await app.close();
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}

async function gameWindow(app: ElectronApplication): Promise<Page> {
  const own = (page: Page) => page.url().startsWith(`http://localhost:${APP_PORT}`);
  for (const end = Date.now() + 120_000; Date.now() < end;) {
    const page = app.windows().find(own);
    if (page) return page;
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new Error('The app opened no game window in 2 minutes');
}

/** Whether something listens on `port` on this machine. */
export function listening(port: number): Promise<boolean> {
  return new Promise((done) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.once('error', () => done(false));
  });
}
