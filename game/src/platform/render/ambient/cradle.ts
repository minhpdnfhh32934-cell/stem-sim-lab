import * as THREE from 'three';
import { box, rod, sphere } from '../props/parts';
import { CRADLE, cradleS, cradleSwing } from './laws';
import { CORDED, type Law, lawPiece, piece, TURN } from './lawPiece';

// Dynamics: a Newton's cradle under the ceiling (laws.ts CRADLE). One ball in, one ball out.

/** The row's middle: from the room's west wall, its floor, its north wall (m); the rails' height. */
const PLACE = { x: 9.05, y: 4.5, z: 7.25 } as const;
/** The two rails, either side of the row: each ball hangs from both and swings along them. */
const RAIL_Z = 0.36;
const RAIL_R = 0.022;
const PULL_S = 1.4;
const FRAME = '#4d5a66';
/** Added to a ball's kind for its cords. */
const CORD = 4;
const CORD_R = 0.005;

/** The end balls' angles (rad, + towards east) `t` s into a show, written into `out`. */
function swing(t: number, gain: number, out: THREE.Vector2): void {
  out.set(0, 0);
  if (t < 0) return;
  if (t < PULL_S) {
    out.x = -gain * CRADLE.release * THREE.MathUtils.smoothstep(t, 0, PULL_S);
    return;
  }
  const angle = gain * cradleSwing(t - PULL_S);
  if (angle < 0) out.x = angle;
  else out.y = angle;
}

const LAW: Law = {
  name: 'newton-cradle',
  isIn: (room) => room.zone === 'dynamics',
  build(room) {
    const [x0, y0, z0] = room.bounds.min;
    const [x, y, z] = [x0 + PLACE.x, y0 + PLACE.y, z0 + PLACE.z];
    const top = room.bounds.max[1];
    const half = CRADLE.count * CRADLE.ballR + 0.12;
    const at = (a: number, up: number, c: number) => new THREE.Vector3(x + a, up, z + c);
    const pieces: THREE.BufferGeometry[] = [];
    for (const side of [-RAIL_Z, RAIL_Z]) {
      pieces.push(piece(rod(RAIL_R, at(-half, y, side), at(half, y, side)), FRAME));
      for (const end of [-half, half]) {
        pieces.push(piece(rod(RAIL_R, at(end, y - RAIL_R, side), at(end, top, side)), FRAME));
      }
    }
    for (const end of [-half, half]) {
      pieces.push(piece(rod(RAIL_R, at(end, y, -RAIL_Z), at(end, y, RAIL_Z)), FRAME));
      pieces.push(piece(box(0.12, 0.02, 2 * RAIL_Z + 0.12, x + end, top - 0.01, z), FRAME));
    }
    for (let i = 0; i < CRADLE.count; i++) {
      const a = (i - (CRADLE.count - 1) / 2) * 2 * CRADLE.ballR;
      // The first (0) and the last (1) swing; the middle ones (2) pass the knock on, standing still.
      const kind = i === 0 ? 0 : i === CRADLE.count - 1 ? 1 : 2;
      const ball = at(a, y - CRADLE.cord, 0);
      const steel = sphere(CRADLE.ballR, ball.x, ball.y, ball.z, 32);
      pieces.push(piece(steel, '#D3DCE4', [kind, x + a, y]));
      const data = [kind + CORD, x + a, y] as const;
      for (const side of [-RAIL_Z, RAIL_Z]) {
        pieces.push(piece(rod(CORD_R, ball, at(a, y, side), 4), '#59636e', data));
      }
    }
    return pieces;
  },
  reach: [CRADLE.cord * Math.sin(CRADLE.release), 0, 0],
  uniforms: () => ({ uCradleEnds: { value: new THREE.Vector2() } }),
  head: `uniform vec2 uCradleEnds;\n${TURN}\n${CORDED}`,
  // The end balls about the rails: which end, its place along the row, the rails' height.
  move: /* glsl */ `
if ( aLaw.x >= 0.0 ) {
  float kind = mod( aLaw.x, ${CORD}.0 );
  vec2 p = at.xy, n = objectNormal.xy;
  turnAbout( p, n, aLaw.yz, kind < 0.5 ? uCradleEnds.x : kind < 1.5 ? uCradleEnds.y : 0.0 );
  metal = aLaw.x < ${CORD}.0 - 0.5 ? 1.0 : 0.0;
  at.xy = p;
  objectNormal.xy = n;
  if ( metal < 0.5 ) drawCord( at, vColor.rgb, objectNormal, ${CORD_R} );
}`,
  seconds: PULL_S + cradleS(),
  pose(u, t, gain) {
    swing(t, gain, u.uCradleEnds?.value as THREE.Vector2);
  },
  stillAt: PULL_S, // the first ball pulled aside
};

export const newtonsCradle = () => lawPiece(LAW);
