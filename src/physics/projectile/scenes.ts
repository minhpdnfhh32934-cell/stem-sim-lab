import { lazy } from 'react';
import type { Locale } from '@/app/i18n/types';
import { dopri5 } from '@/core/ode/dopri5';
import { DIM } from '@/core/units';
import type { LocalizedText } from '@/core/data/dataset';
import type { ScienceCardData } from '@/science-card/types';
import { arrow, circle, ground, line, polygon, polyline, text, vectorScale } from '../render/draw';
import {
  L,
  liveGravityParam,
  massParam,
  pointMassGraphs,
  signErrors,
} from '../common/scene-helpers';
import { SRC, sgk10 } from '../common/sources';
import { fmtQty, texNum, texQty, texSquare } from '../common/tex';
import type {
  Answer,
  BodyDef,
  DrawContext,
  ParamDef,
  Params,
  PhysicsScene,
  Solution,
  SolutionStep,
  WorldBounds,
} from '../types';
import { projectile, projectileAt, type ProjectileInput } from './analytic';
import { formatDeviation } from '@/app/sim/numbers';
import { formatNumber } from '@/app/i18n';
import { CHECK_FLOOR, compareCheck } from '../tolerance';
import { PS } from './engine';
import {
  BASKET_FLIGHT_MAX,
  basketBlocked,
  basketDopriAnalysis,
  basketDragCenterSpeed,
  basketNoDragCenterSpeedCandidate,
  basketNoDragAnalysis,
  basketNoDragCenterSpeed,
  basketRk4Analysis,
  basketRun,
} from './basketPhysics';
import { horizontalDragEstimate, obliqueDragEstimate } from './dragEstimate';
import {
  BASKET_COURT,
  BASKET_DRAG_CHECK_TOL,
  BASKET_RING_SCORING_MARGIN,
  BASKET_SHOT_DISTANCE,
  BASKET_SHOT_MAX_SPEED,
  BASKETBALL,
  DELIVERY_DRONE_WIDTH,
  DRONE_BOX,
  DRONE_DROP_DEFAULTS,
  DRONE_LANDING_MAT,
  DRONE_LANDING_MAT_DISTANCE,
  DRONE_LANDING_TOLERANCE,
  GLASS_MARBLE,
  NEGLIGIBLE_DRAG_ERROR_PERCENT,
  SHOT_PUT,
  SHOT_PUT_DEFAULTS,
  TABLE_BENCH,
} from './variants';

/** Converts scene params (any of the three projectile topics) to launch conditions. */
function launch(p: Params): ProjectileInput {
  return { v0: p.v0 ?? 0, angle: p.angle ?? 0, h0: p.h0 ?? 0, g: p.g ?? 9.81 };
}

/**
 * A body launched from the ground (h0 = 0) without an upward velocity component lands at
 * once: there is no flight to simulate.
 */
function groundStart(defs: readonly ParamDef[], p: Params, inp = launch(p)): LocalizedText[] {
  const wrong = signErrors(defs, p, ['m', 'g'], ['h0']);
  return wrong.length > 0 || inp.h0 > 0 || inp.v0 * Math.sin(inp.angle) > 0
    ? wrong
    : [
        L(
          'Vật xuất phát từ mặt đất (h₀ = 0) mà không có vận tốc hướng lên nên chạm đất ngay — hãy cho h₀ > 0 hoặc ném chếch lên.',
          'The body starts on the ground (h₀ = 0) with no upward velocity, so it lands at once — set h₀ > 0 or throw it upward.',
        ),
      ];
}

const thrownFlat = (defs: readonly ParamDef[], p: Params): LocalizedText[] => [
  ...signErrors(defs, p, ['m', 'g']),
  ...((p.h0 ?? 0) > 0
    ? []
    : [L('Ném ngang cần độ cao ban đầu h₀ > 0.', 'A horizontal throw needs h₀ > 0.')]),
];

/**
 * Independent numerical cross-check of the closed-form answers: integrate
 * y'' = −g with Dormand–Prince (rtol 1e-11) and locate landing/apex as events.
 */
export function numericCheck(inp: ProjectileInput) {
  const g = inp.g;
  const r = dopri5(
    (_t, s, d) => {
      d[0] = s[2] ?? 0;
      d[1] = s[3] ?? 0;
      d[2] = 0;
      d[3] = -g;
    },
    [0, inp.h0, inp.v0 * Math.cos(inp.angle), inp.v0 * Math.sin(inp.angle)],
    0,
    1e4,
    {
      rtol: 1e-11,
      atol: 1e-12,
      events: [
        { id: 'ground', g: (_t, s) => s[1] ?? 0, direction: -1, terminal: true },
        { id: 'apex', g: (_t, s) => s[3] ?? 0, direction: -1 },
      ],
    },
  );
  const apex = r.events.find((e) => e.id === 'apex');
  const y = r.y;
  return {
    flightTime: r.t,
    range: y[0] ?? 0,
    maxHeight: apex ? (apex.y[1] ?? 0) : inp.h0,
    impactSpeed: Math.hypot(y[2] ?? 0, y[3] ?? 0),
  };
}

function size(p: Params): number {
  const r = projectile(launch(p));
  return Math.max(Math.abs(r.range), r.maxHeight, 1);
}

/** Length of a velocity arrow (m on the picture per m/s), the same for the whole run. */
function speedArrow(p: Params): number {
  const inp = launch(p);
  const r = projectile(inp);
  const top = Math.max(inp.v0, Math.sqrt(2 * inp.g * Math.max(r.maxHeight, 0.1)));
  return vectorScale(top, size(p), 0.22);
}

/** Room under a body falling at `vy`, for its two arrows (g⃗ is 0.1 of the size) and their names. */
const arrowRoom = (p: Params, vy: number) =>
  Math.max(-vy * speedArrow(p), 0.1 * size(p)) + 0.09 * size(p);

function view(p: Params): WorldBounds {
  const inp = launch(p);
  const r = projectile(inp);
  const s = size(p);
  const xMin = Math.min(0, r.range) - 0.12 * s;
  const xMax = Math.max(0, r.range) + Math.max(0.12 * s, r.vx0 * speedArrow(p));
  const yMin = -arrowRoom(p, r.vy0 - inp.g * r.flightTime);
  return { xMin, xMax, yMin, yMax: r.maxHeight + 0.15 * s };
}

const ball: BodyDef = {
  id: 'ball',
  label: L('Vật', 'Ball'),
  position: (s) => ({ x: s[PS.x] ?? 0, y: s[PS.y] ?? 0 }),
  radius: (p) => 0.02 * size(p),
  draggable: true,
  properties: (s) => [
    { label: L('Hoành độ', 'x position'), symbol: 'x', value: s[PS.x] ?? 0, unit: 'm' },
    { label: L('Độ cao', 'Height'), symbol: 'y', value: s[PS.y] ?? 0, unit: 'm' },
    {
      label: L('Vận tốc ngang', 'Horizontal velocity'),
      symbol: 'v_x',
      value: s[PS.vx] ?? 0,
      unit: 'm/s',
    },
    {
      label: L('Vận tốc đứng', 'Vertical velocity'),
      symbol: 'v_y',
      value: s[PS.vy] ?? 0,
      unit: 'm/s',
    },
    {
      label: L('Tốc độ', 'Speed'),
      symbol: 'v',
      value: Math.hypot(s[PS.vx] ?? 0, s[PS.vy] ?? 0),
      unit: 'm/s',
    },
  ],
};

/** The marble rests on the table when it leaves: h₀ is the height of its centre. */
export const tableTop = (h0: number) => Math.max(h0 - GLASS_MARBLE.diameter / 2, 0);

type ThrowIllustration = 'sphere' | 'parcel' | 'marble' | 'shotPut' | 'basket' | 'basketDrag';

function draw(
  { ctx, cam, state, p, opts }: DrawContext,
  illustration: ThrowIllustration = 'sphere',
): void {
  const c = opts.colors;
  const inp = launch(p);
  const r = projectile(inp);
  const s = size(p);
  ground(ctx, cam, 0, c);
  if (illustration === 'parcel') {
    // Its true width counts for the challenge; only its thickness is drawn larger (6 px).
    const halfWidth = DRONE_LANDING_MAT.width / 2;
    const thickness = Math.max(DRONE_LANDING_MAT.thickness, 6 / cam.scale);
    polygon(
      ctx,
      cam,
      [
        { x: DRONE_LANDING_MAT_DISTANCE - halfWidth, y: 0 },
        { x: DRONE_LANDING_MAT_DISTANCE + halfWidth, y: 0 },
        { x: DRONE_LANDING_MAT_DISTANCE + halfWidth, y: thickness },
        { x: DRONE_LANDING_MAT_DISTANCE - halfWidth, y: thickness },
      ],
      c.paint,
      c.text,
    );
    text(
      ctx,
      cam,
      DRONE_LANDING_MAT_DISTANCE + halfWidth,
      0,
      L('Đích', 'Target')[opts.locale],
      c.text,
      'left',
      { x: 8, y: -2 },
    );
    line(ctx, cam, 0, 0, 0, inp.h0, c.muted, 1.2, [5, 5]);
    text(ctx, cam, 0, inp.h0 / 2, `h₀ = ${fmtQty(opts.locale, inp.h0, 'm', 3)}`, c.muted, 'right', {
      x: -8,
      y: 6,
    });
  }
  if (illustration === 'marble') {
    const benchTop = tableTop(inp.h0);
    polygon(
      ctx,
      cam,
      [
        { x: -TABLE_BENCH.width, y: benchTop - 0.045 },
        { x: 0, y: benchTop - 0.045 },
        { x: 0, y: benchTop },
        { x: -TABLE_BENCH.width, y: benchTop },
      ],
      c.panel,
      c.ground,
    );
    for (const x of [-1.42, -0.08])
      polygon(
        ctx,
        cam,
        [
          { x, y: 0 },
          { x: x + 0.045, y: 0 },
          { x: x + 0.045, y: benchTop - 0.045 },
          { x, y: benchTop - 0.045 },
        ],
        c.panel,
        c.ground,
      );
    const marks = Math.ceil(r.range / 0.1);
    line(ctx, cam, 0, 0.01, Math.max(1.2, marks * 0.1), 0.01, c.muted, 1);
    // A number every 0.2, 0.5 or 1 m: the closest that leaves room for "0,5 m" (56 px).
    const every = [2, 5, 10].find((n) => n * 0.1 * cam.scale >= 56) ?? 10;
    for (let i = 0; i <= marks; i++) {
      const x = i * 0.1;
      line(ctx, cam, x, 0.01, x, i % every === 0 ? 0.075 : 0.045, c.muted, 1);
      if (i % every === 0)
        text(
          ctx,
          cam,
          x,
          0.09,
          `${formatNumber(opts.locale, x, { maximumFractionDigits: 1 })} m`,
          c.muted,
          'center',
        );
    }
  }
  const basket = illustration === 'basket' || illustration === 'basketDrag';
  if (basket) {
    const backboardX = BASKET_SHOT_DISTANCE + BASKET_COURT.backboardBehindRing;
    const backboardTop = BASKET_COURT.backboardBottom + BASKET_COURT.backboardHeight;
    const poleX = BASKET_SHOT_DISTANCE + BASKET_COURT.poleBehindRing;
    line(ctx, cam, 0, 0.012, 0, 0.16, c.accent, 2);
    line(
      ctx,
      cam,
      BASKET_SHOT_DISTANCE - BASKET_COURT.ringInnerDiameter / 2,
      BASKET_COURT.ringHeight,
      BASKET_SHOT_DISTANCE + BASKET_COURT.ringInnerDiameter / 2,
      BASKET_COURT.ringHeight,
      c.accent,
      3,
    );
    line(ctx, cam, backboardX, BASKET_COURT.backboardBottom, backboardX, backboardTop, c.text, 5);
    line(ctx, cam, poleX, 0, poleX, backboardTop + 0.2, c.muted, 5);
    line(ctx, cam, poleX, backboardTop + 0.15, backboardX, backboardTop - 0.15, c.muted, 3);
    for (const side of [-1, 1])
      line(
        ctx,
        cam,
        BASKET_SHOT_DISTANCE + side * BASKET_COURT.ringInnerDiameter * 0.4,
        BASKET_COURT.ringHeight,
        BASKET_SHOT_DISTANCE + side * 0.045,
        BASKET_COURT.ringHeight - BASKET_COURT.netDrop,
        c.muted,
        1,
      );
    line(ctx, cam, 0, 0.01, BASKET_SHOT_DISTANCE, 0.01, c.muted, 1);
    for (let mark = 0; mark <= Math.ceil(BASKET_SHOT_DISTANCE); mark++) {
      const xMark = Math.min(mark, BASKET_SHOT_DISTANCE);
      line(ctx, cam, xMark, 0.01, xMark, 0.075, c.muted, 1);
      if (mark < BASKET_SHOT_DISTANCE)
        text(ctx, cam, xMark, 0.11, `${formatNumber(opts.locale, xMark)} m`, c.muted, 'center');
    }
    text(
      ctx,
      cam,
      // Behind the board, where no path comes by.
      backboardX,
      BASKET_COURT.ringHeight,
      fmtQty(opts.locale, BASKET_COURT.ringHeight, 'm', 3),
      c.muted,
      'left',
      { x: 6, y: 5 },
    );
  }
  const tower = inp.h0 > 0 ? 0.08 * s : 0;
  if (tower > 0 && illustration === 'sphere') {
    const w = tower;
    polygon(
      ctx,
      cam,
      [
        { x: -w, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: inp.h0 },
        { x: -w, y: inp.h0 },
      ],
      c.panel,
      c.ground,
    );
    text(
      ctx,
      cam,
      -w,
      inp.h0 / 2,
      `h₀ = ${fmtQty(opts.locale, inp.h0, 'm', 3)}`,
      c.muted,
      'right',
      // Clear of the acceleration, which stands just left of the tower at the start.
      { x: -22, y: 6 },
    );
  }
  // cos 90° leaves about 10⁻¹⁶ of the speed.
  const vertical = Math.abs(r.vx0) <= 1e-9 * Math.max(1, inp.v0);
  // Predicted analytic trajectory (only meaningful while nobody intervened).
  if (!opts.intervened) {
    const pts = basket
      ? basketRun(inp, 0).path
      : Array.from({ length: 81 }, (_, i) => projectileAt(inp, (r.flightTime * i) / 80));
    if (illustration === 'basketDrag') polyline(ctx, cam, basketRun(inp, 1).path, c.body, 1.6);
    polyline(ctx, cam, pts, c.faint, 1.2, [5, 5]);
    if (r.apexTime > 0) {
      const apex = projectileAt(inp, r.apexTime);
      line(ctx, cam, apex.x, 0, apex.x, apex.y, c.faint, 1, [2, 4]);
      const heightLabel =
        illustration === 'basketDrag' ? L('H (không cản)', 'H (no drag)') : L('H', 'H');
      text(
        ctx,
        cam,
        apex.x,
        apex.y,
        `${heightLabel[opts.locale]} = ${fmtQty(opts.locale, r.maxHeight, 'm', 3)}`,
        c.muted,
        'center',
        {
          x: 0,
          y: -10,
        },
      );
    }
    // Free fall and vertical throws have no range: an unexplained "L = 0 m" only confuses. A
    // ball at the basket does not get there.
    if (!vertical && !basket) {
      // A dimension line under the ground, clear of the ball and its arrows at the landing point.
      const px = 1 / cam.scale;
      line(ctx, cam, 0, -14 * px, r.range, -14 * px, c.muted, 1.2);
      for (const end of [0, r.range]) line(ctx, cam, end, -9 * px, end, -19 * px, c.muted, 1.2);
      text(
        ctx,
        cam,
        r.range / 2,
        0,
        `L = ${fmtQty(opts.locale, Math.abs(r.range), 'm', 3)}`,
        c.muted,
        'center',
        { x: 0, y: 34 },
      );
    }
  }
  const parcel = illustration === 'parcel';
  const real =
    illustration === 'marble'
      ? GLASS_MARBLE.diameter / 2
      : illustration === 'shotPut'
        ? SHOT_PUT.diameter / 2
        : basket
          ? BASKETBALL.diameter / 2
          : 0.02 * s;
  const radius = Math.max(real, 6 / cam.scale);
  const x = state[PS.x] ?? 0;
  const at = state[PS.y] ?? 0;
  // Drawn, as in 3D: it rests on the ground (and the marble on its bench), never half in it.
  const y = parcel ? at : Math.max(radius, illustration === 'marble' ? at + radius - real : at);
  const vx = state[PS.vx] ?? 0;
  const vy = state[PS.vy] ?? 0;
  if (opts.vectors) {
    const k = speedArrow(p);
    arrow(ctx, cam, x, y, vx * k, 0, c.velocity);
    arrow(ctx, cam, x, y, 0, vy * k, c.velocity);
    arrow(ctx, cam, x, y, vx * k, vy * k, c.velocity, 'v');
    const ka = vectorScale(inp.g, s, 0.1);
    // Beside the ball: g points down like the vertical velocity, and on it the two would merge. On
    // the right of a vertical fall; a throw has v there, so a stands on the left, off the tower's
    // wall and the table's leg.
    const wall = illustration === 'marble' ? 0.08 : illustration === 'sphere' ? tower : 0;
    const ax = vertical ? x + 22 / cam.scale : x - Math.max(22, wall * cam.scale + 12) / cam.scale;
    arrow(ctx, cam, ax, y, (state[PS.ax] ?? 0) * ka, (state[PS.ay] ?? 0) * ka, c.acceleration, 'a');
  }
  const fill = opts.selected === 'ball' ? c.accent : c.body;
  if (parcel) {
    // At true scale they are a few pixels: both are drawn larger, and the picture says so.
    const box = Math.max(1, 14 / (DRONE_BOX.width * cam.scale));
    const drone = Math.max(1, 40 / (DELIVERY_DRONE_WIDTH * cam.scale));
    const halfW = (DRONE_BOX.width / 2) * box;
    const height = DRONE_BOX.height * box;
    polygon(
      ctx,
      cam,
      [
        { x: x - halfW, y },
        { x: x + halfW, y },
        { x: x + halfW, y: y + height },
        { x: x - halfW, y: y + height },
      ],
      fill,
      c.text,
    );
    const droneX = inp.v0 * opts.time;
    const droneY = inp.h0 + height + 0.07 * drone;
    const arm = 0.25 * drone;
    line(ctx, cam, droneX - arm, droneY, droneX + arm, droneY, c.text, 3);
    circle(ctx, cam, droneX, droneY, 0.07 * drone, c.accent, c.text);
    for (const side of [-arm, arm])
      line(
        ctx,
        cam,
        droneX + side - 0.1 * drone,
        droneY + 0.05 * drone,
        droneX + side + 0.1 * drone,
        droneY + 0.05 * drone,
        c.text,
        2,
      );
    if (box > 1 || drone > 1) {
      // On the caption row at the top, right of the tools: the result line covers the bottom.
      const note = cam.toWorld(0, 0);
      text(
        ctx,
        cam,
        note.x,
        note.y,
        L('Drone và kiện hàng vẽ to hơn thật', 'Drone and parcel drawn larger than life')[
          opts.locale
        ],
        c.muted,
        'left',
        { x: 60, y: 20 },
      );
    }
  } else circle(ctx, cam, x, y, radius, fill, c.text);
}

type ProjectileKind = 'free' | 'horizontal' | 'oblique';

/** The card's equations in the form the lesson teaches (α = 0 for a horizontal throw, ±90° for a vertical one). */
const EQUATIONS: Record<ProjectileKind, ScienceCardData['equations']> = {
  free: [
    { tex: 'y = h_0 + v_0\\, t - \\tfrac{1}{2} g t^2' },
    { tex: 'v = v_0 - g t' },
    { tex: 'v^2 - v_0^2 = -2 g\\,(y - h_0)' },
    {
      // SGK Vật lí 10 KNTT Bài 10, tr. 46.
      tex: {
        vi: 'v_0 = 0:\\quad d = s = \\tfrac{1}{2} g t^2,\\quad v_t = g t,\\quad v_t^2 = 2 g s',
        en: 'v_0 = 0:\\quad h = \\tfrac{1}{2} g t^2,\\quad |v| = g t,\\quad v^2 = 2 g h',
      },
      // The book takes downward as positive here; the lines above take y upward.
      label: L(
        'Rơi tự do từ trạng thái nghỉ, chọn chiều dương hướng xuống',
        'Free fall from rest, downward taken as positive',
      ),
    },
  ],
  horizontal: [
    { tex: 'x = v_0\\, t' },
    { tex: 'y = h_0 - \\tfrac{1}{2} g t^2' },
    { tex: 'v_x = v_0,\\quad v_y = -g t' },
    {
      // SGK Vật lí 10 KNTT (12.1), (12.2), tr. 50, with the app's h_0 for the book's H.
      tex: 't = \\sqrt{\\frac{2 h_0}{g}},\\quad L = v_0\\sqrt{\\frac{2 h_0}{g}}',
      label: L('Thời gian rơi và tầm xa', 'Time of flight and range'),
    },
  ],
  oblique: [
    { tex: 'x = v_0\\cos\\alpha\\; t' },
    { tex: 'y = h_0 + v_0\\sin\\alpha\\; t - \\tfrac{1}{2} g t^2' },
    { tex: 'v_x = v_0\\cos\\alpha,\\quad v_y = v_0\\sin\\alpha - g t' },
    {
      // SGK Vật lí 10 KNTT Bài 12, tr. 52–53: thrown from the ground (h_0 = 0).
      tex: 'H = \\frac{v_0^2\\sin^2\\alpha}{2g},\\quad L = \\frac{v_0^2\\sin 2\\alpha}{g}',
      label: L(
        'Tầm cao và tầm xa khi ném từ mặt đất (h₀ = 0)',
        'Maximum height and range from the ground (h₀ = 0)',
      ),
    },
  ],
};

function card(p: Params, title: ScienceCardData['title'], kind: ProjectileKind): ScienceCardData {
  const r = projectile(launch(p));
  const check = numericCheck(launch(p));
  const dev = Math.max(
    Math.abs(check.flightTime - r.flightTime) / r.flightTime,
    r.range !== 0 ? Math.abs(check.range - r.range) / Math.abs(r.range) : 0,
  );
  // Use the same relative/absolute comparison as the SolutionPanel and physics tests.
  const agrees =
    compareCheck(r.flightTime, check.flightTime).agrees &&
    compareCheck(r.range, check.range).agrees &&
    compareCheck(r.maxHeight, check.maxHeight).agrees &&
    compareCheck(r.impactSpeed, check.impactSpeed).agrees;
  return {
    title,
    model: L(
      'Chất điểm chuyển động trong trọng trường đều; bỏ qua lực cản không khí.',
      'Point mass in a uniform gravitational field; air resistance neglected.',
    ),
    equations: EQUATIONS[kind],
    assumptions: [
      L('Vật là chất điểm; g không đổi theo độ cao.', 'Point mass; g does not vary with height.'),
      L('Mặt đất phẳng, nằm ngang tại y = 0.', 'Flat horizontal ground at y = 0.'),
      L(
        'Bỏ qua lực cản không khí, gió và chuyển động quay của Trái Đất.',
        "Air resistance, wind and Earth's rotation are neglected.",
      ),
    ],
    validity: L(
      'Tốt khi tốc độ nhỏ và vật nặng, gọn (lực cản không đáng kể) và độ cao ≪ bán kính Trái Đất.',
      "Good for low speeds and dense compact objects (negligible drag), heights ≪ Earth's radius.",
    ),
    confidence: agrees ? 'exact' : 'approx',
    confidenceNote: agrees
      ? L(
          `Đáp số giải tích khớp với tích phân số Dormand–Prince (sai lệch tương đối ${formatDeviation('vi', dev)}).`,
          `Closed-form answers agree with Dormand–Prince integration (relative deviation ${formatDeviation('en', dev)}).`,
        )
      : L(
          'Không kiểm chứng được đáp số giải tích bằng tích phân số Dormand–Prince cho bộ tham số này.',
          'The closed-form answers could not be confirmed by Dormand–Prince integration for these inputs.',
        ),
    method: L(
      'Cập nhật chính xác cho gia tốc không đổi, Δt = 1/240 s; thời điểm chạm đất được giải đúng bên trong bước.',
      'Exact constant-acceleration update, Δt = 1/240 s; landing time solved exactly inside the step.',
    ),
    userIntervened: false,
    sources: [kind === 'free' ? sgk10(10) : sgk10(12), SRC.halliday, SRC.hairer],
  };
}

function variantCard(
  p: Params,
  title: ScienceCardData['title'],
  variant: 'droneDrop' | 'tableEdge',
): ScienceCardData {
  const base = card({ ...p, angle: 0 }, title, 'horizontal');
  const inp = launch({ ...p, angle: 0 });
  const body =
    variant === 'droneDrop'
      ? {
          mass: p.m ?? DRONE_BOX.mass,
          dragRadius: Math.sqrt(DRONE_BOX.area / Math.PI),
          cd: DRONE_BOX.cd,
        }
      : {
          mass: p.m ?? GLASS_MARBLE.mass,
          dragRadius: GLASS_MARBLE.diameter / 2,
          cd: GLASS_MARBLE.cd,
        };
  const estimate = horizontalDragEstimate(inp, body);
  const percent = formatNumber('vi', estimate.errorPercent);
  const delta = fmtQty('vi', estimate.error, 'm', 4);
  const percentEn = formatNumber('en', estimate.errorPercent);
  const deltaEn = fmtQty('en', estimate.error, 'm', 4);
  const sharedAssumptions = [
    L(
      'Ước lượng lực cản bậc hai F_c = b|v|² mở rộng định luật của cảnh fluidFall sang hai chiều; bỏ qua lực đẩy của không khí và gió.',
      'The estimate uses fluidFall’s quadratic drag law F_d = b|v|² extended to 2D; buoyancy and wind are omitted.',
    ),
  ];
  if (variant === 'droneDrop')
    sharedAssumptions.push(
      L(
        `Kiện hàng là hộp giả định ${fmtQty('vi', DRONE_BOX.width, 'm', 2)} × ${fmtQty('vi', DRONE_BOX.depth, 'm', 2)} × ${fmtQty('vi', DRONE_BOX.height, 'm', 2)}, m = ${fmtQty('vi', body.mass, 'kg', 3)}. Khi tính lực cản, hộp được xấp xỉ bằng quả cầu có cùng diện tích chính diện; diện tích chính diện giữ không đổi (không lật), C_d = ${formatNumber('vi', DRONE_BOX.cd)} là giá trị giả định. Drone minh họa rộng khoảng ${fmtQty('vi', DELIVERY_DRONE_WIDTH, 'm', 2)}.`,
        `The parcel is an assumed ${fmtQty('en', DRONE_BOX.width, 'm', 2)} × ${fmtQty('en', DRONE_BOX.depth, 'm', 2)} × ${fmtQty('en', DRONE_BOX.height, 'm', 2)} box, m = ${fmtQty('en', body.mass, 'kg', 3)}. For drag, the box is approximated by a sphere with the same frontal area; it uses a constant frontal area (no tumbling), and C_d = ${formatNumber('en', DRONE_BOX.cd)} is assumed. The illustrative drone is about ${fmtQty('en', DELIVERY_DRONE_WIDTH, 'm', 2)} wide.`,
      ),
    );
  else
    sharedAssumptions.push(
      L(
        `Bi thủy tinh minh họa có đường kính ${fmtQty('vi', GLASS_MARBLE.diameter, 'm', 3)}; khối lượng mặc định được tính từ mật độ giả định ${formatNumber('vi', GLASS_MARBLE.density)} kg/m³ và C_d = ${formatNumber('vi', GLASS_MARBLE.cd)}.`,
        `The glass marble illustration is ${fmtQty('en', GLASS_MARBLE.diameter, 'm', 3)} in diameter; its default mass uses an assumed density of ${formatNumber('en', GLASS_MARBLE.density)} kg/m³ and C_d = ${formatNumber('en', GLASS_MARBLE.cd)}.`,
      ),
    );
  return {
    ...base,
    model: L(
      'Chất điểm chuyển động ngang trong trọng trường đều; nghiệm chính bỏ qua lực cản không khí.',
      'A point mass moves horizontally in a uniform gravitational field; the main solution neglects air resistance.',
    ),
    assumptions: [...base.assumptions, ...sharedAssumptions],
    validity:
      variant === 'droneDrop'
        ? L(
            `Mô hình minh họa ném ngang trong khoảng v₀ = 0–60 m/s, h₀ = 0–100 m (h₀ phải lớn hơn 0); không dùng để chọn điểm thả thật. Với các giá trị đang đặt cho hộp giả định này (v₀ = ${fmtQty('vi', inp.v0, 'm/s', 3)}, h₀ = ${fmtQty('vi', inp.h0, 'm', 3)}), bỏ qua cản làm tầm xa lệch khoảng ${delta} (${percent}%).`,
            `This model illustrates horizontal motion for v₀ = 0–60 m/s and h₀ = 0–100 m (h₀ must be greater than 0); do not use it to choose a real release point. With the current settings for this assumed box (v₀ = ${fmtQty('en', inp.v0, 'm/s', 3)}, h₀ = ${fmtQty('en', inp.h0, 'm', 3)}), neglecting drag changes the range by about ${deltaEn} (${percentEn}%).`,
          )
        : L(
            `Bài học bắt đầu tại mép bàn với độ cao tâm bi ${fmtQty('vi', inp.h0, 'm', 3)}; mô hình dùng trong khoảng v₀ = 0–20 m/s, h₀ = 0–3 m (h₀ phải lớn hơn 0). Với bi giả định ở các giá trị hiện tại, bỏ qua cản làm tầm xa lệch khoảng ${delta} (${percent}%).`,
            `The lesson starts at the table edge with the marble centre ${fmtQty('en', inp.h0, 'm', 3)} high; the model covers v₀ = 0–20 m/s and h₀ = 0–3 m (h₀ must be greater than 0). For the assumed marble at the current settings, neglecting drag changes the range by about ${deltaEn} (${percentEn}%).`,
          ),
    confidence:
      !agreesWithBase(base.confidence) || estimate.errorPercent >= NEGLIGIBLE_DRAG_ERROR_PERCENT
        ? 'approx'
        : base.confidence,
    confidenceNote: L(
      `${base.confidenceNote?.vi ?? ''} Bỏ qua lực cản làm tầm xa lệch khoảng ${delta} (${percent}%) trong giả thiết trên; đây là ước lượng minh họa, không phải phép đo.`,
      `${base.confidenceNote?.en ?? ''} Neglecting drag changes the range by about ${deltaEn} (${percentEn}%) under these assumptions; this is an illustrative estimate, not a measurement.`,
    ),
    sources: base.sources,
  };
}

function shotPutCard(p: Params, title: ScienceCardData['title']): ScienceCardData {
  const base = card(p, title, 'oblique');
  const inp = launch(p);
  const estimate = obliqueDragEstimate(inp, {
    mass: p.m ?? SHOT_PUT.mass,
    dragRadius: SHOT_PUT.diameter / 2,
    cd: SHOT_PUT.cd,
  });
  const percent = formatNumber('vi', estimate.errorPercent);
  const delta = fmtQty('vi', estimate.error, 'm', 4);
  const percentEn = formatNumber('en', estimate.errorPercent);
  const deltaEn = fmtQty('en', estimate.error, 'm', 4);
  return {
    ...base,
    model: L(
      'Mô hình chính coi tạ là chất điểm trong trọng trường đều và bỏ qua lực cản không khí; lực cản chỉ được ước lượng riêng để so sánh.',
      'The main model treats the shot as a point mass in a uniform gravitational field and neglects air resistance; drag is estimated separately for comparison.',
    ),
    equations: [
      { tex: 'x = v_0\\cos\\alpha\\;t' },
      { tex: 'y = h_0 + v_0\\sin\\alpha\\;t - \\tfrac{1}{2} g t^2' },
      {
        tex: 't_L = \\frac{v_0\\sin\\alpha + \\sqrt{(v_0\\sin\\alpha)^2 + 2gh_0}}{g},\\quad L = v_0\\cos\\alpha\\;t_L',
        label: L(
          'Thời gian bay và tầm xa từ điểm buông tay',
          'Flight time and range from the release point',
        ),
      },
    ],
    assumptions: [
      ...base.assumptions,
      L(
        `Tạ nam 7,26 kg và khoảng đường kính 110–130 mm là thông số theo quy định World Athletics, đang chờ rà soát; mô hình minh họa dùng đường kính ${fmtQty('vi', SHOT_PUT.diameter, 'm', 2)}.`,
        `The 7.26 kg mass and 110–130 mm diameter range are men's shot specifications per World Athletics rules, review pending; this illustration uses diameter ${fmtQty('en', SHOT_PUT.diameter, 'm', 2)}.`,
      ),
      L(
        `Ước lượng lực cản riêng mở rộng định luật bậc hai của fluidFall sang hai chiều, dùng C_d = ${formatNumber('vi', SHOT_PUT.cd)} giả định cho hình cầu; bỏ qua lực đẩy của không khí và gió.`,
        `The separate drag estimate extends fluidFall's quadratic drag law to 2D, using assumed C_d = ${formatNumber('en', SHOT_PUT.cd)} for a sphere; buoyancy and wind are omitted.`,
      ),
      L(
        'Tầm xa L trong mô hình đo theo phương ngang từ điểm buông tay; thi đấu thực đo từ mép trong của ván chặn tới vết rơi gần nhất.',
        'The model’s L is horizontal distance from the release point; competition measures from the inside edge of the stop board to the nearest landing mark.',
      ),
    ],
    validity: L(
      `Thanh trượt: góc 0–80°, v₀ = 6–15 m/s, h₀ = 1,5–2,3 m. Với các giá trị đang đặt, bỏ qua cản làm tầm xa lệch khoảng ${delta} (${percent}%).`,
      `Slider range: angle 0–80°, v₀ = 6–15 m/s, h₀ = 1.5–2.3 m. With the current settings, neglecting drag changes the range by about ${deltaEn} (${percentEn}%).`,
    ),
    confidence:
      base.confidence === 'exact' && estimate.errorPercent < NEGLIGIBLE_DRAG_ERROR_PERCENT
        ? 'exact'
        : 'approx',
    confidenceNote: L(
      `Nghiệm lý tưởng khớp với tích phân không cản; ước lượng riêng cho lực cản cho sai khác khoảng ${delta} (${percent}%) với các giả thiết trên.`,
      `The ideal solution agrees with the no-drag integration; the separate drag estimate differs by about ${deltaEn} (${percentEn}%) under the assumptions above.`,
    ),
  };
}

function agreesWithBase(confidence: ScienceCardData['confidence']): boolean {
  return confidence === 'exact';
}

/** Launch angle of the longest range on level ground below the launch height (45° when h₀ = 0). */
export const bestAngle = ({ v0, h0, g }: ProjectileInput) =>
  Math.atan2(v0, Math.sqrt(v0 * v0 + 2 * g * h0));

function solveGeneral(p: Params, locale: Locale, kind: ProjectileKind): Solution {
  const inp = launch(p);
  const r = projectile(inp);
  const chk = numericCheck(inp);
  const n = (v: number) => texNum(locale, v);
  const q = (v: number, u: string) => texQty(locale, v, u);
  const { g, h0 } = inp;
  const steps: SolutionStep[] = [
    {
      text: L(
        'Chọn gốc tọa độ O tại chân điểm ném, trục Ox nằm ngang, Oy thẳng đứng hướng lên, gốc thời gian lúc ném.',
        'Origin O at the foot of the launch point, x horizontal, y vertically up, t = 0 at launch.',
      ),
    },
  ];
  if (kind === 'oblique') {
    steps.push({
      text: L('Phân tích vận tốc ban đầu:', 'Resolve the initial velocity:'),
      tex: `v_{0x} = v_0\\cos\\alpha = ${n(inp.v0)}\\cos ${texNum(locale, (inp.angle * 180) / Math.PI)}^\\circ = ${q(r.vx0, 'm/s')},\\quad v_{0y} = v_0\\sin\\alpha = ${q(r.vy0, 'm/s')}`,
    });
  }
  steps.push({
    text: L('Phương trình chuyển động:', 'Equations of motion:'),
    tex:
      kind === 'free'
        ? `y = ${n(h0)} ${r.vy0 >= 0 ? '+' : '-'} ${n(Math.abs(r.vy0))}\\,t - \\tfrac{1}{2}\\cdot ${n(g)}\\,t^2`
        : `x = ${n(r.vx0)}\\,t,\\qquad y = ${n(h0)} + ${n(r.vy0)}\\,t - \\tfrac{1}{2}\\cdot ${n(g)}\\,t^2`,
  });
  steps.push({
    text: L(
      'Vật chạm đất khi y = 0, lấy nghiệm dương:',
      'The object lands when y = 0 (positive root):',
    ),
    tex: `t = \\frac{v_{0y} + \\sqrt{v_{0y}^2 + 2 g h_0}}{g} = \\frac{${n(r.vy0)} + \\sqrt{${texSquare(locale, r.vy0)} + 2\\cdot ${n(g)}\\cdot ${n(h0)}}}{${n(g)}} = ${q(r.flightTime, 's')}`,
  });
  if (kind !== 'free') {
    steps.push({
      text: L('Tầm xa:', 'Range:'),
      tex: `L = ${r.vx0 < 0 ? '|v_{0x}|' : 'v_{0x}'}\\, t = ${n(Math.abs(r.vx0))}\\cdot ${n(r.flightTime)} = ${q(Math.abs(r.range), 'm')}`,
    });
  }
  if (r.vy0 > 0) {
    steps.push({
      text: L('Độ cao cực đại (khi v_y = 0):', 'Maximum height (when v_y = 0):'),
      tex: `H = h_0 + \\frac{v_{0y}^2}{2g} = ${n(h0)} + \\frac{${texSquare(locale, r.vy0)}}{2\\cdot ${n(g)}} = ${q(r.maxHeight, 'm')}`,
    });
  }
  steps.push({
    text: L(
      'Tốc độ khi chạm đất (bảo toàn cơ năng):',
      'Speed at impact (conservation of mechanical energy):',
    ),
    tex: `v = \\sqrt{v_0^2 + 2 g h_0} = \\sqrt{${texSquare(locale, inp.v0)} + 2\\cdot ${n(g)}\\cdot ${n(h0)}} = ${q(r.impactSpeed, 'm/s')}`,
  });

  const answers: Answer[] = [
    {
      id: 'time_of_flight',
      label:
        kind === 'horizontal'
          ? L('Thời gian rơi (như nhau với mọi v₀)', 'Fall time (the same for every v₀)')
          : L('Thời gian chuyển động', 'Time of flight'),
      value: r.flightTime,
      unit: 's',
      check: chk.flightTime,
    },
  ];
  if (kind !== 'free') {
    answers.push({
      id: 'range',
      label: L('Tầm xa', 'Range'),
      // A distance: thrown to the left, the body lands at a negative x.
      value: Math.abs(r.range),
      unit: 'm',
      check: Math.abs(chk.range),
    });
  }
  answers.push(
    {
      id: 'max_height',
      label: L('Độ cao cực đại', 'Maximum height'),
      value: r.maxHeight,
      unit: 'm',
      check: chk.maxHeight,
    },
    {
      id: 'impact_speed',
      label: L('Tốc độ chạm đất', 'Impact speed'),
      value: r.impactSpeed,
      unit: 'm/s',
      check: chk.impactSpeed,
    },
  );
  if (kind !== 'free') {
    answers.push({
      id: 'impact_angle',
      label: L('Góc chạm đất (so với phương ngang)', 'Impact angle (below horizontal)'),
      value: r.impactAngle,
      unit: 'deg',
    });
  }
  if (kind === 'oblique' && inp.v0 > 0) {
    const best = bestAngle(inp);
    answers.push({
      id: 'best_angle',
      label: L('Tầm xa lớn nhất khi ném ở góc', 'Longest range at a launch angle of'),
      value: best,
      unit: 'deg',
    });
    steps.push({
      text: L(
        'Góc ném cho tầm xa lớn nhất với v₀ và h₀ này:',
        'The launch angle that gives the longest range for this v₀ and h₀:',
      ),
      tex: `\\tan\\alpha = \\frac{v_0}{\\sqrt{v_0^2 + 2 g h_0}} = \\frac{${n(inp.v0)}}{\\sqrt{${texSquare(locale, inp.v0)} + 2\\cdot ${n(g)}\\cdot ${n(h0)}}} \\;\\Rightarrow\\; \\alpha = ${q(best, 'deg')}`,
    });
  }
  return { answers, steps };
}

const graphs = pointMassGraphs(PS, { mass: (p) => p.m ?? 1, g: (p) => p.g ?? 9.81 });

const v0Param = (max = 60) => ({
  key: 'v0',
  label: L('Vận tốc ban đầu', 'Initial speed'),
  symbol: 'v_0',
  kind: 'number' as const,
  dim: DIM.velocity,
  unit: 'm/s',
  min: 0,
  max,
  step: 0.1,
});

const h0Param = (max = 100) => ({
  key: 'h0',
  label: L('Độ cao ban đầu', 'Initial height'),
  symbol: 'h_0',
  kind: 'number' as const,
  dim: DIM.length,
  unit: 'm',
  min: 0,
  max,
  step: 0.1,
});

const common = {
  engineId: 'phys.projectile',
  usesGravity: true,
  graphs,
  bodies: [ball],
  view,
  draw,
  trail: (s: Float64Array) => [{ x: s[PS.x] ?? 0, y: s[PS.y] ?? 0 }],
  view3d: lazy(() => import('./Throw3DView')),
};

export const obliqueProjectile: PhysicsScene = {
  ...common,
  id: 'obliqueProjectile',
  required: ['v0', 'angle'],
  title: L('Ném xiên', 'Oblique projectile'),
  params: [
    v0Param(),
    {
      key: 'angle',
      label: L('Góc ném (so với phương ngang)', 'Launch angle (above horizontal)'),
      symbol: '\\alpha',
      kind: 'number',
      unit: 'deg',
      min: -89,
      max: 89,
      step: 1,
    },
    h0Param(),
    massParam(),
    liveGravityParam,
  ],
  defaults: { v0: 15, angle: Math.PI / 4, h0: 0, m: 0.5, g: 9.81 },
  validate: (p) => groundStart(obliqueProjectile.params, p),
  scienceCard: (p) => card(p, L('Ném xiên', 'Oblique projectile'), 'oblique'),
  solve: (p, locale) => solveGeneral(p, locale, 'oblique'),
};

export const shotPut: PhysicsScene = {
  ...common,
  id: 'shotPut',
  suggestedSpeed: () => 0.5,
  required: ['v0', 'angle'],
  title: L('Ném tạ', 'Shot put'),
  params: [
    { ...v0Param(15), min: 6 },
    {
      key: 'angle',
      label: L('Góc buông tạ (so với phương ngang)', 'Release angle (above horizontal)'),
      symbol: '\\alpha',
      kind: 'number',
      unit: 'deg',
      min: 0,
      max: 80,
      step: 1,
    },
    { ...h0Param(2.3), min: 1.5, step: 0.1 },
    liveGravityParam,
  ],
  defaults: SHOT_PUT_DEFAULTS,
  validate: (p) => groundStart(shotPut.params, p),
  draw: (context) => {
    draw(context, 'shotPut');
  },
  view: (p) => {
    const bounds = view(p);
    const radius = SHOT_PUT.circleInsideDiameter / 2;
    return { ...bounds, xMin: Math.min(bounds.xMin, -radius - 0.15) };
  },
  scienceCard: (p) => shotPutCard(p, L('Ném tạ', 'Shot put')),
  solve: (p, locale) => solveGeneral(p, locale, 'oblique'),
};

/** One throw for both lessons: it scores without air (g = 9.8 to 10) and falls short in air. */
const BASKET_DEFAULTS = {
  v0: 7.2,
  angle: (52 * Math.PI) / 180,
  h0: 2.1,
  m: BASKETBALL.mass,
  g: 9.81,
};

function basketView(p: Params, withDrag: boolean): WorldBounds {
  const inp = launch(p);
  const ideal = basketRun(inp, 0).end;
  const end = withDrag ? basketRun(inp, 1).end : ideal;
  const boardTop = BASKET_COURT.backboardBottom + BASKET_COURT.backboardHeight;
  return {
    xMin: -0.35,
    // The pole, or a ball that went over the board and landed behind it.
    xMax: Math.max(BASKET_SHOT_DISTANCE + BASKET_COURT.poleBehindRing, end.x, ideal.x) + 0.5,
    yMin: Math.min(-0.08, end.y - arrowRoom(p, end.vy)),
    yMax: Math.max(projectile(inp).maxHeight, boardTop) + 0.25,
  };
}

function basketLength(locale: Locale, value: number): string {
  return formatNumber(locale, value, { minimumFractionDigits: 2, maximumFractionDigits: 3 });
}

function basketSolverDisagreement(withDrag: boolean, primaryCrosses: boolean): LocalizedText {
  if (withDrag)
    return primaryCrosses
      ? L(
          'DOPRI5 và RK4 bất đồng: DOPRI5 tìm thấy lần cắt xuống qua cao độ vành, còn RK4 thì không.',
          'DOPRI5 and RK4 disagree: DOPRI5 finds a descending rim-height crossing, but RK4 does not.',
        )
      : L(
          'DOPRI5 và RK4 bất đồng: RK4 tìm thấy lần cắt xuống qua cao độ vành, còn DOPRI5 thì không.',
          'DOPRI5 and RK4 disagree: RK4 finds a descending rim-height crossing, but DOPRI5 does not.',
        );
  return primaryCrosses
    ? L(
        'Nghiệm giải tích và DOPRI5 bất đồng: nghiệm giải tích tìm thấy lần cắt xuống qua cao độ vành, còn DOPRI5 thì không.',
        'The closed form and DOPRI5 disagree: the closed form finds a descending rim-height crossing, but DOPRI5 does not.',
      )
    : L(
        'Nghiệm giải tích và DOPRI5 bất đồng: DOPRI5 tìm thấy lần cắt xuống qua cao độ vành, còn nghiệm giải tích thì không.',
        'The closed form and DOPRI5 disagree: DOPRI5 finds a descending rim-height crossing, but the closed form does not.',
      );
}

function basketDragSearchRangeText(input: Omit<ProjectileInput, 'v0'>): LocalizedText {
  const start = basketNoDragCenterSpeedCandidate(input);
  const maximumVi = fmtQty('vi', BASKET_SHOT_MAX_SPEED, 'm/s', 5);
  const maximumEn = fmtQty('en', BASKET_SHOT_MAX_SPEED, 'm/s', 5);
  if (start === null)
    return L(
      'Không có mốc tốc độ không cản để giới hạn phép tìm tốc độ vào tâm có sức cản ở bộ tham số này.',
      'These inputs have no no-drag centre-speed reference to bound the drag search.',
    );
  const startVi = fmtQty('vi', start, 'm/s', 5);
  const startEn = fmtQty('en', start, 'm/s', 5);
  if (start > BASKET_SHOT_MAX_SPEED)
    return L(
      `Mốc tốc độ không cản ${startVi} đã vượt quá giới hạn thanh trượt ${maximumVi}; không có khoảng tốc độ khả dụng để tìm nghiệm có sức cản.`,
      `The no-drag centre-speed reference of ${startEn} already exceeds the slider maximum of ${maximumEn}, so no speed range is available for the drag search.`,
    );
  const ascendingNote =
    basketNoDragCenterSpeed(input) === null
      ? L(
          ' (ở mốc này bóng chưa đi xuống khi tới tâm rổ)',
          ' (at this reference the ball is not yet falling at the basket centre)',
        )
      : L('', '');
  return L(
    `Không tìm thấy tốc độ vào tâm theo nhánh đi xuống trong khoảng từ ${startVi}${ascendingNote.vi} đến giới hạn thanh trượt ${maximumVi}.`,
    `No descending centre-shot speed was found in the search range from ${startEn}${ascendingNote.en} to the slider maximum of ${maximumEn}.`,
  );
}

function basketAnalysisCard(p: Params, withDrag: boolean): ScienceCardData {
  const inp = launch(p);
  const answer = withDrag ? basketDopriAnalysis(inp) : basketNoDragAnalysis(inp);
  const check = withDrag ? basketRk4Analysis(inp) : basketDopriAnalysis(inp, 0);
  const crossingDifference =
    answer.crossing && check.crossing ? Math.abs(answer.crossing.x - check.crossing.x) : null;
  const eventMatches = Boolean(answer.crossing) === Boolean(check.crossing);
  const agrees =
    eventMatches &&
    (!answer.crossing ||
      (check.crossing !== null &&
        compareCheck(
          answer.crossing.x,
          check.crossing.x,
          withDrag ? BASKET_DRAG_CHECK_TOL : undefined,
        ).agrees));
  const difference = crossingDifference === null ? null : fmtQty('vi', crossingDifference, 'm', 7);
  const differenceEn =
    crossingDifference === null ? null : fmtQty('en', crossingDifference, 'm', 7);
  const differencePhrase = !eventMatches
    ? basketSolverDisagreement(withDrag, Boolean(answer.crossing))
    : difference === null || differenceEn === null
      ? L(
          'chưa xác định vì cần cả hai phép tính tìm được lần cắt xuống qua cao độ vành',
          'unavailable unless both solvers find a descending rim-height crossing',
        )
      : L(difference, differenceEn);
  const tolerance = formatNumber('vi', BASKET_DRAG_CHECK_TOL * 100);
  const toleranceEn = formatNumber('en', BASKET_DRAG_CHECK_TOL * 100);
  const idealSpeed = basketNoDragCenterSpeed(inp);
  const dragSpeed = basketDragCenterSpeed(inp);
  const dragDifference = dragSpeed === null || idealSpeed === null ? null : dragSpeed - idealSpeed;
  const dragSpeedNote =
    dragSpeed === null
      ? basketDragSearchRangeText(inp)
      : idealSpeed === null
        ? L(
            `Tốc độ tâm có sức cản là ${fmtQty('vi', dragSpeed, 'm/s', 5)}; không có nghiệm tâm đi xuống không cản để so sánh.`,
            `The drag centre speed is ${fmtQty('en', dragSpeed, 'm/s', 5)}; no descending no-drag centre speed is available for comparison.`,
          )
        : dragDifference === null
          ? L(
              'Không xác định được sai khác tốc độ tâm ở bộ tham số này.',
              'The centre-speed difference is unavailable for these inputs.',
            )
          : L(
              `Có sức cản cần ném nhanh hơn khoảng ${fmtQty('vi', dragDifference, 'm/s', 3)} để vào tâm ở góc và độ cao hiện tại.`,
              `With drag, the computed centre shot needs about ${fmtQty('en', dragDifference, 'm/s', 3)} more speed at the current angle and release height.`,
            );
  const exactNumber = (value: number) => texNum('en', value);
  return {
    title: L(
      withDrag ? 'Ném bóng rổ có sức cản' : 'Ném bóng rổ không có sức cản',
      withDrag ? 'Basketball shot with air drag' : 'Basketball shot without air drag',
    ),
    model: withDrag
      ? L(
          'Chất điểm trong trọng trường đều chịu lực cản bậc hai ngược chiều vận tốc; không mô phỏng độ xoáy của bóng.',
          'A point mass in a uniform gravitational field experiences quadratic drag opposite its velocity; ball spin is not simulated.',
        )
      : L(
          'Chất điểm trong trọng trường đều; bỏ qua sức cản không khí.',
          'Point mass in a uniform gravitational field; air resistance is neglected.',
        ),
    equations: withDrag
      ? [
          { tex: 'F_d = \\tfrac{1}{2}\\rho C_d A v^2' },
          { tex: '\\vec a = -\\frac{\\rho C_d A}{2m}|\\vec v|\\vec v - g\\,\\hat y' },
          {
            tex: `x = x_b = ${exactNumber(BASKET_SHOT_DISTANCE)}\\;\\mathrm{m},\\quad y = ${exactNumber(BASKET_COURT.ringHeight)}\\;\\mathrm{m},\\quad v_y < 0`,
          },
        ]
      : [
          { tex: 'x = v_0\\cos\\theta\\;t' },
          { tex: 'y = h_0 + v_0\\sin\\theta\\;t - \\tfrac{1}{2}gt^2' },
          { tex: 'v_0 = \\frac{x/\\cos\\theta}{\\sqrt{2(x\\tan\\theta-\\Delta h)/g}}' },
          {
            tex: `x = ${exactNumber(BASKET_SHOT_DISTANCE)}\\;\\mathrm{m},\\quad y = ${exactNumber(BASKET_COURT.ringHeight)}\\;\\mathrm{m},\\quad v_y < 0`,
          },
        ],
    assumptions: [
      L(
        `Theo luật FIBA, chưa đối chiếu văn bản: độ cao vành ${basketLength('vi', BASKET_COURT.ringHeight)} m, đường kính trong ${basketLength('vi', BASKET_COURT.ringInnerDiameter)} m; tâm rổ cách đường biên cuối ${basketLength('vi', BASKET_COURT.basketFromEndLine)} m, vạch ném phạt cách ${basketLength('vi', BASKET_COURT.freeThrowFromEndLine)} m nên khoảng ngang là ${basketLength('vi', BASKET_SHOT_DISTANCE)} m. Điểm buông nằm ngay trên vạch ném phạt.`,
        `Per FIBA rules, text not checked: rim height ${basketLength('en', BASKET_COURT.ringHeight)} m and inner diameter ${basketLength('en', BASKET_COURT.ringInnerDiameter)} m; the basket centre is ${basketLength('en', BASKET_COURT.basketFromEndLine)} m from the end line and the free-throw line is ${basketLength('en', BASKET_COURT.freeThrowFromEndLine)} m away, so the horizontal distance is ${basketLength('en', BASKET_SHOT_DISTANCE)} m. The release point is directly above the free-throw line.`,
      ),
      L(
        `Bóng cỡ 7 được giả định có khối lượng ${fmtQty('vi', BASKETBALL.mass, 'kg', 2)} và chu vi ${fmtQty('vi', BASKETBALL.circumference, 'm', 3)}; đường kính được tính bằng chu vi chia π. Tâm bóng phải đi xuống qua cao độ vành trong phạm vi ±(${fmtQty('vi', BASKET_COURT.ringInnerDiameter / 2, 'm', 3)} − bán kính bóng). Độ hụt âm là ngắn, dương là dài và bằng 0 khi ghi điểm. Nếu không có lần cắt xuống, độ hụt là khoảng cách từ điểm rơi đến tâm vành trừ biên ghi điểm. Lần cắt xuống và điểm rơi được tính như khi không có lưới, bảng và trụ.`,
        `A size 7 ball is assumed to have mass ${fmtQty('en', BASKETBALL.mass, 'kg', 2)} and circumference ${fmtQty('en', BASKETBALL.circumference, 'm', 3)}; diameter is computed as circumference divided by π. Its centre must cross the rim height downward within ±(${fmtQty('en', BASKET_COURT.ringInnerDiameter / 2, 'm', 3)} − ball radius). Signed miss is negative when short, positive when long, and zero on a score. Without a downward crossing, it is the distance of the landing point to the rim centre minus the scoring margin. The crossing and the landing point are computed as if there were no net, board or pole.`,
      ),
      ...(withDrag
        ? [
            L(
              `Không khí ở khoảng 20 °C: ρ = ${formatNumber('vi', BASKET_COURT.airDensity)} kg/m³ (giả định); C_d = ${formatNumber('vi', BASKETBALL.cd)} (giả định cho hình cầu). Bỏ qua độ xoáy và hiệu ứng Magnus.`,
              `Air at about 20 °C: ρ = ${formatNumber('en', BASKET_COURT.airDensity)} kg/m³ (assumed); C_d = ${formatNumber('en', BASKETBALL.cd)} (assumed for a sphere). Spin and the Magnus effect are ignored.`,
            ),
          ]
        : [
            L('Mô hình chính bỏ qua lực cản không khí.', 'The main model neglects air resistance.'),
          ]),
      L(
        'Bóng vào rổ: lưới giữ hết vận tốc ngang, bóng rơi thẳng xuống qua lưới và lượt chạy dừng ngay dưới lưới. Bóng trượt: lượt chạy dừng ở chỗ bóng gặp vành, lưới, bảng, trụ hoặc mặt đất; cú nảy không được tính.',
        'A ball that scores loses its horizontal velocity to the net, drops straight through it, and the run ends just below the net. A missed ball ends its run where it meets the rim, the net, the board, the pole or the ground; the bounce is not computed.',
      ),
      L(
        `Kích thước bảng rổ minh họa ${basketLength('vi', BASKET_COURT.backboardWidth)} m × ${basketLength('vi', BASKET_COURT.backboardHeight)} m, mép dưới cao ${basketLength('vi', BASKET_COURT.backboardBottom)} m; trụ và lưới cũng là hình minh họa.`,
        `The illustrated backboard is ${basketLength('en', BASKET_COURT.backboardWidth)} m × ${basketLength('en', BASKET_COURT.backboardHeight)} m, with its lower edge ${basketLength('en', BASKET_COURT.backboardBottom)} m high; the pole and net are illustrations too.`,
      ),
    ],
    validity: L(
      'Thanh trượt: v₀ = 5–10 m/s, góc = 30–70°, h₀ = 1,8–2,4 m. Đường bay tới vành theo mô hình trên; lực của lưới và cú nảy không được tính.',
      'Slider range: v₀ = 5–10 m/s, angle = 30–70°, h₀ = 1.8–2.4 m. The flight up to the rim follows the model above; the force of the net and any bounce are not computed.',
    ),
    method: withDrag
      ? L(
          !eventMatches
            ? differencePhrase.vi
            : `Đường đi chính dùng RK4 cố định, 4 bước con trong mỗi Δt = ${fmtQty('vi', 1 / 240, 's', 5)}; nghiệm DOPRI5 định vị sự kiện bóng đi xuống qua cao độ vành. Sai khác ngang RK4–DOPRI5 ${differencePhrase.vi}; dung sai tương đối đã khai báo ${tolerance}%.`,
          !eventMatches
            ? differencePhrase.en
            : `The main path uses fixed-step RK4, 4 substeps per Δt = ${fmtQty('en', 1 / 240, 's', 5)}; DOPRI5 locates the downward rim-height event. The RK4–DOPRI5 horizontal difference is ${differencePhrase.en}; declared relative tolerance is ${toleranceEn}%.`,
        )
      : L(
          `Nghiệm giải tích được đối chiếu với DOPRI5; sai khác ngang giữa hai cách là ${differencePhrase.vi}. Lượt chạy trên hình dùng RK4, đúng với nghiệm giải tích khi gia tốc không đổi.`,
          `The closed form is checked against DOPRI5; the horizontal difference between them is ${differencePhrase.en}. The run in the picture uses RK4, which matches the closed form when the acceleration is constant.`,
        ),
    confidence: withDrag ? 'approx' : agrees ? 'exact' : 'approx',
    confidenceNote: withDrag
      ? L(
          `Mô hình lực cản dùng các giả định trên. ${eventMatches ? `Sai khác giữa đường RK4 và sự kiện vành DOPRI5 là ${differencePhrase.vi}; kiểm tra dùng compareCheck với dung sai tương đối ${tolerance}%.` : differencePhrase.vi} ${dragSpeedNote.vi}`,
          `The drag model uses the assumptions above. ${eventMatches ? `The difference between the RK4 path and the DOPRI5 rim event is ${differencePhrase.en}; compareCheck uses a ${toleranceEn}% relative tolerance.` : differencePhrase.en} ${dragSpeedNote.en}`,
        )
      : L(
          agrees && difference !== null
            ? `Nghiệm giải tích khớp với DOPRI5; sai khác ngang hiện tại ${difference}.`
            : agrees
              ? 'Cả hai phép tính đều không tìm được lần cắt xuống; không có sai khác ngang để so sánh.'
              : 'Nghiệm giải tích và phép kiểm tra số chưa khớp ở bộ tham số này.',
          agrees && differenceEn !== null
            ? `The closed form agrees with DOPRI5; the current horizontal difference is ${differenceEn}.`
            : agrees
              ? 'Neither solver found a descending crossing, so there is no horizontal difference to compare.'
              : 'The closed form and numerical check do not agree for these inputs.',
        ),
    userIntervened: false,
    sources: [sgk10(12), SRC.halliday, SRC.hairer],
  };
}

function basketSolve(p: Params, locale: Locale, withDrag: boolean): Solution {
  const input = launch(p);
  const analysis = withDrag ? basketDopriAnalysis(input) : basketNoDragAnalysis(input);
  const check = withDrag ? basketRk4Analysis(input) : basketDopriAnalysis(input, 0);
  const idealSpeed = basketNoDragCenterSpeed(input);
  const requiredSpeed = withDrag ? basketDragCenterSpeed(input) : idealSpeed;
  const n = (value: number) => texNum(locale, value);
  const q = (value: number, unit: string) => texQty(locale, value, unit);
  // At a 4 m distance, one double-precision ulp is below CHECK_FLOOR and should read as zero.
  const cleanBasketDistance = (value: number) => (Math.abs(value) < CHECK_FLOOR ? 0 : value);
  const basketRingOffset = (x: number) => cleanBasketDistance(x - BASKET_SHOT_DISTANCE);
  const signedMiss = cleanBasketDistance(analysis.signedMiss);
  // The picture stops at the board: these numbers are then those of a flight without it.
  const free = basketBlocked(input, analysis, withDrag ? 1 : 0)
    ? L(' (nếu không có lưới, bảng và trụ)', ' (without the net, the board and the pole)')
    : L('', '');
  const ifFree = (vi: string, en: string) => L(vi + free.vi, en + free.en);
  const answers: Answer[] = [
    {
      id: 'basket_result',
      label: analysis.scores
        ? ifFree('Bóng vào rổ, độ hụt', 'The ball scores; miss distance')
        : signedMiss < 0
          ? ifFree('Bóng không vào rổ, ngắn', 'The ball falls short by')
          : ifFree('Bóng không vào rổ, dài', 'The ball goes long by'),
      value: Math.abs(signedMiss),
      unit: 'cm',
    },
    {
      id: 'basket_miss',
      label: ifFree('Độ hụt', 'Signed miss'),
      value: signedMiss,
      unit: 'cm',
    },
  ];
  if (idealSpeed !== null)
    answers.push({
      id: 'basket_no_drag_speed',
      label: L('Tốc độ để vào tâm nếu không cản', 'Centre-shot speed without drag'),
      value: idealSpeed,
      unit: 'm/s',
    });
  if (requiredSpeed !== null)
    answers.push({
      id: 'basket_required_speed',
      label: withDrag
        ? L('Tốc độ để vào tâm khi có sức cản', 'Centre-shot speed with drag')
        : L('Tốc độ để bóng qua giữa vành rổ', 'Speed that sends the ball through the rim centre'),
      value: requiredSpeed,
      unit: 'm/s',
    });
  if (analysis.crossing) {
    answers.push({
      id: 'ring_x',
      label: ifFree('Hoành độ tâm bóng khi qua cao độ vành', 'Ball-centre x at rim height'),
      value: analysis.crossing.x,
      unit: 'm',
      ...(check.crossing
        ? {
            check: check.crossing.x,
            ...(withDrag ? { checkTol: BASKET_DRAG_CHECK_TOL } : {}),
          }
        : {}),
    });
    answers.push({
      id: 'ring_offset',
      label: ifFree('Độ lệch ngang so với tâm rổ', 'Horizontal offset from basket centre'),
      value: basketRingOffset(analysis.crossing.x),
      unit: 'cm',
    });
  }

  const steps: SolutionStep[] = [
    {
      text: L(
        'Lấy gốc x tại vạch ném phạt. Khoảng ngang tới tâm rổ được tính từ hai khoảng cách tới đường biên cuối:',
        'Set x = 0 at the free-throw line. Compute the horizontal distance to the basket centre from the two end-line distances:',
      ),
      tex: String.raw`x_b = ${n(BASKET_COURT.freeThrowFromEndLine)} - ${n(BASKET_COURT.basketFromEndLine)} = ${n(BASKET_SHOT_DISTANCE)}\;\mathrm{m}`,
    },
    {
      text: L('Chọn nhánh đi xuống tại cao độ vành:', 'Choose the downward branch at rim height:'),
      tex: String.raw`y = ${n(BASKET_COURT.ringHeight)}\;\mathrm{m},\qquad v_y < 0`,
    },
  ];
  if (withDrag) {
    const eventMatches = Boolean(analysis.crossing) === Boolean(check.crossing);
    steps.push({
      text: L(
        !eventMatches
          ? basketSolverDisagreement(true, Boolean(analysis.crossing)).vi
          : analysis.crossing && check.crossing
            ? 'Tích phân lực cản bậc hai bằng DOPRI5 tới sự kiện tâm bóng đi xuống qua cao độ vành; so sánh vị trí với RK4:'
            : 'Không có sai khác ngang để so sánh vì cần cả hai phép tính tìm được lần cắt xuống qua cao độ vành.',
        !eventMatches
          ? basketSolverDisagreement(true, Boolean(analysis.crossing)).en
          : analysis.crossing && check.crossing
            ? 'Integrate quadratic drag with DOPRI5 to the ball-centre descending rim event and compare it with RK4:'
            : 'No horizontal difference is available because both solvers must find a descending rim-height crossing.',
      ),
      tex: String.raw`\vec F_d = -\tfrac{1}{2}\rho C_d A|\vec v|\vec v${analysis.crossing && check.crossing ? String.raw`,\quad \Delta x_{\rm RK4-DOPRI5} = ${q(Math.abs(analysis.crossing.x - check.crossing.x), 'm')}` : ''}`,
    });
  } else if (idealSpeed !== null) {
    steps.push({
      text: L(
        'Với nghiệm giải tích, tốc độ đưa tâm bóng qua đúng tâm rổ là:',
        'From the closed form, the speed that sends the ball centre through the basket centre is:',
      ),
      tex: String.raw`v_0 = \frac{x_b/\cos\theta}{\sqrt{2(x_b\tan\theta - (y_b-h_0))/g}} = ${q(idealSpeed, 'm/s')}`,
    });
  } else {
    steps.push({
      text: L(
        'Với các giá trị này không có tốc độ để tâm bóng cắt xuống đúng tâm rổ.',
        'These inputs have no speed that sends the ball through the basket centre on the way down.',
      ),
    });
  }
  if (analysis.crossing) {
    const offset = analysis.crossing.x - BASKET_SHOT_DISTANCE;
    const side = offset < 0 ? L('ngắn', 'short') : L('dài', 'long');
    steps.push({
      text: analysis.scores
        ? L(
            `Tâm bóng nằm trong bề rộng ghi điểm của vành${free.vi}:`,
            `The ball centre is inside the rim’s scoring width${free.en}:`,
          )
        : L(
            `Bóng đi ${side.vi} so với vùng ghi điểm${free.vi}; độ hụt có dấu tính từ mép vùng hợp lệ:`,
            `The ball goes ${side.en} of the scoring window${free.en}; signed miss is measured from its nearest valid edge:`,
          ),
      tex: analysis.scores
        ? String.raw`|x_{\rm cross} - x_b| = ${q(Math.abs(offset), 'm')} \le ${q(BASKET_RING_SCORING_MARGIN, 'm')}`
        : String.raw`d_{\rm miss} = \operatorname{sgn}(x_{\rm cross}-x_b)(|x_{\rm cross}-x_b| - (${n(BASKET_COURT.ringInnerDiameter / 2)} - r_b)) = ${q(analysis.signedMiss, 'cm')}`,
    });
  } else {
    const side = analysis.outcome < 0 ? L('ngắn', 'short') : L('dài', 'long');
    steps.push({
      text: L(
        `Bóng không rơi qua cao độ vành; nếu không có lưới, bảng và trụ, bóng tiếp đất ${side.vi} rổ:`,
        `The ball does not fall through rim height; without the net, the board and the pole it would land ${side.en} of the basket:`,
      ),
      tex: String.raw`h_{\max} = ${q(analysis.maxHeight, 'm')} \le ${q(BASKET_COURT.ringHeight, 'm')},\quad d_{\rm miss} = ${q(analysis.signedMiss, 'cm')}`,
    });
  }
  if (withDrag) {
    const extra = requiredSpeed === null || idealSpeed === null ? null : requiredSpeed - idealSpeed;
    steps.push({
      text:
        requiredSpeed === null
          ? basketDragSearchRangeText(input)
          : L(
              'Tốc độ để vào tâm được tìm bằng chia đôi trên nghiệm DOPRI5:',
              'The centre-shot speed is found by bisection over the DOPRI5 solution:',
            ),
      ...(requiredSpeed === null
        ? {}
        : {
            tex:
              extra === null
                ? String.raw`v_{0,\rm drag} = ${q(requiredSpeed, 'm/s')}`
                : String.raw`v_{0,\rm drag} = ${q(requiredSpeed, 'm/s')},\quad \Delta v_0 = ${q(extra, 'm/s')}`,
          }),
    });
  }
  return { answers, steps };
}

function basketScene(id: 'basketShot' | 'basketShotDrag'): PhysicsScene {
  const withDrag = id === 'basketShotDrag';
  const title = withDrag
    ? L('Ném bóng rổ có sức cản', 'Basketball shot with air drag')
    : L('Ném bóng rổ', 'Basketball shot');
  return {
    ...common,
    id,
    suggestedSpeed: () => 0.5,
    engineId: 'phys.projectileDrag',
    title,
    required: ['v0', 'angle'],
    params: [
      { ...v0Param(BASKET_SHOT_MAX_SPEED), min: 5, step: 0.05 },
      {
        key: 'angle',
        label: L('Góc ném (so với phương ngang)', 'Launch angle (above horizontal)'),
        symbol: '\\theta',
        kind: 'number',
        unit: 'deg',
        min: 30,
        max: 70,
        step: 1,
      },
      { ...h0Param(2.4), min: 1.8, max: 2.4, step: 0.05 },
      liveGravityParam,
    ],
    defaults: { ...BASKET_DEFAULTS },
    engineParams: (p) => ({ ...p, court: 1, dragScale: withDrag ? 1 : 0 }),
    validate: (p) => {
      const wrong = groundStart((withDrag ? basketShotDrag : basketShot).params, p);
      return wrong.length > 0 || projectile(launch(p)).flightTime <= BASKET_FLIGHT_MAX
        ? wrong
        : [
            L(
              `Bóng bay lâu hơn ${BASKET_FLIGHT_MAX} s, quá thời gian mà bài này tính được: hãy giảm tốc độ ném hoặc tăng g.`,
              `The ball flies for more than ${BASKET_FLIGHT_MAX} s, longer than this lesson computes: throw it more slowly or raise g.`,
            ),
          ];
    },
    bodies: [
      {
        ...ball,
        id: 'ball',
        label: L('Bóng rổ', 'Basketball'),
        draggable: false,
        radius: () => BASKETBALL.diameter / 2,
      },
    ],
    view: (p) => basketView(p, withDrag),
    draw: (context) => {
      draw(context, withDrag ? 'basketDrag' : 'basket');
    },
    scienceCard: (p) => basketAnalysisCard(p, withDrag),
    solve: (p, locale) => basketSolve(p, locale, withDrag),
  };
}

export const basketShot = basketScene('basketShot');
export const basketShotDrag = basketScene('basketShotDrag');

export const horizontalProjectile: PhysicsScene = {
  ...common,
  id: 'horizontalProjectile',
  required: ['v0', 'h0'],
  title: L('Ném ngang', 'Horizontal projectile'),
  params: [v0Param(), h0Param(), massParam(), liveGravityParam],
  defaults: { v0: 10, h0: 45, m: 0.5, g: 9.81 },
  engineParams: (p) => ({ ...p, angle: 0 }),
  validate: (p) => thrownFlat(horizontalProjectile.params, p),
  scienceCard: (p) =>
    card({ ...p, angle: 0 }, L('Ném ngang', 'Horizontal projectile'), 'horizontal'),
  solve: (p, locale) => solveGeneral({ ...p, angle: 0 }, locale, 'horizontal'),
};

function variantView(p: Params, illustration: 'droneDrop' | 'tableEdge'): WorldBounds {
  const r = projectile(launch({ ...p, angle: 0 }));
  const bounds = view({ ...p, angle: 0 });
  if (illustration === 'tableEdge')
    return {
      xMin: -TABLE_BENCH.width - 0.15,
      xMax: Math.max(bounds.xMax, 1.25),
      yMin: bounds.yMin,
      yMax: r.maxHeight + 0.16,
    };
  const matHalfWidth = DRONE_LANDING_MAT.width / 2;
  return {
    ...bounds,
    xMin: Math.min(bounds.xMin, DRONE_LANDING_MAT_DISTANCE - matHalfWidth - 0.12),
    xMax: Math.max(bounds.xMax, DRONE_LANDING_MAT_DISTANCE + matHalfWidth + 0.12),
    yMax: Math.max(bounds.yMax, r.maxHeight + 0.35, (p.h0 ?? 0) + 0.45),
  };
}

/** The horizontal throw's solution, with the answer to the variant's own question. */
function solveVariant(p: Params, locale: Locale, id: 'droneDrop' | 'tableEdge'): Solution {
  const { answers, steps } = solveGeneral(p, locale, 'horizontal');
  const inp = launch(p);
  const r = projectile(inp);
  const n = (v: number) => texNum(locale, v);
  if (id === 'tableEdge') {
    // L = v₀·t with the same t: 1 m/s more adds t metres.
    answers.push({
      id: 'range_gain',
      label: L('Cứ nhanh thêm 1 m/s thì rơi xa thêm', 'Each extra 1 m/s lands it farther by'),
      value: r.flightTime,
      unit: 'm',
    });
    steps.push({
      text: L(
        'Thời gian rơi không đổi nên v₀ tăng thêm 1 m/s thì tầm xa tăng thêm:',
        'The fall time stays the same, so 1 m/s more adds to the range:',
      ),
      tex: `\\Delta L = \\Delta v_0\\, t = 1\\cdot ${n(r.flightTime)} = ${texQty(locale, r.flightTime, 'm')}`,
    });
  } else if (inp.v0 > 0) {
    const D = DRONE_LANDING_MAT_DISTANCE;
    const height = (inp.g * D * D) / (2 * inp.v0 * inp.v0);
    answers.push({
      id: 'target_height',
      label:
        Math.abs(r.range - D) <= DRONE_LANDING_TOLERANCE
          ? L('Rơi trúng đích; độ cao để vào giữa đích', 'It hits the mat; height for its middle')
          : L('Trượt đích; phải thả từ độ cao', 'It misses the mat; it must be dropped from'),
      value: height,
      unit: 'm',
    });
    steps.push({
      text: L(
        `Giữa tấm đích cách điểm thả D = ${fmtQty('vi', D, 'm', 4)} theo phương ngang; để rơi vào đó (L = D) phải thả từ độ cao:`,
        `The middle of the mat is D = ${fmtQty('en', D, 'm', 4)} away horizontally; to land there (L = D) the drop height must be:`,
      ),
      tex: `h_0 = \\frac{g D^2}{2 v_0^2} = \\frac{${n(inp.g)}\\cdot ${texSquare(locale, D)}}{2\\cdot ${texSquare(locale, inp.v0)}} = ${texQty(locale, height, 'm')}`,
    });
  }
  return { answers, steps };
}

function horizontalVariant(
  id: 'droneDrop' | 'tableEdge',
  title: ScienceCardData['title'],
): PhysicsScene {
  const illustration: ThrowIllustration = id === 'droneDrop' ? 'parcel' : 'marble';
  const defaults =
    id === 'droneDrop'
      ? { ...DRONE_DROP_DEFAULTS }
      : {
          v0: 2,
          h0: 0.8,
          m: Number(GLASS_MARBLE.mass.toPrecision(3)),
          g: 9.81,
        };
  const object: BodyDef = {
    ...ball,
    label: id === 'droneDrop' ? L('Kiện hàng', 'Parcel') : L('Viên bi', 'Marble'),
    radius: () =>
      id === 'droneDrop'
        ? Math.hypot(DRONE_BOX.width, DRONE_BOX.height) / 2
        : GLASS_MARBLE.diameter / 2,
  };
  return {
    ...common,
    id,
    title,
    // The marble is down after 0,4 s, the parcel after 1,8 s.
    suggestedSpeed: () => (id === 'tableEdge' ? 0.1 : 0.5),
    required: ['v0', 'h0'],
    params: [
      v0Param(id === 'tableEdge' ? 20 : 60),
      h0Param(id === 'tableEdge' ? 3 : 100),
      {
        ...massParam(),
        ...(id === 'tableEdge' ? { unit: 'g', min: 1, max: 1000, step: 0.1 } : {}),
      },
      liveGravityParam,
    ],
    defaults,
    engineParams: (p) => ({ ...p, angle: 0 }),
    validate: (p) => thrownFlat((id === 'droneDrop' ? droneDrop : tableEdge).params, p),
    scienceCard: (p) => variantCard(p, title, id),
    solve: (p, locale) => solveVariant({ ...p, angle: 0 }, locale, id),
    bodies: [object],
    view: (p) => variantView(p, id),
    draw: (dc) => {
      draw(dc, illustration);
    },
  };
}

/** Delivery drone and parcel with its own assumed release conditions. */
export const droneDrop = horizontalVariant('droneDrop', L('Drone thả hàng', 'Drone delivery drop'));

/** Glass marble leaving a bench; h₀ is the ball-centre launch height. */
export const tableEdge = horizontalVariant(
  'tableEdge',
  L('Bi lăn khỏi mép bàn', 'Marble off the table edge'),
);

/** Free fall / vertical throw: signed v0 (positive = upward). */
function freeFallLaunch(p: Params): Params {
  const v = p.v0 ?? 0;
  return { ...p, v0: Math.abs(v), angle: v >= 0 ? Math.PI / 2 : -Math.PI / 2 };
}

export const freeFall: PhysicsScene = {
  ...common,
  id: 'freeFall',
  required: ['h0'],
  title: L('Rơi tự do và ném thẳng đứng', 'Free fall and vertical throw'),
  params: [
    h0Param(200),
    {
      key: 'v0',
      label: L('Vận tốc ban đầu (dương: hướng lên)', 'Initial velocity (positive = up)'),
      symbol: 'v_0',
      kind: 'number',
      dim: DIM.velocity,
      unit: 'm/s',
      min: -50,
      max: 50,
      step: 0.1,
    },
    massParam(),
    liveGravityParam,
  ],
  defaults: { h0: 45, v0: 0, m: 1, g: 9.81 },
  engineParams: freeFallLaunch,
  validate: (p) => groundStart(freeFall.params, p, launch(freeFallLaunch(p))),
  view: (p) => {
    const b = view(freeFallLaunch(p));
    const s = size(freeFallLaunch(p));
    return { ...b, xMin: -0.6 * s, xMax: 0.6 * s };
  },
  scienceCard: (p) =>
    card(
      freeFallLaunch(p),
      L('Rơi tự do và ném thẳng đứng', 'Free fall and vertical throw'),
      'free',
    ),
  solve: (p, locale) => solveGeneral(freeFallLaunch(p), locale, 'free'),
  draw: (dc) => {
    draw({ ...dc, p: freeFallLaunch(dc.p) });
  },
};
