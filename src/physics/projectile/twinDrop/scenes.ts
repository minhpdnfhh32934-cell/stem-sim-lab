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
import { checkTwinDrop, solveTwinDrop, type TwinDropInput } from './model';
import { drawTwinDrop } from './draw';
import {
  TWIN_DROP_DEFAULTS,
  TWIN_DROP_MAX_HEIGHT,
  TWIN_DROP_MIN_HEIGHT,
  twinDropDrawRadius,
} from './variants';

const TITLE = L('Hai quả cầu rơi cùng lúc', 'Two spheres dropped together');
const TwinDrop3DView = lazy(() => import('./View3D'));
const input = (p: Params): TwinDropInput => ({
  hA: p.hA ?? TWIN_DROP_DEFAULTS.hA,
  hB: p.hB ?? TWIN_DROP_DEFAULTS.hB,
  mA: p.mA ?? TWIN_DROP_DEFAULTS.mA,
  mB: p.mB ?? TWIN_DROP_DEFAULTS.mB,
  g: p.g ?? TWIN_DROP_DEFAULTS.g,
});

function measured(p: Params) {
  const values = input(p);
  return { result: solveTwinDrop(values), check: checkTwinDrop(values) };
}

function solve(p: Params, locale: Locale): Solution {
  const { result, check } = measured(p);
  const n = (v: number) => texNum(locale, v);
  const q = (v: number, unit: string) => texQty(locale, v, unit);
  const gap: Answer = {
    id: 'arrival_gap',
    label: L('Độ chênh thời điểm chạm đất', 'Difference in landing times'),
    value: result.arrivalGap,
    unit: 's',
    check: p.hA === p.hB ? 0 : Math.abs(check.tA - check.tB),
  };
  return {
    answers: [
      {
        id: 'tA',
        label: L('Thời gian quả A chạm đất', 'Landing time of sphere A'),
        value: result.tA,
        unit: 's',
        check: check.tA,
      },
      {
        id: 'tB',
        label: L('Thời gian quả B chạm đất', 'Landing time of sphere B'),
        value: result.tB,
        unit: 's',
        check: check.tB,
      },
      gap,
      {
        id: 'vA',
        label: L('Tốc độ quả A khi chạm đất', 'Impact speed of sphere A'),
        value: result.impactSpeedA,
        unit: 'm/s',
        check: check.impactSpeedA,
      },
      {
        id: 'vB',
        label: L('Tốc độ quả B khi chạm đất', 'Impact speed of sphere B'),
        value: result.impactSpeedB,
        unit: 'm/s',
        check: check.impactSpeedB,
      },
    ],
    steps: [
      {
        text: L(
          'Cả hai quả được thả từ nghỉ và cùng chịu gia tốc g. Tính thời gian riêng từ độ cao của từng quả:',
          'Both spheres are released from rest and have the same gravitational acceleration g. Find each landing time from its height:',
        ),
        tex: `t_A = \\sqrt{\\frac{2h_A}{g}} = \\sqrt{\\frac{2\\cdot ${n(input(p).hA)}}{${n(input(p).g)}}} = ${q(result.tA, 's')},\\quad t_B = \\sqrt{\\frac{2h_B}{g}} = \\sqrt{\\frac{2\\cdot ${n(input(p).hB)}}{${n(input(p).g)}}} = ${q(result.tB, 's')}`,
      },
      {
        text: L('Vì vậy độ chênh thời điểm chạm đất là:', 'The difference in landing times is:'),
        tex: `\\Delta t = |t_A - t_B| = |${n(result.tA)} - ${n(result.tB)}| = ${q(result.arrivalGap, 's')}`,
      },
      {
        text: L(
          'Khối lượng không xuất hiện trong các công thức: khi bỏ qua không khí, quả nặng hơn không chạm đất trước chỉ vì nặng hơn.',
          'Mass does not appear in these equations: with air resistance neglected, the heavier sphere does not land first just because it is heavier.',
        ),
        tex: `v_A = \\sqrt{2gh_A} = ${q(result.impactSpeedA, 'm/s')},\\quad v_B = \\sqrt{2gh_B} = ${q(result.impactSpeedB, 'm/s')}`,
      },
    ],
    notes: [
      L(
        'Hai vật dùng cùng một đồng hồ. Quả đã chạm đất giữ nguyên trên tấm đích trong khi quả kia tiếp tục rơi.',
        'Both bodies use one clock. A sphere that lands stays on its target pad while the other continues falling.',
      ),
    ],
  };
}

function scienceCard(p: Params): ScienceCardData {
  const { result, check } = measured(p);
  const exact = Math.max(
    relDiff(result.tA, check.tA),
    relDiff(result.tB, check.tB),
    relDiff(result.impactSpeedA, check.impactSpeedA),
    relDiff(result.impactSpeedB, check.impactSpeedB),
  );
  const agreed = exact <= CHECK_TOL;
  return {
    title: TITLE,
    model: L(
      'Hai chất điểm được thả cùng lúc từ hai độ cao khác nhau trong cùng một trọng trường đều.',
      'Two point masses are released at the same time from different heights in the same uniform gravitational field.',
    ),
    equations: [
      { tex: 't_A = \\sqrt{\\frac{2h_A}{g}}, \\qquad t_B = \\sqrt{\\frac{2h_B}{g}}' },
      { tex: '\\Delta t = |t_A - t_B|' },
      { tex: 'v_A = \\sqrt{2gh_A}, \\qquad v_B = \\sqrt{2gh_B}' },
    ],
    assumptions: [
      L(
        'Hai quả được thả từ nghỉ, cùng lúc; trọng trường đều và bỏ qua lực cản không khí.',
        'Both spheres are released from rest at the same time; gravity is uniform and air resistance is neglected.',
      ),
      L(
        'Hai quả không va chạm nhau; khối lượng không đổi gia tốc rơi trong mô hình này.',
        'The spheres do not collide; mass does not change the fall acceleration in this model.',
      ),
      L(
        'Quả cầu thép, móc treo, dây, kẹp và tấm đích trong hình là minh họa; kích thước quả cầu được phóng lớn.',
        'The steel spheres, eye bolts, cords, clamps, and target pads are illustrations; the spheres are enlarged.',
      ),
    ],
    validity: L(
      'Rơi thẳng đứng ở độ cao nhỏ so với bán kính Trái Đất; lực cản và lực nổi không khí không đáng kể.',
      'Vertical drops over distances small compared with Earth’s radius, when drag and air buoyancy are negligible.',
    ),
    confidence: agreed ? 'exact' : 'approx',
    confidenceNote: L(
      `Thời gian và tốc độ khớp với DOPRI5 tích phân đồng thời hai vật (độ lệch tương đối ${formatDeviation('vi', exact)}).`,
      `Times and speeds agree with DOPRI5 integrating both bodies together (relative deviation ${formatDeviation('en', exact)}).`,
    ),
    method: L(
      'Nghiệm đóng cho hai vật dưới gia tốc không đổi; DOPRI5 định vị riêng hai sự kiện chạm đất.',
      'Closed form for two bodies under constant acceleration; DOPRI5 locates both ground-impact events.',
    ),
    sources: [sgk10(10), SRC.halliday, SRC.hairer],
    userIntervened: false,
    reviewStatus: 'pending',
  };
}

const sceneRadius = (p: Params) => twinDropDrawRadius(Math.max(p.hA ?? 0, p.hB ?? 0));
const speed = (state: Float64Array, index: number) => Math.abs(state[index] ?? 0);

const graphs: GraphDef[] = [
  {
    id: 'height',
    title: L('Độ cao theo thời gian', 'Height vs time'),
    yLabel: L('Độ cao (m)', 'Height (m)'),
    series: [
      { id: 'hA', label: L('Độ cao quả A', 'Height of sphere A'), value: (state) => state[0] ?? 0 },
      { id: 'hB', label: L('Độ cao quả B', 'Height of sphere B'), value: (state) => state[2] ?? 0 },
    ],
  },
  {
    id: 'speed',
    title: L('Tốc độ theo thời gian', 'Speed vs time'),
    yLabel: L('Tốc độ (m/s)', 'Speed (m/s)'),
    series: [
      {
        id: 'vA',
        label: L('Tốc độ quả A', 'Speed of sphere A'),
        value: (state) => speed(state, 1),
      },
      {
        id: 'vB',
        label: L('Tốc độ quả B', 'Speed of sphere B'),
        value: (state) => speed(state, 3),
      },
    ],
  },
];

export const twinDrop: PhysicsScene = {
  id: 'twinDrop',
  engineId: 'phys.twinDrop',
  title: TITLE,
  params: [
    {
      key: 'hA',
      label: L('Độ cao thả quả A', 'Release height of sphere A'),
      symbol: 'h_A',
      kind: 'number',
      dim: DIM.length,
      unit: 'm',
      min: TWIN_DROP_MIN_HEIGHT,
      max: TWIN_DROP_MAX_HEIGHT,
      step: 0.1,
    },
    {
      key: 'hB',
      label: L('Độ cao thả quả B', 'Release height of sphere B'),
      symbol: 'h_B',
      kind: 'number',
      dim: DIM.length,
      unit: 'm',
      min: TWIN_DROP_MIN_HEIGHT,
      max: TWIN_DROP_MAX_HEIGHT,
      step: 0.1,
    },
    { ...massParam('mA', 20, 'm_A'), label: L('Khối lượng quả A', 'Mass of sphere A') },
    { ...massParam('mB', 20, 'm_B'), label: L('Khối lượng quả B', 'Mass of sphere B') },
    gravityParam,
  ],
  required: ['hA', 'hB'],
  defaults: TWIN_DROP_DEFAULTS,
  usesGravity: true,
  suggestedSpeed: () => 0.35,
  view3d: TwinDrop3DView,
  validate: (p) => {
    const values = input(p);
    return values.hA >= TWIN_DROP_MIN_HEIGHT &&
      values.hA <= TWIN_DROP_MAX_HEIGHT &&
      values.hB >= TWIN_DROP_MIN_HEIGHT &&
      values.hB <= TWIN_DROP_MAX_HEIGHT &&
      values.mA > 0 &&
      values.mB > 0 &&
      values.g > 0
      ? []
      : [
          L(
            'Hai độ cao phải nằm trong khoảng 0,1–200 m; khối lượng và g phải dương.',
            'Both heights must be in the 0.1–200 m range; masses and g must be positive.',
          ),
        ];
  },
  scienceCard,
  solve,
  graphs,
  bodies: [
    {
      id: 'A',
      label: L('Quả cầu A', 'Sphere A'),
      position: (state, p) => ({ x: -0.65, y: (state[0] ?? 0) + sceneRadius(p) }),
      radius: sceneRadius,
      draggable: false,
      properties: (state, p) => [
        {
          label:
            (state[4] ?? 0) > 0.5
              ? L('Tốc độ lúc chạm đất', 'Speed at landing')
              : L('Tốc độ', 'Speed'),
          symbol: 'v',
          value: speed(state, 1),
          unit: 'm/s',
        },
        {
          label: L('Khối lượng', 'Mass'),
          symbol: 'm_A',
          value: p.mA ?? TWIN_DROP_DEFAULTS.mA,
          unit: 'kg',
        },
        {
          label: L('Độ cao ban đầu', 'Initial height'),
          symbol: 'h_A',
          value: p.hA ?? TWIN_DROP_DEFAULTS.hA,
          unit: 'm',
        },
      ],
    },
    {
      id: 'B',
      label: L('Quả cầu B', 'Sphere B'),
      position: (state, p) => ({ x: 0.65, y: (state[2] ?? 0) + sceneRadius(p) }),
      radius: sceneRadius,
      draggable: false,
      properties: (state, p) => [
        {
          label:
            (state[5] ?? 0) > 0.5
              ? L('Tốc độ lúc chạm đất', 'Speed at landing')
              : L('Tốc độ', 'Speed'),
          symbol: 'v',
          value: speed(state, 3),
          unit: 'm/s',
        },
        {
          label: L('Khối lượng', 'Mass'),
          symbol: 'm_B',
          value: p.mB ?? TWIN_DROP_DEFAULTS.mB,
          unit: 'kg',
        },
        {
          label: L('Độ cao ban đầu', 'Initial height'),
          symbol: 'h_B',
          value: p.hB ?? TWIN_DROP_DEFAULTS.hB,
          unit: 'm',
        },
      ],
    },
  ],
  view: (p) => {
    const high = Math.max(p.hA ?? TWIN_DROP_DEFAULTS.hA, p.hB ?? TWIN_DROP_DEFAULTS.hB);
    const r = twinDropDrawRadius(high);
    return { xMin: -3.6, xMax: 3.6, yMin: -0.35, yMax: high + 2 * r + 0.8 };
  },
  draw: drawTwinDrop,
};
