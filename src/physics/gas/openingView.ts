/**
 * Tests only: where a 3D scene's points and names fall on the stage at its opening view (the lesson
 * window at 1366 × 768 with the time bar and the bottom panel open: 808 × 427 px of stage, a row of
 * chips above, the caption below).
 */
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Bio3DScene } from '@/biology/view3d/kit';
import { VIEW_FOV } from '@/ui/three/camera';
import { addInsets, fitPoints, fitSphereDistance, fitStanding, viewWindow } from '@/ui/three/frame';
import type { Rect } from '@/ui/three/labels';

type Vec3 = [number, number, number];

export const STAGE = { width: 808, height: 427 };
export const HUD = { top: 95, right: 0, bottom: 72, left: 0 };
/** What lies over the stage: the lesson's title and time, the 3D / 2D switch, the caption. */
export const CONTROLS: Rect[] = [
  { left: 511, top: 13, right: 796, bottom: 43 },
  { left: 658, top: 61, right: 792, bottom: 105 },
  { left: 16, top: 375, right: 302, bottom: 415 },
];

/** `hud`: the room the controls take, for a lesson without the row of chips; `stage`: its size. */
export function openingView({ kit, bounds: b }: Bio3DScene, dir: Vec3, hud = HUD, stage = STAGE) {
  const { width, height } = stage;
  const room = addInsets(hud, b.labelInsets);
  const { points = [], center, fitEye, fitMargin, lookDown } = b;
  const free = () => ({
    back: dir,
    ...(points.length
      ? fitPoints(points, center, dir, VIEW_FOV, width, height, room, fitMargin)
      : { target: center, distance: fitSphereDistance(b.radius, VIEW_FOV, width, height, room) }),
  });
  // A bench is looked at by someone who stands before it (as `Bio3DCanvas` frames it).
  const fit =
    fitEye === undefined
      ? free()
      : fitStanding(
          points,
          center,
          dir,
          fitEye,
          VIEW_FOV,
          width,
          height,
          room,
          fitMargin,
          lookDown,
        );
  const cam = new THREE.PerspectiveCamera(VIEW_FOV, width / height, 0.01, 1000);
  const target = new THREE.Vector3(...fit.target);
  cam.position
    .set(...fit.back)
    .normalize()
    .multiplyScalar(fit.distance)
    .add(target);
  cam.lookAt(target);
  const w = viewWindow(width, height, room);
  cam.setViewOffset(w.fullWidth, w.fullHeight, w.x, w.y, w.width, w.height);
  cam.updateMatrixWorld();
  const px = (p: THREE.Vector3) => {
    const q = p.clone().project(cam);
    return { x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * height };
  };
  return {
    camera: cam,
    px: (x: number, y: number, z: number) => px(new THREE.Vector3(x, y, z)),
    /**
     * The shown names with their boxes, about as large as the page draws them (`project`: through
     * another camera than the plain stage's).
     */
    names(project = px): [string, Rect][] {
      const out: [string, Rect][] = [];
      kit.scene.updateMatrixWorld();
      kit.scene.traverseVisible((o) => {
        if (!(o instanceof CSS2DObject)) return;
        const text = o.element.textContent;
        if (!text) return;
        const pill = o.element.classList.contains('three-label');
        const at = project(o.getWorldPosition(new THREE.Vector3()));
        const size = pill
          ? { w: text.length * 7.3 + 18, h: 24 }
          : { w: text.length * 6.6 + 8, h: 18 };
        const left = at.x - o.center.x * size.w;
        const top = at.y - o.center.y * size.h;
        out.push([text, { left, top, right: left + size.w, bottom: top + size.h }]);
      });
      return out;
    },
  };
}

/** True when the straight line between two points of the stage passes through `r`. */
export function crosses(a: { x: number; y: number }, b: { x: number; y: number }, r: Rect) {
  for (let i = 0; i <= 100; i++) {
    const x = a.x + ((b.x - a.x) * i) / 100;
    const y = a.y + ((b.y - a.y) * i) / 100;
    if (x > r.left && x < r.right && y > r.top && y < r.bottom) return true;
  }
  return false;
}
export const overlap = (a: Rect, b: Rect) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
