import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bootTestGame, placePlayer } from '../../../game/testing';
import {
  createStumblePose,
  FALL_S,
  LOOK_TURN,
  sampleStumble,
  startFall,
  stumbleBodyYaw,
  stumbleEye,
  stumbleViewPitch,
  stumbleViewYaw,
} from '../../../gameplay/player/stumble';
import { EYE_FORWARD, PALM_DROP, SELF_LAYER } from './BodyModel';
import { BodyView } from './BodyView';

// A fall after slipping on a ball, seen from the player's own eyes (owner, 2026-12-10: the view
// showed the body cut open from outside, the legs from above, the hands floating in the middle).
// Throughout it the eye is inside the drawn head, and nothing of the body but the hands is drawn
// near the first-person cut in view — whichever way the player looks (the head turns so far).

const H = 1 / 60;
/** How close (m) to the cut's box a drawn vertex in view counts as the cut seen (a hollow). */
const MARGIN = 0.08;
/** Nothing of the body but the hands is drawn nearer than this (m) in view. */
const CLEAR = 0.45;

describe('a fall seen from the eyes', () => {
  it('keeps the eye in the head and the body clear of the near-eye cut, start to end', async () => {
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    for (const id of ['lab-coat', 'safety-goggles', 'nitrile-gloves']) game.equipment.wear(id);
    for (let i = 0; i < 10; i++) game.update(H);
    placePlayer(game, [0, 0, 2], 0, 0);
    for (let i = 0; i < 10; i++) game.update(H);
    const view = new BodyView(game);
    view.attach({ add: () => undefined } as never);
    const camera = new THREE.PerspectiveCamera(game.config.graphics.fov, 16 / 9);
    camera.rotation.order = 'YXZ';
    const hands = [new THREE.Object3D(), new THREE.Object3D()] as const;
    camera.add(...hands);
    const p = game.state.player;
    const h = p.height;
    const pose = createStumblePose();
    const eye: [number, number, number] = [0, 0, 0];
    const v = new THREE.Vector3();
    const c = new THREE.Vector3();
    const ndc = new THREE.Vector3();

    // The goggles and the face shield are the head's own: drawn in mirrors only, never as a lens
    // before the view (first person, the goggles are the HUD's frame).
    const worn: string[] = [];
    view.group.traverse((o) => {
      const surface = o.userData.surface as string | undefined;
      if (surface !== 'goggles' && surface !== 'shield') return;
      worn.push(surface);
      expect(o.layers.mask, surface).toBe(1 << SELF_LAYER);
    });
    expect(worn).toContain('goggles');

    const head = view.group.getObjectByName('head')!;
    const eyePoint = new THREE.Vector3(0, 0.04 * h, -EYE_FORWARD); // the drawn eye, in the head
    const cranium = new THREE.Vector3(0, 0.04 * h + 0.036, 0.004);
    /** Inside the head: its cranium (BodyModel’s, 2 cm thicker) or by the drawn eye (the head pitches about the neck: standing too, the eye moves a few cm from the view’s). */
    const inHead = (local: THREE.Vector3) =>
      local.distanceTo(eyePoint) < 0.07 ||
      (local.x / 0.105) ** 2 +
        ((local.y - cranium.y) / 0.112) ** 2 +
        ((local.z - cranium.z) / 0.115) ** 2 <
        1;

    let frames = 0;
    for (const turned of [0, 0.8, -0.8, 1.6, Math.PI]) {
      for (const pitch of [0.3, 0, -0.6]) {
        const fall = startFall(null, 4.5, 0, 1.2);
        p.stumble = fall;
        p.yaw = turned;
        p.pitch = pitch;
        for (let t = 0; t <= FALL_S + 1e-9; t += 0.05) {
          fall.t = Math.min(t, FALL_S);
          const at = `turned ${turned.toFixed(1)}, pitch ${pitch}, ${fall.t.toFixed(2)} s`;
          // The view as WorldRenderer draws it (no view bob, no hurt jolt).
          const s = sampleStumble(fall, p.position, p, pose);
          const bodyYaw = stumbleBodyYaw(fall, p.yaw);
          const viewYaw = stumbleViewYaw(bodyYaw, p.yaw);
          expect(Math.abs(viewYaw - bodyYaw), at).toBeLessThanOrEqual(LOOK_TURN + 1e-9);
          stumbleEye(s, p.eyeHeight, p.position, bodyYaw, viewYaw, eye);
          camera.position.set(eye[0], eye[1], eye[2]);
          camera.rotation.set(stumbleViewPitch(s, p.pitch), viewYaw, s.roll);
          camera.updateMatrixWorld(true);
          for (let i = 0; i < 3; i++) view.update(H, p.position, camera, hands, true, null);
          view.group.updateMatrixWorld(true);
          frames++;
          // The eye inside the drawn head.
          expect(inHead(head.worldToLocal(v.copy(camera.position))), at).toBe(true);
          // Nothing of the body but the hands near the cut in view, nor near the eye.
          view.group.traverse((o) => {
            if (!(o instanceof THREE.SkinnedMesh) || o.layers.mask !== 1) return;
            const surface = String(o.userData.surface);
            if (surface === 'hands' || !(o.material as THREE.Material).colorWrite) return;
            const { count } = (o.geometry as THREE.BufferGeometry).getAttribute('position');
            for (let k = 0; k < count; k += 3) {
              o.getVertexPosition(k, v).applyMatrix4(o.matrixWorld);
              if (view.nearCut.every((plane) => plane.distanceToPoint(v) < 0)) continue; // cut
              c.copy(v).applyMatrix4(camera.matrixWorldInverse);
              if (c.z > -0.02) continue; // behind the eye
              ndc.copy(v).project(camera);
              if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) continue; // out of view
              const nearCut = view.nearCut.every((plane) => plane.distanceToPoint(v) < MARGIN);
              expect(nearCut ? surface : null, at).toBeNull();
              expect(-c.z, `${at}: ${surface}`).toBeGreaterThan(CLEAR);
            }
          });
          // The palms: on the floor once down; never up in the middle of the view.
          for (const name of ['handL', 'handR']) {
            const palm = view.group.getObjectByName(name)!.localToWorld(v.set(0, -PALM_DROP, 0));
            if (s.phase === 'down') expect(palm.y, `${at}: ${name}`).toBeLessThan(0.15);
            c.copy(palm).applyMatrix4(camera.matrixWorldInverse);
            ndc.copy(palm).project(camera);
            if (c.z < 0 && Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1) {
              expect(ndc.y, `${at}: ${name} in view`).toBeLessThan(-0.3);
            }
          }
        }
      }
    }
    expect(frames).toBeGreaterThan(1000);
    view.dispose();
    game.dispose();
  }, 120000);
});
