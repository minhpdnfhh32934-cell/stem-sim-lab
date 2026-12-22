import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { box, drum, type PropBuilder, type PropPart } from './parts';
import { alongZ, assemble, glyphs, type Pieces } from './pilot';

// Phase N8d (batch moment-of-force): the lever balance's pieces as school lab kit — the wooden
// lever bar with its numbered holes and threaded end, the brass balancing nut and the 50 g hanger —
// each in its item's box (origin at the box's centre, floor at −h/2) with the
// face a student reads at +z. The bench rig (render/bench/lever-balance.ts) draws a fitted piece
// from the same pieces, so the world's and the rig's views agree; `leverFramePieces` is the post's
// details (pivot hardware, the pointer's scale) the rig's frame adds to its base and post. The 50 g
// slotted masses are shared kit, drawn by mech-a's slotted-mass (`slottedMassPieces`, at `MASS_SIZE`).

type G = THREE.BufferGeometry;

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/** The items' boxes (items.json): the models are drawn at them. */
export const BAR_SIZE = [0.62, 0.025, 0.012] as const;
export const NUT_SIZE = [0.022, 0.016, 0.022] as const;
export const HANGER_SIZE = [0.044, 0.07, 0.044] as const;
export const MASS_SIZE = [0.05, 0.008, 0.05] as const;

/**
 * The hanger's model: its hook's top (y above its centre, where the hook rides in the bar's hole),
 * and where the slotted masses stack on its flange — the first one's centre and each next one's
 * step above it (m).
 */
export const HANGER_LAYOUT = { hookTop: 0.0346, firstMass: -0.0282, massStep: 0.0076 } as const;
/** The nut's thread: 2 mm of travel per turn (the experiment's `shifts`, in its doc). */
export const NUT_PITCH = 0.002;

/** The pieces' hole pitch along the bar (m): one every 5 cm, numbered in cm. */
const HOLE = 0.05;

/**
 * A model designed at its item's `nominal` size, scaled uniformly to the size asked (so it stays in
 * any box: by the smallest ratio).
 */
function sized(nominal: readonly number[], build: () => Pieces): PropBuilder {
  return (size): readonly PropPart[] => {
    const k = Math.min(...nominal.map((n, i) => (size[i] ?? n) / n));
    const parts = assemble(build());
    if (Math.abs(k - 1) > 1e-9) for (const { geometry } of parts) geometry.scale(k, k, k);
    return parts;
  };
}

// ---- the lever bar --------------------------------------------------------------------------

/**
 * The bar: a wooden bar, a hole every 5 cm (13: ±30 cm) with the distances in cm engraved above
 * them on its front (10, 20, 30; a tick at the 5s), a red line at the middle one with its steel
 * bush, and the steel thread of the right end, ringed, where the balancing nut screws on.
 */
export function leverBarPieces(): Pieces {
  const [length, h, d] = BAR_SIZE;
  const face = d / 2;
  const holes: G[] = [];
  const marks: G[] = [];
  for (let k = -6; k <= 6; k++) {
    const x = k * HOLE;
    if (k === 0) continue; // the middle hole: the bush below
    if (k < 6) {
      holes.push(
        alongZ(0.003, 0.003, face - 0.0004, face, 8).translate(x, 0, 0),
        alongZ(0.003, 0.003, -face, -face + 0.0004, 8).translate(x, 0, 0),
      );
    }
    if (k % 2 === 0 && k > -7 && k < 6) {
      marks.push(
        ...glyphs(String(Math.abs(k) * 5), 0.006, 0.0004).map((g) =>
          g.translate(x, 0.0085, face - 0.0004),
        ),
      );
    } else if (k !== 6) {
      marks.push(box(0.0008, 0.005, 0.0004, x, 0.0085, face - 0.0002));
    }
  }
  const rings = Array.from({ length: 8 }, (_, i) => box(0.0016, h, d, 0.2765 + i * 0.0045));
  return {
    body: [box(length, h - 0.0004, d - 0.0004)],
    steel: [
      ...rings,
      alongZ(0.0075, 0.0075, face - 0.0006, face - 0.0002, 20),
      alongZ(0.0075, 0.0075, -face + 0.0002, -face + 0.0006, 20),
    ],
    trim: [
      ...holes,
      ...marks,
      alongZ(0.0035, 0.0035, face - 0.0005, face, 14),
      alongZ(0.0035, 0.0035, -face, -face + 0.0005, 14),
    ],
    'alarm-red': [box(0.0012, 0.009, 0.0004, 0, 0.008, face - 0.0002)],
  };
}

// ---- the balancing nut ----------------------------------------------------------------------

/**
 * The nut: a brass hex nut (its axis up), its two bearing faces ringed round the threaded bore,
 * the bore dark. Built on the y axis; the rig lays it along the bar's end.
 */
export function leverNutPieces(): Pieces {
  const half = NUT_SIZE[1] / 2;
  const ring = (y: number, up: boolean) =>
    new THREE.RingGeometry(0.004, 0.0098, 24)
      .rotateX(up ? -Math.PI / 2 : Math.PI / 2)
      .translate(0, y, 0);
  return {
    body: [drum(0.0108, 0.0108, -half + 0.00015, half - 0.00015, 6)],
    brass: [ring(half, true), ring(-half, false)],
    'display-dark': [
      new THREE.CircleGeometry(0.004, 16).rotateX(-Math.PI / 2).translate(0, half - 0.0001, 0),
      new THREE.CircleGeometry(0.004, 16).rotateX(Math.PI / 2).translate(0, -half + 0.0001, 0),
    ],
  };
}

// ---- the hanger and its slotted masses ------------------------------------------------------

/**
 * The 50 g hanger: a round flange at the foot (engraved 50) carrying the slotted masses on its
 * stem, a collar under the steel hook; the hook is an open ring in the y–z plane, so it goes
 * through a hole of the bar from its front.
 */
export function leverHangerPieces(): Pieces {
  const hook = new THREE.TorusGeometry(0.0065, 0.0016, 6, 20, TAU - 1)
    .rotateZ(Math.PI / 2 + 0.5)
    .rotateY(Math.PI / 2)
    .translate(0, HANGER_LAYOUT.hookTop - 0.0065 - 0.0016, 0);
  return {
    body: [
      drum(0.021, 0.021, -0.035, -0.032, 28),
      drum(0.0028, 0.0028, -0.032, 0.02, 10),
      drum(0.0045, 0.0045, 0.0175, 0.0205, 12),
    ],
    steel: [hook],
    trim: glyphs('50', 0.005, 0.0004).map((g) =>
      g.rotateX(-Math.PI / 2).translate(0, -0.032, 0.0145),
    ),
  };
}

// ---- the pivot post's details ---------------------------------------------------------------

/**
 * What the bench frame adds to its post (render/bench/lever-balance.ts), at the frame's own
 * coordinates relative to the top of its base: the pivot rod's shoulder and slotted cap, the
 * bearing plate on the post, four screws holding the base down, and the pointer's scale — a tick
 * every 2° from −10° to +10° (red at 0, longer at ±10° and 0) with 10 and 5 engraved below it.
 */
export function leverFramePieces(pivotY: number, width: number, depth: number): Pieces {
  const scaleZ = -0.0139;
  const radius = 0.115;
  const ticks: G[] = [];
  const zero: G[] = [];
  for (let a = -10; a <= 10; a += 2) {
    const long = a % 10 === 0;
    const tick = box(0.0007, long ? 0.012 : 0.007, 0.0006)
      .rotateZ(a * DEG)
      .translate(
        Math.sin(a * DEG) * (radius + (long ? 0 : 0.0025)),
        pivotY - Math.cos(a * DEG) * (radius + (long ? 0 : 0.0025)),
        scaleZ,
      );
    (a === 0 ? zero : ticks).push(tick);
  }
  const labels = [-10, -5, 0, 5, 10].flatMap((a) =>
    glyphs(String(Math.abs(a)), 0.0085, 0.0005).map((g) =>
      g.translate(Math.sin(a * DEG) * 0.142, pivotY - Math.cos(a * DEG) * 0.142, scaleZ - 0.0002),
    ),
  );
  const screws = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      drum(0.007, 0.0065, 0, 0.0022, 12).translate(
        sx * (width / 2 - 0.035),
        0,
        sz * (depth / 2 - 0.025),
      ),
    ),
  );
  return {
    steel: [
      alongZ(0.009, 0.009, -0.0165, -0.0115, 20).translate(0, pivotY, 0),
      alongZ(0.0085, 0.0085, 0.021, 0.025, 20).translate(0, pivotY, 0),
      box(0.04, 0.04, 0.004, 0, pivotY, -0.0135),
      ...screws,
    ],
    trim: [...ticks, ...labels, box(0.012, 0.0014, 0.0008, 0, pivotY, 0.0252)],
    'alarm-red': zero,
  };
}

/** The props this batch draws (registered in props/index.ts, named in gameplay/props.ts). */
export const MOMENT_PROPS = {
  'lever-bar': sized(BAR_SIZE, leverBarPieces),
  'lever-nut': sized(NUT_SIZE, leverNutPieces),
  'lever-hanger': sized(HANGER_SIZE, leverHangerPieces),
} satisfies Partial<Record<Prop, PropBuilder>>;
