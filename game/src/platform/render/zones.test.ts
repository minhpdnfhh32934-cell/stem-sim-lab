import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import rooms from '../../content/rooms.json';
import { RoomDefinitionSchema, ZONES } from '../../world/definitions';
import { floorTone, wallTone } from './dress/zones/flat';
import { SHELF_ZONE_ACCENTS, shelfZoneAccent } from './shelfSigns';
import { ZONE_COLORS, zoneOf } from './zones';

describe('zone colours', () => {
  it("each zone's line is its shelf signs' accent", () => {
    expect(Object.keys(SHELF_ZONE_ACCENTS).sort()).toEqual([...ZONES].sort());
    for (const zone of ZONES) expect(ZONE_COLORS[zone].line).toBe(SHELF_ZONE_ACCENTS[zone]);
  });

  it('each room of the Physics wing has the zone of its shelf signs', () => {
    const wing = rooms.filter((room) => room.id.startsWith('phys-'));
    expect(wing).toHaveLength(10);
    for (const room of wing) {
      const { zone } = RoomDefinitionSchema.parse(room);
      expect(zoneOf(zone ? { zone } : {})?.line, room.id).toBe(shelfZoneAccent(room.id));
    }
  });

  it('one colour, one room: a wall in the hue of its line, Kinematics told from Energy', () => {
    const hsl = (hex: string) => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 });
    /** Degrees between two hues round the circle. */
    const apart = (a: string, b: string) => {
      const d = Math.abs(hsl(a).h - hsl(b).h) * 360;
      return Math.min(d, 360 - d);
    };
    for (const zone of ZONES) {
      if (zone === 'optics') continue; // near black: its line is its only colour
      expect(apart(wallTone(zone), ZONE_COLORS[zone].line), zone).toBeLessThan(20);
    }
    expect(apart(wallTone('kinematics'), wallTone('energy'))).toBeGreaterThan(8);
    expect(hsl(wallTone('kinematics')).s).toBeLessThan(hsl(wallTone('energy')).s);
    // Red on a floor marks a danger: Magnetism's is grey.
    for (const hex of [floorTone('magnetism'), ZONE_COLORS.magnetism.pale]) {
      const { r, b } = new THREE.Color(hex);
      expect(r).toBeLessThanOrEqual(b);
    }
  });

  it('a room without a zone has none', () => {
    expect(zoneOf({})).toBeNull();
    expect(zoneOf({ zone: 'waves' })).toBe(ZONE_COLORS.waves);
  });
});
