import { describe, expect, it } from 'vitest';
import { DEFAULT_BOX } from './mapping';
import { createHandPointer } from './pointer';
import { makeOpenHand, makePinchedHand, makePoseFrame } from './testing';

describe('createHandPointer', () => {
  it('maps mirrored coordinates, tracks pressed pinch state, and returns arm info', () => {
    const hp = createHandPointer();
    const pose = makePoseFrame(); // shoulders at 0.6 and 0.4 -> box cx 0.5, cy 0.5, w 0.5, h 0.5 at aspect 1

    const open = makeOpenHand({ handedness: 'Right', center: { x: 0.25, y: 0.25 } });
    const res1 = hp.update(open, pose, 0.1, 1);

    // At x = 0.25 in box [0.25, 0.75], u = 0, mirrored -> 1. y = 0.25 -> v = 0.
    expect(res1.pointer).not.toBeNull();
    expect(res1.pointer!.x).toBeCloseTo(1, 10);
    expect(res1.pointer!.y).toBeCloseTo(0, 10);
    expect(res1.pointer!.pressed).toBe(false);
    expect(res1.pose).toBe('open');
    expect(res1.arm).not.toBeNull();

    // Pinch engages pressed and classifies as 'pinch'.
    const pinched = makePinchedHand({ handedness: 'Right', center: { x: 0.25, y: 0.25 } });
    const res2 = hp.update(pinched, pose, 0.2, 1);
    expect(res2.pointer!.pressed).toBe(true);
    expect(res2.pose).toBe('pinch');

    // Opening releases pressed and returns to 'open'.
    const res3 = hp.update(open, pose, 0.3, 1);
    expect(res3.pointer!.pressed).toBe(false);
    expect(res3.pose).toBe('open');
  });

  it('falls back to DEFAULT_BOX and null arm when pose is null', () => {
    const hp = createHandPointer();
    const leftEdgeX = DEFAULT_BOX.cx - DEFAULT_BOX.w / 2;
    const topEdgeY = DEFAULT_BOX.cy - DEFAULT_BOX.h / 2;
    const hand = makeOpenHand({ center: { x: leftEdgeX, y: topEdgeY } });

    const res = hp.update(hand, null, 0.1, 16 / 9);
    expect(res.pointer).toEqual({ x: 1, y: 0, pressed: false });
    expect(res.arm).toBeNull();
  });

  it('resets filters and pinch state when hand is null', () => {
    const hp = createHandPointer();
    const pinched = makePinchedHand({ center: { x: 0.2, y: 0.2 } });
    const first = hp.update(pinched, null, 1.0, 1);
    expect(first.pointer?.pressed).toBe(true);

    // Null hand resets output, filters, and pinch state.
    const cleared = hp.update(null, null, 1.1, 1);
    expect(cleared).toEqual({ pointer: null, pose: 'none', arm: null });

    // Next non-null sample acts as a fresh first sample (passes straight through without filter lag)
    // and can even have an earlier timestamp than before the reset.
    const open = makeOpenHand({ center: { x: 0.5, y: 0.8 } });
    const next = hp.update(open, null, 0.5, 1);
    expect(next.pointer).toEqual({ x: 0.5, y: 1, pressed: false });
    expect(next.pose).toBe('open');
  });

  it('gives no pointer for a non-finite fingertip and recovers afterwards (Codex review)', () => {
    const hp = createHandPointer();
    const hand = makeOpenHand({ center: { x: 0.5, y: 0.5 } });
    const bad = { ...hand, image: hand.image.map((p) => ({ ...p, x: Number.NaN })) };
    expect(hp.update(bad, null, 0.1, 1).pointer).toBeNull();
    const good = hp.update(hand, null, 0.2, 1).pointer;
    expect(good && Number.isFinite(good.x) && Number.isFinite(good.y)).toBe(true);
  });
});
