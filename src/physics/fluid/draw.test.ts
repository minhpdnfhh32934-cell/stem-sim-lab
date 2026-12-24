import { describe, expect, it } from 'vitest';
import type { Params, PhysicsScene } from '../types';
import { drawn, meet, STAGE } from '../field/testing';
import { ballRise } from './ballRise/scenes';
import { FL, FluidFallEngine } from './engine';
import { fluidFall } from './scenes';

function at(scene: PhysicsScene, p: Params, end: boolean) {
  const engine = new FluidFallEngine();
  engine.reset(scene.engineParams?.(p) ?? p);
  while (end && !engine.finished()) engine.step();
  const state = new Float64Array(engine.stateSize);
  engine.readState(state);
  return { state, time: engine.time() };
}

describe('bodies in a fluid, in 2D', () => {
  const air = { ...fluidFall.defaults, H: 8 };
  const cases: [string, Params][] = [
    ['air 8 m', air],
    ['air 200 m', { ...air, H: 200 }],
    ['sinking in water', { ...air, fluid: 1, m: 0.1, H: 2 }],
    ['rising in water', { ...air, fluid: 1, H: 2 }],
  ];

  it('names both balls, where they are', () => {
    for (const end of [false, true]) {
      const { state } = at(fluidFall, air, end);
      const { texts, cam } = drawn(fluidFall, air, state);
      for (const [word, y] of [
        ['không khí', state[FL.y] ?? NaN],
        ['chân không', Math.max(0, state[FL.yVac] ?? NaN)],
      ] as const) {
        const name = texts.find((m) => m.text === word);
        expect(Math.abs((name?.y0 ?? NaN) + 7 - cam.toScreen(0, y).sy), word).toBeLessThan(4);
      }
    }
  });

  it('keeps the forces, their names and the balls in the picture and apart', () => {
    for (const [what, p] of cases)
      for (const end of [false, true]) {
        const { marks, texts } = drawn(fluidFall, p, at(fluidFall, p, end).state);
        for (const m of marks.filter((mark) => mark.color === 'force' || mark.color === 'text')) {
          expect(m.y1, `${what} ${m.text}`).toBeLessThanOrEqual(STAGE.height);
          expect(m.y0, `${what} ${m.text}`).toBeGreaterThanOrEqual(0);
        }
        for (const [i, one] of texts.entries())
          for (const other of texts.slice(i + 1))
            expect(meet(one, other), `${what}: ${one.text} / ${other.text}`).toBe(false);
      }
  });

  it('gives each curve the colour of its ball, and shows the fall for a few seconds', () => {
    for (const id of ['speed', 'distance'])
      expect(fluidFall.graphs.find((g) => g.id === id)?.series.map((s) => s.color)).toEqual([
        '--chart-2',
        '--chart-5',
      ]);
    const { time } = at(fluidFall, air, true);
    const seconds = time / (fluidFall.suggestedSpeed?.(air) ?? 1);
    expect(seconds).toBeGreaterThan(3);
    expect(seconds).toBeLessThan(7);
  });

  it('shows a timer beside the tank: a dash, then the time to the surface', () => {
    const p = ballRise.defaults;
    for (const end of [false, true]) {
      const { state, time } = at(ballRise, p, end);
      const { texts } = drawn(ballRise, p, state, { time: end ? time : 0 });
      const name = texts.find((m) => m.text === 't mặt nước');
      const reading = texts.find((m) => (end ? / s$/.test(m.text) : m.text === '–'));
      expect(name).toBeDefined();
      expect(reading).toBeDefined();
      if (name && reading) {
        expect(meet(name, reading)).toBe(false);
        expect((name.x0 + name.x1) / 2).toBeCloseTo((reading.x0 + reading.x1) / 2, 6);
      }
    }
  });
});
