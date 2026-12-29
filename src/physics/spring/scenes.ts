import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import { dopri5 } from '@/core/ode/dopri5';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { L, gravityParam, massParam, signErrors } from '../common/scene-helpers';
import { SRC, VL11_OSCILLATION, sgk10, sgkVl11 } from '../common/sources';
import { SYM, both, plain, sym } from '../common/symbols';
import { fmtQty, texNum, texQty } from '../common/tex';
import {
  arrow,
  block,
  ground,
  line,
  spring as drawSpring,
  text,
  vectorScale,
} from '../render/draw';
import type {
  Answer,
  BodyDef,
  DrawContext,
  GraphDef,
  ParamDef,
  Params,
  PhysicsScene,
  Solution,
  SolutionStep,
  WorldBounds,
} from '../types';
import { SP, springInput, staticExtension, type SpringInput } from './engine';
import {
  amplitudePhase,
  gammaOf,
  omega0,
  oscillationPeriod,
  period,
  propagate,
  regime,
} from './model';

export const blockSize = (q: SpringInput) => Math.max(0.04, 0.25 * q.l0);

export function bounds(q: SpringInput) {
  const A = amplitudePhase(q, q.x0, q.v0).A;
  const bs = blockSize(q);
  const len = q.l0 + staticExtension(q);
  return { A, bs, len };
}

/**
 * Metres of arrow per newton for a hanging block, one scale for both forces: the weight, drawn from
 * the middle of the block, ends half a block below it, unless the largest pull of the spring would
 * then leave the picture.
 */
export function hangingForceScale(q: SpringInput): number {
  const { A, bs, len } = bounds(q);
  return Math.min(bs / (q.m * q.g), vectorScale(q.k * (staticExtension(q) + A), len, 0.6));
}

/**
 * Shortest length of the spring during the motion, sampled over the first period (at least 200
 * samples a natural period: the extreme is off by ~10⁻⁴ of the amplitude). When strong damping
 * makes that period long or endless, two natural periods are enough: what still swings back after
 * them is ~10⁻⁵ of the start. Every motion passes or ends at the equilibrium, x = 0.
 */
export function shortestLength(q: SpringInput): number {
  const end = Math.min(oscillationPeriod(q) ?? Infinity, 2 * period(q));
  let least = 0;
  for (let i = 0; i <= 400; i++) {
    const [x] = propagate(q, q.x0, q.v0, (end * i) / 400);
    least = Math.min(least, q.vertical ? -x : x);
  }
  return q.l0 + staticExtension(q) + least;
}

/**
 * The ideal spring is pressed through its own fixed end: said on the card and in the solution, with
 * the length it rests on, which a problem often leaves out (then it is the default).
 */
const pressedNote = (q: SpringInput) =>
  L(
    `Với chiều dài tự nhiên l₀ = ${fmtQty('vi', q.l0, 'cm')} và các giá trị này, lò xo thật đã bị nén sát vòng: vật không thể đi qua đầu cố định của lò xo. Kết quả chỉ đúng với lò xo lý tưởng.`,
    `With a natural length l₀ = ${fmtQty('en', q.l0, 'cm')} and these values, a real spring would already be pressed until its coils touch: the mass cannot pass through the fixed end. The results hold only for the ideal spring.`,
  );

function view(p: Params): WorldBounds {
  const q = springInput(p);
  const { A, bs, len } = bounds(q);
  const span = len + A + bs;
  if (q.vertical) {
    return { xMin: -span * 0.9, xMax: span * 0.9, yMin: -A - bs * 1.5, yMax: len + bs * 1.2 };
  }
  return { xMin: -len - bs, xMax: A + bs * 2, yMin: -span * 0.35, yMax: span * 0.45 };
}

const body: BodyDef = {
  id: 'mass',
  label: L('Vật nặng', 'Mass'),
  position: (s, p) =>
    springInput(p).vertical
      ? { x: 0, y: s[SP.x] ?? 0 }
      : { x: s[SP.x] ?? 0, y: blockSize(springInput(p)) / 2 },
  radius: (p) => blockSize(springInput(p)) / 2,
  draggable: true,
  properties: (s) => [
    {
      label: L('Li độ (so với VTCB)', 'Displacement (from equilibrium)'),
      symbol: 'x',
      value: s[SP.x] ?? 0,
      unit: 'cm',
    },
    { label: L('Vận tốc', 'Velocity'), symbol: 'v', value: s[SP.v] ?? 0, unit: 'm/s' },
    { label: L('Gia tốc', 'Acceleration'), symbol: 'a', value: s[SP.a] ?? 0, unit: 'm/s^2' },
    {
      label: L('Độ biến dạng lò xo', 'Spring extension'),
      symbol: '\\Delta l',
      value: s[SP.ext] ?? 0,
      unit: 'cm',
    },
    {
      label: L('Lực đàn hồi', 'Spring force'),
      symbol: SYM.springForce,
      value: s[SP.F] ?? 0,
      unit: 'N',
    },
  ],
};

function draw({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const S = sym(opts.locale);
  const q = springInput(p);
  const { bs, len, A } = bounds(q);
  const x = state[SP.x] ?? 0;
  const v = (state[SP.v] ?? 0) * vectorScale(Math.max(omega0(q) * A, 1e-6), len, 0.2);
  if (q.vertical) {
    const ceil = len + bs / 2;
    line(ctx, cam, -bs * 2, ceil, bs * 2, ceil, c.ground, 3);
    drawSpring(ctx, cam, 0, ceil, 0, x + bs / 2, c.spring, 14);
    line(ctx, cam, -bs * 2.2, 0, bs * 2.2, 0, c.faint, 1, [5, 5]);
    text(ctx, cam, bs * 2.2, 0, opts.locale === 'vi' ? 'VTCB' : 'equilibrium', c.muted, 'left', {
      x: 4,
      y: 6,
    });
    // Where the middle of the block is while the spring keeps its natural length: mg/k above the
    // equilibrium, which is marked at the same point of it. Open around the names of the forces.
    const natural = staticExtension(q);
    for (const side of [-1, 1])
      line(ctx, cam, bs * 1.6 * side, natural, bs * 0.9 * side, natural, c.faint, 1, [2, 4]);
    const unstretched = opts.locale === 'vi' ? 'lò xo không biến dạng' : 'spring unstretched';
    text(ctx, cam, -bs * 1.6, natural, unstretched, c.muted, 'right', { x: -4, y: 6 });
    // Nearer to each other than a row of text, the two lines have no room for its name.
    if (natural * cam.scale > 12) {
      line(ctx, cam, -bs, 0, -bs, natural, c.muted, 1.2);
      text(ctx, cam, -bs, natural / 2, 'Δl₀', c.muted, 'right', { x: -4, y: 6 });
    }
    if (A > 0) {
      line(ctx, cam, bs * 1.4, A, bs * 1.8, A, c.faint, 1);
      line(ctx, cam, bs * 1.4, -A, bs * 1.8, -A, c.faint, 1);
      // Closer to the equilibrium than a row of text, the names would lie on "VTCB".
      if (A * cam.scale > 12) {
        text(ctx, cam, bs * 1.8, A, '+A', c.muted, 'left', { x: 4, y: 6 });
        text(ctx, cam, bs * 1.8, -A, '−A', c.muted, 'left', { x: 4, y: 6 });
      }
    }
    block(ctx, cam, 0, x, bs, bs, 0, opts.selected === 'mass' ? c.accent : c.body, c.text, 'm');
    if (opts.vectors) {
      const k = hangingForceScale(q);
      const P = q.m * q.g * k;
      const F = (state[SP.F] ?? 0) * k;
      // Both from the middle of the block, so that they can be compared, and just beside the axis, or
      // one would hide the other where the spring pushes down too. Names beside the tips, off the coil.
      const off = bs * 0.15;
      arrow(ctx, cam, off, x, 0, -P, c.force);
      text(ctx, cam, off, x - P, plain(S.weight), c.force, 'left', { x: 8, y: 6 });
      arrow(ctx, cam, -off, x, 0, F, c.force);
      if (F !== 0)
        text(ctx, cam, -off, x + F, plain(S.springForce), c.force, 'right', { x: -8, y: 6 });
      arrow(ctx, cam, bs, x, 0, v, c.velocity, 'v');
    }
  } else {
    const wall = -len - bs / 2;
    ground(ctx, cam, 0, c);
    line(ctx, cam, wall, 0, wall, bs * 2, c.ground, 3);
    drawSpring(ctx, cam, wall, bs / 2, x - bs / 2, bs / 2, c.spring, 14);
    line(ctx, cam, 0, -bs * 0.4, 0, bs * 1.8, c.faint, 1, [5, 5]);
    text(ctx, cam, 0, bs * 1.8, 'O', c.muted, 'center', { x: 0, y: -2 });
    if (A > 0) {
      text(ctx, cam, A, 0, `+A`, c.muted, 'center', { x: 0, y: 16 });
      text(ctx, cam, -A, 0, `−A`, c.muted, 'center', { x: 0, y: 16 });
    }
    block(
      ctx,
      cam,
      x,
      bs / 2,
      bs,
      bs,
      0,
      opts.selected === 'mass' ? c.accent : c.body,
      c.text,
      'm',
    );
    if (opts.vectors) {
      arrow(ctx, cam, x, bs * 1.15, v, 0, c.velocity, 'v');
      const kf = vectorScale(Math.max(q.k * A, 1e-6), len, 0.2);
      // Below the coil and the name on the block.
      arrow(ctx, cam, x, bs * 0.2, (state[SP.F] ?? 0) * kf, 0, c.force, plain(S.springForce));
    }
  }
  text(
    ctx,
    cam,
    view(p).xMin,
    view(p).yMax,
    `k = ${fmtQty(opts.locale, q.k, 'N/m')}, m = ${fmtQty(opts.locale, q.m, 'kg')}`,
    c.muted,
    'left',
    { x: 60, y: 18 },
  );
}

/** The phase circle x = A·cos φ, −v/ω = A·sin φ of the undamped oscillator (A from x₀, v₀). */
export function phaseCircle(p: Params, steps = 120): [number, number][] {
  const q = springInput(p);
  const { A } = amplitudePhase(q, q.x0, q.v0);
  return Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const f = (2 * Math.PI * i) / steps;
    return [A * Math.cos(f), A * Math.sin(f)];
  });
}

function graphs(): GraphDef[] {
  return [
    {
      id: 'x',
      title: L('Li độ theo thời gian', 'Displacement vs time'),
      yLabel: L('x (m)', 'x (m)'),
      series: [{ id: 'x', label: L('x', 'x'), value: (s) => s[SP.x] ?? 0 }],
    },
    {
      id: 'v',
      title: L('Vận tốc và gia tốc', 'Velocity and acceleration'),
      yLabel: L('Giá trị (m/s; m/s²)', 'Value (m/s; m/s²)'),
      series: [
        { id: 'v', label: L('v (m/s)', 'v (m/s)'), value: (s) => s[SP.v] ?? 0 },
        { id: 'a', label: L('a (m/s²)', 'a (m/s²)'), value: (s) => s[SP.a] ?? 0 },
      ],
    },
    {
      id: 'energy',
      title: L('Năng lượng dao động', 'Oscillation energy'),
      yLabel: L('Năng lượng (J)', 'Energy (J)'),
      series: [
        {
          id: 'K',
          label: L('Động năng', 'Kinetic'),
          value: (s, p) => 0.5 * (p.m ?? 1) * (s[SP.v] ?? 0) ** 2,
        },
        {
          id: 'U',
          label: L('Thế năng (quanh VTCB)', 'Potential (about equilibrium)'),
          value: (s, p) => 0.5 * (p.k ?? 1) * (s[SP.x] ?? 0) ** 2,
        },
        {
          id: 'E',
          label: L('Cơ năng', 'Total'),
          value: (s, p) =>
            0.5 * (p.m ?? 1) * (s[SP.v] ?? 0) ** 2 + 0.5 * (p.k ?? 1) * (s[SP.x] ?? 0) ** 2,
        },
      ],
    },
    {
      id: 'force',
      title: L('Lực đàn hồi và độ biến dạng', 'Spring force and extension'),
      yLabel: L('Giá trị (N; m)', 'Value (N; m)'),
      series: [
        { id: 'F', label: L('F_đh (N)', 'F_s (N)'), value: (s) => s[SP.F] ?? 0 },
        { id: 'ext', label: L('Δl (m)', 'Δl (m)'), value: (s) => s[SP.ext] ?? 0 },
      ],
    },
    {
      id: 'phase',
      title: L('Không gian pha', 'Phase space'),
      yLabel: L('v (m/s)', 'v (m/s)'),
      x: { label: L('x (m)', 'x (m)'), value: (s) => s[SP.x] ?? 0 },
      series: [{ id: 'v', label: L('v', 'v'), value: (s) => s[SP.v] ?? 0 }],
    },
    {
      id: 'phasor',
      title: L('Vòng tròn pha', 'Phase circle'),
      yLabel: L('−v/ω (m)', '−v/ω (m)'),
      x: { label: L('x (m)', 'x (m)'), value: (s) => s[SP.x] ?? 0 },
      phasor: true,
      // Only for an undamped oscillator: the rotating vector of length A is that model.
      series: [
        {
          id: 'phasorY',
          label: L('Đầu vectơ quay', 'Tip of the rotating vector'),
          value: (s, p) => -(s[SP.v] ?? 0) / omega0(springInput(p)),
          when: (p) => springInput(p).b === 0,
        },
      ],
      guides: (p) => [
        { label: L('Đường tròn bán kính A', 'Circle of radius A'), points: phaseCircle(p) },
      ],
    },
  ];
}

/**
 * Damping closer to critical than this (1 − γ/ω₀): the period depends on √(ω₀² − γ²), where
 * the two terms cancel so far that double precision keeps fewer digits than the check needs
 * (each side loses ~1e-16 / (1 − γ/ω₀)); the period is then not cross-checked.
 */
export const CRITICAL_MARGIN = 1e-7;

/** The period cannot be cross-checked: damping within CRITICAL_MARGIN of critical. */
export function periodUncheckable(q: SpringInput): boolean {
  return oscillationPeriod(q) !== null && 1 - gammaOf(q) / omega0(q) < CRITICAL_MARGIN;
}

/**
 * Period measured independently with DOPRI5: twice the time between the first two zero
 * crossings of x (exactly half a period apart, with or without damping). The integration runs
 * on the amplitude–phase form of m x″ + b x′ + k x = 0 — the exact change of variables
 * x = r·cos θ, x′ = −ω₀·r·sin θ gives θ′ = ω₀ − γ·sin 2θ, free of r — and x = 0 where
 * cos θ = 0. Near critical damping x itself shrinks by e⁻³⁵ between two crossings (#112),
 * beyond what a tolerance on x can follow; the phase does not shrink. Nothing here uses the
 * closed form's ω_d; T only bounds the run (both crossings come within one period). Steps are
 * capped so θ moves at most π/2 (θ′ ≤ ω₀ + γ): two zeros of cos θ are π apart, so none hides
 * inside a step (without damping θ′ is constant, the error estimate 0 and one step would span
 * several zeros). Null when there is no oscillation, no motion, or `periodUncheckable`.
 */
export function numericPeriod(q: SpringInput): number | null {
  const T = oscillationPeriod(q);
  if (T === null || (q.x0 === 0 && q.v0 === 0) || periodUncheckable(q)) return null;
  const w0 = omega0(q);
  const g = gammaOf(q);
  const r = dopri5(
    (_t, y, d) => {
      d[0] = w0 - g * Math.sin(2 * (y[0] ?? 0));
    },
    [Math.atan2(-q.v0 / w0, q.x0)],
    0,
    1.05 * T,
    {
      rtol: 1e-12,
      atol: 1e-14,
      hMax: Math.PI / 2 / (w0 + g),
      events: [{ id: 'zero', g: (_t, y) => Math.cos(y[0] ?? 0) }],
    },
  );
  const [a, b] = r.events;
  return a && b ? 2 * (b.t - a.t) : null;
}

function solve(hooke: boolean) {
  return (p: Params, locale: Locale): Solution => {
    const q = springInput(p);
    const n = (v: number) => texNum(locale, v);
    const Q = (v: number, u: string) => texQty(locale, v, u);
    const w = omega0(q);
    const T = oscillationPeriod(q);
    const { A, phi } = amplitudePhase(q, q.x0, q.v0);
    const steps: SolutionStep[] = [];
    const answers: Answer[] = [];
    if (q.vertical) {
      const dl = staticExtension(q);
      steps.push({
        text: L(
          'Tại vị trí cân bằng, lực đàn hồi cân bằng trọng lực (định luật Hooke):',
          'At equilibrium the spring force balances the weight (Hooke’s law):',
        ),
        tex: `k\\,\\Delta l_0 = mg \\;\\Rightarrow\\; \\Delta l_0 = \\frac{mg}{k} = \\frac{${n(q.m)}\\cdot ${n(q.g)}}{${n(q.k)}} = ${Q(dl, 'cm')}`,
      });
      steps.push({
        text: L('Chiều dài lò xo ở vị trí cân bằng:', 'Spring length at equilibrium:'),
        tex: `l = l_0 + \\Delta l_0 = ${Q(q.l0, 'cm')} + ${Q(dl, 'cm')} = ${Q(q.l0 + dl, 'cm')}`,
      });
      answers.push(
        {
          id: 'static_extension',
          label: L('Độ dãn ở VTCB', 'Static extension'),
          value: dl,
          unit: 'cm',
        },
        {
          id: 'spring_force',
          label: L('Lực đàn hồi ở VTCB', 'Spring force at equilibrium'),
          value: q.k * dl,
          unit: 'N',
        },
        {
          id: 'length_eq',
          label: L('Chiều dài ở VTCB', 'Length at equilibrium'),
          value: q.l0 + dl,
          unit: 'cm',
        },
      );
    }
    const damped = q.b > 0;
    if (!damped) {
      steps.push({
        text: L('Tần số góc và chu kì dao động:', 'Angular frequency and period:'),
        tex: `\\omega = \\sqrt{\\frac{k}{m}} = \\sqrt{\\frac{${n(q.k)}}{${n(q.m)}}} = ${Q(w, 'rad/s')},\\qquad T = \\frac{2\\pi}{\\omega} = ${Q(T ?? 0, 's')}`,
      });
    } else {
      steps.push({
        text: L(
          'Tần số góc riêng (của hệ khi không có lực cản):',
          'Natural angular frequency (of the undamped system):',
        ),
        tex: `\\omega_0 = \\sqrt{\\frac{k}{m}} = \\sqrt{\\frac{${n(q.k)}}{${n(q.m)}}} = ${Q(w, 'rad/s')}`,
      });
    }
    const chk = numericPeriod(q);
    answers.push({
      id: 'omega',
      label: damped
        ? L('Tần số góc riêng ω₀', 'Natural angular frequency ω₀')
        : L('Tần số góc', 'Angular frequency'),
      value: w,
      unit: 'rad/s',
    });
    // Critically or overdamped motion does not oscillate: no period or frequency.
    if (T !== null) {
      answers.push(
        {
          id: 'period',
          label: damped
            ? L('Chu kì dao động tắt dần T_d = 2π/ω_d', 'Damped period T_d = 2π/ω_d')
            : L('Chu kì', 'Period'),
          value: T,
          unit: 's',
          ...(chk ? { check: chk } : {}),
        },
        {
          id: 'frequency',
          label: damped
            ? L('Tần số dao động tắt dần f_d = 1/T_d', 'Damped frequency f_d = 1/T_d')
            : L('Tần số', 'Frequency'),
          value: 1 / T,
          unit: 'Hz',
        },
      );
    }
    if (q.b === 0) {
      steps.push({
        text: L(
          'Biên độ và pha ban đầu từ điều kiện đầu (x₀, v₀):',
          'Amplitude and initial phase from (x₀, v₀):',
        ),
        tex: `A = \\sqrt{x_0^2 + \\left(\\frac{v_0}{\\omega}\\right)^2} = ${Q(A, 'cm')},\\qquad \\varphi = ${n(phi)}\\,\\text{rad}`,
      });
      steps.push({
        text: L('Phương trình dao động và các giá trị cực đại:', 'Equation of motion and maxima:'),
        tex: `x = ${n(A * 100)}\\cos(${n(w)}\\,t ${phi >= 0 ? '+' : '-'} ${n(Math.abs(phi))})\\;\\text{cm},\\quad v_{max} = \\omega A = ${Q(w * A, 'm/s')},\\quad a_{max} = \\omega^2 A = ${Q(w * w * A, 'm/s^2')}`,
      });
      steps.push({
        text: L('Cơ năng (bảo toàn):', 'Mechanical energy (conserved):'),
        // Vật lí 10's Hooke lesson writes the mechanical energy W_c, Vật lí 11's oscillator W.
        tex: `${hooke ? sym(locale).mechanical : sym(locale).oscillationEnergy} = \\tfrac{1}{2} k A^2 = ${Q(0.5 * q.k * A * A, 'J')}`,
      });
      answers.push(
        { id: 'amplitude', label: L('Biên độ', 'Amplitude'), value: A, unit: 'cm' },
        { id: 'v_max', label: L('Tốc độ cực đại', 'Maximum speed'), value: w * A, unit: 'm/s' },
        {
          id: 'a_max',
          label: L('Gia tốc cực đại', 'Maximum acceleration'),
          value: w * w * A,
          unit: 'm/s^2',
        },
        {
          id: 'energy',
          label: L('Cơ năng', 'Mechanical energy'),
          value: 0.5 * q.k * A * A,
          unit: 'J',
        },
      );
    } else {
      const g = gammaOf(q);
      const reg = regime(q);
      steps.push({
        text:
          reg === 'under'
            ? L(
                'Dao động tắt dần (lực cản nhớt nhỏ): biên độ giảm theo hàm mũ.',
                'Underdamped: the amplitude decays exponentially.',
              )
            : reg === 'critical'
              ? L(
                  'Tắt dần tới hạn: vật về VTCB nhanh nhất mà không dao động.',
                  'Critically damped: returns fastest without oscillating.',
                )
              : L(
                  'Tắt dần mạnh (quá tới hạn): vật trở về VTCB từ từ, không dao động.',
                  'Overdamped: creeps back without oscillating.',
                ),
        tex: `\\gamma = \\frac{b}{2m} = ${n(g)}\\,\\mathrm{s^{-1}}${reg === 'under' && T !== null ? `,\\quad \\omega_d = \\sqrt{\\omega_0^2 - \\gamma^2} = ${Q(Math.sqrt(w * w - g * g), 'rad/s')},\\quad T_d = \\frac{2\\pi}{\\omega_d} = ${Q(T, 's')}` : ''}`,
      });
      answers.push({
        id: 'gamma',
        label: L('Hệ số tắt dần γ', 'Damping rate γ'),
        value: g,
        unit: '1/s',
      });
    }
    if (hooke && !q.vertical) {
      steps.unshift({ text: L('Định luật Hooke: F = −k·x.', "Hooke's law: F = −k·x.") });
    }
    return { answers, steps, ...(shortestLength(q) <= 0 ? { notes: [pressedNote(q)] } : {}) };
  };
}

function card(hooke: boolean) {
  return (p: Params): ScienceCardData => {
    const q = springInput(p);
    const pressed = shortestLength(q) <= 0;
    const stepping = periodUncheckable(q)
      ? L(
          'Engine dùng nghiệm giải tích chính xác của phương trình dao động để cập nhật từng bước (không có sai số cắt cụt). Lực cản cách mức tắt dần tới hạn chưa tới một phần mười triệu (1 − γ/ω₀ < 10⁻⁷): chu kì nhạy tới mức số thực của máy tính không đủ chữ số để kiểm chứng độc lập, nên chu kì không kiểm chứng bằng Dormand–Prince.',
          'The engine steps with the exact analytic solution (no truncation error). The damping is within one part in ten million of critical (1 − γ/ω₀ < 10⁻⁷): the period is so sensitive that the computer’s numbers keep too few digits for an independent check, so the period is not cross-checked with Dormand–Prince.',
        )
      : numericPeriod(q) === null
        ? L(
            'Engine dùng nghiệm giải tích chính xác của phương trình dao động để cập nhật từng bước (không có sai số cắt cụt). Vật không dao động nên không có chu kì để kiểm chứng.',
            'The engine steps with the exact analytic solution (no truncation error). The mass does not oscillate, so there is no period to cross-check.',
          )
        : L(
            'Engine dùng nghiệm giải tích chính xác của phương trình dao động để cập nhật từng bước (không có sai số cắt cụt); chu kì kiểm chứng bằng Dormand–Prince.',
            'The engine steps with the exact analytic solution (no truncation error); the period is cross-checked with Dormand–Prince.',
          );
    return {
      title: hooke
        ? L('Lò xo – định luật Hooke', "Springs – Hooke's law")
        : L('Con lắc lò xo', 'Spring–mass oscillator'),
      model: L(
        q.b > 0
          ? 'Lò xo lý tưởng (tuân theo định luật Hooke), khối lượng không đáng kể; lực cản nhớt F = −b·v.'
          : 'Lò xo lý tưởng (tuân theo định luật Hooke), khối lượng không đáng kể; không ma sát.',
        q.b > 0
          ? 'Ideal massless Hookean spring; viscous drag F = −b·v.'
          : 'Ideal massless Hookean spring; no friction.',
      ),
      equations: [
        // Bài 33 of SGK Vật lí 10 KNTT writes the size, F_đh = k|Δl| (33.1), tr. 129; the oscillator the signed law.
        {
          tex: hooke
            ? { vi: 'F_{\\text{đh}} = k\\left|\\Delta l\\right|', en: 'F_s = -k\\,\\Delta l' }
            : both((s) => `${s.springForce} = -k\\,\\Delta l`),
        },
        {
          tex:
            q.b > 0
              ? 'm\\ddot{x} + b\\dot{x} + kx = 0'
              : 'x = A\\cos(\\omega t + \\varphi),\\quad \\omega = \\sqrt{k/m}',
        },
        ...(q.b > 0
          ? [
              {
                tex: '\\gamma = \\frac{b}{2m},\\quad \\omega_d = \\sqrt{\\omega_0^2 - \\gamma^2},\\quad T_d = \\frac{2\\pi}{\\omega_d}',
                label: L(
                  'Dao động tắt dần khi γ < ω₀ (không dao động khi γ ≥ ω₀)',
                  'Damped oscillation when γ < ω₀ (no oscillation when γ ≥ ω₀)',
                ),
              },
            ]
          : []),
        {
          tex: both(
            (s) =>
              `${hooke ? s.mechanical : s.oscillationEnergy} = \\tfrac{1}{2} m v^2 + \\tfrac{1}{2} k x^2`,
          ),
        },
      ],
      assumptions: [
        L(
          'Lò xo nằm trong giới hạn đàn hồi (lực tỉ lệ độ biến dạng).',
          'The spring stays within its elastic limit (force ∝ extension).',
        ),
        L('Vật chuyển động dọc trục lò xo.', 'The mass moves along the spring axis.'),
        ...(q.vertical
          ? [
              L(
                'Trọng lực chỉ dịch VTCB đi Δl₀ = mg/k, không đổi chu kì.',
                'Gravity only shifts equilibrium by Δl₀ = mg/k; the period is unchanged.',
              ),
            ]
          : []),
      ],
      validity: L(
        'Biến dạng nhỏ so với chiều dài lò xo; lò xo không bị nén sát vòng.',
        'Small deformations; the spring is never fully compressed.',
      ),
      confidence: pressed ? 'approx' : 'exact',
      confidenceNote: pressed
        ? L(`${pressedNote(q).vi} ${stepping.vi}`, `${pressedNote(q).en} ${stepping.en}`)
        : stepping,
      method: L(
        'Ánh xạ chuyển trạng thái chính xác, Δt = 1/240 s.',
        'Exact state-transition map, Δt = 1/240 s.',
      ),
      userIntervened: false,
      // The Hooke lesson also shows the oscillation (Vật lí 11) formulas: it cites both books.
      sources: [...(hooke ? [sgk10(33)] : VL11_OSCILLATION.map(sgkVl11)), SRC.halliday],
    };
  };
}

const kParam: ParamDef = {
  key: 'k',
  label: L('Độ cứng lò xo', 'Spring constant'),
  symbol: 'k',
  kind: 'number',
  dim: DIM.springConstant,
  unit: 'N/m',
  min: 1,
  max: 1000,
  step: 1,
};
const x0Param: ParamDef = {
  key: 'x0',
  label: L('Li độ ban đầu (so với VTCB)', 'Initial displacement (from equilibrium)'),
  symbol: 'x_0',
  kind: 'number',
  dim: DIM.length,
  unit: 'cm',
  min: -30,
  max: 30,
  step: 0.1,
};
const v0Param: ParamDef = {
  key: 'v0',
  label: L('Vận tốc ban đầu', 'Initial velocity'),
  symbol: 'v_0',
  kind: 'number',
  dim: DIM.velocity,
  unit: 'm/s',
  min: -5,
  max: 5,
  step: 0.01,
};
const bParam: ParamDef = {
  key: 'b',
  label: L('Hệ số cản nhớt', 'Viscous damping coefficient'),
  symbol: 'b',
  kind: 'number',
  dim: DIM.damping,
  unit: 'kg/s',
  min: 0,
  max: 20,
  step: 0.01,
};
const l0Param: ParamDef = {
  key: 'l0',
  label: L('Chiều dài tự nhiên', 'Natural length'),
  symbol: 'l_0',
  kind: 'number',
  dim: DIM.length,
  unit: 'cm',
  min: 5,
  max: 100,
  step: 1,
};
const orientation: ParamDef = {
  key: 'vertical',
  label: L('Cách treo', 'Orientation'),
  symbol: '',
  kind: 'choice',
  choices: [
    { value: 0, label: L('Nằm ngang', 'Horizontal') },
    { value: 1, label: L('Thẳng đứng', 'Vertical') },
  ],
};

const common = {
  engineId: 'phys.spring',
  endless: true,
  usesGravity: true,
  graphs: graphs(),
  bodies: [body],
  view,
  draw,
  // One swing takes at least 1.5 s on screen: the arrows of a quick spring can be followed.
  suggestedSpeed: (p: Params) => Math.min(1, (2 * Math.PI) / omega0(springInput(p)) / 1.5),
  validate: (p: Params) => signErrors(hookeSpring.params, p, ['m', 'k'], ['l0', 'b', 'g']),
};

export const hookeSpring: PhysicsScene = {
  ...common,
  id: 'hookeSpring',
  required: ['k', 'm'],
  title: L('Lò xo – định luật Hooke', "Springs – Hooke's law"),
  params: [orientation, massParam('m', 5), kParam, l0Param, x0Param, bParam, gravityParam],
  // 200 g hanging on a 50 N/m spring (Δl₀ ≈ 3.9 cm), released 2 cm below equilibrium.
  defaults: { vertical: 1, m: 0.2, k: 50, l0: 0.2, x0: -0.02, v0: 0, b: 0.05, g: 9.81 },
  scienceCard: card(true),
  solve: solve(true),
};

export const springPendulum: PhysicsScene = {
  ...common,
  id: 'springPendulum',
  view3d: lazy(() => import('./Spring3DView')),
  required: ['m', 'k'],
  title: L('Con lắc lò xo', 'Spring–mass oscillator'),
  params: [orientation, massParam('m', 5), kParam, x0Param, v0Param, bParam, l0Param, gravityParam],
  defaults: { vertical: 0, m: 0.25, k: 100, x0: 0.05, v0: 0, b: 0, l0: 0.3, g: 9.81 },
  scienceCard: card(false),
  solve: solve(false),
};
