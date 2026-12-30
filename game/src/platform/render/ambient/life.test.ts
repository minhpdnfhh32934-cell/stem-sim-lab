import { describe, expect, it } from 'vitest';
import { Disposables, EventBus } from '../../../core/EventBus';
import { Logger } from '../../../core/Logger';
import type { GameEvents } from '../../../game/GameEvents';
import { LifeWatch } from './life';

// What the decorations know of the play: they come to rest while the learner is at work.

function setUp() {
  const events = new EventBus<GameEvents>(Logger.create('error', () => undefined));
  const entity = { roomId: 'lab', pose: { position: [3, 1, 4] } };
  const session: { state: string } = { state: 'configured' };
  const game = {
    events,
    state: {
      session: {} as Record<string, unknown>,
      player: { roomId: 'lab' as string | null, position: [0, 0, 0] },
    },
    world: { entity: (id: string) => (id === 'rig' ? entity : undefined) },
    stations: { activeStationId: () => 'rig' },
    experiments: { find: (id: string) => (id === 'rig' ? session : undefined) },
    interaction: { heldId: null as string | null },
    emergency: { active: false },
  };
  let covered = false;
  const life = new LifeWatch(game as never, () => covered);
  life.follow(new Disposables());
  const start = () => {
    session.state = 'running';
    events.publish('ExperimentStateChanged', {
      sessionId: 'rig',
      experimentId: 'fall',
      state: 'running',
    });
  };
  return { life, game, events, session, start, cover: (on: boolean) => (covered = on) };
}

describe('the life of the play', () => {
  it('knows the room, since when, and its nearest station; none of another room', () => {
    const { life, game } = setUp();
    life.update(1);
    life.update(1);
    expect(life).toMatchObject({
      roomId: 'lab',
      enteredS: 1,
      station: { x: 3, z: 4, distance: 5 },
    });
    game.state.player.roomId = 'hall';
    life.update(1);
    expect(life).toMatchObject({ roomId: 'hall', enteredS: 0, station: null });
  });

  it('is quiet in 0.4 s of a run in the room (a drop lasts half a second), not of one elsewhere, and moves again after it', () => {
    const { life, game, session, start } = setUp();
    life.update(0.1);
    start();
    life.update(0.2);
    expect(life.quiet).toBeCloseTo(0.5);
    life.update(0.2);
    expect(life.quiet).toBe(1);
    game.state.player.roomId = 'hall';
    life.update(1.5);
    expect(life.quiet).toBe(0);
    game.state.player.roomId = 'lab';
    life.update(1.5);
    expect(life.quiet).toBe(1);
    session.state = 'completed';
    life.update(1.5);
    expect(life.quiet).toBe(0);
  });

  it('is quiet over an open view or panel, and while a part is held at a station', () => {
    const { life, game, cover } = setUp();
    const quiet = () => {
      life.update(1.5);
      return life.quiet;
    };
    expect(quiet()).toBe(0);
    game.state.session.explain = { stationId: 'rig', step: 0 };
    expect(quiet()).toBe(1);
    game.state.session.explain = null;
    expect(quiet()).toBe(0);
    cover(true);
    expect(quiet()).toBe(1);
    cover(false);
    game.emergency.active = true;
    expect(quiet()).toBe(1);
    game.emergency.active = false;
    expect(quiet()).toBe(0);
    game.interaction.heldId = 'ball'; // held 5 m from the station: not at work
    expect(quiet()).toBe(0);
    game.state.player.position = [3, 0, 3];
    expect(quiet()).toBe(1);
  });

  it('remembers where the last run completed and how long ago', () => {
    const { life, events } = setUp();
    life.update(1);
    expect(life.run.ageS).toBe(Infinity);
    events.publish('ExperimentCompleted', {
      runId: 'r1',
      experimentId: 'fall',
      sessionId: 'rig',
      endReason: 'model',
      results: {},
    });
    life.update(0.5);
    expect(life.run).toEqual({ x: 3, z: 4, ageS: 0.5 });
  });
});
