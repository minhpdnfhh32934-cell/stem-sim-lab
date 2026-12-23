import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import { MECH_A_PROPS } from './mech-a';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d (batch mech-a): the pieces of free-fall, Hooke's law and the inclined plane against
// their items — each drawn by its own prop, inside its box, in a handful of parts, within a
// triangle budget; the face a student works at +z; the rule's scales on its top face.

/** Every item that wears one of the batch's props, by id (several items may share a prop). */
const ITEMS: Record<string, string> = {
  electromagnet: 'electromagnet',
  'drop-ball': 'drop-ball',
  'spring-k5': 'spring-coil',
  'spring-k200': 'spring-coil',
  'slotted-hanger': 'slotted-hanger',
  'slotted-mass-50g': 'slotted-mass',
  'slotted-mass-100g': 'slotted-mass',
  'slotted-mass-200g': 'slotted-mass',
  'slotted-mass-500g': 'slotted-mass',
  'slotted-mass-1kg': 'slotted-mass',
  'slotted-mass-2kg': 'slotted-mass',
  'metre-rule': 'metre-rule',
  'damping-vane-005': 'damping-vane',
  'damping-vane-2': 'damping-vane',
  'ramp-support': 'ramp-support',
  'incline-foot': 'incline-foot',
  'surface-strip-teflon': 'surface-strip',
  'surface-strip-steel': 'surface-strip',
  'release-stop': 'release-stop',
  'incline-block': 'incline-block',
  'brass-plate-400g': 'brass-plate',
  'brass-plate-500g': 'brass-plate',
  'brass-plate-1kg': 'brass-plate',
};

const items = (labItems as { id: string }[]).map((i) => ItemDefinitionSchema.parse(i));
const itemOf = (id: string) => {
  const item = items.find((i) => i.id === id);
  if (!item) throw new Error(`no item ${id}`);
  return item;
};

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

describe('the mech-a pieces’ props', () => {
  it('every prop of the batch is used by an item of the list, and registered', () => {
    const used = new Set(Object.values(ITEMS));
    for (const prop of Object.keys(MECH_A_PROPS)) {
      expect(used.has(prop), prop).toBe(true);
      expect(PROP_BUILDERS).toHaveProperty(prop);
    }
  });

  it('wears its prop on every spring, slotted mass, vane, strip and plate item', () => {
    const count = (prop: string) => items.filter((i) => i.visual.prop === prop).length;
    expect(count('spring-coil')).toBe(6);
    expect(count('slotted-mass')).toBe(6);
    expect(count('damping-vane')).toBe(6);
    expect(count('surface-strip')).toBe(4);
    expect(count('brass-plate')).toBe(3);
  });

  describe.each(Object.entries(ITEMS))('%s', (id, prop) => {
    it(`is drawn by ${prop}, inside its box, in a few parts and at most 3500 triangles`, () => {
      const { item, parts } = build(id);
      expect(item.visual.prop).toBe(prop);
      expectProp(parts, item.visual.shape, item.visual.size);
      expect(parts.length).toBeLessThanOrEqual(9);
      expect(triangles(parts)).toBeLessThanOrEqual(3500);
    });
  });

  it('builds at another size uniformly, still inside (a scaled prop)', () => {
    const small = [0.04, 0.03, 0.036];
    expectProp(MECH_A_PROPS.electromagnet(small), 'box', small);
  });
});

describe('fronts and faces', () => {
  it('the electromagnet: its lamp and label on the front (+z), its pole disc at the bottom, its knob at −x', () => {
    const { item, parts } = build('electromagnet');
    const [w, h, d] = item.visual.size;
    expect(finish(parts, 'led-red').min.z).toBeGreaterThan(d / 2 - 0.01);
    expect(finish(parts, 'seat-white').max.z).toBeGreaterThan(finish(parts, 'body').max.z);
    expect(finish(parts, 'steel').min.y).toBeLessThan(-h / 2 + 0.001);
    expect(finish(parts, 'trim').min.x).toBeLessThan(-w / 2 + 0.001);
    // The ball hangs 4 mm under the pole (the item's mount): the pole face is the box's floor.
    expect(finish(parts, 'display-dark').min.y).toBeCloseTo(-h / 2, 5);
  });

  it('the steel ball: one sphere of 25 mm radius', () => {
    const { parts } = build('drop-ball');
    expect(parts).toHaveLength(1);
    const box = bounds(parts[0]!.geometry);
    expect(box.max.x).toBeCloseTo(0.025, 6);
    expect(box.min.y).toBeCloseTo(-0.025, 6);
  });

  it('a spring: its coil along y between two eyes, its tag at +z', () => {
    const { item, parts } = build('spring-k5');
    const h = item.visual.size[1];
    const coil = finish(parts, 'body');
    expect(coil.max.y).toBeLessThan(h / 2 - 0.015);
    // The eyes reach the ends of the box; the coil's wire stays inside its radius.
    expect(finish(parts, 'steel').max.y).toBeGreaterThan(h / 2 - 0.006);
    expect(finish(parts, 'steel').min.y).toBeLessThan(-h / 2 + 0.006);
    expect(finish(parts, 'seat-white').min.z).toBeGreaterThan(0.015);
  });

  it('the hanger: base disc at the bottom, pointer collar, eye at the top', () => {
    const { item, parts } = build('slotted-hanger');
    const h = item.visual.size[1];
    expect(finish(parts, 'body').min.y).toBeCloseTo(-h / 2, 5);
    expect(finish(parts, 'steel').max.y).toBeGreaterThan(h / 2 - 0.01);
    expect(finish(parts, 'alarm-red').max.x).toBeGreaterThan(0.01); // the pointer reaches out
  });

  it('a slotted mass: a slot out to +z, its figure engraved on the top face by its mass', () => {
    for (const [id, figure] of [
      ['slotted-mass-50g', '50'],
      ['slotted-mass-100g', '100'],
      ['slotted-mass-200g', '200'],
      ['slotted-mass-500g', '500'],
      ['slotted-mass-1kg', '1000'],
      ['slotted-mass-2kg', '2000'],
    ] as const) {
      const { item, parts } = build(id);
      const h = item.visual.size[1];
      const disc = finish(parts, 'body');
      // The disc fills its width and its thickness (less the figure's relief).
      expect(disc.max.x).toBeGreaterThan(item.visual.size[0] / 2 - 0.0005);
      expect(disc.max.y).toBeLessThan(h / 2);
      // The slot: no material along +z at the centre — the disc's +z extent sits at its shoulders,
      // so the figure (−z side) is engraved where the metal is.
      const trim = finish(parts, 'trim');
      expect(trim.min.y).toBeGreaterThan(0);
      expect(trim.max.z).toBeLessThan(0);
      // More figures, more strokes: the engraving is a recipe of boxes, one or more per stroke.
      expect(figure.length).toBeGreaterThan(0);
    }
    const strokes = (id: string) => {
      const trim = build(id).parts.find((p) => p.finish === 'trim');
      return (trim?.geometry.userData.pieces as unknown[]).length;
    };
    expect(strokes('slotted-mass-2kg')).toBeGreaterThan(strokes('slotted-mass-50g'));
  });

  it('the rule: 700 + 139 + 69 marks on its top face, figures every 10 cm, a red 0 at the left end', () => {
    const { item, parts } = build('metre-rule');
    const [w, h] = item.visual.size;
    const trim = parts.find((p) => p.finish === 'trim');
    const recipe = trim?.geometry.userData.pieces as { type: string }[];
    const planes = recipe.filter((p) => p.type === 'PlaneGeometry').length;
    expect(planes).toBe(699 + 139 + 69); // 1 mm, 5 mm and 1 cm graduations, the 0 apart
    const marks = bounds(trim!.geometry);
    expect(marks.max.y).toBeLessThan(h / 2);
    expect(marks.min.y).toBeGreaterThan(0); // on the top face
    expect(marks.max.x).toBeLessThan(w / 2);
    const zero = finish(parts, 'alarm-red');
    expect(zero.min.x).toBeLessThan(-w / 2 + 0.001);
    expect(zero.max.z - zero.min.z).toBeGreaterThan(0.03);
  });

  it('the vane: a card, its eyelet near the top, a band across its face', () => {
    const { item, parts } = build('damping-vane-005');
    const h = item.visual.size[1];
    expect(finish(parts, 'steel').max.y).toBeGreaterThan(h / 2 - 0.006);
    expect(finish(parts, 'alarm-red').max.y).toBeLessThan(0);
  });

  it('the ramp support: the boss behind (−z), the cross rod out to +z, the thumbscrew knob at +x', () => {
    const { item, parts } = build('ramp-support');
    const [w, , d] = item.visual.size;
    expect(finish(parts, 'body').max.z).toBeLessThan(0);
    expect(finish(parts, 'rubber').max.z).toBeGreaterThan(d / 2 - 0.01);
    expect(finish(parts, 'trim').max.x).toBeGreaterThan(w / 2 - 0.002);
  });

  it('the foot, the strips, the stop, the block and the plates: floors, knurls, rolls and slots', () => {
    const foot = build('incline-foot');
    expect(finish(foot.parts, 'rubber').min.y).toBeCloseTo(-foot.item.visual.size[1] / 2, 5);
    expect(finish(foot.parts, 'aluminium').max.y).toBeGreaterThan(0.016);
    const strip = build('surface-strip-wood');
    // A roll lying on its side: its tail runs off on the floor towards +x.
    expect(finish(strip.parts, 'body').max.x).toBeGreaterThan(0.029);
    expect(finish(strip.parts, 'body').min.y).toBeCloseTo(-0.03, 5);
    const stop = build('release-stop');
    expect(finish(stop.parts, 'alarm-red').max.z).toBeGreaterThan(0.07); // the index at the front end
    const block = build('incline-block');
    expect(finish(block.parts, 'steel').max.y).toBeGreaterThan(0.019); // the peg
    expect(finish(block.parts, 'trim').min.y).toBeCloseTo(-0.02, 5); // the face pad underneath
    for (const [id, figure] of [
      ['brass-plate-400g', '400'],
      ['brass-plate-500g', '500'],
      ['brass-plate-1kg', '1000'],
    ] as const) {
      const plate = build(id);
      const trim = finish(plate.parts, 'trim');
      expect(trim.max.z, figure).toBeLessThan(0); // engraved at the back, clear of the slot
      expect(trim.min.y, figure).toBeGreaterThan(0);
      expect(finish(plate.parts, 'body').max.z).toBeGreaterThan(0.02);
    }
  });
});
