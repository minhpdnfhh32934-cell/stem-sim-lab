import { lazy } from 'react';
import { DIM } from '@/core/units';
import { L, gravityParam } from '../../common/scene-helpers';
import { SRC, sgk10 } from '../../common/sources';
import { SYM } from '../../common/symbols';
import { texQty } from '../../common/tex';
import { drawBagSlide, bagSlideView } from './draw';
import type {
  Answer,
  BodyDef,
  GraphDef,
  ParamDef,
  Params,
  PhysicsScene,
  Solution,
  WorldBounds,
} from '../../types';
import { IS } from '../engine';
import {
  BAG_COURT_LENGTH,
  BAG_SIZE,
  BAG_SLIDE_DEFAULTS,
  bagDeceleration,
  bagEngineParams,
  bagInput,
  bagPassesLine,
  bagStopDistance,
  bagStopTime,
  numericBagLineSpeed,
  numericBagWork,
} from './variants';
import { numericStop } from '../../common/stop';
import { segments, stateAt } from '../model';

const initialSpeed: ParamDef = {
  key: 'v0',
  label: L('Tốc độ lúc thả tay', 'Speed at release'),
  symbol: 'v_0',
  kind: 'number',
  dim: DIM.velocity,
  unit: 'm/s',
  min: 0,
  max: 8,
  step: 0.05,
};
const friction: ParamDef = {
  key: 'mu',
  label: L('Hệ số ma sát trượt', 'Kinetic friction coefficient'),
  symbol: SYM.muKinetic,
  kind: 'number',
  dim: DIM.none,
  unit: '1',
  min: 0.1,
  max: 1,
  step: 0.05,
};
const mass: ParamDef = {
  key: 'm',
  label: L('Khối lượng túi', 'Bag mass'),
  symbol: 'm',
  kind: 'number',
  dim: DIM.mass,
  unit: 'kg',
  min: 0.5,
  max: 5,
  step: 0.5,
};
const line: ParamDef = {
  key: 'L',
  label: L('Khoảng cách đến vạch', 'Distance to the line'),
  symbol: 'L',
  kind: 'number',
  dim: DIM.length,
  unit: 'm',
  min: 1,
  max: 6,
  step: 0.1,
};

const body: BodyDef = {
  id: 'beanBag',
  label: L('Túi đậu', 'Bean bag'),
  position: (s) => ({ x: s[IS.s] ?? 0, y: 0.05 }),
  radius: () => 0.11,
  draggable: false,
  properties: (s, p) => [
    { label: L('Vị trí', 'Position'), symbol: 'x', value: s[IS.s] ?? 0, unit: 'm' },
    { label: L('Vận tốc', 'Velocity'), symbol: 'v', value: s[IS.v] ?? 0, unit: 'm/s' },
    {
      label: L('Lực ma sát', 'Friction force'),
      symbol: SYM.friction,
      value: s[IS.friction] ?? 0,
      unit: 'N',
    },
    { label: L('Khối lượng', 'Mass'), symbol: 'm', value: p.m ?? 1, unit: 'kg' },
  ],
};

const graphs: GraphDef[] = [
  {
    id: 'position',
    title: L('Vị trí theo thời gian', 'Position over time'),
    yLabel: L('x (m)', 'x (m)'),
    series: [{ id: 'x', label: L('x', 'x'), value: (s) => s[IS.s] ?? 0 }],
  },
  {
    id: 'velocity',
    title: L('Tốc độ theo thời gian', 'Speed over time'),
    yLabel: L('v (m/s)', 'v (m/s)'),
    series: [{ id: 'v', label: L('v', 'v'), value: (s) => s[IS.v] ?? 0 }],
  },
  {
    id: 'friction',
    title: L('Lực ma sát theo thời gian', 'Friction over time'),
    yLabel: L('Lực (N)', 'Force (N)'),
    series: [{ id: 'F_ms', label: SYM.friction, value: (s) => s[IS.friction] ?? 0 }],
  },
];

function pictureEnd(p: Params): number {
  return Math.min(BAG_COURT_LENGTH, Math.max((p.L ?? 3) + 1, bagStopDistance(p) + 0.5));
}

export function bagView(p: Params): WorldBounds {
  const end = pictureEnd(p);
  return { xMin: -0.75, xMax: end + 0.45, yMin: -0.35, yMax: 1.45 };
}

function solve(p: Params, locale: 'vi' | 'en'): Solution {
  const q = bagInput(p);
  const distance = bagStopDistance(p);
  const time = bagStopTime(p);
  const numeric = q.v0 === 0 ? { t: 0, s: 0 } : numericStop(q.muK * q.g, q.v0);
  const passed = bagPassesLine(p);
  const workCheck = numericBagWork(q);
  const line = p.L ?? BAG_SLIDE_DEFAULTS.L;
  const numericLineSpeed = passed ? numericBagLineSpeed(q, line) : null;
  const lineSpeed = passed ? Math.sqrt(Math.max(0, q.v0 * q.v0 - 2 * q.muK * q.g * line)) : null;
  const work = q.v0 === 0 ? 0 : -0.5 * q.m * q.v0 * q.v0;
  const N = (value: number, unit: string) => texQty(locale, value, unit);
  const rawGap = (p.L ?? BAG_SLIDE_DEFAULTS.L) - distance;
  const gap =
    Math.abs(rawGap) <= 1e-10 * Math.max(distance, p.L ?? BAG_SLIDE_DEFAULTS.L, 1) ? 0 : rawGap;
  const gapLabel =
    gap < 0
      ? L('Đã vượt qua vạch', 'Past the line')
      : gap > 0
        ? L('Còn thiếu đến vạch', 'Short of the line')
        : L('Dừng đúng vạch', 'Stopped on the line');
  const answers: Answer[] = [
    {
      id: 'stop_distance',
      label: L('Quãng đường dừng', 'Stopping distance'),
      value: distance,
      unit: 'm',
      ...(numeric ? { check: numeric.s } : {}),
    },
    {
      id: 'gap',
      label: gapLabel,
      value: gap,
      unit: 'm',
      ...(numeric ? { check: (p.L ?? 3) - numeric.s } : {}),
    },
    {
      id: 'stop_time',
      label: L('Thời gian đến khi dừng', 'Time until stop'),
      value: time,
      unit: 's',
      ...(numeric ? { check: numeric.t } : {}),
    },
  ];
  if (passed && lineSpeed !== null)
    answers.push({
      id: 'line_speed',
      label: L('Tốc độ khi qua vạch', 'Speed at the line'),
      value: lineSpeed,
      unit: 'm/s',
      ...(numericLineSpeed !== null ? { check: numericLineSpeed } : {}),
    });
  answers.push({
    id: 'friction_work',
    label: L('Công của lực ma sát', 'Work by friction'),
    value: work,
    unit: 'J',
    ...(workCheck !== null ? { check: workCheck } : {}),
  });

  const outside = distance > BAG_COURT_LENGTH;
  const steps =
    q.v0 === 0
      ? [
          {
            text: L(
              'Túi được thả khi đã đứng yên nên giữ nguyên tại chỗ; vạch còn cách đúng L.',
              'The bag is released from rest and stays where it is; the line remains a distance L away.',
            ),
            tex: String.raw`v_0=0\;\Rightarrow\;x_{\mathrm{stop}}=0,\quad\Delta=L`,
          },
          {
            text: L(
              'Khi túi đứng yên trên sân ngang, ma sát nghỉ cần bằng không và gia tốc bằng không.',
              'At rest on the level court, the required static friction and acceleration are both zero.',
            ),
            tex: String.raw`F_{\mathrm{ms}}=0\;\Rightarrow\;a=0`,
          },
          {
            text: L(
              'Thời gian đến trạng thái dừng và công ma sát đều bằng không.',
              'The time until the stopped state and friction work are both zero.',
            ),
            tex: String.raw`t_{\mathrm{stop}}=0,\qquad W_{\mathrm{ms}}=0`,
          },
        ]
      : [
          {
            text: L(
              'Sau khi buông tay, chỉ có ma sát trượt làm chậm túi; gia tốc hãm có độ lớn μg.',
              'After release, kinetic friction alone slows the bag; the braking acceleration has magnitude μg.',
            ),
            tex: `a_{\\mathrm{brake}}=\\mu g=${N(bagDeceleration(p), 'm/s^2')}`,
          },
          {
            text: L(
              'Dùng công thức chuyển động chậm dần đều để tìm vị trí và thời điểm dừng.',
              'Use constant deceleration to find the stopping position and time.',
            ),
            tex: `x_{\\mathrm{stop}}=\\frac{v_0^2}{2\\mu g}=${N(distance, 'm')},\\qquad t_{\\mathrm{stop}}=\\frac{v_0}{\\mu g}=${N(time, 's')}`,
          },
          {
            text: L(
              'Độ lệch có dấu bằng khoảng cách tới vạch trừ quãng đường dừng: dương là còn thiếu, âm là vượt qua.',
              'The signed gap is line distance minus stopping distance: positive means short, negative means past the line.',
            ),
            tex: `\\Delta=L-x_{\\mathrm{stop}}=${N(gap, 'm')}`,
          },
          {
            text: L(
              'Công của ma sát bằng độ giảm động năng; ở v₀ = 0, túi đã đứng yên ngay khi thả và vẫn ở chỗ cũ.',
              'Friction work equals the loss of kinetic energy; at v₀ = 0, the bag is already at rest on release and stays there.',
            ),
            tex: `W_{\\mathrm{ms}}=-\\frac{1}{2}mv_0^2=${N(work, 'J')}`,
          },
        ];
  if (passed && lineSpeed !== null)
    steps.splice(3, 0, {
      text: L(
        'Túi đi qua vạch trước khi dừng nên tốc độ tại vạch có nghĩa.',
        'The bag passes the line before it stops, so its speed at the line is defined.',
      ),
      tex: `v_L=\\sqrt{v_0^2-2\\mu gL}=${N(lineSpeed, 'm/s')}`,
    });
  if (outside)
    steps.push({
      text: L(
        'Điểm dừng nằm ngoài đoạn sân 8 m đang vẽ; engine vẫn tính chuyển động đến khi túi dừng.',
        'The stopping point lies beyond the pictured 8 m court; the engine still computes the motion until the bag stops.',
      ),
      tex: `x_{\\mathrm{stop}}=${N(distance, 'm')}>${N(BAG_COURT_LENGTH, 'm')}`,
    });
  return { answers, steps };
}

const view3d = lazy(() => import('./View3D'));

export const bagSlide: PhysicsScene = {
  id: 'bagSlide',
  title: L('Đẩy túi đậu vào vạch', 'Slide a bean bag to the line'),
  engineId: 'phys.incline',
  required: ['v0', 'mu', 'm', 'L'],
  usesGravity: true,
  params: [initialSpeed, friction, mass, line, gravityParam],
  defaults: BAG_SLIDE_DEFAULTS,
  engineParams: bagEngineParams,
  exactState: (p, t) => {
    const q = bagInput(p);
    const value = stateAt(segments(q), Math.max(0, t));
    const out = new Float64Array(6);
    out[IS.s] = value.s;
    out[IS.v] = value.v;
    out[IS.a] = value.a;
    out[IS.friction] = value.friction;
    out[IS.N] = q.m * q.g;
    out[IS.off] = 0;
    return out;
  },
  validate: (p) =>
    (p.mu ?? 0) > 0 && (p.m ?? 0) > 0 && (p.L ?? 0) > 0
      ? []
      : [
          L(
            'Hệ số ma sát, khối lượng và khoảng cách phải dương.',
            'Friction, mass and distance must be positive.',
          ),
        ],
  scienceCard: () => ({
    title: L('Lực ma sát', 'Friction'),
    model: L(
      'Một túi đậu trượt trên sân ngang sau khi được đẩy rồi buông tay; không có lực đẩy nào sau lúc thả.',
      'A bean bag slides on a level court after a push and release; no force pushes it afterwards.',
    ),
    equations: [
      {
        tex: 'v>0\\;\\Rightarrow\\;a=-\\mu g',
        label: L('Gia tốc do ma sát khi trượt', 'Friction acceleration while sliding'),
      },
      {
        tex: 'x_{\\mathrm{stop}}=\\frac{v_0^2}{2\\mu g}',
        label: L('Quãng đường dừng', 'Stopping distance'),
      },
      {
        tex: 't_{\\mathrm{stop}}=\\frac{v_0}{\\mu g}',
        label: L('Thời gian dừng', 'Stopping time'),
      },
      {
        tex: 'W_{\\mathrm{ms}}=-\\frac{1}{2}mv_0^2',
        label: L('Công của ma sát', 'Work by friction'),
      },
      {
        tex: 'x_{\\mathrm{stop}}>L\\;\\Rightarrow\\;v_L=\\sqrt{v_0^2-2\\mu gL}',
        label: L('Tốc độ ở vạch khi túi đi qua', 'Speed at the line when the bag passes it'),
      },
    ],
    assumptions: [
      L(
        'Ma sát Coulomb không đổi; sân ngang; không có lực đẩy sau lúc thả.',
        'Constant Coulomb friction on a level court; no push after release.',
      ),
      L(
        'Túi trượt tịnh tiến, không lăn; bỏ qua cản khí và biến dạng của túi.',
        'The bag translates without rolling; air drag and bag deformation are omitted.',
      ),
      L(
        'Khối lượng, kích thước, vật liệu và độ nhám bề mặt là giả định minh họa đang chờ rà soát.',
        'Mass, size, materials and surface roughness are illustrative assumptions pending review.',
      ),
    ],
    validity: L(
      '0 ≤ v₀ ≤ 8 m/s, 0,1 ≤ μ ≤ 1, m > 0, L > 0; vạch có thể nằm sau hoặc trước điểm dừng.',
      '0 ≤ v₀ ≤ 8 m/s, 0.1 ≤ μ ≤ 1, m > 0, L > 0; the line may lie before or after the stopping point.',
    ),
    confidence: 'exact',
    confidenceNote: L(
      'Quãng đường và thời gian dừng được so với numericStop; vận tốc ở vạch và công ma sát được tích phân bằng DOPRI5.',
      'Stopping distance and time are checked with numericStop; line speed and friction work use DOPRI5.',
    ),
    method: L(
      'Engine phys.incline dùng gia tốc không đổi chính xác và dừng tại thời điểm v = 0.',
      'The phys.incline engine uses exact constant-acceleration steps and ends at v = 0.',
    ),
    userIntervened: false,
    sources: [sgk10(15), sgk10(18), SRC.halliday],
  }),
  solve,
  graphs,
  bodies: [body],
  view: bagSlideView,
  draw: drawBagSlide,
  trail: (s) => [{ x: s[IS.s] ?? 0, y: BAG_SIZE.height / 2 }],
  view3d,
};
