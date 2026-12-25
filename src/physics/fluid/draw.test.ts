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
  const air: Params = { ...fluidFall.defaults, H: 8 };
  const cases: [string, Params][] = [
    ['air 8 m', air],
    ['air 200 m', { ...air, H: 200 }],
    ['sinking in water', { ...air, fluid: 1, m: 0.1, H: 2 }],
    ['rising in water', { ...air, fluid: 1, H: 2 }],
  ];

  it('names both balls, where they are, and rests them on the ground', () => {
    for (const end of [false, true]) {
      const { state } = at(fluidFall, air, end);
      const { texts, marks, cam } = drawn(fluidFall, air, state);
      for (const [word, y] of [
        ['không khí', state[FL.y] ?? NaN],
        ['chân không', Math.max(0, state[FL.yVac] ?? NaN)],
      ] as const) {
        const name = texts.find((m) => m.text === word);
        // Drawn larger (at least 7 px), a ball stands that much higher.
        const drawnR = Math.max(0.012 * 8, 7 / cam.scale);
        const centre = cam.toScreen(0, y + drawnR - (air.r ?? 0)).sy;
        expect(Math.abs((name?.y0 ?? NaN) + 7 - centre), word).toBeLessThan(6);
        // The ground line never runs through the name.
        expect(name?.y1, word).toBeLessThan(cam.toScreen(0, -(air.r ?? 0)).sy);
      }
      // Nor through a ball: the lowest point of the circle, as drawn, is on it at the end.
      const line = cam.toScreen(0, -(air.r ?? 0)).sy;
      for (const color of ['body', 'bodyAlt']) {
        const ball = marks.find((m) => m.op === 'fill' && m.color === color);
        expect(ball?.y1, color).toBeLessThanOrEqual(line + 1e-6);
        if (end) expect(ball?.y1, color).toBeCloseTo(line, 6);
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
      const { texts, cam } = drawn(ballRise, p, state, { time: end ? time : 0 });
      const name = texts.find((m) => m.text === 'Thời gian tới mặt nước');
      const reading = texts.find((m) => (end ? / s$/.test(m.text) : m.text === '–'));
      expect(name).toBeDefined();
      expect(reading).toBeDefined();
      if (name && reading) {
        expect(meet(name, reading)).toBe(false);
        // Over its box, and clear of the tank (its left wall at −0.3 m).
        expect(name.x1).toBeGreaterThan(reading.x1);
        expect(name.x1).toBeLessThan(cam.toScreen(-0.34, 0).sx);
      }
    }
  });

  it('writes the weight of the light ball where its arrow would be hidden by the ball', () => {
    const weightOf = (m: number) =>
      drawn(ballRise, { ...ballRise.defaults, m }, at(ballRise, ballRise.defaults, false).state)
        .texts.map((mark) => mark.text)
        .filter((text) => text.startsWith('P'));
    expect(weightOf(0.05)).toEqual(['P = 0,491 N (rất nhỏ)']);
    expect(weightOf(0.3)).toEqual(['P']);
  });
});
