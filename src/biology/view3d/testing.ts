/**
 * Test helpers for the biology 3D scenes (imported by tests only): a scene kit with theme
 * colours stubbed, and a check that a scene freed every geometry and material it created.
 */
import * as THREE from 'three';
import { expect, vi } from 'vitest';
import type { QualityTier } from '@/perf/tiers';
import { VIEW_FOV } from '@/ui/three/camera';
import {
  addInsets,
  DEFAULT_VIEW,
  fitPointsDistance,
  fitSphereDistance,
  viewWindow,
  type Insets,
} from '@/ui/three/frame';
import { screenRect, type Hull } from '@/ui/three/labelLayer';
import {
  LABEL_EDGE,
  layoutLabels,
  type LabelAnchor,
  type PlacedLabel,
  type Rect,
} from '@/ui/three/labels';
import { SceneKit, type Bio3DScene } from './kit';

type Vec3 = [number, number, number];

/** three.js numbers every material (`Material.id`, documented, missing from @types/three). */
const materialId = (m: unknown) => (m as THREE.Material & { readonly id: number }).id;

/** Ids the next BufferGeometry / Material will get (three.js numbers both in order). */
function nextIds() {
  return { geometry: new THREE.BufferGeometry().id, material: materialId(new THREE.Material()) };
}

export interface Tracking {
  geometries: () => Set<number>;
  materials: () => Set<number>;
}

export function testKit(
  tier: QualityTier = 'medium',
  maxParticles = 4000,
  token: (name: string) => string = () => '#808080',
) {
  const geo = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose');
  const mat = vi.spyOn(THREE.Material.prototype, 'dispose');
  const track: Tracking = {
    geometries: () => new Set(geo.mock.contexts.map((g) => (g as THREE.BufferGeometry).id)),
    materials: () => new Set(mat.mock.contexts.map(materialId)),
  };
  const start = nextIds();
  const kit = new SceneKit({
    tier,
    segments: tier === 'high' ? 24 : tier === 'medium' ? 16 : 8,
    maxParticles,
    token,
  });
  return { kit, track, start };
}

/** Disposes the kit and checks that everything created since `start` was freed. */
export function expectAllFreed(
  kit: SceneKit,
  track: Tracking,
  start: { geometry: number; material: number },
): void {
  const end = nextIds();
  kit.dispose();
  const between = (a: number, b: number) => Array.from({ length: b - a - 1 }, (_, k) => a + 1 + k);
  const geos = between(start.geometry, end.geometry);
  const mats = between(start.material, end.material);
  const freedGeo = track.geometries();
  const freedMat = track.materials();
  expect(
    geos.filter((id) => !freedGeo.has(id)),
    'geometries not freed',
  ).toEqual([]);
  expect(
    mats.filter((id) => !freedMat.has(id)),
    'materials not freed',
  ).toEqual([]);
  expect(kit.scene.children).toHaveLength(0);
  vi.restoreAllMocks();
}

/** A name on the stage, about as wide as the page draws it (13 px, 600). */
const boxOf = (text: string) => ({ w: Math.round(text.length * 7.3) + 18, h: 24 });

/**
 * Where `Bio3DCanvas` puts a scene's name callouts at its opening view (its camera fit about the
 * scene's centre and the page's label layout): the boxes, and the screen boxes they keep clear of.
 */
export function placeCallouts(
  sc: Bio3DScene,
  texts: Readonly<Record<string, string>>,
  o: { dir?: Vec3; width?: number; height?: number; insets?: Insets; cap?: number } = {},
): { placed: (PlacedLabel & { w: number; h: number })[]; avoid: Rect[]; width: number } {
  const width = o.width ?? 808;
  const height = o.height ?? 692;
  const hud = o.insets ?? { top: 60, right: 0, bottom: 52, left: 0 };
  const dir = o.dir ?? DEFAULT_VIEW;
  const b = sc.bounds;
  const room = addInsets(hud, b.labelInsets);
  const dist = b.points?.length
    ? Math.max(
        b.radius * 0.6,
        fitPointsDistance(b.points, b.center, dir, VIEW_FOV, width, height, room),
      )
    : fitSphereDistance(b.radius, VIEW_FOV, width, height, room);
  const cam = new THREE.PerspectiveCamera(VIEW_FOV, width / height, dist / 400, dist * 20);
  const win = viewWindow(width, height, room);
  cam.position
    .set(...dir)
    .normalize()
    .multiplyScalar(dist)
    .add(new THREE.Vector3(...b.center));
  cam.lookAt(...b.center);
  cam.setViewOffset(win.fullWidth, win.fullHeight, win.x, win.y, win.width, win.height);
  cam.updateMatrixWorld();
  const anchors: LabelAnchor[] = (sc.callouts?.(cam) ?? []).flatMap((c) => {
    const text = texts[c.id];
    const r = screenRect([c.point], cam, width, height);
    return text && r ? [{ id: c.id, x: r.left, y: r.top, visible: true, ...boxOf(text) }] : [];
  });
  const hulls = sc.calloutObstacles?.(undefined) ?? {};
  const rects = (list: readonly Hull[] | undefined) =>
    (list ?? []).flatMap((h) => screenRect(h, cam, width, height) ?? []);
  const avoid = rects(hulls.avoid);
  const safe = {
    left: hud.left,
    top: hud.top,
    right: width - hud.right,
    bottom: height - hud.bottom,
  };
  const placed = layoutLabels(anchors, safe, {
    cap: o.cap ?? 10,
    avoid,
    regions: rects(hulls.regions),
    edge: LABEL_EDGE,
  }).map((p) => ({ ...p, ...boxOf(texts[p.id] ?? '') }));
  return { placed, avoid, width };
}
