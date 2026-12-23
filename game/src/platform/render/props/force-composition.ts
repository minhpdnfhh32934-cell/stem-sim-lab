import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { alongZ, assemble, glyphs, type Pieces } from './pilot';
import { box, drum, type PropBuilder, rod, sphere } from './parts';

// Phase N8d (force-composition): the force board's loose pieces as school lab kit, each in its
// item's box — origin at the box's centre — with the face a student reads or works at +z (the
// balance's scale and indicator, the clamp's pointer and thumbscrew): the 10 N spring balance in
// its three divisions (a hook at its foot, a pin eye at its head, a zero screw under its barrel),
// the ring clamp and the light steel ring with its three strings. The board's rig draws them too
// (`springBalancePieces` etc., its indicator its own, as it moves with the reading).

type G = THREE.BufferGeometry;
const TAU = Math.PI * 2;

/** A model designed at its item's nominal size, scaled uniformly to the size asked. */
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

/**
 * The balance's scale along its barrel, in its own frame (y up, hook at the foot): 0 N at the top
 * of the scale, 1 cm a newton down to 10 N. The rig puts its indicator at `ZERO_Y − PER_N·N`.
 */
export const BALANCE_SCALE = { zeroY: 0.055, perN: 0.01, range: 10, barrel: 0.0105 } as const;
/** The balance's nominal box and the divisions of its three versions (N). */
export const BALANCE_BOX = [0.025, 0.18, 0.025] as const;
export const BALANCE_DIVISIONS = { fine: 0.05, medium: 0.1, coarse: 0.2 } as const;

/** A tick or a numeral lying on the barrel's front: a flat piece at the surface at its x. */
const onBarrel = (x: number) => Math.sqrt(BALANCE_SCALE.barrel ** 2 - x * x);

/**
 * A 10 N spring balance with divisions `d` N: a yellow barrel with a white scale strip on its
 * front (a tick every division, longer at every half and whole newton, figures at 0, 2 … 10), a
 * black cap and zero screw (slotted) under it, a steel hook, a black cap and a pin eye above.
 * `pointer`: the red indicator ring at 0 (the rig draws its own, moving).
 */
export function springBalancePieces(d: number, pointer: boolean): Pieces {
  const r = BALANCE_SCALE.barrel;
  const { zeroY, perN, range } = BALANCE_SCALE;
  const strip = new THREE.CylinderGeometry(r + 0.0002, r + 0.0002, 0.11, 20, 1, true, -0.75, 1.5);
  strip.translate(0, 0.005, 0);
  const ticks: G[] = [];
  const count = Math.round(range / d);
  for (let i = 0; i <= count; i++) {
    const n = i * d;
    const whole = Math.abs(n - Math.round(n)) < 1e-9;
    const half = Math.abs(n * 2 - Math.round(n * 2)) < 1e-9;
    const length = whole ? 0.0045 : half ? 0.0035 : 0.0022;
    const mid = 0.0005 + length / 2;
    ticks.push(
      new THREE.PlaneGeometry(length, whole ? 0.0005 : 0.0003).translate(
        mid,
        zeroY - perN * n,
        onBarrel(mid) + 0.0004,
      ),
    );
  }
  for (let n = 0; n <= range; n += 2) {
    for (const g of glyphs(String(n), 0.004, 0.0012)) {
      ticks.push(g.translate(-0.003, zeroY - perN * n, 0.0092));
    }
  }
  const hook = new THREE.TorusGeometry(0.0045, 0.0011, 6, 16, Math.PI * 1.5)
    .rotateZ(Math.PI / 2)
    .translate(0, -0.0815, 0);
  const eye = new THREE.TorusGeometry(0.0055, 0.0014, 6, 18).translate(0, 0.0805, 0);
  const pieces: Pieces = {
    body: [drum(r, r, -0.062, 0.066, 24)],
    'dial-white': [strip],
    trim: [
      drum(0.0115, 0.0115, 0.066, 0.074, 24),
      drum(0.0115, 0.0115, -0.07, -0.062, 24),
      box(0.0095, 0.0008, 0.0016, 0, -0.0765, 0), // the zero screw's slot
      ...ticks,
    ],
    steel: [
      drum(0.0065, 0.0065, -0.0765, -0.07, 14), // the zero screw
      rod(0.0009, new THREE.Vector3(0, -0.0765, 0), new THREE.Vector3(0, -0.0775, 0), 6),
      hook,
      eye,
    ],
  };
  if (pointer) pieces['alarm-red'] = [drum(0.0113, 0.0113, zeroY - 0.0015, zeroY + 0.0015, 18)];
  return pieces;
}

/**
 * The ring clamp: a back plate and a front jaw round the board's rim joined by a web at the −x
 * end, a red pointer line across the front jaw, a knurled thumbscrew at +x and the steel peg for
 * a balance on its upper edge.
 */
export function ringClampPieces(): Pieces {
  const knurl: G[] = Array.from({ length: 10 }, (_, i) =>
    box(0.0012, 0.0012, 0.0024, 0.0067, 0, 0.0133).rotateZ((i / 10) * TAU),
  ).map((g) => g.translate(0.015, 0, 0));
  return {
    body: [
      box(0.05, 0.03, 0.006, 0, 0, -0.012),
      box(0.05, 0.03, 0.005, 0, 0, 0.0095),
      box(0.01, 0.03, 0.0225, -0.02, 0, -0.0015),
    ],
    'alarm-red': [box(0.04, 0.0012, 0.0006, 0, 0, 0.0123)],
    trim: [alongZ(0.0065, 0.0065, 0.012, 0.0145, 16).translate(0.015, 0, 0), ...knurl],
    steel: [
      alongZ(0.002, 0.002, 0.0145, 0.0149, 10).translate(0.015, 0, 0),
      alongZ(0.003, 0.003, -0.0105, 0.0145, 12).translate(0, 0.0105, 0),
    ],
  };
}

/**
 * The light steel ring lying flat (its axis up the item's y): a thin torus; `strings`: its three
 * strings, 120° apart, knotted on and running out to the box's edge.
 */
export function forceRingPieces(strings: boolean): Pieces {
  const R = 0.0115;
  const pieces: Pieces = {
    body: [new THREE.TorusGeometry(R, 0.0025, 8, 20).rotateX(Math.PI / 2)],
  };
  if (strings) {
    const lines: G[] = [];
    const knots: G[] = [];
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i * TAU) / 3;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      lines.push(
        rod(
          0.0006,
          new THREE.Vector3(c * (R + 0.002), 0, s * (R + 0.002)),
          new THREE.Vector3(c * 0.0145, 0, s * 0.0145),
          6,
        ),
      );
      knots.push(sphere(0.0017, c * (R + 0.0015), 0, s * (R + 0.0015), 8));
    }
    pieces.linen = [...lines, ...knots];
  }
  return pieces;
}

export const FORCE_PROPS = {
  'spring-balance': sized(BALANCE_BOX, () => springBalancePieces(BALANCE_DIVISIONS.medium, true)),
  'spring-balance-fine': sized(BALANCE_BOX, () =>
    springBalancePieces(BALANCE_DIVISIONS.fine, true),
  ),
  'spring-balance-coarse': sized(BALANCE_BOX, () =>
    springBalancePieces(BALANCE_DIVISIONS.coarse, true),
  ),
  'ring-clamp': sized([0.05, 0.03, 0.03], ringClampPieces),
  'force-ring': sized([0.03, 0.006, 0.03], () => forceRingPieces(true)),
} satisfies Partial<Record<Prop, PropBuilder>>;
