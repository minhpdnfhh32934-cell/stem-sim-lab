import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import { formatDeviation } from '@/app/sim/numbers';
import type { LocalizedText } from '@/core/data/dataset';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { DASH, L, gravityParam, relDiff, signErrors } from '../common/scene-helpers';
import { SRC, sgk10 } from '../common/sources';
import { texNum, texQty } from '../common/tex';
import { PS } from '../projectile/engine';
import { numericCheck } from '../projectile/scenes';
import { CHECK_TOL } from '../tolerance';
import type { GraphDef, Params, PhysicsScene, Solution } from '../types';
import { drawGravityTiming, drawReactionRuler, fmtReading } from './draw';
import {
  DIVISIONS,
  RULER,
  STAND,
  decimalsOf,
  elapsed,
  fallTime,
  gateHeight,
  measure,
  rulerFallen,
} from './model';

const Timing3DView = lazy(() => import('./Timing3DView'));

const gOf = (p: Params) => p.g ?? 9.81;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const speedOf = (state: Float64Array) => Math.abs(state[PS.vy] ?? 0);

/** Time and speed after falling `s` from rest, by Dormand–Prince on y″ = −g (never the formula). */
function checkFall(s: number, g: number): { t: number; v: number } {
  const r = numericCheck({ v0: 0, angle: 0, h0: s, g });
  return { t: r.flightTime, v: r.impactSpeed };
}

/** The card's confidence: the closed form of the fall against the numerical integration. */
function confidence(
  s: number,
  g: number,
  more: LocalizedText,
): Pick<ScienceCardData, 'confidence' | 'confidenceNote'> {
  const check = checkFall(s, g);
  const t = fallTime(s, g);
  const dev = Math.max(relDiff(check.t, t), relDiff(check.v, g * t));
  return dev <= CHECK_TOL
    ? {
        confidence: 'exact',
        confidenceNote: L(
          `Thời gian và tốc độ rơi khớp với tích phân số Dormand–Prince (sai lệch tương đối ${formatDeviation('vi', dev)}). ${more.vi}`,
          `The time and the speed of the fall agree with Dormand–Prince integration (relative deviation ${formatDeviation('en', dev)}). ${more.en}`,
        ),
      }
    : {
        confidence: 'approx',
        confidenceNote: L(
          'Không kiểm chứng được công thức rơi bằng tích phân số Dormand–Prince cho bộ tham số này.',
          'The closed form of the fall could not be confirmed by Dormand–Prince integration for these inputs.',
        ),
      };
}

/** Distance and speed against time; `mark`: the distance the run is about, dashed. */
const fallGraphs = (
  fallen: (s: Float64Array, p: Params) => number,
  mark: { label: LocalizedText; value: (p: Params) => number },
): GraphDef[] => [
  {
    id: 'distance',
    title: L('Quãng đường rơi theo thời gian', 'Distance fallen vs time'),
    yLabel: L('Quãng đường (m)', 'Distance (m)'),
    series: [
      { id: 'fallen', label: L('Quãng đường rơi', 'Distance fallen'), value: fallen },
      { id: 'mark', label: mark.label, value: (_s, p) => mark.value(p), dash: DASH },
    ],
  },
  {
    id: 'speed',
    title: L('Tốc độ theo thời gian', 'Speed vs time'),
    yLabel: L('Tốc độ (m/s)', 'Speed (m/s)'),
    series: [{ id: 'v', label: L('v', 'v'), value: speedOf }],
  },
];

/** The speed for the Inspector; a run that has ended shows the speed it ended with, named so. */
const speedProperty = (state: Float64Array, atEnd: LocalizedText) => ({
  label: (state[PS.landed] ?? 0) > 0.5 ? atEnd : L('Tốc độ', 'Speed'),
  symbol: 'v',
  value: speedOf(state),
  unit: 'm/s',
});

const FALL_METHOD = L(
  'Cập nhật chính xác cho gia tốc không đổi, Δt = 1/240 s.',
  'Exact constant-acceleration update, Δt = 1/240 s.',
);

// ---------------------------------------------------------------------------------------------
// Measuring g with a light gate and a timer (SGK Vật lí 10 KNTT Bài 11)
// ---------------------------------------------------------------------------------------------

const TIMING_TITLE = L('Đo gia tốc rơi tự do', 'Measuring the acceleration of free fall');
const tauOf = (p: Params) => p.tau ?? 0.001;
const sOf = (p: Params) => p.s ?? 0;
const bodyFallen = (state: Float64Array) => STAND.release - (state[PS.y] ?? 0);

function timingSolve(p: Params, locale: Locale): Solution {
  const s = sOf(p);
  const g = gOf(p);
  const tau = tauOf(p);
  const m = measure(s, g, tau);
  const check = checkFall(s, g);
  const n = (v: number) => texNum(locale, v);
  const q = (v: number, u: string) => texQty(locale, v, u);
  const percent = (v: number) => `${n(v * 100)}\\,\\%`;
  // Every digit of the display: 0.40 s, not 0.4 s.
  const read = m.reading.toFixed(decimalsOf(tau)).replace('.', locale === 'vi' ? '{,}' : '.');
  return {
    answers: [
      {
        id: 't_gate',
        label: L('Thời gian rơi tới cổng quang', 'Time to fall to the light gate'),
        value: m.t,
        unit: 's',
        check: check.t,
      },
      {
        id: 'v_gate',
        label: L('Tốc độ khi tới cổng quang', 'Speed at the light gate'),
        value: m.v,
        unit: 'm/s',
        check: check.v,
      },
      {
        id: 'reading',
        label: L('Số chỉ của đồng hồ', 'Reading of the timer'),
        value: m.reading,
        unit: 's',
        decimals: decimalsOf(tau),
      },
      {
        id: 'g_measured',
        label: L('g đo được (tính từ số chỉ)', 'g measured (worked out from the reading)'),
        value: m.gRead,
        unit: 'm/s^2',
      },
      {
        id: 'deviation',
        label: L('Độ lệch của g đo được so với g đã đặt', 'Deviation of g measured from g set'),
        value: m.deviation,
        unit: '%',
      },
      {
        id: 'max_deviation',
        label: L(
          'Độ lệch lớn nhất mà độ chia của đồng hồ có thể gây ra',
          'Largest deviation the timer’s division can cause',
        ),
        value: m.maxDeviation,
        unit: '%',
      },
    ],
    steps: [
      {
        text: L(
          'Trụ thép rơi không vận tốc đầu nên s = ½gt². Thời gian rơi quãng đường s, với g đã đặt cho mô phỏng:',
          'The steel cylinder starts from rest, so s = ½gt². Time to fall the distance s, with the g set for the simulation:',
        ),
        tex: `t = \\sqrt{\\frac{2 s}{g}} = \\sqrt{\\frac{2\\cdot ${n(s)}}{${n(g)}}} = ${q(m.t, 's')}`,
      },
      {
        text: L('Tốc độ lúc tới cổng quang:', 'Speed on reaching the light gate:'),
        tex: `v = g t = ${n(g)}\\cdot ${n(m.t)} = ${q(m.v, 'm/s')}`,
      },
      {
        text: L(
          `Đồng hồ có độ chia ${fmtReading('vi', tau, tau)}. Nó hiện giá trị làm tròn tới độ chia gần nhất, gọi là t′:`,
          `The timer’s division is ${fmtReading('en', tau, tau)}. It shows the value rounded to the nearest division, called t′:`,
        ),
        tex: `t' = ${read}\\,\\text{s}`,
      },
      {
        text: L(
          'Trong phòng thực hành ta chỉ biết s và t′. Gia tốc rơi tự do đo được là g′:',
          'In the laboratory only s and t′ are known. The acceleration of free fall measured is g′:',
        ),
        tex: `g' = \\frac{2 s}{t'^2} = \\frac{2\\cdot ${n(s)}}{${read}^2} = ${q(m.gRead, 'm/s^2')}`,
      },
      {
        text: L('So với g đã đặt, g′ lệch:', 'Compared with the g set, g′ is off by:'),
        tex: `\\frac{g' - g}{g} = ${percent(m.deviation)}`,
      },
      {
        text: L(
          'Số chỉ t′ lệch nhiều nhất nửa độ chia (τ/2), nên g′ lệch nhiều nhất:',
          'The reading t′ is off by half a division (τ/2) at most, so g′ is off by at most:',
        ),
        tex: `\\left(1 + \\frac{\\tau}{2 t'}\\right)^2 - 1 = ${percent(m.maxDeviation)}`,
      },
    ],
    notes: [
      L(
        'Rơi càng xa thì t′ càng lớn so với độ chia, nên g đo được càng đáng tin.',
        'The longer the fall, the larger t′ is compared with the division, and the more g measured can be trusted.',
      ),
    ],
  };
}

/** Bài 11 itself is not read yet, only its line in the table of contents (DATA_REVIEW LES-1). */
const SGK_TIMING = {
  ...sgk10(11),
  citation: `${sgk10(11).citation} (mới lấy tên bài và số trang từ mục lục, chưa đối chiếu nội dung với sách)`,
  en: `${sgk10(11).citation} (lesson title and pages from the table of contents only, not yet checked against the book)`,
};

function timingCard(p: Params): ScienceCardData {
  return {
    title: TIMING_TITLE,
    model: L(
      'Trụ thép rơi tự do không vận tốc đầu từ nam châm điện. Đồng hồ đếm từ lúc thả tới lúc mép dưới của trụ chắn tia sáng của cổng quang, cách vị trí thả một đoạn s.',
      'A steel cylinder falls freely from rest, released by an electromagnet. The timer counts from the release until the lower end of the cylinder breaks the beam of the light gate, a distance s below.',
    ),
    equations: [
      { tex: 's = \\tfrac{1}{2} g t^2' },
      {
        tex: 't = \\sqrt{\\frac{2 s}{g}},\\quad v = g t',
        label: L('Thời gian rơi và tốc độ ở cổng quang', 'Time of fall and speed at the gate'),
      },
      {
        tex: "g' = \\frac{2 s}{t'^2}",
        label: L('g đo được từ số chỉ t′ của đồng hồ', 'g measured from the timer’s reading t′'),
      },
      {
        tex: "\\left|\\frac{g' - g}{g}\\right| \\le \\left(1 + \\frac{\\tau}{2 t'}\\right)^2 - 1",
        label: L(
          'Độ lệch lớn nhất do độ chia τ của đồng hồ',
          'Largest deviation caused by the timer’s division τ',
        ),
      },
    ],
    assumptions: [
      L(
        'g trong bảng Thông số là giá trị đặt cho mô phỏng. Thí nghiệm đo lại giá trị đó, như khi chưa biết trước g.',
        'The g among the parameters is the value set for the simulation. The experiment measures it again, as if it were not known.',
      ),
      L(
        'Bỏ qua lực cản không khí; g không đổi trong suốt quãng đường rơi.',
        'Air resistance is neglected; g is the same all along the fall.',
      ),
      L(
        'Đồng hồ bắt đầu đếm đúng lúc trụ được thả và dừng đúng lúc trụ chắn tia sáng; quãng đường s đọc đúng trên thước.',
        'The timer starts exactly at the release and stops exactly when the cylinder breaks the beam; the distance s is read exactly on the ruler.',
      ),
      L(
        'Đồng hồ hiện giá trị làm tròn tới độ chia gần nhất, nên số chỉ này lệch nhiều nhất nửa độ chia. Đây là sai số duy nhất trong mô phỏng.',
        'The timer shows the value rounded to the nearest division, so a reading is off by half a division at most. This is the only error in the simulation.',
      ),
      L(
        'Thí nghiệm thật còn có sai số khác: nam châm có thể nhả trụ chậm, mắt nhìn thước bị lệch, không khí cản trụ. Mô phỏng không tính các sai số này.',
        'A real experiment has other errors: the magnet may let go late, the ruler may be read at a slant, the air slows the cylinder. The simulation does not include them.',
      ),
      L(
        'Trụ thép, nam châm, cổng quang và hộp hứng được vẽ to cho dễ thấy; kích thước của chúng không có trong phép tính.',
        'The cylinder, the magnet, the light gate and the catch box are drawn large to be seen; their sizes are not in the calculation.',
      ),
    ],
    validity: L(
      'Vật nặng, gọn, rơi quãng đường ngắn (ở đây dưới 1 m), khi lực cản không khí rất nhỏ so với trọng lượng.',
      'A heavy, compact body over a short fall (here under 1 m), when air resistance is very small compared with the weight.',
    ),
    ...confidence(
      sOf(p),
      gOf(p),
      L(
        'g đo được lệch khỏi g đã đặt chỉ vì độ chia của đồng hồ.',
        'The g measured differs from the g set only because of the timer’s division.',
      ),
    ),
    method: L(
      `${FALL_METHOD.vi} Lúc trụ tới cổng quang tính bằng công thức t = √(2s/g), không lấy từ khung hình.`,
      `${FALL_METHOD.en} The instant at the gate comes from t = √(2s/g), not from a frame of the picture.`,
    ),
    userIntervened: false,
    sources: [sgk10(10), SGK_TIMING, SRC.halliday, SRC.hairer],
    reviewStatus: 'pending',
  };
}

export const gravityTiming: PhysicsScene = {
  id: 'gravityTiming',
  engineId: 'phys.projectile',
  title: TIMING_TITLE,
  required: ['s'],
  usesGravity: true,
  params: [
    {
      key: 's',
      label: L(
        'Khoảng cách từ chỗ thả tới cổng quang',
        'Distance from the release to the light gate',
      ),
      symbol: 's',
      kind: 'number',
      dim: DIM.length,
      unit: 'm',
      min: STAND.sMin,
      max: STAND.sMax,
      step: 0.01,
    },
    {
      key: 'tau',
      label: L('Độ chia nhỏ nhất của đồng hồ', 'Smallest division of the timer'),
      symbol: '\\tau',
      kind: 'choice',
      choices: DIVISIONS.map((value) => ({
        value,
        label: L(fmtReading('vi', value, value), fmtReading('en', value, value)),
      })),
    },
    {
      ...gravityParam,
      label: L(
        'Gia tốc trọng trường đặt cho mô phỏng',
        'Gravitational acceleration set for the simulation',
      ),
    },
  ],
  defaults: { s: 0.8, tau: 0.001, g: 9.81 },
  // A fall of under half a second, shown in about two.
  suggestedSpeed: () => 0.25,
  view3d: Timing3DView,
  engineParams: (p) => ({ v0: 0, angle: 0, h0: STAND.release, g: gOf(p) }),
  validate: (p) => [
    ...signErrors(gravityTiming.params, p, ['g']),
    ...(sOf(p) >= STAND.sMin && sOf(p) <= STAND.sMax
      ? []
      : [
          L(
            'Cổng quang trượt được trên giá từ 5 cm tới 90 cm dưới chỗ thả. Hãy chọn s trong khoảng đó.',
            'The light gate slides on the stand from 5 cm to 90 cm below the release. Choose s in that range.',
          ),
        ]),
    ...(DIVISIONS.includes(tauOf(p))
      ? []
      : [
          L(
            'Đồng hồ chỉ có độ chia 0,001 s hoặc 0,01 s. Hãy chọn một trong hai.',
            'The timer’s division is either 0.001 s or 0.01 s. Choose one of the two.',
          ),
        ]),
  ],
  scienceCard: timingCard,
  solve: timingSolve,
  graphs: [
    ...fallGraphs(bodyFallen, { label: L('Vị trí cổng quang s', 'Light gate at s'), value: sOf }),
    {
      id: 'square',
      title: L('Quãng đường theo bình phương thời gian', 'Distance vs time squared'),
      yLabel: L('Quãng đường (m)', 'Distance (m)'),
      x: { label: L('t² (s²)', 't² (s²)'), value: (s, p) => elapsed(s, gOf(p)) ** 2 },
      series: [
        {
          id: 'fallen',
          label: L('Quãng đường rơi (độ dốc g/2)', 'Distance fallen (slope g/2)'),
          value: bodyFallen,
        },
      ],
      guides: (p) => [
        {
          label: L(
            'Theo số chỉ của đồng hồ (độ dốc g′/2)',
            'From the timer’s reading (slope g′/2)',
          ),
          points: [
            [0, 0],
            [measure(sOf(p), gOf(p), tauOf(p)).reading ** 2, sOf(p)],
          ],
        },
      ],
    },
  ],
  bodies: [
    {
      id: 'body',
      label: L('Trụ thép', 'Steel cylinder'),
      position: (s) => ({ x: 0, y: (s[PS.y] ?? 0) + STAND.bodyLength / 2 }),
      radius: () => STAND.bodyLength / 2,
      draggable: false,
      properties: (s) => [
        {
          label: L('Quãng đường đã rơi', 'Distance fallen'),
          symbol: 's',
          value: bodyFallen(s),
          unit: 'm',
        },
        speedProperty(
          s,
          L(
            'Tốc độ ngay trước khi chạm đáy hộp',
            'Speed just before hitting the bottom of the box',
          ),
        ),
      ],
    },
    {
      id: 'gate',
      label: L('Cổng quang', 'Light gate'),
      position: (_s, p) => ({ x: 0, y: gateHeight(sOf(p)) }),
      radius: () => 0.06,
      draggable: true,
      // To the nearest centimetre mark of the ruler.
      dragTo: (_x, y) => ({
        s: clamp(Math.round((STAND.release - y) * 100) / 100, STAND.sMin, STAND.sMax),
      }),
      properties: (_s, p) => [
        {
          label: L('Khoảng cách từ chỗ thả', 'Distance from the release'),
          symbol: 's',
          value: sOf(p),
          unit: 'm',
        },
      ],
    },
  ],
  view: () => ({ xMin: -0.32, xMax: 0.95, yMin: -0.03, yMax: 1.12 }),
  draw: drawGravityTiming,
};

// ---------------------------------------------------------------------------------------------
// Reaction time with a falling ruler
// ---------------------------------------------------------------------------------------------

const RULER_TITLE = L('Thước rơi và thời gian phản xạ', 'Falling ruler and reaction time');
const dOf = (p: Params) => p.d ?? 0;

function rulerSolve(p: Params, locale: Locale): Solution {
  const d = dOf(p);
  const g = gOf(p);
  const t = fallTime(d, g);
  const check = checkFall(d, g);
  const n = (v: number) => texNum(locale, v);
  const q = (v: number, u: string) => texQty(locale, v, u);
  return {
    answers: [
      {
        id: 'reaction_time',
        label: L('Thời gian phản xạ', 'Reaction time'),
        value: t,
        unit: 's',
        check: check.t,
      },
      {
        id: 'v_caught',
        label: L(
          'Tốc độ của thước ngay trước khi bị giữ lại',
          'Speed of the ruler just before it is caught',
        ),
        value: g * t,
        unit: 'm/s',
        check: check.v,
      },
    ],
    steps: [
      {
        text: L(
          'Lúc thả, vạch 0 ở ngang các ngón tay. Bắt được ở vạch d nghĩa là thước đã rơi quãng đường d:',
          'At the release the zero mark is level with the fingers. Catching the mark d means the ruler has fallen the distance d:',
        ),
        tex: `d = ${q(d, 'cm')} = ${q(d, 'm')}`,
      },
      {
        text: L(
          'Thước rơi không vận tốc đầu, d = ½gt². Thời gian từ lúc thả tới lúc bắt được:',
          'The ruler falls from rest, d = ½gt². Time from the release to the catch:',
        ),
        tex: `t = \\sqrt{\\frac{2 d}{g}} = \\sqrt{\\frac{2\\cdot ${n(d)}}{${n(g)}}} = ${q(t, 's')}`,
      },
      {
        text: L(
          'Tốc độ của thước ngay trước khi bị giữ lại:',
          'Speed of the ruler just before it is caught:',
        ),
        tex: `v = g t = ${n(g)}\\cdot ${n(t)} = ${q(g * t, 'm/s')}`,
      },
    ],
    notes: [
      L(
        'Các số bên trái thước là thời gian ứng với từng vạch có ghi số, tính bằng cùng công thức. Các vạch đó cách nhau đều nhưng thời gian thì không, vì thước rơi nhanh dần.',
        'The numbers on the left of the ruler give the time of each numbered mark, from the same formula. These marks are evenly spaced but the times are not, because the ruler speeds up.',
      ),
    ],
  };
}

function rulerCard(p: Params): ScienceCardData {
  return {
    title: RULER_TITLE,
    model: L(
      'Một người thả thước, người kia khép ngón tay để bắt. Thước rơi tự do không vận tốc đầu; vạch bị giữ lại cho biết thời gian phản xạ.',
      'One person drops the ruler and the other closes the fingers to catch it. The ruler falls freely from rest; the mark caught gives the reaction time.',
    ),
    equations: [
      { tex: 'd = \\tfrac{1}{2} g t^2' },
      {
        tex: 't = \\sqrt{\\frac{2 d}{g}}',
        label: L('Thời gian phản xạ từ vạch bắt được d', 'Reaction time from the mark caught, d'),
      },
      { tex: 'v = g t', label: L('Tốc độ của thước lúc bị bắt', 'Speed of the ruler when caught') },
    ],
    assumptions: [
      L(
        'Thước được thả nhẹ nhàng (không vận tốc đầu) và rơi thẳng đứng; bỏ qua lực cản không khí.',
        'The ruler is let go without a push (no initial velocity) and falls straight down; air resistance is neglected.',
      ),
      L(
        'Tay người bắt không di chuyển lên xuống; vạch đọc ở ngang mép trên của ngón cái.',
        'The catching hand does not move up or down; the mark is read level with the upper edge of the thumb.',
      ),
      L(
        'Thời gian t tính từ lúc thước rời tay người thả tới lúc thước bị giữ lại, nên gồm cả lúc nhận ra thước rơi và lúc khép ngón tay.',
        'The time t runs from the release to the moment the ruler is held, so it includes both noticing the fall and closing the fingers.',
      ),
      L(
        'Vạch bắt được là số bạn chọn, không phải kết quả đo của một người. Tạp chí Scientific American ghi thời gian phản xạ trung bình vào khoảng 0,15–0,3 s.',
        'The mark caught is a number you choose, not a measurement of a person. Scientific American gives 0.15–0.3 s as the average range of reaction times.',
      ),
      L(
        'Bàn tay và bề rộng của thước chỉ là hình minh họa; các vạch dọc theo thước đúng tỉ lệ.',
        'The hands and the width of the ruler are only an illustration; the marks along the ruler are to scale.',
      ),
    ],
    validity: L(
      'Thước cứng, rơi quãng đường ngắn (tới 50 cm). Muốn biết thời gian phản xạ của một người, cần đo nhiều lần rồi lấy trung bình.',
      'A stiff ruler over a short fall (up to 50 cm). For a person’s reaction time, measure many times and take the average.',
    ),
    ...confidence(
      dOf(p),
      gOf(p),
      L(
        'Con số đúng cho thước rơi tự do; thời gian phản xạ của người thật thay đổi sau mỗi lần thử.',
        'The numbers are exact for a ruler in free fall; a real person’s reaction time changes from one try to the next.',
      ),
    ),
    method: L(
      `${FALL_METHOD.vi} Lúc vạch d tới ngang ngón tay được giải đúng bên trong bước.`,
      `${FALL_METHOD.en} The instant the mark d reaches the fingers is solved exactly inside the step.`,
    ),
    userIntervened: false,
    sources: [sgk10(10), SRC.sciamReaction, SRC.halliday, SRC.hairer],
    reviewStatus: 'pending',
  };
}

export const reactionRuler: PhysicsScene = {
  id: 'reactionRuler',
  engineId: 'phys.projectile',
  title: RULER_TITLE,
  required: ['d'],
  usesGravity: true,
  params: [
    {
      key: 'd',
      label: L('Vạch thước bắt được', 'Mark of the ruler caught'),
      symbol: 'd',
      kind: 'number',
      dim: DIM.length,
      unit: 'cm',
      min: RULER.dMin * 100,
      max: RULER.dMax * 100,
      step: 0.5,
    },
    gravityParam,
  ],
  defaults: { d: 0.2, g: 9.81 },
  // About a fifth of a second, shown in two.
  suggestedSpeed: () => 0.1,
  view3d: Timing3DView,
  // The engine's height is that of the mark d above the fingers: the run ends as it gets there.
  engineParams: (p) => ({ v0: 0, angle: 0, h0: dOf(p), g: gOf(p) }),
  validate: (p) => [
    ...signErrors(reactionRuler.params, p, ['g']),
    ...(dOf(p) >= RULER.dMin && dOf(p) <= RULER.dMax
      ? []
      : [
          L(
            'Thước dài 50 cm: hãy chọn vạch từ 1 cm tới 50 cm.',
            'The ruler is 50 cm long: choose a mark from 1 cm to 50 cm.',
          ),
        ]),
  ],
  scienceCard: rulerCard,
  solve: rulerSolve,
  graphs: [
    ...fallGraphs((s, p) => rulerFallen(s, dOf(p)), {
      label: L('Vạch bắt được d', 'Mark caught, d'),
      value: dOf,
    }),
    {
      id: 'scale',
      title: L('Thời gian theo quãng đường rơi', 'Time vs distance fallen'),
      yLabel: L('Thời gian (s)', 'Time (s)'),
      x: {
        label: L('Quãng đường rơi (m)', 'Distance fallen (m)'),
        value: (s, p) => rulerFallen(s, dOf(p)),
      },
      series: [
        {
          id: 't',
          label: L('Thời gian từ lúc thả', 'Time since the release'),
          value: (s, p) => elapsed(s, gOf(p)),
        },
      ],
      guides: (p) => [
        {
          label: L('Cả thước: t = √(2d/g)', 'The whole ruler: t = √(2d/g)'),
          points: Array.from({ length: 51 }, (_, cm): [number, number] => [
            cm / 100,
            fallTime(cm / 100, gOf(p)),
          ]),
        },
      ],
    },
  ],
  bodies: [
    {
      id: 'ruler',
      label: L('Thước', 'Ruler'),
      position: (s, p) => ({ x: 0, y: RULER.length / 2 - rulerFallen(s, dOf(p)) }),
      radius: () => 0.04,
      draggable: false,
      properties: (s, p) => [
        {
          label: L('Quãng đường đã rơi', 'Distance fallen'),
          symbol: 'd',
          value: rulerFallen(s, dOf(p)),
          unit: 'cm',
        },
        speedProperty(s, L('Tốc độ ngay trước khi bị giữ lại', 'Speed just before it is caught')),
      ],
    },
    {
      id: 'mark',
      label: L('Vạch bắt được', 'Mark caught'),
      // Where the mark hung at the release: it does not move with the ruler.
      position: (_s, p) => ({ x: 0, y: dOf(p) }),
      radius: () => 0.08,
      draggable: true,
      dragTo: (_x, y) => ({ d: clamp(Math.round(y * 200) / 200, RULER.dMin, RULER.dMax) }),
      properties: (_s, p) => [
        { label: L('Vạch bắt được', 'Mark caught'), symbol: 'd', value: dOf(p), unit: 'cm' },
      ],
    },
  ],
  // From the zero mark at the end of the fall up to the hand that let go.
  view: (p) => ({ xMin: -0.3, xMax: 0.4, yMin: -dOf(p) - 0.03, yMax: RULER.length + 0.05 }),
  draw: drawReactionRuler,
};
