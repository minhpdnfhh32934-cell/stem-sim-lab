import { describe, expect, it, vi } from 'vitest';

vi.mock('../render/draw', () => ({
  arrow: vi.fn(),
  block: vi.fn(),
  circle: vi.fn(),
  ground: vi.fn(),
  line: vi.fn(),
  spring: vi.fn(),
  text: vi.fn(),
}));

import { arrow } from '../render/draw';
import { plain, sym } from '../common/symbols';
import type { DrawContext } from '../types';
import { drawCargoTow, drawCoastingCart } from './dynamicsDrawing';

const colors = {
  force: 'force',
  velocity: 'velocity',
  acceleration: 'acceleration',
  ground: 'ground',
  muted: 'muted',
  text: 'text',
  wood: 'wood',
  metal: 'metal',
  panel: 'panel',
  ball: 'ball',
  carton: 'carton',
  spring: 'spring',
  paint: 'paint',
};

function context(locale: 'vi' | 'en', p: Record<string, number>, state: number[]): DrawContext {
  return {
    ctx: {} as CanvasRenderingContext2D,
    cam: {} as DrawContext['cam'],
    p,
    state: Float64Array.from(state),
    opts: { locale, time: 0, vectors: true, colors },
  } as DrawContext;
}

describe('2D cart force arrows', () => {
  it.each(['vi', 'en'] as const)(
    'uses matching contact forces, symbols and colours in %s',
    (locale) => {
      const spy = vi.mocked(arrow);
      spy.mockClear();
      drawCoastingCart(
        context(locale, { m: 15, v0: 2, length: 6, g: 9.81 }, [0, 2, 0, 0, 147.15, 0]),
      );
      expect(spy.mock.calls.map((call) => call[7])).toEqual([plain(sym(locale).weight), 'N', 'v']);
      expect(spy.mock.calls.map((call) => call[6])).toEqual([
        colors.force,
        colors.force,
        colors.velocity,
      ]);
      expect(spy.mock.calls.map((call) => [call[4], call[5]])).toEqual([
        [0, -0.5],
        [0, 0.5],
        [0.25, 0],
      ]);

      spy.mockClear();
      drawCargoTow(context(locale, { m: 40, F: 60, length: 4, g: 9.81 }, [0, 2, 1.5, 0, 392.4, 0]));
      expect(spy.mock.calls.map((call) => call[7])).toEqual([
        plain(sym(locale).weight),
        'N',
        plain(sym(locale).drive),
        'v',
      ]);
      expect(spy.mock.calls.map((call) => call[6])).toEqual([
        colors.force,
        colors.force,
        colors.force,
        colors.velocity,
      ]);
      const [weight, normal, pull, speed] = spy.mock.calls.map((call) => [call[4], call[5]]);
      expect(weight?.[1]).toBeCloseTo(-0.5, 12);
      expect(normal?.[1]).toBeCloseTo(0.5, 12);
      // One scale for the forces: 60 N beside 392.4 N.
      expect(pull?.[0]).toBeCloseTo((0.5 * 60) / 392.4, 12);
      expect(speed).toEqual([0.25, 0]);
    },
  );
});
