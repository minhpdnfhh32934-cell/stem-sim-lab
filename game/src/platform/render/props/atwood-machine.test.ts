import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { ATWOOD_PROPS, PAD_LAYOUT } from './atwood-machine';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the Atwood machine's pieces against their items — each drawn by its own prop, inside
// its box, a handful of parts within a triangle budget; the face a student works at +z.

const ITEMS: Record<string, string> = {
  'atwood-pulley': 'atwood-pulley',
  'atwood-string': 'atwood-string',
  'atwood-masses-100': 'atwood-masses',
  'atwood-masses-150': 'atwood-masses',
  'atwood-masses-200': 'atwood-masses',
  'atwood-rider-5': 'atwood-rider',
  'atwood-rider-10': 'atwood-rider',
  'atwood-rider-20': 'atwood-rider',
  'atwood-rider-40': 'atwood-rider',
  'atwood-pad': 'atwood-pad',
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

describe('the Atwood machine’s props', () => {
  it('every Atwood prop is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(ATWOOD_PROPS)) expect(used, prop).toContain(prop);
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

  it('scales to another size uniformly, still inside', () => {
    const small = [0.1, 0.03, 0.04];
    expectProp(PROP_BUILDERS['atwood-masses']?.(small) ?? [], 'box', small);
  });
});

describe('fronts and details', () => {
  it('the pulley: the wheel round the axle, the axle’s nut at the front (+z) where the sensor fits', () => {
    const { item, parts } = build('atwood-pulley');
    const [w, , d] = item.visual.size;
    const wheel = finish(parts, 'aluminium');
    // 107 mm across, a V-grooved rim 8 mm thick: it fits the 0.13 m box with its bracket above.
    expect(wheel.max.x - wheel.min.x).toBeGreaterThan(0.1);
    expect(wheel.max.x - wheel.min.x).toBeLessThan(w);
    expect(wheel.max.z - wheel.min.z).toBeCloseTo(0.008, 4);
    const steel = finish(parts, 'steel');
    expect(steel.max.z).toBeGreaterThan(d / 2 - 0.001); // the front nut
    expect(steel.min.z).toBeLessThan(-d / 2 + 0.001); // the back nut
  });

  it('the pair: the right-hand mass (+x) carries the card, the peg and the screw; labels at the front', () => {
    for (const [id, grams] of [
      ['atwood-masses-100', 100],
      ['atwood-masses-150', 150],
      ['atwood-masses-200', 200],
    ] as const) {
      const { item, parts } = build(id);
      const [, h, d] = item.visual.size;
      const trim = finish(parts, 'trim');
      // The 2 cm card is on the right, reaching past the right mass's flank, 2 cm tall at the floor.
      expect(trim.max.x).toBeGreaterThan(0.047);
      expect(trim.min.y).toBeCloseTo(-h / 2, 4);
      // The label tab and its figures stand at the front.
      const tab = finish(parts, 'seat-white');
      expect(tab.max.z).toBeGreaterThan(0.0175);
      expect(tab.max.z).toBeLessThanOrEqual(d / 2);
      // The peg for the rider reaches the floor under the right-hand mass only.
      const steel = finish(parts, 'steel');
      expect(steel.min.y).toBeCloseTo(-h / 2, 4);
      // The pair's height follows its mass (40, 55, 70 mm: 100, 150, 200 g).
      expect(h).toBeCloseTo(0.04 + ((grams - 100) / 50) * 0.015, 6);
    }
  });

  it('the riders: a flat disc as thick as its mass, slotted towards the front', () => {
    for (const [id, t] of [
      ['atwood-rider-5', 0.003],
      ['atwood-rider-10', 0.005],
      ['atwood-rider-20', 0.009],
      ['atwood-rider-40', 0.017],
    ] as const) {
      const { parts } = build(id);
      const body = finish(parts, 'body');
      expect(body.max.y - body.min.y).toBeCloseTo(t - 0.0006, 5);
      expect(body.max.x - body.min.x).toBeGreaterThan(0.042);
      // Engraved on top, a hair above the disc.
      expect(finish(parts, 'trim').max.y).toBeCloseTo(t / 2, 5);
    }
  });

  it('the pad: the rubber top at the landing height, the gate’s beam 5 cm above it, LED at the front', () => {
    const { item, parts } = build('atwood-pad');
    const [, , d] = item.visual.size;
    const rubber = finish(parts, 'rubber');
    expect(rubber.max.y).toBeCloseTo(PAD_LAYOUT.top, 5);
    // The lenses sit at the beam's height, 5 cm over the pad's top.
    const lens = finish(parts, 'display-dark');
    expect((lens.min.y + lens.max.y) / 2 - PAD_LAYOUT.top).toBeCloseTo(0.05, 4);
    // The two lenses face each other across the gap (one each side in x).
    expect(lens.min.x).toBeLessThan(-0.038);
    expect(lens.max.x).toBeGreaterThan(0.038);
    const led = finish(parts, 'led-red');
    expect(led.max.z).toBeGreaterThan(d / 2 - 0.01);
    // The clamp is at the back, the front open to the student.
    expect(finish(parts, 'steel').min.z).toBeLessThan(-d / 2 + 0.02);
  });
});
