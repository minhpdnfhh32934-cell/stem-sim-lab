/**
 * Which display frames the animation loops draw. A 120–165 Hz screen offers two to three times the
 * frames a lesson needs, and drawing them all kept a processor core busy (#481): the loops draw at
 * most `MAX_FPS`, all on the same frames, and nothing while the game covers the page. A loop
 * measures its step from the last frame it drew, so a simulation still advances by real time and
 * its numbers do not change. The same beat as the game's `FrameClock`.
 */
export const MAX_FPS = 60;
const INTERVAL_MS = 1000 / MAX_FPS;
/** Frame times jitter by a fraction of a millisecond: a frame that early is on time. */
const TOLERANCE_MS = 1;

let covered = false;
let last = -Infinity;
let next = -Infinity;
let due = false;

/** The game was opened over the page (true) or closed. */
export function coverPage(on: boolean): void {
  covered = on;
}

/** Whether to draw the frame at `now` (ms, as requestAnimationFrame gives it): one answer for all. */
export function frameDue(now: number): boolean {
  if (now < last) next = -Infinity; // another clock (tests)
  if (now !== last) {
    last = now;
    due = now >= next - TOLERANCE_MS;
    // On the cap's own beat; after a pause it starts again from now, never a burst to catch up.
    if (due) next = now - next >= INTERVAL_MS ? now + INTERVAL_MS : next + INTERVAL_MS;
  }
  return due && !covered;
}
