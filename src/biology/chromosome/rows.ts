/**
 * The two rows of the 2D picture (pure): the poses of the 3D view (`chromosome3d/change.ts`) seen
 * from the front, y down.
 */
import { gone } from '../view3d/primitives/story';
import { newPose, placePiece, planOf, rest, type Pose } from './chromosome3d/change';
import { ROW_AFTER } from './chromosome3d/layout';
import type { Structure } from './model';

/** The lower row's distance under the upper one: a moving piece passes between them. */
export const ROW = 3.2;
/** The picture's lower edge: two pieces pass each other, one of them under the row (tested). */
export const LOWEST = ROW + 3;

export interface Placed {
  x: number;
  y: number;
  /** Degrees, scale and how faded (a lost gene). */
  turn: number;
  scale: number;
  fade: number;
}

/** A pose of the 3D view (y up from its row) in the picture (y down), its row at `y`. */
const flat = (p: Pose, y: number): Placed => ({
  x: p.x,
  y: y - p.y,
  turn: (-180 * p.turn) / Math.PI,
  scale: p.scale,
  fade: p.fade,
});
export const upperRow = (x: number): Placed => {
  const pose = newPose();
  rest(x, 0, pose);
  return flat(pose, 0);
};

/** The gene letters of the lower row where they stand now (tested: the end is the model's result). */
export function lowerRow(structure: Structure, course: number | null) {
  const u = [0, 1, 2, 3].map((i) => gone(course, i));
  const pose = newPose();
  return planOf(structure).pieces.map((p) => {
    placePiece(p, structure, u, pose);
    return { gene: p.gene, role: p.role, at: flat(pose, ROW + ROW_AFTER) };
  });
}
