// A new or renamed pose label also requires HandPose in types.ts, POSE_KEY, hand.pose.* i18n keys, and classifyHand output to change.

export const POSE_LABELS = ['pinch', 'grab', 'point', 'open', 'none'] as const;
export type PoseLabel = (typeof POSE_LABELS)[number];

export const MOTION_LABELS = ['push', 'pull', 'swipeLeft', 'swipeRight', 'raise', 'none'] as const;
export type MotionLabel = (typeof MOTION_LABELS)[number];

export const MOTION_TASK_LABELS = ['push', 'pull', 'swipeLeft', 'swipeRight', 'raise'] as const;

export const IDLE_LABELS = ['idle.talk', 'idle.desk', 'idle.free', 'idle.use'] as const;
export type IdleLabel = (typeof IDLE_LABELS)[number];

export const PROTOCOL_1 = {
  pose: {
    durationMs: 8000,
    repetitions: 3,
    mainHandRepetitions: 2,
    otherHandRepetitions: 1,
  },
  motion: {
    durationMs: 3000,
    repetitions: 10,
    mainHandRepetitions: 8,
    otherHandRepetitions: 2,
    cueMs: 1200,
  },
  idle: {
    durationMs: 15000,
    repetitions: 4,
  },
} as const;

export const MEDIAPIPE_VERSION = '1.2.3';
export const MAX_FRAMES = 1000;
export const MAX_BODY = 2 * 1024 * 1024;
