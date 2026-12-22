import { describe, expect, it } from 'vitest';
import { ATTACH_KINDS, type AttachKind } from '../../simulation/experiment';
import { AssemblyHandRig } from './assemblyHandRig';
import {
  createHandTimelineSample,
  HAND_PHASES,
  type HandPhase,
  phaseBounds,
  REDUCED_MOTION_SCALE,
  sampleAssemblyHand,
  SCREW_TURNS,
  timelineDuration,
} from './assemblyHandTimeline';

describe('assembly hand timeline', () => {
  it.each(ATTACH_KINDS)(
    '%s visits all 8 phases in order, curls fingers on grip and opens them on release',
    (kind: AttachKind) => {
      const sample = createHandTimelineSample();
      const bounds = phaseBounds(kind, false);
      expect(bounds.map((b) => b.phase)).toEqual([...HAND_PHASES]);

      // Sample the midpoint of each phase and verify phase progression and carrying spans.
      const seen: HandPhase[] = [];
      for (const b of bounds) {
        const mid = (b.start + b.end) / 2;
        const alive = sampleAssemblyHand(kind, mid, false, sample);
        expect(alive).toBe(true);
        expect(sample.phase).toBe(b.phase);
        seen.push(sample.phase);
      }
      expect(seen).toEqual([...HAND_PHASES]);

      // Finger curl & thumb opposition increase across `grip`.
      const gripBound = bounds.find((b) => b.phase === 'grip')!;
      sampleAssemblyHand(kind, gripBound.start + 0.001, false, sample);
      const gripStart = sample.grip;
      const thumbStart = sample.thumbOppose;
      const indexStart = [...sample.digits[1]];

      sampleAssemblyHand(kind, gripBound.end - 0.001, false, sample);
      expect(sample.grip).toBeGreaterThan(gripStart + 0.4);
      expect(sample.thumbOppose).toBeGreaterThan(thumbStart + 0.4);
      for (let seg = 0; seg < 3; seg++) {
        expect(sample.digits[1][seg]).toBeGreaterThan((indexStart[seg] ?? 0) + 0.3);
      }

      // Carrying is active during lift, rotate, align, act; false during reach, release, return.
      for (const b of bounds) {
        const mid = (b.start + b.end) / 2;
        sampleAssemblyHand(kind, mid, false, sample);
        if (
          b.phase === 'lift' ||
          b.phase === 'rotate' ||
          b.phase === 'align' ||
          b.phase === 'act'
        ) {
          expect(sample.carrying, `${kind}:${b.phase}`).toBe(true);
        } else if (b.phase === 'reach' || b.phase === 'release' || b.phase === 'return') {
          expect(sample.carrying, `${kind}:${b.phase}`).toBe(false);
        }
      }

      // Rotate phase turns partTwist down towards 0 with wrist & finger roll.
      const rotBound = bounds.find((b) => b.phase === 'rotate')!;
      sampleAssemblyHand(kind, rotBound.start + 0.001, false, sample);
      const twistStart = sample.partTwist;
      sampleAssemblyHand(kind, (rotBound.start + rotBound.end) / 2, false, sample);
      expect(Math.abs(sample.wristRoll)).toBeGreaterThan(0.1);
      expect(Math.abs(sample.fingerRoll)).toBeGreaterThan(0.05);
      sampleAssemblyHand(kind, rotBound.end - 0.001, false, sample);
      expect(sample.partTwist).toBeLessThan(twistStart * 0.2);

      // Finger curl & thumb opposition decrease across `release`.
      const relBound = bounds.find((b) => b.phase === 'release')!;
      sampleAssemblyHand(kind, relBound.start + 0.001, false, sample);
      const relStartGrip = sample.grip;
      const relStartThumb = sample.thumbOppose;
      const relStartMiddle = [...sample.digits[2]];

      sampleAssemblyHand(kind, relBound.end - 0.001, false, sample);
      expect(sample.grip).toBeLessThan(relStartGrip - 0.4);
      expect(sample.thumbOppose).toBeLessThan(relStartThumb - 0.4);
      for (let seg = 0; seg < 3; seg++) {
        expect(sample.digits[2][seg]).toBeLessThan((relStartMiddle[seg] ?? 0) - 0.3);
      }

      // At end of duration, sample reports complete (false) and presence reaches 0.
      const done = sampleAssemblyHand(kind, timelineDuration(kind, false), false, sample);
      expect(done).toBe(false);
      expect(sample.presence).toBeCloseTo(0, 5);
    },
  );

  it('screw performs several distinct wrist turns and advances screwAngle monotonically', () => {
    const sample = createHandTimelineSample();
    const act = phaseBounds('screw', false).find((b) => b.phase === 'act')!;
    const steps = 120;
    let peaks = 0;
    let wasHigh = false;
    let prevAngle = 0;
    let maxFingerRoll = 0;

    for (let i = 0; i <= steps; i++) {
      const t = act.start + ((act.end - act.start) * i) / steps;
      sampleAssemblyHand('screw', t, false, sample);
      expect(sample.screwAngle).toBeGreaterThanOrEqual(prevAngle - 1e-9);
      prevAngle = sample.screwAngle;
      maxFingerRoll = Math.max(maxFingerRoll, Math.abs(sample.fingerRoll));

      const high = sample.wristRoll > 0.6;
      if (high && !wasHigh) peaks += 1;
      wasHigh = high;
    }

    expect(peaks).toBe(SCREW_TURNS);
    expect(peaks).toBeGreaterThanOrEqual(3);
    expect(prevAngle).toBeCloseTo(Math.PI * 2, 1);
    expect(maxFingerRoll).toBeGreaterThan(0.15);
    // Threads fully home to the socket by end of act.
    expect(sample.approachM).toBeCloseTo(0, 2);
  });

  it('reduced motion shortens every attach kind while still completing all 8 phases', () => {
    const sample = createHandTimelineSample();
    for (const kind of ATTACH_KINDS) {
      const normal = timelineDuration(kind, false);
      const reduced = timelineDuration(kind, true);
      expect(reduced).toBeCloseTo(normal * REDUCED_MOTION_SCALE, 6);
      expect(reduced).toBeLessThan(normal);

      const bounds = phaseBounds(kind, true);
      expect(bounds.map((b) => b.phase)).toEqual([...HAND_PHASES]);
      for (const b of bounds) {
        sampleAssemblyHand(kind, (b.start + b.end) / 2, true, sample);
        expect(sample.phase).toBe(b.phase);
      }
      expect(sampleAssemblyHand(kind, reduced, true, sample)).toBe(false);
    }
  });

  it('reuses sample and digit arrays in place without allocating', () => {
    const sample = createHandTimelineSample();
    const digitsRef = sample.digits;
    const thumbRef = sample.digits[0];
    const indexRef = sample.digits[1];
    sampleAssemblyHand('insert', 0.5, false, sample);
    sampleAssemblyHand('screw', 1.1, false, sample);
    expect(sample.digits).toBe(digitsRef);
    expect(sample.digits[0]).toBe(thumbRef);
    expect(sample.digits[1]).toBe(indexRef);
  });
});

describe('articulated procedural assembly hand rig', () => {
  it('builds 5 digits with 3 chained joints each and drives curls + thumb opposition from phases', () => {
    const rig = new AssemblyHandRig();
    expect(rig.digits.map((d) => d.name)).toEqual(['thumb', 'index', 'middle', 'ring', 'little']);
    for (const digit of rig.digits) {
      expect(digit.joints).toHaveLength(3);
      expect(digit.joints[1].parent).toBe(digit.joints[0]);
      expect(digit.joints[2].parent).toBe(digit.joints[1]);
    }

    const sample = createHandTimelineSample();
    const bounds = phaseBounds('clip', false);
    const reach = bounds.find((b) => b.phase === 'reach')!;
    const grip = bounds.find((b) => b.phase === 'grip')!;
    const release = bounds.find((b) => b.phase === 'release')!;

    sampleAssemblyHand('clip', (reach.start + reach.end) / 2, false, sample);
    rig.applySample(sample);
    const thumbOpenY = rig.digits[0].joints[0].rotation.y;
    const indexOpenX = rig.digits[1].joints[0].rotation.x;

    sampleAssemblyHand('clip', grip.end - 0.001, false, sample);
    rig.applySample(sample);
    expect(rig.root.visible).toBe(true);
    // Thumb opposes further across palm (+y) and fingers curl further towards palm (−x).
    expect(rig.digits[0].joints[0].rotation.y).toBeGreaterThan(thumbOpenY + 0.4);
    expect(rig.digits[1].joints[0].rotation.x).toBeLessThan(indexOpenX - 0.4);
    expect(rig.digits[1].joints[1].rotation.x).toBeLessThan(-0.7);
    expect(rig.digits[1].joints[2].rotation.x).toBeLessThan(-0.5);

    sampleAssemblyHand('clip', release.end - 0.001, false, sample);
    rig.applySample(sample);
    expect(rig.digits[0].joints[0].rotation.y).toBeLessThan(thumbOpenY + 0.15);
    expect(rig.digits[1].joints[0].rotation.x).toBeGreaterThan(indexOpenX - 0.15);

    rig.setAppearance('#4f8ec9', '#ffffff');
    rig.dispose();
  });
});
