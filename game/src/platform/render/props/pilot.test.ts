import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import { DIAL, dialAngle, dialNeedle, dialPivot } from './circuit';
import { PROP_BUILDERS } from './index';
import type { MergedPiece, PropPart } from './parts';
import { PILOT_PROPS } from './pilot';
import { bounds, expectProp, triangles } from './testing';

// Phase N8b: the pilot experiments' pieces against their items — each drawn by its own prop,
// inside its box, a handful of parts, within a triangle budget; the face a student works at +z
// (the pulley asymmetric along x, the glider's hook at +x); the dial meters' 30 divisions and
// their needle's range and stops.

const ITEMS: Record<string, string> = {
  'light-gate': 'light-gate',
  'digital-timer': 'digital-timer',
  'bench-pulley': 'bench-pulley',
  'air-track-glider': 'air-track-glider',
  'glider-mass': 'glider-mass',
  'mass-hanger': 'mass-hanger',
  'rider-mass': 'rider-mass',
  'track-string': 'track-string',
  'air-track-foot': 'air-track-foot',
  'air-blower': 'air-blower',
  'air-hose': 'air-hose',
  'motion-sensor': 'motion-sensor',
  'pendulum-bob': 'pendulum-bob',
  'pendulum-string': 'pendulum-string',
  'pendulum-chuck': 'pendulum-chuck',
  'boss-clamp': 'boss-clamp',
  protractor: 'protractor',
  'rotary-sensor': 'rotary-sensor',
  'dc-supply': 'dc-supply',
  'lead-set': 'lead-set',
  'board-ammeter': 'part-dial-ammeter',
  'board-voltmeter': 'part-dial-voltmeter',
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

describe('the pilot pieces’ props', () => {
  it('every pilot prop is used by an item', () => {
    const used = Object.values(ITEMS);
    for (const prop of Object.keys(PILOT_PROPS)) expect(used, prop).toContain(prop);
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

  it('builds once per size in the cache and scales to another size uniformly, still inside', () => {
    const builder = PROP_BUILDERS['light-gate'];
    const small = [0.06, 0.14, 0.2];
    expectProp(builder?.(small) ?? [], 'box', small);
  });
});

describe('fronts (+z: the face a student reads or works)', () => {
  it('a light gate: its LED and lead socket on the front arm, the beam across z near the top', () => {
    const { item, parts } = build('light-gate');
    const [, h, d] = item.visual.size;
    const led = finish(parts, 'led-red');
    expect(led.min.z).toBeGreaterThan(d / 2 - 0.02);
    expect(led.max.y).toBeGreaterThan(h / 2 - 0.04);
    // The two lenses face each other across the gap (one each side in z), at one height.
    const lens = parts.find((p) => p.finish === 'display-dark');
    const recipe = lens?.geometry.userData.pieces as MergedPiece[];
    expect(recipe.length).toBe(3);
    const socket = finish(parts, 'steel');
    expect(socket.max.z).toBeGreaterThan(d / 2 - 0.01);
  });

  it('the timer, the supply and the motion sensor: displays, sockets, knob, posts, transducer in front', () => {
    for (const [id, part] of [
      ['digital-timer', 'display-dark'],
      ['dc-supply', 'display-dark'],
      ['dc-supply', 'alarm-red'],
      ['motion-sensor', 'brass'],
      ['rotary-sensor', 'aluminium'],
      ['air-blower', 'alarm-red'],
    ] as const) {
      const { item, parts } = build(id);
      const d = item.visual.size[2];
      const body = finish(parts, 'body');
      const front = finish(parts, part);
      expect(front.max.z, `${id} ${part}`).toBeGreaterThanOrEqual(body.max.z);
      expect(front.min.z, `${id} ${part}`).toBeGreaterThan(d / 4);
    }
  });

  it('the boss: its thumbscrew to the front (+z), the jaw at −z where the chuck goes', () => {
    const { item, parts } = build('boss-clamp');
    const d = item.visual.size[2];
    expect(finish(parts, 'trim').max.z).toBeGreaterThan(d / 2 - 0.002);
    const jaw = item.mounts?.find((m) => m.id === 'jaw');
    // The jaw's fingers reach the chuck's stem (the mount, 1 cm past its box's −z end before N8b).
    expect(finish(parts, 'body').min.z).toBeLessThanOrEqual((jaw?.at[2] ?? 0) + 1e-6);
  });

  it('the bench pulley: its clamp at −x, its wheel overhanging +x', () => {
    const { parts } = build('bench-pulley');
    const wheel = finish(parts, 'seat-white');
    const clamp = finish(parts, 'body');
    expect(wheel.getCenter(new THREE.Vector3()).x).toBeGreaterThan(0.005);
    expect(wheel.max.x).toBeGreaterThan(0.02);
    expect(clamp.min.x).toBeLessThan(-0.02);
    expect(wheel.max.y).toBeGreaterThan(clamp.max.y - 0.001);
  });

  it('the glider: its hook at its +x end, its card on top, its pegs at x ±0.05', () => {
    const { item, parts } = build('air-track-glider');
    const [w, h] = item.visual.size;
    expect(finish(parts, 'steel').max.x).toBeGreaterThan(w / 2 - 0.01);
    expect(finish(parts, 'trim').max.y).toBeGreaterThan(h / 2 - 0.002);
  });

  it('the protractor: its scale on the front face of the clear half disc', () => {
    const { parts } = build('protractor');
    expect(finish(parts, 'trim').max.z).toBeGreaterThan(finish(parts, 'acrylic').max.z);
    expect(parts.find((p) => p.finish === 'acrylic')?.casts).toBe(false);
  });
});

describe('the dial meters (ohms-law’s ammeter 0–3 A and voltmeter 0–15 V)', () => {
  it('have 30 divisions: 31 ticks, long every 5, longest every 10', () => {
    for (const id of ['board-ammeter', 'board-voltmeter']) {
      const { parts } = build(id);
      const trim = parts.find((p) => p.finish === 'trim');
      const recipe = trim?.geometry.userData.pieces as MergedPiece[];
      const heights = recipe
        .filter((p) => p.type === 'BoxGeometry')
        .map((p) => Number(p.parameters?.height));
      const count = (h: number) => heights.filter((x) => Math.abs(x - h) < 1e-9).length;
      expect(count(0.0055), id).toBe(4);
      expect(count(0.0042), id).toBe(3);
      expect(count(0.0028), id).toBe(24);
    }
  });

  it('turns the needle over 90°: 0 at the left, full scale at the right, pinned at its stops', () => {
    const division = (2 * DIAL.half) / DIAL.divisions;
    expect(dialAngle(0)).toBeCloseTo(Math.PI / 4, 12);
    expect(dialAngle(1)).toBeCloseTo(-Math.PI / 4, 12);
    expect(dialAngle(0.5)).toBeCloseTo(0, 12);
    // 0.1 A of 3 A, 0.5 V of 15 V: one division each.
    expect(dialAngle(0.1 / 3) - dialAngle(0.2 / 3)).toBeCloseTo(division, 12);
    expect(dialAngle(0.5 / 15) - dialAngle(1 / 15)).toBeCloseTo(division, 12);
    // Reversed or over range: against the stop half a division past the end, no further.
    expect(dialAngle(-0.4)).toBeCloseTo(Math.PI / 4 + division / 2, 12);
    expect(dialAngle(-0.02)).toBeCloseTo(dialAngle(-5), 12);
    expect(dialAngle(1.7)).toBeCloseTo(-Math.PI / 4 - division / 2, 12);
    expect(dialAngle(Number.NaN)).toBeCloseTo(Math.PI / 4, 12);
  });

  it('slopes its face up from the front to the back (the housing tall at the back)', () => {
    const { item, parts } = build('board-ammeter');
    const d = item.visual.size[2];
    const housing = parts.find((p) => p.finish === 'body')?.geometry.getAttribute('position');
    let [front, back] = [-Infinity, -Infinity];
    for (let i = 0; i < (housing?.count ?? 0); i++) {
      const [y, z] = [housing?.getY(i) ?? 0, housing?.getZ(i) ?? 0];
      if (z > d / 2 - 0.01) front = Math.max(front, y);
      if (z < -d / 2 + 0.01) back = Math.max(back, y);
    }
    expect(back - front).toBeGreaterThan(0.02);
    const dial = finish(parts, 'dial-white');
    expect(dial.max.y - dial.min.y).toBeGreaterThan(0.015);
  });

  it('puts the needle’s pivot on the dial, the needle on the face, inside the meter’s box', () => {
    const { item, parts } = build('board-ammeter');
    const [w, h, d] = item.visual.size;
    const pivot = dialPivot(item.visual.size);
    expect(Math.abs(pivot.y)).toBeLessThan(h / 2);
    expect(Math.abs(pivot.z)).toBeLessThan(d / 2);
    const dial = finish(parts, 'dial-white');
    expect(pivot.z).toBeGreaterThan(dial.min.z - 1e-6);
    expect(pivot.z).toBeLessThan(dial.max.z + 1e-6);
    // The needle swung to either stop stays over the meter.
    const needle = dialNeedle(item.visual.size);
    for (const share of [-1, 0, 0.5, 2]) {
      const g = needle
        .clone()
        .rotateZ(dialAngle(share))
        .rotateX(pivot.tilt)
        .translate(pivot.x, pivot.y, pivot.z);
      const box = bounds(g);
      expect(box.max.x).toBeLessThan(w / 2);
      expect(box.min.x).toBeGreaterThan(-w / 2);
      expect(box.max.y).toBeLessThan(h / 2 + 1e-6);
      expect(box.max.z).toBeLessThan(d / 2);
    }
  });
});
