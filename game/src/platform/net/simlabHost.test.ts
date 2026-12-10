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
      check: (text: string) => !text.includes('0912'),
      safe: (text: string) => !text.includes('xấu'),
      report,
    });
    expect(host.SIMLAB_ROOMS_ORIGIN).toBe('http://127.0.0.1:5189');
    expect(host.chatAllowed('Chào cả phòng')).toBe(true);
    expect(host.chatAllowed('số em là 0912345678')).toBe(false);
    expect(host.chatShown('Làm thí nghiệm nhé')).toBe(true);
    expect(host.chatShown('lời xấu')).toBe(false);
    host.reportChat();
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('inside SimLab without its checks nothing is sent or shown (closed, never open)', async () => {
    const host = await load(true);
    expect(host.chatAllowed('Chào')).toBe(false);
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

  it('the game on its own is unchanged', async () => {
    const host = await load(false);
    expect(host.EMBEDDED).toBe(false);
    expect(host.simlabGame()).toBeNull();
    expect(host.chatAllowed('anything')).toBe(true);
    expect(host.chatShown('anything')).toBe(true);
  });
});

describe("SimLab's Back steps back one layer (#402, user decision Q8)", () => {
  class FakeKey extends Event {
    readonly key: string;
    readonly code: string;
    constructor(type: string, init: EventInit & { key: string; code: string }) {
      super(type, init);
      this.key = init.key;
      this.code = init.code;
    }
  }

  async function install(dialog: { close: () => void } | null, focus: EventTarget) {
    vi.resetModules();
    vi.stubEnv('VITE_SIMLAB_EMBED', '1');
    const w: { parent: object; simlabBack?: () => boolean } = { parent: {} };
    vi.stubGlobal('window', w);
    vi.stubGlobal('KeyboardEvent', FakeKey);
    vi.stubGlobal('document', { querySelector: () => dialog, activeElement: focus });
    const host = await import('./simlabHost');
    host.installSimlabBack();
    return { back: w.simlabBack, host };
  }

  it('closes an open dialog first', async () => {
    const dialog = { close: vi.fn() };
    const { back } = await install(dialog, new EventTarget());
    expect(back?.()).toBe(true);
    expect(dialog.close).toHaveBeenCalledTimes(1);
  });

  it('else sends the game an Escape marked as Back: true only when the game took it', async () => {
    const focus = new EventTarget();
    const { back, host } = await install(null, focus);
    expect(back?.()).toBe(false); // the main menu: SimLab closes the game
    const seen: string[] = [];
    focus.addEventListener('keydown', (event) => {
      const key = event as FakeKey;
      seen.push(`${key.key}/${key.code}`);
      event.preventDefault();
    });
    expect(back?.()).toBe(true);
    expect(seen).toEqual([`Escape/${host.BACK_CODE}`]);
  });

  it('the game on its own has none', async () => {
    const w: { parent: object; simlabBack?: () => boolean } = { parent: {} };
    vi.resetModules();
    vi.stubEnv('VITE_SIMLAB_EMBED', '');
    vi.stubGlobal('window', w);
    (await import('./simlabHost')).installSimlabBack();
    expect(w.simlabBack).toBeUndefined();
  });
});
