import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { makeOpenHand } from '../../testing';
import type { HandFrame } from '../../types';
import { BOX, THINGS } from './lab';
import { atDepth, distanceOf, fovOf, jointsAround, overBench, rayAt, REACH, ROOM } from './space';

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

function cameraOf(aspect: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(fovOf(aspect), aspect, 0.05, 20);
  camera.position.set(...ROOM.eye);
  camera.lookAt(...ROOM.lookAt);
  camera.updateMatrixWorld();
  return camera;
}
const onScreen = (camera: THREE.Camera, p: THREE.Vector3) => {
  const { x, y } = p.clone().project(camera);
  return { u: (x + 1) / 2, v: (1 - y) / 2 };
};

describe('the hand in the test room', () => {
  it('reads the distance whichever way the hand is turned', () => {
    for (const aspect of [4 / 3, 16 / 9]) {
      expect(distanceOf(seen(0.5, 0, aspect), aspect)).toBeCloseTo(0.5, 6);
      expect(distanceOf(seen(0.3, 1.2, aspect), aspect)).toBeCloseTo(0.3, 6);
    }
    const flat = { ...seen(0.5), image: Array.from({ length: 21 }, () => ({ x: 1, y: 1, z: 0 })) };
    expect(distanceOf(flat, 4 / 3)).toBeNull();
  });

  it('everything on the bench is seen well inside the view of a 1366 × 768 window', () => {
    const camera = cameraOf((1366 - 272) / 768);
    const places = [...THINGS.map((thing) => thing.at), [BOX.x, 0, BOX.z] as const];
    for (const [x, y, z] of places) {
      const { u, v } = onScreen(camera, new THREE.Vector3(x, y, z));
      expect(u).toBeGreaterThan(0.1);
      expect(u).toBeLessThan(0.9);
      expect(v).toBeGreaterThan(0.1);
      expect(v).toBeLessThan(0.8);
    }
  });

  it('every place in reach is seen, in a narrow window too', () => {
    expect(fovOf(1.4)).toBe(ROOM.fov);
    for (const aspect of [0.5, 628 / 768, 1.1, 1.6, 2.2])
      for (const x of [-REACH.x - 0.06, REACH.x + 0.06])
        for (const z of [REACH.near, REACH.far]) {
          const { u, v } = onScreen(cameraOf(aspect), new THREE.Vector3(x, 0, z));
          expect(Math.min(u, v, 1 - u, 1 - v)).toBeGreaterThan(-1e-9);
        }
  });

  it('a hand is over the bench where the person looks', () => {
    const camera = cameraOf(1.6);
    const ray = new THREE.Ray();
    const p = new THREE.Vector3();
    overBench(rayAt(camera, 0.4, 0.6, ray), p);
    expect(p.y).toBeCloseTo(0.04, 9);
    expect(onScreen(camera, p).u).toBeCloseTo(0.4, 6);
    expect(onScreen(camera, p).v).toBeCloseTo(0.6, 6);
    // Above the far edge it goes up.
    overBench(rayAt(camera, 0.5, 0.2, ray), p);
    expect(p.z).toBeCloseTo(REACH.far, 9);
    expect(p.y).toBeGreaterThan(0.3);
    // Never out of reach, wherever it points.
    for (const u of [0, 0.5, 1])
      for (const v of [0, 0.3, 0.7, 1]) {
        overBench(rayAt(camera, u, v, ray), p);
        expect(Math.abs(p.x)).toBeLessThanOrEqual(REACH.x);
        expect(p.y).toBeLessThanOrEqual(REACH.top);
        expect(p.z).toBeGreaterThanOrEqual(REACH.far);
        expect(p.z).toBeLessThanOrEqual(REACH.near);
      }
  });

  it('a thing held at one depth comes along the bench when the hand goes lower', () => {
    const camera = cameraOf(1.6);
    const ray = new THREE.Ray();
    const p = new THREE.Vector3();
    let [y, z] = [Infinity, -0.2];
    for (let v = 0.3; v <= 0.7; v += 0.01) {
      atDepth(rayAt(camera, 0.5, v, ray), -0.2, 0.04, p);
      expect(onScreen(camera, p).v).toBeCloseTo(v, 6);
      expect(p.y).toBeLessThanOrEqual(y + 1e-9);
      expect(p.z).toBeGreaterThanOrEqual(z - 1e-9);
      [y, z] = [p.y, p.z];
    }
    expect(y).toBeCloseTo(0.04, 9);
    expect(z).toBeGreaterThan(-0.1);
  });

  it('nor does it jump to the far edge at the bottom of a very narrow window', () => {
    const camera = cameraOf(0.3);
    const p = new THREE.Vector3();
    for (let v = 0.8; v <= 1; v += 0.02) {
      atDepth(rayAt(camera, 0.6, v, new THREE.Ray()), -0.2, 0.04, p);
      expect(p.y).toBeCloseTo(0.04, 9);
      expect(p.x).toBeGreaterThan(0);
    }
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
});
