import * as THREE from 'three';
import { wallFrames } from '../dress/frame';
import { disc, drawnOn } from '../dress/zones/flat';
import { ANGLES, EVERY, flight, landing, mark, PLACE } from '../dress/zones/kinematics';
import { ZONE_COLORS } from '../zones';
import { dome, type Law, lawPiece, piece } from './lawPiece';
import { STROBE_S } from './strobe';

// Kinematics: the three throws drawn on the east wall (dress/zones/kinematics.ts), thrown. When the
// light has run down the photograph on the other wall, three balls leave together at one speed, in
// real time: 30° comes down first, 60° last and at the same place, 45° goes furthest.

const LEAD_S = STROBE_S + 0.4;
/** How long an image shines on after its ball has passed (s), and the balls stay where they fell. */
const TAIL_S = 0.5;
const STAY_S = 2.2;
const BALL_R = 0.09;
const LONGEST = Math.max(...ANGLES.map(landing));

/** A ball seen from the room, 3 mm deep and shaded as a round one: it passes behind the board there. */
function flatBall(r: number): THREE.BufferGeometry {
  const ball = dome(r, r, 16, 12).rotateY(-Math.PI / 2);
  const at = ball.getAttribute('position');
  for (let i = 0; i < at.count; i++) at.setZ(i, (at.getZ(i) * 0.003) / r);
  return ball;
}

/** The world's (z, y) where all three are thrown, set as the piece is built. */
const origin = new THREE.Vector2();

const LAW: Law = {
  name: 'three-throws',
  isIn: (room) => room.zone === 'kinematics',
  build(room) {
    const frame = wallFrames(room).find((f) => f.wall === 'east');
    if (!frame) return [];
    const [a0, a1] = PLACE.along.map((a) => frame.span[0] + a) as [number, number];
    const place = drawnOn(frame, [a0, a1], PLACE.up, 0);
    origin.set(a0 + mark(0), frame.floor + PLACE.up);
    const { line } = ZONE_COLORS.kinematics;
    return ANGLES.flatMap((degrees, i) => {
      const images: THREE.BufferGeometry[] = [];
      for (let t = EVERY; t < landing(degrees) - EVERY / 3; t += EVERY) {
        const [x, y] = flight(degrees, t);
        images.push(
          piece(place(disc(mark(x), y, 0.062, line, 10).translate(0, 0, 0.0162)), line, [1, t, 0]),
        );
      }
      const ball = flatBall(BALL_R).translate(mark(0), 0, 0.0165);
      return [...images, piece(place(ball), '#D9571E', [2, i, 0])];
    });
  },
  reach: [0, 0.1, 0.75],
  uniforms: () => ({
    uThrown: { value: new Float32Array(ANGLES.length * 2) }, // each ball's way (z, y)
    uThrow: { value: new THREE.Vector2(-10, 0) }, // the time since they left, how much is shown
  }),
  head: `uniform vec2 uThrown[ ${ANGLES.length} ];\nuniform vec2 uThrow;`,
  // At rest all of it waits behind the wall: only the drawing is seen.
  move: /* glsl */ `
if ( aLaw.x > 1.5 ) {
  at.zy += uThrown[ int( aLaw.y + 0.5 ) ];
  if ( uThrow.y < 0.03 ) at.x += 0.1;
} else {
  float since = uThrow.x - aLaw.y;
  float lit = since < 0.0 ? 0.0 : uThrow.y * exp( - since / ${TAIL_S} );
  if ( lit < 0.05 ) at.x += 0.1;
  glow = 0.8 * lit;
}`,
  seconds: LEAD_S + LONGEST + STAY_S,
  pose(u, t, gain) {
    const thrown = u.uThrown?.value as Float32Array;
    const since = Math.max(0, t - LEAD_S);
    ANGLES.forEach((degrees, i) => {
      const [x, y] = flight(degrees, Math.min(since, landing(degrees)));
      thrown[2 * i] = -x;
      thrown[2 * i + 1] = y;
    });
    (u.uThrow?.value as THREE.Vector2).set(t < LEAD_S ? -10 : since, t < LEAD_S ? 0 : gain);
  },
  stillAt: -1, // the drawing itself
};

export const threeThrows = () => lawPiece(LAW);
