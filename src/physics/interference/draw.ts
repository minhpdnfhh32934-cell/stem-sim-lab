import { registerCacheRelease } from '@/perf/memory';
import { effectiveTier, usePerfStore } from '@/perf/perfStore';
import type { QualityTier } from '@/perf/tiers';
import { parseHex, type Rgb } from '@/ui/three/color';
import { fmtQty } from '../common/tex';
import type { Camera } from '../render/camera';
import { circle, fontPx, line, text } from '../render/draw';
import type { DrawContext, Params, WorldBounds } from '../types';
import { IF, MODE, interferenceInput, sourcesOf, type InterferenceInput } from './engine';
import { beatFrequency } from './model';

/**
 * Size (CSS px) of one picture cell per quality tier. The overload ladder lowers the tier, so a
 * slow computer gets a coarser water picture; the numbers are computed the same on every tier.
 */
export const CELL_PX: Record<QualityTier, number> = { high: 2, medium: 3, low: 4 };

/** Below this many cells per wavelength the picture would alias (fake fringes). */
export const MIN_CELLS_PER_WAVELENGTH = 4;

/**
 * Cell size for a tier and a wavelength of `lambdaPx` screen px: the tier's cell, made finer when
 * it would alias (a slow computer then loses frame rate, never the picture); null when even 1 px
 * cells would alias.
 */
export function cellSize(tier: QualityTier, lambdaPx: number): number | null {
  const finest = Math.floor(lambdaPx / MIN_CELLS_PER_WAVELENGTH);
  return finest >= 1 ? Math.min(CELL_PX[tier], finest) : null;
}

/** Region shown: both sources, M and its mirror image, so the whole symmetric pattern shows. */
export function interferenceView(p: Params): WorldBounds {
  const q = interferenceInput(p);
  const d = q.d > 0 ? q.d : 0.1;
  const xs = [-d / 2, d / 2, q.m?.x ?? 0];
  const yMax = q.m?.y ?? 0;
  const w = Math.max(...xs) - Math.min(...xs);
  const half = Math.max(0.5 * d, 0.6 * Math.max(w, 2 * yMax));
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  return { xMin: cx - 1.3 * half, xMax: cx + 1.3 * half, yMin: -half, yMax: half };
}

/** Pick radius of a source or of M. */
export const pickRadius = (p: Params) => {
  const v = interferenceView(p);
  return 0.025 * (v.xMax - v.xMin);
};

const GREY: Rgb = [0.5, 0.5, 0.5];

let cache:
  | {
      key: string;
      /** Everything but the time and the colours; `waves` belong to it. */
      place: string;
      waves: WaterWaves | undefined;
      canvas: HTMLCanvasElement;
      img: ImageData;
    }
  | undefined;
registerCacheRelease(() => {
  cache = undefined;
});

/**
 * Water surface as an image: each cell is coloured by u/(2a) at its centre, crest colour above
 * zero and trough colour below, alpha ∝ |u|, so calm lines show the stage. Drawn again only when
 * the time, the parameters, the view or the theme change. Returns false when the wavelength is
 * under 4 px on screen (nothing drawn).
 */
export function drawWater(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  q: InterferenceInput,
  t: number,
  crest: string,
  trough: string,
): boolean {
  const lambdaPx = Math.min(q.lambda1, q.lambda2) * cam.scale;
  const cell = cellSize(effectiveTier(usePerfStore.getState()), lambdaPx);
  if (cell === null) return false;
  const nx = Math.ceil(cam.width / cell);
  const ny = Math.ceil(cam.height / cell);
  const o = cam.toWorld(0, 0);
  const place = [nx, ny, cell, cam.scale, o.x, o.y, q.d, q.f1, q.f2, q.v].join();
  const key = [place, t, crest, trough].join();
  if (cache?.key !== key) {
    const canvas = cache?.canvas ?? document.createElement('canvas');
    if (canvas.width !== nx || canvas.height !== ny) {
      canvas.width = nx;
      canvas.height = ny;
    }
    const octx = canvas.getContext('2d');
    if (!octx) return true;
    const img =
      cache && cache.img.width === nx && cache.img.height === ny
        ? cache.img
        : octx.createImageData(nx, ny);
    const step = cell / cam.scale;
    // From the second picture of the same place on: while a source or the view is dragged, every
    // picture is a new place and the waves would be worked out for nothing.
    const waves =
      cache?.place === place ? (cache.waves ?? waterWaves(nx, ny, o.x, o.y, step, q)) : undefined;
    if (waves) paintWater(img.data, waves, q, t, crest, trough);
    else fillWater(img.data, nx, ny, o.x, o.y, step, q, t, crest, trough);
    octx.putImageData(img, 0, 0);
    cache = { key, place, waves, canvas, img };
  }
  ctx.drawImage(cache.canvas, 0, 0, nx * cell, ny * cell);
  return true;
}

const bytesOf = (hex: string) => (parseHex(hex) ?? GREY).map((c) => Math.round(c * 255));

/** RGBA of u/(2a) = ½[cos(ω₁t − k₁r₁) + cos(ω₂t − k₂r₂)] at the centre of every cell. */
export function fillWater(
  data: Uint8ClampedArray,
  nx: number,
  ny: number,
  x0: number,
  y0: number,
  step: number,
  q: InterferenceInput,
  t: number,
  crest: string,
  trough: string,
): void {
  const [s1, s2] = sourcesOf(q);
  const up = bytesOf(crest);
  const down = bytesOf(trough);
  const p1 = s1.omega * t;
  const p2 = s2.omega * t;
  for (let j = 0; j < ny; j++) {
    const y = y0 - (j + 0.5) * step;
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * step;
      const r1 = Math.sqrt((x - s1.x) ** 2 + y * y);
      const r2 = Math.sqrt((x - s2.x) ** 2 + y * y);
      const u = 0.5 * (Math.cos(p1 - s1.k * r1) + Math.cos(p2 - s2.k * r2));
      const c = u >= 0 ? up : down;
      const at = 4 * (j * nx + i);
      data[at] = c[0] ?? 128;
      data[at + 1] = c[1] ?? 128;
      data[at + 2] = c[2] ?? 128;
      data[at + 3] = Math.round(204 * Math.abs(u));
    }
  }
}

/** ½cos(k₁r₁), ½sin(k₁r₁), ½cos(k₂r₂), ½sin(k₂r₂) at the centre of every cell. */
type WaterWaves = readonly [Float32Array, Float32Array, Float32Array, Float32Array];

export function waterWaves(
  nx: number,
  ny: number,
  x0: number,
  y0: number,
  step: number,
  q: InterferenceInput,
): WaterWaves {
  const [s1, s2] = sourcesOf(q);
  const n = nx * ny;
  const c1 = new Float32Array(n);
  const d1 = new Float32Array(n);
  const c2 = new Float32Array(n);
  const d2 = new Float32Array(n);
  for (let j = 0; j < ny; j++) {
    const y = y0 - (j + 0.5) * step;
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * step;
      const a = s1.k * Math.sqrt((x - s1.x) ** 2 + y * y);
      const b = s2.k * Math.sqrt((x - s2.x) ** 2 + y * y);
      const at = j * nx + i;
      c1[at] = 0.5 * Math.cos(a);
      d1[at] = 0.5 * Math.sin(a);
      c2[at] = 0.5 * Math.cos(b);
      d2[at] = 0.5 * Math.sin(b);
    }
  }
  return [c1, d1, c2, d2];
}

/**
 * The picture of `fillWater` from the waves kept: cos(ωt − kr) = cos ωt · cos kr + sin ωt · sin kr,
 * so a frame has no root and no cosine per cell.
 */
export function paintWater(
  data: Uint8ClampedArray,
  [c1, d1, c2, d2]: WaterWaves,
  q: InterferenceInput,
  t: number,
  crest: string,
  trough: string,
): void {
  const [s1, s2] = sourcesOf(q);
  const cos1 = Math.cos(s1.omega * t);
  const sin1 = Math.sin(s1.omega * t);
  const cos2 = Math.cos(s2.omega * t);
  const sin2 = Math.sin(s2.omega * t);
  // One 32-bit write per cell: bytes R, G, B, A from the lowest (little-endian, every machine we run on).
  const rgb = ([r = 128, g = 128, b = 128]: number[]) => r | (g << 8) | (b << 16);
  const up = rgb(bytesOf(crest));
  const down = rgb(bytesOf(trough));
  const cells = new Uint32Array(data.buffer, data.byteOffset, c1.length);
  for (let i = 0; i < cells.length; i++) {
    const u = cos1 * (c1[i] ?? 0) + sin1 * (d1[i] ?? 0) + cos2 * (c2[i] ?? 0) + sin2 * (d2[i] ?? 0);
    // Rounded: the shift drops the fraction (half the time of Math.round here).
    cells[i] = (u >= 0 ? up : down) | ((204 * Math.abs(u) + 0.5) << 24);
  }
}

const SUB = ['₁', '₂'];

export function draw({ ctx, cam, state, p, opts }: DrawContext): void {
  const q = interferenceInput(p);
  const c = opts.colors;
  const vi = opts.locale === 'vi';
  const t = state[IF.t] ?? 0;
  const drawn = drawWater(ctx, cam, q, t, c.velocity, c.acceleration);

  const h = q.d / 2;
  line(ctx, cam, -h, 0, h, 0, c.muted, 1, [4, 4]);
  // Maxima on S₁S₂ (x = kλ/2, |k| < d/λ) when the pattern stands still and the marks fit.
  if (q.mode === MODE.same && (q.lambda1 / 2) * cam.scale >= 6) {
    const n = Math.ceil(q.d / q.lambda1);
    for (let k = -n; k <= n; k++) {
      const x = (k * q.lambda1) / 2;
      if (Math.abs(x) < h * (1 - 1e-9)) circle(ctx, cam, x, 0, 0, c.text, undefined, 2.5);
    }
  }
  if (q.m) {
    line(ctx, cam, q.m.x, q.m.y, -h, 0, c.faint, 1, [3, 4]);
    line(ctx, cam, q.m.x, q.m.y, h, 0, c.faint, 1, [3, 4]);
    circle(ctx, cam, q.m.x, q.m.y, 0, opts.selected === 'M' ? c.accent : c.bodyAlt, c.text, 6);
    text(ctx, cam, q.m.x, q.m.y, 'M', c.text, 'left', { x: 9, y: -9 });
  }
  [-h, h].forEach((x, i) => {
    const id = `S${String(i + 1)}`;
    circle(ctx, cam, x, 0, 0, opts.selected === id ? c.accent : c.body, c.text, 7);
    text(ctx, cam, x, 0, `S${SUB[i] ?? ''}`, c.text, 'center', { x: 0, y: 24 });
  });

  const b = cam.visible();
  const Q = (v: number, u: string) => fmtQty(opts.locale, v, u);
  const header =
    q.mode === MODE.beats
      ? `f₁ = ${Q(q.f1, 'Hz')},  f₂ = ${Q(q.f2, 'Hz')},  f_b = ${Q(beatFrequency(q.f1, q.f2), 'Hz')},  S₁S₂ = ${Q(q.d, 'cm')}`
      : `f = ${Q(q.f1, 'Hz')},  v = ${Q(q.v, 'cm/s')},  λ = ${Q(q.lambda1, 'cm')},  S₁S₂ = ${Q(q.d, 'cm')}`;
  const rows = [
    header,
    vi
      ? 'Màu: li độ mặt nước — xanh: nhô lên (u > 0), cam: lõm xuống (u < 0)'
      : 'Colour: water displacement — blue: raised (u > 0), orange: lowered (u < 0)',
  ];
  if (!drawn)
    rows.push(
      vi
        ? 'Bước sóng dưới 4 điểm ảnh trên màn hình: phóng to khung nhìn để thấy mặt nước (các số không đổi)'
        : 'The wavelength is under 4 pixels on screen: zoom the view in to see the water (the numbers do not change)',
    );
  // On a plate: the stripes run under the whole stage, so bare text cannot be read.
  const rowH = 18;
  ctx.save();
  ctx.font = `${fontPx(12)} system-ui, "Segoe UI", sans-serif`;
  const wide = Math.max(...rows.map((r) => ctx.measureText(r).width));
  ctx.globalAlpha = 0.88;
  ctx.fillStyle = c.stage;
  ctx.fillRect(54, 0, wide + 12, rowH * rows.length + 5);
  ctx.restore();
  rows.forEach((r, i) => {
    text(ctx, cam, b.xMin, b.yMax, r, c.text, 'left', { x: 60, y: rowH * (i + 1) });
  });
}
