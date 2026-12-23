import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { alongX, alongZ, assemble, glyphs, type Pieces } from './pilot';
import { box, drum, type PropBuilder, sphere } from './parts';

// Phase N8d (ripple-tank): the ripple tank's pieces as school lab kit, each in its item's box —
// origin at the box's centre, floor at −h/2 — with the face a student works at +z: the vibrator's
// knob, scale and switch, the dipper bar's label, the lamp's lens, the ruler's scale along the
// front edge, the probe's display. The bench's rig (bench/ripple-tank-bench.ts) draws the fitted
// vibrator, dipper bar, lamp, ruler and probe from these same pieces (`vibratorPieces`,
// `dipperPieces`, `strobePieces`, `rulerPieces`, `probePieces`).

const TAU = Math.PI * 2;

/** The items' boxes (items.json), the sizes the models are designed at. */
export const RIPPLE_SIZES = {
  foot: [0.03, 0.025, 0.03],
  vibrator: [0.12, 0.05, 0.05],
  dippers: [0.12, 0.07, 0.015],
  strobe: [0.1, 0.06, 0.1],
  ruler: [0.3, 0.004, 0.02],
  probe: [0.02, 0.07, 0.02],
} as const;

/** A model designed at its item's `nominal` size, scaled uniformly to the size asked. */
function sized(nominal: readonly number[], build: () => Pieces): PropBuilder {
  return (size) => {
    const k = Math.min(...nominal.map((n, i) => (size[i] ?? n) / n));
    const parts = assemble(build());
    if (Math.abs(k - 1) > 1e-9) for (const { geometry } of parts) geometry.scale(k, k, k);
    return parts;
  };
}

/** The levelling foot: a rubber pad, a threaded stud with its lock nut, a knurled knob. */
export const footPieces = (): Pieces => {
  const ribs = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * TAU;
    return box(0.0012, 0.0095, 0.0012)
      .rotateY(-a)
      .translate(0.0138 * Math.cos(a), 0.0065, 0.0138 * Math.sin(a));
  });
  return {
    rubber: [drum(0.011, 0.011, -0.0125, -0.0105, 20)],
    body: [drum(0.0035, 0.0035, -0.0105, 0.004, 12), drum(0.0075, 0.0075, -0.0085, -0.0045, 6)],
    aluminium: [drum(0.0115, 0.0135, -0.001, 0, 24), drum(0.0135, 0.0135, 0, 0.012, 24)],
    trim: ribs,
    'hazard-yellow': [box(0.0016, 0.0004, 0.007, 0, 0.0122, 0.006)],
  };
};

/**
 * The vibrator: a motor can with its end cap, the housing with a frequency knob (its four settings
 * marked), a rocker switch and a lamp on the front, two feet for the bridge, a collar below where
 * the dipper bar hangs.
 */
export const vibratorPieces = (): Pieces => {
  const knobAt = { x: 0.005, y: -0.005 };
  const marks = [-60, -20, 20, 60].map((deg) => {
    const a = (deg * Math.PI) / 180;
    return box(0.0012, 0.0024, 0.0004)
      .rotateZ(-a)
      .translate(knobAt.x + 0.0115 * Math.sin(a), knobAt.y + 0.0115 * Math.cos(a), 0.0202);
  });
  const vents = [-0.012, -0.004, 0.004, 0.012].map((z) =>
    box(0.03, 0.0004, 0.002, 0.02, 0.0092, z),
  );
  return {
    body: [box(0.06, 0.028, 0.04, 0.02, -0.005, 0)],
    trim: [
      box(0.025, 0.006, 0.05, 0.0475, -0.022, 0),
      box(0.025, 0.006, 0.05, -0.0475, -0.022, 0),
      alongX(0.0165, 0.0165, -0.06, -0.058).translate(0, -0.003, 0),
      ...vents,
    ],
    steel: [
      alongX(0.0155, 0.0155, -0.058, -0.01).translate(0, -0.003, 0),
      drum(0.004, 0.004, -0.025, -0.019, 12),
    ],
    brass: [drum(0.0055, 0.0055, -0.0225, -0.0205, 16)],
    aluminium: [alongZ(0.0085, 0.0085, 0.02, 0.0235, 20).translate(knobAt.x, knobAt.y, 0)],
    'alarm-red': [
      box(0.0014, 0.006, 0.0006, knobAt.x, knobAt.y + 0.004, 0.0238),
      box(0.012, 0.008, 0.003, 0.036, -0.008, 0.0215),
    ],
    'dial-white': marks,
    'led-red': [sphere(0.0022, 0.044, 0.003, 0.0205, 10)],
  };
};

/** The dipper bar: a bar with a hanging knob, two tapered dippers `d` m apart in brass collars, its label. */
export const dipperPieces = (d: number): Pieces => ({
  body: [box(0.11, 0.006, 0.008, 0, 0.028, 0)],
  steel: [
    drum(0.0006, 0.0014, -0.0345, 0.0255, 10).translate(-d / 2, 0, 0),
    drum(0.0006, 0.0014, -0.0345, 0.0255, 10).translate(d / 2, 0, 0),
    drum(0.0015, 0.0015, 0.028, 0.031, 8),
    sphere(0.0035, 0, 0.031, 0, 10),
  ],
  brass: [
    drum(0.0032, 0.0032, 0.019, 0.0235, 12).translate(-d / 2, 0, 0),
    drum(0.0032, 0.0032, 0.019, 0.0235, 12).translate(d / 2, 0, 0),
  ],
  'dial-white': [box(0.03, 0.013, 0.0012, 0, 0.0185, 0.0046)],
  trim: glyphs(String(Math.round(d * 100)), 0.008, 0.0004).map((g) =>
    g.translate(0, 0.0185, 0.0052),
  ),
});

/** The stroboscope lamp: a cylindrical head, bezel and lit lens at +z, cooling fins, knob, bracket. */
export const strobePieces = (): Pieces => ({
  body: [alongZ(0.026, 0.026, -0.02, 0.03, 24)],
  aluminium: [
    alongZ(0.029, 0.029, 0.03, 0.036, 24),
    drum(0.008, 0.008, 0.026, 0.0285, 16).translate(0, 0, -0.005),
  ],
  'glow-cool': [alongZ(0.0235, 0.0235, 0.0358, 0.0366, 24)],
  trim: [
    ...Array.from({ length: 5 }, (_, i) =>
      alongZ(0.0285, 0.0285, -0.034 + i * 0.0035, -0.032 + i * 0.0035, 24),
    ),
    alongZ(0.02, 0.02, -0.042, -0.034, 16),
  ],
  steel: [box(0.034, 0.006, 0.04, 0, -0.027, 0), alongZ(0.005, 0.005, -0.05, -0.042, 10)],
  'alarm-red': [box(0.0012, 0.0004, 0.007, 0, 0.0287, -0.005 + 0.0035)],
});

/**
 * The ruler: a cream plank, the front edge marked in 1 mm (long ticks each 5 and 10 mm), the back
 * edge in 0.5 mm, figures each 5 cm; the scale runs 0–299 mm from 1 mm inside the left end.
 */
export const rulerPieces = (): Pieces => {
  const tick = (x: number, length: number, front: boolean) =>
    new THREE.PlaneGeometry(0.00012, length)
      .rotateX(-Math.PI / 2)
      .translate(x, 0.00165, front ? 0.01 - length / 2 : -0.01 + length / 2);
  const x0 = -0.1499;
  const ticks: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 300; i++) {
    ticks.push(tick(x0 + i * 0.001, i % 10 === 0 ? 0.006 : i % 5 === 0 ? 0.004 : 0.0025, true));
  }
  for (let j = 0; j < 599; j++) {
    ticks.push(tick(x0 + j * 0.0005, j % 20 === 0 ? 0.005 : j % 10 === 0 ? 0.0035 : 0.002, false));
  }
  for (let cm = 0; cm <= 25; cm += 5) {
    const x = x0 + cm * 0.01 + (cm >= 10 ? 0.0021 : 0.0011);
    for (const g of glyphs(String(cm), 0.003, 0.00003)) {
      ticks.push(g.rotateX(-Math.PI / 2).translate(x, 0.00165, 0.0005));
    }
  }
  return { body: [box(0.3, 0.0036, 0.02, 0, -0.0002, 0)], trim: ticks };
};

/** The wave probe: a red carriage head with a display, a neck, a steel collet and a fine stylus. */
export const probePieces = (): Pieces => ({
  body: [box(0.02, 0.012, 0.016, 0, 0.029, 0), drum(0.004, 0.004, 0.008, 0.023, 12)],
  steel: [drum(0.0028, 0.0028, 0.004, 0.008, 12), drum(0.0004, 0.0012, -0.026, 0.004, 8)],
  brass: [drum(0.0005, 0.0007, -0.0345, -0.026, 8)],
  'display-dark': [box(0.012, 0.006, 0.0006, 0, 0.029, 0.0083)],
  'led-red': [sphere(0.0013, 0.0055, 0.0325, 0.0084, 8)],
});

export const RIPPLE_PROPS = {
  'ripple-foot': sized(RIPPLE_SIZES.foot, footPieces),
  'ripple-vibrator': sized(RIPPLE_SIZES.vibrator, vibratorPieces),
  'ripple-dippers-4': sized(RIPPLE_SIZES.dippers, () => dipperPieces(0.04)),
  'ripple-dippers-6': sized(RIPPLE_SIZES.dippers, () => dipperPieces(0.06)),
  'ripple-dippers-8': sized(RIPPLE_SIZES.dippers, () => dipperPieces(0.08)),
  'strobe-lamp': sized(RIPPLE_SIZES.strobe, strobePieces),
  'tank-ruler': sized(RIPPLE_SIZES.ruler, rulerPieces),
  'ripple-probe': sized(RIPPLE_SIZES.probe, probePieces),
} satisfies Partial<Record<Prop, PropBuilder>>;
