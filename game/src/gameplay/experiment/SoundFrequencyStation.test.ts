import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The frequency of a sound by hand (Phase N5-C): the oscilloscope bench's desk, its three dials,
// three buttons, display and monitor are gone; a tuning fork chosen from its shelf (its frequency
// stamped on it) stands on the resonance box, the microphone in front of it, the oscilloscope
// beside it with the microphone plugged in (its knob the time base), the cursor readout clipped on
// it (turned to the step it reads the period to); the microphone's offset screw turned until the
// trace sits on the middle line (an adjustment: never a gate for RUN, D5); readings need their
// instruments (Q1); RUN is the fork struck, RESET the fork damped. The fork struck by the same
// pieces as the resonance tube's (interchangeable: one slot per frequency). The model, its inputs
// and its results are those of the desk station it replaces.

const H = 1 / 60;
const LAB = 'physics-lab';
const BOOTH = 'waves-optics';
const at = (id: string) => `${BOOTH}/${id}`;
const RIG = at('sound');
const AT_BENCH: Vec3 = [27, 0, 10.6];
const FACING = Math.PI; // towards +z
const TO_DOOR: readonly Vec3[] = [[21.8, 0, 4.6]];
const INTO_BOOTH: readonly Vec3[] = [
  [23.7, 0, 4.6],
  [25.75, 0, 5.2],
  [25.75, 0, 9.9],
  [27, 0, 9.9],
  AT_BENCH,
];
const PIECES = {
  fork256: 'sound-fork-256',
  fork320: 'sound-fork-320',
  fork384: 'sound-fork-384',
  fork440: 'sound-fork-440',
  fork512: 'sound-fork-512',
  microphone: 'sound-microphone',
  scope: 'sound-scope',
  readout: 'sound-readout',
} as const;
type PieceName = keyof typeof PIECES;
const CENTRE_NOTICE =
  'The trace is not centred on the screen: it sits off the middle line, so the loudness read against that line is off by the offset (the period, read between like points of the wave, is not).';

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

/** The socket of the bench each piece is fitted in (its step's mount). */
const SOCKETS: Partial<Record<PieceName, string>> = {
  fork256: 'fork',
  fork320: 'fork',
  fork384: 'fork',
  fork440: 'fork',
  fork512: 'fork',
  microphone: 'mic',
  scope: 'scope',
  readout: 'readout',
};

/**
 * Takes a piece and fits it: aimed at its socket and squared (Phase N8d: every piece is fitted in
 * detail), true if done.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  placePlayer(game, AT_BENCH, FACING);
  frames(game, 0.1);
  const socket = SOCKETS[piece];
  if (socket) {
    aimAtMount(game, RIG, socket);
    turnHeldTo(game, RIG, quarter);
    aimAtMount(game, RIG, socket);
  }
  const done = act(game, RIG, 'attach');
  frames(game, 0.1);
  return done;
}

/**
 * The oscilloscope's two finishing actions (E at it): the microphone's lead into INPUT, then the
 * time base's fine knob clicked into CAL. `wrongLead` plugs the lead into EXT TRIG instead (G).
 */
function finishScope(game: Game, options: { wrongLead?: boolean; cal?: boolean } = {}): void {
  placePlayer(game, AT_BENCH, FACING);
  frames(game, 0.1);
  const scope = at(PIECES.scope);
  expect(act(game, scope, options.wrongLead ? 'finish-wrong' : 'finish'), 'the lead').toBe(true);
  if (options.cal !== false) expect(act(game, scope, 'finish'), 'the fine knob').toBe(true);
}

const strike = (game: Game, fork: PieceName) => act(game, at(PIECES[fork]), 'trigger');
/** The microphone's offset screw turned down `times` (it starts 2 turns up). */
const centre = (game: Game, times = 2) => {
  for (let i = 0; i < times; i++) {
    expect(act(game, at(PIECES.microphone), 'turn-down')).toBe(true);
  }
};

async function assembled(
  options: {
    fork?: PieceName;
    centred?: boolean;
    finished?: { wrongLead?: boolean; cal?: boolean } | false;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  for (const piece of [options.fork ?? 'fork440', 'microphone', 'scope', 'readout'] as const) {
    expect(fit(booted.game, piece), piece).toBe(true);
    if (piece === 'scope' && options.finished !== false) finishScope(booted.game, options.finished);
  }
  if (options.centred !== false) centre(booted.game);
  placePlayer(booted.game, AT_BENCH, FACING);
  return booted;
}

describe('the frequency of a sound by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets', async () => {
    const { game } = await lab();
    for (const gone of [
      'sound-desk',
      'sound-dial-frequency',
      'sound-dial-time',
      'sound-dial-period',
      'sound-run',
      'sound-stop',
      'sound-reset',
      'sound-display',
      'sound-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.runBlock).toBe('First stand a tuning fork on the resonance box.');
    const shelves: Record<PieceName, string> = {
      fork256: 'F2',
      fork320: 'F2',
      fork384: 'F2',
      fork440: 'F2',
      fork512: 'F2',
      microphone: 'F2',
      scope: 'F4',
      readout: 'F4',
    };
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(shelves[name]);
    }
    // One slot per frequency: the tube's 440 Hz fork and this one are interchangeable.
    expect(game.stock.slotOf(at(PIECES.fork440))).toBe(game.stock.slotOf(at('tube-fork-440')));
  });

  it('fits a fork (f from its stamp), the microphone, the scope after it and the readout', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'fork256')).toBe(true);
    expect(session(game).parameters.frequency).toBe(256);
    expect(fit(game, 'scope')).toBe(false);
    expect(blocked.at(-1)).toBe('Stand the microphone in front of the fork first.');
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'microphone')).toBe(true);
    expect(fit(game, 'scope')).toBe(true);
    expect(view(game).runBlock).toBe('Clip the cursor readout on the oscilloscope first.');
    expect(strike(game, 'fork256')).toBe(false);
    expect(fit(game, 'readout')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    expect(view(game).pose.piece?.('microphone').turn).toBe(2); // the offset screw 2 turns up
  });

  it('a reading needs its instrument: the scope reads the trace and divisions, the readout T and f', async () => {
    const { game } = await lab();
    for (const piece of ['fork440', 'microphone', 'scope'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual(['divisions']);
    expect([...offered.graphs]).toEqual(['envelope-time']);
    expect(fit(game, 'readout')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.results]).toEqual(['period', 'divisions', 'frequency']);
  });

  it("turns the scope's time base and the readout's step through the model's settings", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.timeBase).toBe(0.0005);
    expect(act(game, at(PIECES.scope), 'turn-up')).toBe(true);
    expect(session(game).parameters.timeBase).toBe(0.001);
    expect(view(game).checklist[3]?.done).toBe(true); // "turn the time base"
    expect(session(game).parameters.periodResolution).toBe(0.00005);
    expect(act(game, at(PIECES.readout), 'turn-down')).toBe(true);
    expect(session(game).parameters.periodResolution).toBe(0.00002);
  });
});

describe('the frequency of a sound by hand: the run', () => {
  it('RUN is the fork struck; T = 1/f and the divisions as the model has them', async () => {
    const { game } = await assembled({ fork: 'fork512' });
    expect(act(game, at(PIECES.scope), 'turn-up')).toBe(true); // 1 ms a division
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(strike(game, 'fork512')).toBe(true);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      frequency: 512,
      timeBase: 0.001,
      periodResolution: 0.00005,
    });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(H);
      expect(pose.sample.envelope).toBe(run.value('envelope')); // one source
    }
    const r = completed[0]!.results;
    expect(r.period).toBeCloseTo(1 / 512, 15);
    expect(r.divisions).toBeCloseTo(1 / (512 * 0.001), 12);
    expect(r.frequency).toBeCloseTo(512, 9);
    expect(game.state.progression.completedExperiments).toEqual(['sound-frequency']);
    expect(strike(game, 'fork512')).toBe(true); // damped: RESET
    expect(session(game).run).toBeNull();
  });

  it('the trace off centre: the run goes, says so and is flagged (D5); measured values unchanged', async () => {
    const off = await assembled({ centred: false });
    expect(view(off.game).notices).toEqual([CENTRE_NOTICE]);
    expect(strike(off.game, 'fork440')).toBe(true);
    expect(off.notices).toEqual([CENTRE_NOTICE]);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['centre']);
    expect(runCsv(flagged)).toContain('# Flags: centre (adjustments off when it ran;');
    off.game.dispose();
    const on = await assembled();
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "centre the trace"
    expect(strike(on.game, 'fork440')).toBe(true);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    expect(clean.results).toEqual(flagged.results);
  });

  it('the time base’s fine knob left off CAL: the run goes 1.25 × the frequency, says so, is flagged', async () => {
    // 440 Hz at 0.5 ms/div: a division stands for 0.625 ms, n = 3.636, T read = n·TB = 1.818 ms,
    // f = 1/T = 550 Hz (the fork's own 440 Hz stays the theory).
    const { game, notices } = await assembled({ finished: { cal: false } });
    expect(strike(game, 'fork440')).toBe(true);
    expect(session(game).run?.inputs).toMatchObject({ micLead: 1, sweepCal: 0 });
    expect(notices.some((n) => /fine knob/.test(n))).toBe(true);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.results?.frequency).toBeCloseTo(550, 9);
    expect(record.results?.period).toBeCloseTo(1 / 550, 12);
    expect(record.results?.divisions).toBeCloseTo(1 / (440 * 0.000625), 9);
    expect(record.flags).toEqual(['scope:sweep-cal:undone']);
    expect(runCsv(record)).toContain('sweepCal');
  });

  it('the microphone’s lead not plugged in, or in EXT TRIG: a flat line, nothing to read', async () => {
    for (const finished of [false, { wrongLead: true }] as const) {
      const { game } = await assembled({ finished });
      expect(strike(game, 'fork440')).toBe(true);
      expect(session(game).run?.inputs.micLead).toBe(finished === false ? 0 : -1);
      runUntilDone(game);
      const record = session(game).history.at(-1)!;
      expect(record.results).toMatchObject({ period: 0, divisions: 0, frequency: 0 });
      expect(record.flags.some((f) => f.startsWith('scope:mic-lead:'))).toBe(true);
      game.dispose();
    }
  });

  it('the screw’s offset reaches the run: the envelope reads against the middle line, the period does not', async () => {
    // the screw starts 2 turns up: 2 turns × 1 V = 2 V; the envelope at the end 2·e^(−2/3) + 2.
    const off = await assembled({ centred: false });
    expect(strike(off.game, 'fork440')).toBe(true);
    expect(session(off.game).run?.inputs.traceOffset).toBe(2);
    runUntilDone(off.game);
    const record = session(off.game).history.at(-1)!;
    expect(record.results?.frequency).toBeCloseTo(440, 9);
    expect(record.flags).toEqual(['centre']);
    expect(session(off.game).run?.value('envelope')).toBeCloseTo(2 * Math.exp(-2 / 3) + 2, 9);
    off.game.dispose();
    // one turn down: 1 V left (the screw turns in whole turns, the standard is half a turn)
    const near = await assembled({ centred: false });
    centre(near.game, 1);
    expect(strike(near.game, 'fork440')).toBe(true);
    expect(session(near.game).run?.inputs.traceOffset).toBe(1);
    near.game.dispose();
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled();
      expect(strike(game, 'fork440')).toBe(true);
      runUntilDone(game, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[1]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, f and the time base', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ fork: 'fork320' }, storage);
    expect(act(game, at(PIECES.scope), 'turn-up')).toBe(true);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ frequency: 320, timeBase: 0.001 });
    expect(view(again).runBlock).toBeNull();
  });
});
