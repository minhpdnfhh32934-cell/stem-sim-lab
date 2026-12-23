import type { RigidBody } from '@dimforge/rapier3d-compat';
import { describe, expect, it } from 'vitest';
import { loadRapier } from './rapier';
import { BODY_READS, markRead, restUnchanged, watchBody } from './restWatch';

async function scene() {
  const rapier = await loadRapier();
  const world = new rapier.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  world.createCollider(rapier.ColliderDesc.cuboid(5, 0.1, 5).setTranslation(0, -0.1, 0));
  const ball = (x: number, y: number) => {
    const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(x, y, 0));
    // A block (a ball rolls on for ever on a flat floor, never sleeping).
    world.createCollider(rapier.ColliderDesc.cuboid(0.05, 0.05, 0.05).setMass(0.25), body);
    return body;
  };
  return { rapier, world, ball };
}

/** What rememberPrevious keeps of a body: pose and velocity, as read. */
const readOf = (body: RigidBody) => {
  const t = body.translation();
  const q = body.rotation();
  const v = body.linvel();
  return [t.x, t.y, t.z, q.x, q.y, q.z, q.w, v.x, v.y, v.z];
};

describe('restWatch', () => {
  it('marks changing calls, never the reads rememberPrevious makes', async () => {
    const { ball } = await scene();
    const body = ball(0, 1);
    const watch = watchBody(body);
    expect(watch.touched).toBe(true);
    const calls: [string, () => void][] = [
      ['setTranslation', () => body.setTranslation({ x: 0, y: 2, z: 0 }, false)],
      ['setRotation', () => body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, false)],
      ['setLinvel', () => body.setLinvel({ x: 1, y: 0, z: 0 }, false)],
      ['setAngvel', () => body.setAngvel({ x: 1, y: 0, z: 0 }, false)],
      ['applyImpulse', () => body.applyImpulse({ x: 1, y: 0, z: 0 }, false)],
      ['setNextKinematicTranslation', () => body.setNextKinematicTranslation({ x: 0, y: 1, z: 0 })],
      ['setEnabled', () => body.setEnabled(true)],
      ['setGravityScale', () => body.setGravityScale(1, false)],
      ['setEnabledRotations', () => body.setEnabledRotations(true, true, true, false)],
      ['sleep', () => body.sleep()],
      ['wakeUp', () => body.wakeUp()],
    ];
    for (const [name, call] of calls) {
      markRead(watch, true, 0);
      call();
      expect(watch.touched, name).toBe(true);
    }
    markRead(watch, true, 0);
    body.isSleeping();
    body.translation();
    body.rotation();
    body.linvel();
    body.angvel();
    expect(watch.touched).toBe(false);
  });

  it('lists as reads only methods a RigidBody has', async () => {
    const { ball } = await scene();
    const body = ball(0, 1) as unknown as Record<string, unknown>;
    const missing = [...BODY_READS].filter((name) => typeof body[name] !== 'function');
    // A name listed but absent is harmless (a call to it would not exist), but means a typo.
    expect(missing).toEqual([]);
  });

  it('reuses a read only when the body would read the same: rest, teleports kept asleep, knocks', async () => {
    const { world, ball } = await scene();
    const resting = ball(0, 0.05);
    const knocker = ball(3, 0.05);
    const watch = watchBody(resting);
    let held = readOf(resting);
    let steps = 0;
    let reused = 0;
    const step = () => {
      // rememberPrevious, checked: a reused read must equal a fresh one, bit for bit.
      const asleep = resting.isSleeping();
      const unchanged = restUnchanged(watch, asleep, steps);
      markRead(watch, asleep, steps);
      if (unchanged) {
        reused++;
        expect(readOf(resting)).toEqual(held);
      } else {
        held = readOf(resting);
      }
      world.step();
      steps++;
    };
    for (let i = 0; i < 400; i++) step();
    expect(resting.isSleeping()).toBe(true);
    expect(reused).toBeGreaterThan(100);

    resting.setTranslation({ x: 0.2, y: 0.05, z: 0 }, false); // kept asleep
    expect(resting.isSleeping()).toBe(true);
    expect(restUnchanged(watch, true, steps)).toBe(false);
    step(); // read before it, at the new pose (Rapier may then wake it)
    expect(held[0]).toBeCloseTo(0.2, 6);
    for (let i = 0; i < 10; i++) step();

    resting.setLinvel({ x: 0, y: 0, z: 0 }, false);
    expect(restUnchanged(watch, true, steps)).toBe(false);

    // Woken by contact alone: the knocker dropped onto it (no call on the resting body).
    knocker.setTranslation({ x: 0.21, y: 0.4, z: 0 }, true);
    let woke = false;
    for (let i = 0; i < 600; i++) {
      step();
      if (!resting.isSleeping()) woke = true;
    }
    expect(woke).toBe(true);

    // A step between reads that rememberPrevious did not precede (a zero-length registering step,
    // counted as PhysicsSystem counts every step): no reuse across it.
    for (let i = 0; i < 6000 && !(resting.isSleeping() && knocker.isSleeping()); i++) step();
    step();
    expect(resting.isSleeping()).toBe(true);
    expect(restUnchanged(watch, true, steps)).toBe(true);
    world.timestep = 0;
    world.step();
    steps++;
    expect(restUnchanged(watch, true, steps)).toBe(false);
  });
});
