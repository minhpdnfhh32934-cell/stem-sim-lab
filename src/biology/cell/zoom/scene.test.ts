import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawStats } from '@/ui/three/drawStats';
import { boxCovers } from '@/ui/three/labels';
import { SCREEN_RIGHT } from '../../view3d/sideAnchors';
import { expectAllFreed, placeCallouts, testKit } from '../../view3d/testing';
import { RADIUS, RISE, TWIST } from '../../central/dogma3d/bdna';
import { PART_NAME } from './card';
import { HELIX_LENGTH_NM, LEVELS, LEVEL_PARTS, levelInfo } from './levels';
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
    cell: { calls: 28, triangles: 60362 },
    nucleus: { calls: 9, triangles: 38320 },
    chromosome: { calls: 6, triangles: 4320 },
    fibre: { calls: 8, triangles: 22816 },
    nucleosome: { calls: 7, triangles: 43840 },
    dna: { calls: 6, triangles: 5728 },
  },
  high: {
    cell: { calls: 28, triangles: 119350 },
    nucleus: { calls: 9, triangles: 64928 },
    chromosome: { calls: 6, triangles: 5920 },
    fibre: { calls: 8, triangles: 30064 },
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
      const { kit } = testKit('high');
      const t0 = performance.now();
      buildZoomScene(kit, { level: i, barText: 'bar', names: null });
      expect(performance.now() - t0, id).toBeLessThan(150);
      kit.dispose();
    });
  });
});
