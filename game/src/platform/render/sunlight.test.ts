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
    const sun = new Sunlight();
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
    sun.update(at(8), true);
    expect(seen()).toEqual([-26]);
    sun.update(at(16), true);
    expect(seen()).toEqual([-20]);
    sun.update(at(23), true);
    expect(seen()).toEqual([]);
    sun.update(at(8), false); // Low
    expect(seen()).toEqual([]);
  });

  it('finds a round roof light, and lets nothing through it by night', () => {
    const disc = new THREE.CircleGeometry(1.5, 24).rotateX(Math.PI / 2).translate(1, 8.9, -3);
    const roof = roofOf(kinematics, disc);
    expect(roof?.at.toArray().map((v) => Math.round(v * 100) / 100)).toEqual([1, 8.9, -3, 1.5]);
    expect(roofOf(kinematics, pane('east', -20, -17))).toBeNull();
    const sun = new Sunlight();
    sun.look([], roof, null);
    sun.update(at(12), true);
    expect(sunUniforms.uSunRoof.value.w).toBeCloseTo(1.5);
    sun.update(at(1), true);
    expect(sunUniforms.uSunRoof.value.w).toBe(0);
  });
});
