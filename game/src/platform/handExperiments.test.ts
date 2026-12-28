import { beforeAll, describe, expect, it } from 'vitest';
import { bootHands, type Hands } from './handPlayTesting';
import { HandPlayer } from './handPlayerTesting';

/**
 * Whole experiments, from the first piece on its shelf to the results read, by the hands' commands
 * alone (the lead's choice of 28/12/2026, to be confirmed by the user). Every open Physics experiment is played with
 * `npx vitest run --mode slow src/platform/handExperiments.test.ts` (some 6 minutes): not in CI.
 */
const EVERY = import.meta.env.MODE === 'slow';

/** What each must have taken: one started by a drag, a switch, a screw turned by G or by a click. */
const FEW: readonly (readonly [string, RegExp])[] = [
  ['pendulum', /^drag .*-bob$/],
  ['hookes-law', /^drag .*-hanger$/],
  ['ohms-law', /^(fist|choice) work$/],
  ['ripple-tank', /^choice turn-(up|down)$/],
  ['electric-field', /^choice turn-down$/],
];

describe('an experiment by hand', () => {
  let hands: Hands;
  const play = (experiment: string): readonly string[] => {
    const { stations, world } = hands.game;
    const id = [...world.allEntities()]
      .map((e) => e.id)
      .find((e) => stations.view(e)?.definition.id === experiment);
    if (id === undefined) throw new Error(`no station for ${experiment}`);
    const player = new HandPlayer(hands, id);
    player.play();
    expect(stations.reached(id, 'viewed')).toBe(true);
    return player.log;
  };

  beforeAll(async () => {
    ({ hands } = await bootHands());
  }, 60_000);

  it.each(FEW)('%s: from the first piece to its results', { timeout: 90_000 }, (id, sign) => {
    expect(play(id)).toContainEqual(expect.stringMatching(sign));
  });

  it.runIf(EVERY)('every open Physics experiment', { timeout: 30 * 60_000 }, async () => {
    const failed: string[] = [];
    const all = [...hands.game.content.experiments.all()].filter((e) => e.category === 'physics');
    for (const { id } of all) {
      ({ hands } = await bootHands());
      try {
        play(id);
      } catch (error) {
        failed.push(`${id}: ${String(error)}`);
      }
    }
    expect(all).toHaveLength(37);
    expect(failed).toEqual([]);
  });
});
