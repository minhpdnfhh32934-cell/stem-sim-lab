/**
 * What the 3D view of "Chuyển động tròn đều" draws (pure, no three.js; tested against the model):
 * the circle laid in a horizontal plane (model x → world x, model y → world −z, so the world's up
 * is the axis of turning), the 2D picture's arrow scales: v is 0.45 r long, a_ht 0.4 r (the
 * arrows show directions; the magnitudes are in the Inspector, as in 2D), and the machine that
 * turns a body on a circle of this size.
 */
import { vectorScale } from '../render/draw';
import type { Circular } from './model';

export type Vec3 = [number, number, number];

/** A model point (x, y) of the turning plane in the world. */
export const toWorld = (x: number, y: number): Vec3 => [x, 0, -y];

export function circle3d(c: Circular) {
  const r = Math.max(c.r, 1e-3);
  return { r, kv: vectorScale(c.v, r, 0.45), ka: vectorScale(c.aC, r, 0.4) };
}

/**
 * The side it is seen from (world x, z), a little from the left: from the front, v points almost
 * straight away at the start. The digits of the dial and the plate of ω face it.
 */
export const SIDE = [-0.5, 1] as const;
export const YAW = Math.atan2(SIDE[0], SIDE[1]);

/** Height of the bench top (m). */
export const BENCH = 0.75;

/**
 * A turntable on the bench and a playground roundabout, both with a ball held by a cord, or a kart
 * held by the steel arm of a fairground ride. Largest radius of the first two (m).
 */
export type Machine = 'turntable' | 'roundabout' | 'ride';
export const LARGEST = { turntable: 0.5, roundabout: 2.5 } as const;
export const machineFor = (r: number): Machine =>
  r <= LARGEST.turntable ? 'turntable' : r <= LARGEST.roundabout ? 'roundabout' : 'ride';

/** Height of the dial's digits for the width of the ring they stand in: "330°" is 2.4 of them. */
export const digitsFor = (ring: number) => ring / 2.7;

const between = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Sizes of the drawn machine (m): an illustration around the model's circle. */
export function machine3d(r: number) {
  const machine = machineFor(r);
  /** Length of the kart. A radius from a problem goes far past the slider's 10 m: it grows too. */
  const kart = Math.max(0.9, 0.2 * r);
  /** Half the height of the ball, or of the kart's body over the ground. */
  const body = machine === 'ride' ? 0.24 * kart : between(0.085 * r, 0.011, 0.16);
  /** Upper face of the turning disc, or of the track. */
  const deck =
    machine === 'turntable'
      ? BENCH + between(0.3 * r, 0.06, 0.12)
      : machine === 'roundabout'
        ? between(0.16 * r, 0.14, 0.26)
        : 0.03;
  // Outside of the ride's lane: the strip with the angles, wide enough for its digits.
  const lane = 1.05 * r + Math.max(0.25, 0.025 * r);
  return {
    machine,
    body,
    deck,
    lane,
    /** Height of the turning plane: the centre of the body. */
    plane: deck + body,
    /** Edge of the turning disc and of the fixed dial around it (or of the track). */
    disc: 1.17 * r,
    dial: machine === 'ride' ? lane + 0.16 * r + 0.15 : 1.42 * r,
    kart,
  };
}
