import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { STANDING_WAVE_PROPS, VIBRATOR } from './standing-wave';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d (standing-wave): the string bench's pieces against their items — each drawn by its own
// prop, inside its box, a handful of parts, within a triangle budget; the face a student works at
// +z; the spindle at the vibration generator's +x end where the string goes.

// The signal generator, the 100 g hanger, the 100 g slotted mass and the rule are shared kit, drawn
// by resonance's signal-generator, circular-motion's whirl-hanger, mech-a's slotted-mass and
// metre-rule (tested with those batches).
const ITEMS: Record<string, string> = {
  'vibration-generator': 'vibration-generator',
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

describe('the string bench pieces’ props', () => {
  it('every prop of the batch is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(STANDING_WAVE_PROPS)) expect(used, prop).toContain(prop);
  });

  describe.each(Object.entries(ITEMS))('%s', (id, prop) => {
    it(`is drawn by ${prop}, inside its box, in a few parts and at most 3000 triangles`, () => {
      const { item, parts } = build(id);
      expect(item.visual.prop).toBe(prop);
      expectProp(parts, item.visual.shape, item.visual.size);
      expect(parts.length).toBeLessThanOrEqual(10);
      expect(triangles(parts)).toBeLessThanOrEqual(3000);
    });
  });

  it('scales to another size uniformly, still inside', () => {
    const small = [0.05, 0.035, 0.04];
    expectProp(PROP_BUILDERS['vibration-generator']?.(small) ?? [], 'box', small);
  });
});

describe('the working end', () => {
  it('the vibration generator: its spindle out of the +x end at the string’s height, its screw at +z', () => {
    const { item, parts } = build('vibration-generator');
    const [w, , d] = item.visual.size;
    const spindle = finish(parts, 'steel');
    expect(spindle.max.x).toBeCloseTo(VIBRATOR.tip, 3);
    expect(spindle.max.x).toBeLessThanOrEqual(w / 2 + 1e-6);
    // The case ends short of the spindle's tip; the thumbscrew's head stands out at the front.
    expect(finish(parts, 'body').max.x).toBeLessThan(VIBRATOR.tip - 0.01);
    expect(finish(parts, 'trim').max.z).toBeGreaterThan(d / 2 - 0.006);
    // The lead leaves at the other end (−x), the label plate on the front.
    expect(finish(parts, 'rubber').min.x).toBeLessThan(finish(parts, 'body').min.x + 0.01);
    expect(finish(parts, 'aluminium').max.z).toBeGreaterThan(0.03);
  });
});
