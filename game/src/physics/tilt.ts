import type { Quat, Vec3 } from '../core/math';
import { rotate } from '../core/math';

/** A part of an item that turns about a hinge line with one of its parameters (a ramp's board). */
export interface Tilting {
  /** The hinge line's point and axis, in the item's frame; the turn is the parameter's degrees. */
  readonly at: Readonly<Vec3>;
  readonly axis: Readonly<Vec3>;
  readonly boxes: readonly {
    readonly center: Readonly<Vec3>;
    readonly size: Readonly<Vec3>;
    readonly piece?: string | undefined;
    readonly slides?:
      readonly { readonly piece: string; readonly axis: Readonly<Vec3> }[] | undefined;
  }[];
}

const DEG = Math.PI / 180;

/**
 * Where a box of `tilting` is in the item's frame when its hinge is turned `degrees`: the box's
 * centre carried round the hinge line into `position`, its turn into `rotation`. Allocation-free.
 */
export function tiltedBox(
  tilting: Tilting,
  box: Tilting['boxes'][number],
  degrees: number,
  position: Vec3,
  rotation: Quat,
): void {
  const half = (degrees * DEG) / 2;
  const s = Math.sin(half);
  const [ax, ay, az] = tilting.axis;
  const length = Math.hypot(ax, ay, az) || 1;
  rotation[0] = (ax / length) * s;
  rotation[1] = (ay / length) * s;
  rotation[2] = (az / length) * s;
  rotation[3] = Math.cos(half);
  position[0] = box.center[0] - tilting.at[0];
  position[1] = box.center[1] - tilting.at[1];
  position[2] = box.center[2] - tilting.at[2];
  rotate(rotation, position, position);
  position[0] += tilting.at[0];
  position[1] += tilting.at[1];
  position[2] += tilting.at[2];
}
