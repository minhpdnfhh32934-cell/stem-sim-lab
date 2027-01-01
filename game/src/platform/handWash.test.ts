import { expect, it } from 'vitest';
import { lookAt, placePlayer, untilIdle } from '../game/testing';
import { bootHands } from './handPlayTesting';

const FAUCET = 'cleanroom-corridor/faucet';
const WARDROBE = 'preparation-room/wardrobe';

it(
  'one fist at the basin washes the hands, one at the wardrobe puts all of the gear on',
  { timeout: 60_000 },
  async () => {
    const { game, hands } = await bootHands('preparation-room');
    const step = () => game.procedures.view('cleanroom-entry').step?.id;
    const done = () => {
      for (let i = 0; i < 1500 && game.procedures.running; i++) hands.frames(1);
      expect(game.procedures.running).toBeNull();
    };
    game.interaction.perform('preparation-room/notice-board', 'inspect');
    untilIdle(game);

    placePlayer(game, [-0.69, 0, -7.6]);
    lookAt(game, [-1.4, 1.05, -7.6]);
    hands.frames(2);
    expect(game.interaction.focused?.id).toBe(FAUCET);
    hands.fist();
    expect(hands.asked).toBeNull(); // one thing to do here: nothing to choose
    expect(game.procedures.running).not.toBeNull();
    done();
    expect(step()).toBe('lab-coat');

    placePlayer(game, [-1.2, 0, -1.2]);
    lookAt(game, [-2.45, 1.1, -1.2]);
    hands.frames(2);
    expect(game.interaction.focused?.id).toBe(WARDROBE);
    hands.fist();

    expect(hands.asked).toEqual(['Put on the protective gear', 'Open']);
    hands.pick('Put on the protective gear');
    done();
    expect(game.procedures.view('cleanroom-entry').status).toBe('ready');
  },
);
