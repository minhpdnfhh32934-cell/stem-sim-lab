import { describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { act, benchView, frames, type HandBench, runUntilDone } from '../../game/handBenchTesting';
import { finishPiece, fitInDetail } from '../../game/heatTesting';
import { bootTestGame, flush, placePlayer } from '../../game/testing';
import { basesAsBefore } from '../../game/stockTesting';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The specific latent heat of fusion of ice by hand (Phase N5-A): the desk, its three dials, three
// buttons, display and monitor are gone. The immersion heater goes into the left funnel's ice, an
// electronic balance under each beaker (the control funnel's one optional, but λ needs it: Q1),
// a joulemeter (its display, 1 J or 0.1 kJ, the resolution d) wired to the heater, the heater
// supply (its knob the power) to the joulemeter, the digital timer (A1: the heating time) on the
// supply. The joulemeter's zero knob is an adjustment (D5). RUN is the supply switched on; the
// timer switches it off when the time is up. The model, its inputs and its results are those of
// the desk station it replaces.

const BENCH: HandBench = {
  station: 'physics-lab/ice',
  stand: [3.5, 0, 1.9],
  fromNorth: [
    [3.5, 0, -10.2],
    [3.5, 0, 1.9],
  ],
  fromSouth: [
    [3.5, 0, 10.2],
    [3.5, 0, 1.9],
  ],
};
const at = (id: string) => `physics-lab/ice-${id}`;
const PIECES = {
  heater: at('heater'),
  heated: at('balance-heated'),
  control: at('balance-control'),
  joulemeter: at('joulemeter-1j'),
  kilojoulemeter: at('joulemeter-100j'),
  supply: at('supply'),
  timer: at('timer'),
} as const;
type PieceName = keyof typeof PIECES;
const LAMBDA = 3.336e5;
const ZERO_NOTICE =
  'The joulemeter was not zeroed: its count started off 0, so every energy E it read, and λ worked out from it, carries that offset.';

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
function zero(game: Game): void {
  for (let i = 0; i < 3; i++) expect(act(game, PIECES.joulemeter, 'turn-up')).toBe(true);
}

/** The funnels' sockets (Phase N8d: pieces are aimed at their own and squared before they go on). */
const MOUNT_OF: Record<string, string> = {
  [PIECES.heater]: 'heater',
  [PIECES.heated]: 'balance-heated',
  [PIECES.control]: 'balance-control',
  [PIECES.joulemeter]: 'joulemeter',
  [PIECES.kilojoulemeter]: 'joulemeter',
  [PIECES.supply]: 'supply',
  [PIECES.timer]: 'timer',
};

/**
 * Carries piece `id` to the bench, aims at its socket, turns it `quarter` quarter turns against the
 * funnels (0: the right way round) and fits it: true if it was done.
 */
const fitIn = (game: Game, id: string, quarter = 0): boolean =>
  fitInDetail(game, BENCH, id, MOUNT_OF[id] ?? 'heater', quarter);

/** One finishing action of a fitted piece (E at it): the heater buried, a lead plugged in. */
const finish = finishPiece;

/**
 * The funnels assembled (the control balance unless asked not to), the heater buried and the leads
 * plugged in and the joulemeter zeroed unless asked not to be.
 */
async function assembled(
  options: { control?: boolean; zeroed?: boolean; finished?: boolean } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const pieces: PieceName[] = [
    'heater',
    'heated',
    ...(options.control !== false ? (['control'] as const) : []),
    'joulemeter',
    'supply',
    'timer',
  ];
  for (const piece of pieces) expect(fitIn(booted.game, PIECES[piece]), piece).toBe(true);
  if (options.finished !== false) {
    finish(booted.game, PIECES.heater); // buried in the ice
    finish(booted.game, PIECES.joulemeter); // the heater's leads into its output
    finish(booted.game, PIECES.supply); // the supply into its input
  }
  if (options.zeroed !== false) zero(booted.game);
  placePlayer(booted.game, BENCH.stand);
  return booted;
}

describe('latent heat by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces on E1 and A1, RUN waits for the heater', async () => {
    const { game } = await lab();
    for (const gone of [
      'ice-desk',
      'ice-dial-power',
      'ice-dial-heating',
      'ice-dial-balance',
      'ice-run',
      'ice-stop',
      'ice-reset',
      'ice-display',
      'ice-monitor',
    ]) {
      expect(game.world.entity(`physics-lab/${gone}`), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.runBlock).toBe("Put the heater into the left funnel's ice first.");
    expect(v.assembled).toEqual(['funnels']);
    for (const [name, id] of Object.entries(PIECES)) {
      expect(game.stock.isStored(id), name).toBe(true);
      expect(game.stock.slotOf(id)?.shelf.id, name).toBe(name === 'timer' ? 'A1' : 'E1');
    }
  });

  it('fits each piece where its step puts it; the control balance is optional; the timer waits for the supply', async () => {
    const { game, blocked } = await lab();
    expect(fitIn(game, PIECES.joulemeter)).toBe(false);
    expect(blocked.at(-1)).toBe("Put the heater into the left funnel's ice first.");
    game.interaction.drop();
    frames(game, 0.5);
    expect(fitIn(game, PIECES.heater)).toBe(true);
    expect(fitIn(game, PIECES.heated)).toBe(true);
    expect(fitIn(game, PIECES.kilojoulemeter)).toBe(true);
    expect(session(game).parameters.joulemeterResolution).toBe(100);
    expect(fitIn(game, PIECES.timer)).toBe(false);
    expect(blocked.at(-1)).toBe('Stand the heater supply by the funnels and wire it in first.');
    game.interaction.drop();
    frames(game, 0.5);
    expect(fitIn(game, PIECES.supply)).toBe(true);
    expect(view(game).runBlock).toBe('Plug the supply into the digital timer first.');
    expect(switchOn(game)).toBe(false);
    expect(fitIn(game, PIECES.timer)).toBe(true);
    // No control balance: RUN does not wait for it.
    expect(view(game).runBlock).toBeNull();
    expect(power(game)).toBe('off');
  });

  it('a reading needs its instrument: λ and m₂ need the control balance, E the joulemeter', async () => {
    const { game } = await assembled({ control: false });
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual(['meltHeated', 'energy', 'latentHeatUncorrected']);
    expect([...offered.graphs]).toEqual([]); // the graph plots both beakers
    expect(fitIn(game, PIECES.control)).toBe(true);
    offered = view(game).offered!;
    expect([...offered.results]).toEqual([
      'meltHeated',
      'meltControl',
      'meltByHeater',
      'energy',
      'latentHeatSeen',
      'latentHeatUncorrected',
    ]);
    expect([...offered.graphs]).toEqual(['melt-time']);
  });

  it("turns the timer through t's presets, the supply through P's, the heated balance through d's", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.heatingTime).toBe(240);
    expect(act(game, PIECES.timer, 'turn-up')).toBe(true);
    expect(session(game).parameters.heatingTime).toBe(360);
    expect(view(game).checklist[4]?.done).toBe(true); // "turn the timer to t"
    expect(act(game, PIECES.supply, 'turn-down')).toBe(true);
    expect(session(game).parameters.power).toBe(24);
    expect(act(game, PIECES.heated, 'turn-up')).toBe(true);
    expect(session(game).parameters.balanceResolution).toBe(0.001);
    expect(act(game, PIECES.control, 'turn-up')).toBe(false); // it owns no setting
  });
});

describe('latent heat by hand: the run', () => {
  it('RUN is the supply switched on; the timer ends it; the results those of the model', async () => {
    const { game } = await assembled();
    expect(act(game, PIECES.timer, 'turn-down')).toBe(true); // 2 min
    const theory = session(game).predict({})!;
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      power: 36,
      heatingTime: 120,
      balanceResolution: 0.0001,
      joulemeterResolution: 1,
      roomHeatGain: 1.5,
    });
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(1 / 60);
      expect(pose.sample.meltHeated).toBe(run.value('meltHeated')); // one source
    }
    expect(session(game).state).toBe('completed');
    expect(power(game)).toBe('off'); // switched off by the timer
    const r = completed[0]!.results;
    expect(r.energy).toBeCloseTo(36 * 120, 6);
    expect(r.meltByHeater).toBeCloseTo((36 * 120) / LAMBDA, 9);
    expect(r.meltControl).toBeCloseTo(theory.meltControl!, 9);
    expect(r.latentHeatSeen).toBeCloseTo(LAMBDA, 0);
    expect(r.latentHeatUncorrected).toBeCloseTo(theory.uncorrected!, 0);
    expect(r.latentHeatUncorrected).toBeLessThan(LAMBDA); // the room's heat counted as the heater's
    expect(game.state.progression.completedExperiments).toEqual(['latent-heat']);
  });

  // 36 W for 240 s: E = 8640 J, m₁ − m₂ = 8640/333 600 = 25.899 g, λ = 333 600 J/kg. A knob left 1.5
  // turns under (100 J a turn) starts the count at −150 J: it reads 8490 J, λ = 333 600·8490/8640.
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
    expect(flagged.results!.energy).toBeCloseTo(8640 - 150, 6);
    off.game.dispose();
    const on = await assembled();
    expect(view(on.game).notices).toEqual([]);
    expect(switchOn(on.game)).toBe(true);
    runUntilDone(on.game, BENCH.station);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    expect(clean.results!.energy).toBeCloseTo(8640, 6);
    // The ice melted the same either way; only the joulemeter's count (and λ from it) differs.
    expect(clean.results!.meltByHeater).toBeCloseTo(flagged.results!.meltByHeater!, 12);
    expect(clean.results!.latentHeatSeen).toBeCloseTo(LAMBDA, 0);
    expect(flagged.results!.latentHeatSeen).toBeCloseTo((LAMBDA * 8490) / 8640, 0);
  });

  it('the joulemeter turned round is fitted wrong: it counts negative, and λ with it', async () => {
    const { game, notices } = await lab();
    for (const piece of ['heater', 'heated', 'control'] as const) {
      expect(fitIn(game, PIECES[piece]), piece).toBe(true);
    }
    expect(fitIn(game, PIECES.joulemeter, 2)).toBe(true); // half a turn off: it goes in, wrongly
    expect(game.entityStates.get(PIECES.joulemeter, 'fit')).toBe('turned');
    expect(fitIn(game, PIECES.supply)).toBe(true);
    expect(fitIn(game, PIECES.timer)).toBe(true);
    finish(game, PIECES.heater);
    finish(game, PIECES.joulemeter);
    finish(game, PIECES.supply);
    zero(game);
    const said = 'The Joulemeter, 1 J display is fitted the wrong way round.';
    expect(view(game).notices).toEqual([said]);
    expect(switchOn(game)).toBe(true);
    expect(notices).toContain(said);
    runUntilDone(game, BENCH.station);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['joulemeter:turned']);
    expect(record.results!.energy).toBeCloseTo(-8640, 6);
    expect(record.results!.meltByHeater).toBeCloseTo(8640 / LAMBDA, 9); // the ice melted as ever
    expect(record.results!.latentHeatSeen).toBeCloseTo(-LAMBDA, 0);
  });

  it('a quarter turn off does not go in: the joulemeter is refused', async () => {
    const { game, blocked } = await lab();
    expect(fitIn(game, PIECES.heater)).toBe(true);
    expect(fitIn(game, PIECES.joulemeter, 1)).toBe(false);
    expect(blocked.at(-1)).toBeTruthy();
    expect(game.entityStates.get(PIECES.joulemeter, 'fit')).toBeUndefined();
  });

  it.each([
    ['joulemeter', 'heater-lead', 'heaterLead'],
    ['supply', 'supply-lead', 'supplyLead'],
  ] as const)(
    'the %s’s lead not plugged in: the heater gives the ice nothing, both funnels melt alike, E reads 0',
    async (piece, action, input) => {
      const { game } = await assembled({ finished: false });
      finish(game, PIECES.heater);
      finish(game, PIECES[piece === 'joulemeter' ? 'supply' : 'joulemeter']); // the other one only
      expect((view(game).notices ?? []).join(' ')).toContain('Still to do on the');
      expect(switchOn(game)).toBe(true);
      runUntilDone(game, BENCH.station);
      const record = session(game).history.at(-1)!;
      expect(record.flags).toEqual([`${piece}:${action}:undone`]);
      expect(record.inputs[input]).toBe(0);
      // Only the room melts ice: m₁ = m₂ = 1.5·240/333 600 = 1.079 g, E = 0, λ cannot be found.
      expect(record.results!.energy).toBeCloseTo(0, 9);
      expect(record.results!.meltHeated).toBeCloseTo((1.5 * 240) / LAMBDA, 9);
      expect(record.results!.meltByHeater).toBeCloseTo(0, 12);
      expect(record.results!.latentHeatSeen).toBe(0);
    },
  );

  // Not buried: 15 % of the 36 W warms the air, 30.6 W reach the ice: E is still 8640 J but
  // m₁ − m₂ = 30.6·240/333 600 = 22.01 g, so λ = 333 600/0.85 = 392 471 J/kg: 17.6 % too high.
  it('the heater not buried in the ice: λ comes out 1/0.85 too high', async () => {
    const { game } = await assembled({ finished: false });
    finish(game, PIECES.joulemeter);
    finish(game, PIECES.supply);
    expect((view(game).notices ?? []).join(' ')).toContain('Still to do on the Immersion heater');
    expect(switchOn(game)).toBe(true);
    runUntilDone(game, BENCH.station);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['heater:bury:undone']);
    expect(record.inputs.heaterBuried).toBe(0);
    expect(record.results!.energy).toBeCloseTo(8640, 6);
    expect(record.results!.meltByHeater).toBeCloseTo(0.022014, 6);
    expect(record.results!.latentHeatSeen).toBeCloseTo(LAMBDA / 0.85, 0);
  });

  it('switched off while it runs, the run stops (STOP)', async () => {
    const { game } = await assembled();
    expect(switchOn(game)).toBe(true);
    frames(game, 1);
    expect(act(game, PIECES.supply, 'switch-off')).toBe(true);
    expect(session(game).state).toBe('stopped');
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

  it('keeps its assembly in the save: Continue brings the pieces back fitted, P and t with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({}, storage);
    expect(act(game, PIECES.supply, 'turn-up')).toBe(true); // 48 W
    expect(act(game, PIECES.timer, 'turn-up')).toBe(true); // 6 min
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ power: 48, heatingTime: 360 });
    expect(view(again).runBlock).toBeNull();
    expect([...view(again).offered!.results]).toContain('latentHeatSeen');
  });
});
