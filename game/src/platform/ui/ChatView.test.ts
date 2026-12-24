import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../core/EventBus';
import { createTexts, type Language } from '../../core/i18n';
import { Logger } from '../../core/Logger';
import strings from '../../content/strings.json';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import type { LanRooms } from '../net/LanRooms';
import type { LineCheck } from '../net/simlabHost';
import { FakeEl, fakeDocument } from './fakeDom';

/** The chat inside SimLab (its flag is read once, as the module loads) with SimLab's `check`. */
async function chatWith(check: (text: string) => LineCheck, language: Language) {
  vi.resetModules();
  vi.stubEnv('VITE_SIMLAB_EMBED', '1');
  vi.stubGlobal('document', fakeDocument());
  vi.stubGlobal('window', { parent: { simlabRooms: { check, safe: () => true, report() {} } } });
  const { ChatView } = await import('./ChatView');
  const sent: string[] = [];
  const parent = new FakeEl('div');
  const view = new ChatView(
    parent as unknown as HTMLElement,
    {
      events: new EventBus<GameEvents>(Logger.create('error', () => undefined)),
      texts: createTexts(strings, () => language),
    } as unknown as Game,
    { chat: (text: string) => sent.push(text) } as unknown as LanRooms,
    () => false,
    () => Promise.resolve(),
  );
  view.init();
  const say = (text: string) => {
    const entry = parent.all('chat-entry')[0]!;
    entry.value = text;
    entry.fire('keydown', { key: 'Enter' });
  };
  const system = () => parent.all('system');
  return { view, sent, say, system };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const check = (text: string): LineCheck =>
  text.includes('muốn chết') ? 'crisis' : text.includes('0912') ? 'personalData' : 'ok';

describe('the room chat inside SimLab', () => {
  it('answers a crisis line with the hotlines, sends nothing, and leaves them time to be read', async () => {
    for (const language of ['vi', 'en'] as const) {
      const { view, sent, say, system } = await chatWith(check, language);
      say('em muốn chết');
      expect(sent).toEqual([]);
      expect(system()).toHaveLength(1);
      const [line] = system();
      for (const number of ['111', '096 306 1414', '115']) {
        expect(line!.textContent).toContain(number);
      }
      view.update(60);
      expect(line!.classList.contains('faded')).toBe(false);
    }
  });

  it('says why another line is not sent, and sends the rest', async () => {
    const { sent, say, system } = await chatWith(check, 'en');
    say('số em là 0912345678');
    expect(sent).toEqual([]);
    expect(system()[0]?.textContent).toMatch(/^Not sent: personal details/);
    say('Chào cả phòng');
    expect(sent).toEqual(['Chào cả phòng']);
    expect(system()).toHaveLength(1);
  });
});
