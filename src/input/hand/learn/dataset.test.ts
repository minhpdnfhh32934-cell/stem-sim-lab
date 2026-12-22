import { describe, expect, it } from 'vitest';
import { armSample } from '../features';
import { makeOpenHand, makePoseFrame } from '../testing';
import type { HandFrame, PoseFrame } from '../types';
import {
  IDLE_LABELS,
  MEDIAPIPE_VERSION,
  MOTION_TASK_LABELS,
  POSE_LABELS,
  PROTOCOL_1,
} from '../gestureProtocol';
import {
  groupSessions,
  groupTakesBySession,
  MAX_SKIPPED_TAKES,
  parseSession,
  parseSessionDetailed,
  sessionValid,
  validSessions,
  type ParsedSession,
  type Take,
} from './dataset';

function header(participant = 'P1', session = 1) {
  return {
    kind: 'session',
    format: 'simlab-gestures',
    version: 1,
    protocol: 1,
    participant,
    session,
    lighting: 'normal',
    mainHand: 'right',
    mediapipe: MEDIAPIPE_VERSION,
    poseLabels: [...POSE_LABELS],
    motionLabels: ['push', 'pull', 'swipeLeft', 'swipeRight', 'raise', 'none'],
    consent: true,
  };
}

function takeLine(
  n: number,
  task: 'pose' | 'motion' | 'idle',
  label: string,
  hand: 'main' | 'other' = 'main',
  frames: unknown[] = [],
) {
  return {
    kind: 'take',
    n,
    task,
    label,
    hand,
    durationMs: PROTOCOL_1[task].durationMs,
    cueMs: task === 'motion' ? PROTOCOL_1.motion.cueMs : null,
    hz: Math.round((frames.length * 1000) / PROTOCOL_1[task].durationMs),
    aspect: 1.777,
    latencyMs: 0,
    frames,
  };
}

function protocolLines(
  options: {
    participant?: string;
    session?: number;
    skip?: (task: string, label: string, hand: string, repetition: number) => boolean;
  } = {},
): string[] {
  const lines = [JSON.stringify(header(options.participant, options.session))];
  let n = 1;
  const add = (
    task: 'pose' | 'motion' | 'idle',
    label: string,
    hand: 'main' | 'other',
    count: number,
  ) => {
    for (let repetition = 0; repetition < count; repetition++) {
      if (!options.skip?.(task, label, hand, repetition)) {
        lines.push(JSON.stringify(takeLine(n, task, label, hand)));
      }
      n++;
    }
  };
  for (const label of POSE_LABELS) {
    add('pose', label, 'main', PROTOCOL_1.pose.mainHandRepetitions);
    add('pose', label, 'other', PROTOCOL_1.pose.otherHandRepetitions);
  }
  for (const label of MOTION_TASK_LABELS) {
    add('motion', label, 'main', PROTOCOL_1.motion.mainHandRepetitions);
    add('motion', label, 'other', PROTOCOL_1.motion.otherHandRepetitions);
  }
  for (const label of IDLE_LABELS) add('idle', label, 'main', PROTOCOL_1.idle.repetitions);
  return lines;
}

function encodeFrame(hand: HandFrame, pose: PoseFrame, t: number) {
  const p: number[] = [];
  const v: number[] = [];
  for (let index = 11; index <= 16; index++) {
    const landmark = pose.image[index];
    if (!landmark) throw new Error('The synthetic pose must contain the recorded arm points.');
    p.push(landmark.x, landmark.y, landmark.z);
    v.push(landmark.visibility ?? 1);
  }
  return {
    t,
    h: {
      s: hand.handedness === 'Left' ? 'L' : 'R',
      w: hand.world.flatMap((point) => [point.x, point.y, point.z]),
      i: hand.image.flatMap((point) => [point.x, point.y, point.z]),
    },
    a: { p, v },
  };
}

function takeFromSession(session: ParsedSession, n: number): Take {
  const take = session.takes.find((candidate) => candidate.n === n);
  if (!take) throw new Error(`Expected parsed take ${n}.`);
  return take;
}

describe('gesture dataset parsing', () => {
  it('drops discarded takes and keeps the replacement take', () => {
    const text = [
      JSON.stringify(header()),
      JSON.stringify(takeLine(1, 'pose', 'pinch')),
      JSON.stringify({ kind: 'discard', n: 1 }),
      JSON.stringify(takeLine(2, 'pose', 'pinch')),
    ].join('\n');

    const parsed = parseSessionDetailed(text);

    expect(parsed.discardedTakeNumbers).toEqual([1]);
    expect(parsed.takes.map((take) => take.n)).toEqual([2]);
    expect(parsed.invalidLines).toEqual([]);
  });

  it('reports malformed and semantically invalid lines without rewriting them', () => {
    const malformed = JSON.stringify({ ...takeLine(2, 'pose', 'pinch'), unexpected: true });
    const wrongRate = JSON.stringify({ ...takeLine(3, 'pose', 'pinch'), hz: 27 });
    const text = [JSON.stringify(header()), malformed, '{"kind":', wrongRate].join('\n');
    const reports: number[] = [];

    const takes = parseSession(text, (line) => reports.push(line.lineNumber));
    const parsed = parseSessionDetailed(text);

    expect(takes).toEqual([]);
    expect(reports).toEqual([2, 3, 4]);
    expect(parsed.invalidLines.map((line) => line.reason)).toEqual([
      'Line does not match the strict gesture schema.',
      'Line is not valid JSON.',
      'Take rate does not match its kept frames.',
    ]);
  });

  it('reports duplicate take numbers and discards that do not name an earlier take', () => {
    const text = [
      JSON.stringify(header()),
      JSON.stringify(takeLine(1, 'pose', 'pinch')),
      JSON.stringify(takeLine(1, 'pose', 'open')),
      JSON.stringify({ kind: 'discard', n: 7 }),
    ].join('\n');

    const parsed = parseSessionDetailed(text);

    expect(parsed.takes.map((take) => take.label)).toEqual(['pinch']);
    expect(parsed.invalidLines.map((line) => line.lineNumber)).toEqual([3, 4]);
  });

  it('does not reuse a number from a schema-invalid take line', () => {
    const invalid = { ...takeLine(1, 'pose', 'pinch'), unexpected: true };
    const text = [
      JSON.stringify(header()),
      JSON.stringify(invalid),
      JSON.stringify(takeLine(1, 'pose', 'pinch')),
    ].join('\n');
    const parsed = parseSessionDetailed(text);

    expect(parsed.takes).toEqual([]);
    expect(parsed.invalidLines.map((line) => line.lineNumber)).toEqual([2, 3]);
  });

  it('groups takes and sessions by participant and session number', () => {
    const first = parseSessionDetailed(
      [JSON.stringify(header('P1', 1)), JSON.stringify(takeLine(1, 'pose', 'pinch'))].join('\n'),
    );
    const second = parseSessionDetailed(
      [JSON.stringify(header('P1', 2)), JSON.stringify(takeLine(1, 'pose', 'pinch'))].join('\n'),
    );
    const third = parseSessionDetailed(
      [JSON.stringify(header('P2', 1)), JSON.stringify(takeLine(1, 'pose', 'pinch'))].join('\n'),
    );

    expect([
      ...groupTakesBySession([...first.takes, ...second.takes, ...third.takes]).keys(),
    ]).toEqual(['P1/S1', 'P1/S2', 'P2/S1']);
    expect([...groupSessions([first, second, third]).keys()]).toEqual(['P1/S1', 'P1/S2', 'P2/S1']);
    expect(() => groupSessions([first, first])).toThrow('Duplicate participant/session group.');
  });

  it('rebuilds the recorded frame, with the same arm sample as the full one', () => {
    const hand = makeOpenHand({ handedness: 'Left' });
    const wrist = hand.image[0] ?? { x: 0.5, y: 0.5 };
    const pose = makePoseFrame({
      11: { x: 0.6, y: 0.5, z: 0.1, visibility: 0.9 },
      13: { x: 0.55, y: 0.6, z: 0.2, visibility: 0.8 },
      15: { x: wrist.x + 0.01, y: wrist.y, z: 0.3, visibility: 0.7 },
    });
    const parsed = parseSessionDetailed(
      [
        JSON.stringify(header()),
        JSON.stringify(takeLine(1, 'pose', 'open', 'main', [encodeFrame(hand, pose, 900)])),
      ].join('\n'),
    );
    const take = takeFromSession(parsed, 1);
    const rebuilt = take.frames[0];
    if (!rebuilt) throw new Error('Expected one rebuilt frame.');

    expect(rebuilt.t).toBe(900);
    expect(rebuilt.hand).toEqual(hand);
    expect(rebuilt.pose?.image).toHaveLength(33);
    expect(rebuilt.pose?.image[10]).toBeUndefined();
    expect(rebuilt.pose?.image.slice(11, 17)).toEqual(pose.image.slice(11, 17));
    expect(rebuilt.pose?.image[17]).toBeUndefined();
    const originalArm = armSample(hand, pose, 1.777);
    expect(originalArm).not.toBeNull();
    expect(armSample(rebuilt.hand, rebuilt.pose, take.aspect)).toEqual(originalArm);
  });

  it.each([
    ['a cue at another time', { ...takeLine(1, 'motion', 'push'), cueMs: 800 }],
    ['"none" as a motion to perform', takeLine(1, 'motion', 'none')],
    ['an aspect with too many decimals', { ...takeLine(1, 'pose', 'open'), aspect: 1.7771 }],
    ['a second header', header('P2')],
  ])('reports %s', (_name, line) => {
    const parsed = parseSessionDetailed([header(), line].map((l) => JSON.stringify(l)).join('\n'));
    expect(parsed.invalidLines.map((l) => l.lineNumber)).toEqual([2]);
    expect(parsed.header?.participant).toBe('P1');
    expect(parsed.takes).toEqual([]);
  });

  it('refuses a session with a broken line, too many takes or too few motions', () => {
    const valid = (lines: string[]) => sessionValid(parseSessionDetailed(lines.join('\n')));
    const full = protocolLines();
    expect(valid(full)).toBe(true);
    expect(valid([...full, '{"x":'])).toBe(false);
    expect(valid([...full, JSON.stringify(takeLine(99, 'pose', 'open'))])).toBe(false);
    expect(valid([...full, JSON.stringify(takeLine(99, 'motion', 'push'))])).toBe(false);
    const without = (motions: number, idles: number) => {
      let motion = 0;
      let idle = 0;
      return protocolLines({
        skip: (task) =>
          (task === 'motion' && motion++ < motions) || (task === 'idle' && idle++ < idles),
      });
    };
    expect(valid(without(8, 0))).toBe(true);
    expect(valid(without(9, 0))).toBe(false);
    expect(valid(without(8, 1))).toBe(false);
  });

  it('accepts only sessions within the 10 percent skip allowance and idle minimums', () => {
    const eightSkipped = parseSessionDetailed(
      protocolLines({
        skip: (task, _label, hand, repetition) =>
          task === 'pose' && hand === 'main' && repetition < 2 && _label !== 'pinch',
      }).join('\n'),
    );
    const nineSkipped = parseSessionDetailed(
      protocolLines({
        skip: (task, _label, hand, repetition) =>
          task === 'pose' &&
          hand === 'main' &&
          (repetition === 0 || (repetition === 1 && _label !== 'open')),
      }).join('\n'),
    );
    const tooFewIdle = parseSessionDetailed(
      protocolLines({
        skip: (task, label, _hand, repetition) =>
          task === 'idle' && label === IDLE_LABELS[0] && repetition === 0,
      }).join('\n'),
    );

    expect(MAX_SKIPPED_TAKES).toBe(8);
    expect(eightSkipped.takes).toHaveLength(73);
    expect(sessionValid(eightSkipped)).toBe(true);
    expect(nineSkipped.takes).toHaveLength(72);
    expect(sessionValid(nineSkipped)).toBe(false);
    expect(validSessions([eightSkipped, nineSkipped])).toEqual([eightSkipped]);
    expect(sessionValid(tooFewIdle)).toBe(true);
    const twiceSkippedIdle = parseSessionDetailed(
      protocolLines({
        skip: (task, label, _hand, repetition) =>
          task === 'idle' && label === IDLE_LABELS[0] && repetition < 2,
      }).join('\n'),
    );
    expect(sessionValid(twiceSkippedIdle)).toBe(false);
  });
});
