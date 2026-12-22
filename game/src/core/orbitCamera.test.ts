import { describe, expect, it } from 'vitest';
import type { Vec3 } from './math';
import {
  dollyToward,
  forwardOf,
  lookAlong,
  orbitAbout,
  orbitPivot,
  pan,
  rightOf,
  upOf,
  viewOf,
  zoomFactor,
  zoomPoint,
  type OrbitPose,
} from './orbitCamera';

const pose = (eye: Vec3, yaw: number, pitch: number): OrbitPose => ({ eye, yaw, pitch });

/** Where `p` is on the screen (tan units: x / z, y / z) seen from `o`. */
function screen(o: OrbitPose, p: Vec3): [number, number] {
  const q = viewOf(o, p, [0, 0, 0]);
  return [q[0] / q[2], q[1] / q[2]];
}

describe('orbitCamera frame', () => {
  it('forward, right and up are orthonormal and right is level (no roll)', () => {
    const o = pose([0, 0, 0], 0.9, -0.5);
    const f = forwardOf(o, [0, 0, 0]);
    const r = rightOf(o, [0, 0, 0]);
    const u = upOf(o, [0, 0, 0]);
    const d = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    expect(d(f, r)).toBeCloseTo(0, 12);
    expect(d(f, u)).toBeCloseTo(0, 12);
    expect(d(r, u)).toBeCloseTo(0, 12);
    expect(r[1]).toBe(0);
    expect(u[1]).toBeGreaterThan(0);
  });

  it('viewOf puts a point ahead on +z and matches three conventions at yaw 0, pitch 0', () => {
    const o = pose([0, 0, 0], 0, 0);
    expect(viewOf(o, [1, 2, -5], [0, 0, 0])).toEqual([1, 2, 5]);
  });

  it('lookAlong is the inverse of forwardOf', () => {
    const o = pose([0, 0, 0], 0, 0);
    lookAlong(o, [-2, -1, 0.5]);
    const f = forwardOf(o, [0, 0, 0]);
    const n = Math.hypot(2, 1, 0.5);
    expect(f[0]).toBeCloseTo(-2 / n, 12);
    expect(f[1]).toBeCloseTo(-1 / n, 12);
    expect(f[2]).toBeCloseTo(0.5 / n, 12);
  });
});

describe('orbitAbout', () => {
  it('keeps an off-centre pivot at its screen place and its distance', () => {
    const o = pose([0.3, 1.2, 2], 0.2, -0.4);
    const pivot: Vec3 = [0.5, 0.4, 0.1]; // not on the view's axis
    const before = screen(o, pivot);
    const dist = Math.hypot(o.eye[0] - 0.5, o.eye[1] - 0.4, o.eye[2] - 0.1);
    orbitAbout(o, pivot, 0.7, -0.3, -1.45, -0.12);
    const after = screen(o, pivot);
    expect(after[0]).toBeCloseTo(before[0], 10);
    expect(after[1]).toBeCloseTo(before[1], 10);
    expect(Math.hypot(o.eye[0] - 0.5, o.eye[1] - 0.4, o.eye[2] - 0.1)).toBeCloseTo(dist, 10);
    expect(o.yaw).toBeCloseTo(0.9, 12);
    expect(o.pitch).toBeCloseTo(-0.7, 12);
    expect(rightOf(o, [0, 0, 0])[1]).toBe(0); // world up stays up
  });

  it('a pure yaw turns the eye round the vertical through the pivot', () => {
    const o = pose([0, 1, 2], 0, -0.3);
    orbitAbout(o, [0, 0, 0], Math.PI / 2, 0, -1.4, 1.4);
    expect(o.eye[0]).toBeCloseTo(2, 10);
    expect(o.eye[1]).toBeCloseTo(1, 10);
    expect(o.eye[2]).toBeCloseTo(0, 10);
  });

  it('clamps the pitch, without jumping a pose already outside the range', () => {
    const o = pose([0, 1, 2], 0, -0.5);
    expect(orbitAbout(o, [0, 0, 0], 0, -3, -1.45, -0.12)).toBeCloseTo(-0.95, 12);
    expect(o.pitch).toBeCloseTo(-1.45, 12);
    const out = pose([0, 0.1, 2], 0, -0.05); // above the top of [-1.45, -0.12]
    orbitAbout(out, [0, 0, 0], 0, 0.2, -1.45, -0.12);
    expect(out.pitch).toBeCloseTo(-0.05, 12); // not farther out
    orbitAbout(out, [0, 0, 0], 0, -0.02, -1.45, -0.12);
    expect(out.pitch).toBeCloseTo(-0.07, 12); // back in by the drag, no jump
  });
});

describe('dollyToward (zoom to the cursor)', () => {
  it('keeps the zoom point at its screen place and scales its distance', () => {
    const o = pose([0, 1, 3], 0.1, -0.3);
    const point: Vec3 = [0.4, 0.2, 0.3];
    const before = screen(o, point);
    const k = dollyToward(o, point, zoomFactor(-200, 0.0012), 0.05, [0, 0, 0], 10);
    expect(k).toBeCloseTo(Math.exp(-0.24), 12);
    const after = screen(o, point);
    expect(after[0]).toBeCloseTo(before[0], 10);
    expect(after[1]).toBeCloseTo(before[1], 10);
    expect(o.yaw).toBe(0.1);
    expect(o.pitch).toBe(-0.3);
  });

  it('stops at the nearest distance to the point', () => {
    const o = pose([0, 0, 1], 0, 0);
    dollyToward(o, [0, 0, 0], 0.01, 0.3, [0, 0, 0], 10);
    expect(o.eye[2]).toBeCloseTo(0.3, 12);
    expect(dollyToward(o, [0, 0, 0], 0.5, 0.3, [0, 0, 0], 10)).toBe(1); // already there
  });

  it('stops at the farthest distance from the centre', () => {
    const o = pose([0, 0, 1], 0, 0);
    dollyToward(o, [0, 0, 0.5], 100, 0.1, [0, 0, 0], 4.5);
    expect(Math.hypot(...o.eye)).toBeCloseTo(4.5, 10);
    expect(dollyToward(o, [0, 0, 0.5], 2, 0.1, [0, 0, 0], 4.5)).toBe(1); // no farther
  });
});

describe('zoomPoint and orbitPivot', () => {
  it('use the hit when there is one', () => {
    const out: Vec3 = [0, 0, 0];
    expect(zoomPoint([1, 2, 3], [0, 0, 5], [0, 0, -1], [0, 0, 0], [0, 0, -1], out)).toEqual([
      1, 2, 3,
    ]);
    expect(orbitPivot([4, 5, 6], [0, 0, 0], out)).toEqual([4, 5, 6]);
  });

  it('miss: the plane through the target facing the view; orbit: the target', () => {
    const out: Vec3 = [0, 0, 0];
    const dir: Vec3 = [0.6, 0, -0.8];
    zoomPoint(null, [0, 0, 5], dir, [0, 0, 1], [0, 0, -1], out);
    expect(out[2]).toBeCloseTo(1, 12);
    expect(out[0]).toBeCloseTo(3, 12);
    expect(orbitPivot(null, [7, 8, 9], out)).toEqual([7, 8, 9]);
  });

  it('miss with the plane behind: as far along the ray as the target', () => {
    const out: Vec3 = [0, 0, 0];
    zoomPoint(null, [0, 0, 0], [0, 0, -1], [0, 0, 2], [0, 0, -1], out);
    expect(out).toEqual([0, 0, -2]);
  });
});

describe('pan', () => {
  it('moves the point at the target depth with the pointer, eye and target together', () => {
    const o = pose([0, 0, 2], 0, 0);
    const target: Vec3 = [0, 0, 0];
    const fov = Math.PI / 3;
    const height = 600;
    // A point at the target, then the view slid by 100 px right and 50 px down.
    const before = screen(o, [0, 0, 0]);
    pan(o, target, 100, 50, fov, height);
    const after = screen(o, [0, 0, 0]);
    const perPx = (2 * Math.tan(fov / 2)) / height; // tan units per CSS px
    expect(after[0] - before[0]).toBeCloseTo(100 * perPx, 10); // right
    expect(after[1] - before[1]).toBeCloseTo(-50 * perPx, 10); // down
    expect(target[0] - o.eye[0]).toBeCloseTo(0, 12);
    expect(o.eye[2] - target[2]).toBeCloseTo(2, 12);
  });
});
