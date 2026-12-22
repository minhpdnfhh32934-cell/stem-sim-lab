import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { ELEC_PROPS } from './elec';
import { PROP_BUILDERS } from './index';
import type { MergedPiece, PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d (batch elec): the pieces of electrical power, a cell's EMF and the capacitor against
// their items — each drawn by its own prop, inside its box, a handful of parts, within a triangle
// budget; the plug-in parts' posts where the circuit bench's view expects them, the + post red at
// −x; the faces a student reads or works at +z.

const ITEMS: Record<string, string> = {
  'board-cell-new': 'elec-cell-new',
  'board-cell-used': 'elec-cell-used',
  'board-cell-pack-3v': 'elec-cell-pack',
  'board-capacitor-470': 'elec-capacitor-470',
  'board-capacitor-1000': 'elec-capacitor-1000',
  'board-capacitor-2200': 'elec-capacitor-2200',
  'board-resistor-10-25w': 'elec-power-resistor-10',
  'board-resistor-20-25w': 'elec-power-resistor-20',
  'board-resistor-2200': 'elec-resistor-2k2',
  'board-resistor-4700': 'elec-resistor-4k7',
  'data-logger': 'elec-data-logger',
  'voltage-sensor': 'elec-voltage-sensor',
  'current-sensor': 'elec-current-sensor',
  stopwatch: 'elec-stopwatch',
};

const PLUG_IN = Object.keys(ITEMS).filter((id) => id.startsWith('board-'));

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

describe('the circuit benches’ props', () => {
  it('every elec prop is used by an item, and each item uses its own', () => {
    expect(Object.values(ITEMS).sort()).toEqual(Object.keys(ELEC_PROPS).sort());
    for (const [id, prop] of Object.entries(ITEMS)) expect(itemOf(id).visual.prop, id).toBe(prop);
  });

  describe.each(Object.entries(ITEMS))('%s', (id, prop) => {
    it(`is drawn by ${prop}, inside its box, in a few parts and at most 3000 triangles`, () => {
      const { item, parts } = build(id);
      expectProp(parts, item.visual.shape, item.visual.size);
      expect(parts.length).toBeLessThanOrEqual(12);
      expect(triangles(parts)).toBeLessThanOrEqual(3000);
    });

    it('scales to another size uniformly and stays inside it', () => {
      const { item } = build(id);
      const small = item.visual.size.map((x) => x * 0.8);
      expectProp(PROP_BUILDERS[prop as keyof typeof PROP_BUILDERS]?.(small) ?? [], 'box', small);
    });
  });
});

describe('the plug-in parts', () => {
  it('stand on the bench’s base with the posts where its view and leads expect them', () => {
    for (const id of PLUG_IN) {
      const { item, parts } = build(id);
      const [w, h] = item.visual.size;
      // The base is the dark moulding along the floor, as wide and as deep as the box.
      const base = finish(parts, 'trim');
      expect(base.min.y, id).toBeCloseTo(-h / 2, 6);
      expect(base.min.x, id).toBeLessThan(-w / 2 + 0.002);
      expect(base.max.x, id).toBeGreaterThan(w / 2 - 0.002);
      // Both terminal posts, 8 mm in from the ends, 1 cm in from the front edge: steel collars.
      const collars = parts.find((p) => p.finish === 'steel')?.geometry.userData.pieces as
        MergedPiece[] | undefined;
      expect(collars?.length, id).toBeGreaterThanOrEqual(2);
      const steel = finish(parts, 'steel');
      expect(steel.min.x, id).toBeLessThan(-(w / 2 - 0.008) + 0.001);
      expect(steel.max.x, id).toBeGreaterThan(w / 2 - 0.008 - 0.001);
    }
  });

  it('a part with a polarity has its + post red at −x; the power resistors’ posts are both bare', () => {
    for (const id of PLUG_IN) {
      const { item, parts } = build(id);
      const [w, , d] = item.visual.size;
      const red = parts.find((p) => p.finish === 'alarm-red');
      if (!/cell|capacitor/.test(id)) {
        // A resistor has no polarity: the power ones have no red at all (the wire-wound ones only
        // their red colour bands, tested below).
        if (id.includes('25w')) expect(red, id).toBeUndefined();
        continue;
      }
      expect(red, id).toBeDefined();
      const post = bounds(red!.geometry);
      expect(post.max.x, id).toBeLessThan(0);
      expect(post.min.x, id).toBeLessThan(-(w / 2 - 0.008) + 0.0005);
      expect(post.getCenter(new THREE.Vector3()).z, id).toBeCloseTo(d / 2 - 0.01, 3);
    }
  });
});

describe('the cells and the capacitors', () => {
  it('a new cell has a bright brass nipple, a used one is tarnished; the pack has two cells', () => {
    expect(build('board-cell-new').parts.some((p) => p.finish === 'brass')).toBe(true);
    expect(build('board-cell-used').parts.some((p) => p.finish === 'brass')).toBe(false);
    // The wrappers' span across the base: the pack's two side by side, the cell's one.
    const across = (id: string) => finish(build(id).parts, 'body').getSize(new THREE.Vector3()).z;
    expect(across('board-cell-pack-3v')).toBeGreaterThan(2 * across('board-cell-new') * 0.8);
  });

  it('a capacitor’s − stripe is on its +x side, in front, with its capacitance printed on the base', () => {
    for (const id of ['board-capacitor-470', 'board-capacitor-1000', 'board-capacitor-2200']) {
      const { parts } = build(id);
      const stripe = finish(parts, 'seat-white');
      expect(stripe.max.x, id).toBeGreaterThan(0.012);
      expect(stripe.max.z, id).toBeGreaterThan(0.005);
      // The can stands upright over the base, higher than the base.
      expect(finish(parts, 'body').max.y, id).toBeGreaterThan(0.015);
    }
    // The printed figures differ with the capacitance: more strokes for 1000 and 2200 than for 470.
    const strokes = (id: string) =>
      (
        build(id).parts.find((p) => p.finish === 'seat-white')?.geometry.userData
          .pieces as MergedPiece[]
      ).length;
    expect(strokes('board-capacitor-1000')).toBeGreaterThan(strokes('board-capacitor-470'));
  });

  it('the wire-wound resistors carry their colour codes: red-red-red, yellow-violet-red', () => {
    const bands = (id: string) => {
      const { parts } = build(id);
      return ['alarm-red', 'hazard-yellow', 'tile-f', 'brass'].map(
        (f) =>
          (parts.find((p) => p.finish === f)?.geometry.userData.pieces as MergedPiece[] | undefined)
            ?.length ?? 0,
      );
    };
    // [red, yellow, violet, gold]: 2.2 kΩ has three red bands; 4.7 kΩ one yellow, one violet, one red.
    expect(bands('board-resistor-2200')).toEqual([3, 0, 0, 1]);
    expect(bands('board-resistor-4700')).toEqual([1, 1, 1, 1]);
  });

  it('the power resistors print their value and an Ω on the housing, a different figure each', () => {
    const printed = (id: string) =>
      build(id).parts.find((p) => p.finish === 'trim')?.geometry.userData.pieces as MergedPiece[];
    for (const id of ['board-resistor-10-25w', 'board-resistor-20-25w']) {
      expect(
        printed(id).some((p) => p.type === 'TorusGeometry'),
        id,
      ).toBe(true);
      // The housing, finned on top, on its flange.
      expect(finish(build(id).parts, 'body').max.y, id).toBeGreaterThan(0.01);
    }
    // 10 is two figures of 2 + 6 strokes, 20 of 5 + 6.
    expect(printed('board-resistor-10-25w').length).not.toBe(
      printed('board-resistor-20-25w').length,
    );
  });
});

describe('the instruments (+z: the face a student reads or works)', () => {
  it('the data logger: its display, inputs, knob and lamp on the front panel', () => {
    const { item, parts } = build('data-logger');
    const d = item.visual.size[2];
    const body = finish(parts, 'body');
    for (const part of ['display-dark', 'steel', 'alarm-red', 'led-red', 'dial-white'] as const) {
      const box = finish(parts, part);
      expect(box.max.z, part).toBeGreaterThan(body.max.z);
      expect(box.max.z, part).toBeLessThanOrEqual(d / 2);
    }
    // Three inputs and the case’s vents on top.
    const sockets = parts.find((p) => p.finish === 'steel')?.geometry.userData
      .pieces as MergedPiece[];
    expect(sockets.length).toBe(3);
  });

  it('the voltage sensor: its two clips lie in front of the box (+z), red at −x and black at +x', () => {
    const { item, parts } = build('voltage-sensor');
    const d = item.visual.size[2];
    const body = finish(parts, 'body');
    const red = finish(parts, 'alarm-red');
    const black = finish(parts, 'trim');
    expect(red.max.z).toBeGreaterThan(body.max.z + 0.01);
    expect(black.max.z).toBeGreaterThan(body.max.z + 0.01);
    expect(red.max.z).toBeLessThanOrEqual(d / 2);
    expect(red.max.x).toBeLessThan(0);
    expect(black.max.x).toBeGreaterThan(0);
    // The cable stub for the logger is at the back.
    expect(black.min.z).toBeLessThan(body.min.z + 0.001);
  });

  it('the current sensor: its two terminals on the front face, red + at −x, an arrow on top', () => {
    const { item, parts } = build('current-sensor');
    const body = finish(parts, 'body');
    const red = finish(parts, 'alarm-red');
    expect(red.max.z).toBeGreaterThan(body.max.z);
    expect(red.max.x).toBeLessThan(0);
    const trim = finish(parts, 'trim');
    expect(trim.max.x).toBeGreaterThan(0.01); // the black terminal and the arrow's head at +x
    expect(trim.max.y).toBeGreaterThan(body.max.y - 0.0001);
    expect(red.max.z).toBeLessThanOrEqual(item.visual.size[2] / 2);
  });

  it('the stopwatch: a round case with its crown at the back, the figures facing up', () => {
    const { item, parts } = build('stopwatch');
    const body = finish(parts, 'body');
    const crown = finish(parts, 'alarm-red');
    expect(crown.max.z).toBeLessThan(body.min.z + 0.001);
    expect(crown.min.z).toBeGreaterThan(-item.visual.size[2] / 2 - 1e-6);
    const figures = finish(parts, 'dial-white');
    expect(figures.min.y).toBeGreaterThan(body.max.y);
    expect(parts.find((p) => p.finish === 'acrylic')?.casts).toBe(false);
  });
});
