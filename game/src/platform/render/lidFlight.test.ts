import { describe, expect, it } from 'vitest';
import {
  LID_FADE_S,
  LID_LIE_S,
  LID_RESTITUTION,
  type LidLaunch,
  lidLife,
  type LidPath,
  lidPath,
  type LidPose,
  lidPose,
} from './lidFlight';

// A burst capacitor's vent top thrown off (gap N9): a ballistic arc, one bounce, lying flat, gone.

const path = (): LidPath => ({
  t1: 0,
  x1: 0,
  y1: 0,
  z1: 0,
  bvx: 0,
  bvy: 0,
  bvz: 0,
  t2: 0,
  x2: 0,
  y2: 0,
  z2: 0,
  rest: 0,
});
const pose = (): LidPose => ({ x: 0, y: 0, z: 0, tumble: 0, yaw: 0, fade: 1, phase: 'flying' });

/** Thrown up at 3 m/s and 0.4 m/s along x from a vent 4 cm over a 60 × 30 cm board. */
const THROW: LidLaunch = {
  vx: 0.4,
  vy: 3,
  vz: 0,
  spin: 20,
  yawRate: 3,
  boardDy: -0.04,
  benchDy: -0.05,
  board: [-0.3, -0.15, 0.3, 0.15],
  reduced: false,
};

describe('a burst capacitor’s vent top', () => {
  it('flies a ballistic arc: its top at v²/2g, back down on the board at the analytic time', () => {
    const p = lidPath(THROW, path());
    const g = 9.81;
    const t1 = (3 + Math.sqrt(9 + 2 * g * 0.04)) / g;
    expect(p.t1).toBeCloseTo(t1, 9);
    expect(p.y1).toBe(-0.04);
    expect(p.x1).toBeCloseTo(0.4 * t1, 9);
    const at = pose();
    lidPose(THROW, p, 3 / g, at);
    expect(at.y).toBeCloseTo(9 / (2 * g), 9); // its top
    expect(at.phase).toBe('flying');
    // It tumbles at its rate and turns about the vertical while it flies.
    lidPose(THROW, p, 0.1, at);
    expect(at.tumble).toBeCloseTo(2, 9);
    expect(at.yaw).toBeCloseTo(0.3, 9);
  });

  it('bounces once, losing most of its speed, then lies flat where it came down', () => {
    const p = lidPath(THROW, path());
    const down = 3 - 9.81 * p.t1; // its speed on landing (negative: down)
    expect(p.bvy).toBeCloseTo(-down * LID_RESTITUTION, 9);
    expect(p.t2).toBeGreaterThan(p.t1);
    const at = pose();
    // Never below the board while over it.
    for (let t = 0; t < p.t2 + 1; t += 1 / 240) {
      lidPose(THROW, p, t, at);
      expect(at.y).toBeGreaterThanOrEqual(-0.04 - 1e-9);
    }
    lidPose(THROW, p, p.t2 + 0.5, at);
    expect(at.phase).toBe('down');
    expect([at.x, at.y, at.z]).toEqual([p.x2, p.y2, p.z2]);
    // Flat: a whole number of half turns, whichever face up.
    expect(Math.abs(Math.sin(at.tumble))).toBeLessThan(1e-9);
  });

  it('thrown past the board’s edge, comes down on the bench under it', () => {
    const wide: LidLaunch = { ...THROW, vx: 1.5 };
    const p = lidPath(wide, path());
    expect(p.y2).toBe(-0.05);
    expect(p.x2).toBeGreaterThan(0.3);
  });

  it('lies a while, fades, and is gone', () => {
    const p = lidPath(THROW, path());
    const at = pose();
    const life = lidLife(p);
    expect(life).toBeGreaterThan(LID_LIE_S + LID_FADE_S);
    lidPose(THROW, p, life - LID_FADE_S - 0.1, at);
    expect(at.fade).toBe(1);
    lidPose(THROW, p, life - LID_FADE_S / 2, at);
    expect(at.fade).toBeCloseTo(0.5, 9);
    lidPose(THROW, p, life + 0.01, at);
    expect(at.phase).toBe('gone');
    expect(at.fade).toBe(0);
  });

  it('is the same throw every time (pure)', () => {
    const a = lidPose(THROW, lidPath(THROW, path()), 0.37, pose());
    const b = lidPose(THROW, lidPath(THROW, path()), 0.37, pose());
    expect(a).toEqual(b);
  });

  it('with reduced motion does not fly: it lies by the can from the first frame', () => {
    const still: LidLaunch = { ...THROW, reduced: true };
    const p = lidPath(still, path());
    const at = pose();
    for (const t of [0, 0.2, 1]) {
      lidPose(still, p, t, at);
      expect(at.phase).toBe('down');
      expect(at.y).toBe(-0.04);
      expect(at.tumble).toBe(0);
      expect(at.yaw).toBe(0);
      expect(Math.hypot(at.x, at.z)).toBeCloseTo(0.035, 9);
    }
  });
});
