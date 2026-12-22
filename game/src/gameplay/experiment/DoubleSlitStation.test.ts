import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { readings } from '../../simulation/measurement';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Young's double slit by hand in the dark booth (Phase N5): the desk, its four dials, three
// buttons, display and monitor are gone; a laser (λ on its label), a double slit (a on its label),
// the white screen, its ruler and the light sensor come from cabinet G (shelf G3, in the booth) and
// go on the optical rail; the screen is slid to D (the ruler on it goes with it), the laser slid
// across until its beam is centred on the slits (an adjustment: never a gate for RUN, D5); readings
// need the ruler, the graph the sensor (Q1); RUN is the laser switched on. The fringe spacing is
// written out here (i = λD/a), not taken from the model, whose inputs and results are the desk
// station's. The back row is reached through the aisle between the booth's west and middle columns.

const H = 1 / 60;
const LAB = 'physics-lab';
const ROOM = 'waves-optics';
const at = (id: string) => `${ROOM}/${id}`;
const RAIL = at('young');
/** Before the rail, nearer it than the resonance tube's desk behind (the back row); the way from G. */
const AT_RAIL: Vec3 = [24.5, 0, 9.35];
const VIA_AISLE: readonly Vec3[] = [[25.95, 0, 5.5], [25.95, 0, 9.35], AT_RAIL];
const PIECES = {
  red: 'young-laser-red',
  green: 'young-laser-green',
  a02: 'young-slits-02',
  a03: 'young-slits-03',
  a05: 'young-slits-05',
  screen: 'young-screen',
  ruler: 'young-ruler',
  sensor: 'young-sensor',
} as const;
type PieceName = keyof typeof PIECES;
const ALIGN_NOTICE =
  'The beam is not centred on the slits: it lit one slit more than the other, so the fringes lost contrast (the dark ones are not quite dark) and the light is dimmer; their spacing is unchanged. A beam off both slits gives no fringes at all.';
/** The station's reason when the model refuses a wrong setup: the model's own reason in the setup frame. */
const BEAM_MISSED =
  'The apparatus as it is set up cannot run: Double slit: the beam misses both slits (it is more than two beam radii from the nearer), so no fringes form';
const LASER_BACKWARDS =
  'The apparatus as it is set up cannot run: Double slit: the laser is fitted the wrong way round — its beam leaves away from the slits, so no light reaches them or the screen';
const SQUARE_NOTICE =
  "The slit card is not square to the beam: it showed the beam slits a·cos θ apart, so the fringes came out wider, i = λD/(a·cos θ), and the wavelength worked out with the label's a is too high by 1/cos θ.";
/** The pieces fitted in detail (their steps' `fit`) and their sockets on the rail (Phase N8d). */
const SOCKET: Partial<Record<PieceName, string>> = {
  red: 'laser',
  green: 'laser',
  a02: 'slits',
  a03: 'slits',
  a05: 'slits',
  screen: 'screen',
};

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(RAIL);
  if (station?.kind !== 'bench') throw new Error(`${RAIL} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};

/** New game, then the developer jump to the Physics Lab (setup only). */
async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage, content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game); // its base where it stood before Phase N7
  await booted.game.scenes.load(LAB);
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/**
 * Takes a piece from cabinet G, carries it round to the rail and fits it there: true if done. A
 * piece fitted in detail (Phase N8d) is aimed at its socket and turned `quarter` quarter turns
 * from square first (the laser's beam towards the slits: 0).
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  const id = at(PIECES[piece]);
  takeFromShelf(game, id);
  frames(game, 0.5);
  walk(game, VIA_AISLE);
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  placePlayer(game, AT_RAIL);
  frames(game, 0.1);
  const socket = SOCKET[piece];
  if (socket) {
    aimAtMount(game, RAIL, socket);
    turnHeldTo(game, RAIL, quarter);
    aimAtMount(game, RAIL, socket);
  }
  const done = act(game, RAIL, 'attach');
  frames(game, 0.1);
  return done;
}

const slideScreen = (game: Game, d: number) =>
  game.stations.slideByHand(at(PIECES.screen), 'slide', d);
const align = (game: Game, laser: 'red' | 'green', value = 0) =>
  game.stations.slideByHand(at(PIECES[laser]), 'slide', value);
const switchOn = (game: Game, laser: 'red' | 'green' = 'red') =>
  act(game, at(PIECES[laser]), 'switch-on');
/** The slit card's turn: it starts 12° off square, 1° a turn (down towards square). */
const squareCard = (game: Game, slits: 'a02' | 'a03' | 'a05' = 'a03', turns = 12) => {
  for (let i = 0; i < turns; i++) expect(act(game, at(PIECES[slits]), 'turn-down')).toBe(true);
};

/** The rail assembled: `laser`, `slits`, the screen slid to `d`, the ruler, aligned by default. */
async function assembled(
  options: {
    laser?: 'red' | 'green';
    slits?: 'a02' | 'a03' | 'a05';
    d?: number;
    aligned?: boolean;
    squared?: boolean;
    sensor?: boolean;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const laser = options.laser ?? 'red';
  for (const piece of [laser, options.slits ?? 'a03', 'screen', 'ruler'] as const) {
    expect(fit(booted.game, piece), piece).toBe(true);
  }
  if (options.sensor) expect(fit(booted.game, 'sensor')).toBe(true);
  expect(slideScreen(booted.game, options.d ?? 1)).toBe(true);
  if (options.aligned !== false) expect(align(booted.game, laser)).toBe(true);
  if (options.squared !== false) squareCard(booted.game, options.slits ?? 'a03');
  placePlayer(booted.game, AT_RAIL);
  return booted;
}

describe("Young's double slit by hand", () => {
  it('starts unassembled: no desk, the pieces in cabinet G (G3), RUN waits for a laser', async () => {
    const { game } = await lab();
    for (const gone of [
      'young-desk',
      'young-dial-wavelength',
      'young-dial-slit',
      'young-dial-screen',
      'young-dial-ruler',
      'young-run',
      'young-stop',
      'young-reset',
      'young-display',
      'young-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.runBlock).toBe("First set a laser at the rail's end.");
    expect(v.assembled).toEqual(['rail']);
    for (const placement of Object.values(PIECES)) {
      expect(game.stock.slotOf(at(placement))?.shelf.id, placement).toBe('G3');
    }
  });

  it('fits the pieces (λ and a from their labels); the screen slid to D carries its ruler', async () => {
    const { game } = await lab();
    for (const piece of ['green', 'a05', 'screen'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(session(game).parameters).toMatchObject({ wavelength: 5.32e-7, slitSeparation: 0.0005 });
    expect(view(game).runBlock).toBe('Slide the screen to the distance D first.');
    expect(fit(game, 'ruler')).toBe(true);
    const ruler = game.world.entity(at(PIECES.ruler))!;
    const before = ruler.pose.position[0];
    // Slid by hand along the rail: snapped to D's settings; the ruler clipped on it goes too.
    expect(slideScreen(game, 1.4)).toBe(true);
    expect(session(game).parameters.screenDistance).toBe(1.5);
    expect(ruler.pose.position[0] - before).toBeCloseTo(0.5, 9); // the rail runs along world x
    // 2 mm off and the card 12° off square, as they were set down: the beam misses both slits, so
    // the model refuses the run with its own reason; the notices say what is off.
    expect(view(game).runBlock).toBe(BEAM_MISSED);
    expect([...(view(game).notices ?? [])].sort()).toEqual([ALIGN_NOTICE, SQUARE_NOTICE].sort());
    expect(align(game, 'green', 0.0003)).toBe(true); // within ±0.5 mm
    expect(view(game).runBlock).toBeNull();
    expect(view(game).notices).toEqual([SQUARE_NOTICE]);
    squareCard(game, 'a05'); // 12 turns of 1°: square
    expect(view(game).notices).toEqual([]);
    // Q1: the ruler reads the fringes; the intensity graph needs the light sensor.
    expect([...view(game).offered!.results]).toEqual([
      'tenFringes',
      'fringeSpacing',
      'wavelengthFromFringes',
    ]);
    expect([...view(game).offered!.graphs]).toEqual([]);
    expect(fit(game, 'sensor')).toBe(true);
    expect([...view(game).offered!.graphs]).toEqual(['intensity-position']);
    expect(act(game, at(PIECES.ruler), 'turn-up')).toBe(true); // the other edge
    expect(session(game).parameters.rulerResolution).toBe(0.0005);
  });

  it('RUN is the laser switched on: ten fringes are 10·λD/a; λ comes back from i·a/D', async () => {
    const { game } = await assembled({ laser: 'red', slits: 'a03', d: 1, sensor: true });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(switchOn(game)).toBe(true);
    expect(game.entityStates.get(at(PIECES.red), 'power')).toBe('on');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      wavelength: 6.5e-7,
      slitSeparation: 0.0003,
      screenDistance: 1,
      rulerResolution: 0.001,
    });
    const pose = view(game).pose;
    while (session(game).state === 'running') {
      game.update(H);
      expect(pose.sample.sensor).toBe(run.value('sensor'));
    }
    const i = (6.5e-7 * 1) / 0.0003;
    const r = completed[0]!.results;
    expect(r.fringeSpacing).toBeCloseTo(i, 12);
    expect(r.tenFringes).toBeCloseTo(10 * i, 12);
    expect(r.wavelengthFromFringes).toBeCloseTo(6.5e-7, 15);
    const record = session(game).history[0]!;
    expect(readings(record.definition, record).map((x) => x.result)).toEqual(['tenFringes']);
    expect(game.entityStates.get(at(PIECES.red), 'power')).toBe('off');
    expect(act(game, at(PIECES.ruler), 'view-results')).toBe(true);
    // Only D changed and switched on again: i grows with D.
    expect(slideScreen(game, 1.5)).toBe(true);
    expect(switchOn(game)).toBe(true);
    runUntilDone(game);
    expect(completed[1]!.results.fringeSpacing).toBeCloseTo(i * 1.5, 12);
  });

  it('the beam off the middle: the run goes, says so and is flagged (D5); the fringes keep their spacing', async () => {
    // 0.8 mm off (a = 0.3 mm, beam radius 0.5 mm): one slit lit, the other hardly; beyond ±0.5 mm.
    const off = await assembled({ aligned: false });
    expect(align(off.game, 'red', 0.0008)).toBe(true);
    expect(switchOn(off.game)).toBe(true);
    expect(off.notices).toEqual([ALIGN_NOTICE]);
    expect(session(off.game).run!.inputs.beamOffset).toBeCloseTo(0.0008, 12);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['align']);
    expect(runCsv(flagged)).toContain('# Flags: align');
    off.game.dispose();
    const on = await assembled();
    expect(switchOn(on.game)).toBe(true);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    expect(clean.results).toEqual(flagged.results);
  });

  it('the beam as it was set down, 2 mm off both slits: switching on is refused, the notice says why', async () => {
    const { game, blocked } = await assembled({ aligned: false });
    expect(switchOn(game)).toBe(false);
    expect(blocked.at(-1)).toBe(BEAM_MISSED);
    expect(view(game).notices).toEqual([ALIGN_NOTICE]); // ... A beam off both slits gives no fringes
    expect(session(game).state).toBe('configured'); // no run started
    expect(session(game).run).toBeFalsy();
  });

  // The slit card 12° off square: it shows the beam a' = a·cos 12° = 0.3 mm × 0.97815 = 0.29344 mm,
  // so i = λD/a' = 650 nm × 1 m / 0.29344 mm = 2.2151 mm (2.1667 mm / 0.97815), and λ worked out
  // with the label's a is i·a/D = 650 nm / 0.97815 = 664.52 nm, 2.2 % high.
  it('the slit card left off square: wider fringes, λ comes out high, flagged; squared: right', async () => {
    const turned = await assembled({ squared: false });
    expect(switchOn(turned.game)).toBe(true);
    expect(turned.notices).toEqual([SQUARE_NOTICE]);
    expect(session(turned.game).run!.inputs.slitTilt).toBeCloseTo((12 * Math.PI) / 180, 12);
    runUntilDone(turned.game);
    const record = session(turned.game).history.at(-1)!;
    expect(record.flags).toEqual(['square']);
    const i = (6.5e-7 * 1) / (0.0003 * Math.cos((12 * Math.PI) / 180));
    expect(i).toBeCloseTo(2.2151e-3, 7);
    expect(record.results?.fringeSpacing).toBeCloseTo(i, 12);
    expect(record.results?.tenFringes).toBeCloseTo(10 * i, 11);
    expect(record.results?.wavelengthFromFringes).toBeCloseTo(664.52e-9, 10);
    turned.game.dispose();
    // Turned down to within its ±2° (the last 2° left): no notice, no flag; the residual counts.
    const near = await assembled({ squared: false });
    squareCard(near.game, 'a03', 10);
    expect(switchOn(near.game)).toBe(true);
    expect(near.notices).toEqual([]);
    runUntilDone(near.game);
    const rest = session(near.game).history.at(-1)!;
    expect(rest.flags).toEqual([]);
    expect(rest.results?.fringeSpacing).toBeCloseTo(
      (6.5e-7 * 1) / (0.0003 * Math.cos((2 * Math.PI) / 180)),
      12,
    );
  });

  it('the laser fitted backwards goes on (wrong), and switching it on is refused; the notice says why', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'red', 2)).toBe(true);
    expect(game.stations.fitState(at(PIECES.red))?.mistake).toBe('turned');
    for (const piece of ['a03', 'screen', 'ruler'] as const) expect(fit(game, piece)).toBe(true);
    slideScreen(game, 1);
    align(game, 'red');
    squareCard(game);
    placePlayer(game, AT_RAIL);
    expect(switchOn(game)).toBe(false);
    expect(blocked.at(-1)).toBe(LASER_BACKWARDS);
    expect(view(game).notices?.some((n) => /wrong way round/.test(n))).toBe(true);
    expect(session(game).state).toBe('configured'); // no run started
    expect(session(game).run).toBeFalsy();
  });

  it('switched off while it runs: STOP; Continue brings back the screen at D with its ruler', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ d: 0.5 }, storage);
    expect(switchOn(game)).toBe(true);
    frames(game, 1);
    expect(act(game, at(PIECES.red), 'switch-off')).toBe(true);
    expect(session(game).state).toBe('stopped');
    const ruler = [...game.world.entity(at(PIECES.ruler))!.pose.position];
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ screenDistance: 0.5 });
    expect(view(again).runBlock).toBeNull();
    const back = again.world.entity(at(PIECES.ruler))!.pose.position;
    for (let k = 0; k < 3; k++) expect(back[k]).toBeCloseTo(ruler[k]!, 6);
    placePlayer(again, AT_RAIL);
    frames(again, 0.1);
    expect(again.stations.activeStation()?.id).toBe(RAIL);
  });
});
