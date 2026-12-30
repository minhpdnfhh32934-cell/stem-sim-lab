import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { painted } from '../dress/paint';
import { FINISHES } from '../palette';
import { boardOut, boardUp, bowlOf, WORKTOP } from './labs';
import { box, drum, part, type PropBuilder, rod, sphere } from './parts';

// Small equipment that stands about the rooms, drawn inside its item's box: the equipment trolley,
// the desk lamp, the teacher's monitor and the labs' wall screen. Laid out in metres; nothing on
// them reads as a value or a thing to take.

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const DARK = FINISHES.trim.color;

/**
 * An equipment trolley, its push bar at −x: four steel tubes in the item's colour on castors, a
 * top flush with the box (what is stood on the box stands on it) and a lipped tray below.
 */
const trolley: PropBuilder = ([w = 0, h = 0, d = 0]) => {
  const [bottom, top] = [-h / 2, h / 2];
  const [tube, wheel, deck] = [0.012, 0.04, 0.025];
  const [x, z] = [w / 2 - 0.09, d / 2 - 0.04]; // the tubes' axes
  const corners = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i * x, j * z] as const));
  const tray = bottom + 0.22;
  const [tx, tz, lip] = [x - tube, z - tube, 0.04];
  const bar = top - 0.09;
  const grey = WORKTOP;
  const wall = (x0: number, z0: number, x1: number, z1: number) =>
    box(x1 - x0, lip, z1 - z0, (x0 + x1) / 2, tray + lip / 2, (z0 + z1) / 2);
  return [
    part('body', true, [
      ...corners.map(([cx, cz]) =>
        drum(tube, tube, bottom + 2 * wheel, top - deck, 10, true).translate(cx, 0, cz),
      ),
      // the push bar, bent back from the tubes at its two ends
      ...[-z, z].map((cz) => rod(tube, v(-x, bar, cz), v(-w / 2 + tube, bar, cz), 10)),
      rod(tube, v(-w / 2 + tube, bar, -z), v(-w / 2 + tube, bar, z), 10),
      ...[-z, z].map((cz) => sphere(tube, -w / 2 + tube, bar, cz, 10)),
      // rails under the top and round the tray
      ...[-z, z].flatMap((cz) =>
        [top - deck - 0.02, tray + 0.008].map((y) => box(2 * x, 0.016, 0.012, 0, y, cz)),
      ),
    ]),
    part('paint', true, [
      painted(boardUp(-w / 2, top - deck, -d / 2, w / 2, top, d / 2, 0.006), grey),
      painted(box(2 * tx, 0.012, 2 * tz, 0, tray + 0.006, 0), grey),
      ...[
        wall(-tx, -tz, tx, -tz + 0.004),
        wall(-tx, tz - 0.004, tx, tz),
        wall(-tx, -tz + 0.004, -tx + 0.004, tz - 0.004),
        wall(tx - 0.004, -tz + 0.004, tx, tz - 0.004),
      ].map((g) => painted(g, grey)),
      ...corners.flatMap(([cx, cz]) => [
        painted(
          rod(wheel, v(cx, bottom + wheel, cz - 0.012), v(cx, bottom + wheel, cz + 0.012), 14),
          DARK,
        ),
        painted(box(0.03, 0.012, 0.034, cx, bottom + 2 * wheel + 0.006, cz), DARK),
      ]),
    ]),
  ];
};

/**
 * A desk lamp (cylinder item): an enamelled shade with its bulb in the item's colour — both glow
 * while it is on, as the entity's body does — on a steel stem and base. Drawn at 0.16 × 0.4 m.
 */
const deskLamp: PropBuilder = ([w = 0, h = 0]) => {
  const parts = [
    part('body', true, [
      ...bowlOf(0.079, 0.03, 0.075, 0.165, 0.003, false),
      drum(0.03, 0.012, 0.165, 0.18, 16),
      sphere(0.024, 0, 0.1, 0, 12),
    ]),
    part('steel', true, [
      drum(0.075, 0.075, -0.2, -0.19, 24),
      drum(0.075, 0.066, -0.19, -0.182, 24),
      drum(0.013, 0.008, -0.182, -0.165, 12),
      drum(0.008, 0.008, -0.165, 0.085, 10, true),
      drum(0.01, 0.01, 0.18, 0.2, 10),
    ]),
  ];
  for (const { geometry } of parts) geometry.scale(w / 0.16, h / 0.4, w / 0.16);
  return parts;
};

/** A flat picture facing +z at z: a corner list, each corner its own colour (blended between). */
const tinted = (z: number, corners: readonly (readonly [number, number, string])[]) => {
  const shape = new THREE.Shape(corners.map(([x, y]) => new THREE.Vector2(x, y)));
  const geometry = painted(new THREE.ShapeGeometry(shape).translate(0, 0, z), '#ffffff');
  const [at, colour] = [geometry.getAttribute('position'), geometry.getAttribute('color')];
  for (let i = 0; i < at.count; i++) {
    const near = corners.find(([x, y]) => Math.hypot(x - at.getX(i), y - at.getY(i)) < 1e-5);
    const c = new THREE.Color(near?.[2] ?? '#ffffff');
    colour.setXYZ(i, c.r, c.g, c.b);
  }
  return geometry;
};

/** The word SIMLAB as pen strokes: each letter's lines, in units of its height, and its width. */
const WORDMARK: readonly (readonly [wide: number, lines: readonly (readonly number[])[]])[] = [
  [
    0.6,
    [
      [0.6, 0.88, 0.45, 1, 0.15, 1, 0, 0.88, 0, 0.64, 0.15, 0.52],
      [0.15, 0.52, 0.45, 0.48, 0.6, 0.36, 0.6, 0.12, 0.45, 0, 0.15, 0, 0, 0.12],
    ],
  ],
  [0, [[0, 0, 0, 1]]],
  [0.8, [[0, 0, 0, 1, 0.4, 0.4, 0.8, 1, 0.8, 0]]],
  [0.5, [[0, 1, 0, 0, 0.5, 0]]],
  [
    0.72,
    [
      [0, 0, 0.36, 1, 0.72, 0],
      [0.13, 0.34, 0.59, 0.34],
    ],
  ],
  [
    0.6,
    [
      [
        0.42, 0.52, 0, 0.52, 0, 1, 0.42, 1, 0.56, 0.9, 0.56, 0.62, 0.42, 0.52, 0.6, 0.4, 0.6, 0.12,
        0.45, 0, 0, 0, 0, 0.52,
      ],
    ],
  ],
];

/** SIMLAB `h` tall, its middle at x and its foot at y, facing +z at z, in one colour. */
const wordmark = (h: number, x: number, y: number, z: number, colour: string) => {
  const [pen, gap] = [0.13 * h, 0.34 * h];
  const wide = WORDMARK.reduce((sum, [w]) => sum + w * h, gap * (WORDMARK.length - 1));
  let left = x - wide / 2;
  return WORDMARK.flatMap(([w, lines]) => {
    const at = left;
    left += w * h + gap;
    return lines.flatMap((line) =>
      Array.from({ length: line.length / 2 - 1 }, (_, i) => {
        const [ax = 0, ay = 0, bx = 0, by = 0] = line.slice(2 * i, 2 * i + 4).map((u) => u * h);
        const long = Math.hypot(bx - ax, by - ay) + 0.7 * pen; // its ends meet the next stroke's
        return painted(
          new THREE.PlaneGeometry(long, pen)
            .rotateZ(Math.atan2(by - ay, bx - ax))
            .translate(at + (ax + bx) / 2, y + (ay + by) / 2, z),
          colour,
        );
      }),
    );
  });
};

/**
 * A desktop monitor, drawn at 0.56 × 0.42 × 0.16 m: a slim panel in the item's colour on a steel
 * neck and foot. Its picture is a wallpaper: a morning sky over two hills, and the lab's name.
 */
const monitor: PropBuilder = ([w = 0, h = 0, d = 0]) => {
  const [y0, y1, face] = [-0.1, 0.21, 0.012]; // the panel's bottom and top, its front
  const [x, a, b, z] = [0.268, y0 + 0.02, y1 - 0.012, face + 0.0006]; // the picture's edges
  const hill = (base: number, rise: number, at: number, wide: number, colour: string, up: number) =>
    tinted(face + up, [
      [-x, a, colour],
      [x, a, colour],
      ...Array.from({ length: 13 }, (_, i): [number, number, string] => {
        const u = x - (2 * x * i) / 12;
        return [u, a + base + rise * Math.exp(-(((u - at) / wide) ** 2)), colour];
      }),
    ]);
  const parts = [
    part('body', true, [
      boardOut(-0.28, y0, -0.012, 0.28, y1, face, 0.003),
      box(0.3, 0.17, 0.016, 0, 0.05, -0.02), // its back
    ]),
    part('paint', true, [
      tinted(z, [
        [-x, a, '#f6d9b8'],
        [x, a, '#f3e6d2'],
        [x, b, '#3f86c4'],
        [-x, b, '#2f6fae'],
      ]),
      painted(new THREE.CircleGeometry(0.021, 20).translate(0.11, 0.045, face + 0.001), '#fff4d8'),
      hill(0.055, 0.05, -0.12, 0.13, '#6f9fb4', 0.0014),
      hill(0.03, 0.05, 0.16, 0.16, '#4f8a6a', 0.0018),
      ...wordmark(0.052, 0, 0.115, face + 0.0014, '#f4f9fc'),
      ...[
        slab(0.2, 0.15, 0.008, 0.03, 0.002).translate(0, -0.21, 0), // the foot
        box(0.05, 0.13, 0.01, 0, -0.14, -0.022), // the neck
      ].map((g) => painted(g, '#b9c2ca')),
    ]),
  ];
  for (const { geometry } of parts) geometry.scale(w / 0.56, h / 0.42, d / 0.16);
  return parts;
};

/** A rectangle's outline w × h about the origin, its corners round (r), a hole `edge` inside it. */
const ring = (w: number, h: number, r: number, edge: number) => {
  const [x, y] = [w / 2 - r, h / 2 - r];
  const shape = new THREE.Shape();
  shape.absarc(x, y, r, 0, Math.PI / 2, false);
  shape.absarc(-x, y, r, Math.PI / 2, Math.PI, false);
  shape.absarc(-x, -y, r, Math.PI, 1.5 * Math.PI, false);
  shape.absarc(x, -y, r, 1.5 * Math.PI, 2 * Math.PI, false);
  shape.closePath();
  const [hx, hy] = [w / 2 - edge, h / 2 - edge];
  const corners = [new THREE.Vector2(hx, hy), new THREE.Vector2(hx, -hy)];
  corners.push(new THREE.Vector2(-hx, -hy), new THREE.Vector2(-hx, hy));
  shape.holes.push(new THREE.Path(corners));
  return shape;
};

/**
 * A large wall screen (its back at −z): a dark panel in the item's colour in a slim aluminium
 * bezel, held off the wall by a mount set back from its edges. The picture is drawn over its
 * front with 40 mm round it (wallScreenView.ts), inside the bezel's 25 mm.
 */
const wallScreen: PropBuilder = ([w = 0, h = 0, d = 0]) => {
  const [bezel, deep, edge] = [0.025, d / 2, 0.002];
  const panel = d / 2 - 0.003;
  return [
    part('body', true, [
      box(w - 0.03, h - 0.03, deep - 0.003, 0, 0, panel - (deep - 0.003) / 2),
      box(0.9 * w, 0.84 * h, d / 2, 0, 0, -d / 4), // the mount
    ]),
    part('aluminium', false, [
      new THREE.ExtrudeGeometry(ring(w - 2 * edge, h - 2 * edge, 0.012, bezel - 2 * edge), {
        depth: deep - 2 * edge,
        bevelThickness: edge,
        bevelSize: edge,
        bevelSegments: 1,
        curveSegments: 3,
      }).translate(0, 0, edge),
    ]),
  ];
};

export const THINGS_PROPS = {
  trolley,
  'desk-lamp': deskLamp,
  monitor,
  'wall-screen': wallScreen,
} satisfies Partial<Record<Prop, PropBuilder>>;
