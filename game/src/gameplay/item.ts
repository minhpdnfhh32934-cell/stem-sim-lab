import { z } from 'zod';
import { localized } from '../core/i18n';
import { ColorSchema, IdSchema, Vec3Schema } from '../core/schema';
import { heldBelow } from '../simulation/liquid';
import { PROPS } from './props';

export const ITEM_CATEGORIES = [
  'furniture',
  'structure',
  'equipment',
  'tool',
  'material',
  'sample',
  'ppe',
] as const;

/**
 * Surface look of a placeholder primitive: matte (the default, as before) · satin · metal (bare
 * steel) · glass (see-through) · light (glows, e.g. ceiling panels) · painted (painted or
 * powder-coated metal, e.g. stands and frames) · plastic (laminate, moulded parts) · rubber
 * (knobs, pads).
 */
export const MATERIALS = [
  'matte',
  'satin',
  'metal',
  'glass',
  'light',
  'painted',
  'plastic',
  'rubber',
] as const;

/** Where PPE is worn; decides how wearing it shows (sleeves, hands, goggles view, shield). */
export const WORN_ON = ['body', 'hands', 'eyes', 'face'] as const;
/** Kinds of physical-lab vessel the renderer can draw (`container.vessel`). */
export const VESSELS = [
  'pipette',
  'volumetric-flask',
  'reagent-bottle',
  'wash-bottle',
  'cuvette',
  'burette',
  'conical-flask',
  'dropper-bottle',
] as const;
export type WornOn = (typeof WORN_ON)[number];

const Size = z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]);

/**
 * A vessel that holds liquid in the physical lab (`docs/physical-lab-architecture.md` §2.2).
 * Its contents are not item data: the placement gives the first (`material`, `fill`), the game
 * state the current (`GameState.world.containers`). Points are in its frame from its centre.
 */
const ContainerSchema = z.object({
  /** Brim volume (mL): geometry. */
  capacityMl: z.number().positive(),
  /** The mark of volumetric glassware (mL): it takes liquid up to here. Default: the brim. */
  fillLimitMl: z.number().positive().optional(),
  /** Inner lathe profile [radius, height] (m), bottom up: level mapping and drawing. */
  profile: z
    .array(z.tuple([z.number().nonnegative(), z.number()]))
    .min(2)
    .optional(),
  /** Its opening, where poured liquid is received. None: it receives nothing. */
  mouth: z
    .object({
      center: Vec3Schema,
      radius: z.number().positive(),
      /**
       * AFFORDANCE: how far (m) a spout may be off the mouth's centre and still pour in, an
       * aim help with no scientific effect. Provisional, to be tuned in a manual player
       * session (time to hit the mouth). Default: `radius`.
       */
      captureRadius: z.number().positive().optional(),
    })
    .optional(),
  /** It pours while held: tipped past `minTiltDeg`, or squeezed (a wash bottle's nozzle). */
  pour: z
    .object({
      /** Where liquid leaves it (a wash bottle: the nozzle tip). */
      spout: Vec3Schema,
      trigger: z.enum(['tilt', 'squeeze']),
      minTiltDeg: z.number().min(0).max(150).default(70),
      /** Below 150°, where a closed vessel's turn counts as an inversion. */
      fullTiltDeg: z.number().positive().max(149).default(115),
      /** AFFORDANCE: pacing (mL/s at full tilt or squeeze), never a model input. */
      rateMlPerS: z.number().positive(),
    })
    .refine((p) => p.fullTiltDeg > p.minTiltDeg, {
      message: 'fullTiltDeg must be above minTiltDeg',
      path: ['fullTiltDeg'],
    })
    .optional(),
  /** A volumetric pipette: it fills to, and delivers, exactly this (mL). */
  measured: z.object({ volumeMl: z.number().positive() }).optional(),
  /**
   * A dropper bottle: E over a vessel's mouth lets `count` drops of `volumeMl` each fall into it.
   * SPEC GAP: no definition gives a drop's volume; it is bookkeeping (the level drawn), and no
   * model reads it (an indicator's volume is not a titration input).
   */
  drops: z.object({ volumeMl: z.number().positive(), count: z.int().positive() }).optional(),
  /**
   * A burette's stopcock: while open, and the burette held in its clamp, liquid runs from `tip`
   * into the vessel below at the rate its experiment's model takes (no rate here: one source).
   */
  tap: z.object({ tip: Vec3Schema }).optional(),
  /** It has a stopper or cap (entity state `closed`). */
  closable: z.boolean().default(false),
  /**
   * What kind of vessel it looks like (render/vessels.ts: a pipette's bulb print, a bottle's cap
   * and label, a flask's print and stopper, a wash bottle's tube, a square cuvette). Presentation
   * only: no rule or model reads it.
   */
  vessel: z.enum(VESSELS).optional(),
});

/**
 * One collider primitive in an item's own frame (centred on the item's centre):
 * - `box` (default): cuboid of `size` `[w, h, d]`, optionally rotated by `rotationDeg` `[rx, ry, rz]`.
 * - `cylinder`: upright cylinder of `size` `[diameter, height, diameter]`, optionally rotated.
 * - `hollow`: open-top cylindrical (or frustum when `topDiameter` differs from `size[0]`) shell
 *   built from a bottom disc (omitted when `bottom` is 0) and `segments` wall slabs of thickness
 *   `wall` so small objects can enter and rest inside.
 */
export const DEFAULT_HOLLOW_SEGMENTS = 12;
export const DEFAULT_HOLLOW_WALL = 0.004;
export const DEFAULT_HOLLOW_BOTTOM = 0.004;

const ColliderSchema = z
  .object({
    shape: z.enum(['box', 'cylinder', 'hollow']).default('box'),
    center: Vec3Schema,
    size: Size,
    rotationDeg: Vec3Schema.optional(),
    wall: z.number().positive().optional(),
    bottom: z.number().nonnegative().optional(),
    segments: z.number().int().min(6).max(24).optional(),
    topDiameter: z.number().positive().optional(),
  })
  .refine(({ shape, size: [w, , d] }) => shape === 'box' || Math.abs(w - d) < 1e-6, {
    message: 'cylinder and hollow colliders need equal x and z',
    path: ['size'],
  });

export type ItemCollider = z.infer<typeof ColliderSchema>;

/** Number of Rapier colliders created for an item's own body (excluding hinged leaves). */
export function colliderCountOf(item: Pick<ItemDefinition, 'hinged' | 'colliders'>): number {
  if (item.hinged) return item.hinged.carcass.length + item.hinged.leaves.length;
  if (!item.colliders) return 1;
  let count = 0;
  for (const c of item.colliders) {
    if (c.shape === 'hollow') {
      count += (c.bottom === 0 ? 0 : 1) + (c.segments ?? DEFAULT_HOLLOW_SEGMENTS);
    } else {
      count += 1;
    }
  }
  return count;
}

/**
 * Data-only description of a kind of object. Behaviour comes from the interaction behaviours
 * listed in `interactions` (ids from the behaviour registry), never from code that checks ids.
 * Weight is not stored: it is derived as mass × gravity where a system needs it.
 */
export const ItemDefinitionSchema = z
  .object({
    id: IdSchema,
    displayName: z.string().min(1),
    description: z.string().default(''),
    ...localized('displayName', 'description'),
    category: z.enum(ITEM_CATEGORIES),
    tags: z.array(z.string().min(1)).default([]),
    physical: z.object({
      /** Authoritative mass; the collider's density is derived from it and the shape volume. */
      massKg: z.number().positive(),
      /**
       * static: immovable collider · dynamic: simulated by gravity and contacts · kinematic: moved by
       * the game, pushing what it meets (a walk-through door's leaf: only with `door`) · none: visual
       * only.
       */
      body: z.enum(['static', 'dynamic', 'kinematic', 'none']).default('static'),
      friction: z.number().min(0).max(2).default(0.5),
      restitution: z.number().min(0).max(1).default(0.2),
      linearDamping: z.number().min(0).max(10).default(0),
      angularDamping: z.number().min(0).max(10).default(0.05),
      /** Continuous collision detection, for small objects that can move fast enough to tunnel. */
      ccd: z.boolean().default(false),
      /** May be thrown while held (items opt into holding with the `grab` interaction). */
      throwable: z.boolean().default(false),
      /**
       * How it is held and let go (glassware: a container's). free: as any object — held at the
       * orientation it was grabbed in, dropped where it is held · set-down: held upright (it
       * keeps its heading as the view turns, tilted on demand), and only set down at an aimed,
       * checked spot, never dropped or thrown · upright: as set-down, and at rest it may turn
       * about +y but never topples (a let-go that leaves it tipped is stood up first) · long
       * (Phase N7, a 1.5–1.8 m apparatus): as upright, carried level in both hands at the waist,
       * its length along the view (it goes through a doorway end first), below the view.
       */
      handling: z.enum(['free', 'set-down', 'upright', 'long']).default('free'),
    }),
    interactions: z.array(IdSchema).default([]),
    /**
     * Where a hand works it (Phase H-3; drawn only: no rule reads it), from its centre in its own
     * frame: a faucet's handle, under a dispenser's nozzle, under a basin's tap, a bin's opening.
     * An action acted out on it reaches there, and the player leans in to it. Absent: its centre
     * (a walk-through door: its card reader, `gameplay/action/handPoint.ts`).
     */
    handAt: Vec3Schema.optional(),
    /**
     * Where a person holds it (Phase H-2; drawn only: no rule or model reads it). The right hand
     * closes at `at` (from the item's centre, in its frame), `radius` m from that point across the
     * view (default: the item's half width there); with `other`, the left hand closes there too —
     * both hands, for long or heavy items. With `other` and no `radius`, it is held by its sides
     * (a box): both palms on them, at the middle of the two points, as far out across the view as
     * they lie apart there (else its half width), the fingers closed. `pose`: the fingers wrap
     * round it or pinch it.
     */
    grip: z
      .object({
        at: Vec3Schema.default([0, 0, 0]),
        other: Vec3Schema.optional(),
        radius: z.number().positive().optional(),
        pose: z.enum(['wrap', 'pinch']).default('wrap'),
      })
      .optional(),
    /**
     * A station's apparatus that is carried (Phase N7, the free bench): a dynamic, carryable body
     * kept in a store of the `store` kind (its placement's `shelf` names the shelf, as a piece's
     * does) or standing where its placement puts it; taken out, set down at a free work position
     * of a bench (or anywhere upright), assembled where it stands. Its station follows it.
     */
    portable: z.object({ store: z.enum(['cabinet', 'rack', 'deep']) }).optional(),
    /**
     * Open storage (Phase N7): a long-item rack's cradles or a deep shelf unit's shelves — its
     * `colliders`' horizontal panels, stocked as a cabinet's shelves are (no doors to open).
     */
    storage: z.enum(['rack', 'deep']).optional(),
    /** The box it takes in a store, where it lies stowed (a mat rolled, a board on its edge). */
    stowed: Size.optional(),
    /**
     * Places on a bench's top where an apparatus is set to work (Phase N7): `at` (x, z in its
     * frame, from its centre). A portable apparatus set down within 0.4 m of one snaps there, in
     * the heading the player gives it; one where another apparatus stands is refused.
     */
    workPositions: z
      .array(z.object({ id: IdSchema, at: z.tuple([z.number(), z.number()]) }))
      .min(1)
      .optional(),
    /** PPE: where it is worn. Worn, it shows in its `visual.color` (e.g. blue gloves). */
    wornOn: z.enum(WORN_ON).optional(),
    /**
     * PPE used once (nitrile gloves): once worn it is used, so it is never taken off where it came
     * from (a dispenser) — it is discarded into a waste bin (the `waste-bin` behaviour).
     */
    disposable: z.boolean().default(false),
    /**
     * Can be carried in the inventory: put away from the hands, up to `stack` in a slot.
     * `decorative`: nothing in the lab uses it (no experiment, no procedure), and it is shown so.
     * `virtual`: only ever in the bag (Phase Y-5, a test paper): given to the player, never placed
     * in a room, held or taken out — each instance is known by its own id.
     * `ruled`: a sheet with ruled lines (a test paper): its picture in a slot shows them.
     */
    inventory: z
      .object({
        stack: z.number().int().min(1).max(64).default(1),
        decorative: z.boolean().default(false),
        virtual: z.boolean().default(false),
        ruled: z.boolean().default(false),
      })
      .optional(),
    /**
     * A walk-through door's leaf: with the door of another scene that is its arrival, back to back
     * through their wall, it slides `travel` m along its own +x when the pair opens (in `openS` s)
     * and back when it closes (`closeS` s), the doorway behind it open in both walls. The DoorSystem
     * decides when; physics moves it (`physical.body` "kinematic").
     */
    door: z
      .object({
        travel: z.number().positive(),
        openS: z.number().positive(),
        closeS: z.number().positive(),
      })
      .optional(),
    /**
     * A sliding leaf of a door between two rooms of one scene (Phase U, Phú: a starship's door, two
     * leaves parting from the middle): it slides `travel` m along its own +x as it opens (in
     * `openS` s) and back (`closeS` s). It opens by itself while the player is within `near` m of
     * its meeting edge (its −x edge, the doorway's middle) and closes once they have gone, never
     * onto the player or an object in the doorway. The SlidingSystem decides; physics moves it
     * (`physical.body` "kinematic").
     */
    slider: z
      .object({
        travel: z.number().positive(),
        openS: z.number().positive(),
        closeS: z.number().positive(),
        near: z.number().positive().default(2),
      })
      .optional(),
    /**
     * Hinged leaves (UX3.1: a cabinet's doors, the washroom door) that swing `angleDeg` open in
     * `swingS` s while the item's `open` state is true (the HingeSystem decides, eased; physics
     * turns each leaf's kinematic body; the prop's leaf parts are drawn turned alike). Leaves and
     * `carcass` are boxes in the item's frame from its centre, closed: `carcass` the item's own
     * colliders (none: only its leaves are solid), `hinge` each leaf's hinge line (x, z), `opens`
     * the sign of its opening turn about +y (its free edge moves to the item's +z). Needs
     * `physical.body` "static".
     */
    hinged: z
      .object({
        angleDeg: z.number().positive().max(180),
        swingS: z.number().positive(),
        leaves: z
          .array(
            z.object({
              center: Vec3Schema,
              size: Size,
              hinge: z.tuple([z.number(), z.number()]),
              opens: z.union([z.literal(1), z.literal(-1)]),
            }),
          )
          .min(1)
          .max(2),
        carcass: z.array(z.object({ center: Vec3Schema, size: Size })).default([]),
      })
      .optional(),
    /**
     * Projectile launchers: the launch point (`muzzle`, from the item's base centre in its own
     * frame; +x is the launch direction) is also the barrel's pivot, so the launch height does not
     * change with the angle. The barrel (drawn from this) reaches back from it.
     */
    launcher: z
      .object({
        muzzle: Vec3Schema,
        barrelLength: z.number().positive(),
        barrelDiameter: z.number().positive(),
        /**
         * Assembled by hand (Phase N3): its own settings made on it with the hand (HandleSystem's
         * slides), each the experiment's `parameter` snapped to its settings. The barrel, dragged
         * up or down about the pivot, is the launch angle (° above the horizontal); the speed knob
         * slides `length` m along the unit `axis` from `at` (the item's frame, from its centre)
         * across the parameter's range, low to high. Named as the prompt says them ("Drag the
         * barrel").
         */
        controls: z
          .object({
            barrel: z.object({
              parameter: z.string().min(1),
              name: z.string().min(1),
              ...localized('name'),
            }),
            knob: z
              .object({
                parameter: z.string().min(1),
                at: Vec3Schema,
                axis: Vec3Schema,
                length: z.number().positive(),
                name: z.string().min(1),
                ...localized('name'),
              })
              .refine(
                (k) => Math.abs(Math.hypot(...k.axis) - 1) < 1e-3,
                'a knob slides along a unit axis',
              ),
          })
          .optional(),
      })
      .optional(),
    /**
     * Pendulum stands: the `pivot` (from the item's base centre in its own frame) and the bob that
     * hangs from it on a light rigid rod. It swings in the item's x–y plane (positive angles towards
     * +x). The bob is part of the apparatus — drawn from the experiment, no physics body; its mass
     * only enters the energies.
     */
    pendulum: z
      .object({
        pivot: Vec3Schema,
        bobRadius: z.number().positive(),
        bobMass: z.number().positive(),
        /**
         * Assembled by hand (Phase N): the mount of this item whose piece the frame draws as its
         * protractor, turned as that piece is (its zero adjustment). Without it the protractor is
         * part of the frame, always drawn.
         */
        protractor: IdSchema.optional(),
      })
      .optional(),
    /**
     * Free-fall towers: the item's box is the column; `landing` is where the ball's lowest point
     * meets the floor (from the item's base centre in its own frame), straight below the release
     * clamp. Like the bob, the ball is part of the apparatus — drawn from the experiment, no physics
     * body.
     */
    dropTower: z
      .object({
        landing: Vec3Schema,
        ballRadius: z.number().positive(),
        /**
         * Assembled by hand (Phase N3): the mount of this item whose piece the tower draws as its
         * release (the carriage), and the ball hung on that piece as its ball — each only once
         * fitted. Without it both are part of the tower, always drawn.
         */
        release: IdSchema.optional(),
      })
      .optional(),
    /**
     * Spring stands: the `hook` the spring hangs from (from the item's base centre in its own
     * frame), the spring's `naturalLength`, its `elasticLimit` (the most extension, m, it takes and
     * stays elastic) and the side of the `weight` that hangs from it. Like the bob, the spring and
     * the weight are part of the apparatus — drawn from the experiment, no physics body.
     */
    springStand: z
      .object({
        hook: Vec3Schema,
        naturalLength: z.number().positive(),
        elasticLimit: z.number().positive(),
        weight: z.number().positive(),
        /**
         * Assembled by hand (Phase N3): the mount of this item whose piece the stand draws as its
         * ruler, slid as that piece is (its zero adjustment). Without it the ruler is part of the
         * stand, always drawn; so are the spring and the hanger without mounts that follow them.
         */
        rule: IdSchema.optional(),
      })
      .optional(),
    /**
     * Bench apparatus (a circuit board, an optics bench, a burette, a heating plate…): drawn by
     * the renderer's bench model `model` (its render key, kebab-case:
     * `platform/render/bench/registry.ts`), its moving parts posed from the experiment — no
     * physics body but the item's box. `top` is where the rig stands (from the item's base
     * centre in its own frame), e.g. the middle of a bench top.
     *
     * `handles` (Phú 2026-11-30): the parts the player slides along their track by hand (E held
     * on the part, the view moves it, never off its track): each from `origin` (in the rig's
     * frame: the item's base centre moved by `top`) along the unit `axis`, between `range` (m),
     * aimed at within `radius` of where it is. One that is a `parameter` sets it as the desk does
     * (its presets or step grid: experiment/HandleSystem.ts); one drawn from a model `variable`
     * stands where the hand leaves it while no run goes — a run starts from the model's start, and
     * no hand position is ever a model input. Neither is saved.
     */
    bench: z
      .object({
        model: IdSchema,
        top: Vec3Schema,
        handles: z
          .array(
            z
              .object({
                id: IdSchema,
                name: z.string().min(1),
                origin: Vec3Schema,
                axis: Vec3Schema,
                range: z.tuple([z.number(), z.number()]),
                radius: z.number().positive(),
                parameter: z.string().min(1).optional(),
                variable: z.string().min(1).optional(),
                /** What it sounds like striking an end of its track; the apparatus's look without. */
                material: z.enum(MATERIALS).optional(),
                ...localized('name'),
              })
              .refine((h) => (h.parameter === undefined) !== (h.variable === undefined), {
                message: 'a handle moves a parameter or a model variable, one of them',
              })
              .refine((h) => h.range[0] < h.range[1] && Math.hypot(...h.axis) > 0.999, {
                message: 'a handle runs along a unit axis over a range low to high',
              }),
          )
          .optional(),
      })
      .optional(),
    /**
     * A part for the free circuit bench (`gameplay/circuit`): plugged between two neighbouring
     * holes of a circuit board, its `kind` decides what it is in the circuit. `ohms`: a resistor's
     * or fuse's resistance, a cell's internal resistance, a rheostat's full track, a meter's own;
     * `volts`/`watts`: a lamp's rating, `volts` a cell's EMF; `amps`: a fuse's rating or a meter's
     * range; `range` a voltmeter's (V); `ratedWatts`: what a resistor may dissipate.
     * `heat`: how it heats (Phase E-2, `simulation/circuitHeat`: heat capacity J/K, thermal
     * resistance K/W, the rises in K at which it smokes, fails open and catches fire); `life`: a
     * lamp's rated life (s) at its rated voltage. Phase N4: a `capacitor` (electrolytic: turned
     * round, its + and − swap) carries nothing in the board's steady state, as a charged one does;
     * its `volts` its rated voltage, its `ohms` what its dielectric conducts as once broken down
     * (owner's request 2026-12-11: driven the wrong way round or past its surge voltage it heats by
     * `heat`, vents at its `smoke` rise and bursts at its `fail` rise, `simulation/capacitorFault`);
     * `ranges`: a meter's range switch — the resolution (A or V) it reads to at each position, the
     * first where it is plugged in — worked on the board.
     */
    circuit: z
      .object({
        kind: z.enum([
          'resistor',
          'lamp',
          'cell',
          'switch',
          'rheostat',
          'fuse',
          'ammeter',
          'voltmeter',
          'capacitor',
        ]),
        ohms: z.number().positive().optional(),
        volts: z.number().positive().optional(),
        watts: z.number().positive().optional(),
        amps: z.number().positive().optional(),
        ratedWatts: z.number().positive().optional(),
        heat: z
          .object({
            capacity: z.number().positive(),
            resistance: z.number().positive(),
            smoke: z.number().positive().optional(),
            fail: z.number().positive().optional(),
            ignite: z.number().positive().optional(),
          })
          .optional(),
        life: z.number().positive().optional(),
        ranges: z.array(z.number().positive()).min(2).optional(),
      })
      .optional(),
    /**
     * It burns (Phase E-2, `gameplay/fire`): a fire near it for `ignitionS` seconds (weighted by
     * the fire's size) sets it alight. Illustrative: no fire-safety model.
     */
    burns: z.object({ ignitionS: z.number().positive() }).optional(),
    /**
     * Furniture to rest on (Phase F-1): `sit` (a bench, a chair) or `lie` (a bed), its places
     * (`at`, from its centre in its frame: a seat's top, a mattress's top at the pillow; a long
     * bench has several) and `yaw`, in its frame, the way the body faces on a seat with a front (a
     * chair; without it, out of the seat towards where the player stood: a bench has two sides) or
     * lies on a bed (from the head). Any item with it is a seat: the `rest` behaviour offers it.
     */
    rest: z
      .object({
        kind: z.enum(['sit', 'lie']),
        spots: z.array(z.object({ at: Vec3Schema, yaw: z.number().optional() })).min(1),
      })
      .optional(),
    /** Held this far (m) to the right of the view and lower: [right, down] (an extinguisher). */
    heldAside: z.tuple([z.number(), z.number().nonnegative()]).optional(),
    /**
     * Shown while held as a see-through copy where a set-down at the aim would put it (Phú
     * 2026-11-30: the extinguisher). Only for items set down at the aim (`handling` not "free").
     */
    setDownPreview: z.boolean().optional(),
    /**
     * A portable extinguisher (Phase E-2): held, the left mouse button sprays it for `seconds` in
     * all, reaching `range` m.
     */
    extinguisher: z
      .object({ seconds: z.number().positive(), range: z.number().positive() })
      .optional(),
    /**
     * A circuit board with its own bench supply (`gameplay/circuit`): `cols` × `rows` holes
     * `pitch` m apart on its top face, the grid centred at `gridAt` (x, z in its frame); the
     * supply's + and − posts at `posts` (x, z each) and its panel (aimed at to set it) at
     * `panel` [x0, z0, x1, z1]. The supply gives 0 to `maxVolts` in `step`s, at most `limit` A.
     * `externalSupply` (Phase N, a baseboard): the posts are a separate supply's terminals — no
     * panel to set by hand (none drawn), the voltage set by that supply's station
     * (`CircuitSystem.setSupply`).
     */
    circuitBoard: z
      .object({
        cols: z.number().int().min(2).max(16),
        rows: z.number().int().min(2).max(12),
        pitch: z.number().positive(),
        gridAt: z.tuple([z.number(), z.number()]),
        posts: z.tuple([z.tuple([z.number(), z.number()]), z.tuple([z.number(), z.number()])]),
        panel: z.tuple([z.number(), z.number(), z.number(), z.number()]),
        maxVolts: z.number().positive(),
        step: z.number().positive(),
        limit: z.number().positive(),
        externalSupply: z.boolean().optional(),
      })
      .optional(),
    /**
     * An item's own compound colliders in its frame from its centre (none: its visual primitive),
     * so visible parts (beams, rails, walls, open-top vessels) are solid while gaps and interiors
     * stay open. A hinged item's are its `carcass`.
     */
    colliders: z.array(ColliderSchema).min(1).optional(),
    /**
     * Phase N8e: the solid parts of an apparatus whose board turns about a hinge with one of its
     * parameters (an inclined plane's ramp): `boxes` (its frame, from its centre, at 0°) are
     * colliders of the item's own body, turned `parameter` degrees about the line through `at`
     * along `axis` as the setting changes; `still` boxes (the stand's rod) never turn.
     */
    tilting: z
      .object({
        at: Vec3Schema,
        axis: Vec3Schema,
        parameter: z.string().min(1),
        boxes: z
          .array(
            z.object({
              center: Vec3Schema,
              size: Size,
              /**
               * A piece fitted on the board (its workspace id): the box is solid only while it is,
               * `slides` carrying it along the board by the slide of each piece named (m × `axis`,
               * the board unturned) — the strip, the release stop and the block against it.
               */
              piece: z.string().min(1).optional(),
              slides: z.array(z.object({ piece: z.string().min(1), axis: Vec3Schema })).optional(),
            }),
          )
          .min(1),
        still: z.array(z.object({ center: Vec3Schema, size: Size })).optional(),
      })
      .optional(),
    /**
     * Phase N8c: boxes in the item's frame (from its centre) for aiming. Boxes without `actions`
     * replace the item's whole visual box as its target shape (a light gate's U leaves its gap
     * free; a launcher includes its barrel and speed knob). Boxes with `actions` restrict those
     * action ids (a zero screw's `turn-up`/`turn-down`, a power rocker's `switch-on`/`switch-off`,
     * a switch lever's `work`) to that small mesh so aiming at the body still offers Grab / Inspect.
     * Only the aim: its physics body keeps its collider.
     */
    aimBoxes: z
      .array(
        z.object({
          center: Vec3Schema,
          size: Size,
          actions: z.array(IdSchema).min(1).optional(),
        }),
      )
      .min(1)
      .optional(),
    /**
     * Phase N8c: a light gate's beam, m above the item's centre. On a pendulum's frame (`follows:
     * "swing"`) the gate stands with its beam through the bob a centimetre above its lowest point
     * (none: its top at the bob's lowest point).
     */
    beamAt: z.number().optional(),
    /**
     * Places on a static item that a set-down snaps into (a tile, a slot): `center` (its frame,
     * from its centre) on the top face of one of its `colliders`; an object set down within
     * `radius` m of it goes there if its item has one of the `accepts` tags, and is refused if not.
     */
    seats: z
      .array(
        z.object({
          id: IdSchema,
          center: Vec3Schema,
          radius: z.number().positive(),
          accepts: z.array(z.string().min(1)).min(1),
        }),
      )
      .min(1)
      .optional(),
    /**
     * Clamps that hold a vessel off any surface (a retort stand's burette clamp): E while holding
     * an item with one of the `accepts` tags puts it there, upright, its centre at `center` (in
     * this item's frame); it stays until taken out. A clamp that slides on its rod has a `lowered`
     * centre too: it starts there (a burette filled below the eye) and is raised to `center`. The
     * rule is its station's (StationSystem).
     */
    clamps: z
      .array(
        z.object({
          id: IdSchema,
          center: Vec3Schema,
          lowered: Vec3Schema.optional(),
          accepts: z.array(z.string().min(1)).min(1),
        }),
      )
      .min(1)
      .optional(),
    /**
     * Mounts (Phase N, `docs/phase-n2-design.md` §2.1): where a piece of an experiment goes on this
     * item — a frame's beam, a clamp's jaw, a chuck, a string's hook, a base's slot. A held piece
     * with one of the `accepts` tags put on it (its station's step: `attach`, `hang`) is held
     * there, out of physics, its centre at `at` (this item's frame, from its centre) and turned as
     * this item is. `slide`: the piece on it slides by hand along the unit `axis`, `range` m from
     * `at` (starting at `start`): a length on a scale, a light gate along its rail. `turn`: it turns
     * by hand about the unit `axis` in `step`s of degrees within ±`range` (starting at `start`): a
     * protractor's zero. `drawn`: once on, the apparatus draws it (a pendulum's string and bob,
     * from the run), not its own mesh. `follows: "swing"`: on a pendulum's frame, its height is the
     * bob's lowest point whatever the length (a light gate on its telescopic stand). `follows:
     * "drop"` (Phase N3): on a free-fall tower, it is the ball — straight over the landing point at
     * the run's height (`dropHeight`), its own mesh. On a spring stand (Phase N3), `follows:
     * "spring"`: the piece is the spring, posed along it from the hook to its lower end as the run
     * or the hand stretches it; `follows: "spring-end"`: it hangs from the spring's lower end (the
     * mass hanger). A piece fitted on a piece that moves (a hanger, a block, a glider drawn back,
     * a carried launcher) goes with it. `tilt`: the piece stands turned `degrees` about the unit
     * `axis`, fixed (a rule lying in its cabinet stands upright on its board). `slide.per` (Phase
     * N3): metres moved along the axis per unit of the slide's value (default 1; the slide's range,
     * start and value are in that unit) — a cart set by its height on a 30° ramp moves 2 m along it
     * per metre up, a spring balance 0.02 m a newton. `hinge` (Phase N3): the mount is on a part of
     * this item hinged about the unit `axis` through `at`, turned by its station's parameter
     * `parameter` (°) — a ramp raised to its angle carries what is fitted on it. `stands` (Phase
     * N8d): `at` is where the piece stands, the bottom of its box, whatever its height (an angle
     * block cut for its angle under a rail's end). `slide.notch` (owner's decision 2026-12-05): the
     * graduation of the scale the piece slides against, in the slide's unit (a ruler's millimetre);
     * let go within a third of a graduation of one, it settles on it, else it stays where it was let
     * go (a setup left off its mark still runs off it). The rule is its station's (StationSystem).
     */
    mounts: z
      .array(
        z.object({
          id: IdSchema,
          at: Vec3Schema,
          accepts: z.array(z.string().min(1)).min(1),
          slide: z
            .object({
              axis: Vec3Schema,
              range: z.tuple([z.number(), z.number()]),
              start: z.number(),
              per: z.number().positive().optional(),
              notch: z.number().positive().optional(),
            })
            .refine(
              (s) =>
                s.range[0] < s.range[1] &&
                s.start >= s.range[0] &&
                s.start <= s.range[1] &&
                Math.abs(Math.hypot(...s.axis) - 1) < 1e-3,
              'a slide runs along a unit axis over a range low to high, starting inside it',
            )
            .optional(),
          turn: z
            .object({
              axis: Vec3Schema,
              step: z.number().positive(),
              range: z.number().positive(),
              start: z.number(),
            })
            .refine(
              (t) => Math.abs(t.start) <= t.range && Math.abs(Math.hypot(...t.axis) - 1) < 1e-3,
              'a turn is about a unit axis, starting within ±range',
            )
            .optional(),
          drawn: z.boolean().optional(),
          follows: z.enum(['swing', 'drop', 'spring', 'spring-end']).optional(),
          stands: z.literal(true).optional(),
          tilt: z
            .object({ axis: Vec3Schema, degrees: z.number() })
            .refine(
              (t) => Math.abs(Math.hypot(...t.axis) - 1) < 1e-3,
              'a tilt is about a unit axis',
            )
            .optional(),
          hinge: z
            .object({
              at: Vec3Schema,
              axis: Vec3Schema,
              parameter: z.string().min(1),
              /**
               * Phase N8e: the mount does not turn with the hinge but rides straight up the vertical
               * through x = `rides` (an inclined plane's clamp on its stand's rod) to the height
               * the turned hinge line has there, its pose never turned.
               */
              rides: z.number().optional(),
            })
            .refine(
              (h) => Math.abs(Math.hypot(...h.axis) - 1) < 1e-3,
              'a hinge turns about a unit axis',
            )
            .optional(),
        }),
      )
      .min(1)
      .refine(
        (mounts) => mounts.every((m, i) => mounts.findIndex((o) => o.id === m.id) === i),
        'duplicate mount id',
      )
      .optional(),
    /**
     * What the piece's inspect window says (Phase N8a, F while holding it): what it is, what it does,
     * how it is used, and its specifications (each a label and a value). Short and factual; shown
     * beside its 3D model. Absent: the window shows its name and description only.
     */
    info: z
      .strictObject({
        what: z.string().min(1),
        does: z.string().min(1),
        use: z.string().min(1),
        specs: z
          .array(
            z.strictObject({
              label: z.string().min(1),
              value: z.string().min(1),
              ...localized('label', 'value'),
            }),
          )
          .default([]),
        ...localized('what', 'does', 'use'),
      })
      .optional(),
    /**
     * A screw on the piece itself turned by hand (Phase N: a meter's zero), its entity state `turn`
     * in `step`s within ±`range` (starting at `start`), whatever it stands on: what an adjustment
     * `of: "turn"` of the piece reads when no turning mount holds it. The rule is its station's.
     */
    screw: z
      .object({ step: z.number().positive(), range: z.number().positive(), start: z.number() })
      .refine((s) => Math.abs(s.start) <= s.range, 'a screw starts within ±range')
      .optional(),
    /**
     * A trigger on the piece (Phase N3: an electromagnet's switch, a launcher's cord): where its
     * station's workspace makes this piece its `trigger`, working it is RUN — the action `run`
     * ("Switch off the electromagnet"); after a run it is the action `reset` (RESET: "Put the ball
     * back on the electromagnet"). The rule is its station's.
     */
    trigger: z
      .object({
        run: z.string().min(1),
        /** None: nothing to put back by hand on it (a launcher: the next ball loaded resets it). */
        reset: z.string().min(1).optional(),
        ...localized('run', 'reset'),
      })
      .optional(),
    container: ContainerSchema.optional(),
    visual: z
      .object({
        /** Placeholder primitive until real models exist (Phase 14). Also the collider shape. */
        shape: z.enum(['box', 'sphere', 'cylinder']),
        /** Full extents in metres. Sphere: diameter on every axis; cylinder: x = z = diameter. */
        size: Size,
        color: ColorSchema,
        /**
         * While its `open` state is true, its collider and interaction box are this box instead of
         * the whole item (`center` from the item's centre, in its own frame): a cabinet's back once
         * its doors swing open, so what is inside can be reached. The item never moves.
         */
        openBox: z.object({ center: Vec3Schema, size: Size }).optional(),
        /**
         * A stream (e.g. water) falling `length` m from `from` (its spout's mouth, from the item's
         * centre in its own frame; default the bottom centre) onto what is below, drawn while its
         * `running` state is true.
         */
        stream: z
          .object({
            length: z.number().positive(),
            color: ColorSchema,
            from: Vec3Schema.optional(),
          })
          .optional(),
        material: z.enum(MATERIALS).default('matte'),
        /** Fixed text printed on the front (+z) face, e.g. a sign; lines split by "\n". */
        label: z
          .object({
            text: z.string().min(1),
            color: ColorSchema.default('#1d2731'),
            background: ColorSchema.default('#f4f6f8'),
            /** Lit from within (a lit sign, Phú 2026-12-11): read in a dark room. */
            lit: z.boolean().default(false),
            ...localized('text'),
          })
          .optional(),
        /** A live display on the front face, drawn from the station named by the placement. */
        screen: z.enum(['status', 'graph']).optional(),
        /**
         * A see-through glass display shown only near the player (Phú, Phase T-1a): `rise`
         * rolls up out of its slot (a results screen), `overhead` fades in tilted down towards
         * the player (an instruction panel hung over its station). Shown within `radius` m (on
         * the floor), gone past it plus 0.4 m. Drawing only: aiming and actions are unchanged.
         */
        reveal: z
          .object({
            kind: z.enum(['rise', 'overhead']),
            radius: z.number().positive().default(3),
          })
          .optional(),
        /**
         * A station control drawn as a model inside the box (`platform/render/consoleModel.ts`)
         * instead of the plain primitive; the box stays the collider and the interaction box.
         */
        model: z.enum(['desk', 'push-button', 'knob', 'display']).optional(),
        /**
         * Furniture or architecture drawn as a model inside the box (`platform/render/props`)
         * instead of the plain primitive; the box stays the collider and the aim box.
         */
        prop: z.enum(PROPS).optional(),
        /**
         * Part of a larger piece of furniture another item draws over it (a ring bench under the
         * Physics Lab's O-desk, `ring-desk`; Phú 2026-12-11): its box is drawn only while it looks
         * otherwise (focused, lit, charred) or is outlined, so the desk reads as one piece and what
         * is aimed at still shows. Drawing only: it keeps its body, aim box and work surface.
         */
        joined: z.boolean().default(false),
        /**
         * Hung from the ceiling: when the ceiling over it is blown open (an emergency's breach),
         * it falls and breaks on the floor, and is back when the ceiling is mended. Drawing only:
         * a hung object has no body (`physical.body` none).
         */
        hanging: z.boolean().default(false),
      })
      .refine(
        ({ shape, size: [w, h, d] }) =>
          shape === 'box' || (shape === 'sphere' ? w === h && w === d : w === d),
        {
          message: 'sphere needs equal size on every axis; cylinder needs equal x and z',
          path: ['size'],
        },
      )
      .refine(({ prop, model }) => !(prop && model), {
        message: 'a prop or a control model, not both',
        path: ['prop'],
      }),
  })
  // Only a door leaf is moved by the game, and a door leaf only by it.
  .superRefine(
    (
      {
        physical,
        door,
        slider,
        hinged,
        colliders,
        seats,
        container,
        interactions,
        visual,
        grip,
        handAt,
        portable,
        storage,
        workPositions,
      },
      ctx,
    ) => {
      const issue = (path: (string | number)[], message: string) =>
        ctx.addIssue({ code: 'custom', path, message });
      const [w, h, d] = visual.size;
      for (const key of ['at', 'other'] as const) {
        const p = grip?.[key];
        if (p && (Math.abs(p[0]) > w / 2 || Math.abs(p[1]) > h / 2 || Math.abs(p[2]) > d / 2)) {
          issue(['grip', key], 'outside the item box');
        }
      }
      // A hand point is on it or just by it (under a nozzle): within 0.3 m of its box.
      if (handAt && handAt.some((v, i) => Math.abs(v) > (visual.size[i] ?? 0) / 2 + 0.3)) {
        issue(['handAt'], 'more than 0.3 m outside the item box');
      }
      if (grip && (physical.body !== 'dynamic' || !interactions.includes('grab'))) {
        issue(['grip'], '"grip" needs a dynamic body and "grab"');
      }
      // It falls only as drawn: nothing of it may stand in the world's physics.
      if (visual.hanging && physical.body !== 'none') {
        issue(['visual', 'hanging'], '"hanging" needs no body (physical.body "none")');
      }
      if (physical.handling !== 'free' && (physical.body !== 'dynamic' || physical.throwable)) {
        issue(['physical', 'handling'], `"${physical.handling}" needs a dynamic, unthrowable body`);
      }
      if (container) containerProblems(container, physical, interactions, visual.size, issue);
      if (portable && (physical.body !== 'dynamic' || !interactions.includes('grab'))) {
        issue(['portable'], 'a portable apparatus needs a dynamic body and "grab"');
      }
      if (portable && physical.handling === 'free') {
        issue(['physical', 'handling'], 'a portable apparatus is carried upright or long');
      }
      if (storage && (!colliders || physical.body !== 'static')) {
        issue(['storage'], 'open storage needs a static body and "colliders" (its shelves)');
      }
      if (workPositions && physical.body !== 'static') {
        issue(['workPositions'], 'work positions are on a static bench');
      }
      workPositions?.forEach(({ id, at: [x, z] }, i) => {
        if (workPositions.findIndex((w) => w.id === id) !== i) {
          issue(['workPositions', i, 'id'], 'duplicate work position');
        }
        if (Math.abs(x) > visual.size[0] / 2 || Math.abs(z) > visual.size[2] / 2) {
          issue(['workPositions', i, 'at'], 'outside the bench top');
        }
      });
      if (colliders && (physical.body === 'none' || physical.body === 'kinematic' || hinged)) {
        issue(
          ['colliders'],
          '"colliders" needs physical.body "static" or "dynamic" (a hinged item: "carcass")',
        );
      }
      seats?.forEach(({ id, center: [x, y, z] }, i) => {
        if (seats.findIndex((s) => s.id === id) !== i) issue(['seats', i, 'id'], 'duplicate seat');
        // On top of one of its colliders (± 1 mm), inside that box's footprint.
        const onTop = colliders?.some(
          ({ center: [cx, cy, cz], size: [w, h, d] }) =>
            Math.abs(y - (cy + h / 2)) <= 0.001 &&
            Math.abs(x - cx) <= w / 2 &&
            Math.abs(z - cz) <= d / 2,
        );
        if (!onTop)
          issue(['seats', i, 'center'], 'a seat needs the top face of one of "colliders"');
      });
      if (hinged && physical.body !== 'static') {
        ctx.addIssue({
          code: 'custom',
          path: ['hinged'],
          message: '"hinged" needs physical.body "static"',
        });
      }
      if (physical.body === 'kinematic' && !door && !slider) {
        ctx.addIssue({
          code: 'custom',
          path: ['physical', 'body'],
          message: '"kinematic" needs "door" or "slider"',
        });
      } else if ((door || slider) && physical.body !== 'kinematic') {
        ctx.addIssue({
          code: 'custom',
          path: [door ? 'door' : 'slider'],
          message: `"${door ? 'door' : 'slider'}" needs physical.body "kinematic"`,
        });
      }
      if (door && slider) {
        ctx.addIssue({ code: 'custom', path: ['slider'], message: 'a door or a slider, not both' });
      }
    },
  );

export type ItemDefinition = z.infer<typeof ItemDefinitionSchema>;
export type ContainerDefinition = NonNullable<ItemDefinition['container']>;

/** The radius (m) of a sphere around an item's box (its sphere, for a ball), from its centre. */
export function boundingRadius({
  visual: { shape, size },
}: Pick<ItemDefinition, 'visual'>): number {
  return shape === 'sphere' ? size[0] / 2 : Math.hypot(size[0], size[1], size[2]) / 2;
}

/**
 * A container's own rules: one that pours or measures is carried glassware (dynamic, held upright,
 * `grab`); one that only receives may stand on a static item (a colorimeter's cuvette). Its mark
 * is within its brim, its points inside its box, and its profile holds its brim volume.
 */
function containerProblems(
  c: z.output<typeof ContainerSchema>,
  physical: { body: string; handling: string },
  interactions: readonly string[],
  size: readonly [number, number, number],
  issue: (path: (string | number)[], message: string) => void,
): void {
  if ((c.pour || c.measured) && (physical.body !== 'dynamic' || !interactions.includes('grab'))) {
    issue(['container'], 'a container that pours or measures needs a dynamic body and "grab"');
  }
  if (physical.body === 'dynamic' && physical.handling === 'free') {
    issue(['physical', 'handling'], 'a carried container is held upright: not "free"');
  }
  if (c.fillLimitMl !== undefined && c.fillLimitMl > c.capacityMl) {
    issue(['container', 'fillLimitMl'], 'the mark must be within the brim (capacityMl)');
  }
  if (c.measured && c.measured.volumeMl > c.capacityMl) {
    issue(['container', 'measured'], 'it cannot measure more than it holds');
  }
  const inside = ([x, y, z]: readonly number[]) =>
    Math.abs(x ?? 0) <= size[0] / 2 + 0.001 &&
    Math.abs(y ?? 0) <= size[1] / 2 + 0.001 &&
    Math.abs(z ?? 0) <= size[2] / 2 + 0.001;
  if (c.mouth && !inside(c.mouth.center)) issue(['container', 'mouth'], 'outside the item box');
  if (c.pour && !inside(c.pour.spout))
    issue(['container', 'pour', 'spout'], 'outside the item box');
  if (c.tap && !inside(c.tap.tip)) issue(['container', 'tap', 'tip'], 'outside the item box');
  if (c.mouth?.captureRadius !== undefined && c.mouth.captureRadius < c.mouth.radius) {
    issue(['container', 'mouth', 'captureRadius'], 'smaller than the mouth itself');
  }
  if (c.profile) {
    const held = heldBelow(c.profile);
    if ((held[held.length - 1] ?? 0) < c.capacityMl - 1e-6) {
      issue(['container', 'profile'], `its inside holds less than ${c.capacityMl} mL`);
    }
  }
}
