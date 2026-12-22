import { Disposables, type EventBus } from '../../core/EventBus';
import type { Registry } from '../../core/Registry';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import {
  type ExperimentDefinition,
  experimentStatusIn,
  type TopicDefinition,
  topicStatus,
} from '../../simulation/experiment';
import type { RoomDefinition, SceneDefinition } from '../../world/definitions';
import type { EntityStates } from '../../world/EntityStates';
import { STAGED_KEY } from '../experiment/stationLayout';
import { AT_WORK_KEY } from '../experiment/workPositions';
import type { ItemDefinition } from '../item';
import { type TaskDefinition, taskObjectEntity } from '../task/task';
import {
  type ExperimentGuide,
  type GuideTexts,
  guideFor,
  guideTask,
  guideTaskId,
  stationOf,
} from './guide';

/** What the wall screen needs of the guided tasks (TaskSystem). */
export interface ScreenTasks {
  readonly active: { readonly task: TaskDefinition; readonly index: number } | null;
  start(taskId: string): boolean;
  cancel(): void;
}

export interface WallScreenSystemDeps {
  events: EventBus<GameEvents>;
  entityStates: EntityStates;
  scenes: Registry<SceneDefinition>;
  rooms: Registry<RoomDefinition>;
  items: Registry<ItemDefinition>;
  /** The lab pack's (empty before it loads). */
  experiments: Registry<ExperimentDefinition>;
  topics: Registry<TopicDefinition>;
  /** The labs' tasks: the guides are put among them (unlisted). */
  taskRegistry: Registry<TaskDefinition>;
  tasks: ScreenTasks;
  texts: GuideTexts;
  /** A station's checklist progress (its next step's index), or null if it is not running here. */
  stationNext: (stationId: string) => number | null;
  /** Whether a station's run has completed. */
  stationCompleted: (stationId: string) => boolean;
}

/**
 * A topic as the screen lists it: its playable experiments that have a station in the screen's
 * room/scene (`guides`), plus any parked experiments (`planned`, shown disabled with a lock).
 */
export interface ScreenTopic {
  readonly topic: TopicDefinition;
  readonly guides: readonly ExperimentGuide[];
  readonly planned: readonly ExperimentDefinition[];
  readonly isPlanned: boolean;
}

/**
 * The wall screen (Phase N2, docs/phase-n2-design.md §2.2): the experiments of its scene by topic
 * (`topics.json`), each with its equipment and steps (`guide.ts`), the one chosen on its panel
 * (mirrored on the screen in the world), and "Guide me" — the experiment's guided task, started in
 * the task system. Every guide is among the tasks from the lab pack's load on (`registerGuides`),
 * so a followed one comes back with a save. It decides nothing in the world.
 */
export class WallScreenSystem implements GameSystem {
  readonly id = 'wall-screen';
  private readonly subscriptions = new Disposables();
  private cache: { key: string; topics: ScreenTopic[] } | null = null;
  /** The experiment chosen on the panel (the screen in the world shows it). */
  private chosenId: string | null = null;
  /** Per-room chosen experiment (Phase N11, 2026-12-14): each room's screen keeps its own choice. */
  private readonly chosenByRoom = new Map<string, string | null>();
  /** The screen last opened (its scene's experiments are listed). */
  private screen: string | null = null;
  /** Grows when what the screen shows changes (chosen, guided, stock, a step done). */
  version = 0;

  constructor(private readonly deps: WallScreenSystemDeps) {}

  init(): void {
    const { events } = this.deps;
    const s = this.subscriptions;
    s.add(events.subscribe('WallScreenOpened', ({ entityId }) => (this.screen = entityId)));
    const bump = () => this.version++;
    for (const event of [
      'StockChanged',
      'TaskStarted',
      'TaskStepCompleted',
      'TaskCompleted',
      'TaskCancelled',
      'ExperimentCompleted',
      'LanguageChanged',
    ] as const) {
      s.add(events.subscribe(event, bump));
    }
    s.add(
      events.subscribe('EntityStateChanged', ({ key }) => {
        if (key.startsWith('setup.') || key === STAGED_KEY || key === AT_WORK_KEY) this.version++;
      }),
    );
  }

  dispose(): void {
    this.subscriptions.dispose();
  }

  get chosen(): string | null {
    return this.chosenId;
  }

  /**
   * The experiment shown on the wall screen of `roomId` in `sceneId` (Phase N11, 2026-12-14):
   * returns that room's own choice when one has been made, or falls back to `chosen` only when it
   * belongs to that room's topics (so choosing in Kinematics never leaks onto Electricity's screen).
   */
  chosenIn(sceneId: string, roomId: string | null): string | null {
    if (roomId !== null && this.chosenByRoom.has(roomId)) {
      return this.chosenByRoom.get(roomId) ?? null;
    }
    if (this.chosenId === null) return null;
    if (roomId === null) return this.chosenId;
    const listed = this.topics(sceneId, roomId);
    return listed.some((t) => t.guides.some((g) => g.definition.id === this.chosenId))
      ? this.chosenId
      : null;
  }

  /** The room of the screen last opened, or null. */
  roomOfScreen(): string | null {
    if (this.screen === null) return null;
    const slash = this.screen.indexOf('/');
    return slash > 0 ? this.screen.slice(0, slash) : null;
  }

  /** The scene the screen last opened is in, else the first world scene with a topic. */
  sceneOfScreen(): string | null {
    const roomId = this.roomOfScreen();
    const scene = this.deps.scenes
      .all()
      .find((s) => s.kind === 'world' && roomId !== null && s.rooms.includes(roomId));
    return scene?.id ?? null;
  }

  /**
   * The topics of a scene's experiments (stations there), each with its experiments' guides.
   * When `roomId` is passed and matches an open topic in the scene (by `topic.room` or by its
   * stations' room), open topics are scoped to that room; planned topics of the same subject are
   * always listed after the open ones so every parked experiment shows as Coming soon.
   */
  topics(sceneId: string, roomId?: string | null): readonly ScreenTopic[] {
    const { experiments, topics, scenes, rooms, items } = this.deps;
    const scene = scenes.tryGet(sceneId);
    if (scene?.kind !== 'world') return [];
    const sceneRooms = scene.rooms.flatMap((id) => rooms.tryGet(id) ?? []);
    const allTopics = topics.all();
    const roomFilter = roomId ?? '';
    const key = `${sceneId}|${roomFilter}|${experiments.size}|${topics.size}|${sceneRooms
      .map((r) => r.placements.length)
      .join(',')}|${allTopics.map((t) => `${t.id}:${t.status ?? ''}:${t.room ?? ''}`).join(',')}`;
    if (this.cache?.key === key) return this.cache.topics;
    const guides = new Map<string, ExperimentGuide | null>();
    const guideOf = (id: string) => {
      if (experimentStatusIn(allTopics, id) === 'planned') return null;
      if (!guides.has(id)) {
        const definition = experiments.tryGet(id);
        const at = definition ? stationOf(sceneRooms, id) : null;
        guides.set(
          id,
          definition && at
            ? guideFor(
                definition,
                at.room,
                at.placement,
                (i) => items.tryGet(i),
                this.deps.texts,
                sceneRooms,
              )
            : null,
        );
      }
      return guides.get(id) ?? null;
    };

    const openEntries = allTopics
      .filter((topic) => topicStatus(topic) === 'open')
      .map((topic) => ({
        topic,
        guides: topic.experiments.flatMap((id) => guideOf(id) ?? []),
        planned: [] as readonly ExperimentDefinition[],
        isPlanned: false,
      }))
      .filter((t) => t.guides.length > 0);

    // Subjects present in this scene (e.g. physics for physics-lab).
    const subjects = new Set(openEntries.map((t) => t.topic.subject));
    // Scope open topics to the screen's own room when that room owns at least one open topic.
    const roomOpen =
      roomId !== undefined && roomId !== null
        ? openEntries.filter(({ topic, guides: list }) =>
            topic.room !== undefined
              ? topic.room === roomId
              : list.some((g) => g.room.id === roomId),
          )
        : [];
    const shownOpen = roomOpen.length > 0 ? roomOpen : openEntries;

    const plannedEntries: ScreenTopic[] = allTopics
      .filter((topic) => topicStatus(topic) === 'planned' && subjects.has(topic.subject))
      .map((topic) => ({
        topic,
        guides: [] as readonly ExperimentGuide[],
        planned: topic.experiments.flatMap((id) => {
          if (experimentStatusIn(allTopics, id) !== 'planned') return [];
          const def = experiments.tryGet(id);
          return def ? [def] : [];
        }),
        isPlanned: true,
      }))
      .filter((t) => t.planned.length > 0);

    const listed = [...shownOpen, ...plannedEntries];
    this.cache = { key, topics: listed };
    return listed;
  }

  /** An experiment's guide in a scene, if it has a station there and is open. */
  guideOf(sceneId: string, experimentId: string): ExperimentGuide | null {
    if (experimentStatusIn(this.deps.topics.all(), experimentId) === 'planned') return null;
    for (const { guides } of this.topics(sceneId)) {
      const found = guides.find((g) => g.definition.id === experimentId);
      if (found) return found;
    }
    return null;
  }

  /** Shows an experiment on the screen (null: none); planned experiments cannot be chosen. */
  choose(experimentId: string | null, roomId?: string | null): void {
    if (
      experimentId !== null &&
      experimentStatusIn(this.deps.topics.all(), experimentId) === 'planned'
    ) {
      return;
    }
    const room = roomId !== undefined ? roomId : this.roomOfScreen();
    const prevRoom = room !== null ? (this.chosenByRoom.get(room) ?? null) : undefined;
    if (experimentId === this.chosenId && (room === null || prevRoom === experimentId)) return;
    this.chosenId = experimentId;
    if (room !== null) this.chosenByRoom.set(room, experimentId);
    this.version++;
    this.deps.events.publish('WallScreenChanged', { experimentId });
  }

  /** Follows an experiment's guided task (any other task followed is given up); false if none or planned. */
  guide(sceneId: string, experimentId: string): boolean {
    if (experimentStatusIn(this.deps.topics.all(), experimentId) === 'planned') return false;
    const guide = this.guideOf(sceneId, experimentId);
    if (!guide) return false;
    this.deps.taskRegistry.put(guideTask(guide, this.deps.texts));
    this.choose(experimentId, this.roomOfScreen() ?? guide.room.id);
    return this.deps.tasks.start(guideTaskId(experimentId));
  }

  /** Whether an experiment's guide is the task followed now. */
  guiding(experimentId: string): boolean {
    return this.deps.tasks.active?.task.id === guideTaskId(experimentId);
  }

  stopGuiding(): void {
    if (this.deps.tasks.active?.task.id.startsWith('guide.')) this.deps.tasks.cancel();
  }

  /**
   * Which of a guide's steps are done now, from the real state: a piece out of its stock, a setup
   * step done, the run completed; a station's own steps by its checklist; a step the followed
   * guide has passed. Whoever did it, guided or not.
   */
  ticks(guide: ExperimentGuide): boolean[] {
    const { entityStates, stationNext, stationCompleted, tasks } = this.deps;
    const room = guide.room.id;
    const next = stationNext(guide.stationId);
    const active = tasks.active?.task.id === guideTaskId(guide.definition.id) ? tasks.active : null;
    const passed = new Set(active ? active.task.steps.slice(0, active.index).map((s) => s.id) : []);
    let procedure = 0;
    return guide.steps.map((step) => {
      const done = step.done;
      if (step.kind === 'procedure') return next !== null && procedure++ < next;
      if (passed.has(step.id)) return true;
      if (!done) return false;
      switch (done.kind) {
        case 'state':
          return step.objects.some(
            (id) => entityStates.get(taskObjectEntity(room, id), done.key) === done.value,
          );
        case 'setup':
          return entityStates.get(guide.stationId, `setup.${done.step}`) === true;
        case 'completed':
          return stationCompleted(guide.stationId);
        case 'milestone':
          return entityStates.get(guide.stationId, `milestone.${done.milestone}`) === true;
        default:
          return false;
      }
    });
  }

  /**
   * Puts every world scene's guides among the tasks (unlisted), so a guide followed when the game
   * was saved is known when it is continued. Called once the lab pack is in.
   */
  registerGuides(): void {
    for (const scene of this.deps.scenes.all()) {
      if (scene.kind !== 'world') continue;
      for (const { guides } of this.topics(scene.id)) {
        for (const guide of guides) this.deps.taskRegistry.put(guideTask(guide, this.deps.texts));
      }
    }
  }
}
