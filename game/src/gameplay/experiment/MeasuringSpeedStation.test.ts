import { describe, expect, it } from 'vitest';
import { rotate, type Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { BEFORE_STATION_SHELF, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';

// Measuring speed by hand (Phase N3): the photogate rail on its bench is a work position (its desk,
// three dials, three buttons, display and monitor gone); its kit is taken from cabinet shelf C2 —
// an angle block (5°, 10°, 15°: the block chosen is α), the electromagnet with the 2 cm ball held on
// it, photogates A and B, the timer, the motion sensor — and fitted where the steps put them;
// gate A slid to its 0.30 m mark (an adjustment: never a gate for RUN, D5), gate B slid to x_B,
// RUN by switching the electromagnet off. The model, its inputs and its results are the desk's.

const H = 1 / 60;
const LAB = 'physics-lab';
/** Phase N11: the rail at work on its own bench in Kinematics, its kit on shelf MS beside it. */
const ROOM = 'phys-kinematics';
const at = (id: string) => `${ROOM}/${id}`;
const RAIL = at('speed');
const G = 9.81;
const D = 0.02;
const XA = 0.3;
/** Before the rail's bench (where its desk stood before, turned with the bench: 1.43 m out east). */
const AT_RAIL: Vec3 = [-3.033, 0, -12.5];
/** From its shelf MS at the bench's end to before the bench. */
const FROM_CABINETS: readonly Vec3[] = [AT_RAIL];
const PIECES = {
  block5: 'speed-block-5',
  block10: 'speed-block-10',
  block15: 'speed-block-15',
  magnet: 'speed-magnet',
  ball: 'speed-ball',
  gateA: 'speed-gate-a',
  gateB: 'speed-gate-b',
  timer: 'speed-timer',
  sensor: 'speed-motion-sensor',
} as const;
type PieceName = keyof typeof PIECES;
const TIMED = [
  'blockedA',
  'blockedB',
  'timeAB',
  'speedA',
  'speedB',
  'averageSpeed',
  'speedBSquared',
  'acceleration',
];
const GATE_NOTICE =
  'Photogate A is off its mark: it timed the ball where it stands, but the average speed was worked out with x_A = 0.30 m, so it is off.';
const MAGNET_NOTICE =
  "The electromagnet is clipped below the rail's 0 mark: the ball was let go that far down the rail, so it rolled less far to each gate than the marks say, and v² = 2·a·x is off by that much.";

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(RAIL);
  if (station?.kind !== 'bench') throw new Error(`${RAIL} is not a bench station`);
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
/** Where a point of the rail's frame (from its centre) is in the world. */
const onRail = (game: Game, local: Vec3): Vec3 => {
  const rail = game.world.entity(RAIL)!;
  const turned = rotate(rail.pose.rotation, local, [0, 0, 0]);
  return [0, 1, 2].map((i) => (rail.pose.position[i] ?? 0) + (turned[i] ?? 0)) as Vec3;
};

/**
 * The rail as the rig draws it (platform/render/bench/photogate-rail.ts), written out here: it turns
 * about its low end, on the base 1 cm above the item's centre at x = 0.5 m, by the block's angle; 1 m
 * long, its 0 mark 4 cm in from its top end; the ball's centre line 13 mm above it, a gate's box
 * centre 6 cm above it. `tilted(x, y, α)`: a point x along the flat rail's frame (from the item's
 * centre), y above the base, with the rail at α.
 */
const PIVOT = [0.5, 0.01] as const;
const ZERO_MARK = 0.5 - 1 + 0.04;
const BALL_Y = 0.01 + 0.013;
const GATE_Y = 0.01 + 0.06;
const tilted = (x: number, y: number, degrees: number): Vec3 => {
  const t = (degrees * Math.PI) / 180;
  const [dx, dy] = [x - PIVOT[0], y - PIVOT[1]];
  return [
    PIVOT[0] + dx * Math.cos(t) + dy * Math.sin(t),
    PIVOT[1] - dx * Math.sin(t) + dy * Math.cos(t),
    0,
  ];
};

/**
 * The ideal rail written out independently: a = (5/7)·g·sin α from rest at the rail's 0; a beam is
 * blocked while the ball's centre is within d/2 of it; t_AB from first blocking A to first blocking B.
 *
 * Phase N8d: gate A really `offA` past its mark and the ball held `held` past the rail's 0 (both m,
 * as the hand left them): the beams are timed where they stand, from where the ball starts, while
 * the average speed is worked out with the marks.
 */
function closedForm(angle: number, xB: number, offA = 0, held = 0) {
  const a = (5 / 7) * G * Math.sin((angle * Math.PI) / 180);
  const t = (s: number) => Math.sqrt((2 * (s - held)) / a);
  const atA = XA + offA;
  const blockedA = t(atA + D / 2) - t(atA - D / 2);
  const blockedB = t(xB + D / 2) - t(xB - D / 2);
  const timeAB = t(xB - D / 2) - t(atA - D / 2);
  return {
    acceleration: a,
    blockedA,
    blockedB,
    timeAB,
    speedA: D / blockedA,
    speedB: D / blockedB,
    averageSpeed: (xB - XA) / timeAB,
    speedBSquared: (D / blockedB) ** 2,
  };
}

/** New game, then the developer jump to the Physics Lab (setup only). */
async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage });
  await booted.game.newGame('researcher-male');
  await booted.game.scenes.load(LAB);
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/** Takes a piece from its shelf (carried to the rail), or off the floor where it was put down. */
function take(game: Game, piece: PieceName): void {
  if (game.interaction.heldId === id(piece)) return; // still in hand (a fit refused)
  if (game.stock.isStored(id(piece))) {
    takeFromShelf(game, id(piece), BEFORE_STATION_SHELF);
    walk(game, FROM_CABINETS);
  } else {
    placePlayer(game, AT_RAIL);
    frames(game, 0.1);
    expect(act(game, id(piece), 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id(piece));
  frames(game, 0.1);
}

/** The pieces fitted in detail (Phase N8d), each with the rail socket it goes on. */
const DETAILED: Partial<Record<PieceName, string>> = {
  block5: 'block',
  block10: 'block',
  block15: 'block',
  magnet: 'magnet',
  gateA: 'gate-a',
  gateB: 'gate-b',
  timer: 'timer',
};

/**
 * Takes a piece and fits it, aimed at the rail (its step decides where it goes): true if done. A
 * piece fitted in detail is aimed at its socket and turned `quarter` quarter turns from square (0:
 * the way it should go) first.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  const socket = DETAILED[piece];
  if (socket) {
    aimAtMount(game, RAIL, socket);
    turnHeldTo(game, RAIL, quarter);
    aimAtMount(game, RAIL, socket);
  }
  const done = act(game, RAIL, 'attach');
  frames(game, 0.1);
  return done;
}

/**
 * Both gates' leads plugged into the timer (its finishing actions, E at it in order): each into its
 * own socket, or (`wrong`) into the other gate's.
 */
function plugLeads(game: Game, wrong: { a?: boolean; b?: boolean } = {}): void {
  placePlayer(game, AT_RAIL);
  frames(game, 0.1);
  expect(act(game, id('timer'), wrong.a ? 'finish-wrong' : 'finish'), 'gate A lead').toBe(true);
  expect(act(game, id('timer'), wrong.b ? 'finish-wrong' : 'finish'), 'gate B lead').toBe(true);
}
/** Puts what is held down on the floor before the bench. */
function putDown(game: Game): void {
  game.interaction.drop();
  frames(game, 0.5);
}

const slide = (game: Game, piece: PieceName, value: number) =>
  game.stations.slideByHand(id(piece), 'slide', value);
const trigger = (game: Game) => act(game, id('magnet'), 'trigger');

/** The rail assembled on a block, gate B slid to `gateB`, gate A on its mark unless asked not. */
async function assembled(
  options: {
    block?: 'block5' | 'block10' | 'block15';
    gateB?: number;
    mark?: boolean;
    /** The electromagnet slid up to the rail's 0 mark (the ball held there). */
    zero?: boolean;
    /** The gates' leads left out of the timer. */
    unplugged?: boolean;
    extra?: readonly PieceName[];
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const pieces: PieceName[] = [options.block ?? 'block10', 'magnet', 'ball', 'gateA', 'gateB'];
  for (const piece of [...pieces, 'timer' as const, ...(options.extra ?? [])]) {
    expect(fit(booted.game, piece), piece).toBe(true);
  }
  if (options.unplugged !== true) plugLeads(booted.game);
  expect(slide(booted.game, 'gateB', options.gateB ?? 0.8)).toBe(true);
  if (options.mark !== false) expect(slide(booted.game, 'gateA', 0)).toBe(true);
  if (options.zero !== false) expect(slide(booted.game, 'magnet', 0)).toBe(true);
  placePlayer(booted.game, AT_RAIL);
  return booted;
}

describe('measuring speed by hand: assembly', () => {
  it('starts unassembled at its work position: no desk, the kit on shelf C2, RUN waits for the block', async () => {
    const { game } = await lab();
    for (const gone of [
      'speed-desk',
      'speed-dial-angle',
      'speed-dial-gate',
      'speed-dial-timer',
      'speed-run',
      'speed-stop',
      'speed-reset',
      'speed-display',
      'speed-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe("First put an angle block under the rail's top end.");
    expect(v.assembled).toEqual(['rail']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    for (const placement of Object.values(PIECES)) {
      expect(game.world.entity(at(placement)), placement).toBeUndefined();
      expect(game.stock.isStored(at(placement)), placement).toBe(true);
      // Phase N11: all on its own shelf MS — the timer and the sensor on MS1, the gates on MS2,
      // the blocks, the magnet and the ball on MS3.
      const shared: Partial<Record<string, string>> = {
        [PIECES.gateA]: 'MS2',
        [PIECES.gateB]: 'MS2',
        [PIECES.timer]: 'MS1',
        [PIECES.sensor]: 'MS1',
      };
      const shelf = shared[placement] ?? 'MS3';
      expect(game.stock.slotOf(at(placement))?.shelf.id, placement).toBe(shelf);
    }
    for (const piece of ['block', 'magnet', 'ball', 'gate-a', 'gate-b', 'timer']) {
      expect(v.pose.piece?.(piece).fitted, piece).toBe(false);
    }
  });

  it('the angle block chosen is α: swapped by hand, one at a time', async () => {
    const { game, blocked } = await lab();
    expect(session(game).parameters.angle).toBe(10);
    expect(fit(game, 'block15')).toBe(true);
    expect(session(game).parameters.angle).toBe(15);
    expect(game.entityStates.get(RAIL, 'param.angle')).toBe(15);
    expect(view(game).pose.piece?.('block').fitted).toBe(true);
    expect(game.entityStates.get(id('block15'), 'drawn')).toBe(true); // the rig draws it
    // A second block while one is under the rail: refused, the first stays.
    expect(fit(game, 'block5')).toBe(false);
    expect(blocked.at(-1)).toBe('Something is already fitted there.');
    expect(session(game).parameters.angle).toBe(15);
    putDown(game);
    expect(act(game, id('block15'), 'detach')).toBe(true);
    putDown(game);
    expect(view(game).runBlock).toBe("First put an angle block under the rail's top end.");
    expect(fit(game, 'block5')).toBe(true);
    expect(session(game).parameters.angle).toBe(5);
    expect(view(game).checklist.find((s) => s.instruction.startsWith('Choose'))?.done).toBe(true);
  });

  it('the rail tilted by its block carries its sockets: aimed at where the rig draws them, clear of the block', async () => {
    for (const [block, angle, height] of [
      ['block5', 5, 0.087],
      ['block15', 15, 0.259],
    ] as const) {
      const { game } = await lab();
      expect(fit(game, block)).toBe(true);
      // The block stands on the base under the rail's top end, whatever its height.
      close(position(game, block), onRail(game, [-0.46, 0.01 + height / 2, 0]));
      const sockets = game.stations.fitSockets(RAIL);
      const socket = (mount: string) => sockets.find((s) => s.mount.id === mount)!;
      // The electromagnet's socket on the tilted rail's top end (15 mm below its 0 mark, as it
      // starts), the gates' astride the rail at their marks: on the rail at the block's angle.
      close(socket('magnet').at, tilted(ZERO_MARK - 0.025 + 0.015, BALL_Y, angle));
      close(socket('gate-a').at, tilted(ZERO_MARK + 0.3 + 0.015, GATE_Y, angle));
      close(socket('gate-b').at, tilted(ZERO_MARK + 0.8, GATE_Y, angle));
      // Its centre above the block's box: aimed at, it is met before the block.
      expect(socket('magnet').at[1], block).toBeGreaterThan(0.01 + height);
      // Fitted where it is aimed at, it sits there; the ball on it, on the rail's 0 mark once slid.
      for (const piece of ['magnet', 'ball', 'gateA', 'gateB'] as const) {
        expect(fit(game, piece), `${piece} on the ${angle}° rail`).toBe(true);
      }
      expect(slide(game, 'magnet', 0)).toBe(true);
      close(position(game, 'magnet'), onRail(game, tilted(ZERO_MARK - 0.025, BALL_Y, angle)));
      close(position(game, 'ball'), onRail(game, tilted(ZERO_MARK, BALL_Y, angle)));
      close(position(game, 'gateA'), onRail(game, tilted(ZERO_MARK + 0.315, GATE_Y, angle)));
    }
  });

  it("a gate's box centre is in its U's open gap: met by where one stands; its near arm from anywhere", async () => {
    // e2e measuring-speed (2026-12-07): aimed at gate B's centre from where the walk to the rail
    // stopped, the view went through the gap to the bench, a few centimetres from where it met an
    // arm. The arm (light-gate's aimBox at z 0.087 m, the side towards the stand) is met from all.
    const { game } = await assembled({ block: 'block15' });
    const centre = onRail(game, tilted(ZERO_MARK + 0.8, GATE_Y, 15));
    const arm = onRail(game, [
      ...tilted(ZERO_MARK + 0.8, GATE_Y + 0.015, 15).slice(0, 2),
      0.087,
    ] as Vec3);
    const focusFrom = (x: number, z: number, point: Vec3) => {
      placePlayer(game, [x, 0, z]);
      game.update(H);
      lookAt(game, point);
      frames(game, 0.05);
      return game.interaction.focused?.id ?? null;
    };
    const gateB = id('gateB');
    expect(focusFrom(AT_RAIL[0], AT_RAIL[2], centre)).not.toBe(gateB); // through the gap
    // (0.1 m along the bench: its turn, π/2, puts that along −z.)
    expect(focusFrom(AT_RAIL[0], AT_RAIL[2] - 0.1, centre)).toBe(gateB); // an arm grazed
    for (let dx = -0.1; dx <= 0.1 + 1e-9; dx += 0.05) {
      for (let dz = -0.1; dz <= 0.1 + 1e-9; dz += 0.05) {
        expect(focusFrom(AT_RAIL[0] + dx, AT_RAIL[2] + dz, arm), `from ${dx}, ${dz}`).toBe(gateB);
      }
    }
  });

  it('fits each piece where its step puts it; out of order it is refused with the reason', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'block10')).toBe(true);
    expect(fit(game, 'ball')).toBe(false);
    expect(blocked.at(-1)).toBe("Clip the electromagnet on the rail's top end first.");
    putDown(game);
    expect(fit(game, 'magnet')).toBe(true);
    expect(fit(game, 'ball')).toBe(true);
    expect(game.entityStates.get(id('ball'), 'mount')).toBe(`${id('magnet')}/ball`);
    expect(fit(game, 'gateA')).toBe(true);
    // Gate A stands 15 mm off its mark until it is slid there.
    expect(view(game).pose.piece?.('gate-a').slide).toBeCloseTo(0.015, 12);
    expect(fit(game, 'timer')).toBe(false); // it waits for both gates
    expect(blocked.at(-1)).toBe('Clip photogate B astride the rail first.');
    putDown(game);
    expect(fit(game, 'gateB')).toBe(true);
    expect(view(game).runBlock).toBe('Set x_B first: slide photogate B along the rail.');
    expect(slide(game, 'gateB', 0.63)).toBe(true); // snapped to the model's presets
    expect(session(game).parameters.gateB).toBe(0.6);
    // Along the rail's scale, from the rail's 0 mark (the 10° block's rail).
    close(position(game, 'gateB'), onRail(game, tilted(ZERO_MARK + 0.6, GATE_Y, 10)));
    expect(view(game).runBlock).toBe(
      'Stand the timer on the base and plug both photogates into it first.',
    );
    expect(fit(game, 'timer')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    expect(view(game).assembled).toEqual([
      'rail',
      'block',
      'magnet',
      'ball',
      'gate-a',
      'gate-b',
      'timer',
    ]);
    // The timer's range switch: d through its presets.
    expect(act(game, id('timer'), 'turn-up')).toBe(true);
    expect(session(game).parameters.timerResolution).toBe(0.01);
  });

  it('a reading needs its instruments: the timer with both gates; the motion sensor for the graphs', async () => {
    const { game } = await assembled();
    expect([...view(game).offered!.results].sort()).toEqual([...TIMED].sort());
    expect([...view(game).offered!.graphs]).toEqual([]);
    expect(fit(game, 'sensor')).toBe(true);
    expect([...view(game).offered!.graphs]).toEqual(['distance-time', 'speed-time']);
    expect(act(game, id('gateB'), 'detach')).toBe(true);
    expect(view(game).assembled).not.toContain('timer');
    expect([...view(game).offered!.results]).toEqual([]);
  });
});

describe('measuring speed by hand: the run', () => {
  it('RUN is switching the electromagnet off: the results are exact against a closed form', async () => {
    const { game, blocked } = await assembled({ block: 'block15', gateB: 0.6 });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    game.events.publish('ExperimentCommand', { stationId: RAIL, command: 'run' });
    expect(blocked.at(-1)).toBe('This run starts at the electromagnet, by hand.');
    expect(trigger(game)).toBe(true);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({ angle: 15, gateB: 0.6, gateA: XA, ballDiameter: D });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 10_000 && session(game).state === 'running'; i++) {
      game.update(H);
      expect(pose.sample.distance).toBe(run.value('distance')); // the rig draws the run's ball
    }
    expect(session(game).state).toBe('completed');
    expect(completed).toHaveLength(1);
    const { results } = completed[0]!;
    for (const [key, value] of Object.entries(closedForm(15, 0.6))) {
      expect(results[key], key).toBeCloseTo(value, 9);
    }
    // Faster at the lower gate, the average between them; v_B within 0.1 % of √(2·a·x_B).
    expect(results.speedA!).toBeLessThan(results.averageSpeed!);
    expect(results.averageSpeed!).toBeLessThan(results.speedB!);
    const a = closedForm(15, 0.6).acceleration;
    expect(Math.abs(results.speedB! / Math.sqrt(2 * a * 0.6) - 1)).toBeLessThan(1e-3);
    expect(game.state.progression.completedExperiments).toContain('measuring-speed');
    expect(act(game, id('timer'), 'view-results')).toBe(true);
    // After the run: the ball back on the electromagnet (RESET), gate B moved, run again.
    expect(game.interaction.primaryAction(id('magnet'))?.label).toBe(
      'Put the ball back on the electromagnet',
    );
    expect(slide(game, 'gateB', 0.9)).toBe(true); // a slide after a run sets the next run's x_B
    expect(trigger(game)).toBe(true);
    expect(session(game).run).toBeNull();
    expect(trigger(game)).toBe(true);
    runUntilDone(game);
    const second = session(game).history.at(-1)!;
    expect(second.inputs.gateB).toBe(0.9);
    expect(second.results?.speedB).toBeCloseTo(closedForm(15, 0.9).speedB, 9);
    expect(session(game).history).toHaveLength(2);
  });

  it('gate A off its mark never stops RUN: the run goes, is noticed, flagged in its record and CSV', async () => {
    const { game, notices } = await assembled({ mark: false });
    expect(view(game).notices).toEqual([GATE_NOTICE]);
    expect(trigger(game)).toBe(true);
    expect(notices).toEqual([GATE_NOTICE]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['gate-a-mark']);
    expect(runCsv(off)).toContain('# Flags: gate-a-mark (adjustments off when it ran;');
    // Gate A stood 15 mm past its mark (its start): it timed there, the average used the marks.
    const wrong = closedForm(10, 0.8, 0.015);
    expect(off.results?.blockedA).toBeCloseTo(wrong.blockedA, 9);
    expect(off.results?.timeAB).toBeCloseTo(wrong.timeAB, 9);
    expect(off.results?.averageSpeed).toBeCloseTo(wrong.averageSpeed, 9);
    expect(off.results?.averageSpeed).not.toBeCloseTo(closedForm(10, 0.8).averageSpeed, 2);
    trigger(game); // the ball back
    expect(slide(game, 'gateA', 0.002)).toBe(true);
    expect(view(game).notices).toEqual([]);
    trigger(game);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    // Within its tolerance the gate is done, but its 2 mm residual still counts (honest).
    const near = closedForm(10, 0.8, 0.002);
    expect(on.results?.blockedA).toBeCloseTo(near.blockedA, 9);
    expect(on.results?.averageSpeed).toBeCloseTo(near.averageSpeed, 9);
  });

  it('the electromagnet clipped below the 0 mark: the ball rolls less far to every gate', async () => {
    const { game, notices } = await assembled({ zero: false });
    expect(view(game).notices).toEqual([MAGNET_NOTICE]);
    expect(trigger(game)).toBe(true);
    expect(notices).toEqual([MAGNET_NOTICE]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['magnet-mark']);
    // Held 15 mm past the mark (its start): every beam is reached 15 mm later in distance.
    const wrong = closedForm(10, 0.8, 0, 0.015);
    for (const key of ['blockedA', 'blockedB', 'timeAB', 'speedB', 'speedBSquared'] as const) {
      expect(off.results?.[key], key).toBeCloseTo(wrong[key], 9);
    }
    const right = closedForm(10, 0.8);
    // v_B² is 2·a·(x_B − x₀): lower by 2·a·0.015 = 0.0365 m²/s² than the right setup's.
    expect(right.speedBSquared - wrong.speedBSquared).toBeCloseTo(
      2 * right.acceleration * 0.015,
      3,
    );
    trigger(game); // the ball back
    expect(slide(game, 'magnet', 0)).toBe(true);
    expect(view(game).notices).toEqual([]);
    trigger(game);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    expect(on.results?.blockedA).toBeCloseTo(right.blockedA, 9);
  });

  it('Continue: the assembly comes back fitted on its block, runs do not', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ block: 'block5', gateB: 0.7, extra: ['sensor'] }, storage);
    expect(game.save()?.ok).toBe(true);
    game.dispose();
    const { game: again } = await bootTestGame({ storage });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    expect(again.systems.statuses().filter((s) => s.status === 'failed')).toEqual([]);
    expect(session(again).parameters).toEqual({ angle: 5, gateB: 0.7, timerResolution: 0.001 });
    expect(view(again).assembled).toEqual([
      'rail',
      'block',
      'magnet',
      'ball',
      'gate-a',
      'gate-b',
      'timer',
      'motion-sensor',
    ]);
    expect(view(again).runBlock).toBeNull();
    expect(again.interaction.perform(id('magnet'), 'trigger')).toBe(true);
    expect(session(again).state).toBe('running');
  });
});

// Phase N8d: wrong setups run physically wrong — in the run's physics, never as a label; the
// readings stay the run's own, the notices and flags say what was wrong.
describe('measuring speed by hand: wrong setups run physically wrong (Phase N8d)', () => {
  it('a gate goes on either way along the rail, never across it; a block turned any way is the same', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'block10', 1)).toBe(true); // a block turned about the vertical: the same block
    expect(game.stations.fitState(id('block10'))).toMatchObject({ mistake: null, left: 0 });
    expect(fit(game, 'magnet')).toBe(true);
    expect(fit(game, 'gateA', 1)).toBe(false);
    expect(blocked.at(-1)).toBe(
      'Turned across, the Light gate does not go in: turn it a quarter turn (mouse wheel).',
    );
    expect(fit(game, 'gateA', 2)).toBe(true);
    expect(game.stations.fitState(id('gateA'))).toMatchObject({ mistake: null, left: 0 });
  });

  it('a gate whose lead is left out of the timer times nothing; the notice says what is left', async () => {
    const { game } = await assembled({ unplugged: true });
    expect(view(game).notices).toEqual([
      "Still to do on the Digital timer: Plug photogate A's lead into the timer's socket A.",
    ]);
    placePlayer(game, AT_RAIL);
    expect(act(game, id('timer'), 'finish')).toBe(true); // gate A's only
    expect(view(game).notices).toEqual([
      "Still to do on the Digital timer: Plug photogate B's lead into the timer's socket B.",
    ]);
    expect(trigger(game)).toBe(true);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    const right = closedForm(10, 0.8);
    expect(run.results?.blockedA).toBeCloseTo(right.blockedA, 9);
    expect(run.results?.blockedB).toBe(0);
    expect(run.results?.speedB).toBe(0);
    expect(run.results?.timeAB).toBe(0);
    expect(run.flags).toEqual(['timer:gate-b-lead:undone']);
    expect(runCsv(run)).toContain(
      `# Flag timer:gate-b-lead:undone: on the timer, "Plug photogate B's lead into the timer's socket B": not done`,
    );
  });

  it('the gates’ leads crossed at the timer: it times the gates the other way round, t_AB never comes', async () => {
    const { game } = await assembled({ unplugged: true });
    // E plugs a lead where it goes; G (its other offer) into the other socket.
    placePlayer(game, AT_RAIL);
    expect(game.interaction.secondaryAction(id('timer'))?.label).toBe(
      "Plug photogate A's lead into socket B",
    );
    plugLeads(game, { a: true, b: true });
    expect(view(game).notices).toEqual([
      "Done wrong on the Digital timer: Plug photogate A's lead into socket B.",
      "Done wrong on the Digital timer: Plug photogate B's lead into socket A.",
    ]);
    expect(trigger(game)).toBe(true);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    const right = closedForm(10, 0.8);
    // Socket A timed the far gate, socket B the near one.
    expect(run.results?.blockedA).toBeCloseTo(right.blockedB, 9);
    expect(run.results?.blockedB).toBeCloseTo(right.blockedA, 9);
    expect(run.results?.timeAB).toBe(0);
    expect(run.results?.averageSpeed).toBe(0);
    expect(run.flags).toEqual(['timer:gate-a-lead:wrong', 'timer:gate-b-lead:wrong']);
    expect(runCsv(run)).toContain(
      `# Flag timer:gate-a-lead:wrong: on the timer, "Plug photogate A's lead into the timer's socket A": done the wrong way (Plug photogate A's lead into socket B)`,
    );
  });
});
