import { describe, expect, it } from 'vitest';
import { formatNumber } from '@/app/i18n';
import { fmtQty } from '@/physics/common/tex';
import { DRONE_BOX, GLASS_MARBLE, NEGLIGIBLE_DRAG_ERROR_PERCENT } from './variants';
import { horizontalDragEstimate } from './dragEstimate';
import { droneDrop, tableEdge } from './scenes';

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
        expect(estimate.error, scene.id).toBeCloseTo(0.0027229741, 6);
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
});
