import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { buildThrowScene } from './scene3d';
import { PS } from './engine';
import { testPlace } from '../view3d/placeTesting';

const texts = { H: 'H', L: 'L', v: 'v', a: 'a' };

function readAt(y: number, g: number): Float64Array {
  const state = new Float64Array(7);
  state[PS.y] = y;
  state[PS.ay] = -g;
  return state;
}

describe('materials for thrown bodies in places', () => {
  it('matches the lesson object while keeping the shot put metallic', () => {
    const cases = [
      {
        object: 'basketball',
        sceneId: 'basketShot',
        placeId: 'court',
        token: '--place-ball',
        roughness: 0.75,
        metalness: 0,
      },
      {
        object: 'basketball',
        sceneId: 'basketShotDrag',
        placeId: 'court',
        token: '--place-ball',
        roughness: 0.75,
        metalness: 0,
      },
      {
        object: 'sphere',
        sceneId: 'freeFall',
        placeId: 'field',
        token: '--place-ball',
        roughness: 0.75,
        metalness: 0,
      },
      {
        object: 'parcel',
        sceneId: 'droneDrop',
        placeId: 'field',
        token: '--place-carton',
        roughness: 0.95,
        metalness: 0,
      },
      {
        object: 'marble',
        sceneId: 'tableEdge',
        placeId: 'workshop',
        token: '--place-ball',
        roughness: 0.2,
        metalness: 0,
        opacity: 0.35,
      },
      {
        object: 'shot',
        sceneId: 'shotPut',
        placeId: 'field',
        token: '--place-steel',
        roughness: 0.22,
        metalness: 0.88,
      },
    ] as const;

    for (const item of cases) {
      const { kit, track, start } = testKit();
      const inp = { v0: 10, angle: Math.PI / 4, h0: 2, g: 9.81 };
      buildThrowScene(kit, {
        inp,
        object: item.object,
        sceneId: item.sceneId,
        showPath: false,
        texts,
        fmtX: String,
        place: testPlace(item.placeId),
        read: () => readAt(inp.h0, inp.g),
      });
      const name =
        item.object === 'basketball'
          ? 'basketball-ball'
          : item.object === 'parcel'
            ? 'throw-parcel'
            : item.object === 'shot'
              ? 'shot-put-ball'
              : 'throw-ball';
      const body = kit.scene.getObjectByName(name) as THREE.Mesh;
      const material = body.material as THREE.MeshStandardMaterial;
      expect(material.color.getHex(), item.object).toBe(
        new THREE.Color(kit.color(item.token)).getHex(),
      );
      expect(material.roughness, item.object).toBe(item.roughness);
      expect(material.metalness, item.object).toBe(item.metalness);
      const contactShadows = kit.scene.getObjectByName('place-contact-shadows') as
        THREE.InstancedMesh | undefined;
      expect(contactShadows?.count, item.object).toBe(1);
      if ('opacity' in item) {
        expect(material.transparent).toBe(true);
        expect(material.opacity).toBe(item.opacity);
      }
      if (item.object === 'basketball') {
        const seams = kit.scene.getObjectByName('basketball-ball-seams') as
          THREE.InstancedMesh | undefined;
        expect(seams?.count).toBe(3);
      }
      expectAllFreed(kit, track, start);
    }
  });

  it('puts the marble, its shadow and its landing mark on the ruler, and beyond it on the floor', () => {
    const { kit, track, start } = testKit();
    const read = readAt(0.01, 9.81);
    const scene = buildThrowScene(kit, {
      inp: { v0: 2, angle: 0, h0: 0.8, g: 9.81 },
      object: 'marble',
      sceneId: 'tableEdge',
      showPath: true,
      texts,
      fmtX: String,
      place: testPlace('workshop'),
      read: () => read,
    });
    const ruler = kit.scene.getObjectByName('ruler') as THREE.Mesh;
    const shadows = kit.scene.getObjectByName('place-contact-shadows') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    const shadowY = (x: number) => {
      read[PS.x] = x;
      scene.setTime?.(0.4);
      shadows.getMatrixAt(0, matrix);
      return new THREE.Vector3().setFromMatrixPosition(matrix).y;
    };
    kit.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(ruler);
    expect(shadowY(0.8)).toBeGreaterThan(box.max.y);
    expect(shadowY(box.max.x + 0.1)).toBeLessThan(box.min.y);
    const mark = new THREE.Box3().setFromObject(kit.scene.getObjectByName('throw-landing-mark')!);
    expect(mark.min.y).toBeGreaterThanOrEqual(box.max.y - 1e-9);
    read[PS.x] = 0.8;
    read[PS.y] = 0;
    scene.setTime?.(0.4);
    const ball = new THREE.Box3().setFromObject(kit.scene.getObjectByName('throw-ball')!);
    expect(ball.min.y).toBeGreaterThanOrEqual(box.max.y - 1e-9);
    expectAllFreed(kit, track, start);
  });

  it('keeps the shadow under the ball of the oblique throw, whose set is turned in the field', () => {
    for (const place of [testPlace('field'), null]) {
      const { kit, track, start } = testKit();
      const inp = { v0: 15, angle: Math.PI / 4, h0: 0, g: 9.81 };
      const read = readAt(4.3, inp.g);
      read[PS.x] = 5.7;
      const scene = buildThrowScene(kit, {
        inp,
        object: 'sphere',
        sceneId: 'obliqueProjectile',
        showPath: false,
        texts,
        fmtX: String,
        place,
        read: () => read,
      });
      scene.setTime?.(0.54);
      kit.scene.updateMatrixWorld(true);
      const ball = kit.scene.getObjectByName('throw-ball') as THREE.Mesh;
      const shadows = kit.scene.getObjectByName('place-contact-shadows') as THREE.InstancedMesh;
      const matrix = new THREE.Matrix4();
      shadows.getMatrixAt(0, matrix);
      const shadow = new THREE.Vector3()
        .setFromMatrixPosition(matrix)
        .applyMatrix4(shadows.matrixWorld);
      const at = ball.getWorldPosition(new THREE.Vector3());
      expect(Math.abs(at.x)).toBeGreaterThan(1);
      expect(shadow.x).toBeCloseTo(at.x, 6);
      expect(shadow.z).toBeCloseTo(at.z, 6);
      expectAllFreed(kit, track, start);
    }
  });
});
