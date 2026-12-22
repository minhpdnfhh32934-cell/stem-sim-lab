import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { BEFORE_STATION_SHELF, takeFromShelf, walk } from '../../game/stockTesting';
import { movedWithStation } from '../../persistence/phaseN11';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { actToEnd, bootTestGame, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { analysisRows, fitLine } from '../../simulation/analysis';
import { runCsv } from '../../simulation/csv';
import { edgeNodes, minusPost, nodeAt, plusPost } from '../circuit/board';
import { BOARD_TARGET } from '../circuit/CircuitSystem';
import type { BenchView } from './StationSystem';

// Ohm's law by hand (Phase N2): its pieces taken from the hall's cabinets (their stock: the meters
// in cabinet A, the rest in D) and carried to the bench, the baseboard from the bench itself (too
// deep for a shelf); fitted on the work position (the baseboard, the DC supply, the leads); the
// meters zeroed with their screws (adjustments: never a gate for RUN, D5); the parts plugged into the baseboard and joined by
// leads with the circuit system's own wiring; the voltage set by the supply's knob, R1 and R2 by
// the resistors chosen, the configuration by the links; RUN by closing the switch K. The theory is
// written out here from Ohm's and Kirchhoff's laws, not taken from the model; the model, its
// inputs and its results are those of the desk station it replaces.

const H = 1 / 60;
/** Phase N11: Ohm's law's bench in Electricity, its parts on shelf OL at the bench's end. */
const ROOM = 'phys-electricity';
/** A point of the old hall's Ohm's law bench where it is now (moved and turned with the bench). */
const wing = (p: Vec3): Vec3 => movedWithStation('circuit', p);
const at = (id: string) => `${ROOM}/${id}`;
const STATION = at('circuit');
const BOARD = at('ohm-baseboard');
const FACE = `${BOARD}${BOARD_TARGET}`;
/** The baseboard fitted on the work position: its centre (the mat at 5, 0.9, 3.6; turned 0). */
const BOARD_AT: Vec3 = wing([5.1, 0.925, 3.6]);
const BOARD_TOP = 0.015;
/** Where the desk stood, south of the bench, facing the work position. */
const AT_TABLE: Vec3 = wing([5.1, 0, 5.05]);
/** The ways from the cabinets to the bench, clear of the hall's stations: A, on the north wall,
 * down the hall's west side; D, on the south wall, across the projectile lane. */
const FROM_SHELF: readonly Vec3[] = [AT_TABLE];
/** From before cabinet H (the baseboard's H2, Phase N7a), along the south wall's way. */

/** Where the meters are put down to be zeroed: the floor before the bench, side by side. */
const PUT_DOWN = {
  ammeter: wing([4.6, 0.3, 5.75]),
  voltmeter: wing([5.6, 0.3, 5.75]),
} as const;
const PIECES = {
  board: 'ohm-baseboard',
  supply: 'ohm-supply',
  leads: 'ohm-leads',
  ammeter: 'ohm-ammeter',
  voltmeter: 'ohm-voltmeter',
  switch: 'ohm-switch',
  r100: 'ohm-resistor-100-1',
  r100b: 'ohm-resistor-100-2',
  r220: 'ohm-resistor-220-1',
  r470: 'ohm-resistor-470-1',
  r1000: 'ohm-resistor-1000-1',
} as const;
type PieceName = keyof typeof PIECES;

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / H)); i++) game.update(H);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(STATION);
  if (station?.kind !== 'bench') throw new Error(`${STATION} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(H);
};
const board = (game: Game) => game.circuits.board(BOARD)!;
const spec = (game: Game) => board(game).spec;
const done = (game: Game) =>
  Object.fromEntries(view(game).setup.map(({ step, done }) => [step.id, done]));

/** R1 and R2 in parallel: 1/R = 1/R1 + 1/R2. */
const parallel = (r1: number, r2: number) => 1 / (1 / r1 + 1 / r2);

/** New game, then the developer jump to the Physics Lab (setup only). */
async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage });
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
 * Takes a piece into the hands: from its cabinet's shelf (the cabinet opened first) and carried to
 * the bench, or, out of the stock already (the baseboard, a piece put down), from where it lies
 * by the bench.
 */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.stock.isStored(id)) {
    takeFromShelf(game, id, BEFORE_STATION_SHELF);
    walk(game, FROM_SHELF);
  } else {
    placePlayer(game, AT_TABLE);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/** Puts the held piece down on the floor at `point` (aimed at, held there, let go). */
function putDown(game: Game, point: Readonly<Vec3>): void {
  placePlayer(game, AT_TABLE);
  lookAt(game, point);
  frames(game, 0.3);
  game.interaction.drop();
  frames(game, 0.5);
}

/**
 * Takes a piece and fits it on the work position: aimed at its socket, turned square to the mat with
 * the wheel (Phase N8a: the board, the supply and the leads are fitted in detail), the supply's two
 * leads then plugged into the board's posts (its finishing actions): true if fitted.
 */
function fit(game: Game, piece: PieceName, finish = true): boolean {
  take(game, piece);
  placePlayer(game, AT_TABLE);
  if (piece === 'board' || piece === 'supply' || piece === 'leads') {
    aimAtMount(game, STATION, piece);
    turnHeldTo(game, STATION, 0);
  }
  const fitted = act(game, STATION, 'attach');
  if (fitted && finish && piece === 'supply') {
    for (let i = 0; i < 2; i++) expect(act(game, at(PIECES.supply), 'finish')).toBe(true);
  }
  frames(game, 0.1);
  return fitted;
}

/** A point [x, z] of the fitted board's face, in the world (`over` m above it). */
/** The board's turn: its bench's (−π/2 since Phase N11), board-local (x, z) into the world. */
const TURN = -Math.PI / 2;
const onBoard = ([x, z]: [number, number], over = 0): Vec3 => [
  BOARD_AT[0] + x * Math.cos(TURN) + z * Math.sin(TURN),
  BOARD_AT[1] + BOARD_TOP + over,
  BOARD_AT[2] - x * Math.sin(TURN) + z * Math.cos(TURN),
];
function aim(game: Game, point: Vec3): void {
  placePlayer(game, AT_TABLE);
  lookAt(game, point);
  game.update(H);
}
const edgeMiddle = (game: Game, edge: number): [number, number] => {
  const [m, n] = edgeNodes(spec(game), edge);
  const [ax, az] = nodeAt(spec(game), m);
  const [bx, bz] = nodeAt(spec(game), n);
  return [(ax + bx) / 2, (az + bz) / 2];
};

/** Takes a part from the table and plugs it in on `edge` (turned round: `flip`). */
function plug(game: Game, piece: PieceName, edge: number, flip = false): boolean {
  take(game, piece);
  aim(game, onBoard(edgeMiddle(game, edge)));
  expect(board(game).aim).toEqual({ kind: 'edge', edge });
  const plugged = act(game, FACE, 'plug-in');
  if (plugged && flip) {
    aim(game, onBoard(edgeMiddle(game, edge), 0.03));
    expect(act(game, FACE, 'work')).toBe(true); // turned round
  }
  return plugged;
}

/** A lead from node `a` to node `b` of the board (holes 0–14, the + post 15, the − post 16). */
function lead(game: Game, a: number, b: number): boolean {
  aim(game, onBoard(nodeAt(spec(game), a)));
  if (!act(game, FACE, 'lead')) return false;
  aim(game, onBoard(nodeAt(spec(game), b)));
  return act(game, FACE, 'lead');
}

/** Works the part on `edge` (the switch: opens or closes it). */
function work(game: Game, edge: number): boolean {
  aim(game, onBoard(edgeMiddle(game, edge), 0.03));
  return act(game, FACE, 'work');
}

/**
 * The meters taken and put down by the bench, their zero screws turned to 0 there (the ammeter
 * starts 1.5 off, the voltmeter −1; 0.5 a turn).
 */
function zero(game: Game): void {
  for (const meter of ['ammeter', 'voltmeter'] as const) {
    take(game, meter);
    putDown(game, PUT_DOWN[meter]);
  }
  placePlayer(game, AT_TABLE);
  frames(game, 0.1);
  for (let i = 0; i < 3; i++) expect(act(game, at(PIECES.ammeter), 'turn-down')).toBe(true);
  for (let i = 0; i < 2; i++) expect(act(game, at(PIECES.voltmeter), 'turn-up')).toBe(true);
}

// The board's holes (5 × 3, 9 cm apart): row 0 is 0–4, row 1 is 5–9, row 2 is 10–14; its edges:
// row 0's are 0–3 (holes 0-1 … 3-4), row 1's 4–7, row 2's 8–11, then the vertical ones.
const SWITCH_EDGE = 0; // holes 0-1
const AMMETER_EDGE = 1; // 1-2
const R1_EDGE = 2; // 2-3
const R2_EDGE = 3; // 3-4
const VOLTMETER_EDGE = 4; // 5-6

/**
 * The work position set and the circuit built: + → K → ammeter → R1 → R2 → − in series (the
 * voltmeter across R1 and R2), or `parallel` (R2 on 7-8 led beside R1), or R1 `alone`.
 */
async function built(
  options: {
    configuration?: 'series' | 'parallel' | 'alone';
    r1?: PieceName;
    r2?: PieceName;
    voltmeter?: boolean;
    zeroed?: boolean;
    /**
     * Phase N8b: the supply's leads plugged into their posts (right), both into the other posts
     * (crossed), or the red one into the − post beside the black one (one wrong).
     */
    leads?: 'right' | 'crossed' | 'one-wrong';
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const { game } = booted;
  const configuration = options.configuration ?? 'series';
  const leads = options.leads ?? 'right';
  for (const piece of ['board', 'supply', 'leads'] as const) {
    expect(fit(game, piece, leads === 'right'), piece).toBe(true);
  }
  if (leads !== 'right') {
    placePlayer(game, AT_TABLE);
    expect(act(game, at(PIECES.supply), 'finish-wrong')).toBe(true);
    expect(act(game, at(PIECES.supply), leads === 'crossed' ? 'finish-wrong' : 'finish')).toBe(
      true,
    );
  }
  if (options.zeroed !== false) zero(game);
  const s = spec(game);
  expect(plug(game, 'switch', SWITCH_EDGE)).toBe(true);
  expect(plug(game, 'ammeter', AMMETER_EDGE)).toBe(true);
  expect(plug(game, options.r1 ?? 'r100', R1_EDGE)).toBe(true);
  expect(lead(game, plusPost(s), 0)).toBe(true);
  if (configuration === 'series') {
    expect(plug(game, options.r2 ?? 'r220', R2_EDGE)).toBe(true);
    expect(lead(game, 4, minusPost(s))).toBe(true);
  } else if (configuration === 'parallel') {
    expect(plug(game, options.r2 ?? 'r220', 6)).toBe(true); // holes 7-8
    expect(lead(game, 2, 7)).toBe(true);
    expect(lead(game, 8, 3)).toBe(true);
    expect(lead(game, 3, minusPost(s))).toBe(true);
  } else {
    expect(lead(game, 3, minusPost(s))).toBe(true);
  }
  if (options.voltmeter !== false) {
    expect(plug(game, 'voltmeter', VOLTMETER_EDGE)).toBe(true);
    expect(lead(game, 2, 5)).toBe(true);
    expect(lead(game, 6, configuration === 'series' ? 4 : 3)).toBe(true);
  }
  return booted;
}

describe('Ohm’s law by hand: assembly', () => {
  it('starts unassembled at a work position: no desk, the pieces in the cabinets, RUN by the switch', async () => {
    const { game } = await lab();
    for (const gone of ['ohm-desk', 'ohm-dial-voltage', 'ohm-run', 'ohm-display', 'ohm-monitor']) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.id).toBe('ohms-law');
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.model).toBe('work-mat');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First lay the baseboard on the work position.');
    expect(game.stations.refusal(STATION, 'run')).toBe(
      'This run starts when you close the switch.',
    );
    expect(v.assembled).toEqual(['position']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    expect(v.session.parameters).toEqual({
      voltage: 6,
      resistance1: 100,
      resistance2: 220,
      configuration: 1,
    });
    expect(game.world.entity(at('ohm-table')), 'the temporary table').toBeUndefined();
    // Each piece on its shelf, in stock (no entity yet), bound to the station: the supply on D1,
    // the leads on D3, the switch, the resistors and the two meters together on D4 (D2 is full of
    // the circuit corner's; A3 and A4 hold the tablets and the shared sensors).
    const shelves: Record<string, string | undefined> = {};
    for (const piece of Object.values(PIECES)) {
      if (piece === PIECES.board) continue;
      expect(game.world.entity(at(piece)), piece).toBeUndefined();
      expect(game.stock.isStored(at(piece)), piece).toBe(true);
      shelves[piece] = game.stock.slotOf(at(piece))?.shelf.id;
    }
    // Phase N11: all on its own shelf OL — the supply, the leads and the switch on OL1, the meters
    // on OL2, the resistors on OL3.
    expect(shelves).toEqual({
      'ohm-supply': 'OL1',
      'ohm-leads': 'OL1',
      'ohm-ammeter': 'OL2',
      'ohm-voltmeter': 'OL2',
      'ohm-switch': 'OL1',
      'ohm-resistor-100-1': 'OL3',
      'ohm-resistor-100-2': 'OL3',
      'ohm-resistor-220-1': 'OL3',
      'ohm-resistor-470-1': 'OL3',
      'ohm-resistor-1000-1': 'OL3',
    });
    // The baseboard is kept on its edge on OL2 (in cabinet H since Phase N7a).
    expect(game.world.entity(BOARD)).toBeUndefined();
    expect(game.stock.isStored(BOARD)).toBe(true);
    expect(game.stock.slotOf(BOARD)?.shelf.id).toBe('OL2');
    // The circuit corner's board stays the first the circuit system lists (the debug panel's
    // `Circuit:` line, read by circuit-bench.spec): the baseboards of electrical power, a cell's
    // EMF and the capacitor (Phase N4-A) are kept in cabinet E since N7b, like this one in H: they
    // come after it once they are taken out.
    expect([...game.circuits.all()].map((b) => b.entity.id)).toEqual([at('circuit-trainer')]);
    take(game, 'board');
    expect(game.world.entity(BOARD)?.params.station).toBe('circuit');
    // No supply on the board yet: its posts give nothing.
    expect(board(game).state.volts).toBe(0);
  });

  it('fits the board, the supply and the leads on the work position; the supply gives its knob', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'supply')).toBe(false); // the board first
    expect(blocked.at(-1)).toBe('First lay the baseboard on the work position.');
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'board')).toBe(true);
    const [x, y, z] = game.world.entity(BOARD)!.pose.position;
    // The mat is a dynamic body since Phase N7a, resting a hair into the bench top.
    [x, y, z].forEach((v, i) => expect(v).toBeCloseTo(BOARD_AT[i] ?? NaN, 4));
    expect(board(game).state.volts).toBe(0);
    expect(fit(game, 'supply')).toBe(true);
    expect(board(game).state.volts).toBe(6); // the knob's 6 V on the posts
    expect(act(game, at(PIECES.supply), 'turn-up')).toBe(true);
    expect(session(game).parameters.voltage).toBe(12);
    expect(board(game).state.volts).toBe(12);
    expect(act(game, at(PIECES.supply), 'turn-up')).toBe(true); // its detents go round
    expect(session(game).parameters.voltage).toBe(1.5);
    expect(board(game).state.volts).toBe(1.5);
    expect(view(game).checklist[2]?.done).toBe(true); // "turn the knob"
    // No lead before the leads are there.
    aim(game, onBoard(nodeAt(spec(game), plusPost(spec(game)))));
    expect(act(game, FACE, 'lead')).toBe(false);
    expect(blocked.at(-1)).toBe('Bring the leads to the board first.');
    expect(fit(game, 'leads')).toBe(true);
    expect(view(game).assembled).toEqual(['position', 'board', 'supply', 'leads']);
    expect(view(game).runBlock).toBe("Wire the resistors into the supply's loop first.");
    // The supply off the board: its posts give nothing again.
    placePlayer(game, AT_TABLE);
    expect(act(game, at(PIECES.supply), 'detach')).toBe(true);
    expect(board(game).state.volts).toBe(0);
  });

  it('builds the circuit with the circuit system: each step read from the board as it is', async () => {
    const { game } = await lab();
    for (const piece of ['board', 'supply', 'leads'] as const) fit(game, piece);
    zero(game);
    const s = spec(game);
    expect(plug(game, 'switch', SWITCH_EDGE)).toBe(true);
    expect(game.circuits.holds(at(PIECES.switch))).toBe(true); // on the board, out of the world
    expect(plug(game, 'ammeter', AMMETER_EDGE, true)).toBe(true); // turned round: + towards −
    expect(plug(game, 'r100', R1_EDGE)).toBe(true);
    expect(plug(game, 'r220', R2_EDGE)).toBe(true);
    expect(done(game)).toMatchObject({ resistors: false, switch: false, ammeter: false });
    expect(lead(game, plusPost(s), 0)).toBe(true);
    expect(lead(game, 4, minusPost(s))).toBe(true);
    // One loop: the resistors in series, the switch in it; the ammeter in it but turned round.
    expect(done(game)).toMatchObject({ resistors: true, switch: true, ammeter: false });
    expect(view(game).runBlock).toBe(
      "Put the ammeter in series in the loop first, its + towards the supply's +.",
    );
    aim(game, onBoard(edgeMiddle(game, AMMETER_EDGE), 0.03));
    expect(act(game, FACE, 'work')).toBe(true); // turned back
    expect(done(game)).toMatchObject({ ammeter: true, voltmeter: false });
    expect(view(game).runBlock).toBeNull(); // the voltmeter is optional
    expect(session(game).parameters).toMatchObject({
      configuration: 1,
      resistance1: 100,
      resistance2: 220,
    });
    // R1 is the first plugged in: R1 off and another on makes the 220 Ω R1.
    aim(game, onBoard(edgeMiddle(game, R1_EDGE), 0.03));
    expect(act(game, FACE, 'take-off')).toBe(true);
    expect(game.interaction.heldId).toBe(at(PIECES.r100));
    expect(done(game).resistors).toBe(false);
    expect(view(game).checklist[1]?.done).toBe(true); // the circuit was built once
    game.interaction.drop();
    frames(game, 0.3);
    expect(plug(game, 'r470', R1_EDGE)).toBe(true);
    expect(session(game).parameters).toMatchObject({ resistance1: 220, resistance2: 470 });
    expect(view(game).assembled).toEqual([
      'position',
      'board',
      'supply',
      'leads',
      'resistor',
      'switch',
      'ammeter',
    ]);
    expect(plug(game, 'voltmeter', VOLTMETER_EDGE)).toBe(true);
    expect(lead(game, 2, 5)).toBe(true);
    expect(lead(game, 6, 4)).toBe(true);
    expect(done(game).voltmeter).toBe(true);
    expect(view(game).assembled).toContain('voltmeter');
  });

  it('zeroes a meter put down by its own keys: E takes it, F turns its screw up, a click down', async () => {
    const { game } = await lab();
    const ammeter = at(PIECES.ammeter);
    take(game, 'ammeter');
    putDown(game, PUT_DOWN.ammeter);
    placePlayer(game, AT_TABLE);
    frames(game, 0.1);
    expect(game.interaction.primaryAction(ammeter)?.id).toBe('grab');
    expect(game.interaction.secondaryAction(ammeter)?.id).toBe('turn-up');
    expect(game.interaction.clickAction(ammeter)?.id).toBe('turn-down');
    expect(game.entityStates.get(ammeter, 'turn')).toBe(1.5); // its needle 1.5 divisions off
    expect(done(game)['zero-ammeter']).toBe(false); // not assembled: nothing to read yet
    // The supply put down beside it: E takes it (its knob turns once it stands by the board).
    take(game, 'supply');
    putDown(game, PUT_DOWN.voltmeter);
    placePlayer(game, AT_TABLE);
    frames(game, 0.1);
    expect(game.interaction.primaryAction(at(PIECES.supply))?.id).toBe('grab');
  });

  it('reads the links: R1 alone, then two resistors side by side', async () => {
    const alone = await built({ configuration: 'alone' });
    expect(session(alone.game).parameters).toMatchObject({ configuration: 0, resistance1: 100 });
    const side = await built({ configuration: 'parallel', r2: 'r1000' });
    expect(session(side.game).parameters).toMatchObject({
      configuration: 2,
      resistance1: 100,
      resistance2: 1000,
    });
    expect(done(side.game)).toMatchObject({ resistors: true, voltmeter: true });
  });

  it('never builds on a board off its work position', async () => {
    const { game, blocked } = await lab();
    fit(game, 'board');
    placePlayer(game, AT_TABLE);
    expect(act(game, BOARD, 'detach')).toBe(true);
    expect(game.interaction.heldId).toBe(BOARD);
    // Carried, it is not worked; set down on the floor, its sockets take nothing.
    lookAt(game, wing([5.1, 0.3, 5.9]));
    frames(game, 0.3);
    game.interaction.drop();
    frames(game, 1);
    take(game, 'switch');
    const [bx, by, bz] = game.world.entity(BOARD)!.pose.position;
    const [ex, ez] = edgeMiddle(game, 0);
    lookAt(game, [bx + ex, by + BOARD_TOP, bz + ez]);
    game.update(H);
    expect(board(game).aim?.kind).toBe('edge');
    expect(act(game, FACE, 'plug-in')).toBe(false);
    expect(blocked.at(-1)).toBe('First lay the baseboard on the work position.');
  });
});

describe('Ohm’s law by hand: the run', () => {
  it('closing the switch is RUN: 6 V across 100 Ω + 220 Ω in series, the record, as the desk gave it', async () => {
    const { game, notices } = await built();
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(act(game, at('ohm-instructions'), 'inspect')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    expect(session(game).state).toBe('configured');
    expect(work(game, SWITCH_EDGE)).toBe(true); // closed
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toEqual({
      voltage: 6,
      resistance1: 100,
      resistance2: 220,
      configuration: 1,
      switchTime: 0.5,
      duration: 3,
      // Phase N8b: the circuit as set up — both leads in their posts, both meters zeroed.
      plusLead: 1,
      minusLead: 1,
      ammeterZero: 0,
      voltmeterZero: 0,
    });
    expect(run.flags).toEqual([]);
    expect(notices).toEqual([]);
    const pose = view(game).pose;
    let open = 0;
    let closed = 0;
    while (session(game).state === 'running') {
      game.update(H);
      expect(pose.sample.current).toBe(run.value('current'));
      if (run.time < 0.5) {
        open++;
        expect([pose.sample.switch, pose.sample.current]).toEqual([0, 0]); // the model's t_K
      } else {
        closed++;
        expect(pose.sample.current).toBeCloseTo(6 / 320, 12);
      }
    }
    expect([open, closed].every((n) => n > 20)).toBe(true);
    expect(session(game).state).toBe('completed');
    expect(completed).toHaveLength(1);
    const results = completed[0]!.results;
    expect(results.networkVoltage).toBe(6);
    expect(results.current).toBeCloseTo(6 / 320, 12); // one current
    expect(results.resistance).toBeCloseTo(320, 9); // U/I is R1 + R2
    expect(results.voltage1).toBeCloseTo((6 * 100) / 320, 12);
    expect(results.voltage2).toBeCloseTo((6 * 220) / 320, 12);
    expect(results.energy).toBeCloseTo((36 / 320) * 2.5, 9); // closed for 2.5 s of the run
    expect(game.state.progression.completedExperiments).toEqual(['ohms-law']);
    const [record] = session(game).history;
    expect(record?.results).toEqual(results);
    // A reading needs its instrument (Q1): U and I with the meters in; I1, I2, U1, U2 need a
    // meter across each resistor and in each branch, which this bench does not have.
    const offered = view(game).offered!;
    expect([...offered.results]).toEqual([
      'networkVoltage',
      'current',
      'resistance',
      'power',
      'energy',
    ]);
    expect([...offered.graphs]).toEqual(['current-time', 'voltage-current', 'energy-time']);
    expect(act(game, BOARD, 'view-results')).toBe(true);
    // The voltage step is done though U stayed as set: the run started with it (a valid setting).
    expect(view(game).checklist.map((s) => s.done)).toEqual([true, true, true, true, true, false]);
    // The board's own circuit (the circuit system) carries the current too: its meter reads it.
    expect(game.circuits.supply(board(game)).amps).toBeGreaterThan(0.0187);
  });

  it('opening the switch stops the run; closing it again resets and runs (the knob between)', async () => {
    const { game } = await built({ configuration: 'parallel' });
    expect(work(game, SWITCH_EDGE)).toBe(true);
    frames(game, 1);
    expect(work(game, SWITCH_EDGE)).toBe(true); // opened while it runs: STOP
    expect(session(game).state).toBe('stopped');
    expect(session(game).run?.results).toBeNull();
    placePlayer(game, AT_TABLE);
    expect(act(game, at(PIECES.supply), 'turn-up')).toBe(true); // 12 V
    expect(work(game, SWITCH_EDGE)).toBe(true); // closed again: RESET, then RUN
    expect(session(game).state).toBe('running');
    expect(view(game).checklist[5]?.done).toBe(true); // reset
    // While it runs nothing else on the board is touched.
    aim(game, onBoard(edgeMiddle(game, R1_EDGE), 0.03));
    expect(act(game, FACE, 'take-off')).toBe(false);
    runUntilDone(game);
    const r = parallel(100, 220); // 68.75 Ω
    const results = session(game).history.at(-1)!.results!;
    expect(results.networkVoltage).toBe(12);
    expect(results.current).toBeCloseTo(12 / r, 12);
    expect(results.resistance).toBeCloseTo(r, 9);
    expect(results.current1! + results.current2!).toBeCloseTo(results.current!, 12);
  });

  it('fits U against I over the knob’s four voltages: the slope is R_eq', async () => {
    const { game } = await built({ configuration: 'parallel' });
    placePlayer(game, AT_TABLE);
    for (let i = 0; i < 2; i++) act(game, at(PIECES.supply), 'turn-up'); // 6 → 12 → 1.5 V
    for (let k = 0; k < 4; k++) {
      expect(work(game, SWITCH_EDGE)).toBe(true); // closed: a run
      runUntilDone(game);
      expect(work(game, SWITCH_EDGE)).toBe(true); // opened
      placePlayer(game, AT_TABLE);
      act(game, at(PIECES.supply), 'turn-up'); // 3, 6, 12 V
    }
    const { definition, history } = session(game);
    const rows = analysisRows(definition, definition.analyses[0]!, history);
    expect(rows.map((row) => Number((row.x * parallel(100, 220)).toFixed(9)))).toEqual([
      1.5, 3, 6, 12,
    ]);
    const fit = fitLine(rows);
    expect(fit.status).toBe('fitted');
    if (fit.status !== 'fitted') return;
    expect(fit.slope).toBeCloseTo(parallel(100, 220), 9);
    expect(fit.intercept).toBeCloseTo(0, 9);
  });

  it('a meter not zeroed never stops RUN: a notice, and the record and CSV keep the flag (D5)', async () => {
    const { game, notices } = await built({ zeroed: false });
    expect(view(game).runBlock).toBeNull();
    expect(view(game).notices).toEqual([
      'The ammeter was not zeroed: its needle started off 0, so every I read on it carries that offset.',
      'The voltmeter was not zeroed: its needle started off 0, so every U read on it carries that offset.',
    ]);
    expect(work(game, SWITCH_EDGE)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(notices).toHaveLength(2);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['zero-ammeter', 'zero-voltmeter']);
    // Phase N8b: read on meters not zeroed — the ammeter 1.5 divisions (0.1 A each) off, the
    // voltmeter −1 (0.5 V each): each reading carries its needle's offset, from the run.
    expect(record.results?.current).toBeCloseTo(6 / 320 + 0.15, 12);
    expect(record.results?.networkVoltage).toBeCloseTo(6 - 0.5, 12);
    expect(record.theory()?.current).toBeCloseTo(6 / 320, 12); // the circuit's own
    expect(runCsv(record)).toContain('zero-ammeter');
  });

  it('runs without the voltmeter, but U is read only with it (Q1); a voltmeter left out is not off', async () => {
    const { game, notices } = await built({ voltmeter: false, zeroed: false });
    // The voltmeter, not zeroed either, is not in the circuit: nothing of it is off.
    expect(view(game).notices).toEqual([
      'The ammeter was not zeroed: its needle started off 0, so every I read on it carries that offset.',
    ]);
    expect(work(game, SWITCH_EDGE)).toBe(true);
    runUntilDone(game);
    expect(notices).toHaveLength(1);
    expect(session(game).history.at(-1)!.flags).toEqual(['zero-ammeter']);
    const offered = view(game).offered!;
    expect([...offered.results]).toEqual(['current']);
    expect([...offered.graphs]).toEqual(['current-time']);
  });

  it('a switch closed before the circuit is ready runs nothing, and says why', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['board', 'supply', 'leads'] as const) fit(game, piece);
    expect(plug(game, 'switch', SWITCH_EDGE)).toBe(true);
    expect(work(game, SWITCH_EDGE)).toBe(true); // the switch closes: the circuit's own
    expect(session(game).state).not.toBe('running');
    expect(blocked.at(-1)).toBe("Wire the resistors into the supply's loop first.");
    expect(board(game).state.parts[0]?.setting).toBe(1);
  });

  it('keeps the circuit and its settings through a save; no run starts on load', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await built({ configuration: 'alone', r1: 'r470' }, storage);
    expect(work(game, SWITCH_EDGE)).toBe(true);
    runUntilDone(game);
    expect(game.save()?.ok).toBe(true);
    await game.scenes.load('physics-lab');
    frames(game, 0.5);
    expect(session(game).state).not.toBe('running');
    expect(view(game).assembled).toContain('ammeter');
    expect(done(game)).toMatchObject({ board: true, resistors: true, switch: true, ammeter: true });
    expect(session(game).parameters).toMatchObject({ configuration: 0, resistance1: 470 });
    expect(board(game).state.volts).toBe(6);
  });

  it('is the active station before its bench', async () => {
    const { game } = await lab();
    // Where its desk stood (the bench's front 1.05 m off, the power station's dials 1.21 m) and at
    // the bench itself (activeStation.test).
    placePlayer(game, AT_TABLE);
    expect(game.stations.activeStation()?.id).toBe(STATION);
    placePlayer(game, wing([5.1, 0, 4.5]));
    expect(game.stations.activeStation()?.id).toBe(STATION);
  });
});

// Phase N8b: wrong setups run physically wrong — the circuit as built, never relabelled.
describe('Ohm’s law by hand: wrong setups run physically wrong (Phase N8b)', () => {
  it('the supply’s leads crossed at the posts: the current flows backwards, every reading negative', async () => {
    const { game } = await built({ leads: 'crossed' });
    expect(view(game).notices).toEqual([
      'Done wrong on the DC power supply: Plug the red lead into the − post.',
      'Done wrong on the DC power supply: Plug the black lead into the + post.',
    ]);
    expect(work(game, SWITCH_EDGE)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(session(game).run?.inputs.plusLead).toBe(-1);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.results?.current).toBeCloseTo(-6 / 320, 12);
    expect(record.results?.networkVoltage).toBeCloseTo(-6, 12);
  });

  it('both leads in one post: the supply is shorted there and the board gets nothing', async () => {
    const { game } = await built({ leads: 'one-wrong' });
    expect(board(game).state.volts).toBe(0);
    expect(work(game, SWITCH_EDGE)).toBe(true);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.results?.current).toBe(0);
    expect(record.results?.networkVoltage).toBe(0);
  });

  it('an ammeter across the load: RUN is refused, the circuit system limits the short', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['board', 'supply', 'leads'] as const) expect(fit(game, piece)).toBe(true);
    zero(game);
    const s = spec(game);
    // + → K → R1 → −, the ammeter across R1 (holes 5-6 led to R1's ends): no meter in series.
    expect(plug(game, 'switch', SWITCH_EDGE)).toBe(true);
    expect(plug(game, 'r100', R1_EDGE)).toBe(true);
    expect(plug(game, 'ammeter', VOLTMETER_EDGE)).toBe(true);
    expect(lead(game, plusPost(s), 0)).toBe(true);
    expect(lead(game, 1, 2)).toBe(true);
    expect(lead(game, 3, minusPost(s))).toBe(true);
    expect(lead(game, 2, 5)).toBe(true);
    expect(lead(game, 6, 3)).toBe(true);
    expect(work(game, SWITCH_EDGE)).toBe(true); // the switch closes: the circuit's own
    expect(session(game).state).not.toBe('running');
    // Shorted by the ammeter, R1 is no load in the loop: RUN waits, with that step's reason.
    expect(blocked.at(-1)).toBe("Wire the resistors into the supply's loop first.");
    frames(game, 0.2);
    // Across R1 its 0.1 Ω all but shorts the supply: the circuit system's own limit takes it.
    const supply = game.circuits.supply(board(game));
    expect(supply.limited).toBe(true);
  });
});
