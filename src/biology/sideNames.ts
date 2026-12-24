/**
 * Names beside a canvas picture, each joined to its part by a line: the 3D views' label rule
 * (`src/ui/three/labels.ts`) on a 2D canvas. A name never covers what `avoid` holds, nor another
 * name; one that finds no room is left out (the parts list has every name).
 */
import type { DrawContext } from '@/ui/canvas/useCanvas';
import { layoutLabels, type PlacedLabel, type Rect } from '@/ui/three/labels';

export interface SideName {
  text: string;
  /** The part's point (canvas px). */
  x: number;
  y: number;
}

/** The canvas between its toolbar (top) and its caption (bottom). */
export const pictureArea = (d: DrawContext, top = 64, bottom = 52): Rect => ({
  left: 8,
  top,
  right: d.width - 8,
  bottom: d.height - bottom,
});

const scale = (d: DrawContext) => Number(d.css('--font-scale')) || 1;

function font(d: DrawContext): void {
  d.ctx.font = `500 ${String(Math.round(13 * scale(d)))}px ${d.css('--font-sans') || 'sans-serif'}`;
}

export function layoutSideNames(
  d: DrawContext,
  names: readonly SideName[],
  area: Rect,
  avoid: readonly Rect[],
): PlacedLabel[] {
  font(d);
  const h = Math.round(24 * scale(d));
  return layoutLabels(
    names.map((n, i) => ({
      id: String(i),
      x: n.x,
      y: n.y,
      visible: true,
      w: Math.ceil(d.ctx.measureText(n.text).width) + 14,
      h,
    })),
    area,
    { avoid },
  );
}

export function drawSideNames(
  d: DrawContext,
  names: readonly SideName[],
  placed: readonly PlacedLabel[],
): void {
  const { ctx, css } = d;
  const h = Math.round(24 * scale(d));
  font(d);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of placed) {
    const text = names[Number(p.id)]?.text;
    if (!text) continue;
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = css('--text-muted');
    ctx.beginPath();
    ctx.moveTo(p.ax, p.ay);
    ctx.lineTo(p.lx, p.ly);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(p.ax, p.ay, 3.5, 3.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = css('--text-muted');
    ctx.fill();
    ctx.strokeStyle = css('--bg-panel');
    ctx.stroke();
    const w = Math.ceil(ctx.measureText(text).width) + 14;
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, w, h, 5);
    ctx.fillStyle = css('--bg-panel');
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = css('--border');
    ctx.stroke();
    ctx.fillStyle = css('--text');
    ctx.fillText(text, p.x + w / 2, p.y + h / 2);
  }
}
