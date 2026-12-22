import type { SimulationModel } from '../SimulationModel';

const Y = 0;
const V = 1;
const A = 2;
const CLOCK = 3;
const TIMER = 4;
const TIMED_SPEED = 5;

/** The steel ball's radius (m) when the run does not say (the tower's 50 mm ball). */
const BALL_RADIUS = 0.025;

/**
 * Phase N8d: whether the timer is started by the electromagnet and stopped by the ball cutting the
 * light gate's beam, as the hand set the tower up (each setup input absent: as it should be).
 * It is not when a lead is not plugged in (`magnetLead`, `gateLead` 0) or is plugged into the other
 * socket (−1: the timer would start when the ball lands and wait for a stop that has already
 * passed), or when the gate stands `gateOffset` m aside of the ball's path by the ball's radius or
 * more (the ball falls past the beam without touching it: a sphere of radius r at distance x from a
 * vertical line through its centre misses a beam at x ≥ r).
 */
export function timerWorks(inputs: Readonly<Record<string, number>>): boolean {
  return (
    (inputs.magnetLead ?? 1) === 1 &&
    (inputs.gateLead ?? 1) === 1 &&
    Math.abs(inputs.gateOffset ?? 0) < (inputs.ballRadius ?? BALL_RADIUS)
  );
}

/** What the timer shows and the speed it gives, from the clock: nothing (0) when it cannot time. */
function show(state: Float64Array, inputs: Readonly<Record<string, number>>): void {
  const works = timerWorks(inputs);
  state[TIMER] = works ? (state[CLOCK] ?? 0) : 0;
  state[TIMED_SPEED] = works ? (state[V] ?? 0) : 0;
}

/**
 * 1-D motion under constant gravity without air resistance; y is height above the ground (m),
 * v is vertical velocity (m/s, up positive). Constant acceleration makes the per-step update
 * exact, and ground contact is solved analytically inside the step, so results match the theory
 * t = (v0 + √(v0² + 2gh)) / g, v = −√(v0² + 2gh) to floating-point precision.
 *
 * Phase N8d, the tower as the hand set it up (setup inputs, each optional: absent, as it should
 * be): the ball falls the same whatever the timer is doing — `y`, `v` and `a` are the motion — but
 * the timer, started by the electromagnet and stopped by the light gate, shows `timer` (the fall
 * time) only if `timerWorks`; else it shows nothing (0), and gives no `timedSpeed` (the speed at
 * the gate, v on landing). The motion sensor's graphs and the theory are the ball's own.
 */
export const freeFallModel: SimulationModel = {
  id: 'kinematics.free-fall',
  // Setup inputs: `ballRadius`, `gateOffset`, `magnetLead`, `gateLead` (see `timerWorks`).
  inputs: ['height', 'gravity', 'initialVelocity'],
  variables: ['y', 'v', 'a', 'clock', 'timer', 'timedSpeed'],
  predictions: ['fallTime', 'impactVelocity'],

  init(inputs, state) {
    state.fill(0);
    state[Y] = inputs.height ?? 0;
    state[V] = inputs.initialVelocity ?? 0;
    state[A] = -(inputs.gravity ?? 0);
    show(state, inputs);
  },

  step(state, dt, inputs) {
    const y = state[Y] ?? 0;
    const v = state[V] ?? 0;
    const a = state[A] ?? 0;
    const yNext = y + v * dt + 0.5 * a * dt * dt;
    if (yNext > 0 || a >= 0) {
      state[Y] = yNext;
      state[V] = v + a * dt;
      state[CLOCK] = (state[CLOCK] ?? 0) + dt;
      show(state, inputs);
      return dt;
    }
    // Positive root of y + v·t + a·t²/2 = 0 with g = -a > 0.
    const g = -a;
    const contact = Math.min(dt, Math.max(0, (v + Math.sqrt(v * v + 2 * g * y)) / g));
    state[Y] = 0;
    state[V] = v + a * contact;
    state[CLOCK] = (state[CLOCK] ?? 0) + contact;
    show(state, inputs);
    return contact;
  },

  isComplete: (state) => (state[Y] ?? 0) <= 0,

  predict(inputs) {
    const h = inputs.height ?? 0;
    const g = inputs.gravity ?? 0;
    const v0 = inputs.initialVelocity ?? 0;
    const impact = Math.sqrt(v0 * v0 + 2 * g * h);
    return { fallTime: (v0 + impact) / g, impactVelocity: -impact };
  },
};
