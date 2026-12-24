import { describe, expect, it } from 'vitest';
import { drawn, meet } from '@/physics/field/testing';
import type { Camera } from '@/physics/render/camera';
import { drawTwinDrop } from './draw';
import { twinDrop } from './scenes';
import { TWIN_DROP_2D_PAD_WIDTH, TWIN_DROP_PAD_GAP } from './variants';

type DrawCall =
  | { type: 'arc'; x: number }
  | { type: 'text'; text: string; x: number }
  | {
      type: 'stroke';
      points: [number, number][];
      strokeStyle: string;
      lineWidth: number;
    };

describe('twinDrop 2D pad layout', () => {
  it('spaces both pads and paints their strokes behind the landed shots', () => {
    const calls: DrawCall[] = [];
    let path: [number, number][] = [];
    let strokeStyle = '';
    let lineWidth = 1;
    const ctx = {
      get strokeStyle() {
        return strokeStyle;
      },
      set strokeStyle(value: string) {
        strokeStyle = value;
      },
      fillStyle: '',
      get lineWidth() {
        return lineWidth;
      },
      set lineWidth(value: number) {
        lineWidth = value;
      },
      font: '12px system-ui',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      save() {},
      restore() {},
      beginPath() {
        path = [];
      },
      moveTo(x: number, y: number) {
        path.push([x, y]);
      },
      lineTo(x: number, y: number) {
        path.push([x, y]);
      },
      stroke() {
        calls.push({ type: 'stroke', points: [...path], strokeStyle, lineWidth });
      },
      arc(x: number) {
        calls.push({ type: 'arc', x });
      },
      fill() {},
      measureText() {
        return { width: 8 };
      },
      fillText(text: string, x: number) {
        calls.push({ type: 'text', text, x });
      },
      strokeText() {},
      setLineDash() {},
      createRadialGradient() {
        return { addColorStop() {} };
      },
    } as unknown as CanvasRenderingContext2D;
    const cam = {
      scale: 100,
      visible: () => ({ xMin: -5, xMax: 5, yMin: -1, yMax: 10 }),
      toScreen: (x: number, y: number) => ({ sx: x * 100, sy: -y * 100 }),
    } as unknown as Camera;
    const colors = {
      text: 'text',
      muted: 'muted',
      faint: 'faint',
      grid: 'grid',
      gridMajor: 'gridMajor',
      ground: 'ground',
      body: 'body',
      bodyAlt: 'bodyAlt',
      wood: 'wood',
      carton: 'carton',
      ball: 'ball',
      metal: 'metal',
      paint: 'paint',
      accent: 'accent',
      velocity: 'velocity',
      acceleration: 'acceleration',
      force: 'force',
      spring: 'spring',
      warning: 'warning',
      panel: 'panel',
      stage: 'stage',
    };
    const params = { h1: 0.1, h2: 0.1, m1: 0.01, m2: 0.01 };
    drawTwinDrop({
      ctx,
      cam,
      state: new Float64Array([0, 0, 0, 0, 1, 1]),
      p: params,
      opts: {
        vectors: false,
        intervened: false,
        trail: false,
        selected: null,
        locale: 'en',
        colors,
        time: 1,
      },
    });

    const centers = calls.filter(
      (call): call is Extract<DrawCall, { type: 'arc' }> => call.type === 'arc',
    );
    expect(centers).toHaveLength(2);
    expect(Math.abs((centers[1]?.x ?? 0) - (centers[0]?.x ?? 0))).toBeGreaterThanOrEqual(
      (TWIN_DROP_2D_PAD_WIDTH + TWIN_DROP_PAD_GAP) * 100 - 1e-9,
    );

    const firstSphere = calls.findIndex((call) => call.type === 'arc');
    const padStrokes = calls
      .map((call, index) => ({ call, index }))
      .filter(
        ({ call }) =>
          call.type === 'stroke' &&
          (call.strokeStyle === 'body' || call.strokeStyle === 'bodyAlt') &&
          call.lineWidth === 5 &&
          call.points.length === 2 &&
          Math.abs((call.points[0]?.[1] ?? 0) + 2) < 1e-9 &&
          Math.abs((call.points[1]?.[0] ?? 0) - (call.points[0]?.[0] ?? 0)) >=
            TWIN_DROP_2D_PAD_WIDTH * 100 - 1e-9,
      );
    expect(padStrokes).toHaveLength(2);
    expect(padStrokes.every(({ index }) => index < firstSphere)).toBe(true);

    // Each height is written beside its line, not on it.
    const line = (color: string) =>
      calls.find(
        (call): call is Extract<DrawCall, { type: 'stroke' }> =>
          call.type === 'stroke' &&
          call.strokeStyle === color &&
          call.points.length === 2 &&
          call.points[0]?.[0] === call.points[1]?.[0],
      )?.points[0]?.[0] ?? NaN;
    const written = calls.filter((call) => call.type === 'text');
    // Each mass goes with its shot.
    expect(written.filter((call) => call.text.endsWith('kg'))).toHaveLength(2);
    const texts = written.filter((call) => call.text.startsWith('h'));
    expect(texts[0]?.x).toBeLessThanOrEqual(line('body') - 8);
    expect(texts.at(-1)?.x).toBeGreaterThanOrEqual(line('bodyAlt') + 8);
  });

  it('writes each mass beside its shot, above the ground and off the tower, at every height', () => {
    for (const [h1, h2] of [
      [8, 8],
      [4, 8],
      [0.1, 0.1],
      [200, 200],
    ] as const)
      for (const [m1, m2] of [
        [4, 7],
        [0.05, 15.5],
      ] as const)
        for (const fall of [1, 0.5, 0]) {
          const p = { ...twinDrop.defaults, h1, h2, m1, m2 };
          const state = new Float64Array([fall * h1, 0, fall * h2, 0, 0, 0]);
          const { marks, texts, cam } = drawn(twinDrop, p, state, { time: fall === 1 ? 0 : 1 });
          const what = `${String(h1)} m, ${String(m1)} kg, ${String(fall)}`;
          const masses = texts.filter((m) => m.text.endsWith(' kg'));
          expect(masses, what).toHaveLength(2);
          for (const mass of masses) {
            expect(mass.y1, what).toBeLessThan(cam.toScreen(0, 0).sy);
            for (const post of marks.filter((m) => m.color === 'wood' && m.x0 === m.x1))
              expect(meet(mass, post), `${what}: tower`).toBe(false);
            for (const other of texts)
              if (other !== mass) expect(meet(mass, other), `${what}: ${other.text}`).toBe(false);
          }
        }
  });
});
