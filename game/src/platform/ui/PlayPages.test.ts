import { afterEach, describe, expect, it, vi } from 'vitest';
import strings from '../../content/strings.json';
import { createTexts } from '../../core/i18n';
import type { Game } from '../../game/Game';
import { fakeDocument, type FakeEl } from './fakeDom';
import { SoloPage } from './PlayPages';

afterEach(() => vi.unstubAllGlobals());

describe('the last game on the single-player page', () => {
  it('says how many experiments are completed, one in the singular', () => {
    vi.stubGlobal('document', fakeDocument());
    const done = (language: 'en' | 'vi', completed: number) => {
      const slot = { id: 'a', n: 1 };
      const game = {
        texts: createTexts(strings, () => language),
        slots: { list: () => [slot] },
        slotSummary: () => ({ scene: null, character: null, completed }),
      } as unknown as Game;
      const page = new SoloPage(game, (element) => element, vi.fn(), vi.fn());
      page.render();
      const facts = (page.root as unknown as FakeEl).all('solo-hero-meta')[0]!.all('solo-fact');
      return facts[0]!.children[1]!.textContent;
    };
    expect([0, 1, 2].map((n) => done('en', n))).toEqual([
      '0 experiments completed',
      '1 experiment completed',
      '2 experiments completed',
    ]);
    expect(done('vi', 1)).toBe('1 thí nghiệm đã hoàn thành');
  });
});
