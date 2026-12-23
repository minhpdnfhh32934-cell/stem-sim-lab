import type { Vec3 } from '../../core/math';
import type { DemoAction, DemoPlan, DemoStep } from './demoPlan';

// Runs a `DemoPlan`: the teacher's feet and hand, step by step. The hard rule of the demonstration:
// nothing jumps. The teacher only moves through `walk` (the NPC walker: paths, doors, no teleport);
// a piece moves only while the hand carries it, or while the hand reaches out to or from it at a
// limited speed (HAND_SPEED). Pure: the world (where things are) and the walk are ports.

/** The world as the demonstration needs it. */
export interface DemoWorld {
  /** Where `ref` is (`home:<piece>`, `slot:<piece>`, `socket:<piece>`), or null. */
  at(ref: string): Readonly<Vec3> | null;
  /** Where the teacher stands for `ref` (also a cabinet, `station`), x and z, or null. */
  stand(ref: string): readonly [number, number] | null;
  /** The station's real run; true once it has completed. */
  run(dt: number): boolean;
  /** The door of the cabinet `ref` swung open (it starts opening); true once it is open. Absent: timed. */
  door?(ref: string, dt: number): boolean;
  /**
   * A hand job (`fit`, `adjust`, ...) on `piece` (for guide setup step `step`, if named) was just
   * done: the real fit, if any, happens here.
   */
  did?(verb: string, piece: string, step?: string): void;
  /**
   * The hand takes hold of `piece` (a grab begins): it is let go by what held it (a station, a
   * board) and is where it really is now (a run may have moved it), or null: where it was left.
   */
  take?(piece: string): Readonly<Vec3> | null;
  /** A hand job going on, `phase` (0–1) of its way: what the hand draws along (a slide) follows. */
  working?(verb: string, piece: string, phase: number, step?: string): void;
  /**
   * Where the other hand holds the apparatus steady while `piece` is fitted, loaded or plugged
   * (two-handed jobs: the top of what receives it), or null: one hand does it.
   */
  steady?(piece: string): Readonly<Vec3> | null;
}

/** The teacher's body as drawn (the NpcView's fields), in the world's frame. */
export interface DemoBody {
  x: number;
  z: number;
  heading: number;
}

export interface DemoDeps {
  readonly plan: DemoPlan;
  readonly world: DemoWorld;
  readonly body: DemoBody;
  /** One step of walking towards (x, z) at `speed` m/s; true when there. */
  readonly walk: (x: number, z: number, speed: number, dt: number) => boolean;
  readonly language: () => 'vi' | 'en';
  /** The line to read aloud (browser speech); called when a step starts or is explained again. */
  readonly say?: (text: string) => void;
}

export type DemoPhase = 'running' | 'paused' | 'tidying' | 'done';

/** The teacher's walking speed (m/s) and how fast a hand moves a piece (m/s). */
export const DEMO_WALK_SPEED = 1.4;
export const HAND_SPEED = 1.2;
/** How far in front of the body (m) and how high (m) the carried piece is held. */
const HAND_AHEAD_M = 0.45;
const HAND_Y_M = 1.1;
const ARRIVED_M = 1e-3;
const SECONDS: Record<string, number> = {
  door: 1.2,
  fit: 3,
  adjust: 2,
  finish: 1.2,
  plug: 1.5,
  lead: 2.5,
  load: 1,
  press: 1,
  read: 2,
};

/**
 * Jobs done with both hands (owner, 2026-12-08): one steadies the apparatus, the other fits, loads,
 * plugs or tightens the piece (the player's two-handed timeline, `action/twoHand.ts`).
 */
export const TWO_HANDED: ReadonlySet<string> = new Set(['fit', 'finish', 'plug', 'lead', 'load']);

interface Snapshot {
  readonly loc: Map<string, string>;
  readonly held: string | null;
}

const HAND = 'hand';

export class DemoDirector {
  phase: DemoPhase = 'running';
  /** The step in progress (the count when all are done). */
  stepIndex = 0;
  /**
   * What the hand is doing now (the assembly hand's phases, 0–1), for the renderer; during a
   * two-handed job (`TWO_HANDED`) the other hand steadies the apparatus at `steady` (world).
   */
  readonly hand: { verb: string; phase: number; steadying: boolean; readonly steady: Vec3 } = {
    verb: '',
    phase: 0,
    steadying: false,
    steady: [0, 0, 0],
  };
  /** Bumped whenever a line is spoken (a step starts, or is explained again). */
  speechVersion = 0;
  private spoken = { vi: '', en: '' };
  private readonly loc = new Map<string, string>();
  private readonly pos = new Map<string, Vec3>();
  private held: string | null = null;
  private queue: DemoAction[] = [];
  private t = 0;
  private started = false;
  private wantPause = false;
  private wantUndo = false;
  private stopping = false;
  private readonly snaps = new Map<number, Snapshot>();
  private readonly point: Vec3 = [0, 0, 0];
  private lastX = 0;
  private lastZ = 0;
  private seen = false;
  private focused = false;
  private readonly focusPoint: Vec3 = [0, 0, 0];
  /** How far a hand motion had to go when it began (m), for its phase. */
  private reachFrom = 0;
  /** When each piece was last set down (a count): taken apart last-set first. */
  private readonly setAt = new Map<string, number>();
  private sets = 0;

  constructor(private readonly d: DemoDeps) {}

  get step(): DemoStep | null {
    return this.d.plan.steps[this.stepIndex] ?? null;
  }

  /** How many steps the demonstration has. */
  get stepCount(): number {
    return this.d.plan.steps.length;
  }

  get subtitle(): string {
    return this.spoken[this.d.language()];
  }

  /** The piece in the hand, or null. */
  get carrying(): string | null {
    return this.held;
  }

  /** Where a demo piece is now (reused for the carried one: read it at once); null if untouched. */
  piecePos(piece: string): Readonly<Vec3> | null {
    return this.pos.get(piece) ?? null;
  }

  /** Where a piece is kept now: a ref, or `hand`. */
  where(piece: string): string | null {
    return this.loc.get(piece) ?? null;
  }

  /** The same, without a copy: for what runs every frame. */
  pieceIds(): IterableIterator<string> {
    return this.loc.keys();
  }

  /** The demo pieces touched so far (to be removed with the demo). */
  pieces(): string[] {
    return [...this.loc.keys()];
  }

  // ---- What the player asks of the teacher (dialogue) ------------------------------------------

  /** Pause after the current motion. */
  pause(): void {
    if (this.phase === 'running') this.wantPause = true;
  }

  resume(): void {
    this.wantPause = false;
    if (this.phase === 'paused') this.phase = 'running';
  }

  /** A line of the teacher's own, outside the plan (the greeting on arriving), shown and read aloud. */
  greet(text: string): void {
    this.spoken = { vi: text, en: text };
    this.speechVersion++;
    this.d.say?.(text);
  }

  /** Say the step's words again. */
  explain(): void {
    this.speak();
  }

  /**
   * Undo the previous step with the hands (after the current motion) and do it again; false when
   * there is nothing to undo or the demo is tidying.
   */
  undo(): boolean {
    if (this.phase === 'tidying' || this.phase === 'done' || this.snaps.size === 0) return false;
    this.wantUndo = true;
    if (this.phase === 'paused') this.phase = 'running';
    return true;
  }

  /** The step an undo would redo (its id), or null. */
  get undoStep(): string | null {
    const t = Math.max(0, Math.min(this.stepIndex, this.d.plan.steps.length) - 1);
    return this.d.plan.steps[t]?.id ?? null;
  }

  /** "Thanks, I'll do it myself": put every piece back by hand, then done. */
  stop(): void {
    if (this.phase === 'tidying' || this.phase === 'done') return;
    this.stopping = true;
    this.wantPause = false;
    this.phase = 'running';
  }

  /** Out of sight (the player left the room): everything ends at once, nothing is seen. */
  abort(): void {
    this.queue = [];
    this.held = null;
    this.phase = 'done';
  }

  // ---- Time ----------------------------------------------------------------------------------

  update(dt: number): void {
    if (this.phase === 'done' || dt <= 0) return;
    if (!this.started) {
      this.started = true;
      this.beginStep();
    }
    if (this.phase === 'paused') return;
    const action = this.queue[0];
    if (!action) {
      this.boundary();
      return;
    }
    const done = this.act(action, dt);
    this.carryAlong();
    // Walking, the hand stays out only for what it carries.
    if (action.k === 'walk') this.focusAt(this.held ? this.pos.get(this.held) : null);
    if (done) {
      if (action.k === 'work') this.d.world.did?.(action.verb, action.piece, action.step);
      this.queue.shift();
      this.t = 0;
      this.reachFrom = 0;
      this.focused = false;
      this.hand.verb = '';
      this.hand.phase = 0;
      this.hand.steadying = false;
      if (this.queue.length === 0) this.boundary();
      else this.checkHold();
    }
  }

  /** The piece in the hand moves with the body, by exactly what the body moved. */
  private carryAlong(): void {
    const { body } = this.d;
    const p = this.held ? this.pos.get(this.held) : undefined;
    if (p && this.seen) {
      p[0] += body.x - this.lastX;
      p[2] += body.z - this.lastZ;
    }
    this.lastX = body.x;
    this.lastZ = body.z;
    this.seen = true;
  }

  /** Between motions: the requests wait for here (pause, undo, stop), then on. */
  private boundary(): void {
    if (this.phase === 'tidying') {
      this.phase = 'done';
      return;
    }
    if (this.checkHold()) return;
    this.stepIndex++;
    if (this.stepIndex >= this.d.plan.steps.length) this.startTidy();
    else this.beginStep();
  }

  /** At a motion's end: take up a request. True when the queue was replaced or the demo holds. */
  private checkHold(): boolean {
    if (this.stopping && this.phase !== 'tidying') {
      this.startTidy();
      return true;
    }
    if (this.wantUndo && this.phase === 'running') {
      this.wantUndo = false;
      this.beginUndo();
      return true;
    }
    if (this.wantPause) {
      this.wantPause = false;
      this.phase = 'paused';
      return true;
    }
    return false;
  }

  private beginStep(): void {
    const step = this.step;
    if (!step) return;
    this.snaps.set(this.stepIndex, { loc: new Map(this.loc), held: this.held });
    this.queue = [...step.actions];
    this.speak();
  }

  private speak(): void {
    const step = this.step;
    if (!step) return;
    this.spoken = step.say;
    this.speechVersion++;
    this.d.say?.(step.say[this.d.language()]);
  }

  /** Undo = the hands put back what the step (and the part of the next) moved, then redo it. */
  private beginUndo(): void {
    const target = Math.max(0, Math.min(this.stepIndex, this.d.plan.steps.length) - 1);
    const before = this.snaps.get(target);
    const step = this.d.plan.steps[target];
    if (!before || !step) return;
    const back: DemoAction[] = [];
    const changed = [...this.loc.keys()].filter(
      (p) => (before.loc.get(p) ?? `home:${p}`) !== this.loc.get(p),
    );
    // The piece in the hand is set down first; one that was in the hand before is taken last.
    const rank = (p: string) => (this.loc.get(p) === HAND ? 0 : before.held === p ? 2 : 1);
    changed.sort((a, b) => rank(a) - rank(b));
    for (const p of changed) {
      const was = before.loc.get(p) ?? `home:${p}`;
      const now = this.loc.get(p) ?? '';
      if (now !== HAND) {
        back.push({ k: 'walk', ref: now }, { k: 'grab', piece: p });
      }
      if (was !== HAND) back.push({ k: 'walk', ref: was }, { k: 'set', piece: p, ref: was });
    }
    this.stepIndex = target;
    this.snaps.delete(target);
    for (const k of [...this.snaps.keys()]) if (k > target) this.snaps.delete(k);
    this.snaps.set(target, before);
    this.queue = [...back, ...step.actions];
    this.speak();
  }

  /** Every piece out of its home goes back to it by hand, then done. */
  private startTidy(): void {
    this.phase = 'tidying';
    this.stopping = false;
    this.wantUndo = false;
    this.wantPause = false;
    const back: DemoAction[] = [];
    // Taken apart in the reverse order it was put together (the base, touched first, last): what is
    // in the hand first.
    const away = [...this.loc.keys()].filter((p) => this.loc.get(p) !== `home:${p}`);
    const rank = (p: string) => (this.loc.get(p) === HAND ? Infinity : (this.setAt.get(p) ?? 0));
    away.sort((a, b) => rank(b) - rank(a));
    for (const p of away) {
      const now = this.loc.get(p) ?? '';
      if (now !== HAND) back.push({ k: 'walk', ref: now }, { k: 'grab', piece: p });
      back.push({ k: 'walk', ref: `home:${p}` }, { k: 'set', piece: p, ref: `home:${p}` });
    }
    this.queue = back;
  }

  // ---- One action ------------------------------------------------------------------------------

  /** One frame of `action`; true when it is finished. */
  private act(action: DemoAction, dt: number): boolean {
    const { body } = this.d;
    if (action.k !== 'work') this.hand.steadying = false;
    switch (action.k) {
      case 'walk': {
        const at = this.d.world.stand(action.ref);
        if (!at) return true;
        return this.d.walk(at[0], at[1], DEMO_WALK_SPEED, dt);
      }
      case 'door': {
        this.hand.verb = 'door';
        // The cabinet's own hinges swing the leaf; the hand is out to its handle meanwhile.
        this.focusAt(this.d.world.at(`door:${action.ref}`));
        return this.d.world.door ? this.d.world.door(action.ref, dt) : this.timed('door', dt);
      }
      case 'work': {
        const spot = this.d.world.at(`socket:${action.piece}`) ?? this.pos.get(action.piece);
        this.focusAt(spot ?? null);
        // Fitting, loading, plugging: the other hand holds the apparatus steady meanwhile.
        const steady = TWO_HANDED.has(action.verb) ? this.d.world.steady?.(action.piece) : null;
        this.hand.steadying = steady !== null && steady !== undefined;
        if (steady) {
          this.hand.steady[0] = steady[0];
          this.hand.steady[1] = steady[1];
          this.hand.steady[2] = steady[2];
        }
        const done = this.timed(action.verb, dt);
        // (the last frame's phase 1 is the job done: `did`, once)
        if (!done) this.d.world.working?.(action.verb, action.piece, this.hand.phase, action.step);
        return done;
      }
      case 'run':
        this.hand.verb = 'press';
        return this.d.world.run(dt);
      case 'grab': {
        const piece = this.piece(action.piece);
        if (this.reachFrom === 0 && this.loc.get(action.piece) !== HAND) {
          const real = this.d.world.take?.(action.piece);
          if (real) {
            piece[0] = real[0];
            piece[1] = real[1];
            piece[2] = real[2];
          }
        }
        this.hand.verb = 'grab';
        this.focusAt(piece);
        if (this.approach(piece, this.handAt(body), dt)) {
          this.held = action.piece;
          this.loc.set(action.piece, HAND);
          return true;
        }
        return false;
      }
      case 'set': {
        const piece = this.piece(action.piece);
        const to = this.d.world.at(action.ref);
        if (!to) return true;
        this.hand.verb = 'set';
        this.focusAt(piece);
        // The hand carries it: it follows the hand until it reaches the place, then is let go.
        if (this.approach(piece, to, dt)) {
          this.held = null;
          this.loc.set(action.piece, action.ref);
          this.setAt.set(action.piece, ++this.sets);
          return true;
        }
        return false;
      }
    }
  }

  /** Where the hand is reaching to now (a piece, a handle, a socket), or null: at the side. */
  get focus(): Readonly<Vec3> | null {
    return this.focused ? this.focusPoint : null;
  }

  private focusAt(p: Readonly<Vec3> | null | undefined): void {
    this.focused = p !== null && p !== undefined;
    if (p) {
      this.focusPoint[0] = p[0];
      this.focusPoint[1] = p[1];
      this.focusPoint[2] = p[2];
    }
  }

  private timed(verb: string, dt: number): boolean {
    this.t += dt;
    const seconds = SECONDS[verb] ?? 1;
    this.hand.verb = verb;
    this.hand.phase = Math.min(1, this.t / seconds);
    return this.t >= seconds;
  }

  /** A piece's position, started where its place is the first time. */
  private piece(id: string): Vec3 {
    let p = this.pos.get(id);
    if (!p) {
      const home = this.d.world.at(`home:${id}`) ?? [0, 0, 0];
      p = [home[0], home[1], home[2]];
      this.pos.set(id, p);
      this.loc.set(id, `home:${id}`);
    }
    return p;
  }

  private handAt(body: DemoBody): Vec3 {
    this.point[0] = body.x - Math.sin(body.heading) * HAND_AHEAD_M;
    this.point[1] = HAND_Y_M;
    this.point[2] = body.z - Math.cos(body.heading) * HAND_AHEAD_M;
    return this.point;
  }

  /** `p` one step towards `to` at HAND_SPEED (never beyond it); true when there. */
  private approach(p: Vec3, to: Readonly<Vec3>, dt: number): boolean {
    const dx = to[0] - p[0];
    const dy = to[1] - p[1];
    const dz = to[2] - p[2];
    const dist = Math.hypot(dx, dy, dz);
    if (this.reachFrom === 0) this.reachFrom = dist;
    this.hand.phase = this.reachFrom > 0 ? Math.max(0, 1 - dist / this.reachFrom) : 1;
    const step = HAND_SPEED * dt;
    if (dist <= Math.max(step, ARRIVED_M)) {
      p[0] = to[0];
      p[1] = to[1];
      p[2] = to[2];
      return true;
    }
    const k = step / dist;
    p[0] += dx * k;
    p[1] += dy * k;
    p[2] += dz * k;
    return false;
  }
}
