import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../core/math';
import type { Game } from '../../../game/Game';
import { basesAsBefore } from '../../../game/stockTesting';
import { bootTestGame, placePlayer } from '../../../game/testing';
import { PALM_DROP, PALM_HALF } from './BodyModel';
import { BodyView, NEAR_CUT } from './BodyView';
import { oldPhysicsHall } from '../../../game/parkedPhysics';

// The player's own body never fills the first-person view (Phú 2026-12-10): nothing of it but the
// hands is drawn in a box about the eye (mirrors draw it whole); a heavy box carried low in both
// hands is gripped by its sides, the fingers closed, not hovered beside.

const H = 1 / 60;
const LAB = 'physics-lab';
const LAUNCHER = `${LAB}/launcher`;

async function inLab(at: Vec3, yaw: number, pitch: number): Promise<Game> {
  const { game } = await bootTestGame({ content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  basesAsBefore(game);
  await game.scenes.load(LAB);
  for (let i = 0; i < 60; i++) game.update(H);
  placePlayer(game, at, yaw, pitch);
  for (let i = 0; i < 10; i++) game.update(H);
  return game;
}

function drawn(game: Game) {
  const view = new BodyView(game);
  view.attach({ add: () => undefined } as never);
  const camera = new THREE.PerspectiveCamera(game.config.graphics.fov, 16 / 9);
  camera.rotation.order = 'YXZ';
  const hands = [new THREE.Object3D(), new THREE.Object3D()] as const;
  const held = new THREE.Object3D();
  const frame = () => {
    game.update(H);
    const p = game.state.player;
    camera.position.set(p.position[0], p.position[1] + p.eyeHeight, p.position[2]);
    camera.rotation.set(p.pitch, p.yaw, 0);
    camera.updateMatrixWorld(true);
    const entity = game.interaction.heldEntity;
    if (entity) {
      held.position.fromArray(entity.pose.position);
      held.quaternion.fromArray(entity.pose.rotation);
      held.updateMatrixWorld(true);
    }
    view.update(H, p.position, camera, hands, false, entity ? { group: held, entity } : null);
  };
  /** Whether `point` (world) is cut: on the inner side of every plane. */
  const cut = (point: THREE.Vector3) =>
    view.nearCut.every((plane) => plane.distanceToPoint(point) < 0);
  return { view, camera, frame, held, cut };
}

describe('the first-person cut', () => {
  it('cuts the body in a box about the eye, never the hands, and nothing in a mirror', async () => {
    const game = await inLab([0, 0, 2], 0.4, -0.7);
    const { view, camera, frame, cut } = drawn(game);
    frame();
    const eye = camera.getWorldPosition(new THREE.Vector3());
    const ahead = camera.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const at = (forward: number, side: number) =>
      eye.clone().addScaledVector(ahead, forward).addScaledVector(right, side);
    expect(cut(at(0.1, 0))).toBe(true); // a shoulder or the chest before the eye
    expect(cut(at(-0.2, 0.1))).toBe(true);
    expect(cut(at(NEAR_CUT.ahead + 0.05, 0))).toBe(false); // a hand at a grip
    expect(cut(at(0.1, NEAR_CUT.side + 0.05))).toBe(false); // an elbow out to the side
    // The forearm of a hand holding a tablet, past the box's front corner: cut, its sleeve gaped.
    for (const side of [-0.2, 0.2]) expect(cut(at(0.22, side))).toBe(false);
    let materials = 0;
    view.group.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh) || o.layers.mask !== 1) return;
      const material = o.material as THREE.Material;
      if (o.userData.surface === 'hands') expect(material.clippingPlanes ?? []).toHaveLength(0);
      else if (material.colorWrite) {
        expect(material.clippingPlanes).toBe(view.nearCut);
        expect(material.clipIntersection).toBe(true);
        materials++;
      }
    });
    expect(materials).toBeGreaterThan(3);
    // A mirror's reflection draws the whole body, and the cut comes back after it.
    view.reflecting(true);
    expect(cut(at(0.1, 0))).toBe(false);
    view.reflecting(false);
    expect(cut(at(0.1, 0))).toBe(true);
    view.dispose();
    game.dispose();
  });
});

describe('a heavy box carried in both hands', () => {
  it('is gripped by the sides of the launcher’s pedestal, the fingers closed', async () => {
    const game = await inLab([-0.35, 0, 8], -Math.PI / 2, -0.3);
    expect(game.interaction.perform(LAUNCHER, 'grab')).toBe(true);
    const { view, frame, held } = drawn(game);
    // The pick-up acted out (a stoop to the floor), then the hands settled on it.
    for (let i = 0; i < 600 && game.actions.current; i++) frame();
    for (let i = 0; i < 60; i++) frame();
    expect(game.interaction.heldId).toBe(LAUNCHER);
    const palm = (side: 'L' | 'R') =>
      held.worldToLocal(
        view.group
          .getObjectByName(`hand${side}`)!
          .localToWorld(new THREE.Vector3(0, -PALM_DROP, 0)),
      );
    const [l, r] = [palm('L'), palm('R')];
    // Held facing the view: its pedestal's sides (z ±0.145, 4 cm under its centre) across it.
    expect(Math.sign(l.z)).toBe(-Math.sign(r.z));
    for (const p of [l, r]) {
      expect(Math.abs(Math.abs(p.z) - (0.145 + PALM_HALF))).toBeLessThan(0.03);
      expect(Math.abs(p.y + 0.04)).toBeLessThan(0.04);
      expect(Math.abs(p.x)).toBeLessThan(0.08);
    }
    // The index finger closed (its root bent past 1 rad), not open beside it.
    expect(Math.abs(view.group.getObjectByName('indexR1')!.rotation.z)).toBeGreaterThan(1);
    view.dispose();
    game.dispose();
  });
});
