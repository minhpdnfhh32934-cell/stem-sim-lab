import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import { formatDeviation } from '@/app/sim/numbers';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { L, gravityParam, massParam, relDiff } from '@/physics/common/scene-helpers';
import { SRC, sgk10 } from '@/physics/common/sources';
import { texNum, texQty } from '@/physics/common/tex';
import { CHECK_TOL } from '@/physics/tolerance';
import type { Answer, GraphDef, Params, PhysicsScene, Solution } from '@/physics/types';
import { PS } from '@/physics/projectile/engine';
import { checkFallMarker, fallMarkerInput, solveFallMarker } from './model';
import { drawFallMarker } from './draw';
import { FALL_MARKER_DEFAULTS, FALL_MARKER_DRAW_RADIUS, FALL_MARKER_HEIGHT } from './variants';

const TITLE = L('Quả bóng qua vạch màu', 'A ball passing the painted marker');
const FallMarker3DView = lazy(() => import('./View3D'));
const gOf = (p: Params) => p.g ?? FALL_MARKER_DEFAULTS.g;
const sOf = (p: Params) => p.s ?? FALL_MARKER_DEFAULTS.s;

function answers(p: Params): {
  result: ReturnType<typeof solveFallMarker>;
  check: ReturnType<typeof checkFallMarker>;
} {
  const result = solveFallMarker(fallMarkerInput(sOf(p), gOf(p)));
  return { result, check: checkFallMarker(fallMarkerInput(sOf(p), gOf(p))) };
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
    check: check ? check.tSecond - check.tFirst : result.timeGap,
  };
  return {
    answers: [
      {
        id: 'tFirst',
        label: L('Thời gian rơi đến vạch', 'Time to the marker'),
        value: result.tFirst,
        unit: 's',
        check: check?.tFirst ?? result.tFirst,
      },
      {
        id: 'tSecond',
        label: L('Thời gian rơi từ vạch đến đất', 'Time from the marker to the ground'),
        value: result.tSecond,
        unit: 's',
        check: check?.tSecond ?? result.tSecond,
      },
      comparison,
      {
        id: 'speed_at_marker',
        label: L('Tốc độ lúc qua vạch', 'Speed at the marker'),
        value: result.speedAtMarker,
        unit: 'm/s',
        check: check?.speedAtMarker ?? result.speedAtMarker,
      },
    ],
    steps: [
      {
        text: L(
          'Đoạn trên bắt đầu từ nghỉ và dài s; đoạn dưới bắt đầu ở tốc độ vạch và dài H − s. So sánh hai thời gian theo các công thức rơi tự do:',
          'The upper segment starts from rest and has length s; the lower segment starts at the marker speed and has length H − s. Compare their free-fall times:',
        ),
        tex: `t_1 = \\sqrt{\\frac{2s}{g}} = \\sqrt{\\frac{2\\cdot ${n(sOf(p))}}{${n(gOf(p))}}} = ${q(result.tFirst, 's')},\\quad t_2 = \\sqrt{\\frac{2(H-s)}{g}} = ${q(result.tSecond, 's')}`,
      },
      {
        text: L(
          'Hiệu có dấu cho biết đoạn nào lâu hơn: giá trị dương nghĩa là đoạn dưới lâu hơn; âm nghĩa là đoạn trên lâu hơn.',
          'The signed difference shows which segment takes longer: positive means the lower segment; negative means the upper segment.',
        ),
        tex: `\\Delta t = t_2 - t_1 = ${n(result.tSecond)} - ${n(result.tFirst)} = ${q(result.timeGap, 's')}`,
      },
      {
        text: L(
          'Tốc độ tại vạch chỉ phụ thuộc quãng đường rơi s:',
          'The speed at the marker depends on the fallen distance s:',
        ),
        tex: `v_s = \\sqrt{2gs} = \\sqrt{2\\cdot ${n(gOf(p))}\\cdot ${n(sOf(p))}} = ${q(result.speedAtMarker, 'm/s')}`,
      },
    ],
    notes: [
      L(
        'Tại s = 0, vạch ở điểm thả nên đoạn đầu và tốc độ tại vạch bằng 0. Tại s = H, vạch ở mặt đất nên đoạn sau bằng 0.',
        'At s = 0 the marker is at release, so the first interval and marker speed are zero. At s = H the marker is at the ground, so the second interval is zero.',
      ),
    ],
  };
}

function scienceCard(p: Params): ScienceCardData {
  const { result, check } = answers(p);
  const deviation = check
    ? Math.max(
        relDiff(result.tFirst, check.tFirst),
        relDiff(result.tSecond, check.tSecond),
        relDiff(result.speedAtMarker, check.speedAtMarker),
      )
    : 0;
  const agreed = deviation <= CHECK_TOL;
  const boundary = check === null;
  return {
    title: TITLE,
    model: L(
      'Một quả cầu được thả nghỉ từ độ cao H; s là quãng đường rơi đến vạch sơn trên tháp. Cầu được mô hình hóa là chất điểm.',
      'A sphere is released from rest at height H; s is the distance fallen to a painted marker on the tower. The sphere is modeled as a point mass.',
    ),
    equations: [
      { tex: 't_1 = \\sqrt{\\frac{2s}{g}}' },
      { tex: 't_2 = \\sqrt{\\frac{2(H-s)}{g}}' },
      { tex: '\\Delta t = t_2 - t_1, \\qquad v_s = \\sqrt{2gs}' },
    ],
    assumptions: [
      L(
        'Thả từ nghỉ, rơi thẳng đứng trong trọng trường đều và bỏ qua lực cản không khí.',
        'The sphere is released from rest, falls vertically in a uniform gravitational field, and air resistance is neglected.',
      ),
      L(
        'Khối lượng không làm đổi kết quả trong mô hình không có lực cản.',
        'Mass does not change the result in this no-drag model.',
      ),
      L(
        'Vạch sơn và quả cầu trong hình được phóng lớn để dễ nhìn; kích thước hình không tham gia phép tính.',
        'The painted marker and sphere are enlarged in the picture for visibility; their drawn sizes do not enter the calculation.',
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
      step: 0.1,
    },
    massParam(),
    gravityParam,
  ],
  required: ['s'],
  defaults: FALL_MARKER_DEFAULTS,
  usesGravity: true,
  suggestedSpeed: () => 0.25,
  view3d: FallMarker3DView,
  engineParams: (p) => ({ v0: 0, angle: 0, h0: FALL_MARKER_HEIGHT, g: gOf(p) }),
  validate: (p) =>
    sOf(p) >= 0 && sOf(p) <= FALL_MARKER_HEIGHT
      ? []
      : [
          L(
            'Vạch phải nằm từ điểm thả đến mặt đất (0 ≤ s ≤ H).',
            'The marker must lie between release and the ground (0 ≤ s ≤ H).',
          ),
        ],
  scienceCard,
  solve,
  graphs,
  bodies: [
    {
      id: 'ball',
      label: L('Quả cầu thép', 'Steel sphere'),
      position: (state) => ({
        x: 0,
        y: (state[PS.y] ?? FALL_MARKER_HEIGHT) + FALL_MARKER_DRAW_RADIUS,
      }),
      radius: () => FALL_MARKER_DRAW_RADIUS,
      draggable: false,
      properties: (state, p) => [
        {
          label: L('Quãng đường rơi', 'Distance fallen'),
          symbol: 's',
          value: fallDistance(state),
          unit: 'm',
        },
        { label: L('Tốc độ', 'Speed'), symbol: 'v', value: speed(state), unit: 'm/s' },
        {
          label: L('Khối lượng', 'Mass'),
          symbol: 'm',
          value: p.m ?? FALL_MARKER_DEFAULTS.m,
          unit: 'kg',
        },
      ],
    },
  ],
  view: () => ({ xMin: -2.05, xMax: 2.05, yMin: -0.35, yMax: FALL_MARKER_HEIGHT + 1.15 }),
  draw: drawFallMarker,
};
