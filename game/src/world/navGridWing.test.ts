import { describe, expect, it } from 'vitest';
import { resolveConfig } from '../core/config';
import { bundledContent } from '../content';
import scenesJson from '../content/scenes.json';
import { type ItemDefinition, ItemDefinitionSchema } from '../gameplay/item';
import { type Placement, type RoomDefinition, RoomDefinitionSchema } from './definitions';
import { buildNavGrid, findPath, type NavGrid, nearestFree, regionAt } from './navGrid';

// The Physics wing reached on foot (Phase N11, docs/phase-n11-physics-wing.md §6): on the floor grid
// of the Physics scene — the gallery and its open rooms — a path leads from the gallery's side of
// the hub door to every place a player works or fetches from: the front of every bench, every
// parts shelf, the boards, screens and tablet docks, the floor stations' stand points, both sides of
// every door and the coming-soon fronts. Read from the content, not from a list. The grid keeps the
// walker 0.4 m from everything (the navGrid default is 0.35 m), so a path found here is an aisle of
// at least 0.8 m all the way. Dynamics (phase 2a, N11 2026-12-14) is held to 1.2 m aisles from its
// door to each of its places, and so is each room opened since (phases 2b and 3, 2026-12-15) from
// its own door (Waves with its ripple darkroom).

const SCENE = 'physics-lab';
/** Half the least aisle (m): the grid's clearance. */
const HALF_AISLE = 0.4;
/** How far (m) out from a front a player stands to work at it or fetch from it. */
const STAND_OUT = 0.75;
/** How far (m) from that point the stand may be (the guide's reach is 1.2 m). */
const REACH = 0.8;
/** The gallery's side of the hub door. */
const HUB_DOOR: [number, number] = [-4.4, 0];

const items = new Map(
  (bundledContent.items as unknown[]).map((raw) => {
    const item = ItemDefinitionSchema.parse(raw);
    return [item.id, item] as const;
  }),
);
const itemOf = (id: string): ItemDefinition | undefined => items.get(id);
const rooms: RoomDefinition[] = (scenesJson.find((s) => s.id === SCENE)?.rooms ?? []).map((id) =>
  RoomDefinitionSchema.parse((bundledContent.rooms as { id: string }[]).find((r) => r.id === id)),
);
const grid: NavGrid = buildNavGrid(rooms, itemOf, { clearance: HALF_AISLE });
const { radius } = resolveConfig().player;

/** What a player works at or fetches from, worked from its front (+z of its turn). */
const FRONTED = new Set([
  'station-shelf',
  'station-shelf-dark',
  'deep-shelf',
  'tablet-dock',
  'whiteboard',
  'phys-wall-screen',
  'circuit-cabinet',
  'circuit-table',
  'coming-soon-portal',
]);
/** The floor stations' stand points (spec §3): the launcher worked from beside it, the tower's desk. */
const FLOOR_STANDS: Record<string, [number, number]> = {
  'phys-kinematics/launcher': [2.25, -3.8],
  'phys-kinematics/tower': [-2.75, -17.15],
  // Hooke's spring stand on its floor bay in Dynamics: worked from 1.1 m before its column.
  'phys-dynamics/spring': [8.4, -14.9],
  // The pendulum's gantry on its floor bay in Waves: worked from 1.4 m before its front post.
  'phys-waves/pendulum': [34.95, 7.2],
};

const isBench = (p: Placement) => itemOf(p.item)?.tags.includes('work-surface') === true;
/** A placement's front point: its centre out past its own depth by STAND_OUT, along its +z. */
function frontOf(p: Placement): [number, number] {
  const [, , d] = itemOf(p.item)!.visual.size;
  const out = d / 2 + STAND_OUT;
  return [p.position[0] + Math.sin(p.rotationY) * out, p.position[2] + Math.cos(p.rotationY) * out];
}

interface Target {
  readonly id: string;
  readonly at: [number, number];
}
const targets: Target[] = rooms.flatMap((room) =>
  room.placements.flatMap((p): Target[] => {
    const id = `${room.id}/${p.id}`;
    if (FLOOR_STANDS[id]) return [{ id, at: FLOOR_STANDS[id] }];
    if (isBench(p) || FRONTED.has(p.item)) return [{ id, at: frontOf(p) }];
    return [];
  }),
);
/** Both sides of each door between the scene's rooms: 0.6 m out from its leaves, at its middle. */
const doorSides: Target[] = rooms.flatMap((room) =>
  room.placements
    .filter((p) => p.item === 'starship-door-frame')
    .flatMap((p) => {
      const [x, , z] = p.position;
      const [sx, sz] = [Math.sin(p.rotationY) * 0.6, Math.cos(p.rotationY) * 0.6];
      return [
        { id: `${room.id}/${p.id} (+)`, at: [x + sx, z + sz] as [number, number] },
        { id: `${room.id}/${p.id} (−)`, at: [x - sx, z - sz] as [number, number] },
      ];
    }),
);

describe('the Physics wing on foot', () => {
  const region = regionAt(grid, ...HUB_DOOR);

  it('starts at the hub door, on a grid fine enough for the player', () => {
    expect(grid.cell).toBeLessThan(radius);
    expect(region).toBeGreaterThanOrEqual(0);
  });

  it('names every station, shelf, board, screen, dock, door and front it must reach', () => {
    const ids = new Set(targets.map((t) => t.id));
    for (const station of [
      'phys-kinematics/launcher',
      'phys-kinematics/speed-bench',
      'phys-kinematics/tower',
      'phys-kinematics/newton-bench',
      'phys-electricity/ohm-bench',
      'phys-electricity/emf-bench',
      'phys-electricity/power-bench',
      'phys-electricity/rc-bench',
      'phys-field-booth/field-bench',
      'phys-electricity/circuit-table',
      'phys-dynamics/incline-bench',
      'phys-dynamics/atwood-bench',
      'phys-dynamics/spring',
      'phys-dynamics/whirl-bench',
      'phys-dynamics/forces-bench',
      'phys-dynamics/lever-bench',
      'phys-energy/energy-bench',
      'phys-energy/collision-bench',
      'phys-optics/refraction-bench',
      'phys-optics/mirror-bench',
      'phys-optics/lens-bench',
      'phys-optics/young-bench',
      'phys-matter/buoyancy-bench',
      'phys-matter/pressure-bench',
      'phys-matter/calorimeter-bench',
      'phys-matter/ice-bench',
      'phys-matter/boyle-bench',
      'phys-matter/charles-bench',
      'phys-matter/sink-bench',
      'phys-waves/pendulum',
      'phys-waves/resonance-bench',
      'phys-waves/sound-bench',
      'phys-waves/string-bench',
      'phys-waves/tube-bench',
      'phys-ripple-booth/ripple-bench',
      'phys-magnetism/balance-bench',
      'phys-magnetism/induction-bench',
      'phys-magnetism/generator-bench',
      'phys-magnetism/decay-bench',
    ]) {
      expect(ids, station).toContain(station);
    }
    for (const code of [
      ...['pm', 'ms', 'ff', 'nl', 'ol', 'ce', 'ep', 'cp', 'cb'],
      ...['at', 'hk', 'ip', 'cm', 'fc', 'mf'],
      ...['me', 'co'],
      ...['rf', 'mr', 'cl', 'ds'],
      ...['by', 'lp', 'sh', 'lh', 'bl', 'ch'],
      ...['pd', 'rs', 'sf', 'sw', 'ss', 'rt'],
      ...['mg', 'ei', 'ag', 'rd'],
    ]) {
      expect(
        [...ids].some((id) => id.endsWith(`/shelf-${code}`)),
        code,
      ).toBe(true);
    }
    expect(targets.filter((t) => t.id.endsWith('/dock'))).toHaveLength(8);
    expect(targets.filter((t) => t.id.endsWith('/wall-screen'))).toHaveLength(8);
    expect(targets.filter((t) => t.id.endsWith('/whiteboard'))).toHaveLength(8);
    expect(targets.filter((t) => t.id.includes('/soon-'))).toHaveLength(0);
    // Ten doors: Kinematics, Electricity, the booth, Dynamics, Energy & Momentum, Matter, Optics,
    // Waves, the ripple darkroom, Magnetism & Nuclear.
    expect(doorSides).toHaveLength(20);
  });

  it('leads from the hub door to each of them along aisles of at least 0.8 m', () => {
    const out: number[] = [];
    const stand: [number, number] = [0, 0];
    const lost: string[] = [];
    for (const { id, at } of [...targets, ...doorSides]) {
      const reached =
        nearestFree(grid, at[0], at[1], REACH, stand, region) &&
        findPath(grid, HUB_DOOR[0], HUB_DOOR[1], stand[0], stand[1], out) > 0;
      if (!reached) lost.push(`${id} at (${at[0].toFixed(2)}, ${at[1].toFixed(2)})`);
    }
    expect(lost).toEqual([]);
  });

  it('leads from the Dynamics door to each of its places along aisles of at least 1.2 m', () => {
    const wide = buildNavGrid(rooms, itemOf, { clearance: 0.6 });
    const inside: [number, number] = [9, -3.2];
    const from = regionAt(wide, ...inside);
    expect(from).toBeGreaterThanOrEqual(0);
    const out: number[] = [];
    const stand: [number, number] = [0, 0];
    const lost: string[] = [];
    const own = [...targets, ...doorSides].filter((t) => t.id.startsWith('phys-dynamics/'));
    expect(own.length).toBeGreaterThanOrEqual(16);
    for (const { id, at } of own) {
      const reached =
        nearestFree(wide, at[0], at[1], REACH, stand, from) &&
        findPath(wide, inside[0], inside[1], stand[0], stand[1], out) > 0;
      if (!reached) lost.push(`${id} at (${at[0].toFixed(2)}, ${at[1].toFixed(2)})`);
    }
    expect(lost).toEqual([]);
  });

  it('leads from the Energy & Momentum door to each of its places along aisles of at least 1.2 m', () => {
    const wide = buildNavGrid(rooms, itemOf, { clearance: 0.6 });
    const inside: [number, number] = [21.5, -3.2];
    const from = regionAt(wide, ...inside);
    expect(from).toBeGreaterThanOrEqual(0);
    const out: number[] = [];
    const stand: [number, number] = [0, 0];
    const lost: string[] = [];
    const own = [...targets, ...doorSides].filter((t) => t.id.startsWith('phys-energy/'));
    expect(own.length).toBeGreaterThanOrEqual(8);
    for (const { id, at } of own) {
      const reached =
        nearestFree(wide, at[0], at[1], REACH, stand, from) &&
        findPath(wide, inside[0], inside[1], stand[0], stand[1], out) > 0;
      if (!reached) lost.push(`${id} at (${at[0].toFixed(2)}, ${at[1].toFixed(2)})`);
    }
    expect(lost).toEqual([]);
  });

  it('leads from the Optics door to each of its places along aisles of at least 1.2 m', () => {
    const wide = buildNavGrid(rooms, itemOf, { clearance: 0.6 });
    const inside: [number, number] = [39.3, 0];
    const from = regionAt(wide, ...inside);
    expect(from).toBeGreaterThanOrEqual(0);
    const out: number[] = [];
    const stand: [number, number] = [0, 0];
    const lost: string[] = [];
    const own = [...targets, ...doorSides].filter((t) => t.id.startsWith('phys-optics/'));
    expect(own.length).toBeGreaterThanOrEqual(12);
    for (const { id, at } of own) {
      const reached =
        nearestFree(wide, at[0], at[1], REACH, stand, from) &&
        findPath(wide, inside[0], inside[1], stand[0], stand[1], out) > 0;
      if (!reached) lost.push(`${id} at (${at[0].toFixed(2)}, ${at[1].toFixed(2)})`);
    }
    expect(lost).toEqual([]);
  });

  it('leads from the Matter door to each of its places along aisles of at least 1.2 m', () => {
    const wide = buildNavGrid(rooms, itemOf, { clearance: 0.6 });
    const inside: [number, number] = [31.75, -3.2];
    const from = regionAt(wide, ...inside);
    expect(from).toBeGreaterThanOrEqual(0);
    const out: number[] = [];
    const stand: [number, number] = [0, 0];
    const lost: string[] = [];
    const own = [...targets, ...doorSides].filter((t) => t.id.startsWith('phys-matter/'));
    expect(own.length).toBeGreaterThanOrEqual(17);
    for (const { id, at } of own) {
      const reached =
        nearestFree(wide, at[0], at[1], REACH, stand, from) &&
        findPath(wide, inside[0], inside[1], stand[0], stand[1], out) > 0;
      if (!reached) lost.push(`${id} at (${at[0].toFixed(2)}, ${at[1].toFixed(2)})`);
    }
    expect(lost).toEqual([]);
  });

  it('leads from the Waves door to each of its places and the darkroom’s along aisles of at least 1.2 m', () => {
    const wide = buildNavGrid(rooms, itemOf, { clearance: 0.6 });
    const inside: [number, number] = [26.5, 3.2];
    const from = regionAt(wide, ...inside);
    expect(from).toBeGreaterThanOrEqual(0);
    const out: number[] = [];
    const stand: [number, number] = [0, 0];
    const lost: string[] = [];
    const own = [...targets, ...doorSides].filter(
      (t) => t.id.startsWith('phys-waves/') || t.id.startsWith('phys-ripple-booth/'),
    );
    expect(own.length).toBeGreaterThanOrEqual(16);
    for (const { id, at } of own) {
      const reached =
        nearestFree(wide, at[0], at[1], REACH, stand, from) &&
        findPath(wide, inside[0], inside[1], stand[0], stand[1], out) > 0;
      if (!reached) lost.push(`${id} at (${at[0].toFixed(2)}, ${at[1].toFixed(2)})`);
    }
    expect(lost).toEqual([]);
  });

  it('leads from the Magnetism & Nuclear door to each of its places along aisles of at least 1.2 m', () => {
    const wide = buildNavGrid(rooms, itemOf, { clearance: 0.6 });
    const inside: [number, number] = [14.25, 3.2];
    const from = regionAt(wide, ...inside);
    expect(from).toBeGreaterThanOrEqual(0);
    const out: number[] = [];
    const stand: [number, number] = [0, 0];
    const lost: string[] = [];
    const own = [...targets, ...doorSides].filter((t) => t.id.startsWith('phys-magnetism/'));
    expect(own.length).toBeGreaterThanOrEqual(12);
    for (const { id, at } of own) {
      const reached =
        nearestFree(wide, at[0], at[1], REACH, stand, from) &&
        findPath(wide, inside[0], inside[1], stand[0], stand[1], out) > 0;
      if (!reached) lost.push(`${id} at (${at[0].toFixed(2)}, ${at[1].toFixed(2)})`);
    }
    expect(lost).toEqual([]);
  });

  it('keeps Kinematics open between the station wall and the launch lane', () => {
    const k = rooms.find((r) => r.id === 'phys-kinematics')!;
    // Every station's front (the west wall's benches, shelves and the tower, north of the teacher's
    // area) is west of x −3.85.
    const wall = k.placements.filter(
      (p) =>
        p.position[0] < -3 &&
        p.position[2] < -9 &&
        (isBench(p) || FRONTED.has(p.item) || p.item === 'drop-tower'),
    );
    expect(wall.length).toBeGreaterThanOrEqual(6);
    for (const p of wall) {
      const [w, , d] = itemOf(p.item)!.visual.size;
      const half = Math.abs(Math.sin(p.rotationY)) > 0.5 ? d / 2 : w / 2;
      expect(p.position[0] + half, p.id).toBeLessThanOrEqual(-3.85);
    }
    // Nothing stands in the lane (x 2.6–4.6, z −27.95 to −4.2) but its floor tape.
    const inLane = k.placements.filter((p) => {
      const item = itemOf(p.item)!;
      if (item.physical.body === 'none') return false;
      const [x, y, z] = p.position;
      return x > 2.6 && x < 4.6 && z < -4.25 && z > -27.95 && y < 5.7;
    });
    expect(inLane.map((p) => p.id)).toEqual([]);
  });
});
