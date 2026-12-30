import type { Locale } from '@/app/i18n/types';
import type { LocalizedText } from '@/core/data/dataset';
import { DIM } from '@/core/units';
import type { ScienceCardData } from '@/science-card/types';
import { L, rangeErrors, signErrors } from '../common/scene-helpers';
import { SRC, sgk10 } from '../common/sources';
import { numericStop } from '../common/stop';
import { SYM, both, plain, sym } from '../common/symbols';
import { fmtQty, texNum, texQty } from '../common/tex';
import { arrow, circle, text, vectorScale } from '../render/draw';
import { totalMomentum } from '../thirdlaw/springLauncher/variants';
import type {
  Answer,
  BodyDef,
  DrawContext,
  GraphDef,
  ParamDef,
  Params,
  PhysicsScene,
  Solution,
  SolutionStep,
  WorldBounds,
} from '../types';
import {
  CS,
  approach,
  collisionInput,
  initialPositions,
  slideAt,
  slideDecel,
  type CollisionInput,
} from './engine';
import { collide, collideCM, kinetic, type V2 } from './model';

/** Line-of-centres unit vector at contact (ball 1 → ball 2) for motion along x. */
export function contactNormal(q: CollisionInput): V2 {
  const bb = q.b;
  return { x: Math.sqrt(1 - bb * bb), y: bb };
}

export function outcome(q: CollisionInput) {
  const v1 = { x: q.v1, y: 0 };
  const v2 = { x: q.v2, y: 0 };
  const n = contactNormal(q);
  const approaching = q.v1 > q.v2;
  const after = approaching ? collide(q.m1, q.m2, v1, v2, n, q.e) : { v1, v2 };
  const cm = approaching ? collideCM(q.m1, q.m2, v1, v2, n, q.e) : { v1, v2 };
  return { v1, v2, n, after, cm, approaching };
}

/** On a rough table the run stops this long after the collision even if a disk still slides. */
export const MAX_SLIDE = 6;
/** Both disks at rest stay on screen this long before the run ends. */
const REST_HOLD = 0.6;

const speed = (v: V2) => Math.hypot(v.x, v.y);

/** A velocity arrow as fast as `arrowSpeed` is this share of the width shown. */
const ARROW = 0.12;
/** The fastest of the given speeds and, on a rough table, of the larger ones the disks start with. */
const arrowSpeed = (q: CollisionInput) => {
  const { u1, u2 } = approach(q);
  return Math.max(...[q.v1, q.v2, u1, u2].map(Math.abs), 0.1);
};

/**
 * Collision instant and run length: 1.5 s of motion after it on a smooth table; on a rough one
 * until both disks have stopped (at most MAX_SLIDE after it).
 */
export function timeline(q: CollisionInput) {
  const { tc, u1, u2 } = approach(q);
  const a = slideDecel(q);
  if (!(a > 0)) return { tc, tEnd: tc === null ? 4 : tc + 1.5 };
  const o = outcome(q);
  const v =
    tc === null
      ? Math.max(Math.abs(u1), Math.abs(u2))
      : Math.max(speed(o.after.v1), speed(o.after.v2));
  return { tc, tEnd: (tc ?? 0) + Math.min(v / a + REST_HOLD, MAX_SLIDE) };
}

/** Where the disks start, where they touch and their closed-form states t after the touch. */
function paths(q: CollisionInput) {
  const { p1, p2 } = initialPositions(q);
  const { tc, u1, u2 } = approach(q);
  const a = slideDecel(q);
  const before = (t: number) =>
    [slideAt(p1.x, p1.y, u1, 0, a, t), slideAt(p2.x, p2.y, u2, 0, a, t)] as const;
  const [c1, c2] = before(tc ?? 0);
  const o = outcome(q);
  const after = (t: number) => [
    slideAt(c1.x, c1.y, o.after.v1.x, o.after.v1.y, a, t),
    slideAt(c2.x, c2.y, o.after.v2.x, o.after.v2.y, a, t),
  ];
  return { c1, c2, before, after };
}

/**
 * True when, sliding on a rough table, the disks touch a second time after the collision (an
 * oblique collision with a small e can do it). The worked stopping distances assume they do not.
 */
export function touchesAgain(q: CollisionInput): boolean {
  const a = slideDecel(q);
  const o = outcome(q);
  if (!(a > 0) || !o.approaching || q.e <= 0) return false;
  const T = Math.max(speed(o.after.v1), speed(o.after.v2)) / a;
  const R = q.r1 + q.r2;
  const { after } = paths(q);
  // Samples crowd near the collision, where a slow separation can turn back soonest.
  for (let i = 1; i <= 2000; i++) {
    const [b1, b2] = after(T * (i / 2000) ** 2);
    if (b1 && b2 && Math.hypot(b2.x - b1.x, b2.y - b1.y) < R * (1 - 1e-9)) return true;
  }
  return false;
}

function view(p: Params): WorldBounds {
  const q = collisionInput(p);
  const { tc, tEnd } = timeline(q);
  const { c1, c2, before, after } = paths(q);
  const pts = [
    ...before(0),
    ...(tc === null ? before(tEnd) : [c1, c2, ...after(0), ...after(tEnd - tc)]),
  ];
  const R = Math.max(q.r1, q.r2);
  // Room for every velocity arrow too. Its length follows the width shown (draw), which follows the
  // room: a few rounds settle both (all arrows together are shorter than the picture).
  let box: WorldBounds = { xMin: 0, xMax: 0, yMin: 0, yMax: 0 };
  let shown = 0;
  for (let round = 0; round < 24; round++) {
    const k = vectorScale(arrowSpeed(q), shown, ARROW);
    const xs = pts.flatMap((b) => [b.x - 3 * R, b.x + 3 * R, b.x + b.vx * k]);
    const ys = pts.flatMap((b) => [b.y - 3 * R, b.y + 3 * R, b.y + b.vy * k]);
    const [xMin, xMax] = [Math.min(...xs), Math.max(...xs)];
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const h = Math.max(Math.max(...ys) - Math.min(...ys), (xMax - xMin) * 0.35);
    box = { xMin, xMax, yMin: cy - h / 2, yMax: cy + h / 2 };
    // The stage around the picture at 1366×768: its margins, and what a tall picture leaves beside it.
    shown = Math.max(1.2 * (xMax - xMin), 3.1 * h);
  }
  return box;
}

const ball = (k: 0 | 1): BodyDef => ({
  id: k ? 'ball2' : 'ball1',
  label: k ? L('Vật 2', 'Ball 2') : L('Vật 1', 'Ball 1'),
  position: (s) => ({ x: s[4 * k] ?? 0, y: s[4 * k + 1] ?? 0 }),
  radius: (p) => (k ? collisionInput(p).r2 : collisionInput(p).r1),
  draggable: true,
  properties: (s, p) => {
    const q = collisionInput(p);
    const m = k ? q.m2 : q.m1;
    const vx = s[4 * k + 2] ?? 0;
    const vy = s[4 * k + 3] ?? 0;
    return [
      { label: L('Khối lượng', 'Mass'), symbol: 'm', value: m, unit: 'kg' },
      { label: L('Vận tốc theo x', 'Velocity x'), symbol: 'v_x', value: vx, unit: 'm/s' },
      { label: L('Vận tốc theo y', 'Velocity y'), symbol: 'v_y', value: vy, unit: 'm/s' },
      {
        label: L('Động lượng', 'Momentum'),
        symbol: 'p',
        value: m * Math.hypot(vx, vy),
        unit: 'kg*m/s',
      },
      {
        label: L('Động năng', 'Kinetic energy'),
        symbol: SYM.kinetic,
        value: 0.5 * m * (vx * vx + vy * vy),
        unit: 'J',
      },
    ];
  },
});

/**
 * How far (m) above its ball a velocity arrow starts: clear of the ball's number and never on the
 * other ball's arrow. Below ball 1, above ball 2 (the side each is pushed to when b ≥ 0).
 */
export function arrowRow(q: CollisionInput, i: 0 | 1, scale: number): number {
  const side = (i ? 1 : -1) * (q.b < 0 ? -1 : 1);
  return side * (Math.max(i ? q.r2 : q.r1, 5 / scale) + 10 / scale);
}

/** "p = 5 kg·m/s   W_đ = 9,5 J" of the two balls; p by its components when they move in 2D. */
function totals(locale: Locale, q: CollisionInput, v1: V2, v2: V2, pair: boolean): string {
  const px = fmtQty(locale, totalMomentum(q.m1 * v1.x, q.m2 * v2.x), 'kg*m/s');
  const py = fmtQty(locale, totalMomentum(q.m1 * v1.y, q.m2 * v2.y), 'kg*m/s', 3);
  const K = fmtQty(locale, kinetic(q.m1, v1) + kinetic(q.m2, v2), 'J');
  return `p = ${pair ? `(${px}; ${py})` : px}   ${plain(sym(locale).kinetic)} = ${K}`;
}

function draw({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const q = collisionInput(p);
  const vis = cam.visible();
  const k = vectorScale(arrowSpeed(q), vis.xMax - vis.xMin, ARROW);
  ([0, 1] as const).forEach((i) => {
    const x = state[4 * i] ?? 0;
    const y = state[4 * i + 1] ?? 0;
    const r = i ? q.r2 : q.r1;
    const id = i ? 'ball2' : 'ball1';
    circle(ctx, cam, x, y, r, opts.selected === id ? c.accent : i ? c.bodyAlt : c.body, c.text, 5);
    text(ctx, cam, x, y, i ? '2' : '1', c.text, 'center', { x: 0, y: 6 });
    if (opts.vectors) {
      arrow(
        ctx,
        cam,
        x,
        y + arrowRow(q, i, cam.scale),
        (state[4 * i + 2] ?? 0) * k,
        (state[4 * i + 3] ?? 0) * k,
        c.velocity,
        `v${i ? '₂' : '₁'}`,
      );
    }
  });
  const { locale, intervened } = opts;
  const vi = locale === 'vi';
  const total = (v1: V2, v2: V2) => totals(locale, q, v1, v2, q.twoD || intervened);
  const rows = [
    total(
      { x: state[CS.vx1] ?? 0, y: state[CS.vy1] ?? 0 },
      { x: state[CS.vx2] ?? 0, y: state[CS.vy2] ?? 0 },
    ),
  ];
  // On a rough table p and the energy above fall all the time: the collision itself is told apart.
  if (slideDecel(q) > 0) {
    const mu = `${plain(sym(locale).muKinetic)} = ${fmtQty(locale, q.mu, '1')}`;
    rows.push(vi ? `Có ma sát với mặt bàn: ${mu}` : `Friction with the table: ${mu}`);
    const o = outcome(q);
    if (o.approaching && !intervened) {
      rows.push(`${vi ? 'Ngay trước va chạm' : 'Just before the hit'}: ${total(o.v1, o.v2)}`);
      if ((state[CS.count] ?? 0) > 0)
        rows.push(
          `${vi ? 'Ngay sau va chạm' : 'Just after the hit'}: ${total(o.after.v1, o.after.v2)}`,
        );
    }
  }
  rows.forEach((row, i) => {
    text(ctx, cam, vis.xMin, vis.yMax, row, c.muted, 'left', { x: 60, y: 20 + 18 * i });
  });
}

const graphs: GraphDef[] = [
  {
    id: 'velocity',
    title: L('Vận tốc theo phương x', 'x-velocities'),
    yLabel: L('vₓ (m/s)', 'vₓ (m/s)'),
    series: [
      { id: 'v1x', label: L('v₁ₓ', 'v₁ₓ'), value: (s) => s[CS.vx1] ?? 0, color: '--chart-2' },
      { id: 'v2x', label: L('v₂ₓ', 'v₂ₓ'), value: (s) => s[CS.vx2] ?? 0, color: '--chart-5' },
    ],
  },
  {
    id: 'momentum',
    title: L('Động lượng của hệ', 'Total momentum'),
    yLabel: L('p (kg·m/s)', 'p (kg·m/s)'),
    series: [
      {
        id: 'px',
        label: L('pₓ', 'pₓ'),
        value: (s, p) => (p.m1 ?? 1) * (s[CS.vx1] ?? 0) + (p.m2 ?? 1) * (s[CS.vx2] ?? 0),
      },
      {
        id: 'py',
        label: L('p_y', 'p_y'),
        value: (s, p) => (p.m1 ?? 1) * (s[CS.vy1] ?? 0) + (p.m2 ?? 1) * (s[CS.vy2] ?? 0),
      },
    ],
  },
  {
    id: 'energy',
    title: L('Động năng của hệ', 'Total kinetic energy'),
    // In words: an axis name is drawn as plain text, without subscripts.
    yLabel: L('Động năng (J)', 'K (J)'),
    series: [
      {
        id: 'K',
        label: L('W_đ', 'K'),
        value: (s, p) =>
          0.5 * (p.m1 ?? 1) * ((s[CS.vx1] ?? 0) ** 2 + (s[CS.vy1] ?? 0) ** 2) +
          0.5 * (p.m2 ?? 1) * ((s[CS.vx2] ?? 0) ** 2 + (s[CS.vy2] ?? 0) ** 2),
      },
    ],
  },
];

function solve(p: Params, locale: Locale): Solution {
  const q = collisionInput(p);
  const n = (v: number) => texNum(locale, v);
  const Q = (v: number, u: string) => texQty(locale, v, u);
  const S = sym(locale);
  const o = outcome(q);
  const steps: SolutionStep[] = [];
  const notes: LocalizedText[] = [];
  if (!o.approaching) {
    steps.push({
      text: L(
        'v₁ ≤ v₂: vật 1 không đuổi kịp vật 2 nên không có va chạm.',
        'v₁ ≤ v₂: ball 1 never catches ball 2, so there is no collision.',
      ),
    });
    return { answers: [], steps };
  }
  const P = totalMomentum(q.m1 * q.v1, q.m2 * q.v2);
  const K0 = kinetic(q.m1, o.v1) + kinetic(q.m2, o.v2);
  const K1 = kinetic(q.m1, o.after.v1) + kinetic(q.m2, o.after.v2);
  // An elastic collision loses nothing: its ~1e-15 J is rounding, which a learner must not read.
  const dK = Math.abs(K1 - K0) < 1e-9 * K0 ? 0 : K1 - K0;
  steps.push({
    text: L(
      'Hệ kín theo phương ngang: động lượng bảo toàn.',
      'Isolated system horizontally: momentum is conserved.',
    ),
    tex: `p = m_1 v_1 + m_2 v_2 = ${n(q.m1)}\\cdot ${n(q.v1)} + ${n(q.m2)}\\cdot(${n(q.v2)}) = ${Q(P, 'kg*m/s')}`,
  });
  if (q.e <= 0) {
    steps.push({
      text: L(
        'Va chạm mềm: hai vật dính vào nhau, chuyển động cùng vận tốc.',
        'Perfectly inelastic: the bodies stick and move together.',
      ),
      tex: `V = \\frac{m_1 v_1 + m_2 v_2}{m_1 + m_2} = ${Q(o.after.v1.x, 'm/s')}`,
    });
  } else if (!q.twoD) {
    steps.push({
      text:
        q.e === 1
          ? L(
              'Va chạm đàn hồi xuyên tâm: bảo toàn động lượng và động năng.',
              'Elastic head-on collision: momentum and kinetic energy conserved.',
            )
          : L(
              'Va chạm xuyên tâm với hệ số phục hồi e:',
              'Head-on collision with coefficient of restitution e:',
            ),
      tex: `v_1' = \\frac{(m_1 - e m_2) v_1 + (1+e) m_2 v_2}{m_1 + m_2} = ${Q(o.after.v1.x, 'm/s')},\\quad v_2' = \\frac{(m_2 - e m_1) v_2 + (1+e) m_1 v_1}{m_1 + m_2} = ${Q(o.after.v2.x, 'm/s')}`,
    });
  } else {
    const ang = Math.atan2(o.n.y, o.n.x);
    steps.push({
      text: L(
        'Va chạm xiên, bề mặt nhẵn: chỉ thành phần vận tốc dọc đường nối tâm thay đổi; thành phần vuông góc giữ nguyên.',
        'Oblique collision, smooth surfaces: only velocity components along the line of centres change.',
      ),
      tex: `\\vec{n} = (\\cos\\varphi, \\sin\\varphi),\\ \\varphi = ${Q(ang, 'deg')},\\quad J = \\frac{(1+e)(\\vec{v}_1 - \\vec{v}_2)\\cdot\\vec{n}}{1/m_1 + 1/m_2}`,
    });
    steps.push({
      text: L('Vận tốc sau va chạm:', 'Velocities after the collision:'),
      tex: `\\vec{v}_1' = (${n(o.after.v1.x)};\\ ${n(o.after.v1.y)})\\,\\text{m/s},\\qquad \\vec{v}_2' = (${n(o.after.v2.x)};\\ ${n(o.after.v2.y)})\\,\\text{m/s}`,
    });
  }
  steps.push({
    text: L('Động năng trước và sau va chạm:', 'Kinetic energy before and after:'),
    tex: `${S.kinetic} = ${Q(K0, 'J')} \\;\\to\\; ${S.kinetic}' = ${Q(K1, 'J')}\\quad (\\Delta ${S.kinetic} = ${Q(dK, 'J')})`,
  });
  if (q.e < 1 && q.e > 0)
    notes.push(
      L(
        'Phần động năng mất đi chuyển thành nhiệt, âm thanh, biến dạng.',
        'The lost kinetic energy becomes heat, sound and deformation.',
      ),
    );
  const answers: Answer[] = [
    {
      id: 'v1x_after',
      label: L('v₁ sau (theo x)', 'v₁ after (x)'),
      value: o.after.v1.x,
      unit: 'm/s',
      check: o.cm.v1.x,
    },
    {
      id: 'v2x_after',
      label: L('v₂ sau (theo x)', 'v₂ after (x)'),
      value: o.after.v2.x,
      unit: 'm/s',
      check: o.cm.v2.x,
    },
  ];
  if (q.twoD && q.e > 0) {
    answers.push(
      {
        id: 'v1y_after',
        label: L('v₁ sau (theo y)', 'v₁ after (y)'),
        value: o.after.v1.y,
        unit: 'm/s',
        check: o.cm.v1.y,
      },
      {
        id: 'v2y_after',
        label: L('v₂ sau (theo y)', 'v₂ after (y)'),
        value: o.after.v2.y,
        unit: 'm/s',
        check: o.cm.v2.y,
      },
      {
        id: 'angle1',
        label: L('Góc lệch của vật 1', 'Deflection of ball 1'),
        value: Math.atan2(o.after.v1.y, o.after.v1.x),
        unit: 'deg',
      },
      {
        id: 'angle2',
        label: L('Hướng của vật 2', 'Direction of ball 2'),
        value: Math.atan2(o.after.v2.y, o.after.v2.x),
        unit: 'deg',
      },
    );
  }
  answers.push(
    {
      id: 'momentum',
      label: L('Động lượng của hệ', 'Total momentum'),
      value: P,
      unit: 'kg*m/s',
      check: totalMomentum(q.m1 * o.after.v1.x, q.m2 * o.after.v2.x),
    },
    { id: 'ke_before', label: L('Động năng trước', 'Kinetic energy before'), value: K0, unit: 'J' },
    { id: 'ke_after', label: L('Động năng sau', 'Kinetic energy after'), value: K1, unit: 'J' },
    {
      id: 'ke_lost',
      label: L('Động năng mất đi trong va chạm', 'Kinetic energy lost in the collision'),
      value: 0 - dK,
      unit: 'J',
    },
  );
  const a = slideDecel(q);
  if (a > 0) {
    notes.push(
      L(
        'v₁, v₂ là vận tốc ngay trước va chạm. Trên mặt bàn có ma sát, hai vật trượt chậm dần nên lúc bắt đầu chúng nhanh hơn một chút.',
        'v₁ and v₂ are the velocities just before the collision. On a rough table the disks slow down as they slide, so they start a little faster.',
      ),
      L(
        'Trong lúc va chạm (rất ngắn), lực tương tác giữa hai vật lớn hơn rất nhiều so với ma sát nên động lượng của hệ được bảo toàn. Trước và sau va chạm, ma sát là ngoại lực nên động lượng của hệ giảm dần.',
        'During the (very short) collision the force between the disks is far larger than friction, so the momentum is conserved. Before and after it friction is an external force, and the total momentum falls.',
      ),
    );
    if (touchesAgain(q)) {
      notes.push(
        L(
          'Sau va chạm, hai vật còn chạm nhau lần nữa khi đang trượt. Mô phỏng tính cả lần chạm đó, còn lời giải chỉ tính lần va chạm đầu nên không ghi quãng đường dừng.',
          'After the collision the disks touch again while sliding. The simulation includes that touch; the worked solution covers only the first collision, so it gives no stopping distances.',
        ),
      );
    } else {
      const v1s = speed(o.after.v1);
      const v2s = speed(o.after.v2);
      const stop = [numericStop(a, v1s), numericStop(a, v2s)] as const;
      const s1 = (v1s * v1s) / (2 * a);
      const s2 = (v2s * v2s) / (2 * a);
      steps.push(
        {
          text: L(
            'Sau va chạm, lực ma sát trượt ngược chiều chuyển động làm mỗi vật chậm dần đều, với cùng một độ lớn gia tốc:',
            'After the collision kinetic friction acts against the motion, so each disk slows down uniformly, both at the same rate:',
          ),
          tex: `${S.kineticFriction} = ${S.muKinetic}\\,m g \\Rightarrow a = ${S.muKinetic}\\,g = ${n(q.mu)}\\cdot ${n(q.g)} = ${Q(a, 'm/s^2')}`,
        },
        {
          text: L(
            'Mỗi vật dừng lại sau quãng đường s = v′²/(2a) và thời gian t = v′/a (v′: tốc độ ngay sau va chạm):',
            'Each disk stops after the distance s = v′²/(2a) and the time t = v′/a (v′: its speed just after the collision):',
          ),
          tex: `s_1 = ${Q(s1, 'm')},\\ t_1 = ${Q(v1s / a, 's')};\\qquad s_2 = ${Q(s2, 'm')},\\ t_2 = ${Q(v2s / a, 's')}`,
        },
      );
      const stopAnswer = (i: 0 | 1, what: 's' | 't'): Answer => {
        const c = stop[i];
        const name = i ? '2' : '1';
        const value = what === 's' ? (i ? s2 : s1) : (i ? v2s : v1s) / a;
        return {
          id: `${what}${name}_stop`,
          label:
            what === 's'
              ? L(
                  `Quãng đường vật ${name} trượt sau va chạm`,
                  `Distance ball ${name} slides after the collision`,
                )
              : L(`Thời gian vật ${name} trượt đến khi dừng`, `Time until ball ${name} stops`),
          value,
          unit: what === 's' ? 'm' : 's',
          ...(c ? { check: c[what] } : {}),
        };
      };
      answers.push(stopAnswer(0, 's'), stopAnswer(1, 's'), stopAnswer(0, 't'), stopAnswer(1, 't'));
    }
  }
  return { answers, steps, notes };
}

function card(p: Params): ScienceCardData {
  const q = collisionInput(p);
  const rough = slideDecel(q) > 0;
  return {
    title: L('Va chạm', 'Collisions'),
    model: rough
      ? L(
          'Hai vật tròn cứng trượt trên mặt bàn nằm ngang có ma sát; va chạm tức thời, bề mặt tiếp xúc giữa hai vật nhẵn.',
          'Two rigid disks sliding on a rough horizontal table; instantaneous collision between smooth surfaces.',
        )
      : L(
          'Hai vật tròn cứng trên mặt phẳng nhẵn nằm ngang; va chạm tức thời, bề mặt tiếp xúc nhẵn (không ma sát).',
          'Two rigid disks on a smooth horizontal table; instantaneous collision between smooth surfaces.',
        ),
    equations: [
      { tex: "m_1\\vec{v}_1 + m_2\\vec{v}_2 = m_1\\vec{v}_1' + m_2\\vec{v}_2'" },
      {
        tex: "(\\vec{v}_2' - \\vec{v}_1')\\cdot\\vec{n} = -e\\,(\\vec{v}_2 - \\vec{v}_1)\\cdot\\vec{n}",
        label: L('Hệ số phục hồi e', 'Coefficient of restitution e'),
      },
      ...(rough
        ? [
            {
              tex: both(
                (s) => `${s.kineticFriction} = ${s.muKinetic}\\,m g,\\qquad a = ${s.muKinetic}\\,g`,
              ),
              label: L('Ma sát trượt với mặt bàn', 'Kinetic friction with the table'),
            },
            {
              tex: "s = \\dfrac{v'^2}{2a},\\qquad t = \\dfrac{v'}{a}",
              label: L('Quãng đường và thời gian đến khi dừng', 'Distance and time to stop'),
            },
          ]
        : []),
    ],
    assumptions: [
      rough
        ? L(
            'Lực ma sát trượt với mặt bàn có độ lớn không đổi (hệ số ma sát trượt nhân trọng lượng vật), ngược chiều chuyển động; vật dừng thì lực này bằng 0. Trong lúc va chạm, ma sát được bỏ qua so với lực tương tác. v₁, v₂ là vận tốc ngay trước va chạm. Bỏ qua lực cản không khí.',
            'Kinetic friction with the table has a constant size (the coefficient times the disk’s weight) and acts against the motion; it is 0 once a disk stops. During the collision friction is neglected next to the contact force. v₁, v₂ are the velocities just before the collision. No air drag.',
          )
        : L(
            'Hệ kín: không ma sát với mặt bàn, bỏ qua lực cản.',
            'Isolated system: no table friction or drag.',
          ),
      L('Va chạm xảy ra tức thời; vật không quay.', 'Instantaneous collision; no rotation.'),
      q.e <= 0
        ? L(
            'e = 0 được hiểu là va chạm mềm: hai vật dính vào nhau.',
            'e = 0 is taken as perfectly inelastic: the bodies stick together.',
          )
        : L(
            'e = 1: đàn hồi hoàn toàn; 0 < e < 1: va chạm không đàn hồi.',
            'e = 1: perfectly elastic; 0 < e < 1: inelastic.',
          ),
    ],
    confidence: 'exact',
    confidenceNote: rough
      ? L(
          'Thời điểm va chạm được giải chính xác; khi hai vật va chạm, vận tốc sau đó được kiểm chứng bằng cách tính độc lập trong hệ quy chiếu khối tâm; quãng đường và thời gian dừng kiểm chứng bằng tích phân số DOPRI5 độc lập.',
          'The collision instant is solved exactly; when the bodies collide, their velocities after it are cross-checked in the centre-of-mass frame, and the stopping distances and times by independent DOPRI5 integrations.',
        )
      : L(
          'Thời điểm va chạm được giải chính xác; khi hai vật va chạm, vận tốc sau đó được kiểm chứng bằng cách tính độc lập trong hệ quy chiếu khối tâm.',
          'The collision instant is solved exactly; when the bodies collide, their velocities after it are cross-checked independently in the centre-of-mass frame.',
        ),
    method: rough
      ? L(
          'Chuyển động chậm dần đều giữa các va chạm (công thức chính xác); thời điểm chạm tìm bằng chia đôi trong mỗi bước, Δt = 1/240 s.',
          'Exact uniformly decelerated motion between collisions; the contact instant is found by bisection inside each step, Δt = 1/240 s.',
        )
      : L(
          'Chuyển động thẳng đều giữa các va chạm (chính xác), Δt = 1/240 s.',
          'Exact straight-line motion between collisions, Δt = 1/240 s.',
        ),
    userIntervened: false,
    sources: rough
      ? [sgk10(18), sgk10(28), sgk10(29), SRC.halliday]
      : [sgk10(28), sgk10(29), SRC.halliday],
  };
}

const massP = (key: string, sym: string, name: string): ParamDef => ({
  key,
  label: L(`Khối lượng vật ${name}`, `Mass of ball ${name}`),
  symbol: sym,
  kind: 'number',
  dim: DIM.mass,
  unit: 'kg',
  min: 0.05,
  max: 20,
  step: 0.05,
});
const velP = (key: string, sym: string, name: string): ParamDef => ({
  key,
  label: L(
    `Vận tốc vật ${name} ngay trước va chạm (theo x)`,
    `Velocity of ball ${name} just before the collision (x)`,
  ),
  symbol: sym,
  kind: 'number',
  dim: DIM.velocity,
  unit: 'm/s',
  min: -10,
  max: 10,
  step: 0.1,
});

export const collisions: PhysicsScene = {
  id: 'collisions',
  required: ['m1', 'v1', 'm2', 'v2'],
  engineId: 'phys.collision',
  twoDrags: true,
  title: L('Va chạm đàn hồi và va chạm mềm', 'Elastic and inelastic collisions'),
  // g sets the friction with the table (the collision itself does not depend on it).
  usesGravity: true,
  params: [
    {
      key: 'mode',
      label: L('Kiểu va chạm', 'Collision type'),
      symbol: '',
      kind: 'choice',
      choices: [
        { value: 0, label: L('Xuyên tâm (1D)', 'Head-on (1D)') },
        { value: 1, label: L('Xiên (2D)', 'Oblique (2D)') },
      ],
    },
    massP('m1', 'm_1', '1'),
    velP('v1', 'v_1', '1'),
    massP('m2', 'm_2', '2'),
    velP('v2', 'v_2', '2'),
    {
      key: 'e',
      label: L('Hệ số phục hồi (1: đàn hồi, 0: mềm)', 'Restitution (1: elastic, 0: sticks)'),
      symbol: 'e',
      kind: 'number',
      min: 0,
      max: 1,
      step: 0.01,
    },
    {
      key: 'b',
      label: L('Độ lệch tâm (phần của r₁ + r₂)', 'Impact offset (fraction of r₁ + r₂)'),
      symbol: 'b',
      kind: 'number',
      min: -0.95,
      max: 0.95,
      step: 0.01,
      when: (p) => (p.mode ?? 0) > 0.5,
    },
    {
      key: 'mu',
      label: L('Hệ số ma sát trượt với mặt bàn', 'Coefficient of kinetic friction with the table'),
      symbol: SYM.muKinetic,
      kind: 'number',
      min: 0,
      max: 0.5,
      step: 0.01,
    },
  ],
  defaults: {
    mode: 0,
    m1: 2,
    v1: 3,
    m2: 1,
    v2: -1,
    e: 1,
    b: 0.4,
    mu: 0,
    r1: 0.12,
    r2: 0.1,
    gap: 1.2,
  },
  engineParams: (p) => ({ ...p, tEnd: timeline(collisionInput(p)).tEnd }),
  validate: (p) => [
    ...signErrors(collisions.params, p, ['m1', 'm2'], ['mu']),
    // Where `collisionInput` cuts: past it the run would use another number than the one shown.
    ...rangeErrors(
      collisions.params
        .filter((d) => d.key === 'e' || (d.key === 'b' && collisionInput(p).twoD))
        .map((d) => (d.key === 'b' ? { ...d, min: -0.99, max: 0.99 } : d)),
      p,
    ),
  ],
  // The disks approach for about 1.2 s on screen: the collision, 0.3 s after the start, can be watched.
  suggestedSpeed: (p) => Math.min(1, (timeline(collisionInput(p)).tc ?? 1.2) / 1.2),
  scienceCard: card,
  solve,
  graphs,
  bodies: [ball(0), ball(1)],
  view,
  draw,
  trail: (s) => [
    { x: s[CS.x1] ?? 0, y: s[CS.y1] ?? 0 },
    { x: s[CS.x2] ?? 0, y: s[CS.y2] ?? 0 },
  ],
};
