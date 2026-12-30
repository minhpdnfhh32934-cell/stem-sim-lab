import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import { Registry } from '../../../core/Registry';
import { buildContent } from '../../../game/content';
import { BUILT_IN_BEHAVIORS } from '../../../gameplay/interaction/behaviors';
import { BUILT_IN_MODELS } from '../../../simulation/models';
import { footprint } from '../dress/frame';
import { Palette } from '../palette';
import { EMBLEM } from '../../ui/emblemShape';
import { PROP_BUILDERS } from '../props';
import { EMBLEM_ITEM, emblemFlight } from './emblemFlight';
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
      for (let i = balls.length - 1; i >= 0; i--)
        if (balls[i]?.parent === group) balls.splice(i, 1);
    },
    dispose() {},
  };
}

const numbers = (value: unknown): unknown =>
  typeof value === 'number'
    ? value
    : value instanceof Float32Array
      ? [...value]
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
  return { ambient, palette, tools, materials, group, meshes, pose, play };
}

describe('the moving decorations', () => {
  it('keep clear, in all their movement, of the walls, the doorways and what stands in the room', () => {
    let seen = 0;
    for (const make of AMBIENTS) {
      const { meshes } = setUp(make);
      const { box, room } = {
        box: meshes[0]?.geometry.boundingBox,
        room: rooms.find((r) => r.id === meshes[0]?.userData.roomId),
      };
      if (!box || !room) throw new Error(`${make.name} hangs nowhere`);
      seen++;
      const { min, max } = room.bounds;
      const inside = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));
      expect(inside.expandByScalar(1e-6).containsBox(box), make.name).toBe(true);
      const sizeOf = (id: string) => content.items.tryGet(id)?.visual.size;
      // Nor before a way through a wall, a step deep, however thin it is.
      for (const o of room.openings) {
        const alongX = o.wall === 'north' || o.wall === 'south';
        const at = { north: min[2], south: max[2], west: min[0], east: max[0] }[o.wall];
        const [a0, a1] = [o.center - o.width / 2, o.center + o.width / 2];
        const way = new THREE.Box3(
          new THREE.Vector3(alongX ? a0 : at - 1, min[1], alongX ? at - 1 : a0),
          new THREE.Vector3(alongX ? a1 : at + 1, min[1] + o.height, alongX ? at + 1 : a1),
        );
        expect(box.intersectsBox(way), `${make.name}: ${o.wall} way`).toBe(false);
      }
      // As flat on its wall as the drawings there: it passes behind what hangs before it.
      const drawn = Math.min(box.max.x - box.min.x, box.max.z - box.min.z) < 0.005;
      for (const placed of drawn ? [] : room.placements) {
        if (placed.item === EMBLEM_ITEM) continue; // its flight's lights are inside its own balls
        const [x0, y0, z0, x1, y1, z1] = footprint(placed, sizeOf) ?? [];
        if (x0 === undefined) continue;
        const thing = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
        expect(box.intersectsBox(thing), `${make.name}: ${placed.id}`).toBe(false);
      }
      // Over the head of whoever stands under it, or flat on a wall.
      const flat = Math.min(box.max.x - box.min.x, box.max.z - box.min.z) < 0.12;
      expect(flat || box.min.y > 2.6, make.name).toBe(true);
    }
    expect(seen).toBe(AMBIENTS.length);
  });

  it("the emblem's flight shines out of the emblem's own balls, one after another", () => {
    const { meshes, play } = setUp(emblemFlight);
    const [mesh] = meshes;
    const size = content.items.tryGet(EMBLEM_ITEM)?.visual.size ?? [0, 0, 0];
    const placed = rooms.flatMap((r) => r.placements).find((p) => p.item === EMBLEM_ITEM);
    const [x = 0, y = 0, z = 0] = placed?.position ?? [];
    // The ball at the top, as the hub draws it; the light inside it.
    const drawn = PROP_BUILDERS.emblem?.(size)
      .find((p) => p.finish === 'emblem-warm')
      ?.geometry.translate(x, y + size[1] / 2, z);
    drawn?.computeBoundingSphere();
    const ball = drawn?.boundingSphere;
    if (!mesh || !ball) throw new Error('no emblem');
    const [at, law] = [mesh.geometry.getAttribute('position'), mesh.geometry.getAttribute('aLaw')];
    const top = new THREE.Box3();
    const p = new THREE.Vector3();
    let [swell, radius] = [0, 0];
    for (let i = 0; i < at.count; i++) {
      if (Math.abs(law.getY(i) - 0.5) > 1e-6) continue;
      top.expandByPoint(p.fromBufferAttribute(at, i));
      [swell, radius] = [law.getX(i), law.getZ(i)];
    }
    expect(top.getCenter(new THREE.Vector3()).distanceTo(ball.center)).toBeLessThan(0.002);
    expect(radius).toBeCloseTo(ball.radius, 3);
    expect(top.max.y - ball.center.y).toBeLessThan(0.9 * ball.radius); // at rest inside it
    expect(swell).toBeGreaterThan(1.5); // and well out of it as it shines
    expect(new Set(law.array.filter((_, i) => i % 3 === 1)).size).toBe(EMBLEM.strobes.length + 1);
    // Drawn during the flight, not after it.
    expect(mesh.visible).toBe(false);
    play(1, 0, String(mesh.userData.roomId));
    expect(mesh.visible).toBe(true);
    play(3, 0, String(mesh.userData.roomId));
    expect(mesh.visible).toBe(false);
  });

  it("draw their own normals, moved, for High's ambient occlusion", () => {
    const scene = new THREE.Scene();
    for (const make of AMBIENTS) {
      const material = setUp(make).meshes[0]?.material;
      if (!material) throw new Error(`${make.name} draws nothing`);
      expect(material.allowOverride, make.name).toBe(false); // or that pass draws it unmoved
      const asked = () => {
        material.onBeforeRender(
          null as never,
          scene,
          null as never,
          null as never,
          null as never,
          null as never,
        );
        return uniformsOf(material).uLawNormals?.value as unknown;
      };
      expect(asked(), make.name).toBe(0);
      scene.overrideMaterial = new THREE.MeshNormalMaterial();
      expect(asked(), make.name).toBe(1);
      scene.overrideMaterial = null;
    }
  });

  it('are light: one mesh each, under 8,000 triangles', () => {
    for (const make of AMBIENTS) {
      const { meshes } = setUp(make);
      expect(meshes, make.name).toHaveLength(1);
      expect((meshes[0]?.geometry.index?.count ?? 0) / 3, make.name).toBeLessThan(8000);
    }
  });
});

describe('the moving decorations, the setting changed during play', () => {
  it.each(AMBIENTS.map((make, i) => [make.name || `ambient ${i}`, make] as const))(
    'follow reduced motion asked for, and no more: %s',
    (_, make) => {
      const { meshes, tools, pose, play } = setUp(make);
      const roomId = String(meshes[0]?.userData.roomId);
      play(1, 0, roomId);
      tools.still = true;
      play(0.1, 0, roomId);
      const posed = pose();
      // Its best still pose; the magnet and the charge stop where they are on their round.
      if (!/compassWall|chargeArrows/.test(make.name)) {
        expect(posed).toBe(setUp(make, true).pose());
      }
      play(5, 0, roomId);
      expect(pose()).toBe(posed);
      tools.still = false;
      for (let s = 0; s < 10 && pose() === posed; s++) play(1, 0, roomId);
      expect(pose()).not.toBe(posed);
    },
  );
});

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
      // Second by second, for the shortest show lasts 3 s and one begins only after 6 s.
      for (let s = 0; s < 10 && pose() === start; s++) play(1, 0, roomId);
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
