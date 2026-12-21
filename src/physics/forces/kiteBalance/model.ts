import type { Params } from '@/physics/types';
import { forceSet, resultantByAngles } from '@/physics/forces/model';
import {
  KITE_BALANCE_DEFAULTS,
  KITE_BALANCE_LENGTH,
  KITE_LENGTH,
  KITE_RUN_LENGTH,
  KITE_STRING_LENGTH,
  KITE_TAIL_LENGTH,
} from './variants';

export interface KiteBalanceInput {
  m: number;
  T: number;
  /** String angle to +x, in radians. */
  theta: number;
  g: number;
}

export interface KiteBalanceResult {
  weight: number;
  lift: number;
  liftExcess: number;
  drag: number;
  airForce: number;
  airAngle: number;
  liftWeightRatio: number;
}

export interface KiteBalanceCheck {
  lift: number;
  liftExcess: number;
  drag: number;
  airForce: number;
  airAngle: number;
  /** Size of the sum of the three forces (N): 0 for a kite at rest. */
  residual: number;
}

export interface KiteLayout {
  stake: [number, number, number];
  balanceEnd: [number, number, number];
  bridle: [number, number, number];
  centre: [number, number, number];
  normal: [number, number, number];
  tangent: [number, number, number];
  airAngle: number;
}

export function kiteBalanceInput(p: Params): KiteBalanceInput {
  return {
    m: p.m ?? KITE_BALANCE_DEFAULTS.m,
    T: p.T ?? KITE_BALANCE_DEFAULTS.T,
    theta: p.theta ?? KITE_BALANCE_DEFAULTS.theta,
    g: p.g ?? 9.81,
  };
}

export function kiteForces(q: KiteBalanceInput): {
  weight: number;
  lift: number;
  liftExcess: number;
  drag: number;
  airForce: number;
  airAngle: number;
} {
  const weight = q.m * q.g;
  const liftExcess = q.T * Math.sin(q.theta);
  const lift = weight + liftExcess;
  const drag = q.T * Math.cos(q.theta);
  return {
    weight,
    lift,
    liftExcess,
    drag,
    airForce: Math.hypot(drag, lift),
    airAngle: Math.atan2(lift, drag),
  };
}

export function kiteForceParams(q: KiteBalanceInput): Params {
  const f = kiteForces(q);
  return {
    m: q.m,
    count: 3,
    F1: f.weight,
    a1: -Math.PI / 2,
    F2: q.T,
    a2: q.theta + Math.PI,
    F3: f.airForce,
    a3: f.airAngle,
    tEnd: KITE_RUN_LENGTH,
  };
}

export function kiteLayout(q: KiteBalanceInput): KiteLayout {
  const { airAngle } = kiteForces(q);
  const ux = Math.cos(q.theta);
  const uy = Math.sin(q.theta);
  const stake: [number, number, number] = [0, 0.75, 0];
  const balanceEnd: [number, number, number] = [
    KITE_BALANCE_LENGTH * ux,
    0.75 + KITE_BALANCE_LENGTH * uy,
    0,
  ];
  const bridle: [number, number, number] = [
    balanceEnd[0] + KITE_STRING_LENGTH * ux,
    balanceEnd[1] + KITE_STRING_LENGTH * uy,
    0,
  ];
  const normal: [number, number, number] = [Math.cos(airAngle), Math.sin(airAngle), 0];
  const tangent: [number, number, number] = [-Math.sin(airAngle), Math.cos(airAngle), 0];
  const centre: [number, number, number] = [
    bridle[0] + 0.2 * normal[0],
    bridle[1] + 0.2 * normal[1],
    0,
  ];
  return { stake, balanceEnd, bridle, centre, normal, tangent, airAngle };
}

/** Where the balance's pointer stands along its tube (m from the hook) for a tension of 1 to 20 N. */
export const kitePointer = (T: number) => 0.08 + (0.19 * (T - 1)) / 19;

/** A point of the tail, t from 0 (the kite's trailing corner) to 1: it streams with the wind and sags. */
export function kiteTail(q: KiteBalanceInput, t: number): [number, number, number] {
  const { centre, tangent } = kiteLayout(q);
  return [
    centre[0] - (KITE_LENGTH / 2) * tangent[0] + 0.95 * KITE_TAIL_LENGTH * t,
    centre[1] - (KITE_LENGTH / 2) * tangent[1] - 0.45 * t * t - 0.04 * Math.sin(3 * Math.PI * t),
    0,
  ];
}

export function solveKiteBalance(q: KiteBalanceInput): KiteBalanceResult {
  const f = kiteForces(q);
  return { ...f, liftWeightRatio: f.lift / f.weight };
}

/**
 * Independent route: along the string D·cosθ + (L − P)·sinθ = T, across it (L − P)·cosθ = D·sinθ.
 * Eliminating D gives L − P; the whole air force comes from the triangle it closes with P and T.
 */
export function checkKiteBalance(q: KiteBalanceInput): KiteBalanceCheck {
  const { weight } = kiteForces(q);
  const slope = Math.tan(q.theta);
  const liftExcess = q.T / (Math.cos(q.theta) / slope + Math.sin(q.theta));
  const drag = liftExcess / slope;
  const lift = weight + liftExcess;
  const airForce = Math.sqrt(
    weight ** 2 + q.T ** 2 - 2 * weight * q.T * Math.cos(Math.PI / 2 + q.theta),
  );
  return {
    lift,
    liftExcess,
    drag,
    airForce,
    airAngle: Math.acos(drag / airForce),
    residual: resultantByAngles(forceSet(kiteForceParams(q))),
  };
}
