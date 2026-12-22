import { describe, expect, it } from 'vitest';
import { DEMO_WALK_SPEED, HAND_SPEED, TWO_HANDED } from '../gameplay/demo/DemoDirector';
import type { Game } from './Game';
import { bootTestGame, flush } from './testing';
import { oldPhysicsHall } from './parkedPhysics';

// The teacher's demonstration of the inclined plane in the real game (headless): he comes in through
// the lab's door when he is elsewhere, takes the pieces (copies made in the stock) by hand, opens a
// cabinet's door on its hinges, sets the base at a free bench place, and runs it on the real station
// flagged as a demonstration; nothing jumps, and the player's own state is not touched.

const H = 1 / 60;
const EXPERIMENT = 'inclined-plane';
const DEMO = 'demo.';

async function lab() {
  const { game } = await bootTestGame({ content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  let sceneId = '';
  for (const scene of game.content.scenes.all()) {
    if (scene.kind !== 'world') continue;
    if (game.wallScreen.guideOf(scene.id, EXPERIMENT)) sceneId = scene.id;
  }
  await game.scenes.load(sceneId);
  for (let i = 0; i < 90; i++) game.update(H); // everything settles
  const guide = game.wallScreen.guideOf(sceneId, EXPERIMENT)!;
  const slotOf = (piece: string) => {
    const step = guide.steps.find((s) => s.id === `take.${piece}`)!;
    return step.objects
      .slice(1)
      .map((o) => (o.includes('/') ? o : `${guide.room.id}/${o}`))
      .map((id) => game.stock.slotOf(id))
      .find((s) => s !== undefined)!;
  };
  /** The demo's copy of a stock piece (the id `demoBuild` gives it): never the piece's own. */
  const copyOf = (id: string) =>
    `${id.slice(0, id.indexOf('/') + 1)}${DEMO}${id.slice(id.indexOf('/') + 1)}`;
  return { game, sceneId, guide, slotOf, copyOf };
}

/** What the player has: untouched by the demonstration. */
const mineOf = (game: Game, stationId: string) => () =>
  JSON.stringify([
    game.state.player.inventory, // (not where they stand: a person walking by may nudge them)
    game.state.progression,
    game.interaction.heldId,
    game.stations.view(stationId)?.session.history.length ?? 0,
  ]);

describe('the teacher’s demonstration (inclined plane)', () => {
  it('takes the pieces from their stores by hand, a door opened on its hinges, and sets them at their places', async () => {
    const { game, sceneId, guide, slotOf, copyOf } = await lab();
    const ramp = slotOf('base');
    const support = slotOf('support');
    expect(support.shelf.kind).toBe('cabinet'); // a store with a door
    const cabinet = support.shelf.cabinetId;
    const originals = [ramp, support].map((s) => s.pieces[0]!.entityId);
    const pieces = originals.map(copyOf);

    // The teacher stands in this lab, a few metres from the player's spawn.
    const o = game.scenes.offsetOf(sceneId)!;
    const scene = game.content.scenes.get(sceneId);
    const spawn: readonly number[] = scene.kind === 'world' ? scene.spawn.position : [0, 0, 0];
    const teacher = game.npcs.view('teacher')!;
    teacher.sceneId = sceneId;
    teacher.x = (spawn[0] ?? 0) + 1.5;
    teacher.z = spawn[2] ?? 0;

    const mine = mineOf(game, guide.stationId);
    const player = mine();
    expect(game.entityStates.get(cabinet, 'open') === true).toBe(false);
    expect(game.demo.start(EXPERIMENT)).toBeNull();
    const director = game.demo.current!;

    let last: [number, number] = [teacher.x + o[0], teacher.z + o[2]];
    let maxBody = 0;
    let maxPiece = 0;
    const lastPiece: ([number, number, number] | null)[] = [null, null];
    const inHand: { door: number; open: boolean; near: number }[] = [];
    for (
      let frames = 0;
      frames < 9000 && !director.where('support')?.startsWith('slot:');
      frames++
    ) {
      game.update(H);
      const at: [number, number] = [teacher.x + o[0], teacher.z + o[2]];
      maxBody = Math.max(maxBody, Math.hypot(at[0] - last[0], at[1] - last[1]));
      last = at;
      pieces.forEach((id, i) => {
        const e = game.world.entity(id);
        if (!e) return;
        const p = e.pose.position;
        const before = lastPiece[i];
        if (before) {
          maxPiece = Math.max(
            maxPiece,
            Math.hypot(p[0] - before[0], p[1] - before[1], p[2] - before[2]),
          );
        }
        lastPiece[i] = [p[0], p[1], p[2]];
        if (director.carrying === (i === 0 ? 'base' : 'support') && inHand[i] === undefined) {
          // In the hand, within an arm's reach, the door (if any) open.
          inHand[i] = {
            door: game.hinges.fraction(i === 0 ? ramp.shelf.cabinetId : cabinet),
            open: game.entityStates.get(cabinet, 'open') === true,
            near: Math.hypot(p[0] - at[0], p[2] - at[1]),
          };
        }
      });
    }
    expect(director.where('base')).toMatch(/^slot:/);
    expect(director.where('support')).toMatch(/^slot:/);
    // The ramp's store is open (a rack); the support's cabinet was opened on its hinges, all the way.
    expect(inHand).toHaveLength(2);
    expect(inHand.at(1)?.open).toBe(true);
    if (game.world.entity(cabinet)?.item.hinged) expect(inHand.at(1)?.door).toBe(1);
    for (const h of inHand) expect(h.near).toBeLessThan(1.2);
    // Nothing jumped: the body walked at its speed, a piece moved at the hand's or the body's.
    expect(maxBody).toBeLessThanOrEqual(DEMO_WALK_SPEED * H * 1.5 + 1e-3);
    expect(maxPiece).toBeLessThanOrEqual((HAND_SPEED + DEMO_WALK_SPEED) * H * 1.5 + 1e-3);
    // The demo's own copies lie at their places; the stock's own pieces never left it.
    for (const id of pieces) expect(game.world.entity(id)).toBeDefined();
    for (const id of originals) expect(game.stock.isStored(id)).toBe(true);
    expect(mine()).toBe(player);

    // Stopped: its copies are gone, the cabinet shut as it was.
    game.demo.cancel();
    for (const id of pieces) expect(game.world.entity(id)).toBeUndefined();
    for (const id of originals) expect(game.stock.isStored(id)).toBe(true);
    expect(game.entityStates.get(cabinet, 'open') === true).toBe(false);
    expect(mine()).toBe(player);
  }, 300_000);

  it('comes in through the lab’s door walking, then runs the real apparatus on its bench', async () => {
    const { game, sceneId, guide, copyOf, slotOf } = await lab();
    const o = game.scenes.offsetOf(sceneId)!;
    // The teacher is in the scene on the other side of the lab's entrance.
    const pair = game.scenes.doorPairs.find(
      (p) => p.a.sceneId === sceneId || p.b.sceneId === sceneId,
    )!;
    const inside = pair.a.sceneId === sceneId ? pair.a : pair.b;
    const outside = inside === pair.a ? pair.b : pair.a;
    const away = game.content.scenes.get(outside.sceneId);
    const teacher = game.npcs.view('teacher')!;
    teacher.sceneId = outside.sceneId;
    teacher.x = away.kind === 'world' ? away.spawn.position[0] : 0;
    teacher.z = away.kind === 'world' ? away.spawn.position[2] : 0;

    const mine = mineOf(game, guide.stationId);
    const player = mine();
    let recorded = 0;
    const unsubscribe = game.events.subscribe('RunRecorded', () => recorded++);
    expect(game.demo.start(EXPERIMENT)).toBeNull();
    const director = game.demo.current!;
    expect(teacher.sceneId).not.toBe(sceneId); // he has not appeared: he has to come

    const base = copyOf(slotOf('base').pieces[0]!.entityId);
    const station = `${guide.room.id}/${DEMO}${guide.station.id}`;
    let first: [number, number] | null = null;
    let last: [number, number] | null = null;
    let maxStep = 0;
    let framesIn = 0;
    let moved = 0;
    let running = false;
    const sample = { a: {} as Record<string, number>, b: {} as Record<string, number> };
    // Two-handed jobs (fitting a piece): the other hand on the apparatus, within an arm's reach.
    let steadied = 0;
    let steadyFar = 0;
    for (let frames = 0; frames < 40_000 && !(running && moved > 0); frames++) {
      game.update(H);
      if (frames % 30 === 0) await flush(); // the neighbour scene attaches (its preparation awaited)
      if (!game.demo.active) break;
      if (teacher.steadying) {
        steadied++;
        expect(TWO_HANDED.has(director.hand.verb)).toBe(true);
        const far = Math.hypot(teacher.steadyX - teacher.x, teacher.steadyZ - teacher.z);
        steadyFar = Math.max(steadyFar, far);
      }
      if (teacher.sceneId === sceneId) {
        framesIn++;
        const at: [number, number] = [teacher.x + o[0], teacher.z + o[2]];
        first ??= at;
        if (last) maxStep = Math.max(maxStep, Math.hypot(at[0] - last[0], at[1] - last[1]));
        last = at;
      }
      const session = game.stations.view(station)?.session;
      if (session?.state === 'running') {
        if (!running) session.sample(sample.a);
        else if (frames % 20 === 0) {
          session.sample(sample.b);
          moved = Object.keys(sample.b).filter((k) => sample.b[k] !== sample.a[k]).length;
        }
        running = true;
      }
    }
    // He walked in through the entrance: continuous, never a jump, from beside its door.
    expect(first).not.toBeNull();
    expect(framesIn).toBeGreaterThan(60);
    const door = inside.door.position;
    expect(
      Math.hypot(
        (first as [number, number])[0] - (door[0] + o[0]),
        (first as [number, number])[1] - (door[2] + o[2]),
      ),
    ).toBeLessThan(3.5);
    // (through the doorway he goes door to door at the walker's own pace, a little over 3 m/s)
    expect(maxStep).toBeLessThanOrEqual(4 * H);
    // The demonstration reached the run, on the demo's own station: the apparatus moves.
    expect(game.world.entity(base)).toBeDefined();
    expect(director.step?.id).toBe('run');
    expect(running).toBe(true);
    expect(moved).toBeGreaterThan(0);
    // (the inclined plane's support is fitted to the ramp by hand)
    expect(steadied).toBeGreaterThan(0);
    expect(steadyFar).toBeLessThan(1.2);
    // None of it is the player's: no result, no history, no progress.
    expect(recorded).toBe(0);
    expect(mine()).toBe(player);
    unsubscribe();
    game.demo.cancel();
    expect(game.world.entity(base)).toBeUndefined();
    expect(game.stations.view(station)).toBeNull();
  }, 600_000);

  it('works at another bench when the player has already taken the base', async () => {
    const { game, sceneId, guide, copyOf, slotOf } = await lab();
    const ramp = slotOf('base');
    const own = ramp.pieces[0]!.entityId;
    // The player took the base out of its store (their hands let it go in the headless game, at the rack).
    expect(game.stock.take(ramp)).toBe(true);
    for (let i = 0; i < 120; i++) game.update(H);
    expect(game.stock.isStored(own)).toBe(false);
    const scene = game.content.scenes.get(sceneId);
    const spawn: readonly number[] = scene.kind === 'world' ? scene.spawn.position : [0, 0, 0];
    const teacher = game.npcs.view('teacher')!;
    teacher.sceneId = sceneId;
    teacher.x = (spawn[0] ?? 0) + 1.5;
    teacher.z = spawn[2] ?? 0;

    const mine = mineOf(game, guide.stationId);
    const player = mine();
    expect(game.demo.start(EXPERIMENT)).toBeNull(); // never refused because the player started
    const director = game.demo.current!;
    for (let frames = 0; frames < 9000 && !director.where('base')?.startsWith('slot:'); frames++) {
      game.update(H);
    }
    const copy = game.world.entity(copyOf(own));
    expect(copy).toBeDefined();
    expect(director.where('base')).toMatch(/^slot:/);
    // The player's own base is still theirs (out of its store, never driven), and the demo's stands
    // at another place.
    const theirs = game.world.entity(own)!.pose.position;
    const at = (copy as NonNullable<typeof copy>).pose.position;
    expect(Math.hypot(at[0] - theirs[0], at[2] - theirs[2])).toBeGreaterThan(0.5);
    expect(mine()).toBe(player);
    game.demo.cancel();
    expect(game.world.entity(copyOf(own))).toBeUndefined();
    expect(game.stock.isStored(own)).toBe(false);
    expect(game.world.entity(own)).toBeDefined();
  }, 300_000);
});
