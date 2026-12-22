import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import { OPTICS_PROPS } from './optics';
import type { MergedPiece, PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the optics pieces against their items — each drawn by its own prop, inside its box,
// a handful of parts, within a triangle budget; the face a student works at +z (the ray box's
// slit, the slide's arrow, the mirror's silver, the lens riders' index and label), the screen's
// white face towards −x, the lens thinner at the longer focal length, the blocks' flat face to
// the back; the disc's marks.

/** item id → [prop, triangle budget] */
const ITEMS: Record<string, readonly [string, number]> = {
  'ray-box': ['optics-ray-box', 3000],
  'refraction-disc': ['optics-disc-refraction', 4500],
  'mirror-disc': ['optics-disc-mirror', 4500],
  'block-water': ['optics-block-water', 3000],
  'block-acrylic': ['optics-block-acrylic', 3000],
  'block-crown': ['optics-block-crown', 3000],
  'block-flint': ['optics-block-flint', 3000],
  'pivot-mirror': ['optics-pivot-mirror', 3000],
  'object-slide': ['optics-object-slide', 3000],
  'lens-f10': ['optics-lens-f10', 3000],
  'lens-f15': ['optics-lens-f15', 3000],
  'lens-f20': ['optics-lens-f20', 3000],
  'lens-screen': ['optics-lens-screen', 3000],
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

describe('the optics pieces’ props', () => {
  it('every optics prop is used by an item, and every item names one', () => {
    const used = Object.values(ITEMS).map(([prop]) => prop);
    for (const prop of Object.keys(OPTICS_PROPS)) expect(used, prop).toContain(prop);
    for (const [id, [prop]] of Object.entries(ITEMS)) expect(itemOf(id).visual.prop, id).toBe(prop);
  });

  describe.each(Object.entries(ITEMS))('%s', (id, [prop, budget]) => {
    it(`is drawn by ${prop}, inside its box, in a few parts and at most ${budget} triangles`, () => {
      const { item, parts } = build(id);
      expectProp(parts, item.visual.shape, item.visual.size);
      expect(parts.length).toBeLessThanOrEqual(8);
      expect(triangles(parts)).toBeLessThanOrEqual(budget);
      expect(triangles(parts)).toBeGreaterThan(100); // a detailed model, not a box
    });
  });

  it('builds once per size in the cache and scales to another size uniformly, still inside', () => {
    const small = [0.04, 0.025, 0.02];
    expectProp(PROP_BUILDERS['optics-ray-box']?.(small) ?? [], 'box', small);
  });
});

describe('the ray box', () => {
  it('has its slit and red filter on the front face (+z) and its knob on the +x side', () => {
    const { item, parts } = build('ray-box');
    const [w, , d] = item.visual.size;
    const red = finish(parts, 'alarm-red');
    expect(red.max.z).toBeGreaterThan(d / 2 - 0.004);
    expect(red.max.y - red.min.y).toBeGreaterThan(0.02); // a slit 2 cm tall
    expect(red.max.x - red.min.x).toBeLessThan(0.004); // and narrow
    expect(finish(parts, 'steel').max.x).toBeGreaterThan(w / 2 - 0.001); // the stop's knob
    expect(finish(parts, 'body').min.y).toBeGreaterThan(-item.visual.size[1] / 2 - 1e-9);
    expect(parts.find((p) => p.finish === 'rubber')).toBeDefined(); // on four feet
  });
});

describe('the discs', () => {
  it('lie flat as a 26 cm disc with a tick every 5° (long every 10°), the normal and the dashed line', () => {
    for (const id of ['refraction-disc', 'mirror-disc']) {
      const { item, parts } = build(id);
      const body = finish(parts, 'body');
      expect(body.max.x - body.min.x).toBeCloseTo(0.26, 3);
      expect(body.max.y).toBeLessThanOrEqual(item.visual.size[1] / 2);
      const recipe = parts.find((p) => p.finish === 'trim')?.geometry.userData
        .pieces as MergedPiece[];
      const lengths = recipe
        .filter((p) => p.type === 'BoxGeometry')
        .map((p) => Number(p.parameters?.depth));
      const count = (z: number) => lengths.filter((l) => Math.abs(l - z) < 1e-9).length;
      expect(count(0.012), id).toBe(36); // long ticks every 10°
      expect(count(0.006), id).toBe(36); // short ticks every 5° between
    }
  });

  it('the refraction disc prints the block’s outline, the mirror disc the pointer’s scale ring', () => {
    const outline = finish(build('refraction-disc').parts, 'aluminium');
    const ring = finish(build('mirror-disc').parts, 'aluminium');
    // The block's half circle (radius 0.05) lies on the front side of the dashed line; the ring (0.03)
    // is all round the centre.
    expect(outline.max.z).toBeGreaterThan(0.045);
    expect(ring.min.z).toBeLessThan(-0.029);
    expect(ring.max.z).toBeLessThan(0.04);
  });
});

describe('the blocks', () => {
  it('have their flat face on the back (−z) and their curved face to the front, 10 cm across', () => {
    for (const id of ['block-water', 'block-acrylic', 'block-crown', 'block-flint']) {
      const { parts } = build(id);
      const body = finish(parts, 'body');
      expect(body.max.x - body.min.x).toBeCloseTo(0.1, 3);
      expect(body.min.z).toBeCloseTo(-0.025, 3);
      expect(body.max.z).toBeCloseTo(0.025, 3);
      expect(body.max.y - body.min.y).toBeCloseTo(0.02, 3);
      // The flat face is flat: the back vertices all stand at z = −0.025.
      const position = parts.find((p) => p.finish === 'body')!.geometry.getAttribute('position');
      let backWidth = 0;
      for (let i = 0; i < position.count; i++) {
        if (Math.abs(position.getZ(i) + 0.025) < 1e-6)
          backWidth = Math.max(backWidth, Math.abs(position.getX(i)));
      }
      expect(backWidth).toBeGreaterThan(0.045);
      expect(finish(parts, 'trim').max.y).toBeLessThanOrEqual(0.01 + 1e-9); // the label on top
    }
  });

  it('the water cell has water in its walls; the solid blocks have none', () => {
    const water = build('block-water').parts;
    const inner = finish(water, 'glass');
    const outer = finish(water, 'body');
    expect(inner.max.x).toBeLessThan(outer.max.x);
    expect(inner.max.y).toBeLessThan(outer.max.y); // below the rim
    expect(inner.min.y).toBeGreaterThan(outer.min.y);
    expect(build('block-crown').parts.find((p) => p.finish === 'glass')).toBeUndefined();
  });
});

describe('the mirror and the object', () => {
  it('the plane mirror: glass with its silvered face on the front (+z), a pointer along the normal', () => {
    const { parts } = build('pivot-mirror');
    const glass = finish(parts, 'mirror');
    const silver = finish(parts, 'steel');
    expect(silver.max.z).toBeGreaterThan(glass.max.z); // the silver is the front face
    expect(glass.max.x - glass.min.x).toBeGreaterThan(0.09); // about 10 cm wide
    expect(finish(parts, 'seat-white').max.z).toBeGreaterThan(0.02); // the pointer to the front
    expect(finish(parts, 'body').min.y).toBeCloseTo(-0.0275, 3); // on its turntable
  });

  it('the object slide: the arrow 3 cm tall on its front (+z), foot a quarter of the way up', () => {
    const { item, parts } = build('object-slide');
    const arrow = finish(parts, 'acrylic');
    const slide = finish(parts, 'body');
    expect(arrow.max.y - arrow.min.y).toBeCloseTo(0.03, 3);
    expect(arrow.max.z).toBeGreaterThan(slide.max.z); // proud of the slide's face
    expect(arrow.max.x - arrow.min.x).toBeCloseTo(0.016, 3); // the head, 16 mm across
    expect(slide.max.z).toBeLessThan(item.visual.size[2] / 2);
  });
});

describe('the lenses and the screen', () => {
  it('a lens is thicker at the shorter focal length (R = 2(n − 1)·f), 40 mm across, its axis x', () => {
    const sag = (id: string) => {
      const glass = finish(build(id).parts, 'glass');
      expect(glass.max.y - glass.min.y).toBeCloseTo(0.04, 3);
      expect(glass.max.z - glass.min.z).toBeCloseTo(0.04, 3);
      return glass.max.x - glass.min.x;
    };
    const [t10, t15, t20] = [sag('lens-f10'), sag('lens-f15'), sag('lens-f20')];
    expect(t10).toBeGreaterThan(t15);
    expect(t15).toBeGreaterThan(t20);
    // f = 0.10 m: R = 0.104, sag = R − √(R² − 0.02²) = 1.94 mm a face, 0.0016 m at the edge.
    expect(t10).toBeCloseTo(2 * 0.001941 + 0.0016, 4);
    expect(t20).toBeCloseTo(2 * 0.000963 + 0.0016, 4);
  });

  it('the rider’s red index and label are on its front face (+z) at the lens plane (x = 0)', () => {
    for (const id of ['lens-f10', 'lens-f15', 'lens-f20']) {
      const { item, parts } = build(id);
      const index = finish(parts, 'alarm-red');
      expect(index.max.z).toBeGreaterThan(item.visual.size[2] / 2 - 0.004);
      expect((index.max.x + index.min.x) / 2).toBeCloseTo(0, 6);
      const lensCentre = finish(parts, 'glass').getCenter(new THREE.Vector3());
      expect(lensCentre.x).toBeCloseTo(0, 6); // the lens centred on the index's plane
      expect(finish(parts, 'dial-white').max.z).toBeGreaterThan(item.visual.size[2] / 2 - 0.004);
      // The ring holds the lens: its top is a ring radius (22 mm) and its tube (2.5 mm) above
      // the lens's centre.
      expect(finish(parts, 'trim').max.y - lensCentre.y).toBeCloseTo(0.022 + 0.0025, 4);
    }
  });

  it('the screen: its white card faces −x (the lens), its red index in the card’s plane', () => {
    const { item, parts } = build('lens-screen');
    const card = finish(parts, 'seat-white');
    const frame = finish(parts, 'trim');
    expect(card.min.x).toBeGreaterThan(frame.min.x); // the frame’s lip stands proud of the card
    expect(card.max.x - card.min.x).toBeLessThan(0.003); // a thin card
    expect(card.max.z - card.min.z).toBeCloseTo(0.126, 3); // 12.6 cm of white in a 15 cm frame
    expect(frame.max.z - frame.min.z).toBeCloseTo(0.15, 3);
    const index = finish(parts, 'alarm-red');
    expect(index.min.x).toBeCloseTo(card.min.x - 0.0007 + 0.0005 - 0.0005, 3);
    expect(item.visual.size[1] / 2).toBeGreaterThanOrEqual(frame.max.y);
  });
});
