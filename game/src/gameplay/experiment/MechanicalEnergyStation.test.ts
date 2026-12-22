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

// The energy track by hand (Phase N3): its pieces taken from the hall's cabinets and carried to the
// track, fitted where their steps put them — the cart on the near ramp (with steel bars added up
// for its mass, a card sail for the drag), light gates A and B slid onto their marks (adjustments:
// never a gate for RUN, D5), the timer with both gates plugged in — RUN by letting go of the cart
// drawn up the ramp to its release height. A reading needs its instrument (Q1): the timer reads the
// gates, the motion sensor logs the graphs. Model, inputs and results are the desk station's.

const H = 1 / 60;
const LAB = 'physics-lab';
const at = (id: string) => `${LAB}/${id}`;
const TRACK = at('energy');
const G = 9.81;
const DEG = Math.PI / 180;
/** Where its desk stood, north of the track, facing it. */
const AT_TRACK: Vec3 = [9, 0, -5.1];
const FROM_CABINETS: readonly Vec3[] = [[9, 0, -9.4], AT_TRACK];
const PIECES = {
  cart: 'energy-cart',
  bar1: 'energy-bar-1',
  bar2: 'energy-bar-2',
  bar3: 'energy-bar-3',
  sail10: 'energy-sail-10',
  sail15: 'energy-sail-15',
  sail20: 'energy-sail-20',
  gateA: 'energy-gate-a',
  gateB: 'energy-gate-b',
  timer: 'energy-timer',
  sensor: 'energy-motion-sensor',
} as const;
type PieceName = keyof typeof PIECES;
const ASSEMBLY: readonly PieceName[] = ['cart', 'gateA', 'gateB', 'timer'];
const TIMED = ['kineticA', 'gateTimeA', 'speedA', 'gateTimeB', 'speedB', 'energyB'];
const UNTIMED = ['startEnergy', 'turnHeight', 'retained', 'idealSpeedA', 'energyLost'];
const GATE_A_NOTICE =
  'Light gate A is off its mark: it timed the cart where it stands, a little off the middle of the level section, so the rolling resistance had changed its speed a little from the middle’s.';
const GATE_B_NOTICE =
  'Light gate B is off its mark: it timed the cart where it stands, not where the far ramp is 0.06 m up, but its energy was worked out with h_B = 0.06 m, so E_B is off by m·g times the gate’s height error.';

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
 * Where the cart waits at release height h, written out from the track's shape: on the near ramp's
 * straight part (30°, joined to the level section by an arc of 0.3 m that ends 0.3 m from gate A
 * and R(1 − cos 30°) up), its reference point at height h, its body 0.03 m out along the ramp's
 * normal; from gate A's beam point (the item's `bench.top`).
 */
function cartAt(game: Game, h: number): Vec3 {
  const track = game.world.entity(TRACK)!;
  const [tx, ty] = track.item.bench!.top;
  const arcTop = 0.3 * (1 - Math.cos(30 * DEG));
  const x = -0.3 - (h - arcTop) / Math.tan(30 * DEG);
  const local: Vec3 = [
    tx + x + 0.03 * Math.sin(30 * DEG),
    ty - track.item.visual.size[1] / 2 + h + 0.03 * Math.cos(30 * DEG),
    0,
  ];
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

/** The pieces fitted in detail (Phase N8d), each with the track's socket it goes on. */
const DETAILED: Partial<Record<PieceName, string>> = {
  cart: 'cart',
  gateA: 'gate-a',
  gateB: 'gate-b',
  timer: 'timer',
};

/**
 * Takes a piece and fits it, aimed at the track (its step decides where it goes): true if done. A
 * piece fitted in detail is aimed at its socket and turned `quarter` quarter turns from square (0:
 * the right way round) first.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  placePlayer(game, AT_TRACK);
  frames(game, 0.1);
  const socket = DETAILED[piece];
  if (socket) {
    aimAtMount(game, TRACK, socket);
    turnHeldTo(game, TRACK, quarter);
    aimAtMount(game, TRACK, socket);
  }
  const done = act(game, TRACK, 'attach');
  frames(game, 0.1);
  return done;
}

/**
 * Both gates' leads plugged into the timer (its finishing actions, E at it in order): each into
 * its own socket, or (`wrong`) the other gate's.
 */
function plugLeads(game: Game, wrong: { a?: boolean; b?: boolean } = {}): void {
  placePlayer(game, AT_TRACK);
  frames(game, 0.1);
  expect(act(game, id('timer'), wrong.a ? 'finish-wrong' : 'finish'), 'gate A lead').toBe(true);
  expect(act(game, id('timer'), wrong.b ? 'finish-wrong' : 'finish'), 'gate B lead').toBe(true);
}

/** Puts what is in the hands down on the floor beside where the desk stood. */
function putDown(game: Game): void {
  placePlayer(game, AT_TRACK);
  lookAt(game, [8.4, 0.3, -5.6]);
  frames(game, 0.3);
  game.interaction.drop();
  frames(game, 0.5);
  expect(game.interaction.heldId, 'put down').toBeNull();
}

const slide = (game: Game, piece: PieceName, value: number) =>
  game.stations.slideByHand(id(piece), 'slide', value);
const draw = (game: Game, h: number) => game.stations.slideByHand(id('cart'), 'draw', h);
const letGo = (game: Game) => game.stations.letGo(id('cart'), 'draw');
/** Drawn up the ramp to h and let go: RUN. */
const release = (game: Game, h: number) => {
  expect(draw(game, h)).toBe(true);
  letGo(game);
};
/** Both gates slid onto their marks (A starts 15 mm past it, B 15 mm short). */
function align(game: Game): void {
  expect(slide(game, 'gateA', 0)).toBe(true);
  expect(slide(game, 'gateB', 0)).toBe(true);
}

/** Every gating piece fitted (and those asked), aligned unless asked not to be. */
async function assembled(
  options: { extra?: readonly PieceName[]; aligned?: boolean; unplugged?: boolean } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  for (const piece of [...ASSEMBLY, ...(options.extra ?? [])]) {
    expect(fit(booted.game, piece), piece).toBe(true);
  }
  if (options.unplugged !== true) plugLeads(booted.game);
  if (options.aligned !== false) align(booted.game);
  placePlayer(booted.game, AT_TRACK);
  return booted;
}

describe('energy track by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'energy-desk',
      'energy-dial-height',
      'energy-dial-mass',
      'energy-dial-sail',
      'energy-dial-timer',
      'energy-run',
      'energy-stop',
      'energy-reset',
      'energy-display',
      'energy-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.model).toBe('energy-track');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First set the cart on the near ramp.');
    expect(v.assembled).toEqual(['track']);
    expect([...(v.offered?.results ?? [])]).toEqual(UNTIMED);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    expect(v.session.parameters).toEqual({
      releaseHeight: 0.2,
      mass: 0.5,
      sailArea: 0,
      timerResolution: 0.001,
    });
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      // The track's kit on C3; its gates, timer and sensor in the slots every station's share
      // (Phase N3: interchangeable): B1, A1, A3.
      const shared: Partial<Record<PieceName, string>> = { gateA: 'B1', gateB: 'B1', timer: 'A1' };
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(
        shared[name] ?? (name === 'sensor' ? 'A3' : 'C3'),
      );
    }
    for (const piece of ['cart', 'gate-a', 'gate-b', 'timer']) {
      expect(v.pose.piece?.(piece).fitted, piece).toBe(false);
    }
  });

  it('fits each piece where its step puts it; out of order it is refused with the reason', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'timer')).toBe(false);
    expect(blocked.at(-1)).toBe('First stand light gate A astride the level section.');
    putDown(game);
    for (const piece of ASSEMBLY) expect(fit(game, piece), piece).toBe(true);
    expect(view(game).runBlock).toBeNull();
    expect(view(game).assembled).toEqual(['track', 'cart', 'gate-a', 'gate-b', 'timer']);
    expect(session(game).parameters.mass).toBe(0.25); // the cart alone
    // The cart waits on the near ramp at the release height; the rig draws it there.
    close(position(game, 'cart'), cartAt(game, 0.2));
    expect(game.entityStates.get(id('cart'), 'drawn')).toBe(true);
    expect(view(game).pose.piece?.('gate-a').slide).toBeCloseTo(0.015, 12);
    expect(view(game).pose.piece?.('gate-b').slide).toBeCloseTo(-0.015, 12);
    // Taken off: refused while something is fitted on it (the timer waits for its gates).
    expect(act(game, id('gateA'), 'detach')).toBe(true);
    frames(game, 0.1);
    expect(view(game).assembled).not.toContain('timer');
    expect(view(game).runBlock).toBe('First stand light gate A astride the level section.');
  });

  it('a reading needs its instrument: the timer with both gates; the motion sensor for the graphs', async () => {
    const { game } = await assembled();
    let offered = view(game).offered!;
    expect([...offered.results].sort()).toEqual([...TIMED, ...UNTIMED].sort());
    expect([...offered.graphs]).toEqual([]);
    expect(fit(game, 'sensor')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.graphs]).toEqual([
      'energy-time',
      'energy-position',
      'speed-time',
      'losses-time',
    ]);
  });

  it("draws the cart to a release height on the ruler, snapped to the model's presets", async () => {
    const { game } = await assembled();
    expect(draw(game, 0.17)).toBe(true);
    expect(session(game).parameters.releaseHeight).toBe(0.15);
    expect(game.entityStates.get(TRACK, 'param.releaseHeight')).toBe(0.15);
    frames(game, H);
    close(position(game, 'cart'), cartAt(game, 0.15));
    expect(view(game).checklist.find((s) => s.instruction.startsWith('Draw the cart'))?.done).toBe(
      true,
    );
    expect(draw(game, 9)).toBe(true); // past the top mark: its end
    expect(session(game).parameters.releaseHeight).toBe(0.3);
    expect(game.stations.slideValue(id('cart'), 'draw')).toBe(0.3);
    frames(game, H);
    close(position(game, 'cart'), cartAt(game, 0.3));
    expect(session(game).state).toBe('configured'); // still held: no run
  });

  it('adds up the cart and its bars; a sail fitted is its area, taken off no sail; the range switch', async () => {
    const { game } = await assembled();
    const p = () => session(game).parameters;
    for (const [bar, total] of [
      ['bar1', 0.5],
      ['bar2', 0.75],
      ['bar3', 1],
    ] as const) {
      expect(fit(game, bar), bar).toBe(true);
      expect(p().mass).toBe(total);
    }
    expect(fit(game, 'sail20')).toBe(true);
    expect(p().sailArea).toBe(0.04);
    expect(
      view(game).checklist.find((s) => s.instruction.startsWith('Fit a card sail'))?.done,
    ).toBe(true);
    expect(act(game, id('sail20'), 'detach')).toBe(true);
    expect(p().sailArea).toBe(0); // no sail on the cart: none in the model
    putDown(game);
    expect(fit(game, 'sail10')).toBe(true);
    expect(p().sailArea).toBe(0.01);
    expect(act(game, id('cart'), 'detach')).toBe(false);
    expect(act(game, id('timer'), 'turn-up')).toBe(true);
    expect(p().timerResolution).toBe(0.01);
    expect(act(game, id('timer'), 'turn-up')).toBe(true);
    expect(p().timerResolution).toBe(0.0001);
    expect(game.entityStates.get(id('cart'), 'turnable')).toBe(false);
  });
});

describe('energy track by hand: the run', () => {
  it('RUN is letting go of the cart drawn to h: the model drives it, the results against the closed form and theory', async () => {
    const { game } = await assembled({ extra: ['bar1', 'sensor'] });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(act(game, at('energy-instructions'), 'inspect')).toBe(true);
    const { driven } = game.physics.stats();
    release(game, 0.25);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({ releaseHeight: 0.25, mass: 0.5, sailArea: 0 });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    let live = 0;
    for (let i = 0; session(game).state === 'running' && i < 100_000; i++) {
      game.update(H);
      if (Number.isFinite(pose.sample.x)) live++;
      expect(pose.sample.x).toBe(run.value('x')); // the rig is drawn from the run itself
    }
    expect(live).toBeGreaterThan(0);
    expect(game.physics.stats().driven).toBe(driven);
    expect(session(game).state).toBe('completed');
    const r = completed[0]!.results;
    // Eₚ at release above the level track: m·g·h; Eₖ at gate A from the flag's mean speed w/Δt.
    expect(r.startEnergy).toBeCloseTo(0.5 * G * 0.25, 12);
    expect(r.speedA).toBeCloseTo(0.025 / r.gateTimeA!, 9);
    expect(r.kineticA).toBeCloseTo(0.5 * 0.5 * r.speedA! ** 2, 9);
    expect(r.idealSpeedA).toBeCloseTo(Math.sqrt(2 * G * 0.25), 9); // no losses
    // Rolling resistance loses energy: below the ideal, and the cart turns below h.
    expect(r.speedA!).toBeLessThan(r.idealSpeedA!);
    expect(r.turnHeight!).toBeLessThan(0.25);
    const theory = session(game).history[0]!.theory()!;
    for (const res of view(game).definition.results) {
      if (res.theory) expect(near(r[res.id], theory[res.theory]), res.id).toBe(true);
    }
    expect(game.state.progression.completedExperiments).toEqual(['mechanical-energy']);
    expect(act(game, id('timer'), 'view-results')).toBe(true);
    // Steadying the cart is RESET: it waits at its release height again.
    expect(act(game, id('cart'), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(session(game).history).toHaveLength(1);
    close(position(game, 'cart'), cartAt(game, 0.25));
  });

  it('catching the cart stops the run; taking hold of it after a run steadies it first', async () => {
    const { game } = await assembled();
    release(game, 0.3);
    frames(game, 0.3);
    expect(act(game, id('cart'), 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(session(game).run?.results).toBeNull();
    expect(draw(game, 0.1)).toBe(true); // a new height: the stopped run is steadied first
    expect(session(game).state).toBe('configured');
    expect(session(game).parameters.releaseHeight).toBe(0.1);
    letGo(game);
    runUntilDone(game);
    expect(session(game).state).toBe('completed');
    expect(session(game).history.at(-1)!.inputs.releaseHeight).toBe(0.1);
  });

  it('gates off their marks never stop RUN: the run goes, is noticed, flagged in its record and CSV', async () => {
    const { game, notices } = await assembled({ aligned: false });
    expect(view(game).runBlock).toBeNull();
    expect(view(game).notices).toEqual([GATE_A_NOTICE, GATE_B_NOTICE]);
    release(game, 0.2);
    expect(notices).toEqual([GATE_A_NOTICE, GATE_B_NOTICE]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['gate-a-mark', 'gate-b-mark']);
    const csv = runCsv(off);
    expect(csv).toContain('# Flags: gate-a-mark;gate-b-mark (adjustments off when it ran;');
    act(game, id('cart'), 'steady');
    align(game);
    expect(view(game).notices).toEqual([]);
    release(game, 0.2);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    // Phase N8d: the run went as the gates stood (A 15 mm past its mark, B 15 mm short of it:
    // 15 mm × tan 30° = 8.66 mm lower on the ramp), the readings are what that gave — never
    // adjusted afterwards to those of gates on their marks.
    expect(off.inputs.gateAOffset).toBeCloseTo(0.015, 12);
    expect(off.inputs.gateBRise).toBeCloseTo(-0.015 * Math.tan(30 * DEG), 5);
    expect(on.inputs.gateAOffset).toBeCloseTo(0, 12);
    expect(on.inputs.gateBRise).toBeCloseTo(0, 12);
    expect(off.results!.speedA).toBeLessThan(on.results!.speedA!); // 15 mm of rolling resistance
    expect(off.results!.speedB).toBeGreaterThan(on.results!.speedB!); // lower on the ramp: faster
    // E_B is worked out from h_B = 0.06 m whatever: too much by m·g·(8.66 mm) = 0.25 × 9.81 × 0.00866
    // J against the energy the theory of the gate as it stood gives.
    expect(off.results!.energyB! - off.theory()!.energyB!).toBeCloseTo(
      0.25 * G * 0.015 * Math.tan(30 * DEG),
      6,
    );
    expect(on.results!.energyB!).toBeCloseTo(on.theory()!.energyB!, 6);
  });

  it('a lead left out of the timer: that gate reads nothing, the notice says what is left', async () => {
    const { game } = await assembled({ unplugged: true });
    expect(view(game).notices).toEqual([
      "Still to do on the Digital timer: Plug gate A's lead into the timer's socket A.",
    ]);
    expect(act(game, id('timer'), 'finish')).toBe(true); // gate A's only
    expect(view(game).notices).toEqual([
      "Still to do on the Digital timer: Plug gate B's lead into the timer's socket B.",
    ]);
    release(game, 0.2);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    expect(run.results?.gateTimeA).toBeGreaterThan(0);
    expect(run.results?.speedA).toBeGreaterThan(0);
    for (const reading of ['gateTimeB', 'speedB', 'energyB']) {
      expect(run.results?.[reading], reading).toBe(0);
    }
    expect(run.results?.turnHeight).toBeGreaterThan(0); // the cart still ran
    expect(run.flags).toEqual(['timer:gate-b-lead:undone']);
    expect(runCsv(run)).toContain(
      `# Flag timer:gate-b-lead:undone: on the timer, "Plug gate B's lead into the timer's socket B": not done`,
    );
  });

  it('both leads in the other gate’s socket: A shows gate B and B shows gate A', async () => {
    const right = await assembled();
    release(right.game, 0.2);
    runUntilDone(right.game);
    const straight = session(right.game).history.at(-1)!.results!;
    const { game } = await assembled({ unplugged: true });
    expect(game.interaction.secondaryAction(id('timer'))?.label).toBe(
      "Plug gate A's lead into socket B",
    );
    plugLeads(game, { a: true, b: true });
    expect(view(game).notices).toEqual([
      "Done wrong on the Digital timer: Plug gate A's lead into socket B.",
      "Done wrong on the Digital timer: Plug gate B's lead into socket A.",
    ]);
    release(game, 0.2);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    // Socket A timed the far gate, socket B the near one (the run itself is the same cart).
    expect(run.results?.gateTimeA).toBe(straight.gateTimeB);
    expect(run.results?.gateTimeB).toBe(straight.gateTimeA);
    expect(run.results?.kineticA).toBeLessThan(straight.kineticA!);
    expect(run.results?.turnHeight).toBe(straight.turnHeight);
    expect(run.flags).toEqual(['timer:gate-a-lead:wrong', 'timer:gate-b-lead:wrong']);
    expect(runCsv(run)).toContain(
      `# Flag timer:gate-a-lead:wrong: on the timer, "Plug gate A's lead into the timer's socket A": done the wrong way (Plug gate A's lead into socket B)`,
    );
  });

  it('a gate or the cart turned across the track does not go in; turned half way it is the same', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'cart', 1)).toBe(false); // a quarter turn: across the channel
    expect(blocked.at(-1)).toBe(
      'Turned across, the Energy-track cart, 0.25 kg does not go in: turn it a quarter turn (mouse wheel).',
    );
    expect(fit(game, 'cart', 2)).toBe(true); // end for end: the same cart
    expect(game.entityStates.get(id('cart'), 'fit')).toBeFalsy();
    expect(fit(game, 'gateA', 1)).toBe(false);
    expect(fit(game, 'gateA', 2)).toBe(true);
    expect((view(game).notices ?? []).join(' ')).not.toContain('wrong way');
  });

  it('a sail loses more: Eₖ at gate A against Eₚ, h changed by hand between runs', async () => {
    const { game } = await assembled();
    const kept = (sail: boolean) => {
      const out: number[] = [];
      for (const h of [0.1, 0.2, 0.3]) {
        release(game, h);
        runUntilDone(game);
        const r = session(game).history.at(-1)!.results!;
        expect(r.kineticA!).toBeLessThan(r.startEnergy!); // under the line of slope 1
        out.push(r.kineticA! / r.startEnergy!);
        expect(act(game, id('cart'), 'steady')).toBe(true);
      }
      expect(session(game).history.at(-1)!.inputs.sailArea).toBe(sail ? 0.04 : 0);
      return out;
    };
    const bare = kept(false);
    expect(fit(game, 'sail20')).toBe(true);
    const sailed = kept(true);
    sailed.forEach((k, i) => expect(k).toBeLessThan(bare[i]!));
  });

  it('Continue: the assembly, the bars and the sail come back fitted, runs do not', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ extra: ['bar1', 'bar2', 'sail15', 'sensor'] }, storage);
    release(game, 0.15);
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
      releaseHeight: 0.15,
      mass: 0.75,
      sailArea: 0.0225,
      timerResolution: 0.001,
    });
    expect(v.session.run).toBeNull();
    expect(v.assembled).toEqual([
      'track',
      'cart',
      'bar',
      'sail',
      'gate-a',
      'gate-b',
      'timer',
      'motion-sensor',
    ]);
    expect(v.notices).toEqual([]);
    close(position(again, 'cart'), cartAt(again, 0.15));
  });
});

describe('energy track by hand: the hand slides (HandleSystem)', () => {
  it('drags the cart up the ramp with the left button to a height mark and lets go: RUN', async () => {
    const { game } = await assembled();
    placePlayer(game, AT_TRACK);
    frames(game, 0.2);
    const cart = position(game, 'cart');
    lookAt(game, [cart[0], cart[1] + 0.01, cart[2]]);
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(id('cart'));
    expect(game.interaction.clickAction(id('cart'))?.label).toBe('Drag the Cart');
    game.input.press('throw');
    frames(game, H);
    expect(game.handles.sliding).toEqual({ entityId: id('cart'), handleId: 'draw' });
    const up = cartAt(game, 0.3);
    lookAt(game, [up[0], up[1] + 0.01, up[2]]);
    frames(game, 2 * H);
    expect(session(game).parameters.releaseHeight).toBe(0.3);
    expect(session(game).state).toBe('configured');
    game.input.release('throw');
    frames(game, 2 * H);
    expect(game.handles.sliding).toBeNull();
    expect(session(game).state).toBe('running');
  });
});
