import { describe, expect, it } from 'vitest';
import { Gait } from './gait';
import { bobAmount, bobAt, type BobOffset, RUN_BOB, ViewBob, WALK_BOB, WALK_SWAY } from './viewBob';

const H = 1 / 60;
const fresh = (): BobOffset => ({ y: 0, x: 0, roll: 0, pitch: 0 });

/** The bob's highest and lowest rise (m) over `seconds` at `speed`, the gait walked along x. */
function range(speed: number, seconds: number, level: 'full' | 'reduced' | 'off' = 'full') {
  const gait = new Gait();
  const bob = new ViewBob();
  let min = Infinity;
  let max = -Infinity;
  for (let t = H; t <= seconds; t += H) {
    gait.step(H, speed * t, 0);
    const o = bob.update(H, gait.phase, gait.speed, true, level);
    if (t > seconds - 1) {
      min = Math.min(min, o.y);
      max = Math.max(max, o.y);
    }
  }
  return { min, max };
}

describe('the view’s bob with the steps', () => {
  it('is lowest as a foot comes down and highest over the standing leg, twice a stride', () => {
    const o = fresh();
    expect(bobAt(Math.PI / 2, 1, 0, 1, o).y).toBeCloseTo(-WALK_BOB, 9); // left foot down
    expect(bobAt((3 * Math.PI) / 2, 1, 0, 1, o).y).toBeCloseTo(-WALK_BOB, 9); // right foot down
    expect(bobAt(0, 1, 0, 1, o).y).toBeCloseTo(WALK_BOB, 9);
    expect(bobAt(Math.PI, 1, 0, 1, o).y).toBeCloseTo(WALK_BOB, 9);
  });

  it('sways once a stride, towards the foot that stands', () => {
    const o = fresh();
    expect(bobAt(Math.PI / 2, 1, 0, 1, o).x).toBeCloseTo(-WALK_SWAY, 9); // over the left foot
    expect(bobAt((3 * Math.PI) / 2, 1, 0, 1, o).x).toBeCloseTo(WALK_SWAY, 9);
  });

  it('runs bob more than walks; standing still does not bob', () => {
    expect(bobAmount(0)).toEqual({ walk: 0, run: 0 });
    expect(bobAmount(2.2).walk).toBe(1);
    expect(bobAmount(2.2).run).toBe(0);
    expect(bobAmount(4.5).run).toBe(1);
    const walk = range(2.2, 4);
    const run = range(4.5, 4);
    expect(walk.max - walk.min).toBeCloseTo(2 * WALK_BOB, 3);
    expect(run.max - run.min).toBeGreaterThan((walk.max - walk.min) * 1.5);
    expect(run.max - run.min).toBeLessThanOrEqual(2 * RUN_BOB + 1e-9);
  });

  it('the setting scales it: reduced is smaller, off is still', () => {
    const full = range(2.2, 3);
    const reduced = range(2.2, 3, 'reduced');
    const off = range(2.2, 3, 'off');
    expect(reduced.max - reduced.min).toBeCloseTo(0.4 * (full.max - full.min), 4);
    expect(off.max).toBeCloseTo(0, 12);
    expect(off.min).toBeCloseTo(0, 12);
  });

  it('fades out over a step when the feet stop (a jump, a climb), never at once', () => {
    const bob = new ViewBob();
    for (let i = 0; i < 120; i++) bob.update(H, 0, 4.5, true, 'full'); // at the top of a run
    const before = bob.offset.y;
    bob.update(H, 0, 4.5, false, 'full');
    const after = bob.offset.y;
    expect(after).toBeLessThan(before);
    expect(before - after).toBeLessThan(before * 0.15); // no pop
    for (let i = 0; i < 120; i++) bob.update(H, 0, 4.5, false, 'full');
    expect(Math.abs(bob.offset.y)).toBeLessThan(1e-4);
  });

  it('a reset is at rest', () => {
    const bob = new ViewBob();
    for (let i = 0; i < 60; i++) bob.update(H, 0.3, 2.2, true, 'full');
    bob.reset();
    expect(bob.offset).toEqual({ y: 0, x: 0, roll: 0, pitch: 0 });
  });
});
