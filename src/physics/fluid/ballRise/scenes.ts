import { lazy } from 'react';
import { formatNumber } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';
import type { LocalizedText } from '@/core/data/dataset';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { formatDeviation } from '@/app/sim/numbers';
import { compareCheck } from '@/physics/tolerance';
import { L, gravityParam, signErrors } from '@/physics/common/scene-helpers';
import { SRC, sgk10 } from '@/physics/common/sources';
import { SYM, both, sym } from '@/physics/common/symbols';
import { texNum, texQty } from '@/physics/common/tex';
import type { Answer, BodyDef, GraphDef, Params, PhysicsScene, Solution } from '@/physics/types';
import { FL, runLength } from '@/physics/fluid/engine';
import { reynoldsWarning, volume } from '@/physics/fluid/model';
import { direction } from '../model';
import { ballRiseInput, ballRiseState, checkBallRise, solveBallRise } from './model';
import { BALL_RISE_DEFAULTS, BALL_RISE_RADIUS, BALL_RISE_START_CENTRE } from './variants';
import { ballForceScale, drawBallRise } from './draw';

const TITLE = L('Quả bóng nổi trong bể nước', 'A ball rising in a tank');
const BallRise3DView = lazy(() => import('./View3D'));

function measured(p: Params) {
  const q = ballRiseInput(p);
  return { q, result: solveBallRise(q), check: checkBallRise(q) };
}

const ball: BodyDef = {
  id: 'ball',
  label: L('Quả bóng', 'Ball'),
  position: (state) => ({ x: 0, y: BALL_RISE_RADIUS * 2 + (state[FL.y] ?? 0) }),
  radius: () => BALL_RISE_RADIUS,
  draggable: false,
  properties: (state, p) => {
    const { q, result } = measured(p);
    return [
      { label: L('Vận tốc', 'Velocity'), symbol: 'v', value: state[FL.v] ?? 0, unit: 'm/s' },
      { label: L('Gia tốc', 'Acceleration'), symbol: 'a', value: state[FL.a] ?? 0, unit: 'm/s^2' },
      {
        label: L('Lực đẩy Archimedes', 'Archimedes upthrust'),
        symbol: 'F_A',
        value: q.fluid.rho * volume(q) * q.g,
        unit: 'N',
      },
      { label: L('Trọng lực', 'Weight'), symbol: SYM.weight, value: q.m * q.g, unit: 'N' },
      {
        label: L('Lực cản', 'Drag'),
        symbol: 'F_D',
        value: Math.abs(state[FL.Fd] ?? 0),
        unit: 'N',
      },
      {
        label: L('Tốc độ giới hạn', 'Terminal speed'),
        symbol: 'v_t',
        value: result.terminalSpeed,
        unit: 'm/s',
      },
    ];
  },
};

function view(p: Params) {
  const H = p.H ?? BALL_RISE_DEFAULTS.H;
  // Room for the names of the forces: the weight's under the floor while the ball is held (its
  // arrow is long for a heavy ball), the upthrust's above the tank at the end.
  const yMax = 1.3 * H + 0.25;
  const q = ballRiseInput(p);
  const weightTip = BALL_RISE_START_CENTRE - q.m * q.g * ballForceScale(q);
  return { xMin: -0.95, xMax: 0.95, yMin: Math.min(-0.08 - 0.1 * H, weightTip - 0.1 * yMax), yMax };
}

const fmt = (locale: Locale, v: number) => formatNumber(locale, v, { maximumSignificantDigits: 4 });

function solve(p: Params, locale: Locale): Solution {
  const { q, result, check } = measured(p);
  const n = (v: number) => texNum(locale, v);
  const Q = (v: number, unit: string) => texQty(locale, v, unit);
  const P = sym(locale).weight;
  const net = result.upthrustExcess;
  const share = n(result.terminalShare);
  const reached = share === '1';
  const answers: Answer[] = [
    {
      id: 'terminal_speed',
      label: L('Tốc độ giới hạn', 'Terminal speed'),
      value: result.terminalSpeed,
      unit: 'm/s',
      check: check.terminalSpeed,
    },
    {
      id: 'upthrust_excess',
      label: L('Lực đẩy trừ trọng lực lúc đầu', 'Initial upthrust minus weight'),
      value: net,
      unit: 'N',
    },
    {
      id: 'start_acceleration',
      label: L(
        'Gia tốc lúc đầu (có khối lượng kèm theo)',
        'Starting acceleration (with added mass)',
      ),
      value: result.startAcceleration,
      unit: 'm/s^2',
    },
    {
      id: 'surface_time',
      label: L('Thời gian tới mặt nước', 'Time to the surface'),
      value: result.surfaceTime,
      unit: 's',
      check: check.surfaceTime,
    },
    {
      id: 'surface_speed',
      label: L('Tốc độ khi tới mặt nước', 'Speed at the surface'),
      value: result.surfaceSpeed,
      unit: 'm/s',
      check: check.surfaceSpeed,
    },
    {
      id: 'terminal_share',
      label: L('Phần tốc độ giới hạn đã đạt', 'Share of terminal speed reached'),
      value: result.terminalShare,
      unit: '1',
      check: check.terminalShare,
    },
    {
      id: 'Re',
      label: L('Số Reynolds ở tốc độ giới hạn', 'Reynolds number at terminal speed'),
      value: result.reynolds,
      unit: '1',
    },
  ];
  const steps = [
    {
      text: L(
        'Lúc thả, lực đẩy Archimedes lớn hơn trọng lực nên quả bóng đi lên:',
        'At release Archimedes’ upthrust is larger than the weight, so the ball goes up:',
      ),
      tex: `F_A - ${P} = (\\rho_f V - m)\\,g = (${n(q.fluid.rho)}\\cdot ${n(volume(q))} - ${n(q.m)})\\cdot ${n(q.g)} = ${Q(net, 'N')}`,
    },
    {
      text: L(
        'Nước quanh bóng cũng bị kéo theo, nên phần quán tính thêm nửa khối lượng nước bị chiếm chỗ:',
        'The water around the ball is dragged along, so half the displaced mass adds to the inertia:',
      ),
      tex: `a_0 = \\frac{F_A - ${P}}{m + \\tfrac12\\rho_f V} = ${Q(result.startAcceleration, 'm/s^2')}`,
    },
    {
      text: L(
        'Lực cản tăng theo bình phương tốc độ. Khi nó bằng phần lực đẩy còn lại, các lực cân bằng và bóng không nhanh thêm:',
        'Drag grows with the square of the speed. Once it equals what is left of the upthrust, the forces balance and the ball gains no more speed:',
      ),
      tex: `F_D = F_A - ${P} \\;\\Rightarrow\\; v_t = \\sqrt{\\frac{2(F_A - ${P})}{\\rho_f C_d A}} = ${Q(result.terminalSpeed, 'm/s')}`,
    },
    {
      text: L(
        `Đi hết quãng đường H = ${fmt('vi', q.H)} m, đỉnh bóng chạm mặt nước:`,
        `After the distance H = ${fmt('en', q.H)} m the top of the ball touches the surface:`,
      ),
      tex: `t_H = \\frac{v_t}{a_0}\\,\\mathrm{arcosh}\\,e^{a_0 H/v_t^2} = ${Q(result.surfaceTime, 's')},\\qquad v_H = v_t\\tanh\\frac{a_0 t_H}{v_t} = ${Q(result.surfaceSpeed, 'm/s')}`,
    },
    {
      text: reached
        ? L(
            'Tốc độ lúc đó rất gần tốc độ giới hạn, nhưng vẫn nhỏ hơn một chút:',
            'By then the speed is very close to the terminal speed, but still a little below it:',
          )
        : L('Phần tốc độ giới hạn đã đạt lúc đó:', 'Share of the terminal speed reached by then:'),
      tex: `\\frac{v_H}{v_t} ${reached ? '\\approx 1' : `= ${share}`}`,
    },
  ];
  const notes: LocalizedText[] = [
    L(
      'Mô hình chỉ áp dụng khi quả bóng còn chìm hoàn toàn; dừng tại lúc đỉnh bóng chạm mặt nước.',
      'The model applies only while the ball is fully submerged; it stops when the top touches the surface.',
    ),
  ];
  const warning = reynoldsWarning(result.reynolds);
  if (warning) notes.push(warning);
  return { answers, steps, notes };
}

function card(p: Params): ScienceCardData {
  const { q } = measured(p);
  const answers = solve(p, 'vi').answers.filter((answer) => answer.check !== undefined);
  const verdicts = answers.map((answer) => compareCheck(answer.value, answer.check ?? Number.NaN));
  const deviation = Math.max(...verdicts.map((verdict) => verdict.deviation));
  const rho = (locale: Locale) => fmt(locale, q.fluid.rho);
  return {
    title: TITLE,
    model: L(
      'Một quả bóng giữ ở đáy bể rồi được thả từ nghỉ trong nước đứng yên. Trọng lực hướng xuống; lực đẩy Archimedes hướng lên; lực cản ngược chiều chuyển động. Chuyển động trong nước dùng khối lượng kèm theo bằng nửa khối lượng nước bị chiếm chỗ.',
      'A ball is held at the bottom of a tank and released from rest in still water. Weight acts down, Archimedes upthrust acts up, and drag opposes motion. The in-water motion includes an added mass equal to half the displaced water mass.',
    ),
    equations: [
      { tex: 'F_A=\\rho_f Vg', label: L('Lực đẩy Archimedes', 'Archimedes upthrust') },
      { tex: both((s) => `${s.weight}=mg`), label: L('Trọng lực', 'Weight') },
      { tex: 'F_D=\\tfrac12\\rho_f C_d A v^2', label: L('Lực cản', 'Drag') },
      {
        tex: both((s) => `(m+\\tfrac12\\rho_fV)\\,\\frac{dv}{dt}=F_A-${s.weight}-F_D`),
        label: L('Định luật II Newton khi bóng đi lên', 'Newton’s second law as the ball rises'),
      },
      {
        tex: both(
          (s) =>
            `v=v_t\\tanh\\frac{a_0t}{v_t},\\quad v_t=\\sqrt{\\frac{2(F_A-${s.weight})}{\\rho_fC_dA}}`,
        ),
      },
    ],
    assumptions: [
      L(
        'Bóng luôn nhẹ hơn lượng nước bị chiếm chỗ trong toàn dải khối lượng; bán kính 0,05 m và C_d = 0,47 được giữ cố định. Đây là các giả định minh họa.',
        'The ball is lighter than the displaced water throughout the mass range; radius 0.05 m and C_d = 0.47 are fixed illustrative assumptions.',
      ),
      L(
        `Nước ở 20 °C, khối lượng riêng ${rho('vi')} kg/m³, đứng yên và được coi rộng vô hạn; ảnh hưởng thành bể, mặt thoáng và lực phụ thuộc lịch sử bị bỏ qua. Khối lượng kèm theo được lấy bằng nửa khối lượng nước bị chiếm chỗ.`,
        `Water at 20 °C, density ${rho('en')} kg/m³, is still and treated as unbounded; tank walls, the free surface and history-dependent forces are ignored. Added mass is half the displaced water mass.`,
      ),
      L(
        'Bóng nổi thẳng đứng, với hệ số cản đo trên quả cầu giữ yên. Bóng nhẹ thật thường lượn hoặc xoắn khi nổi, nên lên chậm hơn.',
        'The ball rises straight up with the drag coefficient measured on a sphere held still. A real light ball often sways or spirals as it rises, so it goes up more slowly.',
      ),
      L(
        'H là quãng đường từ lúc thả đến khi đỉnh bóng vừa chạm mặt nước; sau đó mô hình chìm hoàn toàn không còn áp dụng.',
        'H is the travel distance from release until the ball top just touches the surface; the fully submerged model no longer applies after that.',
      ),
    ],
    validity: L(
      'Hệ số cản không đổi là gần đúng tốt khi Re = 10³–2·10⁵; ngoài khoảng này mô phỏng vẫn dùng C_d = 0,47 và lời giải ghi rõ kết quả chỉ gần đúng. Chuyển động được tính đến sự kiện mặt nước, không mô tả bóng trồi lên.',
      'A constant drag coefficient is a good approximation for Re = 10³–2·10⁵; outside this range the simulation still uses C_d = 0.47 and the solution says the result is approximate. Motion is computed to the surface event and does not describe the ball emerging.',
    ),
    // The history force left out is not small in water, so the speeding-up phase is approximate.
    confidence: 'approx',
    confidenceNote: L(
      `Mô hình bỏ qua lực phụ thuộc lịch sử chuyển động nên giai đoạn tăng tốc (thời gian, tốc độ cuối) chỉ gần đúng; tốc độ giới hạn không phụ thuộc giả thiết này. Thời gian và các tốc độ của mô hình khớp với tích phân số DOPRI5 (lệch nhiều nhất ${formatDeviation('vi', deviation)}).`,
      `The model ignores history-dependent forces, so the speeding-up phase (time, final speed) is approximate; the terminal speed does not depend on this. The model’s time and speeds agree with a DOPRI5 integration (largest deviation ${formatDeviation('en', deviation)}).`,
    ),
    method: L(
      'Công thức chính xác của chuyển động có lực cản bậc hai. DOPRI5 tích phân cùng phương trình để tìm lúc chạm mặt nước, tốc độ lúc đó và tốc độ giới hạn.',
      'Exact formula of motion with quadratic drag. DOPRI5 integrates the same equation to find the moment at the surface, the speed there and the terminal speed.',
    ),
    sources: [
      sgk10(19),
      sgk10(34),
      SRC.halliday,
      SRC.hoerner,
      SRC.lamb,
      SRC.iapwsWater,
      SRC.hairer,
    ],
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
      { id: 'v', label: L('Quả bóng', 'Ball'), value: (state) => Math.abs(state[FL.v] ?? 0) },
    ],
    guides: (p) => {
      const q = ballRiseInput(p);
      const vt = solveBallRise(q).terminalSpeed;
      return [
        {
          label: L('Tốc độ giới hạn', 'Terminal speed'),
          points: [
            [0, vt],
            [runLength(q), vt],
          ],
        },
      ];
    },
  },
  {
    id: 'forces',
    title: L('Các lực theo thời gian', 'Forces over time'),
    yLabel: L('Lực (N)', 'Force (N)'),
    series: [
      {
        id: 'P',
        label: L('Trọng lực P', 'Weight F_g'),
        value: (_state, p) => ballRiseInput(p).m * ballRiseInput(p).g,
      },
      {
        id: 'FA',
        label: L('Lực đẩy Archimedes', 'Archimedes upthrust'),
        value: (_state, p) => {
          const q = ballRiseInput(p);
          return q.fluid.rho * volume(q) * q.g;
        },
      },
      { id: 'D', label: L('Lực cản', 'Drag'), value: (state) => Math.abs(state[FL.Fd] ?? 0) },
    ],
  },
];

export const ballRise: PhysicsScene = {
  id: 'ballRise',
  // Over in about a second: too quick to follow at its real speed.
  suggestedSpeed: () => 0.25,
  title: TITLE,
  required: [],
  engineId: 'phys.fluidFall',
  engineParams: (p) => ({ ...p, fluid: 1, r: BALL_RISE_RADIUS, cd: 0.47 }),
  exactState: (p, t) => ballRiseState(ballRiseInput(p), t),
  usesGravity: true,
  params: [
    {
      key: 'm',
      label: L('Khối lượng quả bóng (cả vật dằn)', 'Mass of the ball with its ballast'),
      symbol: 'm',
      kind: 'number',
      dim: DIM.mass,
      unit: 'kg',
      min: 0.05,
      max: 0.52,
      step: 0.01,
    },
    {
      key: 'H',
      label: L('Quãng đường tới mặt nước', 'Way to the surface'),
      symbol: 'H',
      kind: 'number',
      dim: DIM.length,
      unit: 'm',
      min: 0.5,
      max: 2,
      step: 0.1,
    },
    gravityParam,
  ],
  defaults: { ...BALL_RISE_DEFAULTS },
  validate: (p) => {
    const wrong = signErrors(ballRise.params, p, ['m', 'H', 'g']);
    return wrong.length > 0 || direction(ballRiseInput(p)) < 0
      ? wrong
      : [
          L(
            'Quả bóng không nhẹ hơn phần nước mà nó chiếm chỗ nên không nổi lên: hãy giảm khối lượng.',
            'The ball is not lighter than the water it displaces, so it does not rise: lower its mass.',
          ),
        ];
  },
  view3d: BallRise3DView,
  scienceCard: card,
  solve,
  graphs,
  bodies: [ball],
  view,
  draw: drawBallRise,
  trail: (state) => [{ x: 0, y: BALL_RISE_RADIUS * 2 + (state[FL.y] ?? 0) }],
};
