import { z } from 'zod';
import { localized } from '../../core/i18n';
import { IdSchema } from '../../core/schema';
import { GuideKeySchema } from '../../simulation/experiment';

/** A step object: `<placement>` of the task's room, or `<room>/<placement>` of another room. */
export const TaskObjectSchema = z
  .string()
  .regex(
    /^(?:[a-z0-9]+(?:[-.][a-z0-9]+)*\/)?[a-z0-9]+(?:[-.][a-z0-9]+)*$/,
    'must be a placement id, or "<room>/<placement>"',
  );

/** A step object's entity id, `<room>/<placement>`: in the task's room unless it names another. */
export const taskObjectEntity = (taskRoom: string, object: string): string =>
  object.includes('/') ? object : `${taskRoom}/${object}`;

/**
 * A guided task (Phase A contract A3): data that leads the player, step by step, to objects of one
 * lab — a path on the floor and an outline on the step's objects — and notices when each step is
 * done. It shows the way; it decides nothing: every action is still the rules' (stations,
 * interaction), and a step is done only by what the world reports.
 *
 * Step objects are placements (several: any of them, the path leads to the nearest): a placement
 * id of the task's room, or `<room>/<placement>` for one in another room of the same lab (the
 * world scene the task's room is in: the pendulum's corner leading to the hall's cabinets). A step
 * is done when (`done.kind`):
 * - `grabbed`, `set-down`, `inspected`: one of its objects is taken up, set down, inspected;
 * - `state`: one of its objects' entity state `key` becomes `value` (a cabinet open, lights off);
 * - `setup`: the station's setup step `step` is done (its own rules decided it);
 * - `completed`: the station's run completes; `viewed`: its results are read;
 * - `milestone`: the station reaches a checklist milestone (a setting chosen).
 * State-like steps already true when they are reached are passed at once. An `optional` step is
 * passed too once what the first required step after it asks is done.
 */
const StateValue = z.union([z.boolean(), z.number(), z.string()]);

const DoneSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('grabbed') }),
  z.object({ kind: z.literal('set-down') }),
  z.object({ kind: z.literal('inspected') }),
  z.object({ kind: z.literal('state'), key: z.string().min(1), value: StateValue }),
  /** One of the station's setup steps done: `step`, or any of `or` (a step per material chosen). */
  z.object({
    kind: z.literal('setup'),
    station: IdSchema,
    step: IdSchema,
    or: z.array(IdSchema).min(1).optional(),
  }),
  z.object({ kind: z.literal('completed'), station: IdSchema }),
  z.object({ kind: z.literal('viewed'), station: IdSchema }),
  /** The station reached checklist milestone `milestone` (a setting chosen: `adjusted:<id>`). */
  z.object({ kind: z.literal('milestone'), station: IdSchema, milestone: z.string().min(1) }),
]);

export const TaskStepSchema = z.object({
  id: IdSchema,
  instruction: z.string().min(1),
  /** The guide card's key chip and "Why?" line (docs/guide-style.md), when the step has them. */
  key: GuideKeySchema.optional(),
  why: z.string().min(1).optional(),
  ...localized('instruction', 'why'),
  /** Placements (`TaskObjectSchema`): where the path leads, what is outlined. */
  objects: z.array(TaskObjectSchema).min(1),
  done: DoneSchema,
  /**
   * May be skipped ("Optional — can be skipped"): it never holds the task — what the first
   * required step after it asks, done first, passes it (`TaskSystem`).
   */
  optional: z.boolean().optional(),
});
export type TaskStep = z.infer<typeof TaskStepSchema>;

export const TaskDefinitionSchema = z
  .object({
    id: IdSchema,
    /** The lab room the task is offered in (its panel shows there). */
    room: IdSchema,
    title: z.string().min(1),
    description: z.string().default(''),
    ...localized('title', 'description'),
    steps: z.array(TaskStepSchema).min(1),
    /**
     * false: not in its room's task list — a guide the wall screen generates from an experiment
     * (Phase N2) is started from the screen; followed, it shows like any task.
     */
    listed: z.boolean().optional(),
  })
  .superRefine(({ steps }, ctx) => {
    steps.forEach(({ id }, i) => {
      if (steps.findIndex((s) => s.id === id) !== i) {
        ctx.addIssue({ code: 'custom', path: ['steps', i, 'id'], message: 'duplicate step' });
      }
    });
  });
export type TaskDefinition = z.infer<typeof TaskDefinitionSchema>;
