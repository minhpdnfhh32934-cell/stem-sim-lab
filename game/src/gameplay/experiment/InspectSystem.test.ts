import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import { aimAtMount } from '../../game/fitTesting';
import type { Game } from '../../game/Game';
import { basesAsBefore, beforeShelf, takeFromShelf, walk } from '../../game/stockTesting';
import { bootTestGame, lookAt, placePlayer } from '../../game/testing';
import { slotTarget } from '../storage/StockSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

const H = 1 / 60;
const ROOM = 'physics-lab';
const at = (id: string) => `${ROOM}/${id}`;
const STATION = at('circuit');
const SUPPLY = at('ohm-supply');
const LEADS = at('ohm-leads');
const AT_TABLE: Vec3 = [5.1, 0, 5.05];
const IN_AISLE: Vec3 = [5.1, 0, 5.8];
const FROM_D: readonly Vec3[] = [[12, 0, 6.6], [5.1, 0, 6.6], AT_TABLE];
const FROM_H: readonly Vec3[] = [[16.4, 0, 6.6], [5.1, 0, 6.6], AT_TABLE];

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / H)); i++) game.update(H);
};

const press = (game: Game, action: 'secondary' | 'examine') => {
  game.input.press(action);
  game.update(H);
  game.input.release(action);
  game.update(H);
};

async function lab() {
  const booted = await bootTestGame({ content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game);
  await booted.game.scenes.load(ROOM);
  frames(booted.game, 1);
  return booted;
}

function takeTo(game: Game, id: string, dest: Vec3): void {
  const cabinet = game.stock.slotOf(id)?.shelf.cabinet;
  takeFromShelf(game, id);
  walk(game, [...(cabinet === 'H' ? FROM_H.slice(0, -1) : FROM_D.slice(0, -1)), dest]);
  placePlayer(game, dest);
  frames(game, 0.2);
  expect(game.interaction.heldId).toBe(id);
}

describe('the inspect window on G (empty hands)', () => {
  it('opens on G for an aimed equipment piece without picking it up, and closes on G, F or close()', async () => {
    const { game } = await lab();
    const toasted: string[] = [];
    game.events.subscribe('ItemInspected', ({ entityId }) => toasted.push(entityId));

    takeTo(game, SUPPLY, IN_AISLE);
    expect(game.interaction.drop()).toBe(true);
    frames(game, 1);

    const entity = game.world.entity(SUPPLY)!;
    const p = entity.pose.position;
    placePlayer(game, [p[0], 0, p[2] + 0.7]);
    lookAt(game, p);
    game.update(H);

    expect(game.interaction.heldId).toBeNull();
    expect(game.interaction.focused?.id).toBe(SUPPLY);
    expect(game.interaction.primaryAction(SUPPLY)?.id).toBe('grab');
    const secondary = game.interaction.secondaryAction(SUPPLY);
    expect(secondary?.id).toBe('examine');
    expect(secondary?.label).toBe('View 3D model');

    game.setLanguage('vi');
    expect(game.interaction.secondaryAction(SUPPLY)?.label).toBe('Xem mô hình 3D');
    game.setLanguage('en');

    // G opens the 3D inspect window for the aimed piece without picking it up or firing the old toast.
    press(game, 'secondary');
    expect(game.state.session.examine).toBe(SUPPLY);
    expect(game.interaction.heldId).toBeNull();
    expect(toasted).toEqual([]);
    const info = game.inspect.info()!;
    expect(info.name).toBe('DC power supply');
    expect(info.what).toMatch(/^A school bench power supply/);
    expect(info.specs[0]).toEqual({ label: 'Output', value: '1.5, 3, 6 or 12 V DC' });

    // Stays open across frames with empty hands, then closes on G.
    frames(game, 0.2);
    expect(game.state.session.examine).toBe(SUPPLY);
    press(game, 'secondary');
    expect(game.state.session.examine).toBeNull();

    // Re-open with G, close with F.
    press(game, 'secondary');
    expect(game.state.session.examine).toBe(SUPPLY);
    press(game, 'examine');
    expect(game.state.session.examine).toBeNull();

    // Re-open with G, close via close() (the Esc / button path).
    press(game, 'secondary');
    expect(game.state.session.examine).toBe(SUPPLY);
    expect(game.inspect.close()).toBe(true);
    expect(game.state.session.examine).toBeNull();
  });

  it('opens on G for a piece still on an open cabinet shelf without taking it out', async () => {
    const { game } = await lab();
    const slot = game.stock.slotOf(SUPPLY)!;
    const targetId = slotTarget(slot);

    placePlayer(game, beforeShelf(game, SUPPLY));
    lookAt(game, slot.center);
    frames(game, 0.1);
    expect(game.interaction.perform(slot.shelf.cabinetId, 'open')).toBe(true);
    frames(game, 1.5);
    lookAt(game, slot.center);
    game.update(H);

    expect(game.interaction.focused?.id).toBe(targetId);
    expect(game.interaction.secondaryAction(targetId)?.id).toBe('examine');
    expect(game.interaction.secondaryAction(targetId)?.label).toBe('View 3D model');

    press(game, 'secondary');
    expect(game.state.session.examine).toBe(targetId);
    expect(game.stock.isStored(SUPPLY)).toBe(true);
    expect(game.interaction.heldId).toBeNull();
    expect(game.inspect.info()?.name).toBe('DC power supply');

    press(game, 'secondary');
    expect(game.state.session.examine).toBeNull();
  });

  it('keeps Assemble on G while holding a piece, and Grab on G for a set-down work mat', async () => {
    const { game } = await lab();
    placePlayer(game, AT_TABLE);
    expect(game.interaction.primaryAction(STATION)?.id).toBe('assemble');
    expect(game.interaction.secondaryAction(STATION)?.id).toBe('grab');

    takeTo(game, LEADS, AT_TABLE);
    aimAtMount(game, STATION, 'leads');
    expect(game.interaction.focused?.id).toBe(STATION);
    expect(game.interaction.primaryAction(STATION)?.id).toBe('attach');
    expect(game.interaction.secondaryAction(STATION)?.id).toBe('assemble');

    press(game, 'secondary');
    expect(game.state.session.assembly?.stationId).toBe(STATION);
    expect(game.state.session.examine ?? null).toBeNull();
    expect(game.interaction.heldId).toBe(LEADS);
  });
});
