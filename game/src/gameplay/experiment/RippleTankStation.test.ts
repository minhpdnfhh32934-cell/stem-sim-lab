import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { readings } from '../../simulation/measurement';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The ripple tank by hand in the dark booth (Phase N5): the desk, its three dials, three buttons,
// display and monitor are gone; the levelling foot, the vibrator, a dipper bar (S1S2 on its
// label), the stroboscope, the ruler and the wave probe come from cabinet F on the hall's north
// wall (shelf F3, as N0 plans) and are carried through the booth's door; the tank levelled with its
// foot (an adjustment: never a gate for RUN, D5); f by the vibrator's knob; readings need the ruler,
// the graph the probe (Q1); RUN is the vibrator switched on. The capillary–gravity dispersion is
// solved here on its own (ω² = (g·k + σk³/ρ)·tanh kh), not taken from the model, whose inputs and
// results are the desk station's.

const H = 1 / 60;
const LAB = 'physics-lab';
const ROOM = 'waves-optics';
const at = (id: string) => `${ROOM}/${id}`;
const TANK = at('ripple');
/** Before the tank, nearer it than the oscilloscope's desk behind (the booth's back row). */
const AT_TANK: Vec3 = [27, 0, 9.35];
/** From cabinet F along the hall's east side to the booth's door, through it, round to the tank. */
const TO_DOOR: readonly Vec3[] = [
  [21.8, 0, -9],
  [21.8, 0, 4.6],
  [22.3, 0, 4.6],
];
const IN_BOOTH: readonly Vec3[] = [[23.6, 0, 4.6], [25.95, 0, 5.5], [25.95, 0, 9.35], AT_TANK];
const PIECES = {
  foot: 'ripple-foot',
  vibrator: 'ripple-vibrator',
  d4: 'ripple-dippers-4',
  d6: 'ripple-dippers-6',
  d8: 'ripple-dippers-8',
  strobe: 'ripple-strobe',
  ruler: 'ripple-ruler',
  probe: 'ripple-probe',
} as const;
type PieceName = keyof typeof PIECES;
type Dippers = 'd4' | 'd6' | 'd8';
const LEVEL_NOTICE =
  'The tank is not level: the water at the dippers is not 5 mm deep, so the waves ran longer and faster (deeper) or shorter and slower (shallower) than in a level tank; λ and v are those of the water as it stood.';
/**
 * Phase N8d: every piece is fitted in detail (its step's `fit`): aimed at its socket (the holder and
 * the mount) and squared to the holder before it goes on.
 */
const SOCKETS: Record<PieceName, readonly [holder: string, mount: string]> = {
  foot: [TANK, 'foot'],
  vibrator: [TANK, 'vibrator'],
  d4: [at(PIECES.vibrator), 'dippers'],
  d6: [at(PIECES.vibrator), 'dippers'],
  d8: [at(PIECES.vibrator), 'dippers'],
  strobe: [TANK, 'strobe'],
  ruler: [TANK, 'ruler'],
  probe: [TANK, 'probe'],
};
/** 1 mm of height a turn over the 0.44 m between the front and back legs, per ° of the foot. */
const TILT_PER_DEGREE = 0.001 / 360 / 0.44;

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(TANK);
  if (station?.kind !== 'bench') throw new Error(`${TANK} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};

/** λ (m) of water waves at f (Hz) on water h deep: the root k of the dispersion, by bisection. */
function wavelength(f: number, h = 0.005): number {
  const [g, sigma, rho] = [9.81, 0.0728, 998];
  const w2 = (2 * Math.PI * f) ** 2;
  let [lo, hi] = [0, 4096];
  for (let i = 0; i < 200; i++) {
    const k = (lo + hi) / 2;
    if ((g * k + (sigma / rho) * k ** 3) * Math.tanh(k * h) < w2) lo = k;
    else hi = k;
  }
  return (2 * Math.PI) / ((lo + hi) / 2);
}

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

/** Takes a piece from cabinet F, carries it into the booth to the tank, fits it: true if done. */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  const id = at(PIECES[piece]);
  takeFromShelf(game, id);
  frames(game, 0.5);
  walk(game, TO_DOOR);
  frames(game, 1); // the booth's door opens
  walk(game, IN_BOOTH);
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  placePlayer(game, AT_TANK);
  frames(game, 0.1);
  const [holder, mount] = SOCKETS[piece];
  aimAtMount(game, holder, mount);
  turnHeldTo(game, holder, quarter);
  aimAtMount(game, holder, mount);
  const done = act(game, TANK, 'attach');
  frames(game, 0.1);
  return done;
}

/** The foot turned down a quarter turn `times` (it starts a full turn out: 4 levels the tank). */
const level = (game: Game, times = 4) => {
  for (let i = 0; i < times; i++) expect(act(game, at(PIECES.foot), 'turn-down')).toBe(true);
};
const knob = (game: Game, times: number) => {
  for (let i = 0; i < times; i++) expect(act(game, at(PIECES.vibrator), 'turn-up')).toBe(true);
};
const switchOn = (game: Game) => act(game, at(PIECES.vibrator), 'switch-on');

/** The tank assembled with `dippers`, levelled unless asked not to be. */
async function assembled(
  options: { dippers?: Dippers; levelled?: boolean; probe?: boolean } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const pieces: PieceName[] = [
    'foot',
    'vibrator',
    options.dippers ?? 'd6',
    'strobe',
    'ruler',
    ...(options.probe ? (['probe'] as const) : []),
  ];
  for (const piece of pieces) expect(fit(booted.game, piece), piece).toBe(true);
  if (options.levelled !== false) level(booted.game);
  placePlayer(booted.game, AT_TANK);
  return booted;
}

describe('the ripple tank by hand', () => {
  it('starts unassembled: no desk, the pieces in cabinet F (F3), RUN waits for the foot', async () => {
    const { game } = await lab();
    for (const gone of [
      'ripple-desk',
      'ripple-dial-frequency',
      'ripple-dial-sources',
      'ripple-dial-ruler',
      'ripple-run',
      'ripple-stop',
      'ripple-reset',
      'ripple-display',
      'ripple-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.runBlock).toBe("First screw the levelling foot in under the tank's front leg.");
    expect(v.assembled).toEqual(['tank']);
    for (const placement of Object.values(PIECES)) {
      const slot = game.stock.slotOf(at(placement));
      expect(slot?.shelf.id, placement).toBe('F3');
      expect(slot?.shelf.roomId, placement).toBe(LAB);
    }
  });

  it('fits the pieces through the booth’s door; the dippers set S1S2; the probe draws the graph', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'foot')).toBe(true);
    expect(view(game).runBlock).toBe("Set the vibrator on the tank's bridge first.");
    expect(view(game).notices).toEqual([LEVEL_NOTICE]); // a full turn out as it was screwed in
    expect(fit(game, 'vibrator')).toBe(true);
    expect(fit(game, 'd8')).toBe(true);
    expect(session(game).parameters.sourceSeparation).toBe(0.08);
    expect(view(game).runBlock).toBe('Put the stroboscope on its arm first.');
    expect(switchOn(game)).toBe(false);
    expect(blocked.at(-1)).toBe('Put the stroboscope on its arm first.');
    expect(fit(game, 'strobe')).toBe(true);
    expect(fit(game, 'ruler')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    level(game);
    expect(view(game).notices).toEqual([]);
    expect([...view(game).offered!.results]).toEqual([
      'maxima',
      'maximaSpan',
      'maximaSpacing',
      'wavelengthFromMaxima',
      'waveSpeed',
    ]);
    expect([...view(game).offered!.graphs]).toEqual([]);
    expect(fit(game, 'probe')).toBe(true);
    expect([...view(game).offered!.graphs]).toEqual(['amplitude-probe']);
    // The dipper bar hangs from the vibrator: the vibrator comes off only without it.
    expect(act(game, at(PIECES.vibrator), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Dipper bar, S1S2 = 8 cm off it first.');
  });

  it('RUN is the vibrator switched on: n, L, λ and v = λ·f from the dispersion; f by its knob', async () => {
    const { game } = await assembled({ dippers: 'd6', probe: true });
    knob(game, 1); // 20 → 25 Hz
    expect(session(game).parameters.frequency).toBe(25);
    expect(view(game).checklist[3]?.done).toBe(true); // "turn the knob to f"
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(switchOn(game)).toBe(true);
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({ frequency: 25, sourceSeparation: 0.06, depth: 0.005 });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    while (session(game).state === 'running') {
      game.update(H);
      expect(pose.sample.probe).toBe(run.value('probe'));
    }
    const lambda = wavelength(25);
    const m = Math.ceil(0.06 / lambda) - 1;
    const r = completed[0]!.results;
    expect(r.maxima).toBe(2 * m + 1);
    expect(r.maximaSpan).toBeCloseTo(m * lambda, 9);
    expect(r.maximaSpacing).toBeCloseTo(lambda / 2, 9);
    expect(r.wavelengthFromMaxima).toBeCloseTo(lambda, 9);
    expect(r.waveSpeed).toBeCloseTo(lambda * 25, 9);
    const record = session(game).history[0]!;
    expect(readings(record.definition, record).map((x) => x.result)).toEqual(['maximaSpan']);
    expect(act(game, at(PIECES.ruler), 'view-results')).toBe(true);
    expect(game.entityStates.get(at(PIECES.vibrator), 'power')).toBe('off');
    // A lower frequency, switched on again: longer waves.
    knob(game, 2); // 25 → 10 → 15 Hz
    expect(switchOn(game)).toBe(true);
    runUntilDone(game);
    expect(completed[1]!.results.wavelengthFromMaxima).toBeCloseTo(wavelength(15), 9);
    expect(completed[1]!.results.wavelengthFromMaxima).toBeGreaterThan(lambda);
  });

  it('the tank not level runs as it stands: deeper at the dippers, longer waves; flagged', async () => {
    // At 10 Hz, S1S2 = 8 cm (so the waves' length shows). The foot a full turn out (360°): the floor
    // slopes 360° · 0.001/360/0.44 = 2.27e-3 and the dippers 0.10 m behind the centre stand in
    // 5 mm + 0.227 mm of water.
    const off = await assembled({ levelled: false, dippers: 'd8' });
    knob(off.game, 2); // 20 → 25 → 10 Hz
    expect(session(off.game).parameters.frequency).toBe(10);
    expect(switchOn(off.game)).toBe(true);
    expect(off.notices).toEqual([LEVEL_NOTICE]);
    const run = session(off.game).run!;
    expect(run.inputs.tilt).toBeCloseTo(360 * TILT_PER_DEGREE, 8);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['level']);
    expect(runCsv(flagged)).toContain('# Flags: level');
    const stood = wavelength(10, 0.005 + 360 * TILT_PER_DEGREE * 0.1);
    const wrong = flagged.results ?? {};
    expect(wrong.wavelengthFromMaxima).toBeCloseTo(stood, 9);
    off.game.dispose();
    const on = await assembled({ dippers: 'd8' });
    knob(on.game, 2);
    expect(switchOn(on.game)).toBe(true);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    expect(clean.inputs.tilt).toBeCloseTo(0, 12);
    const right = clean.results ?? {};
    expect(right.wavelengthFromMaxima).toBeCloseTo(wavelength(10), 9);
    // Deeper water, longer and faster waves: the difference is the mistake.
    expect(wrong.wavelengthFromMaxima!).toBeGreaterThan(right.wavelengthFromMaxima!);
    expect(wrong.waveSpeed!).toBeGreaterThan(right.waveSpeed!);
  });

  it('a quarter turn of the foot off level is within its tolerance, and still shifts the run', async () => {
    const { game } = await assembled({ levelled: false });
    level(game, 3); // 90° left: within a quarter turn (±0.25 mm)
    expect(view(game).notices).toEqual([]);
    expect(switchOn(game)).toBe(true);
    expect(session(game).run!.inputs.tilt).toBeCloseTo(90 * TILT_PER_DEGREE, 9);
    runUntilDone(game);
    expect(session(game).history.at(-1)!.flags).toEqual([]);
  });

  it('the ruler is seated along S1S2 only (symmetric): across it, it is refused', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['foot', 'vibrator', 'd6', 'strobe'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(fit(game, 'ruler', 1)).toBe(false); // a quarter turn off: across
    expect(blocked.length).toBeGreaterThan(0);
    expect(game.interaction.heldId).toBe(at(PIECES.ruler));
    turnHeldTo(game, TANK, 2); // half a turn, the other end first: the same
    aimAtMount(game, TANK, 'ruler');
    expect(act(game, TANK, 'attach')).toBe(true);
  });

  it('switched off while it runs: STOP; Continue brings the assembly back', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ dippers: 'd4' }, storage);
    expect(switchOn(game)).toBe(true);
    frames(game, 1);
    expect(act(game, at(PIECES.vibrator), 'switch-off')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ sourceSeparation: 0.04 });
    expect(view(again).runBlock).toBeNull();
    expect(view(again).notices).toEqual([]);
    placePlayer(again, AT_TANK);
    frames(again, 0.1);
    expect(again.stations.activeStation()?.id).toBe(TANK);
  });
});
