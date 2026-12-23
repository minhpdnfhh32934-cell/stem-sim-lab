// Phase N7a (2026-12-03), the free bench: a snapshot of where each apparatus made portable stood on
// the O-bench before it was kept in a store, and the pieces that went into a store with it. A save
// from before (≤ v15) keeps them there (saveData.ts v16): a Continue finds the player's assembly as
// it was. Migrations name the ids and poses as they were.

/** A saved object's pose (`world.objects`): its box's centre, scene coordinates, and its turn. */
interface BasePose {
  readonly position: readonly [number, number, number];
  readonly rotation: readonly [number, number, number, number];
}

/** A turn of π about +y: the ring's north side faces out (−z) — its placements' rotationY π. */
const NORTH: BasePose['rotation'] = [0, 1, 0, 0];
const SOUTH: BasePose['rotation'] = [0, 0, 0, 1];

/**
 * Each apparatus N7a made portable, where it stood (lab-placements.json before N7a: its placement's
 * position, raised by half its box's height to its centre).
 */
export const PHASE_N7_BASES: Readonly<Record<string, BasePose>> = {
  // newtons-second-law's air track (box 0.09 m high) on newton-bench
  'physics-lab/newton': { position: [19, 0.945, -3.6], rotation: NORTH },
  // moment-of-force's lever pivot (box 0.48 m high) on lever-bench
  'physics-lab/lever': { position: [17, 1.14, -3.6], rotation: NORTH },
  // ohms-law's work mat (box 0.01 m high) on ohm-bench
  'physics-lab/circuit': { position: [5, 0.905, 3.6], rotation: SOUTH },
};

/**
 * N7b (SAVE_VERSION 17): each other apparatus made portable, where it stood (lab-placements.json
 * before N7b: its placement's position, raised by half its box's height to its centre).
 */
export const PHASE_N7B_BASES: Readonly<Record<string, BasePose>> = {
  // collisions: the air track (box 0.12 m high) on collision-bench
  'physics-lab/collision': { position: [7, 0.96, -3.6], rotation: NORTH },
  // mechanical-energy: the energy track (box 0.05 m high) on energy-bench
  'physics-lab/energy': { position: [9, 0.925, -3.6], rotation: NORTH },
  // inclined-plane: the ramp (box 0.03 m high) on incline-bench
  'pendulum-bay/incline': {
    position: [24, 0.915, -6],
    rotation: [0, 0.7071080798594735, 0, 0.7071054825112363],
  },
  // converging-lens: the optical bench (box 0.3 m high) on lens-bench
  'waves-optics/lens': { position: [29.5, 1.05, 6.45], rotation: NORTH },
  // double-slit: the double-slit bench (box 0.3 m high) on young-bench
  'waves-optics/young': { position: [24.5, 1.05, 8.15], rotation: SOUTH },
  // circular-motion: the whirling apparatus (box 0.62 m high) on whirl-bench
  'physics-lab/whirl': { position: [11, 1.21, -3.6], rotation: NORTH },
  // ac-generator: the generator (box 0.35 m high) on generator-bench
  'physics-lab/generator': { position: [17, 1.075, 3.6], rotation: SOUTH },
  // liquid-pressure: the pressure tank (box 0.6 m high) on pressure-bench
  'physics-lab/pressure': {
    position: [19.6, 1.2, -1.1],
    rotation: [0, 0.7071080798594735, 0, 0.7071054825112363],
  },
  // projectile-motion: the launcher (box 0.35 m high) stood on the floor at the hall’s south-west
  'physics-lab/launcher': { position: [0.75, 0.175, 8], rotation: SOUTH },
  // measuring-speed: the photogate rail (box 0.02 m high) on speed-bench
  'physics-lab/speed': { position: [5, 0.91, -3.6], rotation: NORTH },
  // buoyancy: the buoyancy rig (box 0.62 m high) on buoyancy-bench
  'physics-lab/buoyancy': { position: [13, 1.21, -3.6], rotation: NORTH },
  // sound-frequency: the oscilloscope bench (box 0.28 m high) on sound-bench
  'waves-optics/sound': { position: [27, 1.04, 11.6], rotation: NORTH },
  // standing-wave: the string vibrator (box 0.4 m high) on string-bench
  'waves-optics/string': { position: [29.5, 1.1, 8.15], rotation: SOUTH },
  // electric-field: the field display (box 0.4 m high) on field-bench
  'waves-optics/field': { position: [29.5, 1.1, 11.6], rotation: NORTH },
  // ripple-tank: the ripple tank (box 0.3 m high) on ripple-bench
  'waves-optics/ripple': { position: [27, 1.05, 8.15], rotation: SOUTH },
  // speed-of-sound: the resonance tube rig (box 1.05 m high) on tube-bench
  'waves-optics/tube': { position: [24.5, 1.425, 11.6], rotation: NORTH },
  // resonance: the resonance rig (box 0.9 m high) on resonance-bench
  'pendulum-bay/resonance': { position: [28.4, 1.35, 2], rotation: NORTH },
  // force-composition: the force board (box 0.66 m high) on forces-bench
  'physics-lab/forces': { position: [15, 1.23, -3.6], rotation: NORTH },
  // magnetic-force: the current balance (box 0.3 m high) on balance-bench
  'physics-lab/balance': { position: [13, 1.05, 3.6], rotation: SOUTH },
  // induction: the induction coil (box 0.12 m high) on induction-bench
  'physics-lab/induction': { position: [15, 0.96, 3.6], rotation: SOUTH },
  // radioactive-decay: the decay counter (box 0.12 m high) on decay-bench
  'physics-lab/decay': { position: [19, 0.96, 3.6], rotation: SOUTH },
  // specific-heat: the calorimeter (box 0.25 m high) on calorimeter-bench
  'physics-lab/calorimeter': {
    position: [4.4, 1.025, -1.9],
    rotation: [0, -0.7071080798594735, 0, 0.7071054825112363],
  },
  // latent-heat: the ice funnels (box 0.4 m high) on ice-bench
  'physics-lab/ice': {
    position: [4.4, 1.1, 1.9],
    rotation: [0, -0.7071080798594735, 0, 0.7071054825112363],
  },
  // boyle: the Boyle syringe (box 0.3 m high) on boyle-bench
  'physics-lab/boyle': {
    position: [19.6, 1.05, 1.1],
    rotation: [0, 0.7071080798594735, 0, 0.7071054825112363],
  },
  // electrical-power: the work mat (box 0.01 m high) on power-bench
  'physics-lab/power': { position: [7, 0.905, 3.6], rotation: SOUTH },
  // cell-emf: the work mat on emf-bench
  'physics-lab/emf': { position: [9, 0.905, 3.6], rotation: SOUTH },
  // capacitor: the work mat on rc-bench
  'physics-lab/rc': { position: [11, 0.905, 3.6], rotation: SOUTH },
  // refraction: the ray-optics board (box 0.075 m high) on refraction-bench
  'waves-optics/refraction': {
    position: [24.5, 0.9375, 6.45],
    rotation: [0, 0.7071080798594735, 0, 0.7071054825112363],
  },
  // reflection: the mirror board (box 0.08 m high) on mirror-bench
  'waves-optics/mirror': { position: [27, 0.94, 6.45], rotation: NORTH },
  // charles: the gas column (box 0.3 m high) on charles-bench
  'waves-optics/charles': { position: [27, 1.05, 3.65], rotation: SOUTH },
};

/**
 * Pieces N7a put into a store that used to lie on the bench (Ohm's law's baseboard). Out of their
 * stock in an old save: one fitted comes back on its mount, one lying loose is back on its shelf
 * (StockSystem.away), as for any piece out of its stock with no saved place.
 */
export const PHASE_N7_STOCKED: readonly string[] = ['physics-lab/ohm-baseboard'];

/** Pieces N7b put into a store that used to lie on the bench (the baseboards of the mats). */
export const PHASE_N7B_STOCKED: readonly string[] = [
  'physics-lab/power-baseboard',
  'physics-lab/emf-baseboard',
  'physics-lab/rc-baseboard',
];

/** The entity state of a piece out of its stock (stock.ts `OUT_KEY`, as it was at v16). */
const OUT = 'stock.out';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A world as an old save has it, with each base of `bases` standing where it stood (out of its
 * store, its pose kept, unless the save already places it) and each piece of `stocked` out of its
 * stock.
 */
function placeAsBefore(
  world: Record<string, unknown>,
  bases: Readonly<Record<string, BasePose>>,
  stocked: readonly string[],
): Record<string, unknown> {
  const states = isRecord(world.entityStates) ? { ...world.entityStates } : {};
  const objects = isRecord(world.objects) ? { ...world.objects } : {};
  const out = (id: string) => {
    const own = states[id];
    states[id] = { ...(isRecord(own) ? own : {}), [OUT]: true };
  };
  for (const [id, pose] of Object.entries(bases)) {
    out(id);
    objects[id] ??= { position: [...pose.position], rotation: [...pose.rotation] };
  }
  for (const id of stocked) out(id);
  return { ...world, entityStates: states, objects };
}

/** A world as a v15 save has it: every N7a base standing where it stood (the v16 migration). */
export const placeBasesAsBefore = (world: Record<string, unknown>) =>
  placeAsBefore(world, PHASE_N7_BASES, PHASE_N7_STOCKED);

/** A world as a v16 save has it: every N7b base standing where it stood (the v17 migration). */
export const placeN7bBasesAsBefore = (world: Record<string, unknown>) =>
  placeAsBefore(world, PHASE_N7B_BASES, PHASE_N7B_STOCKED);

/** A world as it was before Phase N7: every base, N7a's and N7b's, where it stood (tests, e2e). */
export const placeAllBasesAsBefore = (world: Record<string, unknown>) =>
  placeN7bBasesAsBefore(placeBasesAsBefore(world));
