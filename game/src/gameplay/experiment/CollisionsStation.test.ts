import { describe, expect, it } from 'vitest';
import { rotate, type Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { analysisRows, fitLine } from '../../simulation/analysis';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The collision air track by hand (Phase N3): its pieces taken from the hall's cabinets and carried
// to the track, fitted where their steps put them — the levelling foot (turned until the track is
// level: an adjustment, never a gate for RUN, D5), the launcher's spring (its notch is u_A), glider
// B at rest, glider A against the launcher with slotted masses added up (m_A) and the bumper chosen
// (e), both light gates and the timer — RUN by letting go of glider A drawn back against the
// launcher. A reading needs its instrument (Q1): the timer reads the gates, the motion sensor logs
// the graphs. Model, inputs and results are the desk station's.

const H = 1 / 60;
const LAB = 'physics-lab';
const at = (id: string) => `${LAB}/${id}`;
const TRACK = at('collision');
/** Where its desk stood, north of the track, facing it. */
const AT_TRACK: Vec3 = [7, 0, -5.1];
const FROM_CABINETS: readonly Vec3[] = [[7, 0, -9.4], AT_TRACK];
const PIECES = {
  foot: 'collision-foot',
  launcher: 'collision-launcher',
  gliderA: 'collision-glider-a',
  gliderB: 'collision-glider-b',
  mass1: 'collision-glider-mass-1',
  mass2: 'collision-glider-mass-2',
  mass3: 'collision-glider-mass-3',
  elastic: 'collision-bumper-elastic',
  spring: 'collision-bumper-spring',
  pad: 'collision-bumper-pad',
  velcro: 'collision-bumper-velcro',
  gate1: 'collision-gate-1',
  gate2: 'collision-gate-2',
  timer: 'collision-timer',
  sensor: 'collision-motion-sensor',
} as const;
type PieceName = keyof typeof PIECES;
const SHELVES: Record<PieceName, string> = {
  foot: 'C1',
  launcher: 'C1',
  gliderA: 'C1',
  gliderB: 'C1',
  mass1: 'C1',
  mass2: 'C1',
  mass3: 'C1',
  elastic: 'C2',
  spring: 'C2',
  pad: 'C2',
  velcro: 'C2',
  gate1: 'B1',
  gate2: 'B1',
  timer: 'A1',
  sensor: 'A3',
};
const ASSEMBLY: readonly PieceName[] = [
  'foot',
  'launcher',
  'gliderB',
  'gliderA',
  'elastic',
  'gate1',
  'gate2',
  'timer',
];
const LEVEL_NOTICE =
  'The track is not level: the slope pulled both gliders along the track with g·sin θ, even glider B at rest, so their speeds changed and the momentum after the impact is not the momentum before (the slope is a force from outside).';
/** Phase N8d: sin θ of the track per degree of its levelling foot (0.25 mm a quarter turn, 1.4 m). */
const TILT_PER_DEGREE = 0.000001984;
/** The pieces fitted in detail (their steps' `fit`) and their sockets on the track. */
const DETAILED: Partial<Record<PieceName, string>> = {
  gliderA: 'glider-a',
  gliderB: 'glider-b',
  gate1: 'gate-1',
  gate2: 'gate-2',
  timer: 'timer',
};

/** Relative closeness, for values from 1e-5 to 1e3. */
const near = (a: number | undefined, b: number | undefined, rel = 1e-6) =>
  a !== undefined && b !== undefined && Math.abs(a - b) <= rel * Math.max(1e-3, Math.abs(b));
const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(TRACK);
  if (station?.kind !== 'bench') throw new Error(`${TRACK} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};
const id = (piece: PieceName) => at(PIECES[piece]);
const position = (game: Game, piece: PieceName): Vec3 => [
  ...game.world.entity(id(piece))!.pose.position,
];
const close = (a: readonly number[], b: readonly number[], digits = 5) =>
  a.forEach((v, i) => expect(v, `component ${i}`).toBeCloseTo(b[i] ?? NaN, digits));

/**
 * Where a glider's centre is at `x` m along the track from the launcher's face (the item's
 * `bench.top`), 0.135 m above the track's base, written out independently.
 */
function onTrack(game: Game, x: number): Vec3 {
  const track = game.world.entity(TRACK)!;
  const [tx] = track.item.bench!.top;
  const local: Vec3 = [tx + x, -track.item.visual.size[1] / 2 + 0.135, 0];
  const turned = rotate(track.pose.rotation, local, [0, 0, 0]);
  return [0, 1, 2].map((i) => (track.pose.position[i] ?? 0) + (turned[i] ?? 0)) as Vec3;
}

/** New game, then the developer jump to the Physics Lab (setup only: entry paths are tested elsewhere). */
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

/** Takes a piece from its shelf and carries it to the track, or off the floor by the track. */
function take(game: Game, piece: PieceName): void {
  if (game.interaction.heldId === id(piece)) return; // still in hand (a fit refused)
  if (game.stock.isStored(id(piece))) {
    takeFromShelf(game, id(piece));
    // Straight back from the cabinet first, clear of its open doors, then to the track.
    walk(game, [[game.state.player.position[0], 0, -9.4], ...FROM_CABINETS]);
  } else {
    placePlayer(game, AT_TRACK);
    frames(game, 0.1);
    expect(act(game, id(piece), 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id(piece));
  frames(game, 0.1);
}

/** Takes a piece and fits it, aimed at the track (its step decides where it goes): true if done. */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  placePlayer(game, AT_TRACK);
  frames(game, 0.1);
  const socket = DETAILED[piece];
  if (socket) {
    // Phase N8d: aimed at its own socket and squared to the track (the right way round).
    aimAtMount(game, TRACK, socket);
    turnHeldTo(game, TRACK, quarter);
    aimAtMount(game, TRACK, socket);
  }
  const done = act(game, TRACK, 'attach');
  frames(game, 0.1);
  return done;
}

/**
 * Phase N8d: both gates' leads plugged into the timer (its finishing actions, E at it in order):
 * each into its own socket, or (`wrong`) the other gate's (G).
 */
function plugLeads(game: Game, wrong: { one?: boolean; two?: boolean } = {}): void {
  placePlayer(game, AT_TRACK);
  frames(game, 0.1);
  expect(act(game, id('timer'), wrong.one ? 'finish-wrong' : 'finish'), 'gate 1 lead').toBe(true);
  expect(act(game, id('timer'), wrong.two ? 'finish-wrong' : 'finish'), 'gate 2 lead').toBe(true);
}

/** Puts what is in the hands down on the floor beside where the desk stood. */
function putDown(game: Game): void {
  placePlayer(game, AT_TRACK);
  lookAt(game, [6.4, 0.3, -5.6]);
  frames(game, 0.3);
  game.interaction.drop();
  frames(game, 0.5);
  expect(game.interaction.heldId, 'put down').toBeNull();
}

const drawBack = (game: Game, value: number) =>
  game.stations.slideByHand(id('gliderA'), 'draw', value);
const letGo = (game: Game) => game.stations.letGo(id('gliderA'), 'draw');
/** Drawn back against the launcher (its start, 0.15 m) and let go: RUN. */
const release = (game: Game) => {
  expect(drawBack(game, 0.15)).toBe(true);
  letGo(game);
};
/** The track levelled: its foot starts 360° off, 90° a turn. */
const level = (game: Game) => {
  for (let i = 0; i < 4; i++) expect(act(game, id('foot'), 'turn-down')).toBe(true);
};
/** The launcher's notch turned up (E) or down (F) `times`. */
const notch = (game: Game, times: number) => {
  for (let i = 0; i < Math.abs(times); i++) {
    expect(act(game, id('launcher'), times > 0 ? 'turn-up' : 'turn-down')).toBe(true);
  }
};

/** Every gating piece fitted (and those asked), levelled unless asked not to be. */
async function assembled(
  options: {
    extra?: readonly PieceName[];
    levelled?: boolean;
    /** Phase N8d: the gates' leads left out of the timer. */
    unplugged?: boolean;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  for (const piece of [...ASSEMBLY, ...(options.extra ?? [])]) {
    expect(fit(booted.game, piece), piece).toBe(true);
  }
  if (options.unplugged !== true) plugLeads(booted.game);
  if (options.levelled !== false) level(booted.game);
  placePlayer(booted.game, AT_TRACK);
  return booted;
}

/** The one-dimensional collision written out: momentum kept, e the ratio of separation speeds. */
function closedForm(mA: number, mB: number, u: number, e: number) {
  const vA = ((mA - e * mB) * u) / (mA + mB);
  const vB = ((1 + e) * mA * u) / (mA + mB);
  const before = 0.5 * mA * u * u;
  const after = 0.5 * mA * vA * vA + 0.5 * mB * vB * vB;
  return { vA, vB, p: mA * u, kineticPercent: (100 * after) / before };
}

describe('collision air track by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'collision-desk',
      'collision-dial-mass',
      'collision-dial-speed',
      'collision-dial-bumpers',
      'collision-dial-timer',
      'collision-run',
      'collision-stop',
      'collision-reset',
      'collision-display',
      'collision-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.model).toBe('air-track');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First screw the levelling foot in under the track’s near end.');
    expect(v.assembled).toEqual(['track']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    expect(v.session.parameters).toEqual({
      massA: 0.3,
      speed: 0.3,
      restitution: 1,
      timerResolution: 0.001,
    });
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(SHELVES[name]);
    }
    for (const piece of ['glider-a', 'glider-b', 'bumper', 'gate-1', 'gate-2', 'timer']) {
      expect(v.pose.piece?.(piece).fitted, piece).toBe(false);
    }
  });

  it('fits each piece where its step puts it; out of order it is refused with the reason', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'elastic')).toBe(false);
    expect(blocked.at(-1)).toBe('First set glider A on the track against the launcher.');
    putDown(game);
    for (const piece of ASSEMBLY) expect(fit(game, piece), piece).toBe(true);
    expect(view(game).runBlock).toBeNull();
    expect(view(game).assembled).toEqual([
      'track',
      'foot',
      'launcher',
      'glider-a',
      'glider-b',
      'bumper',
      'gate-1',
      'gate-2',
      'timer',
    ]);
    expect(session(game).parameters.massA).toBe(0.2); // glider A alone
    // Glider A against the launcher, glider B at its mark: drawn by the track (hidden).
    close(position(game, 'gliderA'), onTrack(game, 0.15));
    close(position(game, 'gliderB'), onTrack(game, 0.8));
    expect(game.entityStates.get(id('gliderA'), 'drawn')).toBe(true);
    expect(act(game, id('gliderA'), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Elastic bumper (e = 1) off it first.');
  });

  it('a reading needs its instrument: the timer with both gates; the motion sensor for the graphs', async () => {
    const { game } = await assembled();
    const definition = view(game).definition;
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual(definition.results.map((r) => r.id));
    expect([...offered.graphs]).toEqual([]);
    expect(fit(game, 'sensor')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.graphs]).toEqual(definition.graphs.map((g) => g.id));
    expect(act(game, id('gate2'), 'detach')).toBe(true);
    expect([...view(game).offered!.results]).toEqual([]);
  });

  it("turns the launcher's notch through u_A, round past the last; masses add up on glider A", async () => {
    const { game, blocked } = await assembled();
    const p = () => session(game).parameters;
    notch(game, 1);
    expect(p().speed).toBe(0.4);
    notch(game, 2); // 0.5, then round to 0.2
    expect(p().speed).toBe(0.2);
    expect(game.entityStates.get(TRACK, 'param.speed')).toBe(0.2);
    expect(
      view(game).checklist.find((s) => s.instruction.startsWith('Turn the launcher'))?.done,
    ).toBe(true);
    for (const [mass, total] of [
      ['mass1', 0.3],
      ['mass2', 0.4],
      ['mass3', 0.5],
    ] as const) {
      expect(fit(game, mass), mass).toBe(true);
      expect(p().massA).toBe(total);
    }
    // Neither glider turns a setting; the bumper is a choice, not a knob.
    expect(game.entityStates.get(id('gliderA'), 'turnable')).toBe(false);
    expect(game.entityStates.get(id('elastic'), 'turnable')).toBe(false);
    expect(blocked).toEqual([]);
  });

  it('the bumper fitted is e; taken off, the run waits for one', async () => {
    const { game } = await assembled();
    const e = () => session(game).parameters.restitution;
    expect(e()).toBe(1);
    let fitted: PieceName = 'elastic';
    for (const [bumper, value] of [
      ['spring', 0.9],
      ['pad', 0.5],
      ['velcro', 0],
    ] as const) {
      expect(act(game, id(fitted), 'detach'), fitted).toBe(true);
      putDown(game);
      expect(fit(game, bumper), bumper).toBe(true);
      expect(e()).toBe(value);
      fitted = bumper;
    }
    expect(act(game, id('velcro'), 'detach')).toBe(true);
    expect(e()).toBe(1); // no bumper chosen: back to its default
    expect(view(game).runBlock).toBe('Fit a bumper on glider A’s front first.');
  });
});

describe('collision air track by hand: the run', () => {
  it('RUN is letting go of glider A: elastic onto B at rest, momentum and kinetic energy kept', async () => {
    const { game } = await assembled({ extra: ['mass1', 'mass2'] });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(act(game, at('collision-instructions'), 'inspect')).toBe(true);
    const { driven } = game.physics.stats();
    release(game);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({ massA: 0.4, speed: 0.3, restitution: 1, massB: 0.3 });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(H);
      const x = run.value('positionA');
      expect(pose.sample.positionA).toBe(x); // the rig and glider A read the run's position
      expect(game.stations.slideValue(id('gliderA'), 'draw')).toBe(
        Math.min(1.4, Math.max(0.15, x)),
      );
      close(position(game, 'gliderA'), onTrack(game, Math.min(1.4, Math.max(0.15, x))), 9);
    }
    expect(game.physics.stats().driven).toBe(driven); // Rapier never moved a glider
    expect(session(game).state).toBe('completed');
    const r = completed[0]!.results;
    const [mA, mB, u] = [0.4, 0.3, 0.3];
    // Elastic: vA′ = (mA − mB)/(mA + mB)·u, vB′ = 2mA/(mA + mB)·u; momentum and Eₖ kept.
    expect(r.velocityA).toBeCloseTo(((mA - mB) / (mA + mB)) * u, 9);
    expect(r.velocityB).toBeCloseTo(((2 * mA) / (mA + mB)) * u, 9);
    expect(r.momentumBefore).toBeCloseTo(mA * u, 12);
    expect(r.momentumAfter).toBeCloseTo(mA * u, 9);
    expect(r.kineticPercent).toBeCloseTo(100, 6);
    expect(r.gateTimeA).toBeCloseTo(0.1 / u, 9); // A's card through gate 1 before the impact
    const theory = session(game).history[0]!.theory()!;
    for (const res of view(game).definition.results) {
      if (res.theory) expect(near(r[res.id], theory[res.theory]), res.id).toBe(true);
    }
    expect(game.state.progression.completedExperiments).toEqual(['collisions']);
    expect(act(game, id('timer'), 'view-results')).toBe(true);
    expect(act(game, id('gliderA'), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(session(game).history).toHaveLength(1);
  });

  it('with each bumper: e as the closed form says; Velcro sticks them together', async () => {
    const { game } = await assembled();
    let fitted: PieceName = 'elastic';
    for (const [bumper, e] of [
      ['elastic', 1],
      ['spring', 0.9],
      ['pad', 0.5],
      ['velcro', 0],
    ] as const) {
      if (bumper !== fitted) {
        expect(act(game, id(fitted), 'detach')).toBe(true);
        putDown(game);
        expect(fit(game, bumper)).toBe(true);
        fitted = bumper;
      }
      release(game);
      runUntilDone(game);
      const r = session(game).history.at(-1)!.results!;
      const want = closedForm(0.2, 0.3, 0.3, e);
      expect(r.velocityA, bumper).toBeCloseTo(want.vA, 9);
      expect(r.velocityB, bumper).toBeCloseTo(want.vB, 9);
      expect(r.momentumAfter, bumper).toBeCloseTo(want.p, 9);
      expect(r.kineticPercent, bumper).toBeCloseTo(want.kineticPercent, 6);
      expect(act(game, id('gliderA'), 'steady')).toBe(true);
    }
    const [velcro] = session(game).history.slice(-1);
    expect(velcro!.results!.velocityA).toBeCloseTo(velcro!.results!.velocityB!, 9);
  });

  it('let go away from the launcher it stays; catching stops the run', async () => {
    const { game, blocked } = await assembled();
    game.events.publish('ExperimentCommand', { stationId: TRACK, command: 'run' });
    expect(blocked.at(-1)).toBe('This run starts when you let go of the Glider A.');
    expect(drawBack(game, 0.4)).toBe(true);
    letGo(game);
    expect(blocked.at(-1)).toBe('Draw the glider a back to its start, then let go.');
    expect(session(game).state).toBe('configured');
    release(game);
    frames(game, 0.5);
    expect(act(game, id('gliderA'), 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(session(game).run?.results).toBeNull();
  });

  it('a track not levelled never stops RUN: the run goes, is noticed, flagged in its record and CSV', async () => {
    const { game, notices } = await assembled({ levelled: false });
    expect(view(game).runBlock).toBeNull();
    expect(view(game).notices).toEqual([LEVEL_NOTICE]);
    release(game);
    expect(notices).toEqual([LEVEL_NOTICE]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['level']);
    expect(runCsv(off)).toContain('# Flags: level (adjustments off when it ran;');
    act(game, id('gliderA'), 'steady');
    level(game);
    expect(view(game).notices).toEqual([]);
    release(game);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    // Phase N8d: the slope really pulled the gliders, so the readings differ — each as it stood.
    expect(on.results?.momentumAfter).toBeCloseTo(0.2 * 0.3, 9);
    expect(off.results?.momentumAfter).not.toBeCloseTo(0.2 * 0.3, 3);
  });

  it('p′ against p has slope 1 with one bumper, u_A changed by its notch between runs', async () => {
    const { game } = await assembled({ extra: ['mass1'] });
    for (let k = 0; k < 3; k++) {
      release(game);
      runUntilDone(game);
      expect(act(game, id('gliderA'), 'steady')).toBe(true);
      notch(game, 1);
    }
    const { definition, history } = session(game);
    expect(history.map((h) => h.inputs.speed)).toEqual([0.3, 0.4, 0.5]);
    const analysis = definition.analyses.find((a) => a.x === 'momentumBefore')!;
    const fit = fitLine(analysisRows(definition, analysis, history));
    expect(fit.status).toBe('fitted');
    if (fit.status === 'fitted') expect(fit.slope).toBeCloseTo(1, 9);
  });

  it('Continue: the assembly, the masses and the bumper come back fitted, runs do not', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ extra: ['mass1', 'sensor'] }, storage);
    notch(game, 1);
    release(game);
    frames(game, 0.5);
    placePlayer(game, AT_TRACK);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    expect(again.systems.statuses().filter((s) => s.status === 'failed')).toEqual([]);
    expect(again.stations.activeStation()?.id).toBe(TRACK);
    const v = again.stations.view(TRACK)!;
    expect(v.session.parameters).toEqual({
      massA: 0.3,
      speed: 0.4,
      restitution: 1,
      timerResolution: 0.001,
    });
    expect(v.session.run).toBeNull();
    expect(v.assembled).toContain('glider-mass');
    expect(v.assembled).toContain('motion-sensor');
    expect(v.notices).toEqual([]);
    expect(v.runBlock).toBeNull();
  });
});

/**
 * The tilted track written out independently of the model (its step-by-step code): both gliders
 * pulled by α, the gap closing at u, the impact at T = (x_B0 − ℓ − x_A0)/u about the centre of
 * mass, then B to the buffer at 1.4 m. Layout of the experiment: x_A0 0.15, x_B0 0.8, ℓ 0.2 m.
 */
function tilted(mA: number, mB: number, u: number, e: number, alpha: number) {
  const hitAt = (0.8 - 0.2 - 0.15) / u;
  const vA = u + alpha * hitAt;
  const vB = alpha * hitAt;
  const centre = (mA * vA + mB * vB) / (mA + mB);
  const afterA = centre - (e * mB * u) / (mA + mB);
  const afterB = centre + (e * mA * u) / (mA + mB);
  const bHit = 0.8 + 0.5 * alpha * hitAt * hitAt;
  const endB = Math.sqrt(afterB * afterB + 2 * alpha * (1.4 - bHit));
  const toEnd = (endB - afterB) / alpha;
  const endA = afterA + alpha * toEnd;
  return { endA, endB, p: mA * endA + mB * endB };
}

// Phase N8d: wrong setups run physically wrong — in the run's physics, never as a label; the
// readings stay the run's own, the notices say what is wrong.
describe('collision air track by hand: wrong setups run physically wrong (Phase N8d)', () => {
  it('a track left 360° off its foot runs on the slope the foot gives, flagged in its record', async () => {
    const { game } = await assembled({ levelled: false });
    const alpha = 9.81 * 360 * TILT_PER_DEGREE; // the foot starts 360° off
    release(game);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    expect(run.flags).toEqual(['level']);
    expect(run.inputs.tilt).toBeCloseTo(360 * TILT_PER_DEGREE, 12);
    // glider A alone (0.2 kg) at 0.3 m/s, elastic, onto B (0.3 kg)
    const want = tilted(0.2, 0.3, 0.3, 1, alpha);
    expect(run.results?.velocityB).toBeCloseTo(want.endB, 6);
    expect(run.results?.velocityA).toBeCloseTo(want.endA, 6);
    expect(run.results?.momentumAfter).toBeCloseTo(want.p, 6);
    expect(run.results?.momentumAfter).toBeGreaterThan(0.2 * 0.3); // the slope added momentum
    expect(run.results?.momentumBefore).toBeCloseTo(0.2 * 0.3, 12); // what was launched
    expect(runCsv(run)).toContain('# Flag level');
  });

  it('a glider goes on either way along the track, never across it', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['foot', 'launcher'] as const) expect(fit(game, piece)).toBe(true);
    expect(fit(game, 'gliderB', 1)).toBe(false);
    expect(blocked.at(-1)).toContain('does not go in');
    expect(fit(game, 'gliderB', 2)).toBe(true);
    expect(game.stations.fitState(id('gliderB'))).toMatchObject({ mistake: null, left: 0 });
  });

  it('a gate whose lead is left out of the timer times nothing; the notice says what is left', async () => {
    const { game } = await assembled({ unplugged: true });
    expect(view(game).notices).toEqual([
      "Still to do on the Digital timer: Plug light gate 1's lead into the timer's socket A.",
    ]);
    expect(act(game, id('timer'), 'finish')).toBe(true); // gate 1's only
    expect(view(game).notices).toEqual([
      "Still to do on the Digital timer: Plug light gate 2's lead into the timer's socket B.",
    ]);
    release(game);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    expect(run.results?.gateTimeA).toBeCloseTo(0.1 / 0.3, 9); // gate 1 still times A at 0.3 m/s
    expect(run.results?.gateTimeB).toBe(0);
    expect(run.flags).toEqual(['timer:gate-2-lead:undone']);
  });

  it('the gates’ leads crossed at the timer: each socket times the other gate', async () => {
    const { game } = await assembled({ unplugged: true });
    expect(game.interaction.secondaryAction(id('timer'))?.label).toBe(
      "Plug light gate 1's lead into socket B",
    );
    plugLeads(game, { one: true, two: true });
    expect(view(game).notices).toEqual([
      "Done wrong on the Digital timer: Plug light gate 1's lead into socket B.",
      "Done wrong on the Digital timer: Plug light gate 2's lead into socket A.",
    ]);
    release(game);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    const right = closedForm(0.2, 0.3, 0.3, 1);
    // Socket A timed the far gate (B's card after the impact), socket B the near one (A's before).
    expect(run.results?.gateTimeA).toBeCloseTo(0.1 / right.vB, 9);
    expect(run.results?.gateTimeB).toBeCloseTo(0.1 / 0.3, 9);
    expect(run.flags).toEqual(['timer:gate-1-lead:wrong', 'timer:gate-2-lead:wrong']);
    expect(runCsv(run)).toContain('# Flag timer:gate-1-lead:wrong');
  });
});

describe('collision air track by hand: the hand slides (HandleSystem)', () => {
  it('drags glider A back with the left button and lets go against the launcher: RUN', async () => {
    const { game } = await assembled();
    placePlayer(game, AT_TRACK);
    frames(game, 0.2);
    expect(drawBack(game, 0.4)).toBe(true);
    frames(game, H);
    const glider = position(game, 'gliderA');
    lookAt(game, [glider[0], glider[1] + 0.01, glider[2]]);
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(id('gliderA'));
    expect(game.interaction.clickAction(id('gliderA'))?.label).toBe('Drag the Glider A');
    game.input.press('throw');
    frames(game, H);
    expect(game.handles.sliding).toEqual({ entityId: id('gliderA'), handleId: 'draw' });
    const back = onTrack(game, -0.2); // past the launcher: it stops there
    lookAt(game, [back[0], back[1] + 0.01, back[2]]);
    frames(game, 2 * H);
    expect(game.stations.slideValue(id('gliderA'), 'draw')).toBe(0.15);
    game.input.release('throw');
    frames(game, 2 * H);
    expect(session(game).state).toBe('running');
  });
});
