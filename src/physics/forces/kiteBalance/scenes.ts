import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import { formatDeviation } from '@/app/sim/numbers';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { compareCheck } from '@/physics/tolerance';
import { L, gravityParam, signErrors, slantErrors } from '@/physics/common/scene-helpers';
import { SRC, sgk10 } from '@/physics/common/sources';
import { SYM, both, sym } from '@/physics/common/symbols';
import { texNum, texQty } from '@/physics/common/tex';
import type { Answer, BodyDef, GraphDef, Params, PhysicsScene, Solution } from '@/physics/types';
import { FC } from '@/physics/forces/engine';
import {
  checkKiteBalance,
  kiteBalanceInput,
  kiteForceParams,
  kiteLayout,
  solveKiteBalance,
} from './model';
import { KITE_BALANCE_DEFAULTS } from './variants';
import { drawKiteBalance } from './draw';

const TITLE = L('Diều đứng yên trong gió', 'A kite held still by the wind');
const KiteBalance3DView = lazy(() => import('./View3D'));

function measured(p: Params) {
  const q = kiteBalanceInput(p);
  return { q, result: solveKiteBalance(q), check: checkKiteBalance(q) };
}

const kite: BodyDef = {
  id: 'kite',
  label: L('Diều', 'Kite'),
  position: (_state, p) => {
    const [x, y] = kiteLayout(kiteBalanceInput(p)).centre;
    return { x, y };
  },
  radius: () => 0.5,
  draggable: false,
  properties: (_state, p) => {
    const { q, result } = measured(p);
    return [
      { label: L('Trọng lực', 'Weight'), symbol: SYM.weight, value: result.weight, unit: 'N' },
      { label: L('Lực căng dây', 'String tension'), symbol: 'T', value: q.T, unit: 'N' },
      {
        label: L('Lực nâng của không khí', 'Air lift'),
        symbol: 'F_L',
        value: result.lift,
        unit: 'N',
      },
      {
        label: L('Lực cản của không khí', 'Air drag'),
        symbol: 'F_D',
        value: result.drag,
        unit: 'N',
      },
      {
        label: L('Toàn bộ lực của gió', 'Whole force of the wind'),
        symbol: 'R',
        value: result.airForce,
        unit: 'N',
      },
    ];
  },
};

function view(p: Params) {
  const q = kiteBalanceInput(p);
  const [kx, ky] = kiteLayout(q).centre;
  return { xMin: -1.2, xMax: kx + 2.3, yMin: -0.3, yMax: ky + 2.1 };
}

function solve(p: Params, locale: Locale): Solution {
  const { q, result, check } = measured(p);
  const n = (v: number) => texNum(locale, v);
  const Q = (v: number, unit: string) => texQty(locale, v, unit);
  const S = sym(locale);
  const answers: Answer[] = [
    {
      id: 'lift',
      label: L('Lực nâng của gió', 'Lift of the wind'),
      value: result.lift,
      unit: 'N',
      check: check.lift,
    },
    {
      id: 'lift_excess',
      label: L('Lực nâng lớn hơn trọng lực', 'Lift beyond the weight'),
      value: result.liftExcess,
      unit: 'N',
      check: check.liftExcess,
    },
    {
      id: 'lift_weight_ratio',
      label: L('Lực nâng gấp mấy lần trọng lực', 'Lift divided by weight'),
      value: result.liftWeightRatio,
      unit: '1',
      check: check.lift / result.weight,
    },
    {
      id: 'drag',
      label: L('Lực cản của gió', 'Drag of the wind'),
      value: result.drag,
      unit: 'N',
      check: check.drag,
    },
    {
      id: 'air_force',
      label: L('Toàn bộ lực của gió', 'Whole force of the wind'),
      value: result.airForce,
      unit: 'N',
      check: check.airForce,
    },
    {
      id: 'air_angle',
      label: L('Lực ấy chếch lên so với phương ngang', 'That force above the horizontal'),
      value: result.airAngle,
      unit: 'deg',
      check: check.airAngle,
    },
  ];
  const steps = [
    {
      text: L(
        'Diều đứng yên nên ba lực cân bằng: trọng lực, lực căng dây và lực của gió (lực nâng hướng lên, lực cản theo chiều gió).',
        'The kite is at rest, so three forces balance: its weight, the string tension and the force of the wind (lift upwards, drag along the wind).',
      ),
      tex: `${S.weightVec} + \\vec{T} + \\vec{F}_L + \\vec{F}_D = \\vec{0}`,
    },
    {
      text: L(
        'Theo phương thẳng đứng, lực nâng đỡ trọng lực và cả phần dây kéo xuống:',
        'Vertically, the lift carries the weight and the downward pull of the string:',
      ),
      tex: `F_L = mg + T\\sin\\theta = ${n(q.m)}\\cdot ${n(q.g)} + ${n(q.T)}\\cdot\\sin ${Q(q.theta, 'deg')} = ${Q(result.lift, 'N')}`,
    },
    {
      text: L(
        'Vậy lực nâng không bằng trọng lực: nó lớn hơn đúng phần thẳng đứng của lực căng.',
        'So the lift is not equal to the weight: it is larger by the vertical part of the tension.',
      ),
      tex: `F_L - ${S.weight} = T\\sin\\theta = ${Q(result.liftExcess, 'N')}`,
    },
    {
      text: L(
        'Theo phương ngang, dây giữ diều lại trước lực cản của gió:',
        'Horizontally, the string holds the kite against the drag:',
      ),
      tex: `F_D = T\\cos\\theta = ${n(q.T)}\\cdot\\cos ${Q(q.theta, 'deg')} = ${Q(result.drag, 'N')}`,
    },
    {
      text: L(
        'Độ lớn và hướng của toàn bộ lực gió tác dụng lên diều:',
        'Size and direction of the whole force of the wind on the kite:',
      ),
      tex: `R = \\sqrt{F_L^2 + F_D^2} = ${Q(result.airForce, 'N')},\\qquad \\tan\\varphi = \\frac{F_L}{F_D} \\;\\Rightarrow\\; \\varphi = ${Q(result.airAngle, 'deg')}`,
    },
  ];
  return {
    answers,
    steps,
    notes: [
      L(
        'Lực nâng này do gió thổi vào diều, không phải lực đẩy Archimedes: gió lặng thì không còn.',
        'This lift comes from the wind on the kite, not from Archimedes’ upthrust: in still air it is gone.',
      ),
      L(
        'Chưa biết tốc độ gió và hệ số nâng của diều, nên bài này chỉ tìm được các lực.',
        'The wind speed and the kite’s lift coefficient are not given, so only the forces can be found.',
      ),
    ],
  };
}

function card(p: Params): ScienceCardData {
  const { check } = measured(p);
  const checks = solve(p, 'vi').answers.filter((answer) => answer.check !== undefined);
  const verdicts = checks.map((answer) => compareCheck(answer.value, answer.check ?? Number.NaN));
  const deviation = Math.max(...verdicts.map((verdict) => verdict.deviation));
  const agreed = verdicts.every((verdict) => verdict.agrees) && check.balanced;
  return {
    title: TITLE,
    model: L(
      'Diều đứng yên khi gió ổn định thổi theo +x. Trọng lực, lực căng dây và hợp lực của không khí cùng tác dụng lên diều; lực nâng hướng lên và lực cản cùng chiều gió.',
      'A kite stays at rest in a steady wind along +x. Weight, string tension and the resultant air force act on the kite; lift points up and drag points with the wind.',
    ),
    equations: [
      { tex: both((s) => `${s.weight}=mg`), label: L('Trọng lực', 'Weight') },
      {
        tex: 'F_D=T\\cos\\theta,\\qquad F_L=mg+T\\sin\\theta',
        label: L('Cân bằng theo hai trục', 'Balance along both axes'),
      },
      { tex: 'R=\\sqrt{F_L^2+F_D^2}', label: L('Toàn bộ lực của gió', 'Whole force of the wind') },
      {
        tex: both(
          (s) =>
            `F_D\\cos\\theta+(F_L-${s.weight})\\sin\\theta=T,\\quad (F_L-${s.weight})\\cos\\theta=F_D\\sin\\theta`,
        ),
        label: L('Chiếu theo dây và phương vuông góc', 'Projection along and across the string'),
      },
    ],
    assumptions: [
      L(
        'Dây không khối lượng, thẳng và căng; diều cân bằng tĩnh nên không gia tốc.',
        'The string is massless, straight and taut; the kite is in static equilibrium with no acceleration.',
      ),
      L(
        'Gió ổn định theo +x. T, m và θ là các dữ kiện minh họa; kích thước diều, dây, cọc và cân lò xo cũng là giả định minh họa.',
        'The wind is steady along +x. T, m and θ are illustrative inputs; kite, string, stake and spring-balance dimensions are illustrative assumptions too.',
      ),
      L(
        'Lực nâng này là lực khí động do chuyển động tương đối của không khí, không phải lực đẩy Archimedes.',
        'This lift is an aerodynamic force from relative air motion, not Archimedes’ upthrust.',
      ),
      L(
        'Chỉ xét cân bằng lực, không xét moment: các lực đều vẽ từ tâm diều, góc nghiêng của diều chỉ là minh họa.',
        'Only the balance of forces is considered, not moments: all forces are drawn from the kite’s centre, and the tilt of the kite is an illustration.',
      ),
    ],
    validity: L(
      'Chỉ mô tả cân bằng lực tĩnh với gió đều; không mô tả dao động, xoáy, hình dạng khí động hay lực tác dụng lên diều đang chuyển động. Không thể tìm tốc độ gió hoặc hệ số nâng khi chưa có dữ kiện bổ sung.',
      'Valid only for static force balance in steady wind; it does not model oscillation, turbulence, aerodynamic shape or a moving kite. Wind speed and lift coefficient cannot be found without additional data.',
    ),
    confidence: agreed ? 'exact' : 'approx',
    confidenceNote: L(
      `Các lực khớp với phép chiếu theo dây và hợp lực bằng 0 (độ lệch lớn nhất ${formatDeviation('vi', deviation)}).`,
      `The forces agree with string-axis projection and zero resultant (largest deviation ${formatDeviation('en', deviation)}).`,
    ),
    method: L(
      'Cân bằng lực theo phương ngang và phương thẳng đứng. Kiểm tra bằng đường khác: chiếu theo dây và vuông góc với dây, dùng tam giác lực, và cộng ba lực theo từng trục.',
      'Force balance along the horizontal and the vertical. Checked another way: projections along and across the string, the triangle of forces, and the sum of the three forces along each axis.',
    ),
    sources: [sgk10(13), sgk10(19), SRC.halliday],
    userIntervened: false,
    reviewStatus: 'pending',
  };
}

const graphs: GraphDef[] = [
  {
    id: 'speed',
    title: L('Tốc độ theo thời gian', 'Speed over time'),
    yLabel: L('Tốc độ (m/s)', 'Speed (m/s)'),
    series: [
      {
        id: 'v',
        label: L('Diều', 'Kite'),
        value: (state) => Math.hypot(state[FC.vx] ?? 0, state[FC.vy] ?? 0),
      },
    ],
  },
  {
    id: 'forces',
    title: L('Các lực không đổi theo thời gian', 'Constant forces over time'),
    yLabel: L('Lực (N)', 'Force (N)'),
    series: [
      {
        id: 'P',
        label: L('Trọng lực P', 'Weight F_g'),
        value: (_state, p) => solveKiteBalance(kiteBalanceInput(p)).weight,
      },
      {
        id: 'T',
        label: L('Lực căng dây', 'String tension'),
        value: (_state, p) => kiteBalanceInput(p).T,
      },
      {
        id: 'FL',
        label: L('Lực nâng', 'Lift'),
        value: (_state, p) => solveKiteBalance(kiteBalanceInput(p)).lift,
      },
      {
        id: 'FD',
        label: L('Lực cản', 'Drag'),
        value: (_state, p) => solveKiteBalance(kiteBalanceInput(p)).drag,
      },
    ],
  },
];

export const kiteBalance: PhysicsScene = {
  id: 'kiteBalance',
  title: TITLE,
  required: [],
  engineId: 'phys.forces',
  engineParams: (p) => kiteForceParams(kiteBalanceInput(p)),
  exactState: () => new Float64Array([0, 0, 0, 0]),
  usesGravity: true,
  params: [
    {
      key: 'm',
      label: L('Khối lượng diều', 'Kite mass'),
      symbol: 'm',
      kind: 'number',
      dim: DIM.mass,
      unit: 'kg',
      min: 0.1,
      max: 1,
      step: 0.05,
    },
    {
      key: 'T',
      label: L('Lực căng dây trên cân lò xo', 'String tension on the spring balance'),
      symbol: 'T',
      kind: 'number',
      dim: DIM.force,
      unit: 'N',
      min: 1,
      max: 20,
      step: 0.5,
    },
    {
      key: 'theta',
      label: L('Góc dây so với phương ngang', 'String angle to the horizontal'),
      symbol: '\\theta',
      kind: 'number',
      dim: DIM.none,
      unit: 'deg',
      min: 20,
      max: 80,
      step: 1,
    },
    gravityParam,
  ],
  defaults: { ...KITE_BALANCE_DEFAULTS },
  // Past the vertical the kite would fly upwind: its drag would come out negative.
  validate: (p) => [
    ...signErrors(kiteBalance.params, p, ['m', 'T', 'g']),
    ...slantErrors(kiteBalance.params, p, 'theta'),
  ],
  view3d: KiteBalance3DView,
  scienceCard: card,
  solve,
  graphs,
  bodies: [kite],
  view,
  draw: drawKiteBalance,
};
