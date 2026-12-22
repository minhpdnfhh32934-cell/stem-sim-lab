import type { Vec3 } from '../../core/math';

/**
 * Where an apparatus' rig draws a fitted piece, when it is not where its mount holds it (owner's
 * decision 2026-12-05): the pose is the piece's aim box too, so it is aimed at where it is seen. A
 * bench model's poses, registered by the model's name (`item.bench.model`), as its renderer's rig
 * is (platform/render/bench/registry). Positions in the apparatus' frame (from its box's centre);
 * the piece turned `turnZ` rad about the frame's +z from its own heading.
 */
export interface PiecePose {
  x: number;
  y: number;
  z: number;
  turnZ: number;
}

/** A piece's pose on a bench model from its station's settings, or false where its mount holds it. */
export type BenchPiecePose = (
  piece: string,
  parameter: (id: string) => number | undefined,
  size: Readonly<Vec3>,
  out: PiecePose,
) => boolean;

/**
 * The force board's geometry (Phase N3 rig, `bench/force-board.ts`): a 0.6 m board on a 0.03 m
 * foot, its centre mark 0.021 m in front of the box's centre plane; each spring balance lies along
 * its string from the ring, its hook 0.1 m out, its 0.18 m body beyond (its centre 0.19 m out).
 */
export const FORCE_BOARD = {
  foot: 0.03,
  board: 0.6,
  front: 0.021,
  balanceFrom: 0.1,
  balanceLength: 0.18,
} as const;

/**
 * The directions (rad, from the board's +x towards +y) of the three balances' strings: balance 1
 * along +x, balance 2 at α, balance 3 opposite the resultant of F1 and F2 (as the student turns it
 * until the ring rests on the mark). Written into `out` (no allocation).
 */
export function balanceDirections(
  f1: number,
  f2: number,
  angleDeg: number,
  out: [number, number, number],
): [number, number, number] {
  const a = (angleDeg * Math.PI) / 180;
  out[0] = 0;
  out[1] = a;
  out[2] = Math.atan2(f2 * Math.sin(a), f1 + f2 * Math.cos(a)) + Math.PI;
  return out;
}

const directions: [number, number, number] = [0, 0, 0];
const BALANCES = ['balance-1', 'balance-2', 'balance-3'] as const;

/** A balance of the force board along its string, as the rig draws it. */
const forceBoard: BenchPiecePose = (piece, parameter, size, out) => {
  const i = BALANCES.indexOf(piece as (typeof BALANCES)[number]);
  if (i < 0) return false;
  balanceDirections(
    parameter('force1') ?? 3,
    parameter('force2') ?? 4,
    parameter('angle') ?? 90,
    directions,
  );
  const d = directions[i] ?? 0;
  const reach = FORCE_BOARD.balanceFrom + FORCE_BOARD.balanceLength / 2;
  const centreY = -size[1] / 2 + FORCE_BOARD.foot + FORCE_BOARD.board / 2;
  out.x = reach * Math.cos(d);
  out.y = centreY + reach * Math.sin(d);
  out.z = FORCE_BOARD.front;
  // The balance's own long axis (+y) along its string.
  out.turnZ = d - Math.PI / 2;
  return true;
};

export const BENCH_PIECE_POSES: Readonly<Record<string, BenchPiecePose>> = {
  'force-board': forceBoard,
};
