/** A real place for tests: pictures without files (imported by tests only). */
import * as THREE from 'three';
import type { Place, PlaceId } from './place';
import type { Bio3DScene, Bounds, Vec3 } from '@/biology/view3d/kit';
import { fitStanding, pointsInView, viewWindow, type Insets } from '@/ui/three/frame';

export const PLACE_VIEWPORT = { width: 1366, height: 768, fov: 50 } as const;

/** A conservative safe area for the top row, corner controls and caption in Bio3DView. */
export const PLACE_VIEW_INSETS: Insets = { top: 56, right: 152, bottom: 88, left: 0 };

function frameCamera(bounds: Bounds, dir: Vec3, insets: Insets) {
  const points = bounds.points ?? [];
  const fit = fitStanding(
    points,
    bounds.center,
    dir,
    1.6,
    PLACE_VIEWPORT.fov,
    PLACE_VIEWPORT.width,
    PLACE_VIEWPORT.height,
    insets,
  );
  const win = viewWindow(PLACE_VIEWPORT.width, PLACE_VIEWPORT.height, insets);
  const camera = new THREE.PerspectiveCamera(
    PLACE_VIEWPORT.fov,
    win.fullWidth / win.fullHeight,
    0.01,
    1e4,
  );
  camera.setViewOffset(win.fullWidth, win.fullHeight, win.x, win.y, win.width, win.height);
  camera.position.set(...fit.target).addScaledVector(new THREE.Vector3(...fit.back), fit.distance);
  camera.lookAt(...fit.target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return { camera, fit };
}

function rectUnionShare(
  rects: readonly { left: number; top: number; right: number; bottom: number }[],
): number {
  const { width, height } = PLACE_VIEWPORT;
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
): { subjectHeightShare: number; fits: boolean; camera: THREE.PerspectiveCamera } {
  const points = bounds.points ?? [];
  const { camera, fit } = frameCamera(bounds, dir, insets);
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
      PLACE_VIEWPORT.fov,
      PLACE_VIEWPORT.width,
      PLACE_VIEWPORT.height,
      insets,
    ),
    camera,
  };
}

/**
 * Conservative screen boxes from the CSS font sizes and padding of three-label and chem-chip.
 * They deliberately overestimate glyph width, then union overlapping boxes at the 1366×768 view.
 */
export function placeLabelAreaShare(
  scene: Bio3DScene,
  dir: Vec3,
  chips: readonly string[],
): number {
  const { camera } = frameCamera(scene.bounds, dir, PLACE_VIEW_INSETS);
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
    const x = ((point.x + 1) / 2) * PLACE_VIEWPORT.width;
    const y = ((1 - point.y) / 2) * PLACE_VIEWPORT.height;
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
    if (x + w > PLACE_VIEWPORT.width - 160) {
      x = 16;
      y += h + 8;
    }
    rects.push({ left: x, top: y, right: x + w, bottom: y + h });
    x += w + 8;
  }
  return rectUnionShare(rects);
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
