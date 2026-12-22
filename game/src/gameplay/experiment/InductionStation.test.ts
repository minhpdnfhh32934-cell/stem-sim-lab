import { describe, expect, it, vi } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import type { GameEvents } from '../../game/GameEvents';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Electromagnetic induction by hand (Phase N4): the desk, its four dials, three buttons, display
// and monitor are gone; on the induction track go its levelling foot (interchangeable with the air
// tracks', from C1), a coil chosen from its shelf (its turns N on its label) on the saddle, the
// magnet launcher (its notch the speed v), the magnet carriage against it with the bar magnet in
// its cradle (turned round, the other pole leads), the voltage sensor on the coil and the data
// logger. The track is levelled with its foot (an adjustment: never a gate for RUN, D5); readings
// need their instruments (Q1: the logger the emf, the track's own galvanometer the current); RUN is
// the carriage drawn back against the launcher and let go, catching it STOP, steadying it RESET.
// The theory is written out here from the dipole's flux and Faraday's law, not taken from the
// model; the model, its inputs and its results are those of the desk station it replaces.

const H = 1 / 60;
const ROOM = 'physics-lab';
const at = (id: string) => `${ROOM}/${id}`;
const STATION = at('induction');
/** Where the desk stood, south of the bench, facing the track. */
const AT_DESK: Vec3 = [15, 0, 4.75];
/** From the south wall's cabinets (H) straight up to the bench; from C1, round the hall's west side. */
const FROM_SOUTH: readonly Vec3[] = [[15, 0, 6.6], AT_DESK];
const FROM_NORTH: readonly Vec3[] = [[-3, 0, -10.2], [-3, 0, 6.6], [15, 0, 6.6], AT_DESK];
const PIECES = {
  foot: 'induction-foot',
  coil200: 'induction-coil-200',
  coil400: 'induction-coil-400',
  coil800: 'induction-coil-800',
  launcher: 'induction-launcher',
  carriage: 'induction-carriage',
  magnet: 'induction-magnet',
  sensor: 'induction-sensor',
  logger: 'induction-logger',
} as const;
type PieceName = keyof typeof PIECES;
const LEVEL_NOTICE =
  "The track is not level: the carriage ran on its slope, which sped the magnet up or slowed it with g·sin θ as it passed the coil, so the pulses are not those of the launcher's speed.";
// Each test builds the whole track by hand (aiming and squaring every piece): slow on a busy machine.
vi.setConfig({ testTimeout: 60_000 });
/** The definition's coil radius a, magnet moment m and μ0 (CODATA 2018). */
const A = 0.02;
const M = 1;
const MU0 = 1.25663706212e-6;
/** The peak emf's size: the dipole's dΦ/dz is largest a/2 from the coil's centre. */
const peak = (turns: number, v: number) =>
  (3 * MU0 * M * turns * v) / (4 * A * A * Math.pow(5 / 4, 5 / 2));

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(STATION);
  if (station?.kind !== 'bench') throw new Error(`${STATION} is not a bench station`);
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
  await booted.game.scenes.load(ROOM);
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/** Takes a piece from its shelf and carries it to the bench, or picks it up off the floor there. */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.stock.isStored(id)) {
    const cabinet = game.stock.slotOf(id)?.shelf.cabinet;
    takeFromShelf(game, id);
    frames(game, 0.5); // up out of the cabinet into the hands, clear of its open doors
    walk(game, cabinet === 'H' ? FROM_SOUTH : FROM_NORTH);
  } else {
    placePlayer(game, AT_DESK);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/** The pieces fitted in detail (Phase N8d), and the track's socket each goes on. */
const DETAILED: Partial<Record<PieceName, string>> = {
  coil200: 'coil',
  coil400: 'coil',
  coil800: 'coil',
  launcher: 'launcher',
  carriage: 'carriage',
  sensor: 'sensor',
  logger: 'logger',
};

/**
 * Takes a piece and fits it, aimed at the track (its step decides where): true if done. A piece
 * fitted in detail is aimed at its socket and turned `quarter` quarter turns from square first.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  placePlayer(game, AT_DESK);
  frames(game, 0.1);
  const socket = DETAILED[piece];
  if (socket) {
    aimAtMount(game, STATION, socket);
    turnHeldTo(game, STATION, quarter);
    aimAtMount(game, STATION, socket);
  }
  const done = act(game, STATION, 'attach');
  frames(game, 0.1);
  return done;
}

/** A finishing action of a fitted piece, E at it (`wrong`: G, done the wrong way): true if done. */
function finish(game: Game, piece: 'sensor' | 'logger', wrong = false): boolean {
  placePlayer(game, AT_DESK);
  frames(game, 0.1);
  const done = act(game, at(PIECES[piece]), wrong ? 'finish-wrong' : 'finish');
  frames(game, 0.1);
  return done;
}

const carriage = at(PIECES.carriage);
const drawBack = (game: Game, value: number) => game.stations.slideByHand(carriage, 'draw', value);
const letGo = (game: Game) => game.stations.letGo(carriage, 'draw');
/** Drawn back against the launcher (its start, 25 cm before the coil's centre) and let go: RUN. */
const release = (game: Game) => {
  expect(drawBack(game, -0.25)).toBe(true);
  letGo(game);
};
/** The track levelled: its foot starts 360° off, 90° a turn. */
const level = (game: Game) => {
  for (let i = 0; i < 4; i++) expect(act(game, at(PIECES.foot), 'turn-down')).toBe(true);
};
/** The launcher's notch turned up `times` (0.2 → 0.5 → 1 m/s, round past the last). */
const notch = (game: Game, times: number) => {
  for (let i = 0; i < times; i++) expect(act(game, at(PIECES.launcher), 'turn-up')).toBe(true);
};

/** The track assembled with `coil`, levelled unless asked not to be. */
async function assembled(
  options: {
    coil?: 'coil200' | 'coil400' | 'coil800';
    levelled?: boolean;
    /** How the sensor's leads are clipped, and the logger's plug: right unless asked. */
    sensor?: 'right' | 'crossed' | 'none';
    logger?: 'right' | 'input-2' | 'none';
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const pieces: PieceName[] = [
    'foot',
    options.coil ?? 'coil400',
    'launcher',
    'carriage',
    'magnet',
    'sensor',
    'logger',
  ];
  for (const piece of pieces) {
    expect(fit(booted.game, piece), piece).toBe(true);
    if (piece === 'sensor' && options.sensor !== 'none') {
      expect(finish(booted.game, 'sensor', options.sensor === 'crossed'), 'the leads').toBe(true);
    }
    if (piece === 'logger' && options.logger !== 'none') {
      expect(finish(booted.game, 'logger', options.logger === 'input-2'), 'the plug').toBe(true);
    }
  }
  if (options.levelled !== false) level(booted.game);
  placePlayer(booted.game, AT_DESK);
  return booted;
}

describe('induction by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'induction-desk',
      'induction-dial-speed',
      'induction-dial-turns',
      'induction-dial-polarity',
      'induction-dial-voltage',
      'induction-run',
      'induction-stop',
      'induction-reset',
      'induction-display',
      'induction-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First screw the levelling foot in under the track’s near end.');
    expect(v.assembled).toEqual(['track']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(name === 'foot' ? 'C1' : 'H3');
    }
    for (const id of ['foot', 'coil', 'launcher', 'carriage', 'magnet', 'sensor', 'logger']) {
      expect(v.pose.piece?.(id).fitted, id).toBe(false);
    }
  });

  it('fits each piece where its step puts it; the coil sets N from its label', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'magnet')).toBe(false);
    expect(blocked.at(-1)).toBe('First fit the magnet launcher at the track’s near end.');
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'foot')).toBe(true);
    expect(fit(game, 'coil800')).toBe(true);
    expect(session(game).parameters.turns).toBe(800);
    expect(game.entityStates.get(STATION, 'param.turns')).toBe(800);
    expect(view(game).runBlock).toBe('First fit the magnet launcher at the track’s near end.');
    expect(fit(game, 'launcher')).toBe(true);
    expect(fit(game, 'carriage')).toBe(true);
    expect(fit(game, 'magnet')).toBe(true);
    expect(view(game).runBlock).toBe("Clip the voltage sensor to the coil's terminals first.");
    expect(fit(game, 'sensor')).toBe(true);
    expect(view(game).runBlock).toBe(
      'Stand the data logger in front of the track and plug the sensor in first.',
    );
    expect(drawBack(game, -0.25)).toBe(true);
    letGo(game);
    expect(blocked.at(-1)).toBe(
      'Stand the data logger in front of the track and plug the sensor in first.',
    );
    expect(session(game).state).not.toBe('running');
    expect(fit(game, 'logger')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    // Taken off: refused while the magnet is in its cradle; the carriage's step undone.
    expect(act(game, carriage, 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Bar magnet off it first.');
    expect(act(game, at(PIECES.magnet), 'detach')).toBe(true);
    expect(view(game).runBlock).toBe("Lay the bar magnet in the carriage's cradle first.");
  });

  it('a reading needs its instrument: the galvanometer the current, the logger the emf', async () => {
    const { game } = await lab();
    for (const piece of ['foot', 'coil400', 'launcher', 'carriage', 'magnet', 'sensor'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual([]);
    expect([...offered.measurements]).toEqual(['current', 'magnetPosition', 'labTime']);
    expect([...offered.graphs]).toEqual([]);
    expect(fit(game, 'logger')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.results]).toEqual(['firstPeak', 'secondPeak', 'peakEmf']);
    expect([...offered.graphs]).toEqual(['emf-time', 'emf-position']);
  });

  it("turns the launcher's notch through v's presets, the magnet round, the logger through d's", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.speed).toBe(0.5);
    notch(game, 1);
    expect(session(game).parameters.speed).toBe(1);
    expect(view(game).checklist[3]?.done).toBe(true); // "turn the launcher's notch to v"
    notch(game, 1);
    expect(session(game).parameters.speed).toBe(0.2); // round past the last
    expect(session(game).parameters.polarity).toBe(1);
    expect(act(game, at(PIECES.magnet), 'turn-up')).toBe(true);
    expect(session(game).parameters.polarity).toBe(-1);
    expect(act(game, at(PIECES.logger), 'turn-up')).toBe(true);
    expect(session(game).parameters.voltageResolution).toBe(0.01);
  });
});

describe('induction by hand: the run', () => {
  it('RUN is the carriage let go against the launcher; two pulses of opposite sign, |e| ∝ N·v', async () => {
    const { game } = await assembled({ coil: 'coil800' });
    notch(game, 1); // 1 m/s
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    release(game);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      speed: 1,
      turns: 800,
      polarity: 1,
      voltageResolution: 0.001,
      coilRadius: A,
      magnetMoment: M,
      startDistance: 0.25,
    });
    expect(run.flags).toEqual([]);
    // The carriage rides where the model has the magnet.
    const pose = view(game).pose;
    let moved = false;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(H);
      if (session(game).state !== 'running') break;
      expect(game.stations.slideValue(carriage, 'draw')).toBeCloseTo(
        run.value('magnetPosition'),
        12,
      );
      expect(pose.sample.magnetPosition).toBe(run.value('magnetPosition')); // one source
      moved ||= run.value('magnetPosition') > 0;
    }
    expect(moved).toBe(true);
    expect(session(game).state).toBe('completed');
    const r = completed[0]!.results;
    const theory = peak(800, 1);
    expect(r.peakEmf).toBeCloseTo(theory, 12);
    expect(r.firstPeak).toBeCloseTo(-theory, 12); // north pole first: flux rising, e < 0
    expect(r.secondPeak).toBeCloseTo(theory, 12);
    expect(game.state.progression.completedExperiments).toEqual(['induction']);
    // Steadied it stays where the run left it, past the coil; drawn back and let go: the next run.
    expect(act(game, carriage, 'steady')).toBe(true);
    expect(session(game).state).not.toBe('completed');
    expect(game.stations.slideValue(carriage, 'draw')).toBeCloseTo(0.25, 12);
    expect(act(game, at(PIECES.magnet), 'turn-up')).toBe(true); // south pole first
    release(game);
    expect(session(game).state).toBe('running');
    runUntilDone(game);
    const south = completed[1]!.results;
    expect(south.firstPeak).toBeCloseTo(theory, 12);
    expect(south.secondPeak).toBeCloseTo(-theory, 12);
    expect(session(game).history).toHaveLength(2);
  });

  it('let go away from the launcher it stays; catching stops the run', async () => {
    const { game, blocked } = await assembled();
    expect(drawBack(game, -0.1)).toBe(true);
    letGo(game);
    expect(session(game).state).not.toBe('running');
    expect(blocked.at(-1)).toBe('Draw the magnet carriage back to its start, then let go.');
    release(game);
    frames(game, 0.5);
    expect(session(game).state).toBe('running');
    expect(act(game, carriage, 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(session(game).history.at(-1)?.status).toBe('stopped');
  });

  it('the track not levelled: the run goes on its slope, says so and is flagged; levelled it is the theory again', async () => {
    const off = await assembled({ levelled: false });
    expect(view(off.game).notices).toEqual([LEVEL_NOTICE]);
    release(off.game);
    expect(off.notices).toEqual([LEVEL_NOTICE]);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['level']);
    expect(runCsv(flagged)).toContain('# Flags: level (adjustments off when it ran;');
    // The foot starts 360° off: 1 mm at the near end of a 0.6 m track, sin θ = 1/600 (down towards
    // the far end), so the slope pulls with acc = 9.81/600 = 0.01635 m/s². At z = −a/2 the magnet
    // has run 0.24 m: u² = 0.5² + 2·0.01635·0.24 = 0.257848; at z = +a/2, 0.26 m: 0.258502.
    expect(flagged.inputs.tilt).toBeCloseTo(1 / 600, 9);
    expect(flagged.results?.firstPeak).toBeCloseTo(
      (-peak(400, 0.5) * Math.sqrt(0.257848)) / 0.5,
      9,
    );
    expect(flagged.results?.secondPeak).toBeCloseTo(
      (peak(400, 0.5) * Math.sqrt(0.258502)) / 0.5,
      9,
    );
    expect(act(off.game, carriage, 'steady')).toBe(true);
    level(off.game);
    expect(view(off.game).notices).toEqual([]);
    expect(view(off.game).checklist[2]?.done).toBe(true); // "level the track"
    release(off.game);
    runUntilDone(off.game);
    const clean = session(off.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    expect(clean.inputs.tilt).toBeCloseTo(0, 12);
    expect(clean.results?.firstPeak).toBeCloseTo(-peak(400, 0.5), 12);
    expect(clean.results?.secondPeak).toBeCloseTo(peak(400, 0.5), 12);
    expect(Math.abs(flagged.results!.firstPeak!)).toBeGreaterThan(
      Math.abs(clean.results!.firstPeak!),
    );
  });

  it("the sensor's leads clipped crossed: the logger's pulses change sign; flagged; the theory stays", async () => {
    const { game } = await assembled({ sensor: 'crossed' });
    release(game);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['sensor:clip-leads:wrong']);
    expect(record.inputs.sensorLead).toBe(-1);
    // North pole first would read −peak first; crossed, the logger shows +peak first.
    expect(record.results?.firstPeak).toBeCloseTo(peak(400, 0.5), 12);
    expect(record.results?.secondPeak).toBeCloseTo(-peak(400, 0.5), 12);
    expect(record.results?.peakEmf).toBeCloseTo(peak(400, 0.5), 12);
    expect(record.theory()?.firstPeak).toBeCloseTo(-peak(400, 0.5), 12);
  });

  it('the sensor not clipped, or in the logger’s input 2: the logger records nothing', async () => {
    const cases: { sensor?: 'none'; logger?: 'none' | 'input-2' }[] = [
      { sensor: 'none' },
      { logger: 'none' },
      { logger: 'input-2' },
    ];
    for (const options of cases) {
      const { game } = await assembled(options);
      if (options.sensor === 'none' || options.logger === 'none') {
        expect(view(game).notices?.join(' ')).toContain('Still to do on the');
      }
      release(game);
      runUntilDone(game);
      const record = session(game).history.at(-1)!;
      const r = record.results!;
      const shown = [r.firstPeak ?? NaN, r.secondPeak ?? NaN, r.peakEmf ?? NaN];
      expect(
        shown.map((x) => Math.abs(x)),
        JSON.stringify(options),
      ).toEqual([0, 0, 0]);
      game.dispose();
    }
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled({ coil: 'coil200' });
      release(game);
      runUntilDone(game, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[0]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, N, v and the pole with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ coil: 'coil200' }, storage);
    notch(game, 2); // 0.5 → 1 → 0.2 m/s
    expect(act(game, at(PIECES.magnet), 'turn-up')).toBe(true);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ turns: 200, speed: 0.2, polarity: -1 });
    expect(view(again).runBlock).toBeNull();
    expect(view(again).notices).toEqual([]); // the level kept
    expect(again.stations.slideValue(carriage, 'draw')).toBeCloseTo(-0.25, 12); // at the launcher
  });
});
