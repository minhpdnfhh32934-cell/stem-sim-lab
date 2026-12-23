import type { SimulationModel } from '../SimulationModel';

const X = 0;
const Y = 1;
const VX = 2;
const VY = 3;
const SPEED = 4;
const TAPE = 5;
const DEG = Math.PI / 180;

/**
 * Phase N8d, what the tape as set up does (each absent: as it should be), as [input, default,
 * accepts, rule]: `tapeZero` how far past the launcher's foot the tape's 0 mark lies, along the
 * flight (m; the tape slid along its hook), `tapeSkew` how far the tape is turned off the line of
 * flight about its hook (°, either way). Both only change what the tape reads (`tape`), never the
 * flight.
 */
const SETUP: readonly (readonly [string, number, (value: number) => boolean, string])[] = [
  ['tapeZero', 0, Number.isFinite, 'a finite distance in m'],
  [
    'tapeSkew',
    0,
    (a) => Math.abs(a) < 90,
    'an angle between −90° and 90° (a tape across the flight reads nothing)',
  ],
];

/** A setup input's value, its default when absent; refused with its reason when not accepted. */
function setup(inputs: Readonly<Record<string, number>>, id: string): number {
  const entry = SETUP.find((e) => e[0] === id);
  if (!entry) throw new Error(`Projectile setup input "${id}" is unknown`);
  const [, fallback, accepts, rule] = entry;
  const value = inputs[id] ?? fallback;
  if (!accepts(value)) throw new Error(`Projectile input "${id}" must be ${rule}, got ${value}`);
  return value;
}

/**
 * What the tape reads when the ball is x from the launch point along the flight: the distance
 * from its own 0 mark (`tapeZero` past the foot) projected on the tape's line (turned `tapeSkew`
 * off the flight): (x − tapeZero)·cos(tapeSkew). The ball's lateral offset from the tape's line is
 * not modelled (the tape is read where the ball's mark meets it).
 */
const tapeReading = (x: number, inputs: Readonly<Record<string, number>>) =>
  (x - setup(inputs, 'tapeZero')) * Math.cos(setup(inputs, 'tapeSkew') * DEG);

/** Time until a body at height h ≥ 0 moving up at vy lands on y = 0 under gravity g > 0. */
const timeToLand = (vy: number, g: number, h: number) => (vy + Math.sqrt(vy * vy + 2 * g * h)) / g;

/**
 * 2-D projectile motion under constant gravity without air resistance. `x` is the horizontal
 * distance from the launch point along the launch direction and `y` the height of the ball's
 * lowest point above the floor (m); `vx`, `vy` in m/s, up positive. Inputs: `velocity` v₀ (m/s),
 * `angle` θ above the horizontal (degrees), `gravity` g (m/s²), `height` h — the launch height
 * above the floor (m; 0 gives the textbook same-height case).
 *
 * Constant acceleration makes each step exact, and floor contact is solved inside the step, so
 * the measured flight time, range and impact speed equal the theory to floating-point
 * precision; the measured maximum height is the highest stepped state, at most g·dt²/8 below
 * the true apex.
 */
export const projectileModel: SimulationModel = {
  id: 'kinematics.projectile',
  inputs: ['velocity', 'angle', 'gravity', 'height', 'tapeZero', 'tapeSkew'],
  variables: ['x', 'y', 'vx', 'vy', 'speed', 'tape'],
  predictions: ['flightTime', 'range', 'maxHeight', 'impactSpeed'],

  init(inputs, state) {
    state[TAPE] = tapeReading(0, inputs);
    const v = inputs.velocity ?? 0;
    const theta = (inputs.angle ?? 0) * DEG;
    state[X] = 0;
    state[Y] = inputs.height ?? 0;
    state[VX] = v * Math.cos(theta);
    state[VY] = v * Math.sin(theta);
    state[SPEED] = v;
  },

  step(state, dt, inputs) {
    const g = inputs.gravity ?? 0;
    const y = state[Y] ?? 0;
    const vx = state[VX] ?? 0;
    const vy = state[VY] ?? 0;
    const yNext = y + vy * dt - 0.5 * g * dt * dt;
    let t = dt;
    if (yNext > 0 || g <= 0) {
      state[Y] = yNext;
    } else {
      t = Math.min(dt, Math.max(0, timeToLand(vy, g, y))); // lands within this step
      state[Y] = 0;
    }
    state[X] = (state[X] ?? 0) + vx * t;
    state[VY] = vy - g * t;
    state[TAPE] = tapeReading(state[X], inputs);
    state[SPEED] = Math.hypot(vx, vy - g * t);
    return t;
  },

  // On the floor and not rising: landed (also covers a horizontal launch from the floor).
  isComplete: (state) => (state[Y] ?? 0) <= 0 && (state[VY] ?? 0) <= 0,

  predict(inputs) {
    const v = inputs.velocity ?? 0;
    const theta = (inputs.angle ?? 0) * DEG;
    const g = inputs.gravity ?? 0;
    const h = inputs.height ?? 0;
    const vx = v * Math.cos(theta);
    const vy = v * Math.sin(theta);
    const flightTime = timeToLand(vy, g, h);
    return {
      flightTime,
      range: vx * flightTime,
      maxHeight: h + (vy > 0 ? (vy * vy) / (2 * g) : 0),
      impactSpeed: Math.sqrt(v * v + 2 * g * h),
    };
  },
};
