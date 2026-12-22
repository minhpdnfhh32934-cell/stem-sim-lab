import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { POLE_HEIGHT } from '../../../simulation/models/acGenerator';
import type { Finish } from '../palette';
import {
  AC_GENERATOR_PROPS,
  COIL_LAYOUT,
  MOTOR_PULLEY,
  MOTOR_SHAFT_Y,
  POLE_FACE,
  RIG_MAGNET_SCALE,
} from './ac-generator';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the AC generator's pieces against their items — each drawn by its own prop, inside
// its box, a handful of parts, within a triangle budget; the faces a student works at +z; the
// sizes the model's numbers need (the pole faces the model's POLE_HEIGHT once drawn in the rig,
// the coil's loop the area 0.01 m²).

// The voltage sensor and the data logger are shared kit, drawn by elec-voltage-sensor and
// elec-data-logger (tested in elec.test.ts).
const ITEMS: Record<string, string> = {
  'magnet-pair-005': 'magnet-pair-005',
  'magnet-pair-02': 'magnet-pair-02',
  'magnet-pair-05': 'magnet-pair-05',
  'generator-coil': 'generator-coil',
  'generator-motor': 'generator-motor',
};

const itemOf = (id: string) =>
  ItemDefinitionSchema.parse((labItems as { id: string }[]).find((i) => i.id === id));

function build(id: string) {
  const item = itemOf(id);
  const prop = item.visual.prop;
  if (!prop) throw new Error(`${id} has no prop`);
  const builder = PROP_BUILDERS[prop];
  if (!builder) throw new Error(`no builder for ${prop}`);
  return { item, parts: builder(item.visual.size) };
}

const finish = (parts: readonly PropPart[], name: Finish | 'body') => {
  const found = parts.find((p) => p.finish === name);
  if (!found) throw new Error(`no ${name} part`);
  return bounds(found.geometry);
};

describe('the AC generator pieces’ props', () => {
  it('every prop of the batch is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(AC_GENERATOR_PROPS)) expect(used, prop).toContain(prop);
  });

  describe.each(Object.entries(ITEMS))('%s', (id, prop) => {
    it(`is drawn by ${prop}, inside its box, in a few parts and at most 3000 triangles`, () => {
      const { item, parts } = build(id);
      expect(item.visual.prop).toBe(prop);
      expectProp(parts, item.visual.shape, item.visual.size);
      expect(parts.length).toBeLessThanOrEqual(8);
      expect(triangles(parts)).toBeLessThanOrEqual(3000);
    });
  });

  it('scales to another size uniformly, still inside', () => {
    const small = [0.08, 0.03, 0.03];
    expectProp(PROP_BUILDERS['magnet-pair-02']?.(small) ?? [], 'box', small);
  });
});

describe('the magnet pairs', () => {
  it('N (red, the body) at −x faces S (blue) at +x across the gap, the label inside the yoke at −z', () => {
    const { item, parts } = build('magnet-pair-02');
    const north = finish(parts, 'body');
    const south = finish(parts, 'sign-blue');
    expect(north.max.x).toBeLessThan(0);
    expect(south.min.x).toBeGreaterThan(0);
    expect(north.max.x).toBeCloseTo(-south.min.x, 6);
    const label = finish(parts, 'trim');
    const yoke = finish(parts, 'steel');
    // The label lies on the bar's face towards the student (in front of the bar, between the poles).
    expect(label.min.z).toBeGreaterThan(yoke.min.z);
    expect(label.max.x).toBeLessThan(south.min.x);
    expect(label.min.x).toBeGreaterThan(north.max.x);
    expect(item.mounts).toBeUndefined();
  });

  it('draws a different label for each field', () => {
    const labels = ['magnet-pair-005', 'magnet-pair-02', 'magnet-pair-05'].map((id) => {
      const trim = build(id).parts.find((p) => p.finish === 'trim');
      return Array.from(trim?.geometry.getAttribute('position').array ?? []).join();
    });
    expect(new Set(labels).size).toBe(3);
  });

  it('has pole faces which, drawn at the rig’s scale, are the model’s pole height', () => {
    const { parts } = build('magnet-pair-02');
    const north = finish(parts, 'body');
    // (float32 geometry: good to a micrometre)
    expect((north.max.y - north.min.y) * RIG_MAGNET_SCALE).toBeCloseTo(POLE_HEIGHT, 6);
    expect(POLE_FACE * RIG_MAGNET_SCALE).toBeCloseTo(POLE_HEIGHT, 12);
  });

  it('leaves the coil’s turn clear: the pole faces’ gap and the bar’s inner face at the rig’s scale', () => {
    const { parts } = build('magnet-pair-02');
    const gap = (finish(parts, 'sign-blue').min.x - finish(parts, 'body').max.x) * RIG_MAGNET_SCALE;
    // The loop is 0.114 m wide with its flanges: it turns about the axle without touching a pole.
    expect(gap).toBeGreaterThan(0.114 + 0.01);
    const bar = finish(parts, 'steel');
    expect(-(bar.min.z + 0.0085) * RIG_MAGNET_SCALE).toBeGreaterThan(0.114 / 2);
  });
});

describe('the tapped coil', () => {
  it('has a square loop of centre line √A = 0.1 m (A = 0.01 m²), its spindle up the middle', () => {
    const { parts } = build('generator-coil');
    expect(COIL_LAYOUT.side ** 2).toBeCloseTo(0.01, 12);
    const winding = finish(parts, 'body');
    // The winding's outer edge: the centre line and half the bar's width, each side.
    expect(winding.max.x - winding.min.x).toBeCloseTo(COIL_LAYOUT.side + 0.01, 6);
    expect(winding.max.y - winding.min.y).toBeCloseTo(COIL_LAYOUT.side + 0.01, 6);
    expect((winding.max.y + winding.min.y) / 2).toBeCloseTo(COIL_LAYOUT.loopY, 6);
    const spindle = finish(parts, 'steel');
    expect(spindle.min.y).toBeCloseTo(-0.065, 6);
    expect(spindle.max.y).toBeCloseTo(0.065, 6);
  });

  it('carries its slip rings and its belt pulley under the loop, on the spindle', () => {
    const { parts } = build('generator-coil');
    const winding = finish(parts, 'body');
    const rings = finish(parts, 'brass');
    const pulley = finish(parts, 'aluminium');
    expect(rings.max.y).toBeLessThan(winding.min.y);
    expect(pulley.max.y).toBeLessThan(rings.min.y);
    expect((pulley.min.x + pulley.max.x) / 2).toBeCloseTo(0, 9);
  });

  it('has a terminal strip with ten sockets, one per 50 turns, on its front (+z)', () => {
    const { parts } = build('generator-coil');
    const steel = parts.find((p) => p.finish === 'steel');
    const sockets = (steel?.geometry.userData.pieces as { type: string }[]).filter(
      (p) => p.type === 'CylinderGeometry',
    );
    expect(sockets.length).toBe(2 + 10); // the spindle and its collar, then the sockets
    expect(finish(parts, 'trim').max.x).toBeGreaterThan(0.06);
  });
});

describe('the motor', () => {
  it('the motor’s shaft and belt pulley are at its +x end, at the shaft’s height', () => {
    const { parts } = build('generator-motor');
    const pulley = finish(parts, 'brass');
    expect(pulley.max.x).toBeGreaterThan(0.045);
    expect(pulley.max.y).toBeCloseTo(MOTOR_SHAFT_Y + MOTOR_PULLEY.radius, 6);
    expect(finish(parts, 'steel').max.x).toBeGreaterThan(MOTOR_PULLEY.x);
    // The speed knob on the front: six marks and the knob's index in front of the body.
    expect(finish(parts, 'seat-white').max.z).toBeGreaterThan(finish(parts, 'body').max.z);
  });
});
