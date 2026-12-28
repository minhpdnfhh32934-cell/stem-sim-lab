// The laws the moving decorations obey (ambient/): pure numbers, SI, no three.js. They are drawn
// from these functions; only the poles' field (needles.ts) and a throw's fall (throws.ts) are written
// a second time, in a shader, because each needle and each ball asks for its own.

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
 * How far the end ball that is out has swung (rad) `t` s after the first was let go: < 0 the first
 * one, > 0 the last, outwards each; half a period out and back, then the other one's turn. At rest
 * after the last swing.
 */
export function cradleSwing(t: number): number {
  const half = cradlePeriod() / 2;
  const s = t / half + 0.5; // let go at the top of its swing
  const k = Math.floor(s);
  if (k >= CRADLE.swings) return 0;
  const angle = CRADLE.release * CRADLE.keeps ** k * Math.sin(Math.PI * (s - k));
  return k % 2 === 0 ? -angle : angle;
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

/**
 * Joined vessels (Matter) let out through a tap at the bottom, then filled again: so slowly beside
 * the water's own way through the tube that it stands at one level in all of them at every moment.
 * What goes through the tap or comes from above is what the level's change takes:
 * dh/dt = Q/A(h), A all the vessels' widths together at that height (they are equally deep from
 * front to back). The tap by Torricelli, Q = `tap`·√(2g(h − h₀)); the filling steady. Both openings
 * are chosen to look right; the jets' widths are not to scale.
 */
export const VESSEL_FLOW = { tap: 0.115, tapY: 0.1, fill: 0.5, low: 0.62 } as const;

export const tapFlow = (h: number): number =>
  VESSEL_FLOW.tap * Math.sqrt(2 * G * Math.max(0, h - VESSEL_FLOW.tapY));

/** The level from `from` to `to` (m), `flow` (m²/s) in or out: at `t` s, and how long it takes. */
export function levelRun(
  width: (h: number) => number,
  flow: (h: number) => number,
  from: number,
  to: number,
): { readonly at: (t: number) => number; readonly lasts: number } {
  const STEPS = 200;
  const dh = (to - from) / STEPS;
  const times = [0];
  for (let i = 0; i < STEPS; i++) {
    const h = from + (i + 0.5) * dh; // half way through the step
    times.push((times[i] ?? 0) + (width(h) * Math.abs(dh)) / flow(h));
  }
  const lasts = times[STEPS] ?? 0;
  return {
    lasts,
    at(t) {
      if (t <= 0) return from;
      if (t >= lasts) return to;
      let i = 0;
      while ((times[i + 1] ?? lasts) < t) i++;
      const t0 = times[i] ?? 0;
      const t1 = times[i + 1] ?? 1;
      return from + (i + (t - t0) / (t1 - t0)) * dh;
    },
  };
}

/**
 * A train on the drawn roller coaster (Energy): pushed off at `push` from the highest point, then
 * its own way. `cars`: where each stands along the rail from the train's middle (m).
 * Assumed: no friction, no air; the wheels' turning is left out; as heavy in every car, so it is
 * the cars' mean height ȳ that counts: v² = push² + 2g(ȳ₀ − ȳ).
 */
export const COASTER: {
  readonly push: number;
  /** The middle's place on the rail at the push (m). */
  readonly start: number;
  readonly cars: readonly [ahead: number, middle: number, behind: number];
} = { push: 0.7, start: 0.42, cars: [0.27, 0, -0.27] };

/** A rail (its points: along, up; m), and when the train's middle is where on it. */
export interface CoasterRun {
  /** The place `s` m along the rail: [along, up, the rail's angle there]. */
  at(s: number): readonly [number, number, number];
  /** The way of the train's middle along the rail (m) `t` s after the push. */
  way(t: number): number;
  /** When the middle passes `s` (s). */
  when(s: number): number;
  /** The cars' mean height when the middle is at `s` (m). */
  height(s: number): number;
  /** The rail's length (m); the last car leaves its end after `lasts` s. */
  readonly length: number;
  readonly lasts: number;
}

export function coasterRun(rail: readonly (readonly [number, number])[]): CoasterRun {
  const way = [0];
  for (let i = 1; i < rail.length; i++) {
    const [a = [0, 0], b = [0, 0]] = [rail[i - 1], rail[i]];
    way.push((way[i - 1] ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = way[way.length - 1] ?? 0;
  /** `ys` at `x`, both growing with their index; straight on beyond the ends. */
  const between = (xs: readonly number[], ys: readonly number[], x: number): number => {
    let [lo, hi] = [0, xs.length - 1];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if ((xs[mid] ?? 0) <= x) lo = mid;
      else hi = mid;
    }
    const [x0 = 0, x1 = 1, y0 = 0, y1 = 0] = [xs[lo], xs[hi], ys[lo], ys[hi]];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  };
  const [xs, ys] = [rail.map((p) => p[0]), rail.map((p) => p[1])];
  const place = (s: number) => [between(way, xs, s), between(way, ys, s)] as const;
  const height = (s: number) =>
    COASTER.cars.reduce((sum, car) => sum + between(way, ys, s + car), 0) / COASTER.cars.length;
  // Step by step along the rail: over a short piece the acceleration is steady, so the time it
  // takes is its length over the mean of the speeds at its ends.
  const STEP = 0.01;
  const [ways, times] = [[COASTER.start], [0]];
  const top = height(COASTER.start);
  let v = COASTER.push;
  for (let s = COASTER.start; s < length - COASTER.cars[2];) {
    s += STEP;
    const next = Math.sqrt(Math.max(1e-4, COASTER.push ** 2 + 2 * G * (top - height(s))));
    ways.push(s);
    times.push((times[times.length - 1] ?? 0) + (2 * STEP) / (v + next));
    v = next;
  }
  const lasts = times[times.length - 1] ?? 0;
  return {
    at(s) {
      const [x, y] = place(s);
      const [[ax, ay], [bx, by]] = [place(s - 0.06), place(s + 0.06)];
      return [x, y, Math.atan2(by - ay, bx - ax)];
    },
    way: (t) => between(times, ways, Math.min(Math.max(0, t), lasts)),
    when: (s) => between(ways, times, s),
    height,
    length,
    lasts,
  };
}
