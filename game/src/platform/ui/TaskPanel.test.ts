import { afterEach, expect, it, vi } from 'vitest';
import { bootHands, STILL } from '../handPlayTesting';
import { type FakeEl, fakeDocument } from './fakeDom';
import { TaskPanel } from './TaskPanel';

afterEach(() => vi.unstubAllGlobals());

it('the step’s card names the signs as the hands come on, and the keys as they go', async () => {
  const { game, hands } = await bootHands();
  hands.play = null;
  hands.frames(2);
  vi.stubGlobal('document', fakeDocument());
  vi.stubGlobal('window', globalThis);
  const app = document.createElement('div');
  const panel = new TaskPanel(app, game, document.createElement('div'), () => Promise.resolve());
  panel.init();
  const task = [...game.content.tasks.all()].find((t) => t.steps[0]?.key === 'interact')!;
  game.tasks.start(task.id);
  const chip = () => {
    hands.frames(1);
    panel.update();
    return (app as unknown as FakeEl).all('guide-card-key')[0]?.textContent;
  };
  expect(chip()).toBe('E');
  hands.play = STILL;
  expect(chip()).toBe('Fist');
  hands.play = null;
  expect(chip()).toBe('E');
  panel.dispose();
}, 60_000);
