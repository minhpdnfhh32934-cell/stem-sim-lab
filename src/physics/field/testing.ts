/** Test helper: draws a scene's canvas picture at the usual desktop stage and records it. */
import type { DrawOptions, Params, PhysicsScene, ThemeColors } from '../types';
import { Camera } from '../render/camera';

export interface Mark {
  op: 'text' | 'stroke' | 'fill';
  /** Colour token's name ("text", "acceleration"…). */
  color: string;
  text: string;
  /** Extent in CSS px; a text is taken 7 px a letter and 12 px high at 12 px. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The stage of a 1366 × 768 window (CSS px). */
export const STAGE = { width: 808, height: 428 };

export function drawn(
  scene: PhysicsScene,
  p: Params,
  state: Float64Array,
  o: Partial<DrawOptions> = {},
  /** The canvas, and what lies over the picture's own margin at its left and top (CSS px). */
  stage: { width: number; height: number; left?: number; top?: number } = STAGE,
): { marks: Mark[]; cam: Camera; texts: Mark[] } {
  const marks: Mark[] = [];
  let pts: [number, number][] = [];
  const st: Record<string, string> = { font: '12px x', textAlign: 'left', textBaseline: 'bottom' };
  const saved: Record<string, string>[] = [];
  const shape = (op: 'stroke' | 'fill') => () => {
    if (!pts.length) return;
    const [xs, ys] = [pts.map((q) => q[0]), pts.map((q) => q[1])];
    marks.push({
      op,
      color: (op === 'stroke' ? st.strokeStyle : st.fillStyle) ?? '',
      text: '',
      x0: Math.min(...xs),
      y0: Math.min(...ys),
      x1: Math.max(...xs),
      y1: Math.max(...ys),
    });
  };
  const add = (x: number, y: number) => {
    pts.push([x, y]);
  };
  const width = (t: string) =>
    (7 * t.length * Number(/([\d.]+)px/.exec(st.font ?? '')?.[1] ?? 12)) / 12;
  const api: Record<string, unknown> = {
    save: () => saved.push({ ...st }),
    restore: () => Object.assign(st, saved.pop()),
    beginPath: () => {
      pts = [];
    },
    moveTo: add,
    lineTo: add,
    rect: (x: number, y: number, w: number, h: number) => {
      add(x, y);
      add(x + w, y + h);
    },
    roundRect: (x: number, y: number, w: number, h: number) => {
      add(x, y);
      add(x + w, y + h);
    },
    arc: (x: number, y: number, r: number) => {
      add(x - r, y - r);
      add(x + r, y + r);
    },
    stroke: shape('stroke'),
    fill: shape('fill'),
    fillRect: (x: number, y: number, w: number, h: number) => {
      const before = pts;
      pts = [
        [x, y],
        [x + w, y + h],
      ];
      shape('fill')();
      pts = before;
    },
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    measureText: (t: string) => ({ width: width(t) }),
    fillText: (t: string, x: number, y: number) => {
      const w = width(t);
      const a = st.textAlign;
      const x0 = a === 'center' ? x - w / 2 : a === 'right' ? x - w : x;
      const base = st.textBaseline;
      const y1 = base === 'top' ? y + 12 : base === 'middle' ? y + 6 : y;
      marks.push({
        op: 'text',
        color: st.fillStyle ?? '',
        text: t,
        x0,
        y0: y1 - 12,
        x1: x0 + w,
        y1,
      });
    },
  };
  const ctx = new Proxy(api, {
    get: (t, k: string) => t[k] ?? (k in st ? st[k] : () => undefined),
    set: (_t, k: string, v) => {
      st[k] = String(v);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  const cam = new Camera();
  cam.resize(stage.width, stage.height);
  cam.fit(scene.view(p), undefined, 0, 0, stage.left, stage.top);
  scene.draw({
    ctx,
    cam,
    state,
    p,
    opts: {
      vectors: true,
      intervened: false,
      trail: false,
      selected: null,
      locale: 'vi',
      colors: new Proxy({}, { get: (_t, k) => String(k) }) as ThemeColors,
      time: 0,
      ...o,
    },
  });
  return { marks, cam, texts: marks.filter((m) => m.op === 'text') };
}

/** Two marks' boxes meet. */
export const meet = (a: Mark, b: Mark) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
