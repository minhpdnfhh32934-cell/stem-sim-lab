import type { Disposables } from '../../../core/EventBus';
import type { Game } from '../../../game/Game';

/**
 * How long (s) the decorations take to come to rest, and to move again. To rest quickly: the shortest
 * run, a drop, lasts half a second, and nothing may play beside it.
 */
const REST_S = 0.4;
const AGAIN_S = 1.5;
/** A part held this near a station (m): the learner is at work there. */
const WORK_M = 1.8;

/** What the moving decorations (and the light) may know of the play; one object, written in place. */
export interface Life {
  /** 0: they move … 1: at rest, for the learner is at work (a run, a panel, a part being fitted) or in need. */
  readonly quiet: number;
  /** The player's room, and how long ago they came in (s). */
  readonly roomId: string | null;
  readonly enteredS: number;
  /** The last run that completed: where its apparatus stands, how long ago (Infinity: none yet). */
  readonly run: { readonly x: number; readonly z: number; readonly ageS: number };
  /** The nearest station of the player's room, and how far its apparatus is (m); null: none. */
  readonly station: { readonly x: number; readonly z: number; readonly distance: number } | null;
}

type LifeGame = Pick<
  Game,
  'events' | 'state' | 'world' | 'stations' | 'experiments' | 'interaction' | 'emergency'
>;

export class LifeWatch implements Life {
  quiet = 0;
  roomId: string | null = null;
  enteredS = 0;
  readonly run = { x: 0, z: 0, ageS: Infinity };
  station: Life['station'] = null;
  private readonly nearest = { x: 0, z: 0, distance: 0 };
  private readonly running: string[] = [];

  constructor(
    private readonly game: LifeGame,
    /** Whether a panel lies over the whole view. */
    private readonly covered: () => boolean,
  ) {}

  follow(s: Disposables): void {
    const { events, world } = this.game;
    s.add(
      events.subscribe('ExperimentStateChanged', ({ sessionId, state }) => {
        if (state === 'running' && !this.running.includes(sessionId)) this.running.push(sessionId);
      }),
    );
    s.add(
      events.subscribe('ExperimentCompleted', ({ sessionId }) => {
        const at = world.entity(sessionId)?.pose.position; // a session has its apparatus' id
        if (!at) return;
        this.run.x = at[0];
        this.run.z = at[2];
        this.run.ageS = 0;
      }),
    );
  }

  update(dt: number): void {
    const { roomId } = this.game.state.player;
    this.enteredS = roomId === this.roomId ? this.enteredS + dt : 0;
    this.roomId = roomId;
    this.run.ageS += dt;
    this.station = this.findStation();
    const step = this.atWork() ? dt / REST_S : -dt / AGAIN_S;
    this.quiet = Math.min(1, Math.max(0, this.quiet + step));
  }

  private findStation(): Life['station'] {
    const { stations, world, state } = this.game;
    const id = stations.activeStationId();
    const entity = id === null ? undefined : world.entity(id);
    // `activeStationId` falls back to the scene's first station: that one is in another room.
    if (!entity || entity.roomId !== this.roomId) return null;
    const [x, , z] = entity.pose.position;
    this.nearest.x = x;
    this.nearest.z = z;
    this.nearest.distance = Math.hypot(x - state.player.position[0], z - state.player.position[2]);
    return this.nearest;
  }

  private atWork(): boolean {
    const { interaction, state, emergency } = this.game;
    const { workspace, explain, assembly, paper, examine, conversation } = state.session;
    return (
      this.covered() ||
      emergency.active || // the hall's emblem has fallen: no light where it hung
      Boolean(workspace ?? explain ?? assembly ?? paper ?? examine ?? conversation) ||
      (interaction.heldId !== null && this.station !== null && this.station.distance < WORK_M) ||
      this.runHere()
    );
  }

  /** Whether a run goes in the player's room (ended ones, and those of a scene gone, are dropped). */
  private runHere(): boolean {
    let here = false;
    for (let i = this.running.length - 1; i >= 0; i--) {
      const id = this.running[i] ?? '';
      if (this.game.experiments.find(id)?.state !== 'running') this.running.splice(i, 1);
      else if (this.game.world.entity(id)?.roomId === this.roomId) here = true;
    }
    return here;
  }
}
