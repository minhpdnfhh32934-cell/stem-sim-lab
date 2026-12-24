import { lazy } from 'react';
import type { LocalizedText } from '@/core/data/dataset';
import { DIM } from '@/core/units';
import { L, gravityParam } from '../../common/scene-helpers';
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
import { DYNAMICS_CART } from '../../view3d/dynamicsDimensions';
import { COURSE_HEIGHTS, drawCoastingCart } from '../../view3d/dynamicsDrawing';
import { numericEnd } from '../scenes';
import { IS } from '../engine';
import {
  COASTING_CART_DEFAULTS,
  coastingArrival,
  coastingEngineParams,
  coastingInput,
} from './variants';

const speed: LocalizedText = L('Tốc độ ban đầu', 'Initial speed');
const massParam = {
  key: 'm',
  label: L('Khối lượng xe và tải', 'Cart and load mass'),
  symbol: 'm',
  kind: 'number' as const,
  dim: DIM.mass,
  unit: 'kg',
  min: 5,
  max: 60,
  step: 1,
};
const v0Param = {
  key: 'v0',
  label: speed,
  symbol: 'v_0',
  kind: 'number' as const,
  dim: DIM.velocity,
  unit: 'm/s',
  min: 0,
  max: 5,
  step: 0.5,
};
const lengthParam = {
  key: 'length',
  label: L('Chiều dài đến vạch đích', 'Distance to the finish line'),
  symbol: 'L',
  kind: 'number' as const,
  dim: DIM.length,
  unit: 'm',
  min: 2,
  max: 8,
  step: 0.5,
};

export function coastingView(p: Params): WorldBounds {
  const length = p.length ?? COASTING_CART_DEFAULTS.length;
  return { xMin: -1.1, xMax: length + 0.5, ...COURSE_HEIGHTS };
}

const body: BodyDef = {
  id: 'cart',
  label: L('Xe đẩy', 'Cart'),
  position: (s) => ({ x: (s[IS.s] ?? 0) - DYNAMICS_CART.length / 2, y: 0.2 }),
  radius: () => DYNAMICS_CART.length / 2,
  draggable: false,
  properties: (s, p) => [
    { label: L('Vị trí', 'Position'), symbol: 'x', value: s[IS.s] ?? 0, unit: 'm' },
    { label: L('Tốc độ', 'Speed'), symbol: 'v', value: s[IS.v] ?? p.v0 ?? 0, unit: 'm/s' },
    {
      label: L('Gia tốc ngang', 'Horizontal acceleration'),
      symbol: 'a',
      value: s[IS.a] ?? 0,
      unit: 'm/s^2',
    },
  ],
};

const graphs: GraphDef[] = [
  {
    id: 'position',
    title: L('Vị trí xe', 'Cart position'),
    yLabel: L('Vị trí (m)', 'Position (m)'),
    series: [{ id: 's', label: L('x', 'x'), value: (s) => s[IS.s] ?? 0 }],
  },
  {
    id: 'velocity',
    title: L('Tốc độ xe', 'Cart speed'),
    yLabel: L('Tốc độ (m/s)', 'Speed (m/s)'),
    series: [{ id: 'v', label: L('v', 'v'), value: (s) => s[IS.v] ?? 0 }],
  },
];

function solve(p: Params, locale: 'vi' | 'en'): Solution {
  const q = coastingInput(p);
  const time = coastingArrival(p);
  const check = numericEnd(q);
  const answers: Answer[] = [
    {
      id: 'acceleration',
      label: L('Gia tốc ngang', 'Horizontal acceleration'),
      value: 0,
      unit: 'm/s^2',
    },
  ];
  if (time !== null) {
    answers.push(
      {
        id: 'speed_end',
        label: L('Tốc độ tại vạch đích', 'Speed at the finish line'),
        value: q.v0,
        unit: 'm/s',
        ...(check ? { check: check.v } : {}),
      },
      {
        id: 'time_end',
        label: L('Thời gian đến vạch đích', 'Time to the finish line'),
        value: time,
        unit: 's',
        ...(check ? { check: check.t } : {}),
      },
    );
  }
  const n = (value: number, unit: string) => texQty(locale, value, unit);
  return {
    answers,
    steps: [
      {
        text: L(
          'Sau khi buông tay, hợp lực ngang bằng không.',
          'After release, the net horizontal force is zero.',
        ),
        tex: String.raw`F_{net,x}=0\;\Rightarrow\;a_x=0`,
      },
      {
        text: L(
          'Xe tiếp tục chuyển động thẳng đều; khối lượng không làm đổi tốc độ trong mô hình này.',
          'The cart continues at constant speed; mass does not change its speed in this model.',
        ),
        tex: String.raw`v=${n(q.v0, 'm/s')},\qquad x(t)=v_0t`,
      },
      ...(time === null
        ? [
            {
              text: L(
                'Xe bắt đầu đứng yên và không có lực kéo ngang, nên không đến vạch ở thời gian hữu hạn.',
                'The cart starts at rest and has no horizontal pull, so it does not reach the line in finite time.',
              ),
              tex: String.raw`v_0=0\;\Rightarrow\;x(t)=x_0`,
            },
          ]
        : [
            {
              text: L(
                'Thời gian đến vạch được tính từ quãng đường chia cho tốc độ.',
                'Time to the line is distance divided by speed.',
              ),
              tex: String.raw`t_{\mathrm{end}}=\frac{L}{v_0}=\frac{${n(q.length, 'm')}}{${n(q.v0, 'm/s')}}=${n(time, 's')}`,
            },
          ]),
    ],
  };
}

const view3d = lazy(() => import('./View3D'));

export const coastingCart: PhysicsScene = {
  id: 'coastingCart',
  title: L('Xe đẩy sau khi buông tay', 'Cart coasting after release'),
  engineId: 'phys.incline',
  required: ['m', 'v0', 'length'],
  usesGravity: true,
  params: [massParam, v0Param, lengthParam, gravityParam],
  defaults: COASTING_CART_DEFAULTS,
  engineParams: coastingEngineParams,
  validate: (p) =>
    (p.v0 ?? 0) >= 0 && (p.length ?? COASTING_CART_DEFAULTS.length) > 0
      ? []
      : [
          L(
            'Tốc độ không âm và quãng đường phải dương.',
            'Speed must be non-negative and distance must be positive.',
          ),
        ],
  scienceCard: (p) => ({
    title: L('Định luật I Newton', "Newton's first law"),
    model: L(
      'Xe đẩy trên đường nằm ngang tiếp tục chuyển động sau khi lực đẩy thôi tác dụng.',
      'A cart on a level track keeps moving after the push stops.',
    ),
    equations: [
      {
        tex: '\\sum F_x=0\\;\\Rightarrow\\;a_x=0',
        label: L('Hợp lực và gia tốc ngang', 'Net horizontal force and acceleration'),
      },
      {
        tex:
          (p.v0 ?? COASTING_CART_DEFAULTS.v0) > 0
            ? 'x=x_0+v_0t,\\qquad t_{\\mathrm{end}}=L/v_0'
            : 'x=x_0+v_0t',
        label: L('Chuyển động thẳng đều', 'Uniform motion'),
      },
    ],
    assumptions: [
      L(
        'Đường ray lý tưởng, nằm ngang; bỏ qua cản lăn, cản khí và quán tính quay của bánh. Bánh quay trong hình chỉ minh họa chuyển động lăn.',
        'Ideal level track; rolling resistance, air drag and wheel rotational inertia are omitted. The pictured wheel rotation only illustrates rolling.',
      ),
      L(
        'Kích thước và vật liệu của xe trong hình là giả định minh họa, không phải số đo của một xe cụ thể.',
        'The pictured cart dimensions and material appearance are illustrative assumptions, not measurements of a particular cart.',
      ),
    ],
    validity: L(
      'v₀ ≥ 0; hợp lực ngang bằng không trong suốt lượt chạy; quỹ đạo dừng tại vạch cuối.',
      'v₀ ≥ 0; the net horizontal force remains zero for the run; motion ends at the finish line.',
    ),
    confidence: 'exact',
    confidenceNote: L(
      'Nghiệm đóng của chuyển động thẳng đều được kiểm bằng nghiệm sự kiện DOPRI5 và engine phys.incline.',
      'The closed-form uniform-motion result is checked by a DOPRI5 event solution and the phys.incline engine.',
    ),
    method: L(
      'Engine dùng nghiệm chính xác gia tốc không đổi từng bước; trạng thái dừng ở vạch đích.',
      'The engine uses exact constant-acceleration steps and stops at the finish line.',
    ),
    userIntervened: false,
    sources: [sgk10(14), SRC.halliday],
  }),
  solve,
  graphs,
  bodies: [body],
  view: coastingView,
  draw: drawCoastingCart,
  trail: (s) => [{ x: s[IS.s] ?? 0, y: 0.45 }],
  view3d,
};
