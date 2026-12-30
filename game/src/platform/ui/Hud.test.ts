import { afterEach, expect, it, vi } from 'vitest';
import { bootTestGame, placePlayer, untilIdle } from '../../game/testing';
import { FakeEl, fakeDocument } from './fakeDom';
import { Hud } from './Hud';

const H = 1 / 60;

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A HUD over a new game, the player at the first of the 11 steps of washing their hands. */
async function washing() {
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
  return { game, hud, parent };
}

it('stops saying that the player stopped halfway once they go on', async () => {
  const { game, parent } = await washing();
  const halfway = () =>
    parent.all('hud-toast').some((line) => line.textContent.startsWith('You stopped halfway.'));
  game.input.press('moveForward'); // walks off
  game.update(H);
  game.input.release('moveForward');
  expect(halfway()).toBe(true);
  untilIdle(game);
  expect(game.interaction.perform('cleanroom-corridor/wash-basin', 'do-steps')).toBe(true);
  expect(halfway()).toBe(false);
});

it('says the step of one press in a language chosen meanwhile, the game still paused', async () => {
  const { game, hud, parent } = await washing();
  const line = parent.all('hud-progress-label')[0];
  expect(line?.textContent).toBe('1/11 · Turn on the water.');

  game.pause();
  game.setLanguage('vi');
  hud.update(0);
  expect(line?.textContent).toBe('1/11 · Mở nước.');
});
