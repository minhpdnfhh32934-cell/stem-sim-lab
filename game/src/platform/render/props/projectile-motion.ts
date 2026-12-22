import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { box, drum, type PropBuilder, rod, sphere } from './parts';
import { alongZ, assemble, glyphs, type Pieces } from './pilot';

// Phase N8d: the projectile launcher's two pieces as school lab kit, each in its item's box —
// origin at the box's centre, floor at −h/2 — with its working face at +z: the tape's case face
// and the camera's lens. The tape's hook is at its −x end and its case at +x: fitted on the
// launcher's foot it runs out along the flight (+x). The launcher itself and the ball keep their
// own models (platform/render/launcherModel.ts, the item's primitive).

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

/**
 * The tape measure: a yellow round case (rubber band round it, a lock button on top, a steel
 * boss and its figure on the face), the tape coming out of its mouth along the floor — a pale
 * ribbon with a tick every 4 mm — to an L-shaped steel hook that goes over the launcher's foot.
 * 0.08 × 0.08 × 0.04: the case 0.058 across and 0.036 thick, its centre 0.008 right of centre.
 */
const tapeMeasure = (): Pieces => {
  const cx = 0.008;
  const cy = -0.0102; // the case rests on the floor (r 0.029, its band 0.0297)
  const floor = -0.04;
  const hookX = -0.0388; // the hook's plate, just inside the box
  const ticks: THREE.BufferGeometry[] = [];
  for (let x = -0.036; x < -0.0205; x += 0.004)
    ticks.push(box(0.0004, 0.0003, 0.006, x, floor + 0.0008, 0.0025));
  return {
    body: [
      alongZ(0.029, 0.029, -0.018, 0.018, 40).translate(cx, cy, 0),
      // the mouth the tape comes out of, and the lock button's housing
      box(0.012, 0.01, 0.02, cx - 0.027, floor + 0.005, 0),
    ],
    trim: [
      alongZ(0.0297, 0.0297, -0.0105, 0.0105, 40).translate(cx, cy, 0), // the rubber band
      box(0.012, 0.004, 0.008, cx, cy + 0.0305, 0), // the lock button
      ...glyphs('10', 0.009, 0.0004).map((g) => g.translate(cx, cy + 0.012, 0.018)),
      ...ticks,
    ],
    steel: [
      alongZ(0.007, 0.007, 0.018, 0.0198, 20).translate(cx, cy, 0), // the boss on the face
      box(0.0012, 0.012, 0.0125, hookX, floor + 0.006, 0), // the hook's plate
      box(0.0064, 0.0012, 0.0125, hookX + 0.003, floor + 0.0114, 0), // its return lip
      sphere(0.0013, floor + 0.003, floor + 0.0045, 0.0045, 6), // two rivets
      sphere(0.0013, floor + 0.003, floor + 0.0045, -0.0045, 6),
    ],
    'dial-white': [box(0.0455, 0.0006, 0.0125, -0.0145, floor + 0.0003, 0)], // the ribbon
  };
};

/**
 * The video camera on its tripod: three legs on rubber feet to a pan head with a handle, a
 * camcorder body with a lens (steel ring, glass) at +z, a side screen on +x, a viewfinder hump,
 * a microphone and a red record button on top. 0.1 × 0.12 × 0.08.
 */
const videoCamera = (): Pieces => {
  const floor = -0.06;
  const head = v(0, -0.004, 0);
  const feet = [
    v(-0.042, floor + 0.0045, -0.02),
    v(0.042, floor + 0.0045, -0.02),
    v(0, floor + 0.0045, 0.034),
  ];
  return {
    body: [
      slab(0.044, 0.07, 0.04, 0.006, 0.002).translate(0, -0.003, -0.005),
      slab(0.016, 0.034, 0.012, 0.003, 0.001).translate(0, 0.037, -0.02), // the viewfinder hump
    ],
    trim: [
      ...feet.map((f) => rod(0.0023, head, f, 6)),
      drum(0.012, 0.012, -0.01, -0.003, 20), // the pan head
      rod(0.0016, v(0.008, -0.006, -0.008), v(0.04, -0.016, -0.03), 6), // its handle
      sphere(0.0034, 0.04, -0.016, -0.03, 8),
      alongZ(0.0185, 0.0185, 0.03, 0.037, 24).translate(0, 0.017, 0), // the lens barrel
      box(0.002, 0.026, 0.044, 0.0231, 0.011, -0.008), // the side screen's frame
      alongZ(0.0035, 0.0035, 0.008, 0.03, 8).translate(0, 0.0415, 0), // the microphone
    ],
    steel: [new THREE.TorusGeometry(0.0172, 0.0012, 6, 28).translate(0, 0.017, 0.0375)],
    glass: [alongZ(0.0138, 0.0138, 0.0372, 0.0392, 24).translate(0, 0.017, 0)],
    'display-dark': [box(0.0012, 0.022, 0.038, 0.0243, 0.011, -0.008)],
    rubber: feet.map((f) => sphere(0.0042, f.x, f.y, f.z, 8)),
    'led-red': [sphere(0.0028, 0.011, 0.0373, 0.012, 8)],
  };
};

export const PROJECTILE_MOTION_PROPS = {
  'tape-measure': sized([0.08, 0.08, 0.04], tapeMeasure),
  'video-camera': sized([0.1, 0.12, 0.08], videoCamera),
} satisfies Partial<Record<Prop, PropBuilder>>;
