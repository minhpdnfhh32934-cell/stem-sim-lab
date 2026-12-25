import { describe, expect, it } from 'vitest';
import { ZONES } from '../../world/definitions';
import { SHELF_ZONE_ACCENTS } from './shelfSigns';
import { ZONE_COLORS, zoneOf } from './zones';

describe('zone colours', () => {
  it("each zone's line is its shelf signs' accent", () => {
    expect(Object.keys(SHELF_ZONE_ACCENTS).sort()).toEqual([...ZONES].sort());
    for (const zone of ZONES) expect(ZONE_COLORS[zone].line).toBe(SHELF_ZONE_ACCENTS[zone]);
  });

  it('a room without a zone has none', () => {
    expect(zoneOf({})).toBeNull();
    expect(zoneOf({ zone: 'waves' })).toBe(ZONE_COLORS.waves);
  });
});
