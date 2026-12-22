import { describe, expect, it } from 'vitest';
import { rotate, type Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { headingOf, tiltOf } from '../interaction/hold';
import { OUT_KEY } from '../storage/stock';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Owner's feedback (2026-12-04): the pieces fetched one at a time from the cabinets and set down by
// the apparatus are kept across save/Continue (ContainerSave, `world.objects`), out of their store;
// a fitted piece comes back fitted; one in the hands at the save is back on its shelf; a pose that
// is out of the world, or of a piece in its store, is dropped. Piloted on Ohm's law (its mat where
// it stood before Phase N7a, as AssemblyDrag.test does).

const H = 1 / 60;
const ROOM = 'physics-lab';
const at = (id: string) => `${ROOM}/${id}`;
const STATION = at('circuit');
const SUPPLY = at('ohm-supply');
const LEADS = at('ohm-leads');
/** South of the bench, facing the mat (AssemblyDrag.test). */
const AT_TABLE: Vec3 = [5.1, 0, 5.05];
const FROM_D: readonly Vec3[] = [[12, 0, 6.6], [5.1, 0, 6.6], AT_TABLE];
const FROM_H: readonly Vec3[] = [[16.4, 0, 6.6], [5.1, 0, 6.6], AT_TABLE];
/** On the floor before the bench, by the mat (within NEAR_M). */
const BY_THE_MAT: Vec3 = [5.45, 0, 4.5];
const BY_THE_MAT_2: Vec3 = [4.75, 0, 4.5];

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / H)); i++) game.update(H);
};

async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage, content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game);
  await booted.game.scenes.load(ROOM);
  frames(booted.game, 1);
  return booted;
}

/** Takes a piece from its cabinet to the table, in the hands. */
function take(game: Game, id: string): void {
  const cabinet = game.stock.slotOf(id)?.shelf.cabinet;
  takeFromShelf(game, id);
  walk(game, cabinet === 'H' ? FROM_H : FROM_D);
  placePlayer(game, AT_TABLE);
  frames(game, 0.2);
  expect(game.interaction.heldId).toBe(id);
}

/** Takes a piece and sets it down (E) on the floor by the mat. */
function bring(game: Game, id: string, spot: Vec3): void {
  take(game, id);
  placePlayer(game, AT_TABLE);
  lookAt(game, spot);
  game.update(H);
  game.input.press('interact');
  game.update(H);
  game.input.release('interact');
  frames(game, 1.5);
  expect(game.interaction.heldId).toBeNull();
}

/** Saves, ends the game and continues the save in a new one. */
async function saveAndContinue(game: Game, storage: MemorySaveStorage, edit?: (d: Saved) => void) {
  placePlayer(game, AT_TABLE);
  expect(game.save()?.ok).toBe(true);
  game.dispose();
  if (edit) {
    const key = saveKey(storage);
    const data = JSON.parse(storage.read(key) ?? '{}') as Saved;
    edit(data);
    storage.write(key, JSON.stringify(data));
  }
  const again = await bootTestGame({ storage, content: oldPhysicsHall() });
  expect((await again.game.continueGame()).ok).toBe(true);
  frames(again.game, 1.5);
  return again;
}

interface Pose {
  position: number[];
  rotation: number[];
}
interface Saved {
  world: {
    objects: Record<string, Pose>;
    entityStates: Record<string, Record<string, unknown>>;
  };
}

/** The slot's save key (not its backup). */
function saveKey(storage: MemorySaveStorage): string {
  const key = [...storage.data.keys()].find(
    (k) => k.startsWith('simlab.save.') && !k.endsWith('.backup'),
  );
  if (!key) throw new Error('no save written');
  return key;
}

const poseOf = (game: Game, id: string) => {
  const { position, rotation } = game.world.entity(id)!.pose;
  return { position: [...position], heading: headingOf(rotation) };
};
const gap = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));
const turnBetween = (a: number, b: number) =>
  Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));

/** A ray straight down onto drop socket `mount` of the open view (AssemblyDrag.test). */
function rayOnto(game: Game, mount: string): { origin: Vec3; dir: Vec3 } {
  const socket = game.assembly.targets().find((s) => s.mount.id === mount);
  if (!socket) throw new Error(`no drop socket ${mount}`);
  const centre = rotate(socket.holder.pose.rotation, socket.at, [0, 0, 0]);
  for (let i = 0; i < 3; i++) centre[i] = (centre[i] ?? 0) + (socket.holder.pose.position[i] ?? 0);
  return { origin: [centre[0], centre[1] + 1, centre[2]], dir: [0, -1, 0] };
}

describe('pieces set down by the apparatus kept across Continue (owner’s feedback 2026-12-04)', () => {
  it('keeps each set-down piece where it lay, at rest, out of its cabinet; the tray shows them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    bring(game, LEADS, BY_THE_MAT);
    bring(game, SUPPLY, BY_THE_MAT_2);
    const leads = poseOf(game, LEADS);
    const supply = poseOf(game, SUPPLY);
    const slots = [game.stock.slotOf(LEADS)!, game.stock.slotOf(SUPPLY)!];
    const stored = slots.map((s) => game.stock.stored(s));

    const { game: again, logs } = await saveAndContinue(game, storage);
    for (const [id, before] of [
      [LEADS, leads],
      [SUPPLY, supply],
    ] as const) {
      const entity = again.world.entity(id);
      expect(entity, id).toBeDefined();
      // Where it lay, level, the same heading: at rest, not tumbled (1.5 s of physics since).
      expect(gap(entity!.pose.position, before.position), id).toBeLessThan(0.02);
      expect(turnBetween(headingOf(entity!.pose.rotation), before.heading), id).toBeLessThan(0.02);
      expect(tiltOf(entity!.pose.rotation), id).toBeLessThan(0.02);
      // Out of its cabinet: not also on its shelf (one entity, the shelf's count unchanged).
      expect(again.stock.isStored(id), id).toBe(false);
      expect([...again.world.allEntities()].filter((e) => e.id === id)).toHaveLength(1);
    }
    expect(
      slots.map((s) => again.stock.stored(again.stock.slotOf(s.pieces[0]!.entityId)!)),
    ).toEqual(stored);
    expect(logs.filter((l) => l.level === 'warn' && l.channel.endsWith('Containers'))).toEqual([]);
    // By the apparatus (nearby.ts): in its loose pieces and the assembly view's tray.
    expect(
      again.stations
        .loosePieces(STATION)
        .map((p) => p.entityId)
        .sort(),
    ).toEqual([LEADS, SUPPLY].sort());
    expect(again.stations.findPiece(STATION, 'leads')).toEqual({ at: 'near', entityId: LEADS });
    placePlayer(again, AT_TABLE);
    frames(again, 0.1);
    again.assembly.open(STATION);
    expect(
      again.assembly
        .tray()
        .map((p) => p.entityId)
        .sort(),
    ).toEqual([LEADS, SUPPLY].sort());
    // And it still goes on by a drag from there.
    expect(again.assembly.startDrag(LEADS)).toBe(true);
    const ray = rayOnto(again, 'leads');
    again.assembly.dragPointer(ray.origin, ray.dir);
    expect(again.assembly.endDrag()).toBe('fitted');
    expect(again.entityStates.get(LEADS, 'mount')).toBe(`${STATION}/leads`);
    await flush();
  });

  it('a fitted piece comes back fitted (no pose kept for it); a loose one beside it where it lay', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    bring(game, LEADS, BY_THE_MAT);
    // Saved once loose (its pose kept), then fitted by a drag: that older pose is forgotten.
    expect(game.save()?.ok).toBe(true);
    expect(game.state.world.objects[LEADS]).toBeDefined();
    game.assembly.open(STATION);
    expect(game.assembly.startDrag(LEADS)).toBe(true);
    const ray = rayOnto(game, 'leads');
    game.assembly.dragPointer(ray.origin, ray.dir);
    expect(game.assembly.endDrag()).toBe('fitted');
    game.assembly.close();
    frames(game, 0.5);
    bring(game, SUPPLY, BY_THE_MAT_2);
    const supply = poseOf(game, SUPPLY);
    const fittedAt = poseOf(game, LEADS).position;

    let saved: Saved | null = null;
    const { game: again } = await saveAndContinue(game, storage, (d) => {
      saved = structuredClone(d);
    });
    expect(saved!.world.objects[LEADS]).toBeUndefined();
    expect(saved!.world.objects[SUPPLY]).toBeDefined();
    expect(again.entityStates.get(LEADS, 'mount')).toBe(`${STATION}/leads`);
    expect(again.stations.view(STATION)?.assembled).toContain('leads');
    expect(gap(again.world.entity(LEADS)!.pose.position, fittedAt)).toBeLessThan(0.02);
    expect(again.stock.isStored(LEADS)).toBe(false);
    expect(gap(again.world.entity(SUPPLY)!.pose.position, supply.position)).toBeLessThan(0.02);
    // The fitted one is no loose piece: the tray has the supply only.
    expect(again.stations.loosePieces(STATION).map((p) => p.entityId)).toEqual([SUPPLY]);
    await flush();
  });

  it('a piece in the hands at the save is back on its shelf (a held pose is never kept), even one saved set down before', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    bring(game, SUPPLY, BY_THE_MAT_2);
    expect(game.save()?.ok).toBe(true); // its pose kept
    const slot = game.stock.slotOf(SUPPLY)!;
    const full = game.stock.stored(slot) + 1;
    // Picked up again: in the hands when the game is saved.
    placePlayer(game, AT_TABLE);
    lookAt(game, game.world.entity(SUPPLY)!.pose.position);
    frames(game, 0.1);
    game.input.press('interact');
    game.update(H);
    game.input.release('interact');
    frames(game, 1.5);
    expect(game.interaction.heldId).toBe(SUPPLY);

    const { game: again } = await saveAndContinue(game, storage);
    expect(again.interaction.heldId).toBeNull();
    expect(again.world.entity(SUPPLY)).toBeUndefined();
    expect(again.stock.isStored(SUPPLY)).toBe(true);
    expect(again.stock.stored(again.stock.slotOf(SUPPLY)!)).toBe(full);
    expect(again.state.world.objects[SUPPLY]).toBeUndefined();
    await flush();
  });

  it('a save without a piece’s pose (an older build’s) loads as before: the piece back on its shelf', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    bring(game, LEADS, BY_THE_MAT);
    const slot = game.stock.slotOf(LEADS)!;
    const full = game.stock.stored(slot) + 1;
    const { game: again, logs } = await saveAndContinue(game, storage, (d) => {
      expect(d.world.entityStates[LEADS]?.[OUT_KEY]).toBe(true);
      Reflect.deleteProperty(d.world.objects, LEADS); // as this build's predecessors wrote it
    });
    expect(again.world.entity(LEADS)).toBeUndefined();
    expect(again.stock.isStored(LEADS)).toBe(true);
    expect(again.stock.stored(again.stock.slotOf(LEADS)!)).toBe(full);
    expect(again.stations.loosePieces(STATION)).toEqual([]);
    expect(logs.filter((l) => l.level === 'warn' && l.channel.endsWith('Containers'))).toEqual([]);
    await flush();
  });

  it('a pose out of the world, or of a piece in its store, is dropped with a warning: the piece is on its shelf', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    bring(game, LEADS, BY_THE_MAT);
    bring(game, SUPPLY, BY_THE_MAT_2);
    const { game: again, logs } = await saveAndContinue(game, storage, (d) => {
      // Fallen through the floor; and one marked back in its store with a pose left over.
      d.world.objects[LEADS] = { ...d.world.objects[LEADS]!, position: [5.45, -3, 4.5] };
      d.world.entityStates[SUPPLY] = { ...d.world.entityStates[SUPPLY], [OUT_KEY]: false };
    });
    const warnings = logs
      .filter((l) => l.level === 'warn' && l.channel.endsWith('Containers'))
      .map((l) => l.message)
      .sort();
    expect(warnings).toEqual(
      [
        `Saved container "${LEADS}" stands outside its room: it starts from its placement`,
        `Saved container "${SUPPLY}" is in its store: it starts from its placement`,
      ].sort(),
    );
    for (const id of [LEADS, SUPPLY]) {
      expect(again.world.entity(id), id).toBeUndefined();
      expect(again.stock.isStored(id), id).toBe(true);
    }
    await flush();
  });

  it('a piece kept in the hall’s cabinets may lie in another room of its scene (the pendulum bay)', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    bring(game, SUPPLY, BY_THE_MAT_2);
    const { game: again, logs } = await saveAndContinue(game, storage, (d) => {
      const pose = d.world.objects[SUPPLY]!;
      // The bay's open floor by its west wall (its room is the hall, physics-lab).
      d.world.objects[SUPPLY] = { ...pose, position: [23.6, pose.position[1]!, -11] };
    });
    expect(logs.filter((l) => l.level === 'warn' && l.channel.endsWith('Containers'))).toEqual([]);
    const lying = again.world.entity(SUPPLY)!.pose.position;
    expect(lying[0]).toBeGreaterThan(23);
    expect(again.stock.isStored(SUPPLY)).toBe(false);
    await flush();
  });
});
