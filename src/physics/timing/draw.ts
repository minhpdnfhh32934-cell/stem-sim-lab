import { formatNumber } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';
import type { Camera } from '../render/camera';
import {
  arrow,
  block,
  circle,
  fontPx,
  ground,
  line,
  polygon,
  text,
  vectorScale,
} from '../render/draw';
import { fmtQty } from '../common/tex';
import { PS } from '../projectile/engine';
import type { DrawContext, ThemeColors } from '../types';
import {
  RULER,
  STAND,
  beamBroken,
  decimalsOf,
  elapsed,
  fallTime,
  gateHeight,
  markSteps,
  measure,
  rulerFallen,
  timerReading,
} from './model';

/** A timer's reading with every digit it shows ("0,400 s", never "0,4 s"). */
export function fmtReading(locale: Locale, value: number, tau: number): string {
  const digits = decimalsOf(tau);
  const shown = { minimumFractionDigits: digits, maximumFractionDigits: digits };
  return `${formatNumber(locale, value, shown)} s`;
}

/** UI text size (Settings): boxes that hold text grow with it. */
const textScale = () => parseFloat(fontPx(100)) / 100;

/**
 * A vertical centimetre ruler between `edge` (where the ticks start) and `back`, its mark `cm` at
 * the height `yAt(cm)`; calls `numbered` for each mark that carries a number. `unit` is written
 * after the zero, where the ruler is wide enough for it.
 */
function cmRuler(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  c: ThemeColors,
  r: { edge: number; back: number; length: number; yAt: (cm: number) => number; unit?: string },
  numbered?: (cm: number, y: number) => void,
): void {
  const { edge, back, yAt } = r;
  const end = Math.round(r.length * 100);
  const corners = [
    { x: edge, y: yAt(0) },
    { x: back, y: yAt(0) },
    { x: back, y: yAt(end) },
    { x: edge, y: yAt(end) },
  ];
  polygon(ctx, cam, corners, c.panel, c.muted);
  const { tick, label } = markSteps(cam.scale);
  const dir = Math.sign(back - edge);
  ctx.save();
  ctx.strokeStyle = c.text;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let cm = 0; cm <= end; cm += tick) {
    const at = cam.toScreen(edge, yAt(cm));
    ctx.moveTo(at.sx, at.sy);
    ctx.lineTo(at.sx + dir * (cm % label === 0 ? 10 : cm % 5 === 0 ? 7 : 4), at.sy);
  }
  ctx.stroke();
  ctx.restore();
  for (let cm = 0; cm <= end; cm += label) {
    const y = yAt(cm);
    // The end marks: their number stays inside the ruler.
    const dy = cm === 0 || cm === end ? (y > yAt(end / 2) ? 15 : -1) : 7;
    const align = dir > 0 ? 'left' : 'right';
    const number = cm === 0 && r.unit ? `0 ${r.unit}` : String(cm);
    text(ctx, cam, edge, y, number, c.text, align, { x: dir * 12, y: dy }, false);
    numbered?.(cm, y);
  }
}

/** A distance on the picture: a vertical line from y0 to y1 with a bar at each end. */
function dimension(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  x: number,
  y0: number,
  y1: number,
  color: string,
): void {
  const bar = 4 / cam.scale;
  line(ctx, cam, x, y0, x, y1, color, 1.5);
  for (const y of [y0, y1]) line(ctx, cam, x - bar, y, x + bar, y, color, 1.5);
}

export function drawGravityTiming({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const { s = 0, g = 9.81, tau = 0.001 } = p;
  const { locale } = opts;
  const vi = locale === 'vi';
  // Sideways nothing is to scale: on a small stage the parts spread, so that labels keep their room.
  const w = Math.max(1, (240 * textScale()) / cam.scale);
  const { release, bodyLength, magnet, magnetHeight, boxHeight } = STAND;
  const t = elapsed(state, g);
  const y = state[PS.y] ?? 0;
  const yGate = gateHeight(s);
  const arm = magnet + magnetHeight / 2;

  ground(ctx, cam, 0, c);
  // Stand: foot, post and the arm that carries the magnet.
  block(ctx, cam, -0.265 * w, 0.55, 0.014 * w, 1.1, 0, c.panel, c.ground);
  block(ctx, cam, -0.22 * w, 0.01, 0.22 * w, 0.02, 0, c.panel, c.ground);
  block(ctx, cam, -0.1425 * w, arm, 0.235 * w, 0.014, 0, c.panel, c.ground);
  // Wide enough for "100" and "0 cm" beside the ticks.
  const scale = { edge: -0.07 * w, back: -0.25 * w, length: release, unit: 'cm' };
  cmRuler(ctx, cam, c, { ...scale, yAt: (cm) => release - cm / 100 });

  // Wires of the magnet and of the gate to the timer.
  const bus = 0.39 * w;
  const timer = cam.toScreen(0.42 * w, 0.95);
  const inlet = cam.toWorld(timer.sx, timer.sy + 20).y;
  line(ctx, cam, 0, arm, bus, arm, c.faint);
  line(ctx, cam, 0.06 * w, yGate, bus, yGate, c.faint);
  line(ctx, cam, bus, Math.max(arm, yGate), bus, Math.min(inlet, yGate), c.faint);
  line(ctx, cam, bus, inlet, 0.42 * w, inlet, c.faint);

  // The magnet holds the body until the release.
  block(ctx, cam, 0, arm, 0.07 * w, magnetHeight, 0, t > 0 ? c.panel : c.accent, c.text);
  text(ctx, cam, 0.035 * w, arm, vi ? 'Nam châm điện' : 'Electromagnet', c.muted);

  // Catch box.
  const side = 0.05 * w;
  line(ctx, cam, -side, 0, -side, boxHeight, c.ground, 2.5);
  line(ctx, cam, side, 0, side, boxHeight, c.ground, 2.5);

  // The falling body.
  const fill = opts.selected === 'body' ? c.accent : c.body;
  block(ctx, cam, 0, y + bodyLength / 2, 2 * STAND.bodyRadius * w, bodyLength, 0, fill, c.text);

  // Light gate: two arms, the beam between them, its mark on the ruler.
  const broken = beamBroken(y, s);
  const edge = opts.selected === 'gate' ? c.accent : c.text;
  line(ctx, cam, -0.07 * w - 10 / cam.scale, yGate, -0.06 * w, yGate, c.accent, 3);
  line(ctx, cam, -0.03 * w, yGate, 0.03 * w, yGate, broken ? c.faint : c.acceleration, 2, [4, 3]);
  for (const x of [-0.045, 0.045]) block(ctx, cam, x * w, yGate, 0.03 * w, 0.04, 0, c.panel, edge);
  text(ctx, cam, 0.075 * w, yGate, vi ? 'Cổng quang ↕' : 'Light gate ↕', c.muted, 'left', {
    x: 0,
    y: 17,
  });

  // The distance s, read on the ruler from its zero.
  line(ctx, cam, -0.07 * w, release, 0.1 * w, release, c.faint, 1, [3, 4]);
  dimension(ctx, cam, 0.1 * w, release, yGate, c.accent);
  text(
    ctx,
    cam,
    0.1 * w,
    (release + yGate) / 2,
    `s = ${fmtQty(locale, s, 'm', 3)}`,
    c.accent,
    'left',
    {
      x: 6,
      y: 6,
    },
  );

  // Held by the magnet or at rest in the box it has no v and no a.
  if (opts.vectors && t > 0 && (state[PS.landed] ?? 0) < 0.5) {
    const kv = vectorScale(Math.sqrt(2 * g * release), release, 0.25);
    arrow(ctx, cam, 0, y, 0, (state[PS.vy] ?? 0) * kv, c.velocity, 'v');
    const ka = vectorScale(g, release, 0.1);
    arrow(ctx, cam, -0.028 * w, y + bodyLength, 0, (state[PS.ay] ?? 0) * ka, c.acceleration, 'a');
  }

  // Timer with its digits, then the two values of g: the one set and the one measured.
  const k = textScale();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(timer.sx, timer.sy, 140 * k, 40 * k, 6);
  ctx.fillStyle = c.panel;
  ctx.fill();
  ctx.strokeStyle = c.text;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = c.text;
  ctx.font = `600 ${fontPx(24)} ui-monospace, Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const reading = fmtReading(locale, timerReading(t, s, g, tau), tau);
  ctx.fillText(reading, timer.sx + 70 * k, timer.sy + 21 * k);
  ctx.restore();
  const row = (n: number, value: string, color: string) => {
    text(ctx, cam, 0.42 * w, 0.95, value, color, 'left', { x: 0, y: (40 + 19 * n) * k });
  };
  row(1, `${vi ? 'Độ chia' : 'Division'} ${fmtReading(locale, tau, tau)}`, c.muted);
  row(2, `${vi ? 'g đã đặt' : 'g set'} = ${fmtQty(locale, g, 'm/s^2')}`, c.muted);
  if (t >= fallTime(s, g)) {
    row(3, vi ? 'g đo được:' : 'g measured:', c.text);
    row(4, `2s/t′² = ${fmtQty(locale, measure(s, g, tau).gRead, 'm/s^2')}`, c.text);
  }
}

/** A finger: a thick round-ended line with an outline (`width` in px). */
function limb(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  c: ThemeColors,
  from: [number, number],
  to: [number, number],
  width: number,
): void {
  const a = cam.toScreen(...from);
  const b = cam.toScreen(...to);
  ctx.save();
  ctx.lineCap = 'round';
  for (const [color, px] of [
    [c.muted, width],
    [c.panel, width - 3],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = px;
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(b.sx, b.sy);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawReactionRuler({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const { d = 0, g = 9.81 } = p;
  const { locale } = opts;
  const k = textScale();
  // Widths follow the text: the ruler is drawn wide enough for its numbers at any zoom.
  const X = (px: number) => (px * k) / cam.scale;
  const fallen = rulerFallen(state, d);
  const t = elapsed(state, g);
  const caught = (state[PS.landed] ?? 0) > 0.5;
  const half = X(18);

  /** Fingers behind the ruler, thumb in front of it; `grip`: the ruler is held between them. */
  const hand = (y: number, grip: boolean, part: 'back' | 'front') => {
    if (part === 'back') {
      // Four fingers, their tips seen past the far edge.
      for (const [i, tip] of [17, 19, 18, 14].entries())
        limb(ctx, cam, c, [X(62), y - X(9 + 12.5 * i)], [-X(tip), y - X(9 + 12.5 * i)], 13 * k);
      return;
    }
    // One outline: forearm, thumb, palm. The mark is read at the upper edge of the thumb, which
    // covers the edge of the ruler when it grips, never the number being read.
    const { sx, sy } = cam.toScreen(0, y);
    const at = (x: number, down: number): [number, number] => [sx + x * k, sy + down * k];
    const tip = grip ? 17 : 36;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(...at(150, 13));
    ctx.lineTo(...at(106, 8));
    ctx.quadraticCurveTo(...at(86, 5), ...at(74, 1));
    ctx.lineTo(...at(tip, 1));
    ctx.quadraticCurveTo(...at(tip - 9, 8), ...at(tip, 15));
    ctx.lineTo(...at(64, 17));
    ctx.quadraticCurveTo(...at(53, 19), ...at(53, 28));
    ctx.lineTo(...at(53, 46));
    ctx.quadraticCurveTo(...at(55, 58), ...at(70, 58));
    ctx.lineTo(...at(106, 52));
    ctx.lineTo(...at(150, 49));
    ctx.fillStyle = c.panel;
    ctx.fill();
    ctx.strokeStyle = c.muted;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  };

  const released = t > 0;
  const top = RULER.length - X(6);
  hand(top, !released, 'back');
  hand(0, caught, 'back');
  const times: [number, string][] = [];
  cmRuler(
    ctx,
    cam,
    c,
    { edge: -half, back: half, length: RULER.length, yAt: (cm) => cm / 100 - fallen },
    (cm, y) => {
      times.push([y, fmtReading(locale, fallTime(cm / 100, g), 0.01)]);
    },
  );
  // Beside each number, the time the ruler takes to fall that far: the scale that reads a reaction time.
  // Clear of the fingertips, which reach 25.5 px left of the middle.
  for (const [y, time] of times) text(ctx, cam, -X(30), y, time, c.muted, 'right', { x: 0, y: 7 });
  // The mark caught (or to be caught), and, until the release, the knob that chooses it.
  for (const [x0, x1] of [
    [-half, -half + X(10)],
    [half - X(8), half],
  ] as const)
    line(ctx, cam, x0, d - fallen, x1, d - fallen, c.accent, 4);
  if (!released)
    circle(ctx, cam, half + X(8), d, 0, c.accent, opts.selected === 'mark' ? c.text : undefined, 6);
  hand(top, !released, 'front');
  hand(0, caught, 'front');
  const vi = locale === 'vi';
  text(ctx, cam, X(50), top, vi ? 'Tay người thả' : 'Hand that lets go', c.muted, 'left', {
    x: 0,
    y: -8 * k,
  });
  text(ctx, cam, X(50), 0, vi ? 'Tay người bắt' : 'Hand that catches', c.muted, 'left', {
    x: 0,
    y: 78 * k,
  });

  // The distance d is read on the ruler and moves with it: from its zero to the mark caught.
  const xd = -X(96);
  for (const y of [-fallen, d - fallen]) line(ctx, cam, xd, y, -X(78), y, c.faint, 1, [3, 4]);
  dimension(ctx, cam, xd, -fallen, d - fallen, c.accent);
  text(ctx, cam, xd, d / 2 - fallen, `d = ${fmtQty(locale, d, 'cm', 3)}`, c.accent, 'right', {
    x: -7,
    y: 7,
  });
  if (opts.vectors && !caught) {
    const kv = vectorScale(Math.sqrt(2 * g * RULER.length), RULER.length, 0.25);
    arrow(ctx, cam, X(34), d - fallen, 0, (state[PS.vy] ?? 0) * kv, c.velocity, 'v');
  }
  if (caught) {
    const label = `t = ${fmtQty(locale, t, 's', 3)}`;
    text(ctx, cam, X(50), 0, label, c.text, 'left', { x: 0, y: -14 * k });
  }
}
