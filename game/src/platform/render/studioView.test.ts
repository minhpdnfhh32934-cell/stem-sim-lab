import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StudioView, type StudioDevice } from './studioView';

/** A device that draws nothing: the studio's frame steps still run. */
const device: StudioDevice = {
  autoClear: true,
  clearDepth: () => undefined,
  setScissorTest: () => undefined,
  setScissor: () => undefined,
  setViewport: () => undefined,
  getPixelRatio: () => 1,
  getDrawingBufferSize: (target) => target.set(800, 600),
  render: () => undefined,
};
const W = 800;
const H = 600;

let now = 0;

/** A timer-sized box in the studio. */
function studio() {
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const view = new StudioView();
  const geometry = new THREE.BoxGeometry(0.2, 0.1, 0.15);
  const material = new THREE.MeshStandardMaterial();
  view.show(new THREE.Mesh(geometry, material), null);
  view.own(geometry, material);
  view.setRect({ x: 0, y: 0, width: W, height: H });
  /** Frames at 60 Hz for `seconds`. */
  const frames = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      now += 1000 / 60;
      view.render(device, W, H);
    }
  };
  return { view, frames };
}

afterEach(() => vi.restoreAllMocks());

describe('the studio’s wheel zoom', () => {
  it('glides to each notch over a few frames instead of jumping, landing where one jump would', () => {
    const { view, frames } = studio();
    frames(0.1);
    const eye = (view as unknown as { view: { eye: number[] } }).view.eye;
    const far = Math.hypot(eye[0]!, eye[1]!, eye[2]!);
    view.zoom(120, 5, 5); // farther, about the backdrop plane through the centre
    expect(Math.hypot(eye[0]!, eye[1]!, eye[2]!)).toBe(far); // not yet moved
    frames(1 / 60);
    const first = Math.hypot(eye[0]!, eye[1]!, eye[2]!);
    expect(first).toBeGreaterThan(far);
    frames(2);
    const end = Math.hypot(eye[0]!, eye[1]!, eye[2]!);
    expect(first).toBeLessThan(end);
    const k = (view as unknown as { zoomLeft: number }).zoomLeft;
    expect(k).toBe(0);
    view.dispose();
  });
});

/**
 * How much of a rectangle's free area (its width and height less `insets` and EDGE_PX, centred on
 * what is left) the box `min`…`max` of `object`'s frame takes on the screen now: [across, up], and
 * whether it is all inside.
 */
function fillOf(
  view: StudioView,
  object: THREE.Object3D,
  min: THREE.Vector3,
  max: THREE.Vector3,
  rect: { width: number; height: number; insets?: { top: number; bottom: number } },
): { across: number; up: number; inside: boolean } {
  const camera = (view as unknown as { camera: THREE.PerspectiveCamera }).camera;
  object.updateMatrixWorld(true);
  const top = (rect.insets?.top ?? 0) + 10;
  const bottom = (rect.insets?.bottom ?? 0) + 10;
  const left = 10;
  const freeW = rect.width - 2 * left;
  const freeH = rect.height - top - bottom;
  const cx = left + freeW / 2;
  const cy = top + freeH / 2;
  let across = 0;
  let up = 0;
  let inside = true;
  const p = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
    p.applyMatrix4(object.matrixWorld).project(camera);
    const x = ((p.x + 1) / 2) * rect.width;
    const y = ((1 - p.y) / 2) * rect.height;
    across = Math.max(across, Math.abs(x - cx) / (freeW / 2));
    up = Math.max(up, Math.abs(y - cy) / (freeH / 2));
    if (x < left || x > rect.width - left || y < top || y > rect.height - bottom) inside = false;
  }
  return { across, up, inside };
}

describe('the studio’s first framing (Phase N9: aspect and chrome)', () => {
  const rects = [
    { width: 839, height: 612, insets: { top: 0, right: 0, bottom: 52, left: 0 } }, // desktop
    { width: 356, height: 475, insets: { top: 0, right: 0, bottom: 64, left: 0 } }, // phone upright
    { width: 510, height: 282, insets: { top: 0, right: 0, bottom: 44, left: 0 } }, // phone sideways
  ];

  it('fills 85% of the free area by its tighter side, all inside, on a desktop and a phone', () => {
    for (const rect of rects) {
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const view = new StudioView();
      const geometry = new THREE.BoxGeometry(0.2, 0.1, 0.15);
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
      view.show(mesh, null);
      view.setRect({ x: 0, y: 0, ...rect });
      view.render(device, rect.width, rect.height);
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      const fill = fillOf(view, mesh, min, max, rect);
      expect(fill.inside, `${rect.width}×${rect.height}`).toBe(true);
      expect(Math.max(fill.across, fill.up), `${rect.width}×${rect.height}`).toBeCloseTo(0.85, 3);
      view.dispose();
    }
  });

  it('keeps the same framing when the window is placed only after the model is shown', () => {
    const { view, frames } = studio();
    frames(0.1);
    const eye = (view as unknown as { view: { eye: number[] } }).view.eye;
    const before = Math.hypot(eye[0]!, eye[1]!, eye[2]!);
    // An upright phone's box: narrower, so the model is framed farther (its width the tight side).
    view.setRect({ x: 0, y: 0, width: 300, height: 600 });
    frames(0.1);
    expect(Math.hypot(eye[0]!, eye[1]!, eye[2]!)).toBeGreaterThan(before * 1.5);
    view.dispose();
  });
});
