import * as THREE from 'three';
import { wallFrames } from '../dress/frame';
import { band, drawnOn, mixed, type Point, ribbon, toned } from '../dress/zones/flat';
import { CORNICE } from '../dress/starship';
import { DEEP, LEVEL, PLACE, TOP, TUBE, VESSELS } from '../dress/zones/matter';
import { ZONE_COLORS } from '../zones';
import { G, levelRun, tapFlow, VESSEL_FLOW } from './laws';
import { type Law, lawPiece, piece } from './lawPiece';

// Matter: the joined vessels drawn on the east wall (dress/zones/matter.ts), let out and filled
// again (laws.ts `levelRun`). Whatever their shapes, the water sinks and rises at one level in all
// of them. It lies over the drawing and stands, at rest, exactly where the drawing's water does.

const LEAD_S = 1;
/** Between the tap's closing and the filling, and after it (s). */
const PAUSE_S = 0.9;
/** Off the wall (m): the empty glass, the water, its surface and the pipes; over the drawing. */
const [GLASS_D, WATER_D, LINE_D] = [0.0162, 0.0174, 0.0186];
/** Clear of the glass's drawn line on each side (m). */
const INSET = 0.012;
const SURFACE = 0.024;
/** The filling pipe over the first vessel, the tap at the tube's far end, the drain under it (m). */
const PIPE = { x: 0.62, y: TOP - 0.16 } as const;
const TAP = { x: 4.46, y: 0.02, drain: -0.24 } as const;
const JET = 0.034;

const { line, field, pale } = ZONE_COLORS.matter;
const widthAt = (y: number) => VESSELS.reduce((sum, { side }) => sum + side(y)[1] - side(y)[0], 0);
const OUT = levelRun(widthAt, tapFlow, LEVEL, VESSEL_FLOW.low);
const IN = levelRun(widthAt, () => VESSEL_FLOW.fill, VESSEL_FLOW.low, LEVEL);
const [CLOSED_S, FILL_S] = [LEAD_S + OUT.lasts, LEAD_S + OUT.lasts + PAUSE_S];
/** The water's fall from the filling pipe to the surface at `level` (s). */
const fallS = (level: number) => Math.sqrt((2 * (PIPE.y - level)) / G);
/** The level rises from when the first of it has come down to when the last has (s). */
const RISE_S = FILL_S + fallS(VESSEL_FLOW.low);
const FULL_S = RISE_S + IN.lasts;
const SHUT_S = FULL_S - fallS(LEVEL);

/** What the vertices are (`aLaw.x`): water, its surface, the filling jet, the tap's jet. */
const [WATER, TOPMOST, FILLING, TAPPED] = [1, 2, 3, 4];

/** The vessels' insides up to `top`, and the tube's, as close as the curves need. */
function insides(top: number): THREE.BufferGeometry[] {
  const [y0, n] = [TUBE[1] - INSET, Math.ceil((top - TUBE[1]) / 0.012)];
  const vessels = VESSELS.map(({ side }) =>
    band(
      Array.from({ length: n + 1 }, (_, i) => {
        const y = y0 + ((top - y0) * i) / n;
        return [side(y)[0] + INSET, side(y)[1] - INSET, y] as const;
      }),
      '#ffffff',
    ),
  );
  const [first, last] = [VESSELS[0], VESSELS[VESSELS.length - 1]];
  const [l, r] = [(first?.side(0)[0] ?? 0) + INSET, (last?.side(0)[1] ?? 0) - INSET];
  return [
    ...vessels,
    band(
      [TUBE[0] + INSET, y0].map((y) => [l, r, y] as const),
      '#ffffff',
    ),
  ];
}

/** A jet at `x`, its lower end (marked 0) and its upper (1) moved to where the water has got to. */
function jet(x: number, y: number, kind: number): THREE.BufferGeometry {
  const strip = piece(
    ribbon(
      [
        [x, y - 0.1],
        [x, y],
      ],
      JET,
      '#ffffff',
    ),
    '#ffffff',
    [kind, 0, 0],
  );
  const law = strip.getAttribute('aLaw');
  for (const i of [2, 3]) law.setY(i, 1);
  return strip;
}

const vec3 = (color: THREE.Color) =>
  `vec3( ${color
    .toArray()
    .map((c) => c.toFixed(5))
    .join(', ')} )`;
const water = mixed(toned(line, DEEP), pale);

/** The world's height of the drawing's y = 0, set as the piece is built. */
let ground = 0;
/** Where the end of a jet from `y` over `floor` is, `since` s after it left: it falls as anything does. */
const jetEnd = (y: number, floor: number, since: number) =>
  ground + Math.max(floor, y - (G * Math.max(0, since) ** 2) / 2);

export const LAW: Law = {
  name: 'joined-vessels',
  isIn: (room) => room.zone === 'matter',
  build(room) {
    const frame = wallFrames(room).find((f) => f.wall === 'east');
    if (!frame) return [];
    const along = PLACE.along.map((a) => frame.span[0] + a) as [number, number];
    ground = frame.floor + PLACE.up;
    // Out of the band under the ceiling (dress/starship.ts), as a real pipe would come.
    const ceiling = room.bounds.max[1] - room.bounds.min[1] - CORNICE - PLACE.up;
    const at = (d: number) => drawnOn(frame, along, PLACE.up, d);
    const [glass, inside, over] = [at(GLASS_D), at(WATER_D), at(LINE_D)];
    const drawn = (points: Point[], width: number) =>
      piece(over(ribbon(points, width, field)), field);
    return [
      ...insides(TOP).map((g) =>
        piece(glass(g), `#${mixed('#ffffff', pale)(0.42).getHexString()}`),
      ),
      ...insides(LEVEL + 0.02).map((g) => piece(inside(g), '#ffffff', [WATER, 0, 0])),
      ...insides(LEVEL + 0.02)
        .slice(0, -1)
        .map((g) => piece(over(g), line, [TOPMOST, 0, 0])),
      over(jet(PIPE.x, PIPE.y, FILLING)),
      over(jet(TAP.x, TAP.y, TAPPED)),
      // The filling pipe; the tap, its handle; the drain that takes the water away.
      drawn(
        [
          [PIPE.x, ceiling],
          [PIPE.x, PIPE.y],
        ],
        0.07,
      ),
      drawn(
        [
          [PIPE.x - 0.06, PIPE.y],
          [PIPE.x + 0.06, PIPE.y],
        ],
        0.03,
      ),
      drawn(
        [
          [4.19, 0.1],
          [TAP.x, 0.1],
          [TAP.x, TAP.y],
        ],
        0.06,
      ),
      drawn(
        [
          [4.33, 0.1],
          [4.33, 0.2],
        ],
        0.024,
      ),
      drawn(
        [
          [4.26, 0.2],
          [4.4, 0.2],
        ],
        0.03,
      ),
      drawn(
        [
          [TAP.x - 0.13, -0.14],
          [TAP.x - 0.07, TAP.drain],
          [TAP.x + 0.07, TAP.drain],
          [TAP.x + 0.13, -0.14],
        ],
        0.024,
      ),
      drawn(
        [
          [TAP.x, TAP.drain],
          [TAP.x, -0.39],
        ],
        0.06,
      ),
    ];
  },
  reach: [0, 0.17, 0], // all else stays where the vessels and the pipe are
  uniforms: () => ({
    uLevel: { value: 0 },
    uJets: { value: new THREE.Vector4() }, // from and to which height each jet reaches
  }),
  head: 'uniform float uLevel;\nuniform vec4 uJets;',
  // What lies over the level is pressed flat onto it; the colour is by the depth under it.
  move: /* glsl */ `
if ( aLaw.x > 2.5 ) {
  vec2 jet = aLaw.x < 3.5 ? uJets.xy : uJets.zw;
  at.y = aLaw.y < 0.5 ? jet.x : jet.y;
  vColor.rgb = ${vec3(water(0.55))};
} else if ( aLaw.x > 1.5 ) {
  at.y = clamp( at.y, uLevel - ${SURFACE / 2}, uLevel + ${SURFACE / 2} );
} else if ( aLaw.x > 0.5 ) {
  at.y = min( at.y, uLevel );
  float up = clamp( 1.0 - ( uLevel - at.y ) / ${LEVEL.toFixed(3)}, 0.0, 1.0 );
  vColor.rgb = mix( ${vec3(water(0))}, ${vec3(water(1))}, up );
}`,
  seconds: FULL_S + PAUSE_S,
  pose(u, t, gain) {
    const level = t < FILL_S ? OUT.at(t - LEAD_S) : IN.at(t - RISE_S);
    // Brought to rest: the level goes back where it stands, one in all of them still.
    const h = LEVEL + (level - LEVEL) * gain;
    if (u.uLevel) u.uLevel.value = ground + h;
    const jets = u.uJets?.value as THREE.Vector4;
    if (t < 0 || gain <= 0.5) jets.set(0, 0, 0, 0);
    else {
      // The lower end of each left as it was opened, the upper one as it was shut.
      jets.x = jetEnd(PIPE.y, h, t - FILL_S);
      jets.y = jetEnd(PIPE.y, h, t - SHUT_S);
      jets.z = jetEnd(TAP.y, TAP.drain, t - LEAD_S);
      jets.w = jetEnd(TAP.y, TAP.drain, t - CLOSED_S);
    }
  },
  stillAt: -1,
};

export const joinedVessels = () => lawPiece(LAW);
