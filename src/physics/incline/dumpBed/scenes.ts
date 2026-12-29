import { lazy } from 'react';
import { DIM } from '@/core/units';
import { L, gravityParam, signErrors, slantErrors } from '../../common/scene-helpers';
import { SRC, sgk10 } from '../../common/sources';
import { SYM, both, sym } from '../../common/symbols';
import { texQty } from '../../common/tex';
import { drawDumpBed, dumpCrateCenter } from './draw';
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
import { segments, stateAt } from '../model';
import {
  dumpAcceleration,
  dumpCriticalAngle,
  dumpEdgeSpeed,
  dumpEdgeTime,
  dumpEngineParams,
  dumpInput,
  dumpSlides,
  forceCriticalAngle,
  numericDumpEdge,
  DUMP_TRUCK_LAYOUT,
  DUMP_BED_DEFAULTS,
} from './variants';
import { accelFor, forces } from '../model';

function dumpAutoDefaults(
  params: Params,
  sources: Record<string, 'problem' | 'default' | 'user'>,
): Params {
  const out = { ...params };
  // A single coefficient supplied in a problem describes both types. A learner changing one of
  // them changes that one only: static and kinetic friction are what this lesson compares.
  if (sources.muS === 'default' && sources.muK === 'problem' && params.muK !== undefined)
    out.muS = params.muK;
  if (sources.muK === 'default' && sources.muS === 'problem' && params.muS !== undefined)
    out.muK = params.muS;
  return out;
}

const angle: ParamDef = {
  key: 'theta',
  label: L('Góc nâng sàn', 'Bed angle'),
  symbol: '\\theta',
  kind: 'number',
  dim: DIM.none,
  unit: 'deg',
  min: 0,
  max: 50,
  step: 1,
};
const muStatic: ParamDef = {
  key: 'muS',
  label: L('Hệ số ma sát nghỉ', 'Static friction coefficient'),
  symbol: SYM.muStatic,
  kind: 'number',
  dim: DIM.none,
  unit: '1',
  min: 0,
  max: 1,
  step: 0.05,
};
const muKinetic: ParamDef = {
  key: 'muK',
  label: L('Hệ số ma sát trượt', 'Kinetic friction coefficient'),
  symbol: SYM.muKinetic,
  kind: 'number',
  dim: DIM.none,
  unit: '1',
  min: 0,
  max: 1,
  step: 0.05,
};
const mass: ParamDef = {
  key: 'm',
  label: L('Khối lượng thùng', 'Crate mass'),
  symbol: 'm',
  kind: 'number',
  dim: DIM.mass,
  unit: 'kg',
  min: 5,
  max: 100,
  step: 5,
};
const tailGap: ParamDef = {
  key: 'd',
  label: L('Khoảng cách đến mép đuôi', 'Distance to the tail edge'),
  symbol: 'd',
  kind: 'number',
  dim: DIM.length,
  unit: 'm',
  min: 1,
  // Farther up, the crate would stand in the headboard.
  max: 2.7,
  step: 0.1,
};

function view(): WorldBounds {
  return { xMin: -0.5, xMax: DUMP_TRUCK_LAYOUT.rails.endX + 0.4, yMin: -0.45, yMax: 4.45 };
}

const body: BodyDef = {
  id: 'crate',
  label: L('Thùng hàng', 'Crate'),
  position: (s, p) => dumpCrateCenter(p, s),
  radius: () => 0.43,
  draggable: false,
  properties: (s, p) => [
    {
      label: L('Khoảng cách mép dưới đến đuôi', 'Lower edge to tail'),
      symbol: 's',
      value: s[IS.s] ?? p.d ?? 2.4,
      unit: 'm',
    },
    {
      label: L('Vận tốc dọc sàn', 'Velocity along the bed'),
      symbol: 'v',
      value: s[IS.v] ?? 0,
      unit: 'm/s',
    },
    {
      label: L('Lực ma sát', 'Friction force'),
      symbol: SYM.friction,
      value: s[IS.friction] ?? 0,
      unit: 'N',
    },
    { label: L('Phản lực', 'Normal force'), symbol: 'N', value: s[IS.N] ?? 0, unit: 'N' },
  ],
};

const graphs: GraphDef[] = [
  {
    id: 'position',
    title: L('Vị trí mép thùng', 'Crate lower-edge position'),
    yLabel: L('s (m)', 's (m)'),
    series: [{ id: 's', label: L('s', 's'), value: (s) => s[IS.s] ?? 0 }],
  },
  {
    id: 'velocity',
    title: L('Vận tốc dọc sàn', 'Velocity along the bed'),
    yLabel: L('v (m/s)', 'v (m/s)'),
    series: [{ id: 'v', label: L('v', 'v'), value: (s) => s[IS.v] ?? 0 }],
  },
  {
    id: 'friction',
    title: L('Lực ma sát', 'Friction force'),
    yLabel: L('Lực (N)', 'Force (N)'),
    series: [{ id: 'F_ms', label: SYM.friction, value: (s) => s[IS.friction] ?? 0 }],
  },
];

function solve(p: Params, locale: 'vi' | 'en'): Solution {
  const q = dumpInput(p);
  const critical = dumpCriticalAngle(p);
  const slides = dumpSlides(p);
  const acceleration = dumpAcceleration(p);
  const time = dumpEdgeTime(p);
  const speed = dumpEdgeSpeed(p);
  const numeric = slides ? numericDumpEdge(q, q.s0) : null;
  const componentForces = forces(q);
  const angleCheck = forceCriticalAngle(p);
  const N = (v: number, u: string) => texQty(locale, v, u);
  const S = sym(locale);
  const answers: Answer[] = [
    {
      id: 'critical_angle',
      label: L('Góc tới hạn để bắt đầu trượt', 'Critical angle to start sliding'),
      value: critical,
      unit: 'deg',
      check: angleCheck,
    },
  ];
  if (slides && time !== null && speed !== null) {
    answers.push(
      {
        id: 'acceleration',
        label: L('Độ lớn gia tốc dọc sàn', 'Magnitude of the acceleration along the bed'),
        value: acceleration,
        unit: 'm/s^2',
        check: Math.abs(accelFor(q, 0).a),
      },
      {
        id: 'time_edge',
        label: L('Thời gian tới mép đuôi', 'Time to the tail edge'),
        value: time,
        unit: 's',
        ...(numeric ? { check: numeric.t } : {}),
      },
      {
        id: 'speed_edge',
        label: L('Tốc độ ở mép đuôi', 'Speed at the tail edge'),
        value: speed,
        unit: 'm/s',
        ...(numeric ? { check: Math.abs(numeric.v) } : {}),
      },
      {
        id: 'friction_heat',
        label: L('Nhiệt do ma sát tạo ra', 'Heat made by friction'),
        value: (p.muK ?? 0.3) * componentForces.N * q.s0,
        unit: 'J',
        ...(numeric ? { check: numeric.heat } : {}),
      },
    );
  } else {
    answers.push(
      {
        id: 'static_friction',
        label: L('Lực ma sát nghỉ cần có', 'Required static friction'),
        value: Math.abs(componentForces.drive),
        unit: 'N',
      },
      {
        id: 'max_static_friction',
        label: L('Lực ma sát nghỉ cực đại', 'Maximum static friction'),
        value: componentForces.staticMax,
        unit: 'N',
      },
    );
  }
  answers.push({
    id: 'angle_excess',
    label: L('Góc sàn trừ góc tới hạn', 'Bed angle minus the critical angle'),
    value: q.theta - critical,
    unit: 'deg',
    check: q.theta - angleCheck,
  });

  const steps = [
    {
      text: L(
        'So sánh thành phần trọng lực dọc sàn với ma sát nghỉ cực đại để tìm góc tới hạn.',
        'Compare gravity along the bed with maximum static friction to find the critical angle.',
      ),
      tex: `mg\\sin\\theta_c=${S.muStatic}mg\\cos\\theta_c,\\qquad\\theta_c=\\arctan${S.muStatic}=${N(critical, 'deg')}`,
    },
  ];
  if (slides && time !== null && speed !== null) {
    steps.push(
      {
        text: L(
          'Vì θ lớn hơn góc tới hạn, thùng trượt xuống dọc sàn; ma sát trượt, nếu có, hướng lên dọc sàn.',
          'Since θ exceeds the critical angle, the crate slides down the bed; kinetic friction, when present, points up it.',
        ),
        tex: `|a|=g(\\sin\\theta-${S.muKinetic}\\cos\\theta)=${N(acceleration, 'm/s^2')}`,
      },
      {
        text: L(
          'Thùng bắt đầu từ nghỉ; khi mép dưới của thùng tới mép đuôi, tốc độ là |v| và lượt chạy kết thúc.',
          'The crate starts from rest; when its lower edge reaches the tail its speed is |v|, and the run ends.',
        ),
        tex: `t=\\sqrt{\\frac{2d}{|a|}}=${N(time, 's')},\\qquad |v|=\\sqrt{2|a|d}=${N(speed, 'm/s')}`,
      },
      {
        text: L(
          'Công của lực ma sát chuyển thành nhiệt trong mô hình.',
          'Friction work is converted to heat in this model.',
        ),
        tex: `Q=${S.muKinetic}Nd=${N((p.muK ?? 0.3) * componentForces.N * q.s0, 'J')}`,
      },
    );
  } else {
    steps.push(
      {
        text: L(
          'Ngay cả ở đúng góc tới hạn, ma sát nghỉ vẫn cân bằng thành phần trọng lực nên thùng đứng yên.',
          'At the exact critical angle, static friction still balances gravity along the bed, so the crate stays at rest.',
        ),
        tex: `${S.staticFriction}=mg\\sin\\theta=${N(Math.abs(componentForces.drive), 'N')}\\;\\le\\;${S.muStatic}N=${N(componentForces.staticMax, 'N')}`,
      },
      {
        text: L(
          'Hợp lực dọc sàn bằng không nên gia tốc bằng không; không có thời gian hay tốc độ tới mép để báo cáo.',
          'The net force along the bed is zero, so acceleration is zero; there is no edge-arrival time or speed to report.',
        ),
        tex: `${S.resultant}=${S.staticFriction}-mg\\sin\\theta=0\\;\\Rightarrow\\;a=0`,
      },
    );
  }
  return { answers, steps };
}

const view3d = lazy(() => import('./View3D'));

export const dumpBed: PhysicsScene = {
  id: 'dumpBed',
  suggestedSpeed: () => 0.5,
  title: L('Thùng hàng trên xe ben', 'A crate on a tipper bed'),
  engineId: 'phys.incline',
  required: ['theta', 'muS', 'muK', 'm', 'd'],
  usesGravity: true,
  params: [angle, muStatic, muKinetic, mass, tailGap, gravityParam],
  defaults: DUMP_BED_DEFAULTS,
  autoDefaults: dumpAutoDefaults,
  engineParams: dumpEngineParams,
  exactState: (p, t) => {
    const q = dumpInput(p);
    const motion = segments(q);
    const queryTime = Math.max(0, t);
    const value = stateAt(motion, queryTime);
    const tail = motion.find((segment) => segment.end === 'bottom');
    // At the edge by the engine's own rule: past the event, or as near to it as rounding.
    const off =
      tail !== undefined &&
      (queryTime >= tail.t1 || (value.v < 0 && value.s <= 1e-12 * (q.length + 1)));
    const out = new Float64Array(6);
    out[IS.s] = off ? 0 : value.s;
    out[IS.v] = value.v;
    out[IS.a] = off ? 0 : value.a;
    out[IS.friction] = value.friction;
    out[IS.N] = forces(q).N;
    out[IS.off] = off ? 1 : 0;
    return out;
  },
  validate: (p) => [
    ...signErrors(dumpBed.params, p, ['m', 'g'], ['d', 'muS', 'muK']),
    ...slantErrors(dumpBed.params, p, 'theta'),
    ...((p.muK ?? 0.3) <= (p.muS ?? 0.4)
      ? []
      : [
          L(
            'Hệ số ma sát trượt không được lớn hơn hệ số ma sát nghỉ.',
            'The kinetic friction coefficient cannot exceed the static one.',
          ),
        ]),
  ],
  scienceCard: () => ({
    title: L('Lực ma sát', 'Friction'),
    model: L(
      'Thùng trên sàn xe ben nghiêng cố định; s là khoảng cách mép dưới của thùng tới mép đuôi. Chiều dương hướng lên dọc sàn nên v âm khi thùng trượt xuống.',
      'A crate sits on a fixed-angle tipper bed; s is the distance from its lower edge to the tail. Positive is up the bed, so v is negative while the crate slides down.',
    ),
    equations: [
      {
        tex: both((s) => `\\theta_c=\\arctan${s.muStatic}`),
        label: L('Góc tới hạn', 'Critical angle'),
      },
      { tex: 'N=mg\\cos\\theta', label: L('Phản lực', 'Normal force') },
      {
        tex: both((s) => `|a|=g(\\sin\\theta-${s.muKinetic}\\cos\\theta)`),
        label: L('Độ lớn gia tốc khi trượt', 'Magnitude of the acceleration while sliding'),
      },
      {
        tex: both((s) => `${s.staticFriction}=mg\\sin\\theta\\le${s.muStatic}N`),
        label: L('Điều kiện đứng yên', 'Static balance condition'),
      },
      {
        tex: both((s) => `Q=${s.muKinetic}N\\ell`),
        label: L(
          'Nhiệt ma sát (ℓ là quãng trượt; ℓ = 0 khi đứng yên)',
          'Friction heat (ℓ is sliding distance; ℓ = 0 at rest)',
        ),
      },
    ],
    assumptions: [
      L(
        'Ma sát Coulomb; μₜ ≤ μₙ; góc sàn không đổi trong một lượt chạy.',
        'Coulomb friction; μₖ ≤ μₛ; the bed angle stays fixed during a run.',
      ),
      L(
        'Thùng trượt tịnh tiến; không lật, không lăn; bỏ qua cản không khí và biến dạng.',
        'The crate translates without tipping or rolling; air drag and deformation are omitted.',
      ),
      L(
        'Khối lượng, kích thước xe và thùng, vật liệu và hình dáng đều là giả định minh họa đang chờ rà soát.',
        'Mass, truck and crate dimensions, materials and appearance are illustrative assumptions pending review.',
      ),
    ],
    validity: L(
      '0° ≤ θ ≤ 50°, m > 0, 0 ≤ μₜ ≤ μₙ ≤ 1; mặt sàn đủ dài để thùng tới mép đuôi.',
      '0° ≤ θ ≤ 50°, m > 0, 0 ≤ μₖ ≤ μₛ ≤ 1; the bed is long enough for the crate to reach its tail.',
    ),
    confidence: 'exact',
    confidenceNote: L(
      'Góc tới hạn được so với cách chia đôi trên các thành phần lực; khi thùng trượt, chuyển động được so với sự kiện mép đuôi tích phân bằng DOPRI5.',
      'The critical angle is checked by bisection on the force components; when the crate slides, its motion is checked against a DOPRI5 tail-edge event.',
    ),
    method: L(
      'Giữa các sự kiện, engine phys.incline dùng gia tốc không đổi chính xác.',
      'Between events, phys.incline uses exact constant-acceleration steps.',
    ),
    userIntervened: false,
    sources: [sgk10(15), sgk10(18), SRC.halliday],
  }),
  solve,
  graphs,
  bodies: [body],
  view,
  draw: drawDumpBed,
  trail: (s, p) => {
    const point = dumpCrateCenter(p, s);
    return [point];
  },
  view3d,
};
