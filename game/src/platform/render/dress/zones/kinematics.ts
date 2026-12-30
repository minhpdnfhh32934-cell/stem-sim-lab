import { G } from '../../ambient/laws';
import type { ZoneColors } from '../../zones';
import { type Pieces, wallBox, type WallFrame } from '../frame';
import { painted } from '../paint';
import { disc, drawnOn, mixed, type Point, ribbon } from './flat';

// Kinematics, drawn (2026-12-25): the throwing lane's distances along the wall beside it, a tick at
// every metre and a long one under each of the signs 5 m, 10 m, 15 m, 20 m. Over them, at the same
// true size, three throws of one speed: 30° and 60° come down at the same place, 45° goes furthest.
// On the floor the lane itself, painted like a running track up to the room's coloured wall.

/** The drawing's place on the room's east wall, from its north end and up from the floor (m). */
export const PLACE = { along: [0, 26], up: 1.2 } as const;
/** The launcher's place at the head of the lane, from the wall's north end, and the lane (m). */
const START = 24.25;
const LANE = 23;
/** A distance's place along the wall, from its north end (m). */
export const mark = (metres: number): number => START - metres;

/** The lane's paint, and the two throws that meet: grey, so that the topic's amber stands on it. */
const GREY = '#747b83';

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
  { line }: ZoneColors,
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
    // The furthest in the topic's colour, the two that meet in grey; all pale, so that the ball
    // really thrown in front of them stands out.
    const ink = mixed(wall, degrees === 45 ? line : GREY);
    const ball = `#${ink(degrees === 45 ? 0.6 : 0.45).getHexString()}`;
    const path = `#${ink(0.3).getHexString()}`;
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
  paintLane(out, frame, line, wall);
}

/** The lane on the floor: its middle off the wall (the tape's line), half its width, its paint (m). */
const MIDDLE = 1.4;
const HALF = 0.6;
const PAINT = 0.002;

/** A grey track with white edges, a tick on both at every metre and a bar across at every five. */
function paintLane(out: Pieces, frame: WallFrame, line: string, white: string): void {
  const [north] = frame.span;
  const flat = (hex: string, m0: number, m1: number, d0: number, d1: number, y: number) => {
    const [a0, a1] = [north + mark(m1), north + mark(m0)];
    out.add('paint', painted(wallBox(frame, a0, a1, 0, y, MIDDLE + d0, MIDDLE + d1), hex));
  };
  const [from, to] = [0.4, START - 0.12];
  flat(GREY, from, to, -HALF, HALF, PAINT / 2);
  for (const side of [-1, 1]) {
    const edge = (inset: number) => side * (HALF - inset);
    const across = (a: number, b: number) => [Math.min(a, b), Math.max(a, b)] as const;
    flat(white, from, to, ...across(edge(0), edge(0.045)), PAINT);
    for (let m = 1; m <= LANE; m++) {
      if (m % 5 === 0)
        flat(line, m - 0.035, m + 0.035, ...across(edge(0.045), side * 0.025), PAINT);
      else flat(white, m - 0.015, m + 0.015, ...across(edge(0.045), edge(0.17)), PAINT);
    }
  }
}
