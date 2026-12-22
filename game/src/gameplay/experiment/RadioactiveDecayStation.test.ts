import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { decayCounterModel } from '../../simulation/models/decayCounter';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Radioactive decay by hand (Phase N5-C) — a simulation: the Geiger counter's desk, its four dials,
// three buttons, display and monitor are gone; the GM tube is clamped on its slide, the counter and
// its interval timer plugged in, the tongs laid by the holder and with them — never by hand — the
// protactinium generator stood in the holder (data: its step waits for the tongs); the tube slid
// to the mark of R0, the timer turned to Δt; the background counted first on the counter's knob (an
// adjustment: never a gate for RUN, D5); readings need the counter (Q1); RUN is the counter switched
// on, switched off it stops. The 30 s and 150 s sources and the count number are the tablet's
// Simulation tab's (D6). The model, its inputs and its results are those of the desk station.

const H = 1 / 60;
const LAB = 'physics-lab';
const at = (id: string) => `${LAB}/${id}`;
const RIG = at('decay');
/** Before the counter's bench (the O-bench's south side), where its desk stood. */
const AT_BENCH: Vec3 = [19, 0, 4.5];
const PIECES = {
  tube: 'decay-tube',
  counter: 'decay-counter',
  timer: 'decay-timer',
  tongs: 'decay-tongs',
  source: 'decay-source',
} as const;
type PieceName = keyof typeof PIECES;
const BACKGROUND_NOTICE =
  'The BACKGROUND knob is not at 0: the counter took off a wrong background (0.1 counts/s a click off) before the half-life was fitted, so the fitted half-life is off — too short with the knob up, too long with it down. The clicks counted are the tube’s own.';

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
const power = (game: Game) => game.entityStates.get(at(PIECES.counter), 'power');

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

/** Takes a piece from its shelf (H, or A1 for the timer) and carries it to the bench. */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.stock.isStored(id)) {
    takeFromShelf(game, id);
    frames(game, 0.5);
    const z = game.state.player.position[2];
    walk(game, [[21.8, 0, z], [21.8, 0, 5.4], [19, 0, 5.4], AT_BENCH]);
  } else {
    placePlayer(game, AT_BENCH);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/** The pieces fitted in detail (Phase N8d): each is aimed at its socket and turned square first. */
const SOCKET: Partial<Record<PieceName, string>> = {
  tube: 'tube',
  counter: 'counter',
  timer: 'timer',
  source: 'source',
};

/** Takes a piece and fits it, aimed at its socket and turned `quarter` quarter turns from square. */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  placePlayer(game, AT_BENCH);
  frames(game, 0.1);
  const socket = SOCKET[piece];
  if (socket) {
    aimAtMount(game, RIG, socket);
    turnHeldTo(game, RIG, quarter);
    aimAtMount(game, RIG, socket);
  }
  const done = act(game, RIG, 'attach');
  frames(game, 0.1);
  return done;
}

/** The counter's finishing action (the tube's lead in) and the timer's (its lead in): E at each. */
function plug(game: Game, piece: 'counter' | 'timer'): void {
  placePlayer(game, AT_BENCH);
  frames(game, 0.1);
  expect(act(game, at(PIECES[piece]), 'finish'), `the ${piece}'s lead`).toBe(true);
}

const slideTube = (game: Game, rate: number) =>
  game.stations.slideByHand(at(PIECES.tube), 'slide', rate);
/** The counter's BACKGROUND knob turned down to 0 (it starts 3 clicks up). */
const countBackground = (game: Game, times = 3) => {
  for (let i = 0; i < times; i++) expect(act(game, at(PIECES.counter), 'turn-down')).toBe(true);
};
const switchOn = (game: Game) => act(game, at(PIECES.counter), 'switch-on');

async function assembled(
  options: {
    rate?: number;
    background?: boolean;
    unplugged?: readonly ('counter' | 'timer')[];
    quarters?: Partial<Record<PieceName, number>>;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  for (const piece of ['tube', 'counter', 'timer', 'tongs', 'source'] as const) {
    expect(fit(booted.game, piece, options.quarters?.[piece]), piece).toBe(true);
  }
  for (const piece of ['counter', 'timer'] as const) {
    if (!options.unplugged?.includes(piece)) plug(booted.game, piece);
  }
  expect(slideTube(booted.game, options.rate ?? 40)).toBe(true);
  if (options.background !== false) countBackground(booted.game);
  placePlayer(booted.game, AT_BENCH);
  return booted;
}

describe('radioactive decay by hand: assembly', () => {
  it('starts with no desk, the pieces in cabinets H and A, the sources and draws on the tablet', async () => {
    const { game } = await lab();
    for (const gone of [
      'decay-desk',
      'decay-dial-half',
      'decay-dial-draw',
      'decay-dial-count',
      'decay-dial-initial',
      'decay-run',
      'decay-stop',
      'decay-reset',
      'decay-display',
      'decay-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.runBlock).toBe('First clamp the GM tube on its slide.');
    const shelves: Record<PieceName, string> = {
      tube: 'H1',
      counter: 'H1',
      timer: 'A1',
      tongs: 'H2',
      source: 'H2',
    };
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(shelves[name]);
    }
    const simulated = v.definition.parameters.filter((p) => p.simulated).map((p) => p.id);
    expect(simulated).toEqual(['halfLife', 'draw']);
    expect(v.session.parameters.halfLife).toBe(69.54); // protactinium-234m: the real source
  });

  it('the source only with the tongs laid by the holder; the counter after the tube; R0 slid, Δt turned', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'source')).toBe(false);
    expect(blocked.at(-1)).toBe(
      'Lay the tongs by the holder first: a source is handled only with tongs, never by hand.',
    );
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'counter')).toBe(false);
    expect(blocked.at(-1)).toBe('First clamp the GM tube on its slide.');
    game.interaction.drop();
    frames(game, 0.5);
    for (const piece of ['tube', 'counter', 'timer', 'tongs', 'source'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(view(game).runBlock).toBe('Slide the tube to its mark first.');
    expect(switchOn(game)).toBe(false);
    expect(slideTube(game, 55)).toBe(true); // snapped to the nearest mark
    expect(session(game).parameters.initialRate).toBe(60);
    expect(view(game).runBlock).toBeNull();
    expect(power(game)).toBe('off');
    expect(act(game, at(PIECES.timer), 'turn-up')).toBe(true);
    expect(session(game).parameters.countInterval).toBe(20);
    expect(game.stations.simulate(RIG, 'draw', 3)).toBeNull();
    expect(game.stations.simulate(RIG, 'halfLife', 30)).toBeNull();
    expect(game.stations.simulate(RIG, 'initialRate', 10)).toBe(
      'Only what no real lab can set is set as a simulation.',
    );
  });

  it('a reading needs its instrument: the counter reads the counts and the half-life', async () => {
    const { game } = await lab();
    expect(fit(game, 'tube')).toBe(true);
    expect([...view(game).offered!.results]).toEqual([]);
    expect(fit(game, 'counter')).toBe(true);
    expect([...view(game).offered!.results]).toEqual(['halfLifeSeen', 'totalCounts', 'firstRate']);
    expect([...view(game).offered!.graphs]).toEqual([]); // t needs the timer too
    expect(fit(game, 'timer')).toBe(true);
    expect([...view(game).offered!.graphs]).toEqual(['rate-time']);
  });
});

describe('radioactive decay by hand: the run', () => {
  it('RUN is the counter switched on; the counts are the model’s at the settings', async () => {
    const { game } = await assembled({ rate: 60 });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(power(game)).toBe('on');
    const run = session(game).run!;
    const inputs = { ...run.inputs };
    expect(inputs).toMatchObject({ halfLife: 69.54, initialRate: 60, countInterval: 10, draw: 1 });
    expect(run.flags).toEqual([]);
    runUntilDone(game);
    expect(session(game).state).toBe('completed');
    expect(power(game)).toBe('off');
    // The same counts as the model run on its own from those inputs (its seeded draw).
    const state = new Float64Array(decayCounterModel.variables.length);
    decayCounterModel.init(inputs, state);
    for (let i = 0; i < 1_000_000 && !decayCounterModel.isComplete!(state, inputs); i++) {
      decayCounterModel.step(state, 0.02, inputs);
    }
    const total = state[decayCounterModel.variables.indexOf('totalCounts')];
    const r = completed[0]!.results;
    expect(r.totalCounts).toBe(total);
    expect(Math.abs(r.halfLifeSeen! - 69.54) / 69.54).toBeLessThan(0.2);
    expect(game.state.progression.completedExperiments).toEqual(['radioactive-decay']);
  });

  it('switched off while it counts, the run stops (STOP)', async () => {
    const { game } = await assembled();
    expect(switchOn(game)).toBe(true);
    frames(game, 1);
    expect(act(game, at(PIECES.counter), 'switch-off')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(session(game).history.at(-1)?.status).toBe('stopped');
  });

  it('no background count: the run goes, says so and is flagged (D5); measured values unchanged', async () => {
    const off = await assembled({ background: false });
    expect(view(off.game).notices).toEqual([BACKGROUND_NOTICE]);
    expect(switchOn(off.game)).toBe(true);
    expect(off.notices).toEqual([BACKGROUND_NOTICE]);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['background']);
    expect(runCsv(flagged)).toContain('# Flags: background (adjustments off when it ran;');
    off.game.dispose();
    const on = await assembled();
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "count the background first"
    expect(switchOn(on.game)).toBe(true);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    // The knob 3 clicks up took off 0.4 + 0.3 = 0.7 counts/s: the tube's own counts (the same draw)
    // are unchanged, the fitted half-life is shorter (Phase N8d: it ran as the counter stood).
    expect(flagged.inputs.backgroundError).toBeCloseTo(0.3, 9);
    expect(clean.inputs.backgroundError).toBe(0);
    expect(flagged.results!.totalCounts).toEqual(clean.results!.totalCounts);
    expect(flagged.results!.halfLifeSeen).toBeLessThan(clean.results!.halfLifeSeen!);
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled();
      expect(switchOn(game)).toBe(true);
      runUntilDone(game, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[1]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, R0 and Δt with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ rate: 10 }, storage);
    expect(act(game, at(PIECES.timer), 'turn-down')).toBe(true); // 5 s
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ initialRate: 10, countInterval: 5 });
    expect(view(again).runBlock).toBeNull();
    expect(power(again)).toBe('off');
  });
});

// Phase N8d: wrong setups run wrong, never as a label only.
describe('radioactive decay by hand: wrong setups', () => {
  /** A run to its end, its record, and what the model alone gives from the run's own inputs. */
  async function counted(options: Parameters<typeof assembled>[0] = {}) {
    const { game } = await assembled(options);
    expect(switchOn(game)).toBe(true);
    const inputs = { ...session(game).run!.inputs };
    runUntilDone(game);
    return { game, record: session(game).history.at(-1)!, inputs };
  }

  it('the tube turned half a round sees a tenth of the source: the run says so, flagged', async () => {
    const right = await counted();
    const wrong = await counted({ quarters: { tube: 2 } });
    expect(wrong.game.stations.fitState(at(PIECES.tube))).toMatchObject({ mistake: 'turned' });
    expect(wrong.inputs.tubeFacing).toBe(0);
    expect(right.inputs.tubeFacing).toBe(1);
    // Source 0.1 × (R0/λ·(1 − e^(−λ·300))) + B·300, by hand for T½ 69.54 s, R0 40/s:
    // λ = 0.0099674/s; 40/λ = 4013.1; 1 − e^(−2.9902) = 0.94967; ×0.1 → 381.1; + 120 = 501.1.
    const mean = (0.1 * 40 * (1 - Math.exp(-(Math.LN2 / 69.54) * 300))) / (Math.LN2 / 69.54) + 120;
    expect(mean).toBeCloseTo(501.1, 0);
    expect(Math.abs(wrong.record.results!.totalCounts! - mean)).toBeLessThan(5 * Math.sqrt(mean));
    expect(right.record.results!.totalCounts!).toBeGreaterThan(3000);
    expect(wrong.record.flags).toContain('tube:turned');
    // the theory is the setup's own: what the tube turned round really sees
    expect(wrong.record.theory()?.firstCount).toBeLessThan(right.record.theory()!.firstCount! / 5);
    wrong.game.dispose();
    right.game.dispose();
  });

  it('the source turned from the tube leaves the background and a 2 % leak', async () => {
    const { game, record, inputs } = await counted({ quarters: { source: 2 } });
    expect(game.stations.fitState(at(PIECES.source))).toMatchObject({ mistake: 'turned' });
    expect(inputs.sourceFacing).toBe(0);
    // 0.02 × 3812 + 120 = 196 counts expected over the 5 minutes (3812: see above).
    const lambda = Math.LN2 / 69.54;
    const mean = (0.02 * 40 * (1 - Math.exp(-lambda * 300))) / lambda + 120;
    expect(Math.abs(record.results!.totalCounts! - mean)).toBeLessThan(5 * Math.sqrt(mean));
    expect(record.flags).toContain('source:turned');
    game.dispose();
  });

  it('the tube or the timer not plugged into the counter: nothing is counted', async () => {
    for (const [piece, input] of [
      ['counter', 'tubeLead'],
      ['timer', 'timerLead'],
    ] as const) {
      const { game } = await assembled({ unplugged: [piece] });
      expect((view(game).notices ?? []).join(' ')).toContain('Still to do on the');
      expect(switchOn(game)).toBe(true);
      const run = session(game).run!;
      expect(run.inputs[input]).toBe(0);
      runUntilDone(game);
      const record = session(game).history.at(-1)!;
      expect(record.results).toMatchObject({ totalCounts: 0, halfLifeSeen: 0 });
      // the theory is still the right counter's: the failure is in the counting
      expect(record.theory()?.firstCount).toBeGreaterThan(100);
      game.dispose();
    }
  });

  it('the tube never goes in across (a quarter off); the counter goes on either way round', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'tube', 1)).toBe(false);
    expect(blocked.at(-1)).toBe(
      'Turned across, the Geiger–Müller tube does not go in: turn it a quarter turn (mouse wheel).',
    );
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'tube', 0)).toBe(true);
    expect(game.stations.fitState(at(PIECES.tube))).toMatchObject({ mistake: null });
    expect(fit(game, 'counter', 2)).toBe(true);
    expect(game.stations.fitState(at(PIECES.counter))).toMatchObject({ mistake: null });
  });
});
