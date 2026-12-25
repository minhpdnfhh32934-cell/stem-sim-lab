/**
 * What the 3D view of "Tụ điện" draws (pure, no three.js; tested against the model): a circuit
 * board with one column for each capacitor — the component between its two terminals, its voltmeter
 * below, its plates enlarged above — and the wires that join the terminals to the source's two
 * sockets for each way of connecting. Capacitor i holds qᵢ = Cᵢ·Uᵢ(t) with Uᵢ from the engine
 * (`CP.U1…`); its enlarged plates carry round(DOTS_MAX · qᵢ / Q_max) signs each, Q_max being the
 * largest final charge (`parts`), so the signs compare the charges. Sizes are illustration.
 */
import { CP } from './engine';
import { MODE, parts, type Bank } from './model';

/** A point of the board's plane: m to the right of its middle, m above the bench. */
export type P2 = [number, number];

/** Signs on a plate of the capacitor with the largest final charge. */
export const DOTS_MAX = 36;

/** Heights on the board (m): − rail, foot of the meters, components, + rail, plates, top edge. */
export const BOARD = {
  minus: 0.034,
  meter: 0.056,
  part: 0.302,
  plus: 0.36,
  zoom: 0.494,
  top: 0.62,
};
/** From one column to the next, and from a component's middle to its terminals (m). */
export const PITCH = 0.28;
export const TERMINAL = 0.1;
/** From a right terminal to the wire that goes down past the meter, and from C₁ to the input (m). */
const DROP = 0.02;
const INPUT = 0.055;
/**
 * Side of the largest enlarged plate, the gap between two plates (m, illustration) and how far they
 * are turned (rad), so that one sees both, side by side: the gap always stays open to the eye.
 */
export const SIDE = 0.108;
export const GAP = 0.112;
export const TURN = -0.62;
/** Radius of the ring round the enlarged plates (m). */
export const RING = 0.112;

export interface Cap3D {
  C: number;
  /** Middle of its column (m). */
  x: number;
  /** Side of the square plates: grows with √C (a larger plate, a larger C — illustration). */
  side: number;
}

/**
 * √(C / largest C), which the drawn sizes grow with; 0 for a capacitance the lesson refuses (C ≤ 0):
 * the bench is still built, under the refusal.
 */
export const sizeShare = (b: Bank, C: number) => (C > 0 ? Math.sqrt(C / Math.max(...b.caps)) : 0);

export function capLayout(b: Bank): Cap3D[] {
  const n = b.caps.length;
  return b.caps.map((C, i) => ({
    C,
    x: (i - (n - 1) / 2) * PITCH,
    side: (SIDE * (0.7 + 0.6 * sizeShare(b, C))) / 1.3,
  }));
}

/** The two terminals of each component: + on the left, − on the right. */
export const terminals = (b: Bank): [P2, P2][] =>
  capLayout(b).map(({ x }) => [
    [x - TERMINAL, BOARD.part],
    [x + TERMINAL, BOARD.part],
  ]);

export interface Wire {
  /** What it joins: the source's + or − side, or two capacitors in a chain. */
  node: 'plus' | 'minus' | 'link';
  points: P2[];
}

export interface Circuit3D {
  wires: Wire[];
  /** Where the source's + and − leads are plugged in. */
  input: { plus: P2; minus: P2 };
}

/**
 * The closed circuit: in a chain each capacitor's − terminal goes to the next one's +; side by side
 * every + terminal hangs from the + rail and every − terminal goes down to the − rail. Wires that
 * meet share a point of their lists; no wire passes behind a component.
 */
export function circuit3d(b: Bank): Circuit3D {
  const ends = terminals(b);
  const [x0] = ends[0]?.[0] ?? [0, 0];
  const plus: P2 = [x0 - INPUT, BOARD.part];
  const minus: P2 = [x0 - INPUT, BOARD.minus];
  const down = ([x]: P2): P2 => [x + DROP, BOARD.minus];
  const drop = (right: P2): P2[] => [right, [right[0] + DROP, right[1]], down(right)];
  const last = ends.length - 1;
  if (b.mode === MODE.parallel) {
    const rail = ends.map(([left]): P2 => [left[0], BOARD.plus]);
    return {
      input: { plus, minus },
      wires: [
        { node: 'plus', points: [plus, [plus[0], BOARD.plus], ...rail] },
        ...ends.map(([left], i): Wire => ({ node: 'plus', points: [rail[i] ?? left, left] })),
        { node: 'minus', points: [minus, ...ends.map(([, right]) => down(right))] },
        ...ends.map(([, right]): Wire => ({ node: 'minus', points: drop(right) })),
      ],
    };
  }
  return {
    input: { plus, minus },
    wires: ends.flatMap(([left, right], i): Wire[] => {
      const next = ends[i + 1]?.[0];
      return [
        ...(i === 0 ? [{ node: 'plus' as const, points: [plus, left] }] : []),
        i < last && next
          ? { node: 'link', points: [right, next] }
          : { node: 'minus', points: [...drop(right), minus] },
      ];
    }),
  };
}

/** The largest final charge of one capacitor (C): DOTS_MAX signs stand for it. */
export const largestCharge = (b: Bank) => Math.max(...parts(b).map((p) => p.Q));

/** Signs on a plate of a capacitor C at voltage U (V), qMax from `largestCharge`. */
export const dotsFor = (C: number, U: number, qMax: number) =>
  qMax > 0 ? Math.round((DOTS_MAX * C * U) / qMax) : 0;

/** Signs on each capacitor's plates for the engine's state (0 before charging). */
export function dotsOn(b: Bank, state: Float64Array | null): number[] {
  const qMax = largestCharge(b);
  return b.caps.map((C, i) => dotsFor(C, state?.[CP.U1 + i] ?? 0, qMax));
}

/** Signs that one drawn field line stands for: lines grow with the charge like the signs. */
export const DOTS_PER_LINE = 9;
export const LINES_MAX = DOTS_MAX / DOTS_PER_LINE;

/** Height of field line j above the middle of plates of side `side`: the first ones in the middle. */
export const lineHeight = (j: number, side: number) =>
  (j % 2 ? -1 : 1) * (j < 2 ? 0.13 : 0.39) * side;

/** Side of one cell of the 6 × 6 grid the signs of a plate stand on. */
export const cell = (side: number) => (side * 0.88) / 6;

/**
 * Where sign j sits on a plate of side `side` (a 6 × 6 grid filled row by row, in the plate's own
 * y–z plane): the first signs fill the middle rows.
 */
export function dotSpot(j: number, side: number): [number, number] {
  const row = [2, 3, 1, 4, 0, 5][Math.floor(j / 6)] ?? 0;
  const col = j % 6;
  const step = cell(side);
  return [(row - 2.5) * step, (col - 2.5) * step];
}
