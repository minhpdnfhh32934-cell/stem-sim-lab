import { describe, expect, it } from 'vitest';
import { CHECK_FLOOR, compareCheck } from '../tolerance';
import { Camera } from '../render/camera';
import type { DrawOptions, ThemeColors } from '../types';
import {
  basketBlocked,
  basketDopriAnalysis,
  basketDragCenterSpeed,
  basketExactEngineAnalysis,
  basketLanding,
  basketNoDragAnalysis,
  basketNoDragCenterSpeed,
  basketRk4Analysis,
  basketRun,
} from './basketPhysics';
import { BASKET_NET_END, BasketDragEngine } from './basketDragEngine';
import { PS } from './engine';
import { basketShot, basketShotDrag } from './scenes';
import en from '@/app/i18n/locales/en';
import vi from '@/app/i18n/locales/vi';
import {
  BASKET_COURT,
  BASKET_DRAG_CHECK_TOL,
  BASKET_RING_SCORING_MARGIN,
  BASKET_SHOT_DISTANCE,
  BASKETBALL,
} from './variants';

const defaults = {
  angle: (52 * Math.PI) / 180,
  h0: 2.1,
  g: 9.81,
};

describe('where a basketball run ends', () => {
  const radius = BASKETBALL.diameter / 2;
  const poleFace =
    BASKET_SHOT_DISTANCE + BASKET_COURT.poleBehindRing - BASKET_COURT.poleRadius - radius;

  it('one round default speed scores without air and falls short in air, whatever g is chosen', () => {
    expect(basketShot.defaults.v0).toBe(7.2);
    expect(basketShotDrag.defaults.v0).toBe(7.2);
    for (const g of [9.8, 9.81, 10]) {
      expect(basketNoDragAnalysis({ ...defaults, v0: 7.2, g }).scores, `g=${g}`).toBe(true);
      const drag = basketDopriAnalysis({ ...defaults, v0: 7.2, g });
      expect(drag.scores, `drag g=${g}`).toBe(false);
      expect(drag.signedMiss, `drag g=${g}`).toBeLessThan(0);
    }
  });

  it('drops a ball that scores straight through the net and stops under it', () => {
    for (const [v0, dragScale] of [
      [7.2, 0],
      [7.5, 1],
    ] as const) {
      const input = { ...defaults, v0 };
      const { path, end } = basketRun(input, dragScale);
      const crossing = basketDopriAnalysis(input, dragScale).crossing;
      expect(end.y).toBeCloseTo(BASKET_NET_END, 9);
      expect(end.y).toBeLessThan(BASKET_COURT.ringHeight - BASKET_COURT.netDrop);
      expect(end.x).toBeCloseTo(crossing?.x ?? NaN, 5);
      expect(end.t).toBeGreaterThan(crossing?.time ?? NaN);
      expect(path.at(-1)).toEqual({ x: end.x, y: end.y });
    }
  });

  it('stops a miss at the rim, the net, the board, the pole or the ground, never beyond it', () => {
    const boardFace =
      BASKET_SHOT_DISTANCE +
      BASKET_COURT.backboardBehindRing -
      BASKET_COURT.backboardThickness / 2 -
      radius;
    // Too long by a little: the rim. Longer: the front of the board. Slower: under the basket.
    expect(basketRun({ ...defaults, v0: 7.25 }, 0).end.y).toBeLessThan(BASKET_COURT.ringHeight);
    const board = basketRun({ ...defaults, v0: 7.5 }, 0).end;
    expect(board.x).toBeCloseTo(boardFace, 6);
    const pole = basketRun({ ...defaults, v0: 6.6 }, 1).end;
    expect(pole.x).toBeCloseTo(poleFace, 6);
    expect(pole.y).toBeGreaterThan(0);
    // The lesson's own shot in air crosses ring height just clear of the rim, then falls against it.
    const frontRim = BASKET_SHOT_DISTANCE - BASKET_COURT.ringInnerDiameter / 2;
    const rim = basketRun({ ...defaults, v0: 7.2 }, 1);
    expect(rim.end.y).toBeLessThan(BASKET_COURT.ringHeight);
    expect(Math.hypot(rim.end.x - frontRim, rim.end.y - BASKET_COURT.ringHeight)).toBeCloseTo(
      radius,
      6,
    );
    // A flat throw meets the side of the net, and never gets behind its front.
    const flat = basketRun({ ...defaults, angle: Math.PI / 6, v0: 7.8 }, 0);
    expect(flat.end.y).toBeGreaterThan(BASKET_COURT.ringHeight - BASKET_COURT.netDrop - radius);
    for (const run of [rim, flat])
      for (const { x } of run.path) expect(x).toBeLessThan(BASKET_SHOT_DISTANCE);
    const short = basketRun({ ...defaults, v0: 5 }, 0).end;
    expect(short.y).toBe(0);
    expect(short.x).toBeCloseTo(basketLanding({ ...defaults, v0: 5 }, 0).x, 6);
  });

  it('knows which shots something stops, and only those', () => {
    const blocked = (v0: number, degrees: number, h0: number, g: number) => {
      const input = { v0, angle: (degrees * Math.PI) / 180, h0, g };
      return basketBlocked(input, basketNoDragAnalysis(input), 0);
    };
    // The front of the net and the pole, by balls too low to come down through rim height.
    expect(blocked(8, 30, 2.1, 9.81)).toBe(true);
    expect(blocked(5.85, 35, 2.1, 9.81)).toBe(true);
    // Still rising into the front of the net, on a path that would score without it.
    const rising = { v0: 9.7, angle: Math.PI / 6, h0: 1.85, g: 9.8 };
    expect(basketNoDragAnalysis(rising).scores).toBe(true);
    expect(basketRun(rising, 0).end.vy).toBeGreaterThan(0);
    expect(blocked(9.7, 30, 1.85, 9.8)).toBe(true);
    // On the ground in front of the basket, or through the net: nothing stopped it.
    expect(blocked(5, 52, 2.1, 9.81)).toBe(false);
    expect(blocked(7.2, 52, 2.1, 9.81)).toBe(false);
    // The Moon: over everything, and down after more than 10 s.
    expect(blocked(10, 60, 2.1, 1.62)).toBe(false);
  });

  it('follows the longest flight of the sliders to the ground', () => {
    for (const dragScale of [0, 1] as const) {
      const { end } = basketRun({ v0: 10, angle: (70 * Math.PI) / 180, h0: 2.4, g: 1 }, dragScale);
      expect(end.t).toBeGreaterThan(10);
      expect(end.y).toBe(0);
    }
  });

  it('goes on through the net after the run is sent back into it', () => {
    const engine = new BasketDragEngine();
    engine.reset({ ...defaults, v0: 7.2, dragScale: 0, court: 1 });
    const state = new Float64Array(engine.stateSize);
    do {
      engine.step();
      engine.readState(state);
    } while (state[PS.vx] !== 0 && !engine.finished());
    expect(engine.finished()).toBe(false);
    const t = engine.time();
    const again = new BasketDragEngine();
    again.reset({ ...defaults, v0: 7.2, dragScale: 0, court: 1 });
    again.writeState(state, t);
    while (!again.finished()) again.step();
    expect(again.time()).toBeCloseTo(basketRun({ ...defaults, v0: 7.2 }, 0).end.t, 9);
  });

  it('frames the whole run, and says on the card what is modelled', () => {
    for (const scene of [basketShot, basketShotDrag])
      for (const v0 of [5, 7.2, 10]) {
        const p = { ...scene.defaults, v0 };
        const view = scene.view(p);
        const { end } = basketRun({ ...defaults, v0 }, scene === basketShotDrag ? 1 : 0);
        expect(view.xMax).toBeGreaterThan(end.x);
        expect(view.yMin).toBeLessThan(end.y);
        const card = scene.scienceCard(p).assumptions.map((item) => item.vi);
        expect(card.join(' ')).toContain('lưới giữ hết vận tốc ngang');
      }
  });
});

describe('basket shot physics', () => {
  it('computes a scoring slider speed for the three requested gravity settings', () => {
    for (const g of [9.8, 9.81, 10]) {
      const launch = { ...defaults, g };
      const noDragSpeed = basketNoDragCenterSpeed(launch);
      const dragSpeed = basketDragCenterSpeed(launch);
      if (noDragSpeed === null) throw new Error(`no descending no-drag centre speed at g=${g}`);
      const noDragSliderSpeed = Math.round(noDragSpeed * 10) / 10;
      expect(
        basketNoDragAnalysis({ ...launch, v0: noDragSliderSpeed }).scores,
        `no drag 0.1 m/s slider step g=${g}`,
      ).toBe(true);
      expect(dragSpeed, `drag g=${g}`).not.toBeNull();
      const dragSliderSpeed = Math.round((dragSpeed ?? 0) * 10) / 10;
      expect(
        basketDopriAnalysis({ ...launch, v0: dragSliderSpeed }).scores,
        `drag 0.1 m/s slider step g=${g}`,
      ).toBe(true);
    }
  });

  it('finds the descending rim crossing when one DOPRI5 step spans both crossings', () => {
    const input = { v0: 7.55, angle: Math.PI / 6, h0: 2.35, g: 9.8 };
    const dopri = basketDopriAnalysis(input);
    const rk4 = basketRk4Analysis(input);
    expect(dopri.crossing).not.toBeNull();
    expect(dopri.crossing?.vy).toBeLessThan(0);
    expect(dopri.crossing?.x).toBeCloseTo(rk4.crossing?.x ?? NaN, 4);
  });

  it('says nothing false when the highest point is exactly at the rim', () => {
    const touching = { v0: 7.55, angle: Math.PI / 6, h0: 2.34971624098813, g: 9.8 };
    const miss = basketShotDrag.solve(touching, 'en').steps.map((step) => step.tex ?? '');
    expect(miss.some((tex) => tex.includes('h_{\\max}') && tex.includes('\\le'))).toBe(true);
    expect(miss.join(' ')).not.toContain('3.05\\;\\mathrm{m} < 3.05');

    const level = { v0: 10, angle: Math.PI / 6, h0: 1.8303475563369156, g: 9.78 };
    const note = basketShotDrag.scienceCard(level).confidenceNote;
    expect(note?.en).toContain('not yet falling at the basket centre');
    expect(note?.vi).toContain('chưa đi xuống khi tới tâm rổ');
  });

  it('returns no no-drag centre speed when the centre crossing would be ascending', () => {
    expect(basketNoDragCenterSpeed({ angle: Math.PI / 6, h0: 1.8, g: 9.8 })).toBeNull();
  });

  it('localizes the no-drag descending ring crossing in the closed form and worker engine', () => {
    const speed = Math.sqrt(
      (BASKET_SHOT_DISTANCE / Math.cos(defaults.angle)) ** 2 *
        (defaults.g /
          (2 *
            (BASKET_SHOT_DISTANCE * Math.tan(defaults.angle) -
              (BASKET_COURT.ringHeight - defaults.h0)))),
    );
    const input = { ...defaults, v0: speed };
    const exact = basketNoDragAnalysis(input);
    const engine = basketExactEngineAnalysis(input);
    const dopri = basketDopriAnalysis(input, 0);
    expect(exact.crossing?.vy).toBeLessThan(0);
    expect(exact.crossing?.x).toBeCloseTo(BASKET_SHOT_DISTANCE, 12);
    expect(engine.crossing?.x).toBeCloseTo(exact.crossing?.x ?? NaN, 11);
    expect(dopri.crossing?.x).toBeCloseTo(exact.crossing?.x ?? NaN, 8);
    expect(exact.scores).toBe(true);
  });

  it('does not count exact apex tangency as a downward crossing', () => {
    const input = { v0: 8.4, angle: Math.PI / 6, h0: 2.15, g: 9.8 };
    expect(basketNoDragAnalysis(input).crossing).toBeNull();
    expect(basketDopriAnalysis(input, 0).crossing).toBeNull();
    expect(basketRk4Analysis(input, 0).crossing).toBeNull();
  });

  it('uses the physical inner-ring margin and requires a descending crossing', () => {
    const centerSpeed = basketNoDragAnalysis({ ...defaults, v0: 7.2 });
    expect(BASKET_RING_SCORING_MARGIN).toBeGreaterThan(0);
    if (!centerSpeed.crossing) throw new Error('expected a downward ring crossing');
    const offset = centerSpeed.crossing.x - BASKET_SHOT_DISTANCE;
    expect(centerSpeed.scores).toBe(Math.abs(offset) <= BASKET_RING_SCORING_MARGIN);
    const low = basketNoDragAnalysis({ ...defaults, angle: Math.PI / 6, v0: 5 });
    expect(low.crossing).toBeNull();
    expect(low.scores).toBe(false);

    const tangentSpeed = Math.sqrt(2 * defaults.g * (BASKET_COURT.ringHeight - defaults.h0));
    const tangent = basketNoDragAnalysis({ ...defaults, angle: Math.PI / 2, v0: tangentSpeed });
    expect(tangent.crossing).toBeNull();
    expect(tangent.scores).toBe(false);
    expect(tangent.signedMiss).not.toBe(0);
    expect(low.signedMiss).toBeLessThan(0);
  });

  it('keeps the raw derived ring offset and leaves its check to ring x', () => {
    const solution = basketShotDrag.solve({ ...basketShotDrag.defaults, v0: 7.5 }, 'vi');
    const byId = (id: string) => solution.answers.find((answer) => answer.id === id);
    const ids = solution.answers.map((answer) => answer.id);
    const offset = byId('ring_offset');
    const ringX = byId('ring_x');
    const miss = byId('basket_miss');

    expect(ids).not.toContain('basket_score');
    expect(ids).not.toContain('basket_outcome');
    expect(ids).toEqual(expect.arrayContaining(['basket_no_drag_speed', 'ring_x']));
    if (!offset || !ringX) throw new Error('missing basket ring answers');
    expect(ringX.check).toBeDefined();
    const rawOffset = ringX.value - BASKET_SHOT_DISTANCE;
    expect(offset.value).toBe(Math.abs(rawOffset) < CHECK_FLOOR ? 0 : rawOffset);
    expect(offset.check).toBeUndefined();
    expect(
      basketShot
        .solve(basketShot.defaults, 'vi')
        .answers.find((answer) => answer.id === 'ring_offset')?.check,
    ).toBeUndefined();
    expect(miss?.label.vi).toBe('Độ hụt');
    expect(miss?.unit).toBe('cm');
    expect(miss?.value).toBe(0);
    // The question is answered in words, with a distance that is never negative.
    expect(byId('basket_result')?.label.vi).toContain('Bóng vào rổ');
    const short = basketShotDrag.solve(basketShotDrag.defaults, 'vi').answers;
    const result = short.find((answer) => answer.id === 'basket_result');
    expect(result?.label.vi).toBe('Bóng không vào rổ, ngắn');
    expect(result?.value).toBe(-(short.find((a) => a.id === 'basket_miss')?.value ?? NaN));
  });

  it('uses a signed miss on either side of the scoring interval', () => {
    const short = basketNoDragAnalysis({ ...defaults, v0: 6.5 });
    const long = basketNoDragAnalysis({ ...defaults, v0: 8 });
    expect(short.scores).toBe(false);
    expect(short.signedMiss).toBeLessThan(0);
    expect(long.scores).toBe(false);
    expect(long.signedMiss).toBeGreaterThan(0);
  });

  it('checks the RK4 worker path against the DOPRI5 ring event within the declared tolerance', () => {
    const v0 = basketDragCenterSpeed(defaults);
    if (v0 === null) throw new Error('missing drag centre speed');
    const input = { ...defaults, v0 };
    const dopri = basketDopriAnalysis(input);
    const rk4 = basketRk4Analysis(input);
    if (!dopri.crossing || !rk4.crossing) throw new Error('missing drag ring event');
    expect(dopri.crossing.vy).toBeLessThan(0);
    expect(Math.abs(dopri.crossing.x - rk4.crossing.x)).toBeLessThanOrEqual(
      Math.max(BASKET_DRAG_CHECK_TOL * Math.abs(dopri.crossing.x), 1e-12),
    );
    expect(compareCheck(dopri.crossing.x, rk4.crossing.x, BASKET_DRAG_CHECK_TOL).agrees).toBe(true);
  });

  it('keeps the drag ring x solver check and leaves the derived offset unchecked', () => {
    const answers = basketShotDrag.solve(basketShotDrag.defaults, 'vi').answers;
    const offset = answers.find((answer) => answer.id === 'ring_offset');
    const ringX = answers.find((answer) => answer.id === 'ring_x');
    if (!offset || !ringX || ringX.check === undefined)
      throw new Error('missing drag ring answers or solver check');
    expect(offset.check).toBeUndefined();
    expect(Math.abs(ringX.check - ringX.value)).toBeGreaterThan(CHECK_FLOOR);
    expect(compareCheck(ringX.value, ringX.check, ringX.checkTol).agrees).toBe(true);
  });

  it('shows the rim height as 3.05 m and preserves basketball length precision', () => {
    for (const [locale, expected] of [
      ['en', '3.05 m'],
      ['vi', '3,05 m'],
    ] as const) {
      const labels: string[] = [];
      const ctx = new Proxy({} as CanvasRenderingContext2D, {
        get: (_target, key) =>
          key === 'font'
            ? '12px sans-serif'
            : key === 'textAlign'
              ? 'center'
              : key === 'measureText'
                ? (value: string) => ({ width: value.length * 7 })
                : key === 'fillText'
                  ? (value: string) => labels.push(value)
                  : () => undefined,
        set: () => true,
      });
      const cam = new Camera();
      cam.fit(basketShot.view(basketShot.defaults));
      const colors = new Proxy({}, { get: () => '#000' }) as ThemeColors;
      basketShot.draw({
        ctx,
        cam,
        state: new Float64Array(7),
        p: basketShot.defaults,
        opts: {
          vectors: false,
          intervened: false,
          trail: false,
          selected: null,
          locale,
          colors,
          time: 0,
        },
      });
      expect(labels).toContain(expected);
    }

    const assumptions = basketShot
      .scienceCard(basketShot.defaults)
      .assumptions.map((item) => item.en)
      .join(' ');
    expect(assumptions).toContain('3.05 m');
    expect(assumptions).toContain('0.45 m');
    expect(assumptions).toContain('0.765 m');
    expect(assumptions).toContain('1.575 m');
    expect(assumptions).toContain('5.80 m');
    expect(assumptions).toContain('4.225 m');
    expect(assumptions).toContain('1.80 m × 1.05 m');
    expect(assumptions).toContain('2.90 m');
  });

  it('reports when the drag solvers disagree about whether a downward crossing exists', () => {
    const input = { v0: 7.55, angle: Math.PI / 6, h0: 2.349716240988683, g: 9.8 };
    const dopri = basketDopriAnalysis(input);
    const rk4 = basketRk4Analysis(input);
    expect(Boolean(dopri.crossing)).not.toBe(Boolean(rk4.crossing));

    const solution = basketShotDrag.solve(input, 'en');
    const ringX = solution.answers.find((answer) => answer.id === 'ring_x');
    expect(ringX).toBeDefined();
    expect(ringX?.check).toBeUndefined();
    expect(solution.answers.every((answer) => answer.check === undefined)).toBe(true);
    expect(solution.steps.some((step) => /DOPRI5.*RK4.*disagree/i.test(step.text.en))).toBe(true);

    const card = basketShotDrag.scienceCard(input);
    expect(card.confidence).toBe('approx');
    expect(`${card.method?.en} ${card.confidenceNote?.en}`).toMatch(/DOPRI5.*RK4.*disagree/i);
  });

  it('reports the no-drag-to-slider range when no drag centre speed is reachable', () => {
    const launch = { angle: Math.PI / 6, h0: 1.8, g: 9.8 };
    const denominator =
      BASKET_SHOT_DISTANCE * Math.tan(launch.angle) - (BASKET_COURT.ringHeight - launch.h0);
    const noDragCandidate =
      (BASKET_SHOT_DISTANCE / Math.cos(launch.angle)) * Math.sqrt(launch.g / (2 * denominator));
    expect(basketNoDragCenterSpeed(launch)).toBeNull();
    expect(noDragCandidate).toBeGreaterThan(9.9);
    expect(noDragCandidate).toBeLessThan(10);
    expect(basketDragCenterSpeed(launch)).toBeNull();

    const input = { ...launch, v0: 10 };
    const solution = basketShotDrag.solve(input, 'en');
    const solutionText = solution.steps.map((step) => step.text.en).join(' ');
    expect(solutionText).toContain(noDragCandidate.toFixed(2));
    expect(solutionText).toContain('10 m/s');
    const card = basketShotDrag.scienceCard(input);
    expect(card.confidenceNote?.en).toContain(noDragCandidate.toFixed(2));
    expect(card.confidenceNote?.en).toContain('10 m/s');
  });

  it('does not report a zero solver discrepancy when neither solver finds a crossing', () => {
    const card = basketShot.scienceCard({
      ...basketShot.defaults,
      v0: 5,
      angle: Math.PI / 6,
      h0: 1.8,
      g: 9.81,
    });
    expect(card.method?.en ?? '').not.toMatch(/difference is 0(?:\.0+)? m/);
  });

  it('keeps displayed backboard dimensions at their stated precision', () => {
    const assumption = basketShot.scienceCard(basketShot.defaults).assumptions.at(-1);
    expect(assumption?.en).toContain('1.80 m × 1.05 m');
    expect(assumption?.en).toContain('2.90 m high');
    expect(assumption?.vi).toContain('1,80 m × 1,05 m');
    expect(assumption?.vi).toContain('2,90 m');
  });

  it('labels the no-drag height, and no range that a stopped ball never reaches', () => {
    const labels: string[] = [];
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_target, key) =>
        key === 'font'
          ? '12px sans-serif'
          : key === 'textAlign'
            ? 'center'
            : key === 'measureText'
              ? (value: string) => ({ width: value.length * 7 })
              : key === 'fillText'
                ? (value: string) => labels.push(value)
                : () => undefined,
      set: () => true,
    });
    const cam = new Camera();
    cam.fit(basketShotDrag.view(basketShotDrag.defaults));
    const colors = new Proxy({}, { get: () => '#000' }) as ThemeColors;
    const opts: DrawOptions = {
      vectors: false,
      intervened: false,
      trail: false,
      selected: null,
      locale: 'en',
      colors,
      time: 0,
    };
    basketShotDrag.draw({
      ctx,
      cam,
      state: new Float64Array(7),
      p: basketShotDrag.defaults,
      opts,
    });
    expect(labels.some((label) => label.startsWith('H (no drag) ='))).toBe(true);
    expect(labels.some((label) => label.startsWith('L'))).toBe(false);
    expect(labels).not.toContain('v₀');
  });

  it('uses the derived basket distance as an i18n interpolation value', () => {
    expect(en.sim3d.placeCaption.distanceMarks).toContain('{distance}');
    expect(vi.sim3d.placeCaption.distanceMarks).toContain('{distance}');
    expect(en.sim3d.placeCaption.distanceMarks).not.toContain('4.225');
    expect(vi.sim3d.placeCaption.distanceMarks).not.toContain('4,225');
  });

  it('zero drag reproduces the no-drag closed form', () => {
    const input = { ...defaults, v0: 7.2 };
    const exact = basketNoDragAnalysis(input);
    const dopri = basketDopriAnalysis(input, 0);
    const rk4 = basketRk4Analysis(input, 0);
    expect(dopri.crossing?.x).toBeCloseTo(exact.crossing?.x ?? NaN, 9);
    expect(rk4.crossing?.x).toBeCloseTo(exact.crossing?.x ?? NaN, 5);
  });
});
