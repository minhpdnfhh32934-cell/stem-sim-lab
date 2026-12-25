import type { Locale } from '@/app/i18n/types';
import type { LocalizedText } from '@/core/data/dataset';
import { dopri5 } from '@/core/ode/dopri5';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { L } from '../common/scene-helpers';
import { SRC, sgk10 } from '../common/sources';
import { numericStop as slideStop } from '../common/stop';
import { SYM, both, plain, sym } from '../common/symbols';
import { fmtQty, texNum, texQty } from '../common/tex';
import { arrow, block, circle, ground, spring, text, vectorScale } from '../render/draw';
import type {
  Answer,
  BodyDef,
  DrawContext,
  GraphDef,
  ParamDef,
  Params,
  PhysicsScene,
  Solution,
  WorldBounds,
} from '../types';
import { TL, exactThirdLawState, runLength } from './engine';
import {
  DEFAULT_MU,
  cartWidth,
  contactTime,
  finalVelocities,
  reducedMass,
  roughDecel,
  roughEdges,
  stateAt,
  stopDistances,
  stopTimes,
  thirdLawInput,
  type ThirdLawInput,
} from './model';

/** Cart height for the picture, as a fraction of its width. */
const HEIGHT = 0.55;
const ROUGH = L('đoạn nhám', 'rough');
/** Why p₁ + p₂ is not 0 while a cart still rolls on a rough stretch. */
const MOMENTUM_CHANGES = L(
  'Lực cản lăn của đoạn nhám là ngoại lực, nên tổng động lượng đổi.',
  'Rolling resistance is an outside force: the total momentum changes.',
);

/** A rough stretch of track: a fine sawtooth on the ground line from x0 to x1 (world). */
function roughTrack(
  ctx: DrawContext['ctx'],
  cam: DrawContext['cam'],
  x0: number,
  x1: number,
  color: string,
): void {
  const a = cam.toScreen(x0, 0);
  const b = cam.toScreen(x1, 0);
  const left = Math.min(a.sx, b.sx);
  const right = Math.max(a.sx, b.sx);
  if (right - left < 1) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(left, a.sy);
  for (let sx = left; sx < right; sx += 6) {
    ctx.lineTo(Math.min(sx + 3, right), a.sy - 4);
    ctx.lineTo(Math.min(sx + 6, right), a.sy);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Independent check: integrates both carts' equations of motion from their own starting
 * positions (cart 1 at x = 0, nothing assumed about the centre of mass) until the spring is back
 * at its natural length.
 */
export function numericSeparation(q: ThirdLawInput): { t: number; v1: number; v2: number } | null {
  const half = (cartWidth(q.m1) + cartWidth(q.m2)) / 2;
  const compression = (y: Float64Array) => q.l0 - ((y[2] ?? 0) - (y[0] ?? 0) - half);
  const r = dopri5(
    (_t, y, dy) => {
      const F = q.k * Math.max(0, compression(y));
      dy[0] = y[1] ?? 0;
      dy[1] = -F / q.m1;
      dy[2] = y[3] ?? 0;
      dy[3] = F / q.m2;
    },
    [0, 0, half + q.l0 - q.d, 0],
    0,
    10 * contactTime(q) + 1,
    {
      rtol: 1e-12,
      atol: 1e-14,
      events: [{ id: 'free', g: (_t, y) => compression(y), direction: -1, terminal: true }],
    },
  );
  if (r.stoppedBy !== 'free') return null;
  return { t: r.t, v1: r.y[1] ?? 0, v2: r.y[3] ?? 0 };
}

/**
 * Independent check of one cart on its rough stretch: integrates dx/dt = v, dv/dt = −μₗg from
 * the speed it arrives with until v = 0. Null on a smooth track (it never stops).
 */
export const numericStop = (q: ThirdLawInput, speed: number) => slideStop(roughDecel(q), speed);

function view(p: Params): WorldBounds {
  const q = thirdLawInput(p);
  const end = stateAt(q, runLength(q));
  const start = stateAt(q, 0);
  const w = Math.max(cartWidth(q.m1), cartWidth(q.m2));
  const xMin = Math.min(end.x1, start.x1) - w;
  const xMax = Math.max(end.x2, start.x2) + w;
  // The velocity arrows are up to 12 % of the view wide: room for them and their labels.
  const width = Math.max((xMax - xMin) / 0.66, 1);
  const cx = (xMin + xMax) / 2;
  const h = width * 0.45;
  return { xMin: cx - width / 2, xMax: cx + width / 2, yMin: -0.2 * h, yMax: 0.8 * h };
}

const cart = (k: 0 | 1): BodyDef => ({
  id: k ? 'cart2' : 'cart1',
  label: k ? L('Xe 2', 'Cart 2') : L('Xe 1', 'Cart 1'),
  position: (s, p) => {
    const q = thirdLawInput(p);
    const w = cartWidth(k ? q.m2 : q.m1);
    return { x: (k ? s[TL.x2] : s[TL.x1]) ?? 0, y: (HEIGHT * w) / 2 + 0.03 };
  },
  radius: (p) => {
    const q = thirdLawInput(p);
    return cartWidth(k ? q.m2 : q.m1) / 2;
  },
  draggable: false,
  properties: (s, p) => {
    const q = thirdLawInput(p);
    const m = k ? q.m2 : q.m1;
    const v = (k ? s[TL.v2] : s[TL.v1]) ?? 0;
    const F = (k ? s[TL.F12] : s[TL.F21]) ?? 0;
    const f = (k ? s[TL.f2] : s[TL.f1]) ?? 0;
    const a = (k ? s[TL.a2] : s[TL.a1]) ?? 0;
    const rough =
      q.mu > 0
        ? [
            {
              label: L('Lực cản lăn của đoạn nhám', 'Rolling resistance (rough stretch)'),
              symbol: SYM.friction,
              value: f,
              unit: 'N',
            },
          ]
        : [];
    return [
      { label: L('Khối lượng', 'Mass'), symbol: 'm', value: m, unit: 'kg' },
      {
        label: k
          ? L('Lực xe 1 tác dụng lên', 'Force from cart 1')
          : L('Lực xe 2 tác dụng lên', 'Force from cart 2'),
        symbol: k ? 'F_{1\\to 2}' : 'F_{2\\to 1}',
        value: F,
        unit: 'N',
      },
      ...rough,
      { label: L('Gia tốc', 'Acceleration'), symbol: 'a', value: a, unit: 'm/s^2' },
      { label: L('Vận tốc', 'Velocity'), symbol: 'v', value: v, unit: 'm/s' },
      { label: L('Động lượng', 'Momentum'), symbol: 'p', value: m * v, unit: 'kg*m/s' },
    ];
  },
});

function draw({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const q = thirdLawInput(p);
  const vis = cam.visible();
  ground(ctx, cam, 0, c);
  const carts = [
    {
      x: state[TL.x1] ?? 0,
      v: state[TL.v1] ?? 0,
      F: state[TL.F21] ?? 0,
      f: state[TL.f1] ?? 0,
      w: cartWidth(q.m1),
      id: 'cart1',
      label: '1',
    },
    {
      x: state[TL.x2] ?? 0,
      v: state[TL.v2] ?? 0,
      F: state[TL.F12] ?? 0,
      f: state[TL.f2] ?? 0,
      w: cartWidth(q.m2),
      id: 'cart2',
      label: '2',
    },
  ] as const;
  const wheel = 0.03;
  const [a, b] = carts;
  if (q.mu > 0) {
    // The rough stretches start where each cart's leading wheel is when the spring is back at
    // length: dotted track, named once on each side.
    const edge = roughEdges(q);
    const left = edge.left - 0.3 * a.w;
    const right = edge.right + 0.3 * b.w;
    const name = ROUGH[opts.locale];
    roughTrack(ctx, cam, vis.xMin, left, c.muted);
    roughTrack(ctx, cam, right, vis.xMax, c.muted);
    // Below the row of the names of the friction.
    text(ctx, cam, left, 0, name, c.muted, 'right', { x: -4, y: 44 });
    text(ctx, cam, right, 0, name, c.muted, 'left', { x: 4, y: 44 });
  }
  const yMid = (w: number) => wheel + (HEIGHT * w) / 2;
  // The spring is fixed to cart 1: squeezed against cart 2, then at its natural length.
  const from = a.x + a.w / 2;
  const to = Math.min(b.x - b.w / 2, from + q.l0);
  const ys = Math.min(yMid(a.w), yMid(b.w));
  spring(ctx, cam, from, ys, to, ys, c.spring, 10, 6);
  for (const k of carts) {
    const h = HEIGHT * k.w;
    const y = yMid(k.w);
    block(
      ctx,
      cam,
      k.x,
      y,
      k.w,
      h,
      0,
      opts.selected === k.id ? c.accent : k.label === '1' ? c.body : c.bodyAlt,
      c.text,
      k.label,
    );
    for (const dx of [-0.3, 0.3])
      circle(ctx, cam, k.x + dx * k.w, wheel, wheel, c.text, undefined, 3);
  }
  if (opts.vectors) {
    const Fmax = q.k * q.d;
    const span = vis.xMax - vis.xMin;
    const kF = vectorScale(Fmax, span, 0.14);
    // Each force starts where it acts: the spring's ends on the two carts.
    if (Math.abs(a.F) > 1e-9 * Fmax) {
      arrow(ctx, cam, a.x + a.w / 2, ys + 0.02 * span, a.F * kF, 0, c.force, 'F₂→₁');
      arrow(ctx, cam, b.x - b.w / 2, ys + 0.02 * span, b.F * kF, 0, c.force, 'F₁→₂');
    }
    // Rolling resistance on the same newton scale as the spring force, at the axles, from the
    // cart's back: it points backwards, so the arrow stays clear of the cart. Both arrows point into
    // the gap, too narrow for two names: each stands under the ground, below its own cart.
    const friction = plain(sym(opts.locale).friction);
    for (const k of carts)
      if (k.f !== 0) {
        const back = k.x + (Math.sign(k.f) * k.w) / 2;
        const name = `${friction}${friction.includes('_') ? '' : '_'}${k.label}`;
        const align = k.f > 0 ? 'right' : 'left';
        arrow(ctx, cam, back, wheel, k.f * kF, 0, c.acceleration);
        text(ctx, cam, back, 0, name, c.acceleration, align, { x: 0, y: 26 });
      }
    const { v1, v2 } = finalVelocities(q);
    const kv = vectorScale(Math.max(Math.abs(v1), Math.abs(v2)), span, 0.12);
    for (const [i, k] of carts.entries()) {
      const top = yMid(k.w) + (HEIGHT * k.w) / 2 + 0.03 * span;
      arrow(ctx, cam, k.x, top, k.v * kv, 0, c.velocity, i ? 'v₂' : 'v₁');
    }
  }
  const P = q.m1 * a.v + q.m2 * b.v;
  // 0 on the smooth part (not on the rough stretches); a rounding residue of 1e-17 kg·m/s must
  // not show as "−0".
  const shownP = Math.abs(P) < 1e-12 * (q.m1 + q.m2) ? 0 : P;
  text(
    ctx,
    cam,
    vis.xMin,
    vis.yMax,
    `F = ${fmtQty(opts.locale, Math.abs(b.F), 'N', 4)}   p₁ + p₂ = ${fmtQty(opts.locale, shownP, 'kg*m/s', 3)}`,
    c.muted,
    'left',
    { x: 60, y: 20 },
  );
  if (shownP !== 0)
    text(ctx, cam, vis.xMin, vis.yMax, MOMENTUM_CHANGES[opts.locale], c.muted, 'left', {
      x: 60,
      y: 38,
    });
}

const graphs: GraphDef[] = [
  {
    id: 'forces',
    title: L('Hai lực tương tác', 'The pair of forces'),
    yLabel: L('F (N)', 'F (N)'),
    series: [
      {
        id: 'F21',
        label: L('F₂→₁ (lên xe 1)', 'F₂→₁ (on cart 1)'),
        color: '--chart-2',
        value: (s) => s[TL.F21] ?? 0,
      },
      {
        id: 'F12',
        label: L('F₁→₂ (lên xe 2)', 'F₁→₂ (on cart 2)'),
        color: '--chart-5',
        value: (s) => s[TL.F12] ?? 0,
      },
    ],
  },
  {
    id: 'velocity',
    title: L('Vận tốc theo thời gian', 'Velocity over time'),
    yLabel: L('v (m/s)', 'v (m/s)'),
    series: [
      { id: 'v1', label: L('v₁', 'v₁'), color: '--chart-2', value: (s) => s[TL.v1] ?? 0 },
      { id: 'v2', label: L('v₂', 'v₂'), color: '--chart-5', value: (s) => s[TL.v2] ?? 0 },
    ],
  },
  {
    id: 'momentum',
    title: L('Động lượng', 'Momentum'),
    yLabel: L('p (kg·m/s)', 'p (kg·m/s)'),
    series: [
      {
        id: 'p1',
        label: L('p₁', 'p₁'),
        color: '--chart-2',
        value: (s, p) => (p.m1 ?? 1) * (s[TL.v1] ?? 0),
      },
      {
        id: 'p2',
        label: L('p₂', 'p₂'),
        color: '--chart-5',
        value: (s, p) => (p.m2 ?? 2) * (s[TL.v2] ?? 0),
      },
      {
        id: 'p',
        label: L('p₁ + p₂', 'p₁ + p₂'),
        value: (s, p) => (p.m1 ?? 1) * (s[TL.v1] ?? 0) + (p.m2 ?? 2) * (s[TL.v2] ?? 0),
        dash: [6, 4],
      },
    ],
  },
];

function solve(p: Params, locale: Locale): Solution {
  const q = thirdLawInput(p);
  const n = (v: number) => texNum(locale, v);
  const Q = (v: number, u: string) => texQty(locale, v, u);
  const F0 = q.k * q.d;
  const mu = reducedMass(q);
  const tc = contactTime(q);
  const { v1, v2 } = finalVelocities(q);
  const chk = numericSeparation(q);
  const steps = [
    {
      text: L(
        'Định luật III Newton: lò xo đẩy hai xe bằng hai lực cùng độ lớn, ngược chiều. Lúc thả:',
        "Newton's third law: the spring pushes the two carts with forces of equal size and opposite direction. At release:",
      ),
      tex: `F_{1\\to 2} = F_{2\\to 1} = k\\,d = ${n(q.k)}\\cdot ${n(q.d)} = ${Q(F0, 'N')}`,
    },
    {
      text: L(
        'Cùng một độ lớn lực, xe nhẹ hơn có gia tốc lớn hơn:',
        'With the same force, the lighter cart gets the larger acceleration:',
      ),
      tex: `a_1 = \\frac{F}{m_1} = ${Q(F0 / q.m1, 'm/s^2')},\\qquad a_2 = \\frac{F}{m_2} = ${Q(F0 / q.m2, 'm/s^2')}`,
    },
    {
      text: L(
        'Lò xo bung hết sau một phần tư chu kì của chuyển động tương đối:',
        'The spring is back at its natural length after a quarter period of the relative motion:',
      ),
      tex: `\\mu = \\frac{m_1 m_2}{m_1 + m_2} = ${Q(mu, 'kg')},\\quad t^{*} = \\frac{\\pi}{2}\\sqrt{\\frac{\\mu}{k}} = ${Q(tc, 's')}`,
    },
    {
      text: L(
        'Hai xe đứng yên lúc đầu nên tổng động lượng luôn bằng 0; thế năng của lò xo chia cho hai xe:',
        'The carts start at rest, so the total momentum stays 0; the spring energy is shared between them:',
      ),
      tex: `m_1 v_1' + m_2 v_2' = 0,\\quad \\tfrac{1}{2} k d^2 = \\tfrac{1}{2} m_1 v_1'^2 + \\tfrac{1}{2} m_2 v_2'^2 \\Rightarrow v_1' = ${Q(v1, 'm/s')},\\ v_2' = ${Q(v2, 'm/s')}`,
    },
  ];
  const ratio = Math.abs(v1) / Math.abs(v2);
  const answers: Answer[] = [
    {
      id: 'F0',
      label: L('Lực mỗi xe nhận lúc thả', 'Force on each cart at release'),
      value: F0,
      unit: 'N',
    },
    {
      id: 'tc',
      label: L('Thời gian lò xo đẩy', 'Time the spring pushes'),
      value: tc,
      unit: 's',
      ...(chk ? { check: chk.t } : {}),
    },
    {
      id: 'v1_after',
      label: L('Vận tốc xe 1 sau khi tách', 'Cart 1 velocity after separation'),
      value: v1,
      unit: 'm/s',
      ...(chk ? { check: chk.v1 } : {}),
    },
    {
      id: 'v2_after',
      label: L('Vận tốc xe 2 sau khi tách', 'Cart 2 velocity after separation'),
      value: v2,
      unit: 'm/s',
      ...(chk ? { check: chk.v2 } : {}),
    },
    {
      id: 'speedRatio',
      label: L('Tỉ số tốc độ |v₁′| / |v₂′|', 'Speed ratio |v₁′| / |v₂′|'),
      value: ratio,
      unit: '1',
      ...(chk ? { check: Math.abs(chk.v1) / Math.abs(chk.v2) } : {}),
    },
    {
      id: 'impulse',
      label: L('Xung lượng mỗi xe nhận', 'Impulse on each cart'),
      value: q.m2 * v2,
      unit: 'kg*m/s',
      ...(chk ? { check: -q.m1 * chk.v1 } : {}),
    },
  ];
  const notes: LocalizedText[] = [
    L(
      'Hai lực tương tác đặt vào hai vật khác nhau nên không triệt tiêu nhau: mỗi xe chuyển động theo lực tác dụng lên chính nó.',
      'The two forces act on different bodies, so they do not cancel: each cart moves under the force acting on it.',
    ),
  ];
  const a = roughDecel(q);
  if (a > 0) {
    const S = sym(locale);
    const { s1, s2 } = stopDistances(q);
    const { T1, T2 } = stopTimes(q);
    const c1 = numericStop(q, Math.abs(v1));
    const c2 = numericStop(q, Math.abs(v2));
    steps.push(
      {
        text: L(
          'Sau đó hai xe lăn trên đoạn nhám. Lực cản lăn ngược chiều chuyển động nên mỗi xe chậm dần đều, với cùng một độ lớn gia tốc:',
          'Then the carts roll on the rough stretches. Rolling resistance acts against the motion, so each cart slows down uniformly, both at the same rate:',
        ),
        tex: `${S.friction} = ${S.muRolling}\\,m g \\Rightarrow a = ${S.muRolling}\\,g = ${n(q.mu)}\\cdot ${n(q.g)} = ${Q(a, 'm/s^2')}`,
      },
      {
        text: L(
          'Mỗi xe dừng lại sau quãng đường s = v′²/(2a) và thời gian t = |v′|/a:',
          'Each cart stops after the distance s = v′²/(2a) and the time t = |v′|/a:',
        ),
        tex: `s_1 = ${Q(s1, 'm')},\\ t_1 = ${Q(T1, 's')};\\qquad s_2 = ${Q(s2, 'm')},\\ t_2 = ${Q(T2, 's')}`,
      },
    );
    answers.push(
      {
        id: 's1_stop',
        label: L(
          'Quãng đường xe 1 lăn trên đoạn nhám',
          'Distance cart 1 rolls on the rough stretch',
        ),
        value: s1,
        unit: 'm',
        ...(c1 ? { check: c1.s } : {}),
      },
      {
        id: 's2_stop',
        label: L(
          'Quãng đường xe 2 lăn trên đoạn nhám',
          'Distance cart 2 rolls on the rough stretch',
        ),
        value: s2,
        unit: 'm',
        ...(c2 ? { check: c2.s } : {}),
      },
      {
        id: 't1_stop',
        label: L('Thời gian xe 1 lăn đến khi dừng', 'Time until cart 1 stops'),
        value: T1,
        unit: 's',
        ...(c1 ? { check: c1.t } : {}),
      },
      {
        id: 't2_stop',
        label: L('Thời gian xe 2 lăn đến khi dừng', 'Time until cart 2 stops'),
        value: T2,
        unit: 's',
        ...(c2 ? { check: c2.t } : {}),
      },
      {
        id: 'stopRatio',
        label: L('Tỉ số quãng đường s₁ / s₂', 'Distance ratio s₁ / s₂'),
        value: s1 / s2,
        unit: '1',
        ...(c1 && c2 ? { check: c1.s / c2.s } : {}),
      },
    );
    notes.push(
      L(
        'Cùng gia tốc hãm nên quãng đường dừng tỉ lệ với bình phương tốc độ: s₁/s₂ = (m₂/m₁)². Trên đoạn nhám, lực cản lăn là ngoại lực nên tổng động lượng của hai xe không còn bằng 0.',
        'With the same deceleration, the stopping distances go as the squared speeds: s₁/s₂ = (m₂/m₁)². On the rough stretches rolling resistance is an external force, so the total momentum is no longer 0.',
      ),
    );
  }
  return { answers, steps, notes };
}

function card(p: Params): ScienceCardData {
  const rough = thirdLawInput(p).mu > 0;
  return {
    title: L('Định luật III Newton', "Newton's third law"),
    model: rough
      ? L(
          'Hai xe lăn đứng yên trên đường ray nằm ngang. Một lò xo nhẹ gắn vào xe 1, bị nén giữa hai xe; khi thả, lò xo đẩy hai xe cho tới khi trở về chiều dài tự nhiên. Sau đó mỗi xe lăn trên một đoạn ray nhám, chậm dần đều rồi dừng lại.',
          'Two carts at rest on a horizontal track. A light spring fixed to cart 1 is squeezed between them; on release it pushes both carts until it is back at its natural length. Then each cart rolls on a rough stretch of track, slows down uniformly and stops.',
        )
      : L(
          'Hai xe lăn đứng yên trên đường ray nằm ngang nhẵn. Một lò xo nhẹ gắn vào xe 1, bị nén giữa hai xe; khi thả, lò xo đẩy hai xe cho tới khi trở về chiều dài tự nhiên, rồi hai xe chạy đều.',
          'Two carts at rest on a smooth horizontal track. A light spring fixed to cart 1 is squeezed between them; on release it pushes both carts until it is back at its natural length, then the carts coast.',
        ),
    equations: [
      {
        tex: '\\vec{F}_{2\\to 1} = -\\vec{F}_{1\\to 2}',
        label: L('Định luật III Newton', "Newton's third law"),
      },
      { tex: 'F = k\\,|\\Delta l|', label: L('Lực đàn hồi của lò xo', 'Spring force') },
      {
        tex: '\\mu = \\dfrac{m_1 m_2}{m_1 + m_2},\\quad \\omega = \\sqrt{k/\\mu},\\quad t^{*} = \\dfrac{\\pi}{2\\omega}',
        label: L('Chuyển động tương đối khi lò xo đẩy', 'Relative motion while the spring pushes'),
      },
      {
        tex: "m_1 v_1' + m_2 v_2' = 0,\\qquad \\tfrac{1}{2} k d^2 = \\tfrac{1}{2} m_1 v_1'^2 + \\tfrac{1}{2} m_2 v_2'^2",
      },
      ...(rough
        ? [
            {
              tex: both(
                (s) => `${s.friction} = ${s.muRolling}\\,m g,\\qquad a = ${s.muRolling}\\,g`,
              ),
              label: L('Lực cản lăn trên đoạn nhám', 'Rolling resistance on the rough stretches'),
            },
            {
              tex: "s = \\dfrac{v'^2}{2a},\\qquad t = \\dfrac{|v'|}{a}",
              label: L('Quãng đường và thời gian đến khi dừng', 'Distance and time to stop'),
            },
          ]
        : []),
    ],
    assumptions: [
      rough
        ? L(
            'Đoạn giữa ray, nơi lò xo đẩy, nhẵn; hai bên là đoạn nhám, và hai xe tới đoạn nhám đúng lúc lò xo trở về chiều dài tự nhiên. Trên đoạn nhám, lực cản lăn có độ lớn không đổi (hệ số ma sát lăn nhân trọng lượng xe), ngược chiều chuyển động; xe dừng thì lực này bằng 0. Bỏ qua lực cản không khí.',
            'The middle of the track, where the spring pushes, is smooth; rough stretches lie on both sides, and the carts reach them just as the spring is back at its natural length. There rolling resistance has a constant size (the rolling coefficient times the cart’s weight) and acts against the motion; it is 0 once a cart stops. No air drag.',
          )
        : L(
            'Đường ray nhẵn: không ma sát, bỏ qua lực cản không khí.',
            'Smooth track: no friction, no air drag.',
          ),
      L(
        'Lò xo nhẹ (bỏ qua khối lượng), tuân theo định luật Hooke trong suốt lúc nén.',
        'Light spring (mass neglected), obeying Hooke’s law throughout the compression.',
      ),
      L(
        'Lò xo gắn vào xe 1 và chỉ đẩy xe 2: hai xe tách nhau khi lò xo trở về chiều dài tự nhiên.',
        'The spring is fixed to cart 1 and only pushes cart 2: the carts part when it is back at its natural length.',
      ),
      L(
        'Hai xe đứng yên lúc thả; kích thước xe trên hình chỉ để minh họa.',
        'Both carts start at rest; the cart sizes in the picture are illustrative.',
      ),
    ],
    validity: L(
      'Độ nén nằm trong giới hạn đàn hồi của lò xo (định luật Hooke còn đúng).',
      'Compression within the spring’s elastic limit (Hooke’s law holds).',
    ),
    confidence: 'exact',
    confidenceNote: rough
      ? L(
          'Nghiệm chính xác dạng đóng; thời điểm tách, vận tốc sau khi tách, quãng đường và thời gian dừng trên đoạn nhám được kiểm chứng bằng tích phân số DOPRI5 độc lập.',
          'Exact closed form; the separation instant, the velocities after it and the stopping distances and times on the rough stretches are cross-checked by independent DOPRI5 integrations.',
        )
      : L(
          'Nghiệm chính xác dạng đóng; thời điểm tách và vận tốc sau khi tách được kiểm chứng bằng tích phân số DOPRI5 độc lập.',
          'Exact closed form; the separation instant and the velocities after it are cross-checked by an independent DOPRI5 integration.',
        ),
    method: L(
      'Mỗi bước tính trạng thái từ nghiệm đóng tại t = n·Δt (Δt = 1/240 s): sai số không tích lũy.',
      'Each step evaluates the closed form at t = n·Δt (Δt = 1/240 s): no error builds up.',
    ),
    userIntervened: false,
    sources: rough ? [sgk10(16), sgk10(18), SRC.halliday] : [sgk10(16), SRC.halliday],
  };
}

const massP = (key: string, sym: string, name: string): ParamDef => ({
  key,
  label: L(`Khối lượng xe ${name}`, `Mass of cart ${name}`),
  symbol: sym,
  kind: 'number',
  dim: DIM.mass,
  unit: 'kg',
  min: 0.1,
  max: 10,
  step: 0.1,
});

export const newtonThirdLaw: PhysicsScene = {
  id: 'newtonThirdLaw',
  // The push, which is what the lesson is about, lasts about 0.3 s.
  suggestedSpeed: () => 0.25,
  required: ['m1', 'm2', 'k', 'd'],
  engineId: 'phys.thirdLaw',
  exactState: exactThirdLawState,
  title: L('Định luật III Newton', "Newton's third law"),
  // g sets the rolling resistance μₗmg on the rough stretches (the push does not depend on it).
  usesGravity: true,
  params: [
    massP('m1', 'm_1', '1'),
    massP('m2', 'm_2', '2'),
    {
      key: 'k',
      label: L('Độ cứng lò xo', 'Spring constant'),
      symbol: 'k',
      kind: 'number',
      dim: DIM.springConstant,
      unit: 'N/m',
      min: 5,
      max: 2000,
      step: 5,
    },
    {
      key: 'd',
      label: L('Độ nén ban đầu của lò xo', 'Initial compression of the spring'),
      symbol: 'd',
      kind: 'number',
      dim: DIM.length,
      unit: 'cm',
      min: 0.5,
      max: 12,
      step: 0.5,
    },
    {
      key: 'mu',
      label: L('Hệ số ma sát lăn ở đoạn nhám', 'Rolling coefficient of the rough stretches'),
      symbol: SYM.muRolling,
      kind: 'number',
      min: 0,
      max: 0.2,
      step: 0.005,
    },
  ],
  defaults: { m1: 1, m2: 2, k: 20, d: 0.1, mu: DEFAULT_MU },
  validate: (p) => {
    const q = thirdLawInput(p);
    return q.d > 0
      ? []
      : [L('Độ nén của lò xo phải lớn hơn 0.', 'The spring’s compression must be above 0.')];
  },
  scienceCard: card,
  solve,
  graphs,
  bodies: [cart(0), cart(1)],
  view,
  draw,
  trail: (s, p) => {
    const q = thirdLawInput(p);
    return [
      { x: s[TL.x1] ?? 0, y: 0.03 + (HEIGHT * cartWidth(q.m1)) / 2 },
      { x: s[TL.x2] ?? 0, y: 0.03 + (HEIGHT * cartWidth(q.m2)) / 2 },
    ];
  },
};
