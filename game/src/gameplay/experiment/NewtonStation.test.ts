import { describe, expect, it } from 'vitest';
import { rotate, type Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { RawContent } from '../../game/content';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { BEFORE_STATION_SHELF, takeFromShelf, walk } from '../../game/stockTesting';
import { bundledContent } from '../../content';
import { movedWithStation } from '../../persistence/phaseN11';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';

// The air track by hand (Phase N2): its pieces taken from the hall's cabinets (their stock) and
// carried to the track, fitted where their steps put them, the track levelled with its screw foot and gate A slid to its mark (adjustments:
// never a gate for RUN, D5), gate B slid along the rail (x_B), the masses hung on the string and
// put on the glider added up, RUN by letting go of the glider drawn back against the launcher. The
// model, its inputs and its results are those of the desk station it replaces.

const H = 1 / 60;
const LAB = 'physics-lab';
/** Phase N11: the track at work on its own bench in Kinematics, its parts on shelf NL. */
const ROOM = 'phys-kinematics';
const at = (id: string) => `${ROOM}/${id}`;
/** A point of the old hall's track bench where it is now (the bench moved and turned, π → π/2). */
const wing = (p: Vec3): Vec3 => movedWithStation('newton', p);
const NEWTON = at('newton');
const G = 9.81;
/** Where the desk stood, before the track (now east of its bench). */
const AT_TABLE: Vec3 = wing([19, 0, -5.1]);
/** From its shelf NL, past the track's free drop, to before the bench. */
const FROM_CABINETS: readonly Vec3[] = [[-2.9, 0, -23.6], AT_TABLE];
const PIECES = {
  foot: 'newton-foot',
  blower: 'newton-blower',
  hose: 'newton-hose',
  glider: 'newton-glider',
  mass1: 'newton-glider-mass-1',
  mass2: 'newton-glider-mass-2',
  pulley: 'newton-pulley',
  string: 'newton-string',
  hanger: 'newton-hanger',
  rider1: 'newton-rider-1',
  rider2: 'newton-rider-2',
  rider3: 'newton-rider-3',
  gateA: 'newton-gate-a',
  gateB: 'newton-gate-b',
  timer: 'newton-timer',
  sensor: 'newton-motion-sensor',
} as const;
type PieceName = keyof typeof PIECES;
const ASSEMBLY: readonly PieceName[] = [
  'foot',
  'blower',
  'hose',
  'glider',
  'pulley',
  'string',
  'gateA',
  'gateB',
  'timer',
];
const SHELVES: Record<PieceName, string> = {
  foot: 'NL2',
  blower: 'NL2',
  hose: 'NL2',
  glider: 'NL2',
  mass1: 'NL2',
  mass2: 'NL2',
  pulley: 'NL3',
  string: 'NL3',
  hanger: 'NL3',
  rider1: 'NL3',
  rider2: 'NL3',
  rider3: 'NL3',
  gateA: 'NL1',
  gateB: 'NL1',
  timer: 'NL1',
  sensor: 'NL1',
};
const TIMED = [
  'blockedA',
  'blockedB',
  'timeAB',
  'speedA',
  'speedB',
  'averageSpeed',
  'measuredAcceleration',
  'tension',
  'acceleration',
];
const LEVEL_NOTICE =
  'The track is not level: the glider ran on its slope, which pulled it along the track with g·sin θ too, so a is not m·g/(M + m).';
const GATE_NOTICE =
  'Light gate A is off its mark: it timed the glider where it stands, but x_A = 0.20 m was used to work the speeds and a out, so they are off.';
/** Phase N8b: sin θ of the track per degree of its levelling foot (0.25 mm a quarter turn, 1.4 m). */
const TILT_PER_DEGREE = 0.000001984;
/**
 * Phase N8b: the pieces fitted in detail (their steps' `fit`) and their sockets: each is aimed at
 * its own and squared to the track (the right way round) before it goes on.
 */
const DETAILED: Partial<Record<PieceName, string>> = {
  glider: 'glider',
  pulley: 'pulley',
  gateA: 'gate-a',
  gateB: 'gate-b',
  timer: 'timer',
};

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(NEWTON);
  if (station?.kind !== 'bench') throw new Error(`${NEWTON} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};
const entity = (game: Game, piece: PieceName) => game.world.entity(at(PIECES[piece]))!;
const position = (game: Game, piece: PieceName): Vec3 => [...entity(game, piece).pose.position];
const close = (a: readonly number[], b: readonly number[], digits = 5) =>
  a.forEach((v, i) => expect(v, `component ${i}`).toBeCloseTo(b[i] ?? NaN, digits));
/** Where a point of the track's frame (from its centre) is in the world. */
const onTrack = (game: Game, local: Vec3): Vec3 => {
  const track = game.world.entity(NEWTON)!;
  const turned = rotate(track.pose.rotation, local, [0, 0, 0]);
  return [0, 1, 2].map((i) => (track.pose.position[i] ?? 0) + (turned[i] ?? 0)) as Vec3;
};

/** New game, then the developer jump to the Physics Lab (setup only: entry paths are tested elsewhere). */
async function lab(storage = new MemorySaveStorage(), content?: RawContent) {
  const booted = await bootTestGame({ storage, ...(content ? { content } : {}) });
  await booted.game.newGame('researcher-male');
  await booted.game.scenes.load(LAB);
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/**
 * Takes a piece into the hands: from its cabinet's shelf (the cabinet opened first) and carried to
 * the track, or, out of the stock already, off the floor where it was put down by the track.
 */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.interaction.heldId === id) return; // still in hand (a fit refused)
  if (game.stock.isStored(id)) {
    takeFromShelf(game, id, BEFORE_STATION_SHELF);
    walk(game, FROM_CABINETS);
  } else {
    placePlayer(game, AT_TABLE);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/**
 * Takes a piece and fits it, aimed at the track (its step decides where it goes): true if done. A
 * piece fitted in detail (Phase N8b) is aimed at its socket and turned `quarter` quarter turns from
 * square (0: the right way round) first.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  const socket = DETAILED[piece];
  if (socket) {
    aimAtMount(game, NEWTON, socket);
    turnHeldTo(game, NEWTON, quarter);
    aimAtMount(game, NEWTON, socket);
  }
  const done = act(game, NEWTON, 'attach');
  frames(game, 0.1);
  return done;
}

/**
 * Phase N8b: both gates' leads plugged into the timer (its finishing actions, E at it in order):
 * each into its own socket, or (`wrong`) the other gate's.
 */
function plugLeads(game: Game, wrong: { a?: boolean; b?: boolean } = {}): void {
  placePlayer(game, AT_TABLE);
  frames(game, 0.1);
  expect(act(game, at(PIECES.timer), wrong.a ? 'finish-wrong' : 'finish'), 'gate A lead').toBe(
    true,
  );
  expect(act(game, at(PIECES.timer), wrong.b ? 'finish-wrong' : 'finish'), 'gate B lead').toBe(
    true,
  );
}

const slide = (game: Game, piece: PieceName, value: number) =>
  game.stations.slideByHand(at(PIECES[piece]), 'slide', value);
const drawBack = (game: Game, value: number) =>
  game.stations.slideByHand(at(PIECES.glider), 'draw', value);
const letGo = (game: Game) => game.stations.letGo(at(PIECES.glider), 'draw');
/** Drawn back against the launcher and let go: RUN. */
const release = (game: Game) => {
  expect(drawBack(game, 0)).toBe(true);
  letGo(game);
};

/** The track levelled (its foot starts 360° off, 90° a turn) and gate A on its mark. */
function adjust(game: Game): void {
  for (let i = 0; i < 4; i++) expect(act(game, at(PIECES.foot), 'turn-down')).toBe(true);
  expect(slide(game, 'gateA', 0)).toBe(true);
}

/** Every gating piece fitted (and those asked), x_B slid to `gateB`, adjusted unless asked not. */
async function assembled(
  options: {
    extra?: readonly PieceName[];
    adjusted?: boolean;
    gateB?: number;
    /** Phase N8b: the gates' leads left out of the timer. */
    unplugged?: boolean;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  for (const piece of [...ASSEMBLY, ...(options.extra ?? [])]) {
    expect(fit(booted.game, piece), piece).toBe(true);
  }
  if (options.unplugged !== true) plugLeads(booted.game);
  expect(slide(booted.game, 'gateB', options.gateB ?? 0.6)).toBe(true);
  if (options.adjusted !== false) adjust(booted.game);
  placePlayer(booted.game, AT_TABLE);
  return booted;
}

/**
 * The ideal air track written out independently: the card's centre at s(t) = u·t + ½·a·t² from
 * its start, a = m·g/(M + m); each beam blocked while the card spans it.
 */
function closedForm(M: number, m: number, xB: number, u = 0.3, L = 0.1, xA = 0.2) {
  const a = (m * G) / (M + m);
  const t = (s: number) => (a === 0 ? s / u : (-u + Math.sqrt(u * u + 2 * a * s)) / a);
  const blockedA = t(xA + L / 2) - t(xA - L / 2);
  const blockedB = t(xB + L / 2) - t(xB - L / 2);
  const speedA = L / blockedA;
  const speedB = L / blockedB;
  return {
    acceleration: a,
    force: m * G,
    forcePerMass: (m * G) / (M + m),
    tension: M * a,
    blockedA,
    blockedB,
    timeAB: t(xB - L / 2) - t(xA - L / 2),
    speedA,
    speedB,
    measuredAcceleration: (speedB ** 2 - speedA ** 2) / (2 * (xB - xA)),
  };
}

describe('air track by hand: assembly', () => {
  it('starts unassembled at a work position: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'newton-desk',
      'newton-dial-hanging',
      'newton-dial-gate',
      'newton-run',
      'newton-stop',
      'newton-reset',
      'newton-display',
      'newton-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe("First screw the levelling foot in under the track's near end.");
    expect(v.assembled).toEqual(['track']);
    // Nothing read without its instrument: only what the settings themselves give (F = m·g).
    expect([...(v.offered?.results ?? [])]).toEqual(['force', 'forcePerMass']);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    // Nothing hangs yet: the hanging mass is the sum of none; the glider's is its own default.
    expect(v.session.parameters).toEqual({
      hangingMass: 0,
      gliderMass: 0.2,
      gateB: 0.6,
      timerResolution: 0.001,
    });
    expect(game.world.entity(at('newton-table')), 'the temporary table').toBeUndefined();
    // Each piece on its shelf (the slice's: C1, B3, B4, A2, A3), in stock: no entity yet.
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(SHELVES[name]);
    }
    // Drawn by hand: nothing on the track yet.
    const pose = v.pose;
    for (const id of ['glider', 'gate-a', 'gate-b', 'pulley', 'string', 'timer', 'foot']) {
      expect(pose.piece?.(id).fitted, id).toBe(false);
    }
  });

  it('fits each piece where its step puts it; out of order it is refused with the reason', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'string')).toBe(false);
    expect(blocked.at(-1)).toBe('Put the glider on the track first.');
    expect(game.interaction.heldId).toBe(at(PIECES.string)); // still in the hand
    lookAt(game, wing([18.3, 0.3, -5.4]));
    frames(game, 0.3);
    game.interaction.drop();
    frames(game, 0.5);
    for (const piece of ASSEMBLY) expect(fit(game, piece), piece).toBe(true);
    // The glider sits against the launcher at the card's start; drawn by the track, so hidden.
    close(position(game, 'glider'), onTrack(game, [-0.45, 0.0645, 0]));
    expect(game.entityStates.get(at(PIECES.glider), 'drawn')).toBe(true);
    expect(view(game).pose.piece?.('glider').fitted).toBe(true);
    // Gate B stands at x_B along the rail; gate A 15 mm off its mark until it is slid there.
    close(position(game, 'gateB'), onTrack(game, [-0.45 + 0.6, 0.04, 0]));
    close(position(game, 'gateA'), onTrack(game, [-0.25 + 0.015, 0.04, 0]));
    expect(view(game).pose.piece?.('gate-a').slide).toBeCloseTo(0.015, 12);
    // The hose on the blower, the blower by the track: their own meshes (not drawn by the track).
    expect(game.entityStates.get(at(PIECES.hose), 'drawn')).toBe(false);
    expect(game.entityStates.get(at(PIECES.hose), 'mount')).toBe(`${at(PIECES.blower)}/hose`);
    // Taken off: refused while something is fitted on it; its step is to do again.
    expect(act(game, at(PIECES.pulley), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the String off it first.');
    expect(act(game, at(PIECES.string), 'detach')).toBe(true);
    frames(game, 0.1);
    expect(game.interaction.heldId).toBe(at(PIECES.string));
    expect(game.entityStates.get(NEWTON, 'setup.string')).toBe(false);
    expect(view(game).runBlock).toBe('Tie the string to the glider and over the pulley first.');
    expect(view(game).pose.piece?.('string').fitted).toBe(false);
  });

  it('a reading needs its instruments: the timer with both gates; the motion sensor for the graphs', async () => {
    const { game } = await assembled();
    let offered = view(game).offered!;
    expect([...offered.results].sort()).toEqual([...TIMED, 'force', 'forcePerMass'].sort());
    expect([...offered.graphs]).toEqual([]);
    expect(fit(game, 'sensor')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.graphs]).toEqual(['distance-time', 'speed-time']);
    // A gate taken off: the timer stays on the bench but reads nothing without it.
    expect(act(game, at(PIECES.gateA), 'detach')).toBe(true);
    offered = view(game).offered!;
    expect(view(game).assembled).not.toContain('timer');
    expect([...offered.results].sort()).toEqual(['force', 'forcePerMass']);
    expect(view(game).pose.piece?.('timer').fitted).toBe(false);
    expect(view(game).runBlock).toBe("Clamp light gate A on the track's rail first.");
  });

  it('adds up what hangs on the string, and the masses on the glider; the model takes only its settings', async () => {
    const extra: RawContent = structuredClone(bundledContent);
    const rooms = extra.rooms as { id: string; placements: Record<string, unknown>[] }[];
    const room = rooms.find((r) => r.id === ROOM)!;
    room.placements.push({
      id: 'newton-rider-4',
      item: 'rider-mass',
      position: [-4.775, 0.12, -24.3], // on shelf NL3: the stock stands it there
      rotationY: 1.5708,
      params: { station: 'newton', piece: 'rider', shelf: 'NL3' },
    });
    const { game, blocked } = await lab(undefined, extra);
    for (const piece of ['glider', 'pulley', 'string'] as const) fit(game, piece);
    const m = () => session(game).parameters.hangingMass;
    expect(fit(game, 'rider1')).toBe(false); // nothing to hang it on yet
    expect(blocked.at(-1)).toBe("Hang the mass hanger on the string's end first.");
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'hanger')).toBe(true);
    expect(m()).toBe(0.005); // the hanger is itself 5 g
    for (const [rider, total] of [
      ['rider1', 0.01],
      ['rider2', 0.015],
      ['rider3', 0.02],
    ] as const) {
      expect(fit(game, rider), rider).toBe(true);
      expect(m(), rider).toBe(total); // a preset of the model's, exactly
      expect(game.entityStates.get(NEWTON, 'param.hangingMass')).toBe(total);
    }
    // A fifth 5 g is more than the model takes (20 g): refused, nothing changes.
    takeFromShelf(game, at('newton-rider-4'), BEFORE_STATION_SHELF);
    walk(game, FROM_CABINETS);
    expect(act(game, NEWTON, 'attach')).toBe(false);
    expect(blocked.at(-1)).toBe('m cannot be set to 0.025 kg.');
    expect(m()).toBe(0.02);
    game.interaction.drop();
    frames(game, 0.5);
    // Off again one by one: the riders' step is undone only with the last of them.
    expect(act(game, at(PIECES.rider3), 'detach')).toBe(true);
    game.interaction.drop();
    expect(m()).toBe(0.015);
    expect(game.entityStates.get(NEWTON, 'setup.riders')).toBe(true);
    for (const rider of ['rider2', 'rider1'] as const) {
      expect(act(game, at(PIECES[rider]), 'detach')).toBe(true);
      game.interaction.drop();
      frames(game, 0.2);
    }
    expect(game.entityStates.get(NEWTON, 'setup.riders')).toBe(false);
    expect(act(game, at(PIECES.hanger), 'detach')).toBe(true);
    game.interaction.drop();
    expect(m()).toBe(0); // nothing hung: it coasts
    // The glider's masses: 0.1 kg a pair on its pegs.
    const M = () => session(game).parameters.gliderMass;
    expect(M()).toBe(0.2);
    expect(fit(game, 'mass1')).toBe(true);
    expect(M()).toBe(0.3);
    expect(fit(game, 'mass2')).toBe(true);
    expect(M()).toBe(0.4);
    expect(act(game, at(PIECES.glider), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Slotted mass pair, 0.1 kg off it first.');
    // Neither the glider nor the hanger turns a setting: masses are only hung.
    expect(game.entityStates.get(at(PIECES.glider), 'turnable')).toBe(false);
  });

  it('the hanger hung on the string stays off the track: it lies as before, and a rider in hand is offered its fit', async () => {
    const { game } = await lab();
    for (const piece of ['glider', 'pulley', 'string'] as const)
      expect(fit(game, piece)).toBe(true);
    const track = game.world.entity(NEWTON)!;
    const before: Vec3 = [...track.pose.position];
    expect(fit(game, 'hanger')).toBe(true);
    frames(game, 1);
    // Hung free by the bench's end, it is no solid part of the track: made one, it pressed into
    // the bench and lifted the track 6.5 cm, off the aim of everything fitted on it (e2e
    // newton, 2026-12-07: "Set down" instead of "Fit the Rider mass, 5 g").
    close(track.pose.position, before, 3);
    take(game, 'rider1');
    placePlayer(game, AT_TABLE);
    frames(game, 0.2);
    lookAt(game, onTrack(game, [0.7, 0.015, 0.03])); // the beam towards its far end
    frames(game, 0.1);
    expect(game.interaction.focused?.id).toBe(NEWTON);
    expect(game.interaction.primaryAction(NEWTON)?.label).toBe('Fit the Rider mass, 5 g');
  });

  it("slides gate B along the rail to x_B, snapped to the model's presets; refused while it runs", async () => {
    const { game } = await assembled();
    expect(slide(game, 'gateB', 0.43)).toBe(true);
    expect(session(game).parameters.gateB).toBe(0.4);
    expect(game.entityStates.get(NEWTON, 'param.gateB')).toBe(0.4);
    close(position(game, 'gateB'), onTrack(game, [-0.45 + 0.4, 0.04, 0]));
    expect(view(game).pose.parameters.gateB).toBe(0.4);
    expect(slide(game, 'gateB', 2)).toBe(true); // past the scale: its end
    expect(session(game).parameters.gateB).toBe(0.7);
    release(game);
    expect(session(game).state).toBe('running');
    expect(slide(game, 'gateB', 0.5)).toBe(false);
    expect(session(game).parameters.gateB).toBe(0.7);
  });

  it("turns the timer's range switch through d's presets, round past the last", async () => {
    const { game } = await assembled();
    expect(act(game, at(PIECES.timer), 'turn-up')).toBe(true);
    expect(session(game).parameters.timerResolution).toBe(0.01);
    expect(act(game, at(PIECES.timer), 'turn-up')).toBe(true);
    expect(session(game).parameters.timerResolution).toBe(0.0001);
    expect(game.entityStates.get(NEWTON, 'param.timerResolution')).toBe(0.0001);
  });
});

describe('air track by hand: the run', () => {
  it('RUN is letting go of the glider against the launcher: the model drives it, the results exact', async () => {
    const { game } = await assembled({ extra: ['hanger', 'rider1', 'mass1'], gateB: 0.5 });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(view(game).runBlock).toBeNull();
    expect(session(game).parameters).toMatchObject({
      hangingMass: 0.01,
      gliderMass: 0.3,
      gateB: 0.5,
    });
    const { driven } = game.physics.stats();
    release(game);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({ hangingMass: 0.01, gliderMass: 0.3, gateB: 0.5 });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 10_000 && session(game).state === 'running'; i++) {
      game.update(H);
      const s = run.value('distance');
      // One source: the rig, the glider's place and the hand slide all read the run's distance.
      expect(pose.sample.distance).toBe(s);
      expect(game.stations.slideValue(at(PIECES.glider), 'draw')).toBe(s);
      close(position(game, 'glider'), onTrack(game, [-0.45 + s, 0.0645, 0]), 9);
    }
    expect(game.physics.stats().driven).toBe(driven); // Rapier never moved the glider
    expect(session(game).state).toBe('completed');
    expect(completed).toHaveLength(1);
    const { results } = completed[0]!;
    const want = closedForm(0.3, 0.01, 0.5);
    for (const [id, value] of Object.entries(want)) {
      expect(results[id], id).toBeCloseTo(value, 6);
    }
    expect(results.acceleration).toBeCloseTo((0.01 * G) / 0.31, 12);
    const theory = run.theory()!;
    for (const r of view(game).definition.results) {
      if (r.theory) expect(results[r.id], r.id).toBeCloseTo(theory[r.theory] ?? NaN, 6);
    }
    expect(
      view(game).checklist.find((s) =>
        s.instruction.startsWith('Hold the left mouse button on the glider'),
      )?.done,
    ).toBe(true);
    expect(game.state.progression.completedExperiments).toContain('newtons-second-law');
    // The timer reads the results (E on it).
    expect(act(game, at(PIECES.timer), 'view-results')).toBe(true);
  });

  it('coasts with nothing hung: the same speed at both gates', async () => {
    const { game } = await assembled();
    expect(session(game).parameters.hangingMass).toBe(0);
    release(game);
    runUntilDone(game);
    const results = session(game).history.at(-1)!.results!;
    expect(results.acceleration).toBe(0);
    expect(results.speedA).toBeCloseTo(0.3, 9);
    expect(results.speedB).toBeCloseTo(0.3, 9);
    expect(results.measuredAcceleration).toBeCloseTo(0, 9);
  });

  it('settings the model refuses at a station worked by hand: the reason names no dial', async () => {
    // A launcher that gives no push (its speed 0 in this copy of the content) and nothing hung:
    // the glider would never move, so the model refuses; the masses are hung by hand, no dial.
    const content: RawContent = structuredClone(bundledContent);
    const experiments = content.experiments as {
      id: string;
      initialConditions: Record<string, number>;
    }[];
    experiments.find((e) => e.id === 'newtons-second-law')!.initialConditions.launchSpeed = 0;
    const { game, blocked } = await lab(undefined, content);
    for (const piece of ASSEMBLY) expect(fit(game, piece), piece).toBe(true);
    plugLeads(game);
    expect(slide(game, 'gateB', 0.6)).toBe(true);
    adjust(game);
    placePlayer(game, AT_TABLE);
    expect(session(game).parameters.hangingMass).toBe(0);
    const refused = 'The model does not cover these settings: change one of them on the apparatus.';
    expect(view(game).runBlock).toBe(refused);
    release(game);
    expect(blocked.at(-1)).toBe(refused);
    expect(session(game).run).toBeNull();
  });

  it('let go off the launcher it stays; no RUN button; catching stops it, steadying keeps its place', async () => {
    const { game, blocked } = await assembled({ extra: ['hanger'] });
    game.events.publish('ExperimentCommand', { stationId: NEWTON, command: 'run' });
    expect(blocked.at(-1)).toBe('This run starts when you let go of the Glider.');
    expect(drawBack(game, 0.3)).toBe(true);
    letGo(game);
    expect(blocked.at(-1)).toBe('Draw the glider back to its start, then let go.');
    expect(session(game).state).toBe('configured');
    expect(view(game).pose.sample.distance).toBe(0.3); // drawn where the hand left it
    close(position(game, 'glider'), onTrack(game, [-0.45 + 0.3, 0.0645, 0]));
    release(game);
    expect(session(game).state).toBe('running');
    frames(game, 0.8);
    expect(act(game, at(PIECES.glider), 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
    const caught = session(game).run!.value('distance');
    expect(caught).toBeGreaterThan(0.1);
    frames(game, 0.5);
    expect(game.stations.slideValue(at(PIECES.glider), 'draw')).toBe(caught);
    expect(session(game).run?.results).toBeNull(); // the data so far is kept, no results
    expect(act(game, at(PIECES.glider), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(session(game).run).toBeNull();
    // Steadied, it stays where it was caught: drawn back to run again.
    expect(game.stations.slideValue(at(PIECES.glider), 'draw')).toBe(caught);
    expect(view(game).pose.sample.distance).toBe(caught);
    letGo(game); // not held: nothing
    expect(session(game).state).toBe('configured');
    // Taking hold of it after a run steadies it first.
    release(game);
    runUntilDone(game);
    expect(session(game).state).toBe('completed');
    const end = session(game).run!.value('distance');
    expect(drawBack(game, end - 0.1)).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(session(game).history).toHaveLength(2);
  });

  it('adjustments never stop RUN: off, the run goes, is noticed, flagged in its record and CSV', async () => {
    const { game, notices } = await assembled({ adjusted: false, extra: ['hanger'] });
    expect(view(game).runBlock).toBeNull();
    expect(view(game).notices).toEqual([LEVEL_NOTICE, GATE_NOTICE]);
    expect(view(game).pose.piece?.('foot').turn).toBe(360);
    release(game);
    expect(session(game).state).toBe('running');
    expect(notices).toEqual([LEVEL_NOTICE, GATE_NOTICE]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['level', 'gate-a-mark']);
    const csv = runCsv(off);
    expect(csv).toContain('# Flags: level;gate-a-mark (adjustments off when it ran;');
    expect(csv).toContain('# Flag level: The track is not level');
    act(game, at(PIECES.glider), 'steady');
    adjust(game);
    expect(view(game).notices).toEqual([]);
    expect(view(game).pose.piece?.('foot').turn).toBe(0);
    expect(
      view(game).checklist.find((s) => s.instruction.startsWith('Aim at the levelling'))?.done,
    ).toBe(true);
    release(game);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    expect(runCsv(on)).toContain('# Flags: none');
    // Phase N8b: off, it ran as it stood — tilted by the foot's 360°, gate A 15 mm past its mark —
    // so its results differ; each from its own run, never adjusted.
    expect(off.results?.acceleration).toBeCloseTo(
      (0.005 * G + 0.2 * G * 360 * TILT_PER_DEGREE) / 0.205,
      9,
    );
    expect(on.results?.acceleration).toBeCloseTo((0.005 * G) / 0.205, 9);
    expect(off.results?.measuredAcceleration).not.toBeCloseTo(
      on.results?.measuredAcceleration ?? 0,
      3,
    );
    expect(csv).toContain('the run went as the apparatus stood');
    expect(notices).toHaveLength(2);
  });

  it('runs the same at any frame rate: samples, results, end state', async () => {
    const runs = [];
    for (const dt of [1 / 300, 1 / 60, 1 / 10]) {
      const { game } = await assembled({ extra: ['hanger', 'rider1', 'rider2'], gateB: 0.7 });
      release(game);
      const run = session(game).run!;
      runUntilDone(game, dt);
      const count = run.sampleCount;
      runs.push({
        results: run.results,
        samples: [run.sampleTimes, ...run.sampleValues].map((s) =>
          Array.from(s.subarray(0, count)),
        ),
        final: run.value('distance'),
      });
      game.dispose();
    }
    const [reference] = runs;
    for (const r of runs) expect(r).toEqual(reference);
    expect(reference?.results?.acceleration).toBeCloseTo((0.015 * G) / 0.215, 12);
  }, 30_000); // three air-track runs at 300, 60 and 10 Hz: past 5 s when the machine is loaded

  it('Continue: the assembly and the hung masses come back fitted, runs do not', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ extra: ['hanger', 'rider1', 'mass1', 'sensor'] }, storage);
    slide(game, 'gateB', 0.5);
    release(game);
    frames(game, 1);
    // Where its desk stood: the track's bench is nearer than the lever's dials (activeStation.test).
    placePlayer(game, AT_TABLE);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    expect(again.systems.statuses().filter((s) => s.status === 'failed')).toEqual([]);
    expect(again.stations.activeStation()?.id).toBe(NEWTON);
    const s = session(again);
    expect(s.parameters).toEqual({
      hangingMass: 0.01,
      gliderMass: 0.3,
      gateB: 0.5,
      timerResolution: 0.001,
    });
    expect(s.state).toBe('configured');
    expect(s.run).toBeNull();
    expect(view(again).assembled).toEqual([
      'track',
      'foot',
      'blower',
      'hose',
      'glider',
      'glider-mass',
      'pulley',
      'string',
      'hanger',
      'rider',
      'gate-a',
      'gate-b',
      'timer',
      'motion-sensor',
    ]);
    expect(view(again).notices).toEqual([]); // the adjustments were saved with their pieces
    expect(view(again).runBlock).toBeNull();
    again.stations.slideByHand(at(PIECES.glider), 'draw', 0);
    again.stations.letGo(at(PIECES.glider), 'draw');
    expect(session(again).state).toBe('running');
  });
});

describe('air track by hand: the hand slides (HandleSystem)', () => {
  it('drags the glider back with the left button and lets go against the launcher: RUN', async () => {
    const { game } = await assembled();
    placePlayer(game, wing([20.35, 0, -4.9]));
    frames(game, 0.2); // standing where physics leaves the player, before looking
    const glider = position(game, 'glider');
    lookAt(game, [glider[0], glider[1] + 0.01, glider[2]]);
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(at(PIECES.glider));
    expect(game.interaction.clickAction(at(PIECES.glider))?.label).toBe('Drag the Glider');
    game.input.press('throw');
    frames(game, H);
    expect(game.handles.sliding).toEqual({ entityId: at(PIECES.glider), handleId: 'draw' });
    // Along the track to 0.3 m, then back to the launcher.
    lookAt(game, onTrack(game, [-0.45 + 0.3, 0.0745, 0]));
    frames(game, 2 * H);
    expect(view(game).pose.sample.distance).toBeCloseTo(0.3, 2);
    expect(session(game).state).toBe('configured');
    lookAt(game, onTrack(game, [-0.45 - 0.3, 0.0745, 0])); // past the launcher: stops there
    frames(game, 2 * H);
    expect(view(game).pose.sample.distance).toBe(0);
    game.input.release('throw');
    frames(game, 2 * H);
    expect(game.handles.sliding).toBeNull();
    expect(session(game).state).toBe('running');
  });

  it('drags gate B along the rail to a preset of x_B', async () => {
    const { game } = await assembled();
    placePlayer(game, wing([18.6, 0, -5.25]));
    frames(game, 0.2); // standing where physics leaves the player, before looking
    const gate = position(game, 'gateB');
    lookAt(game, [gate[0], gate[1] + 0.03, gate[2]]);
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(at(PIECES.gateB));
    expect(game.interaction.clickAction(at(PIECES.gateB))?.label).toBe('Drag the Light gate B');
    game.input.press('throw');
    frames(game, H);
    expect(game.handles.sliding).toEqual({ entityId: at(PIECES.gateB), handleId: 'slide' });
    lookAt(game, onTrack(game, [-0.45 + 0.42, 0.07, 0]));
    frames(game, 2 * H);
    game.input.release('throw');
    frames(game, H);
    expect(session(game).parameters.gateB).toBe(0.4);
    expect(session(game).state).toBe('configured'); // a slide is no release
  });
});

// Phase N8b: wrong setups run physically wrong — in the run's physics, never as a label; the
// readings stay the run's own, the notices say what is wrong.
describe('air track by hand: wrong setups run physically wrong (Phase N8b)', () => {
  it('a glider goes on either way along the track, never across it', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['foot', 'blower', 'hose'] as const) expect(fit(game, piece)).toBe(true);
    expect(fit(game, 'glider', 1)).toBe(false);
    expect(blocked.at(-1)).toBe(
      'Turned across, the Air-track glider does not go in: turn it a quarter turn (mouse wheel).',
    );
    expect(fit(game, 'glider', 2)).toBe(true);
    expect(game.stations.fitState(at(PIECES.glider))).toMatchObject({ mistake: null, left: 0 });
  });

  it('a pulley turned back over the bench: the hanger rests on the bench and pulls nothing', async () => {
    const { game, notices } = await lab();
    for (const piece of ['foot', 'blower', 'hose', 'glider'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(fit(game, 'pulley', 1)).toBe(false); // its clamp does not go on turned across
    expect(fit(game, 'pulley', 2)).toBe(true);
    expect(game.stations.fitState(at(PIECES.pulley))?.mistake).toBe('turned');
    expect(view(game).pose.piece?.('pulley').quarter).toBe(2);
    for (const piece of ['string', 'gateA', 'gateB', 'timer', 'hanger', 'rider1'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    plugLeads(game);
    expect(slide(game, 'gateB', 0.6)).toBe(true);
    adjust(game);
    placePlayer(game, AT_TABLE);
    expect(view(game).notices).toEqual(['The Bench pulley is fitted the wrong way round.']);
    expect(session(game).parameters.hangingMass).toBeCloseTo(0.01, 12); // what was hung
    release(game);
    runUntilDone(game);
    expect(notices).toContain('The Bench pulley is fitted the wrong way round.');
    const run = session(game).history.at(-1)!;
    // Nothing pulls: launched at 0.3 m/s, it coasts — both gates time the same speed.
    expect(run.results?.acceleration).toBe(0);
    expect(run.results?.force).toBe(0);
    expect(run.results?.speedA).toBeCloseTo(0.3, 9);
    expect(run.results?.speedB).toBeCloseTo(0.3, 9);
    // Phase N8c: flagged in its record and CSV, as an adjustment off is (D5).
    expect(run.flags).toEqual(['pulley:turned']);
    const csv = runCsv(run);
    expect(csv).toContain(
      '# Flags: pulley:turned (adjustments off or pieces not fitted right when it ran; the run went as the apparatus stood: each notice says how)',
    );
    expect(csv).toContain('# Flag pulley:turned: the pulley was fitted the wrong way round');
  });

  it('a gate whose lead is left out of the timer times nothing; the notice says what is left', async () => {
    const { game } = await assembled({ unplugged: true, extra: ['hanger'] });
    expect(view(game).notices).toEqual([
      "Still to do on the Digital timer: Plug gate A's lead into the timer's socket A.",
    ]);
    expect(act(game, at(PIECES.timer), 'finish')).toBe(true); // gate A's only
    expect(view(game).notices).toEqual([
      "Still to do on the Digital timer: Plug gate B's lead into the timer's socket B.",
    ]);
    release(game);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    expect(run.results?.blockedA).toBeGreaterThan(0);
    expect(run.results?.blockedB).toBe(0);
    expect(run.results?.timeAB).toBe(0);
    expect(run.results?.measuredAcceleration).toBe(0);
    expect(run.flags).toEqual(['timer:gate-b-lead:undone']);
    expect(runCsv(run)).toContain(
      `# Flag timer:gate-b-lead:undone: on the timer, "Plug gate B's lead into the timer's socket B": not done`,
    );
  });

  it('the gates’ leads crossed at the timer: t_AB never comes, a comes out negative', async () => {
    const { game } = await assembled({ unplugged: true, extra: ['hanger'] });
    // E plugs a lead where it goes; G (its other offer) into the other socket.
    expect(game.interaction.secondaryAction(at(PIECES.timer))?.label).toBe(
      "Plug gate A's lead into socket B",
    );
    plugLeads(game, { a: true, b: true });
    expect(view(game).notices).toEqual([
      "Done wrong on the Digital timer: Plug gate A's lead into socket B.",
      "Done wrong on the Digital timer: Plug gate B's lead into socket A.",
    ]);
    release(game);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    const right = closedForm(0.2, 0.005, 0.6);
    // Socket A timed the far gate, socket B the near one.
    expect(run.results?.blockedA).toBeCloseTo(right.blockedB, 9);
    expect(run.results?.blockedB).toBeCloseTo(right.blockedA, 9);
    expect(run.results?.timeAB).toBe(0);
    expect(run.results?.measuredAcceleration).toBeLessThan(0);
    expect(run.flags).toEqual(['timer:gate-a-lead:wrong', 'timer:gate-b-lead:wrong']);
    expect(runCsv(run)).toContain(
      `# Flag timer:gate-a-lead:wrong: on the timer, "Plug gate A's lead into the timer's socket A": done the wrong way (Plug gate A's lead into socket B)`,
    );
  });
});
