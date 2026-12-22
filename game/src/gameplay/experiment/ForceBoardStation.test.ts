import { describe, expect, it } from 'vitest';
import { rotate, type Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The composition of forces by hand (Phase N3): the force board's pieces taken from the hall's
// cabinets and carried to its bench — the ring on the centre mark, balance 1 pinned on the zero
// line and slid out until it reads F1 (2 cm a newton: its spring's 50 N/m), the ring clamp on the
// protractor turned to α with balance 2 on it slid out to F2, balance 3 (its divisions chosen:
// the balance taken) on the third string; each balance zeroed with its screw (adjustments: never a
// gate for RUN, D5); RUN by letting go of the ring held off its mark. The model, its inputs and
// its results are those of the desk station it replaces.

const H = 1 / 60;
const LAB = 'physics-lab';
const at = (id: string) => `${LAB}/${id}`;
const BOARD = at('forces');
const DEG = Math.PI / 180;
/** Where the desk stood, north of the bench, facing it. */
const AT_BENCH: Vec3 = [15, 0, -5.1];
const PIECES = {
  ring: 'forces-ring',
  clamp: 'forces-clamp',
  balance1: 'forces-balance-1',
  balance2: 'forces-balance-2',
  balance3: 'forces-balance-3',
  balance3Fine: 'forces-balance-3-fine',
  balance3Coarse: 'forces-balance-3-coarse',
} as const;
type PieceName = keyof typeof PIECES;
const SHELVES: Record<PieceName, string> = {
  ring: 'C3',
  clamp: 'C3',
  balance1: 'A4',
  balance2: 'A4',
  balance3: 'A4',
  balance3Fine: 'A4',
  balance3Coarse: 'A4',
};
const READ_BY_BALANCE_3 = ['reading3', 'resultantAngle', 'resultantSquared'];
const notice = (k: number) =>
  `Balance ${k} was not zeroed: its dial adds its zero error to ${k === 3 ? 'the resultant' : 'the pull'}, so the F${k} read on it is off by that much (the pull itself is as set).`;

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(BOARD);
  if (station?.kind !== 'bench') throw new Error(`${BOARD} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};
const id = (piece: PieceName) => at(PIECES[piece]);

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

/** From before a north wall's cabinet: straight out, clear of open doors, then to the bench. */
const fromCabinets = (game: Game): Vec3[] => [
  [game.state.player.position[0], 0, -8.8],
  [AT_BENCH[0], 0, -8.8],
  AT_BENCH,
];

function take(game: Game, piece: PieceName): void {
  if (game.interaction.heldId === id(piece)) return; // refused a moment ago: still in the hand
  if (game.stock.isStored(id(piece))) {
    takeFromShelf(game, id(piece));
    walk(game, fromCabinets(game));
  } else {
    placePlayer(game, AT_BENCH);
    frames(game, 0.1);
    expect(act(game, id(piece), 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id(piece));
  frames(game, 0.1);
}

/** The socket each piece goes on, as [holder, mount] (Phase N8d: aimed at, the piece squared). */
function socketOf(piece: PieceName): [string, string] {
  if (piece === 'ring') return [BOARD, 'ring'];
  if (piece === 'clamp') return [BOARD, 'rim'];
  if (piece === 'balance1') return [BOARD, 'peg-1'];
  if (piece === 'balance2') return [id('clamp'), 'balance'];
  return [BOARD, 'peg-3'];
}

/** Takes the piece, aims at its socket, turns it `quarter` quarter turns (0: square), fits it. */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  const [holder, mount] = socketOf(piece);
  aimAtMount(game, holder, mount);
  turnHeldTo(game, holder, quarter);
  aimAtMount(game, holder, mount);
  const done = act(game, BOARD, 'attach');
  frames(game, 0.1);
  return done;
}

function putDown(game: Game): void {
  game.interaction.drop();
  frames(game, 0.5);
}

/** A balance pulled out `m` metres along its line (2 cm a newton: its slide's value is in N). */
const pull = (game: Game, piece: 'balance1' | 'balance2', m: number) =>
  game.stations.slideByHand(id(piece), 'slide', m / 0.02);
const letGo = (game: Game) => act(game, id('ring'), 'release');
/** Each balance's zero screw starts 0.15 N under, 0.05 N a turn up (F: a slide holds its click). */
function zero(game: Game, piece: PieceName): void {
  for (let i = 0; i < 3; i++) expect(act(game, id(piece), 'turn-up')).toBe(true);
}
/** The ring clamp turned round to `angle` (30–150° in its presets, round past the last). */
function turnTo(game: Game, angle: number): void {
  for (let i = 0; i < 6 && session(game).parameters.angle !== angle; i++) {
    expect(act(game, id('clamp'), 'turn-up')).toBe(true);
  }
  expect(session(game).parameters.angle).toBe(angle);
}

/** Every piece fitted, F1, F2 pulled, α turned, each balance zeroed unless asked not. */
async function assembled(
  options: {
    f1?: number;
    f2?: number;
    angle?: number;
    third?: 'balance3' | 'balance3Fine' | 'balance3Coarse';
    zeroed?: boolean;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const { game } = booted;
  const third = options.third ?? 'balance3';
  for (const piece of ['ring', 'balance1', 'clamp', 'balance2', third] as const) {
    expect(fit(game, piece), piece).toBe(true);
  }
  expect(pull(game, 'balance1', (options.f1 ?? 3) * 0.02)).toBe(true);
  expect(pull(game, 'balance2', (options.f2 ?? 4) * 0.02)).toBe(true);
  turnTo(game, options.angle ?? 120);
  if (options.zeroed !== false)
    for (const b of ['balance1', 'balance2', third] as const) zero(game, b);
  placePlayer(game, AT_BENCH);
  return booted;
}

/** The parallelogram rule written out: the resultant of F1 (along 0°) and F2 (at α). */
function resultant(f1: number, f2: number, angle: number) {
  const a = angle * DEG;
  const x = f1 + f2 * Math.cos(a);
  const y = f2 * Math.sin(a);
  return { r: Math.hypot(x, y), theta: Math.atan2(y, x) / DEG, cos: Math.cos(a) };
}

describe('force board by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets, RUN waits for the ring', async () => {
    const { game } = await lab();
    for (const gone of [
      'forces-desk',
      'forces-dial-force1',
      'forces-dial-force2',
      'forces-dial-angle',
      'forces-dial-balance',
      'forces-run',
      'forces-stop',
      'forces-reset',
      'forces-display',
      'forces-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe("First put the ring on the board's centre mark.");
    expect(v.assembled).toEqual(['board']);
    expect([...(v.offered?.results ?? [])]).toEqual(['cosAngle']); // cos α: the setting itself
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(SHELVES[name]);
    }
  });

  it('fits each piece where its step puts it; out of order it is refused with the reason', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'clamp')).toBe(false);
    expect(blocked.at(-1)).toBe("First put the ring on the board's centre mark.");
    putDown(game);
    for (const piece of ['ring', 'balance1', 'clamp', 'balance2', 'balance3'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(view(game).assembled).toEqual([
      'board',
      'ring',
      'clamp',
      'balance-1',
      'balance-2',
      'balance-3',
    ]);
    expect(game.entityStates.get(id('balance1'), 'mount')).toBe(`${BOARD}/peg-1`);
    expect(game.entityStates.get(id('balance2'), 'mount')).toBe(`${id('clamp')}/balance`);
    expect(game.entityStates.get(id('balance3'), 'mount')).toBe(`${BOARD}/peg-3`);
    expect(view(game).runBlock).toBe('Set F1 first: slide balance 1 out until it reads F1.');
    expect(act(game, id('clamp'), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Spring balance 10 N, 0.1 N divisions off it first.');
  });

  it('a balance pulled out 2 cm a newton reads F: snapped to the model’s presets, refused while it runs', async () => {
    const { game } = await assembled();
    expect(pull(game, 'balance1', 0.041)).toBe(true);
    expect(session(game).parameters.force1).toBe(2);
    expect(game.entityStates.get(id('balance1'), 'slide')).toBe(2); // N: 0.04 m out
    expect(game.entityStates.get(BOARD, 'param.force1')).toBe(2);
    expect(pull(game, 'balance2', 0.5)).toBe(true); // past its slot: its end, 4 N
    expect(session(game).parameters.force2).toBe(4);
    expect(pull(game, 'balance2', 0)).toBe(true); // in to its stop: 1 N
    expect(session(game).parameters.force2).toBe(1);
    expect(game.entityStates.get(id('balance2'), 'slide')).toBe(1); // N: 0.02 m out
    expect(letGo(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(pull(game, 'balance1', 0.06)).toBe(false);
    expect(session(game).parameters.force1).toBe(2);
  });

  it('turns the ring clamp round the protractor through α’s presets, round past the last', async () => {
    const { game } = await assembled({ angle: 90 });
    for (const angle of [120, 150, 30, 60, 90]) {
      expect(act(game, id('clamp'), 'turn-up')).toBe(true);
      expect(session(game).parameters.angle).toBe(angle);
    }
    expect(act(game, id('clamp'), 'turn-down')).toBe(true);
    expect(session(game).parameters.angle).toBe(60);
  });

  it('balance 3 is chosen by its divisions: the balance taken is the resolution', async () => {
    const { game, blocked } = await assembled({ third: 'balance3Fine' });
    expect(session(game).parameters.balanceResolution).toBe(0.05);
    expect(fit(game, 'balance3Coarse')).toBe(false);
    expect(blocked.at(-1)).toBe('Something is already fitted there.');
    putDown(game);
    expect(act(game, id('balance3Fine'), 'detach')).toBe(true);
    putDown(game);
    expect(view(game).runBlock).toBe('Pin balance 3 on the third string first.');
    expect([...view(game).offered!.results]).toEqual(['cosAngle']);
    expect(fit(game, 'balance3Coarse')).toBe(true);
    expect(session(game).parameters.balanceResolution).toBe(0.2);
    expect([...view(game).offered!.results].sort()).toEqual(
      [...READ_BY_BALANCE_3, 'cosAngle'].sort(),
    );
    expect([...view(game).offered!.graphs]).toEqual(['readings-time']);
  });
});

describe('force board by hand: the aim', () => {
  // GPU e2e 2026-12-04: balance 2 hangs on the ring clamp, which is on the board. Where the
  // balance's box overlaps the board's, the aim went through the board only to what is fitted on
  // the board itself (the clamp, too small to be met there), never on to the balance on the clamp:
  // balance 2 could be aimed at only above the board's top edge.
  // GPU e2e 2026-12-04: the ring clamp is drawn on the protractor at α, but its aim box stayed at
  // the rim mount's 90°: turned to 120°, it could not be aimed at where it was seen.
  it('stands the ring clamp (and balance 2 on it) on the protractor at α, where it is drawn', async () => {
    const { game } = await assembled({ angle: 120 });
    frames(game, 0.1); // posed on the frame after the turn
    const board = game.world.entity(BOARD)!;
    const local: Vec3 = [0.2 * Math.cos(120 * DEG), 0.2 * Math.sin(120 * DEG), 0.021];
    const want = rotate(board.pose.rotation, local, [0, 0, 0]);
    const clamp = game.world.entity(id('clamp'))!.pose.position;
    for (let i = 0; i < 3; i++) {
      expect(clamp[i]).toBeCloseTo((board.pose.position[i] ?? 0) + (want[i] ?? 0), 6);
    }
    // Balance 2 along the clamp's line, at α from balance 1's (drawn along its string: 0.19 m out).
    const balance = game.world.entity(id('balance2'))!.pose.position;
    const out = rotate(
      board.pose.rotation,
      [Math.cos(120 * DEG), Math.sin(120 * DEG), 0],
      [0, 0, 0],
    );
    const d = [0, 1, 2].map((i) => (balance[i] ?? 0) - (clamp[i] ?? 0));
    const along = d[0]! * out[0] + d[1]! * out[1] + d[2]! * out[2];
    expect(Math.abs(along)).toBeLessThan(0.02); // 0.19 m out, the clamp 0.2 m
    expect(Math.hypot(...d.map((v, i) => v - along * (out[i] ?? 0)))).toBeLessThan(1e-6);
  });

  it('aims at balance 2 through the board where it stands over it', async () => {
    const { game } = await assembled({ angle: 90 });
    const balance = game.world.entity(id('balance2'))!.pose.position;
    lookAt(game, [balance[0], balance[1] - 0.05, balance[2]]); // its lower half, over the board
    frames(game, 0.1);
    expect(game.interaction.focused?.id).toBe(id('balance2'));
  });

  // Owner's decision 2026-12-05: the rig draws each balance lying along its string (balance 3
  // opposite the resultant), its hook 0.1 m from the ring, its 0.18 m body beyond; the balances
  // were aimed at as upright boxes on their mounts, met only where both overlapped.
  it('stands each balance where the rig draws it, along its string, and moves it with F1, F2 and α', async () => {
    const { game } = await assembled({ f1: 3, f2: 4, angle: 90 });
    frames(game, 0.1);
    const board = game.world.entity(BOARD)!;
    const local = (piece: 'balance1' | 'balance2' | 'balance3') => {
      const e = game.world.entity(id(piece))!;
      const q = board.pose.rotation;
      const d: Vec3 = [0, 1, 2].map(
        (i) => (e.pose.position[i] ?? 0) - (board.pose.position[i] ?? 0),
      ) as Vec3;
      const back = rotate([-q[0], -q[1], -q[2], q[3]], d, [0, 0, 0]);
      const axis = rotate(
        [-q[0], -q[1], -q[2], q[3]],
        rotate(e.pose.rotation, [0, 1, 0], [0, 0, 0]),
        [0, 0, 0],
      );
      return { back, axis };
    };
    // Written out here: balance 3 is opposite the resultant of 3 N along +x and 4 N at 90°.
    const theta3 = Math.atan2(4, 3) + Math.PI;
    for (const [piece, theta] of [
      ['balance1', 0],
      ['balance2', Math.PI / 2],
      ['balance3', theta3],
    ] as const) {
      const { back, axis } = local(piece);
      expect(back[0], piece).toBeCloseTo(0.19 * Math.cos(theta), 6);
      expect(back[1], piece).toBeCloseTo(0.19 * Math.sin(theta), 6);
      expect(back[2], piece).toBeCloseTo(0.021, 6);
      expect(axis[0], piece).toBeCloseTo(Math.cos(theta), 6); // its long axis along the string
      expect(axis[1], piece).toBeCloseTo(Math.sin(theta), 6);
    }
    // Aimed at the middle of balance 1's body as drawn (0.15 m out): balance 1.
    const b1 = game.world.entity(id('balance1'))!.pose.position;
    const along = rotate(board.pose.rotation, [-0.04, 0, 0], [0, 0, 0]);
    lookAt(game, [b1[0] + along[0], b1[1] + along[1], b1[2] + along[2]]);
    frames(game, 0.1);
    expect(game.interaction.focused?.id).toBe(id('balance1'));
    // α turned to 120°: balance 2 and balance 3 go round with it.
    turnTo(game, 120);
    frames(game, 0.1);
    expect(local('balance2').back[0]).toBeCloseTo(0.19 * Math.cos((120 * Math.PI) / 180), 6);
    const r3 =
      Math.atan2(4 * Math.sin((120 * Math.PI) / 180), 3 + 4 * Math.cos((120 * Math.PI) / 180)) +
      Math.PI;
    expect(local('balance3').back[1]).toBeCloseTo(0.19 * Math.sin(r3), 6);
  });
});

describe('force board by hand: the run', () => {
  it('RUN is letting go of the ring: balance 3 reads the parallelogram rule’s resultant', async () => {
    const { game } = await assembled({ f1: 2, f2: 3, angle: 60 });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(view(game).runBlock).toBeNull();
    expect(session(game).parameters).toEqual({
      force1: 2,
      force2: 3,
      angle: 60,
      balanceResolution: 0.1,
    });
    expect(letGo(game)).toBe(true);
    const run = session(game).run!;
    expect(run.flags).toEqual([]);
    expect(letGo(game)).toBe(false); // it runs: no second release
    runUntilDone(game);
    expect(completed).toHaveLength(1);
    const { results } = completed[0]!;
    const want = resultant(2, 3, 60);
    expect(want.r).toBeCloseTo(Math.sqrt(19), 12);
    // The ring settles back critically damped: at rest after its 3 s, F3 within a millionth.
    expect(results.reading3).toBeCloseTo(want.r, 6);
    expect(results.resultantAngle).toBeCloseTo(want.theta, 6);
    expect(results.resultantSquared).toBeCloseTo(want.r ** 2, 5);
    expect(results.cosAngle).toBeCloseTo(want.cos, 12);
    const theory = run.theory()!;
    for (const r of view(game).definition.results) {
      if (r.theory) expect(results[r.id], r.id).toBeCloseTo(theory[r.theory] ?? NaN, 6);
    }
    expect(game.state.progression.completedExperiments).toContain('force-composition');
  });

  it('no RUN button; refused until assembled; catching stops it, steadying resets it', async () => {
    const { game, blocked } = await lab();
    game.events.publish('ExperimentCommand', { stationId: BOARD, command: 'run' });
    expect(blocked.at(-1)).toBe('This run starts when you let go of the Ring.');
    for (const piece of ['ring', 'balance1'] as const) expect(fit(game, piece)).toBe(true);
    expect(letGo(game)).toBe(false);
    expect(blocked.at(-1)).toBe('Set F1 first: slide balance 1 out until it reads F1.');
    expect(pull(game, 'balance1', 0.06)).toBe(true);
    expect(letGo(game)).toBe(false);
    expect(blocked.at(-1)).toBe('Clamp the ring clamp on the protractor first.');
    for (const piece of ['clamp', 'balance2', 'balance3'] as const)
      expect(fit(game, piece)).toBe(true);
    expect(pull(game, 'balance2', 0.06)).toBe(true);
    expect(letGo(game)).toBe(true);
    frames(game, 0.05);
    expect(act(game, id('ring'), 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(letGo(game)).toBe(false);
    expect(act(game, id('ring'), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(letGo(game)).toBe(true);
    runUntilDone(game);
    expect(session(game).history).toHaveLength(2);
  });

  it('adjustments never stop RUN: balances not zeroed, the run goes, noticed and flagged', async () => {
    const { game, notices } = await assembled({ zeroed: false });
    expect(view(game).notices).toEqual([notice(1), notice(2), notice(3)]);
    expect(letGo(game)).toBe(true);
    expect(notices).toEqual([notice(1), notice(2), notice(3)]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['zero-1', 'zero-2', 'zero-3']);
    expect(runCsv(off)).toContain('# Flags: zero-1;zero-2;zero-3 (adjustments off when it ran;');
    act(game, id('ring'), 'steady');
    zero(game, 'balance1');
    expect(view(game).notices).toEqual([notice(2), notice(3)]);
    zero(game, 'balance2');
    zero(game, 'balance3');
    expect(view(game).notices).toEqual([]);
    expect(letGo(game)).toBe(true);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    // Phase N8d: F1, F2 at 3 N, 4 N, α = 120°: R² = 9 + 16 − 12 = 13. Each unzeroed screw starts
    // 0.15 N under, so balance 3's dial read R − 0.15 and F3² = (√13 − 0.15)²; the zeroed run is R.
    const [onR, offR] = [on.results!, off.results!];
    expect(onR.reading3).toBeCloseTo(Math.sqrt(13), 6);
    expect(offR.reading3).toBeCloseTo(Math.sqrt(13) - 0.15, 6);
    expect(offR.resultantSquared).toBeCloseTo((Math.sqrt(13) - 0.15) ** 2, 5);
    expect(offR.resultantAngle).toBeCloseTo(onR.resultantAngle ?? NaN, 9);
    expect(offR.cosAngle).toBeCloseTo(onR.cosAngle ?? NaN, 12);
  });

  it('one balance not zeroed: only its flag, only its own reading off', async () => {
    const { game } = await assembled({ zeroed: false });
    zero(game, 'balance1');
    zero(game, 'balance2'); // balance 3 left 0.15 N under
    expect(view(game).notices).toEqual([notice(3)]);
    expect(letGo(game)).toBe(true);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    expect(run.flags).toEqual(['zero-3']);
    expect(run.results!.reading3).toBeCloseTo(Math.sqrt(13) - 0.15, 6);
    expect(run.inputs.zero1).toBe(0);
    expect(run.inputs.zero3).toBeCloseTo(-0.15, 12);
  });

  // Phase N8d: the ring clamp fitted the other way round reads the protractor's other scale.
  it('the ring clamp half a turn round goes in wrong and runs at 180° − α', async () => {
    const { game: g, notices } = await lab();
    expect(fit(g, 'ring')).toBe(true);
    expect(fit(g, 'balance1')).toBe(true);
    expect(fit(g, 'clamp', 2)).toBe(true);
    expect(g.entityStates.get(id('clamp'), 'fit')).toBe('turned');
    expect(fit(g, 'balance2')).toBe(true);
    expect(fit(g, 'balance3')).toBe(true);
    expect(pull(g, 'balance1', 3 * 0.02)).toBe(true);
    expect(pull(g, 'balance2', 4 * 0.02)).toBe(true);
    turnTo(g, 60);
    for (const b of ['balance1', 'balance2', 'balance3'] as const) zero(g, b);
    placePlayer(g, AT_BENCH);
    expect(session(g).parameters.angle).toBe(60);
    expect(letGo(g)).toBe(true);
    runUntilDone(g);
    const run = session(g).history.at(-1)!;
    expect(run.inputs.protractorFlip).toBe(1);
    expect(run.flags).toContain('clamp:turned');
    // 3 N and 4 N really at 180° − 60° = 120°: R² = 9 + 16 + 24·cos 120° = 13; the set cos 60° = ½.
    expect(run.results!.reading3).toBeCloseTo(Math.sqrt(13), 6);
    expect(run.results!.cosAngle).toBeCloseTo(0.5, 12);
    expect(run.results!.resultantSquared).toBeCloseTo(13, 5);
    expect(notices).toEqual(['The Ring clamp is fitted the wrong way round.']);
  });

  it('the ring clamp across the protractor does not go in, with the reason', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'ring')).toBe(true);
    expect(fit(game, 'clamp', 1)).toBe(false);
    expect(blocked.at(-1)).toMatch(/Turned across/);
    expect(fit(game, 'clamp', 0)).toBe(true);
    expect(game.entityStates.get(id('clamp'), 'fit')).toBe('');
  });

  it('Continue: the ring, the balances where they were pulled, α and the zeros come back', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled(
      { f1: 1, f2: 2, angle: 150, third: 'balance3Coarse' },
      storage,
    );
    expect(letGo(game)).toBe(true);
    frames(game, 0.2);
    placePlayer(game, AT_BENCH);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    expect(again.systems.statuses().filter((s) => s.status === 'failed')).toEqual([]);
    expect(again.stations.activeStation()?.id).toBe(BOARD);
    const s = session(again);
    expect(s.parameters).toEqual({ force1: 1, force2: 2, angle: 150, balanceResolution: 0.2 });
    expect(s.run).toBeNull();
    expect(view(again).assembled).toEqual([
      'board',
      'ring',
      'clamp',
      'balance-1',
      'balance-2',
      'balance-3',
    ]);
    expect(view(again).notices).toEqual([]);
    expect(again.entityStates.get(id('balance1'), 'slide')).toBe(1);
    expect(again.interaction.perform(id('ring'), 'release')).toBe(true);
    expect(session(again).state).toBe('running');
  });
});
