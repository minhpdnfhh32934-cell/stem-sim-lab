import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bootTestGame, placePlayer } from '../../../game/testing';
import { eyeOf } from '../../../gameplay/player/lean';
import type { Vec3 } from '../../../core/math';
import { BodyView } from './BodyView';

// Looking down at oneself, standing (owner, 2026-12-11: straight down in the Physics Lab, goggles
// on, the view showed the coat and the shirt cut open by the near-eye cut, a hollow shell with the
// legs seen through it). The chest, the belly and the legs are seen from outside: nothing of the
// body in view lies at the cut (an opening) or close to the near plane, and looking down the eye is
// out in front of the chest, not over the collar.

const H = 1 / 60;
/** Nothing of the body is drawn nearer than this (m) in view (the near plane is at 0.05). */
const NEAR = 0.12;
/** The torso's surfaces (the arms are in them too: only their middle is the chest's). */
const TORSO = new Set(['coat', 'top', 'outer']);

describe('looking down at oneself', () => {
  it('shows the body whole from outside, the eye before the chest, standing or crouched', async () => {
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    for (const id of ['lab-coat', 'safety-goggles', 'nitrile-gloves']) game.equipment.wear(id);
    for (let i = 0; i < 10; i++) game.update(H);
    placePlayer(game, [0, 0, 2], 0.4, 0);
    for (let i = 0; i < 10; i++) game.update(H);
    const view = new BodyView(game);
    view.attach({ add: () => undefined } as never);
    const camera = new THREE.PerspectiveCamera(game.config.graphics.fov, 16 / 9, 0.05, 200);
    camera.rotation.order = 'YXZ';
    const hands = [new THREE.Object3D(), new THREE.Object3D()] as const;
    camera.add(...hands);
    const p = game.state.player;
    const h = p.height;
    const eye: Vec3 = [0, 0, 0];
    const v = new THREE.Vector3();
    const c = new THREE.Vector3();
    const ndc = new THREE.Vector3();

    let checked = 0;
    for (const lean of [0, 0.25]) {
      for (const pitch of [-1.45, -1.3, -1.05, -0.8]) {
        const at = `pitch ${pitch}, lean ${lean}`;
        p.pitch = pitch;
        p.lean = lean; // looking closely (C): the eye along the view, the knees giving
        eyeOf(p, eye); // as WorldRenderer draws it (no view bob)
        camera.position.set(eye[0], eye[1], eye[2]);
        camera.rotation.set(pitch, p.yaw, 0);
        camera.updateMatrixWorld(true);
        for (let i = 0; i < 60; i++) view.update(H, p.position, camera, hands, false, null);
        view.group.updateMatrixWorld(true);
        // The eye in the body's frame (−z ahead), and the chest's front below it.
        const eyeLocal = view.group.worldToLocal(v.copy(camera.position)).clone();
        let chestFront = Infinity;
        view.group.traverse((o) => {
          if (!(o instanceof THREE.SkinnedMesh) || o.layers.mask !== 1) return;
          const surface = String(o.userData.surface);
          if (surface === 'hands' || !(o.material as THREE.Material).colorWrite) return;
          const { count } = (o.geometry as THREE.BufferGeometry).getAttribute('position');
          for (let k = 0; k < count; k++) {
            o.getVertexPosition(k, v).applyMatrix4(o.matrixWorld);
            if (TORSO.has(surface)) {
              const local = view.group.worldToLocal(c.copy(v));
              if (Math.abs(local.x) < 0.08 && local.y > 0.62 * h && local.y < 0.86 * h)
                chestFront = Math.min(chestFront, local.z);
            }
            c.copy(v).applyMatrix4(camera.matrixWorldInverse);
            if (c.z > -0.02) continue; // behind the eye
            ndc.copy(v).project(camera);
            if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) continue; // out of view
            checked++;
            // In view: never cut (an opening into the body), never at the near plane.
            const cut = view.nearCut.every((plane) => plane.distanceToPoint(v) < 0);
            expect(cut ? surface : null, at).toBeNull();
            expect(-c.z, `${at}: ${surface}`).toBeGreaterThan(NEAR);
          }
        });
        // Looking (nearly) straight down, the eye is out before the chest, not over the collar.
        if (pitch <= -1.3) expect(eyeLocal.z, at).toBeLessThan(chestFront - 0.02);
      }
    }
    expect(checked).toBeGreaterThan(10000); // the body is drawn in view, not hidden
    view.dispose();
    game.dispose();
  }, 120000);
});
