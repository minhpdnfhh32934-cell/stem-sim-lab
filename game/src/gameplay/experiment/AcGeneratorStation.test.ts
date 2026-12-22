import { describe, expect, it, vi } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The AC generator by hand (Phase N4): the desk, its three dials, three buttons, display and
// monitor are gone; on the generator's base go a magnet pair chosen from its shelf (its field B on
// its label) on the yoke, the tapped coil on the axle (its tap the turns N), slid along the axle
// until centred between the poles (an adjustment: never a gate for RUN, D5), the motor with its
// belt (its knob the frequency f), the voltage sensor on the brushes and the data logger. Readings
// need their instruments (Q1: the logger reads the emf and the linkage); RUN is the motor switched
// on, switching it off is STOP. The theory is written out here from Faraday's law, E₀ = N·B·A·ω,
// not taken from the model; the model, its inputs and its results are those of the desk station it
// replaces.

// Fitting in detail aims at each socket and turns the piece with the wheel: seconds a test.
vi.setConfig({ testTimeout: 60_000 });

const H = 1 / 60;
const ROOM = 'physics-lab';
const at = (id: string) => `${ROOM}/${id}`;
const STATION = at('generator');
/** Where the desk stood, south of the bench, facing the generator. */
const AT_DESK: Vec3 = [17, 0, 4.75];
const FROM_SOUTH: readonly Vec3[] = [[17, 0, 6.6], AT_DESK];
const PIECES = {
  weak: 'generator-magnets-005',
  medium: 'generator-magnets-02',
  strong: 'generator-magnets-05',
  coil: 'generator-coil',
  motor: 'generator-motor',
  sensor: 'generator-sensor',
  logger: 'generator-logger',
} as const;
type PieceName = keyof typeof PIECES;
const CENTRE_NOTICE =
  'The coil is not centred between the poles: once its edge passes the end of the pole faces, only part of its area cuts the field, so the emf and the flux linkage come out smaller than N·B·A·ω says.';
/** The coil's area (the definition's `area`, 100 cm²). */
const AREA = 0.01;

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
const power = (game: Game) => game.entityStates.get(at(PIECES.motor), 'power');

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

/** Takes a piece from its shelf (D4, H3: the south wall) and carries it to the bench. */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.stock.isStored(id)) {
    takeFromShelf(game, id);
    frames(game, 0.5); // up out of the cabinet into the hands, clear of its open doors
    walk(game, FROM_SOUTH);
  } else {
    placePlayer(game, AT_DESK);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/** The socket of the base each piece is aimed at (Phase N8d: the fit is in detail). */
const SOCKETS: Record<PieceName, string> = {
  weak: 'poles',
  medium: 'poles',
  strong: 'poles',
  coil: 'axle',
  motor: 'motor',
  sensor: 'sensor',
  logger: 'logger',
};

/**
 * Takes a piece and fits it, aimed at its socket on the base and turned `quarter` quarter turns
 * from square (0: the right way round): true if done. Its finishing action (the belt tightened,
 * the clips on the right brushes, the sensor plugged into the logger) is not done here.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  placePlayer(game, AT_DESK);
  frames(game, 0.1);
  aimAtMount(game, STATION, SOCKETS[piece]);
  turnHeldTo(game, STATION, quarter);
  aimAtMount(game, STATION, SOCKETS[piece]);
  const done = act(game, STATION, 'attach');
  frames(game, 0.1);
  return done;
}

/** The finishing actions: the motor's belt, the sensor's clips (right or the other way), the plug. */
const FINISHING = {
  belt: ['motor', 'finish'],
  clips: ['sensor', 'finish'],
  'clips-swapped': ['sensor', 'finish-wrong'],
  plug: ['logger', 'finish'],
} as const;
type Finishing = keyof typeof FINISHING;
function finish(game: Game, which: Finishing): void {
  const [piece, action] = FINISHING[which];
  placePlayer(game, AT_DESK);
  frames(game, 0.1);
  expect(act(game, at(PIECES[piece]), action), which).toBe(true);
}

/** The coil slid along the axle to `x` (m from the centre between the poles). */
const slideCoil = (game: Game, x: number) => game.stations.slideByHand(at(PIECES.coil), 'slide', x);
const turn = (game: Game, piece: 'coil' | 'motor', times: number) => {
  for (let i = 0; i < Math.abs(times); i++) {
    expect(act(game, at(PIECES[piece]), times > 0 ? 'turn-up' : 'turn-down')).toBe(true);
  }
};
const switchOn = (game: Game) => act(game, at(PIECES.motor), 'switch-on');

/**
 * The generator assembled with `magnets` (turned `quarter` quarter turns), the coil centred unless
 * asked not to be, and every finishing action done unless `undone` names it (`clips` taken to be
 * done the other way round when `swapped`).
 */
async function assembled(
  options: {
    magnets?: 'weak' | 'medium' | 'strong';
    quarter?: number;
    centred?: boolean;
    swapped?: boolean;
    undone?: readonly ('belt' | 'clips' | 'plug')[];
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const pieces: PieceName[] = [options.magnets ?? 'medium', 'coil', 'motor', 'sensor', 'logger'];
  for (const piece of pieces) {
    expect(fit(booted.game, piece, piece === pieces[0] ? (options.quarter ?? 0) : 0), piece).toBe(
      true,
    );
  }
  for (const which of ['belt', 'clips', 'plug'] as const) {
    if (options.undone?.includes(which)) continue;
    finish(booted.game, which === 'clips' && options.swapped ? 'clips-swapped' : which);
  }
  if (options.centred !== false) expect(slideCoil(booted.game, 0)).toBe(true);
  placePlayer(booted.game, AT_DESK);
  return booted;
}

describe('AC generator by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'generator-desk',
      'generator-dial-frequency',
      'generator-dial-turns',
      'generator-dial-field',
      'generator-run',
      'generator-stop',
      'generator-reset',
      'generator-display',
      'generator-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe("First fit a magnet pair on the base's yoke.");
    expect(v.assembled).toEqual(['base']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    const shelves: Record<PieceName, string> = {
      weak: 'D4',
      medium: 'D4',
      strong: 'D4',
      coil: 'D4',
      motor: 'H3',
      sensor: 'H3',
      logger: 'H3',
    };
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(shelves[name]);
    }
    for (const id of ['magnets', 'coil', 'motor', 'sensor', 'logger']) {
      expect(v.pose.piece?.(id).fitted, id).toBe(false);
    }
  });

  it('fits each piece where its step puts it; the magnet pair sets B from its label', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'coil')).toBe(false);
    expect(blocked.at(-1)).toBe("First fit a magnet pair on the base's yoke.");
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'strong')).toBe(true);
    expect(session(game).parameters.field).toBe(0.5);
    expect(game.entityStates.get(STATION, 'param.field')).toBe(0.5);
    expect(view(game).runBlock).toBe('Slide the coil onto the axle between the poles first.');
    expect(fit(game, 'coil')).toBe(true);
    // Slid on 12 mm off centre until the hand centres it.
    expect(view(game).pose.piece?.('coil').slide).toBeCloseTo(0.012, 12);
    expect(fit(game, 'motor')).toBe(true);
    expect(power(game)).toBe('off');
    expect(view(game).runBlock).toBe('Clip the voltage sensor to the brushes first.');
    expect(switchOn(game)).toBe(false);
    expect(blocked.at(-1)).toBe('Clip the voltage sensor to the brushes first.');
    expect(fit(game, 'sensor')).toBe(true);
    expect(fit(game, 'logger')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    // Another pair: the strong one lifted off the yoke (its step undone, B no longer on the
    // apparatus), the weak one fitted in its place.
    expect(act(game, at(PIECES.strong), 'detach')).toBe(true);
    expect(view(game).runBlock).toBe("First fit a magnet pair on the base's yoke.");
    expect(session(game).parameters.field).toBe(0.2); // the default: no pair sets it
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'weak')).toBe(true);
    expect(session(game).parameters.field).toBe(0.05);
    expect(view(game).runBlock).toBeNull();
  });

  it('a reading needs its instrument: the data logger reads the emf and the linkage', async () => {
    const { game } = await lab();
    for (const piece of ['medium', 'coil', 'motor', 'sensor'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual([]);
    expect([...offered.graphs]).toEqual([]);
    expect(fit(game, 'logger')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.results]).toEqual(['peak', 'rms', 'linkage']);
    expect([...offered.graphs]).toEqual(['emf-time', 'linkage-time']);
  });

  it("turns the coil's tap through N's steps and the motor's knob through f's", async () => {
    const { game } = await assembled();
    expect(session(game).parameters).toMatchObject({ turns: 200, frequency: 1 });
    turn(game, 'coil', 2);
    expect(session(game).parameters.turns).toBe(300);
    turn(game, 'motor', 1);
    expect(session(game).parameters.frequency).toBe(1.5);
    turn(game, 'motor', -2);
    expect(session(game).parameters.frequency).toBe(0.5);
  });

  it("stops the motor's knob at the ends of f: no going round, E and G say so", async () => {
    const { game } = await assembled();
    expect(act(game, at(PIECES.motor), 'turn-down')).toBe(true); // 0.5
    expect(act(game, at(PIECES.motor), 'turn-down')).toBe(false); // already at its minimum
    expect(session(game).parameters.frequency).toBe(0.5);
    turn(game, 'motor', 5); // 3 Hz
    expect(session(game).parameters.frequency).toBe(3);
    expect(act(game, at(PIECES.motor), 'turn-up')).toBe(false); // no wrap back to 0.5
    expect(session(game).parameters.frequency).toBe(3);
  });
});

describe('AC generator by hand: the run', () => {
  it('RUN is the motor switched on; E₀ = N·B·A·ω, rms E₀/√2 over its three turns', async () => {
    const { game } = await assembled({ magnets: 'strong' });
    turn(game, 'coil', 2); // 300 turns
    turn(game, 'motor', 2); // 2 Hz
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(power(game)).toBe('on');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      frequency: 2,
      turns: 300,
      field: 0.5,
      area: AREA,
      periods: 3,
    });
    expect(run.flags).toEqual([]);
    runUntilDone(game);
    expect(session(game).state).toBe('completed');
    expect(power(game)).toBe('off'); // three turns
    const e0 = 300 * 0.5 * AREA * 2 * Math.PI * 2;
    const r = completed[0]!.results;
    expect(Math.abs(r.peak! - e0) / e0).toBeLessThan(1e-3); // the largest sample of e
    expect(r.rms).toBeCloseTo(e0 / Math.SQRT2, 9);
    expect(r.linkage).toBeCloseTo(300 * 0.5 * AREA, 12);
    expect(game.state.progression.completedExperiments).toEqual(['ac-generator']);
    // Switched on again: that run is reset first and the next one starts.
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(session(game).history).toHaveLength(1);
  });

  it('switched off while it runs, the run stops (STOP)', async () => {
    const { game } = await assembled();
    expect(switchOn(game)).toBe(true);
    frames(game, 0.5);
    expect(act(game, at(PIECES.motor), 'switch-off')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(power(game)).toBe('off');
    expect(session(game).history.at(-1)?.status).toBe('stopped');
  });

  it('the coil off centre: the run goes, says so and is flagged (D5); it cuts less of the field', async () => {
    const off = await assembled({ centred: false });
    expect(view(off.game).notices).toEqual([CENTRE_NOTICE]);
    expect(switchOn(off.game)).toBe(true);
    expect(off.notices).toEqual([CENTRE_NOTICE]);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['centre']);
    expect(runCsv(flagged)).toContain('# Flags: centre (adjustments off when it ran;');
    expect(slideCoil(off.game, 0.0015)).toBe(true); // within 2 mm of the centre
    expect(view(off.game).notices).toEqual([]);
    expect(view(off.game).checklist[2]?.done).toBe(true); // "centre the coil"
    expect(switchOn(off.game)).toBe(true);
    runUntilDone(off.game);
    const clean = session(off.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    // The coil slid 12 mm off centre: the poles are 0.12 m tall and the coil 0.1 m, so only 0.098 m
    // of it is between them — 0.98 of the field's flux: peak, rms and linkage each × 0.98.
    // (200 turns, 0.2 T, 100 cm², 1 Hz: E₀ = 200·0.2·0.01·2π = 2.5133 V, NΦ₀ = 0.4 Wb.)
    expect(clean.results?.rms).toBeCloseTo(2.5133 / Math.SQRT2, 3);
    expect(flagged.results?.rms).toBeCloseTo((0.98 * 2.5133) / Math.SQRT2, 3);
    expect(flagged.results?.peak).toBeCloseTo(0.98 * 2.5133, 2);
    expect(clean.results?.linkage).toBeCloseTo(0.4, 12);
    expect(flagged.results?.linkage).toBeCloseTo(0.392, 12);
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled({ magnets: 'weak' });
      expect(switchOn(game)).toBe(true);
      runUntilDone(game, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[3]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, B, N and f with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ magnets: 'weak' }, storage);
    turn(game, 'coil', 1);
    turn(game, 'motor', 3);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ field: 0.05, turns: 250, frequency: 2.5 });
    expect(view(again).runBlock).toBeNull();
    expect(view(again).notices).toEqual([]); // still centred
    expect(power(again)).toBe('off');
  });
});

// Phase N8d: the generator as the hand set it up runs as it was set up — each mistake of the
// fit, in the inputs of the run, in the record's flags and in the numbers. The base run: 200 turns,
// 0.2 T, 100 cm², 1 Hz, so E₀ = 200·0.2·0.01·2π = 2.5133 V, a quarter turn at t = 0.25 s.
describe('AC generator by hand: set up wrong (Phase N8d)', () => {
  const E0 = 200 * 0.2 * AREA * 2 * Math.PI;
  /** The logged emf at the sample nearest `t` seconds of the run's record. */
  const emfAt = (record: ReturnType<typeof lastRun>, t: number) => {
    const times = record.sampleValues[0]!;
    let nearest = 0;
    times.forEach((time, i) => {
      if (Math.abs(time - t) < Math.abs((times[nearest] ?? 0) - t)) nearest = i;
    });
    return record.sampleValues[3]![nearest]!;
  };
  const lastRun = (game: Game) => session(game).history.at(-1)!;
  const runIt = (game: Game) => {
    expect(switchOn(game)).toBe(true);
    runUntilDone(game);
    return lastRun(game);
  };

  it('set up right, the trace starts upward and nothing is flagged', async () => {
    const { game } = await assembled();
    const record = runIt(game);
    expect(record.flags).toEqual([]);
    expect(emfAt(record, 0.25)).toBeCloseTo(E0, 3);
  });

  it('the magnet pair end for end (half a turn) goes in wrongly: N and S swapped, the trace upside down', async () => {
    const { game } = await assembled({ quarter: 2 });
    expect(game.stations.fitState(at(PIECES.medium))).toMatchObject({ mistake: 'turned' });
    const record = runIt(game);
    expect(record.inputs.poleOrder).toBe(-1);
    expect(record.flags).toEqual(['magnets:turned']);
    expect(runCsv(record)).toContain('magnets:turned');
    // −E₀ sin ωt: −E₀ at a quarter turn, +E₀ at three quarters; the peak read is the same.
    expect(emfAt(record, 0.25)).toBeCloseTo(-E0, 3);
    expect(emfAt(record, 0.75)).toBeCloseTo(E0, 3);
    expect(record.results?.peak).toBeCloseTo(E0, 2);
    expect(record.results?.rms).toBeCloseTo(E0 / Math.SQRT2, 9);
  });

  it('the magnet pair a quarter turn off does not go in', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'medium', 1)).toBe(false);
    expect(blocked.length).toBeGreaterThan(0);
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'medium', 0)).toBe(true);
    expect(game.stations.fitState(at(PIECES.medium))).toMatchObject({ mistake: null });
  });

  it('the sensor clipped on the other way round reads upside down; with the magnets reversed too, right', async () => {
    const { game } = await assembled({ swapped: true });
    expect(game.stations.fitState(at(PIECES.sensor))?.wrong.map((w) => w.id)).toEqual(['clips']);
    const record = runIt(game);
    expect(record.inputs.sensorLead).toBe(-1);
    expect(record.flags).toEqual(['sensor:clips:wrong']);
    expect(emfAt(record, 0.25)).toBeCloseTo(-E0, 3);
    const both = await assembled({ swapped: true, quarter: 2 });
    const cancelled = runIt(both.game);
    expect(cancelled.flags).toEqual(['magnets:turned', 'sensor:clips:wrong']);
    expect(emfAt(cancelled, 0.25)).toBeCloseTo(E0, 3); // two reversals: as it should be
  });

  it('the sensor’s clips not on the brushes, or its plug not in the logger: it records 0 V', async () => {
    for (const [undone, input, flag] of [
      ['clips', 'sensorLead', 'sensor:clips:undone'],
      ['plug', 'loggerPlug', 'logger:sensor-plug:undone'],
    ] as const) {
      const { game } = await assembled({ undone: [undone] });
      const record = runIt(game);
      expect(record.inputs[input], undone).toBe(0);
      expect(record.flags, undone).toEqual([flag]);
      expect(record.results?.peak, undone).toBe(0);
      expect(record.results?.rms, undone).toBe(0);
      expect(emfAt(record, 0.25), undone).toBe(0);
      game.dispose();
    }
  });

  it('a slack belt slips: the coil turns at 0.9 f — the peak 0.9 of N·B·A·ω, the run longer', async () => {
    const { game } = await assembled({ undone: ['belt'] });
    const record = runIt(game);
    expect(record.inputs.beltTight).toBe(0);
    expect(record.flags).toEqual(['motor:belt:undone']);
    // ω = 2π·0.9 = 5.655 rad/s: E₀ = 0.4·5.655 = 2.2619 V; three turns last 3/0.9 = 3.333 s.
    expect(record.results?.peak).toBeCloseTo(0.9 * E0, 2);
    expect(record.sampleValues[0]!.at(-1)).toBeCloseTo(3 / 0.9, 2);
    // The theory beside it is the textbook's from the dial: the run is off it, as the hand left it.
    expect(record.theory()?.peak).toBeCloseTo(E0, 9);
  });
});
