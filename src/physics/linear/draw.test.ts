import { describe, expect, it } from 'vitest';
import type { PhysicsScene } from '@/physics/types';
import { drawn, meet } from '../field/testing';
import { catchUp } from './catchUp/scenes';
import { uniformAcceleration, uniformMotion } from './scenes';

/** Colour tokens of the stage and of the graphs for the same body. */
const CHART = { body: '--chart-2', bodyAlt: '--chart-5' };

const start = (scene: PhysicsScene, p: Record<string, number>) =>
  scene === catchUp
    ? new Float64Array([0.256, 0.5, 0.5, 0, 2.013, 1, 0, 0])
    : new Float64Array([p.xA ?? 0, p.vA ?? 0, p.aA ?? 0, p.xB ?? 0, p.vB ?? 0, p.aB ?? 0]);

describe('the straight-line lessons in 2D', () => {
  it('two cars share one road, told apart by lane, name and colour', () => {
    const p = { ...uniformMotion.defaults };
    const state = start(uniformMotion, p);
    const { marks, texts, cam } = drawn(uniformMotion, p, state);
    for (const color of ['body', 'bodyAlt'])
      expect(marks.some((m) => m.op === 'fill' && m.color === color)).toBe(true);
    // Both stand on the road, each in its own half; no car hangs over the ground.
    const road = marks.find((m) => m.op === 'fill' && m.color === 'panel');
    const middle = ((road?.y0 ?? NaN) + (road?.y1 ?? NaN)) / 2;
    const [a, b] = uniformMotion.bodies.map((body) => {
      const at = body.position(state, p);
      return cam.toScreen(at.x, at.y).sy;
    });
    expect(a).toBeGreaterThan(middle);
    expect(a).toBeLessThan(road?.y1 ?? -Infinity);
    expect(b).toBeLessThan(middle);
    expect(b).toBeGreaterThan(road?.y0 ?? Infinity);
    // Metres along the road only: a lane's height is no distance.
    expect(uniformMotion.axisUnit).toBeNull();
    const metres = texts.filter((m) => m.text.endsWith(' m') && m.color === 'muted');
    expect(metres.length).toBeGreaterThanOrEqual(4);
    expect(texts.some((m) => m.text === '100 m')).toBe(true);
    const names = texts.filter((m) => m.color === 'muted');
    for (const [i, one] of names.entries())
      for (const other of names.slice(i + 1))
        expect(meet(one, other), `${one.text} ${other.text}`).toBe(false);
  });

  it('keeps the acceleration arrow and its name off the ground line and off the velocity', () => {
    const p = { ...uniformAcceleration.defaults };
    const { marks, texts } = drawn(uniformAcceleration, p, start(uniformAcceleration, p));
    const ground = marks.find((m) => m.op === 'stroke' && m.color === 'ground');
    const a = marks.filter((m) => m.color === 'acceleration');
    const v = marks.filter((m) => m.color === 'velocity');
    expect(a.length).toBeGreaterThan(1);
    for (const mark of a) {
      expect(mark.y1).toBeLessThan(ground?.y0 ?? -Infinity);
      for (const other of v) expect(meet(mark, other)).toBe(false);
    }
    expect(texts.filter((m) => m.text === 'v')).toHaveLength(1);
  });

  it('draws the graphs of two bodies in the colours of the bodies', () => {
    for (const scene of [uniformMotion, uniformAcceleration, catchUp])
      for (const graph of scene.graphs)
        for (const series of graph.series)
          expect(series.color, `${scene.id} ${series.id}`).toBe(
            series.id.endsWith('B') ? CHART.bodyAlt : CHART.body,
          );
    const { marks } = drawn(catchUp, catchUp.defaults, start(catchUp, {}));
    const fills = new Set(marks.filter((m) => m.op === 'fill').map((m) => m.color));
    expect(fills.has('body') && fills.has('bodyAlt')).toBe(true);
    expect(fills.has('accent')).toBe(false);
  });

  it('writes the gap of the robots under its line', () => {
    const { marks } = drawn(catchUp, catchUp.defaults, start(catchUp, {}));
    const text = marks.find((m) => m.op === 'text' && m.text.startsWith('Δx'));
    const line = marks.filter((m) => m.op === 'stroke' && m.color === 'accent');
    expect(line.length).toBeGreaterThan(0);
    for (const mark of line) expect(mark.y1).toBeLessThanOrEqual(text?.y0 ?? -Infinity);
  });
});
