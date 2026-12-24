/** Tests only: where a bench scene's points and names fall on the stage of a 1366 × 768 window. */
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Bio3DScene, Vec3 } from '@/biology/view3d/kit';
import type { Rect } from '@/ui/three/labels';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  placeFrameMetrics,
} from '../view3d/placeTesting';

export function standingView(scene: Bio3DScene, dir: Vec3) {
  const { width, height } = NEWTON_STAGE_VIEWPORT;
  const { camera, fits, subjectHeightShare } = placeFrameMetrics(
    scene.bounds,
    dir,
    NEWTON_VIEW_INSETS,
    NEWTON_STAGE_VIEWPORT,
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
