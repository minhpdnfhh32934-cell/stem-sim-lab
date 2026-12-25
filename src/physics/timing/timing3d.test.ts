import type * as THREE from 'three';
import * as Three from 'three';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { fitStanding, pointsInView, viewWindow } from '@/ui/three/frame';
import { ProjectileEngine } from '../projectile/engine';
import {
  PLACE_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  placeLabelAreaShare,
  testPlace,
} from '../view3d/placeTesting';
import { RULER, STAND, fallTime, timerReading } from './model';
import { buildGateScene, buildRulerScene } from './scene3d';
import type { RulerPeopleAssets, RulerPersonAsset } from './people';
import { EYE } from '../view3d/place';

const g = 9.8;
const COMPACT_VIEW = { width: 808, height: 385, fov: 50 } as const;
const rulerTimes = [10, 20, 30, 40, 50].map((cm) => ({ cm, text: `${String(cm)} cm` }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function projectedRect(points: readonly Three.Vector3[], camera: Three.PerspectiveCamera) {
  const projected = points.map((point) => point.clone().project(camera));
  return {
    left: ((Math.min(...projected.map((point) => point.x)) + 1) / 2) * COMPACT_VIEW.width,
    right: ((Math.max(...projected.map((point) => point.x)) + 1) / 2) * COMPACT_VIEW.width,
    top: ((1 - Math.max(...projected.map((point) => point.y))) / 2) * COMPACT_VIEW.height,
    bottom: ((1 - Math.min(...projected.map((point) => point.y))) / 2) * COMPACT_VIEW.height,
  };
}

function corners(box: Three.Box3): Three.Vector3[] {
  return [
    new Three.Vector3(box.min.x, box.min.y, box.min.z),
    new Three.Vector3(box.min.x, box.min.y, box.max.z),
    new Three.Vector3(box.min.x, box.max.y, box.min.z),
    new Three.Vector3(box.min.x, box.max.y, box.max.z),
    new Three.Vector3(box.max.x, box.min.y, box.min.z),
    new Three.Vector3(box.max.x, box.min.y, box.max.z),
    new Three.Vector3(box.max.x, box.max.y, box.min.z),
    new Three.Vector3(box.max.x, box.max.y, box.max.z),
  ];
}

function compactCamera(
  points: readonly [number, number, number][],
  center: [number, number, number],
) {
  const fit = fitStanding(
    points,
    center,
    [0.2, 0, 1],
    EYE,
    COMPACT_VIEW.fov,
    COMPACT_VIEW.width,
    COMPACT_VIEW.height,
    PLACE_VIEW_INSETS,
  );
  const window = viewWindow(COMPACT_VIEW.width, COMPACT_VIEW.height, PLACE_VIEW_INSETS);
  const camera = new Three.PerspectiveCamera(
    COMPACT_VIEW.fov,
    window.fullWidth / window.fullHeight,
    0.01,
    1e4,
  );
  camera.setViewOffset(
    window.fullWidth,
    window.fullHeight,
    window.x,
    window.y,
    window.width,
    window.height,
  );
  camera.position.set(...fit.target).addScaledVector(new Three.Vector3(...fit.back), fit.distance);
  camera.lookAt(...fit.target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return { camera, fit };
}

function framingPerson(contactPoint: [number, number, number]): RulerPersonAsset {
  const model = new Three.Group();
  const body = new Three.Mesh(
    new Three.BoxGeometry(0.48, 1.8, 0.32),
    new Three.MeshStandardMaterial(),
  );
  body.position.y = 0.9;
  model.add(body);
  return { model, contactPoint };
}

interface SourceGltf {
  accessors: { count: number }[];
  materials: { name: string }[];
  meshes: { primitives: { material: number; indices: number }[] }[];
}

/** The two shipped source GLBs are the oracle for generated body triangle counts. */
function sourceMaterialTriangles(name: string): Map<string, number> {
  const path = join(process.cwd(), 'game', 'public', 'max', 'people', name, 'body.glb');
  const raw = readFileSync(path);
  const jsonLength = raw.readUInt32LE(12);
  const doc = JSON.parse(raw.toString('utf8', 20, 20 + jsonLength)) as SourceGltf;
  const counts = new Map<string, number>();
  for (const primitive of doc.meshes[0]?.primitives ?? []) {
    const material = doc.materials[primitive.material]?.name;
    const index = doc.accessors[primitive.indices];
    if (!material || !index) throw new Error(`Incomplete source mesh in ${name}.`);
    counts.set(material, (counts.get(material) ?? 0) + index.count / 3);
  }
  return counts;
}

function sourceModel(name: string, contactPoint: [number, number, number]): RulerPersonAsset {
  const model = new Three.Group();
  for (const triangles of sourceMaterialTriangles(name).values()) {
    const geometry = new Three.BufferGeometry();
    geometry.setIndex(new Three.BufferAttribute(new Uint16Array(triangles * 3), 1));
    geometry.setAttribute('position', new Three.Float32BufferAttribute([0, 0, 0], 3));
    model.add(new Three.Mesh(geometry, new Three.MeshStandardMaterial()));
  }
  return { model, contactPoint };
}

/** The lesson's own engine after `t` seconds of a fall from `h0`. */
function at(h0: number, t: number) {
  const engine = new ProjectileEngine();
  engine.reset({ v0: 0, angle: 0, h0, g });
  while (engine.time() < t - 1e-9 && !engine.finished()) engine.step();
  const out = new Float64Array(engine.stateSize);
  engine.readState(out);
  return out;
}

describe('measuring g with a light gate in 3D', () => {
  const s = 0.4;
  const gate = (read: () => Float64Array | null, inPlace = true) => {
    const made = testKit();
    const scene = buildGateScene(made.kit, {
      place: inPlace ? testPlace('workshop') : null,
      g,
      s,
      read,
      reading: (t) => timerReading(t, s, g, 0.001).toFixed(3),
      texts: { magnet: 'magnet', gate: 'gate', timer: 'timer' },
    });
    return { ...made, scene };
  };

  it('frames the gate and timer at 1366×768 with compact labels and readouts', () => {
    const { kit, track, start, scene } = gate(() => null);
    const frame = placeFrameMetrics(scene.bounds, [0.2, 0, 1]);
    const labelArea = placeLabelAreaShare(
      scene,
      [0.2, 0, 1],
      ['s = … m', 't′ = … s', 'g′ = … m/s²'],
    );
    expect(frame.fits).toBe(true);
    expect(frame.subjectHeightShare).toBeGreaterThanOrEqual(1 / 3);
    expect(labelArea).toBeLessThanOrEqual(0.15);
    const body = kit.scene.getObjectByName('gate-body') as THREE.Mesh;
    const material = body.material as THREE.MeshStandardMaterial;
    expect(material.metalness).toBe(0.9);
    expect(material.roughness).toBe(0.24);
    expect(body.castShadow).toBe(true);
    expect(body.receiveShadow).toBe(true);
    expectAllFreed(kit, track, start);
  });

  it('the body falls from the magnet, breaks the beam s below, and the timer stops there', () => {
    let st: Float64Array | null = null;
    const { kit, track, start, scene } = gate(() => st);
    expect(scene.state()).toMatchObject({ y: STAND.release, broken: false, reading: '0.000' });
    expect(scene.state().gate).toBeCloseTo(STAND.release - s, 12);
    const body = kit.scene.getObjectByName('gate-body');
    const beam = kit.scene.getObjectByName('gate-beam');
    expect(beam?.visible).toBe(true);
    st = at(STAND.release, fallTime(s, g) + 0.005);
    scene.tick?.(1 / 60);
    expect(scene.state().broken).toBe(true);
    expect(beam?.visible).toBe(false);
    expect(body?.position.y).toBeCloseTo(scene.state().y + STAND.bodyLength / 2, 12);
    expect(scene.state().reading).toBe(fallTime(s, g).toFixed(3));
    st = at(STAND.release, 5);
    scene.tick?.(1 / 60);
    // In the box: the reading stays, the velocity arrow is gone.
    expect(scene.state().reading).toBe(fallTime(s, g).toFixed(3));
    expect(kit.scene.getObjectByName('gate-v')?.visible).toBe(false);
    expectAllFreed(kit, track, start);
  });

  it('stays within the budget of a place, and works without one', () => {
    const { kit, track, start } = gate(() => null);
    const stats = drawStats(kit.scene);
    expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expectAllFreed(kit, track, start);
    const bare = gate(() => null, false);
    expect(bare.kit.scene.getObjectByName('place-ground')).toBeUndefined();
    expectAllFreed(bare.kit, bare.track, bare.start);
  });
});

describe('the falling ruler in 3D', () => {
  it('disposes people and closes their bitmaps when they finish loading after scene disposal', async () => {
    class TestBitmap {
      width = 8;
      height = 8;
      close = vi.fn();
    }
    vi.stubGlobal('ImageBitmap', TestBitmap);

    const { kit } = testKit('medium');
    let resolveAssets!: (assets: RulerPeopleAssets) => void;
    const pending = new Promise<RulerPeopleAssets>((resolve) => {
      resolveAssets = resolve;
    });
    const scene = buildRulerScene(kit, {
      place: null,
      g,
      d: 0.2,
      times: [],
      read: () => null,
      peopleLoader: () => pending,
    });
    const asset = (bitmap: TestBitmap): RulerPersonAsset => {
      const model = new Three.Group();
      const material = new Three.MeshStandardMaterial({
        map: new Three.Texture(bitmap),
      });
      model.add(new Three.Mesh(new Three.BufferGeometry(), material));
      return { model, contactPoint: [0, 0, 0] };
    };
    const dropperBitmap = new TestBitmap();
    const catcherBitmap = new TestBitmap();

    kit.dispose();
    resolveAssets({ dropper: asset(dropperBitmap), catcher: asset(catcherBitmap) });

    await expect(scene.peopleReady).resolves.toBe(false);
    expect(dropperBitmap.close).toHaveBeenCalledTimes(1);
    expect(catcherBitmap.close).toHaveBeenCalledTimes(1);
  });

  it('frames the ruler and hands at 1366×768 with time marks and compact readouts', () => {
    const { kit, track, start } = testKit();
    const scene = buildRulerScene(kit, {
      place: testPlace('workshop'),
      g,
      d: 0.2,
      times: [10, 20, 30, 40, 50].map((cm) => ({ cm, text: `${String(cm)} cm` })),
      read: () => null,
      peopleLoader: null,
    });
    const contactShadows = kit.scene.getObjectByName('place-contact-shadows') as
      Three.InstancedMesh | undefined;
    const opacity = contactShadows?.geometry.getAttribute('instanceOpacity') as
      Three.InstancedBufferAttribute | undefined;
    expect(contactShadows?.count).toBe(1);
    expect(opacity?.getX(0)).toBe(0);
    const frame = placeFrameMetrics(scene.bounds, [0.2, 0, 1]);
    const labelArea = placeLabelAreaShare(scene, [0.2, 0, 1], ['d = … cm', 't = … s']);
    expect(frame.fits).toBe(true);
    expect(frame.subjectHeightShare).toBeGreaterThanOrEqual(1 / 3);
    expect(labelArea).toBeLessThanOrEqual(0.15);
    for (const name of ['hand-left', 'hand-right']) {
      const hand = kit.scene.getObjectByName(name) as THREE.Mesh;
      const material = hand.material as THREE.MeshStandardMaterial;
      expect(material.transparent).toBe(false);
      expect(material.opacity).toBe(1);
      expect(hand.geometry.getAttribute('color')).toBeUndefined();
      expect(hand.castShadow).toBe(true);
      expect(hand.receiveShadow).toBe(true);
    }
    expectAllFreed(kit, track, start);
  });

  it('frames both people from hip to head and keeps time labels clear at 808×385', async () => {
    const { kit, track, start } = testKit('medium');
    const marks = [10, 30, 50];
    const scene = buildRulerScene(kit, {
      place: testPlace('workshop'),
      g,
      d: 0.2,
      times: [
        { cm: 10, text: '0,14 s' },
        { cm: 30, text: '0,25 s' },
        { cm: 50, text: '0,32 s' },
      ],
      read: () => null,
      peopleLoader: () =>
        Promise.resolve<RulerPeopleAssets>({
          dropper: framingPerson([0.2, 1.7, -0.04]),
          catcher: framingPerson([-0.25, 1.2, 0.06]),
        }),
    });
    await expect(scene.peopleReady).resolves.toBe(true);

    const bounds = scene.frames?.people?.bounds;
    expect(bounds).toBeDefined();
    if (!bounds) throw new Error('The loaded people frame is missing.');
    const framePoints = bounds.points ?? [];
    expect(framePoints.length).toBeGreaterThan(0);
    const frameBox = new Three.Box3().setFromPoints(
      framePoints.map((point) => new Three.Vector3(...point)),
    );
    const ruler = kit.scene.getObjectByName('ruler') as Three.Mesh;
    kit.scene.updateMatrixWorld(true);
    const halfWidth = ruler.scale.x / 2;
    const halfDepth = ruler.scale.z / 2;
    const rulerTravel = new Three.Box3(
      new Three.Vector3(
        ruler.position.x - halfWidth,
        ruler.position.y - 0.2 - RULER.length / 2,
        ruler.position.z - halfDepth,
      ),
      new Three.Vector3(
        ruler.position.x + halfWidth,
        ruler.position.y + RULER.length / 2,
        ruler.position.z + halfDepth,
      ),
    );
    const upperContact = new Three.Vector3(0, ruler.position.y + RULER.length / 2, 0);
    const lowerContact = new Three.Vector3(0, upperContact.y - RULER.length, 0);
    expect(frameBox.containsBox(rulerTravel)).toBe(true);
    expect(frameBox.containsPoint(upperContact)).toBe(true);
    expect(frameBox.containsPoint(lowerContact)).toBe(true);
    expect(frameBox.min.y).toBeCloseTo(0.9, 8);
    expect(frameBox.max.y).toBeCloseTo(1.8, 7);

    const { camera, fit } = compactCamera(framePoints, bounds.center);
    const cameraPosition = new Three.Vector3(...fit.target)
      .addScaledVector(new Three.Vector3(...fit.back), fit.distance)
      .toArray();
    expect(
      pointsInView(
        framePoints,
        fit.target,
        cameraPosition,
        COMPACT_VIEW.fov,
        COMPACT_VIEW.width,
        COMPACT_VIEW.height,
        PLACE_VIEW_INSETS,
      ),
    ).toBe(true);

    const rulerRect = projectedRect(corners(new Three.Box3().setFromObject(ruler)), camera);
    for (const cm of marks) {
      const tag = kit.scene.getObjectByName(`ruler-time-label-${String(cm)}`) as Three.Object3D & {
        center: Three.Vector2;
        element: HTMLElement;
      };
      const markY = ruler.position.y - RULER.length / 2 + cm / 100;
      expect(tag.position.y).toBeCloseTo(markY, 10);
      expect(tag.center.x).toBe(1);
      const projected = tag.getWorldPosition(new Three.Vector3()).project(camera);
      const screenX = ((projected.x + 1) / 2) * COMPACT_VIEW.width;
      const labelLeft = screenX - tag.element.textContent.length * 9 - 8;
      const labelRight = screenX;
      expect(labelRight).toBeLessThan(rulerRect.left);
      expect(labelRight).toBeGreaterThan(labelLeft);
      const leader = kit.scene.getObjectByName(`ruler-time-leader-${String(cm)}`);
      expect(leader?.position.y).toBeCloseTo(markY, 10);
    }
    expectAllFreed(kit, track, start);
  });

  it('falls d, is caught at the mark, and the hands let go and take hold in turn', () => {
    const d = 0.2;
    let st: Float64Array | null = null;
    const { kit, track, start } = testKit();
    const scene = buildRulerScene(kit, {
      place: testPlace('workshop'),
      g,
      d,
      times: [{ cm: 10, text: '0.14 s' }],
      read: () => st,
      peopleLoader: null,
    });
    const opacity = (
      kit.scene.getObjectByName('place-contact-shadows') as Three.InstancedMesh
    ).geometry.getAttribute('instanceOpacity') as Three.InstancedBufferAttribute;
    const ruler = kit.scene.getObjectByName('ruler');
    const upper = kit.scene.getObjectByName('hand-left') as THREE.Mesh;
    const lower = kit.scene.getObjectByName('hand-right') as THREE.Mesh;
    const hung = ruler?.position.y ?? NaN;
    const held = upper.geometry;
    expect(lower.geometry).not.toBe(held);

    st = at(d, 0.1);
    scene.tick?.(1 / 60);
    expect(opacity.getX(0)).toBeGreaterThan(0);
    expect(scene.state()).toMatchObject({ caught: false });
    expect(scene.state().fallen).toBeCloseTo(0.5 * g * 0.1 ** 2, 6);
    expect(ruler?.position.y).toBeCloseTo(hung - scene.state().fallen, 12);
    expect(upper.geometry).not.toBe(held);
    expect(lower.geometry).not.toBe(held);

    st = at(d, 1);
    scene.tick?.(1 / 60);
    expect(scene.state().caught).toBe(true);
    expect(scene.state().fallen).toBeCloseTo(d, 12);
    expect(lower.geometry).toBe(held);
    // The caught mark is now at the height where the hand waited.
    expect((ruler?.position.y ?? 0) - RULER.length / 2 + d).toBeCloseTo(
      hung - RULER.length / 2,
      12,
    );

    const stats = drawStats(kit.scene);
    expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expectAllFreed(kit, track, start);
  });

  it('loads both figures by their contact points and stays within the per-tier place budget', async () => {
    const female = sourceMaterialTriangles('rocketbox-female-adult-08');
    const male = sourceMaterialTriangles('rocketbox-male-adult-04');
    const sourceTriangles = (counts: Map<string, number>) =>
      [...counts.values()].reduce((sum, count) => sum + count, 0);
    expect(sourceTriangles(female) + sourceTriangles(male)).toBe(16_960);

    for (const tier of ['medium', 'high'] as const) {
      const { kit, track, start } = testKit(tier);
      const dropper = sourceModel('rocketbox-male-adult-04', [0.2, 1.7, -0.04]);
      const catcher = sourceModel('rocketbox-female-adult-08', [-0.25, 0.8, 0.06]);
      let reported = false;
      const scene = buildRulerScene(kit, {
        place: testPlace('workshop'),
        g,
        d: 0.2,
        times: rulerTimes,
        read: () => null,
        peopleLoader: () => Promise.resolve<RulerPeopleAssets>({ dropper, catcher }),
        onPeopleDrawn: (drawn) => {
          reported = drawn;
        },
      });
      await expect(scene.peopleReady).resolves.toBe(true);
      expect(reported).toBe(true);
      expect(scene.state().people).toBe(true);
      expect(scene.frames?.people?.bounds.points).toHaveLength(26);
      expect(kit.scene.getObjectByName('hand-left')?.visible).toBe(false);
      expect(kit.scene.getObjectByName('hand-right')?.visible).toBe(false);

      const upper = kit.scene.getObjectByName('ruler-person-dropper') as Three.Group;
      const lower = kit.scene.getObjectByName('ruler-person-catcher') as Three.Group;
      expect(upper.position.toArray()).toEqual([
        -dropper.contactPoint[0],
        1.2 + RULER.length - dropper.contactPoint[1],
        -dropper.contactPoint[2],
      ]);
      expect(lower.position.toArray()).toEqual([
        -catcher.contactPoint[0],
        1.2 - catcher.contactPoint[1],
        -catcher.contactPoint[2],
      ]);
      const stats = drawStats(kit.scene);
      expect(stats).toEqual({ calls: 20, triangles: 17_164, lines: 0 });
      expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    }
  });

  it('opens and closes the drawn hands with the ruler, also when the people arrive late', async () => {
    const { kit, track, start } = testKit('medium');
    const person = (): RulerPersonAsset => {
      const asset = framingPerson([0, 0, 0]);
      const hand = new Three.Mesh(new Three.BufferGeometry(), new Three.MeshStandardMaterial());
      hand.name = 'hand';
      hand.morphTargetInfluences = [0];
      asset.model.add(hand);
      return asset;
    };
    const d = 0.2;
    let st: Float64Array | null = at(d, 0.1);
    const scene = buildRulerScene(kit, {
      place: null,
      g,
      d,
      times: [],
      read: () => st,
      peopleLoader: () =>
        Promise.resolve<RulerPeopleAssets>({ dropper: person(), catcher: person() }),
    });
    await expect(scene.peopleReady).resolves.toBe(true);
    const other = (name: string) =>
      (kit.scene.getObjectByName(`ruler-person-${name}`)?.getObjectByName('hand') as Three.Mesh)
        .morphTargetInfluences?.[0];
    // They were drawn while the ruler was already falling: let go, not caught yet.
    expect([other('dropper'), other('catcher')]).toEqual([1, 0]);
    st = at(d, 1);
    scene.setTime?.(1);
    expect(scene.state().caught).toBe(true);
    expect([other('dropper'), other('catcher')]).toEqual([1, 1]);
    st = null;
    scene.setTime?.(0);
    expect([other('dropper'), other('catcher')]).toEqual([0, 0]);
    expectAllFreed(kit, track, start);
  });

  it('ships both people with the hand that changes, holding at the ruler', () => {
    for (const [name, y] of [
      ['rocketbox-male-adult-04', 1.2 + RULER.length],
      ['rocketbox-female-adult-08', 1.2],
    ] as const) {
      const file = join(process.cwd(), 'public', 'places', 'people', name);
      const raw = readFileSync(`${file}.glb`);
      const gltf = JSON.parse(raw.toString('utf8', 20, 20 + raw.readUInt32LE(12))) as {
        meshes: { name: string; primitives: { targets?: { POSITION: number }[] }[] }[];
        accessors: { count: number; bufferView: number; byteOffset?: number }[];
        bufferViews: { byteOffset?: number }[];
      };
      expect(gltf.meshes.map((m) => m.primitives.map((p) => p.targets?.length ?? 0))).toEqual([
        [1],
        [0, 0],
      ]);
      // The second state of the hand really moves it, by centimetres.
      const moved = gltf.accessors[gltf.meshes[0]?.primitives[0]?.targets?.[0]?.POSITION ?? -1];
      const from =
        28 +
        raw.readUInt32LE(12) +
        (gltf.bufferViews[moved?.bufferView ?? -1]?.byteOffset ?? 0) +
        (moved?.byteOffset ?? 0);
      let furthest = 0;
      for (let i = 0; i < 3 * (moved?.count ?? 0); i++)
        furthest = Math.max(furthest, Math.abs(raw.readFloatLE(from + 4 * i)));
      expect(furthest).toBeGreaterThan(0.01);
      expect(furthest).toBeLessThan(0.1);
      const meta = JSON.parse(readFileSync(`${file}.json`, 'utf8')) as { contactPoint: number[] };
      [0, y, 0].forEach((value, i) => {
        expect(meta.contactPoint[i]).toBeCloseTo(value, 4);
      });
    }
  });

  it('keeps the hand fallback on Low tier or when either person fails to load', async () => {
    const low = testKit('low');
    let lowLoads = 0;
    const lowScene = buildRulerScene(low.kit, {
      place: testPlace('workshop'),
      g,
      d: 0.2,
      times: rulerTimes,
      read: () => null,
      peopleLoader: () => {
        lowLoads++;
        return Promise.reject(new Error('Low tier should not load people.'));
      },
    });
    await expect(lowScene.peopleReady).resolves.toBe(false);
    expect(lowLoads).toBe(0);
    const lowStats = drawStats(low.kit.scene);
    expect(lowStats).toEqual({ calls: 16, triangles: 2_412, lines: 0 });
    expect(lowStats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(lowStats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expect(low.kit.scene.getObjectByName('hand-left')?.visible).toBe(true);
    expect(low.kit.scene.getObjectByName('hand-right')?.visible).toBe(true);
    expectAllFreed(low.kit, low.track, low.start);

    const medium = testKit('medium');
    const failed = buildRulerScene(medium.kit, {
      place: null,
      g,
      d: 0.2,
      times: [],
      read: () => null,
      peopleLoader: () => Promise.reject(new Error('One or both people could not load.')),
    });
    expect(medium.kit.scene.getObjectByName('hand-left')?.visible).toBe(false);
    await expect(failed.peopleReady).resolves.toBe(false);
    expect(medium.kit.scene.getObjectByName('hand-left')?.visible).toBe(true);
    expect(medium.kit.scene.getObjectByName('hand-right')?.visible).toBe(true);
    expect(failed.state().people).toBe(false);
    expectAllFreed(medium.kit, medium.track, medium.start);
  });

  it('keeps the hand fallback when people loaded before cannot be shown', async () => {
    const { kit, track, start } = testKit('medium');
    const giveBack = vi.fn();
    const onPeopleDrawn = vi.fn();
    const broken = { model: new Three.Group() } as unknown as RulerPersonAsset;
    const scene = buildRulerScene(kit, {
      place: null,
      g,
      d: 0.2,
      times: [],
      read: () => null,
      // Not a promise: the pair is there already (a slider's next step).
      peopleLoader: () => ({ dropper: broken, catcher: broken, giveBack }),
      onPeopleDrawn,
    });
    await expect(scene.peopleReady).resolves.toBe(false);
    expect(kit.scene.getObjectByName('hand-left')?.visible).toBe(true);
    expect(kit.scene.getObjectByName('hand-right')?.visible).toBe(true);
    expect(scene.state().people).toBe(false);
    expect(onPeopleDrawn.mock.calls).toEqual([[false]]);
    expect(giveBack).toHaveBeenCalledTimes(1);
    expectAllFreed(kit, track, start);
  });
});
