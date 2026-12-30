import type * as THREE from 'three';
import type { RoomDefinition } from '../../../world/definitions';
import type { SizeOf } from '../dress';
import type { Palette } from '../palette';
import { coasterTrain } from './coaster';
import { newtonsCradle } from './cradle';
import { emblemFlight } from './emblemFlight';
import type { Life } from './life';
import { chargeArrows, compassWall } from './needles';
import { pendulumWave } from './pendulumWave';
import { strobePhotograph } from './strobe';
import { threeThrows } from './throws';
import { joinedVessels } from './vessels';

/** What a decoration is built with. */
export interface AmbientTools {
  readonly palette: Palette;
  /** Less motion asked for: it stands in its best still pose. It may change during play. */
  still: boolean;
  readonly sizeOf: SizeOf;
}

/**
 * A decoration that moves by itself (a law of physics on a wall, the hub's emblem): no collider, no
 * prompt, no reading. It rests while `life.quiet` is 1 and while its room is not `awake`, and
 * allocates nothing per frame.
 */
export interface Ambient {
  /**
   * Its meshes for `room`, if it has any there: direct children of `group` (the shell group, which
   * frees their geometry), each with `userData.part = 'skirting'` (receives shadows, casts none) and
   * `userData.roomId`. A material of its own goes into `materials`, freed with the group. Places
   * from `room.bounds`: a room can be drawn shifted.
   */
  add(
    room: RoomDefinition,
    group: THREE.Group,
    materials: THREE.Material[],
    tools: AmbientTools,
  ): void;
  update(dt: number, life: Life, awake: (roomId: string) => boolean): void;
  /** Forgets (and frees the instance buffers of) what it drew in `group`: its rooms are cleared. */
  drop(group: THREE.Object3D): void;
  dispose(): void;
}

/** Every moving decoration, made once per renderer. `ambient.test.ts` runs each of them. */
export const AMBIENTS: readonly (() => Ambient)[] = [
  pendulumWave,
  compassWall,
  chargeArrows,
  newtonsCradle,
  strobePhotograph,
  threeThrows,
  coasterTrain,
  joinedVessels,
  emblemFlight,
];
