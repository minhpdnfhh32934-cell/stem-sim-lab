import type { Life } from './ambient/life';
import { DARK_EXPOSURE, EXPOSURE } from './shellLook';
import { setPoolInUse } from './roomShade';

// How the light answers the player: the eyes get used to a dark room, and the pool of light over
// the station in use brightens a little. Numbers only (an exposure, a uniform): no light, no draw,
// nothing allocated. With less motion asked for they step instead of easing, and nothing pulses.

/** Seconds the eyes take to open in a dark room, and to close again in a lit one. */
const OPEN_S = 1.6;
const CLOSE_S = 0.6;

/** The picture's exposure where the player stands. */
export class Eyes {
  /** 0 used to the light … 1 to the dark; null: not opened yet (a save in a dark room starts used to it). */
  private used: number | null = null;

  constructor(private readonly still: boolean) {}

  update(dt: number, dark: boolean): number {
    if (this.used === null || this.still) this.used = dark ? 1 : 0;
    else if (dark) this.used = Math.min(1, this.used + dt / OPEN_S);
    else this.used = Math.max(0, this.used - dt / CLOSE_S);
    const t = this.used * this.used * (3 - 2 * this.used);
    return EXPOSURE + (DARK_EXPOSURE - EXPOSURE) * t;
  }
}

/** An apparatus this near (m) is in use: its pool this much brighter, in this many seconds. */
const NEAR_M = 2.5;
const GAIN = 0.25;
const GAIN_S = 0.6;
/** Once after a run: this much more at the most, and back, in this many seconds. */
const DONE = 0.35;
const DONE_S = 1.4;
const SAME_M = 0.05;

export class StationLight {
  private x = 0;
  private z = 0;
  private gain = 0;

  constructor(private readonly still: boolean) {}

  update(dt: number, { station, run }: Pick<Life, 'station' | 'run'>): void {
    const near = station !== null && station.distance < NEAR_M ? station : null;
    // One pool at a time: the last one's fades before the next one's brightens.
    if (near && this.gain === 0) {
      this.x = near.x;
      this.z = near.z;
    }
    const step = this.still ? GAIN : (GAIN * dt) / GAIN_S;
    this.gain =
      near && this.at(near) ? Math.min(GAIN, this.gain + step) : Math.max(0, this.gain - step);
    if (this.still || run.ageS >= DONE_S) setPoolInUse(this.x, this.z, this.gain);
    else {
      const done = DONE * Math.sin((Math.PI * run.ageS) / DONE_S);
      setPoolInUse(run.x, run.z, done + (this.at(run) ? this.gain : 0));
    }
  }

  private at({ x, z }: { readonly x: number; readonly z: number }): boolean {
    return Math.abs(x - this.x) < SAME_M && Math.abs(z - this.z) < SAME_M;
  }
}
