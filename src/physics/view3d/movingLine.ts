/**
 * A polyline that a moving view rewrites every frame (a pendulum's string, a spring's coil, a
 * planet's radius vector), 2 px wide like the fixed lines: the points are written in place into
 * one buffer, nothing is allocated per frame (a 1 px WebGL line is hard to see).
 */
import type * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { SceneKit } from '@/biology/view3d/kit';
import { LAYER } from '@/ui/three/layers';

/** Width of a moving line (CSS px). */
export const MOVING_LINE_PX = 2;

export interface MovingLine {
  line: LineSegments2;
  /** Sets point i (0 … points − 1) of the polyline. */
  set(i: number, x: number, y: number, z: number): void;
  /** Sends the points set since the last call to the GPU. */
  commit(): void;
}

export function addMovingLine(
  kit: SceneKit,
  points: number,
  color: string,
  o: { opacity?: number; name?: string } = {},
): MovingLine {
  const n = Math.max(2, points);
  // Segment k runs from point k to point k + 1: [x, y, z, x, y, z] per segment.
  const seg = new Float32Array((n - 1) * 6);
  const geo = kit.geometry(new LineSegmentsGeometry().setPositions(seg));
  const opacity = o.opacity ?? 1;
  const mat = kit.own(
    new LineMaterial({ color, linewidth: MOVING_LINE_PX, transparent: opacity < 1, opacity }),
  );
  const line = new LineSegments2(geo, mat);
  // The points move every frame and the bounds are not recomputed: never cull the line.
  line.frustumCulled = false;
  line.userData.layer = LAYER.FX; // as the fixed lines (arrow.ts)
  if (o.name) line.name = o.name;
  kit.scene.add(line);
  const data = (geo.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute).data;
  return {
    line,
    set(i, x, y, z) {
      if (i > 0 && i < n) {
        const k = (i - 1) * 6 + 3;
        seg[k] = x;
        seg[k + 1] = y;
        seg[k + 2] = z;
      }
      if (i >= 0 && i < n - 1) {
        const k = i * 6;
        seg[k] = x;
        seg[k + 1] = y;
        seg[k + 2] = z;
      }
    },
    commit() {
      data.needsUpdate = true;
    },
  };
}
