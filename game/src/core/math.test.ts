import { describe, expect, it } from 'vitest';
import {
  directionFromYawPitch,
  lerp3,
  nearBox,
  nlerpQuat,
  type Quat,
  quatFromYaw,
  rayBox,
  rotate,
  smoothstep,
  turnView,
  type Vec3,
} from './math';

describe('smoothstep', () => {
  it('clamps to [0, 1] and eases symmetrically', () => {
    expect(smoothstep(-0.5)).toBe(0);
    expect(smoothstep(0)).toBe(0);
    expect(smoothstep(0.5)).toBe(0.5);
    expect(smoothstep(1)).toBe(1);
    expect(smoothstep(2)).toBe(1);
    expect(smoothstep(0.25) + smoothstep(0.75)).toBeCloseTo(1, 12);
  });
});

describe('lerp3', () => {
  it('gives a at 0, b at 1 and the midpoint at ½', () => {
    const a: Vec3 = [1, -2, 3];
    const b: Vec3 = [3, 2, -1];
    expect(lerp3(a, b, 0, [0, 0, 0])).toEqual(a);
    expect(lerp3(a, b, 1, [0, 0, 0])).toEqual(b);
    expect(lerp3(a, b, 0.5, [0, 0, 0])).toEqual([2, 0, 1]);
  });
});

describe('nlerpQuat', () => {
  const yawOf = (q: Quat) => 2 * Math.atan2(q[1], q[3]);

  it('gives a at 0 and b at 1, unit length', () => {
    const a = quatFromYaw(0.2);
    const b = quatFromYaw(0.5);
    const at0 = nlerpQuat(a, b, 0, [0, 0, 0, 1]);
    const at1 = nlerpQuat(a, b, 1, [0, 0, 0, 1]);
    for (let i = 0; i < 4; i++) {
      expect(at0[i]).toBeCloseTo(a[i]!, 12);
      expect(at1[i]).toBeCloseTo(b[i]!, 12);
    }
    const mid = nlerpQuat(a, b, 0.5, [0, 0, 0, 1]);
    expect(Math.hypot(...mid)).toBeCloseTo(1, 12);
    expect(yawOf(mid)).toBeCloseTo(0.35, 12); // symmetric about the middle
  });

  it('takes the short way when b is given as −b', () => {
    const a = quatFromYaw(0.2);
    const b = quatFromYaw(0.4).map((v) => -v) as Quat; // the same rotation, opposite sign
    const mid = nlerpQuat(a, b, 0.5, [0, 0, 0, 1]);
    expect(yawOf(mid)).toBeCloseTo(0.3, 12);
    expect(Math.hypot(...mid)).toBeCloseTo(1, 12);
  });
});

describe('turnView', () => {
  it('turns a view direction into the other view’s direction, and back', () => {
    const views: [number, number][] = [
      [0, 0],
      [0.7, -0.3],
      [-2.4, 0.9],
      [3.1, -1.2],
    ];
    for (const [y0, p0] of views) {
      for (const [y1, p1] of views) {
        const from = directionFromYawPitch(y0, p0, [0, 0, 0]);
        const to = directionFromYawPitch(y1, p1, [0, 0, 0]);
        const out = turnView(from, y0, p0, y1, p1, [0, 0, 0]);
        for (let i = 0; i < 3; i++) expect(out[i]).toBeCloseTo(to[i]!, 12);
      }
    }
    // Any offset keeps its length, and an unchanged view leaves it as it is.
    const v: Vec3 = [0.3, -0.2, -0.9];
    expect(Math.hypot(...turnView(v, 0.4, 0.1, -1, 0.5, [0, 0, 0]))).toBeCloseTo(
      Math.hypot(...v),
      12,
    );
    expect(turnView(v, 0.4, 0.1, 0.4, 0.1, [0, 0, 0]).map((n) => +n.toFixed(12))).toEqual(v);
  });
});

describe('nearBox', () => {
  const DEG = 180 / Math.PI;
  const EYE: Vec3 = [0, 0, 0];
  const AIM: Vec3 = [0, 0, -1];

  it.each([
    ['a rail', [0.6, 0.02, 0.02]],
    ['a bench top', [0.5, 0.3, 0.02]],
    ['a knob', [0.02, 0.02, 0.02]],
  ] as [string, Vec3][])('finds the point of %s nearest the aim, however it lies', (_, half) => {
    let seed = 7;
    const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
    const steps = half.map((h) => Math.ceil(h / 0.01));
    for (let n = 0; n < 60; n++) {
      const q = [random(), random(), random(), random()];
      const turn = q.map((v) => v / Math.hypot(...q)) as Quat;
      const center: Vec3 = [random() * 0.6, random() * 0.6, -1.7 + random() * 0.6];
      // Every centimetre of it.
      let best = -1;
      const at: Vec3 = [0, 0, 0];
      for (let i = -steps[0]!; i <= steps[0]!; i++)
        for (let j = -steps[1]!; j <= steps[1]!; j++)
          for (let k = -steps[2]!; k <= steps[2]!; k++) {
            const local = [i, j, k].map((v, a) => (v / steps[a]!) * half[a]!) as Vec3;
            rotate(turn, local, at);
            const p = at.map((v, a) => v + center[a]!);
            best = Math.max(best, -p[2]! / Math.hypot(...p));
          }
      const out: Vec3 = [0, 0, 0];
      const found = nearBox(EYE, AIM, center, half, turn, out);
      const [angle, grid] = [found, best].map((cos) => Math.acos(Math.min(1, cos)) * DEG);
      expect(angle).toBeLessThan(grid! + 0.001);
      expect(angle).toBeGreaterThan(grid! - 0.3); // between two points of the grid
      expect(rayBox(EYE, out, center, half, turn)).not.toBeNull();
    }
  });

  it('looks a few mm inside the edge, but never past the limit', () => {
    const half: Vec3 = [0.02, 0.02, 0.02];
    const edge = Math.atan(0.05 / 1.02); // its far side
    const out: Vec3 = [0, 0, 0];
    const bend = (limit: number) => {
      const cos = nearBox(EYE, AIM, [0.07, 0, -1], half, [0, 0, 0, 1], out, Math.cos(limit / DEG));
      expect(Math.acos(cos)).toBeCloseTo(edge, 5);
      return Math.atan2(out[0], -out[2]);
    };
    expect(bend(3) * DEG).toBeCloseTo(edge * DEG, 2); // 2.81 degrees
    expect(bend(6)).toBeGreaterThan(edge + 0.003);
  });
});
