import type { ZoneColors } from '../../zones';
import type { Pieces, WallFrame } from '../frame';
import { drawnOn, type Point, ribbon } from './flat';

// Kinematics, drawn (2026-12-25): the throwing lane's distances along the wall beside it, a tick at
// every metre and a long one under each of the signs 5 m, 10 m, 15 m, 20 m.

/** The launcher's place at the head of the lane, from the wall's north end, and the lane (m). */
const START = 24.25;
const LANE = 23;
/** A distance's place along the wall, from its north end (m). */
export const mark = (metres: number): number => START - metres;

export function distanceScale(
  out: Pieces,
  frame: WallFrame,
  along: readonly [number, number],
  up: number,
  d: number,
  { line }: ZoneColors,
): void {
  const place = drawnOn(frame, along, up, d);
  const stroke = (a: Point, b: Point, width: number) =>
    out.add('paint', place(ribbon([a, b], width, line)));
  stroke([mark(LANE), 0], [mark(0), 0], 0.03);
  for (let m = 0; m <= LANE; m++) {
    stroke([mark(m), 0], [mark(m), m % 5 === 0 ? 0.17 : 0.07], m % 5 === 0 ? 0.03 : 0.018);
  }
}
