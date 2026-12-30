import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the page's motion", () => {
  it("is on <html> from the start and follows SimLab's setting, or the system's outside it", async () => {
    let system = false;
    let simlab = true;
    const changes: (() => void)[] = [];
    const page = { dataset: {} as Record<string, string> };
    const host = {};
    let frame = new EventTarget();
    const start = async (embedded: boolean) => {
      vi.resetModules();
      changes.length = 0;
      vi.stubEnv('VITE_SIMLAB_EMBED', embedded ? '1' : '');
      vi.stubGlobal('document', { documentElement: page });
      const parent = {
        simlabGame: { back: vi.fn(), stillMotion: () => simlab },
        document: { documentElement: host },
      };
      frame = Object.assign(new EventTarget(), { parent });
      vi.stubGlobal('window', frame);
      vi.stubGlobal('matchMedia', () => ({
        matches: system,
        addEventListener: (_: string, change: () => void) => changes.push(change),
        removeEventListener: (_: string, change: () => void) => drop(change),
      }));
      vi.stubGlobal(
        'MutationObserver',
        class {
          constructor(readonly change: () => void) {}
          observe(target: object, options: MutationObserverInit) {
            expect(target).toBe(host);
            expect(options.attributeFilter).toEqual(['data-motion']);
            changes.push(this.change);
          }
          disconnect() {
            drop(this.change);
          }
        },
      );
      const motion = await import('./motion');
      motion.markMotion();
      return motion;
    };
    const drop = (change: () => void) => changes.splice(changes.lastIndexOf(change), 1);
    const changed = () => changes.forEach((change) => change());

    const { watchMotion } = await start(true);
    expect(changes).toHaveLength(2);
    const told = vi.fn(); // the renderer's: what moves by itself follows during play
    const stop = watchMotion(told);
    changes.forEach((change) => change());
    expect(told).toHaveBeenCalledTimes(2);
    stop();
    expect(changes).toHaveLength(2);
    expect(page.dataset.motion).toBe('reduce'); // SimLab's, though the system asks for nothing
    simlab = false;
    system = true;
    changed();
    expect(page.dataset.motion).toBe('full');
    // The game's frame goes, SimLab's page stays: nothing of the game may be left on it (2026-12-30).
    watchMotion(told);
    frame.dispatchEvent(new Event('pagehide'));
    expect(changes).toEqual([]);

    await start(false);
    expect(changes).toHaveLength(1);
    expect(page.dataset.motion).toBe('reduce');
    system = false;
    changed();
    expect(page.dataset.motion).toBe('full');
  });

  it('is asked of the one source, never of the media query', () => {
    const src = resolve(__dirname, '..');
    const own = ['platform/motion.ts', 'platform/render/assemblyHandTimeline.ts'];
    const direct = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .map((file) => file.replaceAll('\\', '/'))
      .filter((file) => /\.(css|ts)$/.test(file) && !file.endsWith('.test.ts'))
      .filter((file) => /\(prefers-reduced-motion/.test(readFileSync(join(src, file), 'utf8')));
    expect(direct.sort()).toEqual(own);
    const entry = readFileSync(join(src, 'main.ts'), 'utf8');
    // Before the opening, the first thing that moves.
    expect(entry.indexOf('\nmarkMotion();')).toBeGreaterThan(0);
    expect(entry.indexOf('\nmarkMotion();')).toBeLessThan(entry.indexOf('new AppIntro('));
  });
});
