/**
 * The forces on one point, drawn to one scale (#477): every arrow starts on the body the forces act
 * on, each with its name past its tip when it has one.
 */
import type { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { SceneKit, Vec3 } from '@/biology/view3d/kit';
import { addMovingArrow, tagBeyond } from './arrow';

export interface ForceArrow {
  /** Name of the object; its label is `<name>-label`. */
  name: string;
  /** Text at the tip; omitted: no label. */
  label?: string;
  color: string;
  /** The force (N), in the plane of the picture. */
  force: readonly [number, number];
  /** Which side of the tip the text keeps to (default: past the tip, the way the arrow points). */
  side?: 'left' | 'right';
  /** A thinner arrow for one that is only the sum of others. */
  width?: number;
}

/** Adds the arrows from `at`; returns the labels by the name of their arrow. */
export function addForceArrows(
  kit: SceneKit,
  o: {
    at: Vec3;
    /** Metres of arrow per newton, the same for all of them. */
    scale: number;
    radius: number;
    /** Drawn over the picture (`addMovingArrow`). */
    overlay: boolean;
  },
  arrows: readonly ForceArrow[],
): Map<string, CSS2DObject> {
  const labels = new Map<string, CSS2DObject>();
  const [x, y, z] = o.at;
  for (const { name, label, color, force, side, width = 1 } of arrows) {
    const [dx, dy] = [force[0] * o.scale, force[1] * o.scale];
    addMovingArrow(kit, { radius: o.radius, color, name, overlay: o.overlay }).set(
      x,
      y,
      z,
      dx,
      dy,
      0,
      width,
    );
    if (label === undefined) continue;
    const tag = kit.label(label, [0, 0, 0], 'strong');
    tag.name = `${name}-label`;
    tagBeyond(tag, x, y, z, dx, dy);
    if (side) tag.center.x = side === 'left' ? 1.1 : -0.1;
    labels.set(name, tag);
  }
  return labels;
}
