import { z } from 'zod';
import { ENGLISH, localized, type Texts } from '../core/i18n';
import { IdSchema, Vec3Schema } from '../core/schema';
import { LAB_TYPES } from '../world/definitions';

const PresetSchema = z.object({
  label: z.string().min(1),
  value: z.number(),
  ...localized('label'),
});

const ParameterSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    ...localized('label'),
    /** Short symbol for instruments and graphs, e.g. "v₀". */
    symbol: z.string().min(1).optional(),
    unit: z.string(),
    default: z.number(),
    min: z.number(),
    max: z.number(),
    /** One dial click, in the parameter's unit. */
    step: z.number().positive().optional(),
    /** Named values a dial steps through instead of `step` (e.g. gravity on the Moon). */
    presets: z.array(PresetSchema).default([]),
    /**
     * What no real lab sets (D6: g on the Moon, Mars, Jupiter): set only on the tablet's Simulation
     * tab (`StationSystem.simulate`), which offers its presets marked as simulated; its default is
     * the real lab's value. In a physical lab no hand on the apparatus sets it and no piece owns it.
     */
    simulated: z.boolean().optional(),
    /** A hand-turned knob stops at its ends instead of going round to the other end. */
    clamp: z.boolean().optional(),
  })
  .refine((p) => p.min <= p.default && p.default <= p.max, 'must satisfy min ≤ default ≤ max')
  .refine((p) => p.presets.every((s) => s.value >= p.min && s.value <= p.max), {
    error: 'every preset must lie within min … max',
    path: ['presets'],
  })
  .refine((p) => !p.simulated || p.presets.some((s) => s.value === p.default), {
    error: 'a simulated setting offers its default (the real lab’s value) among its presets',
    path: ['simulated'],
  });

const MeasurementSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  ...localized('label'),
  /** How graphs name it, e.g. "θ" (the id otherwise). */
  symbol: z.string().min(1).optional(),
  unit: z.string(),
  /** A model variable, or `time` for the simulation clock. */
  variable: z.string().min(1),
  /**
   * `physical-lab` only: the piece that reads it (a timer, a sensor). A reading needs its
   * instrument (Phase N, Q1): it is offered only while that piece is assembled (`assembly.ts`).
   */
  instrument: IdSchema.optional(),
});

/** A name for the values above the class before, up to `max`; the last may take all the rest. */
const ResultClassSchema = z.object({
  max: z.number().optional(),
  label: z.string().min(1),
  ...localized('label'),
});

const ResultSchema = MeasurementSchema.extend({
  /** final = value at the end; min/max are tracked every step, not just at samples. */
  reduce: z.enum(['final', 'min', 'max']),
  /** How the value is shown: `integer` for a count; a decimal otherwise. */
  format: z.literal('integer').optional(),
  /** The model's analytical prediction of the same quantity, shown as theory beside it. */
  theory: z.string().min(1).optional(),
  /**
   * A value the student works out (an unknown sample's concentration): its simulated value and
   * theory are never shown; the results panel checks the student's answer against it
   * (`checkAnswer`), within the bound the reading of the instrument on result `proportionalTo`
   * carries. The record keeps it like any result.
   */
  answer: z.object({ proportionalTo: z.string().min(1) }).optional(),
  /**
   * Qualitative names for ranges of the value (e.g. "Loses water"), ascending by `max`, shown
   * beside the number — never instead of it, but for a yes / no (`isYesNo`): records, the run
   * history and CSV stay numeric.
   */
  classes: z
    .array(ResultClassSchema)
    .refine(
      (classes) =>
        classes.every(
          ({ max }, i) =>
            i === classes.length - 1 || (max ?? Infinity) < (classes[i + 1]?.max ?? Infinity),
        ),
      'classes must ascend by max, last may omit it',
    )
    .optional(),
});

const GraphSchema = z.object({
  id: IdSchema,
  title: z.string().min(1),
  ...localized('title'),
  /** Horizontal axis: `time` or a measurement id. */
  x: z.string().min(1),
  /** Measurement ids plotted against it. */
  y: z.array(z.string().min(1)).min(1),
  /** Vertical axis name when several series share it (e.g. "E"); a single series names itself. */
  yLabel: z.string().min(1).optional(),
  /** A model prediction marked on the horizontal axis on live screens (e.g. the landing range). */
  mark: z.string().min(1).optional(),
  /** `physical-lab` only: a piece that must be assembled too (its series' own instruments are). */
  instrument: IdSchema.optional(),
});

/**
 * Checklist milestones a station recognises: an item inspected (instructions read), the
 * apparatus loaded, a parameter adjusted (any, or the one named), a run completed, the results
 * viewed, a run reset, a workspace setup step done. A station marks one only when the operation itself succeeded.
 */
const MilestoneSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('inspected'), item: IdSchema }),
  z.object({ kind: z.literal('loaded') }),
  z.object({ kind: z.literal('adjusted'), parameter: z.string().min(1).optional() }),
  z.object({ kind: z.literal('completed') }),
  z.object({ kind: z.literal('viewed') }),
  z.object({ kind: z.literal('reset') }),
  /** A workspace setup step (`workspace.setup`) was done. */
  z.object({ kind: z.literal('setup'), step: IdSchema }),
]);

/**
 * How an input that is not a parameter is shown (e.g. a launch height the apparatus supplies);
 * `desk: false` keeps it to the results panel and CSV, off a bench desk's six rows. `hidden: true`
 * shows it nowhere a student sees (an unknown the student works out); the model, the session, the
 * run record and validation keep it.
 */
const InputDisplaySchema = z.object({
  symbol: z.string().min(1),
  unit: z.string(),
  desk: z.boolean().optional(),
  hidden: z.boolean().optional(),
});

/**
 * A graph worth overlaying when runs are compared: one line per run, so one series — `series`
 * picks it from a graph that plots several (e.g. the total energy of an energy graph).
 */
const ComparisonSchema = z.object({ graph: IdSchema, series: z.string().min(1).optional() });

/**
 * Units an instrument reads in, each on a linear scale whose step d is in the same unit (so
 * u = d/√12 holds: `measurement.ts`); chemistry reads mL and mol/L, a pH meter steps in pH;
 * grade 12 physics reads a joulemeter (J), a pressure gauge (Pa), a syringe (m³) and a balance (kg).
 */
export const READING_UNITS: readonly string[] = 'm m³ s mL g kg N V A J Pa °C ° pH mol/L'.split(
  ' ',
);

/** Quantities an analysis can take from a run's measured oscillation (`analysis.ts`). */
export const OSCILLATION_IDS: readonly string[] = [
  'oscillation.period',
  'oscillation.periodSquared',
];

/**
 * An instrument that reads one result of a completed run to a resolution d. d is a parameter, so
 * it is set at the station, recorded with each run and saved like any setting; the model never
 * reads it. The reading and its uncertainty: `measurement.ts`.
 */
const InstrumentSchema = z.object({
  /** The result it reads: the run's simulated value is the true value of what it measures. */
  result: z.string().min(1),
  /** The measured quantity as readings name it, e.g. "Range R". */
  quantity: z.string().min(1),
  /** What reads it, e.g. "Tape measure". */
  name: z.string().min(1),
  /** The parameter holding its resolution d, in the result's unit. */
  resolution: z.string().min(1),
  /** What a real measurement adds that an uncertainty from the resolution alone leaves out. */
  excludes: z.string().min(1),
  ...localized('quantity', 'name', 'excludes'),
});

/**
 * How completed runs are analysed together (`analysis.ts`): each run is one point (`x`, `y`) and
 * the runs that share every `group` parameter's value (one spring, one damping) are fitted with a
 * straight line y = a·x + b, whose slope is compared with the model's prediction `slope.theory`
 * (a reference line y = a·x through the origin, or y = a·x + b when `slope.intercept` names the
 * prediction of the model's intercept b); `derived`, if given, is a quantity the slope
 * gives, `numerator` / a (e.g. k = 4π²/a), compared with the prediction `derived.theory`. `x`, `y`
 * and `columns` name a result, else a parameter or shown input, else a quantity measured from the
 * run's oscillation (`oscillation.period`, `oscillation.periodSquared`). E.g. Hooke: F = m·g
 * against Δl, slope k (N/m); T² against m, slope 4π²/(k(1 − ζ²)).
 */
const AnalysisSchema = z.object({
  id: IdSchema,
  title: z.string().min(1),
  note: z.string().default(''),
  ...localized('title', 'note'),
  x: z.string().min(1),
  y: z.string().min(1),
  group: z.array(z.string().min(1)).min(1),
  columns: z.array(z.string().min(1)).min(1),
  slope: z.object({
    label: z.string().min(1),
    ...localized('label'),
    symbol: z.string().min(1),
    unit: z.string(),
    theory: z.string().min(1),
    intercept: z.string().min(1).optional(),
  }),
  derived: z
    .object({
      label: z.string().min(1),
      ...localized('label'),
      symbol: z.string().min(1),
      unit: z.string(),
      numerator: z.number().positive(),
      theory: z.string().min(1),
    })
    .optional(),
});

/**
 * A run that swings about rest: the measurement read for its oscillation (`oscillation.ts`), the
 * swing measured from 0, and the model predictions its period and decay are compared with.
 */
/**
 * Completed runs drawn as points, one per run record: x its input `x` (a parameter), y its
 * simulated result `y`. No line is fitted and no theory drawn.
 */
const ScatterSchema = z.object({
  id: IdSchema,
  title: z.string().min(1),
  ...localized('title'),
  x: z.string().min(1),
  y: z.string().min(1),
});

const OscillationSchema = z.object({
  measurement: z.string().min(1),
  period0: z.string().min(1).optional(),
  periodDamped: z.string().min(1).optional(),
  decayRate: z.string().min(1).optional(),
  envelope0: z.string().min(1).optional(),
  dampingRatio: z.string().min(1).optional(),
});

/**
 * How an experiment is presented: `physical-3d` is a station in the 3D room (desk, dials,
 * buttons); `physical-lab` is done by hand with the objects in the 3D lab (glassware held, set
 * down, poured: `docs/physical-lab-architecture.md`), its workspace data the step vocabulary,
 * never opened; the others open a workspace from the apparatus
 * (`docs/experiment-ux-architecture.md`).
 */
export const PRESENTATIONS = [
  'physical-3d',
  'bench-embedded',
  '2d-workspace',
  'microscopy',
  'observation',
  'physical-lab',
] as const;

/**
 * What a workspace piece shows, read from the session and its run: a model variable, a result,
 * the reading of the instrument on the result of that id, a shown input, a parameter.
 */
const BindingSchema = z.union([
  z.strictObject({ variable: z.string().min(1) }),
  z.strictObject({ result: z.string().min(1) }),
  z.strictObject({ instrument: z.string().min(1) }),
  z.strictObject({ input: z.string().min(1) }),
  z.strictObject({ parameter: z.string().min(1) }),
]);

/** An apparatus in the workspace, drawn by the piece view registered for its `kind`. */
const WorkspacePieceSchema = z.object({
  id: IdSchema,
  kind: IdSchema,
  /** Where it stands in its layout. */
  slot: z.string().min(1),
  label: z.string().min(1),
  ...localized('label'),
  /** The parameters it sets (its controls); every parameter belongs to exactly one piece. */
  owns: z.array(z.string().min(1)).default([]),
  shows: z.array(BindingSchema).default([]),
});

/**
 * Something the player may use, from the specification only. Choosing it sets a parameter to one
 * of that parameter's presets: no free combination, so no reaction can be invented.
 */
const MaterialSchema = z.object({
  id: IdSchema,
  kind: IdSchema,
  label: z.string().min(1),
  ...localized('label'),
  /** Shown by the library, never parsed into chemistry. */
  formula: z.string().min(1).optional(),
  sets: z.object({ parameter: z.string().min(1), value: z.number() }).optional(),
  /**
   * `physical-lab` only (Phase N3): what else fitting it sets, each to one of its parameter's
   * presets — a solid cube is both its material's density and its edge.
   */
  alsoSets: z
    .array(z.object({ parameter: z.string().min(1), value: z.number() }))
    .min(1)
    .optional(),
});

/**
 * An adjustment (Phase N, D5): how near its true position a piece stands, read from what the hand
 * did to it on its mount — its `slide` (m along the mount's slide, 0 the true position) or its
 * `turn` (° about the mount's turn axis, 0 the true zero). Within `tolerance` it is adjusted; out
 * of it RUN still goes, `notice` says which adjustment is off, and the run's record keeps the step
 * id as a flag (`RunRecord.flags`, the CSV). Phase N8b: with `shifts` the run goes as the apparatus
 * really stands — the model input `shifts.input` gets the piece's value × `shifts.per` added (a
 * track tilted by its foot, a gate off its mark, a meter's needle off 0, a protractor's 0 off the
 * string), and `notice` says so; without it the values are those of an adjusted apparatus (the
 * model has no such input). Phase N4: `discharge` of the `charge` a part on the board holds (a
 * capacitor: 1 once a run was stopped while charging it, until a lead shorts its two terminals; 0
 * new and after a full run, which ends discharged).
 */
const AdjustSchema = z.object({
  kind: z.enum(['level', 'zero', 'align', 'discharge']),
  of: z.enum(['slide', 'turn', 'charge']),
  tolerance: z.number().positive(),
  notice: z.string().min(1),
  /**
   * Phase N8b: what the piece off its standard does to the run — the model input `input` (a
   * parameter or an initial condition the model takes) is its value plus the piece's slide or turn
   * × `per` (in the input's unit per m or per °): sin θ of a tilt per ° of a levelling screw, A per
   * division of a meter's zero screw. Read whenever the run's inputs are made (RUN, the theory).
   */
  shifts: z.strictObject({ input: z.string().min(1), per: z.number() }).optional(),
  /**
   * The standard it is adjusted to, as the assembly view's column states it (Phase N8a): "Needle on
   * 0, within a quarter division". Absent: the column names the adjustment only.
   */
  standard: z.string().min(1).optional(),
  ...localized('notice', 'standard'),
});

/**
 * A finishing action a fitted piece needs before it is done (Phase N8a, `FitSchema.finish`): a
 * screw tightened by a turn, a lead's end plugged into its terminal, a clamp closed. Done one at a
 * time, in order, by hand (E at the piece, or a click on it in the assembly view).
 */
const FinishSchema = z.strictObject({
  id: IdSchema,
  kind: z.enum(['screw', 'plug', 'clamp']),
  /** What the hand does, as its prompt says it: "Plug the red lead into the + post". */
  label: z.string().min(1),
  /**
   * Phase N8b: the same action done the wrong way, as its prompt says it ("Plug the red lead into
   * the − post"), offered beside it (G): a real hand can plug a lead into the wrong post. Done so,
   * it counts as done (it is in) and is kept as done wrong (entity state `finish.wrong`).
   */
  wrong: z.string().min(1).optional(),
  /**
   * Phase N8b: the model input this action feeds — 1 done, 0 not done, −1 done the wrong way (a
   * lead into the other socket) — read when the run's inputs are made; the model says what each
   * means (a gate whose lead is not plugged times nothing). Absent: the action changes no input.
   */
  input: z.string().min(1).optional(),
  ...localized('label', 'wrong'),
});

/**
 * How a piece is fitted in detail (Phase N8a, the one fit API: `gameplay/experiment/fitting.ts`),
 * on an `attach`/`hang` step with a `mount`: the socket is the one aimed at (the step's own when
 * none is), the piece's heading the one the hand turned it to (the wheel). `orient`: how its heading
 * on the mount counts, by the nearest quarter turn from `yaw` (° from the holder's heading): `any`
 * every way is right (a bundle of leads); `free` it stands any way, right only at `yaw`, else
 * fitted the wrong way round; `reversible` right at `yaw`, half a turn off it goes in wrongly, a
 * quarter off it does not go in (a pulley's clamp on the bench's end); `symmetric` (Phase N8b) right
 * at `yaw` or half a turn off it — the same either way — a quarter off it does not go in (a board in
 * its outline, a gate astride a rail); `keyed` only at `yaw` (a keyed plug). `alsoFits`: other
 * mounts of `onto` it physically goes on though they are not its place — fitted there it is fitted
 * wrong; any other mount refuses it with the reason. `finish`: what the hand does once it is on. A
 * wrong fit is stored (entity state `fit`) and said in the station's notices; the run goes as
 * assembled: Phase N8b, `mistake` sets the model input that makes it run so. A wrong way round
 * with no consequence is not a wrong way: give such a piece `any` or `symmetric`.
 */
const FitSchema = z.strictObject({
  orient: z.enum(['any', 'free', 'reversible', 'symmetric', 'keyed']).default('any'),
  yaw: z.number().default(0),
  alsoFits: z.array(IdSchema).default([]),
  finish: z.array(FinishSchema).default([]),
  /**
   * Phase N8b: fitted wrong (the wrong way round, or in a socket it is not for), the model input
   * `input` is `value` in the run (a pulley turned back over the bench: its hanger rests on the
   * bench, `hangerFree` 0). Absent: the wrong fit changes no input (it has none to change).
   */
  mistake: z.strictObject({ input: z.string().min(1), value: z.number() }).optional(),
});

/**
 * The assembly view's column for this experiment's apparatus (Phase N8a): what it is for and its
 * specifications. With it, E on the apparatus set down offers Assemble. Short and factual.
 */
const AssemblySchema = z.strictObject({
  purpose: z.string().min(1),
  specs: z
    .array(
      z.strictObject({
        label: z.string().min(1),
        value: z.string().min(1),
        ...localized('label', 'value'),
      }),
    )
    .default([]),
  ...localized('purpose'),
});

/** The physical actions that do a setup step (`SetupStep.by`). */
export const STEP_ACTIONS = [
  'set-down',
  'transfer',
  'invert',
  'clamp',
  'raise',
  'attach',
  'hang',
  'slide',
  'turn',
  'adjust',
  'connect',
  'switch',
] as const;

/** Actions that put a held piece onto a mount (Phase N). */
export const MOUNTING: readonly string[] = ['attach', 'hang'];

/**
 * The key or gesture a beginner's "what to do now" card shows beside a step (docs/guide-style.md):
 * `interact` the interact key (E), `secondary` the second key (G), `click` a mouse click, `drag`
 * the left button held and dragged, `wheel` the mouse wheel, `look` nothing to press — read or
 * watch. Absent on a step: inferred from how the step is done (`guideCard.ts`).
 */
export const GUIDE_KEYS = ['interact', 'secondary', 'click', 'drag', 'wheel', 'look'] as const;
export type GuideKey = (typeof GUIDE_KEYS)[number];
export const GuideKeySchema = z.enum(GUIDE_KEYS);

/** How a piece is fitted by hand (assembly hand animation, data-driven per step). */
export const ATTACH_KINDS = ['insert', 'screw', 'clip', 'hang', 'place'] as const;
export type AttachKind = (typeof ATTACH_KINDS)[number];

/**
 * A `connect` step (Phase N, ohms-law): what the piece `place` is in the circuit of the workspace's
 * board (`WorkspaceSchema.circuit`), wired with the circuit system's own leads and read from its
 * state, never from a command. `load`: the resistors (pieces `place`) in the supply's loop as one
 * resistor, two in series or two in parallel — `configuration` names the parameter and the value
 * each of the three is, `resistances` the parameters the first and the second plugged in set (each
 * to its resistor's ohms, one of its settings). `series`: the piece in that loop (an ammeter).
 * `across`: the piece across the load (a voltmeter). `polarity`: its + terminal towards the
 * supply's +.
 *
 * Phase N4 (additive): a load without `configuration` is one resistor alone; a resistance may be
 * an initial condition instead of a parameter — the resistor plugged in must then be of that value
 * (R1 = 10 Ω, R2 = 20 Ω: in a pair, in either order); a rheostat in the load gives the ohms its
 * slider puts in the circuit. `source`: the piece (a cell) is the loop's source, the circuit having
 * no supply. `across` with `of: "source"`: across the source's terminals. `range`: the parameter
 * (an instrument's resolution) the meter's range switch sets, to the resolution of its position.
 * A wired piece whose placement names a material sets that material's parameter (which cell).
 */
const ConnectSchema = z.strictObject({
  as: z.enum(['load', 'series', 'across', 'source']),
  of: z.enum(['load', 'source']).optional(),
  range: z.string().min(1).optional(),
  polarity: z.boolean().optional(),
  configuration: z
    .strictObject({
      parameter: z.string().min(1),
      single: z.number(),
      series: z.number(),
      parallel: z.number(),
    })
    .optional(),
  resistances: z.array(z.string().min(1)).min(1).max(2).optional(),
});

/** Actions read from the circuit of the workspace's board (Phase N): never a mounting. */
export const WIRING: readonly string[] = ['connect', 'switch'];

/**
 * A setup step: put `place` (a material or piece) onto the piece `onto`, once the steps `after`
 * are done. Before-run steps gate RUN; after-run steps are done once a run has completed (they
 * reveal a reading, they change no value). `refusal`: why what waits for this step is refused.
 */
const SetupStepSchema = z.object({
  id: IdSchema,
  /** What to do, as the guide card says it (docs/guide-style.md: one action, ≤ 15 words). */
  instruction: z.string().min(1),
  refusal: z.string().min(1),
  /** The guide card's key chip (absent: from `by`), its "Why?" line (≤ 20 words). */
  key: GuideKeySchema.optional(),
  why: z.string().min(1).optional(),
  /** The piece the card highlights (a workspace piece id; absent: `place`). */
  target: IdSchema.optional(),
  ...localized('instruction', 'refusal', 'why'),
  place: IdSchema,
  onto: IdSchema,
  after: z.array(IdSchema).default([]),
  phase: z.enum(['before-run', 'after-run']).default('before-run'),
  /** The step applies only while `parameter` is one of `values` (its presets: one material). */
  when: z.object({ parameter: z.string().min(1), values: z.array(z.number()).min(1) }).optional(),
  /**
   * Parameters this step commits: while it applies and is done they cannot be set to another value
   * until the bench is cleared (a pipetted volume, a stain on the slide, a slide on the stage).
   */
  locks: z.array(z.string().min(1)).optional(),
  /**
   * `physical-lab` only: the physical action that does it. Needed for an action with no receiver
   * (`invert`: a stoppered vessel turned over, `place` = `onto`) and for a holder that keeps the
   * vessel off any surface (`clamp`: a burette into a stand's clamp, `raise`: that clamp slid up
   * its rod to its working height); without it, a step onto a
   * piece that is a container is a `transfer`, onto any other piece (a seat) a `set-down`.
   * Phase N (assembly by hand, `docs/phase-n2-design.md` §2.1): `attach` (the held piece onto a
   * mount of the piece `onto`: the item's `mounts`), `hang` (as attach, onto a hook), `slide` (the
   * piece `place` slid by hand on its sliding mount of `onto`: its position is the parameter
   * `slides` names, snapped to its settings), `turn` (the piece `place` turned by hand, `place` =
   * `onto`: the parameter it owns stepped through its settings) and `adjust` (`adjust`).
   */
  by: z.enum(STEP_ACTIONS).optional(),
  /** `attach`/`hang`: the mount of `onto` it goes on (default: the first that accepts it). */
  mount: IdSchema.optional(),
  /**
   * `slide`: the parameter the slid position is (in the parameter's unit along the mount: m, or
   * its mount's `slide.per` m a unit — a spring balance's hook pulled out 0.02 m a newton).
   */
  slides: z.strictObject({ parameter: z.string().min(1) }).optional(),
  /**
   * `attach`/`hang`: masses add up (Phase N) — the parameter (kg) is the sum of the masses (their
   * items' `physical.massKg`) of every piece the steps that sum it have fitted now: riders hung on
   * a hanger, slotted masses on a glider. Fitting a piece whose sum is no setting is refused; one
   * taken off leaves a sum that is none (no glider at all) with the setting as it was.
   */
  sums: z
    .strictObject({
      parameter: z.string().min(1),
      /**
       * Phase N3: the pieces may be hung in any order — a sum on the way that is no setting (but
       * within the parameter's range) is allowed, and RUN waits, with why, until what hangs adds up
       * to a setting (slotted masses on a hanger).
       */
      anyOrder: z.boolean().optional(),
    })
    .optional(),
  /** `adjust`: the adjustment and its tolerance. */
  adjust: AdjustSchema.optional(),
  /** `attach`/`hang` with a `mount` (Phase N8a): how it is fitted in detail (`FitSchema`). */
  fit: FitSchema.optional(),
  /**
   * `connect`: the piece's place in the board's circuit (`ConnectSchema`). A `switch` step (no
   * field) is the piece as the switch in the supply's loop: closing it is RUN, opening it STOP.
   */
  connect: ConnectSchema.optional(),
  /**
   * An extra instrument (a rotary sensor, a voltmeter): never needed for RUN; done once fitted or
   * connected. An adjustment never gates RUN either (D5).
   */
  optional: z.boolean().optional(),
  /**
   * Small sub-part assembled first on large apparatus (levelling foot, clamp, chuck, pulley,
   * holder, magnet, ring): guided ahead of big-part joins in the assembly view ("Next" and steps).
   */
  subAssembly: z.boolean().optional(),
  /** How the hand fits this piece in the assembly view (data-driven animation kind). */
  attachKind: z.enum(ATTACH_KINDS).optional(),
});

/**
 * `physical-lab` only: pouring `place` (a piece or material) into the piece `onto` is the run
 * itself — not a setup step (RUN would wait for it): its first accepted drop starts the run. It is
 * fed to the model's driven mode by `feed`: the `volume` in the receiver (mL, a flask filled to
 * its mark), or the volume `added` from the source in this run (mL, the base run from a burette
 * into an acid sample).
 */
const DriveSchema = z.strictObject({
  place: IdSchema,
  onto: IdSchema,
  feed: z.enum(['volume', 'added']).default('volume'),
  /**
   * A burette's tap is the source (`place` a piece whose container has a `tap`): the model input
   * (mL/s) it runs at while open, so the flow and the model's rate are one value.
   */
  rate: z.string().min(1).optional(),
});

/**
 * `physical-lab` only (Phase N): RUN is letting go of the piece `place` (a pendulum's bob) once
 * the hand has drawn it to a value of `parameter` (its release angle, snapped to its settings);
 * catching it stops the run, steadying it after a run resets it. Or, with `variable` instead, a
 * piece drawn back along its mount's slide (a glider against the launcher): let go at the slide's
 * start it is RUN; during and after a run it stands where the model's `variable` (m) puts it along
 * that slide, and steadied it stays there. With neither (Phase N3), the piece is held where the
 * model starts it — a lever's bar held level, a force board's ring held off its mark — and letting
 * go of it (its `release` action, E on it while nothing runs and no run is kept) is RUN; caught and
 * steadied as above.
 */
const ReleaseSchema = z
  .strictObject({
    place: IdSchema,
    parameter: z.string().min(1).optional(),
    variable: z.string().min(1).optional(),
    /**
     * Phase N8b, with `parameter`: the initial condition the model adds to it (a protractor's zero
     * offset, shifted by its adjustment): the piece is drawn at the parameter plus it, where the
     * run lets it go.
     */
    offset: z.string().min(1).optional(),
  })
  .refine(
    (r) => r.parameter === undefined || r.variable === undefined,
    'a release names a "parameter" (drawn to it), a "variable" (drawn back along a slide) or neither (let go where it is held)',
  );

/**
 * `physical-lab` only (Phase N3): RUN is switching on the piece `place` (a signal generator, a
 * motor) once it is fitted and connected; switching it off while the run goes stops it; switched on
 * again after a run, that run is reset first. Its switch is its own (no circuit).
 */
const PowerSchema = z.strictObject({ place: IdSchema });

/**
 * `physical-lab` only (Phase N, ohms-law): the station's circuit is the circuit system's board that
 * is the piece `board` (that system keeps it, solves it and checks it: shorts, fuses, heat). Its
 * supply gives the parameter `volts` (owned by the piece `supply`: its knob) while `supply` is
 * fitted, else nothing; a lead is drawn only while the piece `leads` (if named) is fitted. Phase
 * N4: without `supply` and `volts` (both or neither) the posts give nothing: a cell plugged into
 * the board is the source (a `connect` step `as: "source"`).
 */
const CircuitSchema = z.strictObject({
  board: IdSchema,
  supply: IdSchema.optional(),
  volts: z.string().min(1).optional(),
  leads: IdSchema.optional(),
});

/**
 * `physical-lab` only (Phase N3): RUN is a trigger worked on the piece `place` — an electromagnet
 * switched off, a launcher's cord pulled; the piece's item names the action (its `trigger`). After
 * a run the same piece puts the apparatus back to its start (RESET: the ball back on the magnet).
 * A piece a step fits, or the apparatus's own piece.
 */
const TriggerSchema = z.strictObject({ place: IdSchema });

const WorkspaceSchema = z.object({
  pieces: z.array(WorkspacePieceSchema).min(1),
  materials: z.array(MaterialSchema).default([]),
  setup: z.array(SetupStepSchema).default([]),
  drive: DriveSchema.optional(),
  release: ReleaseSchema.optional(),
  trigger: TriggerSchema.optional(),
  power: PowerSchema.optional(),
  circuit: CircuitSchema.optional(),
  /** Phase N8a: the assembly view's column; with it, Assemble is offered (`AssemblySchema`). */
  assembly: AssemblySchema.optional(),
  /** The run button's verb; RUN otherwise. */
  runLabel: z.string().min(1).optional(),
  ...localized('runLabel'),
});

type WorkspaceData = z.output<typeof WorkspaceSchema>;

/**
 * The workspace's references inside the definition: owned parameters (each by exactly one piece),
 * bound results / instruments / inputs / parameters, materials' presets, setup steps' pieces,
 * materials and earlier steps. Model variables are checked where models are known (content).
 */
interface Secrets {
  results: readonly { id: string; variable: string; answer?: object | undefined }[];
  inputs: Readonly<Record<string, { hidden?: boolean | undefined }>>;
}

/** Why `id` may not be shown to the student (an answer result, a hidden input), or null. */
function secret(e: Secrets, id: string): string | null {
  if (e.results.some((r) => r.id === id && r.answer)) {
    return `"${id}" is an answer the student works out`;
  }
  return Object.hasOwn(e.inputs, id) && e.inputs[id]?.hidden ? `"${id}" is hidden` : null;
}

/**
 * Why a text bound to a physical-lab object (a placement's params, a material's label or formula,
 * an item's inspect text) may not be shown: it names an answer result or a hidden input by id, or
 * a hidden input's value as written in the definition — or null. The content check of
 * `docs/physical-lab-architecture.md` §2.3 and §2.16; a text is never scanned for other numbers.
 */
export function leakIn(definition: ExperimentDefinition, text: string): string | null {
  for (const r of definition.results) {
    if (r.answer && text.includes(r.id)) return `names the answer "${r.id}"`;
  }
  for (const [id, shown] of Object.entries(definition.inputs)) {
    if (!shown.hidden) continue;
    const value = definition.initialConditions[id];
    if (text.includes(id)) return `names the hidden input "${id}"`;
    if (value !== undefined && text.includes(String(value))) {
      return `shows the hidden input "${id}" (${value})`;
    }
  }
  return null;
}

function workspaceProblems(
  e: Secrets & {
    presentation: (typeof PRESENTATIONS)[number];
    workspace?: WorkspaceData | undefined;
    parameters: readonly {
      id: string;
      presets: readonly { value: number }[];
      simulated?: boolean | undefined;
    }[];
    instruments: readonly { result: string }[];
    measurements: readonly { variable: string }[];
    initialConditions: Readonly<Record<string, number>>;
  },
): [(string | number)[], string][] {
  const w = e.workspace;
  if (!w) {
    return e.presentation === 'physical-3d'
      ? []
      : [[[], `a "${e.presentation}" experiment needs a workspace`]];
  }
  // Nothing could open it (open-workspace is refused there), so its setup could never be done.
  if (e.presentation === 'physical-3d') {
    return [[[], 'a "physical-3d" experiment has no workspace']];
  }
  const problems: [(string | number)[], string][] = [];
  const ids = [...w.pieces.map((p) => p.id), ...w.materials.map((m) => m.id)];
  ids.forEach((id, i) => {
    if (ids.indexOf(id) !== i) problems.push([[], `duplicate piece or material id "${id}"`]);
  });
  const parameter = (id: string) => e.parameters.find((p) => p.id === id);
  const owner = new Map<string, string>();
  w.pieces.forEach((piece, i) => {
    piece.owns.forEach((id, j) => {
      const other = owner.get(id);
      if (!parameter(id)) problems.push([['pieces', i, 'owns', j], `no parameter "${id}"`]);
      else if (other !== undefined) {
        problems.push([['pieces', i, 'owns', j], `"${id}" is already owned by "${other}"`]);
      }
      owner.set(id, other ?? piece.id);
    });
    piece.shows.forEach((b, j) => {
      const problem =
        'result' in b
          ? !e.results.some((r) => r.id === b.result) && `no result "${b.result}"`
          : 'instrument' in b
            ? !e.instruments.some((m) => m.result === b.instrument) &&
              `no instrument reads "${b.instrument}"`
            : 'input' in b
              ? !(b.input in e.inputs) && `no shown input "${b.input}"`
              : 'parameter' in b && !parameter(b.parameter) && `no parameter "${b.parameter}"`;
      const hidden =
        'result' in b
          ? secret(e, b.result)
          : 'input' in b
            ? secret(e, b.input)
            : 'variable' in b && e.results.some((r) => r.answer && r.variable === b.variable)
              ? `variable "${b.variable}" is an answer the student works out`
              : null;
      if (problem || hidden) problems.push([['pieces', i, 'shows', j], problem || hidden || '']);
    });
  });
  for (const p of e.parameters) {
    // A simulated setting (D6) is the room's, set on the tablet: no piece's control sets it.
    if (p.simulated && owner.has(p.id)) {
      problems.push([['pieces'], `simulated parameter "${p.id}" is owned by "${owner.get(p.id)}"`]);
    } else if (!p.simulated && !owner.has(p.id)) {
      problems.push([['pieces'], `parameter "${p.id}" is owned by no piece`]);
    }
  }
  // A physical lab binds pieces and materials to objects in the room (placement params, labels):
  // none may name an answer or a hidden input (placement params: checked with the content).
  for (const [kind, list] of [
    ['pieces', w.pieces],
    ['materials', w.materials],
  ] as const) {
    list.forEach(({ id }, i) => {
      const hidden = secret(e, id);
      if (hidden) problems.push([[kind, i, 'id'], hidden]);
    });
  }
  w.materials.forEach(({ sets, alsoSets }, i) => {
    const check = (set: { parameter: string; value: number }, path: (string | number)[]) => {
      const p = parameter(set.parameter);
      if (!p) problems.push([path, `no parameter "${set.parameter}"`]);
      else if (!p.presets.some((s) => s.value === set.value)) {
        problems.push([path, `${set.value} is not a preset of "${p.id}"`]);
      }
    };
    if (sets) check(sets, ['materials', i, 'sets']);
    if (alsoSets && e.presentation !== 'physical-lab') {
      problems.push([
        ['materials', i, 'alsoSets'],
        '"alsoSets" is for a "physical-lab" experiment',
      ]);
    }
    alsoSets?.forEach((set, j) => {
      check(set, ['materials', i, 'alsoSets', j]);
      if (!sets) problems.push([['materials', i, 'alsoSets'], '"alsoSets" needs "sets"']);
      const first = [sets?.parameter, ...alsoSets.slice(0, j).map((o) => o.parameter)];
      if (first.includes(set.parameter)) {
        problems.push([['materials', i, 'alsoSets', j], `"${set.parameter}" is set twice`]);
      }
    });
  });
  const steps = w.setup.map((s) => s.id);
  w.setup.forEach((s, i) => {
    if (steps.indexOf(s.id) !== i) problems.push([['setup', i, 'id'], `duplicate id "${s.id}"`]);
    if (!ids.includes(s.place)) {
      problems.push([['setup', i, 'place'], `no piece or material "${s.place}"`]);
    }
    if (!w.pieces.some((p) => p.id === s.onto)) {
      problems.push([['setup', i, 'onto'], `no piece "${s.onto}"`]);
    }
    if (s.by && e.presentation !== 'physical-lab') {
      problems.push([['setup', i, 'by'], '"by" is for a "physical-lab" experiment']);
    } else if (s.by === 'invert' && s.place !== s.onto) {
      problems.push([['setup', i, 'by'], 'an inversion turns one vessel: "place" = "onto"']);
    }
    if (s.subAssembly && e.presentation !== 'physical-lab') {
      problems.push([
        ['setup', i, 'subAssembly'],
        '"subAssembly" is for a "physical-lab" experiment',
      ]);
    }
    if (
      s.attachKind &&
      (e.presentation !== 'physical-lab' || s.by === undefined || !MOUNTING.includes(s.by))
    ) {
      problems.push([
        ['setup', i, 'attachKind'],
        '"attachKind" is for a "physical-lab" mounting step ("attach" or "hang")',
      ]);
    }
    if (s.when) {
      const p = parameter(s.when.parameter);
      if (!p) problems.push([['setup', i, 'when'], `no parameter "${s.when.parameter}"`]);
      else {
        for (const value of s.when.values) {
          if (!p.presets.some((preset) => preset.value === value)) {
            problems.push([['setup', i, 'when'], `${value} is not a preset of "${p.id}"`]);
          }
        }
      }
    }
    s.locks?.forEach((id, j) => {
      if (!parameter(id)) problems.push([['setup', i, 'locks', j], `no parameter "${id}"`]);
    });
    if (s.fit && (!(s.by === 'attach' || s.by === 'hang') || s.mount === undefined)) {
      problems.push([
        ['setup', i, 'fit'],
        '"fit" is for an "attach" or "hang" step naming its mount',
      ]);
    }
    if (s.fit) {
      const finishes = s.fit.finish.map((f) => f.id);
      finishes.forEach((id, j) => {
        if (finishes.indexOf(id) !== j) {
          problems.push([['setup', i, 'fit', 'finish', j], `duplicate finishing action "${id}"`]);
        }
      });
      if (s.fit.alsoFits.includes(s.mount ?? '')) {
        problems.push([['setup', i, 'fit', 'alsoFits'], 'its own mount is not another place']);
      }
    }
    s.after.forEach((id, j) => {
      // Only earlier steps: the order can never be circular.
      const before = w.setup.slice(0, i).find((other) => other.id === id);
      if (!before) problems.push([['setup', i, 'after', j], `no earlier step "${id}"`]);
      else if (s.phase === 'before-run' && before.phase === 'after-run') {
        problems.push([['setup', i, 'after', j], `before-run cannot wait for after-run "${id}"`]);
      }
    });
  });
  if (w.drive) {
    const { place, onto } = w.drive;
    if (e.presentation !== 'physical-lab') {
      problems.push([['drive'], '"drive" is for a "physical-lab" experiment']);
    }
    if (!ids.includes(place))
      problems.push([['drive', 'place'], `no piece or material "${place}"`]);
    if (!w.pieces.some((p) => p.id === onto))
      problems.push([['drive', 'onto'], `no piece "${onto}"`]);
  }
  problems.push(...assemblyProblems(e, w));
  return problems;
}

/** Whether a setup step gates RUN: not an adjustment (D5), not an optional extra. */
export const gatesRun = (step: Pick<SetupStep, 'by' | 'optional'>) =>
  step.by !== 'adjust' && step.optional !== true;

/**
 * The Phase N assembly data of a workspace: mounting steps' `mount`, slides, turns, adjustments,
 * optional steps (nothing waits for one that does not gate RUN) and the release that is RUN.
 */
function assemblyProblems(
  e: {
    presentation: (typeof PRESENTATIONS)[number];
    parameters: readonly { id: string; simulated?: boolean | undefined }[];
    measurements: readonly { variable: string }[];
    initialConditions: Readonly<Record<string, number>>;
  },
  w: WorkspaceData,
): [(string | number)[], string][] {
  const problems: [(string | number)[], string][] = [];
  const handSet = (id: string, path: (string | number)[]) => {
    const p = e.parameters.find((q) => q.id === id);
    if (!p) problems.push([path, `no parameter "${id}"`]);
    else if (p.simulated) problems.push([path, `"${id}" is simulated: no hand sets it`]);
  };
  w.setup.forEach((s, i) => {
    const at = (key: string): (string | number)[] => ['setup', i, key];
    const mounting = s.by !== undefined && MOUNTING.includes(s.by);
    if (s.mount !== undefined && !mounting)
      problems.push([at('mount'), '"mount" needs "attach" or "hang"']);
    if ((s.by === 'slide') !== (s.slides !== undefined)) {
      problems.push([at('slides'), 'a "slide" step names what it "slides", and only it']);
    }
    if (s.slides) handSet(s.slides.parameter, at('slides'));
    if (s.sums) {
      if (!mounting) problems.push([at('sums'), 'only fitting a piece ("attach", "hang") sums']);
      handSet(s.sums.parameter, at('sums'));
    }
    if ((s.by === 'adjust') !== (s.adjust !== undefined)) {
      problems.push([at('adjust'), 'an "adjust" step has an "adjust", and only it']);
    }
    if (s.by === 'turn') {
      const owns = w.pieces.find((p) => p.id === s.place)?.owns ?? [];
      if (s.place !== s.onto) problems.push([at('by'), 'a turn turns one piece: "place" = "onto"']);
      if (owns.length === 0) problems.push([at('by'), `"${s.place}" owns no parameter to turn`]);
    }
    const wiring = s.by !== undefined && WIRING.includes(s.by);
    if (s.optional && !mounting && !wiring) {
      problems.push([
        at('optional'),
        'only fitting or wiring a piece ("attach", "hang", "connect", "switch") is optional',
      ]);
    }
    s.after.forEach((id, j) => {
      const before = w.setup.find((other) => other.id === id);
      if (before && !gatesRun(before) && gatesRun(s)) {
        problems.push([['setup', i, 'after', j], `"${id}" never gates RUN: nothing waits for it`]);
      }
    });
  });
  const release = w.release;
  if (release) {
    if (e.presentation !== 'physical-lab') {
      problems.push([['release'], '"release" is for a "physical-lab" experiment']);
    }
    if (!w.pieces.some((p) => p.id === release.place)) {
      problems.push([['release', 'place'], `no piece "${release.place}"`]);
    } else if (
      !w.setup.some(
        (s) => s.place === release.place && s.by !== undefined && MOUNTING.includes(s.by),
      )
    ) {
      problems.push([['release', 'place'], `no step hangs or attaches "${release.place}"`]);
    }
    if (release.parameter !== undefined) handSet(release.parameter, ['release', 'parameter']);
    const variable = release.variable;
    if (variable !== undefined && !e.measurements.some((m) => m.variable === variable)) {
      problems.push([['release', 'variable'], `no measurement reads "${variable}"`]);
    }
    if (w.drive) problems.push([['release'], 'a run is a release or a drive, not both']);
  }
  const trigger = w.trigger;
  if (trigger) {
    if (e.presentation !== 'physical-lab') {
      problems.push([['trigger'], '"trigger" is for a "physical-lab" experiment']);
    }
    if (!w.pieces.some((p) => p.id === trigger.place)) {
      problems.push([['trigger', 'place'], `no piece "${trigger.place}"`]);
    }
    if (w.release || w.drive) {
      problems.push([['trigger'], 'a run is a trigger, a release or a drive: only one']);
    }
  }
  const power = w.power;
  if (power) {
    if (e.presentation !== 'physical-lab') {
      problems.push([['power'], '"power" is for a "physical-lab" experiment']);
    }
    if (
      !w.setup.some((s) => s.place === power.place && s.by !== undefined && MOUNTING.includes(s.by))
    ) {
      problems.push([['power', 'place'], `no step attaches "${power.place}"`]);
    }
    if (w.release || w.drive || w.trigger) {
      problems.push([
        ['power'],
        'a run is a power switch, a trigger, a release or a drive: only one',
      ]);
    }
  }
  problems.push(...circuitProblems(e, w, handSet));
  return problems;
}

/**
 * The Phase N circuit of a workspace (ohms-law): its board, supply and leads pieces, the supply's
 * parameter (its knob), `connect` and `switch` steps onto the board, at most one switch (RUN).
 */
function circuitProblems(
  e: {
    presentation: (typeof PRESENTATIONS)[number];
    initialConditions: Readonly<Record<string, number>>;
  },
  w: WorkspaceData,
  handSet: (id: string, path: (string | number)[]) => void,
): [(string | number)[], string][] {
  const problems: [(string | number)[], string][] = [];
  const circuit = w.circuit;
  const piece = (id: string) => w.pieces.find((p) => p.id === id);
  if (circuit) {
    if (e.presentation !== 'physical-lab') {
      problems.push([['circuit'], '"circuit" is for a "physical-lab" experiment']);
    }
    for (const key of ['board', 'supply', 'leads'] as const) {
      const id = circuit[key];
      if (id !== undefined && !piece(id)) problems.push([['circuit', key], `no piece "${id}"`]);
    }
    if ((circuit.supply === undefined) !== (circuit.volts === undefined)) {
      problems.push([['circuit'], 'a circuit names its "supply" and its "volts", or neither']);
    } else if (circuit.supply !== undefined && circuit.volts !== undefined) {
      handSet(circuit.volts, ['circuit', 'volts']);
      if (!piece(circuit.supply)?.owns.includes(circuit.volts)) {
        problems.push([['circuit', 'volts'], `"${circuit.volts}" is not owned by the supply`]);
      }
    }
  }
  const switches = w.setup.filter((s) => s.by === 'switch');
  if (switches.length > 1) problems.push([['setup'], 'one switch is RUN: not two']);
  if (switches.length > 0 && (w.release || w.drive || w.trigger || w.power)) {
    problems.push([['setup'], 'a run is a switch, a release, a trigger or a drive: only one']);
  }
  w.setup.forEach((s, i) => {
    const at = (key: string): (string | number)[] => ['setup', i, key];
    if ((s.by === 'connect') !== (s.connect !== undefined)) {
      problems.push([at('connect'), 'a "connect" step has a "connect", and only it']);
    }
    if (s.by === undefined || !WIRING.includes(s.by)) return;
    if (!circuit) problems.push([at('by'), `"${s.by}" needs the workspace's "circuit"`]);
    else if (s.onto !== circuit.board) {
      problems.push([at('onto'), `a wired piece goes onto the board "${circuit.board}"`]);
    }
    const c = s.connect;
    if (!c) return;
    const load = c.resistances !== undefined;
    if ((c.as === 'load') !== load || (c.configuration !== undefined && !load)) {
      problems.push([at('connect'), 'a "load" names its resistances (and configuration), only it']);
    }
    if (c.configuration) handSet(c.configuration.parameter, at('connect'));
    else if ((c.resistances?.length ?? 0) > 1) {
      problems.push([at('connect'), 'two resistances need a "configuration"']);
    }
    // A resistance set by the resistor plugged in, or fixed: the resistor must be of that value.
    for (const id of c.resistances ?? []) {
      if (!Object.hasOwn(e.initialConditions, id)) handSet(id, at('connect'));
    }
    if (c.of !== undefined && c.as !== 'across') {
      problems.push([at('connect'), '"of" says what an "across" piece is across']);
    }
    if (c.as === 'source' && circuit?.supply !== undefined) {
      problems.push([at('connect'), 'a "source" is for a circuit without a "supply"']);
    }
    if (c.range !== undefined) handSet(c.range, at('connect'));
  });
  return problems;
}

/**
 * Where a part of the apparatus is, for its label: `part`, a named object of the apparatus' 3D
 * model (the label follows it as it moves), or `at`, a point in the apparatus' frame (m, its
 * placement's origin and turn).
 */
const ExplainAnchorSchema = z.union([
  z.strictObject({ part: z.string().min(1) }),
  z.strictObject({ at: Vec3Schema }),
]);

/** A part of the apparatus the Explain view names: what it is and what it does here. */
const ExplainPartSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  role: z.string().min(1),
  ...localized('name', 'role'),
  anchor: ExplainAnchorSchema,
});

/** One step of the principle: what to understand, and the parts it is about (lit). */
const ExplainStepSchema = z.object({
  text: z.string().min(1),
  ...localized('text'),
  parts: z.array(IdSchema).default([]),
});

/**
 * The Explain view (and later the hub's teacher, who drives it): the experiment in one sentence,
 * the apparatus' parts with their labels, and the principle step by step (Phase X).
 */
export const ExplainSchema = z.object({
  summary: z.string().min(1),
  ...localized('summary'),
  /**
   * The close view, in the apparatus' frame (m): the camera `from` there, looking at `to` (the
   * labelled parts' middle by default). Without it the camera stands in front, holding the parts.
   */
  view: z.strictObject({ from: Vec3Schema, to: Vec3Schema.optional() }).optional(),
  parts: z.array(ExplainPartSchema).min(1),
  steps: z.array(ExplainStepSchema).min(1),
});
export type Explain = z.infer<typeof ExplainSchema>;

/** A value a worked example asks for: one of the model's predictions, as it is written. */
const ExampleFindSchema = z.strictObject({
  /** The model's prediction (a `predict` key) that is the answer. */
  theory: z.string().min(1),
  /** How it is written; by default the symbol and unit of the result compared with it. */
  symbol: z.string().min(1).optional(),
  unit: z.string().optional(),
  /** Significant figures of the answer (default 3). */
  figures: z.number().int().min(1).max(6).optional(),
});

/**
 * One step of a worked example: what the teacher says while writing it, what he writes on the
 * board (formulas, not translated), and a check of what it works out against the model (`expr`,
 * inputs by id and predictions as `@id`, equals prediction `equals`). Texts may hold `{id}` (an
 * input's value), `{@id}` (a prediction's), `{=expr}` (an expression's), each with an optional
 * `|n` for n significant figures.
 */
const ExampleStepSchema = z.object({
  say: z.string().min(1),
  ...localized('say'),
  write: z.string().min(1).optional(),
  check: z.strictObject({ expr: z.string().min(1), equals: z.string().min(1) }).optional(),
});

/**
 * A worked example the hub's teacher works on the lab's board (Phase Y-3): a question with the
 * experiment's own inputs (`set`, the rest at their defaults), what it asks for — the model's
 * predictions: the answer is the model's, never typed in — and the steps to it.
 */
export const ExampleSchema = z.object({
  id: IdSchema,
  question: z.string().min(1),
  ...localized('question'),
  set: z.record(z.string(), z.number()).default({}),
  find: z.array(ExampleFindSchema).min(1),
  steps: z.array(ExampleStepSchema).min(1),
});
export type WorkedExampleDefinition = z.infer<typeof ExampleSchema>;

const ProcedureStepSchema = z.object({
  id: IdSchema,
  instruction: z.string().min(1),
  /** The guide card's key chip (absent: from `done`) and "Why?" line (docs/guide-style.md). */
  key: GuideKeySchema.optional(),
  why: z.string().min(1).optional(),
  ...localized('instruction', 'why'),
  done: MilestoneSchema,
});

/**
 * Phase N8e: a line the experiment's step-by-step guide adds to the generic ones (set the angle on
 * its knob, read the timer, compare with theory): shown before the run (`setup`), after it
 * (`run`) or after the results are read (`results`), in the order written. Never ticked.
 */
const GuideNoteSchema = z.strictObject({
  id: IdSchema,
  phase: z.enum(['setup', 'run', 'results']),
  /**
   * What ticks it (neither: never ticked): the station's setup step `setup` done, or its checklist
   * `milestone` reached (`adjusted:<parameter>`, `completed`, `viewed`, `reset`, `recorded`: a run
   * frozen into its history, `repeated`: a later run made with other inputs than an earlier one).
   */
  setup: IdSchema.optional(),
  milestone: z.string().min(1).optional(),
  text: z.string().min(1),
  /** The guide card's key chip and "Why?" line (docs/guide-style.md). */
  key: GuideKeySchema.optional(),
  why: z.string().min(1).optional(),
  ...localized('text', 'why'),
});

/**
 * What an experiment is — never how it runs. The `model` id selects a SimulationModel in code;
 * everything a designer tunes (parameters, ranges, sampling, what to measure, which theory to
 * compare with, what to plot, the guided steps) lives here. Values are SI numbers except where
 * a parameter's `unit` says otherwise (angles are entered in degrees; chemistry uses mL and
 * mol/L); units are display labels.
 */
export const ExperimentDefinitionSchema = z
  .object({
    id: IdSchema,
    name: z.string().min(1),
    category: z.enum(LAB_TYPES),
    description: z.string().default(''),
    ...localized('name', 'description', 'note'),
    requiredEquipment: z.array(IdSchema).default([]),
    model: IdSchema,
    /** A 3D station (default), or a workspace opened from its apparatus. */
    presentation: z.enum(PRESENTATIONS).default('physical-3d'),
    /** Required unless `physical-3d`. */
    workspace: WorkspaceSchema.optional(),
    /** Player-adjustable inputs. */
    parameters: z.array(ParameterSchema).default([]),
    /** Fixed model inputs that are not exposed to the player (an apparatus may supply them). */
    initialConditions: z.record(z.string(), z.number()).default({}),
    /** Symbol and unit of initial conditions where instruments show them. */
    inputs: z.record(z.string(), InputDisplaySchema).default({}),
    simulation: z.object({
      timeStep: z.number().positive().max(1),
      maxDuration: z.number().positive(),
      sampleInterval: z.number().positive(),
    }),
    measurements: z.array(MeasurementSchema).min(1),
    results: z.array(ResultSchema).default([]),
    graphs: z.array(GraphSchema).default([]),
    /** The graph a station's results monitor draws live (default: the first). */
    monitor: IdSchema.optional(),
    /** Graphs overlaid when runs are compared: only those that mean something side by side. */
    compare: z.array(ComparisonSchema).default([]),
    /** Instruments that read results, each to a resolution set at the station. */
    instruments: z.array(InstrumentSchema).default([]),
    /** What theory and measurement mean here, printed under the results. */
    note: z.string().default(''),
    /** Guided steps shown at a station, in order; a checklist, not a gate. */
    procedure: z.array(ProcedureStepSchema).default([]),
    /** Runs fitted together in a table and a line, one way per analysis. */
    analyses: z.array(AnalysisSchema).default([]),
    /** Completed runs as points (x a parameter, y a result), from their records only. */
    scatters: z.array(ScatterSchema).default([]),
    /** How a run's swing is measured from its samples, if it swings. */
    oscillation: OscillationSchema.optional(),
    /** Its parts and principle for the Explain view (Phase X). */
    explain: ExplainSchema.optional(),
    /** Worked examples the hub's teacher works on the lab's board (Phase Y-3). */
    examples: z.array(ExampleSchema).default([]),
    /** Lines the step-by-step guide adds (Phase N8e). */
    guideNotes: z.array(GuideNoteSchema).default([]),
  })
  .superRefine((e, ctx) => {
    const unique = (ids: string[], path: string) => {
      ids.forEach((id, i) => {
        if (ids.indexOf(id) !== i) {
          ctx.addIssue({ code: 'custom', path: [path, i, 'id'], message: `duplicate id "${id}"` });
        }
      });
    };
    unique(
      e.parameters.map((p) => p.id),
      'parameters',
    );
    unique(
      e.measurements.map((m) => m.id),
      'measurements',
    );
    unique(
      e.results.map((r) => r.id),
      'results',
    );
    unique(
      e.procedure.map((s) => s.id),
      'procedure',
    );
    unique(
      e.examples.map((x) => x.id),
      'examples',
    );
    if (e.explain) {
      const parts = e.explain.parts.map((p) => p.id);
      parts.forEach((id, i) => {
        if (parts.indexOf(id) !== i) {
          ctx.addIssue({
            code: 'custom',
            path: ['explain', 'parts', i, 'id'],
            message: `duplicate id "${id}"`,
          });
        }
      });
      e.explain.steps.forEach((step, i) =>
        step.parts.forEach((id, j) => {
          if (!parts.includes(id)) {
            ctx.addIssue({
              code: 'custom',
              path: ['explain', 'steps', i, 'parts', j],
              message: `no part "${id}"`,
            });
          }
        }),
      );
    }
    const measured = new Set(['time', ...e.measurements.map((m) => m.id)]);
    e.graphs.forEach((g, i) => {
      for (const [axis, id] of [['x', g.x] as const, ...g.y.map((y) => ['y', y] as const)]) {
        if (!measured.has(id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['graphs', i, axis],
            message: `"${id}" is not "time" or a measurement`,
          });
        }
      }
    });
    if (e.monitor !== undefined && !e.graphs.some((g) => g.id === e.monitor)) {
      ctx.addIssue({ code: 'custom', path: ['monitor'], message: `no graph "${e.monitor}"` });
    }
    e.compare.forEach((c, i) => {
      const graph = e.graphs.find((g) => g.id === c.graph);
      const problem = !graph
        ? `no graph "${c.graph}"`
        : c.series !== undefined && !graph.y.includes(c.series)
          ? `graph "${c.graph}" does not plot "${c.series}"`
          : c.series === undefined && graph.y.length > 1
            ? `graph "${c.graph}" plots ${graph.y.length} series: name one as "series"`
            : null;
      if (problem) ctx.addIssue({ code: 'custom', path: ['compare', i], message: problem });
    });
    const instrumentProblem = (m: (typeof e.instruments)[number], i: number) => {
      const result = e.results.find((r) => r.id === m.result);
      const d = e.parameters.find((p) => p.id === m.resolution);
      if (!result) return `no result "${m.result}"`;
      if (e.instruments.findIndex((other) => other.result === m.result) !== i) {
        return `result "${m.result}" already has an instrument`;
      }
      if (!READING_UNITS.includes(result.unit)) {
        return `cannot read "${result.unit}": instruments read ${READING_UNITS.join(', ')}`;
      }
      if (!d) return `no parameter "${m.resolution}"`;
      if (d.unit !== result.unit) {
        return `resolution "${d.id}" is in "${d.unit}", its result in "${result.unit}"`;
      }
      if (d.min <= 0) return `resolution "${d.id}" must stay above 0, not from ${d.min}`;
      return null;
    };
    e.instruments.forEach((m, i) => {
      const problem = instrumentProblem(m, i);
      if (problem) ctx.addIssue({ code: 'custom', path: ['instruments', i], message: problem });
    });
    for (const id of Object.keys(e.inputs)) {
      if (!(id in e.initialConditions)) {
        ctx.addIssue({
          code: 'custom',
          path: ['inputs', id],
          message: `"${id}" is not an initial condition`,
        });
      }
    }
    if (e.oscillation && !measured.has(e.oscillation.measurement)) {
      ctx.addIssue({
        code: 'custom',
        path: ['oscillation', 'measurement'],
        message: `"${e.oscillation.measurement}" is not a measurement`,
      });
    }
    unique(
      e.analyses.map((a) => a.id),
      'analyses',
    );
    e.analyses.forEach((a, k) => {
      const isParameter = (id: string) => e.parameters.some((p) => p.id === id);
      const known = (id: string) =>
        e.results.some((r) => r.id === id) ||
        isParameter(id) ||
        id in e.inputs ||
        (e.oscillation !== undefined && OSCILLATION_IDS.includes(id));
      const problem = (path: (string | number)[], message: string) =>
        ctx.addIssue({ code: 'custom', path: ['analyses', k, ...path], message });
      for (const [path, id] of [
        [['x'], a.x],
        [['y'], a.y],
        ...a.columns.map((id, i) => [['columns', i], id] as const),
      ] as const) {
        if (!known(id)) problem([...path], `"${id}" is not a result, parameter, input or measure`);
        const hidden = secret(e, id);
        if (hidden) problem([...path], hidden);
      }
      a.group.forEach((id, i) => {
        if (!isParameter(id)) problem(['group', i], `"${id}" is not a parameter`);
      });
    });
    // Analyses and the swing panel are built on theory, which a hidden input withholds.
    if (!theoryShown(e) && (e.analyses.length > 0 || e.oscillation)) {
      ctx.addIssue({
        code: 'custom',
        path: ['inputs'],
        message: 'an experiment with a hidden input shows no theory: no analyses or oscillation',
      });
    }
    // An answer stays the student's: nothing shown may carry its value or its theory.
    e.results.forEach((r, i) => {
      if (!r.answer) return;
      const { proportionalTo } = r.answer;
      const problem = !e.instruments.some((m) => m.result === proportionalTo)
        ? `no instrument reads "${proportionalTo}"`
        : e.instruments.some((m) => m.result === r.id)
          ? 'an instrument would show it'
          : e.results.some((o) => o !== r && o.variable === r.variable)
            ? `another result shows its variable "${r.variable}"`
            : e.measurements.some((m) => m.variable === r.variable)
              ? `a measurement shows its variable "${r.variable}"`
              : r.theory !== undefined &&
                  (e.graphs.some((g) => g.mark === r.theory) ||
                    e.results.some((o) => o !== r && o.theory === r.theory))
                ? `its theory "${r.theory}" is shown elsewhere`
                : null;
      if (problem)
        ctx.addIssue({ code: 'custom', path: ['results', i, 'answer'], message: problem });
    });
    unique(
      e.scatters.map((s) => s.id),
      'scatters',
    );
    e.scatters.forEach((s, i) => {
      const problem = (axis: string, message: string) =>
        ctx.addIssue({ code: 'custom', path: ['scatters', i, axis], message });
      if (!e.parameters.some((p) => p.id === s.x)) problem('x', `no parameter "${s.x}"`);
      if (!e.results.some((r) => r.id === s.y)) problem('y', `no result "${s.y}"`);
      else if (secret(e, s.y)) problem('y', secret(e, s.y) ?? '');
    });
    for (const [path, message] of workspaceProblems(e)) {
      ctx.addIssue({ code: 'custom', path: ['workspace', ...path], message });
    }
    // A reading needs its instrument (Q1): a piece of a physical lab's workspace.
    for (const [list, key] of [
      [e.measurements, 'measurements'],
      [e.results, 'results'],
      [e.graphs, 'graphs'],
    ] as const) {
      list.forEach(({ instrument }, i) => {
        if (instrument === undefined) return;
        const problem =
          e.presentation !== 'physical-lab'
            ? 'an instrument piece is for a "physical-lab" experiment'
            : !e.workspace?.pieces.some((p) => p.id === instrument)
              ? `no piece "${instrument}"`
              : null;
        if (problem)
          ctx.addIssue({ code: 'custom', path: [key, i, 'instrument'], message: problem });
      });
    }
    e.procedure.forEach((s, i) => {
      const { done } = s;
      const step =
        done.kind === 'setup' ? e.workspace?.setup.find((x) => x.id === done.step) : undefined;
      if (done.kind === 'setup' && (!step || step.when)) {
        ctx.addIssue({
          code: 'custom',
          path: ['procedure', i, 'done', 'step'],
          // A step that applies to some materials only could never be ticked with the others.
          message: step ? `setup step "${done.step}" has a "when"` : `no setup step "${done.step}"`,
        });
      }
      const parameter = s.done.kind === 'adjusted' ? s.done.parameter : undefined;
      if (parameter !== undefined && !e.parameters.some((p) => p.id === parameter)) {
        ctx.addIssue({
          code: 'custom',
          path: ['procedure', i, 'done', 'parameter'],
          message: `no parameter "${parameter}"`,
        });
      }
    });
  });

export type ExperimentDefinition = z.infer<typeof ExperimentDefinitionSchema>;
export type Presentation = ExperimentDefinition['presentation'];
export type ExperimentWorkspace = NonNullable<ExperimentDefinition['workspace']>;
export type WorkspacePiece = ExperimentWorkspace['pieces'][number];
export type SetupStep = ExperimentWorkspace['setup'][number];
export type ExperimentParameter = ExperimentDefinition['parameters'][number];
export type ExperimentMilestone = ExperimentDefinition['procedure'][number]['done'];

/**
 * The name of the class a result's value falls in ("Loses water"): the first of its ascending
 * `classes` whose `max` the value does not pass, the last without one taking the rest; null
 * without classes or a value. Shown beside the number, never instead of it (but for a yes / no:
 * `isYesNo`). It classes the
 * simulated value, not a rounded display of it (screens round differently), so two values that
 * display alike either side of a boundary can be in different classes.
 */
export function resultClass(
  result: ExperimentDefinition['results'][number],
  value: number | null,
  texts: Texts = ENGLISH,
): string | null {
  // NaN is in no class: it compares false with every max.
  const named =
    value === null ? null : result.classes?.find(({ max }) => value <= (max ?? Infinity));
  return named ? texts.of(named, 'label') : null;
}

/**
 * A yes / no value: 0 or 1, no unit, its two classes parted at a half. Shown as its word alone;
 * records and CSV stay numeric.
 */
export const isYesNo = ({ unit, classes }: ExperimentDefinition['results'][number]): boolean =>
  unit === '' && classes?.length === 2 && classes[0]?.max === 0.5;

/** Whether a topic's room is open for play or planned (coming soon). */
export const TOPIC_STATUSES = ['open', 'planned'] as const;
export type TopicStatus = (typeof TOPIC_STATUSES)[number];

/**
 * A topic of a subject (kinematics in physics): how experiments are grouped for learning, apart
 * from the rooms and stations where they are played. Every experiment is in at least one, of its
 * own subject (`category`); a topic lists only experiments that exist. Topics without `status`
 * count as `open` (chemistry and biology unchanged); open physics topics may name their `room`.
 */
export const TopicDefinitionSchema = z.object({
  id: IdSchema,
  subject: z.enum(LAB_TYPES),
  name: z.string().min(1),
  ...localized('name'),
  experiments: z.array(IdSchema).min(1),
  status: z.enum(TOPIC_STATUSES).optional(),
  room: IdSchema.optional(),
});

export type TopicDefinition = z.infer<typeof TopicDefinitionSchema>;

/** A topic's status: `open` when omitted (default). */
export const topicStatus = (topic: Pick<TopicDefinition, 'status'>): TopicStatus =>
  topic.status ?? 'open';

/** Minimal topic shape accepted by `experimentStatusIn` (accepts readonly experiment lists). */
export interface TopicLike {
  readonly experiments: readonly string[];
  readonly status?: TopicStatus | undefined;
}

/**
 * Whether an experiment is playable (`open`) or parked (`planned`) from `topics`: playable when
 * ANY topic listing it is open (topics without `status` count as open). Experiments listed by no
 * topic count as `open` (standalone fixtures).
 */
export function experimentStatusIn(
  topics: readonly TopicLike[],
  experimentId: string,
): TopicStatus {
  const matching = topics.filter((t) => t.experiments.includes(experimentId));
  if (matching.length === 0) return 'open';
  return matching.some((t) => topicStatus(t) === 'open') ? 'open' : 'planned';
}

/** The results a student is shown: every one but the answers they work out (`answer`). */
export const shownResults = (definition: ExperimentDefinition) =>
  definition.results.filter((r) => !r.answer);

/**
 * Whether a student may see the model's theory (results' theory, graph marks, analyses): not
 * where an input is `hidden`, since every theory is computed from all the inputs, the hidden one
 * included (the titration's V_eq = c_a·V_a/c_b gives c_a back exactly).
 */
export const theoryShown = (definition: Pick<ExperimentDefinition, 'inputs'>) =>
  !Object.values(definition.inputs).some((shown) => shown.hidden);

/** The non-parameter inputs a student is shown, [id, display]: every one but the `hidden`. */
export const shownInputs = (definition: ExperimentDefinition) =>
  Object.entries(definition.inputs).filter(([, shown]) => !shown.hidden);
