import { directionFromYawPitch, type Vec3 } from '../../core/math';
import type { GameState } from '../../game/GameState';

/**
 * The ray the hands aim along now (Phase N8a), into `eye` and `dir` (unit): the eye's own view, or,
 * while a view gives that job to the mouse (the assembly view: `session.aim`), the pointer's ray
 * through that view's camera. False when the pointer is on no 3D view: nothing is aimed at then
 * (the ray is still written, the last one). Every system that finds what the hands are on asks
 * this, so E at the aim and a click in the assembly view are one path. With the hands before the
 * camera on, the eye's ray is bent to the thing just beside it that they take (`session.handAim`);
 * not for what goes on along the view itself (`near` false: a part being dragged, HandleSystem).
 * No allocation.
 */
export function aimRay(state: GameState, eye: Vec3, dir: Vec3, near = true): boolean {
  const aim = state.session.aim;
  if (aim) {
    for (let i = 0; i < 3; i++) {
      eye[i] = aim.origin[i] ?? 0;
      dir[i] = aim.dir[i] ?? 0;
    }
    return !aim.off;
  }
  const player = state.player;
  eye[0] = player.position[0];
  eye[1] = player.position[1] + player.eyeHeight;
  eye[2] = player.position[2];
  const bent = near ? state.session.handAim : null;
  if (bent) {
    for (let i = 0; i < 3; i++) dir[i] = bent[i] ?? 0;
  } else directionFromYawPitch(player.yaw, player.pitch, dir);
  return true;
}
