import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { alongX, alongZ, assemble, glyphs, type Pieces, tube } from './pilot';
import { box, drum, type PropBuilder, type PropPart } from './parts';

// Phase N8d: the double-slit experiment's pieces as optics-bench kit, each in its item's box —
// origin at the box's centre, floor at −h/2. The rail runs along x with the beam towards +x, so
// every piece is fitted at yaw 0: the laser's aperture at +x, the screen's white face towards the
// laser (−x), the sensor's window at −x. What a student works at faces +z: the laser's switch,
// LED and label, the slit card's label and the clamp screws of the carriages, the sensor's LED.
// The slit pair is drawn far bigger than it is (the real slits are 0.05 mm wide) so it can be seen.
// `slitCard` is also what the bench rig turns about the vertical by the card's own turn.

type G = THREE.BufferGeometry;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A model designed at its item's `nominal` size, scaled uniformly to the size asked. */
function sized(
  nominal: readonly number[],
  build: (size: readonly number[]) => Pieces,
): PropBuilder {
  return (size) => {
    const k = Math.min(...nominal.map((n, i) => (size[i] ?? n) / n));
    const parts: PropPart[] = assemble(build(nominal));
    if (Math.abs(k - 1) > 1e-9) for (const { geometry } of parts) geometry.scale(k, k, k);
    return parts;
  };
}

/** The same thing lying on a face: a glyph string's thickness up (+y), its top towards −z. */
const lying = (gs: G[], x: number, y: number, z: number): G[] =>
  gs.map((g) => g.rotateX(-Math.PI / 2).translate(x, y, z));

/** A thumbscrew standing out of a carriage's +z side: a shank and a knurled head. */
function thumbScrew(x: number, y: number, z0: number, pieces: Pieces): void {
  (pieces.steel ??= []).push(alongZ(0.0028, 0.0028, z0, z0 + 0.007, 10).translate(x, y, 0));
  (pieces.rubber ??= []).push(
    alongZ(0.0055, 0.0055, z0 + 0.007, z0 + 0.0115, 14).translate(x, y, 0),
  );
}

/** The laser module: a barrel on a post and a clamp base; aperture at +x. */
export function laserModule(): Pieces {
  const axisY = 0.008;
  const pieces: Pieces = {
    body: [alongX(0.016, 0.016, -0.062, 0.052, 28).translate(0, axisY, 0)],
    trim: [
      alongX(0.0155, 0.0155, -0.07, -0.062, 24).translate(0, axisY, 0), // rear cap
      box(0.008, 0.0045, 0.0035, -0.035, axisY, 0.0158 + 0.0012), // the on/off key switch
    ],
    steel: [
      alongX(0.0175, 0.0175, 0.052, 0.066, 28).translate(0, axisY, 0), // front bezel
      drum(0.007, 0.007, -0.0255, -0.008, 16), // the post
      drum(0.0095, 0.0095, -0.022, -0.0155, 16), // its collar
      drum(0.004, 0.004, -0.0245, -0.0225, 8).translate(-0.025, 0, 0),
      drum(0.004, 0.004, -0.0245, -0.0225, 8).translate(0.025, 0, 0),
    ],
    aluminium: [box(0.07, 0.006, 0.038, 0, -0.027, 0)], // the clamp base
    'display-dark': [
      alongX(0.0052, 0.0052, 0.0662, 0.0672, 16).translate(0, axisY, 0), // the aperture
    ],
    'dial-white': [box(0.045, 0.012, 0.0008, 0.006, axisY, 0.0162)], // the label
    'led-red': [new THREE.SphereGeometry(0.0024, 10, 6).translate(-0.053, axisY, 0.0155)],
    // The warning band: a red stripe round the barrel's front, the laser's power-class mark.
    'alarm-red': [alongX(0.0163, 0.0163, 0.034, 0.038, 28).translate(0, axisY, 0)],
  };
  // The collar's clamp screw, towards the student.
  thumbScrew(0, -0.019, 0.008, pieces);
  return pieces;
}

/** The slit card: a dark slide in a steel frame on a post and a carriage with a degree scale. */
export function slitCard(): Pieces {
  const cardY = 0.0225; // the card spans −0.015 … 0.06
  const pieces: Pieces = {
    body: [box(0.004, 0.075, 0.07, 0, cardY, 0)], // the card, in the item's dark colour
    steel: [
      // the window's frame round the slits
      box(0.0075, 0.003, 0.034, 0, cardY + 0.011, 0),
      box(0.0075, 0.003, 0.034, 0, cardY - 0.011, 0),
      box(0.0075, 0.022, 0.003, 0, cardY, 0.0155),
      box(0.0075, 0.022, 0.003, 0, cardY, -0.0155),
      drum(0.0065, 0.0065, -0.0515, -0.015, 16), // the post
    ],
    acrylic: [box(0.0048, 0.019, 0.028, 0, cardY, 0)],
    // The slit pair (exaggerated): two bright strips either side of the card's middle.
    'dial-white': [
      box(0.0052, 0.015, 0.0007, 0, cardY, 0.0016),
      box(0.0052, 0.015, 0.0007, 0, cardY, -0.0016),
      // the label plate on the post's block, towards the student
      box(0.012, 0.012, 0.0008, 0, -0.03, 0.0069),
    ],
    aluminium: [box(0.03, 0.012, 0.04, 0, -0.054, 0)], // the carriage
    'display-dark': [
      // degree ticks on the carriage's +z face, every 5° of the ±20° of turn
      ...Array.from({ length: 9 }, (_, k) =>
        box(0.0005, k % 2 === 0 ? 0.006 : 0.0035, 0.0006, (k - 4) * 0.0028, -0.054, 0.0203),
      ),
    ],
  };
  thumbScrew(0.008, -0.054, 0.02, pieces);
  return pieces;
}

/** The screen: a white panel in an aluminium frame on a post and a carriage; face at −x. */
export function fringeScreen(): Pieces {
  const panelX = -0.01;
  const pieces: Pieces = {
    body: [box(0.006, 0.18, 0.24, panelX, 0.01, 0)], // the white face
    aluminium: [
      box(0.0098, 0.008, 0.24, panelX, 0.096, 0), // the frame
      box(0.0098, 0.008, 0.24, panelX, -0.076, 0),
      box(0.0098, 0.18, 0.008, panelX, 0.01, 0.116),
      box(0.0098, 0.18, 0.008, panelX, 0.01, -0.116),
      box(0.03, 0.014, 0.06, 0, -0.093, 0), // the carriage on the rail
    ],
    steel: [
      drum(0.0045, 0.0045, -0.087, -0.076, 16).translate(panelX, 0, 0), // the post
    ],
    brass: [box(0.003, 0.01, 0.004, 0.006, -0.093, 0.0305)], // the index on the carriage
    'display-dark': [
      // the centre mark: a small cross on the face where the central fringe falls
      box(0.0006, 0.016, 0.0008, panelX - 0.0032, 0.01 - 0.0, 0),
      box(0.0006, 0.0008, 0.016, panelX - 0.0032, 0.01, 0),
    ],
  };
  thumbScrew(0.0, -0.093, 0.03, pieces);
  return pieces;
}

/** The ruler: a clear strip marked on both edges, 5 mm and 10 mm, figures every 5 cm. */
export function screenRuler([, h = 0.004, d = 0.03]: readonly number[] = []): Pieces {
  // The marks lie in the strip's top 0.4 mm, flush with the item's box.
  const surface = h / 2 - 0.0004;
  const marks: G[] = [];
  // Edge at +z: a tick every 5 mm, a longer one every 10 mm. Edge at −z: every 10 mm, long.
  // The scale starts at the strip's end, its 0 at x = −0.1498, and runs 29 cm.
  const x0 = -0.1498;
  for (let k = 0; k <= 58; k++) {
    const length = k % 2 === 0 ? 0.008 : 0.0045;
    marks.push(
      box(0.0004, 0.0004, length, x0 + k * 0.005, surface + 0.0002, d / 2 - 0.001 - length / 2),
    );
  }
  for (let k = 0; k <= 29; k++) {
    marks.push(box(0.0004, 0.0004, 0.006, x0 + k * 0.01, surface + 0.0002, -d / 2 + 0.004));
  }
  // Figures in cm every 5 cm, between the edges.
  const figures: G[] = [];
  for (let k = 1; k <= 5; k++) {
    figures.push(...lying(glyphs(String(k * 5), 0.0045, 0.0003), x0 + k * 0.05, surface, 0.0005));
  }
  return {
    acrylic: [box(0.3, h - 0.0004, d, 0, -0.0002, 0)],
    body: [box(0.0006, 0.0004, 0.005, -0.1497, surface + 0.0002, 0)], // the zero mark's tab
    'display-dark': [...marks, ...figures],
  };
}

/** The light sensor: a housing with a photodiode window at −x on a slide block, and its cable. */
export function lightSensor([, h = 0.03]: readonly number[]): Pieces {
  const floor = -h / 2;
  return {
    body: [box(0.034, 0.02, 0.032, 0.004, floor + 0.016, 0)],
    aluminium: [box(0.05, 0.006, 0.04, 0, floor + 0.003, 0)], // the slide block
    steel: [alongX(0.0095, 0.0095, -0.0145, -0.0125, 18).translate(0, floor + 0.016, 0)],
    'display-dark': [
      alongX(0.0075, 0.0075, -0.0152, -0.0145, 18).translate(0, floor + 0.016, 0), // the window
      tube(
        [
          v(0.0205, floor + 0.016, 0),
          v(0.0225, floor + 0.016, 0.004),
          v(0.0235, floor + 0.01, 0.012),
        ],
        0.0013,
        6,
      ),
    ],
    glass: [alongX(0.0055, 0.0055, -0.0146, -0.0143, 14).translate(0, floor + 0.016, 0)], // the diode's lens
    'led-red': [new THREE.SphereGeometry(0.0022, 8, 6).translate(0.016, floor + 0.0215, 0.0158)],
  };
}

export const DOUBLE_SLIT_PROPS = {
  'laser-module': sized([0.14, 0.06, 0.04], laserModule),
  'slit-card': sized([0.03, 0.12, 0.08], slitCard),
  'fringe-screen': sized([0.03, 0.2, 0.25], fringeScreen),
  'screen-ruler': sized([0.3, 0.004, 0.03], screenRuler),
  'light-sensor': sized([0.05, 0.03, 0.04], lightSensor),
} satisfies Partial<Record<Prop, PropBuilder>>;
