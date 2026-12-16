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

  it('follows a quick reach closely', () => {
    const hp = createHandPointer();
    const at = (x: number) => makeOpenHand({ center: { x, y: 0.5 } });
    let last = 0;
    // 0.3 picture widths (half the canvas) in half a second, 25 readings a second.
    for (let i = 0; i <= 12; i++)
      last = hp.update(at(0.65 - 0.3 * (i / 12)), null, i * 0.04, 1).pointer?.x ?? 0;
    // At this speed 0.04 of the canvas is 40 ms.
    expect(last).toBeGreaterThan(0.75 - 0.04);
  });

  it('makes up for the age of the picture on the move, not at rest, and stays on the canvas', () => {
    const reach = (age: number) => {
      const hp = createHandPointer();
      const at = (c: number, t: number) =>
        hp.update(makeOpenHand({ center: { x: 0.8 - 0.6 * c, y: 0.5 } }), null, t, 1, true, age)
          .pointer?.x ?? 0;
      for (let t = 0; t < 1; t += 0.03) at(0.2, t);
      let x = 0;
      // The canvas in 1 s.
      for (let t = 0; t < 0.5; t += 0.03) x = at(0.2 + t, 1 + t);
      for (let t = 0; t < 1; t += 0.03) at(0.99, 2 + t);
      return { x, rest: at(0.99, 3.1) };
    };
    const old = reach(0);
    expect(reach(0.04).x - old.x).toBeCloseTo(0.04, 2);
    // Never by more than 60 ms.
    expect(reach(0.5).x - old.x).toBeCloseTo(0.06, 2);
    expect(reach(0.04).rest).toBeCloseTo(0.99, 3);
    const hp = createHandPointer();
    for (let i = 0; i < 10; i++) {
      const hand = makeOpenHand({ center: { x: 0.5 - i * 0.08, y: 0.5 } });
      const x = hp.update(hand, null, i * 0.03, 1, true, 0.06).pointer?.x ?? 2;
      expect(x).toBeLessThanOrEqual(1);
    }
  });

  it('does not look ahead when only the fingers move or the box of reach comes in', () => {
    const run = (age: number) => {
      const hp = createHandPointer();
      const open = makeOpenHand({ center: { x: 0.45, y: 0.5 } });
      // The fingers close 0.018 picture widths to the side; the wrist stays.
      const shift = (k: number) => ({
        ...open,
        image: open.image.map((p, i) => (i === 0 ? p : { ...p, x: p.x - 0.018 * k })),
      });
      return Array.from({ length: 40 }, (_, i) => {
        const hand = shift(Math.min(1, Math.max(0, (i - 10) / 2)));
        const pose = i < 25 ? null : moved(0.1);
        return hp.update(hand, pose, i / 30, 1, true, age).pointer?.x ?? 0;
      });
    };
    run(0.03).forEach((x, i) => {
      expect(x).toBeCloseTo(run(0)[i] ?? 9, 9);
    });
  });

  it('does not come back from the edge while the hand goes on outward', () => {
    const hp = createHandPointer();
    const xs = [0.29, 0.25, 0.21, 0.17, 0.13, 0.13, 0.13].map((x, i) => {
      const hand = makeOpenHand({ center: { x, y: 0.5 } });
      return hp.update(hand, null, i / 30, 1, true, 0.03).pointer?.x ?? 0;
    });
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(xs.at(-1)).toBe(1);
  });

  it('stays at the edge while the hand comes back from outside the box', () => {
    const hp = createHandPointer();
    const x = (at: number, i: number) =>
      hp.update(makeOpenHand({ center: { x: at, y: 0.5 } }), null, i / 30, 1, true, 0.03).pointer
        ?.x;
    [0.09, 0.09, 0.12, 0.15, 0.18].forEach((at, i) => {
      expect(x(at, i)).toBe(1);
    });
    expect(x(0.3, 5)).toBeLessThan(1);
  });

  /** The shoulders moved sideways by `dx` picture widths. */
  const moved = (dx: number) => {
    const pose = makePoseFrame();
    return { ...pose, image: pose.image.map((p) => ({ ...p, x: p.x + dx })) };
  };

  it('a still hand stays put while the reading of the shoulders shakes, and follows the body', () => {
    const hp = createHandPointer();
    const hand = makeOpenHand({ center: { x: 0.45, y: 0.5 } });
    // The lessons read the arm every 4th frame.
    const xs = Array.from({ length: 80 }, (_, i) => {
      const dx = Math.floor(i / 4) % 2 ? 0.01 : -0.01;
      return hp.update(hand, moved(dx), i * 0.04, 1).pointer?.x ?? 0;
    }).slice(40);
    // 0.04 when each reading of the shoulders moves the box.
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.008);
    let x = 0;
    for (let i = 80; i < 400; i++) x = hp.update(hand, moved(0.1), i * 0.04, 1).pointer?.x ?? 0;
    const there = createHandPointer().update(hand, moved(0.1), 0, 1).pointer?.x ?? 0;
    expect(there).toBeLessThan(1);
    expect(x).toBeCloseTo(there, 2);
  });

  it('a still hand does not jump when the shoulders come into view or move in a hold, nor after', () => {
    const hp = createHandPointer();
    const center = { x: 0.45, y: 0.4 };
    const at = (pinched: boolean, pose: ReturnType<typeof moved> | null, frame: number) => {
      const hand = (pinched ? makePinchedHand : makeOpenHand)({ center });
      return hp.update(hand, pose, frame / 30, 4 / 3).pointer;
    };
    const first = at(true, null, 0);
    expect(first?.pressed).toBe(true);
    for (let i = 1; i < 150; i++) {
      const held = at(true, moved(i < 60 ? 0 : 0.1), i);
      expect(held?.x).toBeCloseTo(first?.x ?? 0, 6);
      expect(held?.y).toBeCloseTo(first?.y ?? 0, 6);
    }
    let last = first;
    for (let i = 150; i < 900; i++) {
      const now = at(false, moved(0.1), i);
      expect(now?.pressed).toBe(false);
      expect(Math.abs((now?.x ?? 0) - (last?.x ?? 0))).toBeLessThan(0.01);
      expect(Math.abs((now?.y ?? 0) - (last?.y ?? 0))).toBeLessThan(0.01);
      last = now;
    }
    const there = createHandPointer().update(makeOpenHand({ center }), moved(0.1), 0, 4 / 3);
    expect(last?.x).toBeCloseTo(there.pointer?.x ?? 0, 2);
    expect(last?.y).toBeCloseTo(there.pointer?.y ?? 0, 2);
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
