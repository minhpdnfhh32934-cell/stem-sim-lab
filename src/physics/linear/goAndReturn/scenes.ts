import { lazy } from 'react';
import { DIM } from '@/core/units';
import type { Locale } from '@/app/i18n/types';
import type { ScienceCardData } from '@/science-card/types';
import { L } from '@/physics/common/scene-helpers';
import { sgk10 } from '@/physics/common/sources';
import { texQty } from '@/physics/common/tex';
import { numericStages } from '@/physics/stages/check';
import { createTrack, stateAt } from '@/physics/stages/model';
import type {
  Answer,
  BodyDef,
  GraphDef,
  ParamDef,
  Params,
  PhysicsScene,
  WorldBounds,
} from '@/physics/types';
import { CARRIER_DIMENSIONS } from '@/physics/view3d/carrierDimensions';
import { drawGoAndReturn } from './draw';
import { GO_AND_RETURN_DEFAULTS, goAndReturnInput } from './model';

const View3D = lazy(() => import('./View3D'));
const TITLE = L('Đi rồi quay lại', 'Go and come back');

const length = (
  key: string,
  label: string,
  symbol: string,
  min: number,
  max: number,
): ParamDef => ({
  key,
  label: L(label, key === 'L1' ? 'Distance out' : 'Distance back'),
  symbol,
  kind: 'number',
  dim: DIM.length,
  unit: 'm',
  min,
  max,
  step: 0.1,
});

const PARAMS: ParamDef[] = [
  length('L1', 'Quãng đường đi', 'L_1', 1, 6),
  {
    key: 'v1',
    label: L('Tốc độ lúc đi', 'Speed going out'),
    symbol: 'v_1',
    kind: 'number',
    dim: DIM.velocity,
    unit: 'm/s',
    min: 0.2,
    max: 2,
    step: 0.1,
  },
  {
    key: 't2',
    label: L('Thời gian nghỉ ở đầu xa', 'Wait at the far end'),
    symbol: 't_2',
    kind: 'number',
    dim: DIM.time,
    unit: 's',
    min: 0,
    max: 5,
    step: 0.5,
  },
  length('L2', 'Quãng đường lùi', 'L_2', 0, 6),
  {
    key: 'v2',
    label: L('Tốc độ lúc lùi', 'Speed backing up'),
    symbol: 'v_2',
    kind: 'number',
    dim: DIM.velocity,
    unit: 'm/s',
    min: 0.2,
    max: 2,
    step: 0.1,
  },
];

function view(p: Params): WorldBounds {
  const L1 = p.L1 ?? GO_AND_RETURN_DEFAULTS.L1;
  const end = L1 - (p.L2 ?? GO_AND_RETURN_DEFAULTS.L2);
  return {
    xMin: Math.min(0, end) - 0.8,
    xMax: L1 + 0.8,
    yMin: -0.35,
    yMax: 0.75,
  };
}

const robot: BodyDef = {
  id: 'robot',
  label: L('Robot', 'Robot'),
  position: (state) => ({ x: state[0] ?? 0, y: CARRIER_DIMENSIONS.height / 2 }),
  radius: () => CARRIER_DIMENSIONS.length / 2,
  draggable: false,
  properties: (state) => [
    { label: L('Tọa độ', 'Position'), symbol: 'x', value: state[0] ?? 0, unit: 'm' },
    { label: L('Vận tốc', 'Velocity'), symbol: 'v', value: state[1] ?? 0, unit: 'm/s' },
    { label: L('Quãng đường', 'Distance travelled'), symbol: 's', value: state[3] ?? 0, unit: 'm' },
  ],
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const snapTenth = (value: number) => Math.round(value * 10) / 10;

const farCone: BodyDef = {
  id: 'farCone',
  label: L('Cọc ở đầu xa', 'Far-end cone'),
  position: (_state, p) => ({ x: p.L1 ?? GO_AND_RETURN_DEFAULTS.L1, y: 0.15 }),
  radius: () => 0.12,
  draggable: true,
  dragTo: (x, _y, p) => ({ ...p, L1: snapTenth(clamp(x, 1, 6)) }),
};

const endCone: BodyDef = {
  id: 'endCone',
  label: L('Cọc ở điểm cuối', 'End cone'),
  position: (_state, p) => ({
    x: (p.L1 ?? GO_AND_RETURN_DEFAULTS.L1) - (p.L2 ?? GO_AND_RETURN_DEFAULTS.L2),
    y: 0.15,
  }),
  radius: () => 0.12,
  draggable: true,
  dragTo: (x, _y, p) => ({
    ...p,
    L2: snapTenth(clamp((p.L1 ?? GO_AND_RETURN_DEFAULTS.L1) - x, 0, 6)),
  }),
};

const graphs: GraphDef[] = [
  {
    id: 'distance-and-displacement',
    title: L('Quãng đường và độ dịch chuyển', 'Distance and displacement'),
    yLabel: L('d, s (m)', 'd, s (m)'),
    series: [
      {
        id: 'displacement',
        label: L('Độ dịch chuyển d', 'Displacement d'),
        value: (state) => state[0] ?? 0,
      },
      {
        id: 'distance',
        label: L('Quãng đường s', 'Distance s'),
        value: (state) => state[3] ?? 0,
        dash: [7, 5],
      },
    ],
  },
  {
    id: 'velocity',
    title: L('Vận tốc theo thời gian', 'Velocity over time'),
    yLabel: L('v (m/s)', 'v (m/s)'),
    series: [{ id: 'v', label: L('v', 'v'), value: (state) => state[1] ?? 0 }],
  },
];

function exactState(p: Params, time: number): Float64Array {
  const state = stateAt(goAndReturnInput(p).track, time);
  return new Float64Array([state.x, state.v, state.a, state.s, 0, 0, 0, 0]);
}

function engineParams(p: Params): Params {
  const q = goAndReturnInput(p);
  return {
    x0A: 0,
    v0A: q.v1,
    A1T: q.T1,
    A1a: 0,
    A1v: q.v1,
    A2T: q.t2,
    A2a: 0,
    A2v: 0,
    A3T: q.T2,
    A3a: 0,
    A3v: -q.v2,
    A4a: 0,
    A4v: 0,
    tEnd: q.tEnd,
  };
}

function solution(p: Params, locale: Locale) {
  const q = goAndReturnInput(p);
  const numeric = numericStages([q.track], q.tEnd);
  const checked = numeric.bodies[0];
  const outbound = numericStages([createTrack(0, q.v1, [{ a: 0, v: q.v1 }])], q.T1 * 2, [
    { type: 'x', body: 0, value: q.L1, id: 'outbound-end', direction: 1 },
  ]);
  const T1Check = outbound.events.find((event) => event.id === 'outbound-end')?.t ?? NaN;
  let T2Check = 0;
  if (q.L2 > 0) {
    const returning = numericStages([createTrack(q.L1, -q.v2, [{ a: 0, v: -q.v2 }])], q.T2 * 2, [
      { type: 'x', body: 0, value: q.L1 - q.L2, id: 'return-end', direction: -1 },
    ]);
    T2Check = returning.events.find((event) => event.id === 'return-end')?.t ?? NaN;
  }
  const Q = (value: number, unit: string) => texQty(locale, value, unit);
  const answers: Answer[] = [
    {
      id: 'distance',
      label: L('Quãng đường', 'Distance travelled'),
      value: q.distance,
      unit: 'm',
      check: checked?.s ?? NaN,
    },
    {
      id: 'displacement',
      label: L('Độ dịch chuyển', 'Displacement'),
      value: q.displacement,
      unit: 'm',
      check: checked?.x ?? NaN,
    },
    {
      id: 'T1',
      label: L('Thời gian đi', 'Time going out'),
      value: q.T1,
      unit: 's',
      check: T1Check,
    },
    {
      id: 'T2',
      label: L('Thời gian lùi', 'Time backing up'),
      value: q.T2,
      unit: 's',
      check: T2Check,
    },
    {
      id: 'total_time',
      label: L('Tổng thời gian', 'Total time'),
      value: q.tEnd,
      unit: 's',
      check: T1Check + q.t2 + T2Check,
    },
    {
      id: 'average_speed',
      label: L('Tốc độ trung bình', 'Average speed'),
      value: q.averageSpeed,
      unit: 'm/s',
      check: (checked?.s ?? NaN) / numeric.time,
    },
    {
      id: 'average_velocity',
      label: L('Vận tốc trung bình', 'Average velocity'),
      value: q.averageVelocity,
      unit: 'm/s',
      check: (checked?.x ?? NaN) / numeric.time,
    },
  ];
  const displacementNote =
    q.displacement === 0
      ? L(
          'Robot kết thúc ở điểm xuất phát nên độ dịch chuyển bằng 0; quãng đường vẫn lớn hơn 0.',
          'The robot ends at its starting point, so displacement is zero even though it travels a positive distance.',
        )
      : q.displacement < 0
        ? L(
            'Robot lùi qua điểm xuất phát nên độ dịch chuyển âm theo chiều đã chọn ban đầu.',
            'The robot backs past its starting point, so displacement is negative in the chosen first direction.',
          )
        : L(
            'Robot kết thúc theo chiều đi ban đầu nên độ dịch chuyển dương.',
            'The robot ends in the original direction, so its displacement is positive.',
          );
  const notes = [displacementNote];
  if (q.L2 === 0)
    notes.push(
      L(
        'Khi L₂ = 0, robot không lùi; v₂ không ảnh hưởng đến kết quả.',
        'When L₂ = 0, the robot does not back up; v₂ has no effect on the result.',
      ),
    );
  return {
    answers,
    steps: [
      {
        text: L(
          'Thời gian đi bằng quãng đường chia cho tốc độ lúc đi:',
          'Time going out is distance divided by the outward speed:',
        ),
        tex: `T_1 = \\frac{L_1}{v_1} = \\frac{${Q(q.L1, 'm')}}{${Q(q.v1, 'm/s')}} = ${Q(q.T1, 's')}`,
      },
      {
        text: L(
          'Robot đứng yên ở đầu xa trong t₂; lúc lùi, độ dịch chuyển mang dấu âm:',
          'The robot waits at the far end for t₂; the return displacement is negative:',
        ),
        tex: `T_2 = \\frac{L_2}{v_2} = ${Q(q.T2, 's')},\\quad s = L_1 + L_2 = ${Q(q.distance, 'm')},\\quad d = L_1 - L_2 = ${Q(q.displacement, 'm')}`,
      },
      {
        text: L(
          'Tốc độ trung bình là s chia cho tổng thời gian T; vận tốc trung bình là d chia cho T:',
          'Average speed is s divided by the total time T; average velocity is d divided by T:',
        ),
        tex: `T = T_1+t_2+T_2 = ${Q(q.tEnd, 's')},\\quad \\frac{s}{T} = ${Q(q.averageSpeed, 'm/s')},\\quad \\frac{d}{T} = ${Q(q.averageVelocity, 'm/s')}`,
      },
    ],
    notes,
  };
}

function scienceCard(): ScienceCardData {
  return {
    title: TITLE,
    model: L(
      'Robot được mô hình hóa bằng một điểm. Robot đi đều, nghỉ ở đầu xa rồi lùi đều; hướng đổi tức thời.',
      'The robot is modelled by one point. It moves uniformly, waits at the far end, then backs up uniformly; its direction changes instantaneously.',
    ),
    equations: [
      { tex: 'T_1 = \\frac{L_1}{v_1},\\quad T_2 = \\frac{L_2}{v_2}' },
      { tex: 's = L_1 + L_2,\\quad d = L_1 - L_2' },
      { tex: 'T = T_1 + t_2 + T_2' },
      { tex: '\\frac{s}{T}', label: L('Tốc độ trung bình', 'Average speed') },
      { tex: '\\frac{d}{T}', label: L('Vận tốc trung bình', 'Average velocity') },
    ],
    assumptions: [
      L(
        'Bỏ qua thời gian đổi hướng; robot không tăng tốc, không giảm tốc và không quay thân.',
        'The direction change takes no time; the robot does not speed up, slow down or turn its body.',
      ),
      L(
        'Độ dịch chuyển d dương theo chiều đi ban đầu; quãng đường s luôn không âm.',
        'Displacement d is positive in the first direction; distance s is never negative.',
      ),
    ],
    validity: L(
      'Mô hình dùng các đoạn chuyển động thẳng đều và một khoảng nghỉ.',
      'The model uses uniform straight-line segments and one wait.',
    ),
    confidence: 'exact',
    confidenceNote: L(
      'Kết quả vị trí cuối và quãng đường được đối chiếu với tích phân DOPRI5 theo từng chặng.',
      'Final position and distance are cross-checked by stage-by-stage DOPRI5 integration.',
    ),
    method: L(
      'Tính chính xác theo từng chặng; DOPRI5 kiểm tra độc lập.',
      'Exact stage formulas; independent DOPRI5 check.',
    ),
    sources: [sgk10(4), sgk10(5), sgk10(7)],
    reviewStatus: 'pending',
    userIntervened: false,
  };
}

export const goAndReturn: PhysicsScene = {
  id: 'goAndReturn',
  engineId: 'phys.stages',
  title: TITLE,
  params: PARAMS,
  required: ['L1', 'v1', 't2', 'L2', 'v2'],
  defaults: GO_AND_RETURN_DEFAULTS,
  usesGravity: false,
  suggestedSpeed: (p) => {
    const total = goAndReturnInput(p).tEnd;
    return total <= 20 ? 1 : total <= 40 ? 2 : 4;
  },
  engineParams,
  exactState,
  scienceCard,
  solve: solution,
  graphs,
  bodies: [robot, farCone, endCone],
  view,
  draw: drawGoAndReturn,
  view3d: View3D,
};
