import type { HandFrame, Point3, PoseFrame, TapFrame } from '../types';
import type { GestureFrame } from './schema';

export interface RecordedTakeFrames {
  frames: GestureFrame[];
  latencyMs: number;
  aspect: number;
  hz: number;
}

function roundTo(value: number, digits: number): number {
  return Number(value.toFixed(digits));
}

function flattenPoints(points: Point3[], digits: number): number[] {
  if (points.length !== 21) {
    throw new RangeError('Expected 21 landmarks.');
  }
  const result: number[] = [];
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    if (!point || ![point.x, point.y, point.z].every(Number.isFinite)) {
      throw new RangeError('Landmarks must be finite.');
    }
    result.push(roundTo(point.x, digits), roundTo(point.y, digits), roundTo(point.z, digits));
  }
  return result;
}

function handData(hand: HandFrame | null): GestureFrame['h'] {
  if (!hand) {
    return null;
  }
  return {
    s: hand.handedness === 'Left' ? 'L' : 'R',
    w: flattenPoints(hand.world, 5),
    i: flattenPoints(hand.image, 4),
  };
}

function poseData(pose: PoseFrame | null): GestureFrame['a'] {
  if (!pose) {
    return null;
  }
  const p: number[] = [];
  const v: number[] = [];
  for (let index = 11; index <= 16; index++) {
    const landmark = pose.image[index];
    if (!landmark || ![landmark.x, landmark.y, landmark.z].every(Number.isFinite)) {
      throw new RangeError('Pose arm landmarks must be present and finite.');
    }
    const visibility = landmark.visibility ?? 1;
    if (!Number.isFinite(visibility)) {
      throw new RangeError('Pose visibility must be finite.');
    }
    p.push(roundTo(landmark.x, 4), roundTo(landmark.y, 4), roundTo(landmark.z, 4));
    v.push(roundTo(visibility, 2));
  }
  return { p, v };
}

export function recordTakeFrames(
  tapFrames: TapFrame[],
  t0: number,
  durationMs: number,
): RecordedTakeFrames {
  if (!Number.isFinite(t0) || !Number.isInteger(durationMs) || durationMs <= 0) {
    throw new RangeError('Take time bounds must be finite and duration must be positive.');
  }
  const kept = tapFrames.filter((frame) => frame.sentAt >= t0 && frame.sentAt < t0 + durationMs);
  if (kept.length === 0) {
    throw new RangeError('A take needs at least one captured frame to compute its metrics.');
  }
  const aspect = kept[0]?.aspect;
  if (aspect === undefined || !Number.isFinite(aspect) || aspect <= 0) {
    throw new RangeError('Take aspect must be finite and positive.');
  }

  const frames = kept.map((frame): GestureFrame => ({
    t: Math.round(frame.sentAt - t0),
    h: handData(frame.hand),
    a: poseData(frame.pose),
  }));
  const latencies = kept.map((frame) => frame.latencyMs).sort((a, b) => a - b);
  if (latencies.some((latency) => !Number.isFinite(latency) || latency < 0)) {
    throw new RangeError('Latency values must be finite.');
  }
  const middle = Math.floor(latencies.length / 2);
  const median =
    latencies.length % 2 === 0
      ? ((latencies[middle - 1] ?? 0) + (latencies[middle] ?? 0)) / 2
      : (latencies[middle] ?? 0);
  return {
    frames,
    latencyMs: Math.round(median),
    aspect: roundTo(aspect, 3),
    hz: Math.round((frames.length * 1000) / durationMs),
  };
}
