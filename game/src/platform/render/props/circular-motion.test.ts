import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { CIRCULAR_MOTION_PROPS } from './circular-motion';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the whirling bung's pieces against their items — each drawn by its own prop, inside
// its box, a handful of parts, within a triangle budget; the face a student works at +z.

// The stopwatch and the 100 g slotted mass are shared kit: drawn by elec-stopwatch and slotted-mass
// (their tests are in elec.test.ts and mech-a.test.ts); only their info cards are checked here.
const SHARED = ['stopwatch', 'slotted-mass-100g'];

const ITEMS: Record<string, string> = {
  'rubber-bung-30': 'rubber-bung',
  'rubber-bung-40': 'rubber-bung',
  'rubber-bung-50': 'rubber-bung',
  'whirl-string': 'whirl-string',
  'whirl-hanger': 'whirl-hanger',
  'marker-clip': 'marker-clip',
  'overhead-camera': 'overhead-camera',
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

describe('the whirling bung’s props', () => {
  it('every circular-motion prop is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(CIRCULAR_MOTION_PROPS)) expect(used, prop).toContain(prop);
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

  it('the apparatus and every piece have an info card, in English and in Vietnamese', () => {
    const ids = [...Object.keys(ITEMS), ...SHARED, 'whirling-apparatus'];
    for (const id of ids) {
      const info = itemOf(id).info;
      expect(info, id).toBeDefined();
      expect(info?.vi?.what, id).toBeTruthy();
      expect(info?.vi?.does, id).toBeTruthy();
      expect(info?.vi?.use, id).toBeTruthy();
      expect(info?.specs.length, id).toBeGreaterThan(0);
      for (const spec of info?.specs ?? [])
        expect(spec.vi?.value, `${id} ${spec.label}`).toBeTruthy();
    }
  });

  it('the three bungs are told apart by their width, a tapered plug with a dark hole on top', () => {
    const widths = ['rubber-bung-30', 'rubber-bung-40', 'rubber-bung-50'].map((id) => {
      const { item, parts } = build(id);
      const body = finish(parts, 'body');
      expect(body.max.x - body.min.x).toBeCloseTo(item.visual.size[0], 6);
      expect(finish(parts, 'display-dark').max.y).toBeCloseTo(item.visual.size[1] / 2, 6);
      return body.max.x - body.min.x;
    });
    expect(widths[0]).toBeLessThan(widths[1] ?? 0);
    expect(widths[1]).toBeLessThan(widths[2] ?? 0);
  });

  it('the hanger: a flange on the floor, the stem and its eye at the top, on the axis', () => {
    const { item, parts } = build('whirl-hanger');
    const h = item.visual.size[1];
    expect(finish(parts, 'body').min.y).toBeCloseTo(-h / 2, 6);
    const steel = finish(parts, 'steel');
    expect(steel.max.y).toBeGreaterThan(h / 2 - 0.006);
    expect(Math.abs(steel.getCenter(new THREE.Vector3()).x)).toBeLessThan(1e-6);
  });

  it('the camera: its lens on the front face (+z), the clamp at −x', () => {
    const { item, parts } = build('overhead-camera');
    const d = item.visual.size[2];
    expect(finish(parts, 'display-dark').max.z).toBeGreaterThan(d / 2 - 0.002);
    expect(finish(parts, 'aluminium').min.x).toBeLessThan(-0.04);
  });
});
