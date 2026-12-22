import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import { type CircuitBench, circuitBench, EMF_BENCH } from '../../game/circuitBenchTesting';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { analysisRows, fitLine } from '../../simulation/analysis';
import { runCsv } from '../../simulation/csv';
import { readings } from '../../simulation/measurement';
import { CELLS } from '../../simulation/models/cellEmf';

// A cell's EMF and internal resistance by hand (Phase N4): the desk gone; a cell (shelf H2: a new
// one, a used one or two new cells in a holder) plugged into the baseboard is the loop's source —
// the board has no supply — with the switch K, the ammeter, the 10 Ω rheostat (H2) and the
// voltmeter across the cell's terminals; the meters zeroed (D5), their ranges turned on the board;
// R by the rheostat's slider, the cell by the one plugged in; RUN by closing K. The theory is
// written out from U = E − I·r and I = E/(R + r) with the cells' printed E and r (the model's own
// table, `CELLS`, checked equal to the parts' data); the model, inputs and results are unchanged.

const CELL = { new: [1.5, 0.3], used: [1.5, 1.2], pack: [3, 0.6] } as const;
const PIECES = {
  board: 'emf-baseboard',
  leads: 'emf-leads',
  new: 'emf-cell-new',
  used: 'emf-cell-used',
  pack: 'emf-cell-pack',
  rheostat: 'emf-rheostat',
  switch: 'emf-switch',
  ammeter: 'emf-ammeter',
  voltmeter: 'emf-voltmeter',
} as const;
// The cell on 5-6 (+ at 5) led to K on 0-1, the ammeter on 1-2, the rheostat on 2-3, back to 6;
// the voltmeter on 11-12, led across the cell (5-11, 12-6).
const CELL_EDGE = 4; // holes 5-6
const SWITCH_EDGE = 0; // 0-1
const AMMETER_EDGE = 1; // 1-2
const RHEOSTAT_EDGE = 2; // 2-3
const VOLTMETER_EDGE = 9; // 11-12
/** I and U with the switch closed: I = E/(R + r), U = E − I·r. */
const closed = ([e, r]: readonly [number, number], R: number) => {
  const i = e / (R + r);
  return { current: i, voltage: e - i * r };
};
const putDown = (bench: CircuitBench, meter: 'ammeter' | 'voltmeter'): Vec3 =>
  bench.floorBefore(meter === 'ammeter' ? -0.5 : 0.5);

/** The loop built with `cell` (turned round: `flip`); the voltmeter across the cell or not. */
async function built(
  options: {
    cell?: 'new' | 'used' | 'pack';
    flip?: boolean;
    voltmeter?: 'cell' | 'rheostat';
    zeroed?: boolean;
  } = {},
  storage?: MemorySaveStorage,
): Promise<CircuitBench> {
  const bench = await circuitBench(EMF_BENCH, storage);
  expect(bench.fitAt(PIECES.board, 'board'), 'board').toBe(true);
  expect(bench.fitAt(PIECES.leads, 'leads'), 'leads').toBe(true);
  if (options.zeroed !== false) {
    bench.zero(PIECES.ammeter, putDown(bench, 'ammeter'));
    bench.zero(PIECES.voltmeter, putDown(bench, 'voltmeter'));
  }
  expect(bench.plug(PIECES[options.cell ?? 'new'], CELL_EDGE, options.flip)).toBe(true);
  expect(bench.plug(PIECES.switch, SWITCH_EDGE)).toBe(true);
  expect(bench.plug(PIECES.ammeter, AMMETER_EDGE)).toBe(true);
  expect(bench.plug(PIECES.rheostat, RHEOSTAT_EDGE)).toBe(true);
  expect(bench.lead(5, 0)).toBe(true);
  expect(bench.lead(3, 6)).toBe(true);
  expect(bench.plug(PIECES.voltmeter, VOLTMETER_EDGE)).toBe(true);
  expect(bench.lead((options.voltmeter ?? 'cell') === 'cell' ? 5 : 2, 11)).toBe(true);
  expect(bench.lead(12, 6)).toBe(true);
  return bench;
}

/** The rheostat slid by `steps` tenths of its track (down: negative). */
function slide(bench: CircuitBench, steps: number): void {
  for (let i = 0; i < Math.abs(steps); i++) {
    expect(steps > 0 ? bench.work(RHEOSTAT_EDGE) : bench.workDown(RHEOSTAT_EDGE)).toBe(true);
  }
}

describe('A cell’s EMF by hand: assembly', () => {
  it('starts unassembled: no desk, the cells and rheostat on H2, no supply on the board', async () => {
    const bench = await circuitBench(EMF_BENCH);
    const { game } = bench;
    for (const gone of [
      'emf-desk',
      'emf-dial-cell',
      'emf-dial-rheostat',
      'emf-run',
      'emf-monitor',
    ]) {
      expect(game.world.entity(`phys-electricity/${gone}`), gone).toBeUndefined();
    }
    const v = bench.view();
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.runBlock).toBe('First lay the baseboard on the work position.');
    expect(v.session.parameters).toEqual({
      cell: 0,
      rheostat: 4,
      voltmeterResolution: 0.01,
      ammeterResolution: 0.01,
    });
    const shelves: Record<string, string | undefined> = {};
    for (const piece of Object.values(PIECES)) {
      if (piece === PIECES.board) continue;
      shelves[piece] = game.stock.slotOf(`phys-electricity/${piece}`)?.shelf.id;
    }
    expect(shelves).toEqual({
      'emf-leads': 'CE1',
      'emf-cell-new': 'CE3',
      'emf-cell-used': 'CE3',
      'emf-cell-pack': 'CE3',
      'emf-rheostat': 'CE3',
      'emf-switch': 'CE1',
      'emf-ammeter': 'CE1',
      'emf-voltmeter': 'CE1',
    });
    expect(bench.fitAt(PIECES.board, 'board')).toBe(true);
    expect(bench.board().state.volts).toBe(0); // the cell is the source, not the posts
    // The cells' parts are the model's cells: the board's own circuit drives the same E and r.
    const items = ['board-cell-new', 'board-cell-used', 'board-cell-pack-3v'];
    expect(items.map((id) => game.content.items.get(id).circuit)).toMatchObject(
      CELLS.map(([volts, ohms]) => ({ kind: 'cell', volts, ohms })),
    );
    expect([CELL.new, CELL.used, CELL.pack]).toEqual(CELLS);
  });

  it('reads the loop: the cell as the source, the rheostat as R, the voltmeter across the cell', async () => {
    const bench = await built();
    expect(bench.done()).toMatchObject({
      board: true,
      leads: true,
      cell: true,
      rheostat: true,
      switch: true,
      ammeter: true,
      voltmeter: true,
    });
    // Plugged in at its whole track: 10 Ω, a mark.
    expect(bench.session().parameters).toMatchObject({ cell: 0, rheostat: 10 });
    expect(bench.view().runBlock).toBeNull();
    // Slid down a tenth: 9 Ω is no mark, so the load is no setting until it is on one.
    slide(bench, -1);
    expect(bench.done().rheostat).toBe(false);
    expect(bench.view().runBlock).toBe(
      "Wire the rheostat into the cell's loop first, its slider on a mark: 1, 2, 4, 6 or 10 Ω.",
    );
    slide(bench, -3); // 6 Ω
    expect(bench.session().parameters.rheostat).toBe(6);
    slide(bench, -2); // 4 Ω
    expect(bench.session().parameters.rheostat).toBe(4);
    expect(bench.view().runBlock).toBeNull();
    // The meters' range switches set the resolutions (first range 0.001 when plugged in).
    expect(bench.session().parameters).toMatchObject({
      ammeterResolution: 0.001,
      voltmeterResolution: 0.001,
    });
    expect(bench.workDown(VOLTMETER_EDGE)).toBe(true);
    expect(bench.session().parameters.voltmeterResolution).toBe(0.01);
  });

  it('ticks the guide by each wired step (setup.<id> follows the circuit) and a meter zeroed before it is plugged in', async () => {
    const bench = await circuitBench(EMF_BENCH);
    const tick = (id: string) => bench.game.entityStates.get(bench.station, `setup.${id}`);
    expect(bench.fitAt(PIECES.board, 'board')).toBe(true);
    expect(bench.fitAt(PIECES.leads, 'leads')).toBe(true);
    // Zeroed on the bench before it is plugged in (as the guide asks): its step ticks now; the
    // run's flags read it once it is in the circuit.
    bench.zero(PIECES.ammeter, putDown(bench, 'ammeter'));
    expect(tick('zero-ammeter')).toBe(true);
    expect(bench.done()['zero-ammeter']).toBe(false);
    expect(tick('cell')).toBe(false);
    expect(bench.plug(PIECES.new, CELL_EDGE)).toBe(true);
    expect(bench.plug(PIECES.switch, SWITCH_EDGE)).toBe(true);
    expect(bench.plug(PIECES.ammeter, AMMETER_EDGE)).toBe(true);
    expect(bench.plug(PIECES.rheostat, RHEOSTAT_EDGE)).toBe(true);
    expect(tick('cell')).toBe(false); // no loop yet
    expect(bench.lead(5, 0)).toBe(true);
    expect(bench.lead(3, 6)).toBe(true);
    const wired = ['cell', 'rheostat', 'switch', 'ammeter'];
    expect(wired.map(tick)).toEqual([true, true, true, true]);
    expect(wired.map((id) => bench.done()[id])).toEqual([true, true, true, true]);
    expect(bench.done()['zero-ammeter']).toBe(true);
    // The cell taken off again: its step (and the loop's) is to do again.
    expect(bench.takeOff(CELL_EDGE)).toBe(true);
    expect(tick('cell')).toBe(false);
    expect(tick('ammeter')).toBe(false);
  });

  it('chooses the cell by the one plugged in: the used cell, the two new cells', async () => {
    const used = await built({ cell: 'used' });
    expect(used.session().parameters.cell).toBe(1);
    const pack = await built({ cell: 'pack' });
    expect(pack.session().parameters.cell).toBe(2);
    // The new cell in its place: plugged out, the source step undone; in, the new cell again.
    expect(pack.takeOff(CELL_EDGE)).toBe(true);
    expect(pack.done().cell).toBe(false);
    pack.game.interaction.drop();
    pack.frames(0.3);
    expect(pack.plug(PIECES.new, CELL_EDGE)).toBe(true);
    expect(pack.session().parameters.cell).toBe(0);
    expect(pack.done().cell).toBe(true);
  });

  it('refuses a voltmeter across the rheostat and a cell turned round (the meters’ + then −)', async () => {
    const across = await built({ voltmeter: 'rheostat' });
    expect(across.done().voltmeter).toBe(false);
    expect(across.view().runBlock).toBe(
      "Put the voltmeter across the cell's terminals first, its + to the cell's +.",
    );
    const turned = await built({ flip: true });
    expect(turned.done()).toMatchObject({ cell: true, ammeter: false, voltmeter: false });
    expect(turned.view().runBlock).toBe(
      "Put the ammeter in series in the loop first, its + towards the cell's +.",
    );
  });

  it('takes no cell of the circuit corner’s cabinet as its source', async () => {
    const bench = await circuitBench(EMF_BENCH);
    bench.fitAt(PIECES.board, 'board');
    bench.fitAt(PIECES.leads, 'leads');
    expect(bench.plug('stock-d1-part-cell-1v5-1', CELL_EDGE)).toBe(true);
    expect(bench.plug(PIECES.switch, SWITCH_EDGE)).toBe(true);
    expect(bench.lead(5, 0)).toBe(true);
    expect(bench.lead(1, 6)).toBe(true);
    expect(bench.done()).toMatchObject({ cell: false, switch: true });
    expect(bench.view().runBlock).toBe("Plug the cell in as the loop's source first.");
  });
});

describe('A cell’s EMF by hand: the run', () => {
  it('closing K is RUN: U is E with no current, then E − I·r; the record as the desk gave it', async () => {
    const bench = await built();
    slide(bench, -6); // 4 Ω
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    expect(bench.session().state).toBe('running');
    const run = bench.session().run!;
    expect(run.inputs).toMatchObject({ cell: 0, rheostat: 4, switchTime: 0.5, duration: 3 });
    const pose = bench.view().pose;
    let open = 0;
    while (bench.session().state === 'running') {
      bench.game.update(1 / 60);
      if (run.time < 0.5) {
        open++;
        expect(pose.sample.voltage).toBe(1.5); // the voltmeter reads E
      }
    }
    expect(open).toBeGreaterThan(20);
    const expected = closed(CELL.new, 4);
    const results = bench.session().history.at(-1)!.results!;
    expect(results.current).toBeCloseTo(expected.current, 12);
    expect(results.voltage).toBeCloseTo(expected.voltage, 12);
    expect(results.power).toBeCloseTo(expected.voltage * expected.current, 12);
    const offered = bench.view().offered!;
    expect([...offered.results].sort()).toEqual(['current', 'power', 'voltage']);
    expect([...offered.graphs]).toEqual(['readings-time']);
    // The meters read the run at their ranges: 0.001 A and 0.001 V.
    const record = bench.session().history.at(-1)!;
    expect(readings(record.definition, record).map((r) => [r.result, r.resolution])).toEqual([
      ['voltage', 0.001],
      ['current', 0.001],
    ]);
  });

  it('shows the run’s readings on the meters’ faces while it runs and after; the circuit’s own before', async () => {
    const bench = await built();
    slide(bench, -9); // 1 Ω: the circuit's leads, ammeter and switch take some 13 % off its current
    const { game } = bench;
    const parts = bench.board().state.parts;
    const ammeter = parts.findIndex((p) => p.edge === AMMETER_EDGE);
    const voltmeter = parts.findIndex((p) => p.edge === VOLTMETER_EDGE);
    const rheostat = parts.findIndex((p) => p.edge === RHEOSTAT_EDGE);
    const face = { volts: NaN, amps: NaN, watts: NaN };
    // No run: the faces keep the circuit system's own values.
    expect(game.stations.boardMeter(bench.boardId, ammeter, face)).toBe(false);
    expect(game.stations.boardMeter(bench.boardId, voltmeter, face)).toBe(false);
    expect(game.stations.boardMeter(bench.boardId, rheostat, face)).toBe(false); // no meter

    expect(bench.work(SWITCH_EDGE)).toBe(true);
    const run = bench.session().run!;
    let shown = 0;
    while (bench.session().state === 'running') {
      game.update(1 / 60);
      expect(game.stations.boardMeter(bench.boardId, ammeter, face)).toBe(true);
      expect(face.amps).toBe(run.value('current'));
      expect(game.stations.boardMeter(bench.boardId, voltmeter, face)).toBe(true);
      expect(face.volts).toBe(run.value('voltage'));
      shown++;
    }
    expect(shown).toBeGreaterThan(60);
    // Completed and shown: the record's readings, the circuit's solve some 13 % below the current.
    const { results } = bench.session().history.at(-1)!;
    const expected = closed(CELL.new, 1);
    face.amps = face.volts = NaN;
    expect(game.stations.boardMeter(bench.boardId, ammeter, face)).toBe(true);
    expect(game.stations.boardMeter(bench.boardId, voltmeter, face)).toBe(true);
    expect(face.amps).toBe(results!.current);
    expect(face.volts).toBe(results!.voltage);
    expect(face.amps).toBeCloseTo(expected.current, 12);
    const live = game.circuits.reading(bench.board(), ammeter, { volts: 0, amps: 0, watts: 0 });
    expect(live.amps / face.amps).toBeGreaterThan(0.8);
    expect(live.amps / face.amps).toBeLessThan(0.9);

    // Reset: no run, the circuit's live values again.
    expect(game.experiments.reset(bench.station)).toBeNull();
    expect(game.stations.boardMeter(bench.boardId, ammeter, face)).toBe(false);
  });

  it('fits U against I over the rheostat’s marks: the intercept is E, the slope −r', async () => {
    const bench = await built({ cell: 'used' });
    // 10 Ω, then 6, 4, 2 and 1 Ω: slid down between runs, the switch open.
    const marks: [number, number][] = [
      [10, 0],
      [6, -4],
      [4, -2],
      [2, -2],
      [1, -1],
    ];
    for (const [ohms, steps] of marks) {
      slide(bench, steps);
      expect(bench.session().parameters.rheostat).toBe(ohms);
      expect(bench.work(SWITCH_EDGE)).toBe(true); // closed: a run
      bench.runUntilDone();
      expect(bench.work(SWITCH_EDGE)).toBe(true); // opened
    }
    const { definition, history } = bench.session();
    expect(history.map((r) => r.inputs.rheostat)).toEqual([10, 6, 4, 2, 1]);
    const fit = fitLine(analysisRows(definition, definition.analyses[0]!, history));
    expect(fit.status).toBe('fitted');
    if (fit.status !== 'fitted') return;
    expect(fit.slope).toBeCloseTo(-CELL.used[1], 9);
    expect(fit.intercept).toBeCloseTo(CELL.used[0], 9);
  });

  it('a meter not zeroed never stops RUN: notices, and the flags in the record and CSV (D5)', async () => {
    const bench = await built({ zeroed: false });
    expect(bench.view().runBlock).toBeNull();
    expect(bench.view().notices).toEqual([
      'The ammeter was not zeroed: its needle started off 0, so every I read on it carries that offset.',
      'The voltmeter was not zeroed: its needle started off 0, so every U read on it — E included — carries that offset.',
    ]);
    expect(bench.work(SWITCH_EDGE)).toBe(true);
    bench.runUntilDone();
    const record = bench.session().history.at(-1)!;
    expect(record.flags).toEqual(['zero-ammeter', 'zero-voltmeter']);
    // Phase N8d: the ammeter 1.5 divisions (0.1 A each) up, the voltmeter 1 division (0.5 V) down:
    // new cell into 10 Ω: I = 1.5/10.3 = 0.145631 A read 0.295631 A; U = 1.5 − 0.145631 × 0.3 =
    // 1.456311 V read 0.956311 V. The theory is the cell's own.
    const right = closed(CELL.new, 10);
    expect(right.current).toBeCloseTo(0.145631, 6);
    expect(record.results?.current).toBeCloseTo(right.current + 0.15, 12);
    expect(record.results?.voltage).toBeCloseTo(right.voltage - 0.5, 12);
    expect(record.theory()?.current).toBeCloseTo(right.current, 12);
    expect(runCsv(record)).toContain('zero-voltmeter');
  });

  it('read on meters not zeroed, the U–I line keeps its slope −r but cuts the axis at E − 0.5 + r·0.15', async () => {
    const bench = await built({ cell: 'used', zeroed: false });
    const marks: [number, number][] = [
      [10, 0],
      [6, -4],
      [4, -2],
      [2, -2],
      [1, -1],
    ];
    for (const [, steps] of marks) {
      slide(bench, steps);
      expect(bench.work(SWITCH_EDGE)).toBe(true);
      bench.runUntilDone();
      expect(bench.work(SWITCH_EDGE)).toBe(true);
    }
    const { definition, history } = bench.session();
    const fit = fitLine(analysisRows(definition, definition.analyses[0]!, history));
    expect(fit.status).toBe('fitted');
    if (fit.status !== 'fitted') return;
    // Used cell: E = 1.5 V, r = 1.2 Ω; zeroV −0.5 V, zeroA +0.15 A: intercept 1.5 − 0.5 + 1.2 × 0.15
    // = 1.18 V instead of 1.5 V; the slope is still −1.2.
    expect(fit.slope).toBeCloseTo(-CELL.used[1], 9);
    expect(fit.intercept).toBeCloseTo(1.5 - 0.5 + 1.2 * 0.15, 9);
  });

  it('the board turned a quarter is refused; half a turn is the same board; the leads fit any way', async () => {
    const bench = await circuitBench(EMF_BENCH);
    bench.take(PIECES.board);
    aimAtMount(bench.game, bench.station, 'board');
    turnHeldTo(bench.game, bench.station, 1);
    expect(bench.act(bench.station, 'attach')).toBe(false);
    expect(bench.blocked.length).toBeGreaterThan(0);
    turnHeldTo(bench.game, bench.station, 2);
    expect(bench.act(bench.station, 'attach')).toBe(true);
    bench.take(PIECES.leads);
    aimAtMount(bench.game, bench.station, 'leads');
    turnHeldTo(bench.game, bench.station, 1);
    expect(bench.act(bench.station, 'attach')).toBe(true);
    expect(bench.view().notices).toEqual([]);
  });

  it('keeps the loop through a save: the cell, R and the ranges', async () => {
    const storage = new MemorySaveStorage();
    const bench = await built({ cell: 'pack' }, storage);
    slide(bench, -8); // 2 Ω
    expect(bench.workDown(AMMETER_EDGE)).toBe(true); // 0.01 A
    expect(bench.game.save()?.ok).toBe(true);
    await bench.game.scenes.load('physics-lab');
    bench.frames(0.5);
    expect(bench.done()).toMatchObject({ cell: true, rheostat: true, voltmeter: true });
    expect(bench.session().parameters).toMatchObject({
      cell: 2,
      rheostat: 2,
      ammeterResolution: 0.01,
    });
    expect(bench.session().state).not.toBe('running');
  });

  it('is the active station before its bench', async () => {
    const bench = await circuitBench(EMF_BENCH);
    placePlayer(bench.game, bench.stand);
    expect(bench.game.stations.activeStation()?.id).toBe(bench.station);
  });
});
