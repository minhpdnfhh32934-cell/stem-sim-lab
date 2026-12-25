import type { Locale } from '@/app/i18n/types';
import { fmtQty } from '../../common/tex';
import { arrow, block, circle, fontPx, ground, line, spring, text } from '../../render/draw';
import { fmtReading } from '../../timing/draw';
import type { DrawContext, WorldBounds } from '../../types';
import {
  FLAG,
  GLIDER,
  SPEED_SLIDER,
  TRACK,
  airInput,
  airRun,
  gateState,
  gliders,
  measuredMomentum,
  type AirRun,
  type AirTrack,
} from './model';

/** Length of a glider without its bumper (m); same in 3D. */
export const BODY = 0.115;
/** A 0.1 kg brass disc, and where the stack stands behind the flag (m): three stay under the beam. */
export const DISC = { radius: 0.018, height: 0.012, back: 0.045 } as const;
/** Heights above the top of a glider (m): its flag and the beam. */
export const FLAG_HEIGHT = 0.055;
export const BEAM = 0.04;

/** Where the knob of the launcher stands for a speed (m): farther back, faster. An illustration. */
const KNOB = { slow: -0.4, reach: 0.1 } as const;
const span = SPEED_SLIDER.max - SPEED_SLIDER.min;
export const knobAt = (v1: number): number =>
  KNOB.slow - ((v1 - SPEED_SLIDER.min) / span) * KNOB.reach;
/** The speed of the slider nearest to a knob pulled to `x`. */
export function speedAt(x: number): number {
  const v = SPEED_SLIDER.min + ((KNOB.slow - x) / KNOB.reach) * span;
  return Math.round(Math.min(SPEED_SLIDER.max, Math.max(SPEED_SLIDER.min, v)) * 100) / 100;
}

/** How many 0.1 kg discs a glider of mass `m` carries: an empty one is 0.2 kg. */
export const discsOn = (m: number): number => Math.max(0, Math.round((m - 0.2) / 0.1));

export const TIMER_NAMES = {
  before: { vi: 'Trước: xe 1', en: 'Before: glider 1' },
  after1: { vi: 'Sau: xe 1', en: 'After: glider 1' },
  after2: { vi: 'Sau: xe 2', en: 'After: glider 2' },
} as const;
export type TimerId = keyof typeof TIMER_NAMES;
export const TIMERS: readonly TimerId[] = ['before', 'after1', 'after2'];

/** What a timer shows: a dash until its flag has left the beam, never "0,000 s". */
export function timerText(locale: Locale, q: AirTrack, run: AirRun, id: TimerId, done: boolean) {
  if (!done) return '–';
  const pass = run[id];
  if (!pass) return locale === 'vi' ? 'đứng yên' : 'at rest';
  return fmtReading(locale, pass.reading, q.tau);
}

/** The two totals worked out from the timers, each once its last timer has stopped. */
export function momentumTexts(locale: Locale, q: AirTrack, run: AirRun) {
  const m = measuredMomentum(q, run);
  const p = (v: number) => fmtQty(locale, v, 'kg*m/s', 4);
  return locale === 'vi'
    ? { before: `Trước: p = ${p(m.before)}`, after: `Sau: p′ = ${p(m.after)}` }
    : { before: `Before: p = ${p(m.before)}`, after: `After: p′ = ${p(m.after)}` };
}

export const airTrackView = (): WorldBounds => ({
  xMin: TRACK.start - 0.045,
  xMax: TRACK.end + 0.045,
  yMin: -0.14,
  yMax: 0.56,
});

/** Tops of the rail (0) and of a glider in the 2D picture (m). */
const TOP = 0.05;
/** An arrow of 1 m/s (m), and the height of the arrows: over the flags and the gates. */
const PER_SPEED = 0.15;
const ARROW_Y = 0.17;
/** Top bar of a gate (m). */
const GATE_TOP = 0.14;
export const TIMER_X: Record<TimerId, number> = { before: -0.2, after1: 0.36, after2: 0.86 };

export function drawAirTrack({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const { locale } = opts;
  const q = airInput(p);
  const run = airRun(q);
  const g = gliders(state);
  const gates = gateState(state, run);
  const middle = (TRACK.start + TRACK.end) / 2;
  const length = TRACK.end - TRACK.start;

  ground(ctx, cam, -0.12, c);
  // The posts of the gates stand on the bench behind the rail.
  for (const gate of [TRACK.gate1, TRACK.gate2])
    line(ctx, cam, gate, -0.12, gate, GATE_TOP, c.muted, 3);
  for (const x of [TRACK.start + 0.12, TRACK.end - 0.12])
    line(ctx, cam, x, -0.12, x, -0.04, c.ground, 5);
  block(ctx, cam, middle, -0.022, length, 0.044, 0, c.metal, c.ground);
  // The holes the air comes out of.
  line(ctx, cam, TRACK.start + 0.02, -0.012, TRACK.end - 0.02, -0.012, c.ground, 2, [2, 9]);
  block(ctx, cam, TRACK.stop + GLIDER / 2 + 0.01, 0.03, 0.02, 0.06, 0, c.paint, c.text);

  // The launcher: its knob only sets the speed glider 1 starts with.
  block(ctx, cam, TRACK.start + 0.0675, 0.02, 0.125, 0.034, 0, c.panel, c.text);
  circle(ctx, cam, knobAt(q.v1), 0.045, 0.012, c.accent, c.text, 7);

  for (const [k, gate, cut] of [
    [1, TRACK.gate1, gates.cut1],
    [2, TRACK.gate2, gates.cut2],
  ] as const) {
    for (const side of [-0.034, 0.034])
      line(ctx, cam, gate + side, GATE_TOP, gate + side, TOP + BEAM - 0.01, c.muted, 2);
    line(ctx, cam, gate - 0.034, GATE_TOP, gate + 0.034, GATE_TOP, c.muted, 2);
    const name = `${locale === 'vi' ? 'Cổng' : 'Gate'} ${String(k)}`;
    text(ctx, cam, gate, 0.2, name, c.muted, 'center', { x: 0, y: -4 });
    // The beam points at the viewer: a dot, larger and lit while a flag cuts it.
    circle(ctx, cam, gate, TOP + BEAM, 0, cut ? c.accent : c.acceleration, c.text, cut ? 6 : 3);
  }

  const glider = (x: number, m: number, front: 1 | -1, fill: string, name: string) => {
    const at = x - (front * (GLIDER - BODY)) / 2;
    block(ctx, cam, x, TOP + FLAG_HEIGHT / 2, FLAG, FLAG_HEIGHT, 0, c.panel, c.text);
    for (let i = 0; i < discsOn(m); i++) {
      const y = TOP + (i + 0.5) * DISC.height;
      block(ctx, cam, x - front * DISC.back, y, 2 * DISC.radius, DISC.height, 0, c.metal, c.text);
    }
    block(ctx, cam, at, TOP / 2 + 0.003, BODY, TOP - 0.006, 0, fill, c.text, name);
    const end = x + (front * GLIDER) / 2;
    if (q.e > 0.5) spring(ctx, cam, end - front * (GLIDER - BODY), 0.03, end, 0.03, c.spring, 2, 5);
    else
      block(
        ctx,
        cam,
        end - (front * (GLIDER - BODY)) / 2,
        0.028,
        GLIDER - BODY,
        0.034,
        0,
        c.text,
        c.text,
      );
  };
  glider(g.x1, q.m1, 1, c.body, '1');
  glider(g.x2, q.m2, -1, c.bodyAlt, '2');
  if (opts.vectors)
    for (const [x, v, name] of [
      [g.x1, g.v1, 'v₁'],
      [g.x2, g.v2, 'v₂'],
    ] as const)
      arrow(ctx, cam, x, ARROW_Y, v * PER_SPEED, 0, c.velocity, name);

  const k = parseFloat(fontPx(100)) / 100;
  for (const id of TIMERS) {
    const at = cam.toScreen(TIMER_X[id], 0.45);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(at.sx - 46 * k, at.sy - 15 * k, 92 * k, 30 * k, 6);
    ctx.fillStyle = c.panel;
    ctx.fill();
    ctx.strokeStyle = c.text;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = c.text;
    ctx.font = `600 ${fontPx(17)} ui-monospace, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(timerText(locale, q, run, id, gates[id]), at.sx, at.sy + k);
    ctx.restore();
    text(ctx, cam, TIMER_X[id], 0.45, TIMER_NAMES[id][locale], c.muted, 'center', {
      x: 0,
      y: -19 * k,
    });
  }
  const total = momentumTexts(locale, q, run);
  const under = (x: number, value: string) => {
    text(ctx, cam, x, 0.45, value, c.text, 'center', { x: 0, y: 35 * k });
  };
  if (gates.before) under(TIMER_X.before, total.before);
  if (gates.after1 && gates.after2) under((TIMER_X.after1 + TIMER_X.after2) / 2, total.after);
}
