import { Rk4 } from '@/core/ode/rk4';
import type { EngineInput, SimulationEngine } from '@/core/sim/engine';
import type { Params } from '../types';
import {
  BASKET_COURT,
  BASKET_RING_SCORING_MARGIN,
  BASKET_SHOT_DISTANCE,
  BASKETBALL,
} from './variants';
import { PS } from './engine';

/** Fixed runtime step; four RK4 substeps keep the quadratic-drag path stable. */
export const BASKET_DRAG_DT = 1 / 240;
export const BASKET_DRAG_SUBSTEPS = 4;

type Gap = (motion: Float64Array) => number;

const RADIUS = BASKETBALL.diameter / 2;
/** Under the net, just clear of it: a ball that scored has dropped through. */
export const BASKET_NET_END = BASKET_COURT.ringHeight - BASKET_COURT.netDrop - RADIUS;

/** Free space between the ball and an upright part, seen from the side (m). */
const uprightGap =
  (at: number, bottom: number, top: number, reach: number): Gap =>
  (motion) => {
    const y = motion[1] ?? 0;
    return Math.hypot((motion[0] ?? 0) - at, Math.max(bottom - y, 0, y - top)) - reach;
  };

const boardTop = BASKET_COURT.backboardBottom + BASKET_COURT.backboardHeight;
const ground: Gap = (motion) => motion[1] ?? 0;
const rim: Gap = (motion) => (motion[1] ?? 0) - BASKET_COURT.ringHeight;
const netEnd: Gap = (motion) => (motion[1] ?? 0) - BASKET_NET_END;
/** The front of the net, from the rim down to its lower end; a ball in the ring's plane meets it here. */
const NET = {
  x: BASKET_SHOT_DISTANCE - BASKET_COURT.ringInnerDiameter / 2,
  y: BASKET_COURT.ringHeight,
  dx: (BASKET_COURT.ringInnerDiameter / 2) * (1 - BASKET_COURT.netNarrowing),
  dy: -BASKET_COURT.netDrop,
};
const net: Gap = (motion) => {
  const x = (motion[0] ?? 0) - NET.x;
  const y = (motion[1] ?? 0) - NET.y;
  const along = (x * NET.dx + y * NET.dy) / (NET.dx ** 2 + NET.dy ** 2);
  const share = Math.min(1, Math.max(0, along));
  return Math.hypot(x - share * NET.dx, y - share * NET.dy) - RADIUS;
};
const COURT: readonly Gap[] = [
  uprightGap(
    BASKET_SHOT_DISTANCE + BASKET_COURT.backboardBehindRing - BASKET_COURT.backboardThickness / 2,
    BASKET_COURT.backboardBottom,
    boardTop,
    RADIUS,
  ),
  uprightGap(
    BASKET_SHOT_DISTANCE + BASKET_COURT.poleBehindRing,
    0,
    boardTop + BASKET_COURT.poleAboveBoard,
    RADIUS + BASKET_COURT.poleRadius,
  ),
  ground,
];

/**
 * Point-mass basketball under gravity and Fd = 1/2 rho Cd A |v| v. With `court: 1` the run ends
 * where the lesson's model does: a ball that scores loses its horizontal velocity to the net and
 * drops through it; any other ball stops where it meets the rim, the net, the board, the pole or the
 * ground.
 */
export class BasketDragEngine implements SimulationEngine<Params> {
  readonly id = 'phys.projectileDrag';
  readonly stateSize = 7;
  dt = BASKET_DRAG_DT;

  private readonly motion = new Float64Array(4);
  private readonly substepStart = new Float64Array(4);
  private readonly trial = new Float64Array(4);
  private readonly derivative = (_t: number, state: Float64Array, out: Float64Array): void => {
    const vx = state[2] ?? 0;
    const vy = state[3] ?? 0;
    const drag = this.dragPerMass * Math.hypot(vx, vy);
    out[0] = vx;
    out[1] = vy;
    out[2] = -drag * vx;
    out[3] = -this.g - drag * vy;
  };
  private readonly rk4 = new Rk4(this.derivative, 4);
  private t = 0;
  private g = 9.81;
  private dragPerMass = 0;
  private ax = 0;
  private ay = -9.81;
  private landed = false;
  private court = false;

  reset(p: Params): void {
    this.g = p.g ?? 9.81;
    const v0 = p.v0 ?? 0;
    const angle = p.angle ?? 0;
    const mass = p.m ?? BASKETBALL.mass;
    const dragScale = p.dragScale ?? 1;
    const radius = BASKETBALL.diameter / 2;
    const area = Math.PI * radius * radius;
    this.dragPerMass = (0.5 * BASKET_COURT.airDensity * BASKETBALL.cd * area * dragScale) / mass;
    this.motion[0] = 0;
    this.motion[1] = p.h0 ?? 0;
    this.motion[2] = v0 * Math.cos(angle);
    this.motion[3] = v0 * Math.sin(angle);
    this.court = (p.court ?? 0) > 0;
    this.t = 0;
    this.ax = -this.dragPerMass * Math.hypot(this.motion[2], this.motion[3]) * this.motion[2];
    this.ay =
      -this.g - this.dragPerMass * Math.hypot(this.motion[2], this.motion[3]) * this.motion[3];
    this.landed = false;
  }

  step(): void {
    if (this.landed) {
      this.t += this.dt;
      return;
    }
    const stepStart = this.t;
    const h = this.dt / BASKET_DRAG_SUBSTEPS;
    for (let i = 0; i < BASKET_DRAG_SUBSTEPS && !this.landed; i++) {
      let from = stepStart + i * h;
      let left = h;
      // A ball that enters the net goes on falling for the rest of the substep.
      while (left > 0) {
        this.substepStart.set(this.motion);
        this.rk4.step(from, this.motion, left);
        const gap = this.reached();
        if (!gap) break;
        let low = 0;
        let high = left;
        while (low !== high) {
          const middle = low + (high - low) / 2;
          if (middle === low || middle === high) break;
          this.trial.set(this.substepStart);
          this.rk4.step(from, this.trial, middle);
          if (gap(this.trial) > 0) low = middle;
          else high = middle;
        }
        this.motion.set(this.substepStart);
        this.rk4.step(from, this.motion, high);
        from += high;
        left -= high;
        if (gap === rim && Math.abs(this.offset()) <= BASKET_RING_SCORING_MARGIN) {
          this.motion[2] = 0;
          continue;
        }
        if (gap === ground) this.motion[1] = 0;
        this.t = from;
        this.landed = true;
        break;
      }
    }
    if (!this.landed) this.t = stepStart + this.dt;
    const vx = this.motion[2] ?? 0;
    const vy = this.motion[3] ?? 0;
    const drag = this.dragPerMass * Math.hypot(vx, vy);
    this.ax = -drag * vx;
    this.ay = -this.g - drag * vy;
  }

  /** Horizontal distance of the ball from the middle of the ring (m). */
  private offset(): number {
    return (this.motion[0] ?? 0) - BASKET_SHOT_DISTANCE;
  }

  /** What the ball met during the last substep. */
  private reached(): Gap | null {
    const passed = (gap: Gap) => gap(this.substepStart) > 0 && gap(this.motion) <= 0;
    if (!this.court) return passed(ground) ? ground : null;
    // Only a ball in the net has no horizontal velocity (every shot is thrown forward).
    if (this.motion[2] === 0) return passed(netEnd) ? netEnd : null;
    if (passed(rim) && Math.abs(this.offset()) < BASKET_COURT.ringInnerDiameter / 2 + RADIUS)
      return rim;
    // Above the ring the rule at ring height decides, or a shot that scores would stop at the rim.
    if ((this.motion[1] ?? 0) <= BASKET_COURT.ringHeight && passed(net)) return net;
    return COURT.find(passed) ?? null;
  }

  time(): number {
    return this.t;
  }

  readState(out: Float64Array): void {
    out[PS.x] = this.motion[0] ?? 0;
    out[PS.y] = this.motion[1] ?? 0;
    out[PS.vx] = this.motion[2] ?? 0;
    out[PS.vy] = this.motion[3] ?? 0;
    out[PS.ax] = this.ax;
    out[PS.ay] = this.ay;
    out[PS.landed] = this.landed ? 1 : 0;
  }

  writeState(state: Float64Array, t: number): void {
    this.motion[0] = state[PS.x] ?? 0;
    this.motion[1] = state[PS.y] ?? 0;
    this.motion[2] = state[PS.vx] ?? 0;
    this.motion[3] = state[PS.vy] ?? 0;
    this.ax = state[PS.ax] ?? 0;
    this.ay = state[PS.ay] ?? -this.g;
    this.landed = (state[PS.landed] ?? 0) > 0.5;
    this.t = t;
  }

  input(msg: EngineInput): boolean {
    if (msg.kind === 'setParam' && msg.name === 'g') {
      this.g = msg.value;
      return true;
    }
    return false;
  }

  finished(): boolean {
    return this.landed;
  }
}
