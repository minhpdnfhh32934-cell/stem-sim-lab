import type { PoseFrame } from './types';

/**
 * When the tracker reads the arm. `every` 1: with each frame, before its answer. More: after every
 * n-th answer, so that the hands do not wait; each answer then carries the last arm read. A late
 * reading that fails is tried again with the next frame, where it fails that frame: an answer is
 * never followed by an error of its own, and a fault that stays still turns the camera off.
 */
export function createArmReader(every: number): {
  /** The arm to answer with; throws when it had to be read now and could not be. */
  before(read: () => PoseFrame | null): PoseFrame | null;
  /** After the answer; never throws. */
  after(read: () => PoseFrame | null): void;
} {
  let arm: PoseFrame | null = null;
  let failed = false;
  /** MediaPipe takes a picture's time only once. */
  let done = false;
  let frames = 0;
  return {
    before(read) {
      done = every === 1 || failed;
      if (done) {
        arm = null;
        arm = read();
        failed = false;
      }
      return arm;
    },
    after(read) {
      if (frames++ % every !== 0 || done) return;
      try {
        arm = read();
      } catch {
        arm = null;
        failed = true;
      }
    },
  };
}
