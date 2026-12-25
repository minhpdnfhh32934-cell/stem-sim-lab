/**
 * Tests only: where a bench scene's points and names fall on the stage of a 1366 × 768 window, and
 * what has sunk into the bench.
 */
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Bio3DScene, Vec3 } from '@/biology/view3d/kit';
import type { Rect } from '@/ui/three/labels';
import { STAGE } from '../gas/openingView';
import { NEWTON_VIEW_INSETS, PLACE_VIEWPORT, placeFrameMetrics } from '../view3d/placeTesting';

/** The same row of chips and compact caption as in the lessons on Newton's laws, on this stage. */
const VIEWPORT = { ...STAGE, fov: PLACE_VIEWPORT.fov };

export function standingView(scene: Bio3DScene, dir: Vec3) {
  const { width, height } = VIEWPORT;
  const { camera, fits, subjectHeightShare } = placeFrameMetrics(
    scene.bounds,
    dir,
    NEWTON_VIEW_INSETS,
    VIEWPORT,
  );
  const px = (...p: Vec3) => {
    const q = new THREE.Vector3(...p).project(camera);
    return { x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * height };
  };
  /** The shown names with their boxes, about as large as the page draws them. */
  const names = () => {
    const out: [string, Rect][] = [];
    scene.kit.scene.traverseVisible((o) => {
      if (!(o instanceof CSS2DObject) || !o.element.textContent) return;
      const text = o.element.textContent;
      const at = px(...o.position.toArray());
      const [w, h] = [text.length * 7.3 + 18, 24];
      const [left, top] = [at.x - o.center.x * w, at.y - o.center.y * h];
      out.push([text, { left, top, right: left + w, bottom: top + h }]);
    });
    return out;
  };
  return { px, names, fits, subjectHeightShare };
}

/** How far the parts standing on the bench (top at `y`) reach into it at most (m): must be 0. */
export function sunkInto(scene: Bio3DScene, y: number): number {
  let deepest = 0;
  scene.kit.scene.updateMatrixWorld(true);
  scene.kit.scene.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
    const depth = y - new THREE.Box3().setFromObject(o, true).min.y;
    // Deeper than a lead could sag: the bench itself.
    if (depth < 0.015) deepest = Math.max(deepest, depth);
  });
  return deepest;
}
