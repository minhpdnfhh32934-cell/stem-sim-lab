import { createTrack, stateAt, type Track } from '@/physics/stages/model';
import type { Params } from '@/physics/types';

export const GO_AND_RETURN_DEFAULTS = {
  L1: 6,
  v1: 1,
  t2: 2,
  L2: 4,
  v2: 0.5,
} as const;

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
  const L1 = params.L1 ?? GO_AND_RETURN_DEFAULTS.L1;
  const v1 = params.v1 ?? GO_AND_RETURN_DEFAULTS.v1;
  const t2 = params.t2 ?? GO_AND_RETURN_DEFAULTS.t2;
  const L2 = params.L2 ?? GO_AND_RETURN_DEFAULTS.L2;
  const v2 = params.v2 ?? GO_AND_RETURN_DEFAULTS.v2;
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
