import { clamp, type Vec3 } from '../core/math';
import type { StumbleState } from '../game/GameState';
import { BRACE_S, FALL_ROOM, FALL_S, startBrace, startFall } from '../gameplay/player/stumble';

/**
 * A stumble as the others hear it (inside a pose, `pose.stumble`): the kind, how long ago it began
 * (`t`, s), the way it faces, how fast it ran, and for a brace the bench edge (the scene's own
 * frame, m) with its outward normal `nrm` (x, z), for a fall the free floor behind (`room`). The
 * duration is the kind's own; a peer that does not know the field simply draws a standing body.
 */
export interface WireStumble {
  k: 'brace' | 'fall';
  t: number;
  face: number;
  speed: number;
  edge?: Vec3 | undefined;
  nrm?: [number, number] | undefined;
  room?: number | undefined;
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

/** This player's stumble for a pose, in the scene's frame (`origin`: the scene's world offset). */
export function encodeStumble(s: Readonly<StumbleState>, origin: Readonly<Vec3>): WireStumble {
  const wire: WireStumble = { k: s.kind, t: r3(s.t), face: r3(s.facing), speed: r3(s.speed) };
  if (s.kind === 'brace') {
    wire.edge = [r3(s.edge[0] - origin[0]), r3(s.edge[1] - origin[1]), r3(s.edge[2] - origin[2])];
    wire.nrm = [r3(s.normal[0]), r3(s.normal[2])];
  } else wire.room = r3(s.room);
  return wire;
}

/** How long (s) a stumble of this kind lasts. */
export const wireDuration = (k: WireStumble['k']): number => (k === 'brace' ? BRACE_S : FALL_S);

/**
 * The stumble heard, as a state in the scene's frame (edge not offset): `prev` is the one already
 * going (written in place, no allocation while it goes on), or null. Null for none, for one that
 * has run its course, or for a brace without its bench; numbers are clamped to what a stumble can
 * be, so a mangled message can never draw a body flung off.
 */
export function decodeStumble(
  wire: Readonly<WireStumble> | null | undefined,
  prev: StumbleState | null,
): StumbleState | null {
  if (!wire) return null;
  const duration = wireDuration(wire.k);
  const t = wire.t;
  const speed = Number.isFinite(wire.speed) ? clamp(wire.speed, 0, 20) : 0;
  const face = Number.isFinite(wire.face) ? wire.face : 0;
  if (!Number.isFinite(t) || t < 0 || t >= duration) return null;
  let s = prev && prev.kind === wire.k ? prev : null;
  if (wire.k === 'brace') {
    const { edge, nrm } = wire;
    if (!edge || !nrm) return null;
    const len = Math.hypot(nrm[0], nrm[1]);
    if (!Number.isFinite(len) || len < 1e-3) return null;
    s ??= startBrace('', speed, edge, [0, 0, 1]);
    for (let i = 0; i < 3; i++) s.edge[i] = clamp(edge[i] ?? 0, -1000, 1000);
    s.normal[0] = nrm[0] / len;
    s.normal[1] = 0;
    s.normal[2] = nrm[1] / len;
    s.facing = Math.atan2(s.normal[0], s.normal[2]);
  } else {
    s ??= startFall(null, speed, face, 0);
    s.facing = face;
    s.room = clamp(wire.room ?? 0, 0, FALL_ROOM);
  }
  s.t = t;
  s.duration = duration;
  s.speed = speed;
  return s;
}
