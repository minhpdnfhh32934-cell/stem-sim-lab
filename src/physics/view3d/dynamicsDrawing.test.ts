import { describe, expect, it, vi } from 'vitest';

vi.mock('../render/draw', () => ({
  arrow: vi.fn(),
  block: vi.fn(),
  circle: vi.fn(),
  forceArrow: vi.fn(),
  ground: vi.fn(),
  line: vi.fn(),
  polygon: vi.fn(),
  spring: vi.fn(),
  text: vi.fn(),
}));

import { arrow, block, forceArrow, polygon, text } from '../render/draw';
import { plain, sym } from '../common/symbols';
import type { DrawContext } from '../types';
import { exactThirdLawState } from '../thirdlaw/engine';
import {
  springLauncherEngineParams,
  springLauncherInput,
} from '../thirdlaw/springLauncher/variants';
import { drawCargoTow, drawCoastingCart, drawSpringLauncher } from './dynamicsDrawing';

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

describe('2D spring launcher', () => {
  const draw = (time: number) => {
    vi.clearAllMocks();
    const dc = context('vi', {}, [...exactThirdLawState(springLauncherEngineParams({}), time)]);
    Object.assign(dc.cam, { scale: 430, visible: () => ({ xMin: -1, yMin: 0.45, yMax: 1.3 }) });
    Object.assign(dc.opts, { time });
    drawSpringLauncher(dc, springLauncherInput({}));
    return vi.mocked(arrow).mock.calls;
  };

  it('names both forces from the start, over the carts, and the carts themselves', () => {
    const calls = draw(0);
    expect(calls.map((call) => call[7])).toEqual(['F₂→₁', 'F₁→₂', 'v₁', 'v₂']);
    const [left, right] = calls;
    expect(left?.[4]).toBeCloseTo(-(right?.[4] ?? 0), 12);
    expect(left?.[4]).toBeLessThan(0);
    // Six discs reach 0.963 m.
    for (const call of calls) expect(call[3]).toBeGreaterThan(0.97);
    const written = vi.mocked(text).mock.calls.map((call) => call[4]);
    expect(written).toEqual(expect.arrayContaining(['Bệ phóng: 1 kg', 'Xe đồ chơi: 2 kg']));
    expect(written.at(-1)).toContain('p₁ + p₂ = 0 kg·m/s');
  });

  it('keeps the timer over whatever rolls past', () => {
    draw(1);
    const box = vi.mocked(block).mock.calls.find((call) => call[7] === colors.panel);
    expect((box?.[3] ?? 0) - (box?.[5] ?? 0) / 2).toBeGreaterThan(0.97);
  });

  it('lays the loads flat on the cart and ends the table legs over the numbers of the axis', () => {
    draw(0);
    // One disc on the 1 kg platform, three on the 2 kg toy.
    const [, disc, next] = vi.mocked(polygon).mock.calls.map((call) => call[2]);
    const heights = disc?.map((point) => point.y) ?? [];
    expect(Math.max(...heights) - Math.min(...heights)).toBeCloseTo(0.012, 12);
    expect(next?.[0]?.y).toBeCloseTo(Math.max(...heights), 12);
    const legs = vi.mocked(block).mock.calls.filter((call) => call[4] === 0.07);
    expect(legs).toHaveLength(2);
    for (const leg of legs) {
      expect(leg[3] + leg[5] / 2).toBeCloseTo(0.75, 12);
      expect(leg[3] - leg[5] / 2).toBeGreaterThan(0.45 + 20 / 430);
    }
  });
});

describe('2D cart force arrows', () => {
  it.each(['vi', 'en'] as const)(
    'uses matching contact forces, symbols and colours in %s',
    (locale) => {
      // The velocity is an arrow; a force keeps its name when it is too small for one.
      const calls = () => [...vi.mocked(forceArrow).mock.calls, ...vi.mocked(arrow).mock.calls];
      vi.clearAllMocks();
      drawCoastingCart(
        context(locale, { m: 15, v0: 2, length: 6, g: 9.81 }, [0, 2, 0, 0, 147.15, 0]),
      );
      expect(calls().map((call) => call[7])).toEqual([plain(sym(locale).weight), 'N', 'v']);
      expect(calls().map((call) => call[6])).toEqual([colors.force, colors.force, colors.velocity]);
      expect(calls().map((call) => [call[4], call[5]])).toEqual([
        [0, -0.5],
        [0, 0.5],
        [0.25, 0],
      ]);

      vi.clearAllMocks();
      drawCargoTow(context(locale, { m: 40, F: 60, length: 4, g: 9.81 }, [0, 2, 1.5, 0, 392.4, 0]));
      expect(calls().map((call) => call[7])).toEqual([
        plain(sym(locale).weight),
        'N',
        undefined,
        'v',
      ]);
      expect(calls().map((call) => call[6])).toEqual([
        colors.force,
        colors.force,
        colors.force,
        colors.velocity,
      ]);
      // The pull's name stands over the rope, which would strike it through at the arrow's tip.
      const name = vi.mocked(text).mock.calls.find((call) => call[4] === plain(sym(locale).drive));
      expect(name?.[5]).toBe(colors.force);
      expect(name?.[7]?.y).toBeLessThan(0);
      const [weight, normal, pull, speed] = calls().map((call) => [call[4], call[5]]);
      expect(weight?.[1]).toBeCloseTo(-0.5, 12);
      expect(normal?.[1]).toBeCloseTo(0.5, 12);
      // One scale for the forces: 60 N beside 392.4 N.
      expect(pull?.[0]).toBeCloseTo((0.5 * 60) / 392.4, 12);
      expect(speed).toEqual([0.25, 0]);

      // Too small for arrows, both names stand at the cart: P below it, N above.
      const [below, above] = vi.mocked(forceArrow).mock.calls.map((call) => call[8]?.y ?? 0);
      expect(below).toBeGreaterThan(0);
      expect(above).toBeLessThan(0);
    },
  );
});
