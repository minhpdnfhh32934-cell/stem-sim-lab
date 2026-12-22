import { describe, expect, it } from 'vitest';
import { rotate, type Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { RawContent } from '../../game/content';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { baseAsBefore, takeFromShelf } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { ellipticK } from '../../simulation/models/pendulum';
import { type PendulumView, swingLength } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The pendulum by hand (Phase N2): its pieces taken from the hall's cabinets (their stock), fitted
// where their steps put them, the length slid on the scale, the protractor zeroed and the light gate
// aligned (adjustments: never a gate for RUN, D5), RUN by letting go of the bob drawn aside.
// The model, its inputs and its results are those of the desk station it replaces.

const H = 1 / 60;
const BAY = 'pendulum-bay';
const at = (id: string) => `${BAY}/${id}`;
const PENDULUM = at('pendulum');
const LAUNCHER = 'physics-lab/launcher';
const DEG = Math.PI / 180;
const PIVOT: Vec3 = [29.6, 3.6, -5.3];
/**
 * The light gate's centre stands this far below the bob's centre (Phase N8c): its beam, 0.045 m
 * above its centre, 1 cm above the bob's lowest point (the bob's radius 0.06 m).
 */
const GATE_DROP = 0.06 - 0.01 + 0.045;
/** Where the desk stood (a floor clear in the corner), and before the frame. */
const AT_BENCH: Vec3 = [25.9, 0, -2.9];
const AT_FRAME: Vec3 = [28.4, 0, -4.6];
const PIECES = {
  clamp: 'pendulum-boss-clamp',
  chuck: 'pendulum-chuck',
  string: 'pendulum-string',
  bob: 'pendulum-bob',
  protractor: 'pendulum-protractor',
  gate: 'pendulum-light-gate',
  timer: 'pendulum-timer',
  sensor: 'pendulum-rotary-sensor',
} as const;
type PieceName = keyof typeof PIECES;
/**
 * Phase N8b: the pieces fitted in detail (their steps' `fit`) and their sockets on the frame: each
 * aimed at its own and squared to the frame before it goes on.
 */
const DETAILED: Partial<Record<PieceName, string>> = {
  clamp: 'beam',
  protractor: 'protractor',
  gate: 'gate',
  timer: 'timer',
};
const ASSEMBLY: readonly PieceName[] = [
  'clamp',
  'chuck',
  'string',
  'bob',
  'protractor',
  'gate',
  'timer',
];

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): PendulumView => {
  const station = game.stations.view(PENDULUM);
  if (station?.kind !== 'pendulum') throw new Error(`${PENDULUM} is not a pendulum station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};
const position = (game: Game, piece: PieceName): Vec3 => [
  ...game.world.entity(at(PIECES[piece]))!.pose.position,
];
const close = (a: readonly number[], b: readonly number[], digits = 5) =>
  a.forEach((v, i) => expect(v, `component ${i}`).toBeCloseTo(b[i] ?? NaN, digits));

/** The exact period of the ideal pendulum, written out independently of the station. */
const exactPeriod = (length: number, angleDeg: number, g: number) =>
  4 * Math.sqrt(length / g) * ellipticK(Math.sin((angleDeg * DEG) / 2));

/**
 * New game, then the developer jump to the Physics Lab (setup only: entry paths are tested
 * elsewhere); `bases`: apparatus kept in a store since Phase N7, set where they stood before.
 */
async function lab(
  storage = new MemorySaveStorage(),
  content?: RawContent,
  bases: readonly string[] = [],
) {
  const booted = await bootTestGame({ storage, content: content ?? oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  for (const id of bases) baseAsBefore(booted.game, id);
  await booted.game.scenes.load('physics-lab');
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/** The way from the north wall's cabinets into the corner, clear of the hall's stations. */
const FROM_CABINETS: readonly Vec3[] = [[21.6, 0, -10.2], [21.6, 0, -4], AT_BENCH];

/**
 * Walks the player along `points`, looking where they go, at a walk (0.1 m a frame): what is held
 * comes along.
 */
function walk(game: Game, points: readonly Vec3[]): void {
  let from: Vec3 = [...game.state.player.position];
  for (const to of points) {
    const yaw = Math.atan2(from[0] - to[0], from[2] - to[2]); // facing the way (lookAt's yaw)
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[2] - from[2]) / 0.1);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = from[0] + (to[0] - from[0]) * t;
      placePlayer(game, [x, 0, from[2] + (to[2] - from[2]) * t], yaw, -0.3);
      game.update(H);
    }
    from = [to[0], 0, to[2]];
  }
}

/**
 * Takes a piece into the hands: from its cabinet's shelf (the cabinet opened first) and carried
 * into the corner, or, out of the stock already, off the floor where the desk stood.
 */
function take(game: Game, piece: PieceName, id = at(PIECES[piece])): void {
  if (game.interaction.heldId === id) return; // still in hand (a fit refused)
  const stocked = game.world.entity(id) === undefined;
  if (!stocked) {
    placePlayer(game, AT_BENCH);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
  } else {
    // Aimed at its slot, as a player takes it (the take lifts it out of the cabinet first); the
    // light gate and the timer share their slots with the other stations' (Phase N3).
    takeFromShelf(game, id);
  }
  // The grab is acted out (a reach down to the floor takes longer): it is in the hand after it.
  for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, stocked ? 0.5 : 0.1); // out of the cabinet, in front of the player
  if (stocked) walk(game, FROM_CABINETS);
  expect(game.interaction.heldId, `${piece} carried into the corner`).toBe(id);
}

/**
 * Takes a piece and fits it, aimed at the frame (its step decides where it goes): true if done. A
 * piece fitted in detail (Phase N8b) is aimed at its socket and turned `quarter` quarter turns from
 * square first.
 */
function fit(game: Game, piece: PieceName, quarter = 0, id?: string): boolean {
  take(game, piece, id);
  placePlayer(game, AT_FRAME);
  frames(game, 0.1);
  const socket = DETAILED[piece];
  if (socket) {
    aimAtMount(game, PENDULUM, socket);
    turnHeldTo(game, PENDULUM, quarter);
    aimAtMount(game, PENDULUM, socket);
  }
  const done = act(game, PENDULUM, 'attach');
  frames(game, 0.1);
  return done;
}

const slide = (game: Game, piece: PieceName, value: number) =>
  game.stations.slideByHand(at(PIECES[piece]), 'slide', value);
const draw = (game: Game, degrees: number) =>
  game.stations.slideByHand(at(PIECES.bob), 'draw', degrees);
const letGo = (game: Game) => game.stations.letGo(at(PIECES.bob), 'draw');

/** The protractor turned to its true zero (it starts 4° off, 0.5° a turn) and the gate aligned. */
function adjust(game: Game): void {
  for (let i = 0; i < 8; i++) expect(act(game, at(PIECES.protractor), 'turn-down')).toBe(true);
  expect(slide(game, 'gate', 0)).toBe(true);
}

/** Phase N8b: the light gate's lead plugged into the timer (its finishing action, E at it). */
function plugGate(game: Game): void {
  placePlayer(game, AT_FRAME);
  frames(game, 0.1);
  expect(act(game, at(PIECES.timer), 'finish'), 'the gate lead').toBe(true);
}

/** Every piece fitted (the sensor if asked), L set to 1 m, adjusted unless asked not to be. */
async function assembled(
  options: { sensor?: boolean; adjusted?: boolean; unplugged?: boolean; launcher?: boolean } = {},
  storage?: MemorySaveStorage,
) {
  // The launcher on the floor where it stood before Phase N7b (now kept on the deep shelves).
  const booted = await lab(storage, undefined, options.launcher === true ? [LAUNCHER] : []);
  for (const piece of ASSEMBLY) expect(fit(booted.game, piece), piece).toBe(true);
  if (options.unplugged !== true) plugGate(booted.game);
  if (options.sensor) expect(fit(booted.game, 'sensor')).toBe(true);
  expect(slide(booted.game, 'string', 1)).toBe(true);
  if (options.adjusted !== false) adjust(booted.game);
  placePlayer(booted.game, AT_FRAME);
  return booted;
}

describe('pendulum by hand: assembly', () => {
  it('starts unassembled at a work position: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of ['desk', 'dial-length', 'button-run', 'display', 'monitor']) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe("First fit the boss and clamp under the frame's beam.");
    expect(v.assembled).toEqual(['frame']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    expect(v.session.parameters).toEqual({ length: 1, angle: 10, gravity: 9.81, resolution: 0.01 });
    // Each piece on its shelf, in stock: no entity yet. Its light gate and timer in the slots every
    // station's share (Phase N3: interchangeable), B1 and A1.
    const shelves = Object.values(PIECES).map((piece) => {
      expect(game.world.entity(at(piece)), piece).toBeUndefined();
      expect(game.stock.isStored(at(piece)), piece).toBe(true);
      return game.stock.slotOf(at(piece))?.shelf.id;
    });
    expect(shelves).toEqual(['B2', 'B2', 'B3', 'C4', 'A2', 'B1', 'A1', 'A3']);
    // Hung by hand, nothing is drawn yet: no rod, no bob, no protractor on the frame.
    expect(game.stations.swingShown(PENDULUM)).toBe(false);
    expect(game.stations.mountTurn(PENDULUM, 'protractor')).toBeNull();
  });

  it('fits each piece where its step puts it, in order; out of order it is refused with the reason', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'chuck')).toBe(false);
    expect(blocked.at(-1)).toBe("First fit the boss and clamp under the frame's beam.");
    expect(game.interaction.heldId).toBe(at(PIECES.chuck)); // still in the hand
    // Put down on the floor where the desk stood (held there, let go).
    placePlayer(game, AT_BENCH);
    lookAt(game, [25.1, 0.4, -2.9]);
    frames(game, 0.5);
    game.interaction.drop();
    frames(game, 0.5);
    for (const piece of ASSEMBLY) {
      expect(fit(game, piece), piece).toBe(true);
    }
    // The chain ends at the frame's pivot: the chuck holds the string's top there.
    const chuck = game.world.entity(at(PIECES.chuck))!;
    const top = rotate(chuck.pose.rotation, [0, -0.04, 0], [0, 0, 0]);
    close(
      [0, 1, 2].map((i) => (chuck.pose.position[i] ?? 0) + (top[i] ?? 0)),
      PIVOT,
    );
    // The string and bob are drawn by the frame from the session: hidden, posed on the swing.
    expect(game.entityStates.get(at(PIECES.bob), 'drawn')).toBe(true);
    expect(game.stations.swingShown(PENDULUM)).toBe(true);
    close(position(game, 'bob'), [PIVOT[0], PIVOT[1] - 1, PIVOT[2]]);
    // The light gate stands at the bob's lowest point, 0.12 m off the vertical until aligned.
    close(position(game, 'gate'), [PIVOT[0], PIVOT[1] - 1 - GATE_DROP, PIVOT[2] + 0.12]);
    expect(game.stations.mountTurn(PENDULUM, 'protractor')).toBe(4);
    // Taken off: refused while something is fitted on it; its step is to do again.
    expect(act(game, at(PIECES.string), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Pendulum bob off it first.');
    expect(act(game, at(PIECES.bob), 'detach')).toBe(true);
    frames(game, 0.1);
    expect(game.interaction.heldId).toBe(at(PIECES.bob));
    expect(game.entityStates.get(PENDULUM, 'setup.bob')).toBe(false);
    expect(view(game).runBlock).toBe('Hang the bob on the string first.');
    expect(game.stations.swingShown(PENDULUM)).toBe(false);
  });

  it("sets L by sliding the string on the scale, snapped to the model's 0.25 m steps; the gate follows", async () => {
    const { game, blocked } = await lab();
    for (const piece of ['clamp', 'chuck', 'string'] as const) fit(game, piece);
    expect(slide(game, 'string', 2)).toBe(false); // the length is set with the bob hung
    expect(blocked.at(-1)).toBe('Hang the bob on the string first.');
    for (const piece of ['bob', 'gate'] as const) fit(game, piece);
    expect(slide(game, 'string', 1.37)).toBe(true);
    frames(game, H);
    expect(session(game).parameters.length).toBe(1.25);
    expect(game.entityStates.get(PENDULUM, 'param.length')).toBe(1.25);
    expect(game.entityStates.get(PENDULUM, 'setup.length')).toBe(true);
    expect(view(game).checklist[2]?.done).toBe(true); // "set the length"
    close(position(game, 'bob'), [PIVOT[0], PIVOT[1] - 1.25, PIVOT[2]]);
    expect(position(game, 'gate')[1]).toBeCloseTo(PIVOT[1] - 1.25 - GATE_DROP, 9);
    expect(slide(game, 'string', 9)).toBe(true); // past the scale: its end
    expect(session(game).parameters.length).toBe(3);
  });

  it('a reading needs its instrument: the timer reads the period; the rotary sensor every graph', async () => {
    const { game } = await assembled();
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual(['period-small-angle', 'period']);
    expect([...offered.graphs]).toEqual([]);
    expect(fit(game, 'sensor')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.results]).toEqual([
      'period-small-angle',
      'period',
      'amplitude',
      'max-speed',
      'energy',
    ]);
    expect([...offered.graphs]).toEqual([
      'angle-time',
      'angular-velocity-time',
      'phase',
      'energy-time',
    ]);
  });

  it("turns the timer's range switch through d's presets, round past the last", async () => {
    const { game } = await assembled();
    expect(act(game, at(PIECES.timer), 'turn-up')).toBe(true);
    expect(session(game).parameters.resolution).toBe(0.1);
    expect(act(game, at(PIECES.timer), 'turn-up')).toBe(true);
    expect(session(game).parameters.resolution).toBe(0.001);
    expect(game.entityStates.get(PENDULUM, 'param.resolution')).toBe(0.001);
  });
});

describe('pendulum by hand: the run', () => {
  it('RUN is letting go of the bob drawn to its mark: the model angle drawn, the period exact', async () => {
    const { game } = await assembled({ sensor: true });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(view(game).runBlock).toBeNull();
    expect(game.stations.bobAngle(PENDULUM)).toBe(0); // hanging, not drawn
    expect(draw(game, 31.7)).toBe(true);
    expect(session(game).parameters.angle).toBe(30); // the protractor's 5° marks
    expect(game.stations.bobAngle(PENDULUM)).toBeCloseTo(30 * DEG, 12);
    frames(game, 0.1);
    close(position(game, 'bob'), [
      PIVOT[0],
      PIVOT[1] - Math.cos(30 * DEG),
      PIVOT[2] + Math.sin(30 * DEG),
    ]);
    const { driven } = game.physics.stats();
    letGo(game);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toEqual({
      length: 1,
      angle: 30,
      gravity: 9.81,
      resolution: 0.01,
      mass: 0.5,
      omega0: 0,
      // Phase N8b: the frame as set up — the protractor zeroed, the gate under the pivot, its lead in.
      angleOffset: 0,
      gateOffset: 0,
      gateLead: 1,
    });
    expect(run.flags).toEqual([]);
    let swung = 0;
    for (let i = 0; i < 1000 && session(game).state === 'running'; i++) {
      game.update(H);
      const theta = run.value('theta');
      expect(game.stations.bobAngle(PENDULUM)).toBe(theta); // one source of truth
      close(position(game, 'bob'), [
        PIVOT[0],
        PIVOT[1] - Math.cos(theta),
        PIVOT[2] + Math.sin(theta),
      ]);
      swung = Math.min(swung, theta);
    }
    expect(swung).toBeCloseTo(-30 * DEG, 4); // it swung to the far side
    expect(game.physics.stats().driven).toBe(driven); // Rapier never moved the bob
    const T = exactPeriod(1, 30, 9.81);
    expect(session(game).state).toBe('completed');
    expect(completed).toHaveLength(1);
    expect(completed[0]?.results.period).toBeCloseTo(T, 7);
    expect(completed[0]?.results['period-small-angle']).toBeCloseTo(T, 7);
    expect(run.theory()?.smallAnglePeriod).toBeCloseTo(2 * Math.PI * Math.sqrt(1 / 9.81), 12);
    expect(game.stations.bobAngle(PENDULUM)).toBeCloseTo(30 * DEG, 7); // back at release
    expect(view(game).checklist[3]?.done).toBe(true);
    expect(game.state.progression.completedExperiments).toContain('pendulum');
  });

  it('letting go at 0° does nothing; no RUN button; catching stops it, steadying resets it', async () => {
    const { game, blocked } = await assembled();
    expect(draw(game, 1)).toBe(true); // nearest mark: 0°
    letGo(game);
    expect(session(game).state).toBe('configured');
    game.events.publish('ExperimentCommand', { stationId: PENDULUM, command: 'run' });
    expect(blocked.at(-1)).toBe('This run starts when you let go of the Bob.');
    expect(session(game).state).toBe('configured');
    draw(game, 10);
    letGo(game);
    frames(game, 0.4);
    expect(act(game, at(PIECES.bob), 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
    const frozen = game.stations.bobAngle(PENDULUM);
    const samples = session(game).run?.sampleCount ?? 0;
    frames(game, 0.5);
    expect(game.stations.bobAngle(PENDULUM)).toBe(frozen);
    expect(session(game).run?.sampleCount).toBe(samples); // the data so far is kept
    expect(session(game).run?.results).toBeNull();
    expect(act(game, at(PIECES.bob), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(session(game).run).toBeNull();
    expect(game.stations.bobAngle(PENDULUM)).toBe(0); // hanging still
    expect(view(game).checklist[5]?.done).toBe(true);
    // Taking hold of it after a run steadies it first.
    draw(game, 20);
    letGo(game);
    runUntilDone(game);
    expect(draw(game, 15)).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(session(game).history).toHaveLength(2);
  });

  it('adjustments never stop RUN: off, the run goes, is noticed, flagged in its record and CSV', async () => {
    const { game, notices } = await assembled({ adjusted: false });
    expect(view(game).runBlock).toBeNull();
    expect(view(game).notices).toHaveLength(2);
    expect(view(game).setup.find((s) => s.step.id === 'zero')?.done).toBe(false);
    draw(game, 20);
    letGo(game);
    expect(session(game).state).toBe('running');
    expect(notices).toEqual([
      'The protractor is not zeroed on the hanging string: the bob drawn to θ₀ read on it was let go at θ₀ plus the protractor’s offset — the swing’s real release angle.',
      'The light gate is not at the lowest point: the bob cut its beam aside of the bottom, so the half swings it timed are unequal and the period worked out from them is off.',
    ]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['zero', 'gate-align']);
    expect(Object.isFrozen(off.flags)).toBe(true);
    const csv = runCsv(off);
    expect(csv).toContain('# Flags: zero;gate-align (adjustments off when it ran;');
    expect(csv).toContain('# Flag zero: The protractor is not zeroed');
    // Phase N8b: it ran as it stood — let go at 20° read on a protractor 4° off (24° really),
    // timed by a gate 0.12 m aside of the bottom: the theory is the real swing's, the period the
    // gate gave is off it (unequal half swings), each from the run.
    expect(off.theory()?.period).toBeCloseTo(exactPeriod(1, 24, 9.81), 7);
    expect(Math.abs((off.results?.period ?? 0) - exactPeriod(1, 24, 9.81))).toBeGreaterThan(0.005);
    expect(csv).toContain('the run went as the apparatus stood');
    act(game, at(PIECES.bob), 'steady');
    adjust(game);
    expect(view(game).notices).toEqual([]);
    expect(view(game).setup.find((s) => s.step.id === 'zero')?.done).toBe(true);
    draw(game, 20);
    letGo(game);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    expect(runCsv(on)).toContain('# Flags: none');
    expect(on.results?.period).toBeCloseTo(exactPeriod(1, 20, 9.81), 7);
    expect(notices).toHaveLength(2);
  });

  it('g is the Simulation tab’s only (D6): simulate() sets it; no hand, no set command', async () => {
    const { game, blocked } = await assembled();
    game.events.publish('ExperimentCommand', {
      stationId: PENDULUM,
      command: 'set',
      parameter: 'gravity',
      value: 1.62,
    });
    expect(blocked.at(-1)).toBe('Do this with the apparatus itself.');
    expect(game.stations.simulate(PENDULUM, 'length', 2)).toBe(
      'Only what no real lab can set is set as a simulation.',
    );
    expect(game.stations.simulate(PENDULUM, 'gravity', 1.62)).toBeNull();
    expect(session(game).parameters.gravity).toBe(1.62);
    expect(game.stations.simulate(PENDULUM, 'gravity', 5)).toBe('g cannot be set to 5 m/s².');
  });

  it('swings the same at any frame rate: samples, results, end state, real-time pace', async () => {
    // L 0.5 m, θ₀ 40°, Earth: three periods ≈ 4.4 s. main.ts caps a frame at 0.1 s, so 10 fps is
    // the slowest real-time rate; 300 Hz is the project's laptop display.
    const rates: [string, number[]][] = [
      ...[300, 60, 20, 10].map((fps): [string, number[]] => [`${fps} fps`, [1 / fps]]),
      ['jittery', [1 / 144, 0.1, 1 / 60, 0.0371, 1 / 300, 0.08]],
    ];
    const T = exactPeriod(0.5, 40, 9.81);
    const runs = [];
    for (const [name, pattern] of rates) {
      const { game } = await assembled({ sensor: true });
      slide(game, 'string', 0.5);
      draw(game, 40);
      letGo(game);
      const run = session(game).run!;
      let elapsed = 0;
      for (let i = 0; session(game).state === 'running' && i < 5000; i++) {
        const dt = pattern[i % pattern.length] ?? H;
        game.update(dt);
        elapsed += dt;
      }
      expect(session(game).state, name).toBe('completed');
      const count = run.sampleCount;
      runs.push({
        name,
        elapsed,
        longest: Math.max(...pattern),
        results: run.results,
        samples: [run.sampleTimes, ...run.sampleValues].map((s) =>
          Array.from(s.subarray(0, count)),
        ),
        final: ['theta', 'omega', 'clock', 'crossings', 'turns', 'period'].map((v) => run.value(v)),
      });
      game.dispose();
    }
    const [reference] = runs;
    for (const r of runs) {
      expect(r.samples, r.name).toEqual(reference?.samples);
      expect(r.results, r.name).toEqual(reference?.results);
      expect(r.final, r.name).toEqual(reference?.final);
      expect(r.elapsed, r.name).toBeGreaterThanOrEqual(3 * T - 1e-9);
      expect(r.elapsed - r.longest, r.name).toBeLessThan(3 * T);
    }
    expect(reference?.results?.period).toBeCloseTo(T, 7);
  }, 30_000); // five pendulums assembled by hand: about 6 s alone, past 5 s in a full run

  it('Continue: the assembly and settings come back fitted, runs do not; RUN beside a loaded launcher', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ sensor: true, launcher: true }, storage);
    slide(game, 'string', 1.25);
    draw(game, 20);
    letGo(game);
    frames(game, 2);
    placePlayer(game, [-2.1, 0, 6.75] as Vec3);
    expect(act(game, 'physics-lab/ball-1', 'grab')).toBe(true);
    expect(act(game, LAUNCHER, 'load')).toBe(true);
    // Stepped up to the launcher with the ball, then both hands seat it in the barrel.
    for (let i = 0; i < 60 && game.actions.current; i++) frames(game, 0.1);
    expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe('physics-lab/ball-1');
    placePlayer(game, AT_FRAME);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    expect(again.systems.statuses().filter((s) => s.status === 'failed')).toEqual([]);
    expect(again.stations.activeStation()?.id).toBe(PENDULUM);
    const s = session(again);
    expect(s.parameters).toEqual({ length: 1.25, angle: 20, gravity: 9.81, resolution: 0.01 });
    expect(s.state).toBe('configured');
    expect(s.run).toBeNull();
    expect(view(again).assembled).toEqual([
      'frame',
      'boss-clamp',
      'chuck',
      'string',
      'bob',
      'protractor',
      'light-gate',
      'timer',
      'rotary-sensor',
    ]);
    expect(view(again).notices).toEqual([]); // the adjustments were saved with their pieces
    close(position(again, 'bob'), [PIVOT[0], PIVOT[1] - 1.25, PIVOT[2]]);
    expect(again.stations.bobAngle(PENDULUM)).toBe(0);
    again.stations.slideByHand(at(PIECES.bob), 'draw', 20);
    again.stations.letGo(at(PIECES.bob), 'draw');
    expect(act(again, LAUNCHER, 'trigger')).toBe(true); // the launcher's cord (Phase N3)
    frames(again, 8);
    expect(session(again).state).toBe('completed');
    expect(again.stations.view(LAUNCHER)?.session.state).toBe('completed');
  });

  // Phase N8c: the light gates and timers are interchangeable (N3); the air track's base still in
  // its store (N7a), its gate and timer fitted on the pendulum are adopted by it. Saved and
  // continued, they came back off its frame (unbound: their own station not attached), the
  // pendulum unassembled (pendulum.spec's reload) — now they come back on.
  it("Continue: the air track's light gate and timer, adopted by the pendulum, come back fitted", async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    expect(game.stations.view('physics-lab/newton')).toBeFalsy(); // its base in its store
    for (const piece of ['clamp', 'chuck', 'string', 'bob', 'protractor'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(fit(game, 'gate', 0, 'physics-lab/newton-gate-a')).toBe(true);
    expect(fit(game, 'timer', 0, 'physics-lab/newton-timer')).toBe(true);
    const fitted = [
      'frame',
      'boss-clamp',
      'chuck',
      'string',
      'bob',
      'protractor',
      'light-gate',
      'timer',
    ];
    expect(view(game).assembled).toEqual(fitted);
    placePlayer(game, AT_FRAME);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    expect(view(again).assembled).toEqual(fitted);
    expect(again.entityStates.get('physics-lab/newton-gate-a', 'mount')).toBe(`${PENDULUM}/gate`);
    expect(again.stations.slideValue('physics-lab/newton-gate-a', 'slide')).toBeCloseTo(0.12, 9);
    again.dispose();
  });

  it('leaving the scene stops a run but keeps its data and the configuration', async () => {
    const { game } = await assembled();
    game.stations.simulate(PENDULUM, 'gravity', 1.62);
    draw(game, 10);
    letGo(game);
    frames(game, 0.5);
    await game.scenes.load('simlab-hub');
    await game.scenes.load('physics-lab');
    expect(session(game).state).toBe('stopped');
    expect(session(game).run?.sampleCount).toBeGreaterThan(40);
    expect(session(game).parameters.gravity).toBe(1.62);
    expect(act(game, at(PIECES.bob), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
  });

  it('refuses a swing the frame cannot hold when let go: too wide, too long, over the top', async () => {
    // The shipped frame (pivot 3.6 m up, mid-corner) and ranges never reach these limits, so this
    // frame is lower (pivot 2 m), 1 m from the south wall it swings towards, and θ₀ may go to 180°.
    const content = oldPhysicsHall();
    const items = content.items as { id: string; pendulum?: { pivot: number[] } }[];
    items.find((i) => i.id === 'pendulum-stand')!.pendulum!.pivot = [0, 2, 0];
    const rooms = content.rooms as { id: string; placements: { id: string; position: Vec3 }[] }[];
    rooms.find((r) => r.id === BAY)!.placements.find((p) => p.id === 'pendulum')!.position = [
      29.6, 0, 2,
    ];
    const experiments = content.experiments as { id: string; parameters: { max: number }[] }[];
    experiments.find((e) => e.id === 'pendulum')!.parameters[1]!.max = 180;
    const { game, blocked } = await lab(undefined, content);
    for (const piece of ASSEMBLY) fit(game, piece);
    slide(game, 'string', 1);
    adjust(game); // the protractor zeroed: 60° read is 60° (Phase N8b)
    draw(game, 60);
    const wide =
      'Too wide: the bob would swing 0.9 m out, beyond the 0.7 m free on each side. ' +
      'Shorten L or lower θ₀.';
    expect(view(game).runBlock).toBe(wide);
    letGo(game);
    expect(blocked.at(-1)).toBe(wide);
    expect(session(game).state).toBe('configured');
    expect(game.stations.bobAngle(PENDULUM)).toBe(0); // let go of a refused swing, it hangs
    slide(game, 'string', 2);
    expect(view(game).runBlock).toBe(
      'Too long: the bob would hit the floor. This stand takes L up to 1.89 m.',
    );
    draw(game, 180);
    expect(view(game).runBlock).toBe('It would swing over the top: lower θ₀.');
    letGo(game);
    expect(session(game).run).toBeNull();
    expect(swingLength(session(game))).toBe(2);
  });
});

describe('pendulum by hand: the hand slides (HandleSystem)', () => {
  it('drags the bob aside with the left button and lets go: RUN', async () => {
    const { game } = await assembled();
    const bob = position(game, 'bob');
    lookAt(game, [bob[0], bob[1] + 0.03, bob[2]]); // its upper half, over the gate below it
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(at(PIECES.bob));
    expect(game.interaction.clickAction(at(PIECES.bob))?.label).toBe('Drag the Bob');
    game.input.press('throw');
    frames(game, H);
    expect(game.handles.sliding).toEqual({ entityId: at(PIECES.bob), handleId: 'draw' });
    // Drawn towards the frame's +x (the world's +z) to 20° on the swing.
    lookAt(game, [PIVOT[0], PIVOT[1] - Math.cos(20 * DEG), PIVOT[2] + Math.sin(20 * DEG)]);
    frames(game, 2 * H);
    expect(session(game).parameters.angle).toBe(20);
    expect(session(game).state).toBe('configured');
    game.input.release('throw');
    frames(game, 2 * H);
    expect(game.handles.sliding).toBeNull();
    expect(session(game).state).toBe('running');
    expect(session(game).run?.inputs.angle).toBe(20);
  });

  it('drags the string down the scale to set L', async () => {
    const { game } = await assembled();
    const string = position(game, 'string');
    lookAt(game, [string[0], string[1] + 0.05, string[2]]);
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(at(PIECES.string));
    game.input.press('throw');
    frames(game, H);
    expect(game.handles.sliding).toEqual({ entityId: at(PIECES.string), handleId: 'slide' });
    lookAt(game, [PIVOT[0], PIVOT[1] - 1.6, PIVOT[2]]);
    frames(game, 2 * H);
    game.input.release('throw');
    frames(game, H);
    expect(session(game).parameters.length).toBeGreaterThan(1.25);
    expect(session(game).state).toBe('configured'); // a slide is no release
  });

  // The frame draws the protractor under its beam (0.21 m below the pivot, 0.09 m behind the swing
  // plane: towards the world's +x); posed on the swing like the string, it was aimed at just above
  // the bob, and looking at it from under it found nothing.
  it('aims at the protractor where the frame draws it, whatever L', async () => {
    const { game } = await assembled();
    const drawnAt: Vec3 = [PIVOT[0] + 0.09, PIVOT[1] - 0.21, PIVOT[2]];
    close(position(game, 'protractor'), drawnAt);
    expect(slide(game, 'string', 1.5)).toBe(true);
    frames(game, 2 * H);
    close(position(game, 'protractor'), drawnAt);
    placePlayer(game, [28.9, 0, -4.9]); // under it, the frame's base beside
    lookAt(game, drawnAt);
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(at(PIECES.protractor));
    expect(act(game, at(PIECES.protractor), 'turn-down')).toBe(true);
    close(position(game, 'protractor'), drawnAt); // a turn about its own centre
  });

  // Phase N8c: the gate's beam 1 cm above the bob's lowest point, its U round the bob's bottom; its
  // aim is the U's arms and bridge (`aimBoxes`), so the bob in its gap is aimed at through it (its
  // whole box, raised so, covered the bob's bottom and the hand could not take it from below).
  it("aims at the bob hanging in the light gate's gap through the gap, the gate by its U", async () => {
    const { game } = await assembled();
    const bob = position(game, 'bob');
    const gate = position(game, 'gate');
    expect(gate[1] + 0.045).toBeCloseTo(bob[1] - 0.06 + 0.01, 9); // the beam through the bob
    placePlayer(game, [PIVOT[0], 0, PIVOT[2] + 1.2]); // along the swing, level with the gap
    lookAt(game, [bob[0], bob[1] - 0.04, bob[2]]); // 2 cm above its lowest point: in the gap
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(at(PIECES.bob));
    lookAt(game, [gate[0], gate[1] - 0.055, gate[2]]); // its bridge, under the bob
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(at(PIECES.gate));
  });

  // Its stand follows the bob (the gate's beam at the bob's lowest point), but its slide's track
  // stayed at the mount's foot, 0.2 m up: aimed at where it is seen, it offered no drag.
  it('drags the light gate where it stands, under the bob, to align it', async () => {
    const { game } = await assembled({ adjusted: false });
    expect(slide(game, 'string', 1.5)).toBe(true);
    frames(game, 2 * H);
    const gate = position(game, 'gate');
    expect(gate[1]).toBeCloseTo(PIVOT[1] - 1.5 - GATE_DROP, 5);
    expect(game.stations.slideValue(at(PIECES.gate), 'slide')).toBeCloseTo(0.12, 9);
    placePlayer(game, AT_FRAME);
    // Phase N8c: its U's bridge, under the bob (its box's centre is the U's gap: aimed through).
    const bridge: Vec3 = [gate[0], gate[1] - 0.055, gate[2]];
    lookAt(game, bridge);
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(at(PIECES.gate));
    expect(game.interaction.clickAction(at(PIECES.gate))?.label).toBe('Drag the Light gate');
    game.input.press('throw');
    frames(game, H);
    expect(game.handles.sliding).toEqual({ entityId: at(PIECES.gate), handleId: 'slide' });
    lookAt(game, [bridge[0], bridge[1], bridge[2] - 0.12]); // its track: the frame's +x, the world's +z
    frames(game, 2 * H);
    game.input.release('throw');
    frames(game, H);
    expect(Math.abs(game.stations.slideValue(at(PIECES.gate), 'slide'))).toBeLessThan(0.01);
  });
});

// Phase N8b: wrong setups run physically wrong — in the run, never as a label.
describe('pendulum by hand: wrong setups run physically wrong (Phase N8b)', () => {
  it('drawn on a protractor not zeroed, the bob is let go at the angle really set', async () => {
    const { game } = await assembled({ adjusted: false });
    expect(slide(game, 'gate', 0)).toBe(true); // only the protractor is off (4°)
    expect(draw(game, 20)).toBe(true);
    expect(session(game).parameters.angle).toBe(20); // as read on the protractor
    // Drawn where it really is: the reading plus the protractor's 4°.
    expect(game.stations.bobAngle(PENDULUM)).toBeCloseTo(24 * DEG, 12);
    letGo(game);
    const run = session(game).run!;
    expect(run.inputs.angleOffset).toBe(4);
    expect(run.value('theta')).toBeCloseTo(24 * DEG, 9);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.results?.period).toBeCloseTo(exactPeriod(1, 24, 9.81), 7);
  });

  it('the clamp and the protractor go on one way only; the gate either way, never across', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'clamp', 2)).toBe(false);
    expect(blocked.at(-1)).toBe('The Boss and clamp goes in one way only: turn it (mouse wheel).');
    expect(fit(game, 'clamp', 0)).toBe(true);
    for (const piece of ['chuck', 'string', 'bob'] as const) expect(fit(game, piece)).toBe(true);
    expect(fit(game, 'gate', 1)).toBe(false);
    expect(fit(game, 'gate', 2)).toBe(true);
    expect(game.stations.fitState(at(PIECES.gate))).toMatchObject({ mistake: null });
  });

  it("with the gate's lead left out of the timer, the period is never timed", async () => {
    const { game } = await assembled({ unplugged: true });
    expect(view(game).notices).toEqual([
      "Still to do on the Digital timer: Plug the light gate's lead into the timer.",
    ]);
    expect(draw(game, 20)).toBe(true);
    letGo(game);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.results?.period).toBe(0);
    expect(record.theory()?.period).toBeCloseTo(exactPeriod(1, 20, 9.81), 7);
  });
});
