import type { ZoneColors } from '../../zones';
import type { Pieces, WallFrame } from '../frame';
import { disc, drawnOn, mixed, type Point, ribbon } from './flat';

// Kinematics, drawn (2026-12-25): the throwing lane's distances along the wall beside it, a tick at
// every metre and a long one under each of the signs 5 m, 10 m, 15 m, 20 m. Over them, at the same
// true size, three throws of one speed: 30° and 60° come down at the same place, 45° goes furthest.

/** The drawing's place on the room's east wall, from its north end and up from the floor (m). */
export const PLACE = { along: [0, 26], up: 1.2 } as const;
/** The launcher's place at the head of the lane, from the wall's north end, and the lane (m). */
const START = 24.25;
const LANE = 23;
/** A distance's place along the wall, from its north end (m). */
export const mark = (metres: number): number => START - metres;

const G = 9.81;
/** The furthest throw (m): the speed of all three is √(g · FURTHEST). */
export const FURTHEST = 11;
const SPEED = Math.sqrt(G * FURTHEST);
/** An image of the ball every so often (s), and the balls' radius (m). */
export const EVERY = 0.1;
const BALL_R = 0.06;
export const ANGLES = [30, 60, 45] as const;

/** Where a ball thrown at `degrees` is after `t` s: how far, how high (m). */
export function flight(degrees: number, t: number): Point {
  const a = (degrees * Math.PI) / 180;
  return [SPEED * Math.cos(a) * t, SPEED * Math.sin(a) * t - (G * t * t) / 2];
}
/** When it is down again (s). */
export const landing = (degrees: number): number =>
  (2 * SPEED * Math.sin((degrees * Math.PI) / 180)) / G;

export function kinematicsDrawing(
  out: Pieces,
  frame: WallFrame,
  along: readonly [number, number],
  up: number,
  d: number,
  { line, field }: ZoneColors,
  wall: string,
): void {
  const place = drawnOn(frame, along, up, d);
  const stroke = (a: Point, b: Point, width: number) =>
    out.add('paint', place(ribbon([a, b], width, line)));
  stroke([mark(LANE), 0], [mark(0), 0], 0.03);
  for (let m = 0; m <= LANE; m++) {
    stroke([mark(m), 0], [mark(m), m % 5 === 0 ? 0.17 : 0.07], m % 5 === 0 ? 0.03 : 0.018);
  }
  const over = drawnOn(frame, along, up, d + 0.0012);
  for (const degrees of ANGLES) {
    // The furthest in the topic's colour, the two that meet in a quiet slate.
    const best = degrees === 45;
    const ball = best ? line : `#${mixed(wall, field)(0.55).getHexString()}`;
    const path = `#${mixed(wall, ball)(0.6).getHexString()}`;
    const end = landing(degrees);
    const at = (t: number): Point => {
      const [x, y] = flight(degrees, t);
      return [mark(x), y];
    };
    out.add(
      'paint',
      place(
        ribbon(
          Array.from({ length: 65 }, (_, i) => at((end * i) / 64)),
          0.016,
          path,
        ),
      ),
    );
    for (let t = EVERY; t < end - EVERY / 3; t += EVERY) {
      out.add('paint', over(disc(...at(t), BALL_R, ball, 10)));
    }
  }
}
