import { describe, expect, it } from 'vitest';
import { resolveConfig } from '../core/config';
import { containsXZ, type Vec3 } from '../core/math';
import { Registry } from '../core/Registry';
import { bundledContent } from '../content';
import { buildContent, type RawContent } from '../game/content';
import type { Game } from '../game/Game';
import { bootTestGame, placePlayer } from '../game/testing';
import { BUILT_IN_BEHAVIORS } from '../gameplay/interaction/behaviors';
import { colliderCountOf } from '../gameplay/item';
import { BUILT_IN_MODELS } from '../simulation/models';
import { blockingPlacement, STAND_CLEARANCE, standsInside } from '../world/arrival';
import type { Opening, RoomDefinition } from '../world/definitions';
import { leadsInto, roomSlabs, WALL_THICKNESS as T } from '../world/roomGeometry';

// The shipped scenes in the real game, with real Rapier: where players stand, walk through
// doorways and meet walls, and what physics builds for each scene.

const H = 1 / 60;
/** The character controller's offset (PhysicsSystem): a stopped capsule is r + SKIN from a wall. */
const SKIN = 0.01;
/** Idle frames after placing the player, to settle the teleport. */
const SETTLE = 6;
/** A crossing starts this far (m) in front of the wall and ends at least as far past it. */
const INSIDE = 0.45;
/** Frames of walking that take a crossing from 0.45 m in front of the wall to 0.47 m past it. */
const CROSS = 32;
/** A wall probe starts this far (m) in front of the wall. */
const PROBE = 0.5;

const content = buildContent(bundledContent, {
  behaviors: new Registry('behaviour', BUILT_IN_BEHAVIORS),
  models: new Registry('simulation model', BUILT_IN_MODELS),
});
const itemOf = (id: string) => content.items.tryGet(id);
const tallest = content.characters
  .all()
  .reduce((a, b) => (b.appearance.heightM > a.appearance.heightM ? b : a)).id;
const worlds = content.scenes.all().flatMap((s) => (s.kind === 'world' ? [s] : []));
const roomsOf = (sceneId: string) =>
  worlds.find((s) => s.id === sceneId)!.rooms.map((id) => content.rooms.get(id));
/** The capsule radius the test game runs with (bootTestGame uses the default config). */
const { radius } = resolveConfig().player;

/** An opening into another room of its scene, seen from the room it belongs to. */
interface Doorway {
  readonly name: string;
  readonly scene: string;
  readonly room: RoomDefinition;
  readonly next: RoomDefinition;
  readonly opening: Opening;
  /** Its wall runs along x (north and south walls). */
  readonly alongX: boolean;
  /** Facing out through it (yaw 0 looks along −z). */
  readonly yaw: number;
  /** The floor point `along` its wall, `inside` m in front of the wall face (negative: past it). */
  at(along: number, inside: number): Vec3;
  /** How far `p` is in front of the wall face, and where it is along the wall. */
  read(p: Readonly<Vec3>): { inside: number; along: number };
}

function doorway(
  scene: string,
  room: RoomDefinition,
  next: RoomDefinition,
  opening: Opening,
): Doorway {
  const { min, max } = room.bounds;
  const alongX = opening.wall === 'north' || opening.wall === 'south';
  const outward = opening.wall === 'west' || opening.wall === 'north' ? -1 : 1;
  const face = { west: min[0], east: max[0], north: min[2], south: max[2] }[opening.wall];
  return {
    name: `${room.id} → ${next.id}`,
    scene,
    room,
    next,
    opening,
    alongX,
    yaw: Math.atan2(alongX ? 0 : -outward, alongX ? -outward : 0),
    at: (along, inside) => {
      const across = face - outward * inside;
      return alongX ? [along, min[1], across] : [across, min[1], along];
    },
    read: (p) => ({
      inside: outward * (face - (alongX ? p[2] : p[0])),
      along: alongX ? p[0] : p[2],
    }),
  };
}

const doorways = worlds.flatMap((scene) => {
  const rooms = scene.rooms.map((id) => content.rooms.get(id));
  return rooms.flatMap((room) =>
    room.openings.flatMap((opening) => {
      const next = rooms.find((other) => other !== room && leadsInto(room, opening, other));
      return next ? [doorway(scene.id, room, next, opening)] : [];
    }),
  );
});

/**
 * The wall on each side of each doorway, probed from where a player can stand: STAND_CLEARANCE
 * beside the opening, free of walls and objects where the probe starts and where it stops.
 */
const walls = doorways.flatMap((door) =>
  [-1, 1].flatMap((side) => {
    const { room, opening } = door;
    const along = opening.center + side * (opening.width / 2 + STAND_CLEARANCE);
    const [x, , z] = door.at(along, PROBE);
    const stop = door.at(along, radius + SKIN);
    const free = (px: number, pz: number) => blockingPlacement(room, itemOf, px, pz) === null;
    if (!standsInside(room, x, z) || !free(x, z) || !free(stop[0], stop[2])) return [];
    const beside = door.alongX ? (side < 0 ? 'west' : 'east') : side < 0 ? 'north' : 'south';
    return [{ name: `${room.id} ${opening.wall} wall, ${beside} of the doorway`, door, along }];
  }),
);

/** A new game as the tallest character, jumped to `sceneId` (setup only; doors: arrival.test). */
async function start(sceneId: string, raw?: RawContent): Promise<Game> {
  const { game } = await bootTestGame(raw ? { content: raw } : {});
  await game.newGame(tallest);
  await game.scenes.load(sceneId);
  return game;
}

/** Every hinged item of the scene swung open (from the spawn: clear of every swing). */
function openHinged(game: Game) {
  const hinged = [...game.world.allEntities()].filter((e) => e.item.hinged);
  for (const e of hinged) game.entityStates.set(e.id, 'open', true);
  frames(game, 90);
  for (const e of hinged) expect(game.hinges.fraction(e.id), e.id).toBe(1);
}

function frames(game: Game, count: number) {
  for (let i = 0; i < count; i++) game.update(H);
}

/** Holds forward for `count` frames, then lets go for one (the room is announced a frame late). */
function walk(game: Game, count: number) {
  game.input.press('moveForward');
  frames(game, count);
  game.input.release('moveForward');
  game.update(H);
}

describe('standing at each scene spawn', () => {
  it.each(worlds.map((scene) => [scene.id, scene] as const))('%s', async (sceneId, scene) => {
    const game = await start(sceneId);
    frames(game, 30);
    const [x, y, z] = scene.spawn.position;
    const { position, grounded, roomId } = game.state.player;
    expect(position[0]).toBeCloseTo(x, 4);
    expect(position[2]).toBeCloseTo(z, 4);
    expect(Math.abs(position[1] - y)).toBeLessThan(0.005);
    expect(grounded).toBe(true);
    expect(roomId).toBe(roomsOf(sceneId).find((r) => containsXZ(r.bounds, x, z))?.id);
    game.dispose();
  });
});

describe('walking straight through every doorway, both ways', () => {
  it.each(doorways.map((door) => [door.name, door] as const))('%s', async (_name, door) => {
    const { room, next, opening } = door;
    const from = door.at(opening.center, INSIDE);
    expect(standsInside(room, from[0], from[2])).toBe(true);
    expect(blockingPlacement(room, itemOf, from[0], from[2])).toBeNull();
    const game = await start(door.scene);
    openHinged(game); // walked through open (the washroom door; UX3.1)
    placePlayer(game, from, door.yaw);
    frames(game, SETTLE);
    const before = door.read(game.state.player.position);
    walk(game, CROSS);
    const { position, grounded, roomId } = game.state.player;
    const after = door.read(position);
    const travel = before.inside - after.inside;
    expect(-after.inside - T).toBeGreaterThanOrEqual(INSIDE); // that far into the next room
    expect(Math.abs(travel - CROSS * game.config.player.walkSpeed * H)).toBeLessThanOrEqual(0.002);
    expect(Math.abs(after.along - before.along)).toBeLessThan(1e-3); // not deflected by a jamb
    expect(Math.abs(position[1] - room.bounds.min[1])).toBeLessThan(0.005);
    expect(grounded).toBe(true);
    expect(roomId).toBe(next.id);
    game.dispose();
  });
});

describe('the wall beside each doorway', () => {
  it('is probed from every side a player can stand on', () => {
    // Not probed: the corridor's west side (lockers), the teacher room's west side (0.1 m from
    // the west wall) and both sides in the bathroom (0.5 m wall pieces, narrower than the
    // capsule with its clearance; probed from the teacher room). Phase U-2: the larger Physics Lab
    // leaves room beside all its doorways (in T-1a benches stood against three of those walls).
    expect(walls.map((w) => w.name)).toEqual([
      'preparation-room north wall, west of the doorway',
      'preparation-room north wall, east of the doorway',
      'cleanroom-corridor south wall, east of the doorway',
      'teacher-room south wall, east of the doorway',
      // Phase N11: the gallery's walls beside the doors to Kinematics and Electricity, both sides of
      // each from inside the rooms but Kinematics' east side (the projectile cart against it), and
      // both sides of the booth's door from Electricity and from the booth.
      'physics-lab north wall, west of the doorway',
      'physics-lab north wall, east of the doorway',
      'physics-lab north wall, west of the doorway',
      'physics-lab north wall, east of the doorway',
      // Phase 2b: the gallery's wall beside Energy & Momentum's and Matter's doors, and those rooms' own.
      'physics-lab north wall, west of the doorway',
      'physics-lab north wall, east of the doorway',
      'physics-lab north wall, west of the doorway',
      'physics-lab north wall, east of the doorway',
      'physics-lab south wall, west of the doorway',
      'physics-lab south wall, east of the doorway',
      'physics-lab east wall, north of the doorway',
      'physics-lab east wall, south of the doorway',
      'physics-lab south wall, west of the doorway',
      'physics-lab south wall, east of the doorway',
      // N11 phase 2b: both sides of Magnetism & Nuclear's door, from the gallery and from the room.
      'physics-lab south wall, west of the doorway',
      'physics-lab south wall, east of the doorway',
      'phys-kinematics south wall, west of the doorway',
      'phys-electricity north wall, west of the doorway',
      'phys-electricity north wall, east of the doorway',
      'phys-electricity south wall, west of the doorway',
      'phys-electricity south wall, east of the doorway',
      'phys-field-booth north wall, west of the doorway',
      'phys-field-booth north wall, east of the doorway',
      'phys-dynamics south wall, west of the doorway',
      'phys-dynamics south wall, east of the doorway',
      'phys-energy south wall, west of the doorway',
      'phys-energy south wall, east of the doorway',
      'phys-optics west wall, north of the doorway',
      'phys-optics west wall, south of the doorway',
      'phys-matter south wall, west of the doorway',
      'phys-matter south wall, east of the doorway',
      // Phase N11 phase 3 (2026-12-15): Waves' doors, from the gallery and from inside; the ripple
      // darkroom's door from Waves and, inside, its east side only (its west piece is 0.75 m).
      'phys-waves north wall, west of the doorway',
      'phys-waves north wall, east of the doorway',
      'phys-waves south wall, west of the doorway',
      'phys-waves south wall, east of the doorway',
      'phys-ripple-booth north wall, east of the doorway',
      'phys-magnetism north wall, west of the doorway',
      'phys-magnetism north wall, east of the doorway',
      // Phase X: the Biology Lab's practice room (the Chemistry Lab's became one hall in Phase N1).
      // Phase N1 (Biology): the osmosis bench left the greenhouse door's north side.
      'biology-lab west wall, north of the doorway',
      'biology-lab west wall, south of the doorway',
      'biology-annex east wall, north of the doorway',
      'biology-annex east wall, south of the doorway',
    ]);
  });

  it.each(walls.map((w) => [w.name, w] as const))('%s stops the player', async (_name, w) => {
    const { door, along } = w;
    const game = await start(door.scene);
    placePlayer(game, door.at(along, PROBE), door.yaw);
    frames(game, SETTLE);
    const before = door.read(game.state.player.position);
    walk(game, 60);
    const after = door.read(game.state.player.position);
    expect(Math.abs(after.inside - (game.config.player.radius + SKIN))).toBeLessThan(0.002);
    expect(Math.abs(after.along - before.along)).toBeLessThan(0.002);
    expect(game.state.player.roomId).toBe(door.room.id);
    game.dispose();
  });
});

describe('physics bodies and colliders of each world scene', () => {
  const counts: [string, number, number][] = [
    ['preparation-room', 17, 39], // UX3.1: the PPE cabinet's 5 carcass colliders and 2 leaves
    // UX3.1: the washroom door (its body, no collider; its leaf); Phase F-1: its cabinet opens
    // (two leaves, a carcass of seven)
    ['teacher-room', 16, 38],
    ['simlab-hub', 41, 54], // Phase Y: + the teacher's capsule; F-2: + the laptop; − the directory sign (2026-11-14)
    // 14C+: the range's refraction, Ohm's law and incline stations; + 7 benches: 7 apparatus,
    // 7 desks and 4 benches under them. Phase T-1a: the wing rebuilt — every bench station on a
    // lab bench (5 more), 19 benches kept for the planned experiments, the teacher's cabinets and
    // sink.
    ['physics-lab', 217, 813], // Merged 4: + Magnetism & Nuclear (+17 bodies, +64 colliders); Merged 3: + Waves and its ripple darkroom (+25 bodies, +106 colliders on top of the 2b rooms); Merged 2b: + Fluids, Heat & Gases (+24 bodies, +152 colliders on top of Energy & Momentum and Optics); Merged 2b: + Optics (+18 bodies, +58 colliders on top of Energy & Momentum); Phase N11 phase 2b: + Energy & Momentum (a body for the room, its two benches and apparatus — the energy track, the air track —, two parts shelves, the demonstration bench, the dock, the wall screen; its door's two leaves in the gallery in place of the coming-soon front: +11 bodies, +73 colliders); Phase N11 phase 2a: + Dynamics (a body per room, its six benches and apparatus, six parts shelves, the demonstration bench, the dock, the wall screen; its door's two leaves in the gallery in place of the coming-soon front); Phase N11: the wing by topic room — the O-desk, its benches and joints, the shared cabinets, racks and deep shelves gone; a bench and a parts shelf per station, three doors (six leaves), the teacher's areas, the circuit bench moved whole (its cabinet's two leaves open as before); before it the hall: 2026-12-12: the O-desk's west way in closed by a sixth joint (+1 body, +1 collider); N8 ring desk: five joints under the O-desk where its benches left holes (+5 bodies, +5 colliders; the desk itself has no body); Phase N8-solid: compound colliders for pendulum-stand (+4), drop-tower (+3), spring-stand (+6), atwood-machine (+2); Phase N7b: the air track and the energy track kept on the long rack; the incline ramp, the optical bench and the double-slit bench kept on a second long rack (3 bodies out, the rack in); the whirling apparatus, the generator, the pressure tank, the launcher and the photogate rail kept on the deep shelves, two more deep units (T, U) beside them; the buoyancy rig, the oscilloscope bench, the string vibrator, the electric field display, the ripple tank, the resonance tube rig and the resonance rig kept on the deep shelves; the force board, current balance, induction coil, decay counter, calorimeter, ice funnels and Boyle syringe kept in the new cabinet I (+1 cabinet, its sign and 4 labels); the three work mats and their baseboards (cabinet I, E2), the ray-optics board, mirror board and gas column (cabinet G) kept in stores (−27 bodies, −3 colliders); Phase N7a: the air track, the lever pivot, Ohm's law's mat and baseboard in stores (−4 bodies, −4 colliders), the long rack and the deep shelves (+2 bodies, +13 colliders); Phase N5-C: five desks gone (string, tube, sound, field, decay: −5 bodies, −5 colliders; their pieces in the cabinets' stock); Phase N5-B: the booth's five optics and waves desks gone (−5 bodies, −5 colliders; their pieces in the cabinets' stock; two of its benches 1.2 m short, as many bodies); Phase N5-A: specific heat, latent heat, Boyle, Charles and liquid pressure by hand, their desks gone (−5 bodies, −5 colliders; their pieces in the cabinets' stock); Phase N4-B: the magnetic force, induction and the AC generator by hand, their desks gone (−3 bodies, −3 colliders; their pieces in the cabinets' stock); Phase N3 (A–D merged): thirteen mechanics experiments by hand, their desks gone (−13 bodies, −13 colliders; their pieces in the cabinets' stock); Phase N2: the air track and Ohm's law by hand, their desks gone (−2; their pieces in the cabinets' stock), Ohm's baseboard on its bench (+1); the pendulum by hand, its desk gone (−1; its 8 pieces and the six tablets in the cabinets' stock); N2 (room): eight glass-fronted cabinets (a carcass of 8 and two leaves each) and the wall screen (+25 bodies, +81 colliders; the stock's pieces have none until taken); Phase N1: the range's room and two doors' four leaves gone, the walls cut anew (−5 bodies, −14 colliders); Phase U: six sliding door leaves; T-2: speed, forces, lever, pressure; T-3: seven more; T-4: six more; the ripple tank, the electric field; the air track, the Atwood machine; Phase X: the AC generator; Phase E-1: the circuit bench, board, parts cabinet (carcass and two leaves) and its 37 parts (+42 bodies, +49 colliders); E-2: the 12 V battery and the CO₂ extinguisher (+2); F-1: its two cabinets open (+4 bodies, +18 colliders)
    // The titration, reaction-rate and heating stations: no desks (the heating plate stands on a
    // bench). The dilution slice adds 19 bodies and 26 colliders: the reagent cabinet (8 carcass
    // boxes, 2 leaves), its 13 dynamic glass items, the colorimeter, the white tile and the pipette
    // rack (a collider each).
    // Phase B's titration bench: the retort stand (3 colliders: foot, tile, rod) in place of the 2D
    // rig, 11 dynamic glass items and a pipette rack: +12 bodies, +14 colliders.
    // Phase N1: one hall — one room body, the annex door's leaves gone; + the O-bench's 14 pieces,
    // a fume hood and 7 cabinets; − the east island and its stools; fewer wall slabs.
    ['chemistry-lab', 125, 192], // Phase N8-solid: hollow colliders for tit-flask-250 (+22), electrolysis-cell (+14), soap-pot (+15); the annex door's two leaves (2026-11-14); + the light switch; T-5: the solubility station's bench, desk and apparatus; Phase X: the practice room's stations (3 each)
    ['biology-lab', 85, 101], // Phase N1 (Biology): the cabinets A–F and the incubator, three more plant shelves and the greenhouse's potting sink (+11 each); the annex door's two leaves (2026-11-14); four stations: their apparatus and the benches under them (the enzyme rig's own since Phase L), no desks (they work in workspaces); T-6: the transpiration station's bench, desk and potometer; T-6b: each new station's bench, desk and apparatus (respiration, pea cross, mark and recapture, food tests); Phase X: the practice room (its walls, door and twelve stations)
  ];

  it.each(counts)('%s: %i bodies, %i colliders', async (sceneId, bodies, colliders) => {
    // A fixed body per room holding its shell slabs, a body per solid (a hinged one: its carcass,
    // a collider per box, and a kinematic body per leaf), and the player's capsule.
    const rooms = roomsOf(sceneId);
    // A piece in its cabinet's stock (`params.shelf`, Phase N2) has no body until it is taken.
    const solids = rooms
      .flatMap((r) => r.placements)
      .filter((p) => typeof p.params.shelf !== 'string')
      .map((p) => itemOf(p.item))
      .filter((item) => item && item.physical.body !== 'none');
    const own = solids.reduce((sum, i) => sum + 1 + (i?.hinged?.leaves.length ?? 0), 0);
    // A tilting board's boxes (and the stand's rod that stays) are colliders of its body too (the
    // inclined plane at work on its bench, Dynamics: N11 phase 2a).
    const tilts = (i: (typeof solids)[number]) =>
      (i?.tilting?.boxes.length ?? 0) + (i?.tilting?.still?.length ?? 0);
    const shapes = solids.reduce((sum, i) => sum + (i ? colliderCountOf(i) : 1) + tilts(i), 0);
    const slabs = rooms.reduce((sum, r) => sum + roomSlabs(r).length, 0);
    // Phase Y: a capsule (a body, a collider) for each person who lives in the scene.
    const people = ((bundledContent.npcs ?? []) as { scene: string }[]).filter(
      (npc) => npc.scene === sceneId,
    ).length;
    expect([rooms.length + own + 1 + people, slabs + shapes + 1 + people]).toEqual([
      bodies,
      colliders,
    ]);
    const game = await start(sceneId);
    game.update(H);
    expect(game.physics.stats()).toMatchObject({ bodies, colliders });
    game.dispose();
  });
});

describe('a doorway too small for the tallest character keeps it out', () => {
  const door = doorways.find((d) => d.room.id === 'preparation-room')!;

  it.each<[string, Partial<Opening>]>([
    ['0.5 m wide', { width: 0.5 }],
    ['1.7 m high', { height: 1.7 }],
  ])('%s', async (_name, change) => {
    const raw = structuredClone(bundledContent);
    for (const room of raw.rooms as { id: string; openings?: object[] }[]) {
      if (room.id === door.room.id || room.id === door.next.id) {
        Object.assign(room.openings![0]!, change);
      }
    }
    const game = await start(door.scene, raw);
    placePlayer(game, door.at(door.opening.center, INSIDE), door.yaw);
    frames(game, SETTLE);
    let entered = false;
    game.input.press('moveForward');
    for (let i = 0; i < CROSS; i++) {
      game.update(H);
      const [x, , z] = game.state.player.position;
      entered ||= containsXZ(door.next.bounds, x, z) || game.state.player.roomId === door.next.id;
    }
    game.input.release('moveForward');
    game.update(H);
    expect(entered).toBe(false);
    expect(game.state.player.roomId).toBe(door.room.id);
    game.dispose();
  });
});
