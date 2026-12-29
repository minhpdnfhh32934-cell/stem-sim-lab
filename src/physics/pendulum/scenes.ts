import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import { pendulumPeriodExact, pendulumPeriodSmallAngle } from '@/core/math/special';
import { dopri5 } from '@/core/ode/dopri5';
import { Rk4 } from '@/core/ode/rk4';
import { DIM } from '@/core/units';
import type { LocalizedText } from '@/core/data/dataset';
import type { ScienceCardData } from '@/science-card/types';
import { L, gravityParam, massParam, signErrors } from '../common/scene-helpers';
import { SRC, VL11_OSCILLATION, sgkVl11 } from '../common/sources';
import { SYM, plain, sym } from '../common/symbols';
import { fmtQty, texNum, texQty } from '../common/tex';
import { arrow, circle, fontPx, line, polyline, text, vectorScale } from '../render/draw';
import type {
  Answer,
  BodyDef,
  DrawContext,
  GraphDef,
  Params,
  PhysicsScene,
  Solution,
  SolutionStep,
  WorldBounds,
} from '../types';
import { PE, pendulumInput, type PendulumInput } from './engine';

/** Turning angle θmax from energy (may exceed π → the pendulum loops over the top). */
export function maxAngle(q: PendulumInput): number | null {
  const c = Math.cos(q.theta0) - (q.L * q.omega0 * q.omega0) / (2 * q.g);
  if (c <= -1) return null; // goes over the top
  return Math.acos(c);
}

/** String tension over the bob's weight, T/(mg) = cos α + l ω²/g. */
const tension = (q: PendulumInput, th: number, om: number) => Math.cos(th) + (q.L * om * om) / q.g;

/**
 * Whether the string stays taut (T ≥ 0) during the whole motion. With the energy level
 * c = cos α_bđ − l ω_bđ² / (2g) (the cosine of the turning angle), the tension is
 * T(α) = m g (3 cos α − 2c). An oscillation keeps T ≥ 0 iff c ≥ 0 (amplitude ≤ 90°);
 * a loop iff T at the top, m g (−3 − 2c), is positive: c < −1.5, i.e. v_top² > g l.
 * Damping lowers the energy, but may stop a start above the 90° level before it gets there: such
 * a start is followed until it has sunk to that level, from where the string stays taut.
 * Source: Halliday–Resnick–Walker ch. 6 (circular motion).
 */
export function stringStaysTaut(q: PendulumInput): boolean {
  const level = (th: number, om: number) => Math.cos(th) - (q.L * om * om) / (2 * q.g);
  const c = level(q.theta0, q.omega0);
  if (c >= -1e-12) return true;
  if (q.c === 0) return c < -1.5 + 1e-12;
  const rk = new Rk4((_t, y, d) => {
    d[0] = y[1] ?? 0;
    d[1] = -(q.g / q.L) * Math.sin(y[0] ?? 0) - q.c * (y[1] ?? 0);
  }, 2);
  const y = Float64Array.of(q.theta0, q.omega0);
  // 200 s: within the sliders only a damping below 0.02 1/s takes longer. It moves the level by less
  // than 1.5 a turn, so from its last fast loop the bob cannot reach 0 without going slack first.
  for (let i = 0; i < 48_000; i++) {
    const [th = 0, om = 0] = y;
    if (tension(q, th, om) < 0) return false;
    if (level(th, om) >= 0) return true;
    rk.step(0, y, 1 / 240);
  }
  return false;
}

/**
 * A state on the screen lies between two engine steps, which moves T/(mg) by about 0.001 (ℓ = 0.1 m,
 * g = 25 m/s²): a start at exactly 90°, or a loop just fast enough, must not flicker.
 */
const SHOWN_EPS = 5e-3;

/**
 * Whether a real string would go slack at the engine's state `s` (null: the start). The slider
 * refuses such a start; a drag or a throw still gets there, and both pictures say so. Said while
 * the tension is below 0, not before: damping or the hand may still keep the bob out of there.
 */
export const goesSlack = (q: PendulumInput, s: Float64Array | null): boolean =>
  tension(q, s?.[PE.th] ?? q.theta0, s?.[PE.om] ?? q.omega0) < -SHOWN_EPS;

export const SLACK = L(
  'Lúc này lực căng tính ra âm: dây thật sẽ bị chùng, hình không còn đúng',
  'Computed tension below 0 now: a real string would go slack, this picture no longer holds',
);

function validate(p: Params): LocalizedText[] {
  const wrong = signErrors(simplePendulum.params, p, ['L', 'm', 'g'], ['c']);
  const q = pendulumInput(p);
  if (wrong.length > 0 || stringStaysTaut(q)) return wrong;
  return [
    q.c > 0
      ? L(
          'Dây sẽ bị chùng: con lắc xuất phát với mức năng lượng trên vị trí 90°, và trong khi lực cản làm nó chậm dần, có lúc lực căng dây tính ra âm (dây thật không đẩy được, quả nặng rời quỹ đạo tròn). Mô hình con lắc đơn (dây luôn căng) không áp dụng — hãy giảm góc hoặc tốc độ góc ban đầu.',
          'The string would go slack: the pendulum starts with an energy above the 90° level, and while damping slows it, the computed tension becomes negative at some moment (a real string cannot push; the bob leaves the circle). The simple-pendulum model (taut string) does not apply — reduce the initial angle or angular velocity.',
        )
      : L(
          'Dây sẽ bị chùng: với biên độ góc lớn hơn 90°, hoặc khi quay vòng mà ở điểm cao nhất v² < g·l, lực căng dây tính ra âm (dây thật không đẩy được, quả nặng rời quỹ đạo tròn). Mô hình con lắc đơn (dây luôn căng) không áp dụng — hãy giảm góc hoặc tốc độ góc ban đầu, hoặc cho con lắc quay vòng đủ nhanh.',
          'The string would go slack: above a 90° amplitude, or in a loop with v² < g·l at the top, the computed tension is negative (a real string cannot push; the bob leaves the circle). The simple-pendulum model (taut string) does not apply — reduce the initial angle or angular velocity, or make the loop fast enough.',
        ),
  ];
}

const bob = (q: PendulumInput, th: number) => ({ x: q.L * Math.sin(th), y: -q.L * Math.cos(th) });

function view(p: Params): WorldBounds {
  const q = pendulumInput(p);
  // A pendulum that loops needs room for the whole circle.
  const top = maxAngle(q) === null ? 1.3 : 0.35;
  return { xMin: -1.25 * q.L, xMax: 1.25 * q.L, yMin: -1.3 * q.L, yMax: top * q.L };
}

/**
 * Arrow scales (m per m/s, m per N) of the 2D and 3D pictures: P is 0.3 ℓ long, well past the
 * bob, and the strongest tension of the swing (at its lowest point) at most 0.9 ℓ.
 */
export function arrowScales(q: PendulumInput): { kv: number; kf: number } {
  const P = q.m * q.g;
  const Tmax = P * (3 - 2 * Math.cos(q.theta0)) + q.m * q.L * q.omega0 * q.omega0;
  return {
    kv: vectorScale(Math.sqrt(4 * q.g * q.L), q.L, 0.35),
    kf: vectorScale(Math.max(3 * P, Tmax), q.L, 0.9),
  };
}

const body: BodyDef = {
  id: 'bob',
  label: L('Quả nặng', 'Bob'),
  position: (s, p) => bob(pendulumInput(p), s[PE.th] ?? 0),
  radius: (p) => 0.06 * pendulumInput(p).L,
  draggable: true,
  properties: (s, p) => {
    const q = pendulumInput(p);
    return [
      { label: L('Li độ góc', 'Angle'), symbol: '\\alpha', value: s[PE.th] ?? 0, unit: 'deg' },
      {
        label: L('Tốc độ góc', 'Angular velocity'),
        symbol: '\\omega',
        value: s[PE.om] ?? 0,
        unit: 'rad/s',
      },
      {
        label: L('Tốc độ dài', 'Speed'),
        symbol: 'v',
        value: Math.abs((s[PE.om] ?? 0) * q.L),
        unit: 'm/s',
      },
      { label: L('Lực căng dây', 'String tension'), symbol: 'T', value: s[PE.T] ?? 0, unit: 'N' },
      {
        label: L('Góc theo mô hình góc nhỏ', 'Small-angle model angle'),
        symbol: SYM.angleApprox,
        value: s[PE.thS] ?? 0,
        unit: 'deg',
      },
    ];
  },
};

function draw({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const q = pendulumInput(p);
  const th = state[PE.th] ?? 0;
  const thS = state[PE.thS] ?? 0;
  line(ctx, cam, -0.3 * q.L, 0, 0.3 * q.L, 0, c.ground, 3);
  line(ctx, cam, 0, 0, 0, -1.1 * q.L, c.faint, 1, [4, 5]);
  // Swing arc (turning points).
  const tm = maxAngle(q);
  if (tm !== null) {
    const arc = [];
    for (let i = 0; i <= 40; i++) arc.push(bob(q, -tm + (2 * tm * i) / 40));
    polyline(ctx, cam, arc, c.faint, 1, [2, 4]);
  }
  const r = 0.06 * q.L;
  if ((p.showSmall ?? 1) > 0.5) {
    const b2 = bob(q, thS);
    line(ctx, cam, 0, 0, b2.x, b2.y, c.faint, 1.2, [6, 4]);
    circle(ctx, cam, b2.x, b2.y, r, 'transparent', c.velocity, 5);
    // Said once, away from the bobs: the ring starts right under the real one.
    const vis = cam.visible();
    text(
      ctx,
      cam,
      vis.xMin,
      vis.yMax,
      opts.locale === 'vi'
        ? 'Vòng xanh dương: con lắc tính theo công thức góc nhỏ'
        : 'Blue ring: the pendulum of the small-angle formula',
      c.velocity,
      'left',
      { x: 60, y: 18 },
    );
  }
  if (goesSlack(q, state)) {
    const vis = cam.visible();
    text(
      ctx,
      cam,
      vis.xMin,
      vis.yMax,
      SLACK[opts.locale],
      c.warning,
      'left',
      // Under the status box at the top right.
      { x: 60, y: 60 },
    );
  }
  const b = bob(q, th);
  line(ctx, cam, 0, 0, b.x, b.y, c.text, 1.8);
  circle(ctx, cam, 0, 0, 0.015 * q.L, c.text, undefined, 3);
  circle(ctx, cam, b.x, b.y, r, opts.selected === 'bob' ? c.accent : c.body, c.text, 6);
  // α between the vertical and the string, its value on the side of the vertical without the bob.
  const alpha = wrapAngle(th);
  polyline(
    ctx,
    cam,
    Array.from({ length: 25 }, (_, i) => bob({ ...q, L: 0.2 * q.L }, (alpha * i) / 24)),
    c.muted,
    1.5,
  );
  const side = alpha < 0 ? 1 : -1;
  const value = `α = ${fmtQty(opts.locale, th, 'deg', 3)}`;
  // On a plate: the string of the small-angle pendulum swings through this place.
  const { sx, sy } = cam.toScreen(0, -0.2 * q.L);
  const px = parseFloat(fontPx(12));
  ctx.save();
  ctx.font = `${fontPx(12)} system-ui, "Segoe UI", sans-serif`;
  const width = ctx.measureText(value).width + 6;
  ctx.fillStyle = c.stage;
  ctx.fillRect(side > 0 ? sx + 7 : sx - 7 - width, sy + 7 - 1.4 * px, width, 1.4 * px);
  ctx.restore();
  text(ctx, cam, 0, -0.2 * q.L, value, c.muted, side > 0 ? 'left' : 'right', {
    x: 10 * side,
    y: 6,
  });
  if (opts.vectors) {
    const om = state[PE.om] ?? 0;
    const { kv, kf } = arrowScales(q);
    // Velocity is tangent: L ω (cos θ, sin θ).
    arrow(
      ctx,
      cam,
      b.x,
      b.y,
      q.L * om * Math.cos(th) * kv,
      q.L * om * Math.sin(th) * kv,
      c.velocity,
      'v',
    );
    arrow(ctx, cam, b.x, b.y, 0, -q.m * q.g * kf, c.force, plain(sym(opts.locale).weight));
    const T = state[PE.T] ?? 0;
    arrow(ctx, cam, b.x, b.y, -Math.sin(th) * T * kf, Math.cos(th) * T * kf, c.force, 'T');
  }
}

const graphs: GraphDef[] = [
  {
    id: 'angle',
    title: L('Li độ góc: phi tuyến và góc nhỏ', 'Angle: nonlinear vs small-angle'),
    yLabel: L('α (rad)', 'α (rad)'),
    series: [
      {
        id: 'th',
        label: L('α (chính xác)', 'α (exact model)'),
        value: (s) => s[PE.th] ?? 0,
        color: '--chart-2',
      },
      {
        id: 'thS',
        label: L('α (gần đúng góc nhỏ)', 'α (small-angle)'),
        value: (s) => s[PE.thS] ?? 0,
        color: '--chart-1',
      },
    ],
  },
  {
    id: 'omega',
    title: L('Tốc độ góc', 'Angular velocity'),
    yLabel: L('ω (rad/s)', 'ω (rad/s)'),
    series: [{ id: 'om', label: L('ω', 'ω'), value: (s) => s[PE.om] ?? 0 }],
  },
  {
    id: 'energy',
    title: L('Năng lượng', 'Energy'),
    yLabel: L('Năng lượng (J)', 'Energy (J)'),
    series: [
      {
        id: 'K',
        label: L('Động năng', 'Kinetic'),
        value: (s, p) => 0.5 * (p.m ?? 1) * ((p.L ?? 1) * (s[PE.om] ?? 0)) ** 2,
      },
      {
        id: 'U',
        label: L('Thế năng', 'Potential'),
        value: (s, p) => (p.m ?? 1) * (p.g ?? 9.81) * (p.L ?? 1) * (1 - Math.cos(s[PE.th] ?? 0)),
      },
      {
        id: 'E',
        label: L('Cơ năng', 'Total'),
        value: (s, p) =>
          0.5 * (p.m ?? 1) * ((p.L ?? 1) * (s[PE.om] ?? 0)) ** 2 +
          (p.m ?? 1) * (p.g ?? 9.81) * (p.L ?? 1) * (1 - Math.cos(s[PE.th] ?? 0)),
      },
    ],
  },
  {
    id: 'tension',
    title: L('Lực căng dây', 'String tension'),
    yLabel: L('T (N)', 'T (N)'),
    series: [{ id: 'T', label: L('T', 'T'), value: (s) => s[PE.T] ?? 0 }],
  },
  {
    id: 'phase',
    title: L('Không gian pha', 'Phase space'),
    yLabel: L('ω (rad/s)', 'ω (rad/s)'),
    x: {
      label: L('α (rad)', 'α (rad)'),
      value: (s) => wrapAngle(s[PE.th] ?? 0),
      period: 2 * Math.PI,
    },
    series: [{ id: 'om', label: L('ω', 'ω'), value: (s) => s[PE.om] ?? 0 }],
    guides: (p) =>
      ([1, -1] as const).map((sign) => ({
        label: L('Đường phân cách (E = 2mgL)', 'Separatrix (E = 2mgL)'),
        points: separatrix(pendulumInput(p), sign),
      })),
  },
];

/** An angle wrapped into (−π, π]: a pendulum that goes over the top comes back on the left. */
export function wrapAngle(a: number): number {
  const w = a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
  return w === -Math.PI ? Math.PI : w;
}

/**
 * The separatrix: the motion with exactly E = 2mgL (just enough to reach the top),
 * ω = ±2·√(g/L)·cos(α/2). Inside it the pendulum swings, outside it goes round.
 */
export function separatrix(q: PendulumInput, sign: 1 | -1, steps = 120): [number, number][] {
  const w0 = Math.sqrt(q.g / q.L);
  return Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const a = -Math.PI + (2 * Math.PI * i) / steps;
    return [a, sign * 2 * w0 * Math.cos(a / 2)];
  });
}

/** Period measured by high-accuracy integration: twice the time between zero crossings. */
export function numericPeriodPendulum(q: PendulumInput): number | null {
  if (q.c !== 0 || maxAngle(q) === null) return null;
  const T0 = pendulumPeriodSmallAngle(q.L, q.g);
  const r = dopri5(
    (_t, y, d) => {
      d[0] = y[1] ?? 0;
      d[1] = -(q.g / q.L) * Math.sin(y[0] ?? 0);
    },
    [q.theta0, q.omega0],
    0,
    6 * T0,
    { rtol: 1e-12, atol: 1e-14, events: [{ id: 'zero', g: (_t, y) => y[0] ?? 0 }] },
  );
  const [a, b] = r.events;
  return a && b ? 2 * (b.t - a.t) : null;
}

function solve(p: Params, locale: Locale): Solution {
  const q = pendulumInput(p);
  const n = (v: number) => texNum(locale, v);
  const Q = (v: number, u: string) => texQty(locale, v, u);
  const S = sym(locale);
  const T0 = pendulumPeriodSmallAngle(q.L, q.g);
  const tm = maxAngle(q);
  const damped = q.c > 0;
  const steps: SolutionStep[] = [
    {
      text: damped
        ? L(
            'Chu kì theo gần đúng góc nhỏ (sin α ≈ α), nếu không có lực cản:',
            'Small-angle period (sin α ≈ α), if there were no damping:',
          )
        : L('Chu kì theo gần đúng góc nhỏ (sin α ≈ α):', 'Small-angle period (sin α ≈ α):'),
      tex: `T_0 = 2\\pi\\sqrt{\\frac{l}{g}} = 2\\pi\\sqrt{\\frac{${n(q.L)}}{${n(q.g)}}} = ${Q(T0, 's')}`,
    },
  ];
  const answers: Answer[] = [
    {
      id: 'period_small',
      label: damped
        ? L('Chu kì góc nhỏ khi không có lực cản T₀', 'Small-angle period without damping T₀')
        : L('Chu kì gần đúng góc nhỏ T₀', 'Small-angle period T₀'),
      value: T0,
      unit: 's',
    },
  ];
  if (damped) {
    // Amplitude, exact period, v_max and T_max all come from a conserved energy.
    const notes = [
      L(
        'Có lực cản: biên độ giảm dần nên không có một biên độ, chu kì hay tốc độ cực đại cố định; hãy đọc trên đồ thị.',
        'With damping the amplitude keeps shrinking, so there is no fixed amplitude, period or maximum speed; read them on the graphs.',
      ),
    ];
    if (q.c >= 2 * Math.sqrt(q.g / q.L)) {
      notes.push(
        L(
          'Lực cản lớn, c ≥ 2√(g/l): ở góc nhỏ, con lắc trở về vị trí cân bằng mà không dao động.',
          'Strong damping, c ≥ 2√(g/l): at small angles the pendulum returns to equilibrium without oscillating.',
        ),
      );
    }
    return { answers, steps, notes };
  }
  if (tm === null) {
    steps.push({
      text: L(
        'Vận tốc ban đầu đủ lớn để con lắc quay tròn qua điểm cao nhất: không có dao động.',
        'The initial speed is large enough to loop over the top: no oscillation.',
      ),
    });
    return { answers, steps };
  }
  const T = pendulumPeriodExact(q.L, q.g, tm);
  const chk = numericPeriodPendulum(q);
  steps.push({
    text: L('Biên độ góc (từ bảo toàn cơ năng):', 'Angular amplitude (from energy conservation):'),
    tex: `\\cos\\alpha_0 = \\cos${S.angle0} - \\frac{l\\,${S.omega0}^2}{2g} \\Rightarrow \\alpha_0 = ${Q(tm, 'deg')}`,
  });
  steps.push({
    text: L(
      'Chu kì chính xác (phi tuyến) qua tích phân elliptic loại 1:',
      'Exact (nonlinear) period via the complete elliptic integral:',
    ),
    tex: `T = 4\\sqrt{\\frac{l}{g}}\\,K\\!\\left(\\sin\\frac{\\alpha_0}{2}\\right) = ${Q(T, 's')}\\quad \\left(\\frac{T}{T_0} - 1 = ${n((T / T0 - 1) * 100)}\\,\\%\\right)`,
  });
  const vmax = Math.sqrt(2 * q.g * q.L * (1 - Math.cos(tm)));
  steps.push({
    text: L(
      'Tốc độ cực đại (tại vị trí thấp nhất) và lực căng dây cực đại:',
      'Maximum speed (at the bottom) and maximum tension:',
    ),
    tex: `v_{max} = \\sqrt{2gl(1-\\cos\\alpha_0)} = ${Q(vmax, 'm/s')},\\quad T_{max} = mg(3 - 2\\cos\\alpha_0) = ${Q(q.m * q.g * (3 - 2 * Math.cos(tm)), 'N')}`,
  });
  const notes: LocalizedText[] = [];
  // An amplitude of 10° comes back from the acos a rounding error above it.
  if (tm > (10 * Math.PI) / 180 + 1e-9) {
    notes.push(
      L(
        `Biên độ ${fmtQty('vi', tm, 'deg', 3)} lớn hơn 10°: công thức góc nhỏ sai lệch ${((T / T0 - 1) * 100).toFixed(2).replace('.', ',')} % — xem hai con lắc lệch pha dần trên khung mô phỏng.`,
        `Amplitude ${fmtQty('en', tm, 'deg', 3)} exceeds 10°: the small-angle formula is off by ${((T / T0 - 1) * 100).toFixed(2)} % — watch the two pendulums drift apart.`,
      ),
    );
  }
  answers.push(
    { id: 'amplitude', label: L('Biên độ góc', 'Angular amplitude'), value: tm, unit: 'deg' },
    {
      id: 'period',
      label: L('Chu kì chính xác T', 'Exact period T'),
      value: T,
      unit: 's',
      ...(chk ? { check: chk } : {}),
    },
    { id: 'v_max', label: L('Tốc độ cực đại', 'Maximum speed'), value: vmax, unit: 'm/s' },
    {
      id: 'tension_max',
      label: L('Lực căng cực đại', 'Maximum tension'),
      value: q.m * q.g * (3 - 2 * Math.cos(tm)),
      unit: 'N',
    },
  );
  return { answers, steps, notes };
}

function card(p: Params): ScienceCardData {
  const q = pendulumInput(p);
  const damped = q.c > 0;
  return {
    title: L('Con lắc đơn', 'Simple pendulum'),
    model: L(
      'Chất điểm treo vào dây nhẹ, không dãn, điểm treo cố định; dao động trong mặt phẳng thẳng đứng. Giải phương trình phi tuyến đầy đủ, hiển thị song song mô hình góc nhỏ.',
      'Point mass on a light inextensible string from a fixed pivot, planar motion. The full nonlinear equation is solved, with the small-angle model shown alongside.',
    ),
    equations: [
      {
        tex:
          '\\ddot{\\alpha} = -\\frac{g}{l}\\sin\\alpha' + (damped ? ' - c\\,\\dot{\\alpha}' : ''),
        label: L('Phi tuyến (chính xác)', 'Nonlinear (exact model)'),
      },
      {
        tex: `\\ddot{\\alpha} \\approx -\\frac{g}{l}\\alpha${damped ? ' - c\\,\\dot{\\alpha}' : ',\\quad T_0 = 2\\pi\\sqrt{l/g}'}`,
        label: L('Gần đúng góc nhỏ', 'Small-angle approximation'),
      },
      ...(damped
        ? [
            {
              tex: 'T_0 = 2\\pi\\sqrt{l/g}',
              label: L('Chu kì góc nhỏ khi không có lực cản', 'Small-angle period without damping'),
            },
          ]
        : []),
      ...(damped || maxAngle(q) === null
        ? []
        : [{ tex: 'T = 4\\sqrt{l/g}\\,K(\\sin(\\alpha_0/2))' }]),
    ],
    assumptions: [
      L(
        'Dây luôn căng (T > 0), khối lượng dây không đáng kể.',
        'The string stays taut (T > 0) and is massless.',
      ),
      damped
        ? L(
            'Lực cản tỉ lệ tốc độ góc (mô hình giản lược).',
            'Damping proportional to angular velocity (simplified model).',
          )
        : L(
            'Bỏ qua lực cản không khí và ma sát ở điểm treo.',
            'Air resistance and pivot friction neglected.',
          ),
    ],
    validity: L(
      'Công thức góc nhỏ chỉ đúng khi α₀ ≲ 10° (sai số < 0,2 %). Mô hình phi tuyến đúng với mọi biên độ khi dây còn căng.',
      'The small-angle formula holds only for α₀ ≲ 10° (error < 0.2 %). The nonlinear model holds at any amplitude while the string is taut.',
    ),
    confidence: damped ? 'approx' : 'exact',
    confidenceNote: damped
      ? L(
          'Có lực cản: không có nghiệm giải tích đóng; kết quả là tích phân số RK4 bước rất nhỏ.',
          'With damping there is no closed form; results are fine-step RK4 integration.',
        )
      : numericPeriodPendulum(q) === null
        ? L(
            'Con lắc không dao động qua lại (quay tròn hoặc đứng yên) nên không có chu kì để đối chiếu; góc và tốc độ là tích phân số RK4 bước rất nhỏ, cơ năng được theo dõi liên tục.',
            'The pendulum does not swing to and fro (it loops or hangs still), so there is no period to compare; the angle and speed are fine-step RK4 integration with the energy monitored throughout.',
          )
        : L(
            'Chu kì đo từ mô phỏng khớp công thức tích phân elliptic (kiểm chứng Dormand–Prince, sai lệch < 10⁻⁹).',
            'The simulated period matches the elliptic-integral formula (Dormand–Prince check, deviation < 10⁻⁹).',
          ),
    ...(damped ? { estimatedError: 1e-9 } : {}),
    method: L(
      'RK4 với 8 bước con mỗi Δt = 1/240 s (h ≈ 0,52 ms); mô hình góc nhỏ dùng nghiệm chính xác.',
      'RK4 with 8 substeps per Δt = 1/240 s (h ≈ 0.52 ms); the small-angle model uses its exact solution.',
    ),
    userIntervened: false,
    sources: [...VL11_OSCILLATION.map(sgkVl11), SRC.landau, SRC.halliday, SRC.hairer],
  };
}

export const simplePendulum: PhysicsScene = {
  view3d: lazy(() => import('./Pendulum3DView')),
  id: 'simplePendulum',
  required: ['L', 'theta0'],
  engineId: 'phys.pendulum',
  endless: true,
  title: L('Con lắc đơn', 'Simple pendulum'),
  usesGravity: true,
  params: [
    {
      key: 'L',
      label: L('Chiều dài dây', 'String length'),
      symbol: 'l',
      kind: 'number',
      dim: DIM.length,
      unit: 'm',
      min: 0.1,
      max: 10,
      step: 0.01,
    },
    {
      key: 'theta0',
      label: L('Li độ góc ban đầu', 'Initial angle'),
      symbol: SYM.angle0,
      kind: 'number',
      unit: 'deg',
      min: -179,
      max: 179,
      step: 1,
    },
    {
      key: 'omega0',
      label: L('Tốc độ góc ban đầu', 'Initial angular velocity'),
      symbol: SYM.omega0,
      kind: 'number',
      dim: DIM.frequency,
      unit: 'rad/s',
      min: -10,
      max: 10,
      step: 0.01,
    },
    massParam('m', 10),
    {
      key: 'c',
      label: L('Hệ số cản (theo góc)', 'Angular damping'),
      symbol: 'c',
      kind: 'number',
      dim: DIM.frequency,
      unit: '1/s',
      min: 0,
      max: 2,
      step: 0.01,
    },
    {
      key: 'showSmall',
      label: L('Hiện con lắc theo gần đúng góc nhỏ', 'Show small-angle pendulum'),
      symbol: '',
      kind: 'toggle',
    },
    gravityParam,
  ],
  // 60° amplitude: the small-angle formula is ~7 % off, clearly visible.
  defaults: { L: 1, theta0: Math.PI / 3, omega0: 0, m: 0.5, c: 0, showSmall: 1, g: 9.81 },
  validate,
  scienceCard: card,
  solve,
  graphs,
  bodies: [body],
  view,
  draw,
  trail: (s, p) => [bob(pendulumInput(p), s[PE.th] ?? 0)],
};
