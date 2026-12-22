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
import { bootTestGame, flush, placePlayer } from '../../game/testing';
import { basesAsBefore } from '../../game/stockTesting';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Pressure in a liquid by hand (Phase N5-A): the desk, its three dials, three buttons, display and
// monitor are gone. The tank is filled from a liquid bottle chosen from E4 (water, salt water,
// ethanol: the buoyancy bottles' items, interchangeable), the probe (E3) clamped in the stand's arm
// with its depth stop slid to h on the tank's scale, the U-tube manometer (E3) beside the tank,
// its scale slid to its zero at both levels (an adjustment, D5). RUN is the probe lowered; raised
// afterwards it resets. Readings need their instruments (Q1). The model, its inputs and its
// results are those of the desk station it replaces.

const BENCH: HandBench = {
  station: 'physics-lab/pressure',
  stand: [20.5, 0, -1.1],
  fromNorth: [
    [21.6, 0, -10.2],
    [21.6, 0, -1.1],
    [20.5, 0, -1.1],
  ],
  fromSouth: [
    [21.6, 0, 10.2],
    [21.6, 0, -1.1],
    [20.5, 0, -1.1],
  ],
};
const at = (id: string) => `physics-lab/pressure-${id}`;
const PIECES = {
  water: at('bottle-water'),
  salt: at('bottle-salt-water'),
  ethanol: at('bottle-ethanol'),
  probe: at('probe'),
  manometer: at('manometer'),
} as const;
type PieceName = keyof typeof PIECES;
const G = 9.81;
const ZERO_NOTICE =
  "The manometer's scale was not zeroed at its levels: the values are those of a zeroed scale (one off its zero would read each level off by its offset).";

const view = (game: Game) => benchView(game, BENCH.station);
const session = (game: Game) => view(game).session;
const lower = (game: Game) => act(game, PIECES.probe, 'trigger');
const slide = (game: Game, piece: PieceName, value: number) =>
  game.stations.slideByHand(PIECES[piece], 'slide', value);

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
 * The tank assembled with `liquid` (poured to its mark, `fill`: or not at all / past it), the stop
 * at `depth`, the manometer's tube pushed home unless `sealed` is false, the scale zeroed unless
 * asked not to be.
 */
async function assembled(
  options: {
    liquid?: PieceName;
    depth?: number;
    zeroed?: boolean;
    fill?: 'mark' | 'short' | 'over';
    sealed?: boolean;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const { game } = booted;
  const bottle = PIECES[options.liquid ?? 'water'];
  expect(fit(game, BENCH, bottle), 'liquid').toBe(true);
  // Its finishing action (E at the bottle): poured to the mark, past it (G), or left short.
  const fill = options.fill ?? 'mark';
  if (fill !== 'short') {
    expect(act(game, bottle, fill === 'over' ? 'finish-wrong' : 'finish'), 'poured').toBe(true);
  }
  expect(fit(game, BENCH, PIECES.probe), 'probe').toBe(true);
  expect(slide('probe', options.depth ?? 0.2)).toBe(true);
  expect(fit(game, BENCH, PIECES.manometer), 'manometer').toBe(true);
  if (options.sealed !== false) expect(act(game, PIECES.manometer, 'finish'), 'tube').toBe(true);
  if (options.zeroed !== false) expect(slide('manometer', 0)).toBe(true);
  placePlayer(game, BENCH.stand);
  return booted;
  function slide(piece: PieceName, value: number) {
    return game.stations.slideByHand(PIECES[piece], 'slide', value);
  }
}

describe('liquid pressure by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces on E3 and E4, RUN waits for the liquid', async () => {
    const { game } = await lab();
    for (const gone of [
      'pressure-desk',
      'pressure-dial-liquid',
      'pressure-dial-depth',
      'pressure-dial-ruler',
      'pressure-run',
      'pressure-stop',
      'pressure-reset',
      'pressure-display',
      'pressure-monitor',
    ]) {
      expect(game.world.entity(`physics-lab/${gone}`), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.runBlock).toBe('Fill the tank from a liquid bottle first.');
    expect(v.assembled).toEqual(['tank']);
    for (const [name, id] of Object.entries(PIECES)) {
      expect(game.stock.isStored(id), name).toBe(true);
      expect(game.stock.slotOf(id)?.shelf.id, name).toBe(
        name === 'probe' || name === 'manometer' ? 'E3' : 'E4',
      );
    }
  });

  it('fits each piece where its step puts it; the bottle sets the liquid; the stop sets h on its scale', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, BENCH, PIECES.manometer)).toBe(false);
    expect(blocked.at(-1)).toBe("Clamp the probe in the stand's arm first.");
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, BENCH, PIECES.salt)).toBe(true);
    expect(session(game).parameters.liquid).toBe(1);
    expect(fit(game, BENCH, PIECES.probe)).toBe(true);
    expect(view(game).runBlock).toBe("Set the probe's depth stop first.");
    expect(slide(game, 'probe', 0.12)).toBe(true);
    expect(session(game).parameters.depth).toBe(0.1); // snapped to the model's settings
    expect(view(game).runBlock).toBe(
      'Stand the manometer by the tank and connect the probe first.',
    );
    expect(lower(game)).toBe(false);
    expect(fit(game, BENCH, PIECES.manometer)).toBe(true);
    expect(view(game).runBlock).toBeNull();
    expect(game.entityStates.get(PIECES.probe, 'trigger')).toBe('run');
  });

  it("a bottle placed for buoyancy serves the tank fitted there (interchangeable): ethanol's ρ", async () => {
    const { game } = await lab();
    const bottle = 'physics-lab/buoyancy-bottle-ethanol';
    expect(fit(game, BENCH, bottle)).toBe(true);
    expect(session(game).parameters.liquid).toBe(2);
    expect(game.entityStates.get(bottle, 'serves')).toBe(BENCH.station);
    expect(view(game).runBlock).toBe("Clamp the probe in the stand's arm first.");
  });

  it('a reading needs its instrument: the manometer reads Δh and the pressures', async () => {
    const { game } = await lab();
    expect(fit(game, BENCH, PIECES.water)).toBe(true);
    expect(fit(game, BENCH, PIECES.probe)).toBe(true);
    expect([...view(game).offered!.results]).toEqual([]);
    expect([...view(game).offered!.graphs]).toEqual([]);
    expect(fit(game, BENCH, PIECES.manometer)).toBe(true);
    expect([...view(game).offered!.results]).toEqual([
      'manometerDifference',
      'gaugePressure',
      'pressure',
    ]);
    expect([...view(game).offered!.graphs]).toEqual(['pressure-time']);
  });

  it("turns the manometer's scale through d's presets", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.rulerResolution).toBe(0.001);
    expect(act(game, PIECES.manometer, 'turn-up')).toBe(true);
    expect(session(game).parameters.rulerResolution).toBe(0.002);
  });
});

describe('liquid pressure by hand: the run', () => {
  it('RUN is the probe lowered; the results those of the model; raised it resets', async () => {
    const { game } = await assembled({ depth: 0.25 });
    const theory = session(game).predict({})!;
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(lower(game)).toBe(true);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({ liquid: 0, depth: 0.25, rulerResolution: 0.001 });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(1 / 60);
      expect(pose.sample.probeDepth).toBe(run.value('probeDepth')); // one source for the drawn probe
    }
    expect(session(game).state).toBe('completed');
    const r = completed[0]!.results;
    // Water: Δh is the depth itself; ρ·g·h the column's weight per area.
    expect(r.manometerDifference).toBeCloseTo(0.25, 9);
    expect(r.gaugePressure).toBeCloseTo(998.2 * G * 0.25, 6);
    expect(r.pressure).toBeCloseTo(theory.pressure!, 6);
    expect(game.state.progression.completedExperiments).toEqual(['liquid-pressure']);
    // Raised: RESET; lowered again, the next run.
    expect(game.entityStates.get(PIECES.probe, 'trigger')).toBe('reset');
    expect(lower(game)).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(slide(game, 'probe', 0.05)).toBe(true);
    expect(lower(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(session(game).run!.inputs.depth).toBe(0.05);
  });

  it('the manometer not zeroed: the run goes, says so and is flagged (D5); measured values unchanged', async () => {
    const off = await assembled({ zeroed: false });
    expect(view(off.game).notices).toEqual([ZERO_NOTICE]);
    expect(lower(off.game)).toBe(true);
    expect(off.notices).toEqual([ZERO_NOTICE]);
    runUntilDone(off.game, BENCH.station);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['zero']);
    expect(runCsv(flagged)).toContain('# Flags: zero (adjustments off when it ran;');
    off.game.dispose();
    const on = await assembled({ zeroed: false });
    expect(slide(on.game, 'manometer', -0.0006)).toBe(true); // within its 1 mm
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "zero the manometer"
    expect(lower(on.game)).toBe(true);
    runUntilDone(on.game, BENCH.station);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    expect(clean.results).toEqual(flagged.results);
  });

  describe('wrong setups run wrong (Phase N8d)', () => {
    /** The theory at h = 20 cm of water, what the student expects: ρ·g·h = 998.2 · 9.81 · 0.2. */
    const EXPECTED = 998.2 * G * 0.2;

    async function result(options: Parameters<typeof assembled>[0]) {
      const booted = await assembled(options);
      expect(lower(booted.game)).toBe(true);
      runUntilDone(booted.game, BENCH.station);
      return { ...booted, record: session(booted.game).history.at(-1)! };
    }

    it('a tank not topped up: the probe is 2 cm less deep, the run says so and is flagged', async () => {
      const { game, record, notices } = await result({ fill: 'short' });
      // depth = 0.20 − 0.02 = 0.18 m: ρ·g·h = 9792.342 · 0.18 = 1762.62156 Pa, Δh = 0.18 m.
      expect(record.results!.manometerDifference).toBeCloseTo(0.18, 9);
      expect(record.results!.gaugePressure).toBeCloseTo(1762.62156, 4);
      expect(record.results!.gaugePressure).toBeLessThan(EXPECTED);
      expect(record.flags).toContain('liquid:fill:undone');
      expect(notices.join(' ')).toContain('Still to do on the Bottle of water');
      expect(runCsv(record)).toContain('liquid:fill:undone');
      game.dispose();
    });

    it('a tank poured past the mark: the probe is 2 cm deeper, done wrong and flagged', async () => {
      const { game, record, notices } = await result({ fill: 'over' });
      // depth = 0.22 m: 9792.342 · 0.22 = 2154.31524 Pa, Δh = 0.22 m.
      expect(record.results!.manometerDifference).toBeCloseTo(0.22, 9);
      expect(record.results!.gaugePressure).toBeCloseTo(2154.31524, 4);
      expect(record.flags).toContain('liquid:fill:wrong');
      expect(notices.join(' ')).toContain('Done wrong on the Bottle of water');
      game.dispose();
    });

    it('a tube not pushed home leaks: the manometer stays level and reads 0', async () => {
      const { game, record, notices } = await result({ sealed: false });
      expect(record.results!.manometerDifference).toBe(0);
      expect(record.results!.gaugePressure).toBe(0);
      expect(record.results!.pressure).toBe(101325);
      expect(record.flags).toContain('manometer:tube:undone');
      expect(notices.join(' ')).toContain('Still to do on the U-tube manometer');
      game.dispose();
    });

    it('everything done right runs as the theory, with no flag', async () => {
      const { game, record } = await result({});
      expect(record.results!.gaugePressure).toBeCloseTo(EXPECTED, 6);
      expect(record.flags).toEqual([]);
      game.dispose();
    });
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled();
      expect(lower(game)).toBe(true);
      runUntilDone(game, BENCH.station, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[1]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, the liquid and h with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ liquid: 'ethanol', depth: 0.15 }, storage);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ liquid: 2, depth: 0.15 });
    expect(view(again).runBlock).toBeNull();
  });
});
