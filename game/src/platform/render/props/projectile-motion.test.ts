import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { PROJECTILE_MOTION_PROPS } from './projectile-motion';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the projectile launcher's tape and camera against their items — each drawn by its
// own prop, inside its box, a handful of parts, within a triangle budget; the working face at +z,
// the tape's hook at −x and its case at +x.

const ITEMS = { 'tape-measure': 'tape-measure', 'video-camera': 'video-camera' } as const;

const itemOf = (id: string) =>
  ItemDefinitionSchema.parse((labItems as { id: string }[]).find((i) => i.id === id));

function build(id: string) {
  const item = itemOf(id);
  const builder = PROP_BUILDERS[item.visual.prop ?? 'column'];
  if (!builder) throw new Error(`no builder for ${id}`);
  return { item, parts: builder(item.visual.size) };
}

const finish = (parts: readonly PropPart[], name: Finish | 'body') => {
  const found = parts.find((p) => p.finish === name);
  if (!found) throw new Error(`no ${name} part`);
  return bounds(found.geometry);
};

describe('the projectile pieces’ props', () => {
  it('every prop of the batch is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(PROJECTILE_MOTION_PROPS)) expect(used, prop).toContain(prop);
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
    const small = [0.06, 0.06, 0.03];
    expectProp(PROP_BUILDERS['tape-measure']?.(small) ?? [], 'box', small);
  });

  it('the tape: its steel hook at the −x end, its case at +x, the figure on the +z face', () => {
    const { item, parts } = build('tape-measure');
    const [w, , d] = item.visual.size;
    const steel = finish(parts, 'steel');
    expect(steel.min.x).toBeLessThan(-w / 2 + 0.003); // the hook's plate
    const body = finish(parts, 'body');
    expect(body.getCenter(new THREE.Vector3()).x).toBeGreaterThan(0);
    expect(body.max.x).toBeGreaterThan(w / 2 - 0.005);
    expect(finish(parts, 'trim').max.z).toBeGreaterThan(d / 2 - 0.002);
    // The ribbon lies on the floor.
    expect(finish(parts, 'dial-white').min.y).toBeLessThan(-item.visual.size[1] / 2 + 0.001);
  });

  it('the camera: its lens (steel ring, glass) at the front +z, on legs that reach the floor', () => {
    const { item, parts } = build('video-camera');
    const [, h, d] = item.visual.size;
    expect(finish(parts, 'glass').max.z).toBeGreaterThan(d / 2 - 0.002);
    expect(finish(parts, 'steel').max.z).toBeGreaterThan(d / 2 - 0.004);
    expect(finish(parts, 'rubber').min.y).toBeLessThan(-h / 2 + 0.001);
    // The camera's body is above its legs' head.
    expect(finish(parts, 'body').max.y).toBeGreaterThan(0.03);
    expect(parts.find((p) => p.finish === 'glass')?.casts).toBe(false); // see-through: no shadow
  });
});
