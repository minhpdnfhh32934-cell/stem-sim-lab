import { describe, expect, it } from 'vitest';
import { layoutFormula } from '../../core/formula';
import { drawFormula, TextWidths } from './formulaCanvas';

// 2026-12-13 (N11 loading): label text measured once per font and text, scaled to each size.

/** A 2D context stand-in whose text measures linearly in its font size, as a canvas's does. */
function fakeContext() {
  const calls = { measure: 0, fill: [] as string[] };
  let font = '';
  const c = {
    get font() {
      return font;
    },
    set font(value: string) {
      font = value;
    },
    measureText(text: string) {
      calls.measure++;
      const px = Number(/([\d.]+)px/.exec(font)?.[1] ?? 10);
      return { width: text.length * px * 0.55 };
    },
    fillText(text: string) {
      calls.fill.push(`${text}@${font}`);
    },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    lineWidth: 1,
  };
  return { c: c as unknown as CanvasRenderingContext2D, calls };
}

const bold = (px: number) => `700 ${px.toFixed(1)}px system-ui, sans-serif`;

describe('TextWidths', () => {
  it('gives the widths a canvas would, at the size the font names', () => {
    const { c, calls } = fakeContext();
    const widths = new TextWidths();
    expect(widths.width(c, bold, 20, 'F = kx')).toBeCloseTo(6 * 20 * 0.55, 9);
    expect(widths.width(c, bold, 13.66, 'F = kx')).toBeCloseTo(6 * 13.7 * 0.55, 9); // 13.7 px drawn
    expect(calls.measure).toBe(1); // once per font and text
  });

  it('measures directly a font with no size in px', () => {
    const { c, calls } = fakeContext();
    const widths = new TextWidths();
    const em = () => 'bold 2em serif';
    widths.width(c, em, 20, 'x');
    widths.width(c, em, 20, 'x');
    expect(calls.measure).toBe(2);
  });

  it('lets drawFormula draw the same as without it, measuring far less', () => {
    const items = layoutFormula('v_0 = 2,5 m/s^2 + a/b');
    const plain = fakeContext();
    const cached = fakeContext();
    const widths = new TextWidths();
    for (const size of [31.2, 18.4]) {
      const a = drawFormula(plain.c, items, bold, size, 0, 0, Infinity, false);
      const b = drawFormula(cached.c, items, bold, size, 0, 0, Infinity, false, widths);
      expect(b).toBeCloseTo(a, 9);
      drawFormula(plain.c, items, bold, size, 3, 9, Infinity, true);
      drawFormula(cached.c, items, bold, size, 3, 9, Infinity, true, widths);
    }
    expect(cached.calls.fill).toEqual(plain.calls.fill); // the same text in the same fonts
    expect(cached.calls.measure).toBeLessThan(plain.calls.measure / 2);
  });
});
