/** A real place for tests: pictures without files (imported by tests only). */
import * as THREE from 'three';
import type { Place, PlaceId } from './place';
import type { Bio3DScene, Bounds, Vec3 } from '@/biology/view3d/kit';
import { addInsets, fitStanding, NO_INSETS, pointsInView, type Insets } from '@/ui/three/frame';
import { measureInsets } from '@/ui/three/insets';
import { applyHostViewportProjection } from '@/ui/three/viewport';

export const PLACE_VIEWPORT = { width: 1366, height: 768, fov: 50 } as const;
export const THROW_STAGE_VIEWPORT = { width: 808, height: 425, fov: 50 } as const;
export const NEWTON_STAGE_VIEWPORT = { width: 808, height: 385, fov: 50 } as const;

export type PlaceViewport = { width: number; height: number; fov: number };

function testRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
  } as DOMRect;
}

type HudControl = { inset: 'top' | 'right' | 'bottom'; rect: DOMRect };

/** Measure the requested HUD controls with the function used by Bio3DCanvas. */
function placeHudInsets(viewport: PlaceViewport, controls: readonly HudControl[]): Insets {
  const hostRect = testRect(0, 0, viewport.width, viewport.height);
  const host = { getBoundingClientRect: () => hostRect } as HTMLElement;
  const hud = {
    querySelectorAll: () =>
      controls.map(({ inset, rect }) => ({
        dataset: { inset },
        getBoundingClientRect: () => rect,
      })),
  } as unknown as HTMLElement;
  return measureInsets(host, hud, NO_INSETS, viewport.width / viewport.height);
}

/** Insets measured with the same production function used by Bio3DCanvas. */
export const PLACE_VIEW_INSETS: Insets = placeHudInsets(THROW_STAGE_VIEWPORT, [
  { inset: 'top', rect: testRect(0, 0, THROW_STAGE_VIEWPORT.width, 48) },
  { inset: 'right', rect: testRect(626, 0, 182, THROW_STAGE_VIEWPORT.height) },
  { inset: 'bottom', rect: testRect(0, 327, THROW_STAGE_VIEWPORT.width, 98) },
]);
/** Insets measured for Newton's production 808×385 stage dimensions. */
export const NEWTON_VIEW_INSETS: Insets = placeHudInsets(NEWTON_STAGE_VIEWPORT, [
  // Dynamics3DView has at most one row of top chips, no info card. Its 3D/2D switch and reset
  // controls share a 40 px top row; the compact caption and toggle are 40 px tall.
  { inset: 'top', rect: testRect(16, 12, NEWTON_STAGE_VIEWPORT.width - 32, 40) },
  {
    inset: 'bottom',
    rect: testRect(16, NEWTON_STAGE_VIEWPORT.height - 52, NEWTON_STAGE_VIEWPORT.width - 32, 40),
  },
]);

function frameCamera(bounds: Bounds, dir: Vec3, insets: Insets, viewport: PlaceViewport) {
  const points = bounds.points ?? [];
  const frameInsets = addInsets(insets, bounds.labelInsets);
  const fit = fitStanding(
    points,
    bounds.center,
    dir,
    bounds.fitEye ?? 1.6,
    viewport.fov,
    viewport.width,
    viewport.height,
    frameInsets,
    bounds.fitMargin,
    bounds.lookDown,
  );
  const camera = new THREE.PerspectiveCamera(
    viewport.fov,
    viewport.width / viewport.height,
    0.01,
    1e4,
  );
  applyHostViewportProjection(camera, {
    width: () => viewport.width,
    height: () => viewport.height,
    projectionFov: () => viewport.fov,
    currentInsets: () => insets,
  });
  camera.position.set(...fit.target).addScaledVector(new THREE.Vector3(...fit.back), fit.distance);
  camera.lookAt(...fit.target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return { camera, fit };
}

function rectUnionShare(
  rects: readonly { left: number; top: number; right: number; bottom: number }[],
  viewport: PlaceViewport,
): number {
  const { width, height } = viewport;
  const clipped = rects
    .map((r) => ({
      left: Math.max(0, r.left),
      top: Math.max(0, r.top),
      right: Math.min(width, r.right),
      bottom: Math.min(height, r.bottom),
    }))
    .filter(
      (r) =>
        Number.isFinite(r.left) &&
        Number.isFinite(r.top) &&
        Number.isFinite(r.right) &&
        Number.isFinite(r.bottom) &&
        r.right > r.left &&
        r.bottom > r.top,
    );
  const xs = [...new Set(clipped.flatMap((r) => [r.left, r.right]))].sort((a, b) => a - b);
  let area = 0;
  for (let i = 1; i < xs.length; i++) {
    const left = xs[i - 1] ?? 0;
    const right = xs[i] ?? left;
    const ys = clipped
      .filter((r) => r.left < right && r.right > left)
      .map((r) => [r.top, r.bottom] as const)
      .sort((a, b) => a[0] - b[0]);
    let start: number | null = null;
    let end = 0;
    let covered = 0;
    for (const [top, bottom] of ys) {
      if (start === null) {
        start = top;
        end = bottom;
      } else if (top > end) {
        covered += end - start;
        start = top;
        end = bottom;
      } else end = Math.max(end, bottom);
    }
    if (start !== null) covered += end - start;
    area += (right - left) * covered;
  }
  return area / (width * height);
}

export function placeFrameMetrics(
  bounds: Bounds,
  dir: Vec3,
  insets: Insets = PLACE_VIEW_INSETS,
  viewport: PlaceViewport = PLACE_VIEWPORT,
): {
  subjectHeightShare: number;
  fits: boolean;
  camera: THREE.PerspectiveCamera;
  cameraDistance: number;
  cameraTarget: Vec3;
} {
  const points = bounds.points ?? [];
  const { camera, fit } = frameCamera(bounds, dir, insets, viewport);
  const ys = points.map((p) => new THREE.Vector3(...p).project(camera).y);
  return {
    subjectHeightShare: ys.length ? (Math.max(...ys) - Math.min(...ys)) / 2 : 0,
    fits: pointsInView(
      points,
      fit.target,
      [
        fit.target[0] + fit.back[0] * fit.distance,
        fit.target[1] + fit.back[1] * fit.distance,
        fit.target[2] + fit.back[2] * fit.distance,
      ],
      viewport.fov,
      viewport.width,
      viewport.height,
      insets,
    ),
    camera,
    cameraDistance: fit.distance,
    cameraTarget: fit.target,
  };
}

/** Pixel distance from the world's horizontal horizon ray to the floor at an x position. */
export function groundBelowHorizonPx(
  bounds: Bounds,
  dir: Vec3,
  x: number,
  insets: Insets,
  viewport: PlaceViewport,
): number {
  const { camera } = frameCamera(bounds, dir, insets, viewport);
  const horizon = camera.position
    .clone()
    .add(new THREE.Vector3(0, 0, -1000))
    .project(camera);
  const floor = new THREE.Vector3(x, 0, 0).project(camera);
  const horizonY = ((1 - horizon.y) * viewport.height) / 2;
  const floorY = ((1 - floor.y) * viewport.height) / 2;
  return floorY - horizonY;
}

/**
 * Conservative screen boxes from the CSS font sizes and padding of three-label and chem-chip.
 * They deliberately overestimate glyph width, then union overlapping boxes at the 1366×768 view.
 */
export function placeLabelAreaShare(
  scene: Bio3DScene,
  dir: Vec3,
  chips: readonly string[],
  viewport: PlaceViewport = PLACE_VIEWPORT,
  insets: Insets = PLACE_VIEW_INSETS,
): number {
  const { camera } = frameCamera(scene.bounds, dir, insets, viewport);
  const rects: { left: number; top: number; right: number; bottom: number }[] = [];
  scene.kit.scene.updateMatrixWorld(true);
  scene.kit.scene.traverse((object) => {
    const label = object as THREE.Object3D & { element?: HTMLElement; center?: THREE.Vector2 };
    if (!label.element || !label.visible) return;
    const point = label.getWorldPosition(new THREE.Vector3()).project(camera);
    if (
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      !Number.isFinite(point.z) ||
      point.z < -1 ||
      point.z > 1
    )
      return;
    const text = label.element.textContent;
    const tag = label.element.classList.contains('three-tag');
    const w = text.length * 9 + (tag ? 8 : 18);
    const h = tag ? 18 : 26;
    const x = ((point.x + 1) / 2) * viewport.width;
    const y = ((1 - point.y) / 2) * viewport.height;
    rects.push({
      left: x - w * (label.center?.x ?? 0.5),
      top: y - h * (label.center?.y ?? 0.5),
      right: x + w * (1 - (label.center?.x ?? 0.5)),
      bottom: y + h * (1 - (label.center?.y ?? 0.5)),
    });
  });
  let x = 16;
  let y = 16;
  for (const text of chips) {
    const w = text.length * 9 + 22;
    const h = 30;
    if (x + w > viewport.width - 160) {
      x = 16;
      y += h + 8;
    }
    rects.push({ left: x, top: y, right: x + w, bottom: y + h });
    x += w + 8;
  }
  return rectUnionShare(rects, viewport);
}

/** Label collisions at the exact viewport and inset sizes used by a place scene. */
export function placeLabelOverlaps(
  scene: Bio3DScene,
  dir: Vec3,
  viewport: PlaceViewport = PLACE_VIEWPORT,
  insets: Insets = PLACE_VIEW_INSETS,
): [string, string][] {
  const { camera } = frameCamera(scene.bounds, dir, insets, viewport);
  const labels: { name: string; left: number; top: number; right: number; bottom: number }[] = [];
  const world = new THREE.Vector3();
  scene.kit.scene.updateMatrixWorld(true);
  scene.kit.scene.traverse((object) => {
    const label = object as THREE.Object3D & { element?: HTMLElement; center?: THREE.Vector2 };
    if (!label.element || !label.visible) return;
    const point = label.getWorldPosition(world).project(camera);
    if (
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      !Number.isFinite(point.z) ||
      point.z < -1 ||
      point.z > 1
    )
      return;
    const text = label.element.textContent;
    const tag = label.element.classList.contains('three-tag');
    const width = text.length * 9 + (tag ? 8 : 18);
    const height = tag ? 18 : 26;
    const x = ((point.x + 1) / 2) * viewport.width;
    const y = ((1 - point.y) / 2) * viewport.height;
    const centerX = label.center?.x ?? 0.5;
    const centerY = label.center?.y ?? 0.5;
    labels.push({
      name: label.name || text,
      left: x - width * centerX,
      top: y - height * centerY,
      right: x + width * (1 - centerX),
      bottom: y + height * (1 - centerY),
    });
  });
  const overlaps: [string, string][] = [];
  for (let i = 0; i < labels.length; i++) {
    const a = labels[i];
    if (!a) continue;
    for (let j = i + 1; j < labels.length; j++) {
      const b = labels[j];
      if (!b) continue;
      if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
        overlaps.push([a.name, b.name]);
    }
  }
  return overlaps;
}

export function testPlace(id: PlaceId, skyResolution: '4k' | '8k' = '4k'): Place {
  const t = () => new THREE.Texture();
  return {
    id,
    sky: t(),
    skyResolution,
    skyListeners: new Set(),
    light: t(),
    detail: t(),
    things: id === 'workshop' ? { wood: t(), arm: t(), 'arm-normal': t() } : {},
  };
}

/** What a lesson in a place may cost at Medium (#454): draw calls without shadows, triangles. */
export const PLACE_BUDGET = { calls: 40, triangles: 30_000 };

/** Meshes a sphere falling straight down from `bottomY` at (x, 0) would pass through: must be none. */
export function fallPathHits(scene: THREE.Scene, x: number, radius: number, bottomY: number) {
  scene.updateMatrixWorld(true);
  const meshes: THREE.Object3D[] = [];
  scene.traverseVisible((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });
  const ray = new THREE.Raycaster();
  ray.far = bottomY - 0.01;
  const names = new Set<string>();
  for (let i = 0; i < 25; i += 1) {
    const r = i === 0 ? 0 : i < 9 ? radius * 0.5 : radius * 0.98;
    const a = ((i % 8) * Math.PI) / 4 + (i > 16 ? Math.PI / 8 : 0);
    ray.set(
      new THREE.Vector3(x + r * Math.cos(a), bottomY - 0.001, r * Math.sin(a)),
      new THREE.Vector3(0, -1, 0),
    );
    for (const hit of ray.intersectObjects(meshes, false))
      names.add(hit.object.name || hit.object.type);
  }
  return [...names];
}

/** Is the point inside one of the fixed boxes (`Parts`) of the scene? The lattice tower is left out. */
export function insideFixedPart(scene: THREE.Scene, x: number, y: number, z: number): boolean {
  scene.updateMatrixWorld(true);
  const m = new THREE.Matrix4();
  return scene.children.some((mesh) => {
    if (!(mesh instanceof THREE.InstancedMesh) || !(mesh.geometry instanceof THREE.BoxGeometry))
      return false;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, m);
      const p = new THREE.Vector3(x, y, z).applyMatrix4(m.premultiply(mesh.matrixWorld).invert());
      if (Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) <= 0.5) return true;
    }
    return false;
  });
}
