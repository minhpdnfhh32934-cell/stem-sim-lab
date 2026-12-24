import { describe, expect, it } from 'vitest';
import type { Params, PhysicsScene } from '../types';
import { drawn, meet, STAGE, type Mark } from '../field/testing';
import { projectile } from './analytic';
import { ProjectileEngine, PS } from './engine';
import {
  basketShot,
  basketShotDrag,
  droneDrop,
  freeFall,
  horizontalProjectile,
  obliqueProjectile,
  shotPut,
  tableEdge,
} from './scenes';

/** The engine's state when the run begins (0) or ends (1). */
function at(scene: PhysicsScene, p: Params, end: boolean): Float64Array {
  const engine = new ProjectileEngine();
  engine.reset(scene.engineParams?.(p) ?? p);
  while (end && !engine.finished()) engine.step();
  const state = new Float64Array(engine.stateSize);
  engine.readState(state);
  return state;
}

/** Default values, the corners of the speed and height sliders, and a fast throw from low down. */
const settings = (scene: PhysicsScene): Params[] => {
  const range = (key: string) => scene.params.find((param) => param.key === key);
  return [
    scene.defaults,
    ...(['min', 'max'] as const).flatMap((v) =>
      (['min', 'max'] as const).map((h) => ({
        ...scene.defaults,
        v0: range('v0')?.[v] ?? 0,
        h0: range('h0')?.[h] ?? 0,
      })),
    ),
    { ...scene.defaults, v0: range('v0')?.max ?? 0, h0: (range('h0')?.max ?? 0) / 10 },
  ];
};

const throws = [freeFall, horizontalProjectile, obliqueProjectile, droneDrop, tableEdge, shotPut];

describe('the throws in 2D', () => {
  it('keeps the arrows and their names in the picture and apart, from launch to landing', () => {
    for (const scene of throws)
      for (const p of settings(scene))
        for (const end of [false, true]) {
          const { marks, texts } = drawn(scene, p, at(scene, p, end));
          const what = `${scene.id} ${JSON.stringify(p)} ${end ? 'landing' : 'launch'}`;
          const of = (color: string) => marks.filter((m) => m.color === color);
          for (const m of [...of('velocity'), ...of('acceleration')]) {
            expect(m.y1, `${what} ${m.text}`).toBeLessThanOrEqual(STAGE.height);
            expect(m.y0, `${what} ${m.text}`).toBeGreaterThanOrEqual(0);
            expect(m.x0, `${what} ${m.text}`).toBeGreaterThanOrEqual(0);
            expect(m.x1, `${what} ${m.text}`).toBeLessThanOrEqual(STAGE.width);
          }
          const a = texts.find((m) => m.text === 'a');
          for (const m of of('velocity')) expect(meet(a as Mark, m), what).toBe(false);
        }
  });

  it('measures the range with a line from the launch point to the landing point', () => {
    for (const scene of throws.slice(1))
      for (const p of settings(scene)) {
        const { texts, cam } = drawn(scene, p, at(scene, p, false));
        const label = texts.find((m) => m.text.startsWith('L ='));
        const launch = scene.engineParams?.(p) ?? p;
        const L = projectile({
          v0: launch.v0 ?? 0,
          angle: launch.angle ?? 0,
          h0: launch.h0 ?? 0,
          g: launch.g ?? 0,
        }).range;
        if (!label) {
          expect(L, scene.id).toBeCloseTo(0, 9);
          continue;
        }
        expect((label.x0 + label.x1) / 2).toBeCloseTo(cam.toScreen(L / 2, 0).sx, 6);
        expect(label.y0).toBeGreaterThan(cam.toScreen(0, 0).sy + 19);
        expect(label.y1).toBeLessThanOrEqual(STAGE.height);
      }
  });

  it('gives a vertical throw no range: cos 90° is not quite 0', () => {
    for (const v0 of [5, -5, 20]) {
      const p = { ...freeFall.defaults, v0 };
      const { texts } = drawn(freeFall, p, at(freeFall, p, false));
      expect(texts.filter((m) => m.text.startsWith('L ='))).toEqual([]);
    }
  });

  it('rests the ball on the ground', () => {
    for (const scene of [freeFall, horizontalProjectile, obliqueProjectile, shotPut]) {
      const p = scene.defaults;
      const state = at(scene, p, true);
      const { marks, cam } = drawn(scene, p, state);
      const x = cam.toScreen(state[PS.x] ?? NaN, 0).sx;
      const ball = marks.find(
        (m) => m.op === 'fill' && m.color === 'body' && Math.abs((m.x0 + m.x1) / 2 - x) < 1e-6,
      );
      expect(ball?.y1, scene.id).toBeCloseTo(cam.toScreen(0, 0).sy, 6);
      expect((ball?.x1 ?? 0) - (ball?.x0 ?? 0), scene.id).toBeGreaterThanOrEqual(12);
    }
  });

  it('shows a drone, a parcel and a target one can see, and no tower', () => {
    for (const p of settings(droneDrop)) {
      const { marks, texts } = drawn(droneDrop, p, at(droneDrop, p, false));
      const parcel = marks.find((m) => m.op === 'fill' && m.color === 'body');
      expect((parcel?.x1 ?? 0) - (parcel?.x0 ?? 0)).toBeGreaterThan(13.9);
      expect(texts.map((m) => m.text)).toContain('Đích');
      expect(texts.some((m) => m.text.startsWith('h₀ ='))).toBe(true);
      // Neither under the tools (left) nor under the result line (bottom right) or the title.
      const note = texts.find((m) => m.text === 'Drone và kiện hàng vẽ to hơn thật');
      expect(note?.x0).toBeGreaterThanOrEqual(60);
      expect(note?.x1).toBeLessThan(STAGE.width / 2);
      expect(note?.y1).toBeLessThan(30);
      const names = texts.filter((m) => m.color === 'text' || m.color === 'muted');
      for (const [i, one] of names.entries())
        for (const other of names.slice(i + 1))
          expect(meet(one, other), `${one.text} / ${other.text} ${JSON.stringify(p)}`).toBe(false);
    }
  });

  it('writes no name over another', () => {
    for (const scene of [...throws, basketShot, basketShotDrag])
      for (const locale of ['vi', 'en'] as const) {
        const p = scene.defaults;
        const { marks } = drawn(scene, p, at(scene, p, false), { locale, vectors: false });
        const names = marks.filter((m) => m.op === 'text');
        for (const [i, one] of names.entries())
          for (const other of names.slice(i + 1))
            expect(meet(one, other), `${scene.id}: ${one.text} / ${other.text}`).toBe(false);
      }
  });
});
