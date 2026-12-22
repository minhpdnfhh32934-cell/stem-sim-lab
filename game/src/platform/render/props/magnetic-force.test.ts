import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import { MAGNETIC_FORCE_PROPS, MAGNET_LAYOUT } from './magnetic-force';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the current balance's pieces against their items — each drawn by its own prop, inside
// its box, a handful of parts, within a triangle budget; the face a student works at +z.

const ITEMS: Record<string, string> = {
  'top-pan-balance': 'top-pan-balance',
  'top-pan-balance-fine': 'top-pan-balance-fine',
  'angle-turntable': 'angle-turntable',
  'u-magnet': 'u-magnet',
  'wire-loop-2': 'wire-loop',
  'wire-loop-4': 'wire-loop',
  'wire-loop-8': 'wire-loop',
  'current-supply': 'current-supply',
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

describe('the current balance’s props', () => {
  it('every prop is used by an item', () => {
    for (const prop of Object.keys(MAGNETIC_FORCE_PROPS))
      expect(Object.values(ITEMS)).toContain(prop);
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
});

describe('fronts (+z: the face a student reads or works)', () => {
  it('the balances: their display and tare knob at the front, the pan at the top of the box', () => {
    for (const id of ['top-pan-balance', 'top-pan-balance-fine']) {
      const { item, parts } = build(id);
      const [, h, d] = item.visual.size;
      expect(finish(parts, 'display-dark').getCenter(new THREE.Vector3()).z, id).toBeGreaterThan(0);
      expect(finish(parts, 'trim').max.z, id).toBeGreaterThan(finish(parts, 'body').max.z);
      expect(finish(parts, 'trim').max.z, id).toBeLessThanOrEqual(d / 2);
      expect(finish(parts, 'aluminium').max.y, id).toBeCloseTo(h / 2, 6); // the turntable's mount
    }
  });

  it('the fine balance shows one more figure than the coarse one', () => {
    const count = (id: string) => triangles(build(id).parts.filter((p) => p.finish === 'led-red'));
    expect(count('top-pan-balance-fine')).toBeGreaterThan(count('top-pan-balance'));
  });

  it('the turntable: a scale ring with its marks and its index mark at the front', () => {
    const { item, parts } = build('angle-turntable');
    const [, h] = item.visual.size;
    expect(finish(parts, 'alarm-red').getCenter(new THREE.Vector3()).z).toBeGreaterThan(0.03);
    expect(finish(parts, 'steel').max.y).toBeCloseTo(h / 2, 6);
    expect(finish(parts, 'trim').max.y).toBeLessThan(h / 2);
  });

  it('the magnet: the red N pole at +z, the blue S pole at −z, 3 cm apart, on a steel yoke', () => {
    const { parts } = build('u-magnet');
    const north = finish(parts, 'body');
    const south = finish(parts, 'sign-blue');
    expect(north.min.z).toBeCloseTo(MAGNET_LAYOUT.gap / 2, 6);
    expect(south.max.z).toBeCloseTo(-MAGNET_LAYOUT.gap / 2, 6);
    const yoke = finish(parts, 'steel');
    expect(yoke.max.y).toBeLessThan(north.max.y);
    expect(yoke.min.z).toBeLessThan(south.min.z);
    // The letters on the outer faces: N at +z, S at −z.
    const letters = finish(parts, 'seat-white');
    expect(letters.max.z).toBeGreaterThan(north.max.z);
    expect(letters.min.z).toBeLessThan(south.min.z);
  });

  it('a loop is as wide as its box (its bottom wire is L), the terminals at the front, the eye on top', () => {
    for (const [id, l] of [
      ['wire-loop-2', 0.02],
      ['wire-loop-4', 0.04],
      ['wire-loop-8', 0.08],
    ] as const) {
      const { item, parts } = build(id);
      const wire = finish(parts, 'body');
      // The wire's outer edges are L apart, less its own thickness and the board's margin.
      expect(wire.max.x - wire.min.x, id).toBeGreaterThan(l - 0.01);
      expect(wire.max.x - wire.min.x, id).toBeLessThanOrEqual(item.visual.size[0]);
      expect(finish(parts, 'alarm-red').max.z, id).toBeGreaterThan(0.0045);
      expect(finish(parts, 'alarm-red').min.x, id).toBeGreaterThan(0);
      expect(finish(parts, 'trim').max.x, id).toBeLessThan(0);
      expect(finish(parts, 'steel').max.y, id).toBeGreaterThan(wire.max.y);
      expect(wire.min.y, id).toBeCloseTo(-0.055 - 0.0013, 3);
    }
  });

  it('the supply: its display, knob, posts and switch on the front face', () => {
    const { item, parts } = build('current-supply');
    const d = item.visual.size[2];
    expect(finish(parts, 'display-dark').min.z).toBeGreaterThan(0);
    expect(finish(parts, 'trim').max.z).toBeGreaterThan(finish(parts, 'aluminium').max.z);
    expect(finish(parts, 'alarm-red').max.z).toBeGreaterThan(finish(parts, 'aluminium').max.z);
    expect(finish(parts, 'trim').max.z).toBeLessThanOrEqual(d / 2);
  });
});
