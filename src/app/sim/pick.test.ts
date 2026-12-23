import { describe, expect, it } from 'vitest';
import { uniformAcceleration } from '@/physics/linear/scenes';
import { electricPotential } from '@/physics/potential/scenes';
import type { BodyDef } from '@/physics/types';
import { TOUCH_SLACK, pickBody } from './pick';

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

  it('a finger reaches a small body from 20 px away, a mouse does not (#402)', () => {
    const dot: BodyDef = {
      id: 'dot',
      label: { vi: 'Chấm', en: 'Dot' },
      position: () => ({ x: 0, y: 0 }),
      radius: () => 0,
      draggable: true,
    };
    expect(pickBody([dot], state, {}, toScreen, scale, 20, 0)).toBeNull();
    expect(pickBody([dot], state, {}, toScreen, scale, 20, 0, TOUCH_SLACK)?.id).toBe('dot');
    expect(pickBody([dot], state, {}, toScreen, scale, 23, 0, TOUCH_SLACK)).toBeNull();
  });

  it('in two-body mode body B is picked', () => {
    const p = { ...uniformAcceleration.defaults, twoBodies: 1 };
    const pos = uniformAcceleration.bodies[1]?.position(state, p) ?? { x: 0, y: 0 };
    expect(
      pickBody(uniformAcceleration.bodies, state, p, toScreen, scale, pos.x * scale, pos.y * scale)
        ?.id,
    ).toBe('carB');
  });

  it('a hand picks from a little farther, and only what it can pull', () => {
    const body = (id: string, x: number, draggable: boolean): BodyDef => ({
      id,
      label: { vi: id, en: id },
      position: () => ({ x, y: 0 }),
      radius: () => 0.1,
      draggable,
    });
    const bodies = [body('fixed', 0, false), body('ball', 0.5, true)];
    const pick = (sx: number, slack?: number, only?: (b: BodyDef) => boolean) =>
      pickBody(bodies, state, {}, toScreen, scale, sx, 0, slack, only)?.id;
    expect(pick(80)).toBeUndefined();
    expect(pick(80, 20)).toBe('ball');
    expect(pick(10, 36)).toBe('fixed');
    expect(pick(10, 36, (b) => b.draggable)).toBe('ball');
    expect(pick(Number.NaN, 36)).toBeUndefined();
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
