import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { BUILT_IN_MODELS } from '../../simulation/models';
import type { SimulationModel } from '../../simulation/SimulationModel';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The Atwood machine by hand (Phase N3): its pieces taken from the hall's cabinets (their stock)
// and carried into the tall-rig corner, fitted where their steps put them — the pulley on the
// stand's arm, the string over it, a matched pair of masses (M, chosen by the pair hung), a rider
// on the right-hand mass (Δm, chosen by the rider), the landing pad slid down the pole to the fall
// h with its light gate, and the timer on the base; the machine balanced with the masses'
// trim screw (an adjustment: never a gate for RUN, D5); RUN by letting go of the masses held at
// their start. The model, its inputs and its results are those of the desk station it replaces.

const H = 1 / 60;
const BAY = 'pendulum-bay';
const at = (id: string) => `${BAY}/${id}`;
const ATWOOD = at('atwood');
const G = 9.81;
/** Before the stand, where its desk stood (the desk is gone). */
const AT_STAND: Vec3 = [25, 0, 1];
/**
 * The way from before a north wall's cabinet into the corner: straight out, clear of the open
 * doors of the cabinets beside it, then east, clear of the hall's stations.
 */
const fromCabinets = (game: Game): Vec3[] => [
  [game.state.player.position[0], 0, -8.8],
  [21.6, 0, -8.8],
  [21.6, 0, -4],
  AT_STAND,
];
const PIECES = {
  pulley: 'atwood-pulley',
  string: 'atwood-string',
  pad: 'atwood-pad',
  masses100: 'atwood-masses-100',
  masses150: 'atwood-masses-150',
  masses200: 'atwood-masses-200',
  rider5: 'atwood-rider-5',
  rider10: 'atwood-rider-10',
  rider20: 'atwood-rider-20',
  rider40: 'atwood-rider-40',
  timer: 'atwood-timer',
  sensor: 'atwood-rotary-sensor',
} as const;
type PieceName = keyof typeof PIECES;
const SHELVES: Record<PieceName, string> = {
  pulley: 'B3',
  string: 'B3',
  pad: 'B3',
  masses100: 'B3',
  masses150: 'B3',
  masses200: 'B3',
  rider5: 'B3',
  rider10: 'B3',
  rider20: 'B3',
  rider40: 'B3',
  timer: 'A1',
  sensor: 'A3',
};
const TIMED = [
  'fallTime',
  'measuredAcceleration',
  'gravityEstimate',
  'blocked',
  'gateSpeed',
  'tensionLeft',
  'acceleration',
];
const BALANCE_NOTICE =
  "The machine was not balanced first: the trim screw leaves the pulley's friction not made up (or made up too much), so the pair ran with a = (Δm + trim)·g/(2M + Δm), not Δm·g/(2M + Δm), and the g worked out is off.";

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(ATWOOD);
  if (station?.kind !== 'bench') throw new Error(`${ATWOOD} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};
const id = (piece: PieceName) => at(PIECES[piece]);

/** New game, then the developer jump to the Physics Lab (setup only: entry paths are tested elsewhere). */
async function lab(storage = new MemorySaveStorage(), models?: readonly SimulationModel[]) {
  const booted = await bootTestGame({
    content: oldPhysicsHall(),
    storage,
    ...(models ? { models } : {}),
  });
  await booted.game.newGame('researcher-male');
  await booted.game.scenes.load('physics-lab');
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/**
 * Takes a piece into the hands: from its cabinet's shelf (the cabinet opened first) and carried
 * into the corner, or, out of the stock already, off the floor where it was put down.
 */
function take(game: Game, piece: PieceName): void {
  if (game.interaction.heldId === id(piece)) return; // still in hand (a fit refused)
  if (game.stock.isStored(id(piece))) {
    takeFromShelf(game, id(piece));
    walk(game, fromCabinets(game));
  } else {
    placePlayer(game, AT_STAND);
    frames(game, 0.1);
    expect(act(game, id(piece), 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id(piece));
  frames(game, 0.1);
}

/** The pieces fitted in detail (Phase N8d): the socket each is aimed at and squared to. */
const DETAILED: Partial<Record<PieceName, { holder: PieceName | 'stand'; mount: string }>> = {
  masses100: { holder: 'string', mount: 'masses' },
  masses150: { holder: 'string', mount: 'masses' },
  masses200: { holder: 'string', mount: 'masses' },
  timer: { holder: 'stand', mount: 'timer' },
};
const holderId = (holder: PieceName | 'stand') => (holder === 'stand' ? ATWOOD : id(holder));

/**
 * Takes a piece and fits it, aimed at the stand (its step decides where it goes): true if done. A
 * piece fitted in detail is aimed at its socket and turned `quarter` quarter turns from square (0:
 * the right way round) first.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  const socket = DETAILED[piece];
  // (A holder still in its cabinet has no socket to aim at: the fit is then refused by order.)
  if (socket && game.world.entity(holderId(socket.holder))) {
    const holder = holderId(socket.holder);
    aimAtMount(game, holder, socket.mount);
    turnHeldTo(game, holder, quarter);
    aimAtMount(game, holder, socket.mount);
  }
  const done = act(game, ATWOOD, 'attach');
  frames(game, 0.1);
  return done;
}

/**
 * The pad's two leads plugged into the timer (its finishing actions, E at it in order): the
 * contact lead, then the gate's, each into its own socket, or (`wrong`) the other's (G).
 */
function plugLeads(game: Game, wrong: { stop?: boolean; gate?: boolean } = {}): void {
  placePlayer(game, AT_STAND);
  frames(game, 0.1);
  const timer = id('timer');
  expect(act(game, timer, wrong.stop ? 'finish-wrong' : 'finish'), 'contact lead').toBe(true);
  expect(act(game, timer, wrong.gate ? 'finish-wrong' : 'finish'), 'gate lead').toBe(true);
}

/** Puts down what the hands hold, before the stand. */
function putDown(game: Game): void {
  game.interaction.drop();
  frames(game, 0.5);
}

const slidePad = (game: Game, h: number) => game.stations.slideByHand(id('pad'), 'slide', h);
/** The masses, whichever pair is hung. */
const hung = (game: Game) =>
  (['masses100', 'masses150', 'masses200'] as const).find(
    (m) =>
      game.entityStates.get(id(m), 'mount') !== undefined &&
      game.entityStates.get(id(m), 'mount') !== '',
  )!;
/** Let go of the masses held at their start: RUN (or its reason). */
const letGo = (game: Game) => act(game, id(hung(game)), 'release');

/** The trim screw turned up to the balance (it starts 3 turns under, 1 a turn). */
function balance(game: Game): void {
  for (let i = 0; i < 3; i++) expect(act(game, id(hung(game)), 'turn-up')).toBe(true);
}

/** Every gating piece fitted (with the pair and the rider asked), h slid, balanced unless asked not. */
async function assembled(
  options: {
    masses?: 'masses100' | 'masses150' | 'masses200';
    rider?: 'rider5' | 'rider10' | 'rider20' | 'rider40';
    h?: number;
    balanced?: boolean;
    extra?: readonly PieceName[];
    /** The pad's leads left out of the timer. */
    unplugged?: boolean;
    /** The pair hung turned this many quarter turns from square (2: half round). */
    pairQuarter?: number;
    /** Optional model overrides (for testing refusal fallbacks). */
    models?: readonly SimulationModel[];
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage, options.models);
  const order: PieceName[] = [
    'pulley',
    'string',
    options.masses ?? 'masses200',
    options.rider ?? 'rider20',
    'pad',
    'timer',
    ...(options.extra ?? []),
  ];
  for (const piece of order) {
    const quarter = piece.startsWith('masses') ? (options.pairQuarter ?? 0) : 0;
    expect(fit(booted.game, piece, quarter), piece).toBe(true);
  }
  if (options.unplugged !== true) plugLeads(booted.game);
  expect(slidePad(booted.game, options.h ?? 0.6)).toBe(true);
  if (options.balanced !== false) balance(booted.game);
  placePlayer(booted.game, AT_STAND);
  return booted;
}

/** The ideal Atwood machine written out independently: x = ½·a·t², a = Δm·g/(2M + Δm). */
function closedForm(M: number, dm: number, h: number, L = 0.02, gateAbovePad = 0.05) {
  const a = (dm * G) / (2 * M + dm);
  const t = (x: number) => Math.sqrt((2 * x) / a);
  const fallTime = t(h);
  const gate = h - gateAbovePad;
  const blocked = t(gate + L / 2) - t(gate - L / 2);
  return {
    acceleration: a,
    fallTime,
    measuredAcceleration: (2 * h) / fallTime ** 2,
    gravityEstimate: (((2 * h) / fallTime ** 2) * (2 * M + dm)) / dm,
    blocked,
    gateSpeed: L / blocked,
    tensionLeft: M * (G + a),
    massRatio: dm / (2 * M + dm),
  };
}

describe('Atwood machine by hand: assembly', () => {
  it('starts unassembled in the corner: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'atwood-desk',
      'atwood-dial-mass',
      'atwood-dial-extra',
      'atwood-dial-height',
      'atwood-dial-timer',
      'atwood-run',
      'atwood-stop',
      'atwood-reset',
      'atwood-display',
      'atwood-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe("First fit the pulley on the stand's top arm.");
    expect(v.assembled).toEqual(['stand']);
    // Nothing read without its instrument: only what the settings themselves give.
    expect([...(v.offered?.results ?? [])]).toEqual(['massRatio']);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    expect(v.session.parameters).toEqual({
      mass: 0.2,
      extraMass: 0.02,
      dropHeight: 0.6,
      timerResolution: 0.001,
    });
    // Each piece on its shelf (B3, B4, A3, A4), in stock: no entity yet.
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(SHELVES[name]);
    }
    for (const piece of ['pulley', 'string', 'masses', 'rider', 'pad', 'timer']) {
      expect(v.pose.piece?.(piece).fitted, piece).toBe(false);
    }
  });

  it('fits each piece where its step puts it; out of order it is refused with the reason', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'masses150')).toBe(false);
    expect(blocked.at(-1)).toBe("First fit the pulley on the stand's top arm.");
    expect(game.interaction.heldId).toBe(id('masses150')); // still in the hand
    putDown(game);
    for (const piece of ['pulley', 'string', 'masses150', 'rider10', 'pad', 'timer'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    plugLeads(game);
    expect(view(game).assembled).toEqual([
      'stand',
      'pulley',
      'string',
      'masses',
      'rider',
      'pad',
      'timer',
    ]);
    // h is set by hand, on the pole's scale: RUN waits for it.
    expect(view(game).runBlock).toBe("Set h first: slide the landing pad along the pole's scale.");
    expect(slidePad(game, 0.6)).toBe(true);
    expect(view(game).runBlock).toBeNull();
    // Drawn by the stand: the masses hang on the string.
    expect(game.entityStates.get(id('masses150'), 'drawn')).toBe(true);
    expect(game.entityStates.get(id('masses150'), 'mount')).toBe(`${id('string')}/masses`);
    expect(view(game).pose.piece?.('masses').fitted).toBe(true);
    // Taken off: refused while something is fitted on it; its step is to do again.
    expect(act(game, id('masses150'), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Rider, 10 g off it first.');
    expect(act(game, id('pulley'), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Atwood string off it first.');
    expect(act(game, id('rider10'), 'detach')).toBe(true);
    frames(game, 0.1);
    expect(game.interaction.heldId).toBe(id('rider10'));
    expect(game.entityStates.get(ATWOOD, 'setup.rider')).toBe(false);
    expect(view(game).runBlock).toBe('Hang the masses on the string first.');
  });

  it('the pair hung is M, the rider on the right is Δm: only the model’s settings, one rider at a time', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['pulley', 'string'] as const) expect(fit(game, piece)).toBe(true);
    const p = () => session(game).parameters;
    expect(fit(game, 'masses100')).toBe(true);
    expect(p().mass).toBe(0.1);
    expect(game.entityStates.get(ATWOOD, 'param.mass')).toBe(0.1);
    expect(fit(game, 'rider40')).toBe(true);
    expect(p().extraMass).toBe(0.04);
    // A second rider: its peg is taken.
    expect(fit(game, 'rider5')).toBe(false);
    expect(blocked.at(-1)).toBe('Something is already fitted there.');
    expect(p().extraMass).toBe(0.04);
    putDown(game);
    // Changed by hand: the 40 g off, the 5 g on.
    expect(act(game, id('rider40'), 'detach')).toBe(true);
    putDown(game);
    expect(fit(game, 'rider5')).toBe(true);
    expect(p().extraMass).toBe(0.005);
    // Another pair: the rider off first, then the pair.
    expect(act(game, id('rider5'), 'detach')).toBe(true);
    putDown(game);
    expect(act(game, id('masses100'), 'detach')).toBe(true);
    putDown(game);
    expect(fit(game, 'masses200')).toBe(true);
    expect(p().mass).toBe(0.2);
    // Neither the masses' trim screw nor the rider is a setting: masses are only hung. The rider
    // taken off took its Δm with it (N3-C's rule: the model keeps no choice that is no longer on
    // the apparatus): back to its default until a rider is hung, and RUN waits for one.
    expect(p()).toMatchObject({ mass: 0.2, extraMass: 0.02 });
    expect(view(game).runBlock).not.toBeNull();
  });

  it("slides the landing pad down the pole to h, snapped to the model's presets; refused while it runs", async () => {
    const { game } = await assembled();
    expect(slidePad(game, 0.43)).toBe(true);
    expect(session(game).parameters.dropHeight).toBe(0.4);
    expect(game.entityStates.get(ATWOOD, 'param.dropHeight')).toBe(0.4);
    expect(view(game).pose.parameters.dropHeight).toBe(0.4);
    expect(slidePad(game, 2)).toBe(true); // past the scale: its end
    expect(session(game).parameters.dropHeight).toBe(0.8);
    // The pad stands where the scale says: h below its place at the start.
    const pad = game.world.entity(id('pad'))!.pose.position;
    const stand = game.world.entity(ATWOOD)!.pose.position;
    expect(pad[1]).toBeCloseTo(stand[1] - 0.135 - 0.8, 6);
    expect(letGo(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(slidePad(game, 0.6)).toBe(false);
    expect(session(game).parameters.dropHeight).toBe(0.8);
  });

  it("turns the timer's range switch through d's presets, round past the last", async () => {
    const { game } = await assembled();
    expect(act(game, id('timer'), 'turn-up')).toBe(true);
    expect(session(game).parameters.timerResolution).toBe(0.01);
    expect(act(game, id('timer'), 'turn-up')).toBe(true);
    expect(session(game).parameters.timerResolution).toBe(0.0001);
  });

  it('a reading needs its instruments: the timer with the pad’s gate; the rotary sensor for the graphs', async () => {
    const { game } = await assembled();
    let offered = view(game).offered!;
    expect([...offered.results].sort()).toEqual([...TIMED, 'massRatio'].sort());
    expect([...offered.graphs]).toEqual([]);
    expect(fit(game, 'sensor')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.graphs]).toEqual(['fall-time', 'speed-time']);
    // The pad (its gate) taken off: the timer stays on the base but reads nothing without it.
    expect(act(game, id('pad'), 'detach')).toBe(true);
    expect(view(game).assembled).not.toContain('timer');
    expect([...view(game).offered!.results]).toEqual(['massRatio']);
    expect(view(game).runBlock).toBe('Clamp the landing pad on the pole first.');
  });
});

describe('Atwood machine by hand: the run', () => {
  it('RUN is letting go of the masses: the results are the closed form, exactly as the model', async () => {
    const { game } = await assembled({ masses: 'masses150', rider: 'rider10', h: 0.8 });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(view(game).runBlock).toBeNull();
    expect(session(game).parameters).toMatchObject({
      mass: 0.15,
      extraMass: 0.01,
      dropHeight: 0.8,
    });
    expect(letGo(game)).toBe(true);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({ mass: 0.15, extraMass: 0.01, dropHeight: 0.8 });
    expect(run.flags).toEqual([]);
    // No second release while it runs: the masses are caught or let run.
    expect(letGo(game)).toBe(false);
    runUntilDone(game);
    expect(session(game).state).toBe('completed');
    expect(completed).toHaveLength(1);
    const { results } = completed[0]!;
    const want = closedForm(0.15, 0.01, 0.8);
    for (const [key, value] of Object.entries(want)) {
      expect(results[key], key).toBeCloseTo(value, 6);
    }
    expect(results.gravityEstimate).toBeCloseTo(G, 6); // the ideal machine gives g back
    const theory = run.theory()!;
    for (const r of view(game).definition.results) {
      if (r.theory) expect(results[r.id], r.id).toBeCloseTo(theory[r.theory] ?? NaN, 6);
    }
    expect(game.state.progression.completedExperiments).toContain('atwood-machine');
    expect(act(game, id('timer'), 'view-results')).toBe(true);
  });

  it('no RUN button; refused with the reason until it is assembled; catching stops it, steadying resets it', async () => {
    const { game, blocked } = await lab();
    game.events.publish('ExperimentCommand', { stationId: ATWOOD, command: 'run' });
    expect(blocked.at(-1)).toBe('This run starts when you let go of the Masses.');
    for (const piece of ['pulley', 'string', 'masses200'] as const)
      expect(fit(game, piece)).toBe(true);
    expect(letGo(game)).toBe(false);
    expect(blocked.at(-1)).toBe('Hang the masses on the string first.'); // the rider's step
    expect(session(game).state).not.toBe('running');
    for (const piece of ['rider20', 'pad', 'timer'] as const) expect(fit(game, piece)).toBe(true);
    plugLeads(game);
    expect(slidePad(game, 0.6)).toBe(true);
    expect(letGo(game)).toBe(true);
    frames(game, 0.3);
    expect(act(game, id('masses200'), 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(session(game).run?.results).toBeNull(); // the data so far is kept, no results
    expect(letGo(game)).toBe(false); // steadied first
    expect(act(game, id('masses200'), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(session(game).run).toBeNull();
    expect(letGo(game)).toBe(true);
    runUntilDone(game);
    expect(session(game).history).toHaveLength(2);
  });

  it('adjustments never stop RUN: unbalanced, the run goes, is noticed, flagged in its record and CSV', async () => {
    const { game, notices } = await assembled({ balanced: false });
    expect(view(game).runBlock).toBeNull();
    expect(view(game).notices).toEqual([BALANCE_NOTICE]);
    expect(letGo(game)).toBe(true);
    expect(notices).toEqual([BALANCE_NOTICE]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['balance']);
    const csv = runCsv(off);
    expect(csv).toContain('# Flags: balance (adjustments off when it ran;');
    expect(csv).toContain('# Flag balance: The machine was not balanced first');
    act(game, id('masses200'), 'steady');
    balance(game);
    expect(view(game).notices).toEqual([]);
    expect(
      view(game).checklist.find((s) => s.instruction.startsWith('Aim at the trim'))?.done,
    ).toBe(true);
    expect(letGo(game)).toBe(true);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    expect(runCsv(on)).toContain('# Flags: none');
    // The screw 3 turns under (0.3 g a turn, −0.9 g) ran as it stood: the drive 0.0191 kg, not
    // 0.02 kg, so a = 0.0191 · 9.81 / 0.42 and the g worked out is 9.81 · 0.955; balanced, exact.
    expect(off.results?.acceleration).toBeCloseTo((0.0191 * G) / 0.42, 9);
    expect(off.results?.gravityEstimate).toBeCloseTo(G * 0.955, 9);
    expect(on.results?.acceleration).toBeCloseTo((0.02 * G) / 0.42, 9);
    expect(on.results?.gravityEstimate).toBeCloseTo(G, 9);
    expect(notices).toHaveLength(1);
  });

  it('runs the same at any frame rate: samples, results, end state', async () => {
    const runs = [];
    for (const dt of [1 / 300, 1 / 60, 1 / 10]) {
      const { game } = await assembled({ masses: 'masses100', rider: 'rider40', h: 0.4 });
      expect(letGo(game)).toBe(true);
      const run = session(game).run!;
      runUntilDone(game, dt);
      const count = run.sampleCount;
      runs.push({
        results: run.results,
        samples: [run.sampleTimes, ...run.sampleValues].map((s) =>
          Array.from(s.subarray(0, count)),
        ),
      });
      game.dispose();
    }
    const [reference] = runs;
    for (const r of runs) expect(r).toEqual(reference);
    expect(reference?.results?.acceleration).toBeCloseTo((0.04 * G) / 0.24, 12);
  });

  it('Continue: the assembly, the pair, the rider and h come back as they were, runs do not', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled(
      { masses: 'masses150', rider: 'rider5', h: 0.4, extra: ['sensor'] },
      storage,
    );
    expect(letGo(game)).toBe(true);
    frames(game, 0.5);
    placePlayer(game, AT_STAND);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    expect(again.systems.statuses().filter((s) => s.status === 'failed')).toEqual([]);
    const s = session(again);
    expect(s.parameters).toEqual({
      mass: 0.15,
      extraMass: 0.005,
      dropHeight: 0.4,
      timerResolution: 0.001,
    });
    expect(s.state).toBe('configured');
    expect(s.run).toBeNull();
    expect(view(again).assembled).toEqual([
      'stand',
      'pulley',
      'string',
      'masses',
      'rider',
      'pad',
      'timer',
      'rotary-sensor',
    ]);
    expect(view(again).notices).toEqual([]); // the trim screw was saved with its pair
    expect(again.interaction.perform(id('masses150'), 'release')).toBe(true);
    expect(session(again).state).toBe('running');
  });
});

// Phase N8d: wrong setups run physically wrong. M = 0.2 kg, Δm = 0.02 kg, h = 0.6 m, so by hand
// a = 0.02 · 9.81 / 0.42 = 0.467 142 857 m/s²; t(x) = √(2x/a); the gate's card from 0.54 to 0.56 m.
describe('Atwood machine by hand: wrong setups (Phase N8d)', () => {
  const a = (0.02 * G) / 0.42;
  const t = (x: number) => Math.sqrt((2 * x) / a);
  const lastResults = (game: Game) => {
    runUntilDone(game);
    return session(game).history.at(-1)!.results!;
  };

  it('the pair hung half a turn round puts the rider on the left: the run is refused with the reason', async () => {
    const { game, blocked, logs } = await assembled({ pairQuarter: 2 });
    const modelReason =
      'Atwood layout: the rider is on the left mass, which falls away from the pad and its gate';
    const expected = `The apparatus as it is set up cannot run: ${modelReason}`;
    expect(game.stations.fitState(id('masses200'))?.mistake).toBe('turned');
    expect(view(game).pose.piece?.('masses').quarter).toBe(2);
    expect((view(game).notices ?? []).join(' ')).toContain('wrong way round');
    expect(view(game).runBlock).toBe(expected);
    expect(logs.filter((l) => l.message.includes('rider is on the left mass'))).toEqual([]);
    expect(letGo(game)).toBe(false);
    expect(session(game).state).not.toBe('running');
    expect(blocked.at(-1)).toBe(expected);
    expect(logs.filter((l) => l.message.includes('rider is on the left mass'))).toEqual([
      {
        level: 'warn',
        channel: 'Stations',
        message: `${ATWOOD}: Model "dynamics.atwood" refuses: ${modelReason}`,
      },
    ]);
    game.setLanguage('vi');
    expect(view(game).runBlock).toBe(`Thiết bị lắp chưa đúng: ${modelReason}`);
  });

  it('a setup refusal with no specific model reason falls back to the generic setup text', async () => {
    const silentModels = BUILT_IN_MODELS.map((m) =>
      m.id === 'dynamics.atwood'
        ? {
            ...m,
            predict(inputs: Readonly<Record<string, number>>) {
              if ((inputs.riderSide ?? 1) === -1) throw new Error('');
              return m.predict!(inputs);
            },
          }
        : m,
    );
    const { game, blocked } = await assembled({ pairQuarter: 2, models: silentModels });
    const fallback =
      'The apparatus as it is set up cannot run: a piece is fitted wrong or off its mark (see the notices).';
    expect(view(game).runBlock).toBe(fallback);
    expect(letGo(game)).toBe(false);
    expect(session(game).state).not.toBe('running');
    expect(blocked.at(-1)).toBe(fallback);
  });

  it('the pair turned across does not go on the string; square, it goes', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['pulley', 'string'] as const) expect(fit(game, piece)).toBe(true);
    expect(fit(game, 'masses200', 1)).toBe(false);
    expect(blocked.at(-1)).toMatch(/does not go in/);
    expect(fit(game, 'masses200', 0)).toBe(true);
    expect(game.stations.fitState(id('masses200'))?.mistake).toBeNull();
  });

  it('the pad’s leads each into its own socket: the right fall time and the gate’s Δt', async () => {
    const { game } = await assembled({ unplugged: true });
    plugLeads(game);
    expect(game.stations.fitState(id('timer'))).toMatchObject({ left: 0, wrong: [] });
    expect(letGo(game)).toBe(true);
    const r = lastResults(game);
    expect(r.fallTime).toBeCloseTo(t(0.6), 9);
    expect(r.blocked).toBeCloseTo(t(0.56) - t(0.54), 9);
  });

  it('the leads left out: the timer never stops and the gate reads nothing; the run is flagged', async () => {
    const { game } = await assembled({ unplugged: true });
    placePlayer(game, AT_STAND);
    expect(letGo(game)).toBe(true);
    const r = lastResults(game);
    expect(r.fallTime).toBe(0);
    expect(r.measuredAcceleration).toBe(0);
    expect(r.gravityEstimate).toBe(0);
    expect(r.blocked).toBe(0);
    expect(r.acceleration).toBeCloseTo(a, 9); // the machine itself ran right
    expect(
      session(game)
        .history.at(-1)!
        .flags.some((f) => f.includes('undone')),
    ).toBe(true);
  });

  it('only the contact lead plugged: the fall time is right, the gate reads nothing', async () => {
    const { game } = await assembled({ unplugged: true });
    placePlayer(game, AT_STAND);
    frames(game, 0.1);
    expect(act(game, id('timer'), 'finish')).toBe(true); // the contact lead, socket A
    expect(letGo(game)).toBe(true);
    const r = lastResults(game);
    expect(r.fallTime).toBeCloseTo(t(0.6), 9);
    expect(r.blocked).toBe(0);
    expect(r.gateSpeed).toBe(0);
  });

  it('both leads crossed: the timer stops as the card cuts the beam, so a and g come out high', async () => {
    const { game } = await assembled({ unplugged: true });
    plugLeads(game, { stop: true, gate: true });
    expect(game.stations.fitState(id('timer'))?.wrong).toHaveLength(2);
    expect(letGo(game)).toBe(true);
    const r = lastResults(game);
    // By hand: t_stop = t(0.54) = √(1.08/a); a from it = 2·0.6/t_stop² = a·10/9; g = 9.81·10/9.
    expect(r.fallTime).toBeCloseTo(Math.sqrt(1.08 / a), 9);
    expect(r.measuredAcceleration).toBeCloseTo((a * 10) / 9, 9);
    expect(r.gravityEstimate).toBeCloseTo((G * 10) / 9, 9);
    expect(r.blocked).toBe(0); // the gate's socket sees the pad's contact, which never opens
    expect(r.acceleration).toBeCloseTo(a, 9); // the machine ran right; the timer was wrong
  });

  it('the trim screw turned too far runs the pair fast: the drive 0.0209 kg, g reads high', async () => {
    const { game } = await assembled();
    expect(act(game, id('masses200'), 'turn-up')).toBe(true); // 3 turns up balanced; a 4th: +0.3 g
    expect(letGo(game)).toBe(true);
    const r = lastResults(game);
    // Within the screw's range the 4th turn is beyond half a turn: flagged, and a = 0.0203 · 9.81 / 0.42.
    expect(r.acceleration).toBeCloseTo((0.0203 * G) / 0.42, 9);
    expect(r.gravityEstimate).toBeCloseTo((G * 0.0203) / 0.02, 9);
    expect(session(game).history.at(-1)!.flags).toContain('balance');
  });
});
