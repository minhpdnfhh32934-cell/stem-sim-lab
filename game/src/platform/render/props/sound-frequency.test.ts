import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { PROP_BUILDERS } from './index';
import type { MergedPiece, PropPart } from './parts';
import { SCOPE_PANEL, SCOPE_SCREEN, SOUND_FREQUENCY_PROPS } from './sound-frequency';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the sound-frequency bench's pieces against their items — each drawn by its own prop,
// inside its box, a handful of parts, within a triangle budget; the face a student reads or works
// at +z (the stamp, the offset screw, the screen and sockets, the display).

const ITEMS: Record<string, string> = {
  'tuning-fork-256': 'tuning-fork-256',
  'tuning-fork-320': 'tuning-fork-320',
  'tuning-fork-384': 'tuning-fork-384',
  'tuning-fork-440': 'tuning-fork-440',
  'tuning-fork-512': 'tuning-fork-512',
  microphone: 'bench-microphone',
  oscilloscope: 'bench-oscilloscope',
  'cursor-readout': 'cursor-readout',
};

function build(id: string) {
  const found = (labItems as { id: string }[]).find((i) => i.id === id);
  const item = ItemDefinitionSchema.parse(found);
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

describe('the sound-frequency pieces’ props', () => {
  it('every prop is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(SOUND_FREQUENCY_PROPS)) expect(used, prop).toContain(prop);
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
    const small = [0.3, 0.2, 0.2];
    expectProp(PROP_BUILDERS['bench-oscilloscope']?.(small) ?? [], 'box', small);
  });
});

describe('fronts (+z: the face a student reads or works)', () => {
  it('a fork: the stamp on the front of the shank, one stamp glyph run per frequency', () => {
    const stamps = ['256', '320', '384', '440', '512'].map((hz) => {
      const { item, parts } = build(`tuning-fork-${hz}`);
      const stamp = finish(parts, 'trim');
      expect(stamp.min.z, hz).toBeGreaterThan(0);
      expect(stamp.max.z, hz).toBeLessThanOrEqual(item.visual.size[2] / 2);
      const recipe = parts.find((p) => p.finish === 'trim')?.geometry.userData
        .pieces as MergedPiece[];
      return recipe.length;
    });
    // each digit is several strokes (at least one a digit); the stamps differ per frequency
    for (const n of stamps) expect(n).toBeGreaterThanOrEqual(3);
    expect(new Set(stamps).size).toBeGreaterThan(1);
  });

  it('a fork: its prongs reach the top, two of them side by side in x, its foot on the floor', () => {
    const { item, parts } = build('tuning-fork-440');
    const [w, h] = item.visual.size;
    const body = finish(parts, 'body');
    expect(body.max.y).toBeGreaterThan(h / 2 - 0.002);
    expect(body.max.x - body.min.x).toBeGreaterThan(w * 0.8);
    expect(finish(parts, 'aluminium').min.y).toBeCloseTo(-h / 2, 6);
  });

  it('the microphone: its offset screw and LED on the amplifier’s front, its head towards −x', () => {
    const { item, parts } = build('microphone');
    const d = item.visual.size[2];
    expect(finish(parts, 'steel').max.z).toBeGreaterThan(0.02);
    expect(finish(parts, 'alarm-red').max.z).toBeGreaterThan(0.015);
    expect(finish(parts, 'alarm-red').max.z).toBeLessThanOrEqual(d / 2);
    expect(finish(parts, 'display-dark').getCenter(new THREE.Vector3()).x).toBeLessThan(0);
  });

  it('the oscilloscope: a 10 × 8 grid on its screen, the time base’s knob and sockets on its front', () => {
    const { item, parts } = build('oscilloscope');
    const d = item.visual.size[2];
    const grid = parts.find((p) => p.finish === 'pipe-teal')?.geometry.userData
      .pieces as MergedPiece[];
    expect(grid.length).toBe(SCOPE_SCREEN.columns + 1 + SCOPE_SCREEN.rows + 1);
    const g = finish(parts, 'pipe-teal');
    expect(g.max.x - g.min.x).toBeCloseTo(SCOPE_SCREEN.width, 2); // plus a line's own width
    expect(g.max.y - g.min.y).toBeCloseTo(SCOPE_SCREEN.height, 2);
    // the panel stands in front of the case, inside the box
    expect(g.min.z).toBeGreaterThan(SCOPE_PANEL.front);
    expect(finish(parts, 'steel').max.z).toBeGreaterThan(SCOPE_PANEL.front + 0.009);
    expect(finish(parts, 'alarm-red').max.z).toBeLessThanOrEqual(d / 2);
    // the fine knob's red cap stands proud of the time base's knob, on the same axis
    expect(finish(parts, 'alarm-red').max.z).toBeGreaterThan(SCOPE_PANEL.front + 0.015);
    // INPUT left of EXT TRIG: both BNC sockets at one height
    expect(SCOPE_PANEL.input.x).toBeLessThan(SCOPE_PANEL.trigger.x);
    expect(SCOPE_PANEL.input.y).toBe(SCOPE_PANEL.trigger.y);
  });

  it('the cursor readout: its display window and buttons in front, its clip plate at the back', () => {
    const { item, parts } = build('cursor-readout');
    const d = item.visual.size[2];
    expect(finish(parts, 'display-dark').min.z).toBeGreaterThan(d / 4);
    expect(finish(parts, 'alarm-red').min.z).toBeGreaterThan(d / 4);
    expect(finish(parts, 'steel').min.z).toBeLessThan(-d / 4);
  });
});
