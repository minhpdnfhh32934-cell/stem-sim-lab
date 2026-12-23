import { describe, expect, it } from 'vitest';
import { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import { Registry } from '../core/Registry';
import { bundledContent } from '../content';
import type { GameEvents } from '../game/GameEvents';
import { captureLogger } from '../game/testing';
import { runCsv } from './csv';
import { type ExperimentDefinition, ExperimentDefinitionSchema } from './experiment';
import { ExperimentSystem } from './ExperimentSystem';
import {
  atLevel,
  GROUND_NORMAL_Y,
  isGround,
  LANDING_FLAGS,
  LEVEL_TOLERANCE_M,
  measureLanding,
  touchPoint,
} from './landing';
import { BUILT_IN_MODELS } from './models';
import { withFlags } from './RunRecord';

const definition: ExperimentDefinition = ExperimentDefinitionSchema.parse(
  (bundledContent.experiments as { id: string }[]).find((e) => e.id === 'projectile-motion'),
);

describe('a landing (Phase N D2)', () => {
  it('is ground where the surface faces up, a wall or a ceiling is not', () => {
    expect(isGround([0, 1, 0])).toBe(true);
    const tilt = Math.acos(GROUND_NORMAL_Y) - 0.01; // just inside the limit
    expect(isGround([Math.sin(tilt), Math.cos(tilt), 0])).toBe(true);
    expect(isGround([Math.SQRT1_2, Math.SQRT1_2, 0])).toBe(false); // a 45° slope
    expect(isGround([-1, 0, 0])).toBe(false);
    expect(isGround([0, -1, 0])).toBe(false);
  });

  it('touches a surface its radius from its centre, against the normal', () => {
    expect(touchPoint([2, 0.03, 5], 0.03, [0, 1, 0], [0, 0, 0])).toEqual([2, 0, 5]);
    expect(touchPoint([22.72, 1, 8], 0.03, [-1, 0, 0], [0, 0, 0])).toEqual([
      expect.closeTo(22.75, 12),
      1,
      8,
    ]);
  });

  it('measures the true distance from the foot to the touch point, unflagged when level', () => {
    const from: Vec3 = [1, 0, 8];
    const to: Vec3 = [4, 0.01, 12]; // within the level tolerance
    const landing = measureLanding(from, to, false);
    expect(landing.distance).toBeCloseTo(Math.hypot(3, 0.01, 4), 12);
    expect(landing.flags).toEqual([]);
    expect(landing.collided).toBe(false);
    expect(landing.heightChanged).toBe(false);
    // Its line's ends are copies: the caller's arrays may be reused.
    expect(landing.from).toEqual(from);
    expect(landing.to).toEqual(to);
    to[0] = 99;
    expect(landing.to[0]).toBe(4);
  });

  it('flags a collision, another height, or both — the distance never adjusted', () => {
    const from: Vec3 = [0, 0.9, 0]; // on a bench
    expect(measureLanding(from, [2, 0.9, 0], true).flags).toEqual([LANDING_FLAGS.collided]);
    const down = measureLanding(from, [2, 0, 0], false);
    expect(down.flags).toEqual([LANDING_FLAGS.height]);
    expect(down.heightChanged).toBe(true);
    expect(down.distance).toBeCloseTo(Math.hypot(2, 0.9), 12);
    expect(measureLanding(from, [2, 0, 0], true).flags).toEqual(['collided', 'height']);
    expect(atLevel(0.9 + LEVEL_TOLERANCE_M * 0.99, 0.9)).toBe(true);
    expect(atLevel(0.9 - LEVEL_TOLERANCE_M * 1.01, 0.9)).toBe(false);
  });
});

describe("a landing's flags on the run's record", () => {
  function system() {
    const { log } = captureLogger();
    const events = new EventBus<GameEvents>(log);
    const recorded: GameEvents['RunRecorded'][] = [];
    events.subscribe('RunRecorded', (e) => recorded.push(e));
    const experiments = new ExperimentSystem({
      experiments: new Registry('experiment', [definition]),
      models: new Registry('simulation model', BUILT_IN_MODELS),
      events,
      log,
    });
    const session = experiments.session('s', definition.id);
    session.setReady(true);
    return { experiments, session, recorded };
  }

  it('waits for the run to end, then notes them once on its frozen record (announced again)', () => {
    const { experiments, session, recorded } = system();
    expect(experiments.start('s', { height: 0.59 })).toBeNull();
    const runId = session.run!.runId;
    expect(experiments.flagRun('s', runId, ['collided'])).toBe(false); // still flying
    for (let i = 0; i < 600 && session.state === 'running'; i++) experiments.update(1 / 60);
    expect(session.state).toBe('completed');
    expect(recorded).toHaveLength(1);
    const before = session.history.at(-1)!;
    expect(before.flags).toEqual([]);

    expect(experiments.flagRun('s', runId, ['collided', 'height', 'collided'])).toBe(true);
    const after = session.history.at(-1)!;
    expect(after).not.toBe(before);
    expect(after.flags).toEqual(['collided', 'height']);
    expect(Object.isFrozen(after)).toBe(true);
    expect(Object.isFrozen(after.flags)).toBe(true);
    // Its data is the same frozen data: nothing measured is touched.
    expect(after.results).toBe(before.results);
    expect(after.inputs).toBe(before.inputs);
    expect(after.sampleValues).toBe(before.sampleValues);
    expect(after.theory()).toBe(before.theory());
    expect(recorded.at(-1)).toEqual({ record: after, dropped: null });
    // Noting them again changes nothing and announces nothing.
    expect(experiments.flagRun('s', runId, ['height'])).toBe(true);
    expect(session.history.at(-1)).toBe(after);
    expect(recorded).toHaveLength(2);
    expect(withFlags(after, [])).toBe(after);
    expect(experiments.flagRun('s', 'nope', ['height'])).toBe(false);
  });

  it('writes them into the CSV with what each means; a clean run says none, one line', () => {
    const { experiments, session } = system();
    experiments.start('s', { height: 0.59 });
    for (let i = 0; i < 600 && session.state === 'running'; i++) experiments.update(1 / 60);
    const clean = session.history.at(-1)!;
    // The launcher is set up by hand (Phase N8d): a clean run says so, and has no flag's line.
    expect(runCsv(clean)).toContain('# Flags: none');
    expect(runCsv(clean)).not.toContain('# Flag ');
    experiments.flagRun('s', clean.runId, ['collided', 'height']);
    const csv = runCsv(session.history.at(-1)!);
    expect(csv).toContain(
      "# Flags: collided;height (noted when it ran; the model's values are unchanged)",
    );
    expect(csv).toContain('# Flag collided: the ball met something before it landed');
    expect(csv).toContain(
      "# Flag height: the ball landed at another height than the launcher's foot",
    );
  });
});
