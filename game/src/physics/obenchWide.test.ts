import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../core/math';
import { bootTestGame, lookAt, placePlayer } from '../game/testing';
import { takeFromShelf, walk } from '../game/stockTesting';
import { computeStagingLayout } from '../gameplay/experiment/stationLayout';
import { workPoint } from '../gameplay/experiment/workPositions';
import { type ItemDefinition, ItemDefinitionSchema } from '../gameplay/item';
import { type Placement, RoomDefinitionSchema } from '../world/definitions';
import { buildNavGrid, findPath, nearestFree, regionAt } from '../world/navGrid';
import { oldPhysicsHall } from '../game/parkedPhysics';

// Phase N8-obench: the physics-lab O-shaped bench ring widened inwards by +1/3 (×4/3 depth) while
// keeping its outer footprint unchanged.
// N8 ring desk (Phú 2026-12-11, "one seamless piece"): one `ring-desk` draws the O over its benches
// (joined: drawn only while focused or outlined); whirl-bench back in line (outer edge -4, it stood
// 0.1 m in), and joints fill the holes the benches left (0.83 m at both east corners, 0.2 m in the
// middle of the east side between pressure- and boyle-bench, 3 mm slits
// at the west corners). 2026-12-12: a sixth joint closes the way in on the west side (|z| < 0.9,
// 1.8 m between calorimeter- and ice-bench): one continuous O. Every station's work front faces out,
// and the set-down on the inner strip below is done from outside, reaching over the band.

const H = 1 / 60;
const LAB = 'physics-lab';
const OLD_DEPTH = 0.8;
const NEW_DEPTH = (OLD_DEPTH * 4) / 3;

const RING_NORTH = [
  'speed-bench',
  'collision-bench',
  'energy-bench',
  'whirl-bench',
  'buoyancy-bench',
  'forces-bench',
  'lever-bench',
  'newton-bench',
] as const;
const RING_SOUTH = [
  'ohm-bench',
  'power-bench',
  'emf-bench',
  'rc-bench',
  'balance-bench',
  'induction-bench',
  'generator-bench',
  'decay-bench',
] as const;
const RING_EAST = ['pressure-bench', 'boyle-bench'] as const;
const RING_WEST = ['calorimeter-bench', 'ice-bench'] as const;
const ALL_RING = [...RING_NORTH, ...RING_SOUTH, ...RING_EAST, ...RING_WEST];

/** The O-hall stands only in the parked hall since Phase N11 (parkedPhysics.ts). */
const hall = oldPhysicsHall();
const items = new Map<string, ItemDefinition>(
  (hall.items as unknown[]).map((raw) => {
    const item = ItemDefinitionSchema.parse(raw);
    return [item.id, item] as const;
  }),
);
const itemOf = (id: string) => items.get(id);
const physicsRoom = RoomDefinitionSchema.parse(
  (hall.rooms as { id: string }[]).find((r) => r.id === LAB),
);

function footprint(p: Placement): [x0: number, x1: number, z0: number, z1: number] {
  const [w, , d] = itemOf(p.item)!.visual.size;
  const quarter = Math.abs(Math.sin(p.rotationY)) > 0.5;
  const [hx, hz] = quarter ? [d / 2, w / 2] : [w / 2, d / 2];
  return [p.position[0] - hx, p.position[0] + hx, p.position[2] - hz, p.position[2] + hz];
}

describe('physics-lab O-shaped bench widened inwards (×4/3 band width)', () => {
  it('widens every ring bench band to 4/3 of before while keeping the outer extent unchanged', () => {
    // Standard lab-bench (used in other rooms and the teacher's corner) stays 0.8 m deep.
    expect(itemOf('lab-bench')!.visual.size[2]).toBeCloseTo(OLD_DEPTH, 6);
    expect(itemOf('lab-bench-wide')!.visual.size[2]).toBeCloseTo(NEW_DEPTH, 5);
    expect(itemOf('lab-bench-wide')!.visual.size[0]).toBe(2);
    expect(itemOf('lab-bench-wide')!.visual.size[1]).toBe(0.9);

    const byId = new Map(physicsRoom.placements.map((p) => [p.id, p]));
    // Teacher's bench in the south-west corner is not part of the O-ring.
    expect(byId.get('bench')!.item).toBe('lab-bench');

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const id of ALL_RING) {
      const p = byId.get(id);
      expect(p, id).toBeDefined();
      expect(p!.item, id).toBe('lab-bench-wide');
      const [x0, x1, z0, z1] = footprint(p!);
      minX = Math.min(minX, x0);
      maxX = Math.max(maxX, x1);
      minZ = Math.min(minZ, z0);
      maxZ = Math.max(maxZ, z1);
    }

    // Overall outer footprint of the O-ring is unchanged: X [4, 20], Z [-4, 4].
    expect(minX).toBeCloseTo(4, 5);
    expect(maxX).toBeCloseTo(20, 5);
    expect(minZ).toBeCloseTo(-4, 5);
    expect(maxZ).toBeCloseTo(4, 5);

    // Each side kept its exact outer edge and grew inward by 1/3 * 0.8 m.
    for (const id of RING_NORTH) {
      const [, , z0, z1] = footprint(byId.get(id)!);
      // whirl-bench stood 0.1 m in (outer edge -3.9) until the ring desk lined it up.
      expect(z0, `${id} outer z`).toBeCloseTo(-4, 5);
      expect(z1 - z0, `${id} band width`).toBeCloseTo(NEW_DEPTH, 5);
    }
    for (const id of RING_SOUTH) {
      const [, , z0, z1] = footprint(byId.get(id)!);
      expect(z1, `${id} outer z`).toBeCloseTo(4, 5);
      expect(z1 - z0, `${id} band width`).toBeCloseTo(NEW_DEPTH, 5);
    }
    for (const id of RING_EAST) {
      const [x0, x1] = footprint(byId.get(id)!);
      expect(x1, `${id} outer x`).toBeCloseTo(20, 5);
      expect(x1 - x0, `${id} band width`).toBeCloseTo(NEW_DEPTH, 5);
    }
    for (const id of RING_WEST) {
      const [x0, x1] = footprint(byId.get(id)!);
      expect(x0, `${id} outer x`).toBeCloseTo(4, 5);
      expect(x1 - x0, `${id} band width`).toBeCloseTo(NEW_DEPTH, 5);
    }
  });

  it('keeps every ring bench work position at its exact pre-widening world position', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-male');
    await game.scenes.load(LAB);

    // Hard-coded original work position world [x, y, z] for all 20 ring benches before widening.
    const EXPECTED_WORK_POSITIONS: Readonly<Record<string, readonly [number, number, number]>> = {
      'speed-bench': [5, 0.9, -3.6],
      'collision-bench': [7, 0.9, -3.6],
      'energy-bench': [9, 0.9, -3.6],
      'whirl-bench': [11, 0.9, -3.6], // -3.5 until the ring desk lined the bench up (N8 ring desk)
      'buoyancy-bench': [13, 0.9, -3.6],
      'forces-bench': [15, 0.9, -3.6],
      'lever-bench': [17, 0.9, -3.6],
      'newton-bench': [19, 0.9, -3.6],
      'ohm-bench': [5, 0.9, 3.6],
      'power-bench': [7, 0.9, 3.6],
      'emf-bench': [9, 0.9, 3.6],
      'rc-bench': [11, 0.9, 3.6],
      'balance-bench': [13, 0.9, 3.6],
      'induction-bench': [15, 0.9, 3.6],
      'generator-bench': [17, 0.9, 3.6],
      'decay-bench': [19, 0.9, 3.6],
      'pressure-bench': [19.6, 0.9, -1.1],
      'boyle-bench': [19.6, 0.9, 1.1],
      'calorimeter-bench': [4.4, 0.9, -1.9],
      'ice-bench': [4.4, 0.9, 1.9],
    };

    const out: Vec3 = [0, 0, 0];
    for (const id of ALL_RING) {
      const bench = game.world.entity(`${LAB}/${id}`)!;
      workPoint(bench, bench.item.workPositions![0]!.at, out);
      const [ex, ey, ez] = EXPECTED_WORK_POSITIONS[id]!;
      expect(out[0], `${id} x`).toBeCloseTo(ex, 4);
      expect(out[1], `${id} y`).toBeCloseTo(ey, 4);
      expect(out[2], `${id} z`).toBeCloseTo(ez, 4);
    }

    // Staging layout keeps existing slots identical when they fit, and uses the new inner strip for overflow.
    const wide = itemOf('lab-bench-wide')!;
    const wp = wide.workPositions![0]!.at;
    const base: Readonly<Vec3> = [0.24, 0.42, 0.2];
    const compactPieces = [
      { piece: 'a', size: [0.12, 0.08, 0.12] as const },
      { piece: 'b', size: [0.12, 0.08, 0.12] as const },
    ];
    const oldSlots = computeStagingLayout(base, compactPieces, {
      surface: 'bench',
      width: 2,
      depth: OLD_DEPTH,
    });
    const wideSlots = computeStagingLayout(base, compactPieces, {
      surface: 'bench',
      width: wide.visual.size[0],
      depth: wide.visual.size[2],
      surfaceOffset: [-wp[0], -wp[1]],
    });
    for (let i = 0; i < oldSlots.length; i++) {
      expect(wideSlots[i]!.at[0]).toBeCloseTo(oldSlots[i]!.at[0], 5);
      expect(wideSlots[i]!.at[1]).toBeCloseTo(oldSlots[i]!.at[1], 5);
    }
    const manyPieces = Array.from({ length: 12 }, (_, i) => ({
      piece: `p${i}`,
      size: [0.35, 0.08, 0.2] as const,
    }));
    const overflowSlots = computeStagingLayout([0.8, 0.2, 0.3], manyPieces, {
      surface: 'bench',
      width: wide.visual.size[0],
      depth: wide.visual.size[2],
      surfaceOffset: [-wp[0], -wp[1]],
    });
    // Outer (+z) edge stays within +0.38 m; inner (-z) strip past -0.38 m is used for staging.
    expect(overflowSlots.every((s) => s.at[1] + s.size[2] / 2 <= 0.4 + 1e-4)).toBe(true);
    expect(overflowSlots.some((s) => s.at[1] < -0.38)).toBe(true);

    const grid = buildNavGrid([physicsRoom], itemOf);
    // The new inner strip of lever-bench (z = -3.05, formerly open floor) is now blocked.
    const col = Math.floor((17 - grid.minX) / grid.cell);
    const row = Math.floor((-3.05 - grid.minZ) / grid.cell);
    expect(grid.blocked[row * grid.cols + col]).toBe(1);

    game.dispose();
  });

  it('lets a small object be set down and rest on the new inner strip of the O-bench top', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-male');
    await game.scenes.load(LAB);
    for (let i = 0; i < 6; i++) game.update(H);

    // Take a small dynamic piece (50 g mass from cabinet A) and set it down on the newly added
    // inner strip of lever-bench (z = -3.05: past the old inner edge -3.2, inside the new -2.933).
    const pieceId = `${LAB}/lever-mass-left-1`;
    takeFromShelf(game, pieceId);
    expect(game.interaction.heldId).toBe(pieceId);

    const spot: Vec3 = [17, 0.9, -3.05];
    // From outside the ring (2026-12-12: its way in closed): before lever-bench's outer edge,
    // reaching over the band to its inner strip (1.4 m in, well within reach).
    walk(game, [
      [game.state.player.position[0], 0, -8.8],
      [17, 0, -8.8],
      [17, 0, -4.45],
    ]);
    placePlayer(game, [17, 0, -4.45]);
    lookAt(game, spot);
    for (let i = 0; i < 12; i++) game.update(H);

    const plan = game.physics.planSetDown();
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.surfaceId).toBe(`${LAB}/lever-bench`);
    }
    expect(game.physics.setDown()).toBe(true);
    for (let i = 0; i < 120; i++) game.update(H);

    const piece = game.world.entity(pieceId)!;
    const expectedY = 0.9 + piece.item.visual.size[1] / 2;
    expect(piece.pose.position[0]).toBeCloseTo(spot[0], 2);
    expect(piece.pose.position[1]).toBeCloseTo(expectedY, 2);
    expect(piece.pose.position[2]).toBeCloseTo(spot[2], 2);

    game.dispose();
  });
});

// N8 ring desk: the O read as one piece. Points sampled every 5 cm round the band (at its outer
// edge, middle and inner edge, 2 cm in) must all be on a ring piece's top at 0.9 m: in content
// (a static footprint) and in physics (a ray straight down hits it). No way in (2026-12-12).
const TOP = 0.9;
const BAND = NEW_DEPTH;
const RING_PIECES = new Set([
  'lab-bench-wide',
  'ring-desk-joint',
  'ring-desk-joint-short',
  'ring-desk-joint-narrow',
  'ring-desk-joint-wide',
]);

/** [x, z] points round the band of the O (outer extent X 4…20, Z −4…4), all the way round. */
function ringSamples(step = 0.05): [number, number][] {
  const out: [number, number][] = [];
  for (const across of [0.02, BAND / 2, BAND - 0.02]) {
    const [x0, x1, z0, z1] = [4 + across, 20 - across, -4 + across, 4 - across];
    for (let x = x0; x <= x1 + 1e-9; x += step) out.push([x, z0], [x, z1]);
    for (let z = z0; z <= z1 + 1e-9; z += step) {
      out.push([x1, z], [x0, z]);
    }
  }
  return out;
}

describe('physics-lab O-desk: one continuous piece (N8 ring desk)', () => {
  const ring = physicsRoom.placements.filter((p) => RING_PIECES.has(p.item));

  it('draws the O once, over the benches, and hides their boxes in it', () => {
    const desks = physicsRoom.placements.filter((p) => p.item === 'ring-desk');
    expect(desks).toHaveLength(1);
    const desk = itemOf('ring-desk')!;
    expect(desk.visual.prop).toBe('ring-desk');
    expect(desk.physical.body).toBe('none'); // drawing only: the benches and joints are its body
    expect(desk.interactions).toEqual([]);
    // Its box is the ring's outer extent, its top the benches' tops.
    const [x0, x1, z0, z1] = footprint(desks[0]!);
    expect([x0, x1, z0, z1]).toEqual([4, 20, -4, 4]);
    expect(desks[0]!.position[1] + desk.visual.size[1]).toBeCloseTo(TOP, 6);
    // Every ring piece is drawn by the desk (joined), static and as high as its top.
    expect(ring).toHaveLength(ALL_RING.length + 6); // six joints since 2026-12-12 (the west one)
    for (const p of ring) {
      const item = itemOf(p.item)!;
      expect(item.visual.joined, p.id).toBe(true);
      expect(item.physical.body, p.id).toBe('static');
      expect(p.position[1] + item.visual.size[1], p.id).toBeCloseTo(TOP, 6);
    }
  });

  it('leaves no hole in the band: every sampled point is on a piece (content footprints)', () => {
    const boxes = ring.map(footprint);
    const holes = ringSamples().filter(
      ([x, z]) =>
        !boxes.some(
          ([a, b, c, d]) => x >= a - 1e-5 && x <= b + 1e-5 && z >= c - 1e-5 && z <= d + 1e-5,
        ),
    );
    expect(holes).toEqual([]);
    // The way in is closed (2026-12-12): the middle of the west side is a piece's top.
    expect(boxes.some(([a, b, c, d]) => 4.5 >= a && 4.5 <= b && 0 >= c && 0 <= d)).toBe(true);
  });

  it('leaves no hole in the band in physics: a ray down at every sampled point lands on its top', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-male');
    await game.scenes.load(LAB);
    for (let i = 0; i < 3; i++) game.update(H);

    const pieces = new Set(ring.map((p) => `${LAB}/${p.id}`));
    const down: Vec3 = [0, -1, 0];
    const misses: string[] = [];
    for (const [x, z] of ringSamples()) {
      const hit = game.physics.castRay([x, 2, z], down, 3);
      const on =
        hit !== null && pieces.has(hit.entityId ?? '') && Math.abs(2 - hit.distance - TOP) < 1e-3;
      if (!on)
        misses.push(
          `${x.toFixed(2)},${z.toFixed(2)}: ${hit?.entityId ?? 'nothing'} ${hit?.distance}`,
        );
    }
    expect(misses).toEqual([]);
    // Where the way in was (2026-12-12): the west joint's top, not the floor.
    const west = game.physics.castRay([4.5, 2, 0], down, 3);
    expect(west?.entityId).toBe(`${LAB}/ring-desk-joint-w`);
    // The middle of the O is floor (reached only by climbing over the band).
    const floor = game.physics.castRay([12, 2, 0], down, 3);
    expect(floor?.entityId ?? 'the floor').not.toMatch(/bench|ring-desk/);
    expect(floor?.distance).toBeCloseTo(2, 3);
    game.dispose();
  });

  it('closes the O all round: its middle a floor of its own, every bench and its inner strip reached from outside', () => {
    const grid = buildNavGrid([physicsRoom], itemOf);
    const path: number[] = [];
    const blocked = (x: number, z: number) => {
      const col = Math.floor((x - grid.minX) / grid.cell);
      const row = Math.floor((z - grid.minZ) / grid.cell);
      return grid.blocked[row * grid.cols + col] === 1;
    };
    // The 0.83 m holes at the east corners (x 18.93…20, z ±2.10…2.93) were open floor; the west
    // way in (|z| < 0.9) was until 2026-12-12.
    for (const z of [-2.5, 2.5]) expect(blocked(19.5, z), `east corner z=${z}`).toBe(true);
    for (const z of [-0.8, 0, 0.8]) expect(blocked(4.5, z), `west side z=${z}`).toBe(true);
    // No walk into the middle, from the west (the hub's door side) or the east aisle.
    expect(findPath(grid, -3.5, 0, 12, 0, path)).toBe(0);
    expect(findPath(grid, 21.5, -2.5, 18, -2.5, path)).toBe(0);
    const outside = regionAt(grid, -3.5, 0);
    expect(outside).toBeGreaterThanOrEqual(0);
    expect(regionAt(grid, 12, 0)).not.toBe(outside);
    expect(regionAt(grid, 21.5, -2.5)).toBe(outside); // round the ring, outside it
    // Every ring bench has a stand point by its outer edge, on the floor outside the ring.
    const stand: [number, number] = [0, 0];
    for (const id of ALL_RING) {
      const p = physicsRoom.placements.find((q) => q.id === id)!;
      const [x0, x1, z0, z1] = footprint(p);
      const [mx, mz] =
        x0 <= 4 + 1e-5
          ? [x0, p.position[2]]
          : x1 >= 20 - 1e-5
            ? [x1, p.position[2]]
            : z0 <= -4 + 1e-5
              ? [p.position[0], z0]
              : [p.position[0], z1];
      expect(nearestFree(grid, mx, mz, 1.2, stand, outside), id).toBe(true);
      expect(findPath(grid, -3.5, 0, stand[0], stand[1], path), id).toBeGreaterThan(0);
    }
    // The far side of the band (lever-bench's inner edge): not within 1.2 m of the outside floor,
    // but within the guide's reach over a bench (1.6 m), and that stand point is outside the ring.
    expect(nearestFree(grid, 17, -2.95, 1.2, stand, outside)).toBe(false);
    expect(nearestFree(grid, 17, -2.95, 1.6, stand, outside)).toBe(true);
    expect(stand[1]).toBeLessThan(-4);
    expect(nearestFree(grid, 17, -2.95, 1.2, stand)).toBe(true); // without the part: the middle
    expect(stand[1]).toBeGreaterThan(-2.93);
  });
});
