// Test helpers for the benches worked by hand in the Physics hall (Phase N5-A: heat, gases and
// fluids; imported only by *.test.ts files): a piece taken from its shelf, carried along a walk to
// its work position and fitted there aimed at the apparatus (its step decides where it goes); and
// Boyle's law assembled by hand and saved, where the tests that only need a run start (the frame
// cap, pause, progress, the graphics presets: the desks they used are gone).
import { expect } from 'vitest';
import type { Vec3 } from '../core/math';
import type { BenchView } from '../gameplay/experiment/StationSystem';
import { MemorySaveStorage } from '../persistence/SaveSystem';
import type { Game } from './Game';
import { basesAsBefore, takeFromShelf, walk } from './stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from './testing';
import { oldPhysicsHall } from './parkedPhysics';

const H = 1 / 60;

/** A station worked by hand at its bench: where it is worked from, and the ways to it. */
export interface HandBench {
  /** The station: its apparatus's entity id. */
  readonly station: string;
  /** Where the player stands to work it, facing it. */
  readonly stand: Vec3;
  /**
   * From before the north wall's cabinets (A–C) to the stand: floor points, and a number where the
   * walk waits that many seconds (a sliding door opening before it).
   */
  readonly fromNorth: readonly Way[];
  /** From before the south wall's cabinets (D, E, H) to the stand, as `fromNorth`. */
  readonly fromSouth: readonly Way[];
}
type Way = Vec3 | number;

/** Walks along `way`: its points in turn, waiting where it says. */
function follow(game: Game, way: readonly Way[]): void {
  let points: Vec3[] = [];
  for (const w of way) {
    if (typeof w !== 'number') {
      points.push(w);
      continue;
    }
    walk(game, points);
    points = [];
    frames(game, w);
  }
  walk(game, points);
}

export const frames = (game: Game, seconds: number, dt = H): void => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang) played to its end. */
export const act = (game: Game, id: string, action: string): boolean => actToEnd(game, id, action);

/** A by-hand station's view. */
export function benchView(game: Game, station: string): BenchView {
  const view = game.stations.view(station);
  if (view?.kind !== 'bench') throw new Error(`${station} is not a bench station`);
  return view;
}

/** Runs frames until the station's run ends (at `dt` a frame). */
export function runUntilDone(game: Game, station: string, dt = H): void {
  const view = benchView(game, station);
  for (let i = 0; view.session.state === 'running' && i < 100_000; i++) game.update(dt);
}

/**
 * Takes piece `id` from its shelf and carries it to the bench's stand, or picks it up off the floor
 * there (put down or dropped earlier): it ends in the hand.
 */
export function carry(game: Game, bench: HandBench, id: string): void {
  if (game.stock.isStored(id)) {
    const south = (game.stock.slotOf(id)?.shelf.position[2] ?? 0) > 0;
    takeFromShelf(game, id);
    frames(game, 0.5); // up out of the cabinet into the hands, clear of its open doors
    follow(game, south ? bench.fromSouth : bench.fromNorth);
  } else {
    placePlayer(game, bench.stand);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${id} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${id} in the hand`).toBe(id);
  frames(game, 0.1);
}

/** Carries piece `id` to the bench and fits it, aimed at the apparatus: true if it was done. */
export function fit(game: Game, bench: HandBench, id: string): boolean {
  carry(game, bench, id);
  placePlayer(game, bench.stand);
  frames(game, 0.1);
  const done = act(game, bench.station, 'attach');
  frames(game, 0.1);
  return done;
}

// ---- Boyle's law ---------------------------------------------------------------------------------

/** Boyle's law at the O-bench's east end, worked from the east where its desk stood. */
export const BOYLE: HandBench = {
  station: 'physics-lab/boyle',
  stand: [20.5, 0, 1.1],
  fromNorth: [
    [21.6, 0, -10.2],
    [21.6, 0, 1.1],
    [20.5, 0, 1.1],
  ],
  fromSouth: [
    [21.6, 0, 10.2],
    [21.6, 0, 1.1],
    [20.5, 0, 1.1],
  ],
};
export const BOYLE_PIECES = {
  syringe: 'physics-lab/boyle-syringe-1ml',
  coarse: 'physics-lab/boyle-syringe-2ml',
  piston: 'physics-lab/boyle-piston',
  stop: 'physics-lab/boyle-volume-stop',
  gauge: 'physics-lab/boyle-gauge',
} as const;

/**
 * Assembles Boyle's law by hand: the 1 mL syringe clamped, its piston in, drawn to V0 (m³) with the
 * nozzle open, the stop on the barrel slid to V, the gauge fitted (the air trapped) and its tube
 * pushed firmly onto the nozzle (Phase N8d: its finishing action — `tube` false leaves it loose).
 */
export function assembleBoyle(game: Game, v0 = 60e-6, v = 30e-6, tube = true): void {
  const p = BOYLE_PIECES;
  for (const id of [p.syringe, p.piston]) expect(fit(game, BOYLE, id), id).toBe(true);
  expect(game.stations.slideByHand(p.piston, 'slide', v0)).toBe(true);
  expect(fit(game, BOYLE, p.stop), 'stop').toBe(true);
  expect(game.stations.slideByHand(p.stop, 'slide', v)).toBe(true);
  expect(fit(game, BOYLE, p.gauge), 'gauge').toBe(true);
  if (tube) expect(act(game, p.gauge, 'finish'), 'tube').toBe(true);
  placePlayer(game, BOYLE.stand);
  frames(game, 0.1);
}

/** The piston pushed in to the stop: Boyle's RUN (after a run, drawn back: RESET). */
export const pushPiston = (game: Game): boolean => act(game, BOYLE_PIECES.piston, 'trigger');

let saved: Promise<MemorySaveStorage> | null = null;

/**
 * A save of a new game standing at Boyle's law assembled by hand (made once per test file), copied
 * for each caller so its own saves stay its own.
 */
export async function boyleSave(): Promise<MemorySaveStorage> {
  saved ??= (async () => {
    const storage = new MemorySaveStorage();
    const { game } = await bootTestGame({ storage, content: oldPhysicsHall() });
    await game.newGame('researcher-male');
    basesAsBefore(game); // the syringe's base on its bench, where it stood before Phase N7b
    await game.scenes.load('physics-lab');
    frames(game, 1);
    assembleBoyle(game);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    return storage;
  })();
  const copy = new MemorySaveStorage();
  for (const [key, value] of (await saved).data) copy.write(key, value);
  return copy;
}
