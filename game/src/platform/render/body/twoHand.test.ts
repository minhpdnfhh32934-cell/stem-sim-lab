import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../core/math';
import type { Game } from '../../../game/Game';
import { basesAsBefore, walk } from '../../../game/stockTesting';
import { bootTestGame, placePlayer } from '../../../game/testing';
import { mouthOf } from '../../../gameplay/action/twoHand';
import { leanDirection } from '../../../gameplay/player/lean';
import { PALM_DROP } from './BodyModel';
import { BodyView } from './BodyView';
import { oldPhysicsHall } from '../../../game/parkedPhysics';

// The player's body loading the launcher with both hands (owner, 2026-12-08), drawn as the renderer
// draws it: no hand jumps between frames; the steadying hand on the launcher's top, the other at
// the barrel's mouth as the ball goes in; from the north the ball is passed to the left hand.

const H = 1 / 60;
const LAB = 'physics-lab';
const LAUNCHER = `${LAB}/launcher`;
const BALL = `${LAB}/ball-1`;
/** The action playing now (read again after each frame: it may have ended). */
const playingNow = (game: Game) => game.actions.current;

async function atLauncher(at: Vec3, yaw: number): Promise<Game> {
  const { game } = await bootTestGame({ content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  basesAsBefore(game);
  await game.scenes.load(LAB);
  for (let i = 0; i < 60; i++) game.update(H);
  placePlayer(game, [-2.1, 0, 3.25]);
  expect(game.interaction.perform(BALL, 'grab')).toBe(true);
  for (let i = 0; i < 30; i++) game.update(H);
  walk(game, [[-0.55, 0, 6.7], ...(at[2] > 8 ? [[-0.55, 0, 9.3] as Vec3] : []), at]);
  placePlayer(game, at, yaw, -0.5);
  for (let i = 0; i < 60; i++) game.update(H);
  return game;
}

function drawn(game: Game) {
  const view = new BodyView(game);
  view.attach({ add: () => undefined } as never);
  const camera = new THREE.PerspectiveCamera(game.config.graphics.fov, 16 / 9);
  const hands = [new THREE.Object3D(), new THREE.Object3D()] as const;
  camera.add(...hands);
  camera.rotation.order = 'YXZ';
  const ball = new THREE.Object3D();
  const lean: Vec3 = [0, 0, 0];
  const frame = () => {
    game.update(H);
    const p = game.state.player;
    leanDirection(p.yaw, p.pitch, lean);
    camera.position.set(
      p.position[0] + lean[0] * p.lean,
      p.position[1] + p.eyeHeight + lean[1] * p.lean,
      p.position[2] + lean[2] * p.lean,
    );
    camera.rotation.set(p.pitch + p.glance, p.yaw, 0);
    camera.updateMatrixWorld(true);
    const entity = game.interaction.heldEntity;
    if (entity) {
      ball.position.fromArray(entity.pose.position);
      ball.quaternion.fromArray(entity.pose.rotation);
      ball.updateMatrixWorld(true);
    }
    view.update(H, p.position, camera, hands, false, entity ? { group: ball, entity } : null);
  };
  const palm = (side: 'L' | 'R') =>
    view.group.getObjectByName(`hand${side}`)!.localToWorld(new THREE.Vector3(0, -PALM_DROP, 0));
  return { view, frame, palm };
}

describe('the body loading the launcher with both hands', () => {
  it.each([
    ['south, the ball in the hand on the barrel’s side', [0.75, 0, 9.3] as Vec3, 0, false],
    ['north, the ball passed to the left hand first', [0.75, 0, 6.7] as Vec3, Math.PI, true],
  ])(
    '%s: the hands never jump; one steadies the top, the other is at the mouth',
    async (_, at, yaw, swap) => {
      const game = await atLauncher(at, yaw);
      const { view, frame, palm } = drawn(game);
      // The hand settled on the ball (the view eases a gripping hand up over half a second).
      for (let i = 0; i < 90; i++) frame();
      expect(game.interaction.perform(LAUNCHER, 'load')).toBe(true);
      let last = [palm('L'), palm('R')];
      let worst = 0;
      let atMouth = Infinity;
      let onTop = Infinity;
      let seenSwap: boolean | null = null;
      for (let i = 0; i < 600 && game.actions.current; i++) {
        frame();
        const now = [palm('L'), palm('R')];
        worst = Math.max(worst, now[0]!.distanceTo(last[0]!), now[1]!.distanceTo(last[1]!));
        last = now;
        const two = playingNow(game)?.twoHand; // (ended this frame: none)
        if (!two) continue;
        seenSwap = two.plan.swap;
        if (two.sample.phase === 'act' && two.sample.phaseT > 0.95) {
          const mouth = new THREE.Vector3(...mouthOf(two.anchors.socket, [0, 0, 0]));
          const steady = new THREE.Vector3(...two.anchors.steady);
          const working = two.plan.insert > 0 ? now[1]! : now[0]!;
          const steadying = two.plan.insert > 0 ? now[0]! : now[1]!;
          atMouth = Math.min(atMouth, working.distanceTo(mouth));
          onTop = Math.min(onTop, steadying.distanceTo(steady));
        }
      }
      expect(game.actions.current).toBeNull();
      expect(seenSwap).toBe(swap);
      expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe(BALL);
      // At 60 frames a second no palm moves more than 8 cm in a frame (the step up included).
      expect(worst).toBeLessThan(0.08);
      // The working palm beside the ball at the mouth (its radius and the palm's half thickness
      // aside); the steadying palm on the launcher's top.
      expect(atMouth).toBeLessThan(0.1);
      expect(onTop).toBeLessThan(0.05);
      view.dispose();
      game.dispose();
    },
  );
});
