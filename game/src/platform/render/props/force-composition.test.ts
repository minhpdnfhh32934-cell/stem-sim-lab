import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import {
  BALANCE_SCALE,
  FORCE_PROPS,
  forceRingPieces,
  ringClampPieces,
  springBalancePieces,
} from './force-composition';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { assemble } from './pilot';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the force board's pieces against their items — each drawn by its own prop, inside its
// box, a handful of parts, within a triangle budget; the scale and pointer on the balance's front
// (+z), the scale's divisions as many as its item's resolution says, the zero at its top.

const ITEMS: Record<string, string> = {
  'spring-balance-10n': 'spring-balance',
  'spring-balance-10n-fine': 'spring-balance-fine',
  'spring-balance-10n-coarse': 'spring-balance-coarse',
  'ring-clamp': 'ring-clamp',
  'force-ring': 'force-ring',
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

describe('the force board’s props', () => {
  it('every prop is used by an item', () => {
    for (const prop of Object.keys(FORCE_PROPS)) expect(Object.values(ITEMS), prop).toContain(prop);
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
    const size = [0.0125, 0.09, 0.0125];
    expectProp(PROP_BUILDERS['spring-balance']?.(size) ?? [], 'box', size);
  });

  it('a balance: scale, figures and indicator on the front, 0 at the top, 1 cm a newton', () => {
    const { item, parts } = build('spring-balance-10n');
    const [, h, d] = item.visual.size;
    const scale = finish(parts, 'dial-white');
    expect(scale.max.z).toBeGreaterThan(d / 2 - 0.002); // the strip faces +z
    expect(scale.min.z).toBeGreaterThan(-0.001); // …and only +z
    const pointer = finish(parts, 'alarm-red');
    expect(pointer.getCenter(new THREE.Vector3()).y).toBeCloseTo(BALANCE_SCALE.zeroY, 6);
    // 10 N lies 10 cm below 0 N, still on the strip.
    expect(BALANCE_SCALE.zeroY - BALANCE_SCALE.perN * BALANCE_SCALE.range).toBeGreaterThan(
      scale.min.y,
    );
    // The hook at the foot, the pin eye at the head.
    const steel = finish(parts, 'steel');
    expect(steel.min.y).toBeLessThan(-h / 2 + 0.006);
    expect(steel.max.y).toBeGreaterThan(h / 2 - 0.006);
  });

  it('the three versions differ by their divisions: 20, 100 and 200 ticks beside the figures', () => {
    const ticksOf = (d: number) => {
      const trim = assemble(springBalancePieces(d, false)).find((p) => p.finish === 'trim');
      return (trim?.geometry.userData.pieces as { type: string }[]).filter(
        (p) => p.type === 'PlaneGeometry',
      ).length;
    };
    expect(ticksOf(0.2)).toBe(51); // 0, 0.2 … 10 N
    expect(ticksOf(0.1)).toBe(101);
    expect(ticksOf(0.05)).toBe(201);
  });

  it('without its pointer a balance has no red part (the rig draws its own, moving)', () => {
    expect(assemble(springBalancePieces(0.1, false)).some((p) => p.finish === 'alarm-red')).toBe(
      false,
    );
  });

  it('the clamp: its pointer and thumbscrew at the front, its peg across the board', () => {
    const { item, parts } = build('ring-clamp');
    const d = item.visual.size[2];
    expect(finish(parts, 'alarm-red').max.z).toBeGreaterThan(0.01);
    expect(finish(parts, 'trim').max.z).toBeGreaterThan(d / 2 - 0.001);
    expect(finish(parts, 'steel').min.z).toBeLessThan(-d / 4);
    expect(ringClampPieces().body?.length).toBe(3);
  });

  it('the ring: a flat steel ring, its three strings only when asked', () => {
    const { item, parts } = build('force-ring');
    expect(finish(parts, 'linen').max.y).toBeLessThanOrEqual(item.visual.size[1] / 2);
    expect(assemble(forceRingPieces(false)).map((p) => p.finish)).toEqual(['body']);
    expect(forceRingPieces(true).linen?.length).toBe(6); // three strings, three knots
  });
});
