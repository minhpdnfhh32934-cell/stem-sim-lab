import * as THREE from 'three';
import { wallFrames } from '../dress/frame';
import { disc, drawnOn } from '../dress/zones/flat';
import { ANGLES, EVERY, flight, landing, mark, PLACE } from '../dress/zones/kinematics';
import { ZONE_COLORS } from '../zones';
import { G } from './laws';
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
/** Half the drawing's g (m/s²). */
const FALL = G / 2;
const LONGEST = Math.max(...ANGLES.map(landing));

/** A ball seen from the room, 3 mm deep and shaded as a round one: it passes behind the board there. */
function flatBall(r: number): THREE.BufferGeometry {
  const ball = dome(r, r, 16, 12).rotateY(-Math.PI / 2);
  const at = ball.getAttribute('position');
  for (let i = 0; i < at.count; i++) at.setZ(i, (at.getZ(i) * 0.003) / r);
  return ball;
}

const LAW: Law = {
  name: 'three-throws',
  isIn: (room) => room.zone === 'kinematics',
  build(room) {
    const frame = wallFrames(room).find((f) => f.wall === 'east');
    if (!frame) return [];
    const [a0, a1] = PLACE.along.map((a) => frame.span[0] + a) as [number, number];
    const place = drawnOn(frame, [a0, a1], PLACE.up, 0);
    const { line } = ZONE_COLORS.kinematics;
    return ANGLES.flatMap((degrees) => {
      const images: THREE.BufferGeometry[] = [];
      for (let t = EVERY; t < landing(degrees) - EVERY / 3; t += EVERY) {
        const [x, y] = flight(degrees, t);
        images.push(
          piece(place(disc(mark(x), y, 0.062, line, 10).translate(0, 0, 0.0162)), line, [1, t, 0]),
        );
      }
      const ball = flatBall(BALL_R).translate(mark(0), 0, 0.0165);
      // Its speed along and up (m/s): a second on, but for the fall.
      const [along, up] = flight(degrees, 1);
      return [...images, piece(place(ball), '#D9571E', [2, along, up + FALL])];
    });
  },
  reach: [0, 0.1, 0.75],
  uniforms: () => ({
    uThrow: { value: new THREE.Vector2(-10, 0) }, // the time since they left, how much is shown
  }),
  head: 'uniform vec2 uThrow;',
  // At rest all of it waits behind the wall: only the drawing is seen.
  move: /* glsl */ `
if ( aLaw.x > 1.5 ) {
  // As flight(), until it is down again.
  float t = clamp( uThrow.x, 0.0, aLaw.z / ${FALL} );
  at.zy += vec2( - aLaw.y, aLaw.z ) * t - vec2( 0.0, ${FALL} * t * t );
  if ( uThrow.y < 0.03 ) at.x += 0.1;
} else {
  float since = uThrow.x - aLaw.y;
  float lit = since < 0.0 ? 0.0 : uThrow.y * exp( - since / ${TAIL_S} );
  if ( lit < 0.05 ) at.x += 0.1;
  glow = 0.8 * lit;
}`,
  seconds: LEAD_S + LONGEST + STAY_S,
  pose(u, t, gain) {
    const thrown = t >= LEAD_S;
    (u.uThrow?.value as THREE.Vector2).set(thrown ? t - LEAD_S : -10, thrown ? gain : 0);
  },
  stillAt: -1, // the drawing itself
};

export const threeThrows = () => lawPiece(LAW);
