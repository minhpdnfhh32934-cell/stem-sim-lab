import { Disposables, type EventBus } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { NpcDriver, NpcScript } from '../npc/NpcSystem';
import { DemoDirector, type DemoBody, type DemoWorld } from './DemoDirector';
import type { DemoPlan } from './demoPlan';

/** What the host builds for a demonstration: its plan, its world, and how its pieces are removed. */
export interface DemoSetup {
  readonly plan: DemoPlan;
  readonly world: DemoWorld;
  /** Shows the pieces where the hand has them now (each frame, after the director moved them). */
  readonly sync: (director: DemoDirector) => void;
  /** Puts the demo's pieces back into their stock; called out of sight or when done. */
  readonly dispose: () => void;
}

/** The teacher's work for the renderer: the assembly hand's attach kind of each hand verb. */
const ATTACH_OF: Readonly<Record<string, string>> = {
  grab: 'place',
  set: 'place',
  fit: 'insert',
  adjust: 'screw',
  finish: 'screw',
  plug: 'insert',
  lead: 'insert',
  // The ball pushed into the barrel and seated (the player's two-handed load, `twoHand.ts`).
  load: 'insert',
  press: 'place',
};

/** The teacher as the NpcSystem keeps them (its `NpcView`'s fields the demonstration writes). */
export interface DemoNpc {
  readonly sceneId: string;
  x: number;
  z: number;
  heading: number;
  reaching: boolean;
  reachX: number;
  reachY: number;
  reachZ: number;
  work: string;
  workPhase: number;
  steadying: boolean;
  steadyX: number;
  steadyY: number;
  steadyZ: number;
}

export interface DemoSystemDeps {
  readonly events: EventBus<GameEvents>;
  readonly texts: Texts;
  readonly language: () => 'vi' | 'en';
  readonly teacherId: string;
  readonly npcs: {
    drive(npcId: string, driver: NpcDriver | null): boolean;
    speak(npcId: string, script: NpcScript): boolean;
    view(npcId: string): DemoNpc | null;
  };
  /** Where a scene's own coordinates start in the world's (the NPC's x, z are scene-local). */
  offsetOf(sceneId: string): readonly [number, number, number] | undefined;
  /** The scene the demonstration is in (the player's), or null: the teacher's own. */
  sceneId?: () => string | null;
  /** The demo of an experiment in the player's lab, why it cannot be (a text), or null (none). */
  build(experimentId: string): DemoSetup | string | null;
  /** How far (m) the player is from the teacher now. */
  playerDistance(): number;
  /** The browser speech reading a line aloud. */
  say?: (text: string) => void;
}

/** The player can talk to the teacher within this (m): the usual reach of E on a person. */
export const TALK_M = 3;
/** Coming in from another scene: how fast he walks (m/s), how long his greeting is held (s). */
const COMING_SPEED = 1.8;
const GREET_S = 2.5;

/**
 * The teacher's demonstration (Thầy làm mẫu): the teacher walks to a free bench and does what the
 * player's guide asks, by hand (`DemoDirector`); the player talks to them (E) to have a step redone,
 * paused, explained, or to take over. Its own pieces (never the player's), no result of its runs
 * is the player's, and nothing of it is saved: a load or a scene change ends it at once, unseen.
 */
export class DemoSystem implements GameSystem {
  readonly id = 'demo';
  private readonly subscriptions = new Disposables();
  private setup: DemoSetup | null = null;
  private director: DemoDirector | null = null;
  private readonly driver: NpcDriver = {
    step: (walk, dt) => {
      const d = this.director;
      if (d && this.npc && this.offset) {
        this.walk = walk;
        if (this.coming && !this.arrive(d, this.npc, this.offset, dt)) return;
        d.update(dt);
        this.setup?.sync(d);
        this.showHand(d, this.npc, this.offset);
      }
    },
    talk: () => this.talk(),
  };
  private walk: (x: number, z: number, speed: number, dt: number, sceneId?: string) => boolean =
    () => false;
  /** The scene of the demonstration, and whether the teacher is still on his way into it. */
  private sceneId = '';
  private coming = false;
  private greetT = -1;
  private npc: DemoNpc | null = null;
  private offset: readonly [number, number, number] | null = null;

  constructor(private readonly deps: DemoSystemDeps) {}

  init(): void {
    const { events } = this.deps;
    this.subscriptions.add(events.subscribe('SceneLoading', () => this.cancel()));
    this.subscriptions.add(events.subscribe('GameLoaded', () => this.cancel()));
  }

  get active(): boolean {
    return this.director !== null;
  }

  /** The demonstration going on, or null. */
  get current(): DemoDirector | null {
    return this.director;
  }

  /** Starts the demonstration of `experimentId`; why not, or null. */
  start(experimentId: string): string | null {
    const { npcs, texts } = this.deps;
    if (this.director) return texts.ui('demo.busy', 'The teacher is already demonstrating.');
    const npc = npcs.view(this.deps.teacherId);
    const sceneId = this.deps.sceneId?.() ?? npc?.sceneId;
    const offset = sceneId ? this.deps.offsetOf(sceneId) : undefined;
    const none = texts.ui('demo.none', 'The teacher cannot demonstrate this one here.');
    if (!npc || !sceneId || !offset) {
      return texts.ui('demo.noTeacher', 'The teacher is not at school now, so there is no demo.');
    }
    const setup = this.deps.build(experimentId);
    if (typeof setup === 'string') return setup;
    if (!setup) return none;
    this.npc = npc;
    this.offset = offset;
    this.sceneId = sceneId;
    // From another scene he comes in through the door, walking; then the demonstration begins.
    this.coming = npc.sceneId !== sceneId;
    this.greetT = -1;
    // The director works in the world's frame; the person stands in their scene's own.
    const body: DemoBody = {
      get x() {
        return npc.x + offset[0];
      },
      get z() {
        return npc.z + offset[2];
      },
      get heading() {
        return npc.heading;
      },
    };
    this.director = new DemoDirector({
      plan: setup.plan,
      world: setup.world,
      body,
      walk: (x, z, speed, dt) => this.walk(x - offset[0], z - offset[2], speed, dt, sceneId),
      language: this.deps.language,
      ...(this.deps.say ? { say: this.deps.say } : {}),
    });
    this.setup = setup;
    if (!npcs.drive(this.deps.teacherId, this.driver)) {
      this.cancel();
      return none;
    }
    return null;
  }

  update(): void {
    // The demo ends where the director says: everything put back.
    if (this.director?.phase === 'done') this.finish();
  }

  /** Everything ends at once, unseen (a scene change, a load): the pieces are removed. */
  cancel(): void {
    if (!this.director) return;
    this.director.abort();
    this.finish();
  }

  dispose(): void {
    this.cancel();
    this.subscriptions.dispose();
  }

  private finish(): void {
    this.deps.npcs.drive(this.deps.teacherId, null);
    if (this.npc) {
      this.npc.reaching = false;
      this.npc.work = '';
      this.npc.steadying = false;
    }
    this.setup?.dispose();
    this.setup = null;
    this.director = null;
    this.npc = null;
    this.coming = false;
  }

  /**
   * On his way in from another scene: the walker takes him through the doors (opened for him, never
   * a jump) and on to the bench; inside, he greets, and once it is said the demonstration begins.
   */
  private arrive(d: DemoDirector, npc: DemoNpc, o: readonly [number, number, number], dt: number) {
    const to = this.setup?.world.stand('station');
    if (to) this.walk(to[0] - o[0], to[1] - o[2], COMING_SPEED, dt, this.sceneId);
    if (npc.sceneId !== this.sceneId && to) return false;
    if (this.greetT < 0) {
      this.greetT = 0;
      d.greet(this.deps.texts.ui('demo.greeting', 'I am here, watch carefully, please.'));
    }
    this.greetT += dt;
    this.coming = this.greetT < GREET_S;
    return !this.coming;
  }

  /** The right hand out to what the director reaches for, doing its job (the assembly hand's phases). */
  private showHand(d: DemoDirector, npc: DemoNpc, o: readonly [number, number, number]): void {
    const f = d.focus;
    npc.reaching = f !== null;
    if (f) {
      npc.reachX = f[0] - o[0];
      npc.reachY = f[1];
      npc.reachZ = f[2] - o[2];
    }
    npc.work = f ? (ATTACH_OF[d.hand.verb] ?? '') : '';
    npc.workPhase = d.hand.phase;
    // A two-handed job: the other hand on the apparatus (the renderer times it by the timeline).
    const { steadying, steady } = d.hand;
    npc.steadying = f !== null && steadying;
    if (npc.steadying) {
      npc.steadyX = steady[0] - o[0];
      npc.steadyY = steady[1];
      npc.steadyZ = steady[2] - o[2];
    }
  }

  /** What the teacher answers when talked to: only during a demo, and only near. */
  private talk(): NpcScript | null {
    const d = this.director;
    const { texts } = this.deps;
    if (!d || d.phase === 'done' || this.deps.playerDistance() > TALK_M) return null;
    const reply = (text: string): null => {
      this.deps.npcs.speak(this.deps.teacherId, { text });
      return null;
    };
    const choices = [
      {
        id: 'undo',
        label: texts.ui('demo.undo', 'Please redo the previous step for me'),
        enabled: d.phase !== 'tidying',
      },
      d.phase === 'paused'
        ? { id: 'resume', label: texts.ui('demo.resume', 'Please go on'), enabled: true }
        : {
            id: 'pause',
            label: texts.ui('demo.pause', 'Please stop for a moment'),
            enabled: d.phase === 'running',
          },
      {
        id: 'explain',
        label: texts.ui('demo.explain', 'Please explain this step again'),
        enabled: d.phase !== 'tidying',
      },
      {
        id: 'stop',
        label: texts.ui('demo.stop', 'Thank you, I will do it myself'),
        enabled: d.phase !== 'tidying',
      },
    ];
    return {
      text: texts.ui('demo.ask', 'Yes? What can I do for you?'),
      choices,
      pick: (id) => {
        switch (id) {
          case 'undo': {
            const step = d.undoStep;
            if (!d.undo() || step === null) {
              return reply(texts.ui('demo.nothingToUndo', 'There is no step to redo yet.'));
            }
            const n = (d.stepIndex >= 1 ? d.stepIndex : 1).toString();
            return reply(
              texts.ui('demo.undoSay', 'All right, I will redo step {step}.', { step: n }),
            );
          }
          case 'pause':
            d.pause();
            return reply(texts.ui('demo.pauseSay', 'All right, I will stop after this motion.'));
          case 'resume':
            d.resume();
            return reply(texts.ui('demo.resumeSay', 'I will carry on.'));
          case 'explain':
            d.explain();
            return reply(texts.ui('demo.explainSay', 'Let me say it again.'));
          case 'stop':
            d.stop();
            return reply(
              texts.ui(
                'demo.stopSay',
                'All right, I will put everything back and leave the bench to you.',
              ),
            );
          default:
            return 'unknown';
        }
      },
    };
  }
}
