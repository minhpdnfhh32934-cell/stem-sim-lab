import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { aimAtMount } from '../../game/fitTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The speed of sound by hand (Phase N5-C): the resonance tube's desk, its three dials, three
// buttons, display and monitor are gone; the glass tube is clamped in the stand, a tuning fork
// chosen from its shelf (its frequency stamped on it) clamped over the mouth, the rule clipped
// upright beside it, the microphone optionally at the mouth; the tube turned in its clamp until it
// stands upright (an adjustment: never a gate for RUN, D5); readings need their instruments (Q1);
// RUN is the fork struck, RESET the fork damped. The room's temperature is 20 °C, others on the
// tablet's Simulation tab (Q4, D6). The model, its inputs and its results are those of the desk.

const H = 1 / 60;
const LAB = 'physics-lab';
const BOOTH = 'waves-optics';
const at = (id: string) => `${BOOTH}/${id}`;
const RIG = at('tube');
/** Before the tube's bench, where its desk stood (north of it), facing it. */
const AT_BENCH: Vec3 = [24.5, 0, 10.6];
const FACING = Math.PI; // towards +z
const TO_DOOR: readonly Vec3[] = [[21.8, 0, 4.6]];
const INTO_BOOTH: readonly Vec3[] = [
  [23.7, 0, 4.6],
  [25.75, 0, 5.2],
  [25.75, 0, 9.9],
  [24.5, 0, 9.9],
  AT_BENCH,
];
const PIECES = {
  tube: 'tube-glass',
  fork384: 'tube-fork-384',
  fork440: 'tube-fork-440',
  fork512: 'tube-fork-512',
  rule: 'tube-rule',
  microphone: 'tube-microphone',
} as const;
type PieceName = keyof typeof PIECES;
const UPRIGHT_NOTICE =
  'The tube is not upright: it leans, so its air column is longer along the tube than the rule beside it shows. The loud points came cos θ of the way down, and λ and v worked out from the rule are cos θ too small.';
const ZERO_NOTICE =
  'The rule’s 0 is not level with the tube’s mouth: every length read from it, L1 and L2, is off by the same amount z, which cancels in λ = 2(L2 − L1) and v = f·λ.';

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(RIG);
  if (station?.kind !== 'bench') throw new Error(`${RIG} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};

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

/** Takes a piece from its shelf and carries it into the booth, or picks it up off the floor there. */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.stock.isStored(id)) {
    takeFromShelf(game, id);
    frames(game, 0.5);
    const z = game.state.player.position[2];
    walk(game, [[21.8, 0, Math.max(-10.2, Math.min(10.2, z))], ...TO_DOOR]);
    frames(game, 0.8); // the booth's door slides open
    walk(game, INTO_BOOTH);
  } else {
    placePlayer(game, AT_BENCH, FACING);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/** The stand's socket each piece goes on (N8d: aimed at; every piece fits any way round, so none is squared). */
const SOCKET: Record<PieceName, string> = {
  tube: 'tube',
  fork384: 'fork',
  fork440: 'fork',
  fork512: 'fork',
  rule: 'scale',
  microphone: 'mic',
};

function fit(game: Game, piece: PieceName): boolean {
  take(game, piece);
  placePlayer(game, AT_BENCH, FACING);
  frames(game, 0.1);
  aimAtMount(game, RIG, SOCKET[piece]);
  const done = act(game, RIG, 'attach');
  frames(game, 0.1);
  return done;
}

const strike = (game: Game, fork: PieceName) => act(game, at(PIECES[fork]), 'trigger');
/** The tube turned in its clamp `times` towards upright (it is clamped 3° off). */
const upright = (game: Game, times = 3) => {
  for (let i = 0; i < times; i++) expect(act(game, at(PIECES.tube), 'turn-down')).toBe(true);
};

async function assembled(
  options: {
    fork?: PieceName;
    upright?: boolean;
    microphone?: boolean;
    /** The rule's slide (m) from its 0 at the mouth; the default is level (0). */
    zero?: number;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const pieces: PieceName[] = [
    'tube',
    options.fork ?? 'fork512',
    'rule',
    ...(options.microphone ? (['microphone'] as const) : []),
  ];
  for (const piece of pieces) expect(fit(booted.game, piece), piece).toBe(true);
  if (options.upright !== false) upright(booted.game);
  expect(booted.game.stations.slideByHand(at(PIECES.rule), 'slide', options.zero ?? 0)).toBe(true);
  placePlayer(booted.game, AT_BENCH, FACING);
  return booted;
}

describe('the speed of sound by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets', async () => {
    const { game } = await lab();
    for (const gone of [
      'tube-desk',
      'tube-dial-frequency',
      'tube-dial-temperature',
      'tube-dial-ruler',
      'tube-run',
      'tube-stop',
      'tube-reset',
      'tube-display',
      'tube-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.runBlock).toBe('First clamp the glass tube in the stand.');
    expect(v.assembled).toEqual(['frame']);
    const shelves: Record<PieceName, string> = {
      tube: 'F2',
      fork384: 'F2',
      fork440: 'F2',
      fork512: 'F2',
      rule: 'A2',
      microphone: 'F2',
    };
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(shelves[name]);
    }
    // The room's temperature, 20 °C, is the default; others are the tablet's (D6).
    expect(v.session.parameters.temperature).toBe(20);
    expect(v.definition.parameters.find((p) => p.id === 'temperature')?.simulated).toBe(true);
  });

  it('fits the tube, a fork (its frequency from its stamp) and the rule; the fork waits for the tube', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'fork440')).toBe(false);
    expect(blocked.at(-1)).toBe('First clamp the glass tube in the stand.');
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'tube')).toBe(true);
    expect(view(game).pose.piece?.('tube').turn).toBe(3); // clamped 3° off upright
    expect(fit(game, 'fork440')).toBe(true);
    expect(session(game).parameters.frequency).toBe(440);
    expect(view(game).runBlock).toBe('Clip the rule beside the tube first.');
    expect(strike(game, 'fork440')).toBe(false);
    expect(blocked.at(-1)).toBe('Clip the rule beside the tube first.');
    expect(fit(game, 'rule')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    // The fork taken off: f back to its default until another is clamped there.
    expect(act(game, at(PIECES.fork440), 'detach')).toBe(true);
    expect(session(game).parameters.frequency).toBe(512);
    expect(view(game).runBlock).toBe('Clamp a tuning fork over the tube’s mouth first.');
  });

  it('a reading needs its instrument: the rule reads L1, L2, λ and v; the microphone the loudness', async () => {
    const { game } = await assembled();
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual([
      'firstResonance',
      'secondResonance',
      'wavelength',
      'speedOfSound',
    ]);
    expect([...offered.graphs]).toEqual([]);
    expect(fit(game, 'microphone')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.graphs]).toEqual(['loudness-column']);
  });

  it('turns the rule through d’s edges; the temperature only on the tablet’s Simulation tab', async () => {
    const { game } = await assembled();
    expect(act(game, at(PIECES.rule), 'turn-up')).toBe(true);
    expect(session(game).parameters.rulerResolution).toBe(0.005);
    expect(game.stations.simulate(RIG, 'temperature', 30)).toBeNull();
    expect(session(game).parameters.temperature).toBe(30);
    expect(game.stations.simulate(RIG, 'frequency', 384)).toBe(
      'Only what no real lab can set is set as a simulation.',
    );
  });
});

describe('the speed of sound by hand: the run', () => {
  it('RUN is the fork struck; the results those of the model at the settings; RESET damps it', async () => {
    const { game } = await assembled({ fork: 'fork440' });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(strike(game, 'fork440')).toBe(true);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      frequency: 440,
      temperature: 20,
      rulerResolution: 0.001,
      tubeRadius: 0.015,
    });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(H);
      expect(pose.sample.column).toBe(run.value('column')); // one source
    }
    expect(session(game).state).toBe('completed');
    const r = completed[0]!.results;
    // v = 331.3·√(1 + t/273.15), λ = v/f, L1 = λ/4 − 0.6r, L2 = 3λ/4 − 0.6r.
    const v = 331.3 * Math.sqrt(1 + 20 / 273.15);
    const lambda = v / 440;
    expect(r.firstResonance).toBeCloseTo(lambda / 4 - 0.009, 12);
    expect(r.secondResonance).toBeCloseTo((3 * lambda) / 4 - 0.009, 12);
    expect(r.wavelength).toBeCloseTo(lambda, 12);
    expect(r.speedOfSound).toBeCloseTo(v, 9);
    expect(game.state.progression.completedExperiments).toEqual(['speed-of-sound']);
    // After the run the fork is damped (RESET), then struck again (RUN).
    expect(game.entityStates.get(at(PIECES.fork440), 'trigger')).toBe('reset');
    expect(strike(game, 'fork440')).toBe(true);
    expect(session(game).run).toBeNull();
    expect(strike(game, 'fork440')).toBe(true);
    expect(session(game).state).toBe('running');
  });

  it('the tube not upright (3° off): the run goes wrong by cos 3°, says so and is flagged', async () => {
    const off = await assembled({ upright: false });
    expect(view(off.game).notices).toEqual([UPRIGHT_NOTICE]);
    expect(strike(off.game, 'fork512')).toBe(true);
    expect(session(off.game).run!.inputs.tubeTilt).toBe(3);
    expect(off.notices).toEqual([UPRIGHT_NOTICE]);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['upright']);
    expect(runCsv(flagged)).toContain('# Flags: upright (adjustments off when it ran;');
    off.game.dispose();
    const on = await assembled();
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "turn the tube upright"
    expect(strike(on.game, 'fork512')).toBe(true);
    expect(session(on.game).run!.inputs.tubeTilt).toBe(0);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    // v = 331.3·√(1 + 20/273.15) = 343.216 m/s; leaning 3°, the rule reads cos 3° = 0.998630 of
    // the axial lengths: v_read = 343.216·0.998630 = 342.746 m/s, 0.47 m/s low.
    const v = 331.3 * Math.sqrt(1 + 20 / 273.15);
    const [a, b] = [clean.results!, flagged.results!];
    expect(a.speedOfSound).toBeCloseTo(v, 9);
    expect(b.speedOfSound).toBeCloseTo(v * Math.cos((3 * Math.PI) / 180), 9);
    expect(b.speedOfSound).toBeCloseTo(342.746, 2);
    expect(b.firstResonance).toBeLessThan(a.firstResonance ?? NaN);
  });

  it('the rule’s 0 not at the mouth (2 cm up): L1 and L2 read 2 cm more, λ and v do not change; flagged', async () => {
    const off = await assembled({ zero: 0.02 });
    expect(view(off.game).notices).toEqual([ZERO_NOTICE]);
    expect(strike(off.game, 'fork512')).toBe(true);
    expect(session(off.game).run!.inputs.zeroOffset).toBeCloseTo(0.02, 12);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['scale-zero']);
    const on = await assembled();
    expect(view(on.game).notices).toEqual([]);
    expect(strike(on.game, 'fork512')).toBe(true);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    const [a, b] = [clean.results!, flagged.results!];
    expect(b.firstResonance).toBeCloseTo((a.firstResonance ?? NaN) + 0.02, 12);
    expect(b.secondResonance).toBeCloseTo((a.secondResonance ?? NaN) + 0.02, 12);
    expect(b.wavelength).toBeCloseTo(a.wavelength ?? NaN, 12);
    expect(b.speedOfSound).toBeCloseTo(a.speedOfSound ?? NaN, 9);
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled();
      expect(strike(game, 'fork512')).toBe(true);
      runUntilDone(game, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[1]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, f with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ fork: 'fork384' }, storage);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters.frequency).toBe(384);
    expect(view(again).runBlock).toBeNull();
    expect(again.entityStates.get(at(PIECES.fork384), 'trigger')).toBe('run');
  });
});
