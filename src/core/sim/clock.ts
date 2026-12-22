/**
 * Fixed-timestep accumulator (Gaffer on Games, "Fix Your Timestep!").
 *
 * Physics always advances in steps of exactly `dt`; rendering interpolates between the
 * last two states with `alpha`. The "spiral of death" (each slow frame demanding more steps,
 * making the next frame slower) is stopped by the runner's time budget (`EngineRunner.budgetMs`),
 * which drops what it cannot simulate and reports it, so the UI can show honest slow motion
 * (e.g. "×0,25") instead of silently losing accuracy. No cap on the number of steps: one made
 * ×1000 slower than chosen on a computer that had the time (#481).
 */
export interface ClockAdvance {
  /** Number of fixed steps to run this frame. */
  steps: number;
  /** Interpolation factor in [0, 1) between the previous and current state. */
  alpha: number;
}

export class FixedStepClock {
  private accumulator = 0;

  constructor(public dt = 1 / 240) {
    if (!(dt > 0)) throw new RangeError('dt must be positive');
  }

  /** `frameSeconds` is real elapsed time; `speed` the playback factor (×0.1 … ×4). */
  advance(frameSeconds: number, speed = 1): ClockAdvance {
    // Clamp huge gaps (tab hidden, debugger) so we never try to catch up minutes of time.
    const wanted = Math.min(Math.max(frameSeconds, 0), 0.25) * speed;
    this.accumulator += wanted;
    const steps = Math.floor(this.accumulator / this.dt + 1e-9);
    this.accumulator = Math.max(0, this.accumulator - steps * this.dt);
    return { steps, alpha: this.accumulator / this.dt };
  }

  reset(): void {
    this.accumulator = 0;
  }
}
