import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { box, drum, type PropBuilder, sphere } from './parts';
import { alongX, assemble, glyphs, type Pieces } from './pilot';

// Phase N8d, measuring-speed: the photogate rail's own pieces as school lab kit — the electromagnet
// (a red coil on a steel pole, its clip plate behind and its two terminals on top), the 2 cm steel
// ball, and the three wooden angle blocks (the angle engraved on the front face beside a little
// wedge that draws it). Each in its item's box — origin at the box's centre, floor at −h/2 — with
// the face a student reads at +z. The electromagnet's pole faces +x, where its ball mount is (the
// rail's top end is at −x, the ball rolls towards +x); the rig (bench/photogate-rail.ts) draws a
// fitted magnet and block from the same pieces (`railMagnetPieces`, `angleBlockPieces`).

/** The electromagnet at its item's size (a 3 cm cube): the pole face is at +x, the clip plate at −x. */
export function railMagnetPieces([w = 0.03, h = 0.03, d = 0.03]: readonly number[]): Pieces {
  const x1 = w / 2;
  const r = Math.min(h, d) / 2 - 0.0025; // the coil's radius
  const flange = Math.min(h, d) / 2 - 0.001;
  const stud = (z: number) =>
    drum(0.0016, 0.0016, r - 0.0005, h / 2 - 0.0002, 10).translate(-0.002, 0, z);
  return {
    // The coil: red windings along x.
    body: [alongX(r, r, -x1 + 0.0035, x1 - 0.0065, 28)],
    // The coil's two flanges (black fibre) and the dimple at the pole's centre.
    trim: [
      alongX(flange, flange, -x1 + 0.0035, -x1 + 0.0055, 28),
      alongX(flange, flange, x1 - 0.0085, x1 - 0.0065, 28),
      alongX(0.0035, 0.0035, x1 - 0.0004, x1, 12),
    ],
    // The soft-iron pole piece the ball sits on, and the plate that clips on the rail's end.
    steel: [
      alongX(r * 0.82, r * 0.82, x1 - 0.0065, x1, 24),
      box(0.003, h - 0.002, d - 0.002, -x1 + 0.0015, 0, 0),
    ],
    // The two terminals for the supply's leads, on top of the coil.
    brass: [stud(-d * 0.2), stud(d * 0.2)],
  };
}

/** The steel ball: a smooth sphere of the item's diameter (its box). */
export function railBallPieces([d = 0.02]: readonly number[]): Pieces {
  return { body: [sphere(d / 2, 0, 0, 0, 32)] };
}

/** The angle a block of this height under a 1 m rail makes (°), rounded: 0.087 m → 5°. */
export const blockAngle = (height: number) => Math.round((Math.asin(height) * 180) / Math.PI);

/**
 * A wooden angle block of `size` [w, h, d]: a rounded block, on its front (+z) face the angle in
 * raised figures with a ring for the degree sign, and a wedge drawn under them — a base line and a
 * line leaning at that angle — so the block says what it does.
 */
export function angleBlockPieces([w = 0.05, h = 0.1, d = 0.06]: readonly number[]): Pieces {
  const angle = blockAngle(h);
  const t = 0.0006; // how far the engraving stands out of the face
  const front = d / 2 - t;
  const y0 = -h / 2;
  const digits = String(angle);
  const figure = glyphs(digits, 0.018, t).map((g) => g.translate(-0.004, y0 + 0.036, front));
  const ringAt = (digits.length * 0.018 * 0.55 * 1.4) / 2 - 0.0005;
  const ring = new THREE.TorusGeometry(0.0034, t / 2, 6, 14).translate(
    -0.004 + ringAt + 0.0006,
    y0 + 0.036 + 0.0065,
    front + t / 2,
  );
  const base = box(0.032, 0.0016, t, 0, y0 + 0.012, front + t / 2);
  const lean = box(0.032, 0.0016, t)
    .translate(0.016, 0, front + t / 2)
    .rotateZ((angle * Math.PI) / 180)
    .translate(-0.016, y0 + 0.012, 0);
  return {
    body: [slab(w, d - 2 * t, h, 0.002, 0.0015).translate(0, y0, 0)],
    trim: [...figure, ring, base, lean],
  };
}

/** A builder that draws `pieces` at the size it is asked (the box itself, never scaled). */
const exact =
  (build: (size: readonly number[]) => Pieces): PropBuilder =>
  (size) =>
    assemble(build(size));

export const MEASURING_SPEED_PROPS = {
  'rail-magnet': exact(railMagnetPieces),
  'rail-ball': exact(railBallPieces),
  'angle-block': exact(angleBlockPieces),
} satisfies Partial<Record<Prop, PropBuilder>>;
