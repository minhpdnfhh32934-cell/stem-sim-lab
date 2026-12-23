import { validateLine, type GestureFrame, type SessionHeader } from '../dev/schema';
import {
  IDLE_LABELS,
  MOTION_TASK_LABELS,
  POSE_LABELS,
  PROTOCOL_1,
  type IdleLabel,
  type MotionLabel,
  type PoseLabel,
} from '../gestureProtocol';
import type { HandFrame, Point3, PoseFrame, PoseLandmark } from '../types';

export interface DatasetFrame {
  t: number;
  hand: HandFrame | null;
  pose: PoseFrame | null;
}

export interface Take {
  participant: string;
  session: number;
  n: number;
  task: 'pose' | 'motion' | 'idle';
  label: PoseLabel | MotionLabel | IdleLabel;
  hand: 'main' | 'other';
  durationMs: number;
  cueMs: number | null;
  hz: number;
  aspect: number;
  latencyMs: number;
  frames: DatasetFrame[];
}

export interface InvalidLine {
  lineNumber: number;
  reason: string;
}

export interface ParsedSession {
  header: SessionHeader | null;
  takes: Take[];
  discardedTakeNumbers: number[];
  invalidLines: InvalidLine[];
}

const PROTOCOL_TAKE_COUNT =
  POSE_LABELS.length * PROTOCOL_1.pose.repetitions +
  MOTION_TASK_LABELS.length * PROTOCOL_1.motion.repetitions +
  IDLE_LABELS.length * PROTOCOL_1.idle.repetitions;

export const MAX_SKIPPED_TAKES = Math.floor(PROTOCOL_TAKE_COUNT * 0.1);

function pointAt(values: number[], offset: number): Point3 {
  const x = values[offset];
  const y = values[offset + 1];
  const z = values[offset + 2];
  if (x === undefined || y === undefined || z === undefined) {
    throw new RangeError('Validated landmark data is incomplete.');
  }
  return { x, y, z };
}

function decodeHand(frame: GestureFrame): HandFrame | null {
  if (frame.h === null) return null;
  const world: Point3[] = [];
  const image: Point3[] = [];
  for (let index = 0; index < 21; index++) {
    world.push(pointAt(frame.h.w, index * 3));
    image.push(pointAt(frame.h.i, index * 3));
  }
  return { world, image, handedness: frame.h.s === 'L' ? 'Left' : 'Right' };
}

function decodePose(frame: GestureFrame): PoseFrame | null {
  if (frame.a === null) return null;
  const image = new Array<PoseLandmark>(33);
  for (let index = 0; index < 6; index++) {
    const point = pointAt(frame.a.p, index * 3);
    const visibility = frame.a.v[index];
    if (visibility === undefined) {
      throw new RangeError('Validated pose visibility data is incomplete.');
    }
    image[index + 11] = { ...point, visibility };
  }
  return { image };
}

function decodeTake(
  header: SessionHeader,
  line: Extract<ReturnType<typeof parseValidatedLine>, { kind: 'take' }>,
): Take {
  return {
    participant: header.participant,
    session: header.session,
    n: line.n,
    task: line.task,
    label: line.label,
    hand: line.hand,
    durationMs: line.durationMs,
    cueMs: line.cueMs,
    hz: line.hz,
    aspect: line.aspect,
    latencyMs: line.latencyMs,
    frames: line.frames.map((frame) => ({
      t: frame.t,
      hand: decodeHand(frame),
      pose: decodePose(frame),
    })),
  };
}

function parseValidatedLine(value: unknown) {
  if (!validateLine(value)) return null;
  return value;
}

function reserveTakeNumber(value: unknown, seenTakeNumbers: Set<number>): void {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
  const record = value as Record<string, unknown>;
  if (record.kind === 'take' && typeof record.n === 'number' && Number.isInteger(record.n)) {
    seenTakeNumbers.add(record.n);
  }
}

function semanticTakeError(
  line: Extract<ReturnType<typeof parseValidatedLine>, { kind: 'take' }>,
): string | null {
  if (line.task === 'motion' && line.label === 'none') {
    return 'Motion take label is not a protocol motion.';
  }
  const expectedCue = line.task === 'motion' ? PROTOCOL_1.motion.cueMs : null;
  if (line.cueMs !== expectedCue) return 'Take cue does not match protocol 1.';
  if (line.hz !== Math.round((line.frames.length * 1000) / line.durationMs)) {
    return 'Take rate does not match its kept frames.';
  }
  if (Number(line.aspect.toFixed(3)) !== line.aspect) {
    return 'Take aspect must have three decimal places.';
  }
  return null;
}

export function parseSessionDetailed(text: string): ParsedSession {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  let header: SessionHeader | null = null;
  const takeByNumber = new Map<number, Take>();
  const seenTakeNumbers = new Set<number>();
  const discarded = new Set<number>();
  const invalidLines: InvalidLine[] = [];
  const issue = (lineNumber: number, reason: string) => invalidLines.push({ lineNumber, reason });

  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index] ?? '';
    const lineNumber = index + 1;
    let value: unknown;
    try {
      value = JSON.parse(raw) as unknown;
    } catch {
      issue(lineNumber, 'Line is not valid JSON.');
      continue;
    }
    const parsed = parseValidatedLine(value);
    if (parsed === null) {
      reserveTakeNumber(value, seenTakeNumbers);
      issue(lineNumber, 'Line does not match the strict gesture schema.');
      continue;
    }
    if (parsed.kind === 'session') {
      if (index !== 0 || header !== null) {
        issue(lineNumber, 'Session header must be the first and only header line.');
      } else {
        header = parsed;
      }
      continue;
    }
    if (header === null) {
      issue(lineNumber, 'A valid session header must precede takes and discards.');
      continue;
    }
    if (parsed.kind === 'discard') {
      if (!seenTakeNumbers.has(parsed.n)) {
        issue(lineNumber, 'Discard must refer to an earlier take.');
      } else {
        discarded.add(parsed.n);
      }
      continue;
    }
    if (seenTakeNumbers.has(parsed.n)) {
      issue(lineNumber, 'Take number is duplicated in this session.');
      continue;
    }
    seenTakeNumbers.add(parsed.n);
    const semanticError = semanticTakeError(parsed);
    if (semanticError !== null) {
      issue(lineNumber, semanticError);
      continue;
    }
    takeByNumber.set(parsed.n, decodeTake(header, parsed));
  }

  return {
    header,
    takes: [...takeByNumber.values()].filter((take) => !discarded.has(take.n)),
    discardedTakeNumbers: [...discarded].sort((left, right) => left - right),
    invalidLines,
  };
}

export function parseSession(text: string, onInvalidLine?: (line: InvalidLine) => void): Take[] {
  const parsed = parseSessionDetailed(text);
  for (const invalidLine of parsed.invalidLines) onInvalidLine?.(invalidLine);
  return parsed.takes;
}

export function groupTakesBySession(takes: Iterable<Take>): Map<string, Take[]> {
  const grouped = new Map<string, Take[]>();
  for (const take of takes) {
    const key = `${take.participant}/S${take.session}`;
    const group = grouped.get(key);
    if (group) group.push(take);
    else grouped.set(key, [take]);
  }
  return grouped;
}

export function groupSessions(sessions: Iterable<ParsedSession>): Map<string, ParsedSession> {
  const grouped = new Map<string, ParsedSession>();
  for (const session of sessions) {
    if (!session.header) continue;
    const key = `${session.header.participant}/S${session.header.session}`;
    if (grouped.has(key)) throw new RangeError('Duplicate participant/session group.');
    grouped.set(key, session);
  }
  return grouped;
}

export function validSessions(sessions: Iterable<ParsedSession>): ParsedSession[] {
  return [...sessions].filter(sessionValid);
}

export function sessionValid({ header, takes, invalidLines }: ParsedSession): boolean {
  if (!header || invalidLines.length > 0) return false;

  const counts = new Map<string, number>();
  for (const take of takes) {
    const key = `${take.task}/${take.label}/${take.task === 'idle' ? 'any' : take.hand}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  let skipped = 0;
  for (const label of POSE_LABELS) {
    const main = counts.get(`pose/${label}/main`) ?? 0;
    const other = counts.get(`pose/${label}/other`) ?? 0;
    if (
      main > PROTOCOL_1.pose.mainHandRepetitions ||
      other > PROTOCOL_1.pose.otherHandRepetitions
    ) {
      return false;
    }
    skipped += PROTOCOL_1.pose.mainHandRepetitions - main;
    skipped += PROTOCOL_1.pose.otherHandRepetitions - other;
  }
  for (const label of MOTION_TASK_LABELS) {
    const main = counts.get(`motion/${label}/main`) ?? 0;
    const other = counts.get(`motion/${label}/other`) ?? 0;
    if (
      main > PROTOCOL_1.motion.mainHandRepetitions ||
      other > PROTOCOL_1.motion.otherHandRepetitions
    ) {
      return false;
    }
    skipped += PROTOCOL_1.motion.mainHandRepetitions - main;
    skipped += PROTOCOL_1.motion.otherHandRepetitions - other;
  }
  for (const label of IDLE_LABELS) {
    const count = counts.get(`idle/${label}/any`) ?? 0;
    if (count < PROTOCOL_1.idle.repetitions - 1 || count > PROTOCOL_1.idle.repetitions) {
      return false;
    }
    skipped += PROTOCOL_1.idle.repetitions - count;
  }
  return skipped <= MAX_SKIPPED_TAKES;
}
