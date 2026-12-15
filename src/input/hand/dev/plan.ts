import { rng } from '@/biology/genetics/stats';
import {
  IDLE_LABELS,
  MOTION_TASK_LABELS,
  POSE_LABELS,
  PROTOCOL_1,
  type IdleLabel,
  type MotionLabel,
  type PoseLabel,
} from '../gestureProtocol';

/** One take the protocol asks for. */
export type PlanItem = { hand: 'main' | 'other'; durationMs: number; cueMs: number | null } & (
  | { task: 'pose'; label: PoseLabel }
  | { task: 'motion'; label: Exclude<MotionLabel, 'none'> }
  | { task: 'idle'; label: IdleLabel }
);

/** Without the takes the file already has ("pose/pinch/main" each), after a page reload. */
export function remainingPlan(plan: PlanItem[], done: string[]): PlanItem[] {
  const left = [...done];
  return plan.filter((item) => {
    const i = left.indexOf(`${item.task}/${item.label}/${item.hand}`);
    if (i < 0) return true;
    left.splice(i, 1);
    return false;
  });
}

/** Every take of one session in recording order; the motions are shuffled the same way each time. */
export function buildPlan(): PlanItem[] {
  const { pose, motion, idle } = PROTOCOL_1;
  const hands = (main: number, other: number) => [
    ...Array<'main'>(main).fill('main'),
    ...Array<'other'>(other).fill('other'),
  ];
  const poses = POSE_LABELS.flatMap((label) =>
    hands(pose.mainHandRepetitions, pose.otherHandRepetitions).map((hand): PlanItem => ({
      task: 'pose',
      label,
      hand,
      durationMs: pose.durationMs,
      cueMs: null,
    })),
  );
  const motions = MOTION_TASK_LABELS.flatMap((label) =>
    hands(motion.mainHandRepetitions, motion.otherHandRepetitions).map((hand): PlanItem => ({
      task: 'motion',
      label,
      hand,
      durationMs: motion.durationMs,
      cueMs: motion.cueMs,
    })),
  );
  const random = rng(1);
  for (let i = motions.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = motions[i];
    const b = motions[j];
    if (a && b) [motions[i], motions[j]] = [b, a];
  }
  const idles = IDLE_LABELS.flatMap((label) =>
    Array.from({ length: idle.repetitions }, (): PlanItem => ({
      task: 'idle',
      label,
      hand: 'main',
      durationMs: idle.durationMs,
      cueMs: null,
    })),
  );
  return [...poses, ...motions, ...idles];
}
