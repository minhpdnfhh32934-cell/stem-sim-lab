/**
 * Test helpers for scenes laid out as a stage (imported by tests only): the opening camera, where a
 * point falls on the screen, what a scene costs to draw, and whether every moving part is finite.
 */
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { expect } from 'vitest';
import { VIEW_FOV } from '@/ui/three/camera';
import { fitPointsDistance, viewWindow, type Insets } from '@/ui/three/frame';
import type { Bio3DScene } from '../kit';

type Vec3 = [number, number, number];
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The camera `Bio3DCanvas` opens with on a stage of this size, its controls and caption included. */
export function openingStage(sc: Bio3DScene, dir: Vec3, width = 808, height = 620) {
  const room: Insets = { top: 60, right: 0, bottom: 112, left: 0 };
  const { center, points = [] } = sc.bounds;
  const cam = new THREE.PerspectiveCamera(VIEW_FOV, width / height, 0.1, 400);
  const win = viewWindow(width, height, room);
  cam.position
    .set(...dir)
    .normalize()
    .multiplyScalar(fitPointsDistance(points, center, dir, VIEW_FOV, width, height, room))
    .add(new THREE.Vector3(...center));
  cam.lookAt(...center);
  cam.setViewOffset(win.fullWidth, win.fullHeight, win.x, win.y, win.width, win.height);
  cam.updateMatrixWorld();
  const at = (p: THREE.Vector3): { x: number; y: number } => {
    const q = p.clone().project(cam);
    return { x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * height };
  };
  /** The names shown now, as wide as the page draws them (13 px, 600; its lines are kept). */
  const names = () => {
    const out: (Box & { text: string })[] = [];
    sc.kit.scene.updateMatrixWorld();
    sc.kit.scene.traverseVisible((o) => {
      if (!(o instanceof CSS2DObject)) return;
      const text = o.element.textContent;
      const lines = text.split('\n');
      // A name on a chip has its padding; a value or a heading stands without one.
      const chip = o.element.className.includes('three-label') ? 16 : 0;
      const w = Math.max(...lines.map((l) => l.length)) * 6 + chip;
      const h = 22 + 17 * (lines.length - 1);
      const { x, y } = at(o.getWorldPosition(new THREE.Vector3()));
      const top = y - h * o.center.y;
      out.push({ text, left: x - w / 2, right: x + w / 2, top, bottom: top + h });
    });
    return out;
  };
  return { at, names, width, height };
}

export const overlap = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Draw calls and triangles of one picture without shadows or post-processing. */
export function drawCost(sc: Bio3DScene): { calls: number; triangles: number } {
  let calls = 0;
  let triangles = 0;
  sc.kit.scene.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry;
    const n = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    calls++;
    triangles += n * (o instanceof THREE.InstancedMesh ? o.count : 1);
  });
  return { calls, triangles };
}

/** Every matrix and every vertex of the picture is a number. */
export function expectFinite(sc: Bio3DScene): void {
  sc.kit.scene.updateMatrixWorld(true);
  const bad: string[] = [];
  const ok = (a: ArrayLike<number>) => {
    for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false;
    return true;
  };
  sc.kit.scene.traverse((o) => {
    if (!ok(o.matrixWorld.elements)) bad.push(`${o.name} matrix`);
    if (o instanceof THREE.InstancedMesh && !ok(o.instanceMatrix.array))
      bad.push(`${o.name} copies`);
    if (o instanceof THREE.Mesh) {
      const g = o.geometry as THREE.BufferGeometry;
      if (!ok(g.getAttribute('position').array)) bad.push(`${o.name} shape`);
    }
  });
  expect(bad).toEqual([]);
}
