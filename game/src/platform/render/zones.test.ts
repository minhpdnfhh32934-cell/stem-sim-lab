import { describe, expect, it } from 'vitest';
import rooms from '../../content/rooms.json';
import { RoomDefinitionSchema, ZONES } from '../../world/definitions';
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

  it('a room without a zone has none', () => {
    expect(zoneOf({})).toBeNull();
    expect(zoneOf({ zone: 'waves' })).toBe(ZONE_COLORS.waves);
  });
});
