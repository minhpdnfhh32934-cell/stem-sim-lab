import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawStats } from '@/ui/three/drawStats';
import { DEFAULT_VIEW } from '@/ui/three/frame';
import { boxCovers } from '@/ui/three/labels';
import { SCREEN_RIGHT } from '../../view3d/sideAnchors';
import { expectAllFreed, placeCallouts, testKit } from '../../view3d/testing';
import { RADIUS, RISE, TWIST } from '../../central/dogma3d/bdna';
import { OUT } from '../cell3d/layout';
import { PART_NAME } from './card';
import { HELIX_LENGTH_NM, LEVELS, LEVEL_PARTS, SIZE, levelInfo } from './levels';
import { buildZoomScene, zoomFrame } from './scene';

afterEach(() => {
  vi.restoreAllMocks();
});

const NAMES = Object.fromEntries(
  Object.values(LEVEL_PARTS)
    .flat()
    .map((p) => [p, p]),
);

/** Length (scene units) of the scale bar: the rod that lies level on the opening screen. */
function barLength(scene: THREE.Scene): number {
  const right = new THREE.Vector3(...SCREEN_RIGHT);
  let best = 0;
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (new THREE.Vector3(0, 1, 0).applyQuaternion(o.quaternion).distanceTo(right) < 1e-9)
      best = Math.max(best, o.scale.y);
  });
  return best;
}

describe('cell → DNA zoom scenes', () => {
  it.each(LEVELS.map((id, i) => [id, i] as const))(
    '%s: builds, draws its scale bar to scale and frees everything',
    (id, i) => {
      const { kit, track, start } = testKit('medium');
      const sc = buildZoomScene(kit, { level: i, barText: 'bar', names: NAMES });
      const info = levelInfo(i);
      // The ruler is exactly barNm long in the level's units.
      expect(barLength(kit.scene)).toBeCloseTo(info.barNm / info.unitNm, 12);
      // Every named part of the level got its label; the next level's spot is a framing.
      expect(sc.state?.()).toMatchObject({ level: id, named: LEVEL_PARTS[id] });
      expect(Object.keys(sc.frames ?? {})).toEqual(id === 'dna' ? [] : [zoomFrame(i)]);
      expect(sc.bounds.radius).toBeGreaterThan(3);
      expectAllFreed(kit, track, start);
    },
  );

  it.each(LEVELS.flatMap((id, i) => (['vi', 'en'] as const).map((l) => [id, l, i] as const)))(
    '%s (%s): the ruler lies under the picture, the names beside it (findings 544, 545)',
    (id, locale, i) => {
      const { kit } = testKit('medium');
      const names = Object.fromEntries(LEVEL_PARTS[id].map((p) => [p, PART_NAME[p][locale]]));
      const sc = buildZoomScene(kit, { level: i, barText: 'bar', names });
      const { placed, avoid } = placeCallouts(sc, names, {
        insets: { top: 60, right: 0, bottom: 112, left: 0 },
      });
      const [picture, bar] = avoid;
      if (!picture || !bar) throw new Error('nothing to keep clear of');
      expect(bar.top).toBeGreaterThan(picture.bottom);
      expect(placed.map((p) => p.id).sort()).toEqual([...LEVEL_PARTS[id]].sort());
      for (const p of placed) for (const r of avoid) expect(boxCovers(p, p, r), p.id).toBe(false);
      kit.dispose();
    },
  );

  it('in the nucleus, the names of the pore and of the chromatin end on what they name', () => {
    const { kit } = testKit('medium');
    const sc = buildZoomScene(kit, { level: 1, barText: 'bar', names: NAMES });
    const anchors = (sc.state?.() as { anchors: Record<string, [number, number, number]> }).anchors;
    kit.scene.updateMatrixWorld(true);
    /** From a point to the nearest corner of the thing it names (copies included). */
    const nearest = (part: 'chromatin' | 'pore') => {
      const to = new THREE.Vector3(...(anchors[part] ?? [9, 9, 9]));
      let best = Infinity;
      const v = new THREE.Vector3();
      const m = new THREE.Matrix4();
      kit.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || o.name !== part) return;
        const pos = (o.geometry as THREE.BufferGeometry).attributes.position as
          THREE.BufferAttribute | undefined;
        const copies = o instanceof THREE.InstancedMesh ? o.count : 1;
        for (let k = 0; pos && k < copies; k++) {
          if (o instanceof THREE.InstancedMesh) o.getMatrixAt(k, m);
          else m.identity();
          m.premultiply(o.matrixWorld);
          for (let i = 0; i < pos.count; i++)
            best = Math.min(best, v.fromBufferAttribute(pos, i).applyMatrix4(m).distanceTo(to));
        }
      });
      return best;
    };
    // A thread is 0.095 thick: its middle line is as far from its skin.
    expect(nearest('chromatin')).toBeLessThan(0.11);
    expect(nearest('pore')).toBeLessThan(0.25);
    kit.dispose();
  });

  it.each([
    ['cell', 'membrane'],
    ['nucleus', 'envelope'],
  ] as const)('%s: seen from its closed side, only the wall keeps its name', (id, wall) => {
    const { kit } = testKit('medium');
    const sc = buildZoomScene(kit, { level: LEVELS.indexOf(id), barText: 'bar', names: NAMES });
    const camera = new THREE.PerspectiveCamera();
    const named = (side: number) => {
      camera.position.set(...OUT).multiplyScalar(side * 25);
      return sc.callouts?.(camera).map((c) => c.id);
    };
    expect(named(1)).toEqual(LEVEL_PARTS[id]);
    expect(named(-1)).toEqual([wall]);
    kit.dispose();
  });

  it.each([
    ['cell', 'membrane'],
    ['nucleus', 'envelope'],
  ] as const)('%s: from every side, no name ends on a part behind the wall', (id, wall) => {
    const { kit } = testKit('medium');
    const sc = buildZoomScene(kit, { level: LEVELS.indexOf(id), barText: 'bar', names: NAMES });
    kit.scene.updateMatrixWorld(true);
    const walls: THREE.Object3D[] = [];
    kit.scene.traverse((o) => {
      if (o.name === wall) walls.push(o);
    });
    expect(walls).toHaveLength(1);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(...DEFAULT_VIEW).setLength(25);
    expect(sc.callouts?.(camera).map((c) => c.id)).toEqual(LEVEL_PARTS[id]);
    const ray = new THREE.Raycaster();
    const wrong: string[] = [];
    let some = 0;
    for (const y of [-6, 0, 3, 6, 9, 14, 24])
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * 2 * Math.PI;
        camera.position.set(25 * Math.sin(a), y, 25 * Math.cos(a));
        const named = sc.callouts?.(camera) ?? [];
        if (named.length > 1 && named.length < LEVEL_PARTS[id].length) some++;
        for (const c of named) {
          if (c.id === wall) continue;
          const to = new THREE.Vector3(...c.point).sub(camera.position);
          ray.set(camera.position, to.clone().normalize());
          // Not the wall right at the point: a pore lies on it, also seen from beside.
          if ((ray.intersectObjects(walls)[0]?.distance ?? Infinity) < to.length() - 0.45)
            wrong.push(`${c.id} from ${k}/${y}`);
        }
      }
    expect(wrong).toEqual([]);
    // Each part has its own moment: there are sides from which some are seen and some are not.
    expect(some).toBeGreaterThan(0);
    kit.dispose();
  });

  it('a chromatid is as wide as the printed size, narrower where the sisters are joined', () => {
    const { kit } = testKit('medium');
    const i = LEVELS.indexOf('chromosome');
    buildZoomScene(kit, { level: i, barText: 'bar', names: null });
    const R = SIZE.chromatidNm / 2 / levelInfo(i).unitNm;
    const depth = (from: number, to: number) => {
      let most = 0;
      kit.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
        const g = o.geometry as THREE.BufferGeometry;
        const pos = g.attributes.position as THREE.BufferAttribute;
        if (!g.attributes.color) return;
        for (let k = 0; k < pos.count; k++)
          if (pos.getY(k) >= from && pos.getY(k) <= to)
            most = Math.max(most, Math.abs(pos.getZ(k)));
      });
      return most;
    };
    // Along the arms: exactly the width over the lumps, never more.
    expect(depth(1.5, 4.5)).toBeLessThanOrEqual(R + 1e-9);
    expect(depth(1.5, 4.5)).toBeGreaterThan(0.97 * R);
    expect(depth(-0.1, 0.1)).toBeLessThan(0.7 * R);
    kit.dispose();
  });

  it('the chromosome’s names end on it, not in the gap, and the zoom ring and the ruler are in front of it', () => {
    const { kit } = testKit('medium');
    const i = LEVELS.indexOf('chromosome');
    const sc = buildZoomScene(kit, { level: i, barText: 'bar', names: NAMES });
    const anchors = (sc.state?.() as { anchors: Record<string, [number, number, number]> }).anchors;
    kit.scene.updateMatrixWorld(true);
    const solids: THREE.Mesh[] = [];
    const over: THREE.Mesh[] = [];
    kit.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mesh = o as THREE.Mesh;
      ((mesh.material as THREE.Material).depthTest ? solids : over).push(mesh);
    });
    // Seen as the view opens: the first thing behind the dot is the part it names.
    const view = new THREE.Vector3(...DEFAULT_VIEW).normalize();
    const seen = (part: string) => {
      const at = new THREE.Vector3(...(anchors[part] ?? [9, 9, 9]));
      const from = at.clone().addScaledVector(view, 50);
      const hit = new THREE.Raycaster(from, view.clone().negate()).intersectObjects(solids)[0];
      return { at, hit: hit?.point ?? new THREE.Vector3(9, 9, 9) };
    };
    const sister = seen('chromatid');
    expect(sister.hit.distanceTo(sister.at)).toBeLessThan(0.3);
    const joint = seen('centromere');
    expect(joint.hit.distanceTo(joint.at)).toBeLessThan(0.6);
    // In front of everything: the ring, and the ruler's rod with its two end ticks.
    expect(over.map((o) => o.geometry.type).sort()).toEqual([
      ...Array<string>(3).fill('CylinderGeometry'),
      'TorusGeometry',
    ]);
    expect(Math.min(...over.map((o) => o.renderOrder))).toBeGreaterThan(
      Math.max(...solids.map((o) => o.renderOrder)),
    );
    kit.dispose();
  });

  it('the helix names point at a strand and at the middle of a base pair (3D)', () => {
    const { kit, track, start } = testKit('medium');
    const i = LEVELS.indexOf('dna');
    const sc = buildZoomScene(kit, { level: i, barText: 'bar', names: NAMES });
    const { unitNm: u } = levelInfo(i);
    const anchors = (sc.state?.() as { anchors: Record<string, [number, number, number]> }).anchors;
    const x = (k: number) => (-HELIX_LENGTH_NM / 2 + k * RISE) / u;
    const [bx, by, bz] = anchors.backbone ?? [0, 0, 0];
    const k = Math.round((bx * u + HELIX_LENGTH_NM / 2) / RISE);
    // The coding strand's nucleotide k sits at angle k · TWIST around the axis.
    expect(bx).toBeCloseTo(x(k), 9);
    expect(by).toBeCloseTo((RADIUS * Math.cos(k * TWIST)) / u, 9);
    expect(bz).toBeCloseTo((RADIUS * Math.sin(k * TWIST)) / u, 9);
    // The base pair's name: on the axis, where the pair's two halves meet.
    const [rx, ry, rz] = anchors.basePair ?? [0, 0, 0];
    const j = Math.round((rx * u + HELIX_LENGTH_NM / 2) / RISE);
    expect(rx).toBeCloseTo(x(j), 9);
    expect([ry, rz]).toEqual([0, 0]);
    expectAllFreed(kit, track, start);
  });

  it('no names: none beside the picture; the scale bar keeps its own', () => {
    const { kit, track, start } = testKit('medium');
    expect(buildZoomScene(kit, { level: 0, barText: 'bar', names: null }).callouts).toBeUndefined();
    // CSS2D labels carry their page element.
    expect(kit.scene.children.filter((o) => 'element' in o)).toHaveLength(1);
    expectAllFreed(kit, track, start);
  });
});

/**
 * Draw calls and triangles of each level, measured on the CPU with `drawStats` (2026-12-25, the
 * cut-open cell and nucleus; no name labels — they are page elements, not draws): only the level on screen
 * exists. High draws rounder tubes and the histones' detailed blobs. The budget allows 5 %; a
 * bigger change must update this table on purpose.
 */
const BUDGET = {
  medium: {
    cell: { calls: 28, triangles: 56756 },
    nucleus: { calls: 9, triangles: 39568 },
    chromosome: { calls: 6, triangles: 24640 },
    fibre: { calls: 8, triangles: 22976 },
    nucleosome: { calls: 7, triangles: 43840 },
    dna: { calls: 6, triangles: 5728 },
  },
  high: {
    cell: { calls: 28, triangles: 120256 },
    nucleus: { calls: 9, triangles: 66800 },
    chromosome: { calls: 6, triangles: 61792 },
    fibre: { calls: 8, triangles: 30192 },
    nucleosome: { calls: 7, triangles: 140000 },
    dna: { calls: 6, triangles: 13248 },
  },
} as const;

describe('cell → DNA zoom drawing budget (CPU count, no GPU)', () => {
  it.each(['medium', 'high'] as const)(
    '%s tier: draw calls and triangles of each level',
    (tier) => {
      LEVELS.forEach((id, i) => {
        const { kit } = testKit(tier);
        buildZoomScene(kit, { level: i, barText: 'bar', names: null });
        const s = drawStats(kit.scene);
        kit.dispose();
        const b = BUDGET[tier][id];
        expect(s.calls, id).toBeLessThanOrEqual(b.calls);
        expect(s.triangles, id).toBeLessThanOrEqual(b.triangles * 1.05);
        expect(s.triangles, id).toBeGreaterThan(b.triangles * 0.95);
      });
    },
  );

  it('building any level takes under 150 ms', () => {
    LEVELS.forEach((id, i) => {
      // The best of three: what other programs take from the processor is not the scene's cost.
      const times = [1, 2, 3].map(() => {
        const { kit } = testKit('high');
        const t0 = performance.now();
        buildZoomScene(kit, { level: i, barText: 'bar', names: null });
        const took = performance.now() - t0;
        kit.dispose();
        return took;
      });
      expect(Math.min(...times), id).toBeLessThan(150);
    });
  });
});
