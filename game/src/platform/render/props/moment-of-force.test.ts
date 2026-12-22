import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import {
  BAR_SIZE,
  HANGER_LAYOUT,
  HANGER_SIZE,
  MASS_SIZE,
  MOMENT_PROPS,
  NUT_SIZE,
} from './moment-of-force';
import { PROP_BUILDERS } from './index';
import type { MergedPiece, PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the lever balance's pieces against their items — each drawn by its own prop, inside
// its box, a handful of parts, within a triangle budget; the numbers a student reads on the bar's
// front (+z); the hanger's hook and the slotted masses' stack where the item's mounts put them.

// The 50 g slotted mass is shared kit, drawn by mech-a's slotted-mass (tested in mech-a.test.ts);
// its box is still checked against MASS_SIZE, at which the lever rig draws its stacked masses.
const ITEMS: Record<string, string> = {
  'lever-bar': 'lever-bar',
  'lever-nut': 'lever-nut',
  'lever-hanger': 'lever-hanger',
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

describe('the lever balance’s pieces’ props', () => {
  it('every prop of the batch is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(MOMENT_PROPS)) expect(used, prop).toContain(prop);
  });

  it('the models are designed at their items’ boxes', () => {
    for (const [id, size] of [
      ['lever-bar', BAR_SIZE],
      ['lever-nut', NUT_SIZE],
      ['lever-hanger', HANGER_SIZE],
      ['slotted-mass-50g', MASS_SIZE],
    ] as const) {
      expect([...itemOf(id).visual.size], id).toEqual([...size]);
    }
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

describe('fronts and details', () => {
  it('the bar: numbered holes and the red middle line on its front, the thread at its right end', () => {
    const { item, parts } = build('lever-bar');
    const [, , d] = item.visual.size;
    const marks = finish(parts, 'trim');
    expect(marks.max.z).toBeGreaterThan(d / 2 - 0.0006);
    const red = finish(parts, 'alarm-red');
    expect(red.getCenter(marks.min.clone()).x).toBeCloseTo(0, 6);
    expect(red.min.z).toBeGreaterThan(0);
    // 12 holes × both faces, the bushes' bores, the numbers and the ticks: many small pieces.
    const trim = parts.find((p) => p.finish === 'trim');
    expect((trim?.geometry.userData.pieces as MergedPiece[]).length).toBeGreaterThan(40);
    // The thread's rings reach the bar's right end and none the left.
    const steel = finish(parts, 'steel');
    expect(steel.max.x).toBeGreaterThan(0.3);
    expect(steel.min.x).toBeGreaterThan(-0.3);
  });

  it('the nut: a hex body with its bore dark on both faces, brass bearing faces', () => {
    const { parts } = build('lever-nut');
    const body = finish(parts, 'body');
    expect(body.max.y - body.min.y).toBeGreaterThan(0.015);
    expect(finish(parts, 'brass').max.y).toBeCloseTo(0.008, 6);
    expect(finish(parts, 'display-dark').min.y).toBeLessThan(-0.0075);
  });

  it('the hanger: its hook at the top (where the bar’s hole takes it), its flange at the foot', () => {
    const { item, parts } = build('lever-hanger');
    const h = item.visual.size[1];
    // (the ring's gap is at its top: its horns reach a little short of the closed ring's top.)
    expect(finish(parts, 'steel').max.y).toBeLessThanOrEqual(HANGER_LAYOUT.hookTop + 1e-6);
    expect(finish(parts, 'steel').max.y).toBeGreaterThan(0.032);
    expect(finish(parts, 'body').min.y).toBeCloseTo(-h / 2, 6);
    // The hook is an open ring in the y–z plane: thin across x, so it goes through the hole.
    const hook = finish(parts, 'steel');
    expect(hook.max.x - hook.min.x).toBeLessThan(0.005);
    // The masses stack on the flange where the item's mounts say: its first mount, 3 mm into
    // the stem's lowest turn (mount mass-1 at y −0.028).
    const first = item.mounts?.find((m) => m.id === 'mass-1');
    expect(first?.at[1]).toBeCloseTo(-0.028, 6);
    expect(HANGER_LAYOUT.firstMass).toBeCloseTo(-0.0282, 6);
  });
});
