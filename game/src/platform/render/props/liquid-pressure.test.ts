import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { LIQUID_PRESSURE_PROPS, MANOMETER_LAYOUT, PROBE_LAYOUT } from './liquid-pressure';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the liquid-pressure pieces against their items — each drawn by its own prop, inside
// its box, a handful of parts, within a triangle budget; the face a student works at +z.

const ITEMS: Record<string, string> = {
  'thistle-probe': 'thistle-probe',
  'u-tube-manometer': 'u-tube-manometer',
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

describe('the liquid-pressure props', () => {
  it('every one is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(LIQUID_PRESSURE_PROPS)) expect(used, prop).toContain(prop);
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
    const small = [0.04, 0.24, 0.04];
    expectProp(PROP_BUILDERS['thistle-probe']?.(small) ?? [], 'box', small);
  });

  it('the probe: membrane across the funnel’s mouth near the floor, the red stop and its thumbscrew to the front', () => {
    const { item, parts } = build('thistle-probe');
    const [w, h, d] = item.visual.size;
    const funnel = finish(parts, 'glass');
    expect(funnel.min.y).toBeCloseTo(-h / 2 + 0.009, 6);
    expect(funnel.max.x - funnel.min.x).toBeCloseTo(2 * PROBE_LAYOUT.mouth, 6);
    const rubber = finish(parts, 'rubber');
    expect(rubber.min.y).toBeCloseTo(-h / 2, 6); // the band at the mouth
    expect(rubber.max.x).toBeGreaterThan(w / 2 - 0.002); // the hose, out to the side
    const stop = finish(parts, 'alarm-red');
    expect(stop.max.z).toBeGreaterThan(d / 2 - 0.004); // the thumbscrew's head in front
    expect(stop.min.y).toBeGreaterThan(-h / 2 + PROBE_LAYOUT.stop.y0 - 1e-6);
    // The rod is the item's body, from the neck to the top.
    const rod = finish(parts, 'body');
    expect(rod.max.y).toBeCloseTo(h / 2, 6);
  });

  it('the manometer: a U of glass with its bend at −x, water up to the same level in both limbs, the scale on the front', () => {
    const { item, parts } = build('u-tube-manometer');
    const [w, , d] = item.visual.size;
    const glass = finish(parts, 'glass');
    expect(glass.min.x).toBeLessThan(MANOMETER_LAYOUT.bendX - 0.02); // the bend
    expect(glass.max.x).toBeLessThan(w / 2);
    const water = finish(parts, 'inlay-cyan');
    expect(water.max.x).toBeCloseTo(MANOMETER_LAYOUT.rest, 5); // both limbs, one level
    expect(water.max.y).toBeCloseTo(MANOMETER_LAYOUT.limbY + MANOMETER_LAYOUT.tubeR - 0.0012, 5);
    expect(water.min.y).toBeCloseTo(-water.max.y, 5);
    const scale = finish(parts, 'trim');
    const board = finish(parts, 'body');
    expect(scale.max.z).toBeGreaterThan(board.max.z); // on the face
    expect(scale.max.z).toBeLessThanOrEqual(d / 2);
    expect(scale.min.x).toBeLessThan(-0.15);
    expect(scale.max.x).toBeGreaterThan(0.2);
    expect(finish(parts, 'steel').min.z).toBeLessThan(board.min.z + 1e-6); // studs behind
  });
});
