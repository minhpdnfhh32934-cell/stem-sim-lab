import { HAND_PHASES, HAND_PROFILES, type HandPhase } from '../../gameplay/action/twoHand';
import type { AttachKind } from '../../simulation/experiment';
import { simlabStillMotion } from '../net/simlabHost';

/**
 * Detailed first-person hand animation timeline for assembly view actions (insert, screw, clip,
 * hang, place). Pure and allocation-free per frame: callers create one `HandTimelineSample` with
 * `createHandTimelineSample()` and pass it to `sampleAssemblyHand(...)` every frame.
 *
 * Every attach kind runs through the same 8 sequential phases:
 *   reach -> grip -> lift -> rotate -> align -> act -> release -> return
 * Reduced motion shortens the total duration (`REDUCED_MOTION_SCALE`) while still completing all
 * 8 phases.
 *
 * The phases and their seconds per kind are the two-handed timeline's (`gameplay/action/twoHand`):
 * where one hand steadies the apparatus, this is the working hand's fingers, `t` its `handT`.
 */

export { HAND_PHASES, type HandPhase };

/** Number of distinct wrist/finger turns performed during a `screw` action. */
export const SCREW_TURNS = HAND_PROFILES.screw.turns;

/** Duration multiplier when `prefers-reduced-motion: reduce` is active (shorter, still complete). */
export const REDUCED_MOTION_SCALE = 0.45;

/** Open-hand baseline grip and thumb opposition. */
const OPEN_GRIP = 0.1;
const OPEN_THUMB = 0.08;

/** Five digits in order: thumb, index, middle, ring, little; 3 joint segments each (rad). */
export type DigitTriple = [number, number, number];
export type HandDigits = readonly [DigitTriple, DigitTriple, DigitTriple, DigitTriple, DigitTriple];

export interface HandTimelineSample {
  phase: HandPhase;
  /** Progress 0..1 within the current phase. */
  phaseT: number;
  /** Progress 0..1 across the entire animation. */
  progress: number;
  /** Overall hand visibility / presence blend (0 at start/end, 1 while working). */
  presence: number;
  /** True while the fitted part moves with the hand (from end of grip through act). */
  carrying: boolean;
  /** Blend 0..1 from pickup pose (0) to socket approach pose (1). */
  carryT: number;
  /** Extra vertical lift (m) above the straight carry line (lift arc / hang hook arc). */
  liftM: number;
  /** Distance (m) backed off along the socket's approach axis (0 = fully seated). */
  approachM: number;
  /** Lateral offset (m) perpendicular to approach axis (used by `clip`). */
  lateralM: number;
  /** Wrist roll about forearm axis (rad): orientation turn + screw turns. */
  wristRoll: number;
  /** Wrist pitch (rad): tilting part / pressing into socket. */
  wristPitch: number;
  /** Wrist yaw (rad): fine alignment sweep. */
  wristYaw: number;
  /** Remaining orientation angle (rad) of the part relative to target (turns to 0 in `rotate`). */
  partTwist: number;
  /** Cumulative rotation (rad) driven into a screwed part/knob during `screw`. */
  screwAngle: number;
  /** Overall finger grip amount (0 open, 1 tightly closed). */
  grip: number;
  /** Thumb opposition amount (0 open, 1 opposing the fingers). */
  thumbOppose: number;
  /** Subtle finger micro-roll (rad) while rotating in-hand or twisting a screw/knob. */
  fingerRoll: number;
  /** Per-digit 3-segment curl angles (rad), mutated in place. */
  readonly digits: HandDigits;
}

interface AttachProfile {
  /** Durations (s) for each of the 8 phases in `HAND_PHASES` order. */
  readonly durations: readonly [number, number, number, number, number, number, number, number];
  readonly gripPeak: number;
  readonly thumbPeak: number;
  readonly liftHeightM: number;
  readonly approachM: number;
  readonly lateralM: number;
  /** Starting part orientation offset (rad) turned away during `rotate`. */
  readonly initialTwistRad: number;
  /** Peak wrist roll during `rotate` (rad). */
  readonly rotateRollRad: number;
  /** Finger roll amplitude during `rotate` / `screw` (rad). */
  readonly fingerRollRad: number;
  /** Number of wrist turns in `act` (0 for non-screw kinds). */
  readonly screwTurns: number;
}

/** The working hand's shared numbers (seconds, lift, approach, turns) for `kind`. */
const shared = (kind: AttachKind) => {
  const p = HAND_PROFILES[kind];
  return {
    durations: p.durations,
    liftHeightM: p.liftM,
    approachM: p.approachM,
    initialTwistRad: p.twistRad,
    fingerRollRad: p.fingerRollRad,
    screwTurns: p.turns,
  };
};

const PROFILES: Readonly<Record<AttachKind, AttachProfile>> = {
  insert: {
    ...shared('insert'),
    gripPeak: 0.84,
    thumbPeak: 0.86,
    lateralM: 0,
    rotateRollRad: 0.55,
  },
  screw: {
    ...shared('screw'),
    gripPeak: 0.9,
    thumbPeak: 0.92,
    lateralM: 0,
    rotateRollRad: 0.42,
  },
  clip: {
    ...shared('clip'),
    gripPeak: 0.92,
    thumbPeak: 0.94,
    lateralM: 0.04,
    rotateRollRad: 0.48,
  },
  hang: {
    ...shared('hang'),
    gripPeak: 0.8,
    thumbPeak: 0.82,
    lateralM: 0,
    rotateRollRad: 0.38,
  },
  place: {
    ...shared('place'),
    gripPeak: 0.76,
    thumbPeak: 0.78,
    lateralM: 0,
    rotateRollRad: 0.44,
  },
};

function clamp01(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

function smooth(x: number): number {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

/** Whether SimLab's setting, or without it the system's, asks for reduced motion (safe in Node tests). */
export function prefersReducedMotion(): boolean {
  const chosen = simlabStillMotion();
  if (chosen !== null) return chosen;
  const media = (globalThis as { matchMedia?: typeof window.matchMedia }).matchMedia;
  return typeof media === 'function' && media('(prefers-reduced-motion: reduce)').matches;
}

/** Allocates one reusable `HandTimelineSample` (call once outside the frame loop). */
export function createHandTimelineSample(): HandTimelineSample {
  return {
    phase: 'reach',
    phaseT: 0,
    progress: 0,
    presence: 0,
    carrying: false,
    carryT: 0,
    liftM: 0,
    approachM: 0,
    lateralM: 0,
    wristRoll: 0,
    wristPitch: 0,
    wristYaw: 0,
    partTwist: 0,
    screwAngle: 0,
    grip: OPEN_GRIP,
    thumbOppose: OPEN_THUMB,
    fingerRoll: 0,
    digits: [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ],
  };
}

/** Total duration (s) of the timeline for `kind`. */
export function timelineDuration(kind: AttachKind, reducedMotion = false): number {
  const d = PROFILES[kind].durations;
  const total = d[0] + d[1] + d[2] + d[3] + d[4] + d[5] + d[6] + d[7];
  return reducedMotion ? total * REDUCED_MOTION_SCALE : total;
}

/** Start and end times (s) of each phase for `kind` (for tests and inspection, not per frame). */
export function phaseBounds(
  kind: AttachKind,
  reducedMotion = false,
): readonly { readonly phase: HandPhase; readonly start: number; readonly end: number }[] {
  const scale = reducedMotion ? REDUCED_MOTION_SCALE : 1;
  const d = PROFILES[kind].durations;
  let cursor = 0;
  return HAND_PHASES.map((phase, i) => {
    const start = cursor;
    cursor += (d[i] ?? 0) * scale;
    return { phase, start, end: cursor };
  });
}

/** Writes the 5 digits' 3-segment curl angles (rad) in place (zero allocation). */
function fillDigits(
  grip: number,
  thumbOppose: number,
  fingerRoll: number,
  digits: HandDigits,
): void {
  const g = clamp01(grip);
  const th = clamp01(thumbOppose);
  // Thumb: opposes across the palm (j0) and curls its two distal joints onto the part.
  const d0 = digits[0];
  d0[0] = 0.1 + 0.82 * th + 0.12 * fingerRoll;
  d0[1] = 0.08 + 0.68 * g;
  d0[2] = 0.06 + 0.56 * g;

  // Four fingers: slight natural closing stagger from index to little, plus roll on index/middle.
  for (let i = 1; i < 5; i++) {
    const k = i - 1;
    const fg = clamp01(g * 1.06 - k * 0.03);
    const rollBias = i === 1 ? -0.15 * fingerRoll : i === 2 ? 0.11 * fingerRoll : 0;
    const joint = digits[i];
    if (!joint) continue;
    joint[0] = 0.08 + (1.02 + k * 0.05) * fg + rollBias;
    joint[1] = 0.1 + (1.12 + k * 0.04) * fg;
    joint[2] = 0.07 + (0.82 + k * 0.03) * fg;
  }
}

/**
 * Samples the detailed hand animation for `kind` at elapsed time `t` (s) into `out` (zero
 * allocation). Returns true while the animation is still active (`t < duration`).
 */
export function sampleAssemblyHand(
  kind: AttachKind,
  t: number,
  reducedMotion: boolean,
  out: HandTimelineSample,
): boolean {
  const profile = PROFILES[kind];
  const scale = reducedMotion ? REDUCED_MOTION_SCALE : 1;
  const durations = profile.durations;
  const total = timelineDuration(kind, reducedMotion);
  const clampedT = t <= 0 ? 0 : t >= total ? total : t;

  // Locate active phase without allocating.
  let phaseIndex = 7;
  let phaseStart = 0;
  let phaseLen = durations[7] * scale;
  let acc = 0;
  for (let i = 0; i < 8; i++) {
    const len = (durations[i] ?? 0.1) * scale;
    if (clampedT < acc + len || i === 7) {
      phaseIndex = i;
      phaseStart = acc;
      phaseLen = len;
      break;
    }
    acc += len;
  }

  const phase = HAND_PHASES[phaseIndex] ?? 'return';
  const rawU = phaseLen > 1e-6 ? clamp01((clampedT - phaseStart) / phaseLen) : 1;
  const u = smooth(rawU);

  out.phase = phase;
  out.phaseT = rawU;
  out.progress = total > 1e-6 ? clampedT / total : 1;
  out.presence = 1;
  out.carrying = false;
  out.carryT = 0;
  out.liftM = 0;
  out.approachM = profile.approachM;
  out.lateralM = 0;
  out.wristRoll = 0;
  out.wristPitch = 0;
  out.wristYaw = 0;
  out.partTwist = profile.initialTwistRad;
  out.screwAngle = 0;
  out.grip = OPEN_GRIP;
  out.thumbOppose = OPEN_THUMB;
  out.fingerRoll = 0;

  switch (phase) {
    case 'reach': {
      // Hand enters from the viewer's side towards the pickup point, fingers open and ready.
      out.presence = u;
      out.carrying = false;
      out.carryT = 0;
      out.approachM = (1 - u) * 0.14;
      out.liftM = (1 - u) * 0.05;
      out.wristPitch = -0.18 * (1 - u);
      out.grip = OPEN_GRIP + 0.04 * u;
      out.thumbOppose = OPEN_THUMB + 0.04 * u;
      break;
    }
    case 'grip': {
      // Fingers close progressively onto the piece; thumb opposes firmly.
      out.presence = 1;
      out.carrying = rawU >= 0.85;
      out.carryT = 0;
      out.approachM = 0;
      out.grip = OPEN_GRIP + 0.04 + (profile.gripPeak - (OPEN_GRIP + 0.04)) * u;
      out.thumbOppose = OPEN_THUMB + 0.04 + (profile.thumbPeak - (OPEN_THUMB + 0.04)) * u;
      out.wristPitch = 0.06 * u;
      break;
    }
    case 'lift': {
      // Lift the gripped piece and bring it close to the assembly axis.
      out.presence = 1;
      out.carrying = true;
      out.carryT = 0.55 * u;
      out.liftM = profile.liftHeightM * Math.sin(u * Math.PI * 0.5);
      out.approachM = profile.approachM * (0.4 + 0.6 * u);
      out.lateralM = profile.lateralM * u;
      out.grip = profile.gripPeak;
      out.thumbOppose = profile.thumbPeak;
      out.wristPitch = 0.06 + 0.08 * u;
      break;
    }
    case 'rotate': {
      // Turn the part in the fingers to match its socket orientation (wrist + finger roll).
      out.presence = 1;
      out.carrying = true;
      out.carryT = 0.55 + 0.3 * u;
      out.liftM = profile.liftHeightM;
      out.approachM = profile.approachM;
      out.lateralM = profile.lateralM;
      out.partTwist = profile.initialTwistRad * (1 - u);
      out.wristRoll = profile.rotateRollRad * Math.sin(u * Math.PI);
      out.fingerRoll = profile.fingerRollRad * Math.sin(u * Math.PI);
      out.wristPitch = 0.14;
      out.wristYaw = 0.12 * Math.sin(u * Math.PI);
      out.grip = profile.gripPeak;
      out.thumbOppose = profile.thumbPeak;
      break;
    }
    case 'align': {
      // Bring the oriented part squarely in front of the socket mouth.
      out.presence = 1;
      out.carrying = true;
      out.carryT = 0.85 + 0.15 * u;
      out.liftM = profile.liftHeightM * (1 - u) + (kind === 'hang' ? 0.045 * u : 0);
      out.approachM = profile.approachM;
      out.lateralM = profile.lateralM * (1 - 0.35 * u);
      out.partTwist = 0;
      out.wristPitch = 0.14 * (1 - 0.4 * u);
      out.grip = profile.gripPeak;
      out.thumbOppose = profile.thumbPeak;
      break;
    }
    case 'act': {
      // Perform the kind-specific insertion / screwing / clipping / hanging / placing action.
      out.presence = 1;
      out.carrying = true;
      out.carryT = 1;
      out.partTwist = 0;
      out.grip = profile.gripPeak;
      out.thumbOppose = profile.thumbPeak;

      if (kind === 'screw') {
        const turns = profile.screwTurns;
        const cycle = rawU * turns;
        const turnIdx = Math.min(turns - 1, Math.floor(cycle));
        const localU = cycle - turnIdx;
        const driveFrac = 0.68;
        if (localU < driveFrac) {
          // Driving stroke: tight grip, wrist twists clockwise, finger micro-twist, threads in.
          const d = smooth(localU / driveFrac);
          out.wristRoll = -0.45 + 1.4 * d;
          out.fingerRoll = profile.fingerRollRad * Math.sin(Math.PI * d);
          out.grip = Math.min(1, profile.gripPeak + 0.06 * Math.sin(Math.PI * d));
          out.thumbOppose = Math.min(1, profile.thumbPeak + 0.04 * Math.sin(Math.PI * d));
          const progressTurns = (turnIdx + d) / turns;
          out.screwAngle = progressTurns * Math.PI * 2;
          out.approachM = profile.approachM * (1 - progressTurns);
        } else {
          // Re-grip reset stroke: fingers briefly lighten while wrist re-cocks for next turn.
          const r = smooth((localU - driveFrac) / (1 - driveFrac));
          const isLast = turnIdx === turns - 1;
          out.wristRoll = isLast ? 0.95 * (1 - r) : 0.95 - 1.4 * r;
          out.fingerRoll = -profile.fingerRollRad * 0.5 * Math.sin(Math.PI * r);
          const dip = Math.sin(Math.PI * r);
          out.grip = profile.gripPeak - (isLast ? 0.08 : 0.3) * dip;
          out.thumbOppose = profile.thumbPeak - (isLast ? 0.06 : 0.24) * dip;
          const completedTurns = (turnIdx + 1) / turns;
          out.screwAngle = completedTurns * Math.PI * 2;
          out.approachM = profile.approachM * (1 - completedTurns);
        }
        out.wristPitch = 0.1;
      } else if (kind === 'insert') {
        // Firm axial push with subtle tactile seat snap near the end.
        const push =
          rawU < 0.82 ? smooth(rawU / 0.82) * 0.92 : 0.92 + 0.08 * smooth((rawU - 0.82) / 0.18);
        out.approachM = profile.approachM * (1 - push);
        out.wristPitch = 0.08 + 0.14 * push;
        out.grip = Math.min(1, profile.gripPeak + 0.05 * Math.sin(rawU * Math.PI));
      } else if (kind === 'clip') {
        // Swing laterally onto rail/rod and squeeze pinch as the clip snaps shut.
        const snap = smooth(rawU);
        out.approachM = profile.approachM * (1 - snap);
        out.lateralM = profile.lateralM * 0.65 * (1 - snap);
        const pinch = Math.sin(rawU * Math.PI);
        out.grip = Math.min(1, profile.gripPeak + 0.06 * pinch);
        out.thumbOppose = Math.min(1, profile.thumbPeak + 0.05 * pinch);
        out.wristRoll = 0.18 * (1 - snap);
      } else if (kind === 'hang') {
        // Arc slightly over the hook, then settle smoothly downward onto it.
        const arc = Math.sin(rawU * Math.PI);
        const drop = smooth(rawU);
        out.liftM = 0.045 * (1 - drop) + 0.025 * arc;
        out.approachM = profile.approachM * (1 - drop);
        out.wristPitch = -0.1 * (1 - drop) + 0.12 * drop;
      } else {
        // `place`: steady controlled lowering straight onto the socket.
        const seat = smooth(rawU);
        out.liftM = 0.035 * (1 - seat);
        out.approachM = profile.approachM * (1 - seat);
        out.wristPitch = 0.08 * (1 - 0.5 * seat);
      }
      break;
    }
    case 'release': {
      // Fingers open smoothly; part stays seated at the socket.
      out.presence = 1;
      out.carrying = false;
      out.carryT = 1;
      out.approachM = 0.018 * u;
      out.partTwist = 0;
      out.screwAngle = profile.screwTurns > 0 ? Math.PI * 2 : 0;
      out.grip = profile.gripPeak + (OPEN_GRIP - profile.gripPeak) * u;
      out.thumbOppose = profile.thumbPeak + (OPEN_THUMB - profile.thumbPeak) * u;
      out.wristPitch = 0.05 * (1 - u);
      break;
    }
    case 'return': {
      // Open hand withdraws cleanly out of the close-up view.
      out.presence = 1 - u;
      out.carrying = false;
      out.carryT = 1;
      out.approachM = 0.018 + 0.16 * u;
      out.liftM = 0.04 * u;
      out.partTwist = 0;
      out.screwAngle = profile.screwTurns > 0 ? Math.PI * 2 : 0;
      out.grip = OPEN_GRIP;
      out.thumbOppose = OPEN_THUMB;
      out.wristPitch = -0.15 * u;
      break;
    }
  }

  fillDigits(out.grip, out.thumbOppose, out.fingerRoll, out.digits);
  return t < total;
}
