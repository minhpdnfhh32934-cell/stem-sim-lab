import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Standing waves by hand (Phase N5-C): the string bench's desk, its three dials, three buttons,
// display and monitor are gone; the vibration generator is clamped at the bench's left end, the
// pulley on the post at its right, the string tied to the spindle and laid over the pulley, the
// 100 g hanger hung on its loop with 100 g slotted masses added up for m (in any order: RUN waits
// until they make one of the model's tensions), the signal generator plugged in (its knob the
// loops to sweep up to), the rule laid along the string; the pulley slid until the string is level
// (an adjustment: never a gate for RUN, D5); readings need their instruments (Q1); RUN is the
// signal generator switched on, switching it off is STOP. The model, its inputs and its results
// are those of the desk station it replaces.

const H = 1 / 60;
const LAB = 'physics-lab';
const BOOTH = 'waves-optics';
const at = (id: string) => `${BOOTH}/${id}`;
const RIG = at('string');
/** Before the string bench, where its desk stood (south of it), facing it. */
const AT_BENCH: Vec3 = [29.5, 0, 9.3];
/**
 * From the hall's east aisle into the dark booth: before its sliding door (it opens within 2.2 m),
 * through it, between the booth's north benches and down to its south aisle.
 */
const TO_DOOR: readonly Vec3[] = [[21.8, 0, 4.6]];
const INTO_BOOTH: readonly Vec3[] = [
  [23.7, 0, 4.6],
  [25.75, 0, 5.2],
  [25.75, 0, 9.9],
  [29.5, 0, 9.9],
  AT_BENCH,
];
const PIECES = {
  vibrator: 'string-vibrator',
  generator: 'string-generator',
  pulley: 'string-pulley',
  string: 'string-cord',
  hanger: 'string-hanger',
  mass1: 'string-mass-1',
  mass2: 'string-mass-2',
  mass3: 'string-mass-3',
  rule: 'string-rule',
} as const;
type PieceName = keyof typeof PIECES;
const LEVEL_NOTICE =
  'The pulley is not level with the spindle: the string slopes up or down to it, so it is longer than 1 m (√(1 + h²)) and every f_n came out a little lower.';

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
const power = (game: Game) => game.entityStates.get(at(PIECES.generator), 'power');

/** New game, then the developer jump to the Physics Lab (setup only). */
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

/** Takes a piece from its shelf and carries it into the booth, or picks it up off the floor there. */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.stock.isStored(id)) {
    takeFromShelf(game, id);
    frames(game, 0.5); // up out of the cabinet into the hands, clear of its open doors
    const z = game.state.player.position[2];
    walk(game, [[21.8, 0, Math.max(-10.2, Math.min(10.2, z))], ...TO_DOOR]);
    frames(game, 0.8); // the booth's door slides open
    walk(game, INTO_BOOTH);
  } else {
    placePlayer(game, AT_BENCH);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/** Phase N8d: the pieces fitted in detail, by the bench's socket they are aimed at. */
const SOCKETS: Partial<Record<PieceName, string>> = {
  vibrator: 'vibrator',
  pulley: 'pulley',
  generator: 'generator',
  rule: 'rule',
};

/**
 * Takes a piece and fits it, aimed at the bench (its step decides where it goes): true if done. A
 * piece fitted in detail is aimed at its socket and turned `quarter` quarter turns from square.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  placePlayer(game, AT_BENCH);
  frames(game, 0.1);
  const socket = SOCKETS[piece];
  if (socket) {
    aimAtMount(game, RIG, socket);
    turnHeldTo(game, RIG, quarter);
    aimAtMount(game, RIG, socket);
  }
  const done = act(game, RIG, 'attach');
  frames(game, 0.1);
  return done;
}

/** A finishing action of a fitted piece (E at it): the clamp screw, the lead plugged in. */
function finish(game: Game, piece: PieceName): boolean {
  placePlayer(game, AT_BENCH);
  frames(game, 0.1);
  return act(game, at(PIECES[piece]), 'finish');
}

const slidePulley = (game: Game, value: number) =>
  game.stations.slideByHand(at(PIECES.pulley), 'slide', value);
/** The knob turned up `times` (through the model's loops, from 2). */
const turnUp = (game: Game, times: number) => {
  for (let i = 0; i < times; i++) expect(act(game, at(PIECES.generator), 'turn-up')).toBe(true);
};
const switchOn = (game: Game) => act(game, at(PIECES.generator), 'switch-on');

/** The bench assembled with `masses` slotted masses on the hanger, the string levelled unless not. */
async function assembled(
  options: {
    masses?: number;
    level?: boolean;
    loose?: boolean;
    unplugged?: boolean;
    pulleyQuarter?: number;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const masses = (['mass1', 'mass2', 'mass3'] as const).slice(0, options.masses ?? 0);
  const pieces: PieceName[] = [
    'vibrator',
    'pulley',
    'string',
    'hanger',
    ...masses,
    'generator',
    'rule',
  ];
  for (const piece of pieces) {
    const quarter = piece === 'pulley' ? (options.pulleyQuarter ?? 0) : 0;
    expect(fit(booted.game, piece, quarter), piece).toBe(true);
  }
  // The finishing actions: the generator's clamp screw, its lead into the signal generator.
  if (options.loose !== true) expect(finish(booted.game, 'vibrator'), 'clamp screw').toBe(true);
  if (options.unplugged !== true) expect(finish(booted.game, 'generator'), 'lead').toBe(true);
  if (options.level !== false) expect(slidePulley(booted.game, 0)).toBe(true);
  placePlayer(booted.game, AT_BENCH);
  return booted;
}

describe('standing waves by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'string-desk',
      'string-dial-loops',
      'string-dial-hanging',
      'string-dial-ruler',
      'string-run',
      'string-stop',
      'string-reset',
      'string-display',
      'string-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First clamp the vibration generator at the bench’s left end.');
    expect(v.assembled).toEqual(['frame']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    const shelves: Record<PieceName, string> = {
      vibrator: 'F1',
      generator: 'F1',
      pulley: 'B3',
      string: 'B3',
      hanger: 'B4',
      mass1: 'B4',
      mass2: 'B4',
      mass3: 'B4',
      rule: 'A2',
    };
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(shelves[name]);
    }
  });

  it('fits each piece where its step puts it; masses add up for m; the generator waits to be switched on', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'string')).toBe(false);
    expect(blocked.at(-1)).toBe('First clamp the vibration generator at the bench’s left end.');
    game.interaction.drop();
    frames(game, 0.5);
    for (const piece of ['vibrator', 'pulley', 'string', 'hanger'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(session(game).parameters.hangingMass).toBe(0.1); // the hanger alone
    expect(fit(game, 'mass1')).toBe(true);
    expect(session(game).parameters.hangingMass).toBe(0.2);
    // 300 g is no tension of the model's: hung, and RUN waits until it is one.
    expect(fit(game, 'mass2')).toBe(true);
    expect(fit(game, 'generator')).toBe(true);
    expect(fit(game, 'rule')).toBe(true);
    expect(power(game)).toBe('off');
    expect(view(game).runBlock).toBe(
      'What hangs adds up to 0.3 kg: no setting of m. Hang or take off masses until it is one.',
    );
    expect(switchOn(game)).toBe(false);
    expect(fit(game, 'mass3')).toBe(true);
    expect(session(game).parameters.hangingMass).toBe(0.4);
    expect(view(game).runBlock).toBeNull();
    // The pulley clipped 15 mm high until it is slid level.
    expect(view(game).pose.piece?.('pulley').slide).toBeCloseTo(0.015, 12);
    // Taken off: refused while the hanger hangs on the string; the string's step undone.
    expect(act(game, at(PIECES.string), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Mass hanger, 100 g off it first.');
  });

  it('a reading needs its instrument: the generator reads f_n, the rule λ and v', async () => {
    const booted = await lab();
    const { game } = booted;
    for (const piece of ['vibrator', 'pulley', 'string', 'hanger', 'generator'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual(['resonantFrequency']);
    expect([...offered.measurements]).toEqual(['frequency']);
    expect(fit(game, 'rule')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.results]).toEqual(['resonantFrequency', 'wavelength', 'waveSpeed']);
    expect([...offered.graphs]).toEqual(['amplitude-frequency']);
  });

  it("turns the generator's knob through the loops and the rule through d's edges", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.loops).toBe(2);
    turnUp(game, 2);
    expect(session(game).parameters.loops).toBe(4);
    expect(act(game, at(PIECES.rule), 'turn-up')).toBe(true);
    expect(session(game).parameters.rulerResolution).toBe(0.005);
  });
});

describe('standing waves by hand: the run', () => {
  it('RUN is the signal generator switched on; the results those of the model at the settings', async () => {
    const { game } = await assembled({ masses: 1 });
    turnUp(game, 1); // 3 loops
    const theory = session(game).predict({})!;
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(power(game)).toBe('on');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      loops: 3,
      hangingMass: 0.2,
      rulerResolution: 0.001,
      stringLength: 1,
      linearDensity: 0.001,
    });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(H);
      expect(pose.sample.amplitude).toBe(run.value('amplitude')); // one source
    }
    expect(session(game).state).toBe('completed');
    expect(power(game)).toBe('off');
    const r = completed[0]!.results;
    // f_n = n·√(T/μ)/(2L): T = 0.2 kg × 9.81 m/s², μ = 1.0 g/m, L = 1 m, n = 3.
    const v = Math.sqrt((0.2 * 9.81) / 0.001);
    expect(r.resonantFrequency).toBeCloseTo((3 * v) / 2, 9);
    expect(r.wavelength).toBeCloseTo(2 / 3, 12);
    expect(r.waveSpeed).toBeCloseTo(v, 9);
    expect(r.resonantFrequency).toBeCloseTo(theory.resonantFrequency!, 12);
    expect(game.state.progression.completedExperiments).toEqual(['standing-wave']);
    // Switched on again: that run is reset first and the next one starts.
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(session(game).history).toHaveLength(1);
  });

  it('switched off while it runs, the run stops (STOP)', async () => {
    const { game } = await assembled();
    expect(switchOn(game)).toBe(true);
    frames(game, 1);
    expect(act(game, at(PIECES.generator), 'switch-off')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(power(game)).toBe('off');
    expect(session(game).history.at(-1)?.status).toBe('stopped');
  });

  it('the string not level: the run goes as the string lies (L′ = √(1 + h²)), says so and is flagged (D5)', async () => {
    const off = await assembled({ level: false });
    expect(view(off.game).notices).toEqual([LEVEL_NOTICE]);
    expect(switchOn(off.game)).toBe(true);
    expect(off.notices).toEqual([LEVEL_NOTICE]);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['level']);
    expect(runCsv(flagged)).toContain('# Flags: level (adjustments off when it ran;');
    off.game.dispose();
    const on = await assembled({ level: false });
    expect(slidePulley(on.game, 0.001)).toBe(true); // within its 2 mm
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "slide the pulley until level"
    expect(switchOn(on.game)).toBe(true);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    // The pulley starts 15 mm high: L′ = √(1 + 0.015²) = 1.0001125 m, f₂ = v/L′ = 31.32092 /
    // 1.0001125 = 31.3174 Hz; within 1 mm: L′ = 1.0000005 m, f₂ = 31.3209 Hz. v is the same.
    expect(flagged.results?.resonantFrequency).toBeCloseTo(31.3174, 3);
    expect(clean.results?.resonantFrequency).toBeCloseTo(31.3209, 3);
    expect(flagged.results?.wavelength).toBeCloseTo(1.0001125, 6);
    expect(flagged.results?.waveSpeed).toBeCloseTo(clean.results?.waveSpeed ?? NaN, 9);
  });

  it('the pulley clamped turned back over the bench: the hanger rests on it, no tension, nothing to find', async () => {
    const turned = await lab();
    expect(fit(turned.game, 'vibrator', 2), 'keyed: only the one way goes in').toBe(false);
    turned.game.interaction.drop();
    frames(turned.game, 0.5);
    expect(fit(turned.game, 'vibrator', 0)).toBe(true);
    expect(fit(turned.game, 'pulley', 1), 'a quarter off does not go').toBe(false);
    turned.game.dispose();
    const back = await assembled({ pulleyQuarter: 2 });
    expect(back.game.stations.fitState(at(PIECES.pulley))).toMatchObject({ mistake: 'turned' });
    expect(switchOn(back.game)).toBe(true);
    runUntilDone(back.game);
    const record = session(back.game).history.at(-1)!;
    expect(record.flags).toContain('pulley:turned');
    // T = 0: v = 0 and f_n = 0, the string only following the spindle's 0.4 mm.
    expect(record.results?.resonantFrequency).toBe(0);
    expect(record.results?.waveSpeed).toBe(0);
    expect(record.inputs.hangerFree).toBe(0);
  });

  it('the generator’s clamp screw left loose: the end gives, the string acts longer by T/k', async () => {
    const { game } = await assembled({ masses: 3, loose: true });
    expect((view(game).notices ?? []).join(' ')).toContain("Tighten the generator's clamp screw");
    expect(switchOn(game)).toBe(true);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toContain('vibrator:clamp-screw:undone');
    // m = 0.4 kg: T = 3.924 N, T/k = 3.924/500 = 7.848 mm, L′ = 1.007848 m, f₂ = 62.6418/1.007848.
    expect(record.results?.resonantFrequency).toBeCloseTo(62.154, 2);
    expect(record.results?.wavelength).toBeCloseTo(1.007848, 6);
    expect(runCsv(record)).toContain('vibrator:clamp-screw:undone');
  });

  it('the vibration generator’s lead left out of the signal generator: the string never moves', async () => {
    const { game } = await assembled({ unplugged: true });
    expect((view(game).notices ?? []).join(' ')).toContain(
      "Plug the vibration generator's lead into the signal generator",
    );
    expect(switchOn(game)).toBe(true);
    let largest = 0;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(H);
      largest = Math.max(largest, session(game).run!.value('amplitude'));
    }
    expect(largest).toBe(0);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toContain('generator:drive-lead:undone');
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

  it('keeps its assembly in the save: Continue brings the pieces back fitted, n and m with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ masses: 3 }, storage);
    turnUp(game, 2);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ hangingMass: 0.4, loops: 4 });
    expect(view(again).runBlock).toBeNull();
    expect(power(again)).toBe('off');
  });
});
