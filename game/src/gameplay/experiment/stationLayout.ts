import type { Quat, Vec3 } from '../../core/math';
import { quarterOf, wrapAngle } from './fitting';

// One fixed, tidy staging layout per experiment, defined in the bench or station's own frame
// (+x student's right, +z student's front toward them, yaw 0 piece front facing the student).
// Pure and deterministic: the same experiment gets the exact same local slots and facing on every
// bench position and rotation, and every piece stays clear of the apparatus base and its neighbours.

/** Entity state set on a workspace piece while it rests at its station's fixed staging slot (or is fitted). */
export const STAGED_KEY = 'staged';

/**
 * Horizontal radius (m) within which a free set-down near a piece's staging slot snaps to it.
 * Kept small so hand-placed pieces at nearby spots on the same bench are never dragged into a slot.
 */
export const SLOT_SNAP_M = 0.08;

/**
 * Horizontal radius (m) for snapping when the player is actively on that piece's guided `place.*`
 * step (where the glowing slot outline is shown).
 */
export const GUIDE_SLOT_SNAP_M = 0.28;

/** Horizontal tolerance (m) for recognizing a piece settled at its staging slot. */
export const SLOT_SETTLE_M = 0.28;

/** Maximum vertical difference (m) between a set-down spot and a slot's surface height to match it. */
export const SLOT_SURFACE_TOLERANCE_M = 0.16;

/** Gap (m) kept between the apparatus base box and any staging slot. */
const BASE_GAP = 0.035;
/** Gap (m) kept between adjacent staging slots. */
const PIECE_GAP = 0.035;
/** Margin (m) kept from the outer edges of a bench top when placing pieces inside a strip. */
const EDGE_MARGIN = 0.02;
/** Default lab bench footprint (m) when generating guide texts ahead of placing a portable base. */
export const DEFAULT_BENCH_SIZE: readonly [number, number] = [2, 0.8];

/** Side of the bench or apparatus where a staging slot lies (in the bench/station frame). */
export type StagingZone = 'front' | 'left' | 'right' | 'back';

/** One piece's input to `computeStagingLayout`. */
export interface LayoutPieceInput {
  readonly piece: string;
  readonly size: Readonly<Vec3>;
}

/** One piece's fixed staging slot, in the bench or station's local frame. */
export interface StagingSlot {
  /** Workspace piece id (e.g. `magnet`, `ball`, `light-gate`, `timer`). */
  readonly piece: string;
  /** Local [x, z] (m) from the frame origin (+x right, +z toward the student). */
  readonly at: readonly [number, number];
  /** Local yaw (rad) relative to the frame (0 = piece front +z facing the student). */
  readonly yaw: number;
  /** Zone of the bench or apparatus where the slot stands. */
  readonly zone: StagingZone;
  /** 1-based position within that zone. */
  readonly indexInZone: number;
  /** Total slots placed in that zone. */
  readonly countInZone: number;
  /** Visual box [w, h, d] (m) of the piece. */
  readonly size: Readonly<Vec3>;
}

/** Where a station is worked: its support surface origin (top y), world heading, and bench dimensions. */
export interface StationFrame {
  /** World [x, y, z] of the support surface's work origin (y = bench top or floor). */
  readonly origin: Readonly<Vec3>;
  /** World heading (rad) of the bench (or fixed floor rig): local +z points toward the student. */
  readonly yaw: number;
  readonly rotation: Readonly<Quat>;
  readonly surface: 'bench' | 'floor';
  /** Entity id of the supporting bench when `surface === 'bench'`, or null for the floor. */
  readonly surfaceId?: string | null;
  /** Bench top [width, depth] (m) when on a bench; null for a floor-standing rig. */
  readonly benchSize: readonly [number, number] | null;
  /** Local [x, z] (m) of the bench's geometric centre relative to `origin` ([0, 0] when centred). */
  readonly surfaceOffset?: readonly [number, number];
  /** Local [x, z] (m) of the apparatus base centre inside the frame ([0, 0] when centred). */
  readonly baseOffset: readonly [number, number];
}

/** A staging slot transformed into world coordinates. */
export interface WorldStagingSlot {
  readonly slot: StagingSlot;
  readonly position: Vec3;
  readonly rotation: Quat;
  readonly yaw: number;
}

export type SupportSpec =
  | {
      readonly surface: 'bench';
      readonly width: number;
      readonly depth: number;
      readonly baseOffset?: readonly [number, number];
      readonly surfaceOffset?: readonly [number, number];
    }
  | { readonly surface: 'floor' };

interface ZoneRect {
  readonly zone: StagingZone;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Packing direction: rows along +x (front/back strips) or columns along +z (left/right wings). */
  readonly rowMajor: boolean;
  /** For side wings, whether the inner boundary against the base is on maxX ('left') or minX ('right'). */
  readonly clampInner?: 'left' | 'right';
}

interface PlacedRect {
  readonly piece: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly halfW: number;
  readonly halfD: number;
  readonly zone: StagingZone;
  readonly size: Readonly<Vec3>;
}

/**
 * Computes one fixed, tidy staging layout for `pieces` around an apparatus of `baseSize` on
 * `support`. All coordinates are in the bench/station local frame (+x right, +z front toward
 * student, yaw 0 facing the student), so two benches at different positions or rotations produce
 * identical local layouts.
 */
export function computeStagingLayout(
  baseSize: Readonly<Vec3>,
  pieces: readonly LayoutPieceInput[],
  support: SupportSpec,
): StagingSlot[] {
  if (pieces.length === 0) return [];
  const zones = buildZones(baseSize, support);
  const placed: PlacedRect[] = [];
  // Track the packing cursor in each zone independently so pieces pack neatly without overlap.
  const cursors = zones.map((z) => ({
    zone: z,
    x: z.minX,
    z: z.rowMajor ? z.maxZ : z.maxZ,
    rowDepth: 0,
    rowWidth: 0,
    started: false,
  }));

  for (const item of pieces) {
    const pw = Math.max(0.02, item.size[0]);
    const pd = Math.max(0.02, item.size[2]);
    let done: PlacedRect | null = null;
    // Try preferred zones at canonical yaw 0 first, then at π/2 if a wide piece fits rotated on a wing.
    for (const allowRotate of [false, true]) {
      for (const cur of cursors) {
        done = tryPlaceInZone(cur, item, pw, pd, allowRotate, false);
        if (done) break;
      }
      if (done) break;
    }
    // Last-resort fallback: place along a neat outer front row clear of base and previous pieces.
    if (!done) {
      done = fallbackPlace(item, pw, pd, baseSize, support, placed);
    }
    placed.push(done);
  }

  // Centre single-row front strips horizontally for a tidy, balanced presentation on the bench/floor.
  const byZone = new Map<StagingZone, PlacedRect[]>();
  for (const p of placed) {
    const list = byZone.get(p.zone);
    if (list) list.push(p);
    else byZone.set(p.zone, [p]);
  }

  const centreShift = new Map<StagingZone, number>();
  for (const [zone, items] of byZone) {
    if (zone !== 'front' && zone !== 'back') continue;
    const rect = zones.find((z) => z.zone === zone);
    if (!rect || items.length === 0) continue;
    let minLeft = Infinity;
    let maxRight = -Infinity;
    for (const p of items) {
      minLeft = Math.min(minLeft, p.x - p.halfW);
      maxRight = Math.max(maxRight, p.x + p.halfW);
    }
    const span = maxRight - minLeft;
    const zoneMid = (rect.minX + rect.maxX) / 2;
    const desiredLeft = zoneMid - span / 2;
    const shift = desiredLeft - minLeft;
    // Keep shifted pieces within the zone bounds.
    if (minLeft + shift >= rect.minX - 1e-6 && maxRight + shift <= rect.maxX + 1e-6) {
      centreShift.set(zone, shift);
    }
  }

  const counts = new Map<StagingZone, number>();
  for (const p of placed) counts.set(p.zone, (counts.get(p.zone) ?? 0) + 1);
  const seen = new Map<StagingZone, number>();

  return placed.map((p) => {
    const idx = (seen.get(p.zone) ?? 0) + 1;
    seen.set(p.zone, idx);
    const shift = centreShift.get(p.zone) ?? 0;
    return {
      piece: p.piece,
      at: [roundMm(p.x + shift), roundMm(p.z)],
      yaw: p.yaw,
      zone: p.zone,
      indexInZone: idx,
      countInZone: counts.get(p.zone) ?? 1,
      size: p.size,
    };
  });
}

function buildZones(baseSize: Readonly<Vec3>, support: SupportSpec): ZoneRect[] {
  const bw = baseSize[0];
  const bd = baseSize[2];
  if (support.surface === 'floor') {
    // Floor-standing tall rigs (drop-tower, pendulum-stand, spring-stand): tidy front staging area
    // clear of the landing mat / base plate and facing the student.
    const frontStart = Math.max(bd / 2, 0.38) + 0.2;
    return [
      {
        zone: 'front',
        minX: -0.78,
        maxX: 0.78,
        minZ: frontStart,
        maxZ: frontStart + 0.65,
        rowMajor: true,
      },
      {
        zone: 'left',
        minX: -1.15,
        maxX: -Math.max(bw / 2, 0.32) - BASE_GAP,
        minZ: -0.45,
        maxZ: frontStart - 0.05,
        rowMajor: false,
        clampInner: 'left',
      },
      {
        zone: 'right',
        minX: Math.max(bw / 2, 0.32) + BASE_GAP,
        maxX: 1.15,
        minZ: -0.45,
        maxZ: frontStart - 0.05,
        rowMajor: false,
        clampInner: 'right',
      },
    ];
  }

  const [sx, sz] = support.surfaceOffset ?? [0, 0];
  const minX = sx - support.width / 2 + EDGE_MARGIN;
  const maxX = sx + support.width / 2 - EDGE_MARGIN;
  const minZ = sz - support.depth / 2 + EDGE_MARGIN;
  const maxZ = sz + support.depth / 2 - EDGE_MARGIN;
  const [ox, oz] = support.baseOffset ?? [0, 0];
  const baseMinX = ox - bw / 2 - BASE_GAP;
  const baseMaxX = ox + bw / 2 + BASE_GAP;
  const baseMinZ = oz - bd / 2 - BASE_GAP;
  const baseMaxZ = oz + bd / 2 + BASE_GAP;

  const front: ZoneRect | null =
    maxZ - baseMaxZ >= 0.06
      ? { zone: 'front', minX, maxX, minZ: baseMaxZ, maxZ, rowMajor: true }
      : null;
  const back: ZoneRect | null =
    baseMinZ - minZ >= 0.06
      ? { zone: 'back', minX, maxX, minZ, maxZ: baseMinZ, rowMajor: true }
      : null;
  const left: ZoneRect | null =
    baseMinX - minX >= 0.1
      ? {
          zone: 'left',
          minX,
          maxX: baseMinX,
          minZ,
          maxZ,
          rowMajor: false,
          clampInner: 'left',
        }
      : null;
  const right: ZoneRect | null =
    maxX - baseMaxX >= 0.1
      ? {
          zone: 'right',
          minX: baseMaxX,
          maxX,
          minZ,
          maxZ,
          rowMajor: false,
          clampInner: 'right',
        }
      : null;

  const leftWidth = left ? left.maxX - left.minX : 0;
  const rightWidth = right ? right.maxX - right.minX : 0;
  const frontDepth = front ? front.maxZ - front.minZ : 0;

  // Long narrow apparatus (air tracks, ramps, optical benches, ripple tank): front strip first so
  // pieces line up cleanly in front of the track; compact/deep apparatus and mats: left & right wings first.
  const longTrack = bw >= support.width * 0.55 && frontDepth >= 0.1;
  const ordered = longTrack
    ? [front, left, right, back]
    : Math.max(leftWidth, rightWidth) >= 0.24
      ? [left, right, front, back]
      : [front, left, right, back];
  return ordered.filter((z): z is ZoneRect => z !== null);
}

interface ZoneCursor {
  readonly zone: ZoneRect;
  x: number;
  z: number;
  rowDepth: number;
  rowWidth: number;
  started: boolean;
}

function tryPlaceInZone(
  cur: ZoneCursor,
  item: LayoutPieceInput,
  pw: number,
  pd: number,
  allowRotate: boolean,
  relaxedOuter: boolean,
): PlacedRect | null {
  const { zone } = cur;
  const zoneW = zone.maxX - zone.minX;
  const zoneD = zone.maxZ - zone.minZ;
  const yaw = allowRotate ? Math.PI / 2 : 0;
  const w = allowRotate ? pd : pw;
  const d = allowRotate ? pw : pd;
  // Allow slight overhang over the outer bench edge only on side wings when rotating a wide flat
  // board (e.g. a circuit baseboard beside a work mat), while strictly keeping clear of the base.
  const outerSlack = zone.clampInner && (allowRotate || relaxedOuter) ? 0.08 : 0;
  if (w > zoneW + outerSlack + 1e-6 || d > zoneD + 1e-6) return null;

  if (zone.rowMajor) {
    // Pack left-to-right (+x), starting closest to the base (minZ) or front row (front-to-back).
    // For front strip, fill the row nearest the student (maxZ) going inward, or base outward:
    // Start at minZ + d/2 (closest to the apparatus so the player has hand room at the front edge)
    // and step +z for overflow rows.
    const startZ = cur.started ? cur.z : zone.minZ;
    let x = cur.started ? cur.x : zone.minX;
    let z = startZ;
    let rowDepth = cur.rowDepth;
    if (cur.started && x + w > zone.maxX + 1e-6) {
      x = zone.minX;
      z = startZ + rowDepth + PIECE_GAP;
      rowDepth = 0;
    }
    if (z + d > zone.maxZ + 1e-6) return null;
    const cx = x + w / 2;
    const cz = z + d / 2;
    cur.x = x + w + PIECE_GAP;
    cur.z = z;
    cur.rowDepth = Math.max(rowDepth, d);
    cur.started = true;
    return {
      piece: item.piece,
      x: cx,
      z: cz,
      yaw,
      halfW: w / 2,
      halfD: d / 2,
      zone: zone.zone,
      size: item.size,
    };
  }

  // Side wing: pack front-to-back (from maxZ down to minZ), filling rows across the wing width.
  // Align pieces against the inner edge (closest to the apparatus) with strict base clearance.
  const wingStartZ = cur.started ? cur.z : zone.maxZ;
  let x = cur.started ? cur.x : zone.minX;
  let z = wingStartZ;
  let rowDepth = cur.rowDepth;

  if (w > zoneW) {
    // Wide piece on a narrow wing (rotated baseboard): occupies a full row, clamped clear of base.
    if (cur.started && x > zone.minX + 1e-6) {
      z = wingStartZ - rowDepth - PIECE_GAP;
    }
    if (z - d < zone.minZ - 1e-6) return null;
    const cx = zone.clampInner === 'left' ? zone.maxX - w / 2 : zone.minX + w / 2;
    const cz = z - d / 2;
    cur.x = zone.minX;
    cur.z = z - d - PIECE_GAP;
    cur.rowDepth = 0;
    cur.started = true;
    return {
      piece: item.piece,
      x: cx,
      z: cz,
      yaw,
      halfW: w / 2,
      halfD: d / 2,
      zone: zone.zone,
      size: item.size,
    };
  }

  if (cur.started && x + w > zone.maxX + 1e-6) {
    x = zone.minX;
    z = wingStartZ - rowDepth - PIECE_GAP;
    rowDepth = 0;
  }
  if (z - d < zone.minZ - 1e-6) return null;
  const cx = x + w / 2;
  const cz = z - d / 2;
  cur.x = x + w + PIECE_GAP;
  cur.z = z;
  cur.rowDepth = Math.max(rowDepth, d);
  cur.started = true;
  return {
    piece: item.piece,
    x: cx,
    z: cz,
    yaw,
    halfW: w / 2,
    halfD: d / 2,
    zone: zone.zone,
    size: item.size,
  };
}

function fallbackPlace(
  item: LayoutPieceInput,
  pw: number,
  pd: number,
  baseSize: Readonly<Vec3>,
  support: SupportSpec,
  placed: readonly PlacedRect[],
): PlacedRect {
  const halfW = pw / 2;
  const halfD = pd / 2;
  const [sx, sz] = support.surface === 'bench' ? (support.surfaceOffset ?? [0, 0]) : [0, 0];
  const minX = support.surface === 'bench' ? sx - support.width / 2 + EDGE_MARGIN : -0.78;
  const maxX = support.surface === 'bench' ? sx + support.width / 2 - EDGE_MARGIN : 0.78;
  const maxZ = support.surface === 'bench' ? sz + support.depth / 2 - EDGE_MARGIN : Infinity;
  const baseFront =
    (support.surface === 'bench' ? (support.baseOffset?.[1] ?? 0) : 0) + baseSize[2] / 2 + BASE_GAP;
  const startZ =
    support.surface === 'bench'
      ? Math.min(maxZ - halfD, baseFront + halfD)
      : Math.max(baseSize[2] / 2, 0.38) + 0.22 + halfD;
  let x = minX + halfW;
  let z = startZ;
  for (let attempt = 0; attempt < 40; attempt++) {
    const overlaps = placed.some(
      (p) =>
        Math.abs(p.x - x) < p.halfW + halfW + PIECE_GAP - 1e-5 &&
        Math.abs(p.z - z) < p.halfD + halfD + PIECE_GAP - 1e-5,
    );
    if (!overlaps) break;
    x += pw + PIECE_GAP;
    if (x + halfW > maxX) {
      x = minX + halfW;
      z += pd + PIECE_GAP;
    }
  }
  return {
    piece: item.piece,
    x,
    z,
    yaw: 0,
    halfW,
    halfD,
    zone: 'front',
    size: item.size,
  };
}

const roundMm = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Transforms a local `slot` in `frame` into world position and quaternion, writing into `outPos`
 * and `outRot` (no allocation when callers reuse buffers).
 */
export function slotWorldPose(
  frame: StationFrame,
  slot: StagingSlot,
  outPos: Vec3,
  outRot: Quat,
): WorldStagingSlot {
  const c = Math.cos(frame.yaw);
  const s = Math.sin(frame.yaw);
  const [lx, lz] = slot.at;
  outPos[0] = frame.origin[0] + lx * c + lz * s;
  outPos[1] = frame.origin[1] + slot.size[1] / 2;
  outPos[2] = frame.origin[2] - lx * s + lz * c;
  const yaw = wrapAngle(frame.yaw + slot.yaw);
  const half = yaw / 2;
  outRot[0] = 0;
  outRot[1] = Math.sin(half);
  outRot[2] = 0;
  outRot[3] = Math.cos(half);
  return { slot, position: outPos, rotation: outRot, yaw };
}

/** Inverse of `slotWorldPose`: world [x, y, z] and heading -> local [x, z] and relative yaw in `frame`. */
export function toFrameLocal(
  frame: StationFrame,
  worldPos: Readonly<Vec3>,
  worldYaw: number,
): { readonly at: [number, number]; readonly yaw: number } {
  const dx = worldPos[0] - frame.origin[0];
  const dz = worldPos[2] - frame.origin[2];
  const c = Math.cos(frame.yaw);
  const s = Math.sin(frame.yaw);
  return {
    at: [dx * c - dz * s, dx * s + dz * c],
    yaw: wrapAngle(worldYaw - frame.yaw),
  };
}

/**
 * Snaps a portable apparatus's heading squarely to the bench when set down on a bench work
 * position: long apparatus (wider than the bench's depth) align lengthwise along the bench
 * (0° or 180° relative to the bench); compact apparatus snap to the nearest quarter-turn of the
 * bench so every bench gives the same tidy facing.
 */
export function canonicalBenchYaw(
  benchYaw: number,
  heldYaw: number,
  itemSize: Readonly<Vec3>,
  benchSize: Readonly<Vec3>,
): number {
  const rel = wrapAngle(heldYaw - benchYaw);
  const lengthwiseOnly = itemSize[0] > benchSize[2] && itemSize[2] <= benchSize[2];
  if (lengthwiseOnly) {
    const q = Math.abs(rel) <= Math.PI / 2 ? 0 : 2;
    return wrapAngle(benchYaw + (q * Math.PI) / 2);
  }
  const q = quarterOf(rel);
  return wrapAngle(benchYaw + (q * Math.PI) / 2);
}
