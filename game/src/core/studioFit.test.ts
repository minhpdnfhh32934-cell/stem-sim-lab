import { describe, expect, it } from 'vitest';
import { EDGE_PX, type FreeArea, fitDistance, freeArea } from './studioFit';

const FOV = (32 * Math.PI) / 180;
const area = (): FreeArea => ({ halfW: 0, halfH: 0, dx: 0, dy: 0 });

/** A box's corners (half sizes a, b, c) as seen square on: x right, y up, z towards the eye. */
function corners(a: number, b: number, c: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < 8; i++) out.push(i & 1 ? a : -a, i & 2 ? b : -b, i & 4 ? c : -c);
  return out;
}

/** The corners' extent on the screen (px from the free area's centre) at distance `d`. */
function extentPx(list: number[], d: number, height: number): [number, number] {
  const f = height / 2 / Math.tan(FOV / 2);
  let x = 0;
  let y = 0;
  for (let i = 0; i < list.length; i += 3) {
    const depth = d - (list[i + 2] ?? 0);
    x = Math.max(x, (Math.abs(list[i] ?? 0) / depth) * f);
    y = Math.max(y, (Math.abs(list[i + 1] ?? 0) / depth) * f);
  }
  return [x, y];
}

describe('studio fit', () => {
  it('takes the chrome off the rectangle, centred on what is left', () => {
    const a = freeArea(400, 300, { top: 0, right: 0, bottom: 60, left: 0 }, area());
    expect(a.halfW).toBeCloseTo((400 - 2 * EDGE_PX) / 2);
    expect(a.halfH).toBeCloseTo((300 - 60 - 2 * EDGE_PX) / 2);
    expect(a.dx).toBeCloseTo(0);
    expect(a.dy).toBeCloseTo(-30); // the hints at the foot: the middle goes up by half of them
    const none = freeArea(400, 300, undefined, area());
    expect(none.halfW).toBeCloseTo(200 - EDGE_PX);
    expect(none.dy).toBe(0);
  });

  it('never lets the chrome take the whole box', () => {
    const a = freeArea(200, 100, { top: 0, right: 150, bottom: 400, left: 150 }, area());
    expect(a.halfW * 2).toBeCloseTo(200 * 0.3);
    expect(a.halfH * 2).toBeCloseTo(100 * 0.3);
    expect(a.halfW).toBeGreaterThan(0);
  });

  it('frames a model to fill the share asked of the tighter side, exactly', () => {
    const box = corners(0.05, 0.03, 0.04);
    for (const [w, h] of [
      [839, 612], // desktop
      [356, 475], // phone, upright
      [510, 282], // phone, sideways
    ] as const) {
      const a = freeArea(w, h, { top: 0, right: 0, bottom: 50, left: 0 }, area());
      const d = fitDistance(box, FOV, h, a, 0.8);
      const [x, y] = extentPx(box, d, h);
      // Inside the free area's share on both sides, and touching it on one.
      expect(x).toBeLessThanOrEqual(a.halfW * 0.8 + 1e-6);
      expect(y).toBeLessThanOrEqual(a.halfH * 0.8 + 1e-6);
      expect(Math.max(x / a.halfW, y / a.halfH)).toBeCloseTo(0.8, 6);
    }
  });

  it('fits a narrow upright box by its width, so it is never framed for the height alone', () => {
    const box = corners(0.05, 0.05, 0.05);
    const tall = freeArea(356, 475, undefined, area());
    const wide = freeArea(475, 475, undefined, area());
    // The same height: the narrower box needs the model farther (its width is the tight side).
    expect(fitDistance(box, FOV, 475, tall, 0.8)).toBeGreaterThan(
      fitDistance(box, FOV, 475, wide, 0.8),
    );
  });
});
