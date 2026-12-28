import * as THREE from 'three';
import { EMBLEM } from '../../ui/emblemShape';
import { sphere } from '../props/parts';
import { type Law, lawPiece, piece } from './lawPiece';

// The hub's emblem is a measured flight: every so often its strobe images and the ball light one
// after another along it, at the times the menu lights them (emblemShape.ts `strobes[].at`), in the
// ball's own amber: it is seen to fly through them. Balls laid inside the emblem's own, swelling out
// of them as they shine and dropping back in once they are of their colour. The dial stands still.

/** The item the hub's emblem is (props/hub.ts `emblem` draws it). */
export const EMBLEM_ITEM = 'simlab-emblem';
/** The ball at the top of the flight lights half way through the sweep. */
const BALL_AT_S = 0.5;
const SWEEP_S = 1;
const AGAIN_S = 12;
const LEAD_S = 0.15;
/** How long an image shines on after its moment (s): three or four are lit at once. */
const TAIL_S = 0.55;
/**
 * A light's size (× the emblem's ball): hidden within it; the least it is seen at, never the ball's
 * own size, where the two surfaces would cut through each other; an image's and the ball's at the
 * brightest.
 */
const [DARK, LEAST, IMAGE, BALL] = [0.85, 1.04, 2.3, 1.75];
/** Below this share of its light it is of the emblem's colour, and gone. */
const OUT = 0.04;
/** The light's colour (linear), a little over what the lit room's white is, under High's bloom. */
const AMBER = new THREE.Color('#ff9a2e').multiplyScalar(1.35);

const LAW: Law = {
  name: 'emblem-flight',
  isIn: (room) => room.placements.some((p) => p.item === EMBLEM_ITEM),
  build(room, sizeOf) {
    const placed = room.placements.find((p) => p.item === EMBLEM_ITEM);
    const [w = 0, h = 0, d = 0] = sizeOf(EMBLEM_ITEM) ?? [];
    // As the emblem's builder: a square of the box's side standing on its bottom, y down.
    const side = Math.min(w, h, d);
    const s = side / EMBLEM.size;
    const [x0 = 0, y0 = 0, z0 = 0] = placed?.position ?? [];
    // Of the emblem's own colours (palette.ts emblem-pale, emblem-warm) until they are lit.
    const images = [
      ...EMBLEM.strobes.map((image) => ({ ...image, color: EMBLEM.colors.pale, swell: IMAGE })),
      { ...EMBLEM.ball, at: BALL_AT_S, color: EMBLEM.colors.warm, swell: BALL },
    ];
    const pieces: THREE.BufferGeometry[] = [];
    for (const { x, y, r, at, color, swell } of images) {
      const a = (x - EMBLEM.size / 2) * s;
      const ball = () => sphere(r * s * DARK, a, y0 + side - y * s, 0, 16);
      // The two crossed copies share the ball, on their common axis.
      for (const turn of a === 0 ? [0] : [0, Math.PI / 2]) {
        const placedBall = ball()
          .rotateY(turn + (placed?.rotationY ?? 0))
          .translate(x0, 0, z0);
        pieces.push(piece(placedBall, color, [swell, at, r * s]));
      }
    }
    return pieces;
  },
  reach: [0.16, 0.16, 0.16],
  uniforms: () => ({ uFlight: { value: new THREE.Vector2(-10, 0) } }), // the sweep's time, its strength
  head: 'uniform vec2 uFlight;',
  // Drawn by its glow alone, as the emblem's balls are (a surface so dark that no lamp shows on it).
  move: /* glsl */ `
float since = uFlight.x - aLaw.y;
float lit = uFlight.y * smoothstep( - 0.12, 0.0, since ) * exp( - max( since, 0.0 ) / ${TAIL_S} );
if ( lit > ${OUT} ) at += objectNormal * aLaw.z * ( mix( ${LEAST}, aLaw.x, lit ) - ${DARK} );
vColor.rgb = 0.01 * mix( vColor.rgb, vec3( ${AMBER.toArray().join(', ')} ), lit );
glow = 100.0;`,
  seconds: LEAD_S + SWEEP_S + 4 * TAIL_S,
  againS: AGAIN_S,
  hidden: true,
  pose(u, t, gain) {
    (u.uFlight?.value as THREE.Vector2).set(t < 0 ? -10 : t - LEAD_S, t < 0 ? 0 : gain);
  },
  stillAt: -1,
};

export const emblemFlight = () => lawPiece(LAW);
