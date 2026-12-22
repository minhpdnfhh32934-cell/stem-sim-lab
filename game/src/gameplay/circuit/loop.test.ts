import { describe, expect, it } from 'vitest';
import type { BoardSpec, BoardState, MountedPart, PartSpec } from './board';
import { supplyLoop } from './loop';

// The supply's loop read from a board's parts and leads (ohms-law by hand): a 5 × 3 board, holes
// numbered row by row (0–14), the supply's + post 15 and − post 16; edges: row 0's are 0–3 (holes
// 0-1 … 3-4), row 1's 4–7 (5-6 … 8-9), row 2's 8–11, then the vertical ones.

const SPEC: BoardSpec = {
  cols: 5,
  rows: 3,
  pitch: 0.1,
  gridAt: [0, 0],
  posts: [
    [-0.25, -0.15],
    [-0.15, -0.15],
  ],
  panel: [0.27, -0.2, 0.29, -0.18],
  maxVolts: 12,
  step: 0.5,
  limit: 3,
  externalSupply: true,
};
const PLUS = 15;
const MINUS = 16;
const SPECS: Record<string, PartSpec> = {
  r100: { kind: 'resistor', ohms: 100 },
  r220: { kind: 'resistor', ohms: 220 },
  sw: { kind: 'switch' },
  am: { kind: 'ammeter', ohms: 0.1 },
  vm: { kind: 'voltmeter' },
  lamp: { kind: 'lamp', volts: 6, watts: 3 },
  rh: { kind: 'rheostat', ohms: 10 },
  cell: { kind: 'cell', volts: 1.5, ohms: 0.3 },
  cap: { kind: 'capacitor' },
};
const specOf = (id: string) => SPECS[id];
const part = (item: string, edge: number, flip = false, setting = 0): MountedPart => ({
  id: `p-${item}-${edge}`,
  item,
  edge,
  flip,
  setting,
  broken: false,
  ruptured: false,
});
const board = (parts: MountedPart[], wires: [number, number][]): BoardState => ({
  parts,
  wires,
  volts: 6,
  burnt: false,
});

/** + → switch (0-1) → ammeter (1-2) → R1 (2-3) → R2 (3-4) → −, the voltmeter (5-6) across 2…4. */
const series = (over: Partial<Record<'am' | 'vm', MountedPart>> = {}) =>
  board(
    [
      part('sw', 0),
      over.am ?? part('am', 1),
      part('r100', 2),
      part('r220', 3),
      over.vm ?? part('vm', 4),
    ],
    [
      [PLUS, 0],
      [4, MINUS],
      [2, 5],
      [6, 4],
    ],
  );

describe('the supply loop of a board', () => {
  it('reads R1 and R2 in series, the switch and the ammeter in the loop, the voltmeter across', () => {
    const loop = supplyLoop(SPEC, series(), specOf);
    expect(loop?.load).toEqual({ kind: 'series', resistors: [2, 3] });
    expect([...(loop?.series ?? [])]).toEqual([
      [0, true],
      [1, true],
    ]);
    expect([...(loop?.across ?? [])]).toEqual([[4, true]]);
  });

  it('tells a meter turned round (its + towards the supply’s −)', () => {
    const loop = supplyLoop(
      SPEC,
      series({ am: part('am', 1, true), vm: part('vm', 4, true) }),
      specOf,
    );
    expect(loop?.series.get(1)).toBe(false);
    expect(loop?.across.get(4)).toBe(false);
  });

  it('reads one resistor alone and two in parallel', () => {
    const single = board(
      [part('sw', 0), part('am', 1), part('r100', 2)],
      [
        [PLUS, 0],
        [3, MINUS],
      ],
    );
    expect(supplyLoop(SPEC, single, specOf)?.load).toEqual({ kind: 'single', resistors: [2] });
    // R1 on 2-3, R2 on 7-8 led to the same two holes: side by side.
    const parallel = board(
      [part('sw', 0), part('am', 1), part('r100', 2), part('r220', 6), part('vm', 8)],
      [
        [PLUS, 0],
        [3, MINUS],
        [2, 7],
        [8, 3],
        [10, 2],
        [11, 3],
      ],
    );
    const loop = supplyLoop(SPEC, parallel, specOf);
    expect(loop?.load).toEqual({ kind: 'parallel', resistors: [2, 3] });
    expect(loop?.across.get(4)).toBe(true);
  });

  it('keeps an open switch in the loop: closing it is what the circuit does', () => {
    const open = supplyLoop(SPEC, series(), specOf);
    const closed = series();
    closed.parts[0] = part('sw', 0, false, 1);
    expect(supplyLoop(SPEC, closed, specOf)).toEqual(open);
  });

  it('puts no voltmeter across the load when it is across one resistor only', () => {
    const state = series();
    state.wires[3] = [6, 3]; // across R1 alone
    const loop = supplyLoop(SPEC, state, specOf);
    expect(loop?.load?.kind).toBe('series');
    expect(loop?.across.size).toBe(0);
  });

  it('makes no loop of a circuit that is not one', () => {
    const cases: [string, BoardState][] = [];
    const hanging = series();
    hanging.parts.push(part('r100', 9)); // a resistor plugged, led to nothing
    hanging.wires.push([4, 10]);
    cases.push(['a resistor hanging off the path', hanging]);
    const shorted = series();
    shorted.wires.push([2, 3]); // a lead across R1
    cases.push(['a part shorted by a lead', shorted]);
    const ammeterAcross = series({ am: part('am', 9) });
    ammeterAcross.wires.push([1, 2], [11, 2], [12, 3]); // the ammeter beside R1
    cases.push(['an ammeter across a resistor', ammeterAcross]);
    const broken = series();
    broken.parts[2] = { ...part('r100', 2), broken: true };
    cases.push(['a broken resistor (it carries nothing)', broken]);
    const posts = series();
    posts.wires.push([PLUS, MINUS]);
    cases.push(['the supply’s posts joined', posts]);
    const lamp = series();
    lamp.parts.push(part('lamp', 9));
    cases.push(['a part of another kind', lamp]);
    const voltmeterInSeries = series({ am: part('vm', 1) });
    cases.push(['a voltmeter in the loop', voltmeterInSeries]);
    cases.push(['nothing led to the posts', board([part('r100', 2)], [])]);
    for (const [why, state] of cases) expect(supplyLoop(SPEC, state, specOf), why).toBeNull();
  });
});

// Phase N4: a rheostat as the load, a cell as the source (cell-emf), a capacitor in series.
describe('the loop of a board with a cell, a rheostat or a capacitor (Phase N4)', () => {
  /** Cell (5-6, + at 5) → K (0-1) → ammeter (1-2) → rheostat (2-3) → back to 6; V across 5…6. */
  const cellLoop = (cell = part('cell', 4)) =>
    board(
      [cell, part('sw', 0), part('am', 1), part('rh', 2), part('vm', 9)],
      [
        [5, 0],
        [3, 6],
        [5, 11],
        [12, 6],
      ],
    );

  it('reads a cell as the source, a rheostat as the load, a voltmeter across the cell', () => {
    const loop = supplyLoop(SPEC, cellLoop(), specOf);
    expect(loop?.source).toBe(0);
    expect(loop?.load).toEqual({ kind: 'single', resistors: [3] });
    expect([...(loop?.series ?? [])]).toEqual([
      [1, true],
      [2, true],
    ]);
    // Across the cell's terminals (the switch and the ammeter between them and the rheostat).
    expect([...(loop?.acrossSource ?? [])]).toEqual([[4, true]]);
    expect(loop?.across.size).toBe(0);
  });

  it('measures the polarity of the loop from the cell’s +, turned round or not', () => {
    const loop = supplyLoop(SPEC, cellLoop(part('cell', 4, true)), specOf);
    // The cell turned round: its + at 6, so the loop runs the other way round.
    expect(loop?.series.get(1)).toBe(false);
    expect(loop?.series.get(2)).toBe(false);
    expect(loop?.acrossSource.get(4)).toBe(false);
  });

  it('reads the posts as the source otherwise, a capacitor in series with its polarity', () => {
    // + → K (0-1) → R (1-2) → C (2-3) → −; the capacitor's + at 2 (towards the supply's +).
    const rc = (flip: boolean) =>
      board(
        [part('sw', 0), part('r100', 1), part('cap', 2, flip)],
        [
          [PLUS, 0],
          [3, MINUS],
        ],
      );
    const loop = supplyLoop(SPEC, rc(false), specOf);
    expect(loop?.source).toBeNull();
    expect(loop?.load).toEqual({ kind: 'single', resistors: [1] });
    expect(loop?.series.get(2)).toBe(true);
    expect(supplyLoop(SPEC, rc(true), specOf)?.series.get(2)).toBe(false);
  });

  it('makes no loop of two cells, or of a cell led to the supply’s posts', () => {
    const two = cellLoop();
    two.parts.push(part('cell', 8));
    expect(supplyLoop(SPEC, two, specOf)).toBeNull();
    const posts = cellLoop();
    posts.wires.push([PLUS, 0]);
    expect(supplyLoop(SPEC, posts, specOf)).toBeNull();
  });
});
