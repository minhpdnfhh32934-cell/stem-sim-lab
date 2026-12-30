import type { InputAction } from '../../core/config';
import { Disposables, type EventBus } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import type { Vec3 } from '../../core/math';
import type { Registry } from '../../core/Registry';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import type { EntityStates } from '../../world/EntityStates';
import type { World, WorldEntity } from '../../world/World';
import { handPoint } from '../action/handPoint';
import type { InteractionAction, InteractionSystem } from '../interaction/InteractionSystem';
import type { Equipment } from '../player/Equipment';
import type { InputState } from '../player/InputState';
import {
  type ProcedureDefinition,
  type ProcedureRun,
  type ProcedureStep,
  runRange,
  type StateCondition,
  stepItem,
} from './procedure';

/** A run going on, as the HUD reads it. */
export interface RunningRun {
  readonly procedure: ProcedureDefinition;
  readonly run: ProcedureRun;
  /** The step the player is doing now, its number in the run and how many the run has. */
  readonly step: ProcedureStep;
  readonly n: number;
  readonly total: number;
}

export interface ProcedureRunnerDeps {
  state: GameState;
  events: EventBus<GameEvents>;
  world: World;
  entityStates: EntityStates;
  equipment: Equipment;
  procedures: Registry<ProcedureDefinition>;
  texts: Texts;
  input: InputState;
  interaction: Pick<InteractionSystem, 'addOffer' | 'perform' | 'refusal'>;
  /** The hands: whether they are at something now, and letting go of it at once. */
  actions: { readonly holding: boolean; drop(): void };
  /** Whether the player is taken by something else (a thing in hand, the phone, a seat, a fall). */
  occupied: () => boolean;
  /** Whether an item's leaves are still swinging (the wardrobe's doors). */
  moving: (entityId: string) => boolean;
  /** The way (m) that takes the player clear of an item's leaves opening; null: clear, or none. */
  wayClear: (entityId: string) => Readonly<Vec3> | null;
  /** Turn the view at once, without the gentle turn. */
  reducedMotion: () => boolean;
}

/** What the runner asks of the procedure's rules (ProcedureSystem: their only authority). */
export interface RunRules {
  /** How many steps are done, from the first. */
  currentIndex(p: ProcedureDefinition): number;
  holds(p: ProcedureDefinition, condition: StateCondition): boolean;
  /** Whether this step is being timed now. */
  timing(step: ProcedureStep): boolean;
  cancelTimer(reason: string): void;
  /** The refusal of something that comes too early: "Not yet. Next: …". */
  notYet(p: ProcedureDefinition): string;
}

interface Active extends RunningRun {
  step: ProcedureStep;
  n: number;
  readonly first: number;
  readonly last: number;
  /** How often something was performed for this step, and how long its doors are waited for (s). */
  tries: number;
  waited: number;
  /** What the hands work now: the view turns to it. */
  at: WorldEntity | null;
  /** Standing in the way of its doors, the player steps back from it first. */
  back: boolean;
  /** Where the player looked at the press: given back at the end. */
  readonly yaw: number;
  readonly pitch: number;
  /** The walking stick was let go of since the press (one still pushed is no wish to leave). */
  stickFree: boolean;
  /** Started this frame: a walking key tapped in it came before the press, or with it. */
  fresh: boolean;
}

/** AFFORDANCE: a run's things are all this near the player (m, along the floor), or it does not go on. */
const NEAR_M = 4.5;
/** Something performed this often for one step without the step being done: given up. */
const MAX_TRIES = 4;
/** Doors that do not come to rest (someone stands in their way) are waited for this long (s). */
const DOORS_S = 1.5;
/** How fast the view turns to what the hands do, and back (1/s). */
const TURN_RATE = 6;
const LEAVING: readonly InputAction[] = [
  'moveForward',
  'moveBack',
  'moveLeft',
  'moveRight',
  'jump',
];

/** A run as one of its things knows it. */
interface Thing {
  readonly p: ProcedureDefinition;
  readonly first: number;
  readonly last: number;
  readonly offer: InteractionAction;
}

/** What a step's press performs on its item (a run's `state` step always says: checked on load). */
const actionOf = (step: ProcedureStep): string =>
  step.kind === 'wear' ? 'wear' : (step.action ?? '');

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * One press, several steps (a procedure's `runs`: washing the hands, putting on the gear). It is
 * the player's hands, not a second set of rules: it performs the same actions a press would, one
 * after the other, and ProcedureSystem counts (or refuses) them as ever. The player stands and
 * looks at what the hands do meanwhile (`running`). Walking off, something else taking the hands,
 * another scene or a step that cannot be done ends it; what its steps would have put back (the
 * water turned off) is then done at once, and the next press goes on from the step it had reached.
 */
export class ProcedureRunner {
  private active: Active | null = null;
  /** The view on its way back to where the player looked, once a run is done. */
  private back: { readonly yaw: number; readonly pitch: number } | null = null;
  /** The press of each run, under the items it is offered on. */
  private readonly things = new Map<string, Thing[]>();
  private readonly subscriptions = new Disposables();
  private readonly point: Vec3 = [0, 0, 0];

  constructor(
    private readonly deps: ProcedureRunnerDeps,
    private readonly rules: RunRules,
  ) {}

  init(): void {
    const { events, interaction, procedures } = this.deps;
    const s = this.subscriptions;
    for (const p of procedures.all()) this.collect(p);
    s.add(interaction.addOffer((targetId) => this.offer(targetId)));
    s.add(events.subscribe('SceneLoading', () => this.stop(null)));
    // Loaded in the middle of a run: nobody is at it any more.
    s.add(
      events.subscribe('SceneLoaded', () => {
        for (const p of procedures.all()) this.settle(p);
      }),
    );
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.active = null;
    this.back = null;
  }

  /** The run going on, or null. */
  get running(): RunningRun | null {
    return this.active;
  }

  /** The way (m) the player steps back now from doors about to open, or null. */
  get way(): Readonly<Vec3> | null {
    const a = this.active;
    return a?.back && a.at ? this.deps.wayClear(a.at.id) : null;
  }

  update(dt: number): void {
    if (dt === 0) return; // paused: it waits
    const a = this.active;
    if (!a) {
      this.giveBack(dt);
      return;
    }
    const { state, actions } = this.deps;
    if (state.session.phase !== 'playing' || state.session.sceneId !== a.procedure.scene) {
      this.stop(null);
      return;
    }
    if (this.leaves(a) || this.deps.occupied() || (a.at && !this.near(a.at))) {
      this.stop(this.halfway());
      return;
    }
    if (a.at) this.turnTo(a.at, dt);
    if (actions.holding) return;
    if (this.rules.timing(a.step)) {
      if (this.needsMet(a)) return;
      this.rules.cancelTimer(''); // the water was turned off meanwhile: on again, and once more
    }
    const next = this.next(a.procedure, a.first, a.last);
    if (next < 0) {
      this.finish(a);
      return;
    }
    const step = a.procedure.steps[next];
    if (step && step !== a.step) {
      a.step = step;
      a.n = next - a.first + 1;
      a.tries = 0;
      a.waited = 0;
    }
    this.work(a, dt);
  }

  // ---- the press -----------------------------------------------------------------------------

  /** The press offered on `targetId`: the run it is one of the things of, if any of it is left. */
  private offer(targetId: string): InteractionAction | null {
    const { equipment, state, world } = this.deps;
    const entity = world.entity(targetId);
    const things = entity ? this.things.get(entity.item.id) : undefined;
    if (!entity || !things) return null;
    for (const { p, first, last, offer } of things) {
      if (p.scene !== state.session.sceneId || !this.placed(p, entity)) continue;
      if (equipment.isWearing(entity.item.id)) continue; // on already: only to be taken off
      if (this.pending(p, first, last)) return offer;
    }
    return null;
  }

  /** The runs of `p` under each of their things: the steps' items and the run's own `at`. */
  private collect(p: ProcedureDefinition): void {
    const { texts } = this.deps;
    for (const run of p.runs) {
      const [first, last] = runRange(p, run);
      const steps = p.steps.slice(first, last + 1);
      const offer: InteractionAction = {
        id: 'do-steps',
        get label() {
          return texts.of(run, 'label');
        },
        // The steps' own single actions give way to it.
        instead: [...new Set(steps.map(actionOf))],
        isAvailable: () => this.active === null,
        blocked: () => this.blocked(p, first, last),
        perform: () => this.start(p, run, first, last),
      };
      for (const item of new Set([...steps.map(stepItem), ...run.at])) {
        const things = this.things.get(item) ?? [];
        this.things.set(item, [...things, { p, first, last, offer }]);
      }
    }
  }

  /**
   * Whether the press is offered: some of its steps are not done yet, or, all done, more than one
   * piece of its equipment is off again and can go on here (else each has its own "put on").
   */
  private pending(p: ProcedureDefinition, first: number, last: number): boolean {
    if (this.rules.currentIndex(p) <= last) return true;
    let off = 0;
    for (let i = first; i <= last; i++) if (this.isLeft(p, i)) off++;
    return off > 1 && this.blocked(p, first, last) === null;
  }

  /** Why it cannot start now, or null. */
  private blocked(p: ProcedureDefinition, first: number, last: number): string | null {
    if (this.rules.currentIndex(p) < first) return this.rules.notYet(p);
    for (let i = first; i <= last; i++) {
      const step = p.steps[i];
      if (!step || !this.isLeft(p, i)) continue;
      if (!this.near(this.nearest(p, stepItem(step)))) return this.rules.notYet(p);
    }
    const step = p.steps[this.next(p, first, last)];
    const refused = step ? this.deed(p, step)?.refused : null;
    // In the way of the doors: the run steps back first.
    return step && refused && !this.inWay(p, step) ? refused : null;
  }

  private start(p: ProcedureDefinition, run: ProcedureRun, first: number, last: number): void {
    const next = this.next(p, first, last);
    const step = p.steps[next];
    if (!step) return;
    const { player } = this.deps.state;
    this.back = null;
    this.active = {
      procedure: p,
      run,
      step,
      n: next - first + 1,
      total: last - first + 1,
      first,
      last,
      tries: 0,
      waited: 0,
      at: null,
      back: false,
      yaw: player.yaw,
      pitch: player.pitch,
      stickFree: false,
      fresh: true,
    };
    this.deps.events.publish('ProcedureRunStarted', { procedureId: p.id, runId: run.id });
  }

  // ---- the steps -----------------------------------------------------------------------------

  /** Whether step `i` is still to do: not counted yet, or its equipment taken off since. */
  private isLeft(p: ProcedureDefinition, i: number): boolean {
    const step = p.steps[i];
    return (
      i >= this.rules.currentIndex(p) ||
      (step?.kind === 'wear' && !this.deps.equipment.isWearing(step.item))
    );
  }

  private next(p: ProcedureDefinition, first: number, last: number): number {
    for (let i = first; i <= last; i++) if (this.isLeft(p, i)) return i;
    return -1;
  }

  /** Whether everything the step being done needs still holds. */
  private needsMet({ procedure, step }: Active): boolean {
    return step.kind === 'state' || step.requires.every((r) => this.rules.holds(procedure, r));
  }

  /**
   * What to perform now for `step`: its own action or, refused for a need that does not hold (the
   * water off, the wardrobe shut), what meets the need. `refused`: why even that cannot be done.
   */
  private deed(
    p: ProcedureDefinition,
    step: ProcedureStep,
  ): { entity: WorldEntity; action: string; refused: string | null } | null {
    const { interaction } = this.deps;
    const entity = this.nearest(p, stepItem(step));
    const action = actionOf(step);
    if (!entity) return null;
    const refused = interaction.refusal(entity.id, action);
    if (refused === null || step.kind === 'state') return { entity, action, refused };
    const need = step.requires.find((r) => !this.rules.holds(p, r));
    const on = need?.action === undefined ? null : this.nearest(p, need.item);
    if (!on || need?.action === undefined) return { entity, action, refused };
    return { entity: on, action: need.action, refused: interaction.refusal(on.id, need.action) };
  }

  private work(a: Active, dt: number): void {
    const deed = this.deed(a.procedure, a.step);
    // In the way of the doors to open, or opened by another player and kept shut by this one: back
    // from them first (against something, not for ever).
    const doors = deed?.refused ? this.inWay(a.procedure, a.step) : null;
    const waits = a.waited < DOORS_S && (doors !== null || this.swinging(a));
    a.back = waits && doors !== null;
    if (waits) {
      a.at = doors ?? a.at;
      a.waited += dt;
      return;
    }
    // No nearer after a few goes (another player keeps turning the water off), or its doors not
    // open yet: nothing is taken out through them. A refusal says why itself.
    if (
      !deed ||
      !this.near(deed.entity) ||
      a.tries++ >= MAX_TRIES ||
      (deed.refused === null && deed.action === actionOf(a.step) && this.swinging(a))
    ) {
      this.stop(this.halfway());
      return;
    }
    a.at = deed.entity;
    a.waited = 0; // doors asked to open have their whole time again
    if (!this.deps.interaction.perform(deed.entity.id, deed.action)) this.stop(null);
  }

  /** The item the step needs open whose leaves the player is in the way of, with room to step back. */
  private inWay(p: ProcedureDefinition, step: ProcedureStep): WorldEntity | null {
    if (step.kind === 'state') return null;
    for (const need of step.requires) {
      const entity = this.nearest(p, need.item);
      if (entity && this.deps.wayClear(entity.id)) return entity;
    }
    return null;
  }

  /** Whether doors the step needs open are still on their way. */
  private swinging(a: Active): boolean {
    if (a.step.kind === 'state') return false;
    for (const need of a.step.requires) {
      const entity = this.nearest(a.procedure, need.item);
      if (entity && this.deps.moving(entity.id)) return true;
    }
    return false;
  }

  /** Whether it is (still) in the world, near the player. */
  private near(entity: WorldEntity | null): boolean {
    const at = entity && this.deps.world.entity(entity.id)?.pose.position;
    const [x, , z] = this.deps.state.player.position;
    return !!at && Math.hypot(at[0] - x, at[2] - z) <= NEAR_M;
  }

  /** The entity of `itemId` in the procedure's own scene nearest to the player. */
  private nearest(p: ProcedureDefinition, itemId: string): WorldEntity | null {
    const { world, state } = this.deps;
    const [x, , z] = state.player.position;
    let best: WorldEntity | null = null;
    let near = Infinity;
    for (const entity of world.allEntities()) {
      if (entity.item.id !== itemId || !this.placed(p, entity)) continue;
      const far = Math.hypot(entity.pose.position[0] - x, entity.pose.position[2] - z);
      if (far < near) [best, near] = [entity, far];
    }
    return best;
  }

  /** Whether an entity stands in the procedure's own scene (a resident neighbour's never counts). */
  private placed(p: ProcedureDefinition, entity: WorldEntity): boolean {
    return this.deps.world.roomsOf(p.scene).some((room) => room.id === entity.roomId);
  }

  // ---- the end -------------------------------------------------------------------------------

  /** The player wants to go: a walking key pressed anew, or the stick pushed after a rest. */
  private leaves(a: Active): boolean {
    const { input } = this.deps;
    const { fresh } = a;
    a.fresh = false;
    if (!fresh && LEAVING.some((action) => input.wasPressed(action))) return true;
    const stick = Math.hypot(input.stickX, input.stickY);
    if (stick < 0.2) a.stickFree = true;
    return a.stickFree && stick > 0.5;
  }

  private finish(a: Active): void {
    this.active = null;
    this.back = { yaw: a.yaw, pitch: a.pitch };
    this.ended(a, true, null);
  }

  /** Ends the run before its last step; `reason` (null: nothing to say) goes to the player. */
  private stop(reason: string | null): void {
    const a = this.active;
    if (!a) return;
    this.rules.cancelTimer(reason ?? '');
    this.active = null;
    this.deps.actions.drop(); // a hand on its way does nothing any more
    this.settle(a.procedure);
    this.ended(a, false, reason);
  }

  private halfway(): string {
    return this.deps.texts.ui('procedure.halfway', 'You stopped halfway.');
  }

  private ended(a: Active, done: boolean, reason: string | null): void {
    const [procedureId, runId] = [a.procedure.id, a.run.id];
    this.deps.events.publish('ProcedureRunEnded', { procedureId, runId, done, reason });
  }

  /** A run begun and not finished leaves the world as its end would: the water off. */
  private settle(p: ProcedureDefinition): void {
    if (this.active || p.scene !== this.deps.state.session.sceneId) return;
    const index = this.rules.currentIndex(p);
    for (const run of p.runs) {
      const [first, last] = runRange(p, run);
      if (index <= first || index > last) continue;
      for (const step of p.steps.slice(index, last + 1)) {
        if (step.kind !== 'state') continue;
        const { item, key, value } = step.condition;
        const entity = this.nearest(p, item);
        if (entity) this.deps.entityStates.set(entity.id, key, value);
      }
    }
  }

  // ---- the view ------------------------------------------------------------------------------

  private turnTo(entity: WorldEntity, dt: number): void {
    const { player } = this.deps.state;
    const at = handPoint(entity, this.deps.world, this.point);
    const dx = at[0] - player.position[0];
    const dy = at[1] - (player.position[1] + player.eyeHeight);
    const dz = at[2] - player.position[2];
    this.turn(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)), dt);
  }

  /** Turns the view back to where the player looked, unless they look round or walk first. */
  private giveBack(dt: number): void {
    const back = this.back;
    if (!back) return;
    const { input, state } = this.deps;
    const theirs =
      input.lookDeltaX !== 0 ||
      input.lookDeltaY !== 0 ||
      input.turnYaw !== 0 ||
      input.turnPitch !== 0 ||
      Math.hypot(input.stickX, input.stickY) > 0.2 ||
      LEAVING.some((action) => input.isHeld(action));
    if (theirs || state.session.phase !== 'playing' || this.deps.occupied()) this.back = null;
    else if (this.turn(back.yaw, back.pitch, dt) < 0.01) this.back = null;
  }

  /** Turns the view towards `yaw`, `pitch`; how far off it still is (rad). */
  private turn(yaw: number, pitch: number, dt: number): number {
    const { player } = this.deps.state;
    const k = this.deps.reducedMotion() ? 1 : Math.min(1, dt * TURN_RATE);
    const [byYaw, byPitch] = [wrap(yaw - player.yaw), pitch - player.pitch];
    player.yaw += byYaw * k;
    player.pitch += byPitch * k;
    return Math.max(Math.abs(byYaw), Math.abs(byPitch)) * (1 - k);
  }
}
