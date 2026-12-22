import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { ELECTRIC_FIELD_PROPS } from './electric-field';
import { PROP_BUILDERS } from './index';
import type { MergedPiece } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d, electric-field: the field probe against its item — drawn by its own prop, inside its
// box, a handful of parts, within a triangle budget; the meter and zero screw at +z, the sensing
// head on its boom at −z; a centre-zero meter of 21 ticks.

const item = ItemDefinitionSchema.parse(
  (labItems as { id: string }[]).find((i) => i.id === 'field-probe'),
);
const parts = () => {
  const builder = PROP_BUILDERS['field-probe'];
  if (!builder) throw new Error('no builder for field-probe');
  return builder(item.visual.size);
};
const finish = (name: string) => {
  const found = parts().find((p) => p.finish === name);
  if (!found) throw new Error(`no ${name} part`);
  return found;
};

describe('the field probe’s prop', () => {
  it('is registered and used by its item', () => {
    expect(item.visual.prop).toBe('field-probe');
    expect(Object.keys(ELECTRIC_FIELD_PROPS)).toEqual(['field-probe']);
  });

  it('is inside its box, in a few parts and at most 3000 triangles', () => {
    const all = parts();
    expectProp(all, item.visual.shape, item.visual.size);
    expect(all.length).toBeLessThanOrEqual(8);
    expect(triangles(all)).toBeLessThanOrEqual(3000);
  });

  it('has its meter and zero screw at the front (+z), its sensing head at the back (−z)', () => {
    const d = item.visual.size[2];
    expect(bounds(finish('dial-white').geometry).min.z).toBeGreaterThan(d / 4);
    expect(bounds(finish('glass').geometry).min.z).toBeGreaterThan(d / 4);
    expect(bounds(finish('aluminium').geometry).min.z).toBeLessThan(-d / 4);
    // the zero screw's head is the steel part nearest the front
    expect(bounds(finish('steel').geometry).max.z).toBeGreaterThan(d / 4);
    expect(bounds(finish('body').geometry).max.z).toBeLessThan(
      bounds(finish('dial-white').geometry).max.z + 1e-9,
    );
  });

  it('draws a centre-zero meter: 21 ticks, the one at 0 the longest and straight up', () => {
    const recipe = finish('trim').geometry.userData.pieces as MergedPiece[];
    const heights = recipe
      .filter((p) => p.type === 'BoxGeometry')
      .map((p) => Number(p.parameters?.height))
      .filter((h) => h < 0.005);
    const count = (h: number) => heights.filter((x) => Math.abs(x - h) < 1e-9).length;
    expect(count(0.0045)).toBe(1); // 0
    expect(count(0.0036)).toBe(4); // ±5 and ±10
    expect(count(0.0024)).toBe(16); // the rest
  });
});
