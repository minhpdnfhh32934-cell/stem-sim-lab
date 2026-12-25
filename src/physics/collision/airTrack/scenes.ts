import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { L, rangeErrors } from '../../common/scene-helpers';
import { SRC, sgk10 } from '../../common/sources';
import { SYM, both, sym } from '../../common/symbols';
import { texNum, texQty } from '../../common/tex';
import { DIVISIONS, decimalsOf } from '../../timing/model';
import type {
  Answer,
  BodyDef,
  GraphDef,
  ParamDef,
  Params,
  PhysicsScene,
  Solution,
} from '../../types';
import { airTrackView, drawAirTrack, knobAt, speedAt } from './draw';
import {
  AIR_TRACK_DEFAULTS,
  FLAG,
  GLIDER,
  MASSES,
  SPEED_SLIDER,
  airEngineParams,
  airInput,
  airRun,
  airStateAt,
  gliders,
  measuredMomentum,
  numericRun,
  type Pass,
} from './model';

const mass = (k: 1 | 2): ParamDef => ({
  key: `m${String(k)}`,
  label: L(`Khối lượng xe ${String(k)}`, `Mass of glider ${String(k)}`),
  symbol: `m_${String(k)}`,
  kind: 'choice',
  dim: DIM.mass,
  unit: 'kg',
  choices: MASSES.map((m) => ({
    value: m,
    label: L(`${String(m).replace('.', ',')} kg`, `${String(m)} kg`),
  })),
});

const PARAMS: ParamDef[] = [
  mass(1),
  mass(2),
  {
    key: 'v1',
    label: L('Tốc độ xe 1 trước va chạm', 'Speed of glider 1 before the collision'),
    symbol: 'v_1',
    kind: 'number',
    dim: DIM.velocity,
    unit: 'm/s',
    ...SPEED_SLIDER,
  },
  {
    key: 'e',
    label: L('Đầu hai xe', 'Bumpers'),
    symbol: 'e',
    kind: 'choice',
    choices: [
      { value: 0, label: L('dính vào nhau', 'stick together') },
      { value: 1, label: L('lò xo lí tưởng', 'ideal springs') },
    ],
  },
  {
    key: 'tau',
    label: L('Độ chia nhỏ nhất của đồng hồ', 'Smallest division of the timers'),
    symbol: '\\tau',
    kind: 'choice',
    choices: DIVISIONS.map((d) => ({
      value: d,
      label: L(`${d.toFixed(decimalsOf(d)).replace('.', ',')} s`, `${d.toFixed(decimalsOf(d))} s`),
    })),
  },
];

const glider = (k: 1 | 2): BodyDef => ({
  id: `glider${String(k)}`,
  label: L(`Xe ${String(k)}`, `Glider ${String(k)}`),
  position: (s) => ({ x: k === 1 ? gliders(s).x1 : gliders(s).x2, y: 0.05 }),
  radius: () => GLIDER / 2,
  draggable: false,
  properties: (s, p) => {
    const q = airInput(p);
    const m = k === 1 ? q.m1 : q.m2;
    const v = k === 1 ? gliders(s).v1 : gliders(s).v2;
    return [
      { label: L('Khối lượng', 'Mass'), symbol: `m_${String(k)}`, value: m, unit: 'kg' },
      { label: L('Vận tốc', 'Velocity'), symbol: `v_${String(k)}`, value: v, unit: 'm/s' },
      {
        label: L('Động lượng', 'Momentum'),
        symbol: `p_${String(k)}`,
        value: m * v,
        unit: 'kg*m/s',
      },
      {
        label: L('Động năng', 'Kinetic energy'),
        symbol: SYM.kinetic,
        value: 0.5 * m * v * v,
        unit: 'J',
      },
    ];
  },
});

const knob: BodyDef = {
  id: 'launcher',
  label: L('Núm phóng xe 1', 'Launcher knob of glider 1'),
  position: (_s, p) => ({ x: knobAt(airInput(p).v1), y: 0.045 }),
  radius: () => 0.03,
  draggable: true,
  dragTo: (x) => ({ v1: speedAt(x) }),
  properties: (_s, p) => [
    {
      label: L('Tốc độ đặt cho xe 1', 'Speed set for glider 1'),
      symbol: 'v_1',
      value: airInput(p).v1,
      unit: 'm/s',
    },
  ],
};

const momenta = (s: Float64Array, p: Params) => {
  const q = airInput(p);
  const g = gliders(s);
  return { p1: q.m1 * g.v1, p2: q.m2 * g.v2, stop: g.held ? q.m2 * airRun(q).v2After : 0 };
};

const graphs: GraphDef[] = [
  {
    id: 'momentum',
    title: L('Động lượng theo thời gian', 'Momentum over time'),
    yLabel: L('p (kg·m/s)', 'p (kg·m/s)'),
    series: [
      {
        id: 'p1',
        label: L('Xe 1', 'Glider 1'),
        color: '--chart-2',
        value: (s, p) => momenta(s, p).p1,
      },
      {
        id: 'p2',
        label: L('Xe 2', 'Glider 2'),
        color: '--chart-5',
        value: (s, p) => momenta(s, p).p2,
      },
      {
        id: 'total',
        label: L('Tổng hai xe', 'Both gliders'),
        value: (s, p) => momenta(s, p).p1 + momenta(s, p).p2,
      },
      {
        // Without it the drop of the total at the end of the track would look like a broken law.
        id: 'stop',
        label: L('Xe 2 bị giữ lại: chốt nhận', 'Glider 2 held: taken by the stop'),
        value: (s, p) => momenta(s, p).stop,
        when: (p) => airRun(airInput(p)).held !== null,
        dash: [7, 5],
      },
    ],
  },
  {
    id: 'velocity',
    title: L('Vận tốc theo thời gian', 'Velocity over time'),
    yLabel: L('v (m/s)', 'v (m/s)'),
    series: [
      { id: 'v1', label: L('v₁', 'v₁'), color: '--chart-2', value: (s) => gliders(s).v1 },
      { id: 'v2', label: L('v₂', 'v₂'), color: '--chart-5', value: (s) => gliders(s).v2 },
    ],
  },
];

function solve(p: Params, locale: Locale): Solution {
  const q = airInput(p);
  const run = airRun(q);
  const check = numericRun(q);
  const m = measuredMomentum(q, run);
  const S = sym(locale);
  const n = (v: number) => texNum(locale, v);
  const Q = (v: number, unit: string) => texQty(locale, v, unit);
  const energy = (v1: number, v2: number) => 0.5 * (q.m1 * v1 * v1 + q.m2 * v2 * v2);
  const kept = energy(run.v1After, run.v2After) / energy(q.v1, 0);
  // Every digit of the display: 0.110 s, not 0.11 s.
  const read = (pass: Pass) =>
    `${pass.reading.toFixed(decimalsOf(q.tau)).replace('.', locale === 'vi' ? '{,}' : '.')}\\,\\text{s}`;
  const speed = (name: string, time: string, pass: Pass) =>
    `${name}=${pass.v < 0 ? '-' : ''}\\frac{w}{${time}}=${pass.v < 0 ? '-' : ''}\\frac{${Q(FLAG, 'm')}}{${read(pass)}}=${Q((Math.sign(pass.v) * FLAG) / pass.reading, 'm/s')}`;
  const answers: Answer[] = [
    // No check on what is worked out from the readings: they are rounded on purpose.
    {
      id: 'p_before',
      label: L('Tổng động lượng trước, đo được', 'Total momentum before, as measured'),
      value: m.before,
      unit: 'kg*m/s',
    },
    {
      id: 'p_after',
      label: L('Tổng động lượng sau, đo được', 'Total momentum after, as measured'),
      value: m.after,
      unit: 'kg*m/s',
    },
    {
      id: 'deviation',
      label: L('Độ lệch của hai số đo', 'Difference of the two measurements'),
      value: m.deviation,
      unit: '%',
    },
    {
      id: 'K_kept',
      label: L('Phần động năng còn lại', 'Share of kinetic energy kept'),
      value: kept,
      unit: '%',
      check: energy(check.v1, check.v2) / energy(q.v1, 0),
    },
    {
      id: 'p_total_after',
      label: L('Tổng động lượng sau, giá trị đúng', 'Total momentum after, true value'),
      value: q.m1 * run.v1After + q.m2 * run.v2After,
      unit: 'kg*m/s',
      // What it must equal if momentum is conserved.
      check: q.m1 * q.v1,
    },
    {
      id: 'v1_after',
      label: L('Vận tốc xe 1 sau, giá trị đúng', 'Velocity of glider 1 after, true value'),
      value: run.v1After,
      unit: 'm/s',
      check: check.v1,
    },
    {
      id: 'v2_after',
      label: L('Vận tốc xe 2 sau, giá trị đúng', 'Velocity of glider 2 after, true value'),
      value: run.v2After,
      unit: 'm/s',
      check: check.v2,
    },
    {
      id: 'dt_before',
      label: L('Xe 1 che cổng 1 trong', 'Glider 1 cuts gate 1 for'),
      value: run.before.dt,
      unit: 's',
      check: check.before,
    },
    ...(run.after1
      ? [
          {
            id: 'dt1_after',
            label: L(
              `Sau va chạm, xe 1 che cổng ${String(run.after1.gate)} trong`,
              `After the collision, glider 1 cuts gate ${String(run.after1.gate)} for`,
            ),
            value: run.after1.dt,
            unit: 's',
            check: check.after1,
          },
        ]
      : []),
    {
      id: 'dt2_after',
      label: L('Xe 2 che cổng 2 trong', 'Glider 2 cuts gate 2 for'),
      value: run.after2.dt,
      unit: 's',
      check: check.after2,
    },
  ];
  return {
    answers,
    steps: [
      {
        text: L(
          'Đồng hồ đo thời gian tấm chắn rộng w che tia sáng. Tốc độ xe 1 trước va chạm:',
          'The timer shows how long the flag of width w cuts the beam. Speed of glider 1 before the collision:',
        ),
        tex: speed('v_1', '\\Delta t_1', run.before),
      },
      {
        text: run.after1
          ? run.after1.v < 0
            ? L(
                'Sau va chạm, xe 1 bật ngược lại nên vận tốc của nó mang dấu âm:',
                'After the collision glider 1 bounces back, so its velocity is negative:',
              )
            : L('Vận tốc xe 1 sau va chạm:', 'Velocity of glider 1 after the collision:')
          : L(
              'Sau va chạm, xe 1 đứng yên: nó không che cổng nào và có động lượng bằng 0:',
              'After the collision glider 1 stands still: it cuts no beam and has no momentum:',
            ),
        tex: run.after1 ? speed("v_1'", "\\Delta t_1'", run.after1) : "v_1'=0",
      },
      {
        text: L('Vận tốc xe 2 sau va chạm:', 'Velocity of glider 2 after the collision:'),
        tex: speed("v_2'", "\\Delta t_2'", run.after2),
      },
      {
        text: L(
          'Tổng động lượng trước và sau, tính từ số chỉ của đồng hồ:',
          'Total momentum before and after, from the readings:',
        ),
        tex: `p=m_1v_1=${Q(m.before, 'kg*m/s')},\\qquad p'=m_1v_1'+m_2v_2'=${Q(m.after, 'kg*m/s')}`,
      },
      {
        text: L(
          'Hai số gần bằng nhau. Phần lệch chỉ do đồng hồ làm tròn thời gian:',
          'The two are nearly equal. What is left comes only from the rounding of the timers:',
        ),
        tex: `\\frac{p'-p}{p}=${n(m.deviation * 100)}\\,\\%`,
      },
      {
        text: L(
          'Tính bằng vận tốc đúng thì tổng động lượng không đổi, còn động năng thì:',
          'With the true velocities the total momentum does not change; the kinetic energy keeps:',
        ),
        tex: `\\frac{${S.kinetic}'}{${S.kinetic}}=${n(kept * 100)}\\,\\%`,
      },
    ],
  };
}

function scienceCard(): ScienceCardData {
  return {
    title: L('Hai xe trên đệm khí', 'Two gliders on an air track'),
    model: L(
      'Xe 1 chạy tới xe 2 đang đứng yên trên đệm khí. Hai cổng quang đo thời gian các tấm chắn che tia sáng; từ đó tính ra tổng động lượng trước và sau va chạm.',
      'Glider 1 runs into glider 2 at rest on an air track. Two light gates time the flags; the total momentum before and after the collision is worked out from those times.',
    ),
    equations: [
      {
        tex: "m_1v_1=m_1v_1'+m_2v_2'",
        label: L('Tổng động lượng được bảo toàn', 'Total momentum is conserved'),
      },
      {
        tex: "v_1'=\\frac{m_1-e\\,m_2}{m_1+m_2}\\,v_1,\\qquad v_2'=\\frac{(1+e)\\,m_1}{m_1+m_2}\\,v_1",
        label: L(
          'Vận tốc sau va chạm (e bằng 0: dính, e bằng 1: lò xo lí tưởng)',
          'Velocities after the collision (e is 0: stick, e is 1: ideal springs)',
        ),
      },
      {
        tex: 'v=\\frac{w}{\\Delta t}',
        label: L('Tốc độ tính từ thời gian che cổng', 'Speed from the time the beam is cut'),
      },
      {
        tex: both((s) => `${s.kinetic}=\\tfrac12m_1v_1^2+\\tfrac12m_2v_2^2`),
        label: L('Động năng của hai xe', 'Kinetic energy of the two gliders'),
      },
    ],
    assumptions: [
      L(
        'Đệm khí nằm ngang và không có ma sát. Đường thật có thể hơi nghiêng và còn chút ma sát.',
        'The track is level and frictionless. A real one may be slightly tilted and keeps a little friction.',
      ),
      L(
        'Lò xo lí tưởng: động năng không mất đi. Không mô phỏng va chạm có độ nảy ở giữa hai trường hợp.',
        'Ideal springs lose no kinetic energy. Bumpers between the two cases are not simulated.',
      ),
      L(
        'Đồng hồ chỉ sai do làm tròn đến độ chia nhỏ nhất. Tấm chắn rộng đúng 0,05 m.',
        'The timers are wrong only by rounding to their smallest division. The flag is exactly 0.05 m wide.',
      ),
      L(
        'Khi xe 2 chạm chốt ở cuối đường, chốt giữ nó lại. Từ lúc đó hai xe không còn là hệ kín.',
        'When glider 2 reaches the end of the track, a stop holds it. From then on the two are no longer an isolated system.',
      ),
      L(
        'Khối lượng, tốc độ và kích thước là số minh họa, đang chờ rà soát.',
        'Masses, speeds and sizes are illustrative values pending review.',
      ),
    ],
    validity: L(
      'Khối lượng 0,2–0,5 kg, 0,3 m/s ≤ v₁ ≤ 0,6 m/s. Với các nấc 0,01 m/s của thanh trượt, độ lệch do làm tròn lớn nhất là 0,93% (đồng hồ 0,001 s) và 10,5% (đồng hồ 0,01 s); gõ tốc độ lẻ hơn thì tới khoảng 1,1% và 11,4%.',
      'Masses 0.2–0.5 kg, 0.3 m/s ≤ v₁ ≤ 0.6 m/s. On the slider’s 0.01 m/s steps rounding shifts the result by at most 0.93% (0.001 s timer) and 10.5% (0.01 s timer); typed speeds in between reach about 1.1% and 11.4%.',
    ),
    confidence: 'exact',
    confidenceNote: L(
      'Vận tốc đúng được kiểm lại trong hệ khối tâm; thời gian che cổng được kiểm lại bằng tích phân số (DOPRI5). Số chỉ đã làm tròn và độ lệch thì không có phép kiểm riêng.',
      'The true velocities are re-checked in the centre-of-mass frame and the gate times by numerical integration (DOPRI5). The rounded readings and their difference have no check of their own.',
    ),
    method: L(
      'Cùng động cơ với bài Va chạm: chuyển động thẳng đều, lúc chạm được giải chính xác trong mỗi bước (Δt = 1/240 s).',
      'The same engine as the collision lesson: uniform motion, the contact solved exactly inside a step (Δt = 1/240 s).',
    ),
    userIntervened: false,
    sources: [sgk10(30), sgk10(29), SRC.halliday],
  };
}

export const airTrack: PhysicsScene = {
  id: 'airTrack',
  title: L('Hai xe trên đệm khí', 'Two gliders on an air track'),
  engineId: 'phys.collision',
  required: ['m1', 'm2', 'v1'],
  usesGravity: false,
  params: PARAMS,
  defaults: AIR_TRACK_DEFAULTS,
  suggestedSpeed: () => 1,
  engineParams: airEngineParams,
  exactState: airStateAt,
  validate: (p) => rangeErrors(PARAMS, p),
  scienceCard,
  solve,
  graphs,
  bodies: [glider(1), glider(2), knob],
  view: airTrackView,
  draw: drawAirTrack,
  trail: (s) => [{ x: gliders(s).x1, y: 0.05 }],
  view3d: lazy(() => import('./View3D')),
};
