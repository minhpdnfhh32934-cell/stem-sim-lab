import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { blockAngle, MEASURING_SPEED_PROPS } from './measuring-speed';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the photogate rail's pieces against their items — each drawn by its own prop, inside
// its box, a handful of parts, within a triangle budget; the electromagnet's pole at +x where its
// ball mount is, the angle blocks' engraving on the front (+z) face and as large as their angle.

const ITEMS: Record<string, string> = {
  'rail-magnet': 'rail-magnet',
  'rail-ball': 'rail-ball',
  'angle-block-5': 'angle-block',
  'angle-block-10': 'angle-block',
  'angle-block-15': 'angle-block',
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

describe('the photogate rail’s props', () => {
  it('every prop of the batch is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(MEASURING_SPEED_PROPS)) expect(used, prop).toContain(prop);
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

  it('the electromagnet: its pole at +x where the ball mount is, its clip plate at −x', () => {
    const { item, parts } = build('rail-magnet');
    const ball = item.mounts?.find((m) => m.id === 'ball');
    const [w] = item.visual.size;
    const steel = finish(parts, 'steel');
    // The pole piece's face is the box's +x end; the ball (r = 1 cm) at the mount touches it.
    expect(steel.max.x).toBeCloseTo(w / 2, 5);
    expect((ball?.at[0] ?? 0) - 0.01).toBeCloseTo(w / 2, 2);
    expect(steel.min.x).toBeCloseTo(-w / 2, 5);
    // Two terminals above the coil.
    expect(finish(parts, 'brass').min.y).toBeGreaterThan(0.01);
    // The coil is the red body of the item.
    expect(finish(parts, 'body').max.x).toBeLessThan(steel.max.x);
  });

  it('the angle blocks: the angle of each from its height, the engraving on the front face', () => {
    expect(blockAngle(0.087)).toBe(5);
    expect(blockAngle(0.174)).toBe(10);
    expect(blockAngle(0.259)).toBe(15);
    for (const id of ['angle-block-5', 'angle-block-10', 'angle-block-15']) {
      const { item, parts } = build(id);
      const d = item.visual.size[2];
      const engraving = finish(parts, 'trim');
      expect(engraving.max.z, id).toBeGreaterThan(d / 2 - 0.0005);
      expect(engraving.min.z, id).toBeGreaterThan(d / 2 - 0.002);
    }
    // More figures for 10° and 15° than for 5°: the engraving's triangles grow.
    const five = triangles(build('angle-block-5').parts);
    expect(triangles(build('angle-block-10').parts)).toBeGreaterThan(five);
  });

  it('the ball is the item’s 2 cm sphere', () => {
    const { item, parts } = build('rail-ball');
    const b = finish(parts, 'body');
    expect(b.max.x - b.min.x).toBeCloseTo(item.visual.size[0], 5);
  });
});
