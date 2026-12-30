import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Game } from '../game/Game';
import { CircuitBench, EMF_BENCH } from '../game/circuitBenchTesting';
import { BEFORE_STATION_SHELF, beforeShelf, takeFromShelf } from '../game/stockTesting';
import { lookAt, placePlayer } from '../game/testing';
import { isTablet } from '../gameplay/tablet/tabletRules';
import { MemorySaveStorage } from '../persistence/SaveSystem';
import type { HandInput } from './handInput';
import { aimAt, assemble, bootHands, type Hands, pieceFor } from './handPlayTesting';
import { type FakeEl, fakeDocument } from './ui/fakeDom';
import { HandChoiceView } from './ui/HandChoice';

const SPEED = 'phys-kinematics/speed';
const FIELD = 'phys-field-booth/field';
const SWITCH_OFF = 'Switch off the electromagnet';

/** The lead's choice of 28/12/2026, to be confirmed by the user: where E and another key do different things, a fist asks which. */
describe('what a fist asks', () => {
  let game: Game;
  let hands: Hands;
  const done: string[] = [];

  beforeAll(async () => {
    ({ game, hands } = await bootHands());
    assemble(game, SPEED);
    assemble(game, FIELD);
    game.events.subscribe('InteractionPerformed', ({ actionId }) => done.push(actionId));
    game.events.subscribe('ActionBlocked', ({ actionId }) => done.push(`refused ${actionId}`));
  }, 60_000);

  afterEach(() => {
    vi.restoreAllMocks();
    hands.input.cancel();
    hands.frames(3);
    done.length = 0;
  });

  it('both actions, in the prompt’s words, and does the one pressed', () => {
    aimAt(game, SPEED, `${SPEED}-magnet`);
    hands.fist();
    expect(hands.asked).toEqual([SWITCH_OFF, 'Take off the Rail electromagnet']);
    expect(done).toEqual([]);
    // It stands while the hand moves over it, and the world is left alone.
    hands.set({ walk: 1, lookX: 1 });
    hands.frames(20);
    expect(hands.asked).not.toBeNull();
    hands.set({ walk: 0 });
    hands.pick('Take off the Rail electromagnet');
    expect(hands.asked).toBeNull();
    expect(done).toEqual(['refused detach']); // the ball hangs on it: said, as by the key
  });

  it('nothing is done by “Never mind”, by looking away, by a pause or by the camera going off', () => {
    const open = () => {
      hands.set({});
      aimAt(game, SPEED, `${SPEED}-timer`);
      hands.fist();
      expect(hands.asked?.[0]).toBe('Read the results');
    };
    open();
    hands.input.cancel();
    hands.frames(2);
    expect(hands.asked).toBeNull();
    open();
    game.state.player.yaw += 1;
    hands.frames(3);
    expect(hands.asked).toBeNull();
    open();
    game.pause();
    hands.frames(2);
    expect(hands.asked).toBeNull();
    game.resume();
    hands.frames(2);
    open();
    const { play } = hands;
    hands.play = null;
    hands.frames(2);
    expect(hands.asked).toBeNull();
    hands.set(play!); // told anew: readings never go back
    expect(done).toEqual([]);
  });

  it.each([
    ['the game is paused', () => game.pause()],
    [
      'the game is paused, a reading comes and it goes on',
      () => {
        game.pause();
        hands.set({});
        game.resume();
      },
    ],
    ['the camera goes off', () => (hands.play = null)],
    ['another panel opens', () => (hands.panel = true)],
    ['another person comes before the camera', () => hands.set({ person: 7 })],
  ])('what was pressed is not done any more once %s, nor later', (_, cover) => {
    const { play } = hands;
    aimAt(game, SPEED, `${SPEED}-magnet`);
    hands.fist();
    const [off] = hands.input.choice!.options;
    expect(off!.label).toBe(SWITCH_OFF);
    hands.input.pick(off!); // the pointer's click, after the game's last frame
    cover();
    hands.frames(2);
    expect(hands.asked).toBeNull();
    game.resume();
    hands.panel = false;
    hands.set(play!); // told anew: readings never go back
    hands.frames(10);
    expect(done).toEqual([]);
    expect(hands.asked).toBeNull();
  });

  it('a knob turned step by step stays open; its way down is a click of the mouse’s', () => {
    const probe = `${FIELD}-probe`;
    aimAt(game, FIELD, probe, () => game.interaction.secondaryAction(probe)?.id === 'turn-up');
    hands.fist();
    if (hands.asked === null) throw new Error('nothing asked');
    const [, up, down] = hands.asked;
    expect(down).toMatch(/down$/);
    hands.pick(up!);
    hands.pick(up!);
    hands.pick(down!);
    expect(done).toEqual(['turn-up', 'turn-up', 'turn-down']);
    expect(hands.asked).toContain(up);
  });

  it('so does a rheostat on its board, not a switch', { timeout: 60_000 }, () => {
    const bench = new CircuitBench(game, new MemorySaveStorage(), EMF_BENCH);
    bench.fitAt('emf-baseboard', 'board');
    bench.plug('emf-switch', 0);
    bench.plug('emf-rheostat', 2);
    done.length = 0;
    bench.aim(bench.onBoard(bench.edgeMiddle(2), 0.03));
    hands.frames(2);
    hands.fist();
    for (let i = 0; i < 3; i++) hands.pick('Slide down (less resistance)');
    hands.pick('Slide up (more resistance)');
    expect(done).toEqual(['work-down', 'work-down', 'work-down', 'work']);
    expect(hands.asked).not.toBeNull();
    // The mouse moves the aim to the switch beside it: the button pressed was not about that one.
    const slide = hands.input.choice!.options[0]!;
    bench.aim(bench.onBoard(bench.edgeMiddle(0), 0.03));
    hands.input.pick(slide);
    hands.frames(3);
    expect(done).toEqual(['work-down', 'work-down', 'work-down', 'work']);
    expect(hands.asked).toBeNull();
    hands.fist();
    hands.pick('Close the switch');
    expect(hands.asked).toBeNull();
  });

  it('a fist that finds nothing says so, not at every try', () => {
    const said: string[] = [];
    game.events.subscribe('GameNotice', ({ text }) => said.push(text));
    aimAt(game, SPEED, `${SPEED}-timer`);
    hands.fist();
    hands.input.cancel();
    expect(said).toEqual([]);
    game.state.player.pitch = 1.2; // the ceiling
    hands.frames(3);
    expect(game.interaction.focused).toBeNull();
    hands.fist();
    hands.fist();
    expect(said).toEqual(['Nothing to hold here yet. Look straight at a thing first.']);
    hands.frames(310);
    hands.fist();
    expect(said).toHaveLength(2);
  });

  it('one action is done at once, the second key’s too; the 3D model alone is not asked about', () => {
    const slot = game.stock.slotOf(pieceFor(game, 'phys-dynamics/lever', 'bar'))!;
    placePlayer(game, beforeShelf(game, slot.pieces[0]!.entityId, BEFORE_STATION_SHELF));
    hands.frames(12);
    lookAt(game, slot.center);
    hands.frames(3);
    const id = game.interaction.focused!.id;
    expect(game.interaction.secondaryAction(id)?.id).toBe('examine');
    vi.spyOn(game.interaction, 'primaryAction').mockReturnValue(null);
    hands.close();
    expect(done).toEqual(['examine']);
    hands.open();
    game.inspect.close();
    vi.restoreAllMocks();
    done.length = 0;
    hands.frames(3);
    hands.fist();
    expect(hands.asked).toBeNull();
    for (let i = 0; i < 90 && !game.interaction.heldId; i++) hands.frames(1);
    expect(game.interaction.heldId).toBe(slot.pieces[0]!.entityId);
  });

  it('with a piece in hand it fits it where it goes, and asks where it would be refused', () => {
    // Its own place: at once, when the hand opens.
    const held = game.interaction.heldId!;
    expect(held).toMatch(/lever-bar/);
    const lever = 'phys-dynamics/lever';
    aimAt(game, lever, lever, () => {
      const use = game.interaction.primaryAction(lever);
      return use !== null && game.interaction.blockedReason(lever, use) === null;
    });
    expect(game.interaction.secondaryAction(lever)?.id).toBe('assemble');
    hands.close();
    expect(done).toEqual([]);
    hands.open();
    expect(hands.asked).toBeNull();
    for (let i = 0; i < 300 && game.interaction.heldId; i++) hands.frames(1);
    expect(done).toEqual(['attach']);
    // A piece that waits for others: refused, so the assembly view is offered beside the reason.
    done.length = 0;
    takeFromShelf(game, pieceFor(game, 'phys-dynamics/atwood', 'masses'), BEFORE_STATION_SHELF);
    const stand = 'phys-dynamics/atwood';
    done.length = 0;
    aimAt(game, stand, stand, () => {
      const use = game.interaction.primaryAction(stand);
      return use !== null && game.interaction.blockedReason(stand, use) !== null;
    });
    hands.fist();
    expect(hands.asked).toEqual([expect.stringContaining('Atwood masses'), 'Assemble']);
    expect(done).toEqual([]);
    hands.input.cancel();
    game.interaction.drop();
  });

  it('a held lab tablet: open it, or set it down', () => {
    const tablet = game.stock
      .slotsIn('physics-lab')
      .find((s) => isTablet(s.item))!
      .pieces.find((p) => game.stock.isStored(p.entityId))!.entityId;
    takeFromShelf(game, tablet);
    hands.frames(30);
    lookAt(game, [game.state.player.position[0], 0, game.state.player.position[2] - 1]);
    hands.frames(3);
    hands.fist();
    expect(hands.asked).toEqual(['Open the tablet', 'Set down']);
    hands.pick('Open the tablet');
    expect(game.tablet.open).toBe(true);
    game.tablet.close();
    hands.frames(3);
    hands.fist();
    hands.pick('Set down');
    hands.frames(30);
    expect(game.interaction.heldId).toBeNull();
  });

  it('presses E for its action, though that is offered anew at each look', () => {
    const timer = `${SPEED}-timer`;
    aimAt(game, SPEED, timer);
    const { interaction } = game;
    const read = interaction.primaryAction(timer)!;
    vi.spyOn(interaction, 'primaryAction').mockImplementation(() => ({ ...read, label: 'Read' }));
    vi.spyOn(interaction, 'secondaryAction').mockReturnValue(null);
    vi.spyOn(interaction, 'ownClickAction').mockReturnValue(null);
    hands.fist();
    expect(done).toEqual([`refused ${read.id}`]);
  });

  it('closes when the thing can no longer do what was asked (another player did it)', () => {
    const magnet = `${SPEED}-magnet`;
    aimAt(game, SPEED, magnet);
    hands.fist();
    expect(hands.asked).toContain(SWITCH_OFF);
    game.interaction.perform(magnet, 'trigger');
    hands.frames(3);
    expect(game.interaction.primaryAction(magnet)?.label).not.toBe(SWITCH_OFF);
    expect(hands.asked).toBeNull();
  });
});

it(
  'a control dial turned step by step keeps the choice open too',
  { timeout: 60_000 },
  async () => {
    const { game, hands } = await bootHands('chemistry-lab');
    const dial = [...game.world.allEntities()].find((e) =>
      e.id.endsWith('/titration-dial-resolution'),
    )!;
    const [x, , z] = dial.pose.position;
    for (let k = 0; k < 8 && game.interaction.focused?.id !== dial.id; k++) {
      placePlayer(game, [x + Math.sin((k * Math.PI) / 4), 0, z + Math.cos((k * Math.PI) / 4)]);
      hands.frames(6);
      lookAt(game, dial.pose.position);
      hands.frames(2);
    }
    hands.fist();
    const [raise, lower] = hands.asked!;
    hands.pick(raise!);
    hands.pick(raise!);
    hands.pick(lower!);
    expect(hands.asked).toEqual([raise, lower]);
  },
);

describe('the choice on screen', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('has a button for each action and one for none', () => {
    vi.stubGlobal('document', fakeDocument());
    const app = document.createElement('div');
    const run = vi.fn();
    const options = [
      { id: 'assemble', label: 'Assemble', repeats: false, run },
      { id: 'grab', label: 'Grab', repeats: false, run },
    ];
    const hands = {
      choice: null as HandInput['choice'],
      pick: vi.fn(),
      cancel: vi.fn(),
    };
    const view = new HandChoiceView(
      app,
      { texts: { ui: (_: string, english: string) => english } } as never,
      hands,
    );
    const root = (app as unknown as FakeEl).children[0]!;
    view.update();
    expect(root.classList.contains('hidden')).toBe(true);
    hands.choice = { target: 'a', part: 'a', held: null, options };
    view.update();
    expect(root.classList.contains('hidden')).toBe(false);
    expect(root.children.map((b) => b.textContent)).toEqual(['Assemble', 'Grab', 'Never mind']);
    root.children[1]!.fire('click');
    expect(hands.pick).toHaveBeenCalledWith(options[1]);
    root.children[2]!.fire('click');
    expect(hands.cancel).toHaveBeenCalled();
    hands.choice = null;
    view.update();
    expect(root.classList.contains('hidden')).toBe(true);
    expect(root.children).toEqual([]);
  });
});
