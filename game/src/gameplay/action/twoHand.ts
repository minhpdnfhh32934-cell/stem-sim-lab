import type { Vec3 } from '../../core/math';
import type { AttachKind } from '../../simulation/experiment';

/**
 * Two-handed actions (owner, 2026-12-08): one hand steadies the receiving apparatus while the other
 * fits, loads, plugs or hangs the piece — the ball pushed into the launcher's barrel, the fingers
 * turning it to seat it, then withdrawn. When the piece is in the hand on the wrong side of the
 * socket, the hands first meet in front of the body and pass it across (`pass`), then the better
 * hand works it. Pure and allocation-free per frame: the player's body (BodyView), the physics
 * that carries the held object (through ActionSystem), the teacher's demonstration and the
 * assembly close-up all sample the same timeline.
 *
 * The working hand runs the assembly hand's eight phases (`HAND_PHASES`, their seconds per attach
 * kind `HAND_PROFILES`), after the optional hand-to-hand pass; the steadying hand has its own
 * track (out to the apparatus during reach, closing on it during grip, holding it until release
 * ends, back in return). Every output is continuous in time: nothing jumps between frames.
 */

export const HAND_PHASES = [
  'reach',
  'grip',
  'lift',
  'rotate',
  'align',
  'act',
  'release',
  'return',
] as const;
export type HandPhase = (typeof HAND_PHASES)[number];

/** The two-handed timeline: the hand-to-hand pass (only when the hands swap), then the eight. */
export const TWO_HAND_PHASES = ['pass', ...HAND_PHASES] as const;
export type TwoHandPhase = (typeof TWO_HAND_PHASES)[number];

/** −1 the left hand, +1 the right. */
export type HandSide = -1 | 1;

/** What the working hand does with the piece, per attach kind (shared with the assembly hand). */
export interface HandProfile {
  /** Seconds of each of the eight phases, in `HAND_PHASES` order. */
  readonly durations: readonly [number, number, number, number, number, number, number, number];
  /** How high (m) the piece is lifted over the straight carry line. */
  readonly liftM: number;
  /** How far (m) out of the socket's mouth the piece is lined up before it goes in. */
  readonly approachM: number;
  /** How far (rad) the fingers turn the piece in `rotate` to its seat's orientation. */
  readonly twistRad: number;
  /** The fingers' roll (rad) as they turn it. */
  readonly fingerRollRad: number;
  /** Wrist turns in `act` (a screw), else 0. */
  readonly turns: number;
}

export const HAND_PROFILES: Readonly<Record<AttachKind, HandProfile>> = {
  insert: {
    durations: [0.16, 0.18, 0.22, 0.24, 0.16, 0.26, 0.15, 0.18],
    liftM: 0.08,
    approachM: 0.085,
    twistRad: 0.65,
    fingerRollRad: 0.22,
    turns: 0,
  },
  screw: {
    durations: [0.15, 0.18, 0.2, 0.22, 0.15, 0.72, 0.15, 0.18],
    liftM: 0.07,
    approachM: 0.045,
    twistRad: 0.5,
    fingerRollRad: 0.28,
    turns: 3,
  },
  clip: {
    durations: [0.15, 0.18, 0.2, 0.22, 0.15, 0.24, 0.14, 0.17],
    liftM: 0.08,
    approachM: 0.065,
    twistRad: 0.55,
    fingerRollRad: 0.2,
    turns: 0,
  },
  hang: {
    durations: [0.15, 0.18, 0.22, 0.2, 0.16, 0.26, 0.14, 0.17],
    liftM: 0.11,
    approachM: 0.06,
    twistRad: 0.45,
    fingerRollRad: 0.18,
    turns: 0,
  },
  place: {
    durations: [0.15, 0.18, 0.2, 0.22, 0.15, 0.22, 0.14, 0.17],
    liftM: 0.09,
    approachM: 0.065,
    twistRad: 0.5,
    fingerRollRad: 0.18,
    turns: 0,
  },
};

/** AFFORDANCE: seconds the hands take to meet in front of the body and pass the piece across. */
export const PASS_SECONDS = 0.7;
/** Within the pass (shares of it): the piece reaches the meeting point… */
const PASS_MEET = 0.45;
/** …the receiving fingers close over this span, the giving ones open over the next. */
const PASS_TAKE: readonly [number, number] = [0.35, 0.7];
const PASS_GIVE: readonly [number, number] = [0.55, 0.9];
/** The steadying hand's fingers closed on the apparatus, and how far they stay open coming to it. */
const STEADY_GRIP = 0.9;
const STEADY_OPEN = 0.15;
/** After a pass, the share of its way to the apparatus the steadying hand makes during reach. */
const STEADY_REACH = 0.6;
/** How far (m) the working hand backs out of the mouth in `return`. */
const WITHDRAW_M = 0.16;
/** An extra arc (m) a hung piece makes over its hook (as the assembly hand's `hang`). */
const HANG_ARC_M = 0.045;
/**
 * AFFORDANCE: a socket this close (m) to the apparatus' middle, across the view, has no better
 * side: the hand holding the piece works it (no needless pass).
 */
export const SIDE_DEAD_ZONE_M = 0.02;
/** How far (m) from the top's middle, at most, the steadying palm rests towards its side. */
const STEADY_ASIDE_M = 0.15;

export interface HandPlan {
  /** The hand that fits the piece. */
  readonly insert: HandSide;
  /** The hand that steadies the apparatus. */
  readonly steady: HandSide;
  /** Whether the piece goes from one hand to the other first. */
  readonly swap: boolean;
}

const PLAN_RIGHT: HandPlan = Object.freeze({ insert: 1, steady: -1, swap: false });
const PLAN_LEFT: HandPlan = Object.freeze({ insert: -1, steady: 1, swap: false });
const PLAN_TO_RIGHT: HandPlan = Object.freeze({ insert: 1, steady: -1, swap: true });
const PLAN_TO_LEFT: HandPlan = Object.freeze({ insert: -1, steady: 1, swap: true });

/** How far (m) `to` lies to the right of `from` for someone facing `yaw` (rad; yaw 0 looks −z). */
export function lateralOffset(yaw: number, from: Readonly<Vec3>, to: Readonly<Vec3>): number {
  return (to[0] - from[0]) * Math.cos(yaw) - (to[2] - from[2]) * Math.sin(yaw);
}

/**
 * Which hand fits and which steadies: the hand on the socket's side (`lateral`, m to the right of
 * the apparatus' middle, `lateralOffset`) fits, the other steadies the apparatus. `holding`: the
 * hand the piece is in now (null: in neither, it is taken from the bench). The piece changes hands
 * only when it is in the other hand and the socket clearly is on one side (`deadZone`).
 */
export function planHands(
  holding: HandSide | null,
  lateral: number,
  deadZone = SIDE_DEAD_ZONE_M,
): HandPlan {
  const best: HandSide = lateral > deadZone ? 1 : lateral < -deadZone ? -1 : (holding ?? 1);
  const swap = holding !== null && holding !== best;
  if (best === 1) return swap ? PLAN_TO_RIGHT : PLAN_RIGHT;
  return swap ? PLAN_TO_LEFT : PLAN_LEFT;
}

/** What the receiving apparatus offers the hands (world, m). */
export interface TwoHandSocket {
  /** Where the piece ends, seated. */
  readonly seat: Vec3;
  /** Unit direction out of the socket's mouth, the way the piece comes in from. */
  readonly axis: Vec3;
  /** From the seat out to the mouth along `axis` (a barrel's depth; 0: the mouth is the seat). */
  depth: number;
  /** The middle of the apparatus' top, where the steadying hand rests on it. */
  readonly top: Vec3;
  /** Half its width (m), across: the steadying palm rests within it. */
  halfWidth: number;
  /**
   * How the piece goes on there when the apparatus says (a fitting step's own: hung, screwed,
   * clipped), else null: the action's own kind.
   */
  kind: AttachKind | null;
}

export function createTwoHandSocket(): TwoHandSocket {
  return {
    seat: [0, 0, 0],
    axis: [0, 1, 0],
    depth: 0,
    top: [0, 0, 0],
    halfWidth: 0.1,
    kind: null,
  };
}

/** The socket's mouth: `depth` out of the seat along the axis, into `out`. */
export function mouthOf(socket: Readonly<TwoHandSocket>, out: Vec3): Vec3 {
  for (let i = 0; i < 3; i++) out[i] = (socket.seat[i] ?? 0) + (socket.axis[i] ?? 0) * socket.depth;
  return out;
}

/** AFFORDANCE: the steadying hand holds an apparatus at most this far (m, across) from the seat. */
export const STEADY_SPAN_M = 0.3;

/**
 * The socket's steadying place on an apparatus (a fitting's holder, a circuit board) whose middle
 * is at (`midX`, `midZ`) and whose footprint is `sizeX` × `sizeZ` (m): `top` from the seat towards
 * that middle, at most STEADY_SPAN_M off, at height `y` — so the seat's side of the apparatus picks
 * the hand that fits; `halfWidth` its half width, within that span.
 */
export function steadyTowards(
  socket: TwoHandSocket,
  midX: number,
  y: number,
  midZ: number,
  sizeX: number,
  sizeZ: number,
): void {
  const { seat, top } = socket;
  const dx = midX - seat[0];
  const dz = midZ - seat[2];
  const off = Math.hypot(dx, dz);
  const k = off > STEADY_SPAN_M ? STEADY_SPAN_M / off : 1;
  top[0] = seat[0] + dx * k;
  top[1] = y;
  top[2] = seat[2] + dz * k;
  socket.halfWidth = Math.min(STEADY_SPAN_M, Math.max(sizeX, sizeZ) / 2);
}

/**
 * Where the steadying palm rests (world, into `out`): on the apparatus' top, towards its own side
 * (`side`) for someone facing `yaw`, within the top's half width — away from the working hand.
 */
export function steadyPoint(
  socket: Readonly<TwoHandSocket>,
  yaw: number,
  side: HandSide,
  out: Vec3,
): Vec3 {
  const aside = side * Math.min(STEADY_ASIDE_M, Math.max(0, socket.halfWidth) * 0.6);
  out[0] = socket.top[0] + Math.cos(yaw) * aside;
  out[1] = socket.top[1];
  out[2] = socket.top[2] - Math.sin(yaw) * aside;
  return out;
}

/** One hand's part at a moment. */
export interface HandTrack {
  /** How much it acts (0: its own pose, at rest or as it was; 1: where the action has it). */
  weight: number;
  /** Where it is between the piece (0) and its target on the apparatus (1). */
  onTarget: number;
  /** Its fingers: 0 open, 1 closed on what it holds. */
  grip: number;
}

export interface TwoHandSample {
  phase: TwoHandPhase;
  /** Progress 0–1 within the phase, and over the whole action. */
  phaseT: number;
  progress: number;
  /** Seconds into the eight-phase hand timeline (the assembly hand's `t`): 0 during the pass. */
  handT: number;
  /** Whether the piece set out from the meeting point (it changed hands) rather than the hold. */
  fromMeet: boolean;
  /** During the pass: the piece's share of the way from the hold to the meeting point. */
  passT: number;
  /** The piece's share of the way from where it set out to its line-up before the mouth. */
  carry: number;
  /** Lift (m) over the straight carry line. */
  liftM: number;
  /** How far (m) out of the mouth along the axis the piece is (0: in the mouth). */
  approachM: number;
  /** Its share of the way from the mouth down to the seat (rolled in, pushed home). */
  slide: number;
  /** How far (m) the working hand has backed out of the mouth. */
  withdrawM: number;
  /** The piece's remaining turn (rad) about the axis to its seat's orientation. */
  twist: number;
  /** The working fingers' roll (rad) as they turn the piece. */
  fingerRoll: number;
  /** Share of the piece in the receiving hand during the pass (1 once it has it). */
  transfer: number;
  /** Whether the piece is seated (the action takes effect then). */
  seated: boolean;
  readonly insert: HandTrack;
  readonly steady: HandTrack;
}

export function createTwoHandSample(): TwoHandSample {
  return {
    phase: 'reach',
    phaseT: 0,
    progress: 0,
    handT: 0,
    fromMeet: false,
    passT: 0,
    carry: 0,
    liftM: 0,
    approachM: 0,
    slide: 0,
    withdrawM: 0,
    twist: 0,
    fingerRoll: 0,
    transfer: 0,
    seated: false,
    insert: { weight: 0, onTarget: 0, grip: 0 },
    steady: { weight: 0, onTarget: 0, grip: 0 },
  };
}

const clamp01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** Eased share of the way through [a, b] at x. */
const span = (x: number, a: number, b: number) => smooth((x - a) / (b - a));

/**
 * AFFORDANCE: whole arms (the player's, the teacher's) go further than the close-up hand's fingers:
 * their two-handed actions run the phases this much slower (`scale`), so a hand out to the
 * apparatus moves at a reach's pace (about 2 m/s at most), not a flick's.
 */
export const ARM_SCALE = 1.25;
/**
 * AFFORDANCE: both hands back to rest take at least this long (s, before `scale`): from an
 * apparatus on the floor that is half a metre, at a hand's pace.
 */
export const RETURN_MIN_S = 0.45;

/** Seconds of hand phase `i` (`HAND_PHASES` order) of `kind`, scaled; `return` at least RETURN_MIN_S. */
function phaseSeconds(kind: AttachKind, i: number, scale: number): number {
  const d = HAND_PROFILES[kind].durations[i] ?? 0;
  return (i === 7 ? Math.max(d, RETURN_MIN_S) : d) * scale;
}

/**
 * The speed (`scale`) at which the eight hand phases of `kind` last `seconds` (an action's own
 * length: a quick plug, a fit); none given, the arms' own pace (ARM_SCALE).
 */
export function scaleFor(kind: AttachKind, seconds?: number): number {
  return seconds === undefined ? ARM_SCALE : seconds / handSeconds(kind);
}

/** Seconds of the eight hand phases for `kind` in a two-handed action (scaled). */
export function handSeconds(kind: AttachKind, scale = 1): number {
  let total = 0;
  for (let i = 0; i < 8; i++) total += phaseSeconds(kind, i, scale);
  return total;
}

/** Seconds of the whole two-handed action: the pass (when the hands swap) and the eight phases. */
export function twoHandSeconds(kind: AttachKind, swap: boolean, scale = 1): number {
  return (swap ? PASS_SECONDS * scale : 0) + handSeconds(kind, scale);
}

/** When (s) the piece is seated — the end of `release`, the hand opened and the piece home. */
export function twoHandSeatedAt(kind: AttachKind, swap: boolean, scale = 1): number {
  return twoHandSeconds(kind, swap, scale) - phaseSeconds(kind, 7, scale);
}

/** Start and end (s) of each phase, the pass only when the hands swap (tests, inspection). */
export function twoHandBounds(
  kind: AttachKind,
  swap: boolean,
  scale = 1,
): readonly { readonly phase: TwoHandPhase; readonly start: number; readonly end: number }[] {
  const out: { phase: TwoHandPhase; start: number; end: number }[] = [];
  let at = 0;
  if (swap) {
    out.push({ phase: 'pass', start: 0, end: PASS_SECONDS * scale });
    at = PASS_SECONDS * scale;
  }
  HAND_PHASES.forEach((phase, i) => {
    const end = at + phaseSeconds(kind, i, scale);
    out.push({ phase, start: at, end });
    at = end;
  });
  return out;
}

/**
 * The two-handed action for `kind` at `t` (s) into `out`, the hands as `swap` says; `scale` its
 * speed (reduced motion: shorter, every phase still done). Returns true while it lasts.
 */
export function sampleTwoHand(
  kind: AttachKind,
  swap: boolean,
  t: number,
  out: TwoHandSample,
  scale = 1,
): boolean {
  const profile = HAND_PROFILES[kind];
  const total = twoHandSeconds(kind, swap, scale);
  const at = t <= 0 ? 0 : t >= total ? total : t;
  const pass = swap ? PASS_SECONDS * scale : 0;
  out.progress = total > 0 ? at / total : 1;
  out.fromMeet = swap;
  out.seated = at >= twoHandSeatedAt(kind, swap, scale) - 1e-9;
  const ins = out.insert;
  const st = out.steady;
  // Defaults: the piece in the working hand, out of the mouth, the steadying hand on the apparatus.
  out.handT = 0;
  out.passT = swap ? 1 : 0;
  out.carry = 0;
  out.liftM = 0;
  out.approachM = profile.approachM;
  out.slide = 0;
  out.withdrawM = 0;
  out.twist = profile.twistRad;
  out.fingerRoll = 0;
  out.transfer = 1;
  ins.weight = 1;
  ins.onTarget = 0;
  ins.grip = 1;
  st.weight = 1;
  st.onTarget = 1;
  st.grip = STEADY_GRIP;

  if (at < pass) {
    // The hands meet before the chest: the piece comes to the middle, the other hand comes up to
    // it and closes on it before the first lets go (both hold it a moment: nothing is dropped).
    const x = at / pass;
    out.phase = 'pass';
    out.phaseT = x;
    out.passT = span(x, 0, PASS_MEET);
    out.carry = 0;
    out.transfer = span(x, PASS_MEET, PASS_GIVE[1]);
    ins.weight = span(x, 0, PASS_MEET);
    ins.grip = span(x, PASS_TAKE[0], PASS_TAKE[1]);
    st.weight = 1;
    st.onTarget = 0;
    st.grip = 1 - (1 - STEADY_OPEN) * span(x, PASS_GIVE[0], PASS_GIVE[1]);
    return t < total;
  }

  const handT = at - pass;
  const d = profile.durations;
  let index = 7;
  let start = 0;
  let length = phaseSeconds(kind, 7, scale);
  for (let i = 0, acc = 0; i < 8; i++) {
    const len = phaseSeconds(kind, i, scale);
    if (handT < acc + len || i === 7) {
      index = i;
      start = acc;
      length = len;
      break;
    }
    acc += len;
  }
  const phase = HAND_PHASES[index] ?? 'return';
  const raw = length > 1e-9 ? clamp01((handT - start) / length) : 1;
  const u = smooth(raw);
  out.phase = phase;
  out.phaseT = raw;
  // The close-up hand's own time (its phases unscaled): the same phase, as far through it.
  let own = 0;
  for (let i = 0; i < index; i++) own += d[i] ?? 0;
  out.handT = own + raw * (d[index] ?? 0);
  // The steadying hand: from the pass it is already up (on the piece); else it rises from rest,
  // over reach and grip (an arm's way out, not a flick).
  const steadyFrom = swap ? STEADY_OPEN : 0;

  switch (phase) {
    case 'reach':
      // The working hand carries the piece out towards the socket; the other goes to the apparatus
      // (from the piece it gave across, most of the way now, the rest as it closes on it).
      out.carry = 0.4 * u;
      st.weight = swap ? 1 : STEADY_REACH * u;
      st.onTarget = swap ? STEADY_REACH * u : 1;
      st.grip = steadyFrom + (STEADY_OPEN - steadyFrom) * u;
      break;
    case 'grip':
      // The steadying hand arrives and closes on the apparatus; the piece comes on.
      out.carry = 0.4 + 0.15 * u;
      st.weight = swap ? 1 : STEADY_REACH + (1 - STEADY_REACH) * u;
      st.onTarget = swap ? STEADY_REACH + (1 - STEADY_REACH) * u : 1;
      st.grip = STEADY_OPEN + (STEADY_GRIP - STEADY_OPEN) * span(raw, 0.35, 1);
      break;
    case 'lift':
      out.carry = 0.55 + 0.25 * u;
      out.liftM = profile.liftM * Math.sin(raw * Math.PI * 0.5);
      break;
    case 'rotate':
      // The fingers turn the piece to its seat's orientation.
      out.carry = 0.8 + 0.2 * u;
      out.liftM = profile.liftM;
      out.twist = profile.twistRad * (1 - u);
      out.fingerRoll = profile.fingerRollRad * Math.sin(raw * Math.PI);
      break;
    case 'align':
      // Square in front of the mouth, on its axis.
      out.carry = 1;
      out.liftM = profile.liftM * (1 - u) + (kind === 'hang' ? HANG_ARC_M * u : 0);
      out.twist = 0;
      break;
    case 'act': {
      out.carry = 1;
      out.twist = 0;
      if (kind === 'screw') {
        // Turn after turn, threading home; the fingers re-grip between turns.
        const cycle = raw * profile.turns;
        const turn = Math.min(profile.turns - 1, Math.floor(cycle));
        const local = cycle - turn;
        const drive = smooth(local / 0.68);
        const done = (turn + (local < 0.68 ? drive : 1)) / profile.turns;
        out.approachM = profile.approachM * (1 - done);
        out.fingerRoll = profile.fingerRollRad * Math.sin(Math.PI * clamp01(local / 0.68));
      } else if (kind === 'hang') {
        const drop = u;
        out.liftM = HANG_ARC_M * (1 - drop) + 0.025 * Math.sin(raw * Math.PI);
        out.approachM = profile.approachM * (1 - drop);
      } else {
        // Pushed in, the last of it a firm seat; the fingers give it a last small turn.
        const push =
          raw < 0.82 ? smooth(raw / 0.82) * 0.92 : 0.92 + 0.08 * smooth((raw - 0.82) / 0.18);
        out.approachM = profile.approachM * (1 - push);
        out.fingerRoll = 0.35 * profile.fingerRollRad * Math.sin(raw * Math.PI);
      }
      break;
    }
    case 'release':
      // The fingers open at the mouth; the piece goes home (a ball rolls down the barrel).
      out.carry = 1;
      out.approachM = 0;
      out.twist = 0;
      out.slide = u;
      ins.grip = 1 - u;
      break;
    case 'return':
      // The working hand backs out along the axis, the steadying hand lets go; both drop to rest.
      out.carry = 1;
      out.approachM = 0;
      out.twist = 0;
      out.slide = 1;
      out.withdrawM = WITHDRAW_M * u;
      ins.weight = 1 - u;
      ins.grip = 0;
      st.weight = 1 - u;
      st.grip = STEADY_GRIP * (1 - u);
      break;
  }
  return t < total;
}

/**
 * The two-handed timeline at `progress` (0–1) of its way, however long the work lasts (the
 * teacher's demonstration times its own jobs): the same phases in the same proportions, without a
 * pass (the teacher works with the hand on the socket's side). Returns true while it lasts.
 */
export function sampleTwoHandAt(kind: AttachKind, progress: number, out: TwoHandSample): boolean {
  return sampleTwoHand(kind, false, progress * twoHandSeconds(kind, false), out);
}

/** Where the action's places are (world, m), fixed when it starts. */
export interface TwoHandAnchors {
  /** Where the piece was held when it started. */
  readonly carry: Vec3;
  /** Where the hands meet to pass it across, before the chest. */
  readonly meet: Vec3;
  /** The steadying palm's place on the apparatus (`steadyPoint`). */
  readonly steady: Vec3;
  readonly socket: TwoHandSocket;
}

export function createTwoHandAnchors(): TwoHandAnchors {
  return { carry: [0, 0, 0], meet: [0, 0, 0], steady: [0, 0, 0], socket: createTwoHandSocket() };
}

/** The piece's centre and the two palms' centres (world, m), written in place. */
export interface TwoHandPoints {
  readonly object: Vec3;
  readonly insert: Vec3;
  readonly steady: Vec3;
}

export function createTwoHandPoints(): TwoHandPoints {
  return { object: [0, 0, 0], insert: [0, 0, 0], steady: [0, 0, 0] };
}

/**
 * Where the piece and the palms are for sample `s` and the places `a` (into `out`, no allocation).
 * The piece: from the hold (or the meeting point) out to its line-up before the mouth with a lift,
 * in along the axis to the mouth, then home to the seat. The working palm holds it to the mouth
 * and stays there as it goes home, then backs out; the steadying palm goes from the piece (it held
 * it before the pass) to its place on the apparatus.
 */
export function twoHandPoints(
  s: Readonly<TwoHandSample>,
  a: Readonly<TwoHandAnchors>,
  out: TwoHandPoints,
): TwoHandPoints {
  const { seat, axis, depth } = a.socket;
  const o = out.object;
  const p = out.insert;
  if (s.phase === 'pass') {
    for (let i = 0; i < 3; i++) {
      const v = (a.carry[i] ?? 0) + ((a.meet[i] ?? 0) - (a.carry[i] ?? 0)) * s.passT;
      o[i] = v;
      p[i] = v;
    }
  } else {
    const from = s.fromMeet ? a.meet : a.carry;
    for (let i = 0; i < 3; i++) {
      const mouth = (seat[i] ?? 0) + (axis[i] ?? 0) * depth;
      const ax = axis[i] ?? 0;
      const f = from[i] ?? 0;
      const lift = i === 1 ? s.liftM : 0;
      const piece = mouth + ax * (s.approachM - depth * s.slide);
      const palm = mouth + ax * (s.approachM + s.withdrawM);
      o[i] = f + (piece - f) * s.carry + lift;
      p[i] = f + (palm - f) * s.carry + lift;
    }
  }
  const q = out.steady;
  const k = s.steady.onTarget;
  for (let i = 0; i < 3; i++) q[i] = (o[i] ?? 0) + ((a.steady[i] ?? 0) - (o[i] ?? 0)) * k;
  return out;
}
