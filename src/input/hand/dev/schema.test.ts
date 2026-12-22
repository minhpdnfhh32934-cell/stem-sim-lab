import { describe, expect, it } from 'vitest';
import {
  IDLE_LABELS,
  MAX_BODY,
  MAX_FRAMES,
  MOTION_LABELS,
  POSE_LABELS,
  PROTOCOL_1,
} from '../gestureProtocol';
import { validateLine } from './schema';

function sessionHeader(): Record<string, unknown> {
  return {
    kind: 'session',
    format: 'simlab-gestures',
    version: 1,
    protocol: 1,
    participant: 'P1',
    session: 1,
    lighting: 'normal',
    mainHand: 'right',
    mediapipe: '1.2.3',
    poseLabels: [...POSE_LABELS],
    motionLabels: [...MOTION_LABELS],
    consent: true,
  };
}

function frame(): Record<string, unknown> {
  return {
    t: 0,
    h: { s: 'R', w: Array<number>(63).fill(0), i: Array<number>(63).fill(0) },
    a: { p: Array<number>(18).fill(0), v: Array<number>(6).fill(1) },
  };
}

function take(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: 'take',
    n: 1,
    task: 'pose',
    label: 'open',
    hand: 'main',
    durationMs: PROTOCOL_1.pose.durationMs,
    cueMs: null,
    hz: 1,
    aspect: 16 / 9,
    latencyMs: 10,
    frames: [frame()],
    ...overrides,
  };
}

describe('validateLine', () => {
  it('accepts strict session, take, and discard lines', () => {
    expect(validateLine(sessionHeader())).toBe(true);
    expect(validateLine(take())).toBe(true);
    expect(validateLine({ kind: 'discard', n: 1 })).toBe(true);
  });

  it('rejects extra keys and invalid participant paths', () => {
    expect(validateLine({ ...sessionHeader(), name: 'Nguyen' })).toBe(false);
    expect(validateLine({ ...sessionHeader(), participant: 'Nguyen' })).toBe(false);
    expect(validateLine({ ...sessionHeader(), participant: '../P1' })).toBe(false);
  });

  it('rejects wrong array lengths, non-finite values, and missing fields', () => {
    const shortHand = frame();
    (shortHand.h as { w: number[] }).w = Array<number>(62).fill(0);
    expect(validateLine(take({ frames: [shortHand] }))).toBe(false);

    const nonFinite = frame();
    (nonFinite.h as { i: number[] }).i[0] = Number.NaN;
    expect(validateLine(take({ frames: [nonFinite] }))).toBe(false);
    expect(validateLine(take({ aspect: undefined }))).toBe(false);
  });

  it('rejects more than MAX_FRAMES', () => {
    const frames = Array.from({ length: MAX_FRAMES + 1 }, frame);
    expect(validateLine(take({ frames }))).toBe(false);
  });

  it('accepts the worst case: 30 Hz x the longest take x 1.1, longest printed numbers', () => {
    const tasks = ['pose', 'motion', 'idle'] as const;
    const longestTask = tasks.reduce((a, b) =>
      PROTOCOL_1[b].durationMs > PROTOCOL_1[a].durationMs ? b : a,
    );
    const longestMs = PROTOCOL_1[longestTask].durationMs;
    const longestLabel = { pose: POSE_LABELS, motion: MOTION_LABELS, idle: IDLE_LABELS }[
      longestTask
    ][0];
    // 30 * 15000 * 1.1 / 1000 = 495 frames.
    const count = Math.ceil((30 * longestMs * 1.1) / 1000);
    // -1.7976931348623157e+308: 24 characters, the longest a finite JSON number prints.
    const widest = -Number.MAX_VALUE;
    const worstFrame = {
      t: longestMs,
      h: {
        s: 'R',
        w: Array<number>(63).fill(widest),
        i: Array<number>(63).fill(widest),
      },
      a: {
        p: Array<number>(18).fill(widest),
        v: Array<number>(6).fill(widest),
      },
    };
    const candidate = take({
      n: Number.MAX_SAFE_INTEGER,
      task: longestTask,
      label: longestLabel,
      durationMs: longestMs,
      cueMs: longestMs - 1,
      hz: Number.MAX_SAFE_INTEGER,
      frames: Array.from({ length: count }, () => worstFrame),
      aspect: Number.MAX_VALUE,
      latencyMs: Number.MAX_SAFE_INTEGER,
    });
    expect(count).toBeLessThanOrEqual(MAX_FRAMES);
    expect(validateLine(candidate)).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(candidate)).length).toBeLessThan(MAX_BODY);
  });

  it('rejects unknown keys at every level', () => {
    expect(validateLine(take({ deviceId: 'cam-1' }))).toBe(false);
    expect(validateLine({ kind: 'discard', n: 1, name: 'Nguyen' })).toBe(false);

    const withImage = { ...frame(), image: 'data:image/png;base64,' };
    expect(validateLine(take({ frames: [withImage] }))).toBe(false);

    const handWithName = frame();
    handWithName.h = { ...(handWithName.h as object), name: 'Nguyen' };
    expect(validateLine(take({ frames: [handWithName] }))).toBe(false);

    const armWithDate = frame();
    armWithDate.a = { ...(armWithDate.a as object), date: '2026-12-15' };
    expect(validateLine(take({ frames: [armWithDate] }))).toBe(false);
  });

  it('keeps frame times inside the take: 0 <= t <= durationMs (t is round(sentAt - t0))', () => {
    const at = (t: number) => take({ frames: [{ ...frame(), t }] });
    const duration = PROTOCOL_1.pose.durationMs;
    expect(validateLine(at(0))).toBe(true);
    expect(validateLine(at(duration - 1))).toBe(true);
    // sentAt - t0 in [duration - 0.5, duration) rounds to duration.
    expect(validateLine(at(duration))).toBe(true);
    expect(validateLine(at(duration + 1))).toBe(false);
    expect(validateLine(at(-1))).toBe(false);
    expect(validateLine(at(Date.now()))).toBe(false);
  });

  it('keeps the cue inside the take: null or 0 <= cueMs < durationMs', () => {
    const duration = PROTOCOL_1.motion.durationMs;
    const motion = (cueMs: number | null) =>
      take({ task: 'motion', label: 'push', durationMs: duration, cueMs });
    expect(validateLine(motion(null))).toBe(true);
    expect(validateLine(motion(0))).toBe(true);
    expect(validateLine(motion(duration - 1))).toBe(true);
    expect(validateLine(motion(duration))).toBe(false);
    expect(validateLine(motion(-1))).toBe(false);
  });

  it("accepts only each task's protocol length, exactly", () => {
    const first = { pose: POSE_LABELS[0], motion: MOTION_LABELS[0], idle: IDLE_LABELS[0] };
    for (const task of ['pose', 'motion', 'idle'] as const) {
      const length = PROTOCOL_1[task].durationMs;
      const at = (durationMs: number) =>
        validateLine(take({ task, label: first[task], durationMs, frames: [] }));
      expect(at(length)).toBe(true);
      expect(at(length - 1)).toBe(false);
      expect(at(length + 1)).toBe(false);
      expect(at(1)).toBe(false);
      // Another task's length is not this task's.
      for (const other of ['pose', 'motion', 'idle'] as const) {
        if (PROTOCOL_1[other].durationMs !== length) {
          expect(at(PROTOCOL_1[other].durationMs)).toBe(false);
        }
      }
    }
  });

  it('requires labels to belong to their task', () => {
    // Right length for a motion take, so only the label is wrong.
    const motionLength = PROTOCOL_1.motion.durationMs;
    expect(validateLine(take({ task: 'motion', label: 'open', durationMs: motionLength }))).toBe(
      false,
    );
    expect(
      validateLine(take({ task: 'motion', label: MOTION_LABELS[0], durationMs: motionLength })),
    ).toBe(true);
  });
});
