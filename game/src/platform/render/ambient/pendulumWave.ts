import * as THREE from 'three';
import { box, rod, sphere } from '../props/parts';
import { ZONE_COLORS } from '../zones';
import { WAVE, waveAngle, waveLength } from './laws';
import { CORDED, type Law, lawPiece, piece, TURN } from './lawPiece';

// Waves: the pendulum wave under the ceiling (laws.ts WAVE). Pulled aside together, let go, they run
// through every wave there is between them and are in step again after a minute.

/** The beam's place in the room: from its west wall, its floor, its north wall (m). */
const BEAM = { x: 10.6, y: 4.55, z: 4.65 } as const;
const SPACING = 0.36;
const BALL_R = 0.085;
/** Added to a ball's number for its cords. */
const CORD = 100;
const CORD_R = 0.004;
/** Each hangs on two cords from this far either side, so it swings across the beam only. */
const SPREAD = 0.1;
const PULL_S = 1.4;
const SETTLE_S = 1.6;
const STEEL = '#8C98A4';
/** The balls' colours, from the slowest to the quickest: the topic's own to a deep blue. */
const COLORS = [ZONE_COLORS.waves.line, '#2456D6'] as const;

const LAW: Law = {
  name: 'pendulum-wave',
  isIn: (room) => room.zone === 'waves' && !room.dark,
  build(room) {
    const [x0, y0, z0] = room.bounds.min;
    const [x, y, z] = [x0 + BEAM.x, y0 + BEAM.y, z0 + BEAM.z];
    const top = room.bounds.max[1];
    const long = (WAVE.count - 1) * SPACING;
    const mid = x + long / 2;
    const pieces = [
      piece(box(long + 0.3, 0.08, 0.08, mid, y + 0.04, z), STEEL),
      ...[-1, 1].map((side) =>
        piece(
          rod(
            0.018,
            new THREE.Vector3(mid + (side * long) / 2, y + 0.06, z),
            new THREE.Vector3(mid + (side * long) / 2, top, z),
          ),
          STEEL,
        ),
      ),
    ];
    for (let n = 0; n < WAVE.count; n++) {
      const at = x + n * SPACING;
      const ball = new THREE.Vector3(at, y - waveLength(n), z);
      const color = new THREE.Color(COLORS[0]).lerpHSL(new THREE.Color(COLORS[1]), n / WAVE.count);
      const hex = `#${color.getHexString()}`;
      pieces.push(piece(sphere(BALL_R, ball.x, ball.y, ball.z, 22), hex, [n, y, z]));
      const data = [n + CORD, y, z] as const;
      for (const side of [-SPREAD, SPREAD]) {
        pieces.push(
          piece(rod(CORD_R, ball, new THREE.Vector3(at + side, y, z), 4), '#59636e', data),
        );
      }
    }
    return pieces;
  },
  reach: [0, 0, waveLength(0) * Math.sin(WAVE.amplitude)],
  uniforms: () => ({ uWaveAngles: { value: new Float32Array(WAVE.count) } }),
  head: `uniform float uWaveAngles[ ${WAVE.count} ];\n${TURN}\n${CORDED}`,
  // Each about the beam: its number, the beam's height and place across.
  move: /* glsl */ `
if ( aLaw.x >= 0.0 ) {
  vec2 p = at.zy, n = objectNormal.zy;
  metal = aLaw.x < ${CORD}.0 - 0.5 ? 1.0 : 0.0;
  turnAbout( p, n, aLaw.zy, uWaveAngles[ int( mod( aLaw.x, ${CORD}.0 ) + 0.5 ) ] );
  at.zy = p;
  objectNormal.zy = n;
  if ( metal < 0.5 ) drawCord( at, vColor.rgb, objectNormal, ${CORD_R} );
}`,
  seconds: PULL_S + WAVE.cycleS + SETTLE_S,
  pose(u, t, gain) {
    const angles = u.uWaveAngles?.value as Float32Array;
    // Pulled aside together, let go; in step again, all at the top, held there and let down.
    const after = t - PULL_S;
    const { smoothstep } = THREE.MathUtils;
    const share =
      after < 0 ? smoothstep(t, 0, PULL_S) : 1 - smoothstep(after - WAVE.cycleS, 0, SETTLE_S);
    const since = after > 0 && after < WAVE.cycleS ? after : 0;
    for (let n = 0; n < angles.length; n++) angles[n] = share * gain * waveAngle(n, since);
  },
  // One whole wave along the row: each 24° of its swing ahead of the one before.
  stillAt: PULL_S + WAVE.cycleS / WAVE.count,
};

export const pendulumWave = () => lawPiece(LAW);
