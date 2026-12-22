import { describe, expect, it } from 'vitest';
import { rotate, type Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { bootTestGame, lookAt, placePlayer } from '../../game/testing';
import { headingOf, tiltOf } from '../interaction/hold';
import { COACH_HINT } from './AssemblySystem';
import { FIT_KEY } from './fitting';
import { NEAR_M } from './nearby';
import type { DropSocket } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Owner's feedback (2026-12-04), piloted on Ohm's law (its mat where it stood before Phase N7a):
// a piece picked up levels itself; a piece is set down (not dropped) by the apparatus; the assembly
// view works with the pieces brought within NEAR_M of it and lists the others as not brought with
// where to fetch them; a piece is dragged onto a socket and let go there through the one fit API
// (right, WRONG, refused: back where it lay); the single next action; the coach once per save.

const H = 1 / 60;
const ROOM = 'physics-lab';
const at = (id: string) => `${ROOM}/${id}`;
const STATION = at('circuit');
const BOARD = at('ohm-baseboard');
const SUPPLY = at('ohm-supply');
const LEADS = at('ohm-leads');
/** South of the bench, facing the mat (OhmsLawStation.test's AT_TABLE). */
const AT_TABLE: Vec3 = [5.1, 0, 5.05];
const FROM_D: readonly Vec3[] = [[12, 0, 6.6], [5.1, 0, 6.6], AT_TABLE];
const FROM_H: readonly Vec3[] = [[16.4, 0, 6.6], [5.1, 0, 6.6], AT_TABLE];
/** On the floor before the bench: 0.6 m from the mat's box (by it). */
const BY_THE_MAT: Vec3 = [5.45, 0, 4.5];
const BY_THE_MAT_2: Vec3 = [4.75, 0, 4.5];
const BY_THE_MAT_3: Vec3 = [5.1, 0, 4.45];

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / H)); i++) game.update(H);
};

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

/** Takes a piece from its cabinet to the table. */
function take(game: Game, id: string): void {
  const cabinet = game.stock.slotOf(id)?.shelf.cabinet;
  takeFromShelf(game, id);
  walk(game, cabinet === 'H' ? FROM_H : FROM_D);
  placePlayer(game, AT_TABLE);
  frames(game, 0.2);
  expect(game.interaction.heldId).toBe(id);
}

/** Presses E (a frame), looking at `spot` from the table. */
function pressAt(game: Game, spot: Vec3): void {
  placePlayer(game, AT_TABLE);
  lookAt(game, spot);
  game.update(H);
  game.input.press('interact');
  game.update(H);
  game.input.release('interact');
}

/** Takes a piece and sets it down on the floor by the mat. */
function bring(game: Game, id: string, spot: Vec3 = BY_THE_MAT): void {
  take(game, id);
  pressAt(game, spot);
  frames(game, 1);
  expect(game.interaction.heldId).toBeNull();
}

/** A ray straight down onto drop socket `mount` of the open view (into origin, dir). */
function rayOnto(game: Game, mount: string): { origin: Vec3; dir: Vec3; socket: DropSocket } {
  const socket = game.assembly.targets().find((s) => s.mount.id === mount);
  if (!socket) throw new Error(`no drop socket ${mount}`);
  const centre = rotate(socket.holder.pose.rotation, socket.at, [0, 0, 0]);
  for (let i = 0; i < 3; i++) centre[i] = (centre[i] ?? 0) + (socket.holder.pose.position[i] ?? 0);
  return { origin: [centre[0], centre[1] + 1, centre[2]], dir: [0, -1, 0], socket };
}

const UP: { origin: Vec3; dir: Vec3 } = { origin: [5, 2, 4.5], dir: [0, 1, 0] };

describe('a piece in the hands (owner’s feedback 2026-12-04)', () => {
  it('picked up tipped, it levels itself, its heading kept; set down by E it lies where aimed', async () => {
    const { game } = await lab();
    bring(game, LEADS);
    const entity = game.world.entity(LEADS)!;
    // Set down level, near the spot aimed at (not dropped to tumble).
    expect(tiltOf(entity.pose.rotation)).toBeLessThan(0.02);
    expect(
      Math.hypot(entity.pose.position[0] - BY_THE_MAT[0], entity.pose.position[2] - BY_THE_MAT[2]),
    ).toBeLessThan(0.05);
    // Knocked onto its side (lifted a little, turned 0.6 rad, laid on its edge).
    const s = Math.SQRT1_2;
    const c = Math.cos(0.3); // yaw(0.6)·rotX(90°)
    const n = Math.sin(0.3);
    expect(game.physics.drive(LEADS)).toBe(true);
    entity.pose.position[1] += 0.1;
    entity.pose.rotation.splice(0, 4, s * c, s * n, -s * n, s * c);
    game.physics.stopDriving(LEADS);
    frames(game, 1.5);
    expect(tiltOf(entity.pose.rotation)).toBeGreaterThan(1);
    const heading = headingOf(entity.pose.rotation);
    // Picked up: level in the hands, the same heading (the wheel and a fit read it).
    expect(game.interaction.grab(entity)).toBe(true);
    frames(game, 1);
    expect(tiltOf(entity.pose.rotation)).toBeLessThan(0.03);
    expect(Math.abs(headingOf(entity.pose.rotation) - heading)).toBeLessThan(0.05);
    // The wheel still turns it about the vertical, a step at a time.
    game.interaction.turn(1);
    frames(game, 1);
    expect(Math.abs(headingOf(entity.pose.rotation) - (heading - Math.PI / 12))).toBeLessThan(0.05);
    expect(tiltOf(entity.pose.rotation)).toBeLessThan(0.03);
  });

  it('E with nothing to set it on lets it go, as before; the prompt’s spot follows the aim', async () => {
    const { game } = await lab();
    take(game, LEADS);
    lookAt(game, BY_THE_MAT);
    frames(game, 0.2);
    expect(game.interaction.setDownGhost).not.toBeNull(); // a spot: E sets it down there
    placePlayer(game, AT_TABLE, 0, 1.2); // looking up at nothing
    frames(game, 0.2);
    expect(game.interaction.setDownGhost).toBeNull();
    game.input.press('interact');
    game.update(H);
    game.input.release('interact');
    expect(game.interaction.heldId).toBeNull(); // dropped
  });
});

describe('the pieces brought by the apparatus (owner’s feedback 2026-12-04)', () => {
  it('the tray shows what lies within NEAR_M of the mat; the column lists the rest as not brought, with where to fetch it', async () => {
    const { game } = await lab();
    expect(NEAR_M).toBe(1.5);
    game.assembly.open(STATION);
    expect(game.assembly.tray()).toEqual([]);
    let column = game.assembly.column()!;
    const leads = () => column.pieces.find((p) => p.name === 'Leads')!;
    expect(leads()).toMatchObject({ mark: 'missing', brought: 'stored' });
    expect(leads().hint).toMatch(/, shelf D3$/);
    game.assembly.close();
    // Brought and set down by the mat: in the tray, usable; the column says brought.
    bring(game, LEADS);
    game.assembly.open(STATION);
    expect(game.assembly.tray().map((p) => [p.entityId, p.usable, p.inHand])).toEqual([
      [LEADS, true, false],
    ]);
    column = game.assembly.column()!;
    expect(leads()).toMatchObject({ mark: 'missing', brought: 'near', hint: '' });
    game.assembly.close();
    // Taken away from the bench (2.7 m off the mat): not by it any more.
    placePlayer(game, AT_TABLE);
    lookAt(game, game.world.entity(LEADS)!.pose.position);
    frames(game, 0.1);
    game.input.press('interact');
    game.update(H);
    game.input.release('interact');
    frames(game, 1.5); // stooped to the floor first (acted out)
    expect(game.interaction.heldId).toBe(LEADS);
    walk(game, [[5.1, 0, 6.6]]);
    placePlayer(game, [5.1, 0, 6.6], 0, -1.2);
    game.input.press('interact');
    game.update(H);
    game.input.release('interact');
    frames(game, 1);
    expect(game.interaction.heldId).toBeNull();
    placePlayer(game, AT_TABLE);
    frames(game, 0.1);
    game.assembly.open(STATION);
    expect(game.assembly.tray()).toEqual([]);
    expect(game.assembly.column()!.pieces.find((p) => p.name === 'Leads')).toMatchObject({
      brought: 'away',
      hint: 'Lies elsewhere: bring it here',
    });
    // In Vietnamese.
    game.setLanguage('vi');
    const vi = game.assembly.column()!.pieces.find((p) => p.brought === 'stored')!;
    expect(vi.hint).toMatch(/, ngăn [A-Z]\d$/);
  });
});

describe('assembly by drag and drop (owner’s feedback 2026-12-04)', () => {
  it('a piece dragged onto its socket goes on through the fit API; onto another refused, back where it lay', async () => {
    const { game, blocked } = await lab();
    bring(game, LEADS);
    const lay = [...game.world.entity(LEADS)!.pose.position];
    game.assembly.open(STATION);
    // Dragged from the tray: it stays where it lies (its copy follows the pointer) until let go.
    expect(game.assembly.startDrag(LEADS)).toBe(true);
    expect(game.interaction.heldId).toBeNull();
    expect(game.assembly.dragging?.entityId).toBe(LEADS);
    // Over the supply's place: refused, saying why.
    let ray = rayOnto(game, 'supply');
    game.assembly.dragPointer(ray.origin, ray.dir);
    expect(game.assembly.dragging).toMatchObject({ verdict: 'refused' });
    expect(game.assembly.dragging?.reason).toBe(
      'The Leads does not go there: that place takes the DC supply.',
    );
    expect(game.assembly.endDrag()).toBe('refused');
    expect(blocked.at(-1)).toBe('The Leads does not go there: that place takes the DC supply.');
    expect(game.assembly.dragging).toBeNull();
    expect(game.interaction.heldId).toBeNull();
    frames(game, 1); // still where it lay: it never left
    const back = game.world.entity(LEADS)!.pose.position;
    expect(Math.hypot(back[0] - lay[0]!, back[2] - lay[2]!)).toBeLessThan(0.03);
    // Over its own place: right; let go: fitted there, the station's own state.
    expect(game.assembly.startDrag(LEADS)).toBe(true);
    ray = rayOnto(game, 'leads');
    game.assembly.dragPointer(ray.origin, ray.dir);
    expect(game.assembly.dragging).toMatchObject({ verdict: 'right', reason: null });
    expect(game.assembly.dragging?.socket?.mount.id).toBe('leads');
    expect(game.assembly.endDrag()).toBe('fitted');
    frames(game, 0.1);
    expect(game.entityStates.get(LEADS, 'mount')).toBe(`${STATION}/leads`);
    expect(game.stations.fitState(LEADS)?.mistake).toBeNull();
    expect(game.interaction.heldId).toBeNull();
  });

  it('the wheel turns the dragged piece where it lies; turned across, its place refuses it, saying why', async () => {
    const { game } = await lab();
    bring(game, BOARD);
    game.assembly.open(STATION);
    expect(game.assembly.startDrag(BOARD)).toBe(true);
    const ray = rayOnto(game, 'board');
    game.assembly.dragPointer(ray.origin, ray.dir);
    const before = game.assembly.dragging?.verdict;
    const heading = headingOf(game.world.entity(BOARD)!.pose.rotation);
    // Six notches: a quarter turn (each settles before the next).
    for (let i = 0; i < 6; i++) {
      expect(game.assembly.turnDragged(1)).toBe(true);
      frames(game, 0.5);
    }
    const turned = headingOf(game.world.entity(BOARD)!.pose.rotation);
    expect(Math.abs(Math.abs(turned - heading) - Math.PI / 2)).toBeLessThan(0.05);
    // The verdict read again as the quarter turn changed: across, refused with the reason.
    expect(before).not.toBe('refused');
    expect(game.assembly.dragging?.verdict).toBe('refused');
    expect(game.assembly.dragging?.reason).toBe(
      'Turned across, the Circuit baseboard does not go in: turn it a quarter turn (mouse wheel).',
    );
    expect(game.assembly.endDrag()).toBe('refused');
    expect(game.entityStates.get(BOARD, 'mount') ?? '').toBe('');
  });

  it('dragged onto a place it physically fits wrongly, it goes on WRONG (and runs so)', async () => {
    const { game } = await lab();
    bring(game, BOARD, BY_THE_MAT);
    bring(game, SUPPLY, BY_THE_MAT_2);
    game.assembly.open(STATION);
    expect(game.assembly.startDrag(BOARD)).toBe(true);
    let ray = rayOnto(game, 'board');
    game.assembly.dragPointer(ray.origin, ray.dir);
    expect(game.assembly.endDrag()).toBe('fitted');
    frames(game, 0.1);
    expect(game.assembly.startDrag(SUPPLY)).toBe(true);
    ray = rayOnto(game, 'leads');
    game.assembly.dragPointer(ray.origin, ray.dir);
    expect(game.assembly.dragging?.verdict).toBe('wrong');
    expect(game.assembly.endDrag()).toBe('wrong');
    expect(game.entityStates.get(SUPPLY, FIT_KEY)).toBe('socket');
    expect(game.stations.view(STATION)?.notices).toContain(
      'The DC power supply is fitted in the wrong place.',
    );
    // The column marks it as any wrong fit (the ring): no more than the notice says.
    expect(game.assembly.column()!.pieces.find((p) => p.name === 'DC supply')?.mark).toBe('wrong');
  });

  it('let go off any place it goes back; Esc gives up; from the hands it stays there; full hands refuse', async () => {
    const { game, blocked } = await lab();
    bring(game, LEADS);
    bring(game, BOARD, BY_THE_MAT_2);
    const lay = [...game.world.entity(LEADS)!.pose.position];
    game.assembly.open(STATION);
    expect(game.assembly.startDrag(LEADS)).toBe(true);
    game.assembly.dragPointer(UP.origin, UP.dir);
    expect(game.assembly.dragging?.socket).toBeNull();
    expect(game.assembly.endDrag()).toBe('returned');
    frames(game, 1);
    let back = game.world.entity(LEADS)!.pose.position;
    expect(Math.hypot(back[0] - lay[0]!, back[2] - lay[2]!)).toBeLessThan(0.03);
    // Given up (Esc, the pointer cancelled): back too.
    expect(game.assembly.startDrag(LEADS)).toBe(true);
    game.assembly.cancelDrag();
    expect(game.interaction.heldId).toBeNull();
    frames(game, 1);
    back = game.world.entity(LEADS)!.pose.position;
    expect(Math.hypot(back[0] - lay[0]!, back[2] - lay[2]!)).toBeLessThan(0.03);
    // The view closed mid-drag: back too.
    expect(game.assembly.startDrag(LEADS)).toBe(true);
    game.assembly.close();
    expect(game.interaction.heldId).toBeNull();
    // From the hands: let go off a place, it stays in them; another piece is refused meanwhile.
    game.assembly.open(STATION);
    frames(game, 1);
    expect(game.assembly.startDrag(BOARD)).toBe(true);
    game.assembly.endDrag(); // nowhere: back
    frames(game, 1);
    take(game, SUPPLY);
    game.assembly.open(STATION);
    expect(game.assembly.tray()[0]).toMatchObject({ entityId: SUPPLY, inHand: true });
    expect(game.assembly.startDrag(LEADS)).toBe(false);
    expect(blocked.at(-1)).toBe('Your hands are full: fit or put away the DC power supply first.');
    expect(game.assembly.startDrag(SUPPLY)).toBe(true);
    game.assembly.dragPointer(UP.origin, UP.dir);
    expect(game.assembly.endDrag()).toBe('kept');
    expect(game.interaction.heldId).toBe(SUPPLY);
    // The old paths keep working: holding it, the click (E) at its place fits it.
    expect(game.assembly.startDrag(SUPPLY)).toBe(true);
    game.assembly.cancelDrag();
    expect(game.interaction.heldId).toBe(SUPPLY);
  });
});

describe('the single next action (owner’s feedback 2026-12-04)', () => {
  it('fetch, open, drag onto its lit place, finish — said in English and Vietnamese', async () => {
    const { game } = await lab();
    // Nothing brought: fetch the baseboard from its store, by shelf.
    let next = game.assembly.next(STATION)!;
    expect(next.kind).toBe('fetch');
    expect(next.text).toMatch(
      /^Fetch the Circuit baseboard from the .+, shelf H2, and set it down by the .+ \(E\)\.$/,
    );
    expect(next.step).toBe('board');
    game.setLanguage('vi');
    expect(game.assembly.next(STATION)!.text).toMatch(/ngăn H2/);
    game.setLanguage('en');
    // Brought: open the view; in it, drag it onto its lit place (the tray marks it).
    bring(game, BOARD, BY_THE_MAT_3);
    next = game.assembly.next(STATION)!;
    expect(next).toMatchObject({ kind: 'open', entityId: BOARD });
    expect(next.text).toMatch(/^Open the assembly view: E on the /);
    game.assembly.open(STATION);
    next = game.assembly.next(STATION, true)!;
    expect(next).toMatchObject({ kind: 'fit', entityId: BOARD, socket: `${STATION}/board` });
    expect(next.text).toBe('Drag the Circuit baseboard from the tray onto its lit place.');
    expect(game.assembly.tray().find((p) => p.entityId === BOARD)?.next).toBe(true);
    expect(game.assembly.column()!.steps.find((s) => s.current)?.text).toBe(
      'Lay the circuit baseboard on the work position.',
    );
    expect(game.assembly.startDrag(BOARD)).toBe(true);
    let ray = rayOnto(game, 'board');
    game.assembly.dragPointer(ray.origin, ray.dir);
    expect(game.assembly.endDrag()).toBe('fitted');
    game.assembly.close();
    // The supply fitted: its first lead is the next action, pointed at.
    bring(game, SUPPLY, BY_THE_MAT_2);
    game.assembly.open(STATION);
    expect(game.assembly.startDrag(SUPPLY)).toBe(true);
    ray = rayOnto(game, 'supply');
    game.assembly.dragPointer(ray.origin, ray.dir);
    expect(game.assembly.endDrag()).toBe('fitted');
    next = game.assembly.next(STATION, true)!;
    expect(next).toMatchObject({ kind: 'finish', entityId: SUPPLY });
    expect(next.text).toBe('Click the DC supply: Plug the red lead into the + post.');
    expect(game.assembly.next(STATION)!.text).toBe(
      'E on the DC supply: Plug the red lead into the + post.',
    );
  });

  it('the N8d apparatus say theirs too: what to fetch, from which shelf, in both languages', async () => {
    const { game } = await lab();
    for (const id of [at('power'), at('emf'), at('rc'), 'pendulum-bay/resonance']) {
      game.setLanguage('en');
      const next = game.assembly.next(id);
      expect(next?.kind, id).toBe('fetch');
      expect(next?.text, id).toMatch(
        /^Fetch the .+, shelf [A-Z]\d, and set it down by the .+ \(E\)\.$/,
      );
      expect(game.stations.dropSockets(id).length, id).toBeGreaterThan(0);
      game.setLanguage('vi');
      expect(game.assembly.next(id)?.text, id).toMatch(/^Lấy .+, ngăn [A-Z]\d, rồi đặt xuống cạnh/);
    }
  });

  it('carrying the mat, the next action is to set it at a free place on a bench', async () => {
    const { game } = await lab();
    placePlayer(game, AT_TABLE);
    lookAt(game, [5.5, 0.91, 3.85]);
    game.update(H);
    expect(game.interaction.perform(STATION, 'grab')).toBe(true);
    frames(game, 0.5);
    const next = game.assembly.next(STATION)!;
    expect(next.kind).toBe('place-base');
    expect(next.text).toMatch(
      /^Set the .+ down at a free place on a bench \(E\): it snaps to the place\.$/,
    );
  });

  it('Newton’s air track from an empty bench: rack, bench, the foot fetched from its shelf, dragged on', async () => {
    // A new game: the O-bench empty, the air track on the long rack (Phase N7a).
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-male');
    await game.scenes.load(ROOM);
    frames(game, 1);
    const TRACK = at('newton');
    const FOOT = at('newton-foot');
    const AT_TRACK_BENCH: Vec3 = [19, 0, -5.1];
    expect(game.assembly.next(TRACK)).toBeNull(); // no station while it is in its store
    takeFromShelf(game, TRACK);
    walk(game, [[game.state.player.position[0], 0, -8.8], [19, 0, -8.8], AT_TRACK_BENCH]);
    // Carrying it: set it down at a free place on a bench.
    let next = game.assembly.next(TRACK)!;
    expect(next.kind).toBe('place-base');
    expect(next.text).toBe(
      'Set the Air track down at a free place on a bench (E): it snaps to the place.',
    );
    for (let i = 0; i < 6; i++) game.interaction.turn(1); // along the bench
    frames(game, 1.5);
    placePlayer(game, AT_TRACK_BENCH);
    lookAt(game, [19, 0.9, -3.75]);
    frames(game, 1);
    expect(game.interaction.setDown()).toBe(true);
    frames(game, 1.5);
    // At work: the first piece to fetch, from its cabinet and shelf.
    next = game.assembly.next(TRACK)!;
    expect(next).toMatchObject({ kind: 'fetch', step: 'foot' });
    expect(next.text).toMatch(
      /^Fetch the Levelling foot from the .+, shelf C1, and set it down by the Air track \(E\)\.$/,
    );
    expect(game.assembly.canAssemble(TRACK)).toBe(true);
    // Fetched and set down on the floor by the bench: open the view; in it, drag it on.
    takeFromShelf(game, FOOT);
    walk(game, [[game.state.player.position[0], 0, -8.8], [19, 0, -8.8], AT_TRACK_BENCH]);
    placePlayer(game, AT_TRACK_BENCH);
    lookAt(game, [19.4, 0, -4.45]);
    frames(game, 0.3);
    game.input.press('interact');
    game.update(H);
    game.input.release('interact');
    frames(game, 1);
    expect(game.interaction.heldId).toBeNull();
    expect(game.assembly.next(TRACK)).toMatchObject({ kind: 'open', entityId: FOOT });
    game.assembly.open(TRACK);
    next = game.assembly.next(TRACK, true)!;
    expect(next).toMatchObject({ kind: 'fit', entityId: FOOT, socket: `${TRACK}/foot` });
    expect(game.assembly.tray().map((p) => [p.entityId, p.next])).toContainEqual([FOOT, true]);
    expect(game.assembly.startDrag(FOOT)).toBe(true);
    const ray = rayOnto(game, 'foot');
    game.assembly.dragPointer(ray.origin, ray.dir);
    expect(game.assembly.dragging?.verdict).toBe('right');
    expect(game.assembly.endDrag()).toBe('fitted');
    expect(game.entityStates.get(FOOT, 'mount')).toBe(`${TRACK}/foot`);
    // Then its own hand step (the level), as its data says — pointing at the foot it turns (the
    // guide card's highlighted target, docs/guide-style.md).
    expect(game.assembly.next(TRACK, true)).toMatchObject({
      kind: 'step',
      step: 'level',
      entityId: FOOT,
    });
  });
});

describe('the coach (owner’s feedback 2026-12-04)', () => {
  it('shows the first time in a save, once; again from its ? button; kept in the save', async () => {
    const { game } = await lab();
    const shown: boolean[] = [];
    game.events.subscribe('AssemblyCoachChanged', (e) => shown.push(e.shown));
    game.assembly.open(STATION);
    expect(game.assembly.coach).toBe(true);
    game.assembly.dismissCoach();
    expect(game.assembly.coach).toBe(false);
    expect(game.state.progression.seen).toContain(COACH_HINT);
    game.assembly.close();
    game.assembly.open(STATION);
    expect(game.assembly.coach).toBe(false); // not again by itself
    game.assembly.showCoach();
    expect(game.assembly.coach).toBe(true);
    expect(shown).toEqual([false, true]);
    expect(game.saves.capture().progression.seen).toEqual([COACH_HINT]);
    // A new game has seen nothing.
    await game.newGame('researcher-male');
    expect(game.state.progression.seen).toEqual([]);
  });

  it('a first piece fitted by a drag puts it away for good', async () => {
    const { game } = await lab();
    bring(game, LEADS);
    game.assembly.open(STATION);
    expect(game.assembly.coach).toBe(true);
    expect(game.assembly.startDrag(LEADS)).toBe(true);
    const ray = rayOnto(game, 'leads');
    game.assembly.dragPointer(ray.origin, ray.dir);
    expect(game.assembly.endDrag()).toBe('fitted');
    expect(game.assembly.coach).toBe(false);
    expect(game.state.progression.seen).toContain(COACH_HINT);
  });
});
