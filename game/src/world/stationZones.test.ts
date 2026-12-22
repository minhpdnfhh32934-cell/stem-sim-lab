import { describe, expect, it } from 'vitest';
import { bundledContent } from '../content';
import scenesJson from '../content/scenes.json';
import { type ItemDefinition, ItemDefinitionSchema } from '../gameplay/item';
import { type Placement, RoomDefinitionSchema } from './definitions';

/** Every item and room, the lab pack's included. */
const itemsJson = bundledContent.items as unknown[];
const roomsJson = bundledContent.rooms as unknown[];

// The labs' experiment zones hold only what the stations need (Z3 §4.5): furniture or decoration
// added later must stay out of a projectile's flight, a swing, a drop, a spring, a bench apparatus
// and the places the e2e tests stand at. Coordinates are each scene's (the Physics wing's four rooms
// share them).

type Zone = readonly [x0: number, x1: number, z0: number, z1: number, y0: number, y1: number];

/** A point the e2e specs stand a player at: the capsule plus 0.1 m, player height. */
const stand = (x: number, z: number): Zone => [x - 0.4, x + 0.4, z - 0.4, z + 0.4, 0, 2];
// Heights stop at the stations' working volume: the room's ceiling less StationSystem's 0.3 m
// margin (the ceiling lights above it are room fittings, not in any flight).
// Phase N11 (docs/phase-n11-physics-wing.md): the Physics wing by topic room. Each open station on
// its own bench (or floor bay) with its parts on its own shelf at the bench's end; the zones are the
// spec's (§3, §4): the launch lane, the tower's drop, the air track's free drop beyond its pulley,
// each apparatus at work on its bench, and the stand points the e2e station helper will use (the
// front of each bench, shelf and teacher's board, the floor stations' own points).
const K = (id: string) => `phys-kinematics/${id}`;
const E = (id: string) => `phys-electricity/${id}`;
const D = (id: string) => `phys-dynamics/${id}`;
const A = (id: string) => `phys-energy/${id}`;
const O = (id: string) => `phys-optics/${id}`;
const M = (id: string) => `phys-matter/${id}`;
const W = (id: string) => `phys-waves/${id}`;
const R = (id: string) => `phys-ripple-booth/${id}`;
const G = (id: string) => `phys-magnetism/${id}`;
const ZONES: Record<string, { zone: Zone; holds: string[] }> = {
  // Kinematics: the lane from the launcher's front to the north wall, under the ceiling's margin.
  'projectile lane (flight, trail, floor tape)': {
    zone: [2.6, 4.6, -27.95, -4.25, 0, 5.7],
    holds: [K('lane-tape')],
  },
  'launcher on its pad': { zone: [3.375, 3.825, -4.225, -3.775, 0, 0.35], holds: [K('launcher')] },
  'free-fall tower': { zone: [-4.82, -3.85, -17.15, -16.05, 0, 3.2], holds: [K('tower')] },
  'photogate rail at work': {
    zone: [-4.48, -4.18, -13.05, -11.95, 0.9, 1.2],
    holds: [K('speed')],
  },
  'air track at work': { zone: [-4.38, -4.29, -22.4, -20.6, 0.9, 1.2], holds: [K('newton')] },
  "the air track's free drop beyond its pulley": {
    zone: [-5, -3.9, -23.5, -22.5, 0, 0.95],
    holds: [],
  },
  'e2e stand operating the launcher': { zone: stand(2.25, -3.8), holds: [] },
  'e2e stand at the cart': { zone: stand(1.5, -3.5), holds: [] },
  'e2e stand before shelf PM': { zone: stand(3.6, -3.3), holds: [] },
  'e2e stand before the speed bench': { zone: stand(-2.83, -12.5), holds: [] },
  'e2e stand before shelf MS': { zone: stand(-3.6, -10.9), holds: [] },
  "e2e stand at the free-fall tower's desk point": { zone: stand(-2.75, -17.15), holds: [] },
  'e2e stand at the free-fall board': { zone: stand(-2.02, -14.92), holds: [] },
  'e2e stand before shelf FF': { zone: stand(-3.6, -18.6), holds: [] },
  'e2e stand before the air track bench': { zone: stand(-2.83, -21.5), holds: [] },
  'e2e stand before shelf NL': { zone: stand(-3.6, -24.3), holds: [] },
  "e2e stand at Kinematics' board (the teacher)": { zone: stand(-3.4, -3.3), holds: [] },
  "e2e stand before Kinematics' demonstration bench": { zone: stand(-3.4, -5.8), holds: [] },
  // Electricity: each work mat at work on its bench, the stand before each bench and shelf.
  "Ohm's law's mat at work": { zone: [8.03, 8.63, 4.6, 5.9, 0.9, 1.06], holds: [E('circuit')] },
  "a cell's EMF's mat at work": { zone: [8.03, 8.63, 9.3, 10.6, 0.9, 1.06], holds: [E('emf')] },
  "electrical power's mat at work": {
    zone: [5.75, 7.05, 13.283, 13.883, 0.9, 1.06],
    holds: [E('power')],
  },
  "the capacitor's mat at work": {
    zone: [-4.633, -4.033, 8.35, 9.65, 0.9, 1.06],
    holds: [E('rc')],
  },
  "e2e stand before Ohm's law's bench": { zone: stand(6.88, 5.25), holds: [] },
  'e2e stand before shelf OL': { zone: stand(7.6, 3.65), holds: [] },
  "e2e stand before the EMF's bench": { zone: stand(6.88, 9.95), holds: [] },
  'e2e stand before shelf CE': { zone: stand(7.6, 8.35), holds: [] },
  "e2e stand before electrical power's bench": { zone: stand(6.4, 12.13), holds: [] },
  'e2e stand before shelf EP': { zone: stand(4.8, 13.0), holds: [] },
  "e2e stand before the capacitor's bench": { zone: stand(-2.88, 9.0), holds: [] },
  'e2e stand before shelf CP': { zone: stand(-3.6, 7.4), holds: [] },
  'e2e stand before the circuit table': { zone: stand(1.5, 12.85), holds: [] },
  'e2e stand before the parts cabinet': { zone: stand(0.24, 13.1), holds: [] },
  'e2e stand before shelf CB': { zone: stand(3.0, 13.2), holds: [] },
  "e2e stand at Electricity's board (the teacher)": { zone: stand(-2.4, 3.3), holds: [] },
  "e2e stand before Electricity's demonstration bench": { zone: stand(-2.4, 5.8), holds: [] },
  // The field booth: the display at work on its bench, worked from 3.1 m inside the door.
  'electric field display at work': {
    zone: [-2.9, -1.9, 18.35, 18.85, 0.9, 1.3],
    holds: ['phys-field-booth/field'],
  },
  'e2e stand before the field bench': { zone: stand(-2.4, 17.45), holds: [] },
  'e2e stand before shelf EF': { zone: stand(-4.0, 17.7), holds: [] },
  // Dynamics (phase 2a, N11 2026-12-14): each apparatus at work on its bench (the ramp up to its
  // steepest, the Atwood machine with 3.2 m clear over the floor above its bench), Hooke's spring
  // stand with 3.2 m clear above its bay, the stand before each bench, rig and shelf, the teacher's.
  'Atwood machine at work, 3.2 m clear': {
    zone: [12.75, 13.25, -15.79, -15.38, 0.9, 3.2],
    holds: [D('atwood')],
  },
  "Hooke's spring stand and what hangs from it, 3.2 m clear": {
    zone: [8.25, 8.55, -16.1, -15.6, 0, 3.2],
    holds: [D('spring')],
  },
  'inclined plane at work, up to its steepest': {
    zone: [5.8, 6.03, -11.98, -10.02, 0.9, 2.3],
    holds: [D('incline')],
  },
  'whirling apparatus at work': {
    zone: [16.13, 17.04, -5.06, -4.14, 0.9, 1.6],
    holds: [D('whirl')],
  },
  'force board at work': { zone: [16.5, 16.67, -8.76, -8.04, 0.9, 1.6], holds: [D('forces')] },
  'lever balance at work': {
    zone: [16.5, 16.67, -12.56, -11.84, 0.9, 1.45],
    holds: [D('lever')],
  },
  'e2e stand before the inclined plane': { zone: stand(7.23, -11), holds: [] },
  'e2e stand before shelf IP': { zone: stand(6.58, -12.65), holds: [] },
  "e2e stand before Hooke's spring stand": { zone: stand(8.4, -14.9), holds: [] },
  'e2e stand before shelf HK': { zone: stand(6.2, -14.93), holds: [] },
  'e2e stand before the Atwood machine': { zone: stand(13, -14.27), holds: [] },
  'e2e stand before shelf AT': { zone: stand(11.35, -14.93), holds: [] },
  'e2e stand before the whirling apparatus': { zone: stand(15.27, -4.6), holds: [] },
  'e2e stand before shelf CM': { zone: stand(15.93, -6.25), holds: [] },
  'e2e stand before the force board': { zone: stand(15.27, -8.4), holds: [] },
  'e2e stand before shelf FC': { zone: stand(15.93, -10.05), holds: [] },
  'e2e stand before the lever balance': { zone: stand(15.27, -12.2), holds: [] },
  'e2e stand before shelf MF': { zone: stand(15.93, -13.85), holds: [] },
  "e2e stand at Dynamics' board (the teacher)": { zone: stand(13, -3.3), holds: [] },
  "e2e stand before Dynamics' demonstration bench": { zone: stand(13, -5.8), holds: [] },
  // Energy & Momentum (phase 2b, N11 2026-12-15): the energy track and the air track at work on
  // their benches against the north wall (their ramps and gliders' working volume), the stands
  // before each bench, shelf and board, the teacher's.
  'energy track at work': { zone: [19.25, 21.25, -13.75, -13.45, 0.9, 1.6], holds: [A('energy')] },
  'collision air track at work': {
    zone: [22.83, 24.67, -13.75, -13.45, 0.9, 1.6],
    holds: [A('collision')],
  },
  'e2e stand before the energy track': { zone: stand(20.25, -12.27), holds: [] },
  'e2e stand before shelf ME': { zone: stand(18.6, -12.93), holds: [] },
  'e2e stand at the energy track’s board': { zone: stand(20.25, -12.7), holds: [] },
  'e2e stand before the collision air track': { zone: stand(23.75, -12.27), holds: [] },
  'e2e stand before shelf CO': { zone: stand(25.4, -12.93), holds: [] },
  'e2e stand at the collision track’s board': { zone: stand(23.75, -12.7), holds: [] },
  "e2e stand at Energy & Momentum's board (the teacher)": { zone: stand(24.6, -3.3), holds: [] },
  "e2e stand before Energy & Momentum's demonstration bench": {
    zone: stand(24.6, -5.8),
    holds: [],
  },
  'e2e stand inside Energy & Momentum’s door': { zone: stand(21.5, -3.35), holds: [] },
  // Optics (phase 2b, N11 2026-12-15): darkroom at the gallery's east end — four optics benches
  // against the north and south walls with shelves RF, MR, CL, DS and the teacher's area.
  'ray-optics board at work': {
    zone: [42.01, 42.39, -6.79, -6.41, 0.9, 1.15],
    holds: [O('refraction')],
  },
  'mirror board at work': {
    zone: [47.01, 47.39, -6.79, -6.41, 0.9, 1.15],
    holds: [O('mirror')],
  },
  'optical bench at work': {
    zone: [42.8, 44.0, 6.52, 6.68, 0.9, 1.25],
    holds: [O('lens')],
  },
  'double-slit optical rail at work': {
    zone: [47.05, 48.95, 6.45, 6.75, 0.9, 1.25],
    holds: [O('young')],
  },
  'e2e stand before the refraction bench': { zone: stand(42.2, -5.45), holds: [] },
  'e2e stand before shelf RF': { zone: stand(40.55, -5.675), holds: [] },
  'e2e stand before the mirror bench': { zone: stand(47.2, -5.45), holds: [] },
  'e2e stand before shelf MR': { zone: stand(45.55, -5.675), holds: [] },
  'e2e stand before the lens bench': { zone: stand(43.4, 5.45), holds: [] },
  'e2e stand before shelf CL': { zone: stand(41.75, 5.675), holds: [] },
  'e2e stand before the double-slit bench': { zone: stand(48.0, 5.45), holds: [] },
  'e2e stand before shelf DS': { zone: stand(46.35, 5.675), holds: [] },
  "e2e stand at Optics' board (the teacher)": { zone: stand(39.3, 4.2), holds: [] },
  "e2e stand before Optics' demonstration bench": { zone: stand(41.8, 4.2), holds: [] },
  // Fluids, Heat & Gases (phase 2b, N11 2026-12-15): six benchtop stations against west, north
  // and east walls with shelves BY LP SH LH BL CH, the wet sink, and the teacher's area.
  'buoyancy rig at work': {
    zone: [27.29, 27.54, -9.43, -8.97, 0.9, 1.55],
    holds: [M('buoyancy')],
  },
  'liquid pressure tank at work': {
    zone: [27.26, 27.57, -13.2, -12.4, 0.9, 1.55],
    holds: [M('pressure')],
  },
  'calorimeter at work': {
    zone: [30.47, 30.93, -15.74, -15.43, 0.9, 1.35],
    holds: [M('calorimeter')],
  },
  'ice funnels at work': {
    zone: [33.57, 34.03, -15.74, -15.43, 0.9, 1.35],
    holds: [M('ice')],
  },
  "Boyle's law stand at work": {
    zone: [36.93, 37.24, -9.0, -8.6, 0.9, 1.35],
    holds: [M('boyle')],
  },
  "Charles's law water bath at work": {
    zone: [36.93, 37.24, -12.76, -12.44, 0.9, 1.35],
    holds: [M('charles')],
  },
  'e2e stand before the buoyancy rig': { zone: stand(28.73, -9.2), holds: [] },
  'e2e stand before shelf BY': { zone: stand(28.08, -10.85), holds: [] },
  'e2e stand before the liquid pressure tank': { zone: stand(28.73, -12.8), holds: [] },
  'e2e stand before shelf LP': { zone: stand(28.08, -14.45), holds: [] },
  'e2e stand before the calorimeter': { zone: stand(30.7, -14.27), holds: [] },
  'e2e stand before shelf SH': { zone: stand(29.05, -14.93), holds: [] },
  'e2e stand before the ice funnels': { zone: stand(33.8, -14.27), holds: [] },
  'e2e stand before shelf LH': { zone: stand(35.45, -14.93), holds: [] },
  "e2e stand before Boyle's law stand": { zone: stand(35.77, -8.8), holds: [] },
  'e2e stand before shelf BL': { zone: stand(36.43, -10.45), holds: [] },
  "e2e stand before Charles's law water bath": { zone: stand(35.77, -12.6), holds: [] },
  'e2e stand before shelf CH': { zone: stand(36.43, -14.25), holds: [] },
  "e2e stand at Matter's board (the teacher)": { zone: stand(35.2, -3.3), holds: [] },
  "e2e stand before Matter's demonstration bench": { zone: stand(35.2, -5.8), holds: [] },
  // Oscillations & Waves (phase 3, N11 2026-12-15): the pendulum's gantry on its floor bay with its
  // swing (the longest string, 3 m, at the steepest release, 60°: 2.66 m either side, and the bob),
  // each apparatus at work on its bench, the ripple tank in its darkroom, and the e2e stands.
  'pendulum gantry and its swing': {
    zone: [35.55, 37.15, 4.4, 10.0, 0, 3.8],
    holds: [W('pendulum')],
  },
  'resonance rig at work': { zone: [30.75, 31.25, 2.82, 3.2, 0.9, 1.8], holds: [W('resonance')] },
  'string bench at work': { zone: [22.1, 23.4, 11.23, 11.44, 0.9, 1.3], holds: [W('string')] },
  'oscilloscope bench at work': {
    zone: [26.19, 26.91, 11.19, 11.48, 0.9, 1.4],
    holds: [W('sound')],
  },
  'resonance tube rig at work': {
    zone: [30.1, 30.6, 11.19, 11.48, 0.9, 2.0],
    holds: [W('tube')],
  },
  'ripple tank at work in its darkroom': {
    zone: [34.8, 35.7, 15.58, 16.12, 0.9, 1.5],
    holds: [R('ripple')],
  },
  "e2e stand before the pendulum's gantry": { zone: stand(34.95, 7.2), holds: [] },
  'e2e stand before shelf PD': { zone: stand(36.425, 4.6), holds: [] },
  'e2e stand at the pendulum board': { zone: stand(36.2, 10.9), holds: [] },
  'e2e stand before the resonance rig': { zone: stand(31, 4.233), holds: [] },
  'e2e stand at the resonance board': { zone: stand(31, 3.8), holds: [] },
  'e2e stand before shelf RS': { zone: stand(32.65, 3.575), holds: [] },
  'e2e stand before the string bench': { zone: stand(22.75, 10.017), holds: [] },
  'e2e stand at the string board': { zone: stand(22.75, 10.45), holds: [] },
  'e2e stand before shelf SW': { zone: stand(21.1, 10.675), holds: [] },
  'e2e stand before the oscilloscope bench': { zone: stand(26.55, 10.017), holds: [] },
  'e2e stand at the sound board': { zone: stand(26.55, 10.45), holds: [] },
  'e2e stand before shelf SF': { zone: stand(24.9, 10.675), holds: [] },
  'e2e stand before the resonance tube': { zone: stand(30.35, 10.017), holds: [] },
  'e2e stand at the tube board': { zone: stand(30.35, 10.45), holds: [] },
  'e2e stand before shelf SS': { zone: stand(28.7, 10.675), holds: [] },
  'e2e stand before the ripple tank': { zone: stand(35.25, 14.7), holds: [] },
  'e2e stand before shelf RT': { zone: stand(33.6, 14.925), holds: [] },
  "e2e stand at Waves' board (the teacher)": { zone: stand(22.75, 3.3), holds: [] },
  "e2e stand before Waves' demonstration bench": { zone: stand(22.75, 5.8), holds: [] },
  // Magnetism & Nuclear (phase 2b, N11 2026-12-15): each apparatus at work on its bench (two on the
  // east wall facing west, two on the south wall facing north), the stand before each bench and
  // shelf, the teacher's.
  'current balance at work': { zone: [18.88, 19.29, 5.9, 6.5, 0.9, 1.6], holds: [G('balance')] },
  'induction track at work': {
    zone: [18.88, 19.29, 10.05, 10.75, 0.9, 1.4],
    holds: [G('induction')],
  },
  'AC generator at work': { zone: [12.1, 12.7, 13.37, 13.8, 0.9, 1.6], holds: [G('generator')] },
  'decay counter at work': { zone: [16.3, 16.9, 13.38, 13.79, 0.9, 1.4], holds: [G('decay')] },
  'e2e stand before the current balance': { zone: stand(17.77, 6.2), holds: [] },
  'e2e stand before shelf MG': { zone: stand(18.43, 4.55), holds: [] },
  'e2e stand before the induction track': { zone: stand(17.77, 10.4), holds: [] },
  'e2e stand before shelf EI': { zone: stand(18.43, 8.75), holds: [] },
  'e2e stand before the AC generator': { zone: stand(12.4, 12.27), holds: [] },
  'e2e stand before shelf AG': { zone: stand(10.75, 12.93), holds: [] },
  'e2e stand before the decay counter': { zone: stand(16.6, 12.27), holds: [] },
  'e2e stand before shelf RD': { zone: stand(14.95, 12.93), holds: [] },
  "e2e stand at Magnetism's board (the teacher)": { zone: stand(11, 3.3), holds: [] },
  "e2e stand before Magnetism's demonstration bench": { zone: stand(11, 5.8), holds: [] },
};

// The Chemistry Lab's bench stations: each apparatus' own box above the island, bench or desk it
// stands on, the e2e stand points, and the way in from the hub door (doors.spec.ts walks it).
const CHEMISTRY_ZONES: Record<string, { zone: Zone; holds: string[] }> = {
  // Phase B: the retort stand's foot and rod (its burette clamped later, above its tile).
  'titration stand': {
    zone: [-8.814, -8.614, -2.038, -1.768, 0.9, 1.66],
    holds: ['chemistry-lab/titration'],
  },
  colorimeter: {
    zone: [-6.454, -5.504, -15.7, -15.3, 0.9, 1.16],
    holds: ['chemistry-lab/kinetics'],
  },
  'hot plate': {
    zone: [10.523, 10.863, -3.328, -3.078, 0.9, 1.36],
    holds: ['chemistry-lab/heating'],
  },
  'e2e stand at the titration stand': { zone: stand(-8.714, -0.453), holds: [] },
  'e2e stand at the titration board': { zone: stand(-8.357, 3.45), holds: [] },
  'e2e stand at the colorimeter': { zone: stand(-5.979, -14.5), holds: [] },
  'e2e stand at the reaction-rate board': { zone: stand(-4.379, -14.9), holds: [] },
  'e2e stand at the hot plate': { zone: stand(10.543, -2.203), holds: [] },
  'e2e stand at the heating board': { zone: stand(11.55, -3.303), holds: [] },
  'e2e walk in from the hub door': { zone: [-0.4, 0.4, 1.2, 3.8, 0, 2], holds: [] },
  // The dilution slice (physical-lab.spec.ts): in front of the main bench, in front of the reagent
  // cabinet (clear of its doors' swing), and behind the bench at the results monitor.
  'e2e stand at the dilution bench': { zone: stand(-0.4, -11.679), holds: [] },
  'e2e stand at the reagent cabinet': { zone: stand(3.286, -14.5), holds: [] },
  'e2e stand at the dilution monitor': { zone: stand(-0.6, -14.184), holds: [] },
};

// The Biology Lab's bench stations: each apparatus' own box above the bench it stands on (osmosis
// turned a quarter to face east, the microscope a half to face north), the e2e stand points in
// front of each (their workspaces open from the apparatus: no desk, no wall monitor), and the way in
// from the hub door (doors.spec.ts walks it).
const BIOLOGY_ZONES: Record<string, { zone: Zone; holds: string[] }> = {
  // Phase N1 (Biology): the workspace stations moved along the hall's walls with their boards
  // (osmosis 5 m west and 5 m north, the pondweed 8.386 m east, the microscope 3 m west and 3 m
  // south, the enzyme rig in place); the desk stations on the O-bench.
  'osmosis rack': {
    zone: [-19.775, -19.425, -4.961, -4.261, 0.9, 1.06],
    holds: ['biology-lab/osmosis'],
  },
  'enzyme rig': { zone: [0.6, 1.4, -7.15, -6.85, 0.9, 1.26], holds: ['biology-lab/enzyme'] },
  'pondweed and lamp': {
    zone: [-0.76, 0.08, -3.561, -3.281, 0.9, 1.36],
    holds: ['biology-lab/photosynthesis'],
  },
  'digital microscope': {
    zone: [-2.76, -2.34, 10.03, 10.27, 0.9, 1.25],
    holds: ['biology-lab/digital-microscope'],
  },
  'e2e stand at the osmosis rack': { zone: stand(-18.2, -4.611), holds: [] },
  'e2e stand at the osmosis board': { zone: stand(-19, -6.211), holds: [] },
  'e2e stand at the enzyme rig': { zone: stand(1, -5.9), holds: [] },
  'e2e stand at the enzyme board': { zone: stand(3.2, -6.5), holds: [] },
  'e2e stand at the photosynthesis apparatus': { zone: stand(-0.4, -2.321), holds: [] },
  'e2e stand at the photosynthesis board': { zone: stand(-1, -5.521), holds: [] },
  'e2e stand at the microscope': { zone: stand(-2.5, 9.1), holds: [] },
  'e2e stand at the microscope board': { zone: stand(-4, 9.4), holds: [] },
  'e2e walk in from the hub door': { zone: [2.2, 4.6, -0.4, 0.4, 0, 2], holds: [] },
  // The O-bench's way in: the flap's gap in its west side, clear to walk through.
  'the O-bench’s way in': { zone: [-15, -14.2, 1.85, 3, 0, 2], holds: [] },
};

const items = new Map(
  itemsJson.map((raw) => {
    const item = ItemDefinitionSchema.parse(raw);
    return [item.id, item] as const;
  }),
);
const rooms = roomsJson.map((raw) => RoomDefinitionSchema.parse(raw));

/** A placement's box as x, z and y ranges (its footprint turned by a quarter turn or none). */
function extent(p: Placement, item: ItemDefinition): Zone {
  const [w, h, d] = item.visual.size;
  const turned = Math.abs(Math.sin(p.rotationY)) > 0.5;
  const [hx, hz] = turned ? [d / 2, w / 2] : [w / 2, d / 2];
  const [x, y, z] = p.position;
  return [x - hx, x + hx, z - hz, z + hz, y, y + h];
}

const overlaps = (a: Zone, b: Zone) =>
  a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3] && a[4] < b[5] && b[4] < a[5];

/** Each zone holds exactly its station's own fittings among every placement of `sceneId`. */
function checkZones(
  sceneId: string,
  count: number,
  zones: Record<string, { zone: Zone; holds: string[] }>,
) {
  const scene = scenesJson.find((s) => s.id === sceneId);
  const placed = (scene?.rooms ?? []).flatMap((id) => {
    const room = rooms.find((r) => r.id === id);
    return (room?.placements ?? []).map((p) => ({ id: `${id}/${p.id}`, p }));
  });

  it('are checked against every placement of its scene', () => {
    expect(placed.length).toBe(count);
    for (const { p } of placed) {
      // Quarter turns only: the extents above are exact for them.
      const turns = (p.rotationY / (Math.PI / 2)) % 1;
      expect(Math.min(Math.abs(turns), 1 - Math.abs(turns))).toBeLessThan(1e-4);
    }
  });

  it.each(Object.entries(zones))(
    '%s holds only the station’s own fittings',
    (_, { zone, holds }) => {
      const inside = placed
        .filter(({ p }) => {
          const item = items.get(p.item);
          return item !== undefined && overlaps(extent(p, item), zone);
        })
        .map(({ id }) => id);
      expect(inside).toEqual(holds);
    },
  );
}

describe('the Physics Lab’s experiment zones', () => checkZones('physics-lab', 1014, ZONES)); // No topic planned (N11, 2026-12-15): the grey route stripe to the planned rooms gone (−1); Merged 4: + Magnetism & Nuclear (+90); Merged 3: + Waves and its ripple darkroom (+127); Merged 2b: + Fluids, Heat & Gases (+125: 113 lab + 8 core in phys-matter, +4 in the gallery); Merged 2b: + Optics (+84: 72 lab + 8 core in phys-optics, +4 in the gallery: its east door, sign, violet stripe in place of soon-optics); Phase N11 phase 2b: + Energy & Momentum (63: the energy track and the air track on their benches with shelves ME and CO, the teacher's area, dock TA, the call button, 4 lights and housings, 2 diffusers, a return), the gallery + 4 (its door in place of the front, the door's sign, a route stripe); + the call-teacher buttons of Kinematics, Electricity and Dynamics (3, 2026-12-14); Phase N11 phase 2a: + Dynamics (147: six stations on their benches and floor bay with shelves AT HK IP CM FC MF, the teacher's area, dock TD, the plaque, 5 lights and housings), the gallery + 4 (its door to Dynamics in place of the front, the door's sign, a route stripe); Phase N11: the wing by topic room — the gallery (38: its doors to Kinematics and Electricity, six coming-soon fronts, route stripes, 6 lights and housings), Kinematics (110: four stations on their benches and floor bays with their shelves PM MS FF NL, the teacher's area, the lane), Electricity (209: four circuit benches and shelves OL CE EP CP, the free-form circuit bench moved whole, its spares on CB, the teacher's area, the booth's door), the field booth (11); before it, the O-hall's 685 (lab-placements.parked.json)

describe('the Chemistry Lab’s experiment zones', () =>
  checkZones('chemistry-lab', 325, CHEMISTRY_ZONES)); // + the call-teacher button (2026-12-14); Phase N1: one hall (the practice room's 190 moved in; − the annex door's 3, the east island and its 4 stools; + the O-bench's 14 pieces, a fume hood, 7 cabinets and 9 labels, 2 lights and housings, 1 diffuser, − the practice room's 3 lights); + the board light (2026-11-30); the annex door (frame, two leaves: 2026-11-14); Y-3: the board; + the light switch, the titration bench's 16, 3 lights + housings, T-5's solubility station (13); Phase X: the practice room's 3 lights and its stations (13 each)

describe('the Biology Lab’s experiment zones', () => checkZones('biology-lab', 269, BIOLOGY_ZONES)); // + the call-teacher button (2026-12-14); Phase N1: the hall and its greenhouse (+ the cabinets A–F, the incubator, three plant shelves, the potting sink, a hall light and its housing; − a greenhouse light); + the board light (2026-11-30); the annex door (frame, two leaves: 2026-11-14); Y-3: the board; + 3 lights + housings, the enzyme bench, T-6's transpiration station (13), T-6b's stations (respiration and pea cross 13 each, mark and recapture and food tests 12: three dials); Phase X: the practice room's 3 lights and its twelve stations
