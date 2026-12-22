import { readFileSync } from 'node:fs';

// The bundled items, scenes and rooms (with the lab pack's placements), as src/content/index.ts puts them
// together, read from the JSON files: Playwright's loader takes no JSON imports without an import
// attribute, which the game's own modules (built by Vite) do not carry.
const json = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../src/content/${name}`, import.meta.url), 'utf8'));

interface RawRoom {
  readonly id: string;
  readonly placements: readonly unknown[];
}
interface RawScene {
  readonly id: string;
  readonly kind: string;
  readonly rooms: readonly string[];
}
interface RawPlacements {
  readonly room: string;
  readonly placements: readonly unknown[];
}

const labPlacements = json('lab-placements.json') as readonly RawPlacements[];

export const bundledContent = {
  items: [...(json('core-items.json') as unknown[]), ...(json('items.json') as unknown[])],
  scenes: json('scenes.json') as readonly RawScene[],
  rooms: (json('rooms.json') as readonly RawRoom[]).map((room) => ({
    ...room,
    placements: [
      ...room.placements,
      ...labPlacements.flatMap((a) => (a.room === room.id ? a.placements : [])),
    ],
  })),
};
