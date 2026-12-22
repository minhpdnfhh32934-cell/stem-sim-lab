import { isFraction, type Item } from '../../core/formula';

/** Sizes and offsets per letter size: a sub- or superscript, a fraction's parts and its bar. */
const SMALL = 0.62;
const SUB_DOWN = 0.22;
const SUP_UP = 0.42;
const PART = 0.72;
/** The fraction bar's height above the baseline, and its numerator's and denominator's baselines. */
const BAR = 0.3;
const NUM_UP = 0.12;
const DEN_DOWN = 0.66;
const BAR_PAD = 0.12;

/** The size text is measured at once, then scaled (TextWidths). */
const REF_PX = 100;

/**
 * Text widths measured once per font and text at REF_PX, then scaled to any size: canvas text
 * measures linearly in its size (checked in Edge on Windows, 2026-12-13: 0.00 % apart at 9–61 px).
 * Item labels set ~200 formulas in a lab's load, each measured three times, item by item, in sizes
 * that differ per label: ~0.2 s of the load on the RTX 5070 laptop, ~1.4 s with the CPU slowed 4×
 * (N11 loading). Only for a font that is always there (labels: system-ui), never a web font still
 * loading (its fallback's widths would stay).
 */
export class TextWidths {
  private readonly widths = new Map<string, number>();

  /** `text`'s width (px) in `font` at `px` (the size `font(px)` names). */
  width(
    c: CanvasRenderingContext2D,
    font: (px: number) => string,
    px: number,
    text: string,
  ): number {
    const named = /(\d+(?:\.\d+)?)px/.exec(font(px));
    const size = named ? Number(named[1]) : NaN;
    if (!Number.isFinite(size) || size <= 0) {
      c.font = font(px);
      return c.measureText(text).width;
    }
    const ref = font(REF_PX);
    const key = `${ref}\u0000${text}`;
    let width = this.widths.get(key);
    if (width === undefined) {
      c.font = ref;
      width = c.measureText(text).width;
      this.widths.set(key, width);
    }
    return (width * size) / REF_PX;
  }
}

/**
 * Formula items (`core/formula.ts`) drawn on a 2D canvas as a hand writes them: subscripts small and
 * low, exponents small and raised, fractions stacked over a bar; `font` the CSS font at a size. `shown`: source characters written
 * so far (a board line appears letter by letter); Infinity: all. Returns the width drawn (px), or
 * with `draw` false only measures. The context's fill and stroke style are the ink. With `widths`,
 * text is measured from that cache (a font always there only).
 */
export function drawFormula(
  c: CanvasRenderingContext2D,
  items: readonly Item[],
  font: (px: number) => string,
  size: number,
  x: number,
  y: number,
  shown: number,
  draw: boolean,
  widths?: TextWidths,
): number {
  let at = x;
  for (const item of items) {
    if (isFraction(item)) {
      const part = size * PART;
      const num = drawFormula(c, item.num, font, part, 0, 0, Infinity, false, widths);
      const den = drawFormula(c, item.den, font, part, 0, 0, Infinity, false, widths);
      const pad = size * BAR_PAD;
      const width = Math.max(num, den) + 2 * pad;
      if (draw && shown > item.from) {
        const bar = y - size * BAR;
        drawFormula(
          c,
          item.num,
          font,
          part,
          at + (width - num) / 2,
          bar - size * NUM_UP,
          shown,
          true,
          widths,
        );
        drawFormula(
          c,
          item.den,
          font,
          part,
          at + (width - den) / 2,
          bar + size * DEN_DOWN,
          shown,
          true,
          widths,
        );
        c.lineWidth = Math.max(1.5, size * 0.05);
        c.beginPath();
        c.moveTo(at, bar);
        c.lineTo(at + width, bar);
        c.stroke();
      }
      at += width;
      continue;
    }
    const small = item.level !== 'base';
    const px = small ? size * SMALL : size;
    let width: number;
    if (widths) width = widths.width(c, font, px, item.text);
    else {
      c.font = font(px);
      width = c.measureText(item.text).width;
    }
    if (draw) {
      if (widths) c.font = font(px);
      const count = Math.max(0, Math.min(item.text.length, shown - item.from));
      if (count > 0) {
        const dy =
          item.level === 'sub' ? size * SUB_DOWN : item.level === 'sup' ? -size * SUP_UP : 0;
        c.fillText(item.text.slice(0, count), at, y + dy);
      }
    }
    at += width;
  }
  return at - x;
}
