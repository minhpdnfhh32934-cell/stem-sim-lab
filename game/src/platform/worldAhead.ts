import type { Unsubscribe } from '../core/EventBus';
import type { Logger } from '../core/Logger';
import { describeError, type GameSystem } from '../core/SystemRunner';

/** Runs `task` once the page is idle; returns a cancel. */
export type IdleScheduler = (task: () => void) => () => void;

/** The longest wait for an idle moment before a step runs anyway (ms). */
export const AHEAD_IDLE_TIMEOUT_MS = 2000;

export interface WorldAheadDeps {
  /**
   * What the first world entry would otherwise wait for, in order: each started in an idle moment
   * once the one before has settled. Each must share its work with the entry's own call (the
   * loaders are memoised) and leave nothing half-made when it fails.
   */
  readonly steps: readonly (() => Promise<unknown>)[];
  /** Whether the menu is what is shown: steps start only then. */
  readonly atMenu: () => boolean;
  readonly log: Logger;
  readonly idle?: IdleScheduler;
  /** Where the player's first pointer or key arms it (the page's document). */
  readonly target?: EventTarget;
  /** Calls `listener` when a world entry begins (it stops then). */
  readonly entryBegins?: (listener: () => void) => Unsubscribe;
}

/** What tells the menu is being used: a pointer, a key, a touch, a click. */
const ARMING = ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'click'] as const;

/** requestIdleCallback where there is one (not in Safari), a timer otherwise. */
export const browserIdle: IdleScheduler = (task) => {
  if (typeof requestIdleCallback === 'function') {
    const handle = requestIdleCallback(task, { timeout: AHEAD_IDLE_TIMEOUT_MS });
    return () => cancelIdleCallback(handle);
  }
  const handle = setTimeout(task, 50);
  return () => clearTimeout(handle);
};

/**
 * The world's downloads and set-up done ahead from the menu (2026-12-13, N11 loading): the
 * renderer's chunk, the physics engine, the lab pack. Measured on the RTX 5070 laptop (D3D11), they
 * kept the scene build of a Continue waiting ~0.7 s after the entering transition had covered the
 * screen, and several seconds with the CPU slowed 4×. Started by the player's first pointer or key
 * at the menu (`arm`), never by a page nobody uses, one step per idle moment, so the menu stays
 * responsive between them; a failure is logged and the entry tries again itself. Stops at the
 * first world entry: from then on the entry's own preparation runs the rest.
 */
export class WorldAhead implements GameSystem {
  readonly id = 'world-ahead';
  private next = 0;
  private armed = false;
  private stopped = false;
  private running = false;
  private cancel: (() => void) | null = null;
  private readonly idle: IdleScheduler;
  private offEntry: Unsubscribe | null = null;
  private readonly onArm = () => this.arm();

  constructor(private readonly deps: WorldAheadDeps) {
    this.idle = deps.idle ?? browserIdle;
  }

  init(): void {
    for (const type of ARMING) {
      this.deps.target?.addEventListener(type, this.onArm, { capture: true, passive: true });
    }
    this.offEntry = this.deps.entryBegins?.(() => this.stop()) ?? null;
  }

  /** The steps done so far (for tests and the debug panel). */
  get done(): number {
    return this.next;
  }

  /** The player is at the menu: the steps start (once; later calls do nothing). */
  arm(): void {
    if (this.armed || this.stopped) return;
    this.armed = true;
    this.forget();
    this.schedule();
  }

  /** No more steps start (a world entry has begun); one under way finishes. */
  stop(): void {
    this.stopped = true;
    this.cancel?.();
    this.cancel = null;
    this.forget();
  }

  dispose(): void {
    this.stop();
    this.offEntry?.();
    this.offEntry = null;
  }

  private forget(): void {
    for (const type of ARMING) {
      this.deps.target?.removeEventListener(type, this.onArm, { capture: true });
    }
  }

  private schedule(): void {
    if (this.stopped || this.running || this.next >= this.deps.steps.length) return;
    this.cancel?.();
    this.cancel = this.idle(() => {
      this.cancel = null;
      this.run();
    });
  }

  private run(): void {
    if (this.stopped || this.running) return;
    const step = this.deps.steps[this.next];
    if (!step) return;
    if (!this.deps.atMenu()) {
      this.schedule(); // not now (a page over the menu, the world loading): later
      return;
    }
    this.running = true;
    this.next++;
    // Started now; a step that throws at once is a failed step too.
    new Promise((resolve) => resolve(step()))
      .catch((error: unknown) => {
        this.deps.log.info(`Made ahead from the menu: a step failed (${describeError(error)})`);
      })
      .finally(() => {
        this.running = false;
        this.schedule();
      });
  }
}
