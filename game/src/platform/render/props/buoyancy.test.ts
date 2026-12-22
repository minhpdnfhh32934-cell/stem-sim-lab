import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { BUOYANCY_PROPS } from './buoyancy';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the density-and-buoyancy rig's pieces against their items — each drawn by its own
// prop, inside its box, a handful of parts, within a triangle budget; the face a student reads at
// +z (the cube's engraved edge, the sensor's LCD, the logger's display and knob).

const THREE_VECTOR = THREE.Vector3;
const CUBES = [
  'cube-pp-20',
  'cube-pp-30',
  'cube-pp-40',
  'cube-nylon-20',
  'cube-nylon-30',
  'cube-nylon-40',
  'cube-al-20',
  'cube-al-30',
  'cube-al-40',
  'cube-cu-20',
  'cube-cu-30',
  'cube-cu-40',
];
// The data logger is shared kit, drawn by elec-data-logger (tested in elec.test.ts).
const ITEMS: Record<string, string> = {
  ...Object.fromEntries(CUBES.map((id) => [id, 'buoyancy-cube'])),
  'force-sensor': 'force-sensor',
  'bottle-ethanol': 'liquid-bottle',
  'bottle-water': 'liquid-bottle',
  'bottle-sea-water': 'liquid-bottle',
  'bottle-salt-water': 'liquid-bottle',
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

describe('the buoyancy pieces’ props', () => {
  it('every buoyancy prop is used by an item', () => {
    for (const prop of Object.keys(BUOYANCY_PROPS))
      expect(Object.values(ITEMS), prop).toContain(prop);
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

  it('the item keeps its own colour on the cube’s body and the bottle’s label', () => {
    for (const id of [...CUBES, 'bottle-water']) {
      const { parts } = build(id);
      expect(
        parts.filter((p) => p.finish === 'body'),
        id,
      ).toHaveLength(1);
    }
  });
});

describe('fronts (+z: the face a student reads)', () => {
  it('a cube: its edge engraved flush on the front, its threaded hole in the top face', () => {
    for (const id of ['cube-pp-20', 'cube-cu-40']) {
      const { item, parts } = build(id);
      const [e] = item.visual.size;
      const body = finish(parts, 'body');
      const figures = finish(parts, 'trim');
      // On the front face, proud of the body, inside the box.
      expect(figures.max.z, id).toBeCloseTo(e / 2, 5);
      expect(figures.min.z, id).toBeGreaterThan(body.max.z - 0.001);
      expect(figures.getCenter(new THREE_VECTOR()).y, id).toBeLessThan(0.0001);
      // The bore and its ring are in the top face (y = e/2 at most), centred.
      const bore = finish(parts, 'display-dark');
      expect(bore.max.y, id).toBeCloseTo(e / 2, 5);
      expect(Math.abs(bore.getCenter(new THREE_VECTOR()).x), id).toBeLessThan(1e-6);
    }
  });

  it('engraves a different figure for each edge: 20, 30 and 40 mm', () => {
    const width = (id: string) => finish(build(id).parts, 'trim').getSize(new THREE_VECTOR()).x;
    // "20" and "40" are two figures of the same pitch, the same height scale as the cube.
    expect(width('cube-pp-40') / width('cube-pp-20')).toBeCloseTo(2, 1);
  });

  it('the force sensor: LCD and buttons on the front, rod and hook’s eye below, stud on top', () => {
    const { item, parts } = build('force-sensor');
    const [w, h, d] = item.visual.size;
    const body = finish(parts, 'body');
    const lcd = finish(parts, 'led-red');
    expect(lcd.min.z).toBeGreaterThan(body.max.z - 0.0001);
    expect(finish(parts, 'trim').max.z).toBeGreaterThan(body.max.z);
    const steel = finish(parts, 'steel');
    expect(steel.min.y).toBeLessThan(-h / 2 + 0.005); // the hook's eye at the foot
    expect(steel.max.y).toBeCloseTo(h / 2, 5); // the stud for the carriage
    // The lead's socket on the left end, inside the box.
    expect(steel.min.x).toBeLessThan(-w / 2 + 0.0075);
    expect(steel.max.z).toBeLessThan(d / 2);
  });

  it('the bottle: a clear glass shell holding liquid, a label band, a cap on its neck', () => {
    const { item, parts } = build('bottle-water');
    const [, h] = item.visual.size;
    const glass = finish(parts, 'glass');
    const liquid = finish(parts, 'acrylic');
    expect(liquid.max.x).toBeLessThan(glass.max.x); // inside the glass
    expect(liquid.max.y).toBeLessThan(glass.max.y);
    expect(parts.find((p) => p.finish === 'glass')?.casts).toBe(false);
    expect(parts.find((p) => p.finish === 'acrylic')?.casts).toBe(false);
    const cap = finish(parts, 'sign-blue');
    expect(cap.max.y).toBeCloseTo(h / 2, 5);
    expect(cap.max.x).toBeLessThan(glass.max.x * 0.6); // narrower than the body: on the neck
    expect(finish(parts, 'body').max.y).toBeLessThan(liquid.max.y); // the label below the fill
  });
});
