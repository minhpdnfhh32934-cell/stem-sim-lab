import { describe, expect, it } from 'vitest';
import laboratories from '../../content/laboratories.json';
import open from '../../content/open-subjects.json';
import rooms from '../../content/rooms.json';
import { RoomDefinitionSchema } from '../../world/definitions';
import { DARK_SKIRTING, SKIRTING, skirtingOf } from './shellLook';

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
