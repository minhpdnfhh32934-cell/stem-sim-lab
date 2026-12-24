import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import { formatDeviation } from '@/app/sim/numbers';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { L, gravityParam, massParam, signErrors } from '@/physics/common/scene-helpers';
import { SRC, sgk10 } from '@/physics/common/sources';
import { texNum, texQty } from '@/physics/common/tex';
import { compareCheck } from '@/physics/tolerance';
import type { Answer, GraphDef, Params, PhysicsScene, Solution } from '@/physics/types';
import { PS } from '@/physics/projectile/engine';
import { checkFallMarker, fallMarkerInput, solveFallMarker } from './model';
import { drawFallMarker } from './draw';
import {
  FALL_MARKER_BAND_WIDTH,
  FALL_MARKER_DEFAULTS,
  FALL_MARKER_HEIGHT,
  fallMarkerDrawRadius,
} from './variants';

const TITLE = L('Quả tạ qua vạch màu', 'A shot past a marker');
const FallMarker3DView = lazy(() => import('./View3D'));
const gOf = (p: Params) => p.g ?? FALL_MARKER_DEFAULTS.g;
const sOf = (p: Params) => p.s ?? FALL_MARKER_DEFAULTS.s;

function exactFallMarkerState(p: Params, time: number): Float64Array {
  const g = gOf(p);
  const landingTime = Math.sqrt((2 * FALL_MARKER_HEIGHT) / g);
  const roundoff = 1e-9 * landingTime;
  if (time >= landingTime - roundoff)
    return new Float64Array([0, 0, 0, -Math.sqrt(2 * g * FALL_MARKER_HEIGHT), 0, -g, 1]);
  const t = Math.max(0, time);
  return new Float64Array([0, FALL_MARKER_HEIGHT - 0.5 * g * t * t, 0, -g * t, 0, -g, 0]);
}

function answers(p: Params): {
  result: ReturnType<typeof solveFallMarker>;
  check: NonNullable<ReturnType<typeof checkFallMarker>>;
} {
  const input = fallMarkerInput(sOf(p), gOf(p));
  const result = solveFallMarker(input);
  const check = checkFallMarker(input);
  if (!check) throw new Error('DOPRI5 could not check the fall-marker input');
  return { result, check };
}

function solve(p: Params, locale: Locale): Solution {
  const { result, check } = answers(p);
  const n = (v: number) => texNum(locale, v);
  const q = (v: number, unit: string) => texQty(locale, v, unit);
  const comparison: Answer = {
    id: 'time_gap',
    label: L(
      'Thời gian đoạn dưới trừ đoạn trên',
      'Time for the lower segment minus the upper segment',
    ),
    value: result.timeGap,
    unit: 's',
    check: check.tSecond - check.tFirst,
  };
  const even = Math.abs(result.timeGap) < 1e-9;
  const longer: Answer = {
    id: 'longer_part',
    label: even
      ? L('Hai đoạn lâu bằng nhau, chênh lệch', 'Both parts take the same time; difference')
      : result.timeGap < 0
        ? L('Đoạn trên vạch lâu hơn', 'The part above the line takes longer by')
        : L('Đoạn dưới vạch lâu hơn', 'The part below the line takes longer by'),
    value: Math.abs(result.timeGap),
    unit: 's',
    check: Math.abs(check.tSecond - check.tFirst),
  };
  const endpointSteps =
    result.tFirst === 0
      ? [
          {
            text: L(
              'Vì vạch ở đúng điểm thả nên thời gian đến vạch bằng 0:',
              'The marker is at the release point, so the time to the marker is zero:',
            ),
            tex: `s = 0 \u21d2 t_1 = ${q(0, 's')}`,
          },
        ]
      : result.tSecond === 0
        ? [
            {
              text: L(
                'Vì vạch ở đúng mặt đất nên không còn đoạn rơi phía dưới:',
                'The marker is at ground level, so there is no lower fall interval:',
              ),
              tex: `s = H \u21d2 t_2 = ${q(0, 's')}`,
            },
          ]
        : [];
  return {
    answers: [
      {
        id: 'tFirst',
        label: L('Thời gian rơi đến vạch', 'Time to the marker'),
        value: result.tFirst,
        unit: 's',
        check: check.tFirst,
      },
      {
        id: 'tSecond',
        label: L('Thời gian rơi từ vạch đến đất', 'Time from the marker to the ground'),
        value: result.tSecond,
        unit: 's',
        check: check.tSecond,
      },
      comparison,
      longer,
      {
        id: 'speed_at_marker',
        label: L('Tốc độ lúc qua vạch', 'Speed at the marker'),
        value: result.speedAtMarker,
        unit: 'm/s',
        check: check.speedAtMarker,
      },
    ],
    steps: [
      {
        text: L(
          'Đoạn trên bắt đầu từ nghỉ và dài s; đoạn dưới bắt đầu ở tốc độ vạch và dài H − s. So sánh hai thời gian theo các công thức rơi tự do:',
          'The upper segment starts from rest and has length s; the lower segment starts at the marker speed and has length H − s. Compare their free-fall times:',
        ),
        tex: `t_1 = \\sqrt{\\frac{2s}{g}} = \\sqrt{\\frac{2\\cdot ${n(sOf(p))}}{${n(gOf(p))}}} = ${q(result.tFirst, 's')},\\quad t_2 = \\sqrt{\\frac{2H}{g}} - \\sqrt{\\frac{2s}{g}} = ${q(result.tSecond, 's')}`,
      },
      ...endpointSteps,
      {
        text: L(
          'Hiệu có dấu cho biết đoạn nào lâu hơn: giá trị dương nghĩa là đoạn dưới lâu hơn; âm nghĩa là đoạn trên lâu hơn.',
          'The signed difference shows which segment takes longer: positive means the lower segment; negative means the upper segment.',
        ),
        // No rounded numbers here: 0,5048 − 0,5048 would not make the result shown.
        tex: `\\Delta t = t_2 - t_1 = \\sqrt{\\frac{2}{g}}\\,\\left(\\sqrt{H} - 2\\sqrt{s}\\right) = ${q(result.timeGap, 's')}`,
      },
      {
        text: L(
          'Tốc độ tại vạch chỉ phụ thuộc quãng đường rơi s:',
          'The speed at the marker depends on the fallen distance s:',
        ),
        tex: `v_s = \\sqrt{2gs} = \\sqrt{2\\cdot ${n(gOf(p))}\\cdot ${n(sOf(p))}} = ${q(result.speedAtMarker, 'm/s')}`,
      },
    ],
    notes:
      result.tFirst === 0
        ? [
            L(
              'Vạch ở điểm thả nên quả tạ bắt đầu ngay tại vạch; không có lần đi qua vạch sau khi thả.',
              'The marker is at release, so the shot starts at the marker and does not cross it after release.',
            ),
          ]
        : result.tSecond === 0
          ? [
              L(
                'Vạch ở mặt đất nên lần qua vạch trùng với lúc chạm đất; không có đoạn rơi riêng phía dưới.',
                'The marker is at ground level, so crossing it coincides with landing; there is no separate lower fall interval.',
              ),
            ]
          : [
              L(
                'Vạch nằm giữa điểm thả và mặt đất; hai khoảng thời gian được đo từ điểm thả đến vạch và từ vạch đến đất.',
                'The marker lies between release and the ground; the intervals run from release to the marker and from the marker to the ground.',
              ),
            ],
  };
}

function scienceCard(p: Params): ScienceCardData {
  const { result, check } = answers(p);
  const verdicts = [
    compareCheck(result.tFirst, check.tFirst),
    compareCheck(result.tSecond, check.tSecond),
    compareCheck(result.timeGap, check.tSecond - check.tFirst),
    compareCheck(result.speedAtMarker, check.speedAtMarker),
  ];
  const agreed = verdicts.every((verdict) => verdict.agrees);
  const deviation = Math.max(
    0,
    ...verdicts.filter((verdict) => verdict.relative).map((verdict) => verdict.deviation),
  );
  const boundary = sOf(p) === 0 || sOf(p) === FALL_MARKER_HEIGHT;
  return {
    title: TITLE,
    model: L(
      'Một quả tạ thép được thả nghỉ từ độ cao H; s là quãng đường rơi đến vạch sơn trên tháp. Quả tạ được mô hình hóa là chất điểm.',
      'A steel shot is released from rest at height H; s is the distance fallen to a painted marker on the tower. The shot is modeled as a point mass.',
    ),
    equations: [
      { tex: 't_1 = \\sqrt{\\frac{2s}{g}}' },
      { tex: 't_2 = \\sqrt{\\frac{2H}{g}} - \\sqrt{\\frac{2s}{g}}' },
      { tex: '\\Delta t = t_2 - t_1, \\qquad v_s = \\sqrt{2gs}' },
    ],
    assumptions: [
      L(
        'Thả từ nghỉ, rơi thẳng đứng trong trọng trường đều và bỏ qua lực cản không khí.',
        'The shot is released from rest, falls vertically in a uniform gravitational field, and air resistance is neglected.',
      ),
      L(
        'Khối lượng không làm đổi kết quả trong mô hình không có lực cản.',
        'Mass does not change the result in this no-drag model.',
      ),
      L(
        'Vạch sơn và quả tạ trong hình được phóng lớn để dễ nhìn; kích thước hình không tham gia phép tính.',
        'The painted marker and shot are enlarged in the picture for visibility; their drawn sizes do not enter the calculation.',
      ),
    ],
    validity: L(
      'Mô hình chất điểm phù hợp khi kích thước vật nhỏ so với H và không khí không làm đổi đáng kể chuyển động.',
      'The point-mass model is suitable when the object is small compared with H and air does not significantly change its motion.',
    ),
    confidence: agreed ? 'exact' : 'approx',
    confidenceNote: boundary
      ? L(
          'Hai đầu mút được xử lý trực tiếp từ công thức; không chia cho 0 và không tích phân qua hai sự kiện trùng nhau.',
          'The endpoints are evaluated directly from the formulas; there is no division by zero or integration through coincident events.',
        )
      : L(
          `Thời gian và tốc độ khớp với tích phân DOPRI5 độc lập (độ lệch tương đối ${formatDeviation('vi', deviation)}).`,
          `The times and speed agree with an independent DOPRI5 integration (relative deviation ${formatDeviation('en', deviation)}).`,
        ),
    method: L(
      'Nghiệm đóng cho gia tốc không đổi; DOPRI5 kiểm tra hai sự kiện qua vạch và chạm đất.',
      'Closed form for constant acceleration; DOPRI5 checks the marker-crossing and ground-impact events.',
    ),
    sources: [sgk10(10), SRC.halliday, SRC.hairer],
    userIntervened: false,
    reviewStatus: 'pending',
  };
}

const fallDistance = (state: Float64Array) =>
  FALL_MARKER_HEIGHT - (state[PS.y] ?? FALL_MARKER_HEIGHT);
const speed = (state: Float64Array) => Math.abs(state[PS.vy] ?? 0);
const sphereRadius = (p: Params) => fallMarkerDrawRadius(p.m ?? FALL_MARKER_DEFAULTS.m);

const graphs: GraphDef[] = [
  {
    id: 'distance',
    title: L('Quãng đường rơi theo thời gian', 'Distance fallen vs time'),
    yLabel: L('Quãng đường (m)', 'Distance (m)'),
    series: [
      {
        id: 's',
        label: L('Quãng đường rơi', 'Distance fallen'),
        value: (state) => fallDistance(state),
      },
    ],
  },
  {
    id: 'speed',
    title: L('Tốc độ theo thời gian', 'Speed vs time'),
    yLabel: L('Tốc độ (m/s)', 'Speed (m/s)'),
    series: [{ id: 'v', label: L('Tốc độ', 'Speed'), value: (state) => speed(state) }],
  },
];

export const fallMarker: PhysicsScene = {
  id: 'fallMarker',
  engineId: 'phys.projectile',
  exactState: exactFallMarkerState,
  title: TITLE,
  params: [
    {
      key: 's',
      label: L('Quãng đường rơi đến vạch', 'Distance fallen to the marker'),
      symbol: 's',
      kind: 'number',
      dim: DIM.length,
      unit: 'm',
      min: 0,
      max: FALL_MARKER_HEIGHT,
      step: 0.05,
    },
    massParam(),
    gravityParam,
  ],
  required: ['s'],
  defaults: FALL_MARKER_DEFAULTS,
  usesGravity: true,
  suggestedSpeed: () => 0.25,
  view3d: FallMarker3DView,
  engineParams: (p) => ({
    v0: 0,
    angle: 0,
    h0: FALL_MARKER_HEIGHT,
    g: gOf(p),
  }),
  validate: (p) => [
    ...signErrors(fallMarker.params, p, ['m', 'g']),
    ...(sOf(p) >= 0 && sOf(p) <= FALL_MARKER_HEIGHT
      ? []
      : [
          L(
            'Vạch phải nằm từ điểm thả đến mặt đất (0 ≤ s ≤ H).',
            'The marker must lie between release and the ground (0 ≤ s ≤ H).',
          ),
        ]),
  ],
  scienceCard,
  solve,
  graphs,
  bodies: [
    {
      id: 'ball',
      label: L('Quả tạ thép', 'Steel shot'),
      position: (state, p) => ({
        x: 0,
        y: Math.max(0, state[PS.y] ?? FALL_MARKER_HEIGHT) + sphereRadius(p),
      }),
      radius: (p) => sphereRadius(p),
      draggable: false,
      properties: (state, p) => [
        {
          label: L('Quãng đường rơi', 'Distance fallen'),
          symbol: 's',
          value: fallDistance(state),
          unit: 'm',
        },
        {
          label:
            (state[PS.landed] ?? 0) > 0.5
              ? L('Tốc độ lúc chạm đất', 'Speed at landing')
              : L('Tốc độ', 'Speed'),
          symbol: 'v',
          value: speed(state),
          unit: 'm/s',
        },
        {
          label: L('Khối lượng', 'Mass'),
          symbol: 'm',
          value: p.m ?? FALL_MARKER_DEFAULTS.m,
          unit: 'kg',
        },
      ],
    },
    {
      id: 'marker',
      label: L('Vạch sơn', 'Painted marker'),
      position: (_state, p) => ({ x: -0.65, y: FALL_MARKER_HEIGHT - sOf(p) }),
      radius: () => FALL_MARKER_BAND_WIDTH,
      draggable: true,
      // To the slider's own steps of 5 cm.
      dragTo: (_x, y) => {
        const s = Math.round((FALL_MARKER_HEIGHT - y) * 20) / 20;
        return { s: Math.max(0, Math.min(FALL_MARKER_HEIGHT, s)) };
      },
      properties: (_state, p) => [
        {
          label: L('Quãng đường rơi đến vạch', 'Distance fallen to the marker'),
          symbol: 's',
          value: sOf(p),
          unit: 'm',
        },
      ],
    },
  ],
  trail: (state, p) => [
    { x: 0, y: Math.max(0, state[PS.y] ?? FALL_MARKER_HEIGHT) + sphereRadius(p) },
  ],
  view: (p) => ({
    xMin: -2.05,
    xMax: 2.05,
    yMin: -0.35,
    yMax: FALL_MARKER_HEIGHT + 2 * sphereRadius(p) + 0.9,
  }),
  draw: drawFallMarker,
};
