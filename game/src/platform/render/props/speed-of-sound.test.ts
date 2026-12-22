import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { SPEED_OF_SOUND_PROPS } from './speed-of-sound';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d (speed-of-sound): the resonance tube against its item — drawn by its own prop, inside
// its box, a handful of parts, within a triangle budget; its foot at −x.

// The rule, the forks and the microphone are shared kit, drawn by mech-a's metre-rule and
// sound-frequency's tuning forks and bench-microphone (tested with those batches).
const ITEMS: Record<string, string> = {
  'resonance-tube': 'resonance-tube',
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

describe('the resonance tube’s pieces’ props', () => {
  it('every prop is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(SPEED_OF_SOUND_PROPS)) expect(used, prop).toContain(prop);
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

  it('the tube: glass the box’s length, its stopper and hose at the foot (−x)', () => {
    const { item, parts } = build('resonance-tube');
    const [w] = item.visual.size;
    const glass = finish(parts, 'glass');
    expect(glass.max.x - glass.min.x).toBeGreaterThan(0.8);
    expect(glass.max.x - glass.min.x).toBeLessThanOrEqual(w);
    const rubber = finish(parts, 'rubber');
    expect(rubber.min.x).toBeLessThan(-0.39);
    expect(rubber.max.x).toBeLessThan(-0.37);
  });
});
