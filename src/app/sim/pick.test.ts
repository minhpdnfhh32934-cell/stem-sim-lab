import { describe, expect, it } from 'vitest';
import { uniformAcceleration } from '@/physics/linear/scenes';
import { electricPotential } from '@/physics/potential/scenes';
import { pickBody } from './pick';

describe('picking bodies on the stage', () => {
  // Simple camera: 100 px per metre (the y flip does not matter here).
  const scale = 100;
  const toScreen = (x: number, y: number) => ({ sx: x * scale, sy: y * scale });
  const state = new Float64Array(6);

  it('in one-body mode the hidden body B cannot be picked', () => {
    const p = { ...uniformAcceleration.defaults, twoBodies: 0 };
    const b = uniformAcceleration.bodies[1];
    expect(b).toBeDefined();
    const pos = b?.position(state, p) ?? { x: 0, y: 0 };
    expect(
      pickBody(uniformAcceleration.bodies, state, p, toScreen, scale, pos.x * scale, pos.y * scale),
    ).toBeNull();
  });

  it('in two-body mode body B is picked', () => {
    const p = { ...uniformAcceleration.defaults, twoBodies: 1 };
    const pos = uniformAcceleration.bodies[1]?.position(state, p) ?? { x: 0, y: 0 };
    expect(
      pickBody(uniformAcceleration.bodies, state, p, toScreen, scale, pos.x * scale, pos.y * scale)
        ?.id,
    ).toBe('carB');
  });

  it('where a fixed charge lies on point M, M is picked: it can be dragged', () => {
    const p = { ...electricPotential.defaults };
    const at = electricPotential.bodies.find((b) => b.id === 'pointM')?.position(state, p);
    const { x, y } = at ?? { x: 0, y: 0 };
    const started = new Float64Array(6);
    started.set([x, y]);
    const hit = pickBody(
      electricPotential.bodies,
      started,
      p,
      toScreen,
      scale,
      x * scale,
      y * scale,
    );
    expect(hit).toMatchObject({ id: 'pointM', under: 'charge' });
  });
});
