import { lazy } from 'react';
import type { LocalizedText } from '@/core/data/dataset';
import { DIM, type Dimension } from '@/core/units';
import type { Locale } from '@/app/i18n/types';
import type { ScienceCardData } from '@/science-card/types';
import { L } from '@/physics/common/scene-helpers';
import { sgk10 } from '@/physics/common/sources';
import { texQty } from '@/physics/common/tex';
import { stagesState } from '@/physics/stages/engine';
import { outside, OUTSIDE_LIMITS } from '@/physics/stages/input';
import { numericStages } from '@/physics/stages/check';
import { createTrack, timeAt } from '@/physics/stages/model';
import type { Answer, BodyDef, GraphDef, ParamDef, Params, PhysicsScene } from '@/physics/types';
import { CARRIER_DIMENSIONS } from '@/physics/view3d/carrierDimensions';
import { catchUpBounds, drawCatchUp } from './draw';
import { CATCH_UP_DEFAULTS, catchUpInput, CATCH_UP_LIMITS } from './model';

const View3D = lazy(() => import('./View3D'));
const TITLE = L('Xuất phát sau, có đuổi kịp không?', 'Can the late starter catch up?');

const numberParam = (
  key: string,
  label: LocalizedText,
  symbol: string,
  dim: Dimension,
  unit: string,
  min: number,
  max: number,
  step: number,
): ParamDef => ({ key, label, symbol, kind: 'number', dim, unit, min, max, step });

const PARAMS: ParamDef[] = [
  numberParam(
    'vB',
    L('Tốc độ của robot B', 'Speed of robot B'),
    'v_B',
    DIM.velocity,
    'm/s',
    0.2,
    1.5,
    0.1,
  ),
  numberParam(
    't0',
    L('A xuất phát muộn hơn', 'A starts later by'),
    't_0',
    DIM.time,
    's',
    0,
    3,
    0.1,
  ),
  numberParam(
    'a',
    L('Gia tốc của A', 'Acceleration of A'),
    'a',
    DIM.acceleration,
    'm/s^2',
    0.2,
    1.5,
    0.05,
  ),
  numberParam(
    'vmax',
    L('Tốc độ tối đa của A', 'Top speed of A'),
    'v_{\\max}',
    DIM.velocity,
    'm/s',
    0.5,
    2,
    0.1,
  ),
];

const body = (name: 'A' | 'B', offset: 0 | 4, laneY: number): BodyDef => ({
  id: `car${name}`,
  label: L(`Robot ${name}`, `Robot ${name}`),
  position: (state) => ({
    x: (state[offset] ?? 0) - CARRIER_DIMENSIONS.length / 2,
    y: laneY + CARRIER_DIMENSIONS.height / 2,
  }),
  radius: () => CARRIER_DIMENSIONS.length / 2,
  draggable: false,
  properties: (state) => [
    {
      label: L('Vị trí đầu xe', 'Front position'),
      symbol: 'x',
      value: state[offset] ?? 0,
      unit: 'm',
    },
    { label: L('Vận tốc', 'Velocity'), symbol: 'v', value: state[offset + 1] ?? 0, unit: 'm/s' },
    {
      label: L('Gia tốc', 'Acceleration'),
      symbol: 'a',
      value: state[offset + 2] ?? 0,
      unit: 'm/s^2',
    },
  ],
});

const graphs: GraphDef[] = [
  {
    id: 'position',
    title: L('Vị trí đầu xe theo thời gian', 'Front position over time'),
    yLabel: L('x (m)', 'x (m)'),
    series: [
      {
        id: 'xA',
        label: L('Robot A', 'Robot A'),
        value: (state) => state[0] ?? 0,
        color: '--chart-2',
      },
      {
        id: 'xB',
        label: L('Robot B', 'Robot B'),
        value: (state) => state[4] ?? 0,
        color: '--chart-5',
      },
    ],
  },
  {
    id: 'velocity',
    title: L('Vận tốc theo thời gian', 'Velocity over time'),
    yLabel: L('v (m/s)', 'v (m/s)'),
    series: [
      {
        id: 'vA',
        label: L('Robot A', 'Robot A'),
        value: (state) => state[1] ?? 0,
        color: '--chart-2',
      },
      {
        id: 'vB',
        label: L('Robot B', 'Robot B'),
        value: (state) => state[5] ?? 0,
        color: '--chart-5',
      },
    ],
  },
];

function engineParams(params: Params): Params {
  const q = catchUpInput(params);
  return {
    x0A: 0,
    v0A: 0,
    A1T: q.t0,
    A1a: 0,
    A1v: 0,
    A2T: q.vmax / q.a,
    A2a: q.a,
    A3a: 0,
    A3v: q.vmax,
    x0B: 0,
    v0B: q.vB,
    B1a: 0,
    B1v: q.vB,
    twoBodies: 1,
    tEnd: q.tEnd,
  };
}

function numericTimeAt(track: ReturnType<typeof catchUpInput>['trackA'], x: number): number {
  const expected = timeAt(track, x);
  if (expected === null) return NaN;
  const result = numericStages([track], expected + Math.max(1, expected * 0.1), [
    { type: 'x', body: 0, value: x, id: 'lane-marker', direction: 1 },
  ]);
  const hit = result.events.find((event) => event.id === 'lane-marker');
  return hit?.t ?? NaN;
}

function solution(params: Params, locale: Locale) {
  const q = catchUpInput(params);
  const tracks = [q.trackA, q.trackB] as const;
  const endRun = numericStages(tracks, q.tEnd);
  const catchRun = numericStages(tracks, q.tEnd, [
    { type: 'xBMinusA', bodyA: 0, bodyB: 1, id: 'catch', direction: -1 },
  ]);
  const catchEvent = catchRun.events.find((event) => event.id === 'catch');
  // The gap is largest when A reaches B's speed: while it still speeds up, so its top speed is left
  // out here (vmax = vB would only touch the event). If it never does, at the end of the run.
  const speedRun =
    q.vmax >= q.vB
      ? numericStages(
          [
            createTrack(0, 0, [
              { T: q.t0, a: 0, v: 0 },
              { T: (2 * q.vmax) / q.a, a: q.a },
              { a: 0 },
            ]),
            q.trackB,
          ],
          q.tEnd,
          [{ type: 'vAMinusB', bodyA: 0, bodyB: 1, id: 'equal-speed', direction: 1 }],
        )
      : endRun;
  const gapCheck = (speedRun.bodies[1]?.x ?? NaN) - (speedRun.bodies[0]?.x ?? NaN);
  const timeCheck = q.catchPoint
    ? Math.min((catchEvent?.t ?? NaN) + 1, numericTimeAt(q.trackA, 11), numericTimeAt(q.trackB, 11))
    : numericTimeAt(q.trackB, 10);
  const Q = (value: number, unit: string) => texQty(locale, value, unit);
  const answers: Answer[] = [];
  if (q.catchPoint) {
    const front = catchRun.bodies[0];
    answers.push(
      {
        id: 'catch_time',
        label: L('Thời điểm đuổi kịp', 'Catch time'),
        value: q.catchPoint.time,
        unit: 's',
        check: catchEvent?.t ?? NaN,
      },
      {
        id: 'catch_position',
        label: L('Vị trí đuổi kịp', 'Catch position'),
        value: q.catchPoint.position,
        unit: 'm',
        check: front?.x ?? NaN,
      },
      {
        id: 'catch_speed',
        label: L('Tốc độ của A lúc đuổi kịp', 'A’s speed at the catch'),
        value: q.catchPoint.speed,
        unit: 'm/s',
        check: front?.v ?? NaN,
      },
    );
  }
  answers.push(
    {
      id: 'max_gap',
      // After the catch the run goes on with A ahead, and that gap may be larger.
      label: q.catchPoint
        ? L('Khoảng cách lớn nhất trước khi A đuổi kịp B', 'Largest gap before A catches B')
        : L('Khoảng cách lớn nhất giữa hai robot', 'Largest gap between the robots'),
      value: q.maxGap.gap,
      unit: 'm',
      check: gapCheck,
    },
    {
      id: 'max_gap_time',
      label: L('Thời điểm khoảng cách lớn nhất', 'Time of the largest gap'),
      value: q.maxGap.t,
      unit: 's',
      check: speedRun.time,
    },
    {
      id: 'run_time',
      label: L('Thời gian chạy', 'Run time'),
      value: q.tEnd,
      unit: 's',
      check: timeCheck,
    },
  );

  const notes =
    q.reason === 'tooLate'
      ? [
          L(
            'Hai robot chỉ gặp nhau sau vạch cuối 10 m, nên A chưa đuổi kịp B trước cuối làn.',
            'The robots would meet after the 10 m finish, so A does not catch B in the lane.',
          ),
        ]
      : q.reason === 'never'
        ? [
            L(
              'Tốc độ tối đa của A không lớn hơn tốc độ của B nên A không đuổi kịp.',
              'A’s top speed is not greater than B’s, so A never catches up.',
            ),
          ]
        : [
            L(
              'Hai robot đi trên hai làn song song; điểm gặp nhau là lúc đầu xe A lần đầu trở lại cùng vị trí với đầu xe B.',
              'The robots travel on parallel lanes; the catch is when A’s front first returns to B’s front position.',
            ),
          ];
  const steps =
    q.reason === 'caught' && q.catchPoint
      ? [
          {
            text: L(
              'A tăng tốc từ lúc t₀. Tốc độ A khi hai xe có thể gặp nhau trong lúc tăng tốc là:',
              'A accelerates after t₀. A’s speed when the robots could meet during acceleration is:',
            ),
            tex: `q = v_B + \\sqrt{v_B^2 + 2av_Bt_0} = ${Q(q.q, 'm/s')}`,
          },
          {
            text:
              q.catchStage === 'accelerating'
                ? L('A đuổi kịp khi còn tăng tốc:', 'A catches B while still accelerating:')
                : L(
                    'A đã đạt tốc độ tối đa trước khi đuổi kịp:',
                    'A reaches top speed before catching B:',
                  ),
            tex:
              q.catchStage === 'accelerating'
                ? `t_c=t_0+\\frac{q}{a}=${Q(q.catchPoint.time, 's')},\\quad x_c=v_Bt_c=${Q(q.catchPoint.position, 'm')}`
                : `t_c=\\frac{v_{\\max}t_0+v_{\\max}^2/(2a)}{v_{\\max}-v_B}=${Q(q.catchPoint.time, 's')},\\quad x_c=${Q(q.catchPoint.position, 'm')}`,
          },
        ]
      : [
          {
            text: L(
              'Bắt đầu từ hai đầu xe cùng vạch 0. A chờ t₀ rồi tăng tốc tới vₘₐₓ; kiểm tra hai đầu xe có trùng nhau trước mốc cuối 10 m hay không.',
              'The fronts start level at 0. A waits for t₀, then accelerates to vₘₐₓ; check whether the fronts meet before the 10 m finish.',
            ),
          },
        ];
  steps.push({
    text: q.catchPoint
      ? L(
          'Trước khi A đuổi kịp B, khoảng cách lớn nhất là lúc hai robot có cùng tốc độ.',
          'Before A catches B, the gap is largest when the robots have the same speed.',
        )
      : L(
          'Khoảng cách lớn nhất xuất hiện khi hai robot có cùng tốc độ, hoặc ở cuối làn nếu đến lúc đó A chưa đạt tốc độ của B.',
          'The largest gap occurs when the robots have the same speed, or at the lane end if A has not reached B’s speed by then.',
        ),
    tex: `\\Delta x_{\\max}=${Q(q.maxGap.gap, 'm')},\\quad t=${Q(q.maxGap.t, 's')}`,
  });
  return { answers, steps, notes };
}

function scienceCard(): ScienceCardData {
  return {
    title: TITLE,
    model: L(
      'Hai đầu xe được coi là chất điểm trên hai làn song song. B chạy đều từ t = 0; A đứng yên đến t₀, tăng tốc đều đến vₘₐₓ rồi chạy đều.',
      'The two front edges are modelled as points in parallel lanes. B moves uniformly from t = 0; A waits until t₀, accelerates uniformly to vₘₐₓ, then moves uniformly.',
    ),
    equations: [
      { tex: 't_r=t_0+\\frac{v_{\\max}}{a},\\quad x_r=\\frac{v_{\\max}^2}{2a}' },
      { tex: 'q=v_B+\\sqrt{v_B^2+2av_Bt_0}' },
      { tex: 'q\\leq v_{\\max}:\\quad t_c=t_0+\\frac{q}{a}' },
      { tex: 'q>v_{\\max}>v_B:\\quad t_c=\\frac{v_{\\max}t_0+x_r}{v_{\\max}-v_B}' },
      {
        tex: '\\Delta x_{\\max}=v_Bt_0+\\frac{v_B^2}{2a}',
        label: L(
          'khi A kịp đạt tốc độ của B trước lúc kết thúc',
          'when A reaches B’s speed before the end of the run',
        ),
      },
    ],
    assumptions: [
      L(
        'Hai robot đi thẳng trên hai làn song song, nên chúng không va chạm. Đầu xe là điểm được đo.',
        'The robots move straight in parallel lanes, so they do not collide. The measured point is each front edge.',
      ),
      L(
        'B chạy đều; A bắt đầu từ nghỉ, đổi sang tốc độ tối đa tức thời sau khi tăng tốc đều.',
        'B moves uniformly; A starts from rest and changes instantly to top speed after uniform acceleration.',
      ),
    ],
    validity: L(
      'Mô hình kiểm tra đuổi kịp trước mốc cuối làn 10 m; khi không gặp, thời gian chạy dừng ở mốc đó.',
      'The model checks for a catch before the 10 m finish; if they do not meet, the run ends at that mark.',
    ),
    confidence: 'exact',
    confidenceNote: L(
      'Vị trí và tốc độ tại sự kiện gặp nhau, thời điểm hai tốc độ bằng nhau, khoảng cách lớn nhất và thời điểm chạm mốc được kiểm tra bằng tích phân DOPRI5 theo từng chặng.',
      'Catch position and speed, equal-speed time, largest gap, and lane-marker times are checked by stage-by-stage DOPRI5 integration.',
    ),
    method: L(
      'Nghiệm từng chặng; kiểm tra độc lập bằng DOPRI5 có sự kiện.',
      'Piecewise exact solution; independent DOPRI5 checks with terminal events.',
    ),
    sources: [sgk10(8), sgk10(9)],
    reviewStatus: 'pending',
    userIntervened: false,
  };
}

export const catchUp: PhysicsScene = {
  id: 'catchUp',
  engineId: 'phys.stages',
  title: TITLE,
  params: PARAMS,
  required: ['vB', 't0', 'a', 'vmax'],
  defaults: CATCH_UP_DEFAULTS,
  usesGravity: false,
  engineParams,
  exactState: stagesState,
  validate: (p) => (outside(p, CATCH_UP_LIMITS) ? [OUTSIDE_LIMITS] : []),
  scienceCard,
  solve: solution,
  graphs,
  bodies: [body('A', 0, 0.43), body('B', 4, -0.43)],
  view: catchUpBounds,
  draw: drawCatchUp,
  view3d: View3D,
};
