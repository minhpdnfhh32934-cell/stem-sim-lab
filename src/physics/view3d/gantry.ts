/**
 * A steel portal frame with a level beam and hooks that slide along it (#477): what a lamp, a hoist
 * or a pulley hangs from in the workshop. Drawn in metres through the caller's `Parts`.
 */
import type * as THREE from 'three';
import type { Parts } from './props';

/** Height of the beam itself and thickness of the posts (m): an illustration. */
export const GANTRY = { beam: 0.16, post: 0.12 } as const;

export function addGantry(
  parts: Parts,
  o: {
    /** Underside of the beam above the floor and clear width between the posts (m). */
    height: number;
    span: number;
    frame: THREE.Material;
  },
): void {
  const { beam, post } = GANTRY;
  const { height, span, frame } = o;
  const width = span + 2 * post;
  // An I-beam: two flanges and a web.
  for (const y of [0.01, beam - 0.01]) parts.box(frame, [width, 0.02, post], [0, height + y, 0]);
  parts.box(frame, [width, beam - 0.04, 0.02], [0, height + beam / 2, 0]);
  for (const x of [-(span + post) / 2, (span + post) / 2]) {
    parts.box(frame, [post, height, post], [x, height / 2, 0]);
    parts.box(frame, [post, 0.06, 1.2], [x, 0.03, 0]);
  }
}

/**
 * A hook of the beam in the caller's own group, whose origin is on the underside of the beam: moving
 * the group along x slides the hook. It holds its cable at that origin.
 */
export function addGantryHook(parts: Parts, steel: THREE.Material): void {
  // Two cheeks hold the lower flange, a pin between them carries the cable.
  for (const z of [-0.07, 0.07]) parts.box(steel, [0.08, 0.09, 0.012], [0, 0.005, z]);
  parts.rod(steel, 0.012, 0.14, [0, -0.012, 0], [Math.PI / 2, 0, 0]);
}
