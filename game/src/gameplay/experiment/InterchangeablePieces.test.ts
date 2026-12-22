import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { SERVES_KEY, SERVES_PIECE_KEY } from './assembly';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Interchangeable pieces (Phase N3, the integration): identical instruments share a slot in the
// cabinets and the slot hands out its first piece in stock, whatever station that piece was placed
// for. Fitted on a station's mount a piece serves that station (its readings, its instrument rule,
// its turn), until it is taken off; the save keeps which station it serves.

const H = 1 / 60;
const LAB = 'physics-lab';
const BAY = 'pendulum-bay';
const NEWTON = `${LAB}/newton`;
const ATWOOD = `${BAY}/atwood`;
const ENERGY = `${LAB}/energy`;
/** The air track's own timer: the first in stock of shelf A1's digital timers. */
const NEWTON_TIMER = `${LAB}/newton-timer`;
/** The energy track's timer: the next one the shelf hands out. */
const TIMER = `${LAB}/energy-timer`;
/** Where the air track is worked from, and the way to it from the north wall's cabinets. */
const AT_TRACK: Vec3 = [19, 0, -5.1];
const TO_TRACK: readonly Vec3[] = [[19, 0, -10.2], AT_TRACK];
/** Before the Atwood machine's stand, and the way into the corner (clear of open doors). */
const AT_STAND: Vec3 = [25, 0, 1];
const toCorner = (game: Game): Vec3[] => [
  [game.state.player.position[0], 0, -8.8],
  [21.6, 0, -8.8],
  [21.6, 0, -4],
  AT_STAND,
];

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / H)); i++) game.update(H);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const bench = (game: Game, id: string): BenchView => {
  const view = game.stations.view(id);
  if (view?.kind !== 'bench') throw new Error(`${id} is not a bench station`);
  return view;
};
const results = (game: Game, id: string) => [...(bench(game, id).offered?.results ?? [])];

async function lab(storage: MemorySaveStorage) {
  const booted = await bootTestGame({ storage, content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game); // the N7a bases where they stood before
  await booted.game.scenes.load(LAB);
  frames(booted.game, 1);
  return booted;
}

/** Takes stock piece `id` from its shelf, walks `way` and fits it aimed at station `at`. */
function fitFromShelf(game: Game, id: string, way: readonly Vec3[], at: string): void {
  takeFromShelf(game, id);
  walk(game, way);
  expect(game.interaction.heldId, id).toBe(id);
  expect(act(game, at, 'attach'), `${id} fitted on ${at}`).toBe(true);
  frames(game, 0.1);
}

describe('interchangeable pieces', () => {
  it('a timer from shelf A1 serves the air track, then the Atwood machine; the save keeps it', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    // What each timer waits for: the air track's two light gates, the Atwood machine's pad.
    fitFromShelf(game, `${LAB}/newton-gate-a`, TO_TRACK, NEWTON);
    fitFromShelf(game, `${LAB}/newton-gate-b`, TO_TRACK, NEWTON);
    fitFromShelf(game, `${BAY}/atwood-pad`, toCorner(game), ATWOOD);
    expect(results(game, NEWTON)).not.toContain('timeAB');
    expect(results(game, ATWOOD)).not.toContain('fallTime');

    // Shelf A1 hands out the air track's own timer first: it is set down by the cabinet. The next
    // one in stock is the energy track's.
    takeFromShelf(game, NEWTON_TIMER);
    game.interaction.drop();
    frames(game, 0.5);
    const slot = game.stock.slotOf(TIMER)!;
    expect(slot.shelf.id).toBe('A1');
    expect(slot.pieces.find((p) => game.stock.isStored(p.entityId))?.entityId).toBe(TIMER);
    takeFromShelf(game, TIMER); // the first in stock: nothing held aside
    walk(game, TO_TRACK);
    expect(act(game, NEWTON, 'attach')).toBe(true);
    frames(game, 0.1);

    // Fitted on the air track, it is the air track's timer: its readings, its range switch.
    expect(game.entityStates.get(TIMER, 'mount')).toBe(`${NEWTON}/timer`);
    expect(game.entityStates.get(TIMER, SERVES_KEY)).toBe(NEWTON);
    expect(game.entityStates.get(TIMER, SERVES_PIECE_KEY)).toBe('timer');
    expect(bench(game, NEWTON).assembled).toContain('timer');
    expect(results(game, NEWTON)).toContain('timeAB');
    expect(bench(game, ENERGY).assembled).not.toContain('timer');
    const newtonD = bench(game, NEWTON).session.parameters.timerResolution;
    expect(act(game, TIMER, 'turn-up')).toBe(true);
    frames(game, 0.1);
    expect(bench(game, NEWTON).session.parameters.timerResolution).not.toBe(newtonD);

    // Taken off, it serves no one but its own station again (unfitted): the air track reads nothing.
    expect(act(game, TIMER, 'detach')).toBe(true);
    frames(game, 0.1);
    expect(game.interaction.heldId).toBe(TIMER);
    expect(game.entityStates.get(TIMER, SERVES_KEY)).toBe('');
    expect(bench(game, NEWTON).assembled).not.toContain('timer');
    expect(results(game, NEWTON)).not.toContain('timeAB');

    // Carried into the corner and fitted on the Atwood machine's stand: the Atwood machine's.
    walk(game, toCorner(game));
    expect(act(game, ATWOOD, 'attach')).toBe(true);
    frames(game, 0.1);
    expect(game.entityStates.get(TIMER, 'mount')).toBe(`${ATWOOD}/timer`);
    expect(game.entityStates.get(TIMER, SERVES_KEY)).toBe(ATWOOD);
    expect(bench(game, ATWOOD).assembled).toContain('timer');
    expect(results(game, ATWOOD)).toContain('fallTime');
    expect(game.stock.isStored(`${BAY}/atwood-timer`)).toBe(true); // its own stays on the shelf
    const atwoodD = bench(game, ATWOOD).session.parameters.timerResolution;
    const newtonNow = bench(game, NEWTON).session.parameters.timerResolution;
    expect(act(game, TIMER, 'turn-up')).toBe(true);
    frames(game, 0.1);
    const turned = bench(game, ATWOOD).session.parameters.timerResolution;
    expect(turned).not.toBe(atwoodD);
    expect(bench(game, NEWTON).session.parameters.timerResolution).toBe(newtonNow);

    placePlayer(game, AT_STAND);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    // Continued: the timer comes back on the stand, still the Atwood machine's.
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    expect(again.systems.statuses().filter((s) => s.status === 'failed')).toEqual([]);
    expect(again.world.entity(TIMER)).toBeDefined();
    expect(again.stock.isStored(TIMER)).toBe(false);
    expect(again.entityStates.get(TIMER, 'mount')).toBe(`${ATWOOD}/timer`);
    expect(again.entityStates.get(TIMER, SERVES_KEY)).toBe(ATWOOD);
    expect(bench(again, ATWOOD).assembled).toContain('timer');
    expect(results(again, ATWOOD)).toContain('fallTime');
    expect(bench(again, ATWOOD).session.parameters.timerResolution).toBe(turned);
    expect(bench(again, ENERGY).assembled).not.toContain('timer');
    expect(bench(again, NEWTON).assembled).not.toContain('timer');
    // Its range switch still turns the Atwood machine's d.
    placePlayer(again, AT_STAND);
    frames(again, 0.1);
    expect(act(again, TIMER, 'turn-up')).toBe(true);
    frames(again, 0.1);
    expect(bench(again, ATWOOD).session.parameters.timerResolution).not.toBe(turned);
    again.dispose();
  }, 120_000); // two games booted with the lab pack, a walk across the hall and back
});
