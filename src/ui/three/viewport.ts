import * as THREE from 'three';
import { viewWindow, type Insets } from './frame';

export type HostViewportProjectionSource = {
  width(): number;
  height(): number;
  projectionFov(): number;
  currentInsets(): Insets;
};

/** Apply projection from the same live host inputs used by ThreeHost. */
export function applyHostViewportProjection(
  camera: THREE.PerspectiveCamera,
  host: HostViewportProjectionSource,
): void {
  applyViewportProjection(
    camera,
    host.width(),
    host.height(),
    host.projectionFov(),
    host.currentInsets(),
  );
}

/** Apply the same safe-area projection to the live renderer and its geometry tests. */
export function applyViewportProjection(
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  fov: number,
  insets: Insets,
): void {
  const win = viewWindow(width, height, insets);
  camera.fov = fov;
  camera.aspect = win.fullWidth / win.fullHeight;
  camera.setViewOffset(win.fullWidth, win.fullHeight, win.x, win.y, win.width, win.height);
  camera.updateProjectionMatrix();
}
