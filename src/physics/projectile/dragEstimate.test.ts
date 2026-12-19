import { describe, expect, it } from 'vitest';
import { formatNumber } from '@/app/i18n';
import { dopri5 } from '@/core/ode/dopri5';
import { fmtQty } from '@/physics/common/tex';
import { FLUIDS, dragB, fallInput } from '../fluid/model';
import { DRONE_BOX, GLASS_MARBLE, NEGLIGIBLE_DRAG_ERROR_PERCENT } from './variants';
import { horizontalDragEstimate } from './dragEstimate';
import { droneDrop, tableEdge } from './scenes';

function referenceRange(
  p: { v0?: number; h0?: number; g?: number; m?: number },
  body: { mass: number; radius: number; cd: number },
): number {
  const mass = p.m ?? body.mass;
  const h0 = p.h0 ?? 0;
  const g = p.g ?? 9.81;
  const q = fallInput({ fluid: 0, m: mass, r: body.radius, cd: body.cd, H: h0, g });
  const b = dragB({ ...q, fluid: FLUIDS[0] ?? q.fluid });
  const result = dopri5(
    (_t, s, d) => {
      const vx = s[2] ?? 0;
      const vy = s[3] ?? 0;
      const speed = Math.hypot(vx, vy);
      d[0] = vx;
      d[1] = vy;
      d[2] = (-b * speed * vx) / mass;
      d[3] = -g - (b * speed * vy) / mass;
    },
    [0, h0, p.v0 ?? 0, 0],
    0,
    1e3,
    {
      rtol: 1e-10,
      atol: 1e-12,
      events: [{ id: 'floor', g: (_t, s) => s[1] ?? 0, direction: -1, terminal: true }],
    },
  );
  return result.y[0] ?? 0;
}

describe('horizontal throw drag estimates from fluidFall', () => {
  it('computes both object cases by extending the existing quadratic drag law to 2D', () => {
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
      const reference = referenceRange(p, body);
      if (scene.id === 'droneDrop') {
        expect(estimate.error, scene.id).toBeCloseTo(0.447, 3);
        expect(estimate.errorPercent, scene.id).toBeCloseTo(4.26, 1);
      } else {
        expect(estimate.error, scene.id).toBeCloseTo(0.0027229741, 6);
      }
      expect(estimate.dragRange, scene.id).toBeCloseTo(reference, 8);
      expect(estimate.error, scene.id).toBeCloseTo(Math.abs(estimate.idealRange - reference), 8);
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
    const reference = referenceRange(p, {
      mass: body.mass,
      radius: body.dragRadius,
      cd: body.cd,
    });

    expect(estimate.error).toBeCloseTo(0.207, 3);
    expect(estimate.errorPercent).toBeCloseTo(2.9, 1);
    expect(estimate.dragRange).toBeCloseTo(reference, 8);
  });
});
