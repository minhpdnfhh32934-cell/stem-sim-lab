import { z } from 'zod';
import { localized } from '../../core/i18n';
import { IdSchema } from '../../core/schema';

/** First-person hand animations a step can show (presentation only, see the renderer). */
export const HAND_MOTIONS = [
  'wet',
  'soap',
  'rub-palms',
  'rub-backs',
  'rub-fingers',
  'rub-thumbs',
  'rinse',
  'dry',
  'sanitize',
] as const;
export type HandMotion = (typeof HAND_MOTIONS)[number];

const StateValue = z.union([z.boolean(), z.number(), z.string()]);

/** Holds while some loaded entity of `item` has entity state `key` = `value` (unset = false). */
const ConditionSchema = z.object({ item: IdSchema, key: z.string().min(1), value: StateValue });

/** A condition a step needs; `action` on its item meets it (what a run performs when it must). */
const NeedSchema = ConditionSchema.extend({ action: IdSchema.optional() });

const stepBase = {
  id: IdSchema,
  stage: IdSchema,
  /**
   * Shown while it is done, as the objective, and as the reason when an action comes too early
   * (a step of a run: the run's own instruction instead, until its press).
   */
  instruction: z.string().min(1),
  ...localized('instruction'),
  hands: z.enum(HAND_MOTIONS).optional(),
};

/**
 * One step, done in order. Three ways to complete it:
 * - `wear`: the player is wearing `item` (put on from a wardrobe or dispenser);
 * - `state`: a world condition holds, e.g. the faucet is running;
 * - `perform`: the player performs `action` on an `item` (optionally for `durationS` seconds of
 *   continued attention, and only while every `requires` condition holds).
 * A `state` step's `action` is what a run performs on the condition's item.
 */
export const ProcedureStepSchema = z.discriminatedUnion('kind', [
  z.object({
    ...stepBase,
    kind: z.literal('wear'),
    item: IdSchema,
    requires: z.array(NeedSchema).default([]),
  }),
  z.object({
    ...stepBase,
    kind: z.literal('state'),
    condition: ConditionSchema,
    action: IdSchema.optional(),
  }),
  z.object({
    ...stepBase,
    kind: z.literal('perform'),
    item: IdSchema,
    action: IdSchema,
    durationS: z.number().min(0).max(60).default(0),
    requires: z
      .array(NeedSchema.extend({ message: z.string().min(1), ...localized('message') }))
      .default([]),
  }),
]);

/**
 * Steps one press does alone, from `from` to `to` in their order: the player acts them out, each
 * shown with its own line. Pressed on any of the steps' items, or on those of `at`.
 */
const RunSchema = z.object({
  id: IdSchema,
  /** What the press does, as the prompt says it. */
  label: z.string().min(1),
  /** The objective until it is pressed: where, and that one press does it. */
  instruction: z.string().min(1),
  ...localized('label', 'instruction'),
  from: IdSchema,
  to: IdSchema,
  /** Items that start it too (the wardrobe the equipment is in). */
  at: z.array(IdSchema).default([]),
  /** How many times faster than by hand its motions and timed steps go. */
  pace: z.number().min(0.5).max(3).default(1),
});

/**
 * An ordered procedure done in one scene that unlocks an entrance (e.g. cleanroom entry). It is
 * an educational, simplified sequence — not a verified real-world protocol.
 */
export const ProcedureDefinitionSchema = z
  .object({
    id: IdSchema,
    name: z.string().min(1),
    description: z.string().default(''),
    ...localized('name', 'description'),
    scene: IdSchema,
    /** Entity id `<room>/<placement>` of the door that opens only when the procedure is done. */
    entrance: z.string().min(1),
    /**
     * Doors out of the preparation area (entity ids): refused while any PPE is worn, and going
     * through one resets the procedure, so the next entry needs the whole preparation again.
     */
    exits: z.array(z.string().min(1)).default([]),
    stages: z
      .array(z.object({ id: IdSchema, label: z.string().min(1), ...localized('label') }))
      .min(1),
    /** Must still be worn when entering (taking it off again blocks the door). */
    requiredEquipment: z.array(IdSchema).default([]),
    steps: z.array(ProcedureStepSchema).min(1),
    runs: z.array(RunSchema).default([]),
  })
  .superRefine((p, ctx) => {
    const ids = new Set<string>();
    const stages = new Set(p.stages.map((s) => s.id));
    p.steps.forEach((step, i) => {
      if (ids.has(step.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['steps', i, 'id'],
          message: `duplicate step id "${step.id}"`,
        });
      }
      ids.add(step.id);
      if (!stages.has(step.stage)) {
        ctx.addIssue({
          code: 'custom',
          path: ['steps', i, 'stage'],
          message: `unknown stage "${step.stage}"`,
        });
      }
    });
    let free = 0; // the first step no run before it does
    p.runs.forEach((run, i) => {
      const issue = (message: string) =>
        ctx.addIssue({ code: 'custom', path: ['runs', i], message });
      const [first, last] = runRange(p, run);
      if (first < 0 || last < first) {
        issue(`no steps from "${run.from}" to "${run.to}"`);
        return;
      }
      if (first < free) issue(`step "${run.from}" belongs to an earlier run`);
      free = last + 1;
      for (const step of p.steps.slice(first, free)) {
        const acts =
          step.kind === 'state' ? step.action : step.requires.every((r) => r.action !== undefined);
        if (!acts) issue(`step "${step.id}" does not say which action a run performs`);
      }
    });
  });

export type ProcedureDefinition = z.infer<typeof ProcedureDefinitionSchema>;
export type ProcedureStep = ProcedureDefinition['steps'][number];
export type ProcedureRun = ProcedureDefinition['runs'][number];
export type StateCondition = z.infer<typeof ConditionSchema>;

/** The first and last step (indexes) of a run; −1 for one that is no step. */
export function runRange(
  p: { readonly steps: readonly { readonly id: string }[] },
  run: { readonly from: string; readonly to: string },
): readonly [number, number] {
  const at = (id: string) => p.steps.findIndex((s) => s.id === id);
  return [at(run.from), at(run.to)];
}

/** The item a step is done with: what is worn, whose state counts, or what is used. */
export function stepItem(step: ProcedureStep): string {
  return step.kind === 'state' ? step.condition.item : step.item;
}
