import { readInside, type Limits } from '@/physics/stages/input';
import { createTrack, stateAt, type Track } from '@/physics/stages/model';
import type { Params } from '@/physics/types';

export const GO_AND_RETURN_DEFAULTS = {
  L1: 6,
  v1: 1,
  t2: 2,
  L2: 4,
  v2: 0.5,
} as const;

export const GO_AND_RETURN_LIMITS: Limits<keyof typeof GO_AND_RETURN_DEFAULTS> = {
  L1: [1, 6],
  v1: [0.2, 2],
  t2: [0, 5],
  L2: [0, 6],
  v2: [0.2, 2],
};

export interface GoAndReturnModel {
  L1: number;
  v1: number;
  t2: number;
  L2: number;
  v2: number;
  T1: number;
  T2: number;
  tEnd: number;
  track: Track;
  distance: number;
  displacement: number;
  averageSpeed: number;
  averageVelocity: number;
}

/** Reads scene values and builds the four-stage, signed-motion model. */
export function goAndReturnInput(params: Params): GoAndReturnModel {
  const { L1, v1, t2, L2, v2 } = readInside(params, GO_AND_RETURN_DEFAULTS, GO_AND_RETURN_LIMITS);
  const T1 = L1 / v1;
  const T2 = L2 / v2;
  const tEnd = T1 + t2 + T2;
  const track = createTrack(0, v1, [
    { T: T1, a: 0, v: v1 },
    { T: t2, a: 0, v: 0 },
    { T: T2, a: 0, v: -v2 },
    { a: 0, v: 0 },
  ]);
  const final = stateAt(track, tEnd);
  return {
    L1,
    v1,
    t2,
    L2,
    v2,
    T1,
    T2,
    tEnd,
    track,
    distance: final.s,
    displacement: final.x,
    averageSpeed: final.s / tEnd,
    averageVelocity: final.x / tEnd,
  };
}

export function goAndReturnState(params: Params, time: number) {
  return stateAt(goAndReturnInput(params).track, time);
}
