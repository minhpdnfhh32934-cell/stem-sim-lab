import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import { MECHANICAL_ENERGY_PROPS } from './mechanical-energy';
import type { MergedPiece, PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d (mechanical-energy): the energy track's cart, steel bar and card sails against their
// items — each drawn by its own prop, inside its box, a few parts, within a triangle budget; the
// cart on four wheels standing on the box's floor with its 0.025 m flag in the middle, its label
// at the front (+z); the bar's stamp on top; the sails' printing on their +x face.

const ITEMS: Record<string, string> = {
  'energy-cart': 'energy-cart',
  'mass-bar': 'steel-bar',
  'card-sail-10': 'card-sail',
  'card-sail-15': 'card-sail',
  'card-sail-20': 'card-sail',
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
  return found;
};

describe('the energy track’s props', () => {
  it('every prop of the file is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(MECHANICAL_ENERGY_PROPS)) expect(used, prop).toContain(prop);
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

  it('the cart: four tyres on the floor, the 0.025 m flag in the middle above the body, a label at the front', () => {
    const { item, parts } = build('energy-cart');
    const [w, h, d] = item.visual.size;
    const tyres = finish(parts, 'rubber');
    expect((tyres.geometry.userData.pieces as MergedPiece[]).length).toBe(4);
    const tyreBox = bounds(tyres.geometry);
    expect(tyreBox.min.y).toBeCloseTo(-h / 2, 7); // the wheels stand on the floor
    // Two wheels either side along the track, one each side in z.
    expect(tyreBox.min.x).toBeLessThan(-0.04);
    expect(tyreBox.max.x).toBeGreaterThan(0.04);
    expect(tyreBox.min.z).toBeLessThan(-0.04);
    expect(tyreBox.max.z).toBeGreaterThan(0.04);
    const flag = bounds(finish(parts, 'trim').geometry);
    expect(flag.max.x - flag.min.x).toBeCloseTo(0.025, 7);
    expect((flag.max.x + flag.min.x) / 2).toBeCloseTo(0, 7);
    const body = bounds(finish(parts, 'body').geometry);
    expect(flag.min.y).toBeGreaterThanOrEqual(body.max.y - 1e-7); // standing on the body
    expect(flag.max.y).toBeLessThanOrEqual(h / 2 + 1e-7);
    expect(body.max.x - body.min.x).toBeCloseTo(w, 7);
    expect(body.max.z - body.min.z).toBeLessThan(d);
    // The label: its text on the front side (+z), proud of the plate.
    const text = bounds(finish(parts, 'display-dark').geometry);
    expect(text.min.z).toBeGreaterThan(body.max.z);
    expect(text.max.z).toBeLessThanOrEqual(d / 2);
  });

  it('the bar: its stamp stands on top, inside the box, and reads from the front', () => {
    const { item, parts } = build('mass-bar');
    const [, h] = item.visual.size;
    const stamp = bounds(finish(parts, 'trim').geometry);
    expect(stamp.max.y).toBeCloseTo(h / 2, 7);
    expect(stamp.min.y).toBeGreaterThan(h / 2 - 0.001);
    const body = bounds(finish(parts, 'body').geometry);
    expect(body.min.y).toBeCloseTo(-h / 2, 7);
    expect(body.max.y).toBeCloseTo(stamp.min.y, 7); // the stamp sits on the bar
  });

  it('the card sails: printed on the +x face, a steel clip at the foot, the card the size of its box', () => {
    for (const id of ['card-sail-10', 'card-sail-15', 'card-sail-20']) {
      const { item, parts } = build(id);
      const [t, h, d] = item.visual.size;
      const printing = bounds(finish(parts, 'trim').geometry);
      expect(printing.min.x, id).toBeGreaterThan(0);
      expect(printing.max.x, id).toBeLessThanOrEqual(t / 2);
      const clip = bounds(finish(parts, 'steel').geometry);
      expect(clip.max.y, id).toBeLessThan(-h / 2 + 0.02);
      const card = bounds(finish(parts, 'body').geometry);
      expect(card.max.y - card.min.y, id).toBeCloseTo(h, 7);
      expect(card.max.z - card.min.z, id).toBeCloseTo(d, 7);
    }
  });
});
