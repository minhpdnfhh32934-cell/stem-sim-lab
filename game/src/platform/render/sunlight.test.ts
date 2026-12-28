import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import rooms from '../../content/rooms.json';
import { DAY_S } from '../../world/clock';
import { RoomDefinitionSchema } from '../../world/definitions';
import { panesOf, roofOf, Sunlight, sunUniforms } from './sunlight';

const kinematics = RoomDefinitionSchema.parse(rooms.find((r) => r.id === 'phys-kinematics'));
const { min, max } = kinematics.bounds;
const at = (hour: number) => (hour / 24) * DAY_S;
const DT = 1 / 60;

/** A pane on the east or the west wall, facing in: z0…z1, up from 3 to 5 m. */
const pane = (wall: 'east' | 'west', z0: number, z1: number) =>
  new THREE.PlaneGeometry(z1 - z0, 2)
    .rotateY(wall === 'east' ? -Math.PI / 2 : Math.PI / 2)
    .translate(wall === 'east' ? max[0] - 0.016 : min[0] + 0.016, 4, (z0 + z1) / 2);

describe('the sun through the windows', () => {
  it('knows a window by its glass: a pane or a sheet of glass, two beside a pilaster as one', () => {
    const [east, ...more] = panesOf(kinematics, pane('east', -20, -17));
    expect(more).toEqual([]);
    expect(east?.rect.toArray()).toEqual([-20, -17, 3, 5]);
    expect(east?.out).toBe(1);
    expect(east?.wall.y).toBe(0); // it runs along z
    const sheet = new THREE.BoxGeometry(0.016, 2, 3).translate(min[0] + 0.008, 4, -18.5);
    const thick = panesOf(kinematics, sheet);
    expect(thick).toHaveLength(1);
    expect(thick[0]?.rect.toArray()).toEqual([-20, -17, 3, 5]);
    expect(thick[0]?.out).toBe(-1);
  });

  it('has a bar between two panes, and before a long sheet of glass one each 2.4 m or so', () => {
    const bay = (...glass: THREE.BufferGeometry[]) =>
      panesOf(kinematics, mergeGeometries(glass)).map(({ wall }) => Number(wall.z.toFixed(3)));
    // Two panes with their upright between them, each in two rows: a window a row.
    const halves = [pane('east', -20, -18.87), pane('east', -18.83, -17.7)];
    expect(bay(...halves)).toEqual([1.15]);
    expect(bay(...halves, ...halves.map((g) => g.clone().translate(0, 2.5, 0)))).toEqual([
      1.15, 1.15,
    ]);
    expect(bay(pane('west', -27, -17.68))).toEqual([2.33]);
    expect(bay(pane('west', -20, -16.7))).toEqual([3.3]);
  });

  it('shines through the east window in the morning, the west one after noon, by night none', () => {
    const sun = new Sunlight(false);
    const both = [pane('west', -20, -17), pane('east', -26, -21)];
    sun.look(
      both.flatMap((g) => panesOf(kinematics, g)),
      null,
      kinematics.id,
    );
    /** Where the windows it shines through begin along their walls. */
    const seen = () =>
      [0, 1, 2, 3]
        .slice(0, sunUniforms.uSunPanes.value)
        .map((i) => sunUniforms.uSunRect.value.elements[4 * i]);
    sun.update(at(8), DT, true, 0);
    expect(seen()).toEqual([-26]);
    sun.update(at(16), DT, true, 0);
    expect(seen()).toEqual([-20]);
    sun.update(at(23), DT, true, 0);
    expect(seen()).toEqual([]);
    sun.update(at(8), DT, false, 0); // Low
    expect(seen()).toEqual([]);
  });

  it('finds a round roof light, and lets nothing through it by night', () => {
    const disc = new THREE.CircleGeometry(1.5, 24).rotateX(Math.PI / 2).translate(1, 8.9, -3);
    const roof = roofOf(kinematics, disc);
    expect(roof?.at.toArray().map((v) => Math.round(v * 100) / 100)).toEqual([1, 8.9, -3, 1.5]);
    expect(roofOf(kinematics, pane('east', -20, -17))).toBeNull();
    const sun = new Sunlight(false);
    sun.look([], roof, null);
    sun.update(at(12), DT, true, 0);
    expect(sunUniforms.uSunRoof.value.w).toBeCloseTo(1.5);
    sun.update(at(1), DT, true, 0);
    expect(sunUniforms.uSunRoof.value.w).toBe(0);
  });

  /** Where the sun meets the floor from a window 1 m above it: the patch's place, for each metre. */
  const place = () => {
    const { x, y, z } = sunUniforms.uSunAt.value;
    return new THREE.Vector2(x / y, z / y);
  };
  /** The game played on for `s` seconds from `clockS`: where the clock ends. */
  const play = (sun: Sunlight, clockS: number, s: number, quiet = 0) => {
    for (let k = 1; k <= Math.round(s / DT); k++) sun.update(clockS + k * DT, DT, true, quiet);
    return clockS + s;
  };
  const uniforms = () => JSON.stringify(sunUniforms);

  it('wanders slowly all day, however fast the real one goes, and is not far behind it', () => {
    const sun = new Sunlight(false);
    sun.look([], null, kinematics.id);
    let clockS = at(6.6);
    sun.update(clockS, DT, true, 0);
    for (let s = 0; clockS < at(17.4); s++) {
      const before = place();
      clockS = play(sun, clockS, 1);
      expect(place().distanceTo(before), `after ${s} s`).toBeLessThan(0.0081);
      if (Math.abs(clockS - at(12)) < 0.5) expect(Math.abs(place().x)).toBeLessThan(0.1);
    }
  });

  it('lies still while the learner is at work, then goes on from there', () => {
    const sun = new Sunlight(false);
    sun.look(panesOf(kinematics, pane('east', -26, -21)), null, kinematics.id);
    const clockS = play(sun, at(10), 1);
    const before = uniforms();
    const there = place();
    play(sun, clockS, 10, 1);
    expect(uniforms()).toBe(before);
    play(sun, clockS + 10, 1);
    expect(place().distanceTo(there)).toBeGreaterThan(0.001);
    expect(place().distanceTo(there)).toBeLessThan(0.0081);
  });

  it('with less motion asked for it lies still, and steps as the player enters another room', () => {
    const sun = new Sunlight(true);
    const panes = panesOf(kinematics, pane('east', -26, -21));
    sun.look(panes, null, kinematics.id);
    let clockS = play(sun, at(9), 1);
    const before = uniforms();
    clockS = play(sun, clockS, 10);
    sun.look(panes, null, kinematics.id); // rooms attached beside it
    clockS = play(sun, clockS, 10);
    expect(uniforms()).toBe(before);
    sun.look(panes, null, 'physics-lab');
    play(sun, clockS, 1);
    expect(uniforms()).not.toBe(before);
  });

  it('stands at the hour of a save that is loaded, and is gone from the floor before the night', () => {
    const sun = new Sunlight(false);
    sun.look([], null, kinematics.id);
    sun.update(at(9), DT, true, 0);
    sun.update(at(14), DT, true, 1);
    expect(place().x).toBeLessThan(-0.3);
    const light = () => sunUniforms.uSunLight.value.r;
    const noon = light();
    sun.update(at(17), DT, true, 1);
    expect(light()).toBeLessThan(0.6 * noon);
  });
});
