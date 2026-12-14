import { describe, expect, it } from 'vitest';
import { armOf, sideForHand } from './arm';
import { makePoseFrame } from './testing';
import { POSE } from './types';

describe('sideForHand', () => {
  it('maps MediaPipe handedness to pose side', () => {
    expect(sideForHand('Left')).toBe('left');
    expect(sideForHand('Right')).toBe('right');
  });
});

describe('armOf', () => {
  it('computes length and reach with aspect scaling', () => {
    const aspect = 16 / 9;
    const pose = makePoseFrame({
      [POSE.LEFT_SHOULDER]: { x: 0.2, y: 0.2, z: 0, visibility: 0.9 },
      [POSE.LEFT_ELBOW]: { x: 0.5, y: 0.2, z: 0, visibility: 0.8 },
      [POSE.LEFT_WRIST]: { x: 0.5, y: 0.6, z: 0, visibility: 0.7 },
    });

    const arm = armOf(pose, 'left', aspect);
    expect(arm).not.toBeNull();
    // |s - e| = 0.3 * aspect, |e - w| = 0.4
    const se = 0.3 * aspect;
    const ew = 0.4;
    const sw = Math.hypot(0.3 * aspect, 0.4);
    expect(arm!.length).toBeCloseTo(se + ew, 10);
    expect(arm!.reach).toBeCloseTo(sw / (se + ew), 10);
    expect(arm!.visible).toBe(true);
    expect(arm!.shoulder).toEqual({ x: 0.2, y: 0.2, z: 0 });
    expect(arm!.elbow).toEqual({ x: 0.5, y: 0.2, z: 0 });
    expect(arm!.wrist).toEqual({ x: 0.5, y: 0.6, z: 0 });
  });

  it('clamps reach to 1 for a straight arm and returns 0 when length is 0', () => {
    const straight = makePoseFrame({
      [POSE.RIGHT_SHOULDER]: { x: 0.1, y: 0.2, z: 0 },
      [POSE.RIGHT_ELBOW]: { x: 0.3, y: 0.4, z: 0 },
      [POSE.RIGHT_WRIST]: { x: 0.5, y: 0.6, z: 0 },
    });
    const straightArm = armOf(straight, 'right', 1.5);
    expect(straightArm?.reach).toBe(1);
    expect(straightArm?.visible).toBe(true); // missing visibility counts as 1

    const collapsed = makePoseFrame({
      [POSE.RIGHT_SHOULDER]: { x: 0.5, y: 0.5, z: 0 },
      [POSE.RIGHT_ELBOW]: { x: 0.5, y: 0.5, z: 0 },
      [POSE.RIGHT_WRIST]: { x: 0.5, y: 0.5, z: 0 },
    });
    const collapsedArm = armOf(collapsed, 'right', 1);
    expect(collapsedArm?.length).toBe(0);
    expect(collapsedArm?.reach).toBe(0);
  });

  it('evaluates visibility against minVisibility', () => {
    const pose = makePoseFrame({
      [POSE.LEFT_SHOULDER]: { x: 0.2, y: 0.2, z: 0, visibility: 0.9 },
      [POSE.LEFT_ELBOW]: { x: 0.3, y: 0.3, z: 0, visibility: 0.49 },
      [POSE.LEFT_WRIST]: { x: 0.4, y: 0.4, z: 0, visibility: 0.9 },
    });

    expect(armOf(pose, 'left', 1)?.visible).toBe(false);
    expect(armOf(pose, 'left', 1, 0.49)?.visible).toBe(true);
  });

  it('returns null when any arm landmark is missing', () => {
    const pose = makePoseFrame();
    pose.image.length = POSE.LEFT_WRIST; // missing LEFT_WRIST (15)
    expect(armOf(pose, 'left', 1)).toBeNull();
  });
});
