import { describe, expect, it } from 'vitest';
import { DEMO_WALK_SPEED, HAND_SPEED } from '../gameplay/demo/DemoDirector';
import laboratories from '../content/laboratories.json';
import { bootTestGame } from './testing';
import { oldPhysicsHall } from './parkedPhysics';

// The teacher's demonstration of every physics experiment in the real game (headless), from the
// teacher standing in the lab to the result of the real station's run: every step reached, every
// piece moved only by the hand or with the body (never a jump), fitted by the station's own fit, and
// the demo's own station run to its end (no session of its own, no refused fit, no error).

/** A coarse frame: the walk and the hand still move a few centimetres a frame. */
const H = 1 / 20;
/** Simulated seconds an experiment may take before it is called stalled. */
const CAP_S = 900;
const DEMO = 'demo.';
/** How long (s) after a run its apparatus may still be moving by itself (physics bringing it to rest). */
const AFTER_RUN_S = 3;

const PHYSICS: readonly string[] =
  (laboratories as readonly { id: string; experiments: readonly string[] }[]).find(
    (l) => l.id === 'physics',
  )?.experiments ?? [];

async function demoOf(experimentId: string) {
  const { game, logs } = await bootTestGame({ content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  let sceneId = '';
  for (const scene of game.content.scenes.all()) {
    if (scene.kind !== 'world') continue;
    if (game.wallScreen.guideOf(scene.id, experimentId)) sceneId = scene.id;
  }
  expect(sceneId, 'a scene with its station').not.toBe('');
  await game.scenes.load(sceneId);
  for (let i = 0; i < 30; i++) game.update(H); // everything settles
  const guide = game.wallScreen.guideOf(sceneId, experimentId)!;
  // The teacher stands in this lab, a little from the player's spawn.
  const scene = game.content.scenes.get(sceneId);
  const spawn: readonly number[] = scene.kind === 'world' ? scene.spawn.position : [0, 0, 0];
  const teacher = game.npcs.view('teacher')!;
  teacher.sceneId = sceneId;
  teacher.x = (spawn[0] ?? 0) + 1.5;
  teacher.z = spawn[2] ?? 0;
  return { game, logs, sceneId, guide, teacher };
}

describe('the teacher’s demonstration of every physics experiment', () => {
  it.each(PHYSICS.map((id) => [id]))(
    '%s: every step by hand, nothing jumps, the real run to its result',
    async (experimentId) => {
      const { game, logs, sceneId, guide, teacher } = await demoOf(experimentId);
      const o = game.scenes.offsetOf(sceneId)!;
      const demoStation = `${guide.room.id}/${DEMO}${guide.station.id}`;
      const mine = () =>
        JSON.stringify([
          game.state.player.inventory,
          game.state.progression,
          game.interaction.heldId,
          game.experiments.find(guide.stationId)?.history.length ?? 0,
        ]);
      const player = mine();
      expect(game.demo.start(experimentId)).toBeNull();
      const director = game.demo.current!;

      const reached = new Set<string>();
      const last = new Map<string, [number, number, number]>();
      const jumps: string[] = [];
      let completed = false;
      let lastBody: [number, number] = [teacher.x + o[0], teacher.z + o[2]];
      let maxBody = 0;
      const maxPiece = (HAND_SPEED + DEMO_WALK_SPEED) * H * 1.5 + 1e-3;
      let lastVerb = '';
      let afterRun = 0;
      let tidying = false;
      let undone: string[] | null = null;
      for (let f = 0; f < CAP_S / H && game.demo.active; f++) {
        game.update(H);
        tidying ||= director.phase === 'tidying' || director.phase === 'done';
        const step = tidying ? 'tidy' : director.step?.id;
        if (step && !tidying) reached.add(step);
        const at: [number, number] = [teacher.x + o[0], teacher.z + o[2]];
        maxBody = Math.max(maxBody, Math.hypot(at[0] - lastBody[0], at[1] - lastBody[1]));
        lastBody = at;
        const state =
          (game.stations.view(demoStation) ?? game.stations.view(guide.stationId))?.session.state ??
          'idle';
        if (state === 'completed') completed = true;
        if ((state === 'running' || state === 'completed') && undone === null) {
          // As the run starts (a short one is over within the frame): every piece fitted, set and
          // adjusted as its station asks.
          undone = (game.stations.view(demoStation)?.setup ?? [])
            .filter((s) => s.step.phase === 'before-run' && !s.done)
            .map((s) => s.step.id);
        }
        // A run moves its apparatus by its model (fast), and what it set going comes to rest in the
        // physics a moment after it ends (a ball rolling from where it landed): only the hand's work
        // is checked.
        if (state === 'running') afterRun = AFTER_RUN_S;
        else afterRun -= H;
        const running = afterRun > 0;
        // A piece just fitted is posed by the station on its mount, and what hangs on it with it (a
        // string drawn taut by its bob): the apparatus's own, as for the player's fit.
        const fitting = lastVerb === 'fit' && director.hand.verb !== 'fit';
        lastVerb = director.hand.verb;
        // Every demo object in the world now (one out of it a while, a part on a board, is compared
        // with where it was last seen when it comes back).
        for (const e of game.world.allEntities()) {
          if (!e.id.includes(`/${DEMO}`)) continue;
          const id = e.id;
          const p = e.pose.position;
          const before = last.get(id);
          const onMount = game.entityStates.get(id, 'mount');
          if (before && !running && !(fitting && onMount)) {
            const d = Math.hypot(p[0] - before[0], p[1] - before[1], p[2] - before[2]);
            if (d > maxPiece) jumps.push(`${id} ${d.toFixed(3)} m at ${step}`);
          }
          last.set(id, [p[0], p[1], p[2]]);
        }
      }
      const problems = logs
        .filter((l) => l.level === 'error' || (l.level === 'warn' && l.channel.includes('Demo')))
        .map((l) => `${l.channel}: ${l.message}`);
      const missing = guide.steps.map((s) => s.id).filter((s) => !reached.has(s));
      expect({
        missing,
        // Ended: every step done, then everything put back by hand.
        stuckAt: game.demo.active ? `${director.phase} ${director.step?.id ?? ''}` : null,
        problems,
        jumps: jumps.slice(0, 5),
        undone,
        completed,
      }).toEqual({
        missing: [],
        stuckAt: null,
        problems: [],
        jumps: [],
        undone: [],
        completed: true,
      });
      expect(maxBody).toBeLessThanOrEqual(4 * H);
      // Over: none of the demo's objects is left, the room's own apparatus is in its place again, and
      // nothing of it is the player's.
      expect([...game.world.allEntities()].filter((e) => e.id.includes(`/${DEMO}`))).toEqual([]);
      expect(
        game.world.entity(guide.stationId) ?? game.stock.isStored(guide.stationId),
      ).toBeTruthy();
      expect(mine()).toBe(player);
    },
    // Each takes 1–3 s here (≈ 2–7 simulated minutes); a capped stall (CAP_S) about 10 s.
    120_000,
  );
});
