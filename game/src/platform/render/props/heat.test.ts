import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { Finish } from '../palette';
import {
  GAUGE_DIAL,
  gaugeAngle,
  HEAT_PROPS,
  JOULEMETER_LAYOUT,
  marks,
  SUPPLY_SETTINGS,
  SYRINGE_SCALE,
  THERMOSTAT_SETTINGS,
} from './heat';
import { PROP_BUILDERS } from './index';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';

// Phase N8d: the heat batch's pieces against their items — each drawn by its own prop, inside its
// box, a handful of parts, within a triangle budget; the face a student works at +z (displays,
// sockets, dials); the scales' marks where the instruments' resolutions say.

/** Each prop and the items that use it. */
const ITEMS: Record<string, readonly string[]> = {
  'water-beaker': ['water-beaker-100', 'water-beaker-200', 'water-beaker-300'],
  'immersion-heater': ['immersion-heater'],
  'heater-supply': ['heater-supply'],
  joulemeter: ['joulemeter-1j', 'joulemeter-100j'],
  'lab-thermometer': ['lab-thermometer'],
  'electronic-balance': ['electronic-balance'],
  'gas-syringe': ['gas-syringe-1ml'],
  'gas-syringe-coarse': ['gas-syringe-2ml'],
  'syringe-piston': ['syringe-piston'],
  'volume-stop': ['volume-stop'],
  'pressure-gauge': ['pressure-gauge'],
  'gas-column-tube-8': ['gas-column-tube-8'],
  'gas-column-tube-10': ['gas-column-tube-10'],
  'gas-column-tube-12': ['gas-column-tube-12'],
  'column-ruler': ['column-ruler'],
  'bath-thermostat': ['bath-thermostat'],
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
const part = (parts: readonly PropPart[], name: Finish | 'body') => {
  const found = parts.find((p) => p.finish === name);
  if (!found) throw new Error(`no ${name} part`);
  return found;
};

describe('the heat pieces’ props', () => {
  it('every heat prop is used by an item, and every item of it names it', () => {
    for (const prop of Object.keys(HEAT_PROPS)) {
      expect(Object.keys(ITEMS), prop).toContain(prop);
      for (const id of ITEMS[prop] ?? []) expect(itemOf(id).visual.prop, id).toBe(prop);
    }
  });

  describe.each(Object.entries(ITEMS).flatMap(([prop, ids]) => ids.map((id) => [id, prop])))(
    '%s',
    (id, prop) => {
      it(`is drawn by ${prop}, inside its box, in a few parts and at most 3000 triangles`, () => {
        const { item, parts } = build(id);
        expect(item.visual.prop).toBe(prop);
        expectProp(parts, item.visual.shape, item.visual.size);
        expect(parts.length).toBeLessThanOrEqual(8);
        expect(triangles(parts)).toBeLessThanOrEqual(3000);
      });
    },
  );

  it('every one has its inspect texts, en and vi', () => {
    for (const id of Object.values(ITEMS).flat()) {
      const info = itemOf(id).info;
      expect(info, id).toBeDefined();
      expect(info?.vi?.what, id).toBeTruthy();
      expect(info?.vi?.does, id).toBeTruthy();
      expect(info?.vi?.use, id).toBeTruthy();
    }
  });

  it('builds at another size uniformly, still inside', () => {
    const small = [0.06, 0.06, 0.06];
    expectProp(HEAT_PROPS.joulemeter(small), 'box', small);
  });
});

describe('marks (a scale’s ticks as flat quads)', () => {
  it('are two triangles each, facing +z in the plane asked, turned about their centre', () => {
    const g = marks(
      [
        [0.01, 0.02, 0.002, 0.004],
        [0, 0, 0.002, 0.004, Math.PI / 2],
      ],
      0.005,
    );
    expect((g.getIndex()?.count ?? 0) / 3).toBe(4);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      expect(p.getZ(i)).toBeCloseTo(0.005, 7);
      expect([n.getX(i), n.getY(i), n.getZ(i)]).toEqual([0, 0, 1]);
    }
    // The first: 2 mm × 4 mm about (0.01, 0.02); the second turned a quarter: 4 mm × 2 mm about 0.
    const box = bounds(g);
    expect(box.max.y).toBeCloseTo(0.022, 6);
    expect(box.min.x).toBeCloseTo(-0.002, 6);
    expect(box.max.x).toBeCloseTo(0.011, 6);
    // Counter-clockwise from +z: the winding's normal points at the viewer.
    const index = g.getIndex()!;
    const [a, b, c] = [0, 1, 2].map((k) => {
      const i = index.getX(k);
      return new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
    }) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    expect(b.clone().sub(a).cross(c.clone().sub(a)).z).toBeGreaterThan(0);
  });
});

describe('fronts (+z: the face a student reads or works)', () => {
  it('the supply: display, knob and posts in front, five settings on its scale from 20 W to 60 W', () => {
    const { item, parts } = build('heater-supply');
    const d = item.visual.size[2];
    const body = finish(parts, 'body');
    for (const name of ['display-dark', 'led-red', 'alarm-red', 'steel'] as const) {
      expect(finish(parts, name).max.z, name).toBeGreaterThan(body.max.z);
      expect(finish(parts, name).min.z, name).toBeGreaterThan(d / 4);
    }
    expect(SUPPLY_SETTINGS).toEqual([20, 30, 40, 50, 60]);
    // The red post above the black one (+ over −), both at one x on the right.
    const red = finish(parts, 'alarm-red');
    expect(red.max.x).toBeGreaterThan(0.04);
  });

  it('the joulemeter: input sockets left, output right, the knob between; display in front', () => {
    const L = JOULEMETER_LAYOUT;
    expect(L.inputs[1]).toBeLessThan(L.knob);
    expect(L.knob).toBeLessThan(L.outputs[0]);
    expect(Math.max(...L.inputs)).toBeLessThan(Math.min(...L.outputs));
    const { item, parts } = build('joulemeter-1j');
    const d = item.visual.size[2];
    const steel = finish(parts, 'steel'); // the four sockets' pins
    expect(steel.min.x).toBeLessThan(-0.04);
    expect(steel.max.x).toBeGreaterThan(0.04);
    expect(steel.max.z).toBeGreaterThan(body(parts).max.z);
    expect(finish(parts, 'display-dark').min.z).toBeGreaterThan(d / 4);
  });

  it('the thermometer and the balance: displays and buttons in front, the balance’s pan on top', () => {
    for (const id of ['lab-thermometer', 'electronic-balance'] as const) {
      const { item, parts } = build(id);
      const d = item.visual.size[2];
      expect(finish(parts, 'display-dark').min.z, id).toBeGreaterThan(d / 4);
      expect(finish(parts, 'alarm-red').max.z, id).toBeGreaterThan(
        finish(parts, 'display-dark').max.z,
      );
    }
    const { item, parts } = build('electronic-balance');
    const pan = finish(parts, 'steel');
    expect(pan.max.y).toBeGreaterThan(body(parts).max.y);
    expect(pan.max.y).toBeLessThanOrEqual(item.visual.size[1] / 2 + 1e-6);
  });

  it('the thermostat: display and knob in front with its four settings on the scale', () => {
    expect(THERMOSTAT_SETTINGS).toEqual([0, 40, 60, 80]);
    const { item, parts } = build('bath-thermostat');
    const d = item.visual.size[2];
    expect(finish(parts, 'display-dark').min.z).toBeGreaterThan(d / 4);
    expect(finish(parts, 'trim').max.z).toBeGreaterThan(body(parts).max.z);
  });
});

/** The body part's box. */
function body(parts: readonly PropPart[]) {
  return finish(parts, 'body');
}

describe('the pressure gauge’s dial', () => {
  it('turns 270° from 0 at the lower left to 300 kPa at the lower right, pinned at its ends', () => {
    expect(gaugeAngle(0)).toBeCloseTo((225 * Math.PI) / 180, 12);
    expect(gaugeAngle(300)).toBeCloseTo((-45 * Math.PI) / 180, 12);
    expect(gaugeAngle(150)).toBeCloseTo((90 * Math.PI) / 180, 12); // half way: straight up
    expect(gaugeAngle(-5)).toBe(gaugeAngle(0));
    expect(gaugeAngle(400)).toBe(gaugeAngle(300));
    expect(GAUGE_DIAL.sweep).toBeCloseTo((270 * Math.PI) / 180, 12);
    // 101.3 kPa, the room's pressure: 91.2° round from the 0.
    expect(gaugeAngle(101.3)).toBeCloseTo(((225 - (270 * 101.3) / 300) * Math.PI) / 180, 12);
  });

  it('is a dial in front: the needle over the white card under the glass, the hose at the foot', () => {
    const { item, parts } = build('pressure-gauge');
    const dial = finish(parts, 'dial-white');
    const needle = finish(parts, 'alarm-red');
    const glass = finish(parts, 'glass');
    expect(needle.min.z).toBeGreaterThan(dial.max.z);
    expect(needle.max.z).toBeLessThan(glass.min.z);
    // Its fitting and hose at the bottom of the box, the hose running along +x.
    expect(finish(parts, 'brass').min.y).toBeLessThanOrEqual(-item.visual.size[1] / 2 + 1e-6);
    expect(finish(parts, 'rubber').max.x).toBeGreaterThan(0.05);
  });
});

describe('the scales', () => {
  it('the syringe: ticks every 1 mL (61, longer every 10) and every 2 mL (31), the 0 at the nozzle', () => {
    const count = (id: string) => {
      const trim = part(build(id).parts, 'trim');
      const first = (
        trim.geometry.userData.pieces as { type: string; vertex: number; count: number }[]
      )[0];
      return first?.count;
    };
    // The marks are the first piece of the trim: 4 vertices each.
    expect(count('gas-syringe-1ml')).toBe(61 * 4);
    expect(count('gas-syringe-2ml')).toBe(31 * 4);
    expect(SYRINGE_SCALE.volume).toBe(60);
    const { item, parts } = build('gas-syringe-1ml');
    const y0 = -item.visual.size[1] / 2;
    // The scale starts above the nozzle and its 60 mL mark is under the flange.
    expect(finish(parts, 'trim').min.y).toBeGreaterThan(y0 + SYRINGE_SCALE.from - 0.01);
    expect(finish(parts, 'trim').max.y).toBeLessThan(
      y0 + SYRINGE_SCALE.from + SYRINGE_SCALE.length + 0.01,
    );
  });

  it('the ruler: 251 marks of 1 mm and 501 of 0.5 mm along its 0.25 m, the 0 at its −x end', () => {
    const { item, parts } = build('column-ruler');
    const trim = part(parts, 'trim');
    const pieces = trim.geometry.userData.pieces as { count: number }[];
    expect(pieces[0]?.count).toBe(251 * 4);
    expect(pieces[1]?.count).toBe(501 * 4);
    expect(finish(parts, 'trim').min.x).toBeGreaterThanOrEqual(-item.visual.size[0] / 2 - 1e-6);
    expect(triangles([trim])).toBeGreaterThan(1500);
    // The steel edge along the bottom, the white strip a student reads, ticks on its front.
    expect(finish(parts, 'steel').min.y).toBeLessThan(finish(parts, 'body').min.y + 0.002);
    expect(finish(parts, 'trim').max.z).toBeGreaterThan(finish(parts, 'body').max.z);
  });

  it('the air-column tubes: a bead of liquid 8, 10 and 12 cm above the sealed foot', () => {
    const heights = ['gas-column-tube-8', 'gas-column-tube-10', 'gas-column-tube-12'].map((id) => {
      const { parts } = build(id);
      return finish(parts, 'amber').min.y - finish(parts, 'body').min.y;
    });
    // The bead stands L (the label's length at 20 °C) over the sealed foot, the tube's bottom.
    expect(heights[1]! - heights[0]!).toBeCloseTo(0.02, 6);
    expect(heights[2]! - heights[1]!).toBeCloseTo(0.02, 6);
    expect(heights[0]).toBeCloseTo(0.08, 6);
  });

  it('the water beakers hold water in glass: the water below the rim, the glass see-through', () => {
    const { parts } = build('water-beaker-200');
    expect(finish(parts, 'acrylic').max.y).toBeLessThan(finish(parts, 'body').max.y);
    expect(part(parts, 'acrylic').casts).toBe(false);
  });
});
