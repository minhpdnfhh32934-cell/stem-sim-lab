import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import { aimAtMount, heldYaw, mountPoint, turnHeldTo } from '../../game/fitTesting';
import type { Game } from '../../game/Game';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, placePlayer } from '../../game/testing';
import { FINISH_KEY, FIT_KEY, FIT_TURN_KEY } from './fitting';
import { AT_WORK_KEY } from './workPositions';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Phase N8a, piloted on Ohm's law: the one fit API through the game (E at the aim, and the click
// of the assembly view, which aims the hands with the mouse: one path), the assembly view's and the
// inspect window's state machines. The mat stands where it stood before Phase N7a (basesAsBefore).

const H = 1 / 60;
const ROOM = 'physics-lab';
const at = (id: string) => `${ROOM}/${id}`;
const STATION = at('circuit');
const BOARD = at('ohm-baseboard');
const SUPPLY = at('ohm-supply');
const LEADS = at('ohm-leads');
/** South of the bench, facing the work position (OhmsLawStation.test's AT_TABLE). */
const AT_TABLE: Vec3 = [5.1, 0, 5.05];
const FROM_D: readonly Vec3[] = [[12, 0, 6.6], [5.1, 0, 6.6], AT_TABLE];
const FROM_H: readonly Vec3[] = [[16.4, 0, 6.6], [5.1, 0, 6.6], AT_TABLE];

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / H)); i++) game.update(H);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);

async function lab() {
  const booted = await bootTestGame({ content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game);
  await booted.game.scenes.load(ROOM);
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  return { ...booted, blocked };
}

/** Takes a piece from its cabinet to the bench, the player standing at the table. */
function take(game: Game, id: string): void {
  const cabinet = game.stock.slotOf(id)?.shelf.cabinet;
  takeFromShelf(game, id);
  walk(game, cabinet === 'H' ? FROM_H : FROM_D);
  placePlayer(game, AT_TABLE);
  frames(game, 0.2);
  expect(game.interaction.heldId).toBe(id);
}

/** Takes a piece, aims at the mat's socket `socket`, turns it `quarter` quarter turns, fits it. */
function offer(game: Game, id: string, socket: string, quarter = 0): boolean {
  if (game.interaction.heldId !== id) take(game, id);
  aimAtMount(game, STATION, socket);
  turnHeldTo(game, STATION, quarter);
  aimAtMount(game, STATION, socket);
  const done = act(game, STATION, 'attach');
  frames(game, 0.1);
  return done;
}

const notices = (game: Game) => game.stations.view(STATION)?.notices ?? [];

describe('the fit API by hand (Phase N8a, Ohm’s law)', () => {
  it('refuses the board turned across with the reason; half a turn round it is the same board', async () => {
    const { game, blocked } = await lab();
    expect(offer(game, BOARD, 'board', 1)).toBe(false);
    expect(blocked.at(-1)).toBe(
      'Turned across, the Circuit baseboard does not go in: turn it a quarter turn (mouse wheel).',
    );
    expect(game.interaction.heldId).toBe(BOARD); // still in hand
    // Phase N8b: turned round its posts still take the supply's leads — no wrong way (symmetric).
    expect(offer(game, BOARD, 'board', 2)).toBe(true);
    expect(game.entityStates.get(BOARD, FIT_KEY)).toBe('');
    expect(game.entityStates.get(BOARD, FIT_TURN_KEY)).toBe(2);
    expect(game.stations.fitState(BOARD)).toMatchObject({ mistake: null, left: 0 });
    expect(notices(game)).toEqual([]);
    // It sits turned half round on the mat, as fitted.
    expect(heldYawOf(game, BOARD)).toBeCloseTo(Math.PI, 3);
    // Taken off and fitted square, it is right too.
    placePlayer(game, AT_TABLE);
    expect(act(game, BOARD, 'detach')).toBe(true);
    expect(game.entityStates.get(BOARD, FIT_TURN_KEY)).toBe(0);
    expect(offer(game, BOARD, 'board', 0)).toBe(true);
    expect(game.stations.fitState(BOARD)).toMatchObject({ mistake: null, left: 0 });
  });

  it('fits the supply WRONG on the leads’ place, which then takes no leads', async () => {
    const { game, blocked } = await lab();
    expect(offer(game, BOARD, 'board')).toBe(true);
    expect(offer(game, SUPPLY, 'leads')).toBe(true);
    expect(game.entityStates.get(SUPPLY, 'mount')).toBe(`${STATION}/leads`);
    expect(game.stations.fitState(SUPPLY)?.mistake).toBe('socket');
    expect(notices(game)).toContain('The DC power supply is fitted in the wrong place.');
    expect(offer(game, LEADS, 'leads')).toBe(false);
    expect(blocked.at(-1)).toBe('Something is already fitted there.');
  });

  it('refuses a piece at a socket it does not go on, naming what that place takes', async () => {
    const { game, blocked } = await lab();
    expect(offer(game, LEADS, 'supply')).toBe(false);
    expect(blocked.at(-1)).toBe('The Leads does not go there: that place takes the DC supply.');
    // Aimed at its own place it goes on, any way round (a bundle).
    expect(offer(game, LEADS, 'leads', 1)).toBe(true);
    expect(game.stations.fitState(LEADS)).toMatchObject({ mistake: null, left: 0 });
  });

  it('a supply stands any way round (its leads reach either way); its leads can go in wrong', async () => {
    const { game } = await lab();
    expect(offer(game, BOARD, 'board')).toBe(true);
    // Phase N8b: turned, nothing changes in the circuit — so it is not fitted wrong.
    expect(offer(game, SUPPLY, 'supply', 3)).toBe(true);
    expect(game.stations.fitState(SUPPLY)?.mistake).toBeNull();
    placePlayer(game, AT_TABLE);
    // E plugs the red lead into the + post; G (the other offer) into the − post, as a hand can.
    expect(game.interaction.primaryAction(SUPPLY)?.label).toBe('Plug the red lead into the + post');
    expect(game.interaction.secondaryAction(SUPPLY)?.label).toBe(
      'Plug the red lead into the − post',
    );
    const volts = () => game.circuits.board(BOARD)?.state.volts;
    expect(act(game, SUPPLY, 'finish-wrong')).toBe(true);
    expect(volts()).toBe(0); // one lead in: nothing yet
    expect(act(game, SUPPLY, 'finish')).toBe(true); // the black into the − post: both in one post
    expect(game.stations.fitState(SUPPLY)).toMatchObject({ left: 0, next: null });
    expect(notices(game)).toEqual([
      'Done wrong on the DC power supply: Plug the red lead into the − post.',
    ]);
    expect(volts()).toBe(0); // the supply shorted at one post, the board unfed
    // Both crossed: the board is fed (reversed: the run's model takes the polarity).
    placePlayer(game, AT_TABLE);
    expect(act(game, SUPPLY, 'detach')).toBe(true);
    expect(offer(game, SUPPLY, 'supply')).toBe(true);
    placePlayer(game, AT_TABLE);
    expect(act(game, SUPPLY, 'finish-wrong')).toBe(true);
    expect(act(game, SUPPLY, 'finish-wrong')).toBe(true);
    expect(game.stations.fitState(SUPPLY)?.wrong).toHaveLength(2);
    expect(volts()).toBeGreaterThan(0);
  });

  it('asks for the finishing actions in order, ahead of the piece’s own actions', async () => {
    const { game } = await lab();
    expect(offer(game, BOARD, 'board')).toBe(true);
    expect(offer(game, SUPPLY, 'supply')).toBe(true);
    expect(game.stations.fitState(SUPPLY)).toMatchObject({ mistake: null, left: 2 });
    expect(notices(game)).toEqual([
      'Still to do on the DC power supply: Plug the red lead into the + post.',
    ]);
    // E on the supply: the next finishing action is the prompt.
    placePlayer(game, AT_TABLE);
    expect(game.interaction.primaryAction(SUPPLY)?.label).toBe('Plug the red lead into the + post');
    expect(act(game, SUPPLY, 'finish')).toBe(true);
    expect(game.interaction.primaryAction(SUPPLY)?.label).toBe(
      'Plug the black lead into the − post',
    );
    expect(act(game, SUPPLY, 'finish')).toBe(true);
    expect(game.stations.fitState(SUPPLY)).toMatchObject({ left: 0, next: null });
    expect(game.entityStates.get(SUPPLY, FINISH_KEY)).toBe(2);
    expect(notices(game)).toEqual([]);
    // Nothing left to finish: no finishing action is offered or done.
    expect(game.interaction.primaryAction(SUPPLY)?.id).not.toBe('finish');
    expect(act(game, SUPPLY, 'finish')).toBe(false);
    // Taken off, its leads come out with it: fitted again, they are to plug in again.
    expect(act(game, SUPPLY, 'detach')).toBe(true);
    expect(game.entityStates.get(SUPPLY, FINISH_KEY)).toBe(0);
    expect(offer(game, SUPPLY, 'supply')).toBe(true);
    expect(game.stations.fitState(SUPPLY)?.left).toBe(2);
  });

  it('fits electrical power’s mat in detail too (Phase N8d): the same item, its own fit data', async () => {
    const { game } = await lab();
    // Electrical power's work mat is the same item as Ohm's; its steps now carry `fit`: its three
    // sockets, its own view. (Its baseboard is kept in a store since Phase N7b: the mat, set on its
    // bench, is the station.)
    const powerStation = at('power');
    expect(game.world.entity(powerStation)?.item.id).toBe(game.world.entity(STATION)?.item.id);
    expect(game.stations.view(powerStation)?.session.definition.id).toBe('electrical-power');
    expect(game.stations.fitSockets(powerStation).length).toBeGreaterThanOrEqual(3);
    expect(game.stations.assemblyAt(powerStation)).toBe(powerStation);
    expect(game.stations.assemblyAt(STATION)).toBe(STATION);
  });
});

/** An entity's heading against the mat's (rad, wrapped). */
function heldYawOf(game: Game, id: string): number {
  const entity = game.world.entity(id)!;
  const mat = game.world.entity(STATION)!;
  const turn = (q: readonly number[]) => 2 * Math.atan2(q[1] ?? 0, q[3] ?? 1);
  let a = turn(entity.pose.rotation) - turn(mat.pose.rotation);
  while (a <= -Math.PI) a += 2 * Math.PI;
  while (a > Math.PI) a -= 2 * Math.PI;
  return Math.abs(a);
}

describe('the assembly view (Phase N8a)', () => {
  /** The pointer's ray from a camera over the mat's front onto `target` (world). */
  function point(game: Game, target: Readonly<Vec3>): void {
    const origin: Vec3 = [target[0], target[1] + 0.6, target[2] + 0.6];
    const d: Vec3 = [target[0] - origin[0], target[1] - origin[1], target[2] - origin[2]];
    const n = Math.hypot(...d);
    game.assembly.pointer(origin, [d[0] / n, d[1] / n, d[2] / n]);
  }

  it('is offered by E on the mat set down, with empty hands; opens, holds the player, closes', async () => {
    const { game } = await lab();
    expect(game.entityStates.get(STATION, AT_WORK_KEY)).toBe(true);
    placePlayer(game, AT_TABLE);
    const assemble = game.interaction.primaryAction(STATION);
    expect(assemble?.id).toBe('assemble');
    expect(assemble?.label).toBe('Assemble');
    // Grab moves to the second action (G).
    expect(game.interaction.secondaryAction(STATION)?.id).toBe('grab');
    const opened: string[] = [];
    game.events.subscribe('AssemblyOpened', ({ stationId }) => opened.push(stationId));
    expect(act(game, STATION, 'assemble')).toBe(true);
    expect(opened).toEqual([STATION]);
    expect(game.state.session.assembly).toEqual({ stationId: STATION, completed: false });
    expect(game.state.session.aim?.off).toBe(true); // nothing aimed at until the pointer is on it
    expect(game.interaction.focused).toBeNull();
    // The player stands still while it is open.
    const before = [...game.state.player.position];
    game.input.press('moveForward');
    frames(game, 0.5);
    game.input.release('moveForward');
    expect(game.state.player.position[2]).toBeCloseTo(before[2] ?? NaN, 2);
    // Not offered again while open; the completed model, then the close-up again.
    expect(game.assembly.canAssemble(STATION)).toBe(false);
    game.assembly.showCompleted();
    expect(game.state.session.assembly?.completed).toBe(true);
    game.assembly.showCompleted(false);
    expect(game.state.session.assembly?.completed).toBe(false);
    expect(game.assembly.close()).toBe(true);
    expect(game.state.session.assembly).toBeNull();
    expect(game.state.session.aim).toBeNull();
    expect(game.assembly.close()).toBe(false);
  });

  it('holding a piece, E fits it at the aim and G opens the view; not on the mat lifted', async () => {
    const { game } = await lab();
    take(game, LEADS);
    aimAtMount(game, STATION, 'leads');
    expect(game.interaction.focused?.id).toBe(STATION);
    expect(game.interaction.primaryAction(STATION)?.id).toBe('attach');
    expect(game.interaction.secondaryAction(STATION)?.id).toBe('assemble');
    game.input.press('secondary');
    game.update(H);
    game.input.release('secondary');
    expect(game.state.session.assembly?.stationId).toBe(STATION);
    expect(game.interaction.heldId).toBe(LEADS); // still in hand, to fit in the view
    game.assembly.close();
    game.interaction.drop();
    frames(game, 0.5);
    placePlayer(game, AT_TABLE);
    expect(act(game, STATION, 'grab')).toBe(true);
    frames(game, 0.3);
    expect(game.assembly.canAssemble(STATION)).toBe(false);
  });

  it('aims the hands with the pointer: a click on a socket is the same fit as E at the aim', async () => {
    const { game } = await lab();
    take(game, BOARD);
    // Squared to the mat first (the wheel), as in the room.
    aimAtMount(game, STATION, 'board');
    turnHeldTo(game, STATION, 0);
    // Holding a piece the view still opens (from the hands' station: E on the mat is attach).
    expect(game.assembly.open(STATION)).toBe(true);
    // The pointer on the board's place; the view's click is the interaction's E.
    point(game, mountPoint(game, STATION, 'board'));
    game.update(H);
    expect(game.interaction.focused?.id).toBe(STATION);
    expect(game.interaction.primaryAction(STATION)?.id).toBe('attach');
    expect(game.interaction.interact()).toBe(true);
    frames(game, 0.1);
    expect(game.entityStates.get(BOARD, 'mount')).toBe(`${STATION}/board`);
    expect(game.stations.fitState(BOARD)?.mistake).toBeNull();
    // The pointer off the view: nothing is aimed at; E with a piece in hand sets nothing down.
    game.assembly.pointerOff();
    game.update(H);
    expect(game.interaction.focused).toBeNull();
    take(game, LEADS);
    game.assembly.open(STATION);
    game.assembly.pointerOff();
    game.input.press('interact');
    game.update(H);
    game.input.release('interact');
    expect(game.interaction.heldId).toBe(LEADS);
    // Its sockets: the board's, the supply's and the leads' places (the supply may go on the
    // leads' wrongly), what is on each, the box of the piece each is for.
    const sockets = game.assembly.sockets();
    expect(sockets.map((s) => [s.mount.id, s.piece, s.occupant])).toEqual([
      ['board', 'board', BOARD],
      ['supply', 'supply', null],
      ['leads', 'leads', null],
    ]);
    expect(sockets[1]?.size).toEqual([0.22, 0.12, 0.16]);
  });

  // Phase N8c: the pendulum's sockets are in the air (its clamp under the beam, its gate at the
  // bob), off the apparatus' own box (its base plate): the pointer on one has nothing in focus, so
  // the view's click fits there through the assembly view, as E aimed at the frame does.
  it("a click on a socket's outline off the apparatus' box fits the held piece there", async () => {
    const { game } = await lab();
    const PENDULUM = 'pendulum-bay/pendulum';
    const CLAMP = 'pendulum-bay/pendulum-boss-clamp';
    takeFromShelf(game, CLAMP);
    walk(game, [
      [21.6, 0, -10.2],
      [21.6, 0, -4],
      [25.9, 0, -2.9],
      [28.4, 0, -4.6],
    ]);
    expect(game.interaction.heldId).toBe(CLAMP);
    aimAtMount(game, PENDULUM, 'beam');
    turnHeldTo(game, PENDULUM, 0); // square: it goes on one way only
    expect(game.assembly.open(PENDULUM)).toBe(true);
    point(game, mountPoint(game, PENDULUM, 'beam'));
    game.update(H);
    expect(game.interaction.focused).toBeNull(); // the frame's own box is its base plate
    expect(game.interaction.interact()).toBe(false);
    expect(game.assembly.fitAtPointer()).toBe(true);
    frames(game, 0.1);
    expect(game.entityStates.get(CLAMP, 'mount')).toBe(`${PENDULUM}/beam`);
    // Nothing under the pointer: no fit.
    game.assembly.pointerOff();
    expect(game.assembly.fitAtPointer()).toBe(false);
  });

  it('lists everything about the apparatus in its column, marked as it stands', async () => {
    const { game } = await lab();
    game.assembly.open(STATION);
    let column = game.assembly.column()!;
    expect(column.name).toBe("Ohm's law: series and parallel resistors");
    expect(column.purpose).toMatch(/^To measure the voltage U/);
    expect(column.specs[0]).toEqual({ label: 'Supply', value: '1.5, 3, 6 or 12 V DC' });
    expect(column.pieces.map((p) => [p.name, p.mark])).toEqual([
      ['Circuit baseboard', 'missing'],
      ['DC supply', 'missing'],
      ['Leads', 'missing'],
      ['Resistor', 'missing'],
      ['Switch K', 'missing'],
      ['Ammeter', 'missing'],
      ['Voltmeter', 'missing'],
    ]);
    expect(column.adjustments.map((a) => [a.standard, a.mark])).toEqual([
      ['Needle on 0, within ±0.25 of a division', 'pending'],
      ['Needle on 0, within ±0.25 of a division', 'pending'],
    ]);
    expect(column.steps[0]).toEqual({
      text: 'Lay the circuit baseboard on the work position.',
      done: false,
      current: true, // the next action's step (owner's feedback 2026-12-04)
    });
    expect(column.held).toBeNull();
    game.assembly.close();
    expect(offer(game, BOARD, 'board', 2)).toBe(true);
    expect(offer(game, SUPPLY, 'supply')).toBe(true);
    game.assembly.open(STATION);
    column = game.assembly.column()!;
    expect(column.pieces.slice(0, 3).map((p) => p.mark)).toEqual([
      'fitted',
      'unfinished',
      'missing',
    ]);
    expect(column.steps[0]?.done).toBe(true);
    expect(column.notices).toEqual([
      'Still to do on the DC power supply: Plug the red lead into the + post.',
    ]);
    // Phase N8b: a lead plugged into the wrong post marks the supply wrong.
    expect(act(game, SUPPLY, 'finish-wrong')).toBe(true);
    column = game.assembly.column()!;
    expect(column.pieces.slice(0, 3).map((p) => p.mark)).toEqual(['fitted', 'wrong', 'missing']);
    expect(column.notices).toEqual([
      'Done wrong on the DC power supply: Plug the red lead into the − post.',
      'Still to do on the DC power supply: Plug the black lead into the − post.',
    ]);
    // In Vietnamese, from the data.
    game.setLanguage('vi');
    column = game.assembly.column()!;
    expect(column.purpose).toMatch(/^Đo hiệu điện thế U/);
    expect(column.adjustments[0]?.standard).toBe('Kim ở vạch 0, lệch không quá ±0,25 vạch chia');
  });

  it('closes when the scene changes or the Explain view opens', async () => {
    const { game } = await lab();
    const closed: string[] = [];
    game.events.subscribe('AssemblyClosed', ({ stationId }) => closed.push(stationId));
    game.assembly.open(STATION);
    game.events.publish('ExplainOpened', { stationId: STATION });
    expect(game.state.session.assembly).toBeNull();
    game.assembly.open(STATION);
    await game.scenes.load('physics-lab');
    expect(game.state.session.assembly).toBeNull();
    expect(closed).toEqual([STATION, STATION]);
  });
});

describe('the inspect window (Phase N8a)', () => {
  const press = (game: Game) => {
    game.input.press('examine');
    game.update(H);
    game.input.release('examine');
    game.update(H);
  };

  it('opens with F on a held piece, says what it is and does, and closes with F', async () => {
    const { game } = await lab();
    placePlayer(game, AT_TABLE);
    press(game);
    expect(game.state.session.examine ?? null).toBeNull(); // empty hands: nothing to inspect
    take(game, SUPPLY);
    expect(game.inspect.canOpen()).toBe(true);
    press(game);
    expect(game.state.session.examine).toBe(SUPPLY);
    const info = game.inspect.info()!;
    expect(info.name).toBe('DC power supply');
    expect(info.what).toMatch(/^A school bench power supply/);
    expect(info.use).toMatch(/red lead into the board’s \+ post/);
    expect(info.specs[0]).toEqual({ label: 'Output', value: '1.5, 3, 6 or 12 V DC' });
    // The player stands still meanwhile.
    const before = [...game.state.player.position];
    game.input.press('moveForward');
    frames(game, 0.3);
    game.input.release('moveForward');
    expect(game.state.player.position[2]).toBeCloseTo(before[2] ?? NaN, 2);
    press(game);
    expect(game.state.session.examine).toBeNull();
  });

  it('closes when the piece leaves the hands', async () => {
    const { game } = await lab();
    take(game, LEADS);
    expect(game.inspect.open()).toBe(true);
    game.interaction.drop();
    game.update(H);
    expect(game.state.session.examine).toBeNull();
    expect(game.inspect.open()).toBe(false); // nothing held
  });

  it('turning a held piece with the wheel works with the window shut (it reads the hold)', async () => {
    const { game } = await lab();
    take(game, SUPPLY);
    aimAtMount(game, STATION, 'supply');
    turnHeldTo(game, STATION, 2);
    expect(Math.abs(heldYaw(game, STATION))).toBeCloseTo(Math.PI, 1);
  });
});

describe('the assembly view on the other pilots (Phase N8b)', () => {
  it('the air track and the pendulum offer it, their column from their data', async () => {
    const { game } = await lab();
    const cases = [
      {
        id: at('newton'),
        purpose: /^To find how the acceleration a of a glider/,
        standards: [
          'Bubble centred: within a quarter turn of the foot (±0.25 mm)',
          'On its 0.20 m mark, within ±3 mm',
        ],
        sockets: ['glider', 'pulley', 'gate-a', 'gate-b', 'timer'],
      },
      {
        id: 'pendulum-bay/pendulum',
        purpose: /^To measure the period T of a simple pendulum/,
        standards: [
          '0 on the hanging string, within ±0.5°',
          'Straight under the pivot, within ±1 cm',
        ],
        sockets: ['beam', 'protractor', 'gate', 'timer'],
      },
    ];
    for (const c of cases) {
      expect(game.stations.assemblyAt(c.id), c.id).toBe(c.id);
      expect(game.assembly.open(c.id)).toBe(true);
      const column = game.assembly.column()!;
      expect(column.purpose).toMatch(c.purpose);
      expect(column.specs.length).toBeGreaterThanOrEqual(4);
      expect(column.adjustments.map((a) => a.standard)).toEqual(c.standards);
      game.assembly.close();
    }
    // The sockets fitted in detail on the air track (on it now: the track itself holds them).
    expect(game.stations.fitSockets(at('newton')).map((s) => s.mount.id)).toEqual(
      cases[0]!.sockets,
    );
  });
});

describe('the assembly view on the circuit benches (Phase N8d)', () => {
  it('electrical power, a cell’s EMF and the capacitor offer it, their column from their data', async () => {
    const { game } = await lab();
    const zero = 'Needle on 0, within ±0.25 of a division';
    const cases = [
      {
        id: at('power'),
        purpose: /^To measure the voltage U across R1 = 10 Ω/,
        vi: /^Đo hiệu điện thế U giữa hai đầu R1 = 10 Ω/,
        standards: [zero, zero],
        sockets: ['board', 'supply', 'leads'],
      },
      {
        id: at('emf'),
        purpose: /^To measure the terminal voltage U of a cell/,
        vi: /^Đo hiệu điện thế U giữa hai cực của pin/,
        standards: [zero, zero],
        sockets: ['board', 'leads'],
      },
      {
        id: at('rc'),
        purpose: /^To charge a capacitor from a DC supply/,
        vi: /^Nạp điện cho tụ điện từ nguồn điện một chiều/,
        standards: [
          '0 V across the capacitor: its sockets joined by a lead, then the lead taken off',
        ],
        sockets: [
          'board',
          'supply',
          'leads',
          'logger',
          'voltage-sensor',
          'current-sensor',
          'stopwatch',
        ],
      },
    ];
    for (const c of cases) {
      expect(game.stations.assemblyAt(c.id), c.id).toBe(c.id);
      expect(
        game.stations.fitSockets(c.id).map((s) => s.mount.id),
        c.id,
      ).toEqual(c.sockets);
      expect(game.assembly.open(c.id)).toBe(true);
      game.setLanguage('en');
      const column = game.assembly.column()!;
      expect(column.purpose).toMatch(c.purpose);
      expect(column.specs.length).toBe(4);
      expect(column.adjustments.map((a) => a.standard)).toEqual(c.standards);
      game.setLanguage('vi');
      expect(game.assembly.column()!.purpose).toMatch(c.vi);
      game.setLanguage('en');
      game.assembly.close();
    }
  });
});
