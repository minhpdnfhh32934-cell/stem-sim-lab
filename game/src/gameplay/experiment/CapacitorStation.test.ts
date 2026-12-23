import { describe, expect, it } from 'vitest';
import { type CircuitBench, circuitBench, RC_BENCH } from '../../game/circuitBenchTesting';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { readings } from '../../simulation/measurement';
import { minusPost, nodeAt, plusPost } from '../circuit/board';

// Charging and discharging a capacitor by hand (Phase N4): the desk gone; the resistor, the
// capacitor, the two-way switch, the data logger and its two sensors from shelf H3, the supply D1,
// the leads D3, the stopwatch A1. R and C are the parts plugged in, E the supply's knob, the
// stopwatch's resolution its turn; RUN is the two-way switch thrown to charge. A capacitor wired
// backwards is refused (safety, not a notice); one a stopped run left charged is discharged by a
// lead across its sockets — not discharged, the run goes with a notice and a flag (D5) and starts
// from the voltage left on it (Phase N8d). The theory is written out from U_C = E·(1 − e^(−t/τ)),
// τ = R·C; the model, inputs and results as the desk gave them.
// Phase N8d: the pieces on the mat are fitted in detail (aimed at their sockets, squared with the
// wheel); the supply's leads plugged into the posts — left out, or in the wrong post, nothing
// charges (RUN refused with its reason; crossed, the electrolytic capacitor would be damaged); a
// sensor fitted half a turn round logs the negative.

const PIECES = {
  board: 'rc-baseboard',
  supply: 'rc-supply',
  leads: 'rc-leads',
  r1000: 'rc-resistor-1000',
  r2200: 'rc-resistor-2200',
  r4700: 'rc-resistor-4700',
  c470: 'rc-capacitor-470',
  c1000: 'rc-capacitor-1000',
  c2200: 'rc-capacitor-2200',
  switch: 'rc-switch',
  logger: 'rc-logger',
  voltage: 'rc-voltage-sensor',
  current: 'rc-current-sensor',
  stopwatch: 'rc-stopwatch',
} as const;
/** Why RUN is refused while the supply is not connected, or crossed (the model's refusals). */
const OPEN_SUPPLY =
  'The apparatus as it is set up cannot run: RC circuit: the supply is not connected (a lead is out, or both are in one post) — the loop is open and nothing would charge the capacitor';
const CROSSED_SUPPLY =
  'The apparatus as it is set up cannot run: RC circuit: the supply’s leads are crossed — the electrolytic capacitor would be charged the wrong way round and damaged';
// + → the two-way switch (0-1) → R (1-2) → C (2-3, its + at 2) → −.
const SWITCH_EDGE = 0;
const R_EDGE = 1;
const C_EDGE = 2;

/** The loop built: R and C chosen, C turned round (`backwards`), the instruments fitted. */
async function built(
  options: {
    r?: keyof typeof PIECES;
    c?: keyof typeof PIECES;
    backwards?: boolean;
    sensors?: boolean;
    stopwatch?: boolean;
    /** The supply's leads in their posts (right), crossed, one wrong, or not plugged in. */
    leads?: 'right' | 'crossed' | 'one-wrong' | 'none';
    /** A sensor fitted half a turn round (its clips swapped, in the loop reversed). */
    reversed?: 'voltage' | 'current';
  } = {},
  storage?: MemorySaveStorage,
): Promise<CircuitBench> {
  const bench = await circuitBench(RC_BENCH, storage);
  for (const [piece, mount] of [
    [PIECES.board, 'board'],
    [PIECES.supply, 'supply'],
    [PIECES.leads, 'leads'],
  ] as const) {
    expect(bench.fitAt(piece, mount), piece).toBe(true);
  }
  bench.plugSupply(PIECES.supply, options.leads);
  if (options.sensors) {
    expect(bench.fitAt(PIECES.logger, 'logger')).toBe(true);
    const half = (sensor: 'voltage' | 'current') => (options.reversed === sensor ? 2 : 0);
    expect(bench.fitAt(PIECES.voltage, 'voltage-sensor', half('voltage'))).toBe(true);
    expect(bench.fitAt(PIECES.current, 'current-sensor', half('current'))).toBe(true);
  }
  if (options.stopwatch) expect(bench.fitAt(PIECES.stopwatch, 'stopwatch')).toBe(true);
  const s = bench.board().spec;
  expect(bench.plug(PIECES.switch, SWITCH_EDGE)).toBe(true);
  expect(bench.plug(PIECES[options.r ?? 'r1000'], R_EDGE)).toBe(true);
  expect(bench.plug(PIECES[options.c ?? 'c470'], C_EDGE, options.backwards)).toBe(true);
  expect(bench.lead(plusPost(s), 0)).toBe(true);
  expect(bench.lead(3, minusPost(s))).toBe(true);
  return bench;
}

/** A lead across the capacitor's sockets (2 and 3), then taken off again: it is discharged. */
function discharge(bench: CircuitBench): void {
  expect(bench.lead(2, 3)).toBe(true);
  bench.aim(bench.onBoard(nodeAt(bench.board().spec, 2)));
  expect(bench.act(bench.face, 'unlead')).toBe(true);
}

describe('The capacitor by hand: assembly', () => {
  // The N4–N5 integration: H3 is full with induction's and the generator's kits, so the
  // capacitor's own parts went to H1 (the logger and voltage sensor share H3's slots).
  it('starts unassembled: no desk, its parts on H1 and H3, the supply D1, the stopwatch A1', async () => {
    const bench = await circuitBench(RC_BENCH);
    const { game } = bench;
    for (const gone of [
      'rc-desk',
      'rc-dial-resistance',
      'rc-dial-capacitance',
      'rc-run',
      'rc-monitor',
    ]) {
      expect(game.world.entity(`phys-electricity/${gone}`), gone).toBeUndefined();
    }
    const v = bench.view();
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.model).toBe('work-mat');
    expect(v.runBlock).toBe('First lay the baseboard on the work position.');
    expect(v.session.parameters).toEqual({
      resistance: 1000,
      capacitance: 0.001,
      supply: 6,
      timerResolution: 0.01,
    });
    const shelves: Record<string, string | undefined> = {};
    for (const piece of Object.values(PIECES)) {
      if (piece === PIECES.board) continue;
      shelves[piece] = game.stock.slotOf(`phys-electricity/${piece}`)?.shelf.id;
    }
    expect(shelves).toEqual({
      'rc-supply': 'CP1',
      'rc-leads': 'CP1',
      'rc-resistor-1000': 'CP3',
      'rc-resistor-2200': 'CP3',
      'rc-resistor-4700': 'CP3',
      'rc-capacitor-470': 'CP3',
      'rc-capacitor-1000': 'CP3',
      'rc-capacitor-2200': 'CP3',
      'rc-switch': 'CP1',
      'rc-logger': 'CP2',
      'rc-voltage-sensor': 'CP2',
      'rc-current-sensor': 'CP2',
      'rc-stopwatch': 'CP1',
    });
  });

  it('sets R and C by the parts plugged in, E by the knob', async () => {
    const bench = await built({ r: 'r2200', c: 'c1000' });
    expect(bench.session().parameters).toMatchObject({ resistance: 2200, capacitance: 0.001 });
    expect(bench.done()).toMatchObject({ resistor: true, capacitor: true, switch: true });
    expect(bench.view().runBlock).toBeNull();
    placePlayer(bench.game, bench.stand);
    expect(bench.act(`phys-electricity/${PIECES.supply}`, 'turn-up')).toBe(true); // 6 → 9 V
    expect(bench.session().parameters.supply).toBe(9);
    expect(bench.board().state.volts).toBe(9);
    // Another capacitor in its place: C follows.
    expect(bench.takeOff(C_EDGE)).toBe(true);
    bench.game.interaction.drop();
    bench.frames(0.3);
    expect(bench.plug(PIECES.c2200, C_EDGE)).toBe(true);
    expect(bench.session().parameters.capacitance).toBe(0.0022);
  });

  it('ticks the guide by each wired step: setup.<id> as the circuit has it now', async () => {
    const bench = await built();
    const tick = (id: string) => bench.game.entityStates.get(bench.station, `setup.${id}`);
    expect(['switch', 'resistor', 'capacitor'].map(tick)).toEqual([true, true, true]);
    expect(bench.takeOff(C_EDGE)).toBe(true);
    expect(tick('capacitor')).toBe(false);
  });

  it('takes the 1 kΩ resistor of the Ohm station’s shelf as its own (interchangeable parts)', async () => {
    // Ohm's law's mat at work on its own bench too: its resistor is bound to it.
    const bench = await circuitBench(RC_BENCH);
    for (const [piece, mount] of [
      [PIECES.board, 'board'],
      [PIECES.supply, 'supply'],
      [PIECES.leads, 'leads'],
    ] as const) {
      expect(bench.fitAt(piece, mount), piece).toBe(true);
    }
    // Placed for the Ohm's law station (its shelf OL, across the room), identical to this one's own.
    const foreign = 'ohm-resistor-1000-1';
    expect(bench.plug(foreign, R_EDGE), bench.blocked.join('|')).toBe(true);
    expect(bench.session().parameters.resistance).toBe(1000);
  });

  it('refuses a capacitor wired backwards (safety): RUN waits until it is turned round', async () => {
    const bench = await built({ backwards: true });
    const refusal =
      "Put the capacitor in the loop with its + towards the supply's +: an electrolytic capacitor wired backwards is damaged, so turn it round (E on it).";
    expect(bench.done().capacitor).toBe(false);
    expect(bench.view().runBlock).toBe(refusal);
    expect(bench.work(SWITCH_EDGE)).toBe(true); // thrown: the circuit's own, no run
    expect(bench.session().state).not.toBe('running');
    expect(bench.blocked.at(-1)).toBe(refusal);
    expect(bench.work(SWITCH_EDGE)).toBe(true); // back
    expect(bench.work(C_EDGE)).toBe(true); // turned round
    expect(bench.done().capacitor).toBe(true);
    expect(bench.view().runBlock).toBeNull();
  });

  it('fits the logger, then its sensors; a sensor before the logger is refused', async () => {
    const bench = await circuitBench(RC_BENCH);
    bench.fitAt(PIECES.board, 'board');
    bench.fitAt(PIECES.supply, 'supply');
    bench.fitAt(PIECES.leads, 'leads');
    expect(bench.fitAt(PIECES.voltage, 'voltage-sensor')).toBe(false);
    expect(bench.blocked.at(-1)).toBe('Stand the data logger on the mat first.');
    bench.game.interaction.drop();
    bench.frames(0.5);
    expect(bench.fitAt(PIECES.logger, 'logger')).toBe(true);
    expect(bench.fitAt(PIECES.voltage, 'voltage-sensor')).toBe(true);
    expect(bench.view().assembled).toContain('voltage-sensor');
  });
});

describe('The capacitor by hand: the run', () => {
  it('throwing the switch to charge is RUN: τ = R·C, U_C peaks at E·(1 − e^−5), I starts at E/R', async () => {
    const bench = await built({ sensors: true, stopwatch: true });
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    expect(bench.session().state).toBe('running');
    const run = bench.session().run!;
    expect(run.inputs).toMatchObject({ supply: 6, resistance: 1000, capacitance: 0.00047 });
    expect(run.flags).toEqual([]);
    bench.runUntilDone();
    expect(bench.session().state).toBe('completed');
    const tau = 1000 * 0.00047;
    const results = bench.session().history.at(-1)!.results!;
    expect(results.timeConstantSeen).toBeCloseTo(tau, 12);
    expect(results.peakVoltage).toBeCloseTo(6 * (1 - Math.exp(-5)), 9);
    expect(results.peakCurrent).toBeCloseTo(6 / 1000, 12);
    // Every reading with its instrument (Q1): the stopwatch's τ, the sensors' graphs.
    const offered = bench.view().offered!;
    expect([...offered.results].sort()).toEqual(['peakCurrent', 'peakVoltage', 'timeConstantSeen']);
    expect([...offered.graphs].sort()).toEqual(['current-time', 'voltage-time']);
    const record = bench.session().history.at(-1)!;
    expect(readings(record.definition, record)[0]).toMatchObject({
      result: 'timeConstantSeen',
      resolution: 0.01,
      text: '0.47',
    });
    expect(bench.view().notices).toEqual([]);
  });

  it('reads nothing without its instruments (Q1); the stopwatch turned reads to 0.1 s', async () => {
    const bench = await built({ r: 'r4700', c: 'c470' });
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.runUntilDone();
    let offered = bench.view().offered!;
    expect([...offered.results]).toEqual([]);
    expect([...offered.graphs]).toEqual([]);
    expect(bench.fitAt(PIECES.stopwatch, 'stopwatch')).toBe(true);
    placePlayer(bench.game, bench.stand);
    expect(bench.act(`phys-electricity/${PIECES.stopwatch}`, 'turn-up')).toBe(true);
    expect(bench.session().parameters.timerResolution).toBe(0.1);
    offered = bench.view().offered!;
    expect([...offered.results]).toEqual(['timeConstantSeen']);
    expect(bench.work(SWITCH_EDGE)).toBe(true); // back
    expect(bench.work(SWITCH_EDGE)).toBe(true); // to charge again: RESET, then RUN
    bench.runUntilDone();
    const record = bench.session().history.at(-1)!;
    expect(readings(record.definition, record)[0]).toMatchObject({
      resolution: 0.1,
      simulated: 4700 * 0.00047,
      text: '2.2',
    });
  });

  it('a capacitor left charged by a stopped run: the next run goes, noticed and flagged (D5)', async () => {
    const bench = await built({ stopwatch: true });
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.frames(0.2);
    expect(bench.work(SWITCH_EDGE)).toBe(true); // thrown back halfway: STOP
    expect(bench.session().state).toBe('stopped');
    const notice =
      'The capacitor was not discharged: it still held the voltage the run stopped before left on it, so this run started from that voltage, not from 0 V.';
    expect(bench.view().notices).toEqual([notice]);
    // Phase N8d: it holds U_C where the stopped run left it, 6·(1 − e^(−t/τ)) after t of charging.
    const tau = 0.47;
    const left = 6 * (1 - Math.exp(-bench.session().history.at(-1)!.time / tau));
    // Never a gate: thrown again, the stopped run is reset and the next one runs — from that voltage.
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    expect(bench.session().state).toBe('running');
    expect(bench.notices).toEqual([notice]);
    expect(bench.session().run!.inputs.startVoltage).toBeCloseTo(left, 9);
    bench.runUntilDone();
    const flagged = bench.session().history.at(-1)!;
    expect(flagged.flags).toEqual(['discharge']);
    expect(runCsv(flagged)).toContain('discharge');
    // Charging from U_0, 63 % of E is reached at τ·(1 + ln(1 − U_0/E)) = τ − t: the 0.5 s of the run
    // stopped before are not charged again (and from 63 % up it would be 0).
    const stoppedAt = bench.session().history.at(-2)!.time;
    expect(left / 6).toBeLessThan(1 - 1 / Math.E); // below 63 %: the stopwatch still times it
    expect(flagged.results?.timeConstantSeen).toBeCloseTo(tau - stoppedAt, 9);
    // The first current is (E − U_0)/R, less than E/R = 6 mA; never adjusted.
    expect(flagged.results?.peakCurrent).toBeCloseTo((6 - left) / 1000, 9);
    expect(flagged.results?.peakCurrent).toBeLessThan(0.006);
    expect(flagged.theory()?.timeConstant).toBeCloseTo(tau, 12); // τ = R·C is the capacitor's
    // A run that ends discharges it (5τ through R): the next one is clean.
    expect(bench.work(SWITCH_EDGE)).toBe(true); // back
    expect(bench.view().notices).toEqual([]);
    // Stopped again, then discharged by a lead across its sockets: clean too.
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.frames(0.3);
    expect(bench.work(SWITCH_EDGE)).toBe(true); // STOP
    expect(bench.view().notices).toEqual([notice]);
    discharge(bench);
    expect(bench.view().notices).toEqual([]);
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.runUntilDone();
    expect(bench.session().history.at(-1)!.flags).toEqual([]);
  });

  // (Its stopwatch is the wing's only one since Phase N11: circular motion, whose stopwatch it took
  // as its own in the old hall, is a parked experiment; interchangeable parts: Ohm's law's
  // resistor above, ElectricalPowerStation.test's ammeter.)

  it('keeps the loop and its settings through a save; no run starts on load', async () => {
    const storage = new MemorySaveStorage();
    const bench = await built({ r: 'r2200', c: 'c2200', stopwatch: true }, storage);
    expect(bench.game.save()?.ok).toBe(true);
    await bench.game.scenes.load('physics-lab');
    bench.frames(0.5);
    expect(bench.session().state).not.toBe('running');
    expect(bench.done()).toMatchObject({ resistor: true, capacitor: true, switch: true });
    expect(bench.session().parameters).toMatchObject({ resistance: 2200, capacitance: 0.0022 });
    expect(bench.view().assembled).toContain('stopwatch');
  });
});

// Phase N8d: wrong setups run physically wrong — never as a label only.
describe('The capacitor by hand: wrong setups (Phase N8d)', () => {
  it('the supply’s leads not plugged in: nothing is connected, RUN is refused with its reason', async () => {
    const bench = await built({ leads: 'none' });
    expect(bench.board().state.volts).toBe(0); // the posts give nothing
    expect(bench.work(SWITCH_EDGE)).toBe(true); // thrown: the circuit's own
    expect(bench.session().state).not.toBe('running');
    expect(bench.blocked.at(-1)).toBe(OPEN_SUPPLY);
    // Plugged in at last: the run goes.
    placePlayerAtSupply(bench);
    bench.plugSupply(PIECES.supply);
    expect(bench.work(SWITCH_EDGE)).toBe(true); // back
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    expect(bench.session().state).toBe('running');
  });

  it('one lead in the wrong post: both in one post, the loop is open, RUN is refused', async () => {
    const bench = await built({ leads: 'one-wrong' });
    expect(bench.view().notices).toEqual([
      'Done wrong on the DC power supply: Plug the red lead into the − post.',
    ]);
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    expect(bench.session().state).not.toBe('running');
    expect(bench.blocked.at(-1)).toBe(OPEN_SUPPLY);
  });

  it('both leads crossed: the electrolytic capacitor would be charged backwards, RUN is refused', async () => {
    const bench = await built({ leads: 'crossed' });
    expect(bench.view().notices).toEqual([
      'Done wrong on the DC power supply: Plug the red lead into the − post.',
      'Done wrong on the DC power supply: Plug the black lead into the + post.',
    ]);
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    expect(bench.session().state).not.toBe('running');
    expect(bench.blocked.at(-1)).toBe(CROSSED_SUPPLY);
  });

  it('the board turned a quarter is refused; half a turn is the same board', async () => {
    const bench = await circuitBench(RC_BENCH);
    bench.take(PIECES.board);
    aimAtMount(bench.game, bench.station, 'board');
    turnHeldTo(bench.game, bench.station, 1);
    expect(bench.act(bench.station, 'attach')).toBe(false);
    expect(bench.blocked.length).toBeGreaterThan(0);
    turnHeldTo(bench.game, bench.station, 2);
    expect(bench.act(bench.station, 'attach')).toBe(true);
    expect(bench.view().notices).toEqual([]); // no consequence: not a wrong fit
  });

  it('a voltage sensor fitted half a turn round logs −U_C: the graph and the largest voltage read 0', async () => {
    const bench = await built({ sensors: true, reversed: 'voltage' });
    expect(bench.view().notices).toHaveLength(1);
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    expect(bench.session().run!.inputs.voltageSensor).toBe(-1);
    bench.runUntilDone();
    const record = bench.session().history.at(-1)!;
    expect(record.flags).toEqual(['voltage-sensor:turned']);
    expect(runCsv(record)).toContain('voltage-sensor:turned');
    // The largest value it logged is its first, 0 V: U_C is logged as −U_C.
    expect(Math.abs(record.results!.peakVoltage!)).toBeLessThan(1e-12);
    const column = record.definition.measurements.findIndex((m) => m.id === 'voltage');
    const logged = record.sampleValues[column]!;
    const tau = 1000 * 0.00047;
    // At t = τ: −6·(1 − 1/e) = −3.7927 V (the sample nearest τ: its time is a multiple of 0.05 s).
    let nearest = 0;
    for (let i = 0; i < record.sampleCount; i++) {
      if (
        Math.abs((record.sampleTimes[i] ?? 0) - tau) <
        Math.abs((record.sampleTimes[nearest] ?? 0) - tau)
      )
        nearest = i;
    }
    const t = record.sampleTimes[nearest] ?? 0;
    expect(logged[nearest]).toBeCloseTo(-6 * (1 - Math.exp(-t / tau)), 9);
    expect(logged[nearest]).toBeLessThan(-3);
    // The capacitor charged as it should: the stopwatch's τ is right.
    expect(record.theory()?.timeConstant).toBeCloseTo(tau, 12);
  });

  it('a current sensor fitted half a turn round logs −I: the largest “charging” current is the discharge’s', async () => {
    const bench = await built({ sensors: true, reversed: 'current' });
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.runUntilDone();
    const record = bench.session().history.at(-1)!;
    expect(record.flags).toEqual(['current-sensor:turned']);
    // E/R = 6 mA is logged as −6 mA; the discharge starts at U_5τ/R = 6·(1 − e^−5)/1000 = 5.973 mA
    // and is logged positive: the “largest charging current” read is about 5.97 mA, not 6 mA.
    expect(record.results!.peakCurrent!).toBeLessThan(0.006);
    expect(record.results!.peakCurrent!).toBeCloseTo(0.005973, 3);
  });
});

function placePlayerAtSupply(bench: CircuitBench): void {
  placePlayer(bench.game, bench.stand);
  bench.frames(0.1);
}
