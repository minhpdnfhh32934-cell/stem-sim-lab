import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveConfig } from '../../core/config';
import { EventBus } from '../../core/EventBus';
import { createTexts } from '../../core/i18n';
import { Logger } from '../../core/Logger';
import strings from '../../content/strings.json';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { type FakeEl, fakeDocument } from './fakeDom';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the controls listed in the pause menu', () => {
  it('the camera’s hand signs stand after the keys, and before them only while the hands play', async () => {
    let on = false;
    const hand = {
      start: () => (on = true),
      stop: () => (on = false),
      on: () => on,
      play: vi.fn(),
    };
    vi.resetModules();
    vi.stubEnv('VITE_SIMLAB_EMBED', '1'); // read once, as simlabHost.ts loads
    const document = Object.assign(fakeDocument(), { documentElement: { dataset: {} } });
    vi.stubGlobal('document', document);
    vi.stubGlobal('window', { parent: { simlabGame: { hand } }, addEventListener: vi.fn() });
    const { PauseMenu } = await import('./PauseMenu');
    const parent = document.createElement('div');
    const menu = new PauseMenu(
      parent as unknown as HTMLElement,
      {
        config: resolveConfig(),
        controls: { runMode: 'auto' },
        experiments: { activeCount: 0 },
        events: new EventBus<GameEvents>(Logger.create('error', () => undefined)),
        texts: createTexts(strings, () => 'en'),
        state: { session: { paused: true, phase: 'playing' } },
      } as unknown as Game,
      {} as never,
      () => Promise.resolve(),
      () => false,
    );
    menu.init();
    const titles = () => parent.all('controls-group-title').map((title) => title.textContent);
    const signs = 'By hand, with the camera (start it in the pause menu, Esc)';
    const off = titles();
    expect(off[0]).toBe('Movement');
    expect(off.at(-1)).toBe(signs);
    expect(parent.all('controls-signs')).toHaveLength(1);

    // Switched on in the open menu, by its own button.
    const button = parent
      .all('menu-button')
      .find((b: FakeEl) => b.textContent === 'Play with my hands (camera)');
    button!.fire('click');
    expect(titles()).toEqual([signs, ...off.slice(0, -1)]);

    // Switched off beside the game ("Tắt camera"), the menu still open.
    on = false;
    menu.update();
    expect(titles()).toEqual(off);
  });
});
