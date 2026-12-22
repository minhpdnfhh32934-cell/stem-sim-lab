import { describe, expect, it } from 'vitest';
import items from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { PROP_BUILDERS } from './index';
import { reagentCabinetLayout } from './reagent';
import { deepShelfLayout, longRackLayout } from './storage';
import { expectProp } from './testing';

// The Physics hall's glass-fronted cabinet (Phase N2): its parts fit the item's box, and its item's
// `hinged` data is the layout it is drawn from (what physics collides with, what the stock stands
// on and what is seen are the same boxes).

const item = ItemDefinitionSchema.parse(
  (items as { id: string }[]).find((i) => i.id === 'phys-glass-cabinet'),
);
const size = item.visual.size;
const parts = PROP_BUILDERS['glass-cabinet']!(size);
const layout = reagentCabinetLayout(size);
const near = (a: readonly number[], b: readonly number[]) =>
  a.every((v, i) => Math.abs(v - (b[i] ?? NaN)) < 1e-3);

describe('the glass-fronted cabinet', () => {
  it('fits its box, one geometry per finish and leaf, normals and indices sound', () => {
    expectProp(parts, 'box', size);
  });

  it('draws a clear pane in each of its two leaves', () => {
    const panes = parts.filter((p) => p.finish === 'pane-glass');
    expect(panes).toHaveLength(2);
    expect(new Set(panes.map((p) => p.hinge)).size).toBe(2);
  });

  it('is hinged and built as its layout says', () => {
    const hinged = item.hinged!;
    expect(hinged.leaves).toHaveLength(layout.leaves.length);
    hinged.leaves.forEach((leaf, i) => {
      const own = layout.leaves[i]!;
      expect(near(leaf.center, own.center) && near(leaf.size, own.size)).toBe(true);
      expect(near(leaf.hinge, own.hinge)).toBe(true);
      expect(leaf.opens).toBe(own.opens);
    });
    expect(hinged.carcass).toHaveLength(layout.carcass.length);
    hinged.carcass.forEach((box, i) => {
      const own = layout.carcass[i]!;
      expect(near(box.center, own.center) && near(box.size, own.size)).toBe(true);
    });
  });
});

// Phase N7a: the long-item rack and the deep shelves — what is drawn, what physics collides with and
// what the stock lies on are the same boxes (each item's `colliders` is its layout).
describe.each([
  ['long-rack', 'long-rack', longRackLayout],
  ['deep-shelf', 'deep-shelf', deepShelfLayout],
] as const)('the %s', (itemId, prop, layoutOf) => {
  const store = ItemDefinitionSchema.parse(
    (items as { id: string }[]).find((i) => i.id === itemId),
  );
  const drawn = PROP_BUILDERS[prop]!(store.visual.size);

  it('fits its box, one geometry per finish, normals and indices sound', () => {
    expectProp(drawn, 'box', store.visual.size);
  });

  it('collides with and stocks on the boxes it is drawn from', () => {
    const layout = layoutOf(store.visual.size);
    expect(store.storage).toBe(itemId === 'long-rack' ? 'rack' : 'deep');
    expect(store.colliders).toHaveLength(layout.length);
    store.colliders!.forEach((box, i) => {
      const own = layout[i]!;
      expect(near(box.center, own.center) && near(box.size, own.size), `box ${i}`).toBe(true);
    });
  });
});
