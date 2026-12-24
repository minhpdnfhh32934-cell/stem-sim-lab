import { describe, expect, it } from 'vitest';
import { drawn, meet } from '../field/testing';
import { ProjectileEngine } from '../projectile/engine';
import type { Params, PhysicsScene } from '../types';
import { STAND } from './model';
import { gravityTiming, reactionRuler } from './scenes';

function at(scene: PhysicsScene, p: Params, end: boolean): Float64Array {
  const engine = new ProjectileEngine();
  engine.reset(scene.engineParams?.(p) ?? p);
  while (end && !engine.finished()) engine.step();
  const state = new Float64Array(engine.stateSize);
  engine.readState(state);
  return state;
}

describe('the timing rulers in 2D', () => {
  it('keeps every number of the light-gate ruler inside it, the unit with the zero', () => {
    const p = gravityTiming.defaults;
    const { marks, texts, cam } = drawn(gravityTiming, p, at(gravityTiming, p, false));
    const length = STAND.release * cam.scale;
    const ruler = marks.find((m) => m.op === 'fill' && Math.abs(m.y1 - m.y0 - length) < 1);
    const numbers = texts.filter((m) => /^\d+( cm)?$/.test(m.text));
    expect(numbers[0]?.text).toBe('0 cm');
    expect(numbers.at(-1)?.text).toBe('100');
    for (const m of numbers) {
      expect(m.x0, m.text).toBeGreaterThan(ruler?.x0 ?? Infinity);
      expect(m.x1, m.text).toBeLessThan(ruler?.x1 ?? -Infinity);
    }
    for (const [i, one] of numbers.entries())
      for (const other of numbers.slice(i + 1)) expect(meet(one, other)).toBe(false);
  });

  it('reads d on the ruler, from its zero to the mark caught, before and after the fall', () => {
    for (const d of [0.05, 0.2, 0.5])
      for (const end of [false, true]) {
        const p = { ...reactionRuler.defaults, d };
        const { marks, texts, cam } = drawn(reactionRuler, p, at(reactionRuler, p, end));
        const fingers = cam.toScreen(0, 0).sy;
        const bracket = marks.find(
          (m) =>
            m.op === 'stroke' &&
            m.color === 'accent' &&
            m.x0 === m.x1 &&
            Math.abs(m.y1 - m.y0 - d * cam.scale) < 1e-6,
        );
        // Caught, the zero has fallen d below the fingers and the mark d is between them.
        expect(end ? bracket?.y0 : bracket?.y1, `${d} ${String(end)}`).toBeCloseTo(fingers, 6);
        const dashed = marks.filter((m) => m.op === 'stroke' && m.color === 'faint');
        for (const m of dashed)
          for (const word of texts) expect(meet(m, word), `${word.text} d=${d}`).toBe(false);
        // The fingertips (lines 13 px wide with round ends) stop short of the times.
        const fingerLines = marks.filter(
          (m) => m.op === 'stroke' && m.color === 'muted' && m.y0 === m.y1,
        );
        expect(fingerLines).toHaveLength(8);
        const tips = Math.min(...fingerLines.map((m) => m.x0)) - 6.5;
        for (const time of texts.filter((m) => /^\d+,\d+ s$/.test(m.text)))
          expect(time.x1, time.text).toBeLessThan(tips);
      }
  });
});
