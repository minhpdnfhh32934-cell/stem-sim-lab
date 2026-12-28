// The laws the moving decorations obey (ambient/): pure numbers, SI, no three.js. They are drawn
// from these functions; only the poles' field is written a second time, in the shader (needles.ts),
// because each needle asks it at its own place.

/** The Earth's gravity (m/s²), as the stations' own default. */
export const G = 9.81;

/**
 * A pendulum wave (Waves): 15 pendulums side by side, the n-th made to swing 26 + n times in 60 s.
 * Released together they drift apart into waves and are in step again after those 60 s. Assumed:
 * small swings (T = 2π√(L/g) whatever the amplitude; at 12° a real one is 0.3 % slower), a point
 * bob on massless cords, no air.
 */
export const WAVE = {
  count: 15,
  cycleS: 60,
  slowest: 26,
  amplitude: (12 * Math.PI) / 180,
} as const;

/** The n-th pendulum's period (s) and length (m): L = g(T/2π)². */
export const wavePeriod = (n: number): number => WAVE.cycleS / (WAVE.slowest + n);
export const waveLength = (n: number): number => G * (wavePeriod(n) / (2 * Math.PI)) ** 2;

/** The n-th pendulum's angle (rad) `t` s after all were let go at the amplitude. */
export const waveAngle = (n: number, t: number): number =>
  WAVE.amplitude * Math.cos((2 * Math.PI * t) / wavePeriod(n));

/**
 * Newton's cradle (Dynamics): five equal steel balls, the end ones swinging in turn. Assumed: the
 * whole momentum passes to the last ball in no time (equal masses, a chain of elastic knocks, the
 * middle balls stand still), small swings; the slow dying away is a fixed share lost at each knock,
 * chosen to look right, not measured.
 */
export const CRADLE = {
  count: 5,
  ballR: 0.15,
  /** From the rail to a ball's centre (m). */
  cord: 1.5,
  release: (28 * Math.PI) / 180,
  /** The share of a swing kept after a knock. */
  keeps: 0.9,
  swings: 30,
} as const;

export const cradlePeriod = (): number => 2 * Math.PI * Math.sqrt(CRADLE.cord / G);

/**
 * The end ball that is out `t` s after the first was let go, and its angle (rad, outwards ≥ 0): half
 * a period out and back, then the other one's turn. At rest after the last swing.
 */
export function cradleSwing(t: number): { readonly end: 0 | 1; readonly angle: number } {
  const half = cradlePeriod() / 2;
  const s = t / half + 0.5; // let go at the top of its swing
  const k = Math.floor(s);
  if (k >= CRADLE.swings) return { end: 0, angle: 0 };
  return {
    end: k % 2 === 0 ? 0 : 1,
    angle: CRADLE.release * CRADLE.keeps ** k * Math.sin(Math.PI * (s - k)),
  };
}

/** How long the cradle swings (s). */
export const cradleS = (): number => (CRADLE.swings - 0.5) * (cradlePeriod() / 2);

/**
 * A stroboscopic photograph of a bouncing ball (Kinematics): let fall from `drop`, carried along at
 * a steady speed, leaving the floor each time at 0.86 of the speed it met it with; one image every
 * 1/12 s. Assumed: no air, a bounce in no time.
 */
export const BOUNCE = { drop: 1.75, keeps: 0.86, along: 3.6, everyS: 1 / 12, images: 54 } as const;

/** The ball's height above where it bounces (m), `t` s after it was let go. */
export function bounceHeight(t: number): number {
  let fall = Math.sqrt((2 * BOUNCE.drop) / G);
  if (t < fall) return BOUNCE.drop - (G * t * t) / 2;
  let since = t - fall;
  let up = G * fall * BOUNCE.keeps;
  for (;;) {
    fall = (2 * up) / G; // the whole flight, up and down
    if (since < fall || fall < 1e-6) return Math.max(0, up * since - (G * since * since) / 2);
    since -= fall;
    up *= BOUNCE.keeps;
  }
}

/**
 * The direction (unit) at (x, y) of the field of a pole or charge + at `plus` and an equal and
 * opposite one at `minus`, in their plane: F ∝ r₁/r₁³ − r₂/r₂³. A magnet's needles turn along it
 * (north half forwards) and a positive test charge is pushed along it. Assumed: point poles; the
 * needles do not act on one another, and the Earth's own field is left out.
 */
export function poleField(
  x: number,
  y: number,
  plus: readonly [number, number],
  minus: readonly [number, number],
): readonly [number, number] {
  const [ax, ay] = [x - plus[0], y - plus[1]];
  const [bx, by] = [x - minus[0], y - minus[1]];
  const a = Math.hypot(ax, ay) ** 3;
  const b = Math.hypot(bx, by) ** 3;
  const [fx, fy] = [ax / a - bx / b, ay / a - by / b];
  const f = Math.hypot(fx, fy);
  return [fx / f, fy / f];
}
