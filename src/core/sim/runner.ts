import { allFinite } from '../ode/types';
import { FixedStepClock } from './clock';
import type { EngineInput, SimulationEngine } from './engine';

export interface FrameStats {
  steps: number;
  /** Simulated seconds per real second actually achieved this frame. */
  effectiveSpeed: number;
  /** True when the substep cap or time budget forced slow motion. */
  throttled: boolean;
  /** Largest relative drift of any conserved quantity since reset (0 if none). */
  maxRelDrift: number;
  /** The user has dragged/thrown something: analytic answers no longer apply (§2.5). */
  intervened: boolean;
  finished: boolean;
  /** Milliseconds spent stepping this frame. */
  stepMs: number;
}

export interface Frame {
  t: number;
  /** Time represented by the interpolated `prev`/`curr` state shown to the learner. */
  renderTime: number;
  alpha: number;
  prev: Float64Array;
  curr: Float64Array;
  /** After a late frame: states passed on the way to `curr`, so a graph never cuts across them. */
  between?: { t: number; state: Float64Array }[];
  stats: FrameStats;
}

export type RunnerError = { code: 'nonFinite'; t: number } | { code: 'engine'; message: string };

/** Screen time between two states of `between`: what a frame at 60 Hz would have shown. */
const FRAME_SPACING = 1 / 60;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Drives an engine with a fixed-step clock, guards against NaN/Infinity, tracks
 * conserved quantities and enforces a per-frame time budget. Used identically inside
 * the Web Worker and in-process (tests, fallback).
 */
export class EngineRunner {
  readonly clock: FixedStepClock;
  private prev: Float64Array;
  private curr: Float64Array;
  /** Engine time of `prev` (equal to the current time after a reset, seek or recovery). */
  private prevT = 0;
  private lastGood: Float64Array;
  private lastGoodT = 0;
  private reference: Record<string, number> | undefined;
  private maxRelDrift = 0;
  private intervened = false;

  constructor(
    readonly engine: SimulationEngine,
    /** Max milliseconds of stepping per frame before slowing down (degradation ladder). */
    public budgetMs = 8,
  ) {
    this.clock = new FixedStepClock(engine.dt);
    this.prev = new Float64Array(engine.stateSize);
    this.curr = new Float64Array(engine.stateSize);
    this.lastGood = new Float64Array(engine.stateSize);
    this.captureInitial();
  }

  private captureInitial() {
    this.engine.readState(this.curr);
    this.prev.set(this.curr);
    this.prevT = this.engine.time();
    this.lastGood.set(this.curr);
    this.lastGoodT = this.engine.time();
    this.reference = this.engine.diagnostics?.().invariants;
    this.maxRelDrift = 0;
    this.intervened = false;
    this.clock.reset();
  }

  reset(params: unknown): void {
    this.engine.reset(params);
    this.clock.dt = this.engine.dt;
    this.captureInitial();
  }

  /** Jumps to a recorded state (scrubbing). Not an intervention: the state is on the path. */
  seek(state: Float64Array, t: number): void {
    this.engine.writeState(state, t);
    this.engine.readState(this.curr);
    this.prev.set(this.curr);
    this.prevT = this.engine.time();
    this.lastGood.set(this.curr);
    this.lastGoodT = t;
    this.clock.reset();
  }

  input(msg: EngineInput): void {
    if (this.engine.input?.(msg)) {
      this.intervened = true;
      // Energy is no longer conserved once the user adds work; restart the reference.
      this.reference = undefined;
    }
  }

  /**
   * Advances by one rendered frame, and by `extraSteps` engine steps (the Step button). Throws a
   * RunnerError-like object on NaN.
   */
  frame(frameSeconds: number, speed: number, paused = false, extraSteps = 0): Frame | RunnerError {
    const start = now();
    let steps = 0;
    let throttled = false;
    let simulated = 0;
    let alpha = 1;
    const between: { t: number; state: Float64Array }[] = [];
    const finishedBefore = this.engine.finished?.() ?? false;

    if (!paused && !finishedBefore) {
      const adv = this.clock.advance(frameSeconds, speed);
      const wanted = adv.steps + extraSteps;
      alpha = adv.alpha;
      const spacing = FRAME_SPACING * speed - 1e-12;
      let kept = this.engine.time();
      for (let i = 0; i < wanted; i++) {
        this.prev.set(this.curr);
        this.prevT = this.engine.time();
        if (this.prevT - kept >= spacing) {
          kept = this.prevT;
          between.push({ t: kept, state: Float64Array.from(this.prev) });
        }
        try {
          this.engine.step();
        } catch (e) {
          return { code: 'engine', message: e instanceof Error ? e.message : String(e) };
        }
        steps++;
        simulated += this.engine.dt;
        this.engine.readState(this.curr);
        if (!allFinite(this.curr)) {
          this.engine.writeState(this.lastGood, this.lastGoodT);
          this.engine.readState(this.curr);
          this.prev.set(this.curr);
          this.prevT = this.engine.time();
          this.clock.reset();
          return { code: 'nonFinite', t: this.lastGoodT };
        }
        if (this.engine.finished?.()) break;
        if (i >= extraSteps && now() - start > this.budgetMs && i < wanted - 1) {
          throttled = true;
          this.clock.reset();
          alpha = 1;
          break;
        }
      }
      // The state shown is the next sample: it needs its room too.
      if (this.engine.time() - kept < spacing) between.pop();
      if (steps > 0) {
        this.lastGood.set(this.curr);
        this.lastGoodT = this.engine.time();
      }
      this.trackDrift();
    }

    const finished = this.engine.finished?.() ?? false;
    const t = this.engine.time();
    const renderAlpha = finished || paused ? 1 : alpha;
    if (renderAlpha === 1) {
      // `curr` is what the learner sees now: the next frame must not draw an older state.
      this.prev.set(this.curr);
      this.prevT = t;
    }
    return {
      t,
      alpha: renderAlpha,
      renderTime: this.prevT + renderAlpha * (t - this.prevT),
      prev: Float64Array.from(this.prev),
      curr: Float64Array.from(this.curr),
      ...(between.length > 0 ? { between } : {}),
      stats: {
        steps,
        // Without throttling no simulated time is lost: the accumulator carries the remainder
        // to the next frame, so per-frame step counts (1, 2, 1, … on a 144 Hz screen) must not
        // be read as slow motion. Only dropped time slows the simulation down.
        effectiveSpeed: paused
          ? 0
          : !throttled
            ? speed
            : frameSeconds > 0
              ? simulated / Math.min(frameSeconds, 0.25)
              : 0,
        throttled,
        maxRelDrift: this.maxRelDrift,
        intervened: this.intervened,
        finished,
        stepMs: now() - start,
      },
    };
  }

  private trackDrift() {
    const ref = this.reference;
    const current = this.engine.diagnostics?.().invariants;
    if (!ref || !current) return;
    for (const [k, v0] of Object.entries(ref)) {
      const v = current[k];
      if (v === undefined) continue;
      const scale = Math.max(Math.abs(v0), 1e-12);
      this.maxRelDrift = Math.max(this.maxRelDrift, Math.abs(v - v0) / scale);
    }
  }
}

export function isRunnerError(x: Frame | RunnerError): x is RunnerError {
  return 'code' in x;
}
