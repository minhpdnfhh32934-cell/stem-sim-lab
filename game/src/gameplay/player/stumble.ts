import { clamp, type Vec3 } from '../../core/math';
import type { StumbleState } from '../../game/GameState';
import type { ItemDefinition } from '../item';
import { coastSpeed } from './sprintStop';

/**
 * Stumbles at a run (owner, 2026-12-08), pure and unit-tested; the player system starts and steps
 * them, the renderer draws them (the capsule, the logical position, yaw, pitch and every ray stay
 * as they are: only the view and the body move).
 *
 * - brace: run into a bench, the body pitches forward, both palms land flat on its top, the view
 *   looks down at them, then it pushes back up and stands straight (`BRACE_S`).
 * - fall: a foot slips on a small round object, the legs shoot forward, the body falls backwards
 *   (the view tilts back to the ceiling) — accelerating, as gravity takes it — lies a moment,
 *   props up on the hands, gets to a crouch and stands (`FALL_S`). A wall close behind leaves it
 *   sitting against the wall instead of lying.
 *
 * The body's pose is a hip point, the torso's tilt about it and the legs' angle; the eye is where
 * that torso puts the head, so the drawn body and the view agree.
 */

/**
 * Getting up after a fall takes this much (s) longer than it did (owner, 2026-12-10: the fall
 * hurts): the time from sitting propped up to standing, 1.25 s, stretched by it.
 */
export const RISE_SLOW_S = 0.25;
/** How long (s) a brace and a fall last. */
export const BRACE_S = 1.4;
export const FALL_S = 3.6 + RISE_SLOW_S;
/** When (s into a fall) the back hits the floor: the hard landing (`hurt.ts` times from it). */
export const FALL_IMPACT_S = 0.62;
/** How long (s) the palms take to reach the bench top: the arms are thrown out at once. */
export const BRACE_HANDS_S = 0.14;
/**
 * Braced, the palms are this far (m) in from the edge and this far (m) to each side of the middle:
 * arms out at the top, not under the chin. Nearer the edge they were straight below the eye, out
 * of any view (owner, 2026-12-10: "no palms").
 */
export const BRACE_HAND_INSET = 0.2;
export const BRACE_HAND_APART = 0.22;
/** Braced, the view looks down at the palms: they are this far (rad) under its middle. */
export const BRACE_FRAME = 0.25;
/** How long (s) the brace's view takes to go down to the palms. */
export const BRACE_LOOK_S = 0.4;
/** The steepest the brace's view looks down (rad). */
export const BRACE_MAX_LOOK = 1.2;
/** A thing on the bench top (a board, a mat) this much (m) proud of it is what the palms land on. */
export const BRACE_PROUD = 0.08;
/** The hip joints' height as a share of the body's (BodyModel's joints). */
export const HIP_SHARE = 0.53;
/** The spine's joint below the eye, as a share of the height (as BodyView bends it). */
export const SPINE_SHARE = 0.33;
/** How far (m) the eye is in front of the neck's axis (BodyModel's EYE_FORWARD). */
export const EYE_AHEAD = 0.1;
/**
 * The most (rad) the view turns from the body's facing while it stumbles: the head's turn
 * (BodyView's HEAD_TURN). Further, the view looked out through the back of the head at the body
 * itself, cut open by the first-person cut (owner, 2026-12-10).
 */
export const LOOK_TURN = 1.1;
/** A bench top this high over the feet (m) is braced on with the hands; lower or higher is not. */
export const BRACE_MIN_TOP = 0.55;
export const BRACE_MAX_TOP = 1.25;
/** The most floor (m) behind the feet a fall looks for (the body's length from the hips back). */
export const FALL_ROOM = 1.2;
/** Lying, the torso is this far (rad) from upright, and the legs this far from straight down. */
export const LIE_TORSO = 1.45;
export const LIE_LEGS = 1.45;
/** Lying or sitting, the hips are this high over the floor (m) and this far back (m). */
export const DOWN_HIP_Y = 0.11;
export const DOWN_HIP_BACK = 0.22;
/** Sitting against a wall, the torso leans back at least this much (rad). */
export const MIN_SIT_TORSO = 0.2;
/** A fall slides on, braking hard (the body on the floor): this brake (m/s²) and drag (1/s). */
export const FALL_BRAKE = 10;
export const FALL_DRAG = 4;

/** A small round object slipped on: free, a sphere or cylinder, none of its sides over this (m). */
export const ROLLER_MAX_SIZE = 0.12;
/** An object this close (m) to the feet is under the foot, its centre no higher than this (m). */
export const UNDERFOOT_GAP = 0.03;
export const UNDERFOOT_HEIGHT = 0.25;
/** A sprinting foot that slips over it kicks it away faster than it ran (1 + restitution). */
export const KICK_RESTITUTION = 0.3;
/** Held things lighter than this (kg) fly out of the hand as one falls; heavier ones drop beside. */
export const FUMBLE_HEAVY_KG = 1;

export type StumblePhase =
  'lunge' | 'braced' | 'push' | 'slip' | 'fall' | 'down' | 'prop' | 'rise' | 'stand';

/** The pose of a stumble at a moment (written in place: per frame without allocation). */
export interface StumblePose {
  phase: StumblePhase;
  /** The eye moved from the standing eye: along the facing (m) and up (m). */
  eyeForward: number;
  eyeUp: number;
  /** The view's pitch: the player's blended towards `look` by `hold` (0…1), then `dip` added. */
  look: number;
  hold: number;
  dip: number;
  /** The view's roll (rad). */
  roll: number;
  /** The hips: along the facing from the feet (m) and over the feet (m). */
  hipForward: number;
  hipY: number;
  /** The whole body tilted back about the hips (rad; lying ≈ LIE_TORSO). */
  torso: number;
  /** The back bowed forward from the hips (rad, the brace). */
  bow: number;
  /** The thighs raised forward in the body's frame (rad) and the knees bent (rad, negative). */
  thigh: number;
  knee: number;
  /** Where the palms press (world) and how far the arms have gone there (0…1). */
  readonly handL: Vec3;
  readonly handR: Vec3;
  handWeight: number;
}

export function createStumblePose(): StumblePose {
  return {
    phase: 'stand',
    eyeForward: 0,
    eyeUp: 0,
    look: 0,
    hold: 0,
    dip: 0,
    roll: 0,
    hipForward: 0,
    hipY: 0,
    torso: 0,
    bow: 0,
    thigh: 0,
    knee: 0,
    handL: [0, 0, 0],
    handR: [0, 0, 0],
    handWeight: 0,
  };
}

/** The body measured as the stumble needs it: eye height and full height (m). */
export interface BodySize {
  readonly eyeHeight: number;
  readonly height: number;
}

// ---- Starting and stepping ------------------------------------------------------------------

/** The yaw that faces along the horizontal direction (x, z) (forward is (−sin yaw, −cos yaw)). */
export const yawOf = (x: number, z: number): number => Math.atan2(-x, -z);

/** A brace on the bench whose top edge is at `edge` (world), its outward normal `normal`. */
export function startBrace(
  entityId: string,
  speed: number,
  edge: Readonly<Vec3>,
  normal: Readonly<Vec3>,
): StumbleState {
  return {
    kind: 'brace',
    t: 0,
    duration: BRACE_S,
    // Facing into the bench: forward is −normal.
    facing: Math.atan2(normal[0], normal[2]),
    speed,
    entityId,
    edge: [edge[0], edge[1], edge[2]],
    normal: [normal[0], 0, normal[2]],
    room: 0,
  };
}

/** A fall, running the way `facing` at `speed`, with `room` (m) of floor behind the feet. */
export function startFall(
  entityId: string | null,
  speed: number,
  facing: number,
  room: number,
): StumbleState {
  return {
    kind: 'fall',
    t: 0,
    duration: FALL_S,
    facing,
    speed,
    entityId,
    edge: [0, 0, 0],
    normal: [0, 0, 0],
    room: clamp(room, 0, FALL_ROOM),
  };
}

/** Advances a stumble by `dt`; false once it is over (the player stands as before). */
export function stepStumble(stumble: StumbleState, dt: number): boolean {
  stumble.t = Math.min(stumble.duration, stumble.t + Math.max(0, dt));
  return stumble.t < stumble.duration;
}

/**
 * How fast (m/s) the player still moves the way they ran, `elapsed` s into a stumble that began
 * at `speed`: a brace stops at the bench; a fall slides on a little, braking hard.
 */
export function stumbleSlide(stumble: Readonly<StumbleState>, elapsed: number): number {
  if (stumble.kind === 'brace') return 0;
  return coastSpeed(stumble.speed, elapsed, FALL_BRAKE, FALL_DRAG);
}

/** Whether a bench top `rise` (m) over the feet is braced on with the hands. */
export const bracesOn = (rise: number): boolean => rise >= BRACE_MIN_TOP && rise <= BRACE_MAX_TOP;

// ---- Objects underfoot ------------------------------------------------------------------------

/**
 * Whether an item is a small round object a foot slips on: free (not glassware held upright), a
 * sphere or a cylinder (its own colliders, if any, cylinders), no side over `ROLLER_MAX_SIZE`.
 */
export function isRoller(item: Pick<ItemDefinition, 'physical' | 'visual' | 'colliders'>): boolean {
  const { physical, visual, colliders } = item;
  if (physical.body !== 'dynamic' || physical.handling !== 'free') return false;
  if (visual.shape !== 'sphere' && visual.shape !== 'cylinder') return false;
  if (colliders && colliders.some((c) => c.shape !== 'cylinder')) return false;
  return Math.max(visual.size[0], visual.size[1], visual.size[2]) <= ROLLER_MAX_SIZE;
}

/**
 * Whether a round object of radius `r` centred at `c` is under the foot of a capsule (radius
 * `radius`, `height` tall) standing at `feet`: within `UNDERFOOT_GAP` of the capsule, its centre no
 * higher than `UNDERFOOT_HEIGHT` over the feet.
 */
export function underFoot(
  feet: Readonly<Vec3>,
  radius: number,
  height: number,
  c: Readonly<Vec3>,
  r: number,
): boolean {
  const rise = c[1] - feet[1];
  if (rise > UNDERFOOT_HEIGHT || rise < -r) return false;
  // Distance to the capsule's axis segment (its hemispheres' centres).
  const low = feet[1] + radius;
  const high = feet[1] + Math.max(radius, height - radius);
  const y = clamp(c[1], low, high);
  const d = Math.hypot(c[0] - feet[0], c[1] - y, c[2] - feet[2]);
  return d <= radius + r + UNDERFOOT_GAP;
}

/** The speed (m/s) a foot moving at `footSpeed` sends an object off at: pushed, or kicked running. */
export const kickSpeed = (footSpeed: number, sprinting: boolean): number =>
  Math.max(0, footSpeed) * (sprinting ? 1 + KICK_RESTITUTION : 1);

/** The impulse (N·s) that brings a body of `massKg` moving at `along` (m/s) up to `target`. */
export const kickImpulse = (massKg: number, along: number, target: number): number =>
  massKg * Math.max(0, target - along);

/**
 * The velocity (m/s) a held object is let go at as one falls, running the way `facing` at `speed`:
 * a light one flies on out of the hand (it rolls away), a heavy one drops beside.
 */
export function fumbleVelocity(massKg: number, facing: number, speed: number, out: Vec3): Vec3 {
  const fx = -Math.sin(facing);
  const fz = -Math.cos(facing);
  if (massKg < FUMBLE_HEAVY_KG) {
    const on = 0.6 * Math.max(0, speed);
    out[0] = fx * on;
    out[1] = 1.2;
    out[2] = fz * on;
  } else {
    // Beside: to the right (the hand opening), hardly forward.
    const rx = Math.cos(facing);
    const rz = -Math.sin(facing);
    out[0] = rx * 0.5 + fx * 0.2;
    out[1] = 0;
    out[2] = rz * 0.5 + fz * 0.2;
  }
  return out;
}

// ---- The pose -------------------------------------------------------------------------------

/** One key of the fall: its time and the pose's values there (see `FALL_KEYS`). */
interface FallKey {
  readonly t: number;
  readonly phase: StumblePhase;
  /**
   * Hips along the facing (m); their height over the feet (m) — `STAND`: the standing hip height,
   * another negative value: that much under it.
   */
  readonly hipF: number;
  readonly hipY: number;
  readonly torso: number;
  /** The legs' angle from straight down, forward (rad, world). */
  readonly legs: number;
  readonly knee: number;
  readonly look: number;
  readonly hold: number;
  readonly roll: number;
  readonly hands: number;
  /** Where the palms go: from the hips along the facing (m) and out to each side (m). */
  readonly handF: number;
  readonly handS: number;
  /** How the segment that ends at this key eases: 'in' accelerates (falling), else smoothstep. */
  readonly ease: 'in' | 'smooth';
}

const STAND = -1;
/** The get-up's keys from sitting (2.35 s) on, stretched by RISE_SLOW_S over its 1.25 s. */
const RISE_STRETCH = (1.25 + RISE_SLOW_S) / 1.25;
const FALL_KEYS: readonly FallKey[] = [
  // prettier-ignore
  { t: 0, phase: 'slip', hipF: 0, hipY: STAND, torso: 0, legs: 0, knee: 0, look: 0, hold: 0, roll: 0, hands: 0, handF: 0, handS: 0.3, ease: 'smooth' },
  // The foot shoots forward over the object; the body starts back; the arms go out.
  // prettier-ignore
  { t: 0.14, phase: 'fall', hipF: 0.02, hipY: -0.06, torso: 0.14, legs: 0.5, knee: -0.1, look: 0.45, hold: 0.25, roll: 0.02, hands: 0.3, handF: -0.1, handS: 0.32, ease: 'smooth' },
  // Down: gravity takes it, faster and faster, onto the back (the hands break the fall).
  // prettier-ignore
  { t: FALL_IMPACT_S, phase: 'down', hipF: -DOWN_HIP_BACK, hipY: DOWN_HIP_Y, torso: LIE_TORSO, legs: LIE_LEGS, knee: -0.15, look: 1.2, hold: 1, roll: 0.06, hands: 1, handF: -0.05, handS: 0.32, ease: 'in' },
  // Lies a moment.
  // prettier-ignore
  { t: 1.5, phase: 'prop', hipF: -DOWN_HIP_BACK, hipY: DOWN_HIP_Y, torso: LIE_TORSO, legs: LIE_LEGS, knee: -0.2, look: 1.2, hold: 1, roll: 0.04, hands: 1, handF: -0.08, handS: 0.32, ease: 'smooth' },
  // Props up on the hands behind, sitting, the knees coming up.
  // prettier-ignore
  { t: 2.35, phase: 'rise', hipF: -DOWN_HIP_BACK, hipY: DOWN_HIP_Y, torso: 0.5, legs: 1.4, knee: -0.5, look: 0.15, hold: 1, roll: 0, hands: 1, handF: -0.28, handS: 0.25, ease: 'smooth' },
  // Over the feet in a crouch, pushing off the floor before the knees (slower: it hurt).
  // prettier-ignore
  { t: 2.35 + 0.65 * RISE_STRETCH, phase: 'stand', hipF: -0.08, hipY: 0.5, torso: -0.35, legs: 1.2, knee: -2, look: 0, hold: 0.4, roll: 0, hands: 0.4, handF: 0.3, handS: 0.22, ease: 'smooth' },
  // Up.
  // prettier-ignore
  { t: FALL_S, phase: 'stand', hipF: 0, hipY: STAND, torso: 0, legs: 0, knee: 0, look: 0, hold: 0, roll: 0, hands: 0, handF: 0.1, handS: 0.3, ease: 'smooth' },
];

/** From hitting the floor until sitting up (s): breathing shows. */
const LYING_FROM = FALL_IMPACT_S;
const LYING_TO = 2.35;

const smooth = (u: number) => {
  const x = clamp(u, 0, 1);
  return x * x * (3 - 2 * x);
};
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** How far behind the hips (m) the eye is with the torso tilted back by `torso` (rad). */
const eyeBehind = (torso: number, torsoLength: number) =>
  EYE_AHEAD * (1 - Math.cos(torso)) + torsoLength * Math.sin(torso);

/**
 * How far back (rad) the torso can go with `room` (m) of floor behind: lying, or sitting up with
 * the eye (EYE_AHEAD before the neck, tilted with it) no further back than the room.
 */
export function torsoRoom(room: number, torsoLength: number): number {
  const length = Math.max(0.1, torsoLength);
  const reach = room - DOWN_HIP_BACK;
  if (eyeBehind(LIE_TORSO, length) <= reach) return LIE_TORSO;
  if (eyeBehind(MIN_SIT_TORSO, length) >= reach) return MIN_SIT_TORSO;
  // Bisected (eyeBehind grows with the tilt up to LIE_TORSO): no allocation, a few steps.
  let lo = MIN_SIT_TORSO;
  let hi = LIE_TORSO;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (eyeBehind(mid, length) <= reach) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * The stumble's pose at its time `t`, for a body of `size` whose feet are at `feet` (world: the
 * palms' points on the floor are found from them). Written into `out`.
 */
export function sampleStumble(
  stumble: Readonly<StumbleState>,
  feet: Readonly<Vec3>,
  size: BodySize,
  out: StumblePose,
): StumblePose {
  return stumble.kind === 'brace'
    ? sampleBrace(stumble, feet, size, out)
    : sampleFall(stumble, feet, size, out);
}

/**
 * Where a brace's palms press (world): `BRACE_HAND_INSET` in from its edge, `BRACE_HAND_APART` to
 * each side, at the height of its `edge` (the top, or what lies on it where the palms land).
 */
export function bracePalms(stumble: Readonly<StumbleState>, outL: Vec3, outR: Vec3): void {
  const rx = Math.cos(stumble.facing);
  const rz = -Math.sin(stumble.facing);
  const [ex, ey, ez] = stumble.edge;
  const [nx, , nz] = stumble.normal;
  const mx = ex - nx * BRACE_HAND_INSET;
  const mz = ez - nz * BRACE_HAND_INSET;
  outL[0] = mx - rx * BRACE_HAND_APART;
  outL[1] = ey;
  outL[2] = mz - rz * BRACE_HAND_APART;
  outR[0] = mx + rx * BRACE_HAND_APART;
  outR[1] = ey;
  outR[2] = mz + rz * BRACE_HAND_APART;
}

/** How hard (0.6…1) a run at `speed` (m/s) throws the body: harder the faster. */
const strength = (speed: number) => 0.6 + 0.4 * clamp((speed - 2.75) / 1.75, 0, 1);

function sampleBrace(
  stumble: Readonly<StumbleState>,
  feet: Readonly<Vec3>,
  size: BodySize,
  out: StumblePose,
): StumblePose {
  const t = stumble.t;
  const s = strength(stumble.speed);
  // The bow (rad): flung forward over the hands (ease out), a little give, held, back up. The view
  // goes down to the palms as the body pitches (`hold`, over BRACE_LOOK_S: a nod no faster than
  // a few rad/s), and back up with it.
  let bow: number;
  if (t < 0.16) {
    const u = t / 0.16;
    bow = 0.6 * s * (1 - (1 - u) * (1 - u));
    out.phase = 'lunge';
  } else if (t < 0.32) {
    bow = lerp(0.6, 0.52, smooth((t - 0.16) / 0.16)) * s;
    out.phase = 'braced';
  } else if (t < 0.75) {
    bow = lerp(0.52, 0.5, (t - 0.32) / 0.43) * s;
    out.phase = 'braced';
  } else {
    const u = smooth((t - 0.75) / (BRACE_S - 0.75));
    bow = 0.5 * s * (1 - u);
    out.phase = u >= 1 ? 'stand' : 'push';
  }
  const hold = t < 0.75 ? smooth(t / BRACE_LOOK_S) : 1 - smooth((t - 0.75) / (BRACE_S - 0.75));
  const spine = SPINE_SHARE * size.height;
  out.bow = bow;
  out.dip = 0;
  out.eyeForward = spine * Math.sin(bow);
  out.eyeUp = -(spine * (1 - Math.cos(bow)) + EYE_AHEAD * Math.sin(bow));
  out.roll = 0;
  out.hipForward = 0;
  out.hipY = HIP_SHARE * size.height;
  out.torso = 0;
  out.thigh = 0;
  out.knee = 0;
  // The palms flat on the top, shoulder-wide, the arms out: down fast, up as it stands.
  out.handWeight = clamp(
    t < BRACE_HANDS_S ? smooth(t / BRACE_HANDS_S) : 1 - smooth((t - 0.85) / 0.35),
    0,
    1,
  );
  bracePalms(stumble, out.handL, out.handR);
  const fx = -Math.sin(stumble.facing);
  const fz = -Math.cos(stumble.facing);
  const mx = (out.handL[0] + out.handR[0]) / 2;
  const mz = (out.handL[2] + out.handR[2]) / 2;
  const ey = stumble.edge[1];
  // Where the view looks: down from the eye (where the bow has it) at the palms, `BRACE_FRAME`
  // over them, so they are in sight whatever the player looked at as they ran.
  const ahead = (mx - feet[0]) * fx + (mz - feet[2]) * fz - out.eyeForward;
  const below = feet[1] + size.eyeHeight + out.eyeUp - ey;
  out.look = clamp(BRACE_FRAME - Math.atan2(below, Math.max(0.05, ahead)), -BRACE_MAX_LOOK, 0);
  out.hold = hold;
  return out;
}

function sampleFall(
  stumble: Readonly<StumbleState>,
  feet: Readonly<Vec3>,
  size: BodySize,
  out: StumblePose,
): StumblePose {
  const t = clamp(stumble.t, 0, FALL_S);
  let i = 1;
  while (i < FALL_KEYS.length - 1 && (FALL_KEYS[i]?.t ?? FALL_S) <= t) i++;
  const a = FALL_KEYS[i - 1] ?? FALL_KEYS[0];
  const b = FALL_KEYS[i] ?? a;
  if (!a || !b) return out;
  const raw = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 1;
  const u = b.ease === 'in' ? raw * raw : smooth(raw);
  const hipH = HIP_SHARE * size.height;
  const torsoLength = Math.max(0.3, size.eyeHeight - hipH);
  // The torso goes no further back than the floor behind allows (sitting against a wall).
  const most = torsoRoom(stumble.room, torsoLength);
  const share = most / LIE_TORSO;
  const torsoOf = (k: FallKey) => Math.min(k.torso, most);
  const hipYOf = (k: FallKey) => (k.hipY === STAND ? hipH : k.hipY < 0 ? hipH + k.hipY : k.hipY);
  const torso = lerp(torsoOf(a), torsoOf(b), u);
  const legs = lerp(a.legs, b.legs, u);
  out.phase = raw >= 1 ? b.phase : a.phase;
  out.hipForward = lerp(a.hipF, b.hipF, u);
  out.hipY = lerp(hipYOf(a), hipYOf(b), u);
  out.torso = torso;
  out.bow = 0;
  out.thigh = legs - torso;
  out.knee = lerp(a.knee, b.knee, u);
  // Down, the view goes to the ceiling — less when it sits against a wall.
  out.look = lerp(a.look, b.look, u) * (0.4 + 0.6 * share);
  out.hold = lerp(a.hold, b.hold, u);
  out.dip = 0;
  out.roll = lerp(a.roll, b.roll, u);
  // The eye: up the torso from the hips, EYE_AHEAD before the neck's axis, tilted with it — where
  // BodyView draws the head (the hips EYE_AHEAD behind `hipForward`, as standing), so the view
  // is from inside it, never from the throat (owner, 2026-12-10).
  out.eyeForward = out.hipForward - eyeBehind(torso, torsoLength);
  out.eyeUp =
    out.hipY + torsoLength * Math.cos(torso) + EYE_AHEAD * Math.sin(torso) - size.eyeHeight;
  // Lying, breathing (faded in and out with the time down: no jump).
  const lying = clamp((t - LYING_FROM) / (LYING_TO - LYING_FROM), 0, 1);
  out.eyeUp += 0.004 * Math.sin(Math.PI * lying) * Math.sin(t * 2.4);
  // The palms on the floor about the hips.
  out.handWeight = clamp(lerp(a.hands, b.hands, u), 0, 1);
  const fx = -Math.sin(stumble.facing);
  const fz = -Math.cos(stumble.facing);
  const rx = Math.cos(stumble.facing);
  const rz = -Math.sin(stumble.facing);
  const along = out.hipForward + lerp(a.handF, b.handF, u);
  const side = lerp(a.handS, b.handS, u);
  const floor = feet[1] + 0.03;
  out.handL[0] = feet[0] + fx * along - rx * side;
  out.handL[1] = floor;
  out.handL[2] = feet[2] + fz * along - rz * side;
  out.handR[0] = feet[0] + fx * along + rx * side;
  out.handR[1] = floor;
  out.handR[2] = feet[2] + fz * along + rz * side;
  return out;
}

// ---- The view --------------------------------------------------------------------------------

/** The most (rad) a stumble's view pitches up or down (WorldRenderer's clamp while it tilts). */
export const STUMBLE_MAX_PITCH = 1.5;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** How far (0…1) the body has turned to the stumble's facing: eased in as it starts, out as it ends. */
export const stumbleBlend = (stumble: Readonly<StumbleState>): number =>
  Math.min(1, 1.8 * Math.sin(Math.PI * clamp(stumble.t / stumble.duration, 0, 1)));

/** The body's yaw during a stumble, the view's being `yaw`: turned towards its facing. */
export const stumbleBodyYaw = (stumble: Readonly<StumbleState>, yaw: number): number =>
  yaw + wrap(stumble.facing - yaw) * stumbleBlend(stumble);

/** The view's yaw during a stumble: `yaw`, no further than LOOK_TURN from the body's. */
export const stumbleViewYaw = (bodyYaw: number, yaw: number): number =>
  bodyYaw + clamp(wrap(yaw - bodyYaw), -LOOK_TURN, LOOK_TURN);

/** The view's pitch during a stumble: the player's `pitch` turned towards its look, its dip added. */
export const stumbleViewPitch = (pose: Readonly<StumblePose>, pitch: number): number =>
  clamp(pitch + (pose.look - pitch) * pose.hold + pose.dip, -STUMBLE_MAX_PITCH, STUMBLE_MAX_PITCH);

/**
 * The eye (world, into `out`) of a body in a stumble's \`pose\` whose feet are at `feet`, turned to
 * `bodyYaw`, its head to `viewYaw`: up the bowed or tilted torso as BodyView draws it, EYE_AHEAD
 * before the neck's axis the way the head is turned. The view is drawn from here, so it is always
 * inside the drawn head (owner, 2026-12-10: the view had left it, and showed the body cut open).
 */
export function stumbleEye(
  pose: Readonly<StumblePose>,
  eyeHeight: number,
  feet: Readonly<Vec3>,
  bodyYaw: number,
  viewYaw: number,
  out: Vec3,
): Vec3 {
  const s = Math.sin(bodyYaw);
  const c = Math.cos(bodyYaw);
  // The head's turn from the body moves the eye round the neck's axis, in the torso's frame (x
  // right, y up its axis, z back), tilted back by the fall and forward by the bow.
  const h = wrap(viewYaw - bodyYaw);
  const tilt = pose.torso - pose.bow;
  const lx = -Math.sin(h) * EYE_AHEAD;
  const k = (Math.cos(h) - 1) * EYE_AHEAD;
  const ly = k * Math.sin(tilt);
  const lz = -k * Math.cos(tilt);
  out[0] = feet[0] - s * pose.eyeForward + lx * c + lz * s;
  out[1] = feet[1] + eyeHeight + pose.eyeUp + ly;
  out[2] = feet[2] - c * pose.eyeForward - lx * s + lz * c;
  return out;
}
