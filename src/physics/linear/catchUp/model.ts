import { readInside, type Limits } from '@/physics/stages/input';
import { createTrack, maxGap, stateAt, timeAt, type Track } from '@/physics/stages/model';
import type { Params } from '@/physics/types';

export const CATCH_UP_DEFAULTS = { vB: 1, t0: 1, a: 0.5, vmax: 1.5 } as const;

export const CATCH_UP_LIMITS: Limits<keyof typeof CATCH_UP_DEFAULTS> = {
  vB: [0.2, 1.5],
  t0: [0, 3],
  a: [0.2, 1.5],
  vmax: [0.5, 2],
};

/** The lane ends here (m); the pictures always show its end. */
export const LANE_LENGTH = 10;
/** The robots roll out at most this far (m). */
const ROLL_OUT = 11;
/** Length of a speed arrow (m on the picture per m/s). */
export const SPEED_ARROW = 0.5;

/** What both pictures show: one view for every run, unless a front rolls past the end. */
export function catchUpSpan(q: CatchUpModel): { xMin: number; xMax: number } {
  const front = Math.max(stateAt(q.trackA, q.tEnd).x, stateAt(q.trackB, q.tEnd).x);
  return { xMin: -1.1, xMax: Math.max(LANE_LENGTH + 0.4, front + 0.4) };
}

export interface CatchPoint {
  time: number;
  position: number;
  speed: number;
}

export interface CatchUpModel {
  vB: number;
  t0: number;
  a: number;
  vmax: number;
  trackA: Track;
  trackB: Track;
  q: number;
  catchStage: 'accelerating' | 'cruising' | null;
  potentialCatch: CatchPoint | null;
  catchPoint: CatchPoint | null;
  reason: 'caught' | 'tooLate' | 'never';
  tEnd: number;
  maxGap: { t: number; gap: number };
}

/** Builds the two front-edge tracks and classifies a meeting against the lane's finish mark. */
export function catchUpInput(params: Params): CatchUpModel {
  const { vB, t0, a, vmax } = readInside(params, CATCH_UP_DEFAULTS, CATCH_UP_LIMITS);
  const runUp = vmax / a;
  const trackA = createTrack(0, 0, [
    { T: t0, a: 0, v: 0 },
    { T: runUp, a },
    { a: 0, v: vmax },
  ]);
  const trackB = createTrack(0, vB, [{ a: 0, v: vB }]);
  const q = vB + Math.sqrt(vB * vB + 2 * a * vB * t0);
  let potentialCatch: CatchPoint | null = null;
  let catchStage: CatchUpModel['catchStage'] = null;

  if (vmax > vB) {
    let time: number;
    if (q <= vmax) {
      time = t0 + q / a;
      catchStage = 'accelerating';
    } else {
      const runUpDistance = (vmax * vmax) / (2 * a);
      time = (vmax * t0 + runUpDistance) / (vmax - vB);
      catchStage = 'cruising';
    }
    potentialCatch = { time, position: vB * time, speed: catchStage === 'accelerating' ? q : vmax };
  }

  const reason: CatchUpModel['reason'] =
    potentialCatch === null
      ? 'never'
      : potentialCatch.position > LANE_LENGTH + 1e-9
        ? 'tooLate'
        : 'caught';
  const catchPoint = reason === 'caught' ? potentialCatch : null;
  const tEnd = catchPoint
    ? Math.min(catchPoint.time + 1, timeAt(trackA, ROLL_OUT) ?? Infinity, ROLL_OUT / vB)
    : LANE_LENGTH / vB;

  return {
    vB,
    t0,
    a,
    vmax,
    trackA,
    trackB,
    q,
    catchStage,
    potentialCatch,
    catchPoint,
    reason,
    tEnd,
    maxGap: maxGap(trackA, trackB, tEnd),
  };
}
