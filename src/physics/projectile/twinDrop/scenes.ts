import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import { formatDeviation } from '@/app/sim/numbers';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { L, gravityParam, massParam, relDiff } from '@/physics/common/scene-helpers';
import { SRC, sgk10 } from '@/physics/common/sources';
import { fmtQty, texNum, texQty } from '@/physics/common/tex';
import { CHECK_TOL } from '@/physics/tolerance';
import type { Answer, GraphDef, Params, PhysicsScene, Solution } from '@/physics/types';
import { checkTwinDrop, solveTwinDrop, type TwinDropInput } from './model';
import { drawTwinDrop } from './draw';
import {
  TWIN_DROP_DEFAULTS,
  TWIN_DROP_2D_PAD_WIDTH,
  TWIN_DROP_MAX_HEIGHT,
  TWIN_DROP_MIN_HEIGHT,
  twinDropDrawRadius,
  twinDropSeparation,
} from './variants';

const TITLE = L('Hai quả tạ rơi', 'Two shots dropped');
const TwinDrop3DView = lazy(() => import('./View3D'));
const input = (p: Params): TwinDropInput => ({
  h1: p.h1 ?? TWIN_DROP_DEFAULTS.h1,
  h2: p.h2 ?? TWIN_DROP_DEFAULTS.h2,
  m1: p.m1 ?? TWIN_DROP_DEFAULTS.m1,
  m2: p.m2 ?? TWIN_DROP_DEFAULTS.m2,
  g: p.g ?? TWIN_DROP_DEFAULTS.g,
});

function measured(p: Params) {
  const values = input(p);
  return { result: solveTwinDrop(values), check: checkTwinDrop(values) };
}

function exactTwinDropState(p: Params, time: number): Float64Array {
  const values = input(p);
  const t = Math.max(0, time);
  const t1 = Math.sqrt((2 * values.h1) / values.g);
  const t2 = Math.sqrt((2 * values.h2) / values.g);
  const landed1 = t >= t1;
  const landed2 = t >= t2;
  return new Float64Array([
    landed1 ? 0 : values.h1 - 0.5 * values.g * t * t,
    landed1 ? 0 : values.g * t,
    landed2 ? 0 : values.h2 - 0.5 * values.g * t * t,
    landed2 ? 0 : values.g * t,
    landed1 ? 1 : 0,
    landed2 ? 1 : 0,
  ]);
}

function solve(p: Params, locale: Locale): Solution {
  const { result, check } = measured(p);
  const values = input(p);
  const n = (v: number) => texNum(locale, v);
  const q = (v: number, unit: string) => texQty(locale, v, unit);
  const gap: Answer = {
    id: 'arrival_gap',
    label:
      result.arrivalGap < 1e-9
        ? L('Hai quả chạm đất cùng lúc, chênh lệch', 'Both land together; difference')
        : result.t1 < result.t2
          ? L(
              `Quả tạ 1 (${fmtQty('vi', values.m1, 'kg', 3)}) chạm đất trước, sớm hơn`,
              `Shot 1 (${fmtQty('en', values.m1, 'kg', 3)}) lands first, earlier by`,
            )
          : L(
              `Quả tạ 2 (${fmtQty('vi', values.m2, 'kg', 3)}) chạm đất trước, sớm hơn`,
              `Shot 2 (${fmtQty('en', values.m2, 'kg', 3)}) lands first, earlier by`,
            ),
    value: result.arrivalGap,
    unit: 's',
    check: Math.abs(check.t1 - check.t2),
  };
  return {
    answers: [
      {
        id: 't1',
        label: L('Thời gian quả tạ 1 chạm đất', 'Landing time of shot 1'),
        value: result.t1,
        unit: 's',
        check: check.t1,
      },
      {
        id: 't2',
        label: L('Thời gian quả tạ 2 chạm đất', 'Landing time of shot 2'),
        value: result.t2,
        unit: 's',
        check: check.t2,
      },
      gap,
      {
        id: 'arrival_signed_gap',
        label: L('Thời gian quả tạ 2 trừ quả tạ 1', 'Shot 2 landing time minus shot 1'),
        value: result.t2 - result.t1,
        unit: 's',
        check: check.t2 - check.t1,
      },
      {
        id: 'v1',
        label: L('Tốc độ quả tạ 1 khi chạm đất', 'Impact speed of shot 1'),
        value: result.impactSpeed1,
        unit: 'm/s',
        check: check.impactSpeed1,
      },
      {
        id: 'v2',
        label: L('Tốc độ quả tạ 2 khi chạm đất', 'Impact speed of shot 2'),
        value: result.impactSpeed2,
        unit: 'm/s',
        check: check.impactSpeed2,
      },
    ],
    steps: [
      {
        text: L(
          'Cả hai quả tạ được thả từ nghỉ và cùng chịu gia tốc g. Tính thời gian chạm đất của quả tạ 1 và 2 từ độ cao tương ứng:',
          'Both shots are released from rest and have the same gravitational acceleration g. Find each landing time from its height:',
        ),
        tex: `t_1 = \\sqrt{\\frac{2h_1}{g}} = \\sqrt{\\frac{2\\cdot ${n(values.h1)}}{${n(values.g)}}} = ${q(result.t1, 's')},\\quad t_2 = \\sqrt{\\frac{2h_2}{g}} = \\sqrt{\\frac{2\\cdot ${n(values.h2)}}{${n(values.g)}}} = ${q(result.t2, 's')}`,
      },
      {
        text: L('Vì vậy độ chênh thời điểm chạm đất là:', 'The difference in landing times is:'),
        // No rounded numbers here: |10,01 − 10,01| would not make the result shown.
        tex: `\\Delta t = |t_1 - t_2| = \\sqrt{\\frac{2}{g}}\\,\\left|\\sqrt{h_1} - \\sqrt{h_2}\\right| = ${q(result.arrivalGap, 's')}`,
      },
      {
        text: L(
          'Khối lượng không xuất hiện trong các công thức: khi bỏ qua sức cản không khí, quả tạ nặng hơn không chạm đất trước chỉ vì nặng hơn.',
          'Mass does not appear in these equations: with air resistance neglected, the heavier shot does not land first just because it is heavier.',
        ),
        tex: `v_1 = \\sqrt{2gh_1} = ${q(result.impactSpeed1, 'm/s')},\\quad v_2 = \\sqrt{2gh_2} = ${q(result.impactSpeed2, 'm/s')}`,
      },
    ],
    notes: [
      L(
        'Hai quả tạ dùng cùng một đồng hồ. Quả nào chạm đất trước sẽ nằm yên trên tấm đích trong khi quả kia tiếp tục rơi.',
        'Both shots use one clock. The first shot to land stays on its target pad while the other continues falling.',
      ),
    ],
  };
}

function scienceCard(p: Params): ScienceCardData {
  const { result, check } = measured(p);
  const exact = Math.max(
    relDiff(result.t1, check.t1),
    relDiff(result.t2, check.t2),
    relDiff(result.impactSpeed1, check.impactSpeed1),
    relDiff(result.impactSpeed2, check.impactSpeed2),
  );
  const agreed = exact <= CHECK_TOL;
  return {
    title: TITLE,
    model: L(
      'Hai quả tạ thép được thả cùng lúc từ hai độ cao trong cùng một trọng trường đều; mỗi quả được mô hình hóa là chất điểm.',
      'Two steel shots are released at the same time from two heights in the same uniform gravitational field; each is modeled as a point mass.',
    ),
    equations: [
      { tex: 't_1 = \\sqrt{\\frac{2h_1}{g}}, \\qquad t_2 = \\sqrt{\\frac{2h_2}{g}}' },
      { tex: '\\Delta t = |t_1 - t_2|' },
      { tex: 'v_1 = \\sqrt{2gh_1}, \\qquad v_2 = \\sqrt{2gh_2}' },
    ],
    assumptions: [
      L(
        'Hai quả tạ được thả từ nghỉ, cùng lúc; trọng trường đều và bỏ qua lực cản không khí.',
        'Both shots are released from rest at the same time; gravity is uniform and air resistance is neglected.',
      ),
      L(
        'Hai quả tạ không va chạm nhau; khối lượng không đổi gia tốc rơi trong mô hình này.',
        'The shots do not collide; mass does not change the fall acceleration in this model.',
      ),
      L(
        'Quả tạ thép, móc treo, thanh nhả, kẹp và tấm đích là hình minh họa; đường kính quả tạ được phóng lớn cùng một hệ số.',
        'The steel shots, eye bolts, release bars, clamps, and target pads are illustrations; both diameters use one enlargement factor.',
      ),
    ],
    validity: L(
      'Rơi thẳng đứng ở độ cao nhỏ so với bán kính Trái Đất; lực cản và lực nổi không khí không đáng kể.',
      'Vertical drops over distances small compared with Earth’s radius, when drag and air buoyancy are negligible.',
    ),
    confidence: agreed ? 'exact' : 'approx',
    confidenceNote: L(
      `Thời gian và tốc độ khớp với DOPRI5 tích phân đồng thời hai vật (độ lệch tương đối ${formatDeviation('vi', exact)}).`,
      `Times and speeds agree with DOPRI5 integrating both shots together (relative deviation ${formatDeviation('en', exact)}).`,
    ),
    method: L(
      'Nghiệm đóng cho hai vật dưới gia tốc không đổi; DOPRI5 định vị riêng hai lần chạm đất.',
      'Closed form for two shots under constant acceleration; DOPRI5 locates both ground-impact events.',
    ),
    sources: [sgk10(10), SRC.halliday, SRC.hairer],
    userIntervened: false,
    reviewStatus: 'pending',
  };
}

const sceneRadius1 = (p: Params) => twinDropDrawRadius(p.m1 ?? TWIN_DROP_DEFAULTS.m1);
const sceneRadius2 = (p: Params) => twinDropDrawRadius(p.m2 ?? TWIN_DROP_DEFAULTS.m2);
const sceneSeparation = (p: Params) =>
  twinDropSeparation(sceneRadius1(p), sceneRadius2(p), TWIN_DROP_2D_PAD_WIDTH);
const speed = (state: Float64Array, index: number) => Math.abs(state[index] ?? 0);

const graphs: GraphDef[] = [
  {
    id: 'height',
    title: L('Độ cao theo thời gian', 'Height vs time'),
    yLabel: L('Độ cao (m)', 'Height (m)'),
    series: [
      {
        id: 'h1',
        label: L('Độ cao quả tạ 1', 'Height of shot 1'),
        value: (state) => state[0] ?? 0,
        color: '--chart-2',
      },
      {
        id: 'h2',
        label: L('Độ cao quả tạ 2', 'Height of shot 2'),
        value: (state) => state[2] ?? 0,
        color: '--chart-5',
        // From the same height the curves lie on each other: both must be seen.
        dash: [7, 5],
      },
    ],
  },
  {
    id: 'speed',
    title: L('Tốc độ theo thời gian', 'Speed vs time'),
    yLabel: L('Tốc độ (m/s)', 'Speed (m/s)'),
    series: [
      {
        id: 'v1',
        label: L('Tốc độ quả tạ 1', 'Speed of shot 1'),
        value: (state) => speed(state, 1),
        color: '--chart-2',
      },
      {
        id: 'v2',
        label: L('Tốc độ quả tạ 2', 'Speed of shot 2'),
        value: (state) => speed(state, 3),
        color: '--chart-5',
        dash: [7, 5],
      },
    ],
  },
];

export const twinDrop: PhysicsScene = {
  id: 'twinDrop',
  engineId: 'phys.twinDrop',
  exactState: exactTwinDropState,
  title: TITLE,
  params: [
    {
      key: 'h1',
      label: L('Độ cao thả quả tạ 1', 'Release height of shot 1'),
      symbol: 'h_1',
      kind: 'number',
      dim: DIM.length,
      unit: 'm',
      min: TWIN_DROP_MIN_HEIGHT,
      max: TWIN_DROP_MAX_HEIGHT,
      step: 0.1,
    },
    {
      key: 'h2',
      label: L('Độ cao thả quả tạ 2', 'Release height of shot 2'),
      symbol: 'h_2',
      kind: 'number',
      dim: DIM.length,
      unit: 'm',
      min: TWIN_DROP_MIN_HEIGHT,
      max: TWIN_DROP_MAX_HEIGHT,
      step: 0.1,
    },
    { ...massParam('m1', 20, 'm_1'), label: L('Khối lượng quả tạ 1', 'Mass of shot 1') },
    { ...massParam('m2', 20, 'm_2'), label: L('Khối lượng quả tạ 2', 'Mass of shot 2') },
    gravityParam,
  ],
  required: ['h1', 'h2'],
  defaults: TWIN_DROP_DEFAULTS,
  usesGravity: true,
  suggestedSpeed: () => 0.35,
  view3d: TwinDrop3DView,
  validate: (p) => {
    const values = input(p);
    return values.h1 >= TWIN_DROP_MIN_HEIGHT &&
      values.h1 <= TWIN_DROP_MAX_HEIGHT &&
      values.h2 >= TWIN_DROP_MIN_HEIGHT &&
      values.h2 <= TWIN_DROP_MAX_HEIGHT &&
      values.m1 > 0 &&
      values.m2 > 0 &&
      values.g > 0
      ? []
      : [
          L(
            'Độ cao của hai quả tạ phải nằm trong khoảng 0,1–200 m; khối lượng và g phải dương.',
            'Both shot heights must be in the 0.1–200 m range; masses and g must be positive.',
          ),
        ];
  },
  scienceCard,
  solve,
  graphs,
  bodies: [
    {
      id: '1',
      label: L('Quả tạ 1', 'Shot 1'),
      position: (state, p) => ({
        x: -sceneSeparation(p) / 2,
        y: Math.max(0, state[0] ?? 0) + sceneRadius1(p),
      }),
      radius: sceneRadius1,
      draggable: false,
      properties: (state, p) => [
        {
          label:
            (state[4] ?? 0) > 0
              ? L('Tốc độ lúc chạm đất', 'Speed at landing')
              : L('Tốc độ', 'Speed'),
          symbol: 'v',
          value: (state[4] ?? 0) > 0 ? solveTwinDrop(input(p)).impactSpeed1 : speed(state, 1),
          unit: 'm/s',
        },
        {
          label: L('Khối lượng quả tạ 1', 'Mass of shot 1'),
          symbol: 'm_1',
          value: p.m1 ?? TWIN_DROP_DEFAULTS.m1,
          unit: 'kg',
        },
        {
          label: L('Độ cao ban đầu', 'Initial height'),
          symbol: 'h_1',
          value: p.h1 ?? TWIN_DROP_DEFAULTS.h1,
          unit: 'm',
        },
      ],
    },
    {
      id: '2',
      label: L('Quả tạ 2', 'Shot 2'),
      position: (state, p) => ({
        x: sceneSeparation(p) / 2,
        y: Math.max(0, state[2] ?? 0) + sceneRadius2(p),
      }),
      radius: sceneRadius2,
      draggable: false,
      properties: (state, p) => [
        {
          label:
            (state[5] ?? 0) > 0
              ? L('Tốc độ lúc chạm đất', 'Speed at landing')
              : L('Tốc độ', 'Speed'),
          symbol: 'v',
          value: (state[5] ?? 0) > 0 ? solveTwinDrop(input(p)).impactSpeed2 : speed(state, 3),
          unit: 'm/s',
        },
        {
          label: L('Khối lượng quả tạ 2', 'Mass of shot 2'),
          symbol: 'm_2',
          value: p.m2 ?? TWIN_DROP_DEFAULTS.m2,
          unit: 'kg',
        },
        {
          label: L('Độ cao ban đầu', 'Initial height'),
          symbol: 'h_2',
          value: p.h2 ?? TWIN_DROP_DEFAULTS.h2,
          unit: 'm',
        },
      ],
    },
  ],
  trail: (state, p) => [
    {
      x: -sceneSeparation(p) / 2,
      y: Math.max(0, state[0] ?? 0) + sceneRadius1(p),
    },
    {
      x: sceneSeparation(p) / 2,
      y: Math.max(0, state[2] ?? 0) + sceneRadius2(p),
    },
  ],
  view: (p) => {
    const high = Math.max(p.h1 ?? TWIN_DROP_DEFAULTS.h1, p.h2 ?? TWIN_DROP_DEFAULTS.h2);
    const radius = Math.max(sceneRadius1(p), sceneRadius2(p));
    return { xMin: -3.6, xMax: 3.6, yMin: -0.35, yMax: high + 2 * radius + 0.8 };
  },
  draw: drawTwinDrop,
};
