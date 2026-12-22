import { describe, expect, it } from 'vitest';
import rooms from '../../content/rooms.json';
import { RoomDefinitionSchema } from '../../world/definitions';
import { shadeMap } from './roomShade';

const room = (id: string) => RoomDefinitionSchema.parse(rooms.find((r) => r.id === id));

/** The map's four values (0–255) at a place of the floor plan. */
function at(map: NonNullable<ReturnType<typeof shadeMap>>, x: number, z: number) {
  const [x0, z0, w, h] = map.box;
  const i = Math.floor((x - x0) * w * map.width);
  const j = Math.floor((z - z0) * h * map.height);
  const [floor = 0, tall = 0, walls = 0, bounce = 0] = map.data.subarray(
    (j * map.width + i) * 4,
    (j * map.width + i) * 4 + 4,
  );
  return { floor, tall, walls, bounce };
}

describe('the soft shade where things meet (#481)', () => {
  const kinematics = room('phys-kinematics');
  const { min, max } = kinematics.bounds;
  const middle = { x: (min[0] + max[0]) / 2, z: (min[2] + max[2]) / 2 };

  it('is deep in a corner, less along a wall, next to none in the middle, none outside', () => {
    const map = shadeMap([kinematics], []);
    if (!map) throw new Error('no map');
    const corner = at(map, min[0] + 0.15, min[2] + 0.15).floor;
    const wall = at(map, min[0] + 0.15, middle.z).floor;
    expect(corner).toBeGreaterThan(wall);
    expect(wall).toBeGreaterThan(60);
    expect(at(map, middle.x, middle.z).floor).toBeLessThan(5);
    expect(at(map, middle.x, middle.z).tall).toBeGreaterThan(0);
    expect(at(map, min[0] - 0.8, middle.z).tall).toBe(0);
  });

  it('a cabinet, turned as it stands, shades the floor round it but not the walls’ own', () => {
    const cabinet = { ...middle, hx: 1, hz: 0.2, yaw: Math.PI / 2 }; // its length along z
    const map = shadeMap([kinematics], [cabinet]);
    if (!map) throw new Error('no map');
    const beside = at(map, middle.x + 0.3, middle.z + 0.8);
    expect(beside.floor).toBeGreaterThan(80);
    expect(beside.walls).toBeLessThan(5);
    expect(at(map, middle.x + 0.8, middle.z).floor).toBeLessThan(30);
  });

  it('throws no light back in a darkroom', () => {
    const dark = shadeMap([{ ...kinematics, dark: true }], []);
    const lit = shadeMap([kinematics], []);
    if (!dark || !lit) throw new Error('no map');
    expect(at(dark, middle.x, middle.z).bounce).toBe(0);
    expect(at(lit, middle.x, middle.z).bounce).toBe(255);
  });

  it('is nothing without a room', () => {
    expect(shadeMap([], [])).toBeNull();
  });
});
