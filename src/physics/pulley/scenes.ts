import { formatNumber } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';
import type { LocalizedText } from '@/core/data/dataset';
import { dopri5 } from '@/core/ode/dopri5';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { accel1D } from '../common/coulomb1d';
import { L, gravityParam, pairFriction, signErrors, slantErrors } from '../common/scene-helpers';
import { SRC, sgk10 } from '../common/sources';
import { SYM, both, plain, sym } from '../common/symbols';
import { texNum, texQty } from '../common/tex';
import { arrow, block, circle, ground, line, polygon, text, vectorScale } from '../render/draw';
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
import { PU, pulleyInput, reduce, tension, type PulleyInput } from './engine';

const B = 0.3; // block size (m)
const R = 0.15; // pulley radius (m): half a block, so the string runs along the surface under m₁
const R_ATWOOD = 0.22; // wider than a block, so the two hanging blocks pass each other
const BRACKET = 0.2; // from the edge of the table or slope to the axle of the pulley (m)
const ARROW = 0.9; // arrow of the heavier block's weight (m): T and the lighter one's leave their block too
const NAME = 0.3; // room for the name of T past its tip (m)

/** Metres per newton: one scale for all the arrows. */
const arrowScale = (q: PulleyInput) => vectorScale(Math.max(q.m1, q.m2) * q.g, ARROW, 1);

/** World geometry of the configuration for a given displacement s. */
export function geometry(q: PulleyInput, s: number) {
  const y0 = q.travel + B / 2;
  if (q.config === 0) {
    // The rising block climbs by `travel` and stops below the pulley, with room for T on its string.
    const top = Math.max(q.travel + 1.6, 2 * q.travel + B / 2 + ARROW);
    return {
      pulley: { x: 0, y: top, r: R_ATWOOD },
      m1: { x: -R_ATWOOD, y: y0 + s, angle: 0 },
      m2: { x: R_ATWOOD, y: y0 - s, angle: 0 },
      top,
    };
  }
  const angle = q.config === 2 ? q.theta : 0;
  const [c, sn] = [Math.cos(angle), Math.sin(angle)];
  // Where m₁ is the heavier side it slides down by `travel` and m₂ climbs: a taller slope for both.
  const slides = q.m1 * sn > q.m2;
  // Both arrows of T end on their piece of string, with their names, before the pulley.
  const pull = tension(q, accel1D(reduce(q), 0).a) * arrowScale(q) + NAME + R;
  const top = Math.max(
    q.travel + (slides ? q.travel + 0.65 : 0.8),
    y0 + (slides ? q.travel : 0) + pull - BRACKET * sn,
  );
  // Distance of m₁ from the upper edge, along the surface it rests on.
  const d = q.travel + Math.max(q.config === 1 ? 0.6 : 0.5, pull - BRACKET) - s;
  const pulley = { x: BRACKET * c, y: top + BRACKET * sn, r: R };
  return {
    pulley,
    m1: { x: -c * d - sn * (B / 2), y: top - sn * d + c * (B / 2), angle },
    m2: { x: pulley.x + R, y: y0 - s, angle: 0 },
    top,
  };
}

/** The string's tension, NaN while it is held or between such a sample and the next one. */
const tensionOf = (s: Float64Array): number =>
  (s[PU.T_defined] ?? 1) >= 1 ? (s[PU.T] ?? 0) : Number.NaN;

function view(p: Params): WorldBounds {
  const q = pulleyInput(p);
  const g0 = geometry(q, 0);
  const left =
    q.config === 0
      ? -1.2
      : q.config === 1
        ? g0.m1.x - q.travel - 0.6
        : -(g0.top / Math.max(Math.tan(q.theta), 0.2)) - 0.3;
  // Up to the tip of N above m₁ at the upper end, down to the name of the weight of the block that
  // reaches the floor.
  const low = q.config === 1 ? q.m2 / Math.max(q.m1, q.m2) : 1;
  const { m1, pulley: wheel } = geometry(q, q.travel);
  const tipN = m1.y + reduce(q).N * arrowScale(q) * Math.cos(m1.angle);
  return {
    xMin: left,
    xMax: 1.4,
    yMin: Math.min(-0.3, B / 2 - ARROW * low - 0.3),
    yMax: q.config === 0 ? g0.top + 0.4 : Math.max(tipN, wheel.y + R),
  };
}

const props = (which: 1 | 2) => (s: Float64Array) => [
  {
    label: L('Độ dời của m₂ (xuống)', 'Displacement of m₂ (down)'),
    symbol: 's',
    value: s[PU.s] ?? 0,
    unit: 'm',
  },
  {
    label: L('Vận tốc', 'Velocity'),
    symbol: 'v',
    value: (which === 2 ? 1 : 1) * (s[PU.v] ?? 0),
    unit: 'm/s',
  },
  { label: L('Gia tốc', 'Acceleration'), symbol: 'a', value: s[PU.a] ?? 0, unit: 'm/s^2' },
  {
    label: L('Lực căng dây', 'String tension'),
    symbol: 'T',
    value: tensionOf(s),
    unit: 'N',
  },
];

const bodies: BodyDef[] = [
  {
    id: 'm1',
    label: L('Vật m₁', 'Block m₁'),
    position: (s, p) => geometry(pulleyInput(p), s[PU.s] ?? 0).m1,
    radius: () => B / 2,
    draggable: true,
    properties: props(1),
  },
  {
    id: 'm2',
    label: L('Vật m₂', 'Block m₂'),
    position: (s, p) => geometry(pulleyInput(p), s[PU.s] ?? 0).m2,
    radius: () => B / 2,
    draggable: true,
    properties: props(2),
  },
];

function draw({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const S = sym(opts.locale);
  const q = pulleyInput(p);
  const s = state[PU.s] ?? 0;
  const g = geometry(q, s);
  ground(ctx, cam, 0, c);
  if (q.config === 1) {
    // From where m₁ starts: the table stands still while the block slides.
    const left = geometry(q, 0).m1.x - q.travel - 1;
    polygon(
      ctx,
      cam,
      [
        { x: left, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: g.top },
        { x: left, y: g.top },
      ],
      c.panel,
      c.ground,
    );
  } else if (q.config === 2) {
    const base = g.top / Math.max(Math.tan(q.theta), 1e-6);
    polygon(
      ctx,
      cam,
      [
        { x: -base, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: g.top },
      ],
      c.panel,
      c.ground,
    );
  } else {
    const beam = g.top + g.pulley.r + 0.05;
    line(ctx, cam, -0.6, beam, 0.6, beam, c.ground, 3);
    line(ctx, cam, 0, g.top, 0, beam, c.ground, 2);
  }
  // Pulley and string; its bracket goes from the edge of the table or slope to its axle.
  const { r } = g.pulley;
  circle(ctx, cam, g.pulley.x, g.pulley.y, r, c.panel, c.text, 4);
  if (q.config !== 0) line(ctx, cam, 0, g.top, g.pulley.x, g.pulley.y, c.text, 4);
  circle(ctx, cam, g.pulley.x, g.pulley.y, 0.02, c.text, undefined, 2);
  const rope = c.text;
  if (q.config === 0) {
    line(ctx, cam, -r, g.pulley.y, g.m1.x, g.m1.y + B / 2, rope, 1.5);
    line(ctx, cam, r, g.pulley.y, g.m2.x, g.m2.y + B / 2, rope, 1.5);
  } else {
    const ct = Math.cos(g.m1.angle);
    const st = Math.sin(g.m1.angle);
    line(
      ctx,
      cam,
      g.m1.x + ct * (B / 2),
      g.m1.y + st * (B / 2),
      g.pulley.x - st * r,
      g.pulley.y + ct * r,
      rope,
      1.5,
    );
    line(ctx, cam, g.pulley.x + r, g.pulley.y, g.m2.x, g.m2.y + B / 2, rope, 1.5);
  }
  block(
    ctx,
    cam,
    g.m1.x,
    g.m1.y,
    B,
    B,
    g.m1.angle,
    opts.selected === 'm1' ? c.accent : c.body,
    c.text,
    'm₁',
  );
  block(
    ctx,
    cam,
    g.m2.x,
    g.m2.y,
    B,
    B,
    0,
    opts.selected === 'm2' ? c.accent : c.bodyAlt,
    c.text,
    'm₂',
  );
  if (opts.vectors) {
    // Unknown: no arrow.
    const T = tensionOf(state) || 0;
    const k = arrowScale(q);
    arrow(
      ctx,
      cam,
      g.m2.x,
      g.m2.y,
      0,
      -q.m2 * q.g * k,
      c.force,
      opts.locale === 'vi' ? 'P₂' : 'F_g2',
    );
    // From the middle of the block like its weight: how far each comes out of it can be compared.
    arrow(ctx, cam, g.m2.x, g.m2.y, 0, T * k, c.force, 'T');
    arrow(
      ctx,
      cam,
      g.m1.x,
      g.m1.y,
      0,
      -q.m1 * q.g * k,
      c.force,
      opts.locale === 'vi' ? 'P₁' : 'F_g1',
    );
    if (q.config === 0) arrow(ctx, cam, g.m1.x, g.m1.y, 0, T * k, c.force, 'T');
    else {
      const ct = Math.cos(g.m1.angle);
      const st = Math.sin(g.m1.angle);
      const N = reduce(q).N * k;
      arrow(ctx, cam, g.m1.x, g.m1.y, -st * N, ct * N, c.force, 'N');
      arrow(ctx, cam, g.m1.x, g.m1.y, ct * T * k, st * T * k, c.force, 'T');
      const fr = state[PU.friction] ?? 0;
      // From the edge of the block it points away from, close to the surface it rubs on.
      const [along, up] = [(Math.sign(fr) * B) / 2, -0.35 * B];
      if (Math.abs(fr) > 1e-9)
        arrow(
          ctx,
          cam,
          g.m1.x + along * ct - up * st,
          g.m1.y + along * st + up * ct,
          ct * fr * k,
          st * fr * k,
          c.acceleration,
          plain(S.friction),
        );
    }
    if ((state[PU.ended] ?? 0) > 0.5) {
      const vis = cam.visible();
      const note =
        opts.locale === 'vi'
          ? 'Ngay trước khi chạm: các lực vẫn là của lúc hệ đang chuyển động'
          : 'Just before the impact: the forces are still those of the motion';
      text(ctx, cam, vis.xMin, vis.yMax, note, c.muted, 'left', { x: 60, y: 20 });
    }
  }
}

const graphs: GraphDef[] = [
  {
    id: 'position',
    title: L('Độ dời của m₂', 'Displacement of m₂'),
    yLabel: L('s (m)', 's (m)'),
    series: [{ id: 's', label: L('s', 's'), value: (s) => s[PU.s] ?? 0 }],
  },
  {
    id: 'velocity',
    title: L('Vận tốc theo thời gian', 'Velocity vs time'),
    yLabel: L('v (m/s)', 'v (m/s)'),
    series: [{ id: 'v', label: L('v', 'v'), value: (s) => s[PU.v] ?? 0 }],
  },
  {
    id: 'tension',
    title: L('Lực căng dây và ma sát', 'Tension and friction'),
    yLabel: L('Lực (N)', 'Force (N)'),
    series: [
      {
        id: 'T',
        label: L('T', 'T'),
        color: '--chart-3',
        value: tensionOf,
      },
      {
        id: 'Fms',
        label: L('F_ms', 'f'),
        color: '--chart-4',
        value: (s) => s[PU.friction] ?? 0,
      },
    ],
  },
];

/** Dormand–Prince check of the time for m2 to travel the full distance from rest. */
export function numericTravel(q: PulleyInput): { t: number; v: number } | null {
  const r0 = accel1D(reduce(q), 0);
  if (r0.regime === 'static' || r0.a === 0) return null;
  const target = r0.a > 0 ? q.travel : -q.travel;
  const res = dopri5(
    (_t, y, d) => {
      d[0] = y[1] ?? 0;
      d[1] = r0.a;
    },
    [0, 0],
    0,
    1e3,
    {
      rtol: 1e-12,
      atol: 1e-13,
      events: [{ id: 'end', g: (_t, y) => (y[0] ?? 0) - target, terminal: true }],
    },
  );
  return { t: res.t, v: res.y[1] ?? 0 };
}

function solve(p: Params, locale: Locale): Solution {
  const q = pulleyInput(p);
  const n = (v: number) => texNum(locale, v);
  const Q = (v: number, u: string) => texQty(locale, v, u);
  const S = sym(locale);
  const red = reduce(q);
  const r0 = accel1D(red, 0);
  const steps: SolutionStep[] = [
    {
      text: L(
        'Dây nhẹ, không dãn; ròng rọc nhẹ, không ma sát ⇒ hai vật có cùng độ lớn gia tốc, lực căng như nhau dọc dây. Chọn chiều dương là chiều m₂ đi xuống.',
        'Light inextensible string, ideal pulley ⇒ both blocks share |a| and the tension is uniform. Positive direction: m₂ moving down.',
      ),
    },
  ];
  if (q.config === 0) {
    steps.push({
      text: L(
        'Định luật II Newton cho m₂ và m₁ rồi cộng vế:',
        "Newton's 2nd law for m₂ and m₁, then add:",
      ),
      tex: `m_2 g - T = m_2 a,\\quad T - m_1 g = m_1 a \\;\\Rightarrow\\; a = \\frac{(m_2 - m_1)g}{m_1 + m_2} = \\frac{(${n(q.m2)} - ${n(q.m1)})\\cdot ${n(q.g)}}{${n(q.m1 + q.m2)}} = ${Q(r0.a, 'm/s^2')}`,
    });
    if (r0.a === 0) {
      // Equal masses: balanced. Starting from rest the system never moves, so there is
      // no travel time or final speed (t = √(2d/|a|) would be infinite).
      const T0 = tension(q, 0);
      steps.push({
        text: L(
          'Hai vật có khối lượng bằng nhau nên hệ cân bằng: hợp lực bằng 0, hệ đứng yên (thả từ trạng thái nghỉ thì không dịch chuyển).',
          'Equal masses balance: the net force is zero, so released from rest the system stays where it is.',
        ),
        tex: `a = 0,\\qquad T = m_2 g = ${n(q.m2)}\\cdot ${n(q.g)} = ${Q(T0, 'N')}`,
      });
      return {
        answers: [
          {
            id: 'acceleration',
            label: L('Gia tốc của hệ', 'Acceleration of the system'),
            value: 0,
            unit: 'm/s^2',
          },
          { id: 'tension', label: L('Lực căng dây', 'String tension'), value: T0, unit: 'N' },
        ],
        steps,
      };
    }
  } else {
    steps.push({
      text: L(
        'Phản lực tác dụng lên m₁ và lực kéo hệ (chưa kể ma sát):',
        'Normal force on m₁ and net driving force (without friction):',
      ),
      tex:
        q.config === 1
          ? `N = m_1 g = ${Q(red.N, 'N')},\\qquad ${S.drive} = m_2 g = ${Q(red.D, 'N')}`
          : `N = m_1 g\\cos\\theta = ${Q(red.N, 'N')},\\qquad ${S.drive} = m_2 g - m_1 g\\sin\\theta = ${Q(red.D, 'N')}`,
    });
    if (r0.regime === 'static') {
      steps.push({
        text: L(
          'Lực kéo không thắng được ma sát nghỉ cực đại: hệ đứng yên.',
          'The driving force does not overcome maximum static friction: the system stays at rest.',
        ),
        tex: `|${n(red.D)}| \\le ${S.muStatic} N = ${Q(red.Fs, 'N')}`,
      });
      return {
        answers: [
          { id: 'acceleration', label: L('Gia tốc', 'Acceleration'), value: 0, unit: 'm/s^2' },
          { id: 'tension', label: L('Lực căng dây', 'Tension'), value: tension(q, 0), unit: 'N' },
          {
            id: 'friction',
            label: L('Lực ma sát nghỉ', 'Static friction'),
            value: Math.abs(r0.friction),
            unit: 'N',
          },
        ],
        steps,
      };
    }
    steps.push({
      text: L(
        'Định luật II Newton cho cả hệ (ma sát trượt ngược chiều chuyển động):',
        "Newton's 2nd law for the whole system (kinetic friction opposes motion):",
      ),
      tex: `a = \\frac{${S.drive} ${r0.a > 0 ? '-' : '+'} ${S.muKinetic} N}{m_1 + m_2} = \\frac{${n(red.D)} ${r0.a > 0 ? '-' : '+'} ${n(red.Fk)}}{${n(red.M)}} = ${Q(r0.a, 'm/s^2')}`,
    });
  }
  const T = tension(q, r0.a);
  steps.push({
    text: L('Lực căng dây (từ phương trình của m₂):', 'String tension (from m₂’s equation):'),
    tex: `T = m_2 (g - a) = ${n(q.m2)}\\cdot(${n(q.g)} - (${n(r0.a)})) = ${Q(T, 'N')}`,
  });
  const tt = Math.sqrt((2 * q.travel) / Math.abs(r0.a));
  const vv = Math.abs(r0.a) * tt;
  const chk = numericTravel(q);
  steps.push({
    text: L(
      `Thời gian để m₂ dịch chuyển ${formatNumber(locale, q.travel)} m từ trạng thái nghỉ và vận tốc khi đó:`,
      `Time for m₂ to move ${q.travel} m from rest and the speed then:`,
    ),
    tex: `t = \\sqrt{\\frac{2d}{|a|}} = ${Q(tt, 's')},\\qquad v = |a|\\,t = ${Q(vv, 'm/s')}`,
  });
  const answers: Answer[] = [
    {
      id: 'acceleration',
      label: L('Gia tốc của hệ', 'Acceleration of the system'),
      value: r0.a,
      unit: 'm/s^2',
    },
    { id: 'tension', label: L('Lực căng dây', 'String tension'), value: T, unit: 'N' },
  ];
  if (q.config !== 0) {
    answers.push({
      id: 'friction',
      label: L('Lực ma sát trượt', 'Kinetic friction'),
      value: red.Fk,
      unit: 'N',
    });
  }
  answers.push(
    {
      id: 'travel_time',
      label: L('Thời gian dịch chuyển', 'Travel time'),
      value: tt,
      unit: 's',
      ...(chk ? { check: chk.t } : {}),
    },
    {
      id: 'travel_speed',
      label: L('Tốc độ cuối', 'Final speed'),
      value: vv,
      unit: 'm/s',
      ...(chk ? { check: Math.abs(chk.v) } : {}),
    },
  );
  return { answers, steps };
}

function card(): ScienceCardData {
  return {
    title: L('Ròng rọc – dây nối', 'Pulleys and strings'),
    model: L(
      'Hai vật nối bằng dây nhẹ, không dãn qua ròng rọc cố định nhẹ, không ma sát; ma sát Coulomb trên m₁.',
      'Two blocks joined by a light inextensible string over an ideal fixed pulley; Coulomb friction on m₁.',
    ),
    equations: [
      { tex: both((s) => `(m_1 + m_2)\\,a = ${s.drive} - ${s.friction}`) },
      { tex: 'T = m_2 (g - a)' },
    ],
    assumptions: [
      L(
        'Khối lượng dây và ròng rọc không đáng kể; dây luôn căng.',
        'String and pulley are massless; the string stays taut.',
      ),
      L('Bỏ qua lực cản không khí.', 'Air resistance neglected.'),
    ],
    validity: L(
      'Khi dây còn căng (T > 0) và các vật chưa chạm sàn/ròng rọc.',
      'While the string is taut (T > 0) and nothing has hit the floor/pulley.',
    ),
    confidence: 'exact',
    confidenceNote: L(
      'Gia tốc không đổi từng đoạn; khi hệ chuyển động, thời gian dịch chuyển được kiểm chứng bằng Dormand–Prince.',
      'Piecewise-constant acceleration; when the blocks move, the travel time is cross-checked with Dormand–Prince.',
    ),
    method: L(
      'Cập nhật chính xác từng đoạn, Δt = 1/240 s.',
      'Exact piecewise update, Δt = 1/240 s.',
    ),
    userIntervened: false,
    sources: [sgk10(15), sgk10(17), sgk10(18), SRC.halliday],
  };
}

const mass = (key: 'm1' | 'm2', sym: string): ParamDef => ({
  key,
  label:
    key === 'm1'
      ? L('Khối lượng vật 1', 'Mass of block 1')
      : L('Khối lượng vật 2', 'Mass of block 2'),
  symbol: sym,
  kind: 'number',
  dim: DIM.mass,
  unit: 'kg',
  min: 0.05,
  max: 20,
  step: 0.05,
});

const notAtwood = (p: Params) => Math.round(p.config ?? 0) !== 0;

function validate(p: Params): LocalizedText[] {
  const wrong = signErrors(pulley.params, p, ['m1', 'm2', 'travel'], ['muS', 'muK', 'g']);
  if (wrong.length > 0) return wrong;
  const q = pulleyInput(p);
  const errs = q.config === 2 ? slantErrors(pulley.params, p, 'theta') : [];
  // The Atwood machine has no friction and hides both coefficients.
  if (q.config !== 0 && q.muK > q.muS + 1e-12)
    errs.push(
      L(
        'Hệ số ma sát trượt phải ≤ hệ số ma sát nghỉ.',
        'Kinetic friction must not exceed static friction.',
      ),
    );
  return errs;
}

export const pulley: PhysicsScene = {
  id: 'pulley',
  // Over in about a second: too quick to follow at its real speed.
  suggestedSpeed: () => 0.25,
  required: ['m1', 'm2'],
  engineId: 'phys.pulley',
  title: L('Ròng rọc – dây nối', 'Pulleys and strings'),
  usesGravity: true,
  params: [
    {
      key: 'config',
      label: L('Cách bố trí', 'Arrangement'),
      symbol: '',
      kind: 'choice',
      choices: [
        { value: 0, label: L('Máy Atwood', 'Atwood machine') },
        { value: 1, label: L('m₁ trên bàn', 'm₁ on a table') },
        { value: 2, label: L('m₁ trên dốc', 'm₁ on an incline') },
      ],
    },
    mass('m1', 'm_1'),
    mass('m2', 'm_2'),
    {
      key: 'theta',
      label: L('Góc nghiêng', 'Incline angle'),
      symbol: '\\theta',
      kind: 'number',
      unit: 'deg',
      min: 5,
      max: 75,
      step: 1,
      when: (p) => Math.round(p.config ?? 0) === 2,
    },
    {
      key: 'muS',
      label: L('Hệ số ma sát nghỉ', 'Static friction coefficient'),
      symbol: SYM.muStatic,
      kind: 'number',
      min: 0,
      max: 1.5,
      step: 0.01,
      when: notAtwood,
    },
    {
      key: 'muK',
      label: L('Hệ số ma sát trượt', 'Kinetic friction coefficient'),
      symbol: SYM.muKinetic,
      kind: 'number',
      min: 0,
      max: 1.5,
      step: 0.01,
      when: notAtwood,
    },
    {
      key: 'travel',
      label: L('Quãng đường dịch chuyển tối đa', 'Maximum travel'),
      symbol: 'd',
      kind: 'number',
      dim: DIM.length,
      unit: 'm',
      min: 0.2,
      max: 3,
      step: 0.1,
    },
    gravityParam,
  ],
  defaults: {
    config: 1,
    m1: 2,
    m2: 1,
    theta: Math.PI / 6,
    muS: 0.25,
    muK: 0.2,
    travel: 1.2,
    g: 9.81,
  },
  validate,
  // On the slope 2 kg and 1 kg would balance exactly at 30°: the lesson would open on a still picture.
  autoDefaults: (p, src) => ({
    ...pairFriction(p, src),
    ...(src.m2 === 'default' ? { m2: p.config === 2 ? 2 : 1 } : {}),
  }),
  scienceCard: card,
  solve,
  graphs,
  bodies,
  view,
  draw,
};
