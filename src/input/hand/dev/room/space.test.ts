import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { makeOpenHand } from '../../testing';
import type { HandFrame } from '../../types';
import {
  CALIBRATION,
  createDepth,
  createGrip,
  distanceOf,
  jointsAround,
  pointAt,
  REACH,
  ROOM,
} from './space';

/** The picture a camera of focal length 0.87 takes of `hand` from `d` metres, turned by `turn`. */
function seen(d: number, turn = 0, aspect = 4 / 3): HandFrame {
  const hand = makeOpenHand();
  const world = hand.world.map((p) => ({
    x: p.x * Math.cos(turn) + p.z * Math.sin(turn),
    y: p.y,
    z: p.z * Math.cos(turn) - p.x * Math.sin(turn),
  }));
  const s = 0.87 / d;
  const image = world.map((p) => ({ x: 0.5 + p.x * s, y: 0.5 + p.y * s * aspect, z: 0 }));
  return { ...hand, world, image };
}

describe('the hand in the test room', () => {
  it('reads the distance whichever way the hand is turned', () => {
    for (const aspect of [4 / 3, 16 / 9]) {
      expect(distanceOf(seen(0.5, 0, aspect), aspect)).toBeCloseTo(0.5, 6);
      expect(distanceOf(seen(0.3, 1.2, aspect), aspect)).toBeCloseTo(0.3, 6);
    }
    const flat = { ...seen(0.5), image: Array.from({ length: 21 }, () => ({ x: 1, y: 1, z: 0 })) };
    expect(distanceOf(flat, 4 / 3)).toBeNull();
  });

  it('goes away from the person as the hand nears the camera, from where it first was', () => {
    const depth = createDepth();
    let t = 0;
    const hold = (d: number) => {
      let z = 0;
      for (let i = 0; i < 60; i++) z = depth.z(0, d, (t += 0.033));
      return z;
    };
    const rest = hold(0.6);
    expect(hold(0.5)).toBeLessThan(rest - 0.1);
    expect(hold(0.7)).toBeGreaterThan(rest + 0.1);
    expect(hold(0.05)).toBe(REACH.far);
    expect(depth.z(0, null, t)).toBe(REACH.far);
    depth.recentre();
    for (let i = 0; i < CALIBRATION; i++) hold(0.4);
    expect(hold(0.4)).toBeCloseTo(rest, 2);
  });

  it('two still hands at different distances stay still from the first reading', () => {
    const depth = createDepth();
    for (let i = 0; i < 3 * CALIBRATION; i++) {
      expect(depth.z(0, 0.45, i * 0.033)).toBeCloseTo(-0.08, 9);
      expect(depth.z(1, 0.65, i * 0.033)).toBeCloseTo(-0.08, 9);
    }
  });

  it('puts the grip where the pointer is on the screen, within reach', () => {
    const camera = new THREE.PerspectiveCamera(ROOM.fov, 16 / 9, 0.05, 20);
    camera.position.set(...ROOM.eye);
    camera.lookAt(...ROOM.lookAt);
    camera.updateMatrixWorld();
    const p = pointAt(camera, 0.6, 0.4, -0.1);
    expect(p.z).toBe(-0.1);
    const back = p.clone().project(camera);
    expect([(back.x + 1) / 2, (1 - back.y) / 2]).toEqual([
      expect.closeTo(0.6, 6) as number,
      expect.closeTo(0.4, 6) as number,
    ]);
    const corner = pointAt(camera, 1, 1, REACH.far);
    expect(corner.x).toBeLessThanOrEqual(REACH.x);
    expect(corner.y).toBe(REACH.bottom);
  });

  it("shows a right hand with its thumb on the left and the wrist on the person's side", () => {
    const hand = seen(0.5);
    const joints = Array.from({ length: 21 }, () => new THREE.Vector3());
    // In the unmirrored picture of a right hand, palm to the camera, the thumb is on the right.
    const flip = hand.world.map((p) => ({ ...p, y: -p.y, x: Math.abs(p.x) }));
    jointsAround({ ...hand, world: flip }, joints);
    const [wrist, thumb, middle] = [joints[0], joints[4], joints[12]];
    expect(thumb?.x).toBeLessThan(wrist?.x ?? 0);
    expect(wrist?.z).toBeGreaterThan(middle?.z ?? 0);
    expect(wrist?.y).toBeGreaterThan(middle?.y ?? 0);
  });

  it('grips with a pinch at once and with a fist after two frames; one bad frame does not let go', () => {
    const grip = createGrip();
    expect(grip.update(true, 'pinch', true)).toBe('closed');
    // It waits where it is: the fingers move as they open.
    expect(grip.update(false, 'open', true)).toBe('opening');
    expect(grip.update(false, 'open', true)).toBe('open');
    expect(grip.update(false, 'grab', true)).toBe('open');
    expect(grip.update(false, 'grab', true)).toBe('closed');
    expect(grip.update(false, 'none', true)).toBe('opening');
    expect(grip.update(false, 'grab', true)).toBe('closed');
    grip.reset();
    expect(grip.update(false, 'grab', true)).toBe('open');
  });

  it('a fist that may be the other hand takes nothing, but keeps what it holds', () => {
    const grip = createGrip();
    for (let i = 0; i < 5; i++) expect(grip.update(false, 'grab', false)).toBe('open');
    grip.update(false, 'grab', true);
    expect(grip.update(false, 'grab', true)).toBe('closed');
    for (let i = 0; i < 5; i++) expect(grip.update(false, 'grab', false)).toBe('closed');
  });
});
