import { z } from 'zod';
import {
  IDLE_LABELS,
  MAX_FRAMES,
  MEDIAPIPE_VERSION,
  MOTION_LABELS,
  POSE_LABELS,
  PROTOCOL_1,
} from '../gestureProtocol';

const LONGEST_TAKE_MS = Math.max(
  PROTOCOL_1.pose.durationMs,
  PROTOCOL_1.motion.durationMs,
  PROTOCOL_1.idle.durationMs,
);

const finiteNumber = z.number();
const integer = finiteNumber.int();
const pointArray = (length: number) => z.array(finiteNumber).length(length);

export const SESSION_HEADER_SCHEMA = z
  .object({
    kind: z.literal('session'),
    format: z.literal('simlab-gestures'),
    version: z.literal(1),
    protocol: z.literal(1),
    participant: z.string().regex(/^P[1-9]$/),
    session: z.number().int().min(1).max(3),
    lighting: z.enum(['bright', 'normal', 'dim']),
    mainHand: z.enum(['left', 'right']),
    mediapipe: z.literal(MEDIAPIPE_VERSION),
    poseLabels: z
      .array(z.enum(POSE_LABELS))
      .length(POSE_LABELS.length)
      .refine((labels) => labels.every((label, index) => label === POSE_LABELS[index])),
    motionLabels: z
      .array(z.enum(MOTION_LABELS))
      .length(MOTION_LABELS.length)
      .refine((labels) => labels.every((label, index) => label === MOTION_LABELS[index])),
    consent: z.literal(true),
  })
  .strict();

export const FRAME_SCHEMA = z
  .object({
    t: integer,
    h: z
      .object({
        s: z.enum(['L', 'R']),
        w: pointArray(63),
        i: pointArray(63),
      })
      .strict()
      .nullable(),
    a: z
      .object({
        p: pointArray(18),
        v: pointArray(6),
      })
      .strict()
      .nullable(),
  })
  .strict();

export const TAKE_SCHEMA = z
  .object({
    kind: z.literal('take'),
    n: integer.min(1),
    task: z.enum(['pose', 'motion', 'idle']),
    label: z.enum([...POSE_LABELS, ...MOTION_LABELS, ...IDLE_LABELS]),
    hand: z.enum(['main', 'other']),
    durationMs: integer.min(1),
    cueMs: integer.nullable(),
    hz: integer.min(0),
    aspect: finiteNumber.positive(),
    latencyMs: integer.min(0),
    frames: z.array(FRAME_SCHEMA).max(MAX_FRAMES),
  })
  .strict()
  .superRefine((take, context) => {
    const allowedLabels: readonly string[] =
      take.task === 'pose' ? POSE_LABELS : take.task === 'motion' ? MOTION_LABELS : IDLE_LABELS;
    if (!allowedLabels.includes(take.label)) {
      context.addIssue({
        code: 'custom',
        path: ['label'],
        message: 'Label does not belong to the task.',
      });
    }
    if (take.durationMs > LONGEST_TAKE_MS) {
      context.addIssue({
        code: 'custom',
        path: ['durationMs'],
        message: 'Take is longer than the protocol allows.',
      });
    }
    if (take.cueMs !== null && (take.cueMs < 0 || take.cueMs >= take.durationMs)) {
      context.addIssue({ code: 'custom', path: ['cueMs'], message: 'Cue is outside the take.' });
    }
    // Kept frames have t0 <= sentAt < t0 + durationMs and t = round(sentAt - t0), so t may equal durationMs.
    take.frames.forEach((frame, index) => {
      if (frame.t < 0 || frame.t > take.durationMs) {
        context.addIssue({
          code: 'custom',
          path: ['frames', index, 't'],
          message: 'Frame time is outside the take.',
        });
      }
    });
  });

export const DISCARD_SCHEMA = z
  .object({
    kind: z.literal('discard'),
    n: integer.min(1),
  })
  .strict();

export const GESTURE_LINE_SCHEMA = z.discriminatedUnion('kind', [
  SESSION_HEADER_SCHEMA,
  TAKE_SCHEMA,
  DISCARD_SCHEMA,
]);

export type SessionHeader = z.infer<typeof SESSION_HEADER_SCHEMA>;
export type GestureFrame = z.infer<typeof FRAME_SCHEMA>;
export type TakeLine = z.infer<typeof TAKE_SCHEMA>;
export type DiscardLine = z.infer<typeof DISCARD_SCHEMA>;
export type GestureLine = z.infer<typeof GESTURE_LINE_SCHEMA>;

export function validateLine(json: unknown): json is GestureLine {
  return GESTURE_LINE_SCHEMA.safeParse(json).success;
}
