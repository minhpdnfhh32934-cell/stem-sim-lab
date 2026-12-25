import { describe, expect, it } from 'vitest';
import { formatNumber } from '@/app/i18n';
import { fmtQty } from '@/physics/common/tex';
import { DRONE_BOX, GLASS_MARBLE, NEGLIGIBLE_DRAG_ERROR_PERCENT } from './variants';
import { horizontalDragEstimate, obliqueDragEstimate } from './dragEstimate';
import { droneDrop, shotPut, tableEdge } from './scenes';
import { SHOT_PUT, SHOT_PUT_DEFAULTS } from './variants';

function independentShotDragRange(dt: number): number {
  const mass = SHOT_PUT.mass;
  const radius = SHOT_PUT.diameter / 2;
  const b = 0.5 * 1.225 * SHOT_PUT.cd * Math.PI * radius ** 2;
  const g = SHOT_PUT_DEFAULTS.g;
  const speed = SHOT_PUT_DEFAULTS.v0;
  const angle = SHOT_PUT_DEFAULTS.angle;
  let y: number = SHOT_PUT_DEFAULTS.h0;
  let x = 0;
  let vx = speed * Math.cos(angle);
  let vy = speed * Math.sin(angle);
  type State = [number, number, number, number];
  const derivative = (state: State): State => {
    const [, , sx, sy] = state;
    const magnitude = Math.hypot(sx, sy);
    return [sx, sy, (-b * magnitude * sx) / mass, -g - (b * magnitude * sy) / mass];
  };
  const offset = (state: State, slope: State, scale: number): State => [
    state[0] + scale * slope[0],
    state[1] + scale * slope[1],
    state[2] + scale * slope[2],
    state[3] + scale * slope[3],
  ];
  for (let time = 0; time < 5; time += dt) {
    const current: State = [x, y, vx, vy];
    const k1 = derivative(current);
    const k2 = derivative(offset(current, k1, dt / 2));
    const k3 = derivative(offset(current, k2, dt / 2));
    const k4 = derivative(offset(current, k3, dt));
    const next: State = [
      current[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
      current[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
      current[2] + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]),
      current[3] + (dt / 6) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]),
    ];
    if (next[1] <= 0) {
      const fraction = y / (y - next[1]);
      return x + fraction * (next[0] - x);
    }
    [x, y, vx, vy] = next;
  }
  throw new Error('independent drag reference did not land');
}

describe('horizontal throw drag estimates from fluidFall', () => {
  it('computes both object cases by extending the existing quadratic drag law to 2D', () => {
    const nearVacuum = horizontalDragEstimate(
      { v0: 6, angle: 0, h0: 15, g: 9.81 },
      {
        mass: DRONE_BOX.mass,
        dragRadius: Math.sqrt(DRONE_BOX.area / Math.PI),
        cd: 1e-15,
      },
    );
    // Independent zero-drag limit: as Cd approaches zero, the result approaches the closed-form
    // no-drag range instead of comparing the estimator with another copy of its integrator.
    expect(nearVacuum.dragRange).toBeCloseTo(nearVacuum.idealRange, 8);

    const cases = [
      {
        scene: droneDrop,
        body: {
          mass: DRONE_BOX.mass,
          radius: Math.sqrt(DRONE_BOX.area / Math.PI),
          cd: DRONE_BOX.cd,
        },
      },
      {
        scene: tableEdge,
        body: {
          mass: GLASS_MARBLE.mass,
          radius: GLASS_MARBLE.diameter / 2,
          cd: GLASS_MARBLE.cd,
        },
      },
    ];

    for (const { scene, body } of cases) {
      const p = scene.defaults;
      const estimate = horizontalDragEstimate(
        { v0: p.v0 ?? 0, angle: 0, h0: p.h0 ?? 0, g: p.g ?? 9.81 },
        { mass: p.m ?? body.mass, dragRadius: body.radius, cd: body.cd },
      );
      if (scene.id === 'droneDrop') {
        expect(estimate.error, scene.id).toBeCloseTo(0.447, 3);
        expect(estimate.errorPercent, scene.id).toBeCloseTo(4.26, 1);
        const cardText = JSON.stringify(scene.scienceCard(p));
        expect(cardText).toContain('quadratic drag');
        expect(cardText).toContain('sphere with the same frontal area');
        expect(cardText).toContain('constant frontal area');
        expect(cardText).toContain('C_d = 1.05 is assumed');
        expect(cardText).toContain('lực cản bậc hai');
        expect(cardText).toContain('quả cầu có cùng diện tích chính diện');
        expect(cardText).toContain('diện tích chính diện giữ không đổi');
        expect(cardText).toContain('C_d = 1,05 là giá trị giả định');
      } else {
        expect(estimate.error, scene.id).toBeCloseTo(0.0027238109, 6);
      }
      expect(estimate.dragRange, scene.id).toBeLessThan(estimate.idealRange);
      expect(estimate.error, scene.id).toBeCloseTo(
        Math.abs(estimate.idealRange - estimate.dragRange),
        8,
      );
      expect(estimate.errorPercent, scene.id).toBeCloseTo(
        (100 * estimate.error) / Math.abs(estimate.idealRange),
        8,
      );

      const card = scene.scienceCard(p);
      const percent = formatNumber('vi', estimate.errorPercent);
      const delta = fmtQty('vi', estimate.error, 'm', 4);
      expect(card.validity?.vi, scene.id).toContain(`${percent}%`);
      expect(card.validity?.vi, scene.id).toContain(delta);
      expect(card.confidenceNote?.vi, scene.id).toContain(`${percent}%`);
      expect(card.confidenceNote?.vi, scene.id).toContain(delta);
      expect(card.confidence, scene.id).toBe(
        estimate.errorPercent >= NEGLIGIBLE_DRAG_ERROR_PERCENT ? 'approx' : 'exact',
      );
    }
  });

  it('keeps a second delivery condition within the same independent drag calculation', () => {
    const p = { v0: 5, angle: 0, h0: 10, g: 9.81 };
    const body = {
      mass: DRONE_BOX.mass,
      dragRadius: Math.sqrt(DRONE_BOX.area / Math.PI),
      cd: DRONE_BOX.cd,
    };
    const estimate = horizontalDragEstimate(p, body);
    expect(estimate.error).toBeCloseTo(0.207, 3);
    expect(estimate.errorPercent).toBeCloseTo(2.9, 1);
    expect(estimate.dragRange).toBeLessThan(estimate.idealRange);
  });

  it('cross-checks the oblique shot drag estimate against an independent RK4 reference', () => {
    const p = SHOT_PUT_DEFAULTS;
    const estimate = obliqueDragEstimate(p, {
      mass: SHOT_PUT.mass,
      dragRadius: SHOT_PUT.diameter / 2,
      cd: SHOT_PUT.cd,
    });
    const referenceRange = independentShotDragRange(1e-4);
    expect(estimate.dragRange).toBeCloseTo(referenceRange, 4);
    expect(estimate.error).toBeCloseTo(Math.abs(estimate.idealRange - referenceRange), 4);
    expect(estimate.errorPercent).toBeLessThan(NEGLIGIBLE_DRAG_ERROR_PERCENT);

    const card = shotPut.scienceCard(p);
    const percent = formatNumber('vi', estimate.errorPercent);
    const delta = fmtQty('vi', estimate.error, 'm', 4);
    const enCard = shotPut.scienceCard(p);
    expect(card.assumptions.map((item) => item.vi).join(' ')).toContain(
      'World Athletics, đang chờ rà soát',
    );
    expect(card.assumptions.map((item) => item.en).join(' ')).toContain(
      'per World Athletics rules, review pending',
    );
    expect(card.assumptions.map((item) => item.en).join(' ')).toContain('assumed C_d = 0.47');
    expect(card.validity?.vi).toContain(`${percent}%`);
    expect(card.validity?.vi).toContain(delta);
    expect(card.confidence).toBe('exact');
    expect(enCard.confidenceNote?.en).toContain('separate drag estimate');
  });
});
