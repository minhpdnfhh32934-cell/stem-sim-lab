import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../core/math';
import { bundledContent } from '../content';
import { ItemDefinitionSchema } from '../gameplay/item';
import { RoomDefinitionSchema } from './definitions';
import {
  DEFAULT_DOOR_NEAR_M,
  DORMANCY,
  VISIBLE_NEAR_MARGIN_M,
  awakeRooms,
  footprintOf,
  passagesBetween,
  sharedWall,
  visibleRooms,
  wallShown,
  type Passage,
} from './dormancy';

// Which rooms are drawn: the passages of the shipped Physics wing (Phase N11: the gallery and its
// rooms) found with their sliding doors, and the rule — the player's room, what is seen through doorless openings and open doors,
// and what lies behind a closed door the player is near (with a gap before it sleeps again).

const rooms = (bundledContent.rooms as unknown[]).map((raw) => RoomDefinitionSchema.parse(raw));
const items = new Map(
  (bundledContent.items as unknown[]).map((raw) => {
    const item = ItemDefinitionSchema.parse(raw);
    return [item.id, item] as const;
  }),
);
/** The Physics wing of Phase N11: the gallery and its open rooms, each behind its own door. */
const WING = ['physics-lab', 'phys-kinematics', 'phys-electricity', 'phys-field-booth'];
const wing = rooms.filter((r) => WING.includes(r.id));
const sliders = wing.flatMap((room) =>
  room.placements
    .filter((p) => items.get(p.item)?.slider)
    .map((p) => ({
      id: `${room.id}/${p.id}`,
      x: p.position[0],
      z: p.position[2],
      near: items.get(p.item)?.slider?.near,
    })),
);

describe('passages of the Physics wing', () => {
  const passages = passagesBetween(wing, sliders);

  it('joins the gallery to Kinematics and Electricity, and Electricity to the booth, each by its door', () => {
    const pairs = passages.map((p) => [...p.rooms].sort().join(' – ')).sort();
    expect(pairs).toEqual([
      'phys-electricity – phys-field-booth',
      'phys-electricity – physics-lab',
      'phys-kinematics – physics-lab',
    ]);
    // No room joins another through a doorless opening: each can sleep on its own (spec §2).
    for (const p of passages) {
      expect(p.closers.length, p.rooms.join(' – ')).toBe(2);
      expect(p.near).toBe(2.2);
    }
  });

  it('finds no passage between rooms that do not share a doorway', () => {
    expect(
      passagesBetween(
        wing.filter((r) => r.id === 'phys-kinematics' || r.id === 'phys-field-booth'),
        sliders,
      ),
    ).toEqual([]);
  });
});

const PASSAGES: Passage[] = [
  { rooms: ['lab', 'bay'], x: 0, z: -10, closers: ['bay-door'] },
  { rooms: ['lab', 'store'], x: 5, z: 0, closers: [] }, // a doorless opening
  { rooms: ['bay', 'yard'], x: 0, z: -20, closers: ['yard-door'] },
];
const ALL = ['lab', 'bay', 'store', 'yard'];
const shut = () => 0;
const at = (x: number, z: number, room: string | null = 'lab') => ({ x, z, room });

describe('awake rooms', () => {
  it('wakes the player’s room and what a doorless opening shows, not what a far shut door hides', () => {
    expect([...awakeRooms(ALL, PASSAGES, at(0, 0), shut, new Set())].sort()).toEqual([
      'lab',
      'store',
    ]);
  });

  it('wakes the room behind a shut door within wakeM of it, before the door can open', () => {
    const near = at(0, -10 + DORMANCY.wakeM - 0.01);
    expect(awakeRooms(ALL, PASSAGES, near, shut, new Set()).has('bay')).toBe(true);
    // Not the room behind the bay's own door, 17 m away.
    expect(awakeRooms(ALL, PASSAGES, near, shut, new Set()).has('yard')).toBe(false);
  });

  it('keeps it awake out to sleepM, then lets it sleep', () => {
    const between = at(0, -10 + (DORMANCY.wakeM + DORMANCY.sleepM) / 2);
    expect(awakeRooms(ALL, PASSAGES, between, shut, new Set()).has('bay')).toBe(false);
    expect(awakeRooms(ALL, PASSAGES, between, shut, new Set(['lab', 'bay'])).has('bay')).toBe(true);
    const beyond = at(0, -10 + DORMANCY.sleepM + 0.01);
    expect(awakeRooms(ALL, PASSAGES, beyond, shut, new Set(['lab', 'bay'])).has('bay')).toBe(false);
  });

  it('shows through an open door however far, and from the room beyond it', () => {
    const open = (id: string) => (id === 'bay-door' ? 0.5 : 0);
    expect(awakeRooms(ALL, PASSAGES, at(0, 30), open, new Set()).has('bay')).toBe(true);
    // In the bay: its room, the lab behind its door (near) and the yard 9.5 m away (asleep).
    const inBay = awakeRooms(ALL, PASSAGES, at(0, -10.5, 'bay'), shut, new Set());
    expect([...inBay].sort()).toEqual(['bay', 'lab', 'store']);
  });

  it('in a doorway: the rooms on both sides and those awake before, not every room', () => {
    const doorway = awakeRooms(ALL, PASSAGES, at(0, -10, null), shut, new Set(['lab', 'store']));
    expect([...doorway].sort()).toEqual(['bay', 'lab', 'store']); // the yard, 10 m on, sleeps
  });

  it('wakes everything when the player stands in no room and near no doorway (a load in a wall)', () => {
    expect(awakeRooms(ALL, PASSAGES, at(0, 0, null), shut, new Set()).size).toBe(4);
  });
});

describe('visible rooms (door-gated visibility)', () => {
  const threshold = DEFAULT_DOOR_NEAR_M + VISIBLE_NEAR_MARGIN_M; // 2.7 m

  it('hides an awake room behind a shut door farther than near + 0.5 m', () => {
    // 5 m from the bay door: within wakeM (7 m) so bay is awake, yet > 2.7 m so hidden.
    const player = at(0, -5);
    const awake = awakeRooms(ALL, PASSAGES, player, shut, new Set());
    expect(awake.has('bay')).toBe(true);
    expect([...visibleRooms(awake, PASSAGES, player, shut)].sort()).toEqual(['lab', 'store']);
  });

  it('shows the room behind a shut door once within near + 0.5 m, honouring custom slider near', () => {
    const awake = new Set(ALL);
    const justInside = at(0, -10 + threshold - 0.01);
    const justOutside = at(0, -10 + threshold + 0.01);
    expect(visibleRooms(awake, PASSAGES, justInside, shut).has('bay')).toBe(true);
    expect(visibleRooms(awake, PASSAGES, justOutside, shut).has('bay')).toBe(false);

    // Custom slider near = 3.0 m -> threshold 3.5 m.
    const custom: Passage[] = [{ rooms: ['lab', 'bay'], x: 0, z: -10, closers: ['d'], near: 3.0 }];
    expect(visibleRooms(awake, custom, at(0, -6.55), shut).has('bay')).toBe(true);
    expect(visibleRooms(awake, custom, at(0, -6.45), shut).has('bay')).toBe(false);
  });

  it('shows a room as soon as any of its door leaves opens > 0, and never rooms outside awake', () => {
    const twoLeaves: Passage[] = [
      { rooms: ['lab', 'bay'], x: 0, z: -10, closers: ['leaf-a', 'leaf-b'] },
    ];
    const crack = (id: string) => (id === 'leaf-b' ? 0.01 : 0);
    // Far from the door (10 m), one leaf cracked open -> visible when awake.
    expect(visibleRooms(new Set(['lab', 'bay']), twoLeaves, at(0, 0), crack).has('bay')).toBe(true);
    // Not in awake -> stays excluded from visible.
    expect(visibleRooms(new Set(['lab']), twoLeaves, at(0, 0), crack).has('bay')).toBe(false);
  });

  it('follows a doorless chain transitively regardless of distance', () => {
    const chain: Passage[] = [
      { rooms: ['lab', 'hall'], x: 5, z: 0, closers: [] },
      { rooms: ['hall', 'alcove'], x: 25, z: 0, closers: [] },
      { rooms: ['alcove', 'vault'], x: 40, z: 0, closers: ['vault-door'] },
    ];
    const awake = new Set(['lab', 'hall', 'alcove', 'vault']);
    expect([...visibleRooms(awake, chain, at(0, 0), shut)].sort()).toEqual([
      'alcove',
      'hall',
      'lab',
    ]);
  });

  it('handles a nested booth behind a room transitively (gallery <-> room <-> booth)', () => {
    const nested: Passage[] = [
      { rooms: ['gallery', 'elec'], x: 2, z: 2.125, closers: ['door-e'], near: 2.2 },
      { rooms: ['elec', 'booth'], x: -2.75, z: 14.375, closers: ['door-b'], near: 2.2 },
    ];
    const allAwake = new Set(['gallery', 'elec', 'booth']);
    const inGallery = at(0, 0, 'gallery'); // 2.9 m from door-e (> 2.7 m)

    // Both shut: only gallery.
    expect([...visibleRooms(allAwake, nested, inGallery, shut)].sort()).toEqual(['gallery']);
    // Outer open, inner shut & far: gallery + elec, booth hidden.
    const eOpen = (id: string) => (id === 'door-e' ? 0.4 : 0);
    expect([...visibleRooms(allAwake, nested, inGallery, eOpen)].sort()).toEqual([
      'elec',
      'gallery',
    ]);
    // Both open: gallery -> elec -> booth all visible transitively.
    const bothOpen = (id: string) => (id === 'door-e' || id === 'door-b' ? 0.4 : 0);
    expect([...visibleRooms(allAwake, nested, inGallery, bothOpen)].sort()).toEqual([
      'booth',
      'elec',
      'gallery',
    ]);
    // Outer shut (far), inner open: intermediate room is hidden, so booth is NOT visible either.
    const bOpenOnly = (id: string) => (id === 'door-b' ? 1 : 0);
    expect([...visibleRooms(allAwake, nested, inGallery, bOpenOnly)].sort()).toEqual(['gallery']);

    // Inside booth at the bench (3.1 m from door-b > 2.7 m), door-b shut: only booth visible even though elec is awake.
    const atBench = at(-2.4, 17.45, 'booth');
    expect([...visibleRooms(allAwake, nested, atBench, shut)].sort()).toEqual(['booth']);
    // From booth with both doors open: booth -> elec -> gallery all visible.
    expect([...visibleRooms(allAwake, nested, atBench, bothOpen)].sort()).toEqual([
      'booth',
      'elec',
      'gallery',
    ]);
  });

  it('in a doorway: shows both sides of the doorway and their doorless neighbours, not far shut rooms', () => {
    const allAwake = new Set(ALL);
    const doorway = visibleRooms(allAwake, PASSAGES, at(0, -10, null), shut);
    expect([...doorway].sort()).toEqual(['bay', 'lab', 'store']); // yard behind shut door 10 m on stays hidden
  });

  it('in no room and near no doorway (load in a wall): falls back to all awake rooms', () => {
    const awake = new Set(['lab', 'store']);
    expect([...visibleRooms(awake, PASSAGES, at(0, 0, null), shut)].sort()).toEqual([
      'lab',
      'store',
    ]);
  });

  it('with the shipped Physics wing: hides Kinematics behind its shut door > 2.7 m away, reveals it near the door or on a leaf opening', () => {
    const passages = passagesBetween(wing, sliders);
    const wingIds = wing.map((r) => r.id);
    const kinematics = passages.find((p) => p.rooms.includes('phys-kinematics'))!;
    expect(kinematics.closers.length).toBeGreaterThan(0);

    // In the gallery 5.1 m from Kinematics' door: within wakeM (7 m), so the room is awake (and
    // Electricity's too, 4 m off), but > 2.7 m from either door, so neither is drawn.
    const fiveM = at(kinematics.x + 5, kinematics.z + 1.2, 'physics-lab');
    const awake = awakeRooms(wingIds, passages, fiveM, shut, new Set());
    expect(awake.has('phys-kinematics')).toBe(true);
    expect(awake.has('phys-electricity')).toBe(true);
    expect(awake.has('phys-field-booth')).toBe(false); // behind Electricity's far door
    expect([...visibleRooms(awake, passages, fiveM, shut)]).toEqual(['physics-lab']);

    // Within 2.7 m (1.9 m) with the doors still shut: drawn ahead of the slide.
    const nearDoor = at(kinematics.x + 1.5, kinematics.z + 1.2, 'physics-lab');
    expect(visibleRooms(awake, passages, nearDoor, shut).has('phys-kinematics')).toBe(true);

    // Back at 5.1 m, as soon as a single leaf opens (> 0): drawn at once.
    const firstLeaf = kinematics.closers[0]!;
    const oneOpen = (id: string) => (id === firstLeaf ? 0.05 : 0);
    expect(visibleRooms(awake, passages, fiveM, oneOpen).has('phys-kinematics')).toBe(true);
  });
});

// 2026-12-13 (N11 Tier 2, item C): a doorway's frame stands in the wall between two rooms but is
// placed in one of them; drawn with that room alone, its inner trim vanished from inside the other
// room once the door shut. The renderer draws such a piece while either room is drawn.
describe('pieces in a shared wall', () => {
  const turn = (rotationY = 0) => [0, Math.sin(rotationY / 2), 0, Math.cos(rotationY / 2)] as const;
  const sharedOf = (placement: (typeof wing)[number]['placements'][number]) => {
    const item = items.get(placement.item);
    if (!item) throw new Error(placement.item);
    return sharedWall(
      footprintOf(placement.position, turn(placement.rotationY), item.visual.size),
      wing,
    );
  };

  it('finds each doorway frame of the Physics wing in the wall of the two rooms its door joins', () => {
    const passages = passagesBetween(wing, sliders)
      .map((p) => [...p.rooms].sort().join(' – '))
      .sort();
    const frames = wing.flatMap((room) =>
      room.placements
        .filter((p) => items.get(p.item)?.tags.includes('decor'))
        .flatMap((p) => {
          const rooms = sharedOf(p);
          return rooms ? [{ item: p.item, rooms: [...rooms].sort().join(' – ') }] : [];
        }),
    );
    // Only the frames: every other piece of decor stands in one room.
    expect(frames.map((f) => f.item)).toEqual([
      'starship-door-frame',
      'starship-door-frame',
      'starship-door-frame',
    ]);
    expect(frames.map((f) => f.rooms).sort()).toEqual(passages);
  });

  // Two rooms either side of a 0.25 m wall (only what sharedWall reads of a room).
  const lab = { id: 'lab', bounds: { min: [0, 0, 0] as Vec3, max: [10, 4, 10] as Vec3 } };
  const bay = { id: 'bay', bounds: { min: [0, 0, 10.25] as Vec3, max: [10, 4, 20] as Vec3 } };

  it('leaves a piece inside one room, or flush with its wall, to that room', () => {
    expect(sharedWall(footprintOf([5, 0, 5], turn(), [2, 2, 0.4]), [lab, bay])).toBeNull();
    // Flush with the lab's side of the wall: it does not reach into the bay.
    expect(sharedWall(footprintOf([5, 0, 9.8], turn(), [2, 2, 0.4]), [lab, bay])).toBeNull();
  });

  it('puts a piece straddling the wall in both rooms, turned or not', () => {
    expect(sharedWall(footprintOf([5, 0, 10.125], turn(), [2.6, 3, 0.4]), [lab, bay])).toEqual([
      'lab',
      'bay',
    ]);
    // Turned a quarter, its width lies along z: in the wall only if it crosses the wall's thickness.
    expect(
      sharedWall(footprintOf([5, 0, 10.125], turn(Math.PI / 2), [0.4, 3, 2.6]), [lab, bay]),
    ).toEqual(['lab', 'bay']);
    expect(
      sharedWall(footprintOf([5, 0, 10.125], turn(Math.PI / 2), [0.1, 3, 2.6]), [lab, bay]),
    ).toBeNull();
  });

  it('draws a piece in a shared wall while either of its rooms is drawn', () => {
    const shown = (visible: string[]) => wallShown(['lab', 'bay'], (id) => visible.includes(id));
    expect(shown(['lab', 'bay'])).toBe(true);
    expect(shown(['lab'])).toBe(true);
    expect(shown(['bay'])).toBe(true); // inside the bay, the lab's door shut
    expect(shown([])).toBe(false); // both asleep or hidden
  });
});
