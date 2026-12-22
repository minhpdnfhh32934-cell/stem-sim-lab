import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { RESONANCE_PROPS } from './resonance';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the resonance kit's pieces against their items — each drawn by its own prop, inside
// its box, a handful of parts, within a triangle budget; the fronts at +z, the spring's mass at its
// foot and eye at its top, the scale's red 0 at its middle.

// The vibration generator is shared kit, drawn by standing-wave's vibration-generator (tested there).
const ITEMS: Record<string, string> = {
  'signal-generator': 'signal-generator',
  'driven-spring': 'driven-spring',
  'damping-card-small': 'damping-card-small',
  'damping-card-medium': 'damping-card-medium',
  'damping-card-large': 'damping-card-large',
  'resonance-scale': 'resonance-scale',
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

describe('the resonance pieces’ props', () => {
  it('every resonance prop is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(RESONANCE_PROPS)) expect(used, prop).toContain(prop);
  });

  describe.each(Object.entries(ITEMS))('%s', (id, prop) => {
    it(`is drawn by ${prop}, inside its box, in a few parts and at most 3000 triangles`, () => {
      const { item, parts } = build(id);
      expect(item.visual.prop).toBe(prop);
      expectProp(parts, item.visual.shape, item.visual.size);
      expect(parts.length).toBeLessThanOrEqual(9);
      expect(triangles(parts)).toBeLessThanOrEqual(3000);
    });
  });

  it('the signal generator: its panel (display, knob, sockets) at the front, +z', () => {
    const sig = build('signal-generator');
    const [, , d] = sig.item.visual.size;
    expect(finish(sig.parts, 'display-dark').min.z).toBeGreaterThan(d / 4);
    expect(finish(sig.parts, 'trim').max.z).toBeGreaterThan(d / 2 - 0.002); // the knob
    expect(finish(sig.parts, 'alarm-red').min.z).toBeGreaterThan(d / 4); // the OUT socket
  });

  it('the spring hangs: the brass mass at its foot, the coil above it, the eye at the top', () => {
    const { item, parts } = build('driven-spring');
    const h = item.visual.size[1];
    const mass = finish(parts, 'body');
    expect(mass.min.y).toBeCloseTo(-h / 2, 4);
    expect(mass.max.y).toBeLessThan(-0.11);
    const wire = finish(parts, 'steel');
    expect(wire.min.y).toBeGreaterThan(mass.max.y - 0.01);
    expect(wire.max.y).toBeGreaterThan(h / 2 - 0.02);
    // The coil is 32 mm across, narrower than the 49 mm mass.
    expect(wire.max.x - wire.min.x).toBeLessThan(mass.max.x - mass.min.x);
  });

  it('the three cards differ by width and carry their ζ figures; the clip is at the top', () => {
    const widths = ['damping-card-small', 'damping-card-medium', 'damping-card-large'].map((id) => {
      const { item, parts } = build(id);
      const body = finish(parts, 'body');
      expect(finish(parts, 'steel').max.y).toBeCloseTo(item.visual.size[1] / 2, 5);
      expect(finish(parts, 'trim').max.z).toBeGreaterThan(0.0012); // the figures on the front
      expect(finish(parts, 'trim').min.z).toBeGreaterThanOrEqual(-0.0015);
      return body.max.x - body.min.x;
    });
    expect(widths[0]).toBeLessThan(widths[1] ?? 0);
    expect(widths[1]).toBeLessThan(widths[2] ?? 0);
  });

  it('the scale: ticks and figures on its +y face, the red 0 at its middle, the clip at the back', () => {
    const { item, parts } = build('resonance-scale');
    const [w, h, d] = item.visual.size;
    const zero = finish(parts, 'alarm-red');
    expect(Math.abs((zero.min.x + zero.max.x) / 2)).toBeLessThan(1e-9);
    expect(zero.max.y).toBeGreaterThan(h / 2 - 0.001);
    const ticks = finish(parts, 'trim');
    expect(ticks.max.x - ticks.min.x).toBeGreaterThan(w * 0.9);
    expect(ticks.min.y).toBeGreaterThan(0);
    expect(finish(parts, 'steel').min.z).toBeLessThan(-d / 2 + 0.001);
  });
});
