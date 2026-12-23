import { type AttachKind, MOUNTING, type SetupStep } from '../../simulation/experiment';
import type { FinishAction } from './fitting';

/**
 * Data-driven assembly ordering and attach-kind inference (one rule for all experiments).
 *
 * Sub-assemblies first: steps marked `subAssembly: true` (small parts — levelling feet, clamps,
 * chucks, pulleys, magnets, rings, holders) are guided and ordered ahead of big-part joins, while
 * always honouring `after` prerequisites first (including when a required step waits on an
 * optional piece, such as projectile-motion's tape zero waiting on the tape).
 */

/** Transitive `after` prerequisites of `step` (earlier steps in `steps`), earliest first. */
function earliestUndonePrerequisite(
  steps: readonly SetupStep[],
  step: SetupStep,
  done: (id: string) => boolean,
): SetupStep {
  if (step.after.length === 0) return step;
  const needed = new Set<string>(step.after);
  const index = steps.indexOf(step);
  for (let i = (index >= 0 ? index : steps.length) - 1; i >= 0; i--) {
    const s = steps[i];
    if (s && needed.has(s.id)) {
      for (const dep of s.after) needed.add(dep);
    }
  }
  const waiting = steps.find((s) => needed.has(s.id) && !done(s.id));
  return waiting ?? step;
}

/**
 * The single next setup step to guide in the assembly view ("Next"):
 * 1. The earliest undone required before-run `subAssembly` step (or its earliest undone `after`
 *    prerequisite).
 * 2. Otherwise the earliest undone required before-run step (or its earliest undone `after`
 *    prerequisite).
 * Returns null when every required before-run step is done.
 */
export function nextSetupStep(
  steps: readonly SetupStep[],
  done: (id: string) => boolean,
): SetupStep | null {
  for (const step of steps) {
    if (
      step.subAssembly !== true ||
      step.optional === true ||
      step.phase === 'after-run' ||
      done(step.id)
    ) {
      continue;
    }
    return earliestUndonePrerequisite(steps, step, done);
  }
  for (const step of steps) {
    if (step.optional === true || step.phase === 'after-run' || done(step.id)) continue;
    return earliestUndonePrerequisite(steps, step, done);
  }
  return null;
}

/** Set of step ids belonging to sub-assemblies or their transitive `after` prerequisites. */
function subAssemblyIds(steps: readonly SetupStep[]): Set<string> {
  const ids = new Set<string>();
  for (const step of steps) {
    if (step.subAssembly === true && step.optional !== true && step.phase !== 'after-run') {
      ids.add(step.id);
    }
  }
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if (s && ids.has(s.id)) {
      for (const dep of s.after) ids.add(dep);
    }
  }
  return ids;
}

/**
 * Orders assembly steps so sub-assemblies (and any `after` prerequisites they need) come before
 * big-part joins, preserving relative and topological order within each group.
 */
export function orderAssemblySteps<T extends { readonly step: SetupStep }>(
  items: readonly T[],
): T[] {
  const sub = subAssemblyIds(items.map((item) => item.step));
  if (sub.size === 0) return [...items];
  const first: T[] = [];
  const rest: T[] = [];
  for (const item of items) {
    if (sub.has(item.step.id)) first.push(item);
    else rest.push(item);
  }
  return [...first, ...rest];
}

/**
 * Verifies that after applying the shared sub-assembly ordering rule, every required `subAssembly`
 * mounting step appears before every non-`subAssembly` mounting step that is not a prerequisite of
 * a sub-assembly.
 */
export function subAssembliesBeforeBigJoins(steps: readonly SetupStep[]): boolean {
  const ordered = orderAssemblySteps(steps.map((step) => ({ step }))).map((x) => x.step);
  const sub = subAssemblyIds(steps);
  let seenBigJoin = false;
  for (const step of ordered) {
    if (step.optional === true || step.phase === 'after-run') continue;
    if (step.by === undefined || !MOUNTING.includes(step.by)) continue;
    if (sub.has(step.id)) {
      if (seenBigJoin) return false;
    } else {
      seenBigJoin = true;
    }
  }
  return true;
}

const SCREW_HINT = /(?:^|[-_])(foot|nut|screw)(?:$|[-_])/i;
const CLIP_HINT = /(?:^|[-_])(clamp|clip|gate|probe|chuck|vane|sensor|stop)(?:$|[-_])/i;
const INSERT_HINT =
  /(?:^|[-_])(plug|socket|hose|tube|piston|lead|coil|magnet|lens|slits?|syringe|fork|heater|thermometer)(?:$|[-_])/i;

/** Data-driven attach kind for a mounting step: explicit `attachKind`, else derived from step data. */
export function inferAttachKind(step: SetupStep): AttachKind {
  if (step.attachKind) return step.attachKind;
  if (step.by === 'hang') return 'hang';
  if (step.fit?.orient === 'keyed') return 'insert';
  const token = `${step.id} ${step.mount ?? ''} ${step.place}`;
  if (SCREW_HINT.test(token)) return 'screw';
  if (CLIP_HINT.test(token)) return 'clip';
  if (INSERT_HINT.test(token)) return 'insert';
  return 'place';
}

/** Maps a fitted piece's finishing action kind to the hand animation's attach kind. */
export function attachKindForFinish(kind: FinishAction['kind']): AttachKind {
  switch (kind) {
    case 'screw':
      return 'screw';
    case 'plug':
      return 'insert';
    case 'clamp':
      return 'clip';
  }
}
