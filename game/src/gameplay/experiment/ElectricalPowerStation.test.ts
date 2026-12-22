import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import { type CircuitBench, circuitBench, POWER_BENCH } from '../../game/circuitBenchTesting';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import type { GameEvents } from '../../game/GameEvents';
import { placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { analysisRows, fitLine } from '../../simulation/analysis';
import { runCsv } from '../../simulation/csv';
import { readings } from '../../simulation/measurement';
import { minusPost, plusPost } from '../circuit/board';

// Electrical power by hand (Phase N4): the desk, its dials, buttons, display and monitor gone; the
// pieces taken from the hall's cabinets (the supply D1, R1 = 10 Ω and R2 = 20 Ω D2, the leads D3,
// the switch and both meters D4) and fitted or plugged in as Ohm's law's are; the meters zeroed by
// their screws (D5: a notice and a flag, never a gate); U by the supply's knob, the circuit by the
// links, the ammeter's resolution by its range switch on the board; RUN by closing the switch K.
// The theory is written out here from P = U·I and Ohm's law, not taken from the model; the model,
// its inputs and results are the desk station's, unchanged.

const R1 = 10;
const R2 = 20;
const PIECES = {
  board: 'power-baseboard',
  supply: 'power-supply',
  leads: 'power-leads',
  r1: 'power-resistor-10',
  r2: 'power-resistor-20',
  switch: 'power-switch',
  ammeter: 'power-ammeter',
  voltmeter: 'power-voltmeter',
} as const;
// The board's holes (5 × 3, 9 cm apart): row 0 is 0–4, row 1 5–9, row 2 10–14; its edges: row 0's
// are 0–3 (holes 0-1 … 3-4), row 1's 4–7, row 2's 8–11, then the vertical ones (as Ohm's law).
const SWITCH_EDGE = 0; // holes 0-1
const AMMETER_EDGE = 1; // 1-2
const R1_EDGE = 2; // 2-3
const R2_EDGE = 3; // 3-4
const VOLTMETER_EDGE = 4; // 5-6
const P = (u: number, r: number) => (u * u) / r;
const parallel = (a: number, b: number) => 1 / (1 / a + 1 / b);
/** Where the meters are put down to be zeroed: the floor before the bench. */
const putDown = (bench: CircuitBench, meter: 'ammeter' | 'voltmeter'): Vec3 =>
  bench.floorBefore(meter === 'ammeter' ? -0.5 : 0.5);

/** The board, the supply and the leads fitted in detail: aimed at their sockets, squared. */
function fitMat(bench: CircuitBench): void {
  for (const [piece, mount] of [
    [PIECES.board, 'board'],
    [PIECES.supply, 'supply'],
    [PIECES.leads, 'leads'],
  ] as const) {
    expect(bench.fitAt(piece, mount), piece).toBe(true);
  }
}

/**
 * The work position set and the circuit built: + → K → ammeter → R1 (→ R2) → −, the voltmeter
 * across the resistors; `parallel`: R2 on 7-8 led beside R1; `alone`: R1 alone.
 */
async function built(
  options: {
    configuration?: 'series' | 'parallel' | 'alone';
    voltmeter?: boolean;
    zeroed?: boolean;
    r1?: string;
    r2?: string;
    /** The supply's leads in their posts (right), crossed, or the red one in the − post (one wrong). */
    leads?: 'right' | 'crossed' | 'one-wrong' | 'none';
  } = {},
  storage?: MemorySaveStorage,
): Promise<CircuitBench> {
  const bench = await circuitBench(POWER_BENCH, storage);
  const configuration = options.configuration ?? 'series';
  fitMat(bench);
  bench.plugSupply(PIECES.supply, options.leads ?? 'right');
  if (options.zeroed !== false) {
    bench.zero(PIECES.ammeter, putDown(bench, 'ammeter'));
    bench.zero(PIECES.voltmeter, putDown(bench, 'voltmeter'));
  }
  const s = bench.board().spec;
  expect(bench.plug(PIECES.switch, SWITCH_EDGE)).toBe(true);
  expect(bench.plug(PIECES.ammeter, AMMETER_EDGE)).toBe(true);
  expect(bench.plug(options.r1 ?? PIECES.r1, R1_EDGE)).toBe(true);
  expect(bench.lead(plusPost(s), 0)).toBe(true);
  if (configuration === 'series') {
    expect(bench.plug(options.r2 ?? PIECES.r2, R2_EDGE)).toBe(true);
    expect(bench.lead(4, minusPost(s))).toBe(true);
  } else if (configuration === 'parallel') {
    expect(bench.plug(options.r2 ?? PIECES.r2, 6)).toBe(true); // holes 7-8
    expect(bench.lead(2, 7)).toBe(true);
    expect(bench.lead(8, 3)).toBe(true);
    expect(bench.lead(3, minusPost(s))).toBe(true);
  } else {
    expect(bench.lead(3, minusPost(s))).toBe(true);
  }
  if (options.voltmeter !== false) {
    expect(bench.plug(PIECES.voltmeter, VOLTMETER_EDGE)).toBe(true);
    expect(bench.lead(2, 5)).toBe(true);
    expect(bench.lead(6, configuration === 'series' ? 4 : 3)).toBe(true);
  }
  return bench;
}

describe('Electrical power by hand: assembly', () => {
  it('starts unassembled at its work position: no desk, the pieces in the cabinets, RUN by K', async () => {
    const bench = await circuitBench(POWER_BENCH);
    const { game } = bench;
    for (const gone of [
      'power-desk',
      'power-dial-circuit',
      'power-dial-voltage',
      'power-dial-ammeter',
      'power-run',
      'power-stop',
      'power-reset',
      'power-display',
      'power-monitor',
    ]) {
      expect(game.world.entity(`phys-electricity/${gone}`), gone).toBeUndefined();
    }
    const v = bench.view();
    expect(v.definition.id).toBe('electrical-power');
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.model).toBe('work-mat');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First lay the baseboard on the work position.');
    expect(game.stations.refusal(bench.station, 'run')).toBe(
      'This run starts when you close the switch.',
    );
    expect(v.assembled).toEqual(['position']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    expect(v.session.parameters).toEqual({
      voltage: 12,
      configuration: 1,
      ammeterResolution: 0.01,
    });
    const shelves: Record<string, string | undefined> = {};
    for (const piece of Object.values(PIECES)) {
      if (piece === PIECES.board) continue;
      const id = `phys-electricity/${piece}`;
      expect(game.world.entity(id), piece).toBeUndefined();
      expect(game.stock.isStored(id), piece).toBe(true);
      shelves[piece] = game.stock.slotOf(id)?.shelf.id;
    }
    expect(shelves).toEqual({
      'power-supply': 'EP1',
      'power-leads': 'EP1',
      'power-resistor-10': 'EP3',
      'power-resistor-20': 'EP3',
      'power-switch': 'EP1',
      'power-ammeter': 'EP2',
      'power-voltmeter': 'EP2',
    });
    // The baseboard is kept on its edge in cabinet E (E2, Phase N7b; it waited on the bench before:
    // an old save's loose one is back in its stock, which `basesAsBefore` makes of it).
    expect(game.world.entity(bench.boardId)).toBeUndefined();
    expect(game.stock.slotOf(bench.boardId)?.shelf.id).toBe('EP2');
  });

  it('fits the board, the supply and the leads; the knob steps through 3, 6, 9 and 12 V', async () => {
    const bench = await circuitBench(POWER_BENCH);
    expect(bench.fitAt(PIECES.supply, 'supply')).toBe(false); // the board first
    expect(bench.blocked.at(-1)).toBe('First lay the baseboard on the work position.');
    bench.game.interaction.drop();
    bench.frames(0.5);
    expect(bench.fitAt(PIECES.board, 'board')).toBe(true);
    expect(bench.fitAt(PIECES.supply, 'supply')).toBe(true);
    // Its leads not yet in the posts, the board is not fed; plugged, it gets the knob's 12 V.
    expect(bench.board().state.volts).toBe(0);
    bench.plugSupply(PIECES.supply);
    expect(bench.board().state.volts).toBe(12);
    placePlayer(bench.game, bench.stand);
    expect(bench.act(`phys-electricity/${PIECES.supply}`, 'turn-up')).toBe(true); // round: 3 V
    expect(bench.session().parameters.voltage).toBe(3);
    expect(bench.board().state.volts).toBe(3);
    expect(bench.act(`phys-electricity/${PIECES.supply}`, 'turn-up')).toBe(true);
    expect(bench.session().parameters.voltage).toBe(6);
    expect(bench.view().checklist[2]?.done).toBe(true); // "turn the knob"
    expect(bench.fitAt(PIECES.leads, 'leads')).toBe(true);
    expect(bench.view().assembled).toEqual(['position', 'board', 'supply', 'leads']);
    expect(bench.view().runBlock).toBe(
      "Wire R1 alone, or R1 and R2 in series or in parallel, into the supply's loop first.",
    );
  });

  it('reads the links: R1 alone, R1 and R2 in series or in parallel, in either order', async () => {
    const alone = await built({ configuration: 'alone' });
    expect(alone.session().parameters.configuration).toBe(0);
    expect(alone.done()).toMatchObject({ resistors: true, switch: true, ammeter: true });
    const series = await built({ configuration: 'series', r1: PIECES.r2, r2: PIECES.r1 });
    expect(series.session().parameters.configuration).toBe(1); // R2 plugged first: still R1 + R2
    expect(series.done().resistors).toBe(true);
    const side = await built({ configuration: 'parallel' });
    expect(side.session().parameters.configuration).toBe(2);
    expect(side.view().runBlock).toBeNull();
  });

  it('refuses a load that is not the model’s: R2 alone is not R1', async () => {
    const bench = await built({ configuration: 'alone', r1: PIECES.r2, voltmeter: false });
    expect(bench.done().resistors).toBe(false);
    const refusal =
      "Wire R1 alone, or R1 and R2 in series or in parallel, into the supply's loop first.";
    expect(bench.view().runBlock).toBe(refusal);
    expect(bench.work(SWITCH_EDGE)).toBe(true); // the switch closes: the circuit's own
    expect(bench.session().state).not.toBe('running');
    expect(bench.blocked.at(-1)).toBe(refusal);
  });

  it('turns the ammeter’s range switch on the board: its resolution d, read from it', async () => {
    const bench = await built({ configuration: 'alone' });
    // Plugged in on its first range, 0.001 A.
    expect(bench.session().parameters.ammeterResolution).toBe(0.001);
    expect(bench.workDown(AMMETER_EDGE)).toBe(true);
    expect(bench.session().parameters.ammeterResolution).toBe(0.01);
    expect(bench.workDown(AMMETER_EDGE)).toBe(true);
    expect(bench.session().parameters.ammeterResolution).toBe(0.1);
    expect(bench.workDown(AMMETER_EDGE)).toBe(true); // round again
    expect(bench.session().parameters.ammeterResolution).toBe(0.001);
    expect(bench.workDown(AMMETER_EDGE)).toBe(true); // 0.01 A
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.runUntilDone();
    const record = bench.session().history.at(-1)!;
    const [reading] = readings(record.definition, record);
    expect(reading).toMatchObject({ result: 'current', resolution: 0.01, text: '1.20' });
    // While it runs the range switch is the run's: nothing on the board but K is worked.
    expect(bench.work(SWITCH_EDGE)).toBe(true); // opened
    expect(bench.work(SWITCH_EDGE)).toBe(true); // closed: a run
    expect(bench.workDown(AMMETER_EDGE)).toBe(false);
    expect(bench.blocked.at(-1)).toBe('The run is in progress.');
  });
});

describe('Electrical power by hand: the run', () => {
  it('closing K is RUN: R1 alone at 12 V takes U²/R1, the record as the desk gave it', async () => {
    const bench = await built({ configuration: 'alone' });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    bench.game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(bench.act('phys-electricity/power-instructions', 'inspect')).toBe(true);
    expect(bench.view().runBlock).toBeNull();
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    expect(bench.session().state).toBe('running');
    expect(bench.session().run!.inputs).toMatchObject({
      voltage: 12,
      configuration: 0,
      resistance1: R1,
      resistance2: R2,
      switchTime: 0.5,
      duration: 3,
    });
    bench.runUntilDone();
    expect(bench.session().state).toBe('completed');
    const results = completed[0]!.results;
    expect(results.current).toBeCloseTo(12 / R1, 12);
    expect(results.power).toBeCloseTo(P(12, R1), 12);
    expect(results.power1).toBeCloseTo(P(12, R1), 12);
    expect(results.power2).toBeCloseTo(0, 12); // R2 is not in the circuit
    expect(results.largerPower).toBe(1); // R1
    expect(results.networkVoltage).toBe(12);
    expect(bench.game.state.progression.completedExperiments).toEqual(['electrical-power']);
    // A reading needs its instrument (Q1): both meters in, every result and the graph.
    const offered = bench.view().offered!;
    expect([...offered.results].sort()).toEqual(
      [
        'current',
        'largerPower',
        'networkVoltage',
        'power',
        'power1',
        'power2',
        'voltageSquared',
      ].sort(),
    );
    expect([...offered.graphs]).toEqual(['power-time']);
    expect(bench.act(bench.boardId, 'view-results')).toBe(true);
    // The voltage step is done though U stayed at 12 V: the run started with it (a valid setting).
    expect(bench.view().checklist.map((s) => s.done)).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
  });

  it('series and parallel: the larger R takes more in series, the smaller in parallel', async () => {
    const series = await built({ configuration: 'series' });
    expect(series.work(SWITCH_EDGE)).toBe(true);
    series.runUntilDone();
    const s = series.session().history.at(-1)!.results!;
    const i = 12 / (R1 + R2);
    expect(s.current).toBeCloseTo(i, 12);
    expect(s.power1).toBeCloseTo(i * i * R1, 12);
    expect(s.power2).toBeCloseTo(i * i * R2, 12);
    expect(s.power).toBeCloseTo(s.power1! + s.power2!, 12);
    expect(s.largerPower).toBe(-1); // R2
    const side = await built({ configuration: 'parallel' });
    expect(side.work(SWITCH_EDGE)).toBe(true);
    side.runUntilDone();
    const p = side.session().history.at(-1)!.results!;
    expect(p.current).toBeCloseTo(12 / parallel(R1, R2), 12);
    expect(p.power1).toBeCloseTo(P(12, R1), 12);
    expect(p.power2).toBeCloseTo(P(12, R2), 12);
    expect(p.largerPower).toBe(1); // R1
  });

  it('fits P against U² over the knob’s voltages for one circuit: the slope is 1/R_eq', async () => {
    const bench = await built({ configuration: 'series' });
    placePlayer(bench.game, bench.stand);
    bench.act(`phys-electricity/${PIECES.supply}`, 'turn-up'); // 12 → 3 V
    for (let k = 0; k < 4; k++) {
      expect(bench.work(SWITCH_EDGE)).toBe(true); // closed: a run
      bench.runUntilDone();
      expect(bench.work(SWITCH_EDGE)).toBe(true); // opened
      placePlayer(bench.game, bench.stand);
      bench.act(`phys-electricity/${PIECES.supply}`, 'turn-up'); // 6, 9, 12 V
    }
    const { definition, history } = bench.session();
    expect(history.map((r) => r.inputs.voltage)).toEqual([3, 6, 9, 12]);
    const analysis = definition.analyses.find((a) => a.id === 'power-voltage')!;
    const fit = fitLine(analysisRows(definition, analysis, history));
    expect(fit.status).toBe('fitted');
    if (fit.status !== 'fitted') return;
    expect(fit.slope).toBeCloseTo(1 / (R1 + R2), 12);
    expect(fit.intercept).toBeCloseTo(0, 9);
  });

  it('a meter not zeroed never stops RUN: a notice, the record and the CSV keep the flag (D5)', async () => {
    const bench = await built({ configuration: 'alone', zeroed: false });
    expect(bench.view().runBlock).toBeNull();
    expect(bench.view().notices).toEqual([
      'The ammeter was not zeroed: its needle started off 0, so every I read on it — and the P worked out from it — carries that offset.',
      'The voltmeter was not zeroed: its needle started off 0, so every U read on it — and the P worked out from it — carries that offset.',
    ]);
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    expect(bench.session().state).toBe('running');
    expect(bench.notices).toHaveLength(2);
    bench.runUntilDone();
    const record = bench.session().history.at(-1)!;
    expect(record.flags).toEqual(['zero-ammeter', 'zero-voltmeter']);
    // Phase N8d: read on meters not zeroed — the ammeter 1.5 divisions (0.1 A each) off, the
    // voltmeter −1 division (0.5 V): R1 alone at 12 V is 1.2 A and 12 V, read 1.35 A and 11.5 V, so
    // P = U·I from the readings is 11.5 × 1.35 = 15.525 W, not 14.4 W; the theory is the circuit's.
    expect(record.results?.current).toBeCloseTo(1.2 + 0.15, 12);
    expect(record.results?.networkVoltage).toBeCloseTo(12 - 0.5, 12);
    expect(record.results?.power).toBeCloseTo(11.5 * 1.35, 12);
    expect(record.theory()?.power).toBeCloseTo(P(12, R1), 12);
    expect(runCsv(record)).toContain('zero-ammeter');
  });

  it('runs without the voltmeter, but U and P are read only with it (Q1)', async () => {
    const bench = await built({ configuration: 'alone', voltmeter: false });
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.runUntilDone();
    const offered = bench.view().offered!;
    expect([...offered.results]).toEqual(['current']);
    expect([...offered.graphs]).toEqual([]);
    expect([...offered.measurements].sort()).toEqual(['current', 'labTime']);
  });

  it('takes Ohm’s law’s ammeter as its own: a part plugged in serves the board’s station', async () => {
    const bench = await circuitBench(POWER_BENCH);
    fitMat(bench);
    bench.plugSupply(PIECES.supply);
    const s = bench.board().spec;
    expect(bench.plug(PIECES.switch, SWITCH_EDGE)).toBe(true);
    // Ohm's law's ammeter, from its shelf OL across the room (Phase N11), zeroed here first: its
    // own station stands at work too, so it carries that station's zero offset until turned.
    bench.zero('ohm-ammeter', putDown(bench, 'ammeter'));
    expect(bench.plug('ohm-ammeter', AMMETER_EDGE)).toBe(true);
    expect(bench.plug(PIECES.r1, R1_EDGE)).toBe(true);
    expect(bench.lead(plusPost(s), 0)).toBe(true);
    expect(bench.lead(3, minusPost(s))).toBe(true);
    expect(bench.done()).toMatchObject({ resistors: true, switch: true, ammeter: true });
    expect(bench.view().assembled).toContain('ammeter');
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.runUntilDone();
    expect(bench.session().history.at(-1)!.results!.current).toBeCloseTo(12 / R1, 12);
    // The part placed for Ohm's law serves the board it is plugged into, its own station at work
    // on its bench across the room.
    expect(bench.game.stations.view('phys-electricity/circuit')).not.toBeNull();
  });

  it('keeps the circuit and its settings through a save; no run starts on load', async () => {
    const storage = new MemorySaveStorage();
    const bench = await built({ configuration: 'parallel' }, storage);
    expect(bench.workDown(AMMETER_EDGE)).toBe(true); // 0.01 A
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.runUntilDone();
    expect(bench.game.save()?.ok).toBe(true);
    await bench.game.scenes.load('physics-lab');
    bench.frames(0.5);
    expect(bench.session().state).not.toBe('running');
    expect(bench.done()).toMatchObject({
      board: true,
      resistors: true,
      switch: true,
      ammeter: true,
    });
    expect(bench.session().parameters).toMatchObject({ configuration: 2, ammeterResolution: 0.01 });
    expect(bench.board().state.volts).toBe(12);
  });

  it('is the active station before its bench', async () => {
    const bench = await circuitBench(POWER_BENCH);
    placePlayer(bench.game, bench.stand);
    expect(bench.game.stations.activeStation()?.id).toBe(bench.station);
    placePlayer(bench.game, bench.wing([7.1, 0, 4.5]));
    expect(bench.game.stations.activeStation()?.id).toBe(bench.station);
  });
});

// Phase N8d: wrong setups run physically wrong — the circuit as built, never relabelled.
describe('Electrical power by hand: wrong setups (Phase N8d)', () => {
  it('the supply’s leads crossed: U and I read negative, P = U·I stays positive', async () => {
    const bench = await built({ configuration: 'series', leads: 'crossed' });
    expect(bench.view().notices).toEqual([
      'Done wrong on the DC power supply: Plug the red lead into the − post.',
      'Done wrong on the DC power supply: Plug the black lead into the + post.',
    ]);
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    expect(bench.session().run?.inputs.plusLead).toBe(-1);
    bench.runUntilDone();
    const record = bench.session().history.at(-1)!;
    // Series at 12 V: I = −12/30 = −0.4 A, U = −12 V; P = (−12)(−0.4) = 4.8 W, as it should be:
    // the meters' signs flip, the power does not.
    expect(record.results?.current).toBeCloseTo(-0.4, 12);
    expect(record.results?.networkVoltage).toBeCloseTo(-12, 12);
    expect(record.results?.power).toBeCloseTo(4.8, 12);
    expect(record.flags).toEqual(['supply:red-lead:wrong', 'supply:black-lead:wrong']);
    expect(runCsv(record)).toContain('supply:red-lead:wrong');
  });

  it('one lead in the wrong post: both in one post, the supply is shorted there, the board unfed', async () => {
    const bench = await built({ configuration: 'alone', leads: 'one-wrong' });
    expect(bench.board().state.volts).toBe(0);
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.runUntilDone();
    const record = bench.session().history.at(-1)!;
    expect(record.results?.current).toBe(0);
    expect(record.results?.networkVoltage).toBe(0);
    expect(record.results?.power).toBe(0);
  });

  it('the supply’s leads left unplugged: nothing is fed, every reading 0, the run goes with its flags', async () => {
    const bench = await built({ configuration: 'alone', leads: 'none' });
    expect(bench.board().state.volts).toBe(0);
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.runUntilDone();
    const record = bench.session().history.at(-1)!;
    expect(record.results?.current).toBe(0);
    expect(record.results?.power).toBe(0);
    // The theory is the circuit as it stands (the model's own: an unfed board takes nothing).
    expect(record.theory()?.power).toBe(0);
    expect(bench.view().notices).toEqual([
      'Still to do on the DC power supply: Plug the red lead into the + post.',
    ]);
  });

  it('the board turned a quarter is refused; the leads and the supply fit either way', async () => {
    const bench = await circuitBench(POWER_BENCH);
    bench.take(PIECES.board);
    aimAtMount(bench.game, bench.station, 'board');
    turnHeldTo(bench.game, bench.station, 1);
    expect(bench.act(bench.station, 'attach')).toBe(false);
    expect(bench.blocked.length).toBeGreaterThan(0);
    turnHeldTo(bench.game, bench.station, 2);
    expect(bench.act(bench.station, 'attach')).toBe(true); // half a turn: the same board
    bench.take(PIECES.supply);
    aimAtMount(bench.game, bench.station, 'supply');
    turnHeldTo(bench.game, bench.station, 1);
    expect(bench.act(bench.station, 'attach')).toBe(true);
    // Turned a quarter, the supply is not fitted wrong (it stands any way): only its leads to plug.
    expect(bench.view().notices).toEqual([
      'Still to do on the DC power supply: Plug the red lead into the + post.',
    ]);
  });
});
