import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { L, gravityParam, rangeErrors } from '../../common/scene-helpers';
import { SRC, sgk10 } from '../../common/sources';
import { SYM, both, sym } from '../../common/symbols';
import { texNum, texQty } from '../../common/tex';
import type { BodyDef, GraphDef, ParamDef, Params, PhysicsScene, Solution } from '../../types';
import { IS } from '../engine';
import { HANDLE, drawRampWinch, rampView } from './draw';
import {
  RAMP_CRATE,
  RAMP_LIFT,
  RAMP_SLIDER,
  RAMP_WINCH_DEFAULTS,
  numericClimb,
  rampEngineParams,
  rampInput,
  rampLayout,
  rampLengthAt,
  rampStateAt,
  rampWorks,
} from './model';

const PARAMS: ParamDef[] = [
  {
    key: 'L',
    label: L('Chiều dài dốc', 'Ramp length'),
    symbol: 'L',
    kind: 'number',
    dim: DIM.length,
    unit: 'm',
    ...RAMP_SLIDER,
  },
  {
    key: 'm',
    label: L('Khối lượng thùng', 'Mass of the crate'),
    symbol: 'm',
    kind: 'number',
    dim: DIM.mass,
    unit: 'kg',
    min: 20,
    max: 100,
    step: 1,
  },
  {
    key: 'mu',
    label: L('Hệ số ma sát trượt', 'Kinetic friction coefficient'),
    symbol: SYM.muKinetic,
    kind: 'number',
    dim: DIM.none,
    unit: '1',
    min: 0,
    max: 0.6,
    step: 0.01,
  },
  {
    key: 'v',
    label: L('Tốc độ kéo', 'Speed of the rope'),
    symbol: 'v',
    kind: 'number',
    dim: DIM.velocity,
    unit: 'm/s',
    min: 0.2,
    max: 0.8,
    step: 0.05,
  },
  gravityParam,
];

const crate: BodyDef = {
  id: 'crate',
  label: L('Thùng hàng', 'Crate'),
  position: (s, p) => rampLayout(rampInput(p)).crate(s[IS.s] ?? 0),
  radius: () => RAMP_CRATE / 2,
  draggable: false,
  properties: (s, p) => {
    const q = rampInput(p);
    const w = rampWorks(q, s[IS.s] ?? 0);
    return [
      {
        label: L('Quãng đường đã đi', 'Distance moved'),
        symbol: 's',
        value: s[IS.s] ?? 0,
        unit: 'm',
      },
      { label: L('Lực kéo', 'Pull'), symbol: 'F', value: q.F, unit: 'N' },
      {
        label: L('Lực ma sát', 'Friction force'),
        symbol: SYM.friction,
        value: q.friction,
        unit: 'N',
      },
      {
        label: L('Công của lực kéo', 'Work of the pull'),
        symbol: SYM.workPull,
        value: w.pull,
        unit: 'J',
      },
    ];
  },
};

const foot: BodyDef = {
  id: 'foot',
  label: L('Chân dốc', 'Foot of the ramp'),
  position: (_s, p) => ({ x: rampLayout(rampInput(p)).foot - HANDLE, y: 0 }),
  radius: () => 0.15,
  draggable: true,
  dragTo: (x) => ({ L: rampLengthAt(x + HANDLE) }),
  properties: (_s, p) => {
    const q = rampInput(p);
    return [
      { label: L('Chiều dài dốc', 'Ramp length'), symbol: 'L', value: q.L, unit: 'm' },
      { label: L('Góc nghiêng', 'Slope angle'), symbol: '\\theta', value: q.theta, unit: 'deg' },
    ];
  },
};

const works = (s: Float64Array, p: Params) => rampWorks(rampInput(p), s[IS.s] ?? 0);

const graphs: GraphDef[] = [
  {
    id: 'work',
    title: L('Công theo thời gian', 'Work over time'),
    yLabel: L('A (J)', 'W (J)'),
    series: [
      {
        id: 'pull',
        label: L('Lực kéo', 'Pull'),
        color: '--chart-3',
        value: (s, p) => works(s, p).pull,
      },
      {
        id: 'useful',
        label: L('Phần có ích', 'Useful part'),
        color: '--chart-1',
        value: (s, p) => works(s, p).useful,
      },
      {
        id: 'friction',
        label: L('Lực ma sát', 'Friction'),
        color: '--chart-4',
        value: (s, p) => works(s, p).friction,
      },
    ],
  },
  {
    id: 'height',
    title: L('Độ cao theo thời gian', 'Height over time'),
    yLabel: L('h (m)', 'h (m)'),
    series: [
      {
        id: 'height',
        label: L('Độ cao đã lên', 'Height gained'),
        value: (s, p) => (s[IS.s] ?? 0) * rampInput(p).sin,
      },
    ],
  },
];

function solve(p: Params, locale: Locale): Solution {
  const q = rampInput(p);
  const w = rampWorks(q, q.L);
  const chk = numericClimb(q);
  const lift = q.m * q.g;
  const H = w.useful / w.pull;
  const n = (v: number) => texNum(locale, v);
  const N = (v: number, unit: string) => texQty(locale, v, unit);
  const S = sym(locale);
  return {
    answers: [
      { id: 'F', label: L('Lực kéo', 'Pull'), value: q.F, unit: 'N', check: chk.F },
      {
        id: 'work_pull',
        label: L('Công của lực kéo', 'Work of the pull'),
        value: w.pull,
        unit: 'J',
        check: chk.pull,
      },
      {
        id: 'work_useful',
        label: L('Công có ích', 'Useful work'),
        value: w.useful,
        unit: 'J',
        check: chk.useful,
      },
      {
        id: 'work_friction',
        label: L('Công của lực ma sát', 'Work of friction'),
        value: w.friction,
        unit: 'J',
        check: chk.friction,
      },
      {
        id: 'efficiency',
        label: L('Hiệu suất của dốc', 'Efficiency of the ramp'),
        value: H,
        unit: '%',
        check: chk.useful / chk.pull,
      },
      {
        id: 'power',
        label: L('Công suất của lực kéo', 'Power of the pull'),
        value: q.F * q.v,
        unit: 'W',
        check: chk.pull / chk.t,
      },
      {
        id: 'time',
        label: L('Thời gian lên dốc', 'Time to the top'),
        value: q.time,
        unit: 's',
        check: chk.t,
      },
      {
        id: 'lift_force',
        label: L('Lực để nâng thẳng đứng', 'Force to lift it straight up'),
        value: lift,
        unit: 'N',
      },
    ],
    steps: [
      {
        text: L(
          'Mọi dốc đều lên cùng độ cao h. Dốc càng dài thì góc nghiêng θ càng nhỏ:',
          'Every ramp reaches the same height h. The longer the ramp, the smaller its angle θ:',
        ),
        tex: `\\sin\\theta=\\frac{h}{L}=\\frac{${n(RAMP_LIFT)}}{${n(q.L)}}\\;\\Rightarrow\\;\\theta=${N(q.theta, 'deg')}`,
      },
      {
        text: L(
          'Thùng đi đều nên lực kéo cân bằng với phần trọng lực dọc dốc và lực ma sát:',
          'The crate moves at a steady speed, so the pull balances the weight along the ramp and friction:',
        ),
        tex: `F=mg\\left(\\sin\\theta+${S.muKinetic}\\cos\\theta\\right)=${N(q.F, 'N')}`,
      },
      {
        text: L(
          'Công của lực kéo trên cả dốc, và phần có ích (đưa thùng lên cao h):',
          'Work of the pull along the whole ramp, and its useful part (raising the crate by h):',
        ),
        tex: `${S.workPull}=FL=${N(w.pull, 'J')},\\qquad ${S.usefulEnergy}=mgh=${N(w.useful, 'J')}`,
      },
      {
        text: L(
          'Phần còn lại là công thắng ma sát. Dốc dài hơn thì đường ma sát dài hơn:',
          'The rest is spent against friction. A longer ramp means a longer rubbing path:',
        ),
        tex: `${S.workFriction}=-${S.muKinetic}mg\\cos\\theta\\,L=${N(w.friction, 'J')}`,
      },
      {
        text: L(
          'Hiệu suất của dốc và công suất của lực kéo:',
          'Efficiency of the ramp and power of the pull:',
        ),
        tex: `${S.efficiency}=\\frac{${S.usefulEnergy}}{${S.workPull}}=${n(H * 100)}\\,\\%,\\qquad ${S.power}=Fv=${N(q.F * q.v, 'W')}`,
      },
    ],
  };
}

function scienceCard(): ScienceCardData {
  return {
    title: L('Kéo hàng lên dốc bằng tời', 'Hauling a crate up a ramp'),
    model: L(
      'Tời kéo thùng hàng lên dốc với tốc độ không đổi. Dốc dài hay ngắn đều đưa thùng lên cao 1 m.',
      'A winch hauls a crate up a ramp at a steady speed. Long or short, every ramp lifts it by 1 m.',
    ),
    equations: [
      {
        tex: both(
          (s) =>
            `F=mg\\left(\\sin\\theta+${s.muKinetic}\\cos\\theta\\right),\\quad\\sin\\theta=\\frac{h}{L}`,
        ),
        label: L('Lực kéo khi đi đều', 'Pull at a steady speed'),
      },
      {
        tex: both((s) => `${s.workPull}=FL=mgh+${s.muKinetic}mg\\sqrt{L^2-h^2}`),
        label: L('Công của lực kéo', 'Work of the pull'),
      },
      {
        tex: both(
          (s) => `${s.efficiency}=\\frac{${s.usefulEnergy}}{${s.workPull}}=\\frac{mgh}{FL}`,
        ),
        label: L('Hiệu suất của dốc', 'Efficiency of the ramp'),
      },
      { tex: both((s) => `${s.power}=Fv`), label: L('Công suất của lực kéo', 'Power of the pull') },
    ],
    assumptions: [
      L(
        'Tốc độ và hệ số ma sát không đổi; bỏ qua lúc tời bắt đầu kéo và lúc dừng lại.',
        'Constant speed and friction coefficient; the winch’s start and stop are left out.',
      ),
      L(
        'Công có ích chỉ tính phần nâng thùng lên cao; tốc độ không đổi nên động năng của thùng không đổi, không cần thêm công cho nó.',
        'Useful work counts only the lifting; the speed is constant, so the crate’s kinetic energy does not change and needs no extra work.',
      ),
      L(
        'Hiệu suất ở đây là của dốc. Hao phí bên trong tời không được tính.',
        'This is the efficiency of the ramp. Losses inside the winch are not counted.',
      ),
      L(
        'Thùng được coi là chất điểm. Độ cao 1 m, khối lượng và hệ số ma sát là số minh họa, đang chờ rà soát.',
        'The crate is treated as a point. The 1 m height, the mass and the friction coefficient are illustrative values pending review.',
      ),
    ],
    validity: L(
      `1,5 m ≤ L ≤ 6 m (dốc nghiêng từ 9,6° đến 41,8°), 0 ≤ μₜ ≤ 0,6, 0,2 m/s ≤ v ≤ 0,8 m/s.`,
      `1.5 m ≤ L ≤ 6 m (slopes from 9.6° to 41.8°), 0 ≤ μₖ ≤ 0.6, 0.2 m/s ≤ v ≤ 0.8 m/s.`,
    ),
    confidence: 'exact',
    confidenceNote: L(
      'Lực, công, hiệu suất, công suất và thời gian được kiểm lại bằng cách tích phân phương trình chuyển động (DOPRI5) đến khi thùng tới đỉnh dốc.',
      'Pull, works, efficiency, power and time are re-checked by integrating the equation of motion (DOPRI5) until the crate reaches the top.',
    ),
    method: L(
      'Cùng động cơ chính xác với bài Mặt phẳng nghiêng (Δt = 1/240 s); lần chạy kết thúc khi thùng tới đỉnh dốc.',
      'The same exact engine as the inclined-plane lesson (Δt = 1/240 s); the run ends when the crate reaches the top.',
    ),
    userIntervened: false,
    sources: [sgk10(23), sgk10(24), sgk10(27), SRC.halliday],
  };
}

export const rampWinch: PhysicsScene = {
  id: 'rampWinch',
  title: L('Kéo hàng lên dốc bằng tời', 'Hauling a crate up a ramp'),
  engineId: 'phys.incline',
  required: ['L', 'm', 'mu', 'v'],
  usesGravity: true,
  params: PARAMS,
  defaults: RAMP_WINCH_DEFAULTS,
  suggestedSpeed: (p) => (rampInput(p).time > 12 ? 2 : 1),
  engineParams: rampEngineParams,
  exactState: rampStateAt,
  validate: (p) => rangeErrors(PARAMS, p),
  scienceCard,
  solve,
  graphs,
  bodies: [crate, foot],
  view: rampView,
  draw: drawRampWinch,
  trail: (s, p) => [rampLayout(rampInput(p)).crate(s[IS.s] ?? 0)],
  view3d: lazy(() => import('./View3D')),
};
