import { describe, expect, it } from 'vitest';
import {
  classifyHand,
  createPinch,
  fingerExtended,
  PINCH_OFF,
  PINCH_ON,
  pinchRatio,
} from './gestures';
import {
  makeFistHand,
  makeOpenHand,
  makePinchedHand,
  makePointingHand,
  makeSyntheticHand,
} from './testing';
import { HAND } from './types';

describe('pinchRatio', () => {
  it('returns a small ratio for a pinched hand and a larger one for an open hand', () => {
    const pinched = makePinchedHand();
    const open = makeOpenHand();

    expect(pinchRatio(pinched.world)).toBeLessThan(PINCH_ON);
    expect(pinchRatio(open.world)).toBeGreaterThan(PINCH_OFF);
  });

  it('returns Infinity when landmarks are missing or palm length is zero', () => {
    expect(pinchRatio([])).toBe(Infinity);

    const open = makeOpenHand();
    open.world.length = 8; // missing MIDDLE_MCP (9)
    expect(pinchRatio(open.world)).toBe(Infinity);

    const zeroPalm = makeOpenHand();
    zeroPalm.world[HAND.MIDDLE_MCP] = { ...zeroPalm.world[HAND.WRIST]! };
    expect(pinchRatio(zeroPalm.world)).toBe(Infinity);
  });
});

describe('createPinch', () => {
  it('starts no press it may not start, and keeps one that has started', () => {
    const pinch = createPinch();
    expect(pinch.update(0.1, false)).toBe(false);
    expect(pinch.update(0.1)).toBe(true);
    expect(pinch.update(0.1, false)).toBe(true);
    expect(pinch.update(0.5, false)).toBe(false);
  });

  it('applies hysteresis between on and off thresholds', () => {
    const pinch = createPinch({ on: 0.25, off: 0.35 });

    // Starts unpressed; stays false in the hysteresis band before pressing.
    expect(pinch.update(0.3)).toBe(false);
    expect(pinch.update(0.25)).toBe(false);

    // Crosses below `on` -> pressed.
    expect(pinch.update(0.24)).toBe(true);

    // Between `on` and `off` (including boundaries) -> keeps pressed state.
    expect(pinch.update(0.26)).toBe(true);
    expect(pinch.update(0.3)).toBe(true);
    expect(pinch.update(0.35)).toBe(true);

    // Crosses above `off` -> released.
    expect(pinch.update(0.36)).toBe(false);

    // Back into band -> remains released until < on.
    expect(pinch.update(0.3)).toBe(false);

    pinch.update(0.1);
    pinch.reset();
    expect(pinch.update(0.3)).toBe(false);
  });

  it('throws if on >= off', () => {
    expect(() => createPinch({ on: 0.3, off: 0.3 })).toThrow();
    expect(() => createPinch({ on: 0.4, off: 0.3 })).toThrow();
  });
});

describe('fingerExtended and classifyHand', () => {
  it('checks individual finger extension', () => {
    const pointing = makePointingHand();
    expect(fingerExtended(pointing.world, HAND.INDEX_TIP, HAND.INDEX_PIP)).toBe(true);
    expect(fingerExtended(pointing.world, HAND.MIDDLE_TIP, HAND.MIDDLE_PIP)).toBe(false);
    expect(fingerExtended([], HAND.INDEX_TIP, HAND.INDEX_PIP)).toBe(false);
  });

  it('classifies all five hand poses', () => {
    const open = makeOpenHand();
    const fist = makeFistHand();
    const point = makePointingHand();
    const pinched = makePinchedHand();
    const twoFingers = makeSyntheticHand({
      fingers: { index: true, middle: true, ring: false, pinky: false },
    });

    expect(classifyHand(pinched.world, true)).toBe('pinch');
    expect(classifyHand(open.world, false)).toBe('open');
    expect(classifyHand(fist.world, false)).toBe('grab');
    expect(classifyHand(point.world, false)).toBe('point');
    expect(classifyHand(twoFingers.world, false)).toBe('none');
  });

  describe('bad landmark data (Codex review)', () => {
    it('lets go of a pinch on a non-finite ratio', () => {
      const p = createPinch();
      expect(p.update(0.1)).toBe(true);
      expect(p.update(Number.NaN)).toBe(false);
    });

    it('never reads missing world landmarks as a grab', () => {
      expect(classifyHand([], false)).toBe('none');
      const fist = makeFistHand().world.slice();
      fist.length = HAND.PINKY_PIP; // drops the pinky landmarks
      expect(classifyHand(fist, false)).toBe('none');
    });
  });
});
