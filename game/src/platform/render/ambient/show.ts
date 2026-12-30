import type { RoomDefinition } from '../../../world/definitions';
import type { Life } from './life';

/** A law plays again this long (s) after it last began, while nobody works within NEAR_M (m). */
const AGAIN_S = 50;
const NEAR_M = 3;
/** And this long (s) after a run completed in its room. */
const AFTER_RUN_S = 0.8;

/**
 * When a law piece plays: as the player comes into its room, after a run completed there, and every
 * so often while no one stands at a station. The learner at work (`life.quiet`) ends it.
 */
export class Show {
  /** Seconds since it began; −1: at rest. */
  t = -1;
  private sinceS = Infinity;
  private here = false;
  private ranS = Infinity;

  constructor(
    private readonly seconds: number,
    private readonly againS = Math.max(AGAIN_S, seconds + 10),
  ) {}

  update(dt: number, life: Life, room: RoomDefinition): void {
    const here = life.roomId === room.id;
    const { ageS, x, z } = life.run;
    const { min, max } = room.bounds;
    const completed =
      this.ranS < AFTER_RUN_S &&
      ageS >= AFTER_RUN_S &&
      x > min[0] &&
      x < max[0] &&
      z > min[2] &&
      z < max[2];
    const idle = life.station === null || life.station.distance > NEAR_M;
    const entered = here && !this.here;
    this.here = here;
    this.ranS = ageS;
    this.sinceS += dt;
    if (this.t >= 0) this.t += dt;
    if (this.t >= this.seconds || life.quiet >= 1) this.t = -1;
    if (this.t >= 0 || !here || life.quiet >= 1) return;
    if (entered || completed || (idle && this.sinceS >= this.againS)) {
      this.t = 0;
      this.sinceS = 0;
    }
  }
}
