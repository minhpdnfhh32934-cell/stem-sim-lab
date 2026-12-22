/** Convolvers kept with their impulse set (the current room's and the last ones walked from). */
export const REVERB_POOL = 4;

/**
 * The room's reverb, switched at a doorway without configuring a convolver again (2026-12-15,
 * perf audit). Setting a `ConvolverNode`'s `buffer` makes the browser cut the impulse into its
 * FFT partitions on the page's thread, at once: for a 1.3 s room (Kinematics, 70 k frames a
 * channel) tens of milliseconds — the likely cause of the 57 ms of `AudioView.room` seen entering Kinematics
 * (docs/phase-n11-perf.md, "Entering the wing") — and it was paid on every room change, and again
 * for the same room when its air arrived or the context resumed.
 *
 * Instead each impulse gets a convolver of its own, its buffer set once; a change of room moves the
 * send to that room's convolver (a reconnection, no FFT). The impulse is a function of the room's
 * RT60 alone (synth.ts `impulseResponse`, one seed), so rooms of the same RT60 share one. The last
 * `capacity` are kept (the gallery and the rooms off it); an older one is let go. The convolver
 * left keeps its output connected and rings out the tail it holds, as a room's reverb does — no
 * longer cut off at the doorway; with no input it then falls silent and the browser stops
 * processing it.
 */
export class RoomReverb {
  /** By RT60, the least recently used first. */
  private readonly pool = new Map<number, ConvolverNode>();
  private active: ConvolverNode | null = null;
  /** Buffers set on a convolver (each one a partitioning on the page's thread). */
  configured = 0;

  constructor(
    private readonly make: () => ConvolverNode,
    private readonly send: GainNode,
    private readonly out: AudioNode,
    private readonly capacity = REVERB_POOL,
  ) {}

  /** The convolver drawn from now (tests). */
  get current(): ConvolverNode | null {
    return this.active;
  }

  /** Convolvers kept (tests). */
  get size(): number {
    return this.pool.size;
  }

  /** Whether a convolver for `rt60` is kept (its impulse need not be made or found). */
  has(rt60: number): boolean {
    return this.pool.has(rt60);
  }

  /**
   * The room's reverb from now: `rt60`'s convolver, made with `impulse` the first time (false, and
   * nothing changed, when none is kept and no impulse is given).
   */
  use(rt60: number, impulse: AudioBuffer | null): boolean {
    let node = this.pool.get(rt60);
    if (node) {
      this.pool.delete(rt60); // to the end: the most recently used
    } else {
      if (!impulse) return false;
      node = this.make();
      node.buffer = impulse;
      this.configured++;
      node.connect(this.out);
    }
    this.pool.set(rt60, node);
    if (node !== this.active) {
      if (this.active) this.send.disconnect(this.active);
      this.send.connect(node);
      this.active = node;
    }
    for (const [key, old] of this.pool) {
      if (this.pool.size <= this.capacity) break;
      if (old === this.active) continue;
      old.disconnect();
      this.pool.delete(key);
    }
    return true;
  }

  /** Every convolver let go (the engine closed). */
  clear(): void {
    for (const node of this.pool.values()) node.disconnect();
    if (this.active) this.send.disconnect(this.active);
    this.pool.clear();
    this.active = null;
  }
}
