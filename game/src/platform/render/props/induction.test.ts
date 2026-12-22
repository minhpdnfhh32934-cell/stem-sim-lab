import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import { INDUCTION_PROPS } from './induction';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d (induction): the track's pieces against their items — each drawn by its own prop,
// inside its box, a handful of parts, within a triangle budget; the face a student works at +z; the
// magnet's north half (red) at +x, where the model has it lead; the coil longer for more turns.

// The voltage sensor and the data logger are shared kit, drawn by elec-voltage-sensor and
// elec-data-logger (tested in elec.test.ts).
const ITEMS: Record<string, string> = {
  'bar-magnet': 'bar-magnet',
  'magnet-carriage': 'magnet-carriage',
  'magnet-launcher': 'magnet-launcher',
  'coil-200-turns': 'search-coil-200',
  'coil-400-turns': 'search-coil-400',
  'coil-800-turns': 'search-coil-800',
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

describe('the induction pieces’ props', () => {
  it('every induction prop is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(INDUCTION_PROPS)) expect(used, prop).toContain(prop);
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
    const size = [0.07, 0.05, 0.04];
    expectProp(PROP_BUILDERS['magnet-carriage']?.(size) ?? [], 'box', size);
  });
});

describe('fronts and ends', () => {
  it('the bar magnet: the red north half at +x, the blue south half at −x, 4 cm long', () => {
    const { parts } = build('bar-magnet');
    const north = finish(parts, 'body'); // the item's own red
    const south = finish(parts, 'sign-blue');
    expect(north.min.x).toBeGreaterThanOrEqual(-1e-9);
    expect(south.max.x).toBeLessThanOrEqual(1e-9);
    expect(north.max.x - south.min.x).toBeCloseTo(0.04, 3);
  });

  it('the carriage: the launcher’s bumper at −x, the cradle’s rails at the top of its box', () => {
    const { item, parts } = build('magnet-carriage');
    expect(finish(parts, 'rubber').min.x).toBeLessThan(-item.visual.size[0] / 2 + 0.003);
    expect(finish(parts, 'steel').max.y).toBeCloseTo(item.visual.size[1] / 2, 3);
    expect(finish(parts, 'seat-white').min.z).toBeGreaterThan(0.012); // its label on the front
  });

  it('the launcher: the plunger’s pad at +x, the notch knob and its marks on the front (+z)', () => {
    const { item, parts } = build('magnet-launcher');
    expect(finish(parts, 'rubber').max.x).toBeGreaterThan(item.visual.size[0] / 2 - 0.004);
    expect(finish(parts, 'aluminium').max.z).toBeGreaterThan(0.013);
    expect(finish(parts, 'seat-white').max.z).toBeGreaterThan(0.013);
  });

  it('a coil: the turns label and the terminals on the front, longer for more turns', () => {
    const lengths = [200, 400, 800].map((turns) => {
      const { parts } = build(`coil-${turns}-turns`);
      expect(finish(parts, 'seat-white').max.z, `${turns} label`).toBeGreaterThan(0.027);
      expect(finish(parts, 'alarm-red').min.z, `${turns} terminal`).toBeGreaterThan(0.01);
      const winding = finish(parts, 'body'); // the copper winding, in the item's own colour
      expect(winding.max.x + winding.min.x, `${turns} centred`).toBeCloseTo(0, 6);
      return winding.max.x - winding.min.x;
    });
    expect(lengths[0]).toBeLessThan(lengths[1] ?? 0);
    expect(lengths[1]).toBeLessThan(lengths[2] ?? 0);
  });
});
