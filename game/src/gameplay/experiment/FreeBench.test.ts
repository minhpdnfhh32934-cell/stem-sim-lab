import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { OUT_KEY } from '../storage/stock';
import { takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { PHASE_N7B_BASES } from '../../persistence/phaseN7';
import { headingOf, TURN_STEP } from '../interaction/hold';
import { AT_WORK_KEY } from './workPositions';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The free bench (Phase N7a, docs/phase-n7-free-bench.md): a new game's O-bench has no lever, air
// track or Ohm's law work mat on it — each is kept in a store and carried out like a piece. Taken
// out, its station is there; set down on a bench it snaps to the bench's work position (its
// heading the player's); the mouse wheel turns it where it stands, its fitted pieces with it;
// it is assembled and run there; it is never turned or carried while it runs; a place another
// apparatus stands at is refused; a save keeps where it stands and its heading.

const H = 1 / 60;
const LAB = 'physics-lab';
const at = (id: string) => `${LAB}/${id}`;
const LEVER = at('lever');
const TRACK = at('newton');
const MAT = at('circuit');
const G = 9.81;
/** North of the lever's bench (x 16–18, z −4…−3.2), facing it. */
const AT_LEVER_BENCH: Vec3 = [17, 0, -5.1];
const AT_TRACK_BENCH: Vec3 = [19, 0, -5.1];
const BAR = at('lever-bar');
const PIECES = ['lever-bar', 'lever-nut', 'lever-hanger-left', 'lever-hanger-right'] as const;

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / H)); i++) game.update(H);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(LEVER);
  if (station?.kind !== 'bench') throw new Error(`${LEVER} is not a bench station`);
  return station;
};
const yawOf = (game: Game, id: string) => headingOf(game.world.entity(id)!.pose.rotation);
/** The smallest turn (rad) from `a` to `b`. */
const turnBetween = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** A new game; the N7b bases named in `standing` stand where they stood before N7b. */
async function lab(storage = new MemorySaveStorage(), standing: readonly string[] = []) {
  const booted = await bootTestGame({ storage, content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  for (const id of standing) {
    const pose = PHASE_N7B_BASES[id];
    if (!pose) throw new Error(`no N7b base ${id}`);
    booted.game.state.world.objects[id] = {
      position: [...pose.position],
      rotation: [...pose.rotation],
    };
    booted.game.entityStates.set(id, OUT_KEY, true);
  }
  await booted.game.scenes.load(LAB);
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  return { ...booted, blocked };
}

/** Out from before a north wall's store, then along the way to `to`. */
const fromNorthWall = (game: Game, to: Vec3): Vec3[] => [
  [game.state.player.position[0], 0, -8.8],
  [to[0], 0, -8.8],
  to,
];

/** Aims at a bench top point from `stand` and sets the held apparatus down: true if it was. */
function setDownAt(game: Game, stand: Vec3, spot: Vec3): boolean {
  placePlayer(game, stand);
  lookAt(game, spot);
  frames(game, 1);
  const ok = game.interaction.setDown();
  frames(game, 1.5);
  return ok;
}

/** Aims at an entity's point and turns it with the wheel (direction +1: one wheel step down). */
function wheel(game: Game, stand: Vec3, point: Vec3, direction: 1 | -1 = 1): boolean {
  placePlayer(game, stand);
  lookAt(game, point);
  frames(game, 0.2);
  const taken = game.interaction.turn(direction);
  frames(game, 1);
  return taken;
}

/** The lever pivot from cabinet F to its bench's work position. */
function leverToBench(game: Game): void {
  takeFromShelf(game, LEVER);
  walk(game, fromNorthWall(game, AT_LEVER_BENCH));
  expect(setDownAt(game, AT_LEVER_BENCH, [17.15, 0.9, -3.75]), 'set down').toBe(true);
}

/** Takes a lever piece from its cabinet and fits it on the pivot (E aimed at it). */
/** The lever's pieces fitted in detail (Phase N8d): their holder and socket. */
const DETAILED: Readonly<Record<string, readonly [string, string]>> = {
  'lever-bar': [LEVER, 'bar'],
  'lever-nut': [at('lever-bar'), 'nut'],
  'lever-hanger-left': [at('lever-bar'), 'left'],
  'lever-hanger-right': [at('lever-bar'), 'right'],
};

/** Takes a piece and fits it; a piece fitted in detail is aimed at its socket and squared. */
function fit(game: Game, piece: string): boolean {
  takeFromShelf(game, at(piece));
  walk(game, fromNorthWall(game, AT_LEVER_BENCH));
  const detailed = DETAILED[piece];
  if (detailed) {
    aimAtMount(game, detailed[0], detailed[1]);
    turnHeldTo(game, detailed[0]);
    aimAtMount(game, detailed[0], detailed[1]);
  }
  const done = act(game, LEVER, 'attach');
  frames(game, 0.1);
  return done;
}

describe('the free bench (Phase N7a)', () => {
  it('starts with the O-bench empty: each base in its store, no station until it is taken out', async () => {
    const { game } = await lab();
    for (const [id, shelf] of [
      [LEVER, 'F4'],
      [TRACK, 'L1'],
      [MAT, 'E4'],
      [at('ohm-baseboard'), 'H2'],
    ] as const) {
      expect(game.world.entity(id), id).toBeUndefined();
      expect(game.stock.isStored(id), id).toBe(true);
      expect(game.stock.slotOf(id)?.shelf.id, id).toBe(shelf);
    }
    expect(game.stock.slotOf(TRACK)?.shelf.kind).toBe('rack');
    for (const id of [LEVER, TRACK, MAT]) expect(game.stations.view(id), id).toBeNull();
    // Taken out, its station is there (carried: on no bench, at no work position).
    takeFromShelf(game, LEVER);
    expect(game.interaction.heldId).toBe(LEVER);
    expect(view(game).session.definition.id).toBe('moment-of-force');
    expect(game.entityStates.get(LEVER, AT_WORK_KEY)).toBe(false);
    // Put back (nothing fitted on it), it goes with its station.
    const slot = game.stock.slotOf(LEVER)!;
    expect(act(game, `stock:${slot.key}`, 'return-piece')).toBe(true);
    expect(game.world.entity(LEVER)).toBeUndefined();
    expect(game.stations.view(LEVER)).toBeNull();
  });

  it('takes the lever pivot out, sets it at a free place, turns it with the wheel, assembles, runs and reads', async () => {
    const { game } = await lab();
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    leverToBench(game);
    // Snapped to the bench's work position (its middle), standing on its top.
    const lever = game.world.entity(LEVER)!;
    expect(lever.pose.position[0]).toBeCloseTo(17, 2);
    expect(lever.pose.position[2]).toBeCloseTo(-3.6, 2);
    expect(lever.pose.position[1] - lever.item.visual.size[1] / 2).toBeCloseTo(0.9, 2);
    expect(game.entityStates.get(LEVER, AT_WORK_KEY)).toBe(true);
    // Worked from its bench: the active station from where its desk stood.
    placePlayer(game, AT_LEVER_BENCH);
    expect(game.stations.activeStationId()).toBe(LEVER);
    // One wheel step turns it 15° where it stands (down: clockwise seen from above).
    const before = yawOf(game, LEVER);
    expect(wheel(game, AT_LEVER_BENCH, [17, 1.0, -3.6]), 'the wheel turns it').toBe(true);
    expect(turnBetween(before, yawOf(game, LEVER))).toBeCloseTo(-TURN_STEP, 2);
    expect(game.world.entity(LEVER)!.pose.position[0]).toBeCloseTo(17, 2);
    expect(game.entityStates.get(LEVER, AT_WORK_KEY)).toBe(true);
    // Assembled there: the bar, its nut balanced, a hanger either side, slid to their distances.
    for (const piece of PIECES) expect(fit(game, piece), piece).toBe(true);
    // The fitted bar turns with it.
    const bar = yawOf(game, BAR);
    expect(wheel(game, AT_LEVER_BENCH, [17, 1.0, -3.6], -1)).toBe(true);
    expect(turnBetween(bar, yawOf(game, BAR))).toBeCloseTo(TURN_STEP, 2);
    expect(turnBetween(before, yawOf(game, LEVER))).toBeCloseTo(0, 2);
    for (let i = 0; i < 3; i++) expect(act(game, at('lever-nut'), 'turn-down')).toBe(true);
    expect(fit(game, 'lever-mass-left-1')).toBe(true);
    expect(game.stations.slideByHand(at('lever-hanger-left'), 'slide', 0.15)).toBe(true);
    expect(game.stations.slideByHand(at('lever-hanger-right'), 'slide', 0.25)).toBe(true);
    placePlayer(game, AT_LEVER_BENCH);
    expect(act(game, BAR, 'release')).toBe(true);
    expect(view(game).session.state).toBe('running');
    for (let i = 0; view(game).session.state === 'running' && i < 100_000; i++) game.update(H);
    expect(completed).toHaveLength(1);
    const { results } = completed[0]!;
    expect(results.moment1).toBeCloseTo(0.1 * G * 0.15, 12);
    expect(results.moment2).toBeCloseTo(0.05 * G * 0.25, 12);
    expect(results.restingSide).toBe(-1);
  });

  it('refuses to turn or carry an apparatus while its run goes', async () => {
    const { game, blocked } = await lab();
    leverToBench(game);
    for (const piece of PIECES) expect(fit(game, piece), piece).toBe(true);
    expect(fit(game, 'lever-mass-left-1')).toBe(true);
    expect(game.stations.slideByHand(at('lever-hanger-left'), 'slide', 0.15)).toBe(true);
    expect(game.stations.slideByHand(at('lever-hanger-right'), 'slide', 0.25)).toBe(true);
    placePlayer(game, AT_LEVER_BENCH);
    expect(act(game, BAR, 'release')).toBe(true);
    expect(view(game).session.state).toBe('running');
    const yaw = yawOf(game, LEVER);
    // The wheel is taken for the turn (not the hotbar), and refused with the reason.
    placePlayer(game, AT_LEVER_BENCH);
    lookAt(game, [17, 1.0, -3.6]);
    game.update(H);
    expect(game.interaction.focused?.id).toBe(LEVER);
    expect(game.interaction.turn(1)).toBe(true);
    expect(blocked.at(-1)).toBe('Wait until the run has finished.');
    game.update(H);
    expect(yawOf(game, LEVER)).toBeCloseTo(yaw, 6);
    expect(act(game, LEVER, 'grab')).toBe(false);
    expect(blocked.at(-1)).toBe('Wait until the run has finished.');
    expect(game.interaction.heldId).toBeNull();
  });

  it('carries what is fitted on it; goes back into its store only with nothing fitted', async () => {
    const { game, blocked } = await lab();
    leverToBench(game);
    expect(fit(game, 'lever-bar')).toBe(true);
    placePlayer(game, AT_LEVER_BENCH);
    expect(act(game, LEVER, 'grab')).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
    expect(game.interaction.heldId).toBe(LEVER);
    expect(game.entityStates.get(LEVER, AT_WORK_KEY)).toBe(false);
    // The bar is still fitted, posed on the carried pivot.
    expect(game.entityStates.get(BAR, 'mount')).toBe(`${LEVER}/bar`);
    walk(game, [[17, 0, -7]]);
    frames(game, 0.5);
    const lever = game.world.entity(LEVER)!;
    const bar = game.world.entity(BAR)!;
    expect(
      Math.hypot(
        bar.pose.position[0] - lever.pose.position[0],
        bar.pose.position[2] - lever.pose.position[2],
      ),
    ).toBeLessThan(0.05);
    // Not back into its store with the bar on it.
    walk(game, fromNorthWall(game, [20.6, 0, -10.2]));
    const slot = game.stock.slotOf(LEVER)!;
    expect(act(game, `stock:${slot.key}`, 'return-piece')).toBe(false);
    expect(blocked.at(-1)).toBe('Take its pieces off first.');
  });

  it('saved while carried (a held pose is never saved), the base is back in its store, its pieces on their shelves', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    leverToBench(game);
    expect(fit(game, 'lever-bar')).toBe(true);
    placePlayer(game, AT_LEVER_BENCH);
    expect(act(game, LEVER, 'grab')).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
    expect(game.interaction.heldId).toBe(LEVER);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 1);
    expect(again.world.entity(LEVER)).toBeUndefined();
    expect(again.stock.isStored(LEVER)).toBe(true);
    expect(again.world.entity(BAR)).toBeUndefined();
    expect(again.stock.isStored(BAR)).toBe(true);
    expect(again.entityStates.get(BAR, 'mount')).toBe('');
    await flush();
  });

  it('refuses a place another apparatus stands at', async () => {
    const { game, blocked } = await lab(new MemorySaveStorage(), [at('buoyancy')]); // N7b: it stands where it stood
    takeFromShelf(game, LEVER);
    walk(game, fromNorthWall(game, [13, 0, -5.1]));
    // Beside the buoyancy rig, within 0.4 m of its bench's work position: taken.
    expect(setDownAt(game, [13, 0, -5.1], [13.3, 0.9, -3.7])).toBe(false);
    expect(blocked.at(-1)).toBe('Another experiment stands there.');
    expect(game.interaction.heldId).toBe(LEVER);
    expect(
      game.stations.placeTaken(game.world.entity(LEVER)!, at('buoyancy-bench'), 'middle'),
    ).toBe(true);
    expect(game.stations.placeTaken(game.world.entity(LEVER)!, at('lever-bench'), 'middle')).toBe(
      false,
    );
  });

  it('lets a piece placed for a station whose base is in its store serve another station', async () => {
    const { game } = await lab(new MemorySaveStorage(), [at('collision')]);
    // The air track's levelling foot (C1): its own station is on the long rack, not attached.
    const foot = at('newton-foot');
    expect(game.stations.view(TRACK)).toBeNull();
    takeFromShelf(game, foot);
    walk(game, fromNorthWall(game, [7, 0, -5.1]));
    // Fitted on the collision track, it serves that station as its own foot (interchangeable, N3).
    expect(act(game, at('collision'), 'attach')).toBe(true);
    frames(game, 0.1);
    expect(String(game.entityStates.get(foot, 'mount'))).toMatch(
      new RegExp(`^${at('collision')}/`),
    );
    const collision = game.stations.view(at('collision'));
    expect(collision?.assembled).toContain('foot');
  });

  it('carries the air track level from the long rack and sets it along a bench; a save keeps its place and heading', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    takeFromShelf(game, TRACK);
    expect(game.interaction.heldId).toBe(TRACK);
    walk(game, fromNorthWall(game, AT_TRACK_BENCH));
    frames(game, 0.5);
    // Carried level at the waist, its length along the view (it goes through a doorway end first).
    const track = game.world.entity(TRACK)!;
    expect(track.pose.position[1]).toBeGreaterThan(0.9);
    expect(track.pose.position[1]).toBeLessThan(1.15);
    const along = turnBetween(game.state.player.yaw, yawOf(game, TRACK));
    expect(Math.abs(Math.abs(along) - Math.PI / 2)).toBeLessThan(0.1);
    // Six wheel steps turn it a quarter turn: along the bench.
    for (let i = 0; i < 6; i++) expect(game.interaction.turn(1)).toBe(true);
    frames(game, 1.5);
    // Aimed straight ahead: a held apparatus keeps its heading relative to the view.
    expect(setDownAt(game, AT_TRACK_BENCH, [19, 0.9, -3.75])).toBe(true);
    const placed = game.world.entity(TRACK)!;
    expect(placed.pose.position[0]).toBeCloseTo(19, 2);
    expect(placed.pose.position[2]).toBeCloseTo(-3.6, 2);
    expect(game.entityStates.get(TRACK, AT_WORK_KEY)).toBe(true);
    const yaw = yawOf(game, TRACK);
    expect(Math.abs(Math.cos(yaw))).toBeGreaterThan(0.99); // its length along x, the bench's
    expect(game.stations.view(TRACK)?.session.definition.id).toBe('newtons-second-law');
    placePlayer(game, AT_TRACK_BENCH);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 1);
    const back = again.world.entity(TRACK)!;
    expect(back.pose.position[0]).toBeCloseTo(19, 2);
    expect(back.pose.position[2]).toBeCloseTo(-3.6, 2);
    expect(turnBetween(yaw, yawOf(again, TRACK))).toBeCloseTo(0, 2);
    expect(again.stock.isStored(TRACK)).toBe(false);
    expect(again.entityStates.get(TRACK, AT_WORK_KEY)).toBe(true);
    expect(again.stations.view(TRACK)?.session.definition.id).toBe('newtons-second-law');
    // The lever was never taken: still in its store.
    expect(again.world.entity(LEVER)).toBeUndefined();
    await flush();
  });
});

/** Each apparatus Phase N7b keeps in a store: its entity, shelf, kind of store and experiment. */
const N7B_BASES = [
  ['collision', 'L2', 'rack', 'collisions'],
  ['energy', 'L3', 'rack', 'mechanical-energy'],
  ['pendulum-bay/incline', 'M1', 'rack', 'inclined-plane'],
  ['whirl', 'S1', 'deep', 'circular-motion'],
  ['generator', 'S1', 'deep', 'ac-generator'],
  ['pressure', 'S2', 'deep', 'liquid-pressure'],
  ['launcher', 'S2', 'deep', 'projectile-motion'],
  ['speed', 'S3', 'deep', 'measuring-speed'],
  ['buoyancy', 'T1', 'deep', 'buoyancy'],
  ['forces', 'I1', 'cabinet', 'force-composition'],
  ['balance', 'I1', 'cabinet', 'magnetic-force'],
  ['induction', 'I2', 'cabinet', 'induction'],
  ['decay', 'I2', 'cabinet', 'radioactive-decay'],
  ['calorimeter', 'I3', 'cabinet', 'specific-heat'],
  ['ice', 'I3', 'cabinet', 'latent-heat'],
  ['boyle', 'I3', 'cabinet', 'boyle'],
  ['power', 'I4', 'cabinet', 'electrical-power'],
  ['emf', 'I4', 'cabinet', 'cell-emf'],
  ['rc', 'I4', 'cabinet', 'capacitor'],
  // The booth's and the bay's apparatus are placed in their own rooms: only their stores are in
  // the hall (the booth's small ones in its own cabinet G).
  ['waves-optics/lens', 'M2', 'rack', 'converging-lens'],
  ['waves-optics/young', 'M3', 'rack', 'double-slit'],
  ['waves-optics/sound', 'T1', 'deep', 'sound-frequency'],
  ['waves-optics/string', 'T2', 'deep', 'standing-wave'],
  ['waves-optics/field', 'T3', 'deep', 'electric-field'],
  ['waves-optics/ripple', 'U1', 'deep', 'ripple-tank'],
  ['waves-optics/tube', 'U2', 'deep', 'speed-of-sound'],
  ['pendulum-bay/resonance', 'U3', 'deep', 'resonance'],
  ['waves-optics/refraction', 'G4', 'cabinet', 'refraction'],
  ['waves-optics/mirror', 'G4', 'cabinet', 'reflection'],
  ['waves-optics/charles', 'G4', 'cabinet', 'charles'],
] as const;

describe('the free bench (Phase N7b): every other portable apparatus', () => {
  it('starts in its store with no station, comes out into the hands with its station and goes back', async () => {
    const { game } = await lab();
    for (const [name, shelf, kind, experiment] of N7B_BASES) {
      const id = name.includes('/') ? name : at(name);
      expect(game.world.entity(id), id).toBeUndefined();
      expect(game.stations.view(id), id).toBeNull();
      const slot = game.stock.slotOf(id);
      expect(slot?.shelf.id, id).toBe(shelf);
      expect(slot?.shelf.kind, id).toBe(kind);
      takeFromShelf(game, id);
      expect(game.interaction.heldId, id).toBe(id);
      expect(game.stations.view(id)?.session.definition.id, id).toBe(experiment);
      // Back into its store: it goes with its station.
      expect(act(game, `stock:${slot!.key}`, 'return-piece'), id).toBe(true);
      expect(game.world.entity(id), id).toBeUndefined();
      expect(game.stations.view(id), id).toBeNull();
    }
    // The three baseboards wait on edge in cabinet E (E2), their mats rolled up in cabinet I.
    for (const board of ['power-baseboard', 'emf-baseboard', 'rc-baseboard']) {
      expect(game.stock.slotOf(at(board))?.shelf.id, board).toBe('E2');
    }
  });

  it('carries a medium apparatus from the deep shelves and sets it at a free place on a bench', async () => {
    const { game } = await lab();
    const whirl = at('whirl');
    takeFromShelf(game, whirl);
    walk(game, fromNorthWall(game, [11, 0, -5.1]));
    frames(game, 0.5);
    expect(setDownAt(game, [11, 0, -5.1], [11, 0.9, -3.75])).toBe(true);
    const placed = game.world.entity(whirl)!;
    expect(placed.pose.position[0]).toBeCloseTo(11, 2);
    expect(placed.pose.position[2]).toBeCloseTo(-3.6, 2); // the whirl bench in line with the O-desk (2026-12-11): its work front 0.1 m north
    expect(game.entityStates.get(whirl, AT_WORK_KEY)).toBe(true);
    expect(game.stations.view(whirl)?.session.definition.id).toBe('circular-motion');
  });
});
