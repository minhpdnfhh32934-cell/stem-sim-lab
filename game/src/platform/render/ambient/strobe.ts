import * as THREE from 'three';
import { ZONE_COLORS } from '../zones';
import { BOUNCE, bounceHeight } from './laws';
import { ribbon } from '../dress/zones/flat';
import { dome, type Law, lawPiece, piece } from './lawPiece';

// Kinematics: a stroboscopic photograph of a bouncing ball along the west wall, over the shelves
// (laws.ts BOUNCE). The images are equally spaced along it, closer together in height the slower the
// ball: a light runs through them as the ball did, in real time.

/** The first image, from the room's north wall, and the floor line, from its floor (m). */
const FROM_Z = 24.25;
const LINE_Y = 3.6;
const BALL_R = 0.09;
/** How long an image shines on after the light has passed it (s). */
const TAIL_S = 0.45;
const LEAD_S = 0.2;
const LAST_S = (BOUNCE.images - 1) * BOUNCE.everyS;
/** The light's whole way (s): the throws on the other wall follow it (throws.ts). */
export const STROBE_S = LEAD_S + LAST_S + 3 * TAIL_S;

/** The path through the images: pale, never lit. */
const PATH = [0, 0, 0] as const;
/** How much an image grows as the light meets it (× its size). */
const SWELL = 0.45;

const LAW: Law = {
  name: 'strobe-photograph',
  isIn: (room) => room.zone === 'kinematics',
  build(room) {
    const [x, y0, z0] = room.bounds.min;
    const [y, z] = [y0 + LINE_Y, z0 + FROM_Z];
    const long = BOUNCE.along * LAST_S + 2 * BALL_R;
    const { line } = ZONE_COLORS.kinematics;
    const pieces = [
      piece(
        new THREE.BoxGeometry(0.008, 0.02, long).translate(
          x + 0.018,
          y - 0.01,
          z - long / 2 + BALL_R,
        ),
        line,
      ),
    ];
    const path = Array.from({ length: 4 * BOUNCE.images - 3 }, (_, i): [number, number] => {
      const t = (i * BOUNCE.everyS) / 4;
      return [BOUNCE.along * t, bounceHeight(t)];
    });
    // Drawn along +x facing +z: turned to run north along the west wall.
    const drawn = ribbon(path, 0.014, line)
      .rotateY(Math.PI / 2)
      .translate(x + 0.0165, y + BALL_R, z);
    pieces.push(piece(drawn, line, PATH));
    for (let i = 0; i < BOUNCE.images; i++) {
      const t = i * BOUNCE.everyS;
      // A low dome on the wall: the half ball that faces the room, pressed flat.
      const image = dome(BALL_R, 0.03, 10, 7).translate(
        x + 0.013,
        y + BALL_R + bounceHeight(t),
        z - BOUNCE.along * t,
      );
      pieces.push(piece(image, line, [1, t, 0]));
    }
    return pieces;
  },
  reach: [0, SWELL * BALL_R, SWELL * BALL_R],
  uniforms: () => ({ uStrobe: { value: new THREE.Vector2(-10, 0) } }), // the light's time, its strength
  head: 'uniform vec2 uStrobe;',
  // An image rests a little paler than its light; the path between them is a faint line.
  move: /* glsl */ `
if ( aLaw.x == 0.0 ) vColor.rgb = mix( vec3( 0.84, 0.88, 0.91 ), vColor.rgb, 0.45 );
if ( aLaw.x > 0.0 ) {
  float since = uStrobe.x - aLaw.y;
  float lit = uStrobe.y * smoothstep( - 0.05, 0.0, since ) * exp( - max( since, 0.0 ) / ${TAIL_S} );
  vColor.rgb = mix( vec3( 0.84, 0.88, 0.91 ), vColor.rgb, 0.8 + 0.2 * lit );
  at.yz += objectNormal.yz * ${SWELL * BALL_R} * lit;
  glow = 0.9 * lit;
}`,
  seconds: STROBE_S,
  pose(u, t, gain) {
    (u.uStrobe?.value as THREE.Vector2).set(t < 0 ? -10 : t - LEAD_S, t < 0 ? 0 : gain);
  },
  stillAt: -1, // the photograph itself
};

export const strobePhotograph = () => lawPiece(LAW);
