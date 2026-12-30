import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import type { LocalizedText } from '@/core/data/dataset';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { DASH, L, gravityParam, signErrors } from '../common/scene-helpers';
import { SRC, sgk10 } from '../common/sources';
import { SYM, both, plain, sym } from '../common/symbols';
import { fmtQty, texNum, texQty } from '../common/tex';
import { arrow, block, circle, line, polyline, text } from '../render/draw';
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
import { TS, hangingNow } from './engine';
import {
  HANG,
  LONGEST_ARROW,
  angleOfHook,
  forceScale,
  hanging,
  hangingLayout,
  indeterminate,
  tensions,
  tensionsByComponents,
  weight,
} from './model';

const StringTension3DView = lazy(() => import('./View3D'));

/** y = 0 is the underside of the beam. */
const { drop: DROP, lamp: LAMP } = HANG;
const deg = (rad: number) => (rad * 180) / Math.PI;

function view(p: Params): WorldBounds {
  const { left, right } = hangingLayout(hanging(p));
  const xMin = Math.min(left, -0.8) - 0.4;
  const xMax = Math.max(right, 0.8) + 0.4;
  // Down to the tip of the lamp's weight and its name.
  return { xMin, xMax, yMin: -HANG.depth - DROP - LONGEST_ARROW - 0.15, yMax: 0.3 };
}

const lamp: BodyDef = {
  id: 'lamp',
  label: L('Đèn', 'Lamp'),
  position: (_s, p) => ({ x: 0, y: -hangingLayout(hanging(p)).depth - DROP }),
  radius: () => LAMP / 2,
  draggable: false,
  properties: (s, p) => [
    { label: L('Khối lượng', 'Mass'), symbol: 'm', value: hanging(p).m, unit: 'kg' },
    { label: L('Trọng lực', 'Weight'), symbol: SYM.weight, value: s[TS.P] ?? 0, unit: 'N' },
  ],
};

/** The hook of one cable: sliding it along the beam sets the angle of that cable. */
function hook(side: 'left' | 'right'): BodyDef {
  const left = side === 'left';
  const key = left ? 'a1' : 'a2';
  return {
    id: `hook-${side}`,
    label: left
      ? L('Móc dây trái', 'Hook of the left string')
      : L('Móc dây phải', 'Hook of the right string'),
    position: (s, p) => {
      const h = hanging(p);
      return { x: hangingLayout(h, hangingNow(s, h))[side], y: 0 };
    },
    radius: () => 0.1,
    draggable: true,
    dragTo: (x, _y, p) => ({ [key]: angleOfHook(hanging(p), side, x) }),
    active: (p) => hanging(p).two,
    properties: (s, p) => [
      {
        label: L('Góc với phương thẳng đứng', 'Angle with the vertical'),
        symbol: left ? '\\alpha_1' : '\\alpha_2',
        value: hangingNow(s, hanging(p))[key],
        unit: 'deg',
      },
      {
        label: L('Lực căng', 'Tension'),
        symbol: left ? 'T_1' : 'T_2',
        value: s[left ? TS.T1 : TS.T2] ?? 0,
        unit: 'N',
      },
    ],
  };
}

function draw({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const S = sym(opts.locale);
  const own = hanging(p);
  const h = hangingNow(state, own);
  const vis = cam.visible();
  const { depth, left, right } = hangingLayout(own, h);
  // The beam, with hatching above it.
  line(ctx, cam, vis.xMin, 0, vis.xMax, 0, c.ground, 2);
  for (let x = Math.ceil(vis.xMin * 5) / 5; x < vis.xMax; x += 0.2)
    line(ctx, cam, x, 0, x + 0.1, 0.1, c.ground, 1);
  const O = { x: 0, y: -depth };
  for (const x of h.two ? [left, right] : [0]) line(ctx, cam, x, 0, O.x, O.y, c.text, 1.6);
  if (h.two)
    for (const [id, x] of [
      ['hook-left', left],
      ['hook-right', right],
    ] as const)
      block(ctx, cam, x, 0, 0.1, 0.07, 0, opts.selected === id ? c.accent : c.metal, c.text);
  // The angles, as in 3D: at each hook, between the plumb line and the string, the value outside.
  if (h.two)
    for (const [side, x, a, name] of [
      [-1, left, h.a1, 'α₁'],
      [1, right, h.a2, 'α₂'],
    ] as const) {
      const r = Math.min(0.3, 0.8 * depth);
      line(ctx, cam, x, 0, x, -1.25 * r, c.muted, 1, DASH);
      const arc = Array.from({ length: 25 }, (_, i) => ({
        x: x - side * r * Math.sin((a * i) / 24),
        y: -r * Math.cos((a * i) / 24),
      }));
      polyline(ctx, cam, arc, c.accent, 1.4);
      const value = `${name} = ${fmtQty(opts.locale, a, 'deg')}`;
      text(ctx, cam, x, 0, value, c.text, side < 0 ? 'right' : 'left', { x: 10 * side, y: 28 });
    }
  const lampTop = -depth - DROP + LAMP * 0.4;
  line(ctx, cam, O.x, O.y, 0, lampTop, c.text, 1.6);
  block(
    ctx,
    cam,
    0,
    -depth - DROP,
    LAMP,
    LAMP * 0.8,
    0,
    opts.selected === 'lamp' ? c.accent : c.body,
    c.text,
  );
  circle(ctx, cam, O.x, O.y, 0.02, c.text, undefined, 3);
  const P = state[TS.P] ?? weight(h);
  const T1 = state[TS.T1] ?? 0;
  const T2 = state[TS.T2] ?? 0;
  if (opts.vectors && P > 0) {
    // One scale. The weight acts on the lamp; the knot is pulled down by the lower string, just as
    // hard. On one string the lamp's own two forces say it all.
    const k = forceScale(own, LONGEST_ARROW);
    arrow(ctx, cam, 0, -depth - DROP, 0, -P * k, c.force, plain(S.weight));
    if (!h.two) arrow(ctx, cam, 0, lampTop, 0, T1 * k, c.force, 'T');
    else {
      const u1 = { x: -Math.sin(h.a1), y: Math.cos(h.a1) };
      const u2 = { x: Math.sin(h.a2), y: Math.cos(h.a2) };
      arrow(ctx, cam, O.x, O.y, 0, -P * k, c.force);
      text(ctx, cam, O.x, O.y - (P * k) / 2, 'T₃', c.force, 'left', { x: 8, y: 6 });
      arrow(ctx, cam, O.x, O.y, u1.x * T1 * k, u1.y * T1 * k, c.force, 'T_1');
      arrow(ctx, cam, O.x, O.y, u2.x * T2 * k, u2.y * T2 * k, c.force, 'T_2');
      // T₁ + T₂ (parallelogram, dashed) balances T₃.
      const t1 = { x: u1.x * T1 * k, y: u1.y * T1 * k };
      const t2 = { x: u2.x * T2 * k, y: u2.y * T2 * k };
      line(
        ctx,
        cam,
        O.x + t1.x,
        O.y + t1.y,
        O.x + t1.x + t2.x,
        O.y + t1.y + t2.y,
        c.faint,
        1.2,
        DASH,
      );
      line(
        ctx,
        cam,
        O.x + t2.x,
        O.y + t2.y,
        O.x + t1.x + t2.x,
        O.y + t1.y + t2.y,
        c.faint,
        1.2,
        DASH,
      );
    }
  }
  const head = indeterminate(h)
    ? ''
    : h.two
      ? `${plain(S.weight)} = ${fmtQty(opts.locale, P, 'N', 4)}   T₁ = ${fmtQty(opts.locale, T1, 'N', 4)}   T₂ = ${fmtQty(opts.locale, T2, 'N', 4)}   T₃ = ${plain(S.weight)}`
      : `${plain(S.weight)} = T = ${fmtQty(opts.locale, P, 'N', 4)}`;
  text(ctx, cam, vis.xMin, vis.yMax, head, c.muted, 'left', { x: 60, y: 20 });
}

const graphs: GraphDef[] = [
  {
    id: 'forces',
    title: L('Các lực tại nút', 'Forces at the knot'),
    yLabel: L('F (N)', 'F (N)'),
    series: [
      { id: 'P', label: L('Trọng lực', 'Weight'), value: (s) => s[TS.P] ?? 0 },
      { id: 'T1', label: L('Lực căng dây 1', 'Tension 1'), value: (s) => s[TS.T1] ?? 0 },
      {
        id: 'T2',
        label: L('Lực căng dây 2', 'Tension 2'),
        value: (s) => s[TS.T2] ?? 0,
        when: (p) => hanging(p).two,
      },
    ],
  },
];

function solve(p: Params, locale: Locale): Solution {
  const h = hanging(p);
  const n = (v: number) => texNum(locale, v);
  const Q = (v: number, u: string) => texQty(locale, v, u);
  const S = sym(locale);
  const P = weight(h);
  const steps: SolutionStep[] = [
    {
      text: L('Trọng lực của đèn:', 'Weight of the lamp:'),
      tex: `${S.weight} = mg = ${n(h.m)}\\cdot ${n(h.g)} = ${Q(P, 'N')}`,
    },
  ];
  const answers: Answer[] = [{ id: 'P', label: L('Trọng lực', 'Weight'), value: P, unit: 'N' }];
  if (!h.two) {
    steps.push({
      text: L(
        'Một dây thẳng đứng: nút đứng yên nên lực căng cân bằng trọng lực.',
        'One vertical string: the knot is at rest, so the tension balances the weight.',
      ),
      tex: `T = ${S.weight} = ${Q(P, 'N')}`,
    });
    answers.push({ id: 'T', label: L('Lực căng dây', 'Tension'), value: P, unit: 'N' });
    return { answers, steps };
  }
  if (indeterminate(h)) {
    steps.push({
      text: L(
        'Hai dây cùng thẳng đứng: điều kiện cân bằng chỉ cho T₁ + T₂ = P, không cho biết mỗi dây chịu bao nhiêu (còn phụ thuộc độ dãn của dây).',
        'Two vertical strings: balance only gives T₁ + T₂ = F_g, not how much each one carries (that depends on how the strings stretch).',
      ),
    });
    return { answers, steps };
  }
  const { T1, T2 } = tensions(h);
  const chk = tensionsByComponents(h);
  steps.push(
    {
      text: L(
        'Đèn đứng yên nên dây dưới kéo nút xuống một lực T₃ = P. Nút đứng yên: tổng các lực tác dụng lên nút bằng 0. Chiếu lên phương ngang và phương thẳng đứng:',
        'The lamp is at rest, so the lower string pulls the knot down with T₃ = F_g. The knot is at rest: the forces on it add to 0. Along the horizontal and the vertical:',
      ),
      tex: `T_1\\sin\\alpha_1 = T_2\\sin\\alpha_2,\\qquad T_1\\cos\\alpha_1 + T_2\\cos\\alpha_2 = ${S.weight}`,
    },
    {
      text: L('Giải hệ hai phương trình:', 'Solving the two equations:'),
      tex: `T_1 = \\frac{${S.weight}\\sin\\alpha_2}{\\sin(\\alpha_1 + \\alpha_2)} = \\frac{${n(P)}\\sin ${n(deg(h.a2))}^\\circ}{\\sin ${n(deg(h.a1 + h.a2))}^\\circ} = ${Q(T1, 'N')},\\quad T_2 = \\frac{${S.weight}\\sin\\alpha_1}{\\sin(\\alpha_1 + \\alpha_2)} = ${Q(T2, 'N')}`,
    },
  );
  answers.push(
    {
      id: 'T1',
      label: L('Lực căng dây 1', 'Tension in string 1'),
      value: T1,
      unit: 'N',
      ...(chk ? { check: chk.T1 } : {}),
    },
    {
      id: 'T2',
      label: L('Lực căng dây 2', 'Tension in string 2'),
      value: T2,
      unit: 'N',
      ...(chk ? { check: chk.T2 } : {}),
    },
  );
  const notes: LocalizedText[] = [];
  if (h.a1 > 0 && h.a2 > 0)
    answers.push({
      id: 'ratio',
      label: L('Tỉ số T₁ / T₂', 'Ratio T₁ / T₂'),
      value: T1 / T2,
      unit: '1',
      ...(chk ? { check: chk.T1 / chk.T2 } : {}),
    });
  else
    notes.push(
      L(
        'Một dây thẳng đứng: dây đó giữ toàn bộ trọng lực, dây nghiêng không căng (lực căng bằng 0).',
        'One string is vertical: it carries the whole weight and the slanted one is slack (zero tension).',
      ),
      L(
        'Kéo móc của dây nghiêng trên hình chỉ tới được 76° (hết dầm); muốn nghiêng hơn, hãy dùng thanh trượt.',
        'In the picture, the hook of the slanted string can only be pulled to 76° (the end of the beam); use the slider to slant it more.',
      ),
    );
  if (Math.max(T1, T2) > P * (1 + 1e-9))
    notes.push(
      L(
        'Một lực căng lớn hơn cả trọng lực: dây càng gần nằm ngang thì càng phải căng.',
        'One tension is larger than the weight itself: the closer a string is to horizontal, the harder it must pull.',
      ),
    );
  return { answers, steps, notes };
}

function card(p: Params): ScienceCardData {
  const h = hanging(p);
  return {
    title: L('Trọng lực và lực căng', 'Weight and tension'),
    model: L(
      'Đèn treo đứng yên tại một nút. Nút được giữ bởi một dây thẳng đứng, hoặc bởi hai dây móc vào dầm, mỗi dây hợp với phương thẳng đứng một góc.',
      'A lamp hangs at rest from a knot, held by one vertical string or by two strings hooked to a beam, each at an angle to the vertical.',
    ),
    equations: [
      { tex: both((s) => `${s.weight} = mg`), label: L('Trọng lực', 'Weight') },
      {
        tex: both((s) =>
          h.two
            ? `\\vec{T}_1 + \\vec{T}_2 + ${s.weightVec} = \\vec{0}`
            : `\\vec{T} + ${s.weightVec} = \\vec{0}`,
        ),
        label: L('Nút cân bằng', 'The knot balances'),
      },
      ...(h.two
        ? [
            {
              tex: both(
                (s) =>
                  `T_1 = \\dfrac{${s.weight}\\sin\\alpha_2}{\\sin(\\alpha_1 + \\alpha_2)},\\quad T_2 = \\dfrac{${s.weight}\\sin\\alpha_1}{\\sin(\\alpha_1 + \\alpha_2)}`,
              ),
            },
          ]
        : []),
    ],
    assumptions: [
      L(
        'Dây nhẹ, không dãn: lực căng dọc theo dây, như nhau tại mọi điểm của một dây.',
        'Light, inextensible strings: each pulls along itself, with the same tension all along.',
      ),
      L(
        'Đèn và nút đứng yên; bỏ qua lực đẩy của không khí.',
        'Lamp and knot at rest; the air’s upthrust is ignored.',
      ),
      h.two
        ? L(
            'Khi chạy, hai dây khép dần lại rồi mở ra về đúng góc bạn đặt, đủ chậm để đèn luôn cân bằng; chiều dài dây được chỉnh theo để đèn giữ nguyên độ cao. Đây là cách khảo sát, không phải bài toán chuyển động.',
            'In a run the two strings close and open again to the angles you set, slowly enough for the lamp to balance at every moment; the strings are shortened and let out so that the lamp keeps its height. This is a way to explore, not a problem about motion.',
          )
        : L(
            'Một dây: khi chạy không có gì thay đổi, lực căng luôn bằng trọng lực.',
            'One string: nothing changes in a run, the tension always equals the weight.',
          ),
    ],
    validity: L(
      'Với hai dây: ít nhất một dây nghiêng (α₁ + α₂ > 0); hai dây cùng thẳng đứng thì cân bằng không đủ để tính lực căng mỗi dây.',
      'With two strings: at least one is slanted (α₁ + α₂ > 0); with both vertical, balance alone cannot give each tension.',
    ),
    confidence: 'exact',
    confidenceNote: L(
      'Công thức đúng của bài toán cân bằng; với hai dây, kiểm chứng bằng cách giải trực tiếp hệ hai phương trình chiếu (quy tắc Cramer).',
      'Exact balance formulas; with two strings, cross-checked by solving the two component equations directly (Cramer’s rule).',
    ),
    method: h.two
      ? L(
          'Khi chạy, app tính lại điều kiện cân bằng với hai góc ở từng thời điểm. Lời giải dùng góc bạn đặt.',
          'In a run the app solves the balance again for the two angles of every moment. The solution uses the angles you set.',
        )
      : L('Tính một lần từ điều kiện cân bằng.', 'Computed once from the balance.'),
    userIntervened: false,
    sources: [sgk10(17), SRC.halliday],
  };
}

const angleP = (key: string, sym: string, name: { vi: string; en: string }) => ({
  key,
  label: L(`Góc giữa ${name.vi} và phương thẳng đứng`, `Angle between ${name.en} and the vertical`),
  symbol: sym,
  kind: 'number' as const,
  unit: 'deg',
  min: 0,
  max: 85,
  step: 1,
  when: (p: Params) => hanging(p).two,
});

export const stringTension: PhysicsScene = {
  id: 'stringTension',
  required: ['m', 'a1', 'a2'],
  engineId: 'phys.tension',
  title: L('Trọng lực và lực căng dây', 'Weight and string tension'),
  usesGravity: true,
  params: [
    {
      key: 'strings',
      label: L('Cách treo', 'Hung by'),
      symbol: '',
      kind: 'choice',
      choices: [
        { value: 1, label: L('Một dây', 'One string') },
        { value: 2, label: L('Hai dây', 'Two strings') },
      ],
    },
    {
      key: 'm',
      label: L('Khối lượng đèn', 'Mass of the lamp'),
      symbol: 'm',
      kind: 'number',
      dim: DIM.mass,
      unit: 'kg',
      min: 0.1,
      max: 50,
      step: 0.1,
    },
    angleP('a1', '\\alpha_1', { vi: 'dây trái', en: 'the left string' }),
    angleP('a2', '\\alpha_2', { vi: 'dây phải', en: 'the right string' }),
    gravityParam,
  ],
  defaults: { strings: 2, m: 2, a1: Math.PI / 6, a2: Math.PI / 3 },
  validate: (p) => {
    const wrong = signErrors(stringTension.params, p, ['m', 'g'], ['a1', 'a2']);
    const h = hanging(p);
    if (wrong.length > 0) return wrong;
    if (h.two && Math.max(h.a1, h.a2) >= Math.PI / 2)
      return [
        L(
          'Hai dây móc vào dầm ở phía trên nút, nên góc giữa mỗi dây và phương thẳng đứng phải nhỏ hơn 90°.',
          'Both strings are hooked to a beam above the knot, so each angle with the vertical must be less than 90°.',
        ),
      ];
    return indeterminate(h)
      ? [
          L(
            'Hai dây cùng thẳng đứng: không xác định được lực căng mỗi dây. Hãy nghiêng ít nhất một dây.',
            'Both strings vertical: each tension cannot be found. Slant at least one string.',
          ),
        ]
      : [];
  },
  scienceCard: card,
  solve,
  graphs,
  bodies: [lamp, hook('left'), hook('right')],
  view,
  draw,
  view3d: StringTension3DView,
};
