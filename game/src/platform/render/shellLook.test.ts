import { describe, expect, it } from 'vitest';
import laboratories from '../../content/laboratories.json';
import open from '../../content/open-subjects.json';
import rooms from '../../content/rooms.json';
import { RoomDefinitionSchema } from '../../world/definitions';
import { DARK_SKIRTING, floorColorOf, SKIRTING, skirtingOf } from './shellLook';

describe("the rooms' skirting", () => {
  it('is light, but in the darkened rooms and those of the closed subjects as it was', () => {
    const shut = laboratories.filter((l) => !open.includes(l.type)).flatMap((l) => l.rooms);
    expect(shut).not.toEqual([]);
    for (const raw of rooms) {
      const room = RoomDefinitionSchema.parse(raw);
      const kept = room.dark || shut.includes(room.id);
      expect(skirtingOf(room), room.id).toBe(kept ? DARK_SKIRTING : SKIRTING);
    }
  });
});

describe("the rooms' floors", () => {
  it('take a little of their topic’s tone in the lit topic rooms, and no other', () => {
    const tones = new Set<string>();
    for (const raw of rooms) {
      const room = RoomDefinitionSchema.parse(raw);
      const floor = `#${floorColorOf(room).getHexString()}`;
      if (room.zone && !room.dark) tones.add(floor);
      else expect(floor, room.id).toBe(room.floorColor.toLowerCase());
    }
    expect(tones.size).toBe(7); // no two topics alike
  });
});
