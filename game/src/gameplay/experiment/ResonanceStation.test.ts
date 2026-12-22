import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Resonance by hand (Phase N3): the desk, its three dials, three buttons, display and monitor are
// gone; the vibration generator goes on the stand's arm, the spring with its 250 g mass on its rod,
// a damping card chosen from its shelf (ζ on its label) under the mass, the signal generator
// plugged in (its knob the frequency), the scale beside the mass, zeroed at the mass at rest (an
// adjustment: never a gate for RUN, D5); readings need their instruments (Q1); RUN is the signal
// generator switched on, switching it off is STOP. The model, its inputs and its results are those
// of the desk station it replaces.

const H = 1 / 60;
const LAB = 'physics-lab';
const CORNER = 'pendulum-bay';
const at = (id: string) => `${CORNER}/${id}`;
const RIG = at('resonance');
/** Where the desk stood, north of the bench, facing the rig. */
const AT_DESK: Vec3 = [28.4, 0, 0.6];
const INTO_CORNER: readonly Vec3[] = [[21.6, 0, -4], [25.9, 0, -2.9], [27.2, 0, 0.3], AT_DESK];
const PIECES = {
  vibrator: 'resonance-vibrator',
  generator: 'resonance-generator',
  spring: 'resonance-spring',
  small: 'resonance-card-small',
  medium: 'resonance-card-medium',
  large: 'resonance-card-large',
  scale: 'resonance-scale',
  sensor: 'resonance-motion-sensor',
} as const;
type PieceName = keyof typeof PIECES;
const SCALE_NOTICE =
  'The scale is not zeroed at the mass at rest: its 0 stood off the rest position by the distance it was slid, so the amplitude read from it is the swing’s A plus that distance (the largest |x − zero| over the period). The motion itself is unchanged.';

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

/** Takes a piece from its shelf and carries it into the corner, or picks it up off the floor there. */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.stock.isStored(id)) {
    takeFromShelf(game, id);
    frames(game, 0.5); // up out of the cabinet into the hands, clear of its open doors
    const z = game.state.player.position[2];
    walk(game, [[21.6, 0, Math.max(-10.2, Math.min(10.2, z))], ...INTO_CORNER]);
  } else {
    placePlayer(game, AT_DESK);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/** The sockets of the pieces fitted in detail (Phase N8d); each stands any way round. */
const SOCKETS: Partial<Record<PieceName, string>> = {
  vibrator: 'arm',
  generator: 'generator',
  scale: 'scale',
};

/** Phase N8d: the vibration generator's lead into the signal generator (E; G: the SYNC socket). */
function plugLead(game: Game, how: 'right' | 'out' | 'wrong'): void {
  if (how === 'out') return;
  placePlayer(game, AT_DESK);
  frames(game, 0.1);
  expect(act(game, at(PIECES.generator), how === 'wrong' ? 'finish-wrong' : 'finish'), how).toBe(
    true,
  );
}

/** Takes a piece and fits it, aimed at its socket (squared) on the rig: true if done. */
function fit(game: Game, piece: PieceName): boolean {
  take(game, piece);
  placePlayer(game, AT_DESK);
  frames(game, 0.1);
  const socket = SOCKETS[piece];
  if (socket) {
    aimAtMount(game, RIG, socket);
    turnHeldTo(game, RIG, 0);
    aimAtMount(game, RIG, socket);
  }
  const done = act(game, RIG, 'attach');
  frames(game, 0.1);
  return done;
}

const slideScale = (game: Game, value: number) =>
  game.stations.slideByHand(at(PIECES.scale), 'slide', value);
/** The knob turned up `times` (through the model's presets, from 1.5 Hz). */
const turnUp = (game: Game, times: number) => {
  for (let i = 0; i < times; i++) expect(act(game, at(PIECES.generator), 'turn-up')).toBe(true);
};
const switchOn = (game: Game) => act(game, at(PIECES.generator), 'switch-on');

/** The rig assembled with `card`, the scale zeroed unless asked not to be. */
async function assembled(
  options: {
    card?: PieceName;
    zeroed?: boolean;
    sensor?: boolean;
    lead?: 'right' | 'out' | 'wrong';
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const pieces: PieceName[] = [
    'vibrator',
    'spring',
    options.card ?? 'medium',
    'generator',
    'scale',
    ...(options.sensor ? (['sensor'] as const) : []),
  ];
  for (const piece of pieces) {
    expect(fit(booted.game, piece), piece).toBe(true);
    if (piece === 'generator') plugLead(booted.game, options.lead ?? 'right');
  }
  if (options.zeroed !== false) expect(slideScale(booted.game, 0)).toBe(true);
  placePlayer(booted.game, AT_DESK);
  return booted;
}

describe('resonance by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'resonance-desk',
      'resonance-dial-drive',
      'resonance-dial-damping',
      'resonance-dial-ruler',
      'resonance-run',
      'resonance-stop',
      'resonance-reset',
      'resonance-display',
      'resonance-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe("First fit the vibration generator on the stand's arm.");
    expect(v.assembled).toEqual(['frame']);
    expect([...(v.offered?.results ?? [])]).toEqual(['steadyAmplitude']); // the theory's
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    const shelves: Record<PieceName, string> = {
      vibrator: 'F1',
      generator: 'F1',
      spring: 'F1',
      small: 'F1',
      medium: 'F1',
      large: 'F1',
      scale: 'A2',
      sensor: 'A3',
    };
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(shelves[name]);
    }
    for (const id of ['vibrator', 'spring', 'card', 'scale']) {
      expect(v.pose.piece?.(id).fitted, id).toBe(false);
    }
  });

  it('fits each piece where its step puts it; the card sets ζ from its label; the generator waits to be switched on', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'spring')).toBe(false);
    expect(blocked.at(-1)).toBe("First fit the vibration generator on the stand's arm.");
    game.interaction.drop();
    frames(game, 0.5);
    for (const piece of ['vibrator', 'spring', 'large'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(session(game).parameters.dampingRatio).toBe(0.2);
    expect(game.entityStates.get(RIG, 'param.dampingRatio')).toBe(0.2);
    expect(view(game).runBlock).toBe(
      'Stand the signal generator by the stand and plug the vibration generator in first.',
    );
    expect(fit(game, 'generator')).toBe(true);
    expect(power(game)).toBe('off');
    expect(view(game).runBlock).toBe('Clip the scale beside the mass first.');
    expect(switchOn(game)).toBe(false);
    expect(blocked.at(-1)).toBe('Clip the scale beside the mass first.');
    expect(fit(game, 'scale')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    // The scale clipped 2 cm off its zero until it is slid there.
    expect(view(game).pose.piece?.('scale').slide).toBeCloseTo(0.02, 12);
    // Taken off: refused while the card is on the spring; the vibration generator's step undone.
    expect(act(game, at(PIECES.spring), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Damping card, large (ζ = 0.2) off it first.');
    expect(act(game, at(PIECES.large), 'detach')).toBe(true);
    expect(view(game).runBlock).toBe('Clip a damping card under the mass first.');
  });

  it('a reading needs its instrument: the scale reads the amplitude; the motion sensor the graph', async () => {
    const { game } = await assembled();
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual(['amplitude', 'steadyAmplitude', 'amplitudeRatio']);
    expect([...offered.graphs]).toEqual([]);
    expect(fit(game, 'sensor')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.graphs]).toEqual(['motion-time']);
  });

  it("turns the generator's knob through f's presets and the scale through d's", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.driveFrequency).toBe(1.5);
    turnUp(game, 3);
    expect(session(game).parameters.driveFrequency).toBe(2);
    expect(view(game).checklist[3]?.done).toBe(true); // "turn the knob to f"
    expect(act(game, at(PIECES.scale), 'turn-up')).toBe(true);
    expect(session(game).parameters.rulerResolution).toBe(0.002);
  });
});

describe('resonance by hand: the run', () => {
  it('RUN is the signal generator switched on; the results those of the model at the settings', async () => {
    const { game } = await assembled({ card: 'small', sensor: true });
    turnUp(game, 3); // 2.0 Hz: at the spring's own frequency
    const theory = session(game).predict({})!;
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    const { driven } = game.physics.stats();
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(power(game)).toBe('on');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      driveFrequency: 2,
      dampingRatio: 0.05,
      rulerResolution: 0.001,
      mass: 0.25,
      stiffness: 39.4784176,
      driveAmplitude: 0.01,
      duration: 20,
    });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(H);
      expect(pose.sample.displacement).toBe(run.value('displacement')); // one source
    }
    expect(session(game).state).toBe('completed');
    expect(power(game)).toBe('off'); // the 20 s are up
    expect(game.physics.stats().driven).toBe(driven);
    const r = completed[0]!.results;
    // At resonance with ζ = 0.05, A/a = 1/(2ζ) = 10 in the steady state (the theory's).
    expect(r.steadyAmplitude).toBeCloseTo(theory.steadyAmplitude!, 12);
    expect(theory.amplitudeRatio).toBeCloseTo(1 / (2 * 0.05), 3);
    expect(Math.abs(r.amplitude! - theory.steadyAmplitude!) / theory.steadyAmplitude!).toBeLessThan(
      0.05,
    );
    expect(game.state.progression.completedExperiments).toEqual(['resonance']);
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

  it('the scale off its zero: the run goes, says so and is flagged (D5); measured values unchanged', async () => {
    const off = await assembled({ zeroed: false });
    expect(view(off.game).notices).toEqual([SCALE_NOTICE]);
    expect(switchOn(off.game)).toBe(true);
    expect(off.notices).toEqual([SCALE_NOTICE]);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['zero']);
    expect(runCsv(flagged)).toContain('# Flags: zero (adjustments off when it ran;');
    off.game.dispose();
    const on = await assembled({ zeroed: false });
    expect(slideScale(on.game, -0.0008)).toBe(true);
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "zero the scale"
    expect(switchOn(on.game)).toBe(true);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    // Phase N8d: the scale 2 cm off reads A + 0.02 m, the one 0.8 mm off (within its ±1 mm) A + 0.0008 m:
    // the motion (the steady amplitude of the theory) is the same, only the reading differs.
    expect(flagged.results?.steadyAmplitude).toBe(clean.results?.steadyAmplitude);
    expect(flagged.results!.amplitude! - clean.results!.amplitude!).toBeCloseTo(0.02 - 0.0008, 6);
    expect(clean.results!.amplitude!).toBeCloseTo(clean.theory()!.steadyAmplitude! + 0.0008, 6);
    expect(flagged.inputs.scaleZero).toBeCloseTo(0.02, 12);
    expect(flagged.results!.amplitudeRatio).toBeCloseTo(flagged.results!.amplitude! / 0.01, 9);
  }, 60_000); // two rigs assembled by hand

  it('the vibration generator’s lead left out of the signal generator: the motor is never driven', async () => {
    const { game } = await assembled({ lead: 'out' });
    expect(view(game).notices).toEqual([
      "Still to do on the Signal generator: Plug the vibration generator's lead into the OUT socket.",
    ]);
    expect(switchOn(game)).toBe(true);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.inputs.driveLead).toBe(0);
    expect(record.results?.amplitude).toBe(0);
    expect(record.results?.amplitudeRatio).toBe(0);
    expect(record.theory()?.steadyAmplitude).toBeGreaterThan(0.01); // 1/√((1−r²)²+(2ζr)²) at 1.5 Hz, ζ 0.1
  });

  it('the lead plugged into the SYNC socket (G): in, but carrying no drive — the same run', async () => {
    const { game } = await assembled({ lead: 'wrong' });
    expect(game.stations.fitState(at(PIECES.generator))?.wrong).toHaveLength(1);
    expect(switchOn(game)).toBe(true);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.inputs.driveLead).toBe(-1);
    expect(record.results?.amplitude).toBe(0);
  });

  it('plugged right, the lead feeds the drive (driveLead 1)', async () => {
    const { game } = await assembled();
    expect(switchOn(game)).toBe(true);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.inputs.driveLead).toBe(1);
    // f = 1.5 Hz, r = 0.75, ζ = 0.1: A/a = 1/√(0.4375² + 0.15²) = 2.1668; A = 21.7 mm.
    expect(record.results!.amplitude!).toBeCloseTo(0.0216683, 4);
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
  }, 60_000); // two rigs assembled by hand

  it('keeps its assembly in the save: Continue brings the pieces back fitted, ζ and f with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ card: 'large' }, storage);
    turnUp(game, 2);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ dampingRatio: 0.2, driveFrequency: 1.9 });
    expect(view(again).runBlock).toBeNull();
    expect(power(again)).toBe('off');
  });
});
