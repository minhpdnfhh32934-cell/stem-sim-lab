import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  CommandSchema,
  PoseSchema,
  RoomEventSchema,
  SHARED_STATE_KEYS,
} from '../game/src/multiplayer/protocol';

/**
 * SimLab's LAN room server (Rust) checks every message of the game against lists of its own and
 * drops what it does not know, silently: a word the game gains must reach both sides.
 */
const rust = readFileSync('src-tauri/src/rooms/protocol.rs', 'utf8');
const listed = (name: string) => {
  const list = new RegExp(`const ${name}: \\[&str; \\d+\\] = \\[([^\\]]*)\\]`).exec(rust)?.[1];
  return [...(list ?? '').matchAll(/"([^"]+)"/g)].map(([, word]) => word);
};
/** Every `enum` of a schema, wherever it lies in it. */
const enums = (schema: z.ZodType) => {
  const found: string[][] = [];
  z.toJSONSchema(schema, {
    override: ({ jsonSchema }) => {
      if (Array.isArray(jsonSchema.enum)) found.push(jsonSchema.enum.map(String));
    },
  });
  return found;
};

describe('the LAN room server knows the words the game sends', () => {
  it.each([
    ['COMMANDS', CommandSchema],
    ['DOINGS', PoseSchema],
    ['SHARED_STATE_KEYS', RoomEventSchema],
    ['EMERGENCY_PHASES', RoomEventSchema],
    ['RESPONDER_MOVES', RoomEventSchema],
    ['RESPONDER_MODES', RoomEventSchema],
  ] as const)('%s', (name, schema) => {
    expect(listed(name).length).toBeGreaterThan(1);
    expect(enums(schema)).toContainEqual(listed(name));
  });

  it('the states kept alike are the ones the game names', () => {
    expect(listed('SHARED_STATE_KEYS')).toEqual([...SHARED_STATE_KEYS]);
  });
});
