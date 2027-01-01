import { beforeEach, describe, expect, it } from 'vitest';
import type { Game } from '../game/Game';
import { lookAt } from '../game/testing';
import { fistActions } from './handInput';
import { aimAt, assemble, bootHands, STILL, type Hands } from './handPlayTesting';

const PENDULUM = 'phys-waves/pendulum';
const BOB = `${PENDULUM}-bob`;
const GATE = `${PENDULUM}-light-gate`;

/** The lead's choice of 28/12/2026, to be confirmed by the user: a closed hand is the left mouse button held on a part. */
describe('a part slid by a closed hand', () => {
  let game: Game;
  let hands: Hands;
  const drawn = () => game.stations.slideValue(BOB, 'draw');
  const gate = () => game.stations.slideValue(GATE, 'slide');
  const state = () => game.stations.view(PENDULUM)?.session.state;
  const aim = (id: string) =>
    aimAt(game, PENDULUM, id, () => game.interaction.clickAction(id)?.clickOnly === true);

  beforeEach(async () => {
    ({ game, hands } = await bootHands());
    assemble(game, PENDULUM);
  }, 60_000);

  it('goes with the hand from where it was, and the view after it; opened, the hand lets go', () => {
    aim(BOB);
    hands.close();
    expect(game.handles.dragging).toBe(false);
    hands.move(0.05, 0, 0.2);
    expect(game.handles.sliding?.entityId).toBe(BOB);
    const first = Math.abs(drawn());
    expect(first).toBeLessThan(8); // no jump to where the view points
    hands.move(0.1, 0, 0.4);
    hands.frames(40);
    expect(Math.abs(drawn())).toBeGreaterThan(first + 10);
    expect(Math.abs(drawn())).toBeLessThan(45);
    expect(state()).not.toBe('running');
    expect(game.interaction.focused?.id).toBe(BOB);
    const { yaw, position } = game.state.player;
    const [x, , z] = game.world.entity(BOB)!.pose.position;
    expect(Math.atan2(position[0] - x, position[2] - z)).toBeCloseTo(yaw, 1);
    hands.open();
    expect(game.handles.dragging).toBe(false);
    expect(state()).toBe('running'); // let go, it swings
    expect(game.input.isHeld('throw')).toBe(false);
  });

  it('another person before the camera: let go, and what the one before did last is not done', () => {
    aim(BOB);
    hands.close();
    // Opened in place, but the game reads it only with the next person there.
    hands.set({ person: 2, closed: [false, false], opened: [1, 0], hold: null });
    hands.frames(4);
    expect(state()).not.toBe('running');
    expect(hands.asked).toBeNull();
    hands.close();
    hands.move(0.1, 0, 0.4);
    expect(game.handles.dragging).toBe(true);
    hands.set({ person: 3, closed: [true, false] });
    hands.frames(1);
    expect(game.handles.dragging).toBe(false);
    expect(game.input.isHeld('throw')).toBe(false);
  });

  it('is found just beside the aim too, and held as if aimed at', () => {
    aim(BOB);
    const { player } = game.state;
    game.input.handsOn = false; // where the mouse loses it
    while (game.interaction.focused?.id === BOB) {
      player.yaw -= 0.004;
      game.interaction.update(0);
    }
    player.yaw -= (1 * Math.PI) / 180;
    hands.frames(2);
    expect(game.interaction.focused?.id).toBe(BOB);
    hands.close();
    hands.move(0.1, 0, 0.4);
    expect(game.handles.sliding?.entityId).toBe(BOB);
    expect(Math.abs(drawn())).toBeLessThan(45);
    hands.open();
    expect(state()).toBe('running');
  });

  it('dragged by the mouse with the camera on, stands where the mouse has it', () => {
    const drag = (on: boolean) => {
      game.stations.slideByHand(GATE, 'slide', 0);
      hands.play = on ? STILL : null;
      aim(GATE);
      hands.frames(2);
      game.input.press('throw');
      hands.frames(3);
      game.state.player.yaw += 0.03; // the aim leaves the part: it lies just beside it now
      const at = Array.from({ length: 12 }, () => {
        hands.frames(1);
        return gate();
      });
      game.input.release('throw');
      hands.frames(2);
      return at;
    };
    const off = drag(false);
    expect(Math.abs(off[0] ?? 0)).toBeGreaterThan(0.02);
    for (const [i, value] of drag(true).entries()) expect(value).toBeCloseTo(off[i] ?? 0, 6);
  });

  it('covers the whole track in one comfortable movement, and a slow hand sets a graduation', () => {
    game.stations.slideByHand(GATE, 'slide', -0.3);
    aim(GATE);
    hands.close();
    hands.move(0.1, 0, 0.2);
    hands.frames(20);
    const way = Math.sign(gate() + 0.3) || -1;
    hands.move(0.55 * way, 0, 1);
    hands.frames(30);
    expect(gate()).toBeCloseTo(0.3, 3);
    hands.open();
    game.stations.slideByHand(GATE, 'slide', 0);
    aim(GATE);
    hands.close();
    hands.move(0.035, 0, 0.1);
    hands.frames(30);
    const from = gate();
    hands.move(0.03, 0, 1.2);
    hands.frames(30);
    const moved = Math.abs(gate() - from);
    expect(moved).toBeGreaterThan(0.0015);
    expect(moved).toBeLessThan(0.006);
    hands.open();
  });

  it.each([
    ['quick', 0.25, 0.25],
    ['in one reading', 0.25, 0.04],
    ['slow', 0.1, 1],
  ])('the same pull at 7, 10 and 25 readings a second ends within 2 cm: %s', (_, far, seconds) => {
    const ends = [7, 10, 25].map((rate) => {
      game.stations.slideByHand(GATE, 'slide', 0);
      aim(GATE);
      hands.close();
      hands.move(far, 0, seconds, rate);
      hands.open(); // in the next reading
      return Math.abs(gate());
    });
    // Half the reach is the whole rail (0.6 m); the first 3 % of reach may be the closing hand's own.
    const whole = (far - 0.03) * 1.2;
    const reading = (far / Math.max(1, Math.round(seconds * 7))) * 1.2;
    expect(Math.max(...ends) - Math.min(...ends)).toBeLessThan(Math.min(reading, 0.02));
    for (const end of ends) {
      expect(end).toBeLessThan(whole + 0.001);
      expect(end).toBeGreaterThan(seconds < 1 ? whole - 0.02 : 0);
    }
  });

  it('takes nothing when the aim has gone to another part before the hand moved', () => {
    const done: string[] = [];
    game.events.subscribe('InteractionPerformed', ({ actionId }) => done.push(actionId));
    aim(GATE);
    hands.close();
    lookAt(game, game.world.entity(BOB)!.pose.position); // the mouse
    hands.frames(3);
    expect(game.interaction.focused?.id).toBe(BOB);
    done.length = 0;
    hands.move(0.1, 0, 0.4);
    expect(game.handles.dragging).toBe(false);
    hands.open();
    expect(done).toEqual([]);
    expect(hands.asked).toBeNull();
  });

  it('meanwhile nothing walks, looks, presses, throws, jumps or steps the hotbar', () => {
    aim(GATE);
    const done: string[] = [];
    game.events.subscribe('InteractionPerformed', ({ actionId }) => done.push(actionId));
    hands.close();
    hands.move(0.06, 0, 0.3);
    hands.frames(60); // the view has come to the part
    const { position, yaw, pitch } = game.state.player;
    const [x, , z] = position;
    const slot = game.inventory.selected;
    const at = [yaw, pitch];
    done.length = 0;
    hands.set({ walk: 1, run: true, turn: 1, lookX: 1, lookY: 1, throws: 1, jumps: 1, items: 2 });
    hands.close(1);
    hands.frames(30);
    expect(game.state.player.position[0]).toBeCloseTo(x, 3);
    expect(game.state.player.position[2]).toBeCloseTo(z, 3);
    expect(game.state.player.yaw).toBeCloseTo(at[0]!, 2);
    expect(game.state.player.pitch).toBeCloseTo(at[1]!, 2);
    expect(game.inventory.selected).toBe(slot);
    expect(done).toEqual([]);
    expect(game.handles.dragging).toBe(true);
    // The look, the swings and the other fist of meanwhile are not made up for.
    hands.set({ walk: 0, run: false, turn: 0 });
    hands.open();
    hands.frames(30);
    expect(game.state.player.yaw).toBeCloseTo(at[0]!, 2);
    expect(done).toEqual([]);
  });

  it('a hand lost, a panel and a pause let go of it where it is', () => {
    for (const end of [
      () => hands.lose(),
      () => {
        hands.panel = true;
        hands.frames(3);
        hands.panel = false;
        hands.frames(3);
      },
      () => {
        game.pause();
        hands.frames(3);
        game.resume();
        hands.frames(3);
      },
    ]) {
      hands.open();
      aim(GATE);
      hands.close();
      hands.move(0.08, 0, 0.3);
      expect(game.handles.dragging).toBe(true);
      const at = gate();
      end();
      expect(game.handles.dragging).toBe(false);
      expect(game.input.isHeld('throw')).toBe(false);
      expect(Math.abs(gate() - at)).toBeLessThan(0.02);
      // Still closed, it does not take hold again.
      hands.move(0.1, 0, 0.3);
      expect(game.handles.dragging).toBe(false);
    }
  });

  it('a fist that slips open for a moment is still that fist: closed again it slides the part on', () => {
    const slip = () => {
      const { hold } = hands.play!;
      hands.open();
      hands.frames(14);
      expect(game.handles.dragging).toBe(false);
      hands.set({ closed: [true, false], hold });
      hands.frames(2);
    };
    aim(GATE);
    hands.close();
    hands.move(0.08, 0, 0.3);
    hands.frames(20);
    const at = gate();
    slip();
    expect(Math.abs(gate() - at)).toBeLessThan(0.002);
    hands.move(0.08, 0, 0.3);
    hands.frames(20);
    expect(game.handles.sliding?.entityId).toBe(GATE);
    expect(Math.abs(gate() - at)).toBeGreaterThan(0.02);
    // Let go, that fist is no press on the part.
    hands.open();
    expect(hands.asked).toBeNull();
    expect(game.handles.dragging).toBe(false);
    // The bob that was let go swings: the fist closed again leaves it alone.
    aim(BOB);
    hands.close();
    hands.move(0.12, 0, 0.4);
    hands.frames(20);
    slip();
    hands.move(0.1, 0, 0.3);
    expect(game.handles.dragging).toBe(false);
    expect(state()).toBe('running');
  });

  it('catches the swinging bob at once: a choice would wait while it swings out of the aim', () => {
    aim(BOB);
    hands.close();
    hands.move(0.12, 0, 0.4);
    hands.frames(20);
    hands.open();
    expect(state()).toBe('running');
    for (let i = 0; i < 300 && game.interaction.focused?.id !== BOB; i++) {
      lookAt(game, game.world.entity(BOB)!.pose.position);
      hands.frames(1);
    }
    expect(fistActions(game.interaction, BOB).map((a) => a.id)).toEqual(['catch']);
    hands.close();
    expect(hands.asked).toBeNull();
    expect(state()).toBe('stopped');
  });

  it('opened where it closed it is a press: it asks for the part’s other actions', () => {
    aim(BOB);
    hands.close();
    hands.frames(30);
    expect(hands.asked).toBeNull();
    hands.open();
    expect(hands.asked).toEqual(['Take off the Pendulum bob', 'Grab']);
    expect(game.handles.dragging).toBe(false);
    expect(state()).not.toBe('running');
  });

  it('the mouse still drags as it did', () => {
    aim(BOB);
    game.input.press('throw');
    hands.frames(2);
    expect(game.handles.dragging).toBe(true);
    game.state.player.yaw += 0.15;
    hands.frames(2);
    expect(Math.abs(drawn())).toBeGreaterThan(3);
    game.input.release('throw');
    hands.frames(2);
    expect(state()).toBe('running');
  });
});
