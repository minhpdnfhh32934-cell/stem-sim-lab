import { afterEach, expect, it, vi } from 'vitest';
import { bootTestGame, placePlayer, untilIdle } from '../../game/testing';
import { FakeEl, fakeDocument } from './fakeDom';
import { Hud } from './Hud';

const H = 1 / 60;

afterEach(() => {
  vi.unstubAllGlobals();
});

it('says the step of one press in a language chosen meanwhile, the game still paused', async () => {
  const { game } = await bootTestGame();
  await game.newGame('researcher-female');
  vi.stubGlobal('document', fakeDocument());
  const parent = new FakeEl('div');
  const surface = new FakeEl('canvas');
  const hud = new Hud(parent as unknown as HTMLElement, game, surface as unknown as HTMLElement);
  hud.init();
  game.interaction.perform('preparation-room/notice-board', 'inspect');
  untilIdle(game);
  placePlayer(game, [-0.45, 0, -7.6]);
  game.interaction.perform('cleanroom-corridor/wash-basin', 'do-steps');
  game.update(H);
  hud.update(H);
  const line = parent.all('hud-progress-label')[0];
  expect(line?.textContent).toBe('1/11 · Turn on the water.');

  game.pause();
  game.setLanguage('vi');
  hud.update(0);
  expect(line?.textContent).toBe('1/11 · Mở nước.');
});
