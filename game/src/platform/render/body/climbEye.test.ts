import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../core/math';
import { bootTestGame, placePlayer } from '../../../game/testing';
import {
  climbBodyYaw,
  climbEye,
  createClimbPose,
  sampleClimbPose,
} from '../../../gameplay/player/climb';
import { EYE_FORWARD } from './BodyModel';
import { BodyView } from './BodyView';

// Climbing onto a bench, seen from the player's own eyes (owner, 2026-12-11: through the collar the
// view looked into the body). The view was drawn from an upright eye's arc while the drawn body
// bowed over the bench edge, up to 0.36 m above and behind its head: it looked down at the back of
// the coat and into the collar. Drawn from the bowed body's eye (`climbEye`), it stays in the drawn
// head, and the body in view is whole (never cut), never at the near plane; looking down through
// the collar's opening (the neck is drawn in mirrors only) the eye meets the neck's base, never the
// inside of the cloth.

const H = 1 / 60;
/** Nothing of the body is drawn nearer than this (m) in view (the near plane is at 0.05). */
const NEAR = 0.08;
/** Within the collar's opening (chest's frame, a share of the height over the chest's joint). */
const COLLAR_Y = 0.85 - 0.72;
/** Points across the opening about the neck's axis (x, z; m in the chest's frame). */
const OPENING = [
  [0, 0.009],
  [-0.025, 0.009],
  [0.025, 0.009],
  [0, -0.015],
  [0, 0.03],
] as const;

describe('climbing onto a bench, seen from the eyes', () => {
  it('keeps the eye in the drawn head and the body in view whole, from outside', async () => {
    let frames = 0;
    let seen = 0;
    const ray = new THREE.Raycaster();
    for (const pitch of [0, -0.6, -1.2, -1.45]) {
      for (const aside of [0, 0.7]) {
        const { game } = await bootTestGame();
        await game.newGame('researcher-male');
        for (const id of ['lab-coat', 'safety-goggles', 'nitrile-gloves']) game.equipment.wear(id);
        for (let i = 0; i < 10; i++) game.update(H);
        const view = new BodyView(game);
        view.attach({ add: () => undefined } as never);
        const camera = new THREE.PerspectiveCamera(game.config.graphics.fov, 16 / 9, 0.05, 200);
        camera.rotation.order = 'YXZ';
        const hands = [new THREE.Object3D(), new THREE.Object3D()] as const;
        camera.add(...hands);
        // The desk ahead (as climbView.test): jump + forward at its edge.
        placePlayer(game, [1.9, 0, -1.75], 0, 0);
        for (let i = 0; i < 10; i++) game.update(H);
        game.input.press('moveForward');
        game.input.press('jump');
        game.update(H);
        game.input.release('jump');
        game.input.release('moveForward');
        const p = game.state.player;
        expect(p.climb).not.toBeNull();
        const h = p.height;
        const pose = createClimbPose();
        const eye: Vec3 = [0, 0, 0];
        const v = new THREE.Vector3();
        const c = new THREE.Vector3();
        const ndc = new THREE.Vector3();
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        const n = new THREE.Vector3();
        const head = view.group.getObjectByName('head')!;
        const chest = view.group.getObjectByName('chest')!;
        const eyePoint = new THREE.Vector3(0, 0.04 * h, -EYE_FORWARD); // the drawn eye, in the head
        const cranium = new THREE.Vector3(0, 0.04 * h + 0.036, 0.004); // BodyModel's, 2 cm thicker
        for (let f = 0; f < 200; f++) {
          p.pitch = pitch;
          p.yaw = aside;
          game.update(H);
          const climb = p.climb;
          if (!climb) break;
          const at = `pitch ${pitch}, aside ${aside}, t ${climb.t.toFixed(2)}`;
          // The view as WorldRenderer draws it (no view bob).
          const s = sampleClimbPose(climb, h, pose);
          climbEye(s, climb, p.eyeHeight, h, p.position, climbBodyYaw(climb, p.yaw), p.yaw, eye);
          camera.position.set(eye[0], eye[1], eye[2]);
          camera.rotation.set(p.pitch + p.glance, p.yaw, 0);
          camera.updateMatrixWorld(true);
          view.update(H, p.position, camera, hands, true, null);
          view.group.updateMatrixWorld(true);
          if (f % 3) continue;
          frames++;
          // The eye in the drawn head: by its drawn eye or in its cranium, as fallView.test has it
          // (the head pitches with the view about the neck: the eye moves a few cm from the view's).
          const local = head.worldToLocal(v.copy(camera.position));
          const inHead =
            local.distanceTo(eyePoint) < 0.07 ||
            (local.x / 0.105) ** 2 +
              ((local.y - cranium.y) / 0.112) ** 2 +
              ((local.z - cranium.z) / 0.115) ** 2 <
              1;
          expect(
            inHead,
            `${at}: eye ${local
              .toArray()
              .map((x) => x.toFixed(3))
              .join(', ')}`,
          ).toBe(true);
          const drawn: THREE.SkinnedMesh[] = [];
          view.group.traverse((o) => {
            if (!(o instanceof THREE.SkinnedMesh) || o.layers.mask !== 1) return;
            const surface = String(o.userData.surface);
            if (!(o.material as THREE.Material).colorWrite) return;
            drawn.push(o as THREE.SkinnedMesh);
            if (surface === 'hands') return;
            const geometry = o.geometry as THREE.BufferGeometry;
            const { count } = geometry.getAttribute('position');
            for (let k = 0; k < count; k += 2) {
              o.getVertexPosition(k, v).applyMatrix4(o.matrixWorld);
              c.copy(v).applyMatrix4(camera.matrixWorldInverse);
              if (c.z > -0.02) continue; // behind the eye
              ndc.copy(v).project(camera);
              if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) continue; // out of view
              const cut = view.nearCut.every((plane) => plane.distanceToPoint(v) < 0);
              expect(cut ? surface : null, `${at}: cut in view`).toBeNull();
              expect(-c.z, `${at}: ${surface}`).toBeGreaterThan(NEAR);
            }
          });
          // Through the collar's opening (about the neck's axis, in the chest's frame): what the
          // eye meets first is a face turned to it, never the inside of the body's cloth.
          for (const o of drawn) {
            o.computeBoundingSphere(); // posed afresh
            o.computeBoundingBox();
          }
          for (const [x, z] of OPENING) {
            chest.localToWorld(v.set(x, COLLAR_Y * h, z));
            c.copy(v).applyMatrix4(camera.matrixWorldInverse);
            ndc.copy(v).project(camera);
            if (c.z > -0.02 || Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) continue;
            ray.set(camera.position, n.subVectors(v, camera.position).normalize());
            const hit = ray
              .intersectObjects(drawn, false)
              .find((i) => !view.nearCut.every((plane) => plane.distanceToPoint(i.point) < 0));
            if (!hit || !hit.face) continue;
            const o = hit.object as THREE.SkinnedMesh;
            o.getVertexPosition(hit.face.a, v).applyMatrix4(o.matrixWorld);
            o.getVertexPosition(hit.face.b, a).applyMatrix4(o.matrixWorld);
            o.getVertexPosition(hit.face.c, b).applyMatrix4(o.matrixWorld);
            n.subVectors(a, v).cross(b.sub(v));
            const inside = n.dot(c.subVectors(camera.position, hit.point)) < 0;
            expect(inside ? `${String(o.userData.surface)} inside` : null, at).toBeNull();
            seen++;
          }
        }
        view.dispose();
        game.dispose();
      }
    }
    expect(frames).toBeGreaterThan(100);
    expect(seen).toBeGreaterThan(20); // the opening is in view, looking down
  }, 240000);
});
