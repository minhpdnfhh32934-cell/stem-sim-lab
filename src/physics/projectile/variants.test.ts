import { describe, expect, it, vi } from 'vitest';
import { Camera } from '../render/camera';
import { lessonOf, lessonSims, loadScene } from '../registry';
import type { DrawOptions, ThemeColors } from '../types';
import { droneDrop, horizontalProjectile, obliqueProjectile, shotPut, tableEdge } from './scenes';
import {
  DRONE_DROP_DEFAULTS,
  DRONE_LANDING_MAT,
  DRONE_LANDING_MAT_DISTANCE,
  GLASS_MARBLE,
  SHOT_PUT,
  SHOT_PUT_DEFAULTS,
} from './variants';

const colors = new Proxy({}, { get: () => '#000' }) as ThemeColors;
const opts: DrawOptions = {
  vectors: true,
  intervened: false,
  trail: false,
  selected: null,
  locale: 'vi',
  colors,
  time: 1,
};

function canvasContext() {
  const methods = new Map<PropertyKey, ReturnType<typeof vi.fn>>();
  return new Proxy(
    {},
    {
      get: (_target, key) =>
        key === 'font'
          ? '12px sans-serif'
          : key === 'measureText'
            ? (value: string) => ({ width: value.length * 7 })
            : key === 'createLinearGradient' || key === 'createRadialGradient'
              ? () => ({ addColorStop: vi.fn() })
              : (methods.get(key) ?? methods.set(key, vi.fn()).get(key)),
      set: () => true,
    },
  ) as CanvasRenderingContext2D & {
    arc: ReturnType<typeof vi.fn>;
    fill: ReturnType<typeof vi.fn>;
    fillText: ReturnType<typeof vi.fn>;
    stroke: ReturnType<typeof vi.fn>;
  };
}

describe('horizontal projectile lesson variants', () => {
  it('keeps the tower defaults and gives the drone its own assumed starting values', async () => {
    expect(droneDrop.engineId).toBe(horizontalProjectile.engineId);
    expect(tableEdge.engineId).toBe(horizontalProjectile.engineId);
    expect(horizontalProjectile.defaults).toEqual({ v0: 10, h0: 45, m: 0.5, g: 9.81 });
    expect(droneDrop.defaults).toEqual(DRONE_DROP_DEFAULTS);
    expect(droneDrop.defaults).not.toEqual(horizontalProjectile.defaults);
    expect(lessonSims('horizontalProjectile').map((sim) => sim.id)).toEqual([
      'horizontalProjectile',
      'droneDrop',
      'tableEdge',
    ]);
    expect(lessonOf('droneDrop')).toBe('horizontalProjectile');
    expect(lessonOf('tableEdge')).toBe('horizontalProjectile');
    expect((await loadScene('droneDrop')).engineId).toBe('phys.projectile');
    expect((await loadScene('tableEdge')).engineId).toBe('phys.projectile');

    for (const g of [9.8, 9.81, 10]) {
      const old = horizontalProjectile.solve({ ...horizontalProjectile.defaults, g }, 'vi');
      const copy = droneDrop.solve({ ...droneDrop.defaults, g }, 'vi');
      expect(old.answers.find((answer) => answer.id === 'range')?.value).not.toBe(
        copy.answers.find((answer) => answer.id === 'range')?.value,
      );
    }
    expect(
      droneDrop.solve(droneDrop.defaults, 'vi').answers.find((answer) => answer.id === 'range')
        ?.value,
    ).toBeCloseTo(DRONE_LANDING_MAT_DISTANCE, 12);
  });

  it('uses a short workshop frame and keeps the assumed marble size visible in 2D', () => {
    const p = tableEdge.defaults;
    const bounds = tableEdge.view(p);
    expect(bounds.xMin).toBeLessThan(-1.5);
    expect(bounds.xMax).toBeGreaterThanOrEqual(1.25);
    expect(bounds.yMax).toBeLessThan(2);
    const ctx = canvasContext();
    const cam = new Camera();
    cam.fit(bounds);
    tableEdge.draw({ ctx, cam, state: new Float64Array(16), p, opts });
    expect(ctx.arc.mock.calls.length).toBeGreaterThan(0);
    expect(GLASS_MARBLE.diameter).toBe(0.016);
  });

  it('numbers the ruler with digits that tell marks apart, and never over one another', () => {
    const p = { ...tableEdge.defaults, v0: 4 };
    const ruler = (width: number) => {
      const ctx = canvasContext();
      const cam = new Camera();
      cam.resize(width, 600);
      cam.fit(tableEdge.view(p));
      tableEdge.draw({
        ctx,
        cam,
        state: new Float64Array(16),
        p,
        opts: { ...opts, locale: 'en' },
      });
      return ctx.fillText.mock.calls
        .map((call) => ({ text: String(call[0]), x: Number(call[1]) }))
        .filter(({ text }) => /^\d\.\d m$|^\d m$/.test(text));
    };
    const wide = ruler(1400).map(({ text }) => text);
    expect(wide).toContain('1.2 m');
    expect(wide).toContain('1.4 m');
    for (const width of [480, 800, 1400]) {
      const xs = ruler(width).map(({ x }) => x);
      expect(xs.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < xs.length; i++)
        expect((xs[i] ?? 0) - (xs[i - 1] ?? 0)).toBeGreaterThanOrEqual(50);
    }
  });

  it('draws the drone and parcel as separate 2D shapes', () => {
    const ctx = canvasContext();
    const cam = new Camera();
    const p = droneDrop.defaults;
    const bounds = droneDrop.view(p);
    expect(bounds.xMin).toBeLessThan(DRONE_LANDING_MAT_DISTANCE - DRONE_LANDING_MAT.width / 2);
    expect(bounds.xMax).toBeGreaterThan(DRONE_LANDING_MAT_DISTANCE + DRONE_LANDING_MAT.width / 2);
    expect(bounds.yMin).toBeLessThan(0);
    expect(bounds.yMax).toBeGreaterThan((p.h0 ?? 0) + 0.25);
    cam.fit(bounds);
    droneDrop.draw({ ctx, cam, state: new Float64Array(16), p, opts });
    expect(ctx.arc.mock.calls.length).toBeGreaterThan(0);
    expect(ctx.fill.mock.calls.length).toBeGreaterThan(0);
    expect(ctx.stroke.mock.calls.length).toBeGreaterThan(0);
  });

  it('adds shot put as a lesson-only projectile with the requested defaults and sliders', async () => {
    expect(shotPut.engineId).toBe('phys.projectile');
    expect(shotPut.defaults).toEqual(SHOT_PUT_DEFAULTS);
    expect(SHOT_PUT).toMatchObject({ mass: 7.26, diameter: 0.12, cd: 0.47 });
    expect(lessonSims('obliqueProjectile').map((sim) => sim.id)).toEqual([
      'obliqueProjectile',
      'shotPut',
      'basketShot',
      'basketShotDrag',
    ]);
    expect(lessonOf('shotPut')).toBe('obliqueProjectile');
    expect((await loadScene('shotPut')).engineId).toBe(obliqueProjectile.engineId);
    expect((await loadScene('shotPut')).id).toBe('shotPut');
    expect(shotPut.params.find((param) => param.key === 'angle')).toMatchObject({
      min: 0,
      max: 80,
      step: 1,
      unit: 'deg',
    });
    expect(shotPut.params.find((param) => param.key === 'v0')).toMatchObject({ min: 6, max: 15 });
    expect(shotPut.params.find((param) => param.key === 'h0')).toMatchObject({
      min: 1.5,
      max: 2.3,
      step: 0.1,
    });
    const range = shotPut
      .solve(shotPut.defaults, 'vi')
      .answers.find((answer) => answer.id === 'range');
    expect(range?.value).toBeGreaterThan(0);
  });
});
