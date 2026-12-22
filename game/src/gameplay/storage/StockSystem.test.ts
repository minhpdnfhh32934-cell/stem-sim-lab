import { beforeAll, describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { takeFromShelf, walk } from '../../game/stockTesting';
import { bootTestGame, lookAt, placePlayer } from '../../game/testing';
import { slotTarget } from './StockSystem';
import { OUT_KEY, type StockSlot } from './stock';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The cabinets' stock in the real Physics hall (real Rapier, shipped content): cabinet D's 100 Ω
// resistors, aimed at through its open doors and taken, then put back; the stock's pieces are no
// entities until taken; a piece left out with no saved place is back on its shelf at a reload.

const H = 1 / 60;
const LAB = 'physics-lab';
const CABINET = `${LAB}/cabinet-d`;

let game: Game;
const changes: GameEvents['StockChanged'][] = [];
const blocked: GameEvents['ActionBlocked'][] = [];
const slotOf = (shelf: string, item: string): StockSlot =>
  game.stock.slotsIn(LAB).find((s) => s.shelf.id === shelf && s.item.id === item)!;
/** Stands 1.5 m before cabinet D's front (it faces −z) and aims at a slot's middle. */
const aimAt = (slot: StockSlot) => {
  placePlayer(game, [slot.center[0], 0, 10.2]);
  lookAt(game, slot.center);
  game.update(H);
};

describe('the cabinets’ stock', () => {
  beforeAll(async () => {
    ({ game } = await bootTestGame({ content: oldPhysicsHall() }));
    await game.newGame('researcher-male');
    await game.scenes.load(LAB);
    for (let i = 0; i < 10; i++) game.update(H);
    game.events.subscribe('StockChanged', (e) => changes.push(e));
    game.events.subscribe('ActionBlocked', (e) => blocked.push(e));
  }, 60_000);

  it('keeps its pieces out of the world: no entity, no body', () => {
    const slots = game.stock.slotsIn(LAB);
    expect(slots.length).toBeGreaterThan(10);
    for (const slot of slots) {
      expect(game.stock.stored(slot)).toBe(slot.pieces.length);
      for (const piece of slot.pieces) expect(game.world.entity(piece.entityId)).toBeUndefined();
    }
  });

  it('refuses to hand one out while the cabinet is shut', () => {
    const slot = slotOf('D2', 'part-resistor-100');
    expect(game.interaction.perform(slotTarget(slot), 'take-piece')).toBe(false);
    expect(blocked.at(-1)?.reason).toBe('Open the cabinet first.');
  });

  it('hands one out of the open cabinet, aimed at through its doors', () => {
    expect(game.interaction.perform(CABINET, 'open')).toBe(true);
    for (let i = 0; i < 60; i++) game.update(H); // the doors swing open
    const slot = slotOf('D2', 'part-resistor-100');
    aimAt(slot);
    expect(game.interaction.focused?.id).toBe(slotTarget(slot));
    expect(game.interaction.primaryAction(slotTarget(slot))?.id).toBe('take-piece');
    game.interaction.interact();
    const first = slot.pieces[0]!.entityId;
    expect(game.interaction.heldId).toBe(first);
    expect(game.world.entity(first)).toBeDefined();
    expect(game.entityStates.get(first, OUT_KEY)).toBe(true);
    expect(game.stock.stored(slot)).toBe(slot.pieces.length - 1);
    expect(changes.at(-1)).toEqual({ slot: slot.key, pieceId: first, stored: false });
  });

  it('takes it back only on its own shelf', () => {
    const own = slotOf('D2', 'part-resistor-100');
    const other = slotOf('D1', 'part-cell-1v5');
    expect(game.interaction.primaryAction(slotTarget(other))).toBeNull();
    // Another item of the same shelf will do: the piece goes back to its own slot.
    const neighbour = slotOf('D2', 'part-resistor-220');
    expect(game.interaction.primaryAction(slotTarget(neighbour))?.id).toBe('return-piece');
    aimAt(own);
    expect(game.interaction.focused?.id).toBe(slotTarget(own));
    game.interaction.interact();
    const first = own.pieces[0]!.entityId;
    expect(game.interaction.heldId).toBeNull();
    expect(game.world.entity(first)).toBeUndefined();
    expect(game.entityStates.get(first, OUT_KEY)).toBe(false);
    expect(game.stock.stored(own)).toBe(own.pieces.length);
    expect(changes.at(-1)).toEqual({ slot: own.key, pieceId: first, stored: true });
  });

  it('asked while the doors still swing open, hands it out as soon as they are open', () => {
    const slot = slotOf('D2', 'part-resistor-100');
    const first = slot.pieces[0]!.entityId;
    aimAt(slot);
    expect(game.interaction.perform(CABINET, 'close')).toBe(true);
    for (let i = 0; i < 60; i++) game.update(H); // the doors swing shut
    expect(game.interaction.perform(CABINET, 'open')).toBe(true);
    for (let i = 0; i < 15; i++) game.update(H);
    expect(game.hinges.fraction(CABINET)).toBeLessThan(1);
    // A door still sweeps where the hands would hold it: the piece waits on its shelf.
    expect(game.interaction.perform(slotTarget(slot), 'take-piece')).toBe(true);
    expect(game.world.entity(first)).toBeUndefined();
    expect(game.stock.stored(slot)).toBe(slot.pieces.length);
    let frames = 0;
    for (; frames < 60 && game.interaction.heldId === null; frames++) game.update(H);
    expect(game.hinges.fraction(CABINET)).toBe(1);
    expect(game.interaction.heldId).toBe(first);
    expect(frames).toBeLessThanOrEqual(16); // the rest of the swing, and no more
    aimAt(slot);
    expect(game.interaction.perform(slotTarget(slot), 'return-piece')).toBe(true);
    // Walked off (beyond reach) or the cabinet shut before the doors are open: none is handed out.
    expect(game.interaction.perform(CABINET, 'close')).toBe(true);
    for (let i = 0; i < 60; i++) game.update(H);
    expect(game.interaction.perform(CABINET, 'open')).toBe(true);
    game.update(H);
    expect(game.interaction.perform(slotTarget(slot), 'take-piece')).toBe(true);
    placePlayer(game, [slot.center[0], 0, 6]);
    for (let i = 0; i < 60; i++) game.update(H);
    expect(game.interaction.heldId).toBeNull();
    expect(game.stock.stored(slot)).toBe(slot.pieces.length);
  });

  it.each([
    ['level', 0],
    ['looking down', -0.5],
  ])('lifts a piece off a high shelf clear of it, taken %s: the hold keeps it', (_how, pitch) => {
    // The top shelf of cabinet A (on the north wall, facing +z), above the eyes: the hold point is
    // below it. Swept straight from where it stood, the piece met its own shelf at once and stayed
    // there, past the hold's reach, until the hold broke.
    const slot = game.stock.slotsIn(LAB).find((s) => s.shelf.id === 'A1')!;
    const cabinet = slot.shelf.cabinetId;
    if (game.entityStates.get(cabinet, 'open') !== true) {
      expect(game.interaction.perform(cabinet, 'open')).toBe(true);
      for (let i = 0; i < 60; i++) game.update(H); // the doors swing open
    }
    placePlayer(game, [slot.center[0], 0, -10.2], 0, pitch);
    game.update(H);
    const piece = slot.pieces.find((p) => game.world.entity(p.entityId) === undefined)!;
    expect(game.interaction.perform(slotTarget(slot), 'take-piece')).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
    expect(game.interaction.heldId).toBe(piece.entityId);
    for (let i = 0; i < 90; i++) game.update(H); // 1.5 s: the hold breaks after 0.5 s stuck
    expect(game.interaction.heldId).toBe(piece.entityId);
    const at = game.world.entity(piece.entityId)!.pose.position;
    const front = slot.shelf.position[2] + slot.shelf.front;
    expect(at[2]).toBeGreaterThan(front); // out of the cabinet, in the hands
    const p = game.state.player;
    const eye = [p.position[0], p.position[1] + p.eyeHeight, p.position[2]];
    expect(Math.hypot(at[0] - eye[0]!, at[1] - eye[1]!, at[2] - eye[2]!)).toBeLessThan(1);
    // Put back for the next case.
    placePlayer(game, [slot.center[0], 0, -10.2]);
    lookAt(game, slot.center);
    game.update(H);
    expect(game.interaction.perform(slotTarget(slot), 'return-piece')).toBe(true);
    expect(game.world.entity(piece.entityId)).toBeUndefined();
  });

  // Any shelf, looking anywhere a player would while taking, taken as soon as the cabinet is
  // opened: the piece is in the hands and stays there as they turn and walk away. B3's pulley,
  // taken looking down at it while the doors still swung open, was swept out of the hands by the
  // left door (its hold point, low and near the cabinet, lies in the doors' sweep) and left behind
  // it on the walk; the test helper looked up to carry height first to dodge it.
  const SHELVES = [
    ['A1', 'high', 'physics-lab/newton-timer'], // the first of the digital timers every station shares
    ['A2', 'middle', 'pendulum-bay/pendulum-protractor'],
    ['B3', 'low', 'physics-lab/newton-pulley'],
    ['B4', 'bottom', 'physics-lab/newton-hanger'],
  ] as const;
  const LOOKS = [
    ['level', 0],
    ['down', -0.6],
    ['up', 0.4],
    ['at it', null],
  ] as const;
  it.each(
    SHELVES.flatMap(([shelf, height, id]) =>
      LOOKS.map(([how, pitch]) => [shelf, height, how, id, pitch] as const),
    ),
  )(
    'keeps a piece taken from shelf %s (%s), looking %s, as the player walks away',
    (_shelf, _height, _how, id, pitch) => {
      const slot = game.stock.slotOf(id)!;
      // Back in stock whatever an earlier case left (each case starts from the shelf).
      if (game.interaction.heldId !== null) game.interaction.drop();
      if (game.world.entity(id)) game.world.despawn(id);
      game.entityStates.set(id, OUT_KEY, false);
      for (let i = 0; i < 2; i++) game.update(H);
      expect(game.stock.isStored(id)).toBe(true);
      // Before its cabinet (on the north wall, facing +z), clear of its doors' swing, facing it,
      // the cabinet shut: E opens it, then E at the shelf (pressed again each frame until it gives
      // one, at most 1 s) — as quick as a player can be.
      const cabinet = slot.shelf.cabinetId;
      const [x] = slot.center;
      placePlayer(game, [x, 0, -10.2], 0, pitch ?? 0);
      if (pitch === null) lookAt(game, slot.center);
      game.update(H);
      if (game.entityStates.get(cabinet, 'open') === true) {
        expect(game.interaction.perform(cabinet, 'close')).toBe(true);
        for (let i = 0; i < 60; i++) game.update(H); // the doors swing shut
      }
      expect(game.interaction.perform(cabinet, 'open')).toBe(true);
      let taken = false;
      for (let i = 0; i < 60 && !taken; i++) {
        taken = game.interaction.perform(slotTarget(slot), 'take-piece');
        game.update(H);
      }
      expect(taken).toBe(true);
      for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
      expect(game.interaction.heldId).toBe(id);
      for (let i = 0; i < 30; i++) game.update(H);
      // Turned and walked off along the cabinets' row, then into the hall (0.1 m a frame, looking
      // where they go, a little down), as the station tests walk to the track: it comes along.
      walk(game, [
        [x + 8, 0, -10.2],
        [x + 8, 0, -7],
      ]);
      for (let i = 0; i < 60; i++) game.update(H); // 1 s: the hold breaks after 0.5 s stuck
      expect(game.interaction.heldId, 'still held').toBe(id);
      const at = game.world.entity(id)!.pose.position;
      const p = game.state.player;
      const eye = [p.position[0], p.position[1] + p.eyeHeight, p.position[2]];
      expect(Math.hypot(at[0] - eye[0]!, at[1] - eye[1]!, at[2] - eye[2]!)).toBeLessThan(1.2);
      // Put back for the next case.
      placePlayer(game, [x, 0, -10.2]);
      lookAt(game, slot.center);
      game.update(H);
      expect(game.interaction.perform(slotTarget(slot), 'return-piece')).toBe(true);
      expect(game.world.entity(id)).toBeUndefined();
    },
  );

  // A cabinet opened with a piece already in the hands, held low before one of its doors (looking
  // down, as at a low shelf): the doors swing for 0.5 s and the hold point lies in their sweep. A
  // door shoved the piece round to its far side, where it caught as the player stepped back and
  // the hold broke. The doors wait while it is in their way, as they do for the player.
  const DOORS = [
    ['left', -0.4],
    ['right', 0.4],
  ] as const;
  it.each(
    (['a', 'b', 'c'] as const).flatMap((letter) =>
      DOORS.map(([door, dx]) => [letter.toUpperCase(), door, letter, dx] as const),
    ),
  )(
    'opening cabinet %s with a piece held before its %s door: the doors wait for it',
    (_name, _door, letter, dx) => {
      const id = 'physics-lab/newton-gate-a'; // the first light gate on B1
      const cabinet = `${LAB}/cabinet-${letter}`;
      // From its shelf into the hands (cabinet B is opened for it).
      if (game.interaction.heldId !== null) game.interaction.drop();
      if (game.world.entity(id)) game.world.despawn(id);
      game.entityStates.set(id, OUT_KEY, false);
      for (let i = 0; i < 2; i++) game.update(H);
      takeFromShelf(game, id);
      // A step back from the row (clear of every swing), before the cabinet, which is shut.
      const [cx] = game.world.entity(cabinet)!.pose.position;
      const [px] = game.state.player.position;
      walk(game, [
        [px, 0, -9.2],
        [cx + dx, 0, -9.2],
      ]);
      if (game.entityStates.get(cabinet, 'open') === true) {
        expect(game.interaction.perform(cabinet, 'close')).toBe(true);
        for (let i = 0; i < 60; i++) game.update(H); // the doors swing shut
      }
      expect(game.hinges.fraction(cabinet)).toBe(0);
      // Up to it, then looking down before the door: the piece held low, where the door will swing.
      walk(game, [[cx + dx, 0, -10.2]]);
      placePlayer(game, [cx + dx, 0, -10.2], 0, -0.8);
      for (let i = 0; i < 30; i++) game.update(H);
      expect(game.interaction.heldId).toBe(id);
      expect(game.interaction.perform(cabinet, 'open')).toBe(true);
      for (let i = 0; i < 60; i++) game.update(H); // twice the swing
      expect(game.interaction.heldId, 'held while the doors open').toBe(id);
      expect(game.hinges.fraction(cabinet), 'the doors wait for the piece').toBeLessThan(1);
      // Stepped back, the piece out of their way: the doors open the rest, the piece comes along.
      walk(game, [[cx + dx, 0, -9]]);
      for (let i = 0; i < 60; i++) game.update(H); // 1 s: the hold breaks after 0.5 s stuck
      expect(game.hinges.fraction(cabinet)).toBe(1);
      expect(game.interaction.heldId, 'still held').toBe(id);
      const at = game.world.entity(id)!.pose.position;
      const p = game.state.player;
      const eye = [p.position[0], p.position[1] + p.eyeHeight, p.position[2]];
      expect(Math.hypot(at[0] - eye[0]!, at[1] - eye[1]!, at[2] - eye[2]!)).toBeLessThan(1.2);
    },
  );

  it('brings a piece left out with no saved place back to its shelf when the hall loads', async () => {
    const slot = slotOf('C4', 'projectile-ball');
    const ball = slot.pieces[0]!.entityId;
    game.entityStates.set(ball, OUT_KEY, true); // taken earlier, set down, and not saved anywhere
    await game.scenes.load(LAB);
    expect(game.world.entity(ball)).toBeUndefined();
    expect(game.entityStates.get(ball, OUT_KEY)).toBe(false);
    expect(game.stock.stored(slot)).toBe(slot.pieces.length);
  });
});
