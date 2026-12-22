/**
 * One beat for every animation loop (#481). A 120–165 Hz screen offers two to three times the
 * frames a lesson needs, and drawing them all kept a processor core busy: the loops run at most
 * `MAX_FPS` times a second, all on the same frames, and not at all while the game covers the page.
 * A loop measures its step from the last frame it ran, so a simulation still advances by real time.
 * The same beat as the game's `FrameClock`.
 */
export const MAX_FPS = 60;
const INTERVAL_MS = 1000 / MAX_FPS;
/** Frame times jitter by a fraction of a millisecond: a frame that early is on time. */
const TOLERANCE_MS = 1;

const waiting = new Map<number, FrameRequestCallback>();
let ids = 0;
let raf = 0;
let running = false;
let last = -Infinity;
let next = -Infinity;
/** When the game was opened over the page (null: the page is seen), and for how long it was so far. */
let coveredAt: number | null = null;
let coveredMs = 0;

/**
 * `requestAnimationFrame` on the shared beat. A picture that a step of this beat asks for is drawn
 * in the same beat; nothing runs twice in one. The time given is `frameClock`'s.
 */
export function requestFrame(callback: FrameRequestCallback): number {
  waiting.set(++ids, callback);
  if (!running) arm();
  return ids;
}

export function cancelFrame(id: number): void {
  waiting.delete(id);
  if (!waiting.size) cancelAnimationFrame(raf);
}

/** `performance.now()` that stands still while the game covers the page: no loop sees a gap. */
export function frameClock(): number {
  return (coveredAt ?? performance.now()) - coveredMs;
}

export function pageCovered(): boolean {
  return coveredAt !== null;
}

/** The game was opened over the page (true) or closed. */
export function coverPage(on: boolean): void {
  if (on === pageCovered()) return;
  if (on) {
    coveredAt = performance.now();
    cancelAnimationFrame(raf);
  } else {
    coveredMs = performance.now() - frameClock();
    coveredAt = null;
    if (waiting.size) arm();
  }
}

function arm(): void {
  if (pageCovered()) return;
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(beat);
}

function beat(now: number): void {
  if (now < last) next = -Infinity; // another clock (tests)
  last = now;
  if (!waiting.size) return;
  if (now < next - TOLERANCE_MS) {
    arm();
    return;
  }
  // On the cap's own beat; after a pause it starts again from now, never a burst to catch up.
  next = now - next >= INTERVAL_MS ? now + INTERVAL_MS : next + INTERVAL_MS;
  const ran = new Set<FrameRequestCallback>();
  running = true;
  try {
    // First the steps, then the pictures they asked for.
    for (let pass = 0; pass < 2; pass++) {
      for (const [id, callback] of [...waiting]) {
        if (ran.has(callback) || !waiting.delete(id)) continue;
        ran.add(callback);
        callback(now - coveredMs);
      }
    }
  } finally {
    running = false;
    if (waiting.size) arm();
  }
}
