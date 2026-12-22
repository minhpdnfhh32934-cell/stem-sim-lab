// Test helpers for the detailed fit (Phase N8a; imported only by *.test.ts files): a held piece
// turned with the wheel to a heading on its holder, and the aim put on one of the holder's sockets.
import { rotate, type Vec3 } from '../core/math';
import { hingedPoint } from '../gameplay/experiment/assembly';
import { wrapAngle } from '../gameplay/experiment/fitting';
import { headingOf, TURN_STEP } from '../gameplay/interaction/hold';
import type { Game } from './Game';
import { lookAt } from './testing';

const H = 1 / 60;

/**
 * Where mount `mountId` of entity `holderId` is in the world now (its socket's centre): its point
 * carried round its hinge (N8d: a rail tilted by its block) and, on a mount a piece stands on, half
 * the held piece's height up from it.
 */
export function mountPoint(game: Game, holderId: string, mountId: string): Vec3 {
  const holder = game.world.entity(holderId);
  const mount = holder?.item.mounts?.find((m) => m.id === mountId);
  if (!holder || !mount) throw new Error(`${holderId} has no mount ${mountId}`);
  const local: Vec3 = [...mount.at];
  const hinge = mount.hinge?.parameter;
  if (hinge !== undefined) {
    const session = game.stations.view(holderId)?.session;
    hingedPoint(mount, session?.run?.inputs[hinge] ?? session?.parameters[hinge] ?? 0, local);
  }
  if (mount.stands) local[1] += (game.interaction.heldEntity?.item.visual.size[1] ?? 0) / 2;
  const out = rotate(holder.pose.rotation, local, [0, 0, 0]);
  for (let i = 0; i < 3; i++) out[i] = (out[i] ?? 0) + (holder.pose.position[i] ?? 0);
  return out;
}

/** Looks at mount `mountId` of `holderId` (the player's eye on its socket) and lets a frame pass. */
export function aimAtMount(game: Game, holderId: string, mountId: string): void {
  lookAt(game, mountPoint(game, holderId, mountId));
  game.update(H);
}

/** The held piece's heading against `holderId`'s (rad, in (−π, π]), as the fit reads it. */
export function heldYaw(game: Game, holderId: string): number {
  const held = game.interaction.heldEntity;
  const holder = game.world.entity(holderId);
  if (!held || !holder) throw new Error('nothing held, or no holder');
  return wrapAngle(headingOf(held.pose.rotation) - headingOf(holder.pose.rotation));
}

/**
 * Turns the held piece with the wheel (15° a step, physics turning it on its steps) until its
 * heading against `holderId` is `quarter` quarter turns (0: square, the right way round) within
 * half a step. Keep the view still meanwhile: the hold keeps its heading relative to the view.
 */
export function turnHeldTo(game: Game, holderId: string, quarter = 0): void {
  for (let i = 0; i < 48; i++) {
    for (let f = 0; f < 30; f++) game.update(H); // the turn settles
    const off = wrapAngle(heldYaw(game, holderId) - (quarter * Math.PI) / 2);
    if (Math.abs(off) < TURN_STEP / 2) return;
    // The wheel down (+1) turns it clockwise seen from above: its heading falls.
    game.interaction.turn(off > 0 ? 1 : -1);
  }
  throw new Error('the held piece did not come round');
}
