import { z } from 'zod';
import { openTopic } from '@/app/topics';
import { useSimStore } from '@/app/sim/simStore';
import { inputsOf } from '@/modules/binding';
import { closeModule, useModuleStore } from '@/modules/moduleStore';
import { hasModule } from '@/modules/registry';
import { hasScene, lessonOf, lessonSims } from '@/physics/registry';
import { restartUndo } from './undo';

/**
 * `.stemsim` project file: which topic is open and the user's inputs (physics parameters
 * with their sources, or a module's inputs). Results are never stored — they are
 * recomputed by the engine when the file is opened.
 */
export const STEMSIM_FORMAT = 'stemsim';
export const STEMSIM_VERSION = 1;

const ParamSourceSchema = z.enum(['problem', 'default', 'user']);

export const SnapshotSchema = z.object({
  format: z.literal(STEMSIM_FORMAT),
  version: z.literal(STEMSIM_VERSION),
  app: z.string(),
  savedAt: z.string(),
  topicId: z.string().min(1),
  /** The lesson whose row of simulations it was opened from, when not its own (#454). */
  lesson: z.string().optional(),
  physics: z
    .object({
      params: z.record(z.string(), z.number()),
      sources: z.record(z.string(), ParamSourceSchema),
      problem: z.object({ text: z.string(), questions: z.array(z.string()) }).nullable(),
    })
    .optional(),
  module: z.object({ state: z.record(z.string(), z.unknown()) }).optional(),
});

export type Snapshot = z.infer<typeof SnapshotSchema>;

/** Id of the open topic (module or physics scene), or null. */
export function activeTopicId(): string | null {
  return useModuleStore.getState().active?.id ?? useSimStore.getState().scene?.id ?? null;
}

export function takeSnapshot(): Snapshot | null {
  const base = {
    format: STEMSIM_FORMAT,
    version: STEMSIM_VERSION,
    app: `SimLab ${__APP_VERSION__}`,
    savedAt: new Date().toISOString(),
  } as const;
  const mod = useModuleStore.getState().active;
  if (mod) {
    return { ...base, topicId: mod.id, module: { state: inputsOf(mod.view) } };
  }
  const s = useSimStore.getState();
  if (!s.scene) return null;
  return {
    ...base,
    topicId: s.scene.id,
    ...(s.lesson && s.lesson !== lessonOf(s.scene.id) ? { lesson: s.lesson } : {}),
    physics: { params: { ...s.params }, sources: { ...s.sources }, problem: s.problem },
  };
}

export type ParseResult =
  { ok: true; snapshot: Snapshot } | { ok: false; error: 'json' | 'format' | 'topic' };

export function parseSnapshot(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'json' };
  }
  const r = SnapshotSchema.safeParse(raw);
  if (!r.success) return { ok: false, error: 'format' };
  const id = r.data.topicId;
  if (!hasModule(id) && !hasScene(id)) return { ok: false, error: 'topic' };
  return { ok: true, snapshot: r.data };
}

export function serializeSnapshot(s: Snapshot): string {
  return `${JSON.stringify(s, null, 2)}\n`;
}

const nextRender = () =>
  new Promise<void>((resolve) => {
    // Let the stage mount (its effects may set topic defaults) before restoring inputs.
    setTimeout(resolve, 60);
  });

/**
 * Opens the topic of a snapshot in the lab, exactly as choosing it would (the AI Teacher page,
 * Science Studio or the launch page give way to it), and restores its inputs.
 */
export async function restoreSnapshot(s: Snapshot): Promise<void> {
  if (hasModule(s.topicId)) {
    // Also over the same lesson this is a new opening: its own history row, its own undo steps.
    closeModule();
    await openTopic(s.topicId);
    await nextRender();
    const active = useModuleStore.getState().active;
    // Another lesson was opened meanwhile: these inputs are not its own.
    if (active?.id !== s.topicId) return;
    const { view } = active;
    // The saved moment (or, from a file without one, the lesson's own), not the opening run.
    view.clock?.rest();
    if (s.module && view.state) view.state.set(s.module.state);
    restartUndo();
    return;
  }
  const { lesson } = s;
  await openTopic(s.topicId, {
    ...(lesson && lessonSims(lesson).some((x) => x.id === s.topicId) ? { lesson } : {}),
    ...(s.physics
      ? {
          params: s.physics.params,
          sources: s.physics.sources,
          ...(s.physics.problem ? { problem: s.physics.problem } : {}),
        }
      : {}),
  });
}
