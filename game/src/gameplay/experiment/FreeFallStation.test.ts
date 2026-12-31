import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { RawContent } from '../../game/content';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { BEFORE_STATION_SHELF, takeFromShelf, walk } from '../../game/stockTesting';
import { bundledContent } from '../../content';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { readings } from '../../simulation/measurement';
import { type DropView, dropHeight, releaseHeight } from './StationSystem';

// Free fall by hand (Phase N3): the tower in the tall-rig corner is a work position (its desk,
// dials, buttons, display and monitor gone); its pieces are taken from the hall's cabinets (C4,
// B1) and fitted where their steps put them — the electromagnet on the carriage rail, the steel
// ball held up to it, the light gate on the foot, the timer by it — h slid on the scale with the
// electromagnet, the light gate plumbed under it (an adjustment: never a gate for RUN, D5), RUN by
// switching the electromagnet off. The model, its inputs and its results are the desk's.

const H = 1 / 60;
const LAB = 'physics-lab';
/** The tower stands on its floor bay in Kinematics (Phase N11), its shelf FF beside it. */
const CORNER = 'phys-kinematics';
const at = (id: string) => `${CORNER}/${id}`;
const TOWER = at('tower');
/** Before the tower, 1.4 m out on its front (the ball falls on that side: east, the tower turned π/2). */
const AT_TOWER: Vec3 = [-3.05, 0, -16.6];
/** From its parts shelf FF, beside the tower, to before it. */
const FROM_SHELF: readonly Vec3[] = [AT_TOWER];
const PIECES = {
  magnet: 'tower-magnet',
  ball: 'tower-ball',
  gate: 'tower-light-gate',
  timer: 'tower-timer',
  sensor: 'tower-motion-sensor',
} as const;
type PieceName = keyof typeof PIECES;
const ASSEMBLY: readonly PieceName[] = ['magnet', 'ball', 'gate', 'timer'];
const SHELVES: Record<PieceName, string> = {
  magnet: 'FF3',
  ball: 'FF3',
  gate: 'FF2',
  timer: 'FF1',
  sensor: 'FF1',
};
const PLUMB_NOTICE =
  'The light gate is not plumb under the electromagnet: 25 mm or more aside, the ball misses its beam and the timer reads nothing.';
/** Phase N8d: the pieces fitted in detail (their steps' `fit`) and the sockets they are aimed at. */
const DETAILED: Partial<Record<PieceName, string>> = { gate: 'gate', timer: 'timer' };
/** The tower's landing point (its item's 0.22 m before it, the tower turned π/2), the ball's radius. */
const LANDING: Vec3 = [-4.45 + 0.22, 0, -16.6];
const R = 0.025;

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): DropView => {
  const station = game.stations.view(TOWER);
  if (station?.kind !== 'drop') throw new Error(`${TOWER} is not a free-fall station`);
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

/** A release from rest, written out independently of the model and the station. */
const fallTime = (h: number, g: number) => Math.sqrt((2 * h) / g);
const impactVelocity = (h: number, g: number) => -Math.sqrt(2 * g * h);

/** New game, then the developer jump to the Physics Lab (setup only). */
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
 * Takes a piece into the hands: from its cabinet's shelf (opened first) and carried into the
 * corner, or, out of the stock already, off the floor before the tower where it was put down.
 */
function take(game: Game, piece: PieceName): void {
  if (game.interaction.heldId === id(piece)) return; // still in hand (a fit refused)
  if (game.stock.isStored(id(piece))) {
    takeFromShelf(game, id(piece), BEFORE_STATION_SHELF);
    walk(game, FROM_SHELF);
  } else {
    placePlayer(game, AT_TOWER);
    frames(game, 0.1);
    expect(act(game, id(piece), 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id(piece));
  frames(game, 0.1);
}

/**
 * Takes a piece and fits it, aimed at the tower (its step decides where it goes): true if done. A
 * piece fitted in detail (Phase N8d) is aimed at its socket and turned `quarter` quarter turns from
 * square (0: the right way round) first.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  const socket = DETAILED[piece];
  if (socket) {
    aimAtMount(game, TOWER, socket);
    turnHeldTo(game, TOWER, quarter);
    aimAtMount(game, TOWER, socket);
  }
  const done = act(game, TOWER, 'attach');
  frames(game, 0.1);
  return done;
}

/**
 * Phase N8d: the timer's leads plugged in (its finishing actions, E at it, in order): the
 * electromagnet's into socket A, the light gate's into socket B — or (`wrong`) each into the other.
 */
function plugLeads(game: Game, wrong: { magnet?: boolean; gate?: boolean } = {}): void {
  placePlayer(game, AT_TOWER);
  frames(game, 0.1);
  expect(act(game, id('timer'), wrong.magnet ? 'finish-wrong' : 'finish'), 'magnet lead').toBe(
    true,
  );
  expect(act(game, id('timer'), wrong.gate ? 'finish-wrong' : 'finish'), 'gate lead').toBe(true);
}

const slide = (game: Game, piece: PieceName, value: number) =>
  game.stations.slideByHand(id(piece), 'slide', value);
/** The electromagnet's switch: RUN, or after a run the ball put back on it (RESET). */
const trigger = (game: Game) => act(game, id('magnet'), 'trigger');

/** Every gating piece fitted (and those asked), h slid to `height`, the gate plumbed unless asked not. */
async function assembled(
  options: {
    extra?: readonly PieceName[];
    plumb?: boolean;
    height?: number;
    /** Phase N8d: the timer's leads left out. */
    unplugged?: boolean;
  } = {},
  storage?: MemorySaveStorage,
  content?: RawContent,
) {
  const booted = await lab(storage, content);
  for (const piece of [...ASSEMBLY, ...(options.extra ?? [])]) {
    expect(fit(booted.game, piece), piece).toBe(true);
  }
  if (options.unplugged !== true) plugLeads(booted.game);
  expect(slide(booted.game, 'magnet', options.height ?? 1.5)).toBe(true);
  if (options.plumb !== false) expect(slide(booted.game, 'gate', 0)).toBe(true);
  placePlayer(booted.game, AT_TOWER);
  return booted;
}

describe('free fall by hand: assembly', () => {
  it('starts unassembled at its work position: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'tower-desk',
      'dial-height',
      'tower-dial-gravity',
      'tower-dial-resolution',
      'tower-button-run',
      'tower-button-stop',
      'tower-button-reset',
      'tower-display',
      'tower-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.session.parameters).toEqual({ height: 1.5, gravity: 9.81, resolution: 0.01 });
    expect(v.runBlock).toBe("First clamp the electromagnet on the tower's carriage rail.");
    expect(v.assembled).toEqual(['tower']);
    // Nothing read without its instrument (Q1).
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    expect(v.ballRadius).toBe(R);
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(SHELVES[name]);
    }
    // The tower draws no carriage until the electromagnet is on it.
    expect(game.stations.mountFitted(TOWER, 'magnet')).toBe(false);
  });

  it('fits each piece where its step puts it; out of order it is refused with the reason', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'ball')).toBe(false);
    expect(blocked.at(-1)).toBe("First clamp the electromagnet on the tower's carriage rail.");
    expect(game.interaction.heldId).toBe(id('ball')); // still in the hand
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'magnet')).toBe(true);
    expect(game.stations.mountFitted(TOWER, 'magnet')).toBe(true);
    // The tower draws the electromagnet as its carriage, at the h its slide starts at (1.5 m).
    expect(game.entityStates.get(id('magnet'), 'drawn')).toBe(true);
    expect(game.entityStates.get(id('magnet'), 'mount')).toBe(`${TOWER}/magnet`);
    expect(game.entityStates.get(id('magnet'), 'slide')).toBe(1.5);
    expect(fit(game, 'ball')).toBe(true);
    // The ball is its own mesh, held under the magnet: its lowest point at h above the floor.
    expect(game.entityStates.get(id('ball'), 'drawn')).toBe(false);
    close(position(game, 'ball'), [LANDING[0], 1.5 + R, LANDING[2]]);
    expect(view(game).runBlock).toBe(
      'Set the drop height h on the scale first: slide the electromagnet.',
    );
    expect(slide(game, 'magnet', 2.04)).toBe(true); // snapped to the model's 0.1 m grid
    expect(session(game).parameters.height).toBe(2);
    expect(game.entityStates.get(TOWER, 'param.height')).toBe(2);
    expect(releaseHeight(session(game))).toBe(2); // the carriage drawn there
    frames(game, H);
    close(position(game, 'ball'), [LANDING[0], 2 + R, LANDING[2]]);
    expect(
      view(game).checklist.find((s) => s.instruction.startsWith('Drag the electromagnet'))?.done,
    ).toBe(true);
    expect(view(game).runBlock).toBe("Stand the light gate on the tower's foot first.");
    expect(fit(game, 'gate')).toBe(true);
    // 3 cm off the ball's path until it is plumbed.
    // 0.03 m along the tower's own x (its turn: −z).
    close(position(game, 'gate'), [LANDING[0], 0.002 + 0.07, LANDING[2] - 0.03]);
    expect(fit(game, 'timer')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    expect(view(game).assembled).toEqual(['tower', 'magnet', 'ball', 'light-gate', 'timer']);
    // Taken off: refused while the ball is on it; its step is to do again.
    expect(act(game, id('magnet'), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Steel ball, 50 mm off it first.');
    expect(act(game, id('ball'), 'detach')).toBe(true);
    frames(game, 0.1);
    expect(game.interaction.heldId).toBe(id('ball'));
    expect(game.entityStates.get(TOWER, 'setup.ball')).toBe(false);
    expect(view(game).runBlock).toBe('Put the steel ball on the electromagnet first.');
  });

  it('a reading needs its instruments: the timer with its gate; the motion sensor for the graphs', async () => {
    const { game } = await assembled();
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual(['fall-time', 'impact-velocity']);
    expect([...offered.graphs]).toEqual([]);
    expect(fit(game, 'sensor')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.graphs]).toEqual(['height-time', 'velocity-time', 'acceleration-time']);
    // The gate taken off: the timer stays by the tower but reads nothing without it.
    expect(act(game, id('gate'), 'detach')).toBe(true);
    expect(view(game).assembled).not.toContain('timer');
    expect([...view(game).offered!.results]).toEqual([]);
    expect(view(game).runBlock).toBe("Stand the light gate on the tower's foot first.");
    // The assembly view's column: the timer is still on its place by the tower, not elsewhere.
    game.assembly.open(TOWER);
    expect(game.assembly.column()!.pieces.find((p) => p.name === 'Timer')).toMatchObject({
      mark: 'missing',
      brought: null,
      hint: '',
    });
  });

  // Owner's screenshot (2026-12-07): the timer set down on the floor at the tower's foot was listed
  // "Lies elsewhere: bring it here" and missing from the tray — its centre (5 cm up) is 1.6 m below
  // the 3.3 m tower's centre, past the same-floor height then measured from that centre.
  it.each([
    ['left', -0.35],
    ['right', 0.35],
  ])(
    'a timer set down on the floor at the tower’s foot (%s) is brought: in the tray, by it',
    async (_, dx) => {
      const { game } = await lab();
      for (const piece of ['magnet', 'ball', 'gate'] as const)
        expect(fit(game, piece), piece).toBe(true);
      take(game, 'timer');
      game.interaction.drop();
      frames(game, 0.2);
      const tower = game.world.entity(TOWER)!.pose.position;
      const timer = game.world.entity(id('timer'))!;
      expect(game.physics.drive(id('timer'))).toBe(true);
      // Beside its foot along the tower's own x (turned π/2: −z), clear of the landing pad before it.
      timer.pose.position.splice(0, 3, tower[0], 0.06, tower[2] - dx);
      timer.pose.rotation.splice(0, 4, 0, 0, 0, 1);
      game.physics.stopDriving(id('timer'));
      frames(game, 1);
      expect(game.interaction.heldId).toBeNull();
      expect(game.stations.mountFitted(TOWER, 'timer')).toBe(false);
      // Resting on the floor, more than 1.6 m below the tower's centre.
      expect(tower[1] - timer.pose.position[1]).toBeGreaterThan(1.6);
      game.assembly.open(TOWER);
      expect(game.assembly.tray().map((p) => p.entityId)).toEqual([id('timer')]);
      expect(game.assembly.column()!.pieces.find((p) => p.name === 'Timer')).toMatchObject({
        mark: 'missing',
        brought: 'near',
        hint: '',
      });
      game.setLanguage('vi');
      expect(game.assembly.column()!.pieces.find((p) => p.name === 'Đồng hồ')?.brought).toBe(
        'near',
      );
    },
  );

  it("turns the timer's range switch through d's presets; g is the tablet's simulation (D6)", async () => {
    const { game } = await assembled();
    expect(act(game, id('timer'), 'turn-up')).toBe(true);
    expect(session(game).parameters.resolution).toBe(0.1);
    expect(act(game, id('timer'), 'turn-up')).toBe(true);
    expect(session(game).parameters.resolution).toBe(0.001);
    expect(game.stations.simulate(TOWER, 'gravity', 1.62)).toBeNull();
    expect(session(game).parameters.gravity).toBe(1.62);
    // h is the electromagnet's slide, never a simulation; nor is it set by a command.
    expect(game.stations.simulate(TOWER, 'height', 2)).toBe(
      'Only what no real lab can set is set as a simulation.',
    );
    expect(game.stations.refusal(TOWER, 'set', 'height', 2)).toBe(
      'Do this with the apparatus itself.',
    );
  });
});

describe('free fall by hand: the guide after the assembly', () => {
  it('the card goes on: the run on its piece, the wait, the results on the timer, the notes', async () => {
    // h slid to 1.5 m, its default: the slide changes nothing, so "adjusted" is not marked yet.
    const { game } = await assembled({ height: 1.5 });
    const heightStep = () =>
      view(game).checklist[view(game).definition.procedure.findIndex((p) => p.id === 'height')]
        ?.done;
    expect(heightStep()).toBe(false);
    expect(game.assembly.next(TOWER)).toBeNull(); // assembled: the old card went blank here
    expect(game.assembly.guide(TOWER)).toMatchObject({
      kind: 'run',
      entityId: id('magnet'),
      key: 'interact',
      note: null,
    });
    expect(game.assembly.guide(TOWER)?.text).toMatch(/press E: Switch off the electromagnet\.$/);
    expect(game.stations.readResults(TOWER)).toBe(false); // no completed run to read

    expect(trigger(game)).toBe(true);
    // The run started with h as it was: the setting is confirmed (the HUD's step no longer sticks).
    expect(heightStep()).toBe(true);
    expect(game.stations.reached(TOWER, 'adjusted:height')).toBe(true);
    expect(game.assembly.guide(TOWER)).toMatchObject({ kind: 'running', key: 'look' });

    runUntilDone(game);
    expect(game.assembly.guide(TOWER)).toMatchObject({
      kind: 'results',
      entityId: id('timer'),
      key: 'interact',
    });
    // Read on the Lab tablet: the same "viewed" as E on the timer, no results panel asked for.
    const viewed: GameEvents['ExperimentResultsViewed'][] = [];
    game.events.subscribe('ExperimentResultsViewed', (e) => viewed.push(e));
    expect(game.stations.readResults(TOWER)).toBe(true);
    expect(viewed).toEqual([{ stationId: TOWER, on: 'tablet' }]);
    expect(game.stations.reached(TOWER, 'viewed')).toBe(true);
    expect(
      view(game).checklist.find((s) => s.instruction.startsWith('Open the results'))?.done,
    ).toBe(true);
    // Then the experiment's own lines still to tick ("look" and "record" are already).
    expect(game.assembly.guide(TOWER)).toMatchObject({
      kind: 'note',
      step: 'note.repeat',
      key: 'drag',
      text: 'Drop again from another height, e.g. 0.5 m, and compare t.',
    });
    // Another run: its results are still to read, whatever was read of the first one.
    const readStep = () =>
      view(game).checklist.find((s) => s.instruction.startsWith('Open the results'))?.done;
    expect(trigger(game)).toBe(true); // the ball back on the magnet
    expect(readStep()).toBe(true);
    expect(trigger(game)).toBe(true);
    runUntilDone(game);
    expect(readStep()).toBe(false);
    expect(game.assembly.guide(TOWER)).toMatchObject({ kind: 'results' });
    expect(game.stations.readResults(TOWER)).toBe(true);
    expect(readStep()).toBe(true);
  });

  it('a setting the procedure asks for on a knob comes first: optional, the run named', async () => {
    // Test data: the procedure's "adjusted" step on d, which only the timer's range switch sets.
    const raw = structuredClone(bundledContent) as unknown as {
      experiments: { id: string; procedure: { id: string; done: object }[] }[];
    };
    const freeFall = raw.experiments.find((e) => e.id === 'free-fall')!;
    freeFall.procedure = freeFall.procedure.map((p) =>
      p.id === 'height' ? { ...p, done: { kind: 'adjusted', parameter: 'resolution' } } : p,
    );
    const { game } = await assembled({}, undefined, raw as unknown as RawContent);
    const card = game.assembly.guide(TOWER);
    expect(card).toMatchObject({ kind: 'setting', entityId: id('timer'), key: null });
    expect(card?.note).toMatch(
      /^Optional: the value set now works too\. To start: .+electromagnet/,
    );
    // Its milestone is an entity state (the wall screen's guide ticks its step by it), written once
    // reached: none before (the save is not grown by a false for each milestone).
    expect(game.entityStates.get(TOWER, 'milestone.adjusted:resolution')).toBeUndefined();
    expect(act(game, id('timer'), 'turn-up')).toBe(true);
    expect(game.entityStates.get(TOWER, 'milestone.adjusted:resolution')).toBe(true);
    expect(game.assembly.guide(TOWER)?.kind).toBe('run');
  });

  it('a setting the procedure asks for after the run is neither asked first nor ticked by the run', async () => {
    // Test data: an "adjusted" step after the run (a change between runs, like refraction's block
    // turned round or the energy track's sail), on d, which only the timer's range switch sets.
    const raw = structuredClone(bundledContent) as unknown as {
      experiments: { id: string; procedure: object[] }[];
    };
    const freeFall = raw.experiments.find((e) => e.id === 'free-fall')!;
    freeFall.procedure.push({
      id: 'again',
      instruction: 'Change the timer’s range and drop again.',
      vi: { instruction: 'Đổi thang đo của đồng hồ rồi thả lại.' },
      done: { kind: 'adjusted', parameter: 'resolution' },
    });
    const { game } = await assembled({ height: 2.5 }, undefined, raw as unknown as RawContent);
    const done = (id: string) =>
      view(game).checklist[view(game).definition.procedure.findIndex((p) => p.id === id)]?.done;
    expect(game.assembly.guide(TOWER)?.kind).toBe('run'); // not a setting before the run
    expect(trigger(game)).toBe(true);
    expect(done('height')).toBe(true); // before the run: confirmed by it
    expect(done('again')).toBe(false); // after the run: still to do
    expect(game.stations.reached(TOWER, 'adjusted:resolution')).toBe(false);
  });
});

describe('free fall by hand: the run', () => {
  it('RUN is switching the electromagnet off: the model drops the ball, the results are the theory', async () => {
    const { game, blocked } = await assembled({ height: 2.5 });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    // No RUN button: the station names where it starts.
    game.events.publish('ExperimentCommand', { stationId: TOWER, command: 'run' });
    expect(blocked.at(-1)).toBe('This run starts at the electromagnet, by hand.');
    expect(session(game).state).toBe('configured');
    expect(game.interaction.primaryAction(id('magnet'))?.label).toBe(
      'Switch off the electromagnet',
    );
    const { driven } = game.physics.stats();
    expect(trigger(game)).toBe(true);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toEqual({
      height: 2.5,
      gravity: 9.81,
      resolution: 0.01,
      initialVelocity: 0,
      // Phase N8d: the tower set up as it should be (setup inputs as they come from the pieces).
      ballRadius: 0.025,
      gateOffset: 0,
      magnetLead: 1,
      gateLead: 1,
    });
    expect(run.flags).toEqual([]);
    // Working the switch again while it falls is refused; the slide waits for the run.
    expect(trigger(game)).toBe(false);
    expect(slide(game, 'magnet', 1)).toBe(false);
    let lowest = Infinity;
    for (let i = 0; i < 400 && session(game).state === 'running'; i++) {
      game.update(H);
      const y = run.value('y');
      // One source: the station's height, the ball's place, all the run's own y.
      expect(dropHeight(session(game))).toBe(y);
      close(position(game, 'ball'), [LANDING[0], y + R, LANDING[2]], 5); // (its turned frame: float32)
      expect(releaseHeight(session(game))).toBe(2.5); // the carriage stays where it let go
      lowest = Math.min(lowest, y);
    }
    expect(session(game).state).toBe('completed');
    expect(lowest).toBe(0); // on the floor
    expect(game.physics.stats().driven).toBe(driven); // Rapier never moved the ball
    const t = fallTime(2.5, 9.81);
    const v = impactVelocity(2.5, 9.81);
    expect(completed).toHaveLength(1);
    expect(completed[0]?.results['fall-time']).toBeCloseTo(t, 12);
    expect(completed[0]?.results['impact-velocity']).toBeCloseTo(v, 10);
    expect(run.theory()?.fallTime).toBeCloseTo(t, 14);
    expect(game.state.progression.completedExperiments).toContain('free-fall');
    expect(view(game).checklist.find((s) => s.instruction.startsWith('Switch'))?.done).toBe(true);
    // The timer reads the run's own fall time at its recorded d; the simulated value stays exact.
    const [timer] = readings(view(game).definition, run);
    expect(timer).toMatchObject({
      result: 'fall-time',
      resolution: 0.01,
      simulated: completed[0]?.results['fall-time'],
      text: (Math.round(t / 0.01) * 0.01).toFixed(2),
    });
    expect(act(game, id('timer'), 'view-results')).toBe(true);
    // After the run the switch puts the ball back on the electromagnet (RESET).
    expect(game.interaction.primaryAction(id('magnet'))?.label).toBe(
      'Put the ball back on the electromagnet',
    );
    expect(trigger(game)).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(session(game).run).toBeNull();
    expect(dropHeight(session(game))).toBe(2.5);
    frames(game, H);
    close(position(game, 'ball'), [LANDING[0], 2.5 + R, LANDING[2]]);
    expect(view(game).checklist.find((s) => s.instruction.startsWith('Put the ball'))?.done).toBe(
      true,
    );
    expect(session(game).history).toHaveLength(1);
  });

  it('a gate not plumb never stops RUN: the run goes, is noticed, flagged in its record and CSV', async () => {
    const { game, notices } = await assembled({ plumb: false });
    expect(view(game).runBlock).toBeNull();
    expect(view(game).notices).toEqual([PLUMB_NOTICE]);
    expect(trigger(game)).toBe(true);
    expect(notices).toEqual([PLUMB_NOTICE]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['gate-plumb']);
    expect(runCsv(off)).toContain('# Flags: gate-plumb (adjustments off when it ran;');
    // Phase N8d: it ran as it stood — the gate 30 mm aside, past the ball's 25 mm radius: the ball
    // fell past its beam, the timer was never stopped and read nothing.
    expect(off.inputs.gateOffset).toBeCloseTo(0.03, 12);
    expect(off.results?.['fall-time']).toBe(0);
    expect(off.results?.['impact-velocity']).toBe(0);
    expect(trigger(game)).toBe(true); // the ball back on the magnet
    expect(slide(game, 'gate', 0.004)).toBe(true); // within 5 mm: plumb
    expect(view(game).notices).toEqual([]);
    expect(trigger(game)).toBe(true);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    // Within its standard the residual still counts (4 mm aside), and the ball cuts the beam: the
    // timer reads the fall, each result from its own run, never adjusted.
    expect(on.inputs.gateOffset).toBeCloseTo(0.004, 12);
    expect(on.results?.['fall-time']).toBeCloseTo(fallTime(1.5, 9.81), 12);
    expect(on.results?.['impact-velocity']).toBeCloseTo(impactVelocity(1.5, 9.81), 10);
    expect(notices).toHaveLength(1);
  });

  it('a gate less than the ball’s radius aside still times the fall, yet is noticed and flagged', async () => {
    const { game } = await assembled({ plumb: false });
    expect(slide(game, 'gate', 0.02)).toBe(true); // 20 mm: out of the 5 mm standard, inside 25 mm
    expect(view(game).notices).toEqual([PLUMB_NOTICE]);
    expect(trigger(game)).toBe(true);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    expect(run.flags).toEqual(['gate-plumb']);
    expect(run.results?.['fall-time']).toBeCloseTo(fallTime(1.5, 9.81), 12);
  });

  it('the light gate goes on either way along its beam, never across it (its step is fitted in detail)', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['magnet', 'ball'] as const) expect(fit(game, piece), piece).toBe(true);
    expect(fit(game, 'gate', 1)).toBe(false);
    expect(blocked.at(-1)).toBe(
      'Turned across, the Light gate does not go in: turn it a quarter turn (mouse wheel).',
    );
    expect(fit(game, 'gate', 2)).toBe(true);
    expect(game.stations.fitState(id('gate'))).toMatchObject({ mistake: null, left: 0 });
    expect(game.entityStates.get(id('gate'), 'fit.turn')).toBe(2); // it sits half a turn round
  });

  it('the timer’s leads left out: it is never started or stopped, reads nothing; the notice says what is left', async () => {
    const { game } = await assembled({ unplugged: true });
    expect(view(game).notices).toEqual([
      "Still to do on the Digital timer: Plug the electromagnet's lead into the timer's socket A (start).",
    ]);
    // E plugs them in order: the electromagnet's first. One lead only is still no timing.
    expect(act(game, id('timer'), 'finish')).toBe(true);
    expect(view(game).notices).toEqual([
      "Still to do on the Digital timer: Plug the light gate's lead into the timer's socket B (stop).",
    ]);
    expect(trigger(game)).toBe(true);
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    expect(run.inputs).toMatchObject({ magnetLead: 1, gateLead: 0 });
    expect(run.results?.['fall-time']).toBe(0);
    expect(run.results?.['impact-velocity']).toBe(0);
    expect(run.flags).toEqual(['timer:gate-lead:undone']);
    expect(runCsv(run)).toContain(
      `# Flag timer:gate-lead:undone: on the timer, "Plug the light gate's lead into the timer's socket B (stop)": not done`,
    );
  });

  it('the leads plugged into each other’s sockets: the timer starts when the ball lands and reads nothing', async () => {
    const { game, notices } = await assembled({ unplugged: true });
    expect(game.interaction.secondaryAction(id('timer'))?.label).toBe(
      "Plug the electromagnet's lead into socket B",
    );
    plugLeads(game, { magnet: true, gate: true });
    expect(view(game).notices).toEqual([
      "Done wrong on the Digital timer: Plug the electromagnet's lead into socket B.",
      "Done wrong on the Digital timer: Plug the light gate's lead into socket A.",
    ]);
    expect(trigger(game)).toBe(true);
    expect(notices).toContain(
      "Done wrong on the Digital timer: Plug the light gate's lead into socket A.",
    );
    runUntilDone(game);
    const run = session(game).history.at(-1)!;
    expect(run.inputs).toMatchObject({ magnetLead: -1, gateLead: -1 });
    expect(run.results?.['fall-time']).toBe(0);
    expect(run.flags).toEqual(['timer:magnet-lead:wrong', 'timer:gate-lead:wrong']);
    expect(runCsv(run)).toContain(
      `# Flag timer:magnet-lead:wrong: on the timer, "Plug the electromagnet's lead into the timer's socket A (start)": done the wrong way (Plug the electromagnet's lead into socket B)`,
    );
  });

  it('refuses a release higher than its room and column allow, with the reason', async () => {
    // The same room with a 2.7 m ceiling: the release reaches 2.7 − 0.3 − 2 × 0.025 = 2.35 m.
    // Its doorway onto the gallery (both sides of it) comes down to fit under the lower ceiling.
    const content = structuredClone(bundledContent);
    type Opening = { wall: string; center: number; height: number };
    const rooms = content.rooms as { id: string; bounds: { max: number[] }; openings: Opening[] }[];
    const corner = rooms.find((r) => r.id === CORNER)!;
    corner.bounds.max[1] = 2.7;
    const toHall = corner.openings.filter((o) => o.wall === 'south');
    const fromHall = rooms
      .find((r) => r.id === LAB)!
      .openings.filter((o) => o.wall === 'north' && toHall.some((t) => t.center === o.center));
    for (const opening of [...toHall, ...fromHall]) opening.height = 2.4;
    const { game, blocked } = await assembled({ height: 2.4 }, undefined, content);
    const high = 'Too high: this tower releases from up to 2.35 m. Lower h.';
    expect(view(game).runBlock).toBe(high);
    expect(trigger(game)).toBe(false);
    expect(blocked.at(-1)).toBe(high);
    expect(session(game).run).toBeNull();
    expect(slide(game, 'magnet', 2.3)).toBe(true);
    expect(view(game).runBlock).toBeNull();
  });

  it('runs the same at any frame rate: samples, results', async () => {
    const runs = [];
    for (const dt of [1 / 300, 1 / 60, 1 / 10]) {
      const { game } = await assembled({ height: 1.2 });
      trigger(game);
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
    expect(reference?.results?.['fall-time']).toBeCloseTo(fallTime(1.2, 9.81), 12);
  });

  it('Continue: the assembly and h come back fitted, runs do not', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ height: 2.3, extra: ['sensor'] }, storage);
    expect(game.stations.simulate(TOWER, 'gravity', 1.62)).toBeNull();
    trigger(game);
    frames(game, 0.2);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    expect(again.systems.statuses().filter((s) => s.status === 'failed')).toEqual([]);
    const s = session(again);
    expect(s.parameters).toEqual({ height: 2.3, gravity: 1.62, resolution: 0.01 });
    expect(s.state).toBe('configured');
    expect(s.run).toBeNull();
    expect(view(again).assembled).toEqual([
      'tower',
      'magnet',
      'ball',
      'light-gate',
      'timer',
      'motion-sensor',
    ]);
    expect(view(again).notices).toEqual([]);
    expect(view(again).runBlock).toBeNull();
    close(position(again, 'ball'), [LANDING[0], 2.3 + R, LANDING[2]]);
    expect(again.interaction.perform(id('magnet'), 'trigger')).toBe(true);
    expect(session(again).state).toBe('running');
  });
});
