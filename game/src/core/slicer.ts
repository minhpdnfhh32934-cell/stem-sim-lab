/**
 * Long work cut into slices with a frame between them (2026-12-13, N11 loading). `tick()` before
 * each piece of work lets a frame through (`pause`) once the slice's time is up, else resolves at
 * once. A slice takes `share` of the time, the frames between the rest: it is that share of the
 * last pause's length (share / (1 − share) times it), within `minMs`…`maxMs`. A world entry's
 * build was one task of ~0.6 s on the RTX 5070 laptop and ~2.3 s with the CPU slowed 4×; cut
 * into slices of a fixed 40 ms, the frames between them (~50 ms each with the CPU slowed 4×)
 * made it twice as long there.
 */
export class Slicer {
  private since: number;
  private slice: number;
  /** Frames let through so far. */
  pauses = 0;

  constructor(
    private readonly minMs: number,
    private readonly pause: () => Promise<void>,
    private readonly options: {
      share?: number;
      maxMs?: number;
      now?: () => number;
    } = {},
  ) {
    this.slice = minMs;
    this.since = this.now();
  }

  /** Whether the next `tick()` lets a frame through. */
  get due(): boolean {
    return this.now() - this.since >= this.slice;
  }

  async tick(): Promise<void> {
    if (!this.due) return;
    const paused = this.now();
    await this.pause();
    this.pauses++;
    this.since = this.now();
    this.slice = sliceAfter(this.since - paused, this.minMs, this.options);
  }

  private now(): number {
    return this.options.now?.() ?? performance.now();
  }
}

/**
 * The slice that follows a pause of `pauseMs`: `share` of the whole (the slice and the pause), within
 * `minMs`…`maxMs`.
 */
export function sliceAfter(
  pauseMs: number,
  minMs: number,
  { share = 0.75, maxMs = 600 }: { share?: number; maxMs?: number } = {},
): number {
  return Math.min(maxMs, Math.max(minMs, (pauseMs * share) / (1 - share)));
}
