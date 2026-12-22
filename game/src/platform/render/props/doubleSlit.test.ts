import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { DOUBLE_SLIT_PROPS } from './doubleSlit';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the double-slit pieces against their items — each drawn by its own prop, inside its
// box, a handful of parts, within a triangle budget; the aperture, the white face and the sensor's
// window where the beam is (+x, −x), what a student works at on +z.

const ITEMS: Record<string, string> = {
  'laser-red': 'laser-module',
  'laser-green': 'laser-module',
  'slits-02': 'slit-card',
  'slits-03': 'slit-card',
  'slits-05': 'slit-card',
  'fringe-screen': 'fringe-screen',
  'screen-ruler': 'screen-ruler',
  'light-sensor': 'light-sensor',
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

describe('the double-slit pieces’ props', () => {
  it('every prop of this batch is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(DOUBLE_SLIT_PROPS)) expect(used, prop).toContain(prop);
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
    const small = [0.1, 0.05, 0.03];
    expectProp(PROP_BUILDERS['laser-module']?.(small) ?? [], 'box', small);
  });
});

describe('fronts and working ends', () => {
  it('the laser: aperture at the +x end, switch, LED and label towards the student (+z)', () => {
    const { item, parts } = build('laser-red');
    const [w, , d] = item.visual.size;
    expect(finish(parts, 'display-dark').max.x).toBeGreaterThan(w / 2 - 0.004);
    expect(finish(parts, 'steel').max.x).toBeGreaterThan(w / 2 - 0.006);
    expect(finish(parts, 'led-red').max.z).toBeGreaterThan(0.015);
    expect(finish(parts, 'dial-white').max.z).toBeGreaterThan(0.015);
    expect(finish(parts, 'rubber').max.z).toBeGreaterThan(d / 2 - 0.002); // the clamp screw's head
    // The barrel is on the beam's height, above the clamp base.
    expect(finish(parts, 'body').min.y).toBeGreaterThan(finish(parts, 'aluminium').max.y);
  });

  it('the slit card: a thin card across the beam, the pair of slits in the middle, tick marks in front', () => {
    const { item, parts } = build('slits-03');
    const card = finish(parts, 'body');
    expect(card.max.x - card.min.x).toBeLessThan(0.006); // thin along the beam
    expect(card.max.z - card.min.z).toBeGreaterThan(0.06);
    const slitsBounds = finish(parts, 'dial-white');
    expect(slitsBounds.min.z).toBeLessThan(-0.0015);
    expect(slitsBounds.max.z).toBeGreaterThan(0.0015);
    expect(finish(parts, 'display-dark').max.z).toBeGreaterThan(item.visual.size[2] / 2 - 0.02);
    // The top of the card is the top of its box.
    expect(card.max.y).toBeCloseTo(item.visual.size[1] / 2, 4);
  });

  it('the screen: its white face on the laser’s side (−x) of the carriage, a ruler’s height above the beam', () => {
    const { parts } = build('fringe-screen');
    const face = finish(parts, 'body');
    const carriage = finish(parts, 'aluminium');
    expect(face.max.x - face.min.x).toBeLessThan(0.01);
    expect(face.max.z - face.min.z).toBeGreaterThan(0.2);
    expect(face.min.y).toBeGreaterThan(carriage.min.y);
    // The carriage's thumbscrew heads (rubber) stand out towards the student.
    expect(finish(parts, 'rubber').max.z).toBeGreaterThan(0.03);
  });

  it('the ruler: a 0.3 m strip with marks on both edges and figures', () => {
    const { item, parts } = build('screen-ruler');
    const strip = finish(parts, 'acrylic');
    expect(strip.max.x - strip.min.x).toBeCloseTo(0.3, 6);
    const marks = finish(parts, 'display-dark');
    expect(marks.min.x).toBeGreaterThan(-0.1505);
    expect(marks.max.x).toBeLessThan(0.1505);
    expect(marks.max.y).toBeLessThanOrEqual(item.visual.size[1] / 2 + 1e-6);
    expect(marks.min.z).toBeLessThan(-0.008);
    expect(marks.max.z).toBeGreaterThan(0.008);
  });

  it('the sensor: its window on the laser’s side (−x), the LED towards the student', () => {
    const { parts } = build('light-sensor');
    expect(finish(parts, 'display-dark').min.x).toBeLessThan(finish(parts, 'body').min.x);
    expect(finish(parts, 'led-red').max.z).toBeGreaterThan(0.015);
  });
});
