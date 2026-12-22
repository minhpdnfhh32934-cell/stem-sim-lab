import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { RIPPLE_PROPS } from './ripple';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the ripple tank's pieces against their items — each drawn by its own prop, inside its
// box, a handful of parts, within a triangle budget; the face a student works at +z.

const ITEMS: Record<string, string> = {
  'ripple-foot': 'ripple-foot',
  'ripple-vibrator': 'ripple-vibrator',
  'dippers-4': 'ripple-dippers-4',
  'dippers-6': 'ripple-dippers-6',
  'dippers-8': 'ripple-dippers-8',
  stroboscope: 'strobe-lamp',
  'tank-ruler': 'tank-ruler',
  'ripple-probe': 'ripple-probe',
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

describe('the ripple tank pieces’ props', () => {
  it('every ripple prop is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(RIPPLE_PROPS)) expect(used, prop).toContain(prop);
  });

  describe.each(Object.entries(ITEMS))('%s', (id, prop) => {
    it(`is drawn by ${prop}, inside its box, in a few parts and at most 3000 triangles`, () => {
      const { item, parts } = build(id);
      expect(item.visual.prop).toBe(prop);
      expectProp(parts, item.visual.shape, item.visual.size);
      expect(parts.length).toBeLessThanOrEqual(9);
      expect(triangles(parts)).toBeLessThanOrEqual(3000);
    });
  });

  it('the dipper bars hold their dippers S1S2 apart, as their labels say', () => {
    for (const [id, d] of [
      ['dippers-4', 0.04],
      ['dippers-6', 0.06],
      ['dippers-8', 0.08],
    ] as const) {
      const { parts } = build(id);
      // The brass collars sit on the dippers: one each side of the middle, d apart.
      const collars = finish(parts, 'brass');
      expect(collars.max.x - collars.min.x, id).toBeCloseTo(d + 2 * 0.0032, 5);
    }
  });

  it('fronts (+z): the vibrator’s knob and lamp, the bar’s label, the lens, the probe’s display', () => {
    for (const [id, part, depthShare] of [
      ['ripple-vibrator', 'aluminium', 0.4],
      ['ripple-vibrator', 'led-red', 0.4],
      ['dippers-6', 'dial-white', 0.3],
      ['stroboscope', 'glow-cool', 0.3],
      ['ripple-probe', 'display-dark', 0.4],
    ] as const) {
      const { item, parts } = build(id);
      const d = item.visual.size[2];
      expect(finish(parts, part).max.z, `${id} ${part}`).toBeGreaterThan(d * depthShare);
      expect(finish(parts, part).min.z, `${id} ${part}`).toBeGreaterThan(-d / 4);
    }
  });

  it('the ruler: its scale along the front edge, 1 mm ticks, a cream plank under it', () => {
    const { item, parts } = build('tank-ruler');
    const [w, , d] = item.visual.size;
    const plank = finish(parts, 'body');
    expect(plank.max.x - plank.min.x).toBeCloseTo(w, 6);
    const ticks = finish(parts, 'trim');
    expect(ticks.max.z).toBeCloseTo(d / 2, 6); // the front edge's ticks reach it
    expect(ticks.min.z).toBeCloseTo(-d / 2, 6); // the back edge's, the other
    // The ticks lie on the plank's top face.
    expect(ticks.min.y).toBeGreaterThanOrEqual(plank.max.y - 1e-6);
    expect(ticks.max.y).toBeLessThanOrEqual(item.visual.size[1] / 2 + 1e-6);
  });

  it('scales to another size uniformly, still inside', () => {
    const small = [0.1, 0.05, 0.04];
    expectProp(PROP_BUILDERS['ripple-vibrator']?.(small) ?? [], 'box', small);
  });
});
