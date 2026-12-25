import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import { Registry } from '../../../core/Registry';
import { buildContent } from '../../../game/content';
import { BUILT_IN_BEHAVIORS } from '../../../gameplay/interaction/behaviors';
import { BUILT_IN_MODELS } from '../../../simulation/models';
import { Palette } from '../palette';
import { type Ambient, AMBIENTS, type AmbientTools } from './index';
import type { Life } from './life';

// Every moving decoration, in every room of the game: where its meshes hang, that they cast
// nothing, stand still when they must, and leave nothing behind.

const content = buildContent(bundledContent, {
  behaviors: new Registry('behaviour', BUILT_IN_BEHAVIORS),
  models: new Registry('simulation model', BUILT_IN_MODELS),
});
const rooms = content.rooms.all();

/** A ball going round: the checks below are tried on it, also while no decoration is there yet. */
function sample(): Ambient {
  const balls: THREE.Mesh[] = [];
  let still = false;
  let t = 0;
  return {
    add(room, group, materials, tools) {
      still = tools.still;
      const material = new THREE.MeshStandardMaterial();
      materials.push(material);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1), material);
      ball.userData = { part: 'skirting', roomId: room.id };
      balls.push(ball);
      group.add(ball);
    },
    update(dt, life, awake) {
      if (still) return;
      t += dt * (1 - life.quiet);
      for (const ball of balls) if (awake(String(ball.userData.roomId))) ball.position.x = t;
    },
    drop(group) {
      for (let i = balls.length - 1; i >= 0; i--) if (balls[i]?.parent === group) balls.splice(i, 1);
    },
    dispose() {},
  };
}

const numbers = (value: unknown): unknown =>
  typeof value === 'number'
    ? value
    : typeof (value as { toArray?: unknown } | null)?.toArray === 'function'
      ? (value as THREE.Vector3).toArray()
      : null;

/** The uniforms a material moves its mesh with: a shader's own, or those its hook adds. */
function uniformsOf(material: THREE.Material): Record<string, THREE.IUniform> {
  if (material instanceof THREE.ShaderMaterial) return material.uniforms;
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  if (Object.hasOwn(material, 'onBeforeCompile')) {
    material.onBeforeCompile(shader as never, undefined as never);
  }
  return shader.uniforms;
}

function setUp(make: () => Ambient, still = false) {
  const palette = new Palette();
  const tools: AmbientTools = {
    palette,
    still,
    sizeOf: (id) => content.items.tryGet(id)?.visual.size,
  };
  const ambient = make();
  const materials: THREE.Material[] = [];
  const group = new THREE.Group();
  for (const room of rooms) {
    const before = group.children.length;
    ambient.add(room, group, materials, tools);
    for (const mesh of group.children.slice(before)) expect(mesh.userData.roomId).toBe(room.id);
  }
  const meshes = group.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];
  const uniforms = meshes.map((mesh) => uniformsOf(mesh.material));
  /** All that a frame may move: the meshes, their instances, their materials' uniforms and glow. */
  const pose = () =>
    JSON.stringify(
      meshes.map((mesh, i) => [
        mesh.visible,
        mesh.position.toArray(),
        mesh.quaternion.toArray(),
        mesh.scale.toArray(),
        mesh instanceof THREE.InstancedMesh ? [...mesh.instanceMatrix.array] : null,
        (mesh.material as Partial<THREE.MeshStandardMaterial>).emissiveIntensity,
        mesh.material.opacity,
        Object.values(uniforms[i] ?? {}).map((u) => numbers(u.value)),
      ]),
    );
  /** `s` seconds of play, the player in room `roomId` from the first of them. */
  const play = (s: number, quiet: number, roomId: string, awake = true) => {
    const run = { x: 0, z: 0, ageS: 0 };
    for (let t = 0; t < s; t += 0.1) {
      run.ageS = t;
      const life: Life = { quiet, roomId, enteredS: t, run, station: null };
      ambient.update(0.1, life, () => awake);
    }
  };
  return { ambient, palette, materials, group, meshes, pose, play };
}

describe.each([sample, ...AMBIENTS].map((make, i) => [make.name || `ambient ${i}`, make] as const))(
  'the decoration %s',
  (_, make) => {
    it('hangs its meshes in the shell group, casting nothing', () => {
      const { meshes } = setUp(make);
      expect(meshes.length).toBeGreaterThan(0);
      for (const mesh of meshes) {
        expect(mesh).toBeInstanceOf(THREE.Mesh);
        expect(mesh.children).toEqual([]);
        expect(mesh.userData.part).toBe('skirting');
        expect(mesh.castShadow).toBe(false);
      }
    });

    it('moves in its room; stands still with reduced motion, when quiet, and asleep', () => {
      const { meshes, pose, play } = setUp(make);
      const roomId = String(meshes[0]?.userData.roomId);
      const calm = setUp(make, true);
      const posed = calm.pose();
      calm.play(5, 0, roomId);
      expect(calm.pose()).toBe(posed);

      const start = pose();
      play(5, 0, roomId);
      expect(pose()).not.toBe(start);
      play(0.1, 1, roomId);
      const rest = pose();
      play(5, 1, roomId);
      expect(pose()).toBe(rest);
      play(5, 0, roomId, false);
      expect(pose()).toBe(rest);
    });

    it('frees all it made and forgets a cleared group', () => {
      const { ambient, palette, materials, group, meshes, pose, play } = setUp(make);
      const left = new Set<unknown>();
      const watch = (made: THREE.EventDispatcher<{ dispose: object }>) => {
        left.add(made);
        made.addEventListener('dispose', () => left.delete(made));
      };
      for (const mesh of meshes) {
        watch(mesh.geometry);
        watch(mesh.material);
        if (mesh instanceof THREE.InstancedMesh) watch(mesh);
      }
      // As WorldRenderer.clearRooms, then its dispose.
      for (const mesh of meshes) mesh.geometry.dispose();
      ambient.drop(group);
      for (const material of materials) material.dispose();
      const gone = pose();
      play(5, 0, String(meshes[0]?.userData.roomId));
      expect(pose()).toBe(gone);
      ambient.dispose();
      palette.dispose();
      expect(left.size).toBe(0);
    });
  },
);
