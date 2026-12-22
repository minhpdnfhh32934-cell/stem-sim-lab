import { describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { act, benchView, frames, type HandBench, runUntilDone } from '../../game/handBenchTesting';
import { finishPiece, fitInDetail } from '../../game/heatTesting';
import { bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { rotate, type Vec3 } from '../../core/math';
import { basesAsBefore } from '../../game/stockTesting';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The specific heat capacity of water by hand (Phase N5-A): the desk, its four dials, three
// buttons, display and monitor are gone. From cabinet E (E1): a beaker of water chosen by its mass
// (100, 200 or 300 g on its label) poured into the calorimeter, the immersion heater and the
// thermometer through its lid, a joulemeter (its display, 1 J or 0.1 kJ, the resolution d) wired to
// the heater, the heater supply wired to the joulemeter. The joulemeter's zero knob is an
// adjustment (never a gate for RUN, D5); its knob, the supply's, is the power; RUN is the supply
// switched on, switching it off is STOP. Readings need their instruments (Q1). The model, its
// inputs and its results are those of the desk station it replaces.

const BENCH: HandBench = {
  station: 'physics-lab/calorimeter',
  stand: [3.5, 0, -1.9],
  fromNorth: [
    [3.5, 0, -10.2],
    [3.5, 0, -1.9],
  ],
  fromSouth: [
    [3.5, 0, 10.2],
    [3.5, 0, -1.9],
  ],
};
const at = (id: string) => `physics-lab/calorimeter-${id}`;
const PIECES = {
  water100: at('water-100'),
  water200: at('water-200'),
  water300: at('water-300'),
  heater: at('heater'),
  thermometer: at('thermometer'),
  joulemeter: at('joulemeter-1j'),
  kilojoulemeter: at('joulemeter-100j'),
  supply: at('supply'),
} as const;
type PieceName = keyof typeof PIECES;
const ZERO_NOTICE =
  'The joulemeter was not zeroed: its count started off 0, so every energy E it read, and c worked out from it, carries that offset.';

const view = (game: Game) => benchView(game, BENCH.station);
const session = (game: Game) => view(game).session;
const power = (game: Game) => game.entityStates.get(PIECES.supply, 'power');
const switchOn = (game: Game) => act(game, PIECES.supply, 'switch-on');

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

/** The joulemeter's zero knob turned up to 0 (it starts 1.5 under, 0.5 a turn). */
function zero(game: Game, joulemeter: string = PIECES.joulemeter): void {
  for (let i = 0; i < 3; i++) expect(act(game, joulemeter, 'turn-up')).toBe(true);
}

/** The calorimeter's sockets (Phase N8d: the pieces fitted in detail are aimed at their own). */
const MOUNT_OF: Record<string, string> = {
  [PIECES.water100]: 'water',
  [PIECES.water200]: 'water',
  [PIECES.water300]: 'water',
  [PIECES.heater]: 'heater',
  [PIECES.thermometer]: 'thermometer',
  [PIECES.joulemeter]: 'joulemeter',
  [PIECES.kilojoulemeter]: 'joulemeter',
  [PIECES.supply]: 'supply',
};

/**
 * Carries piece `id` to the bench, aims at its socket, turns it `quarter` quarter turns against the
 * calorimeter (0: the right way round) and fits it: true if it was done.
 */
const fitIn = (game: Game, id: string, quarter = 0): boolean =>
  fitInDetail(game, BENCH, id, MOUNT_OF[id] ?? 'water', quarter);

/** One finishing action of a fitted piece (E at it): the lid, a lead plugged in. */
const finish = finishPiece;

/**
 * The calorimeter assembled with `water` and `joulemeter`, zeroed and every lead plugged and the
 * lid down unless asked not to be.
 */
async function assembled(
  options: {
    water?: PieceName;
    joulemeter?: PieceName;
    zeroed?: boolean;
    finished?: boolean;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const joulemeter = PIECES[options.joulemeter ?? 'joulemeter'];
  const pieces: PieceName[] = [
    options.water ?? 'water200',
    'heater',
    'thermometer',
    options.joulemeter ?? 'joulemeter',
    'supply',
  ];
  for (const piece of pieces) expect(fitIn(booted.game, PIECES[piece]), piece).toBe(true);
  if (options.finished !== false) {
    finish(booted.game, PIECES.thermometer); // the lid
    finish(booted.game, joulemeter); // the heater's leads into its output
    finish(booted.game, PIECES.supply); // the supply into its input
  }
  if (options.zeroed !== false) zero(booted.game, joulemeter);
  placePlayer(booted.game, BENCH.stand);
  return booted;
}

describe('specific heat by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces on E1, RUN waits for the water', async () => {
    const { game } = await lab();
    for (const gone of [
      'calorimeter-desk',
      'calorimeter-dial-water',
      'calorimeter-dial-power',
      'calorimeter-dial-thermometer',
      'calorimeter-dial-joulemeter',
      'calorimeter-run',
      'calorimeter-stop',
      'calorimeter-reset',
      'calorimeter-display',
      'calorimeter-monitor',
    ]) {
      expect(game.world.entity(`physics-lab/${gone}`), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('Pour a beaker of water into the calorimeter first.');
    expect(v.assembled).toEqual(['calorimeter']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    for (const id of Object.values(PIECES)) {
      expect(game.stock.isStored(id), id).toBe(true);
      expect(game.stock.slotOf(id)?.shelf.id, id).toBe('E1');
    }
  });

  it('fits each piece where its step puts it; the beaker sets m, the joulemeter d; the heater only in water', async () => {
    const { game, blocked } = await lab();
    expect(fitIn(game, PIECES.heater)).toBe(false);
    expect(blocked.at(-1)).toBe('Pour a beaker of water into the calorimeter first.');
    game.interaction.drop();
    frames(game, 0.5);
    expect(fitIn(game, PIECES.water300)).toBe(true);
    expect(session(game).parameters.waterMass).toBe(0.3);
    expect(game.entityStates.get(BENCH.station, 'param.waterMass')).toBe(0.3);
    expect(fitIn(game, PIECES.heater)).toBe(true);
    expect(fitIn(game, PIECES.thermometer)).toBe(true);
    expect(view(game).runBlock).toBe(
      'Stand the joulemeter by the calorimeter and plug the heater in first.',
    );
    expect(fitIn(game, PIECES.kilojoulemeter)).toBe(true);
    expect(session(game).parameters.joulemeterResolution).toBe(100);
    expect(view(game).runBlock).toBe(
      'Stand the heater supply by the joulemeter and wire it in first.',
    );
    expect(fitIn(game, PIECES.supply)).toBe(true);
    expect(power(game)).toBe('off');
    expect(view(game).runBlock).toBeNull();
    // Taken off: refused while the heater is in its water (its step waits for the water's).
    placePlayer(game, BENCH.stand);
    frames(game, 0.1);
    expect(act(game, PIECES.water300, 'detach')).toBe(true);
    expect(view(game).runBlock).toBe('Pour a beaker of water into the calorimeter first.');
  });

  it('a reading needs its instrument: the thermometer reads T, ΔT and c, the joulemeter E', async () => {
    const { game } = await lab();
    for (const piece of ['water100', 'heater', 'thermometer'] as const) {
      expect(fitIn(game, PIECES[piece]), piece).toBe(true);
    }
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual([
      'finalTemperature',
      'temperatureRise',
      'specificHeatSeen',
    ]);
    expect([...offered.graphs]).toEqual(['temperature-time']);
    expect(fitIn(game, PIECES.joulemeter)).toBe(true);
    offered = view(game).offered!;
    expect([...offered.results]).toEqual([
      'finalTemperature',
      'temperatureRise',
      'energy',
      'specificHeatSeen',
    ]);
  });

  it("turns the supply's knob through P's presets and the thermometer through d's", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.power).toBe(40);
    expect(act(game, PIECES.supply, 'turn-up')).toBe(true);
    expect(session(game).parameters.power).toBe(60);
    expect(view(game).checklist[3]?.done).toBe(true); // "turn the supply's knob to P"
    expect(session(game).parameters.thermometerResolution).toBe(0.1);
    expect(act(game, PIECES.thermometer, 'turn-up')).toBe(true);
    expect(session(game).parameters.thermometerResolution).toBe(1);
  });

  // 2026-12-12: the supply stood 35 mm in front of the joulemeter, its zero knob seen only along the
  // gap between them from the bench's south end, the O-desk's west way in until it closed. The
  // supply now stands on the bench beside the calorimeter's base, in line with the joulemeter: the
  // knob and the supply's own controls face the work front with nothing in front of them.
  it("is worked from the bench's front: the joulemeter's zero knob and the supply's controls in sight", async () => {
    const { game } = await assembled({ zeroed: false });
    const aimAt = (id: string, action: string): Vec3 => {
      const entity = game.world.entity(id)!;
      const box = entity.item.aimBoxes!.find((b) => b.actions?.includes(action))!;
      const out: Vec3 = [0, 0, 0];
      rotate(entity.pose.rotation, box.center, out);
      return [
        out[0] + entity.pose.position[0],
        out[1] + entity.pose.position[1],
        out[2] + entity.pose.position[2],
      ];
    };
    // The work front's middle and 0.4 m to either side of it.
    for (const stand of [BENCH.stand, [3.5, 0, -2.3], [3.5, 0, -1.5]] as Vec3[]) {
      for (const [id, action] of [
        [PIECES.joulemeter, 'turn-up'],
        [PIECES.supply, 'turn-up'],
        [PIECES.supply, 'switch-on'],
      ] as const) {
        placePlayer(game, stand);
        lookAt(game, aimAt(id, action));
        frames(game, 3);
        expect(game.interaction.focused?.id, `${id} ${action} from ${stand.join(', ')}`).toBe(id);
      }
    }
    // Beside the base on the bench (the base is 0.45 m across), its front in line with the
    // joulemeter's: both stand with their backs 0.065 m behind the calorimeter's middle.
    const supply = game.world.entity(PIECES.supply)!.pose.position;
    const joulemeter = game.world.entity(PIECES.joulemeter)!.pose.position;
    expect(supply[0]).toBeCloseTo(joulemeter[0], 4);
    expect(Math.abs(supply[2] - joulemeter[2])).toBeCloseTo(0.175, 4);
    expect(supply[1]).toBeCloseTo(0.9 + 0.04, 3); // on the bench top
    zero(game);
    expect(view(game).checklist[2]?.done).toBe(true); // "zero the joulemeter"
  });
});

describe('specific heat by hand: the run', () => {
  it('RUN is the supply switched on; the results those of the model at the settings', async () => {
    const { game } = await assembled({ water: 'water100' });
    expect(act(game, PIECES.supply, 'turn-up')).toBe(true); // 60 W
    const theory = session(game).predict({})!;
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(power(game)).toBe('on');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      power: 60,
      waterMass: 0.1,
      thermometerResolution: 0.1,
      joulemeterResolution: 1,
      heatingTime: 300,
      calorimeterCapacity: 45,
    });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(1 / 60);
      expect(pose.sample.temperature).toBe(run.value('temperature')); // one source
    }
    expect(session(game).state).toBe('completed');
    expect(power(game)).toBe('off'); // the 5 minutes are up
    const r = completed[0]!.results;
    expect(r.energy).toBeCloseTo(60 * 300, 6); // E = P·t
    expect(r.energy).toBeCloseTo(theory.energy!, 6);
    expect(r.temperatureRise).toBeCloseTo(theory.temperatureRise!, 6);
    expect(r.finalTemperature).toBeCloseTo(theory.finalTemperature!, 6);
    // c worked as the practical does: a little above 4181 J/(kg·K) (the heat lost to the room).
    expect(r.specificHeatSeen).toBeCloseTo((r.energy! / r.temperatureRise! - 45) / 0.1, 6);
    expect(r.specificHeatSeen).toBeGreaterThan(4181);
    expect(game.state.progression.completedExperiments).toEqual(['specific-heat']);
    // Switched on again: that run is reset first and the next one starts.
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(session(game).history).toHaveLength(1);
  });

  it('switched off while it runs, the run stops (STOP)', async () => {
    const { game } = await assembled();
    expect(switchOn(game)).toBe(true);
    frames(game, 1);
    expect(act(game, PIECES.supply, 'switch-off')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(power(game)).toBe('off');
    expect(session(game).history.at(-1)?.status).toBe('stopped');
  });

  // 40 W, 0.2 kg, C = 45 J/K: m·c + C = 881.2 J/K, E = 40·300 = 12 000 J. Right: ΔT = (40/0.1)·(1 −
  // e^(−30/881.2)) = 400·0.033471 = 13.388 K. A knob left 1.5 turns under (100 J a turn): the count
  // starts at −150 J and ends at 11 850 J, the water warmed as before.
  it('the joulemeter not zeroed: the run goes, says so, is flagged (D5) and reads its zero on top', async () => {
    const off = await assembled({ zeroed: false });
    expect(view(off.game).notices).toEqual([ZERO_NOTICE]);
    expect(switchOn(off.game)).toBe(true);
    expect(off.notices).toEqual([ZERO_NOTICE]);
    runUntilDone(off.game, BENCH.station);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['zero']);
    expect(runCsv(flagged)).toContain('# Flags: zero (adjustments off when it ran;');
    expect(flagged.inputs.joulemeterZero).toBe(-150);
    expect(flagged.results!.energy).toBeCloseTo(12000 - 150, 6);
    off.game.dispose();
    const on = await assembled({ zeroed: false });
    zero(on.game);
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "zero the joulemeter"
    expect(switchOn(on.game)).toBe(true);
    runUntilDone(on.game, BENCH.station);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    expect(clean.results!.energy).toBeCloseTo(12000, 6);
    // The water is the same either way; only what the joulemeter counted (and c from it) differs.
    expect(clean.results!.temperatureRise).toBeCloseTo(flagged.results!.temperatureRise!, 9);
    expect(clean.results!.temperatureRise).toBeCloseTo(13.388, 2);
    expect(flagged.results!.specificHeatSeen).toBeLessThan(clean.results!.specificHeatSeen!);
    // c = (E/ΔT − C)/m from the count it read: (11 850/13.388 − 45)/0.2 = 4200.
    expect(flagged.results!.specificHeatSeen).toBeCloseTo((11850 / 13.388 - 45) / 0.2, 0);
  });

  it('the joulemeter turned round is fitted wrong: it counts the energy negative, and says so', async () => {
    const { game, notices } = await lab();
    for (const piece of ['water200', 'heater', 'thermometer'] as const) {
      expect(fitIn(game, PIECES[piece]), piece).toBe(true);
    }
    expect(fitIn(game, PIECES.joulemeter, 2)).toBe(true); // half a turn off: it goes in, wrongly
    expect(game.entityStates.get(PIECES.joulemeter, 'fit')).toBe('turned');
    expect(fitIn(game, PIECES.supply)).toBe(true);
    finish(game, PIECES.thermometer);
    finish(game, PIECES.joulemeter);
    finish(game, PIECES.supply);
    zero(game);
    expect(view(game).notices).toEqual([
      'The Joulemeter, 1 J display is fitted the wrong way round.',
    ]);
    expect(switchOn(game)).toBe(true);
    expect(notices).toContain('The Joulemeter, 1 J display is fitted the wrong way round.');
    runUntilDone(game, BENCH.station);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['joulemeter:turned']);
    expect(record.inputs.joulemeterReversed).toBe(1);
    expect(record.results!.energy).toBeCloseTo(-12000, 6);
    expect(record.results!.temperatureRise).toBeCloseTo(13.388, 2); // the water warmed as ever
    // c from the count: (−12 000/13.388 − 45)/0.2 < 0.
    expect(record.results!.specificHeatSeen).toBeLessThan(0);
  });

  it('a quarter turn off does not go in: the joulemeter is refused, nothing is fitted wrong', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['water200', 'heater', 'thermometer'] as const) {
      expect(fitIn(game, PIECES[piece]), piece).toBe(true);
    }
    expect(fitIn(game, PIECES.joulemeter, 1)).toBe(false);
    expect(blocked.at(-1)).toBeTruthy();
    expect(game.entityStates.get(PIECES.joulemeter, 'fit')).toBeUndefined();
  });

  it('a lead not plugged in: the heater gets nothing, the joulemeter counts 0, the water stays at the room’s', async () => {
    for (const lead of ['joulemeter', 'supply'] as const) {
      const { game } = await assembled({ finished: false });
      finish(game, PIECES.thermometer);
      finish(game, PIECES[lead === 'joulemeter' ? 'supply' : 'joulemeter']); // the other one only
      expect((view(game).notices ?? []).join(' ')).toContain(
        `Still to do on the ${lead === 'joulemeter' ? 'Joulemeter, 1 J display' : 'Heater supply'}`,
      );
      expect(switchOn(game)).toBe(true);
      runUntilDone(game, BENCH.station);
      const record = session(game).history.at(-1)!;
      expect(record.flags).toEqual([
        `${lead}:${lead === 'joulemeter' ? 'heater' : 'supply'}-lead:undone`,
      ]);
      expect(record.inputs[lead === 'joulemeter' ? 'heaterLead' : 'supplyLead']).toBe(0);
      expect(record.results!.energy).toBeCloseTo(0, 9);
      expect(record.results!.temperatureRise).toBe(0);
      expect(record.results!.finalTemperature).toBe(20);
      expect(record.results!.specificHeatSeen).toBe(0);
      game.dispose();
    }
  });

  // Lid down: ΔT = 400·(1 − e^(−30/881.2)) = 13.388 K. Lid up, the loss 4× (k = 0.4 W/K):
  // ΔT = 100·(1 − e^(−120/881.2)) = 100·0.127313 = 12.731 K; E is still 12 000 J.
  it('the lid not pressed down: the water loses heat four times as fast, 12.73 K instead of 13.39 K', async () => {
    const { game } = await assembled({ finished: false });
    finish(game, PIECES.joulemeter);
    finish(game, PIECES.supply);
    expect((view(game).notices ?? []).join(' ')).toContain(
      'Still to do on the Electronic thermometer',
    );
    expect(switchOn(game)).toBe(true);
    runUntilDone(game, BENCH.station);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['thermometer:lid:undone']);
    expect(record.inputs.lidOn).toBe(0);
    expect(record.results!.temperatureRise).toBeCloseTo(12.731, 2);
    expect(record.results!.energy).toBeCloseTo(12000, 6);
    expect(record.results!.specificHeatSeen).toBeGreaterThan(4181 * 1.05);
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

  it('keeps its assembly in the save: Continue brings the pieces back fitted, m, d and P with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ water: 'water300', joulemeter: 'kilojoulemeter' }, storage);
    expect(act(game, PIECES.supply, 'turn-down')).toBe(true); // 20 W
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({
      waterMass: 0.3,
      joulemeterResolution: 100,
      power: 20,
    });
    expect(view(again).runBlock).toBeNull();
    expect(power(again)).toBe('off');
  });
});
