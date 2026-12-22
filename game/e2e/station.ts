import { expect, type Page } from '@playwright/test';
import { type ItemDefinition, ItemDefinitionSchema } from '../src/gameplay/item';
import { PHASE_N11_STATIONS } from '../src/persistence/phaseN11';
import { PHASE_N11_DYNAMICS } from '../src/persistence/phaseN11Dynamics';
import { PHASE_N11_ENERGY } from '../src/persistence/phaseN11Energy';
import { PHASE_N11_OPTICS } from '../src/persistence/phaseN11Optics';
import { PHASE_N11_MATTER } from '../src/persistence/phaseN11Matter';
import { PHASE_N11_WAVES } from '../src/persistence/phaseN11Waves';
import { PHASE_N11_MAGNETISM } from '../src/persistence/phaseN11Magnetism';
import { RoomDefinitionSchema } from '../src/world/definitions';
import { bundledContent } from './bundledContent';
import { type Aim, approach, position, use, type Vec3 } from './support';

// The Physics wing (Phase N11, docs/phase-n11-physics-wing.md) for the specs: every point a spec
// stands at or aims at is worked out here from the placements (the bundled content, no JSON module
// imported) and from each station's frame — its bench's (or floor rig's) centre on the floor and its
// turn (PHASE_N11_STATIONS, the migration's own record) — never written out as world coordinates
// in a spec. A spec names "the front of NL" (`NEWTON.stand`), "before shelf MS" (`SPEED.shelfStand`)
// or a point of a station's frame (`NEWTON.at(0.3, 0.95, 0.1)`), and walks between rooms through
// their sliding doors (`walkTo`).
//
// Frames: local +z is the front of a bench (where the player stands to work it), local +x its right
// as seen from there… turned as three.js turns about +y (yaw 0 faces +z, π/2 faces +x): a local
// point (x, z) is at (cx + x·cos + z·sin, cz − x·sin + z·cos).

export const GALLERY = 'physics-lab';
export const KINEMATICS = 'phys-kinematics';
export const ELECTRICITY = 'phys-electricity';
export const BOOTH = 'phys-field-booth';
export const DYNAMICS = 'phys-dynamics';
export const ENERGY = 'phys-energy';
export const OPTICS = 'phys-optics';
export const MATTER = 'phys-matter';
/** Oscillations & Waves (N11 phase 3, 2026-12-15) and its ripple darkroom. */
export const WAVES = 'phys-waves';
export const RIPPLE_BOOTH = 'phys-ripple-booth';
export const MAGNETISM = 'phys-magnetism';
/** The scene the wing is (its id kept from the old hall). */
export const WING_SCENE = 'physics-lab';

export interface Floor {
  readonly x: number;
  readonly z: number;
}

const items = new Map(
  bundledContent.items.map((raw) => {
    const item = ItemDefinitionSchema.parse(raw);
    return [item.id, item] as const;
  }),
);

/** One placement of the wing as the game has it. */
export interface Placed {
  readonly roomId: string;
  readonly id: string;
  /** `<room>/<placement>`. */
  readonly entityId: string;
  readonly item: ItemDefinition;
  /** Its box's bottom centre. */
  readonly position: Vec3;
  readonly rotationY: number;
  readonly params: Record<string, unknown>;
}

const placements = new Map<string, Placed>();
for (const raw of bundledContent.rooms) {
  const room = RoomDefinitionSchema.parse(raw);
  for (const p of room.placements) {
    const item = items.get(p.item);
    if (!item) continue;
    placements.set(`${room.id}/${p.id}`, {
      roomId: room.id,
      id: p.id,
      entityId: `${room.id}/${p.id}`,
      item,
      position: [p.position[0], p.position[1], p.position[2]],
      rotationY: p.rotationY,
      params: p.params,
    });
  }
}

/** A placement of the bundled world by its entity id. */
export function placed(entityId: string): Placed {
  const p = placements.get(entityId);
  if (!p) throw new Error(`no placement "${entityId}"`);
  return p;
}

/** A placement's box centre (its bottom raised by half its height). */
export function centreOf(entityId: string): Vec3 {
  const p = placed(entityId);
  return [p.position[0], p.position[1] + p.item.visual.size[1] / 2, p.position[2]];
}

/** A frame on the floor: its origin (x, z) and its turn about +y (rad). */
export class Frame {
  constructor(
    readonly x: number,
    readonly z: number,
    readonly yaw: number,
  ) {}

  /** A point of the frame (y as it is: the floor is level). */
  at(lx: number, y: number, lz: number): Vec3 {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    return [this.x + lx * c + lz * s, y, this.z - lx * s + lz * c];
  }

  /** A floor point of the frame. */
  floor(lx: number, lz: number): Floor {
    const [x, , z] = this.at(lx, 0, lz);
    return { x, z };
  }

  /** A world direction (unit) of the frame's local one. */
  axis(lx: number, ly: number, lz: number): Vec3 {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const v: Vec3 = [lx * c + lz * s, ly, -lx * s + lz * c];
    const n = Math.hypot(...v);
    return [v[0] / n, v[1] / n, v[2] / n];
  }

  /** Its turn in degrees, as the debug panel prints a heading. */
  get degrees(): number {
    return Math.round((this.yaw * 180) / Math.PI);
  }
}

/** A placement's own frame: its bottom centre and its turn. */
export const frameOf = (entityId: string): Frame => {
  const p = placed(entityId);
  return new Frame(p.position[0], p.position[2], p.rotationY);
};

/** A point of a placed item's frame measured from its box's centre (as `onApparatus`). */
export function onPlaced(entityId: string, lx: number, ly: number, lz: number): Vec3 {
  const p = placed(entityId);
  const [x, , z] = frameOf(entityId).at(lx, 0, lz);
  return [x, p.position[1] + p.item.visual.size[1] / 2 + ly, z];
}

/** Where to stand before a wall item (a board, a screen, a dock): `out` m before its face. */
export function before(entityId: string, out: number, along = 0): Floor {
  const p = placed(entityId);
  return frameOf(entityId).floor(along, p.item.visual.size[2] / 2 + out);
}

// ---- the open stations (nine, Dynamics' six; Energy's two, Optics' four, Matter's six, Magnetism's
// four; Waves' six) ---------------------------------------------------------------------------------

/** How far before a parts shelf's centre the player stands to take from it (m, stockTesting). */
export const BEFORE_STATION_SHELF = 1.1;

export interface WingStation {
  /** Its apparatus' placement id (the station's own: `launcher`, `newton`, …). */
  readonly key: string;
  readonly room: string;
  /** Its entity id, `<room>/<key>`. */
  readonly id: string;
  /** Its parts shelf's code (PM, NL, …): shelves PM1 (top) … PM3. */
  readonly code: string;
  /** Its bench's (or floor rig's) frame. */
  readonly frame: Frame;
  /** A placement of its room by id (`piece('tower-magnet')` → `phys-kinematics/tower-magnet`). */
  piece(name: string): string;
  /** A point of the bench frame. */
  at(lx: number, y: number, lz: number): Vec3;
  /** A floor point of the bench frame. */
  floor(lx: number, lz: number): Floor;
  /** Its apparatus as placed (at work on its bench, or its floor rig). */
  readonly apparatus: Placed;
  /** A point of the apparatus' frame from its box centre, as it stands at work. */
  onApparatus(lx: number, ly: number, lz: number): Vec3;
  /** Where it is worked from, facing it. */
  readonly stand: Floor;
  /** Its instruction board: the entity, its centre, where it is read from. */
  readonly boardId: string;
  readonly board: Vec3;
  readonly boardStand: Floor;
  /** Its parts shelf: the placement, and before its middle. */
  readonly shelf: Placed;
  readonly shelfStand: Floor;
}

interface StationSpec {
  readonly code: string;
  /** The stand in the bench frame (x along the bench, z out before it). */
  readonly stand: readonly [number, number];
  readonly board: string;
  /** How far before the board's face it is read from, and how far along it. */
  readonly boardOut?: number;
  readonly boardAlong?: number;
  /** How far before the shelf's centre (m): `BEFORE_STATION_SHELF` unless something is near. */
  readonly shelfOut?: number;
}

const SPECS: Record<string, StationSpec> = {
  // The launch pad: the barrel fires −z down the lane; its front (local +z) faces the east wall, a
  // stand 0.9 m out (the wall is 1.4 m off); its shelf PM behind it (+z) leaves 0.8 m to stand in.
  // Its board is on the east wall right over it: read from 0.9 m out and 0.9 m along, down the lane.
  launcher: {
    code: 'PM',
    stand: [0, 0.9],
    board: 'launcher-instructions',
    boardOut: 0.9,
    boardAlong: -0.9,
    shelfOut: 0.8,
  },
  speed: { code: 'MS', stand: [0, 1.45], board: 'speed-instructions' },
  // The drop tower's bay: worked from 1.4 m before its rail (its old desk's offset).
  tower: { code: 'FF', stand: [0, 1.4], board: 'tower-instructions' },
  newton: { code: 'NL', stand: [0, 1.45], board: 'newton-instructions' },
  circuit: { code: 'OL', stand: [0.1, 1.58], board: 'ohm-instructions' },
  emf: { code: 'CE', stand: [0.1, 1.58], board: 'emf-instructions' },
  power: { code: 'EP', stand: [0.1, 1.58], board: 'power-instructions' },
  rc: { code: 'CP', stand: [0.1, 1.58], board: 'rc-instructions' },
  // The booth is 4.5 m deep: its bench's stand 1.15 m out.
  field: { code: 'EF', stand: [0, 1.15], board: 'field-instructions', boardOut: 1.45 },
  // Dynamics (N11 phase 2a, 2026-12-14): five on wide benches against its walls, Hooke's spring
  // stand on its floor bay against the south wall (worked from 1.1 m before its column).
  atwood: { code: 'AT', stand: [0, 1.45], board: 'atwood-instructions' },
  spring: { code: 'HK', stand: [0, 1.1], board: 'spring-instructions' },
  incline: { code: 'IP', stand: [0, 1.45], board: 'incline-instructions' },
  whirl: { code: 'CM', stand: [0, 1.45], board: 'whirl-instructions' },
  forces: { code: 'FC', stand: [0, 1.45], board: 'forces-instructions' },
  lever: { code: 'MF', stand: [0, 1.45], board: 'lever-instructions' },
  // Energy & Momentum (N11 phase 2b, 2026-12-15): the energy track and the collision air track on
  // wide benches against its north wall.
  energy: { code: 'ME', stand: [0, 1.45], board: 'energy-instructions' },
  collision: { code: 'CO', stand: [0, 1.45], board: 'collision-instructions' },
  // Optics (N11 phase 2b, 2026-12-15): four on optics benches against the dim room's north and south walls.
  refraction: { code: 'RF', stand: [0, 1.15], board: 'refraction-instructions' },
  mirror: { code: 'MR', stand: [0, 1.15], board: 'mirror-instructions' },
  lens: { code: 'CL', stand: [0, 1.15], board: 'lens-instructions' },
  young: { code: 'DS', stand: [0, 1.15], board: 'young-instructions' },
  // Fluids, Heat & Gases (N11 phase 2b, 2026-12-15): six benchtop stations against west, north
  // and east walls (Charles's shelf CH: Optics' converging lens has CL).
  buoyancy: { code: 'BY', stand: [0, 1.45], board: 'buoyancy-instructions' },
  pressure: { code: 'LP', stand: [0, 1.45], board: 'pressure-instructions' },
  calorimeter: { code: 'SH', stand: [0, 1.45], board: 'calorimeter-instructions' },
  ice: { code: 'LH', stand: [0, 1.45], board: 'ice-instructions' },
  boyle: { code: 'BL', stand: [0, 1.45], board: 'boyle-instructions' },
  charles: { code: 'CH', stand: [0, 1.45], board: 'charles-instructions' },
  // Oscillations & Waves (N11 phase 3, 2026-12-15): four on wide benches against its walls, the
  // pendulum's gantry on its floor bay before the east wall (worked from 1.4 m before its front
  // post, as in the old hall's corner), the ripple tank on an optics bench in the darkroom (4 m
  // deep: its stand 1.15 m out, as the field booth's).
  pendulum: { code: 'PD', stand: [0, 1.4], board: 'pendulum-instructions' },
  resonance: { code: 'RS', stand: [0, 1.45], board: 'resonance-instructions' },
  sound: { code: 'SF', stand: [0, 1.45], board: 'sound-instructions' },
  string: { code: 'SW', stand: [0, 1.45], board: 'string-instructions' },
  tube: { code: 'SS', stand: [0, 1.45], board: 'tube-instructions' },
  ripple: { code: 'RT', stand: [0, 1.15], board: 'ripple-instructions', boardOut: 1.45 },
  // Magnetism & Nuclear (N11 phase 2b, 2026-12-15): four on wide benches, two against its east wall
  // (facing west), two against its south wall (facing north).
  balance: { code: 'MG', stand: [0, 1.45], board: 'balance-instructions' },
  induction: { code: 'EI', stand: [0, 1.45], board: 'induction-instructions' },
  generator: { code: 'AG', stand: [0, 1.45], board: 'generator-instructions' },
  decay: { code: 'RD', stand: [0, 1.45], board: 'decay-instructions' },
};

const shelfOut = new Map<string, number>();

function station(key: string): WingStation {
  const dynamics = PHASE_N11_DYNAMICS[key];
  const energy = PHASE_N11_ENERGY[key];
  const optics = PHASE_N11_OPTICS[key];
  const matter = PHASE_N11_MATTER[key];
  const magnetism = PHASE_N11_MAGNETISM[key];
  const move =
    PHASE_N11_STATIONS[key] ??
    (dynamics && { to: DYNAMICS, now: dynamics.now }) ??
    (energy && { to: ENERGY, now: energy.now }) ??
    (optics && { to: OPTICS, now: optics.now }) ??
    (matter && { to: MATTER, now: matter.now }) ??
    PHASE_N11_WAVES[key] ??
    (magnetism && { to: MAGNETISM, now: magnetism.now });
  const spec = SPECS[key];
  if (!move || !spec) throw new Error(`${key} is no open station of the wing`);
  const room = move.to;
  const piece = (name: string) => `${room}/${name}`;
  const frame = new Frame(move.now[0], move.now[1], move.now[2]);
  const apparatus = placed(piece(key));
  const boardId = piece(spec.board);
  const shelf = [...placements.values()].find(
    (p) => p.roomId === room && p.params.cabinet === spec.code,
  );
  if (!shelf) throw new Error(`no shelf ${spec.code} in ${room}`);
  const out = spec.shelfOut ?? BEFORE_STATION_SHELF;
  shelfOut.set(shelf.entityId, out);
  return {
    key,
    room,
    id: piece(key),
    code: spec.code,
    frame,
    piece,
    at: (lx, y, lz) => frame.at(lx, y, lz),
    floor: (lx, lz) => frame.floor(lx, lz),
    apparatus,
    onApparatus: (lx, ly, lz) => onPlaced(apparatus.entityId, lx, ly, lz),
    stand: frame.floor(spec.stand[0], spec.stand[1]),
    boardId,
    board: centreOf(boardId),
    boardStand: before(boardId, spec.boardOut ?? 1.5, spec.boardAlong ?? 0),
    shelf,
    shelfStand: before(shelf.entityId, out - shelf.item.visual.size[2] / 2),
  };
}

export const LAUNCHER = station('launcher');
export const SPEED = station('speed');
export const TOWER = station('tower');
export const NEWTON = station('newton');
export const OHM = station('circuit');
export const EMF = station('emf');
export const POWER = station('power');
export const RC = station('rc');
export const FIELD = station('field');
export const ATWOOD = station('atwood');
export const HOOKE = station('spring');
export const INCLINE = station('incline');
export const WHIRL = station('whirl');
export const FORCES = station('forces');
export const LEVER = station('lever');
export const BUOYANCY = station('buoyancy');
export const PRESSURE = station('pressure');
export const CALORIMETER = station('calorimeter');
export const ICE = station('ice');
export const BOYLE = station('boyle');
export const CHARLES = station('charles');
export const DYNAMICS_STATIONS = [ATWOOD, HOOKE, INCLINE, WHIRL, FORCES, LEVER];
export const ENERGY_TRACK = station('energy');
export const COLLISION = station('collision');
export const ENERGY_STATIONS = [ENERGY_TRACK, COLLISION];
export const REFRACTION = station('refraction');
export const MIRROR = station('mirror');
export const LENS = station('lens');
export const YOUNG = station('young');
export const OPTICS_STATIONS = [REFRACTION, MIRROR, LENS, YOUNG];
export const MATTER_STATIONS = [BUOYANCY, PRESSURE, CALORIMETER, ICE, BOYLE, CHARLES];
export const PENDULUM = station('pendulum');
export const RESONANCE = station('resonance');
export const SOUND = station('sound');
export const STRING = station('string');
export const TUBE = station('tube');
export const RIPPLE = station('ripple');
export const WAVES_STATIONS = [PENDULUM, RESONANCE, SOUND, STRING, TUBE, RIPPLE];
export const BALANCE = station('balance');
export const INDUCTION = station('induction');
export const GENERATOR = station('generator');
export const DECAY = station('decay');
export const MAGNETISM_STATIONS = [BALANCE, INDUCTION, GENERATOR, DECAY];
export const WING_STATIONS = [
  ...[LAUNCHER, SPEED, TOWER, NEWTON, OHM, EMF, POWER, RC, FIELD],
  ...DYNAMICS_STATIONS,
  ...ENERGY_STATIONS,
  ...OPTICS_STATIONS,
  ...MATTER_STATIONS,
  ...WAVES_STATIONS,
  ...MAGNETISM_STATIONS,
];

/**
 * How far before a store's centre the player stands to take from it (m): a station's parts shelf
 * at arm's length (open, no doors), any other store (the circuit bench's spares CB, a tablet dock)
 * clear of where a cabinet's doors would swing.
 */
export const beforeStore = (cabinetId: string): number => shelfOut.get(cabinetId) ?? 1.55;

// ---- the teacher's areas, the docks, the doors ---------------------------------------------------

/** A room's teacher area: its whiteboard, demonstration bench, wall screen and tablet dock. */
export interface TeacherArea {
  readonly room: string;
  readonly whiteboard: Vec3;
  readonly demoBench: Frame;
  readonly screen: string;
  readonly dock: string;
}

const teacher = (room: string): TeacherArea => ({
  room,
  whiteboard: centreOf(`${room}/whiteboard`),
  demoBench: frameOf(`${room}/demo-bench`),
  screen: `${room}/wall-screen`,
  dock: `${room}/dock`,
});
export const K_TEACHER = teacher(KINEMATICS);
export const E_TEACHER = teacher(ELECTRICITY);
export const D_TEACHER = teacher(DYNAMICS);
export const O_TEACHER = teacher(OPTICS);
export const M_TEACHER = teacher(MATTER);
/** Dynamics' first tablet, on its dock TD. */
export const D_TABLET = `${DYNAMICS}/tablet-1`;
export const A_TEACHER = teacher(ENERGY);
/** Energy & Momentum's first tablet, on its dock TA. */
export const A_TABLET = `${ENERGY}/tablet-1`;
/** Optics' first tablet, on its dock TO. */
export const O_TABLET = `${OPTICS}/tablet-1`;
/** Fluids, Heat & Gases' first tablet, on its dock TM. */
export const M_TABLET = `${MATTER}/tablet-1`;
export const W_TEACHER = teacher(WAVES);
/** Waves' first tablet, on its dock TW. */
export const W_TABLET = `${WAVES}/tablet-1`;
/** Magnetism & Nuclear (G: M is Matter's): its teacher's area and first tablet, on its dock TG. */
export const G_TEACHER = teacher(MAGNETISM);
export const G_TABLET = `${MAGNETISM}/tablet-1`;

/** The middle of a room's floor (its bounds'), at eye height. */
export function roomMiddle(roomId: string): Vec3 {
  const raw = bundledContent.rooms.find((r) => (r as { id: string }).id === roomId);
  if (!raw) throw new Error(`no room "${roomId}"`);
  const { min, max } = RoomDefinitionSchema.parse(raw).bounds;
  return [(min[0] + max[0]) / 2, 1.6, (min[2] + max[2]) / 2];
}

/** One sliding door between two rooms of the wing: its leaves and a point either side of it. */
export interface WingDoor {
  readonly leaf: string;
  /** The room the door's placements are in, and the room it opens into. */
  readonly outer: string;
  readonly inner: string;
  readonly centre: Floor;
  /** 1.1 m either side of the opening, on the line through it. */
  readonly outside: Floor;
  readonly inside: Floor;
}

function door(
  outer: string,
  name: string,
  inner: string,
  innerSide: 1 | -1,
  axis: 'z' | 'x' = 'z',
): WingDoor {
  const frame = placed(`${outer}/door-${name}-frame`);
  const [x, , z] = frame.position;
  const step = (s: number): Floor => (axis === 'x' ? { x: x + s * 1.1, z } : { x, z: z + s * 1.1 });
  return {
    leaf: `${outer}/door-${name}-leaf-a`,
    outer,
    inner,
    centre: { x, z },
    outside: step(-innerSide),
    inside: step(innerSide),
  };
}
export const K_DOOR = door(GALLERY, 'kinematics', KINEMATICS, -1);
export const E_DOOR = door(GALLERY, 'electricity', ELECTRICITY, 1);
export const BOOTH_DOOR = door(ELECTRICITY, 'booth', BOOTH, 1);
export const D_DOOR = door(GALLERY, 'dynamics', DYNAMICS, -1);
export const A_DOOR = door(GALLERY, 'energy', ENERGY, -1);
export const M_DOOR = door(GALLERY, 'matter', MATTER, -1);
export const O_DOOR = door(GALLERY, 'optics', OPTICS, 1, 'x');
export const W_DOOR = door(GALLERY, 'waves', WAVES, 1);
export const RIPPLE_DOOR = door(WAVES, 'ripple', RIPPLE_BOOTH, 1);
export const G_DOOR = door(GALLERY, 'magnetism', MAGNETISM, 1);
export const WING_DOORS = [
  ...[K_DOOR, E_DOOR, BOOTH_DOOR, D_DOOR, A_DOOR, M_DOOR, O_DOOR],
  ...[W_DOOR, RIPPLE_DOOR, G_DOOR],
];

/** The gallery's hub door (inter-scene, unchanged): its entity and its centre. */
export const HUB_DOOR = { id: `${GALLERY}/door-hub`, at: centreOf(`${GALLERY}/door-hub`) };

/** The coming-soon fronts on the gallery's walls (topic → entity id). */
export const SOON_FRONTS = [...placements.values()]
  .filter((p) => p.roomId === GALLERY && p.item.id === 'coming-soon-portal')
  .map((p) => ({ id: p.entityId, topic: String(p.params.topic), at: centreOf(p.entityId) }));

/** The room the player is in, from the debug panel. */
export async function roomNow(page: Page): Promise<string> {
  const text = await page.locator('.debug-text').innerText();
  return /Room:\s+(\S+)/.exec(text)?.[1] ?? '—';
}

/**
 * The doors from `from` to `to`, in order (the wing is a tree: gallery → K | D | A | M | O | G | E →
 * booth | W → the ripple darkroom).
 */
function route(from: string, to: string): { door: WingDoor; out: boolean }[] {
  const up = (room: string): WingDoor | undefined => WING_DOORS.find((d) => d.inner === room);
  const chain = (room: string): string[] => {
    const rooms = [room];
    for (let d = up(room); d; d = up(d.outer)) rooms.push(d.outer);
    return rooms;
  };
  const a = chain(from);
  const b = chain(to);
  const common = a.find((r) => b.includes(r)) ?? GALLERY;
  const steps: { door: WingDoor; out: boolean }[] = [];
  for (const r of a.slice(0, a.indexOf(common))) steps.push({ door: up(r)!, out: true });
  for (const r of b.slice(0, b.indexOf(common)).reverse()) steps.push({ door: up(r)!, out: false });
  return steps;
}

/**
 * Walks to a floor point of room `room`, through the sliding doors on the way (each opens as the
 * player walks up to it): before each door, through it, on.
 */
export async function walkTo(page: Page, aim: Aim, room: string, point: Floor, within = 0.3) {
  await page.waitForTimeout(300); // the 4 Hz debug text
  const from = await roomNow(page);
  for (const { door: d, out } of route(from, room)) {
    const [a, b] = out ? [d.inside, d.outside] : [d.outside, d.inside];
    await approach(page, aim, a.x, a.z);
    await approach(page, aim, b.x, b.z);
  }
  await approach(page, aim, point.x, point.z, within);
  await expect.poll(() => roomNow(page)).toBe(room);
}

/** Where the player stands now, on the floor. */
export async function floorNow(page: Page): Promise<Floor> {
  const [x, , z] = await position(page);
  return { x, z };
}

/**
 * Reads a station's instruction board (E: Inspect) from before it: on the wall above the bench's
 * back, it is out of reach from the bench's stand.
 */
export async function readBoard(page: Page, aim: Aim, station: WingStation) {
  await approach(page, aim, station.boardStand.x, station.boardStand.z);
  await use(page, aim, station.board, station.boardId, 'Inspect');
}

// ---- the free-form circuit bench (Electricity; moved whole from the old hall) ----------------------

const TRAINER = `${ELECTRICITY}/circuit-trainer`;
/**
 * The free-form circuit bench: its trainer board on the circuit table, the parts cabinet and the
 * CO₂ extinguisher beside it. Points are of the trainer's frame (its centre on the table top, local
 * +z its front, where the player stands).
 */
export const CIRCUIT_TABLE = {
  room: ELECTRICITY,
  trainer: TRAINER,
  cabinet: `${ELECTRICITY}/circuit-cabinet`,
  extinguisher: `${ELECTRICITY}/co2-extinguisher`,
  frame: frameOf(TRAINER),
  /** A placement of the bench by id (`part('part-lamp-6-1')`). */
  part: (name: string) => `${ELECTRICITY}/${name}`,
  at: (lx: number, y: number, lz: number) => frameOf(TRAINER).at(lx, y, lz),
  floor: (lx: number, lz: number) => frameOf(TRAINER).floor(lx, lz),
};

// ---- the air track (Newton's second law) as it stands at work on its bench -------------------------

/** The air track's frame: its box's centre on the bench top, its +x towards the pulley end. */
export const TRACK = frameOf(NEWTON.id);
/**
 * A point of the air track at `along` m from the glider card's start, `up` m over the bench top,
 * `out` m towards the player's side (its frame's +z).
 */
export const onTrack = (along: number, up: number, out = 0): Vec3 =>
  TRACK.at(-0.45 + along, NEWTON.apparatus.position[1] + up, out);
