import { afterEach, describe, expect, it, vi } from 'vitest';

/** simlabHost.ts reads VITE_SIMLAB_EMBED once, when it loads: each case loads it again. */
async function load(embedded: boolean, bridge?: unknown) {
  vi.resetModules();
  vi.stubEnv('VITE_SIMLAB_EMBED', embedded ? '1' : '');
  vi.stubGlobal('window', { parent: bridge === undefined ? {} : { simlabRooms: bridge } });
  return import('./simlabHost');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the game inside SimLab: room server and chat checks (#339)', () => {
  it("inside SimLab every line goes through SimLab's checks, and reports reach it", async () => {
    const report = vi.fn();
    const host = await load(true, {
      check: (text: string) => (text.includes('0912') ? 'personalData' : 'ok'),
      safe: (text: string) => !text.includes('xấu'),
      report,
    });
    expect(host.SIMLAB_ROOMS_ORIGIN).toBe('http://127.0.0.1:5189');
    expect(host.checkLine('Chào cả phòng')).toBe('ok');
    expect(host.checkLine('số em là 0912345678')).toBe('personalData');
    expect(host.chatShown('Làm thí nghiệm nhé')).toBe(true);
    expect(host.chatShown('lời xấu')).toBe(false);
    host.reportChat();
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('inside SimLab without its checks nothing is sent or shown (closed, never open)', async () => {
    const host = await load(true);
    expect(host.checkLine('Chào')).toBe('unsafe');
    expect(host.chatShown('Chào')).toBe(false);
    expect(() => host.reportChat()).not.toThrow();
  });

  it('"Back to SimLab" calls the way back SimLab puts on its window, and only there', async () => {
    const back = vi.fn();
    vi.resetModules();
    vi.stubEnv('VITE_SIMLAB_EMBED', '1');
    vi.stubGlobal('window', { parent: { simlabGame: { back } } });
    const host = await import('./simlabHost');
    host.simlabGame()?.back();
    expect(back).toHaveBeenCalledTimes(1);
    expect((await load(true)).simlabGame()).toBeNull();
  });

  it("SimLab's Android copy is known only from the flag SimLab gives (#402)", async () => {
    const back = vi.fn();
    vi.resetModules();
    vi.stubEnv('VITE_SIMLAB_EMBED', '1');
    vi.stubGlobal('window', { parent: { simlabGame: { back, android: true } } });
    expect((await import('./simlabHost')).onSimlabAndroid()).toBe(true);
    vi.resetModules();
    vi.stubGlobal('window', { parent: { simlabGame: { back, android: false } } });
    expect((await import('./simlabHost')).onSimlabAndroid()).toBe(false);
    expect((await load(true)).onSimlabAndroid()).toBe(false);
    expect((await load(false)).onSimlabAndroid()).toBe(false);
  });

  it("motion follows SimLab's setting; without an answer, the system's", async () => {
    const inside = async (window: object, embedded = true) => {
      vi.resetModules();
      vi.stubEnv('VITE_SIMLAB_EMBED', embedded ? '1' : '');
      vi.stubGlobal('window', window);
      return (await import('../render/assemblyHandTimeline')).prefersReducedMotion();
    };
    const parentOf = (stillMotion?: () => boolean) => ({
      parent: { simlabGame: { back: vi.fn(), stillMotion } },
    });
    const asked = (stillMotion?: () => boolean) => inside(parentOf(stillMotion));
    const foreign = {
      get parent(): never {
        throw new Error('another origin');
      },
    };
    const broken = () => {
      throw new Error('gone');
    };
    for (const system of [false, true]) {
      vi.stubGlobal('matchMedia', () => ({ matches: system }));
      expect(await asked(() => true)).toBe(true);
      expect(await asked(() => false)).toBe(false);
      expect(await asked()).toBe(system);
      expect(await asked(broken)).toBe(system);
      for (const alone of [{}, { parent: null }, { parent: {} }, foreign]) {
        expect(await inside(alone)).toBe(system);
      }
      expect(
        await inside(
          parentOf(() => !system),
          false,
        ),
      ).toBe(system); // the game on its own
    }
  });

  it('the game on its own is unchanged', async () => {
    const host = await load(false);
    expect(host.EMBEDDED).toBe(false);
    expect(host.simlabGame()).toBeNull();
    expect(host.checkLine('anything')).toBe('ok');
    expect(host.chatShown('anything')).toBe(true);
  });
});
