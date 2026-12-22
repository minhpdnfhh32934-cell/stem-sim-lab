import { Disposables, type EventBus } from '../../core/EventBus';
import type { Logger } from '../../core/Logger';
import type { Registry } from '../../core/Registry';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import type { EntityStates } from '../../world/EntityStates';
import type { World } from '../../world/World';
import { type TaskDefinition, type TaskStep, taskObjectEntity } from './task';

export interface TaskSystemDeps {
  state: GameState;
  events: EventBus<GameEvents>;
  /** The labs' tasks: filled when the lab pack loads (empty before). */
  tasks: Registry<TaskDefinition>;
  world: World;
  entityStates: EntityStates;
  /** The held entity's id (a `grabbed` step reached while already holding one of its objects). */
  held: () => string | null;
  /** Whether a station's run is completed now (a `completed` step reached after it). */
  stationCompleted: (stationId: string) => boolean;
  log: Logger;
}

/** The followed task as the views read it. */
export interface ActiveTask {
  readonly task: TaskDefinition;
  readonly index: number;
  readonly step: TaskStep;
  /** The step's objects as entity ids (`<room>/<placement>`; another room's as it names it). */
  readonly objects: readonly string[];
}

/**
 * Follows one guided task at a time (Phase A contract A4): which step it is on, and the step done
 * when the world reports what it asked — only from events the rules publish (a grab, a set-down,
 * an entity state, a setup step, a run completed, results read). It changes nothing in the world
 * and holds nothing back: a refused action publishes no such event, so the task waits on its step.
 * Progress is the game state's (`progression.tasks`, saved); a saved task or step the content does
 * not know is dropped when it is first read.
 */
export class TaskSystem implements GameSystem {
  readonly id = 'tasks';
  private readonly subscriptions = new Disposables();

  constructor(private readonly deps: TaskSystemDeps) {}

  init(): void {
    const { events } = this.deps;
    const s = this.subscriptions;
    /** A step done by the event: `match` it against the step and its objects as entity ids. */
    type Match = (step: TaskStep, objects: readonly string[]) => boolean;
    const on = <K extends keyof GameEvents>(event: K, match: (payload: GameEvents[K]) => Match) =>
      s.add(events.subscribe(event, (payload) => this.check(match(payload))));
    const object =
      (kind: TaskStep['done']['kind'], entityId: string): Match =>
      (step, objects) =>
        step.done.kind === kind && objects.includes(entityId);
    on('ObjectGrabbed', ({ entityId }) => object('grabbed', entityId));
    on('ObjectSetDown', ({ entityId }) => object('set-down', entityId));
    on('ItemInspected', ({ entityId }) => object('inspected', entityId));
    on('InspectOpened', ({ entityId }) => object('inspected', entityId));
    on('EntityStateChanged', ({ entityId, key, value }) => (step, objects) => {
      const done = step.done;
      if (done.kind === 'state') {
        return done.key === key && done.value === value && objects.includes(entityId);
      }
      if (done.kind === 'setup') {
        return (
          entityId === this.entity(done.station) &&
          value === true &&
          (key === `setup.${done.step}` || (done.or?.some((s) => key === `setup.${s}`) ?? false))
        );
      }
      if (done.kind === 'milestone') {
        return (
          entityId === this.entity(done.station) &&
          value === true &&
          key === `milestone.${done.milestone}`
        );
      }
      return false;
    });
    on(
      'ExperimentCompleted',
      ({ experimentId }) =>
        ({ done }) =>
          done.kind === 'completed' && this.experimentOf(done.station) === experimentId,
    );
    on(
      'ExperimentResultsViewed',
      ({ stationId }) =>
        ({ done }) =>
          done.kind === 'viewed' && stationId === this.entity(done.station),
    );
  }

  dispose(): void {
    this.subscriptions.dispose();
  }

  /** The tasks offered in a room (its panel), in content order; not the unlisted (`listed`). */
  offered(roomId: string): TaskDefinition[] {
    return this.deps.tasks.all().filter((t) => t.room === roomId && t.listed !== false);
  }

  isDone(taskId: string): boolean {
    return this.deps.state.progression.tasks.done.includes(taskId);
  }

  /** The followed task and its step, or null (a saved one the content does not know is dropped). */
  get active(): ActiveTask | null {
    const progress = this.deps.state.progression.tasks;
    const saved = progress.active;
    if (!saved) return null;
    const task = this.deps.tasks.tryGet(saved.id);
    const step = task?.steps[saved.step];
    if (!task || !step) {
      // Before the lab pack loads no task is known yet: keep it until there is something to check.
      if (this.deps.tasks.all().length > 0) {
        this.deps.log.warn(
          `Saved task "${saved.id}" step ${saved.step} is not in the content: dropped`,
        );
        progress.active = null;
      }
      return null;
    }
    return {
      task,
      index: saved.step,
      step,
      objects: step.objects.map((id) => taskObjectEntity(task.room, id)),
    };
  }

  /** Starts following `taskId` from its first step (any task followed before is cancelled). */
  start(taskId: string): boolean {
    const task = this.deps.tasks.tryGet(taskId);
    if (!task) return false;
    const current = this.active;
    if (current) this.cancel();
    this.deps.state.progression.tasks.active = { id: task.id, step: 0 };
    const index = this.settle();
    this.deps.events.publish('TaskStarted', { taskId: task.id, step: index });
    return true;
  }

  /** Stops following the task (nothing it led to is undone). */
  cancel(): void {
    const current = this.active;
    if (!current) return;
    this.deps.state.progression.tasks.active = null;
    this.deps.events.publish('TaskCancelled', { taskId: current.task.id });
  }

  private entity(placement: string): string | null {
    const task = this.active?.task;
    return task ? `${task.room}/${placement}` : null;
  }

  private experimentOf(placement: string): string | null {
    const id = this.entity(placement);
    const experiment = id === null ? undefined : this.deps.world.entity(id)?.params.experimentId;
    return typeof experiment === 'string' ? experiment : null;
  }

  /**
   * The current step is done if `matched` says so: on to the next one not already done. An
   * optional step (`optional`) never holds the task: what a later step asks done first — past the
   * optional steps in between, up to the first required one — passes them all (skipped).
   */
  private check(matched: (step: TaskStep, objects: readonly string[]) => boolean): void {
    const current = this.active;
    if (!current) return;
    const { task } = current;
    for (let i = current.index; i < task.steps.length; i++) {
      const step = task.steps[i];
      if (!step) return;
      if (matched(step, this.objectsOf(task, step))) {
        // The optional steps before it, then it: each told done (false: the task is finished).
        for (let at = current.index; at <= i; at++) if (!this.completeCurrent()) return;
        this.settle();
        return;
      }
      if (step.optional !== true) return;
    }
  }

  /** Completes the followed step; false when none is followed or that was the last. */
  private completeCurrent(): boolean {
    const now = this.active;
    return now !== null && this.complete(now);
  }

  /** A step's objects as entity ids (`<room>/<placement>`). */
  private objectsOf(task: TaskDefinition, step: TaskStep): string[] {
    return step.objects.map((id) => taskObjectEntity(task.room, id));
  }

  /** Marks the step done and moves on; false when that was the last (the task is finished). */
  private complete(current: ActiveTask): boolean {
    const progress = this.deps.state.progression.tasks;
    const next = current.index + 1;
    const last = next >= current.task.steps.length;
    // Past the last step there is none to point at: finished, not a step the content lacks.
    if (last) progress.active = null;
    else if (progress.active) progress.active.step = next;
    this.deps.events.publish('TaskStepCompleted', {
      taskId: current.task.id,
      stepId: current.step.id,
      next,
    });
    if (!last) return true;
    this.finish(current.task.id);
    return false;
  }

  /**
   * Passes steps whose state is already what they ask (an open cabinet, a setup step done), and
   * optional steps once the first required step after them is already done.
   */
  private settle(): number {
    for (let current = this.active; current; current = this.active) {
      if (!this.already(current) && !this.passedBy(current)) return current.index;
      if (!this.complete(current)) break;
    }
    return 0;
  }

  /** An optional step whose first required step after it is already done (it was skipped). */
  private passedBy({ task, index, step }: ActiveTask): boolean {
    if (step.optional !== true) return false;
    for (let i = index + 1; i < task.steps.length; i++) {
      const later = task.steps[i];
      if (!later) return false;
      if (later.optional === true) continue;
      return this.already({ task, index: i, step: later, objects: this.objectsOf(task, later) });
    }
    return false;
  }

  private already({ step, objects }: ActiveTask): boolean {
    const { entityStates, held, stationCompleted } = this.deps;
    const done = step.done;
    switch (done.kind) {
      case 'state':
        return objects.some((id) => entityStates.get(id, done.key) === done.value);
      case 'setup': {
        const station = this.entity(done.station);
        return (
          station !== null &&
          [done.step, ...(done.or ?? [])].some(
            (s) => entityStates.get(station, `setup.${s}`) === true,
          )
        );
      }
      case 'grabbed': {
        const id = held();
        return id !== null && objects.includes(id);
      }
      case 'completed': {
        const station = this.entity(done.station);
        return station !== null && stationCompleted(station);
      }
      case 'milestone': {
        const station = this.entity(done.station);
        return (
          station !== null && entityStates.get(station, `milestone.${done.milestone}`) === true
        );
      }
      default:
        return false; // set-down, inspected, viewed: only when the player does it
    }
  }

  private finish(taskId: string): void {
    const progress = this.deps.state.progression.tasks;
    progress.active = null;
    if (!progress.done.includes(taskId)) progress.done.push(taskId);
    this.deps.events.publish('TaskCompleted', { taskId });
  }
}
