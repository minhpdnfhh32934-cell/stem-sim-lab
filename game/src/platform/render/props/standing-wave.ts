import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { box, type PropBuilder } from './parts';
import { alongX, alongZ, assemble, glyphs, type Pieces, tube } from './pilot';

// Phase N8d (batch standing-wave): the string bench's pieces as school lab kit, each in its item's
// box — origin at the box's centre, floor at −h/2 — with the face a student reads or works at +z:
// the vibration generator's clamp screw and label (its spindle out of its +x end, where the string
// goes, its lead out of the −x end). The signal generator, the 100 g hanger, the slotted mass and
// the rule are shared kit, drawn by resonance's signal-generator, circular-motion's whirl-hanger and
// mech-a's slotted-mass and metre-rule.
// The string bench's rig draws a fitted vibration generator from the same pieces
// (`vibratorPieces`). The bench pulley and the string are the pilots' (props/pilot.ts).

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A model designed at its item's `nominal` size, scaled uniformly to the size asked. */
function sized(
  nominal: readonly number[],
  build: (size: readonly number[]) => Pieces,
): PropBuilder {
  return (size) => {
    const k = Math.min(...nominal.map((n, i) => (size[i] ?? n) / n));
    const parts = assemble(build(nominal));
    if (Math.abs(k - 1) > 1e-9) for (const { geometry } of parts) geometry.scale(k, k, k);
    return parts;
  };
}

// ---- vibration generator [0.1, 0.07, 0.08] --------------------------------------------------

/** Where the spindle's tip is (x) and its height (y) in the vibration generator's frame. */
export const VIBRATOR = { tip: 0.05, spindleY: 0.0 } as const;

/**
 * The vibration generator: a steel clamp plate on the floor with a knurled screw at its front
 * (+z), the black case on it (a vented top, a label plate on the front), the spindle out of its +x
 * end through a brass bearing collar to a flange, and the lead out of a strain relief at −x,
 * dropping to a banana plug.
 */
export function vibratorPieces(): Pieces {
  const floor = -0.035;
  const caseTop = 0.011;
  return {
    body: [
      slab(0.06, 0.06, caseTop - (floor + 0.006), 0.006, 0.002).translate(0, floor + 0.006, 0),
    ],
    steel: [
      box(0.09, 0.006, 0.07, -0.005, floor + 0.003, 0),
      alongX(0.003, 0.003, 0.028, VIBRATOR.tip - 0.002, 12).translate(0, VIBRATOR.spindleY, 0),
      alongX(0.0075, 0.0075, VIBRATOR.tip - 0.002, VIBRATOR.tip, 16).translate(
        0,
        VIBRATOR.spindleY,
        0,
      ),
      // The clamp screw's shank through the plate's front lip.
      alongZ(0.002, 0.002, 0.03, 0.04, 8).translate(0.02, floor + 0.009, 0),
    ],
    brass: [alongX(0.006, 0.006, 0.028, 0.036, 16).translate(0, VIBRATOR.spindleY, 0)],
    trim: [
      // The knurled thumbscrew head of the clamp.
      alongZ(0.008, 0.008, 0.036, 0.04, 14).translate(0.02, floor + 0.009, 0),
      // Vent slots across the top.
      ...Array.from({ length: 5 }, (_, i) =>
        box(0.04, 0.0006, 0.0025, 0, caseTop + 0.0003, -0.02 + i * 0.008),
      ),
    ],
    aluminium: [box(0.034, 0.012, 0.001, -0.004, -0.012, 0.0305)],
    'seat-white': [...glyphs('50', 0.006, 0.0004).map((g) => g.translate(-0.004, -0.012, 0.0315))],
    rubber: [alongX(0.0042, 0.0035, -0.036, -0.03, 10).translate(0, -0.012, 0)],
    'alarm-red': [
      // The lead: out of the strain relief, looping to the floor at the front-left, plug on its end.
      tube(
        [
          v(-0.036, -0.012, 0),
          v(-0.042, -0.012, 0.004),
          v(-0.046, -0.016, 0.014),
          v(-0.046, -0.024, 0.025),
          v(-0.045, -0.028, 0.03),
        ],
        0.0017,
      ),
    ],
  };
}

export const STANDING_WAVE_PROPS = {
  'vibration-generator': sized([0.1, 0.07, 0.08], vibratorPieces),
} satisfies Partial<Record<Prop, PropBuilder>>;
