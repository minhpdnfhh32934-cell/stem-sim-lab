import { describe, expect, it } from 'vitest';
import {
  applyCarry,
  approachVelocity,
  armLower,
  canSprint,
  carryAccel,
  carryLoad,
  carrySpeedFactor,
  carryTurnFactor,
  createCarryPose,
  settleShake,
  stepDip,
  stepGain,
  stepShake,
  swingHand,
  updateCarryPose,
} from './carry';

describe('carry factors by mass', () => {
  it('are exactly neutral below 2 kg: the walk is the plain walk', () => {
    for (const m of [0, 0.13, 0.51, 1.99, 2]) {
      expect(carrySpeedFactor(m)).toBe(1);
      expect(carryTurnFactor(m)).toBe(1);
      expect(carryAccel(m)).toBe(Infinity);
      expect(carryLoad(m)).toBe(0);
      expect(stepGain(m)).toBe(1);
      expect(armLower(m)).toBe(0);
      expect(canSprint(m)).toBe(true);
    }
  });

  it('slow progressively from 2 kg, are continuous, and never sprint from 5 kg', () => {
    expect(carrySpeedFactor(5)).toBeCloseTo(0.8, 10);
    expect(carrySpeedFactor(15)).toBeCloseTo(0.5, 10);
    expect(carrySpeedFactor(40)).toBe(0.5);
    let last = 1;
    for (let m = 2; m <= 20; m += 0.25) {
      const f = carrySpeedFactor(m);
      expect(f).toBeLessThanOrEqual(last + 1e-12);
      expect(last - f).toBeLessThan(0.08);
      last = f;
    }
    expect(canSprint(4.99)).toBe(true);
    expect(canSprint(5)).toBe(false);
    expect(carryAccel(3)).toBeGreaterThan(carryAccel(10));
    expect(carryTurnFactor(15)).toBeCloseTo(0.55, 10);
  });
});

describe('approachVelocity', () => {
  it('reaches the wanted velocity at once without a limit', () => {
    const v: [number, number] = [0, 0];
    approachVelocity(v, 2, -1, Infinity, 0.016);
    expect(v).toEqual([2, -1]);
  });
  it('gets going at accel·dt and stops faster than it starts', () => {
    const v: [number, number] = [0, 0];
    approachVelocity(v, 1.6, 0, 6, 0.1);
    expect(v[0]).toBeCloseTo(0.6, 10);
    for (let i = 0; i < 20; i++) approachVelocity(v, 1.6, 0, 6, 0.1);
    expect(v[0]).toBeCloseTo(1.6, 10);
    approachVelocity(v, 0, 0, 6, 0.1);
    expect(v[0]).toBeCloseTo(1.6 - 0.9, 10);
  });
});

describe('footfall dip and gait swing', () => {
  it('no dip for light loads or standing; deepest at a footfall, none between', () => {
    expect(stepDip(Math.PI / 2, 2.2, 1)).toBe(0);
    expect(stepDip(Math.PI / 2, 0, 15)).toBe(0);
    expect(stepDip(Math.PI / 2, 2.2, 15)).toBeCloseTo(0.035, 10);
    expect(stepDip((3 * Math.PI) / 2, 2.2, 15)).toBeCloseTo(0.035, 10);
    expect(stepDip(0, 2.2, 15)).toBeCloseTo(0, 10);
    expect(stepDip(Math.PI / 2, 2.2, 8)).toBeLessThan(stepDip(Math.PI / 2, 2.2, 15));
  });

  it('the hand swings with the phase, bounded, and is still when standing or empty', () => {
    const pose = createCarryPose();
    swingHand(pose, 1, 0, 0.5);
    for (const v of [pose.right, pose.up, pose.forward, pose.vUp]) expect(Math.abs(v)).toBe(0);
    swingHand(pose, 1, 2.2, 0);
    for (const v of [pose.right, pose.up, pose.forward, pose.vUp]) expect(Math.abs(v)).toBe(0);
    let maxF = 0;
    for (let phase = 0; phase < 2 * Math.PI; phase += 0.05) {
      swingHand(pose, phase, 4.5, 0.5);
      maxF = Math.max(maxF, Math.abs(pose.forward), Math.abs(pose.up), Math.abs(pose.right));
    }
    expect(maxF).toBeGreaterThan(0.02);
    expect(maxF).toBeLessThan(0.08); // never far from the hand
  });

  it('a load steadies the swing and lowers the arms, eased (no jump)', () => {
    const light = createCarryPose();
    const heavy = createCarryPose();
    swingHand(light, Math.PI / 2, 2.2, 0.5);
    swingHand(heavy, Math.PI / 2, 2.2, 12);
    expect(Math.abs(heavy.forward)).toBeLessThan(Math.abs(light.forward));
    const pose = createCarryPose();
    let last = 0;
    for (let i = 0; i < 400; i++) {
      updateCarryPose(pose, 8, 0, 0, false, 1 / 60);
      expect(pose.lower - last).toBeLessThan(0.025);
      last = pose.lower;
    }
    expect(pose.lower).toBeCloseTo(armLower(8), 2);
    for (let i = 0; i < 600; i++) updateCarryPose(pose, 0, 0, 0, false, 1 / 60);
    expect(pose.lower).toBe(0);
    expect(pose.massKg).toBe(0);
  });

  it('the stoop comes while wanted and goes after', () => {
    const pose = createCarryPose();
    for (let i = 0; i < 120; i++) updateCarryPose(pose, 0, 0, 0, true, 1 / 60);
    expect(pose.stoop).toBeGreaterThan(0.95);
    for (let i = 0; i < 300; i++) updateCarryPose(pose, 0, 0, 0, false, 1 / 60);
    expect(pose.stoop).toBe(0);
  });
});

describe('swing velocity', () => {
  it('is the rate of change of the swing offset (for the hold drive to carry the object)', () => {
    const a = createCarryPose();
    const b = createCarryPose();
    const speed = 2.2;
    const rate = (speed * Math.PI) / 0.7;
    const eps = 1e-5;
    for (const phase of [0.3, 1.2, 2.5, 4]) {
      swingHand(a, phase, speed, 0.5);
      swingHand(b, phase + rate * eps, speed, 0.5);
      expect((b.up - a.up) / eps).toBeCloseTo(a.vUp, 3);
      expect((b.forward - a.forward) / eps).toBeCloseTo(a.vForward, 3);
      expect((b.right - a.right) / eps).toBeCloseTo(a.vRight, 3);
    }
  });
});

describe('applyCarry', () => {
  it('moves the hold point along the view: forward at yaw 0 is −z, right is +x', () => {
    const pose = createCarryPose();
    pose.forward = 0.03;
    pose.right = 0.01;
    pose.up = 0.02;
    pose.lower = 0.1;
    const out = applyCarry(pose, 0, [1, 1, 1]);
    expect(out[0]).toBeCloseTo(1.01, 10);
    expect(out[1]).toBeCloseTo(0.92, 10);
    expect(out[2]).toBeCloseTo(0.97, 10);
    expect(applyCarry(pose, 0, [0, 1, 0], false)[1]).toBeCloseTo(1.02, 10);
  });
  it('is the identity for a zero pose', () => {
    expect(applyCarry(createCarryPose(), 1.2, [1, 2, 3])).toEqual([1, 2, 3]);
  });
});

describe('set-down shiver', () => {
  it('only for loads, damped, ended after its time', () => {
    expect(settleShake(0.05, 1)).toBe(0);
    expect(Math.abs(settleShake(0.02, 10))).toBeGreaterThan(Math.abs(settleShake(0.7, 10)));
    expect(Math.abs(settleShake(0.02, 15))).toBeLessThan(0.003);
    const pose = createCarryPose();
    pose.shakeId = 'a';
    stepShake(pose, 0.5);
    expect(pose.shakeId).toBe('a');
    stepShake(pose, 0.5);
    expect(pose.shakeId).toBeNull();
  });
});
