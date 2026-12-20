import { describe, expect, it } from 'vitest';
import { compareCheck } from '../tolerance';
import {
  basketDopriAnalysis,
  basketDragCenterSpeed,
  basketExactEngineAnalysis,
  basketNoDragAnalysis,
  basketNoDragCenterSpeed,
  basketRk4Analysis,
} from './basketPhysics';
import { basketShot } from './scenes';
import {
  BASKET_COURT,
  BASKET_DRAG_CHECK_TOL,
  BASKET_RING_SCORING_MARGIN,
  BASKET_SHOT_DISTANCE,
} from './variants';

const defaults = {
  angle: (52 * Math.PI) / 180,
  h0: 2.1,
  g: 9.81,
};

describe('basket shot physics', () => {
  it('computes a scoring slider speed for the three requested gravity settings', () => {
    for (const g of [9.8, 9.81, 10]) {
      const launch = { ...defaults, g };
      const noDragSpeed = basketNoDragCenterSpeed(launch);
      const dragSpeed = basketDragCenterSpeed(launch);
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

  it('exposes a signed miss and rounds centre-shot offset noise to zero', () => {
    const solution = basketShot.solve(basketShot.defaults, 'vi');
    const byId = (id: string) => solution.answers.find((answer) => answer.id === id);
    const ids = solution.answers.map((answer) => answer.id);
    const offset = byId('ring_offset');
    const miss = byId('basket_miss');

    expect(ids).not.toContain('basket_score');
    expect(ids).not.toContain('basket_outcome');
    expect(ids).toEqual(expect.arrayContaining(['basket_no_drag_speed', 'ring_x']));
    expect(offset?.value).toBe(0);
    expect(offset?.check).toBe(0);
    expect(miss?.label.vi).toBe('Độ hụt');
    expect(miss?.unit).toBe('cm');
    expect(miss?.value).toBe(0);
    expect(compareCheck(offset?.value ?? NaN, offset?.check ?? NaN).agrees).toBe(true);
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

  it('zero drag reproduces the no-drag closed form', () => {
    const input = { ...defaults, v0: 7.2 };
    const exact = basketNoDragAnalysis(input);
    const dopri = basketDopriAnalysis(input, 0);
    const rk4 = basketRk4Analysis(input, 0);
    expect(dopri.crossing?.x).toBeCloseTo(exact.crossing?.x ?? NaN, 9);
    expect(rk4.crossing?.x).toBeCloseTo(exact.crossing?.x ?? NaN, 5);
  });
});
