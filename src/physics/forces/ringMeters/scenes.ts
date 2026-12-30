import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import { formatDeviation } from '@/app/sim/numbers';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { compareCheck } from '@/physics/tolerance';
import { L, rangeErrors } from '@/physics/common/scene-helpers';
import { SRC, sgk10 } from '@/physics/common/sources';
import { fmtAnswer, texNum, texQty } from '@/physics/common/tex';
import type {
  Answer,
  BodyDef,
  GraphDef,
  ParamDef,
  Params,
  PhysicsScene,
  Solution,
} from '@/physics/types';
import { ringNow } from './engine';
import {
  angleOfHandle,
  meterDirection,
  meterForces,
  meterForcesByComponents,
  meterLine,
  readingDecimals,
  readings,
  ringInput,
  type RingMeters,
} from './model';
import { drawRingMeters } from './draw';
import { RING_ANGLE, RING_METER, RING_METERS_DEFAULTS } from './variants';

const TITLE = L('Hai lực kế kéo vòng dây', 'Two force meters on a ring');
const RingMeters3DView = lazy(() => import('./View3D'));

/** The outer end of a meter: pulling it round O sets the meter's angle. */
function handle(side: -1 | 1): BodyDef {
  const n = side < 0 ? 1 : 2;
  const key = side < 0 ? 'a1' : 'a2';
  const force = (q: RingMeters) => {
    const { F1, F2 } = meterForces(q);
    return side < 0 ? F1 : F2;
  };
  return {
    id: `meter${String(n)}`,
    label: L(`Lực kế ${String(n)}`, `Force meter ${String(n)}`),
    position: (state, p) => {
      const q = ringNow(state, ringInput(p));
      const [x, y] = meterDirection(side, q[key]);
      const { foot } = meterLine(force(q));
      return { x: foot * x, y: foot * y };
    },
    radius: () => 0.07,
    draggable: true,
    dragTo: (x, y) => ({ [key]: angleOfHandle(side, x, y) }),
    active: (p) => ringInput(p).two,
    properties: (state, p) => {
      const q = ringNow(state, ringInput(p));
      const read = readings(q);
      return [
        {
          label: L('Lực kéo vòng (tính)', 'Pull on the ring (worked out)'),
          symbol: `F_${String(n)}`,
          value: force(q),
          unit: 'N',
        },
        {
          label: L('Số chỉ', 'Reading'),
          symbol: `r_${String(n)}`,
          value: side < 0 ? read.r1 : read.r2,
          unit: 'N',
        },
        {
          label: L('Góc', 'Angle'),
          symbol: `\\alpha_${String(n)}`,
          value: q[key],
          unit: 'deg',
        },
      ];
    },
  };
}

const ring: BodyDef = {
  id: 'ring',
  label: L('Vòng', 'Ring'),
  position: () => ({ x: 0, y: 0 }),
  radius: () => 0.04,
  draggable: false,
  properties: (state, p) => {
    const q = ringNow(state, ringInput(p));
    const { R, r } = readings(q);
    return [
      {
        label: L('Lực kéo của dây cao su', 'Pull of the cord'),
        symbol: 'F_c',
        value: q.Fc,
        unit: 'N',
      },
      {
        label: L('Hợp lực dựng từ hai số chỉ', 'Resultant built from the two readings'),
        symbol: "R'",
        value: R,
        unit: 'N',
      },
      {
        label: L('Số chỉ của một lực kế', 'Reading of the single meter'),
        symbol: 'r',
        value: r,
        unit: 'N',
      },
    ];
  },
};

function solve(p: Params, locale: Locale): Solution {
  const q = ringInput(p);
  const { F1, F2 } = meterForces(q);
  const check = meterForcesByComponents(q);
  const { r1, r2, r, x, y, R, difference, bound } = readings(q);
  const decimals = readingDecimals(q.div);
  const n = (v: number) => texNum(locale, v);
  const Q = (v: number, unit: string) => texQty(locale, v, unit);
  // Every digit of the meter: 4.0 N, not 4 N.
  const read = (v: number) => v.toFixed(decimals).replace('.', locale === 'vi' ? '{,}' : '.');
  const a2 = Q(q.a2, 'deg');
  const both = Q(q.a1 + q.a2, 'deg');
  // A result built from readings is written with their digits: more would claim more than was read.
  const reading = (id: string, label: Answer['label'], value: number): Answer => ({
    id,
    label,
    value,
    unit: 'N',
    decimals,
  });
  return {
    answers: [
      reading(
        'r',
        L('Số chỉ khi một lực kế thay cho cả hai', 'Reading of one meter in place of both'),
        r,
      ),
      {
        ...reading(
          'R_read',
          L('Hợp lực dựng từ hai số chỉ', 'Resultant built from the two readings'),
          R,
        ),
        check: Math.hypot(x, y),
      },
      reading(
        'difference',
        L('Hai kết quả lệch nhau', 'Difference between the two results'),
        Math.abs(difference),
      ),
      {
        id: 'bound',
        label: L('Sai lệch lớn nhất do độ chia', 'Largest difference the divisions allow'),
        value: bound,
        unit: 'N',
      },
      reading('r1', L('Số chỉ lực kế 1', 'Reading of meter 1'), r1),
      reading('r2', L('Số chỉ lực kế 2', 'Reading of meter 2'), r2),
      {
        id: 'F1',
        label: L('Lực kế 1 kéo vòng (tính)', 'Pull of meter 1 (worked out)'),
        value: F1,
        unit: 'N',
        check: check.F1,
      },
      {
        id: 'F2',
        label: L('Lực kế 2 kéo vòng (tính)', 'Pull of meter 2 (worked out)'),
        value: F2,
        unit: 'N',
        check: check.F2,
      },
    ],
    steps: [
      {
        text: L(
          'Vòng đứng yên ở O nên lực của hai lực kế và lực của dây cao su cân bằng nhau. Chiếu lên phương ngang và phương thẳng đứng:',
          'The ring stays on O, so the pulls of the two meters and of the cord balance. Along the horizontal and the vertical:',
        ),
        tex: `F_1\\sin\\alpha_1 = F_2\\sin\\alpha_2,\\qquad F_1\\cos\\alpha_1 + F_2\\cos\\alpha_2 = F_c`,
      },
      {
        text: L('Giải ra lực của mỗi lực kế:', 'This gives the pull of each meter:'),
        tex: `F_1 = \\frac{F_c\\sin\\alpha_2}{\\sin(\\alpha_1+\\alpha_2)} = \\frac{${n(q.Fc)}\\sin ${a2}}{\\sin ${both}} = ${Q(F1, 'N')},\\quad F_2 = \\frac{F_c\\sin\\alpha_1}{\\sin(\\alpha_1+\\alpha_2)} = ${Q(F2, 'N')}`,
      },
      {
        text: L(
          'Lực kế chỉ tới vạch gần nhất (độ chia nhỏ nhất δ). Đọc hai lực kế, rồi đọc một lực kế kéo thay cho cả hai:',
          'A meter shows the nearest mark (smallest division δ). Read the two meters, then the single one that pulls in their place:',
        ),
        tex: `\\delta = ${Q(q.div, 'N')}:\\quad r_1 = ${read(r1)}\\,\\text{N},\\quad r_2 = ${read(r2)}\\,\\text{N},\\quad r = ${read(r)}\\,\\text{N}`,
      },
      {
        text: L(
          'Dựng hình bình hành từ hai số chỉ, đường chéo là hợp lực:',
          'Build the parallelogram from the two readings; its diagonal is the resultant:',
        ),
        tex: `R' = \\sqrt{r_1^2 + r_2^2 + 2r_1r_2\\cos(\\alpha_1+\\alpha_2)} = \\sqrt{${read(r1)}^2 + ${read(r2)}^2 + 2\\cdot ${read(r1)}\\cdot ${read(r2)}\\cdot\\cos ${both}} = ${read(R)}\\,\\text{N}`,
      },
      {
        text: L(
          'So với một lực kế: lệch nhau không quá phần do độ chia, nên một lực kế thay được hai lực kế.',
          'Against the single meter: the gap is within what the divisions allow, so one meter can replace the two.',
        ),
        tex: `|R' - r| = ${read(Math.abs(difference))}\\,\\text{N} \\le 1{${locale === 'vi' ? ',' : '.'}}5\\,\\delta = ${Q(bound, 'N')}`,
      },
    ],
    notes: [
      L(
        `Cộng thẳng hai lực kéo được F₁ + F₂ = ${fmtAnswer('vi', { value: F1 + F2, unit: 'N' })}, lớn hơn hợp lực: hai lực kéo không cùng hướng.`,
        `Simply adding the two pulls gives F₁ + F₂ = ${fmtAnswer('en', { value: F1 + F2, unit: 'N' })}, more than the resultant: they do not point the same way.`,
      ),
      L(
        'Mỗi số chỉ lệch không quá nửa độ chia; có ba số chỉ nên hai kết quả lệch nhau không quá 1,5 độ chia.',
        'Each reading is off by at most half a division; there are three readings, so the two results differ by at most 1.5 divisions.',
      ),
    ],
  };
}

// The practical lesson's name and pages come from the table of contents, not from reading it.
const PRACTICAL = {
  ...sgk10(22),
  citation: `${sgk10(22).citation} (mới lấy tên bài và số trang từ mục lục, chưa đối chiếu nội dung với sách)`,
  en: `${sgk10(22).citation} (lesson title and pages from the table of contents only, not yet checked against the book)`,
};

function card(p: Params): ScienceCardData {
  const verdicts = solve(p, 'vi')
    .answers.filter((answer) => answer.check !== undefined)
    .map((answer) => compareCheck(answer.value, answer.check ?? Number.NaN));
  const deviation = Math.max(...verdicts.map((verdict) => verdict.deviation));
  return {
    title: TITLE,
    model: L(
      'Một vòng nhỏ đứng yên trên mốc O của bảng thẳng đứng: dây cao su kéo xuống, hai lực kế kéo chếch lên hai bên; sau đó một lực kế kéo thay cho cả hai.',
      'A small ring rests on the mark O of an upright board: a rubber cord pulls it down and two force meters pull it up to both sides; then one meter pulls in place of the two.',
    ),
    equations: [
      {
        tex: '\\vec{F}_1 + \\vec{F}_2 + \\vec{F}_c = \\vec{0}',
        label: L('Vòng cân bằng', 'The ring balances'),
      },
      {
        tex: 'F_1 = \\dfrac{F_c\\sin\\alpha_2}{\\sin(\\alpha_1+\\alpha_2)},\\quad F_2 = \\dfrac{F_c\\sin\\alpha_1}{\\sin(\\alpha_1+\\alpha_2)}',
        label: L('Lực của mỗi lực kế', 'Pull of each meter'),
      },
      {
        tex: "R' = \\sqrt{r_1^2 + r_2^2 + 2r_1r_2\\cos(\\alpha_1+\\alpha_2)}",
        label: L('Hình bình hành dựng từ hai số chỉ', 'Parallelogram built from the readings'),
      },
      {
        tex: "|R' - r| \\le \\tfrac{3}{2}\\,\\delta",
        label: L('Độ lệch do độ chia δ', 'Gap due to the division δ'),
      },
    ],
    assumptions: [
      L(
        'Bỏ qua trọng lượng của vòng, dây và lực kế (chúng treo trên bảng thẳng đứng), ma sát của kim và sai số khi đọc góc.',
        'The weights of the ring, the strings and the meters (they hang on an upright board), the friction of the pointer and errors in reading the angles are left out.',
      ),
      L(
        'Số chỉ là lực tính được, làm tròn tới vạch gần nhất; không thêm sai số ngẫu nhiên như khi đo thật.',
        'A reading is the computed force rounded to the nearest mark; no random error is added, unlike a real measurement.',
      ),
      L(
        `Lực kéo của dây cao su, các góc, độ chia, giới hạn đo ${String(RING_METER.range)} N và lò xo ${String(RING_METER.stiffness)} N/m của lực kế là giá trị minh họa, đang chờ giáo viên duyệt.`,
        `The pull of the cord, the angles, the divisions, the ${String(RING_METER.range)} N range and the ${String(RING_METER.stiffness)} N/m spring of the meters are illustrative values, pending teacher review.`,
      ),
      ringInput(p).two
        ? L(
            `Khi chạy, hai lực kế khép dần tới góc ${String(RING_ANGLE.min)}° rồi mở ra về đúng góc bạn đặt, đủ chậm để vòng luôn cân bằng ở O. Đây là cách khảo sát, không phải bài toán chuyển động.`,
            `In a run the two meters swing in to ${String(RING_ANGLE.min)}° and out again to the angles you set, slowly enough for the ring to balance on O at every moment. This is a way to explore, not a problem about motion.`,
          )
        : L(
            'Một lực kế: khi chạy không có gì thay đổi, vòng đứng yên ở O.',
            'One meter: nothing changes in a run, the ring rests on O.',
          ),
    ],
    validity: L(
      'Các dây cùng nằm trong mặt phẳng của bảng và vòng đứng yên ở O. Chỉ là phần hai lực đồng quy của bài thực hành, chưa có phần hai lực song song.',
      'All strings lie in the plane of the board and the ring rests on O. Only the part of the practical with two concurrent forces, not the one with parallel forces.',
    ),
    confidence: verdicts.every((verdict) => verdict.agrees) ? 'exact' : 'approx',
    confidenceNote: L(
      `Lực của hai lực kế khớp với cách giải hệ phương trình chiếu; hợp lực khớp với cách cộng theo hai trục (độ lệch lớn nhất ${formatDeviation('vi', deviation)}).`,
      `The pulls of the meters agree with solving the balance along two axes; the resultant agrees with adding components (largest deviation ${formatDeviation('en', deviation)}).`,
    ),
    method: L(
      'Quy tắc sin trong tam giác lực, kiểm lại bằng quy tắc Cramer cho hai phương trình chiếu. Khi chạy với hai lực kế, app tính lại các lực và số chỉ theo góc của từng thời điểm; lời giải dùng góc bạn đặt.',
      'Sine rule in the triangle of forces, checked with Cramer’s rule on the two component equations. In a run with two meters the app works out the forces and the readings again for the angles of every moment; the solution uses the angles you set.',
    ),
    sources: [PRACTICAL, sgk10(13), SRC.halliday],
    userIntervened: false,
    reviewStatus: 'pending',
  };
}

function validate(p: Params) {
  const choice = rangeErrors(
    ringMeters.params.filter((d) => d.kind === 'choice'),
    p,
  );
  if (choice.length > 0) return choice;
  const q = ringInput(p);
  const deg = (a: number) => (a * 180) / Math.PI;
  const slack = 1e-9;
  if (
    ![q.a1, q.a2].every((a) => deg(a) >= RING_ANGLE.min - slack && deg(a) <= RING_ANGLE.max + slack)
  )
    return [
      L(
        `Hãy đặt góc của mỗi lực kế từ ${String(RING_ANGLE.min)}° tới ${String(RING_ANGLE.max)}°.`,
        `Set each meter’s angle between ${String(RING_ANGLE.min)}° and ${String(RING_ANGLE.max)}°.`,
      ),
    ];
  if (!(q.Fc > 0))
    return [
      L(
        'Dây cao su phải căng: lực kéo lớn hơn 0.',
        'The cord must be stretched: its pull is above 0.',
      ),
    ];
  const { F1, F2 } = meterForces(q);
  if (Math.max(F1, F2, q.Fc) > RING_METER.range)
    return [
      L(
        `Lực vượt quá giới hạn đo ${String(RING_METER.range)} N của lực kế. Hãy giảm lực kéo của dây cao su hoặc giảm góc.`,
        `The force is beyond the ${String(RING_METER.range)} N range of the meter. Lower the pull of the cord or the angles.`,
      ),
    ];
  return [];
}

const readingSeries = (
  id: 'r1' | 'r2' | 'r',
  label: GraphDef['title'],
  two: boolean,
): GraphDef['series'][number] => ({
  id,
  label,
  value: (state, p) => readings(ringNow(state, ringInput(p)))[id],
  when: (p) => ringInput(p).two === two,
});

const graphs: GraphDef[] = [
  {
    id: 'readings',
    title: L('Số chỉ của lực kế theo thời gian', 'Meter readings over time'),
    yLabel: L('Số chỉ (N)', 'Reading (N)'),
    series: [
      readingSeries('r1', L('Lực kế 1', 'Meter 1'), true),
      readingSeries('r2', L('Lực kế 2', 'Meter 2'), true),
      readingSeries('r', L('Một lực kế', 'Single meter'), false),
    ],
  },
];

const angleParam = (n: 1 | 2): ParamDef => ({
  key: `a${String(n)}`,
  label: L(
    `Góc của lực kế ${String(n)} so với phương của dây cao su`,
    `Angle of meter ${String(n)} from the line of the cord`,
  ),
  symbol: `\\alpha_${String(n)}`,
  kind: 'number',
  dim: DIM.none,
  unit: 'deg',
  min: RING_ANGLE.min,
  max: RING_ANGLE.max,
  step: 1,
});

export const ringMeters: PhysicsScene = {
  id: 'ringMeters',
  title: TITLE,
  required: [],
  engineId: 'phys.ringMeters',
  usesGravity: false,
  params: [
    {
      key: 'pull',
      label: L('Vòng được kéo bởi', 'The ring is pulled by'),
      symbol: '',
      kind: 'choice',
      choices: [
        { value: 2, label: L('Hai lực kế', 'Two meters') },
        { value: 1, label: L('Một lực kế', 'One meter') },
      ],
    },
    angleParam(1),
    angleParam(2),
    {
      key: 'Fc',
      label: L('Lực kéo của dây cao su', 'Pull of the rubber cord'),
      symbol: 'F_c',
      kind: 'number',
      dim: DIM.force,
      unit: 'N',
      min: 2,
      max: 5,
      step: 0.5,
    },
    {
      key: 'div',
      label: L('Độ chia nhỏ nhất của lực kế', 'Smallest division of the meters'),
      symbol: '\\delta',
      kind: 'choice',
      choices: RING_METER.divisions.map((div) => ({
        value: div,
        label: L(`${String(div).replace('.', ',')} N`, `${String(div)} N`),
      })),
    },
  ],
  defaults: { ...RING_METERS_DEFAULTS },
  validate,
  view3d: RingMeters3DView,
  scienceCard: card,
  solve,
  graphs,
  bodies: [handle(-1), handle(1), ring],
  view: () => ({ xMin: -0.85, xMax: 0.85, yMin: -0.36, yMax: 0.92 }),
  draw: drawRingMeters,
};
