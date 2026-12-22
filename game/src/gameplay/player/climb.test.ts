import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { bootTestGame, placePlayer } from '../../game/testing';
import { CLIMB_UP_S, createClimbPose, sampleClimbFeet, sampleClimbPose } from './climb';

const H = 1 / 60;

const stepFrames = (game: Game, n: number) => {
  for (let i = 0; i < n; i++) game.update(H);
};

async function prepGame() {
  const { game } = await bootTestGame();
  await game.newGame('researcher-male');
  stepFrames(game, 10);
  const blocked: GameEvents['ActionBlocked'][] = [];
  game.events.subscribe('ActionBlocked', (e) => blocked.push(e));
  return { game, blocked };
}

describe('climbing onto a bench or desk (PlayerSystem + PhysicsSystem)', () => {
  it('jump + forward next to a clear bench climbs smoothly onto its top without teleporting', async () => {
    const { game, blocked } = await prepGame();
    // preparation-room/desk: center [2.2, 0.375, -2.5], size [1.2, 0.75, 0.6], south edge at z = -2.2.
    // Left half (x = 1.9) is clear (desk-lamp is at x = 2.5).
    placePlayer(game, [1.9, 0, -1.75], 0, 0); // facing -Z (directly toward the desk)
    stepFrames(game, 10);
    expect(game.state.player.grounded).toBe(true);
    expect(game.state.player.position[1]).toBeCloseTo(0, 2);

    game.input.press('moveForward');
    game.input.press('jump');
    game.update(H);
    game.input.release('jump');
    expect(game.state.player.climb).not.toBeNull();
    expect(game.state.player.climb?.entityId).toBe('preparation-room/desk');
    expect(game.state.player.climb?.kind).toBe('up');

    // Track every frame's position to ensure continuous kinematic motion (no teleport / large jump).
    let prev: Vec3 = [...game.state.player.position];
    let maxStep = 0;
    let frames = 0;
    while (game.state.player.climb !== null && frames++ < 200) {
      game.update(H);
      const p = game.state.player.position;
      const step = Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
      maxStep = Math.max(maxStep, step);
      prev = [p[0], p[1], p[2]];
    }
    game.input.release('moveForward');

    expect(game.state.player.climb).toBeNull();
    expect(frames).toBeGreaterThan(Math.floor(CLIMB_UP_S * 60) - 5);
    expect(maxStep).toBeLessThan(0.06); // continuous per-frame displacement, never a teleport
    // Settle a few frames and verify the player stands solidly on top of the 0.75 m desk.
    stepFrames(game, 15);
    expect(game.state.player.grounded).toBe(true);
    expect(game.state.player.position[1]).toBeCloseTo(0.75, 2);
    expect(game.state.player.position[2]).toBeLessThan(-2.2);
    expect(blocked).toHaveLength(0);
    game.dispose();
  });

  it('refuses with a hint when the surface is too high (> 1.2 m)', async () => {
    const { game, blocked } = await prepGame();
    // preparation-room/wardrobe: at [-2.7, 0, -1.2], rotY=pi/2, height 2.0 m, east edge at x = -2.4.
    placePlayer(game, [-1.95, 0, -1.2], Math.PI / 2, 0); // facing -X directly at the wardrobe
    stepFrames(game, 10);

    game.input.press('moveForward');
    game.input.press('jump');
    game.update(H);
    game.input.release('jump');
    stepFrames(game, 10);
    game.input.release('moveForward');

    expect(game.state.player.climb).toBeNull();
    expect(blocked.some((b) => b.actionId === 'climb' && /high/i.test(b.reason))).toBe(true);
    // Let the normal jump settle back onto the floor.
    stepFrames(game, 60);
    expect(game.state.player.position[1]).toBeCloseTo(0, 2);
    game.dispose();
  });

  it('refuses with a hint when the top is cluttered', async () => {
    const { game, blocked } = await prepGame();
    // Directly in front of the desk-lamp on the desk (lamp sits at [2.5, 0.75, -2.55]).
    placePlayer(game, [2.5, 0, -1.75], 0, 0); // facing -Z toward the cluttered right side
    stepFrames(game, 10);

    game.input.press('moveForward');
    game.input.press('jump');
    game.update(H);
    game.input.release('jump');
    stepFrames(game, 10);
    game.input.release('moveForward');

    expect(game.state.player.climb).toBeNull();
    expect(blocked.some((b) => b.actionId === 'climb' && /space|clutter/i.test(b.reason))).toBe(
      true,
    );
    game.dispose();
  });

  it('refuses with a hint when there is not enough headroom above the bench', async () => {
    const { game, blocked } = await prepGame();
    // preparation-room ceiling is 3.0 m, desk top is 0.75 m: player height 2.25 m leaves < 0.05 m headroom.
    game.state.player.height = 2.25;
    placePlayer(game, [1.9, 0, -1.75], 0, 0);
    stepFrames(game, 10);

    game.input.press('moveForward');
    game.input.press('jump');
    game.update(H);
    game.input.release('jump');
    stepFrames(game, 10);
    game.input.release('moveForward');

    expect(game.state.player.climb).toBeNull();
    expect(blocked.some((b) => b.actionId === 'climb' && /headroom/i.test(b.reason))).toBe(true);
    game.dispose();
  });

  it('does not climb when not facing the table or not close enough', async () => {
    const { game, blocked } = await prepGame();
    // Close to the desk, but facing away (+Z, yaw = PI).
    placePlayer(game, [1.9, 0, -1.75], Math.PI, 0);
    stepFrames(game, 10);
    game.input.press('moveForward');
    game.input.press('jump');
    game.update(H);
    game.input.release('jump');
    game.input.release('moveForward');
    expect(game.state.player.climb).toBeNull();
    expect(blocked).toHaveLength(0);

    // Facing the desk (-Z), but too far away (1.5 m from edge).
    stepFrames(game, 60);
    placePlayer(game, [1.9, 0, -0.5], 0, 0);
    stepFrames(game, 10);
    game.input.press('moveForward');
    game.input.press('jump');
    game.update(H);
    game.input.release('jump');
    game.input.release('moveForward');
    expect(game.state.player.climb).toBeNull();
    expect(blocked).toHaveLength(0);
    game.dispose();
  });

  it('climbs down normally when walking off the edge, or with a short animation when walking off slowly', async () => {
    const { game } = await prepGame();
    // 1. Climb up onto the desk first.
    placePlayer(game, [1.9, 0, -1.75], 0, 0);
    stepFrames(game, 10);
    game.input.press('moveForward');
    game.input.press('jump');
    game.update(H);
    game.input.release('jump');
    for (let i = 0; i < 120 && game.state.player.climb !== null; i++) game.update(H);
    game.input.release('moveForward');
    stepFrames(game, 10);
    expect(game.state.player.position[1]).toBeCloseTo(0.75, 2);

    // Turn around (+Z, toward the room floor) and walk off normally -> drops cleanly to y = 0.
    game.state.player.yaw = Math.PI;
    game.input.press('moveForward');
    stepFrames(game, 60);
    game.input.release('moveForward');
    stepFrames(game, 30);
    expect(game.state.player.grounded).toBe(true);
    expect(game.state.player.position[1]).toBeCloseTo(0, 2);

    // 2. Climb up again, then walk off slowly with analog stick -> triggers short climb-down animation.
    placePlayer(game, [1.9, 0, -1.75], 0, 0);
    stepFrames(game, 10);
    game.input.press('moveForward');
    game.input.press('jump');
    game.update(H);
    game.input.release('jump');
    for (let i = 0; i < 120 && game.state.player.climb !== null; i++) game.update(H);
    game.input.release('moveForward');
    stepFrames(game, 10);
    expect(game.state.player.position[1]).toBeCloseTo(0.75, 2);

    game.state.player.yaw = Math.PI;
    game.input.stickX = 0;
    game.input.stickY = -0.35; // slow forward walk (~0.77 m/s) off the south edge
    let sawDown = false;
    let prev: Vec3 = [...game.state.player.position];
    let maxStep = 0;
    for (let i = 0; i < 120; i++) {
      game.update(H);
      if (game.state.player.climb?.kind === 'down') sawDown = true;
      const p = game.state.player.position;
      maxStep = Math.max(maxStep, Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]));
      prev = [p[0], p[1], p[2]];
      if (sawDown && game.state.player.climb === null) break;
    }
    game.input.stickX = 0;
    game.input.stickY = 0;
    stepFrames(game, 15);
    expect(sawDown).toBe(true);
    expect(maxStep).toBeLessThan(0.06);
    expect(game.state.player.grounded).toBe(true);
    expect(game.state.player.position[1]).toBeCloseTo(0, 2);
    game.dispose();
  });

  it('is cancel-safe when pressing back mid-climb: smoothly reverses to the floor', async () => {
    const { game } = await prepGame();
    placePlayer(game, [1.9, 0, -1.75], 0, 0);
    stepFrames(game, 10);
    game.input.press('moveForward');
    game.input.press('jump');
    game.update(H);
    game.input.release('jump');
    game.input.release('moveForward');

    // Climb partway up.
    stepFrames(game, 20);
    expect(game.state.player.climb?.kind).toBe('up');
    expect(game.state.player.position[1]).toBeGreaterThan(0.15);

    // Cancel by pressing moveBack.
    game.input.press('moveBack');
    game.update(H);
    game.input.release('moveBack');
    expect(game.state.player.climb?.kind).toBe('down');

    let prev: Vec3 = [...game.state.player.position];
    let maxStep = 0;
    for (let i = 0; i < 120 && game.state.player.climb !== null; i++) {
      game.update(H);
      const p = game.state.player.position;
      maxStep = Math.max(maxStep, Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]));
      prev = [p[0], p[1], p[2]];
    }
    stepFrames(game, 15);
    expect(game.state.player.climb).toBeNull();
    expect(maxStep).toBeLessThan(0.06);
    expect(game.state.player.position[1]).toBeCloseTo(0, 2);
    game.dispose();
  });
});

describe('climb trajectory & pose sampling (climb.ts)', () => {
  it('samples continuous feet positions and coordinated pose phases from reach to stand', () => {
    const synthetic = {
      kind: 'up' as const,
      entityId: 'preparation-room/desk',
      from: [1.9, 0, -1.75] as Vec3,
      to: [1.9, 0.75, -2.44] as Vec3,
      edge: [1.9, 0.75, -2.2] as Vec3,
      normal: [0, 0, 1] as Vec3,
      facing: 0,
      t: 0,
      duration: CLIMB_UP_S,
      byAction: false,
      lead: 1 as const,
    };
    const a: Vec3 = [0, 0, 0];
    const b: Vec3 = [0, 0, 0];
    sampleClimbFeet(synthetic, a);
    let maxPureStep = 0;
    const pose = createClimbPose();
    const phases = new Set<string>();
    for (let i = 1; i <= 100; i++) {
      synthetic.t = i / 100;
      sampleClimbFeet(synthetic, b);
      maxPureStep = Math.max(maxPureStep, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
      a[0] = b[0];
      a[1] = b[1];
      a[2] = b[2];
      sampleClimbPose(synthetic, 1.75, pose);
      phases.add(pose.phase);
    }
    expect(maxPureStep).toBeLessThan(0.05);
    expect([...phases]).toEqual(['reach', 'push', 'knee', 'follow', 'stand']);
  });
});
