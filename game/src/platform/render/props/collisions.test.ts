import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { COLLISION_PROPS } from './collisions';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d (collisions): the launcher's spring, the two gliders and the four bumpers against their
// items — each drawn by its own prop, inside its box, a handful of parts, within a triangle budget;
// the working ends where the track's mounts need them.

const ITEMS = [
  'launcher-spring',
  'collision-glider-a',
  'collision-glider-b',
  'bumper-elastic',
  'bumper-spring',
  'bumper-pad',
  'bumper-velcro',
] as const;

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

describe('the collision pieces’ props', () => {
  it('every collision prop is used by an item', () => {
    for (const prop of Object.keys(COLLISION_PROPS)) expect(ITEMS, prop).toContain(prop);
    for (const id of ITEMS) expect(itemOf(id).visual.prop, id).toBe(id);
  });

  describe.each(ITEMS)('%s', (id) => {
    it('is drawn inside its box, in a few parts and at most 3000 triangles', () => {
      const { item, parts } = build(id);
      expectProp(parts, item.visual.shape, item.visual.size);
      expect(parts.length).toBeLessThanOrEqual(8);
      expect(triangles(parts)).toBeLessThanOrEqual(3000);
    });
  });

  it('builds again at another size uniformly, still inside', () => {
    const size = [0.15, 0.045, 0.075];
    expectProp(PROP_BUILDERS['collision-glider-a']?.(size) ?? [], 'box', size);
  });
});

describe('working ends and fronts', () => {
  it('glider A’s bumper holder at its +x end, glider B’s at −x, a rubber stop at the other end', () => {
    for (const [id, sign] of [
      ['collision-glider-a', 1],
      ['collision-glider-b', -1],
    ] as const) {
      const { item, parts } = build(id);
      const w = item.visual.size[0];
      const socket = finish(parts, 'display-dark');
      const rubber = finish(parts, 'rubber');
      expect(sign * ((socket.min.x + socket.max.x) / 2), id).toBeGreaterThan(w / 2 - 0.01);
      expect(-sign * ((rubber.min.x + rubber.max.x) / 2), id).toBeGreaterThan(w / 2 - 0.01);
    }
  });

  it('the gliders’ letter on the front skirt (+z), clear of the deck and the card', () => {
    for (const id of ['collision-glider-a', 'collision-glider-b']) {
      const { item, parts } = build(id);
      const d = item.visual.size[2];
      const letter = finish(parts, 'dial-white');
      expect(letter.min.z, id).toBeGreaterThan(d / 2 - 0.005);
      expect(letter.max.y, id).toBeLessThan(0);
    }
  });

  it('the launcher: its plunger and cap at +x, the speed scale on the front (+z)', () => {
    const { item, parts } = build('launcher-spring');
    const [w, , d] = item.visual.size;
    expect(finish(parts, 'aluminium').max.x).toBeGreaterThan(w / 2 - 0.002);
    expect(finish(parts, 'dial-white').min.z).toBeGreaterThan(0);
    expect(finish(parts, 'dial-white').max.z).toBeLessThan(d / 2);
    expect(finish(parts, 'trim').max.x).toBeLessThan(0.0); // the knob's end behind, at −x
  });

  it('every bumper: its stem at −x (into the holder), its working face at +x', () => {
    for (const id of ['bumper-elastic', 'bumper-spring', 'bumper-pad', 'bumper-velcro']) {
      const { parts } = build(id);
      const stem = finish(parts, 'steel');
      const face = Math.max(...parts.map((p) => bounds(p.geometry).max.x));
      expect(stem.min.x, id).toBeLessThan(-0.012);
      expect(face, id).toBeGreaterThan(stem.max.x);
      expect(face, id).toBeGreaterThan(0.007);
    }
  });
});
