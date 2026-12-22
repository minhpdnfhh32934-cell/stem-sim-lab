import { describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import {
  act,
  benchView,
  fit,
  frames,
  type HandBench,
  runUntilDone,
} from '../../game/handBenchTesting';
import { bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { basesAsBefore } from '../../game/stockTesting';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { finishPiece } from '../../game/heatTesting';
import { runCsv } from '../../simulation/csv';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Charles's law by hand (Phase N5-A), in the dark booth: the desk, its three dials, three buttons,
// display and monitor are gone. From cabinet E in the hall, carried in through the booth's door:
// an air-column tube chosen by its column at 20 °C (E2: 8, 10 or 12 cm on its label) clamped in
// the water bath, the ruler (E2) behind it — slid until its 0 is at the tube's foot, an adjustment
// (D5) —, the thermometer (E1) in the water, the bath thermostat (E2: its knob the temperature)
// with the hot plate plugged in. RUN is the thermostat switched on. Readings need their
// instruments (Q1). The model, its inputs and its results are those of the desk station it
// replaces.

const ROOM = 'waves-optics';
const BENCH: HandBench = {
  station: `${ROOM}/charles`,
  stand: [27, 0, 4.6],
  // Through the booth's sliding door (x 22.9, z 4.6), waiting for it to open.
  fromNorth: [[21.6, 0, -10.2], [21.6, 0, 4.6], 1.5, [24, 0, 4.6], [27, 0, 4.6]],
  fromSouth: [[21.6, 0, 10.2], [21.6, 0, 4.6], 1.5, [24, 0, 4.6], [27, 0, 4.6]],
};
const at = (id: string) => `${ROOM}/charles-${id}`;
const PIECES = {
  tube8: at('tube-8'),
  tube10: at('tube-10'),
  tube12: at('tube-12'),
  ruler: at('ruler'),
  thermometer: at('thermometer'),
  thermostat: at('thermostat'),
} as const;
type PieceName = keyof typeof PIECES;
const RULER_NOTICE =
  "The ruler's 0 is not at the column's foot: it read every length off by its offset, so the line of L against t is shifted and its zero is not at −273.15 °C.";

const view = (game: Game) => benchView(game, BENCH.station);
const session = (game: Game) => view(game).session;
const power = (game: Game) => game.entityStates.get(PIECES.thermostat, 'power');
const switchOn = (game: Game) => act(game, PIECES.thermostat, 'switch-on');
const slideRuler = (game: Game, value: number) =>
  game.stations.slideByHand(PIECES.ruler, 'slide', value);

/** New game, then the developer jump to the Physics Lab (setup only). */
async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage, content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game); // its base where it stood before Phase N7
  await booted.game.scenes.load('physics-lab');
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/**
 * The bath assembled with `tube`, the ruler zeroed unless asked not to be, the thermostat's
 * finishing actions done (the hot plate plugged in, then its probe lowered into the water): `finished`
 * says how many of them (default both).
 */
async function assembled(
  options: { tube?: PieceName; zeroed?: boolean; finished?: number } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const pieces: PieceName[] = [options.tube ?? 'tube10', 'ruler', 'thermometer', 'thermostat'];
  for (const piece of pieces) expect(fit(booted.game, BENCH, PIECES[piece]), piece).toBe(true);
  for (let i = 0; i < (options.finished ?? 2); i++) finishPiece(booted.game, PIECES.thermostat);
  if (options.zeroed !== false) expect(slideRuler(booted.game, 0)).toBe(true);
  placePlayer(booted.game, BENCH.stand);
  return booted;
}

describe("Charles's law by hand: assembly", () => {
  it('starts unassembled at its bench in the booth: no desk, the pieces in cabinet E, RUN waits for a tube', async () => {
    const { game } = await lab();
    for (const gone of [
      'charles-desk',
      'charles-dial-bath',
      'charles-dial-start',
      'charles-dial-ruler',
      'charles-run',
      'charles-stop',
      'charles-reset',
      'charles-display',
      'charles-monitor',
    ]) {
      expect(game.world.entity(`${ROOM}/${gone}`), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.runBlock).toBe('Clamp an air-column tube in the bath first.');
    expect(v.assembled).toEqual(['bath']);
    for (const [name, id] of Object.entries(PIECES)) {
      expect(game.stock.isStored(id), name).toBe(true);
      expect(game.stock.slotOf(id)?.shelf.id, name).toBe(name === 'thermometer' ? 'E1' : 'E2');
    }
  });

  it('fits each piece where its step puts it; the tube sets L0 from its label; the thermostat waits to be switched on', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, BENCH, PIECES.ruler)).toBe(false);
    expect(blocked.at(-1)).toBe('Clamp an air-column tube in the bath first.');
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, BENCH, PIECES.tube12)).toBe(true);
    expect(session(game).parameters.startLength).toBe(0.12);
    expect(fit(game, BENCH, PIECES.ruler)).toBe(true);
    // Clipped 6 mm off the tube's foot until it is slid there.
    expect(view(game).pose.piece?.('ruler').slide).toBeCloseTo(0.006, 12);
    expect(view(game).runBlock).toBe('Put the thermometer into the bath first.');
    expect(fit(game, BENCH, PIECES.thermometer)).toBe(true);
    expect(view(game).runBlock).toBe('Plug the hot plate into the bath thermostat first.');
    expect(switchOn(game)).toBe(false);
    expect(fit(game, BENCH, PIECES.thermostat)).toBe(true);
    expect(power(game)).toBe('off');
    expect(view(game).runBlock).toBeNull();
  });

  it('a reading needs its instrument: the thermometer reads t, the ruler L', async () => {
    const { game } = await lab();
    expect(fit(game, BENCH, PIECES.tube10)).toBe(true);
    expect([...view(game).offered!.results]).toEqual([]);
    expect(fit(game, BENCH, PIECES.thermometer)).toBe(true);
    expect([...view(game).offered!.results]).toEqual(['temperature']);
    expect([...view(game).offered!.graphs]).toEqual([]);
    expect(fit(game, BENCH, PIECES.ruler)).toBe(true);
    expect([...view(game).offered!.results]).toEqual(['temperature', 'length']);
    expect([...view(game).offered!.graphs]).toEqual(['length-temperature']);
  });

  it("turns the thermostat's knob through t's presets, the ruler and the thermometer through d's", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.bathTemperature).toBe(60);
    expect(act(game, PIECES.thermostat, 'turn-up')).toBe(true);
    expect(session(game).parameters.bathTemperature).toBe(80);
    expect(view(game).checklist[3]?.done).toBe(true); // "turn the knob to t"
    expect(act(game, PIECES.ruler, 'turn-down')).toBe(true);
    expect(session(game).parameters.rulerResolution).toBe(0.0005);
    expect(act(game, PIECES.thermometer, 'turn-down')).toBe(true);
    expect(session(game).parameters.thermometerResolution).toBe(0.1);
  });
});

describe("Charles's law by hand: the ruler's notches and fine adjust (owner, 2026-12-05)", () => {
  // The ruler slides against its millimetre scale (its mount's `notch`): let go within a third of
  // a millimetre of a graduation it settles on it, else it stays where it was let go. Held with
  // Shift, it slides a quarter of what the view does. From the stand, a pixel of the view moves
  // the ruler about 3 mm (the GPU e2e: its ±0.5 mm zero met only by chance).
  const ruler = (game: Game) => game.stations.slideValue(PIECES.ruler, 'slide');
  async function atTheRuler() {
    const booted = await assembled({ zeroed: false }); // the ruler 6 mm off, as fitted
    const { game } = booted;
    const at = game.world.entity(PIECES.ruler)!.pose.position;
    lookAt(game, [at[0], at[1] + 0.02, at[2]]);
    frames(game, 0.05);
    const snapped: GameEvents['HandleSnapped'][] = [];
    game.events.subscribe('HandleSnapped', (e) => snapped.push(e));
    return { ...booted, snapped };
  }
  /** Held, the view moved `x`, `y` pixels (the mouse), let go. */
  function drag(game: Game, x: number, y: number) {
    game.input.press('throw');
    frames(game, 0.05);
    game.input.addLook(x, y);
    frames(game, 0.05);
    game.input.release('throw');
    frames(game, 0.05);
  }

  it('let go within a third of a millimetre of its 0, it settles exactly on it, with a tick', async () => {
    const { game, snapped } = await atTheRuler();
    expect(ruler(game)).toBeCloseTo(0.006, 12);
    drag(game, 0, 2); // 6.09 mm down: 0.09 mm past the 0
    expect(ruler(game)).toBe(0);
    expect(snapped.map((e) => e.entityId)).toEqual([PIECES.ruler]);
    expect(view(game).checklist[2]?.done).toBe(true); // "zero the ruler"
  });

  it('let go farther from a graduation, it stays where it was let go (still off its mark)', async () => {
    const { game, snapped } = await atTheRuler();
    drag(game, 40, 0); // 2.48 mm up: 0.48 mm past 8 mm
    expect(ruler(game)).toBeGreaterThan(0.008 + 0.0004);
    expect(ruler(game)).toBeLessThan(0.008 + 0.0006);
    expect(snapped).toEqual([]);
  });

  it('held with Shift, it slides a quarter as far; Shift taken up or let go mid-drag, no jump', async () => {
    const { game } = await atTheRuler();
    game.input.press('run');
    drag(game, 0, 2); // a quarter of 6.09 mm: 1.52 mm down, 0.48 mm off 4 mm: not settled
    game.input.release('run');
    expect(ruler(game)).toBeCloseTo(0.006 - 0.25 * 0.00609, 4);
    const before = ruler(game);
    game.input.press('throw');
    frames(game, 0.05);
    game.input.addLook(0, 1); // a full pixel: about 3 mm down
    frames(game, 0.05);
    const coarse = ruler(game);
    expect(before - coarse).toBeGreaterThan(0.0028);
    game.input.press('run'); // Shift down mid-drag: it goes on from there
    frames(game, 0.05);
    expect(ruler(game)).toBeCloseTo(coarse, 9);
    game.input.addLook(0, -1); // back up a pixel at a quarter
    frames(game, 0.05);
    expect(coarse - ruler(game)).toBeLessThan(0);
    expect(ruler(game) - coarse).toBeLessThan(0.001);
    game.input.release('run');
    frames(game, 0.05);
    const fine = ruler(game);
    game.input.release('throw');
    frames(game, 0.05);
    expect(Math.abs(ruler(game) - fine)).toBeLessThan(0.0004); // settled on a graduation, or kept
  });
});

describe("Charles's law by hand: the run", () => {
  it('RUN is the thermostat switched on; the results those of the model at the settings', async () => {
    const { game } = await assembled({ tube: 'tube8' });
    expect(act(game, PIECES.thermostat, 'turn-up')).toBe(true); // 80 °C
    const theory = session(game).predict({})!;
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(power(game)).toBe('on');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      bathTemperature: 80,
      startLength: 0.08,
      thermometerResolution: 1,
      rulerResolution: 0.001,
      startTemperature: 20,
    });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(1 / 60);
      expect(pose.sample.length).toBe(run.value('length')); // one source for the drawn bead
    }
    expect(session(game).state).toBe('completed');
    expect(power(game)).toBe('off');
    const r = completed[0]!.results;
    expect(r.temperature).toBeCloseTo(80, 6);
    expect(r.length).toBeCloseTo((0.08 * (80 + 273.15)) / (20 + 273.15), 9); // L ∝ T
    expect(r.length).toBeCloseTo(theory.length!, 9);
    expect(game.state.progression.completedExperiments).toEqual(['charles']);
  });

  it('switched off while it runs, the run stops (STOP)', async () => {
    const { game } = await assembled();
    expect(switchOn(game)).toBe(true);
    frames(game, 1);
    expect(act(game, PIECES.thermostat, 'switch-off')).toBe(true);
    expect(session(game).state).toBe('stopped');
  });

  it("the ruler's 0 off the tube's foot: the run goes, says so and is flagged (D5); measured values unchanged", async () => {
    const off = await assembled({ zeroed: false });
    expect(view(off.game).notices).toEqual([RULER_NOTICE]);
    expect(switchOn(off.game)).toBe(true);
    expect(off.notices).toEqual([RULER_NOTICE]);
    runUntilDone(off.game, BENCH.station);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['zero']);
    expect(runCsv(flagged)).toContain('# Flags: zero (adjustments off when it ran;');
    // Clipped 6 mm off the foot (m, 1 m of the ruler's slide a metre): every length reads 6 mm over.
    expect(flagged.inputs.rulerZero).toBeCloseTo(0.006, 12);
    off.game.dispose();
    const on = await assembled({ zeroed: false });
    expect(slideRuler(on.game, 0.0003)).toBe(true); // within its 0.5 mm
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "zero the ruler"
    expect(switchOn(on.game)).toBe(true);
    runUntilDone(on.game, BENCH.station);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    // The column is the same either way (L = 0.1·333.15/293.15 = 11.364 cm at 60 °C); the ruler
    // reads it 6 mm over, or (in tolerance) its 0.3 mm residual over.
    const column = (0.1 * 333.15) / 293.15;
    expect(clean.results!.length).toBeCloseTo(column + 0.0003, 9);
    expect(flagged.results!.length).toBeCloseTo(column + 0.006, 9);
    expect(flagged.results!.temperature).toBe(clean.results!.temperature);
  });

  it('the plate not plugged in: nothing heats, the water and the column stay as they were', async () => {
    const { game } = await assembled({ finished: 0 });
    expect((view(game).notices ?? []).join(' ')).toContain('Still to do on the Bath thermostat');
    expect(switchOn(game)).toBe(true);
    runUntilDone(game, BENCH.station);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['thermostat:plate-lead:undone', 'thermostat:probe:undone']);
    expect(record.inputs).toMatchObject({ plateLead: 0, probeIn: 0 });
    expect(record.results!.temperature).toBe(20);
    expect(record.results!.length).toBeCloseTo(0.1, 12); // 10 cm at 20 °C
  });

  // The probe left out of the water: the thermostat never sees the 60 °C it was set to and the plate
  // heats on for the run's 20 minutes, 0.05 K/s·1200 s = 60 K, to 80 °C: L = 0.1·353.15/293.15 = 12.047 cm.
  it('the probe not in the water: the bath is heated on to 80 °C, not the 60 °C set', async () => {
    const { game } = await assembled({ finished: 1 });
    expect((view(game).notices ?? []).join(' ')).toContain(
      "Still to do on the Bath thermostat: Lower the thermostat's probe into the water",
    );
    expect(switchOn(game)).toBe(true);
    runUntilDone(game, BENCH.station);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['thermostat:probe:undone']);
    expect(record.inputs).toMatchObject({ bathTemperature: 60, probeIn: 0 });
    expect(record.results!.temperature).toBeCloseTo(80, 6);
    expect(record.results!.length).toBeCloseTo((0.1 * 353.15) / 293.15, 9);
    // Lowered, the next run goes to the 60 °C set.
    finishPiece(game, PIECES.thermostat);
    expect(act(game, PIECES.thermostat, 'switch-on')).toBe(true);
    runUntilDone(game, BENCH.station);
    expect(session(game).history.at(-1)!.results!.temperature).toBeCloseTo(60, 6);
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled();
      expect(switchOn(game)).toBe(true);
      runUntilDone(game, BENCH.station, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[1]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, L0 and t with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ tube: 'tube12' }, storage);
    expect(act(game, PIECES.thermostat, 'turn-down')).toBe(true); // 40 °C
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ startLength: 0.12, bathTemperature: 40 });
    expect(view(again).runBlock).toBeNull();
    expect(view(again).notices).toEqual([]);
  });
});
