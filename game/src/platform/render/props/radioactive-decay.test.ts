import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { RADIOACTIVE_DECAY_PROPS } from './radioactive-decay';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the radioactive-decay pieces against their items — each drawn by its own prop, inside
// its box, a handful of parts, within a triangle budget; the working face where the bench and the
// fit rules expect it (the tube's window at +y, the counter's face at +z, the generator's label at
// +x, the tongs' jaws at +x).

const ITEMS: Record<string, string> = {
  'gm-tube': 'gm-tube',
  'scaler-counter': 'scaler-counter',
  'pa-generator': 'pa-generator',
  'source-tongs': 'source-tongs',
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

describe('the radioactive decay pieces’ props', () => {
  it('every prop is used by an item and registered', () => {
    for (const prop of Object.keys(RADIOACTIVE_DECAY_PROPS)) {
      expect(Object.values(ITEMS), prop).toContain(prop);
      expect(PROP_BUILDERS[prop as keyof typeof PROP_BUILDERS], prop).toBeDefined();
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

  it('scales to another size uniformly, still inside', () => {
    const small = [0.12, 0.07, 0.09];
    expectProp(PROP_BUILDERS['scaler-counter']?.(small) ?? [], 'box', small);
  });
});

describe('working faces', () => {
  it('the tube: its window and rim at the +y end, its connector at −y', () => {
    const { item, parts } = build('gm-tube');
    const h = item.visual.size[1];
    expect(finish(parts, 'acrylic').min.y).toBeGreaterThan(h / 2 - 0.01);
    expect(finish(parts, 'brass').min.y).toBeLessThan(-h / 2 + 0.002); // the connector's pin
    expect(finish(parts, 'trim').max.y).toBeLessThan(0); // the cap
  });

  it('the counter: display, lamp, knob and sockets on the +z face, in front of its case', () => {
    const { item, parts } = build('scaler-counter');
    const d = item.visual.size[2];
    const body = finish(parts, 'body');
    for (const name of ['display-dark', 'led-red', 'dial-white', 'alarm-red'] as const) {
      expect(finish(parts, name).min.z, name).toBeGreaterThan(0.04);
    }
    expect(finish(parts, 'steel').max.z).toBeGreaterThan(body.max.z);
    expect(finish(parts, 'trim').max.z).toBeGreaterThan(d / 2 - 0.01); // the knob's skirt
    // four rubber feet on the floor
    expect(finish(parts, 'rubber').min.y).toBeCloseTo(-0.045, 5);
  });

  it('the generator: its radiation trefoil on the +x side only (the open side towards the tube)', () => {
    const { parts } = build('pa-generator');
    const trefoil = finish(parts, 'trim');
    expect(trefoil.min.x).toBeGreaterThan(0.005);
    expect(trefoil.max.x).toBeGreaterThan(0.013);
    // the bottle is glass round amber liquid
    expect(finish(parts, 'reagent-amber').max.y).toBeLessThan(finish(parts, 'glass').max.y);
  });

  it('the tongs: hinged at −x (the pivot), the rubber jaws at +x, along the box’s length', () => {
    const { item, parts } = build('source-tongs');
    const w = item.visual.size[0];
    expect(finish(parts, 'brass').getCenter(new THREE.Vector3()).x).toBeLessThan(-0.05);
    const jaws = finish(parts, 'rubber');
    expect(jaws.getCenter(new THREE.Vector3()).x).toBeGreaterThan(0.08);
    expect(finish(parts, 'body').max.x - finish(parts, 'body').min.x).toBeGreaterThan(w * 0.9);
  });
});
