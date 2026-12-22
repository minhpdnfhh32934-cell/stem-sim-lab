import { clamp, type Vec3 } from '../../core/math';
import type { ClimbState } from '../../game/GameState';
import type { World, WorldEntity } from '../../world/World';
import { smooth01 } from '../action/reach';
import { EYE_AHEAD, LOOK_TURN, SPINE_SHARE } from './stumble';

/** Minimum surface height (m) above feet to trigger a climb (lower steps are jumped/stepped). */
export const CLIMB_MIN_HEIGHT = 0.28;
/** Maximum surface height (m) above feet that a player can climb onto. */
export const CLIMB_MAX_HEIGHT = 1.2;
/** Surfaces taller than CLIMB_MAX_HEIGHT up to this height (m) trigger a "too high" hint. */
export const CLIMB_TOO_HIGH_MAX = 2.6;
/** Max horizontal distance (m) from player centre to the closest bench edge to initiate a climb. */
export const CLIMB_MAX_DIST = 0.78;
/** Minimum horizontal width/depth (m) of a surface's top to be climbable. */
export const CLIMB_MIN_SPAN = 0.38;
/** Minimum dot product between player facing and inward edge normal (cos 60° = 0.5). */
export const CLIMB_FACING_COS = 0.5;
/** Extra vertical clearance (m) required above the player's head on top of the surface. */
export const CLIMB_HEADROOM_MARGIN = 0.05;
/** Duration (s) of a full climb-up onto a bench (reach, push up, knee on top, follow, stand). */
export const CLIMB_UP_S = 1.15;
/** Duration (s) of a short climb-down off a bench edge. */
export const CLIMB_DOWN_S = 0.55;
/** Distance (m) outside the bench edge where the player stands when approaching or descending. */
export const CLIMB_STAND_OFFSET = 0.38;
/** Slow walking speed threshold (m/s) below which stepping off an edge plays a short climb-down. */
export const CLIMB_DOWN_SLOW_SPEED = 1.15;

/** Result of probing space for a climb landing and rise path. */
export type ClimbClearance = 'ok' | 'ceiling' | 'cluttered';

/** Physics queries needed to verify climb safety (implemented by PhysicsSystem). */
export interface ClimbSpaceProbe {
  /** Whether the player can rise from `from` and stand safely at `to` on top of `benchId`. */
  checkClimbSpace(
    from: Readonly<Vec3>,
    to: Readonly<Vec3>,
    benchId: string,
    topY: number,
  ): ClimbClearance;
  /**
   * Floor Y (m) directly under `(x, z)` starting below `fromY`, or null if no solid floor lies
   * within `[CLIMB_MIN_HEIGHT, CLIMB_MAX_HEIGHT]` below `fromY` or the landing space is blocked.
   */
  checkDropFloor(from: Readonly<Vec3>, x: number, z: number, benchId: string): number | null;
}

/** A candidate bench edge found in front of the player. */
export interface ClimbCandidate {
  readonly entity: WorldEntity;
  readonly edge: Vec3;
  readonly normal: Vec3;
  readonly topY: number;
  readonly rise: number;
  readonly dist: number;
  readonly depth: number;
  readonly tooHigh: boolean;
}

/** Full-body and first-person climb pose sampled at `climb.t` (written in place, zero allocation). */
export interface ClimbPose {
  /** World-space left palm press target on the bench edge. */
  readonly handL: Vec3;
  /** World-space right palm press target on the bench edge. */
  readonly handR: Vec3;
  /** 0..1 blend weight for hands pressing on the bench edge. */
  handWeight: number;
  /** Torso forward lean (rad, positive bows forward). */
  spineBow: number;
  /** Visual body crouch / hip drop (m, positive drops hips lower). */
  hipDrop: number;
  /** Visual forward lean offset along inward normal (m) for a smooth body (and eye) arc. */
  bodyForward: number;
  /** Subtle camera downward glance (rad, negative looks down toward hands). */
  glance: number;
  thighL: number;
  shinL: number;
  footL: number;
  thighR: number;
  shinR: number;
  footR: number;
  phase: 'reach' | 'push' | 'knee' | 'follow' | 'stand' | 'descend';
}

export function createClimbPose(): ClimbPose {
  return {
    handL: [0, 0, 0],
    handR: [0, 0, 0],
    handWeight: 0,
    spineBow: 0,
    hipDrop: 0,
    bodyForward: 0,
    glance: 0,
    thighL: 0,
    shinL: 0,
    footL: 0,
    thighR: 0,
    shinR: 0,
    footR: 0,
    phase: 'reach',
  };
}

/** Whether `entity` is a static furniture/work-surface item that could be climbed (or rejected if too high). */
export function isClimbableFurniture(entity: WorldEntity): boolean {
  const { item } = entity;
  if (item.physical.body !== 'static') return false;
  if (item.category !== 'furniture' && !item.tags.includes('work-surface')) return false;
  // Chairs have backrests and beds are for lying down, not flat tabletops.
  if (item.id === 'chair' || item.rest?.kind === 'lie') return false;
  const [w, , d] = item.visual.size;
  return Math.min(w, d) >= CLIMB_MIN_SPAN;
}

/** Entity yaw about +Y (rad). */
export function entityYaw(entity: WorldEntity): number {
  return 2 * Math.atan2(entity.pose.rotation[1], entity.pose.rotation[3]);
}

/**
 * Finds the nearest climbable surface edge in front of the player within `CLIMB_MAX_DIST` and
 * `CLIMB_FACING_COS`. Prefers valid-height surfaces (`[CLIMB_MIN_HEIGHT, CLIMB_MAX_HEIGHT]`); if
 * none match, returns the nearest too-high furniture surface (`<= CLIMB_TOO_HIGH_MAX`) so the
 * caller can show a hint.
 */
export function findClimbCandidate(
  world: World,
  feet: Readonly<Vec3>,
  yaw: number,
  maxDist = CLIMB_MAX_DIST,
  minFacingCos = CLIMB_FACING_COS,
): ClimbCandidate | null {
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);
  let bestOk: ClimbCandidate | null = null;
  let bestHigh: ClimbCandidate | null = null;

  for (const entity of world.allEntities()) {
    if (!isClimbableFurniture(entity)) continue;
    const [w, h, d] = entity.item.visual.size;
    const hx = w / 2;
    const hz = d / 2;
    const topY = entity.pose.position[1] + h / 2;
    const rise = topY - feet[1];
    if (rise < CLIMB_MIN_HEIGHT || rise > CLIMB_TOO_HIGH_MAX) continue;

    const eYaw = entityYaw(entity);
    const c = Math.cos(eYaw);
    const s = Math.sin(eYaw);
    const dx = feet[0] - entity.pose.position[0];
    const dz = feet[2] - entity.pose.position[2];
    // World offset → entity-local XZ (inverse of +Y rotation).
    const lx = c * dx - s * dz;
    const lz = s * dx + c * dz;
    const cx = clamp(lx, -hx, hx);
    const cz = clamp(lz, -hz, hz);
    const ex = lx - cx;
    const ez = lz - cz;
    const dist = Math.hypot(ex, ez);
    // Already inside footprint (standing on top or underneath) or too far away.
    if (dist < 1e-4 || dist > maxDist) continue;

    // Outward normal in local XZ, then rotated back to world XZ.
    const lnx = ex / dist;
    const lnz = ez / dist;
    const wnx = c * lnx + s * lnz;
    const wnz = -s * lnx + c * lnz;
    // Player must face into the bench edge (dot with inward normal).
    const facingDot = -(fwdX * wnx + fwdZ * wnz);
    if (facingDot < minFacingCos) continue;

    const edgeX = entity.pose.position[0] + c * cx + s * cz;
    const edgeZ = entity.pose.position[2] - s * cx + c * cz;
    // Surface depth along the inward direction (local X or Z depending on which face was hit).
    const depth = Math.abs(lnx) >= Math.abs(lnz) ? w : d;
    const tooHigh = rise > CLIMB_MAX_HEIGHT;
    const candidate: ClimbCandidate = {
      entity,
      edge: [edgeX, topY, edgeZ],
      normal: [wnx, 0, wnz],
      topY,
      rise,
      dist,
      depth,
      tooHigh,
    };
    if (tooHigh) {
      if (!bestHigh || dist < bestHigh.dist) bestHigh = candidate;
    } else if (!bestOk || dist < bestOk.dist) {
      bestOk = candidate;
    }
  }
  return bestOk ?? bestHigh;
}

/**
 * Picks a physics-safe landing point on top of `candidate` inward from its edge, probing from a
 * comfortable inset down to a narrower edge foothold (e.g. beside an apparatus on a bench).
 */
export function resolveClimbLanding(
  candidate: ClimbCandidate,
  from: Readonly<Vec3>,
  probe: ClimbSpaceProbe,
): { ok: true; to: Vec3 } | { ok: false; reason: 'ceiling' | 'cluttered' } {
  const maxInset = Math.min(0.24, candidate.depth * 0.45);
  const insets = [maxInset, Math.min(0.14, candidate.depth * 0.35), 0.04];
  let sawCluttered = false;
  let sawCeiling = false;
  for (let i = 0; i < insets.length; i++) {
    const inset = insets[i];
    if (inset === undefined || inset < 0.03) continue;
    const to: Vec3 = [
      candidate.edge[0] - candidate.normal[0] * inset,
      candidate.topY,
      candidate.edge[2] - candidate.normal[2] * inset,
    ];
    const check = probe.checkClimbSpace(from, to, candidate.entity.id, candidate.topY);
    if (check === 'ok') return { ok: true, to };
    if (check === 'cluttered') sawCluttered = true;
    else sawCeiling = true;
  }
  return { ok: false, reason: sawCluttered ? 'cluttered' : sawCeiling ? 'ceiling' : 'cluttered' };
}

/**
 * Finds the best climbable bench next to `targetPos` (for ActionSystem when a target like the
 * inclined-plane knob is above standing reach), along with the floor approach point beside the
 * bench edge and the landing spot on top.
 */
export interface BenchApproachPlan {
  readonly entity: WorldEntity;
  readonly approach: Vec3;
  readonly edge: Vec3;
  readonly normal: Vec3;
  readonly to: Vec3;
  readonly facing: number;
}

export function planBenchClimbForTarget(
  world: World,
  playerFeet: Readonly<Vec3>,
  targetPos: Readonly<Vec3>,
  probe: ClimbSpaceProbe,
): { ok: true; plan: BenchApproachPlan } | { ok: false; reason: 'none' | 'ceiling' | 'cluttered' } {
  let bestEntity: WorldEntity | null = null;
  let bestDist = Infinity;

  for (const entity of world.allEntities()) {
    if (!isClimbableFurniture(entity)) continue;
    const [w, h, d] = entity.item.visual.size;
    const topY = entity.pose.position[1] + h / 2;
    const rise = topY - playerFeet[1];
    if (rise < CLIMB_MIN_HEIGHT || rise > CLIMB_MAX_HEIGHT) continue;
    const eYaw = entityYaw(entity);
    const c = Math.cos(eYaw);
    const s = Math.sin(eYaw);
    const dx = targetPos[0] - entity.pose.position[0];
    const dz = targetPos[2] - entity.pose.position[2];
    const lx = c * dx - s * dz;
    const lz = s * dx + c * dz;
    const cx = clamp(lx, -w / 2, w / 2);
    const cz = clamp(lz, -d / 2, d / 2);
    const dist = Math.hypot(lx - cx, lz - cz);
    // Must be supporting or right beside the target (within 1.0 m horizontally).
    if (dist <= 1.0 && dist < bestDist) {
      bestDist = dist;
      bestEntity = entity;
    }
  }
  if (!bestEntity) return { ok: false, reason: 'none' };

  const [w, h, d] = bestEntity.item.visual.size;
  const hx = w / 2;
  const hz = d / 2;
  const topY = bestEntity.pose.position[1] + h / 2;
  const eYaw = entityYaw(bestEntity);
  const c = Math.cos(eYaw);
  const s = Math.sin(eYaw);

  // Project player and target into bench local XZ to pick the edge on the player's side nearest target.
  const plx =
    c * (playerFeet[0] - bestEntity.pose.position[0]) -
    s * (playerFeet[2] - bestEntity.pose.position[2]);
  const plz =
    s * (playerFeet[0] - bestEntity.pose.position[0]) +
    c * (playerFeet[2] - bestEntity.pose.position[2]);
  const tlx =
    c * (targetPos[0] - bestEntity.pose.position[0]) -
    s * (targetPos[2] - bestEntity.pose.position[2]);
  const tlz =
    s * (targetPos[0] - bestEntity.pose.position[0]) +
    c * (targetPos[2] - bestEntity.pose.position[2]);

  // Pick the closest face of the bench to the player.
  const distX = Math.max(0, Math.abs(plx) - hx);
  const distZ = Math.max(0, Math.abs(plz) - hz);
  let lnx = 0;
  let lnz = 0;
  let edgeLx: number;
  let edgeLz: number;
  let depth: number;
  if (distX > distZ) {
    lnx = plx >= 0 ? 1 : -1;
    edgeLx = lnx * hx;
    edgeLz = clamp(tlz, -hz + 0.25, hz - 0.25);
    depth = w;
  } else {
    lnz = plz >= 0 ? 1 : -1;
    edgeLz = lnz * hz;
    edgeLx = clamp(tlx, -hx + 0.25, hx - 0.25);
    depth = d;
  }

  const wnx = c * lnx + s * lnz;
  const wnz = -s * lnx + c * lnz;
  const edge: Vec3 = [
    bestEntity.pose.position[0] + c * edgeLx + s * edgeLz,
    topY,
    bestEntity.pose.position[2] - s * edgeLx + c * edgeLz,
  ];
  const normal: Vec3 = [wnx, 0, wnz];
  const approach: Vec3 = [
    edge[0] + wnx * CLIMB_STAND_OFFSET,
    playerFeet[1],
    edge[2] + wnz * CLIMB_STAND_OFFSET,
  ];
  const facing = Math.atan2(wnx, wnz); // facing into -normal: forward = (-sin(yaw), -cos(yaw)) = (-wnx, -wnz)
  const candidate: ClimbCandidate = {
    entity: bestEntity,
    edge,
    normal,
    topY,
    rise: topY - playerFeet[1],
    dist: CLIMB_STAND_OFFSET,
    depth,
    tooHigh: false,
  };
  const landing = resolveClimbLanding(candidate, approach, probe);
  if (!landing.ok) return landing;
  return {
    ok: true,
    plan: { entity: bestEntity, approach, edge, normal, to: landing.to, facing },
  };
}

/**
 * Checks whether the player, currently standing on top of a climbable bench, is walking slowly off
 * its edge so an optional short climb-down animation can play.
 */
export function findSlowClimbDown(
  world: World,
  feet: Readonly<Vec3>,
  moveDirX: number,
  moveDirZ: number,
  probe: ClimbSpaceProbe,
): ClimbState | null {
  const dirLen = Math.hypot(moveDirX, moveDirZ);
  if (dirLen < 1e-4) return null;
  const dx = moveDirX / dirLen;
  const dz = moveDirZ / dirLen;

  for (const entity of world.allEntities()) {
    if (!isClimbableFurniture(entity)) continue;
    const [w, h, d] = entity.item.visual.size;
    const topY = entity.pose.position[1] + h / 2;
    if (Math.abs(feet[1] - topY) > 0.08) continue;
    const hx = w / 2;
    const hz = d / 2;
    const eYaw = entityYaw(entity);
    const c = Math.cos(eYaw);
    const s = Math.sin(eYaw);
    const lx = c * (feet[0] - entity.pose.position[0]) - s * (feet[2] - entity.pose.position[2]);
    const lz = s * (feet[0] - entity.pose.position[0]) + c * (feet[2] - entity.pose.position[2]);
    // Must currently be on top of this bench.
    if (Math.abs(lx) > hx + 0.06 || Math.abs(lz) > hz + 0.06) continue;
    // Check if stepping 0.14 m in move direction crosses an edge.
    const ldx = c * dx - s * dz;
    const ldz = s * dx + c * dz;
    const nextLx = lx + ldx * 0.14;
    const nextLz = lz + ldz * 0.14;
    if (Math.abs(nextLx) <= hx && Math.abs(nextLz) <= hz) continue;

    // Outward normal of the crossed edge.
    let lnx = 0;
    let lnz = 0;
    let ecx = clamp(lx, -hx, hx);
    let ecz = clamp(lz, -hz, hz);
    if (Math.abs(nextLx) - hx > Math.abs(nextLz) - hz) {
      lnx = nextLx >= 0 ? 1 : -1;
      ecx = lnx * hx;
    } else {
      lnz = nextLz >= 0 ? 1 : -1;
      ecz = lnz * hz;
    }
    const wnx = c * lnx + s * lnz;
    const wnz = -s * lnx + c * lnz;
    const edge: Vec3 = [
      entity.pose.position[0] + c * ecx + s * ecz,
      topY,
      entity.pose.position[2] - s * ecx + c * ecz,
    ];
    const landX = edge[0] + wnx * CLIMB_STAND_OFFSET;
    const landZ = edge[2] + wnz * CLIMB_STAND_OFFSET;
    const floorY = probe.checkDropFloor(feet, landX, landZ, entity.id);
    if (floorY === null) return null;
    return {
      kind: 'down',
      entityId: entity.id,
      from: [feet[0], feet[1], feet[2]],
      to: [landX, floorY, landZ],
      edge,
      normal: [wnx, 0, wnz],
      facing: Math.atan2(-wnx, -wnz), // facing outward in the walk direction
      t: 0,
      duration: CLIMB_DOWN_S,
      byAction: false,
      lead: 1,
    };
  }
  return null;
}

/**
 * Evaluates the physics-safe capsule feet position along the climb path at `climb.t` (0..1) into
 * `out` (zero allocation).
 *
 * For `kind === 'up'`: rises vertically outside the edge until clearing `to[1] + 0.025`, then
 * glides horizontally onto `to` above the bench surface, then settles 2.5 cm onto `to[1]`.
 * For `kind === 'down'`: glides horizontally clear of the bench edge above `from[1]`, then lowers
 * smoothly down to `to[1]`.
 *
 * Thus the collision capsule never intersects the bench side wall or corner at any substep.
 */
export function sampleClimbFeet(climb: Readonly<ClimbState>, out: Vec3): Vec3 {
  const t = clamp(climb.t, 0, 1);
  const { from, to } = climb;
  if (climb.kind === 'up') {
    const clearY = to[1] + 0.025;
    let y: number;
    if (t <= 0.5) {
      y = from[1] + (clearY - from[1]) * smooth01(t / 0.5);
    } else if (t <= 0.86) {
      y = clearY;
    } else {
      y = clearY + (to[1] - clearY) * smooth01((t - 0.86) / 0.14);
    }
    const h = t <= 0.48 ? 0 : smooth01((t - 0.48) / 0.38);
    out[0] = from[0] + (to[0] - from[0]) * h;
    out[1] = y;
    out[2] = from[2] + (to[2] - from[2]) * h;
    return out;
  }
  // kind === 'down'
  const clearY = from[1] + 0.015;
  const h = smooth01(t / 0.44);
  let y: number;
  if (t <= 0.18) {
    y = from[1] + (clearY - from[1]) * smooth01(t / 0.18);
  } else if (t <= 0.42) {
    y = clearY;
  } else {
    y = clearY + (to[1] - clearY) * smooth01((t - 0.42) / 0.58);
  }
  out[0] = from[0] + (to[0] - from[0]) * h;
  out[1] = y;
  out[2] = from[2] + (to[2] - from[2]) * h;
  return out;
}

/**
 * Evaluates the coordinated full-body & first-person climb pose at `climb.t` into `out` (zero
 * allocation): both hands press onto the bench edge, body pushes up, lead knee goes onto the
 * tabletop, trailing leg follows, and the character stands upright on top.
 */
export function sampleClimbPose(
  climb: Readonly<ClimbState>,
  _heightM: number,
  out: ClimbPose,
): ClimbPose {
  const t = clamp(climb.t, 0, 1);
  const nx = climb.normal[0];
  const nz = climb.normal[2];
  // Inward horizontal direction (into the bench) and body right direction.
  const inX = -nx;
  const inZ = -nz;
  const rightX = nz;
  const rightZ = -nx;
  const handInset = 0.085;
  const handSpread = 0.21;
  const handY = climb.edge[1] + 0.016;
  out.handL[0] = climb.edge[0] + inX * handInset - rightX * handSpread;
  out.handL[1] = handY;
  out.handL[2] = climb.edge[2] + inZ * handInset - rightZ * handSpread;
  out.handR[0] = climb.edge[0] + inX * handInset + rightX * handSpread;
  out.handR[1] = handY;
  out.handR[2] = climb.edge[2] + inZ * handInset + rightZ * handSpread;

  if (climb.kind === 'down') {
    out.phase = 'descend';
    // Brief hand steady on the edge while stepping down, soft knee bend on landing.
    const steady = t < 0.55 ? smooth01(t / 0.18) * (1 - smooth01((t - 0.35) / 0.2)) : 0;
    const crouch = Math.sin(t * Math.PI) * 0.16;
    out.handWeight = steady * 0.7;
    out.spineBow = 0.22 * Math.sin(t * Math.PI);
    out.hipDrop = crouch;
    out.bodyForward = 0;
    out.glance = -0.18 * Math.sin(t * Math.PI);
    const step = Math.sin(t * Math.PI);
    const leadThigh = 0.65 * step;
    const leadShin = -0.95 * step;
    const trailThigh = 0.35 * step;
    const trailShin = -0.6 * step;
    assignLegs(out, climb.lead, leadThigh, leadShin, 0.2 * step, trailThigh, trailShin, 0.1 * step);
    return out;
  }

  // kind === 'up': 5 smooth phases — reach -> push -> knee -> follow -> stand.
  // Hip drop scales with climb height so shoulders stay within arm's reach of the bench edge
  // while pressing down; the view is drawn from the bowed body's eye (`climbEye`).
  const rise = Math.max(0.35, climb.to[1] - climb.from[1]);
  let handWeight: number;
  let spineBow: number;
  let hipDrop: number;
  let bodyForward: number;
  let glance: number;
  let leadThigh: number;
  let leadShin: number;
  let leadFoot: number;
  let trailThigh: number;
  let trailShin: number;
  let trailFoot: number;

  if (t < 0.2) {
    out.phase = 'reach';
    const u = smooth01(t / 0.2);
    handWeight = u;
    spineBow = 0.62 * u;
    hipDrop = 0.38 * rise * u;
    bodyForward = 0.16 * u;
    glance = -0.28 * u;
    leadThigh = 0.35 * u;
    leadShin = -0.55 * u;
    leadFoot = 0.15 * u;
    trailThigh = -0.1 * u;
    trailShin = -0.2 * u;
    trailFoot = -0.1 * u;
  } else if (t < 0.5) {
    out.phase = 'push';
    const u = smooth01((t - 0.2) / 0.3);
    handWeight = 1;
    spineBow = 0.62 + 0.18 * Math.sin(u * Math.PI);
    hipDrop = rise * (0.38 + 0.46 * smooth01(u * 0.85 + 0.15));
    bodyForward = 0.16 + 0.16 * u;
    glance = -0.28;
    leadThigh = 0.35 + 1.15 * u;
    leadShin = -0.55 - 1.25 * u;
    leadFoot = 0.15 + 0.25 * u;
    trailThigh = -0.1 + 0.45 * u;
    trailShin = -0.2 - 0.5 * u;
    trailFoot = -0.1 + 0.15 * u;
  } else if (t < 0.72) {
    out.phase = 'knee';
    const u = smooth01((t - 0.5) / 0.22);
    handWeight = 1 - 0.35 * smooth01((t - 0.6) / 0.12);
    spineBow = 0.62 * (1 - 0.35 * u);
    hipDrop = rise * (0.84 - 0.3 * u);
    bodyForward = 0.32 * (1 - u);
    glance = -0.28 * (1 - 0.45 * u);
    leadThigh = 1.5 - 0.45 * u;
    leadShin = -1.8 + 0.45 * u;
    leadFoot = 0.4 - 0.15 * u;
    trailThigh = 0.35 + 0.85 * u;
    trailShin = -0.7 - 0.85 * u;
    trailFoot = 0.05 + 0.25 * u;
  } else if (t < 0.88) {
    out.phase = 'follow';
    const u = smooth01((t - 0.72) / 0.16);
    handWeight = 0.65 * (1 - u);
    spineBow = 0.403 * (1 - 0.6 * u);
    hipDrop = rise * 0.54 * (1 - 0.65 * u);
    bodyForward = 0;
    glance = -0.154 * (1 - u);
    leadThigh = 1.05 * (1 - 0.65 * u);
    leadShin = -1.35 * (1 - 0.65 * u);
    leadFoot = 0.25 * (1 - 0.65 * u);
    trailThigh = 1.2 * (1 - 0.65 * u);
    trailShin = -1.55 * (1 - 0.65 * u);
    trailFoot = 0.3 * (1 - 0.65 * u);
  } else {
    out.phase = 'stand';
    const u = smooth01((t - 0.88) / 0.12);
    handWeight = 0;
    spineBow = 0.1612 * (1 - u);
    hipDrop = rise * 0.189 * (1 - u);
    bodyForward = 0;
    glance = 0;
    leadThigh = 0.3675 * (1 - u);
    leadShin = -0.4725 * (1 - u);
    leadFoot = 0.0875 * (1 - u);
    trailThigh = 0.42 * (1 - u);
    trailShin = -0.5425 * (1 - u);
    trailFoot = 0.105 * (1 - u);
  }

  out.handWeight = handWeight;
  out.spineBow = spineBow;
  out.hipDrop = hipDrop;
  out.bodyForward = bodyForward;
  out.glance = glance;
  assignLegs(out, climb.lead, leadThigh, leadShin, leadFoot, trailThigh, trailShin, trailFoot);
  return out;
}

function assignLegs(
  out: ClimbPose,
  lead: -1 | 1,
  leadThigh: number,
  leadShin: number,
  leadFoot: number,
  trailThigh: number,
  trailShin: number,
  trailFoot: number,
): void {
  if (lead > 0) {
    out.thighR = leadThigh;
    out.shinR = leadShin;
    out.footR = leadFoot;
    out.thighL = trailThigh;
    out.shinL = trailShin;
    out.footL = trailFoot;
  } else {
    out.thighL = leadThigh;
    out.shinL = leadShin;
    out.footL = leadFoot;
    out.thighR = trailThigh;
    out.shinR = trailShin;
    out.footR = trailFoot;
  }
}

// ---- The view --------------------------------------------------------------------------------

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/**
 * BodyModel's joints, shares of the height: the neck's over the spine's (0.84 − 0.6), the head's
 * over the neck's (0.89 − 0.84); the eye is over the head's by the rest of SPINE_SHARE.
 */
const NECK_SHARE = 0.24;
const HEAD_SHARE = 0.05;

/** The body's yaw while climbing, the view's being `yaw`: turned to face the bench as it climbs. */
export function climbBodyYaw(climb: Readonly<ClimbState>, yaw: number): number {
  const blend = Math.sin(clamp(climb.t, 0, 1) * Math.PI);
  return yaw + wrap(climb.facing - yaw) * Math.min(1, blend * 1.8);
}

/**
 * The eye (world, into `out`) of the body BodyView draws in the climb's `pose`, its feet at `feet`
 * turned to `bodyYaw`, the view to `yaw`: up the bowed spine from the dropped hips, EYE_AHEAD before
 * the neck's axis the way the head is turned. The view is drawn from here, so it stays in the drawn
 * head (owner, 2026-12-11: drawn from an upright eye's arc, the view was up to 0.36 m above and
 * behind the bowed head, and looked down into the body through the collar).
 */
export function climbEye(
  pose: Readonly<ClimbPose>,
  climb: Readonly<ClimbState>,
  eyeHeight: number,
  heightM: number,
  feet: Readonly<Vec3>,
  bodyYaw: number,
  yaw: number,
  out: Vec3,
): Vec3 {
  const spine = SPINE_SHARE * heightM;
  const bow = pose.spineBow;
  // In the body's frame (y up, z back), from the spine's joint: the torso bowed forward by `bow`
  // up to the neck's joint, the neck bowed less (BodyView takes the bow back out of the neck and
  // the head: 0.3 and 0.7 of it), the head level; the eye EYE_AHEAD before its axis, the way the
  // head is turned.
  const neck = NECK_SHARE * heightM;
  const head = HEAD_SHARE * heightM;
  const h = clamp(wrap(yaw - bodyYaw), -LOOK_TURN, LOOK_TURN);
  const lx = -Math.sin(h) * EYE_AHEAD;
  const ly = neck * Math.cos(bow) + head * Math.cos(0.7 * bow) + (spine - neck - head);
  const lz = -neck * Math.sin(bow) - head * Math.sin(0.7 * bow) - Math.cos(h) * EYE_AHEAD;
  // The body stands EYE_AHEAD behind the feet (BodyView), bodyForward into the bench, hipDrop
  // down; the spine's joint is `spine` under the upright eye.
  const s = Math.sin(bodyYaw);
  const c = Math.cos(bodyYaw);
  out[0] = feet[0] + s * EYE_AHEAD - climb.normal[0] * pose.bodyForward + lx * c + lz * s;
  out[1] = feet[1] - pose.hipDrop + eyeHeight - spine + ly;
  out[2] = feet[2] + c * EYE_AHEAD - climb.normal[2] * pose.bodyForward - lx * s + lz * c;
  return out;
}
