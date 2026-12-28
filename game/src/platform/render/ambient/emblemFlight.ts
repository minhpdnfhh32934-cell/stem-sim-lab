import * as THREE from 'three';
import { EMBLEM } from '../../ui/emblemShape';
import { sphere } from '../props/parts';
import { type Law, lawPiece, piece } from './lawPiece';

// The hub's emblem is a measured flight: every so often its strobe images and the ball light one
// after another along it, at the times the menu lights them (emblemShape.ts `strobes[].at`). Small
// balls laid inside the emblem's own, swelling out of them as they shine. The dial stands still.

/** The item the hub's emblem is (props/hub.ts `emblem` draws it). */
export const EMBLEM_ITEM = 'simlab-emblem';
/** The ball at the top of the flight lights half way through the sweep. */
const BALL_AT_S = 0.5;
const SWEEP_S = 1;
const AGAIN_S = 12;
const LEAD_S = 0.15;
/** How long an image shines on after its moment (s). */
const TAIL_S = 0.4;
/** A light's size within the emblem's ball while dark, and at its brightest (× the ball's radius). */
const [DARK, BRIGHT] = [0.85, 1.4];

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
    const images = [
      ...EMBLEM.strobes.map((image) => ({ ...image, color: '#e9f8ff' })),
      { ...EMBLEM.ball, at: BALL_AT_S, color: '#ffc46b' },
    ];
    const pieces: THREE.BufferGeometry[] = [];
    for (const { x, y, r, at, color } of images) {
      const a = (x - EMBLEM.size / 2) * s;
      const ball = () => sphere(r * s * DARK, a, y0 + side - y * s, 0, 16);
      // The two crossed copies share the ball, on their common axis.
      for (const turn of a === 0 ? [0] : [0, Math.PI / 2]) {
        const placedBall = ball()
          .rotateY(turn + (placed?.rotationY ?? 0))
          .translate(x0, 0, z0);
        pieces.push(piece(placedBall, color, [1, at, r * s * (BRIGHT - DARK)]));
      }
    }
    return pieces;
  },
  reach: [0.1, 0.1, 0.1],
  uniforms: () => ({ uFlight: { value: new THREE.Vector2(-10, 0) } }), // the sweep's time, its strength
  head: 'uniform vec2 uFlight;',
  move: /* glsl */ `
float since = uFlight.x - aLaw.y;
float lit = uFlight.y * smoothstep( - 0.12, 0.0, since ) * exp( - max( since, 0.0 ) / ${TAIL_S} );
at += objectNormal * aLaw.z * lit;
glow = lit;`,
  seconds: LEAD_S + SWEEP_S + 4 * TAIL_S,
  againS: AGAIN_S,
  hidden: true,
  pose(u, t, gain) {
    (u.uFlight?.value as THREE.Vector2).set(t < 0 ? -10 : t - LEAD_S, t < 0 ? 0 : gain);
  },
  stillAt: -1,
};

export const emblemFlight = () => lawPiece(LAW);
