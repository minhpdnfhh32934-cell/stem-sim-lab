import { afterEach, describe, expect, it, vi } from 'vitest';

// Every drawing call is recorded; the scale of the arrows stays the real one.
vi.mock('../render/draw', async (original) => {
  const real = await original<typeof import('../render/draw')>();
  return Object.fromEntries(
    Object.entries(real).map(([name, value]) => [name, name === 'vectorScale' ? value : vi.fn()]),
  );
});

import { createEngine } from '@/core/sim/engine';
import '@/workers/engines';
import { newtonThirdLaw } from '../thirdlaw/scenes';
import { HANG } from '../tension/model';
import { pulley } from '../pulley/scenes';
import { stringTension } from '../tension/scenes';
import { inclinedPlane } from '../incline/scenes';
import { workPower } from '../work/scenes';
import { rampWinch } from '../incline/rampWinch/scenes';
import { bagSlide } from '../incline/bagSlide/scenes';
import { DUMP_CRATE } from '../incline/dumpBed/variants';
import { dumpBed } from '../incline/dumpBed/scenes';
import { airTrack } from '../collision/airTrack/scenes';
import { Camera } from '../render/camera';
import * as pen from '../render/draw';
import type { DrawOptions, Params, PhysicsScene, ThemeColors } from '../types';
import { forceComposition } from './scenes';

const D = Math.PI / 180;
/** Every colour by its own name. */
const colors = new Proxy({}, { get: (_t, k) => String(k) }) as ThemeColors;

/** Draws a scene at time `t` on the stage of a 1366×768 window; the calls are in the mocks. */
async function draw(
  scene: PhysicsScene,
  over: Params = {},
  t = 0,
  options: Partial<DrawOptions> = {},
) {
  vi.clearAllMocks();
  const p = { g: 9.81, ...scene.defaults, ...over };
  const engine = await createEngine(scene.engineId);
  engine.reset(scene.engineParams?.(p) ?? p);
  for (let i = 0; i < Math.round(t / engine.dt); i++) engine.step();
  const state = new Float64Array(engine.stateSize);
  engine.readState(state);
  const cam = new Camera();
  cam.resize(808, 385);
  cam.fit(scene.view(p));
  scene.draw({
    ctx: new Proxy({}, { get: () => () => undefined, set: () => true }) as CanvasRenderingContext2D,
    cam,
    state,
    p,
    opts: {
      vectors: true,
      intervened: false,
      trail: false,
      selected: null,
      locale: 'vi',
      colors,
      time: t,
      ...options,
    },
  });
  return cam;
}
/** The arrows drawn: name, foot, vector and colour. */
const arrows = () =>
  [...vi.mocked(pen.arrow).mock.calls, ...vi.mocked(pen.forceArrow).mock.calls].map(
    ([, , x, y, dx, dy, color, name]) => ({ name, x, y, dx, dy, color }),
  );
const texts = () => vi.mocked(pen.text).mock.calls.map((call) => call[4]);

afterEach(() => vi.clearAllMocks());

describe('what the stage of the force lessons names', () => {
  it('forces on a table: a component too short for its name goes without', async () => {
    await draw(forceComposition, { count: 2, F1: 10, F2: 10, a1: 0, a2: 90 * D });
    expect(texts()).toEqual(expect.arrayContaining(['F₁', 'F₂', 'F_x', 'F_y']));
    await draw(forceComposition, { count: 2, F1: 10, F2: 10, a1: 0, a2: 170 * D });
    expect(texts()).toEqual(expect.arrayContaining(['F₁', 'F₂']));
    expect(texts().join()).not.toMatch(/F_[xy]/);
  });

  it('hanging lamp: the weight starts at the lamp and the lower string pulls the knot', async () => {
    await draw(stringTension, { strings: 2 });
    const [weight, lower] = arrows();
    expect(weight).toMatchObject({ name: 'P', x: 0, y: -HANG.depth - HANG.drop, color: 'force' });
    expect(lower).toMatchObject({ x: 0, y: -HANG.depth, color: 'force' });
    expect(lower?.dy).toBe(weight?.dy);
    // Its arrow stays on the lower string, which ends on top of the lamp.
    expect(-(lower?.dy ?? 0)).toBeLessThan(HANG.drop - HANG.lamp * 0.4);
    expect(texts()).toEqual(expect.arrayContaining(['T₃', 'α₁ = 30°', 'α₂ = 60°']));

    await draw(stringTension, { strings: 1 });
    expect(arrows().map(({ name }) => name)).toEqual(['P', 'T']);
    expect(texts().join()).not.toMatch(/α|T₃/);
  });

  it('slope: the block rests on it at both ends, and every force is named inside the picture', async () => {
    for (const [scene, t] of [
      [inclinedPlane, 0],
      [inclinedPlane, 1.6],
      [workPower, 0],
      [workPower, 2.6],
    ] as const)
      for (const theta of [10 * D, 30 * D, 55 * D]) {
        const at = `${scene.id} ${String(t)} ${String(theta)}`;
        const cam = await draw(scene, { theta, m: 5, F: scene === workPower ? 80 : 0 }, t);
        const [foot, , top] = vi.mocked(pen.polygon).mock.calls[0]?.[2] ?? [];
        const box = vi.mocked(pen.block).mock.calls[0];
        // The block's two lower corners, half its length each way from its middle along the slope.
        const middle = (box?.[2] ?? 0) + ((box?.[5] ?? 0) / 2) * Math.sin(theta);
        const half = ((box?.[4] ?? 0) / 2) * Math.cos(theta);
        expect(middle - half, at).toBeGreaterThanOrEqual((foot?.x ?? 0) - 1e-9);
        expect(middle + half, at).toBeLessThanOrEqual((top?.x ?? 0) + 1e-9);
        for (const { x, y, dx, dy, name } of arrows()) {
          const { sx, sy } = cam.toScreen(x + dx, y + dy);
          expect(sx, `${at} ${String(name)}`).toBeGreaterThan(30);
          expect(sx, `${at} ${String(name)}`).toBeLessThan(808 - 30);
          // Clear of the title above and of the axis numbers below.
          expect(sy, `${at} ${String(name)}`).toBeGreaterThan(40 + 22);
          expect(sy, `${at} ${String(name)}`).toBeLessThan(385 - 38);
        }
      }
  });

  it('pulley: the table stands still, and m₁ has all four of its forces', async () => {
    const left = async (t: number) => {
      await draw(pulley, { config: 1 }, t);
      return vi.mocked(pen.polygon).mock.calls[0]?.[2][0]?.x;
    };
    expect(await left(0.8)).toBe(await left(0));
    for (const config of [1, 2]) {
      await draw(pulley, { config, m2: config }, 0.3);
      const on = arrows().filter(({ x }) => x < 0);
      expect(on.map(({ name }) => name)).toEqual(['P₁', 'N', 'T', 'F_ms']);
      // N is as large as m₁g cos θ, on the scale of the weight.
      const [P, N] = on;
      const cos = config === 1 ? 1 : Math.cos(30 * D);
      expect(Math.hypot(N?.dx ?? 0, N?.dy ?? 0)).toBeCloseTo(-(P?.dy ?? 0) * cos, 9);
    }
  });

  it('air track: the arrows pass above both gates, which stand on the bench', async () => {
    await draw(airTrack, {}, 0.7);
    const gates = vi
      .mocked(pen.line)
      .mock.calls.filter(([, , x0, y0, x1, y1]) => x0 === x1 && y0 === -0.12 && y1 > 0.1);
    expect(gates).toHaveLength(2);
    expect(arrows().map(({ name }) => name)).toContain('v₁');
    for (const { y } of arrows())
      for (const [, , , , , top] of gates) expect(y).toBeGreaterThan(top + 0.02);
  });

  it('winch: the work grows as one column with its joules, and has no name before it starts', async () => {
    await draw(rampWinch);
    expect(texts().join()).not.toMatch(/ J/);
    await draw(rampWinch, {}, 7.5);
    // 40 kg · 9,81 · 1 m, and 0,3 · 40 · 9,81 · cos θ over 3 m.
    expect(texts()).toEqual(expect.arrayContaining(['có ích 392,4 J', 'A_F = 725,4 J']));
    const [useful, friction] = vi
      .mocked(pen.polygon)
      .mock.calls.map((call) => call[2].map(({ y }) => y))
      .slice(-2);
    expect(Math.min(...(useful ?? []))).toBe(0);
    expect(Math.min(...(friction ?? []))).toBe(Math.max(...(useful ?? [])));
    // The names of short parts, just after the start, keep a line's distance.
    const cam = await draw(rampWinch, {}, 0.1);
    const names = vi
      .mocked(pen.text)
      .mock.calls.filter((call) => / J$/.test(call[4]))
      .map((call) => cam.toScreen(0, call[3]).sy);
    expect(names).toHaveLength(3);
    expect((names[0] ?? 0) - (names[1] ?? 0)).toBeGreaterThan(14);
    expect((names[1] ?? 0) - (names[2] ?? 0)).toBeGreaterThan(14);
  });

  it('tipping bed: every arrow comes out of the crate, and θ stands under the frame', async () => {
    await draw(dumpBed);
    const [weight, normal, friction] = arrows();
    const half = Math.hypot(DUMP_CRATE.length, DUMP_CRATE.height) / 2;
    for (const force of [weight, normal])
      expect(Math.hypot(force?.dx ?? 0, force?.dy ?? 0)).toBeGreaterThan(half);
    // From the uphill edge of the crate, up along the bed.
    const theta = dumpBed.defaults.theta ?? 0;
    expect(Math.atan2(friction?.dy ?? 0, friction?.dx ?? 0)).toBeCloseTo(theta, 9);
    expect((friction?.x ?? 0) - (weight?.x ?? 0)).toBeGreaterThan(0.3);
    const angle = vi.mocked(pen.text).mock.calls.find((call) => call[4] === 'θ = 25°');
    expect(angle?.[3]).toBeLessThan(0.8);
  });

  it('sliding bag: "0 m" stands at the start line', async () => {
    await draw(bagSlide);
    const start = vi.mocked(pen.text).mock.calls.find((call) => call[4] === '0 m');
    expect(start?.[2]).toBe(0);
  });

  it('two carts: says why the total momentum changes, only while it does', async () => {
    const note = () => texts().filter((value) => value.includes('ngoại lực')).length;
    await draw(newtonThirdLaw, {}, 0.1);
    expect(note()).toBe(0);
    await draw(newtonThirdLaw, {}, 2);
    expect(note()).toBe(1);
    // Named below its cart, not at the arrow's tip.
    const friction = vi.mocked(pen.text).mock.calls.filter((call) => call[4].startsWith('F_ms'));
    expect(friction.map((call) => call[5])).toEqual(['acceleration', 'acceleration']);
  });
});
