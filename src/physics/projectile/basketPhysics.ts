import { dopri5 } from '@/core/ode/dopri5';
import { BasketDragEngine } from './basketDragEngine';
import { ProjectileEngine, PS } from './engine';
import type { ProjectileInput } from './analytic';
import {
  BASKET_COURT,
  BASKET_DRAG_CHECK_TOL,
  BASKET_RING_SCORING_MARGIN,
  BASKET_SHOT_DISTANCE,
  BASKET_SHOT_MAX_SPEED,
  BASKETBALL,
} from './variants';

export interface RingCrossing {
  time: number;
  x: number;
  vx: number;
  vy: number;
}

export interface BasketAnalysis {
  crossing: RingCrossing | null;
  maxHeight: number;
  scores: boolean;
  /** -1 short, 0 scores, +1 long; used by the POE engine. */
  outcome: -1 | 0 | 1;
  /** Signed miss in metres: negative is short, positive is long, and zero means the shot scored. */
  signedMiss: number;
}

export interface BasketTrajectoryPoint {
  x: number;
  y: number;
}

/** The solver looks this far (s): the longest flight of the sliders (g = 1 m/s²) takes 19 s. */
export const BASKET_FLIGHT_MAX = 20;

const dragPerMass = (mass: number, dragScale = 1) => {
  const radius = BASKETBALL.diameter / 2;
  const area = Math.PI * radius * radius;
  return (0.5 * BASKET_COURT.airDensity * BASKETBALL.cd * area * dragScale) / mass;
};

function integrateBasket(
  input: ProjectileInput,
  dragScale: number,
  options: { stopAtRing?: boolean } = {},
) {
  const k = dragPerMass(BASKETBALL.mass, dragScale);
  const derivative = (_t: number, state: Float64Array, out: Float64Array) => {
    const vx = state[2] ?? 0;
    const vy = state[3] ?? 0;
    const drag = k * Math.hypot(vx, vy);
    out[0] = vx;
    out[1] = vy;
    out[2] = -drag * vx;
    out[3] = -input.g - drag * vy;
  };
  const launch = [0, input.h0, input.v0 * Math.cos(input.angle), input.v0 * Math.sin(input.angle)];
  const ascent = dopri5(derivative, launch, 0, BASKET_FLIGHT_MAX, {
    rtol: 1e-11,
    atol: 1e-12,
    events: [
      { id: 'apex', g: (_t, state) => state[3] ?? 0, direction: -1, terminal: true },
      { id: 'ground', g: (_t, state) => state[1] ?? 0, direction: -1, terminal: true },
    ],
  });
  const apex = ascent.events.find((event) => event.id === 'apex');
  const apexHeight = apex?.y[1] ?? input.h0;
  const tangentTolerance =
    16 * Number.EPSILON * Math.max(Math.abs(apexHeight), BASKET_COURT.ringHeight, 1);
  const hasDownwardRingCrossing =
    apex === undefined || apexHeight - BASKET_COURT.ringHeight > tangentTolerance;
  const descentStart = apex?.t ?? ascent.t;
  const descentState = apex?.y ?? ascent.y;
  const descent = dopri5(derivative, descentState, descentStart, BASKET_FLIGHT_MAX, {
    rtol: 1e-11,
    atol: 1e-12,
    events: [
      ...(hasDownwardRingCrossing
        ? [
            {
              id: 'ring',
              g: (_t: number, state: Float64Array) => (state[1] ?? 0) - BASKET_COURT.ringHeight,
              direction: -1 as const,
              terminal: options.stopAtRing ?? false,
            },
          ]
        : []),
      { id: 'ground', g: (_t, state) => state[1] ?? 0, direction: -1, terminal: true },
    ],
  });
  const ring = descent.events.find((event) => event.id === 'ring');
  const ground = descent.events.find((event) => event.id === 'ground');
  return {
    crossing: ring
      ? {
          time: ring.t,
          x: ring.y[0] ?? 0,
          vx: ring.y[2] ?? 0,
          vy: ring.y[3] ?? 0,
        }
      : null,
    maxHeight: apexHeight,
    groundTime: ground?.t ?? descent.t,
    groundX: ground?.y[0] ?? descent.y[0] ?? 0,
  };
}

/** No-drag speed whose trajectory passes the rim centre; the ball may not be falling there yet. */
export function basketNoDragCenterSpeedCandidate(
  input: Omit<ProjectileInput, 'v0'>,
): number | null {
  const deltaHeight = BASKET_COURT.ringHeight - input.h0;
  const denominator = BASKET_SHOT_DISTANCE * Math.tan(input.angle) - deltaHeight;
  const cosine = Math.cos(input.angle);
  if (!(denominator > 0 && cosine > 0 && input.g > 0)) return null;
  return (BASKET_SHOT_DISTANCE / cosine) * Math.sqrt(input.g / (2 * denominator));
}

export function basketNoDragCenterSpeed(input: Omit<ProjectileInput, 'v0'>): number | null {
  const speed = basketNoDragCenterSpeedCandidate(input);
  if (speed === null) return null;
  const cosine = Math.cos(input.angle);
  const crossingTime = BASKET_SHOT_DISTANCE / (speed * cosine);
  return speed * Math.sin(input.angle) - input.g * crossingTime < 0 ? speed : null;
}

function classify(
  crossing: RingCrossing | null,
  maxHeight: number,
  groundX: number,
): BasketAnalysis {
  if (!crossing) {
    const outcome = groundX < BASKET_SHOT_DISTANCE ? -1 : 1;
    const distanceToScoringWindow =
      Math.hypot(groundX - BASKET_SHOT_DISTANCE, BASKET_COURT.ringHeight) -
      BASKET_RING_SCORING_MARGIN;
    return {
      crossing: null,
      maxHeight,
      scores: false,
      outcome,
      signedMiss: outcome * distanceToScoringWindow,
    };
  }
  const offset = crossing.x - BASKET_SHOT_DISTANCE;
  const scores = Math.abs(offset) <= BASKET_RING_SCORING_MARGIN;
  const outcome = scores ? 0 : offset < 0 ? -1 : 1;
  return {
    crossing,
    maxHeight,
    scores,
    outcome,
    signedMiss: scores ? 0 : outcome * (Math.abs(offset) - BASKET_RING_SCORING_MARGIN),
  };
}

/** Closed-form downward crossing and scoring rule for the no-drag variant. */
export function basketNoDragAnalysis(input: ProjectileInput): BasketAnalysis {
  const vx = input.v0 * Math.cos(input.angle);
  const vy = input.v0 * Math.sin(input.angle);
  const delta = BASKET_COURT.ringHeight - input.h0;
  const discriminant = vy * vy - 2 * input.g * delta;
  const tangentTolerance =
    16 * Number.EPSILON * Math.max(vy * vy, Math.abs(2 * input.g * delta), 1);
  const maxHeight = vy > 0 ? input.h0 + (vy * vy) / (2 * input.g) : input.h0;
  // A tangent touch at the apex is not a downward crossing, so require two distinct roots.
  if (discriminant <= tangentTolerance) {
    const groundTime = (vy + Math.sqrt(vy * vy + 2 * input.g * input.h0)) / input.g;
    return classify(null, maxHeight, vx * groundTime);
  }
  const time = (vy + Math.sqrt(discriminant)) / input.g;
  if (!(time > 0)) return classify(null, maxHeight, 0);
  const groundTime = (vy + Math.sqrt(vy * vy + 2 * input.g * input.h0)) / input.g;
  return classify({ time, x: vx * time, vx, vy: vy - input.g * time }, maxHeight, vx * groundTime);
}

/** When and where the shot reaches the ground, by the adaptive solver (checks the engine's landing). */
export function basketLanding(input: ProjectileInput, dragScale = 1): { t: number; x: number } {
  const { groundTime, groundX } = integrateBasket(input, dragScale);
  return { t: groundTime, x: groundX };
}

/** Adaptive event solution used for the Science Card's independent check and the drag variant. */
export function basketDopriAnalysis(
  input: ProjectileInput,
  dragScale = 1,
  stopAtRing = false,
): BasketAnalysis {
  const integrated = integrateBasket(input, dragScale, { stopAtRing });
  return classify(integrated.crossing, integrated.maxHeight, integrated.groundX);
}

export interface BasketRun {
  /** The ball centre, equal times apart; the last point is where the run ends. */
  path: readonly BasketTrajectoryPoint[];
  end: { t: number; x: number; y: number; vy: number };
}

/** Kept per drag scale, because the pictures ask for both paths on every frame. */
const runs = new Map<number, { key: string; run: BasketRun }>();

/** The whole run of the lesson's engine: through the net, or up to what the ball meets. */
export function basketRun(input: ProjectileInput, dragScale: 0 | 1): BasketRun {
  const key = `${input.v0}/${input.angle}/${input.h0}/${input.g}`;
  const kept = runs.get(dragScale);
  if (kept?.key === key) return kept.run;
  const engine = new BasketDragEngine();
  engine.reset({ ...input, m: BASKETBALL.mass, dragScale, court: 1 });
  const state = new Float64Array(engine.stateSize);
  const path: BasketTrajectoryPoint[] = [{ x: 0, y: input.h0 }];
  // Every third step, 80 points a second. The longest flight of the sliders (g = 1 m/s²) is 19 s.
  for (let i = 1; i <= 240 * 40 && !engine.finished(); i++) {
    engine.step();
    if (i % 3 !== 0 && !engine.finished()) continue;
    engine.readState(state);
    path.push({ x: state[PS.x] ?? 0, y: state[PS.y] ?? 0 });
  }
  const end = {
    t: engine.time(),
    x: state[PS.x] ?? 0,
    y: state[PS.y] ?? 0,
    vy: state[PS.vy] ?? 0,
  };
  const run = { path, end };
  runs.set(dragScale, { key, run });
  return run;
}

/**
 * The net, the board or the pole stops the ball before it comes down to rim height (or, too low for
 * that, to the ground): where it would cross, whether it scores and by how much it misses are then
 * those of a flight without them. (A ball stopped on the rim itself ends within rounding of the
 * crossing.)
 */
export function basketBlocked(
  input: ProjectileInput,
  { crossing }: Pick<BasketAnalysis, 'crossing'>,
  dragScale: 0 | 1,
): boolean {
  const { end } = basketRun(input, dragScale);
  return crossing ? end.t < crossing.time - 1e-6 : end.y > 0;
}

/** The fixed-step RK4 worker engine's downward ring crossing. */
export function basketRk4Analysis(input: ProjectileInput, dragScale = 1): BasketAnalysis {
  const engine = new BasketDragEngine();
  engine.reset({ ...input, m: BASKETBALL.mass, dragScale });
  const before = new Float64Array(engine.stateSize);
  const after = new Float64Array(engine.stateSize);
  let crossing: RingCrossing | null = null;
  let maxHeight = input.h0;
  let groundX = 0;
  engine.readState(before);
  for (let i = 0; i < 20_000 && !engine.finished(); i++) {
    const t0 = engine.time();
    const stepDuration = engine.dt;
    const y0 = before[PS.y] ?? 0;
    engine.step();
    engine.readState(after);
    const y1 = after[PS.y] ?? 0;
    if (y0 > 0 && y1 <= 0) groundX = after[PS.x] ?? 0;
    maxHeight = Math.max(maxHeight, y1);
    if (y0 > BASKET_COURT.ringHeight && y1 <= BASKET_COURT.ringHeight) {
      let low = 0;
      let high = engine.dt;
      const step = engine.dt;
      for (let j = 0; j < 32; j++) {
        const middle = (low + high) / 2;
        engine.writeState(before, t0);
        engine.dt = middle;
        engine.step();
        engine.readState(after);
        if ((after[PS.y] ?? 0) > BASKET_COURT.ringHeight) low = middle;
        else high = middle;
      }
      engine.writeState(before, t0);
      engine.dt = (low + high) / 2;
      engine.step();
      engine.readState(after);
      engine.dt = step;
      crossing = {
        time: engine.time(),
        x: after[PS.x] ?? 0,
        vx: after[PS.vx] ?? 0,
        vy: after[PS.vy] ?? 0,
      };
      break;
    }
    if (
      y0 <= BASKET_COURT.ringHeight &&
      y1 < BASKET_COURT.ringHeight &&
      (before[PS.vy] ?? 0) > 0 &&
      (after[PS.vy] ?? 0) < 0
    ) {
      const stepEnd = Float64Array.from(after);
      const atDuration = (duration: number) => {
        engine.writeState(before, t0);
        engine.dt = duration;
        engine.step();
        engine.readState(after);
        return after;
      };
      let apexLow = 0;
      let apexHigh = stepDuration;
      for (let j = 0; j < 32; j++) {
        const middle = (apexLow + apexHigh) / 2;
        if ((atDuration(middle)[PS.vy] ?? 0) > 0) apexLow = middle;
        else apexHigh = middle;
      }
      const apexTime = (apexLow + apexHigh) / 2;
      const apexState = atDuration(apexTime);
      maxHeight = Math.max(maxHeight, apexState[PS.y] ?? 0);
      const apexHeight = apexState[PS.y] ?? 0;
      const tangentTolerance =
        16 * Number.EPSILON * Math.max(Math.abs(apexHeight), BASKET_COURT.ringHeight, 1);
      if (apexHeight - BASKET_COURT.ringHeight > tangentTolerance) {
        let low = apexTime;
        let high = stepDuration;
        for (let j = 0; j < 32; j++) {
          const middle = (low + high) / 2;
          if ((atDuration(middle)[PS.y] ?? 0) > BASKET_COURT.ringHeight) low = middle;
          else high = middle;
        }
        const ringState = atDuration((low + high) / 2);
        crossing = {
          time: t0 + (low + high) / 2,
          x: ringState[PS.x] ?? 0,
          vx: ringState[PS.vx] ?? 0,
          vy: ringState[PS.vy] ?? 0,
        };
        engine.dt = stepDuration;
        break;
      }
      engine.dt = stepDuration;
      engine.writeState(stepEnd, t0 + stepDuration);
      after.set(stepEnd);
    }
    before.set(after);
  }
  return classify(crossing, maxHeight, groundX);
}

/** Exact event-localised crossing from the existing constant-acceleration worker engine. */
export function basketExactEngineAnalysis(input: ProjectileInput): BasketAnalysis {
  const engine = new ProjectileEngine();
  engine.reset({
    v0: input.v0,
    angle: input.angle,
    h0: input.h0,
    g: input.g,
  });
  const before = new Float64Array(engine.stateSize);
  const after = new Float64Array(engine.stateSize);
  let crossing: RingCrossing | null = null;
  let maxHeight = input.h0;
  let groundX = 0;
  engine.readState(before);
  for (let i = 0; i < 20_000 && !engine.finished(); i++) {
    const t0 = engine.time();
    engine.step();
    engine.readState(after);
    maxHeight = Math.max(maxHeight, after[PS.y] ?? 0);
    const y0 = before[PS.y] ?? 0;
    const y1 = after[PS.y] ?? 0;
    if (y0 > 0 && y1 <= 0) groundX = after[PS.x] ?? 0;
    if (y0 > BASKET_COURT.ringHeight && y1 <= BASKET_COURT.ringHeight) {
      const vy0 = before[PS.vy] ?? 0;
      const root =
        (vy0 + Math.sqrt(vy0 * vy0 + 2 * input.g * (y0 - BASKET_COURT.ringHeight))) / input.g;
      crossing = {
        time: t0 + root,
        x: (before[PS.x] ?? 0) + (before[PS.vx] ?? 0) * root,
        vx: before[PS.vx] ?? 0,
        vy: vy0 - input.g * root,
      };
      break;
    }
    before.set(after);
  }
  return classify(crossing, maxHeight, groundX);
}

const dragTargetCache = new Map<string, number | null>();

/** Bisection for the speed that centres the drag trajectory on the ring. */
export function basketDragCenterSpeed(input: Omit<ProjectileInput, 'v0'>): number | null {
  const key = `${input.angle}/${input.h0}/${input.g}`;
  const cached = dragTargetCache.get(key);
  if (cached !== undefined) return cached;
  const startSpeed = basketNoDragCenterSpeedCandidate(input);
  let high = BASKET_SHOT_MAX_SPEED;
  if (startSpeed === null || startSpeed > high) {
    dragTargetCache.set(key, null);
    return null;
  }
  let low = startSpeed;
  const crossingOffset = (speed: number) => {
    const result = basketDopriAnalysis({ ...input, v0: speed }, 1, true).crossing;
    return result ? result.x - BASKET_SHOT_DISTANCE : -BASKET_SHOT_DISTANCE;
  };
  const lowOffset = crossingOffset(low);
  const highOffset = crossingOffset(high);
  if (!(lowOffset <= 0 && highOffset >= 0)) {
    dragTargetCache.set(key, null);
    return null;
  }
  if (low === high) {
    dragTargetCache.set(key, low);
    return low;
  }
  for (let i = 0; i < 48; i++) {
    const middle = (low + high) / 2;
    if (crossingOffset(middle) < 0) low = middle;
    else high = middle;
  }
  const speed = (low + high) / 2;
  dragTargetCache.set(key, speed);
  return speed;
}

export function basketEngineCheckAgrees(
  a: BasketAnalysis,
  b: BasketAnalysis,
  tol?: number,
): boolean {
  if (a.crossing === null || b.crossing === null) return a.crossing === b.crossing;
  return (
    Math.abs(a.crossing.x - b.crossing.x) <= BASKET_DRAG_CHECK_TOL * Math.abs(a.crossing.x) &&
    (tol === undefined || Math.abs(a.crossing.x - b.crossing.x) <= tol)
  );
}
