// Test helper for the heat and gas benches fitted in detail (Phase N8d; imported only by *.test.ts
// files): a piece carried to its bench, squared to the apparatus with the wheel and fitted aimed at
// its own socket, then its finishing actions.
import { expect } from 'vitest';
import { aimAtMount, turnHeldTo } from './fitTesting';
import type { Game } from './Game';
import { act, carry, frames, type HandBench } from './handBenchTesting';
import { placePlayer } from './testing';

/** How far up the piece is held while it is turned, clear of the apparatus (rad). */
const CLEAR_PITCH = 0.9;

/**
 * Carries piece `id` to `bench`, turns it `quarter` quarter turns against the apparatus (0: the
 * right way round) and fits it at the apparatus' socket `mount`: true if it was done. The wheel
 * turns the piece held up and clear (a piece held against a tall apparatus cannot turn); the aim
 * then goes back to the socket for the fit.
 */
export function fitInDetail(
  game: Game,
  bench: HandBench,
  id: string,
  mount: string,
  quarter = 0,
): boolean {
  carry(game, bench, id);
  placePlayer(game, bench.stand);
  frames(game, 0.1);
  aimAtMount(game, bench.station, mount);
  game.state.player.pitch = CLEAR_PITCH;
  turnHeldTo(game, bench.station, quarter);
  aimAtMount(game, bench.station, mount);
  const done = act(game, bench.station, 'attach');
  frames(game, 0.1);
  return done;
}

/** The next finishing action of fitted piece `id` (E at it): a lead plugged, a lid pressed down. */
export function finishPiece(game: Game, id: string): void {
  expect(act(game, id, 'finish'), `${id} finished`).toBe(true);
}
