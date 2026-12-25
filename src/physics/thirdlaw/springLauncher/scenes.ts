import { lazy } from 'react';
import { DIM } from '@/core/units';
import { L, gravityParam, massParam } from '../../common/scene-helpers';
import { SRC, sgk10 } from '../../common/sources';
import { texQty } from '../../common/tex';
import type {
  Answer,
  BodyDef,
  GraphDef,
  Params,
  PhysicsScene,
  Solution,
  WorldBounds,
} from '../../types';
import { drawSpringLauncher } from '../../view3d/dynamicsDrawing';
import { cartWidth, contactTime, finalVelocities, stateAt } from '../model';
import { numericSeparation } from '../scenes';
import { TL, exactThirdLawState, runLength } from '../engine';
import {
  LAUNCHER_NAMES,
  SPRING_LAUNCHER_DEFAULTS,
  springLauncherEngineParams,
  springLauncherInput,
  totalMomentum,
} from './variants';

const lengthParam = {
  key: 'd',
  label: L('Độ nén ban đầu', 'Initial spring compression'),
  symbol: 'd',
  kind: 'number' as const,
  dim: DIM.length,
  unit: 'cm',
  min: 0.5,
  max: 12,
  step: 0.5,
};
const springParam = {
  key: 'k',
  label: L('Độ cứng lò xo', 'Spring constant'),
  symbol: 'k',
  kind: 'number' as const,
  dim: DIM.springConstant,
  unit: 'N/m',
  min: 5,
  max: 2000,
  step: 5,
};

export function springLauncherView(p: Params): WorldBounds {
  const q = springLauncherInput(p);
  const tEnd = runLength(q);
  const start = stateAt(q, 0);
  const end = stateAt(q, tEnd);
  // Room for a cart's velocity arrow and its name past the last place of the cart.
  const pad = 0.1;
  const left = Math.min(start.x1, end.x1) - cartWidth(q.m1) / 2 - pad;
  const right = Math.max(start.x2, end.x2) + cartWidth(q.m2) / 2 + pad;
  // The track and what stands on it, not the legs of the bench: the carts fill the picture.
  return { xMin: left, xMax: right, yMin: 0.72, yMax: 1.25 };
}

/** The middle of a cart on the track on the bench (dynamicsDrawing): its click target and trail. */
const CART_Y = 0.87;

const cartBody = (id: 'platform' | 'toy', index: 0 | 1): BodyDef => ({
  id,
  label: LAUNCHER_NAMES[id],
  position: (s) => ({ x: s[index === 0 ? TL.x1 : TL.x2] ?? 0, y: CART_Y }),
  radius: (p) => cartWidth(index === 0 ? springLauncherInput(p).m1 : springLauncherInput(p).m2) / 2,
  draggable: false,
  properties: (s, p) => {
    const q = springLauncherInput(p);
    const m = index === 0 ? q.m1 : q.m2;
    const v = s[index === 0 ? TL.v1 : TL.v2] ?? 0;
    return [
      { label: L('Khối lượng', 'Mass'), symbol: index === 0 ? 'm_1' : 'm_2', value: m, unit: 'kg' },
      {
        label: L('Vận tốc ngang', 'Horizontal velocity'),
        symbol: index === 0 ? 'v_1' : 'v_2',
        value: v,
        unit: 'm/s',
      },
      {
        label: L('Động lượng ngang', 'Horizontal momentum'),
        symbol: index === 0 ? 'p_1' : 'p_2',
        value: m * v,
        unit: 'kg*m/s',
      },
    ];
  },
});

const graphs: GraphDef[] = [
  {
    id: 'velocity',
    title: L('Vận tốc hai xe', 'Cart velocities'),
    yLabel: L('Vận tốc (m/s)', 'Velocity (m/s)'),
    series: [
      { id: 'v1', label: L('v₁', 'v₁'), color: '--chart-2', value: (s) => s[TL.v1] ?? 0 },
      { id: 'v2', label: L('v₂', 'v₂'), color: '--chart-5', value: (s) => s[TL.v2] ?? 0 },
    ],
  },
  {
    id: 'force',
    title: L('Lực lò xo', 'Spring force'),
    yLabel: L('Lực (N)', 'Force (N)'),
    series: [{ id: 'F', label: L('F', 'F'), value: (s) => Math.abs(s[TL.F12] ?? 0) }],
  },
  {
    id: 'momentum',
    title: L('Tổng động lượng ngang', 'Total horizontal momentum'),
    yLabel: L('Động lượng (kg·m/s)', 'Momentum (kg·m/s)'),
    series: [
      {
        id: 'p',
        label: L('p₁ + p₂', 'p₁ + p₂'),
        value: (s, p) =>
          totalMomentum((p.m1 ?? 1) * (s[TL.v1] ?? 0), (p.m2 ?? 2) * (s[TL.v2] ?? 0)),
      },
    ],
  },
];

function solve(p: Params, locale: 'vi' | 'en'): Solution {
  const q = springLauncherInput(p);
  const F0 = q.k * q.d;
  const tc = contactTime(q);
  const velocities = finalVelocities(q);
  const check = numericSeparation(q);
  const speedGap = Math.abs(Math.abs(velocities.v1) - Math.abs(velocities.v2));
  const momentum = totalMomentum(q.m1 * velocities.v1, q.m2 * velocities.v2);
  const energy = 0.5 * q.m1 * velocities.v1 ** 2 + 0.5 * q.m2 * velocities.v2 ** 2;
  const stored = 0.5 * q.k * q.d ** 2;
  const N = (value: number, unit: string) => texQty(locale, value, unit);
  const answers: Answer[] = [
    {
      id: 'F0',
      label: L('Lực lò xo lên mỗi xe lúc thả', 'Spring force on each cart at release'),
      value: F0,
      unit: 'N',
    },
    {
      id: 'tc',
      label: L('Thời gian lò xo đẩy', 'Spring push duration'),
      value: tc,
      unit: 's',
      ...(check ? { check: check.t } : {}),
    },
    {
      id: 'v1_after',
      label: L('Vận tốc bệ sau khi tách', 'Launcher velocity after separation'),
      value: velocities.v1,
      unit: 'm/s',
      ...(check ? { check: check.v1 } : {}),
    },
    {
      id: 'v2_after',
      label: L('Vận tốc xe đồ chơi sau khi tách', 'Toy-cart velocity after separation'),
      value: velocities.v2,
      unit: 'm/s',
      ...(check ? { check: check.v2 } : {}),
    },
    {
      id: 'speed_gap',
      label: L('Độ chênh độ lớn hai vận tốc', 'Difference in speed magnitudes'),
      value: speedGap,
      unit: 'm/s',
      ...(check ? { check: Math.abs(Math.abs(check.v1) - Math.abs(check.v2)) } : {}),
    },
    {
      id: 'momentum_after',
      label: L('Tổng động lượng ngang sau khi tách', 'Total horizontal momentum after separation'),
      value: momentum,
      unit: 'kg*m/s',
      ...(check ? { check: q.m1 * check.v1 + q.m2 * check.v2 } : {}),
    },
    {
      id: 'energy_after',
      label: L('Động năng hai xe sau khi tách', 'Carts’ kinetic energy after separation'),
      value: energy,
      unit: 'J',
      ...(check ? { check: 0.5 * q.m1 * check.v1 ** 2 + 0.5 * q.m2 * check.v2 ** 2 } : {}),
    },
  ];
  return {
    answers,
    steps: [
      {
        text: L(
          'Lúc thả, lò xo bị nén d và hai vật nhận hai lực cùng độ lớn, ngược chiều.',
          'At release, the spring is compressed by d and the two objects receive equal, opposite forces.',
        ),
        tex: `F_0=kd=${N(q.k, 'N/m')}\\cdot${N(q.d, 'm')}=${N(F0, 'N')}`,
      },
      {
        text: L(
          'Lò xo nhẹ đẩy đến chiều dài tự nhiên; nghiệm chuyển động tương đối xác định thời điểm tách.',
          'The light spring pushes until its natural length; relative motion gives the separation time.',
        ),
        tex: `t_c=\\frac{\\pi}{2}\\sqrt{\\frac{m_1m_2}{k(m_1+m_2)}}=${N(tc, 's')}`,
      },
      {
        text: L(
          'Không có ngoại lực ngang nên tổng động lượng bằng không. Sau khi tách, năng lượng lò xo thành động năng hai xe; trước đó một phần còn trong lò xo.',
          'There is no external horizontal force, so total momentum stays zero. After separation, spring energy is the kinetic energy of both carts; before then, some remains in the spring.',
        ),
        tex: `m_1v_1+m_2v_2=${N(momentum, 'kg*m/s')},\\quad\\frac{1}{2}kd^2=${N(stored, 'J')}`,
      },
      {
        text: L(
          'Sau khi tách, hai xe chuyển động thẳng đều trên đường ray nhẵn.',
          'After separation, both carts coast at constant speed on the smooth track.',
        ),
      },
    ],
  };
}

const view3d = lazy(() => import('./View3D'));

export const springLauncher: PhysicsScene = {
  id: 'springLauncher',
  // The push, which is what the lesson is about, lasts about 0.3 s.
  suggestedSpeed: () => 0.1,
  title: L('Bệ phóng xe đồ chơi giật lùi', 'Toy launcher recoils'),
  engineId: 'phys.thirdLaw',
  required: ['m1', 'm2', 'k', 'd'],
  usesGravity: true,
  params: [
    {
      ...massParam('m1', 10, 'm_1'),
      label: L('Khối lượng bệ phóng', 'Launcher mass'),
      min: 0.1,
      max: 10,
      step: 0.1,
    },
    {
      ...massParam('m2', 10, 'm_2'),
      label: L('Khối lượng xe đồ chơi', 'Toy-cart mass'),
      min: 0.1,
      max: 10,
      step: 0.1,
    },
    springParam,
    lengthParam,
    gravityParam,
  ],
  defaults: SPRING_LAUNCHER_DEFAULTS,
  engineParams: springLauncherEngineParams,
  exactState: exactThirdLawState,
  validate: (p) =>
    (p.d ?? 0) > 0 && (p.m1 ?? 0) > 0 && (p.m2 ?? 0) > 0 && (p.k ?? 0) > 0
      ? []
      : [
          L(
            'Khối lượng, độ cứng và độ nén phải dương.',
            'Masses, spring constant and compression must be positive.',
          ),
        ],
  scienceCard: () => ({
    title: L('Định luật III Newton', "Newton's third law"),
    model: L(
      'Một lò xo nhẹ bị nén giữa bệ có bánh và xe đồ chơi; sau khi nhả chốt, lò xo đẩy hai vật cho đến khi trở lại chiều dài tự nhiên.',
      'A light spring is compressed between a wheeled launcher and a toy cart; after the latch is released, it pushes both objects until it returns to its natural length.',
    ),
    equations: [
      {
        tex: '\\vec F_{1\\to2}=-\\vec F_{2\\to1}',
        label: L('Cặp lực tương tác', 'Interaction force pair'),
      },
      { tex: 'F_0=kd', label: L('Lực lò xo lúc thả', 'Spring force at release') },
      {
        tex: 'm_1v_1+m_2v_2=0,\\qquad\\tfrac12kd^2=\\tfrac12m_1v_1^2+\\tfrac12m_2v_2^2',
        label: L(
          'Sau khi tách, thế năng lò xo thành động năng hai xe; trước đó, một phần năng lượng còn trong lò xo.',
          'After separation, the spring energy is the kinetic energy of both carts; before then, some of it remains in the spring.',
        ),
      },
    ],
    assumptions: [
      L(
        'Lò xo nhẹ, đàn hồi tuyến tính; hai vật đứng yên lúc thả; hệ gồm cả lò xo. Đường ray nhẵn và không có ngoại lực ngang.',
        'The spring is light and linear; both objects start at rest; the system includes the spring. The track is smooth and has no external horizontal force.',
      ),
      L(
        'Kích thước xe, bệ, bánh, lò xo và vật liệu trong hình là giả định minh họa, không phải số đo thiết bị cụ thể.',
        'The pictured cart, launcher, wheel and spring dimensions and material appearance are illustrative assumptions, not measurements of a particular device.',
      ),
    ],
    validity: L(
      'd > 0; độ nén nằm trong miền đàn hồi tuyến tính; μ = 0 trong mô hình.',
      'd > 0; compression remains in the linear elastic range; μ = 0 in this model.',
    ),
    confidence: 'exact',
    confidenceNote: L(
      'Nghiệm đóng đến lúc tách được kiểm bằng tích phân DOPRI5 độc lập, bảo toàn động lượng và năng lượng.',
      'The closed-form separation result is checked by an independent DOPRI5 integration and by momentum and energy conservation.',
    ),
    method: L(
      'Engine đánh giá nghiệm đóng tại t = n·Δt; sau khi tách, mỗi vật chuyển động đều.',
      'The engine evaluates the closed form at t = n·Δt; after separation each object moves uniformly.',
    ),
    userIntervened: false,
    sources: [sgk10(16), SRC.halliday],
  }),
  solve,
  graphs,
  bodies: [cartBody('platform', 0), cartBody('toy', 1)],
  view: springLauncherView,
  draw: ({ ...dc }) => {
    drawSpringLauncher(dc, springLauncherInput(dc.p));
  },
  trail: (s) => [
    { x: s[TL.x1] ?? 0, y: CART_Y },
    { x: s[TL.x2] ?? 0, y: CART_Y },
  ],
  view3d,
};
