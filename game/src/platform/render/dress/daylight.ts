import * as THREE from 'three';
import type { DressPart } from './frame';

/** How much lighter a room's paint is than its colour, and how much a window's light adds. */
const LIGHT = 1.3;
const SKYLIGHT = 3;

/**
 * A room's dressing with its light worked into the colours of its paint: all of it a little lighter,
 * and from each pane (a box of 24 corners) as much more as it fills of what a spot sees, by the
 * facing of both. No light of its own is drawn, and nothing else in the room gets any.
 */
export function daylit(parts: DressPart[]): DressPart[] {
  const panes = parts.find((p) => p.finish === 'outside-sky')?.geometry;
  const paint = parts.find((p) => p.finish === 'paint')?.geometry;
  if (!paint) return parts;
  const windows: { at: THREE.Vector3; out: THREE.Vector3; area: number }[] = [];
  const corners = panes?.getAttribute('position');
  for (let i = 0; corners && i < corners.count; i += 24) {
    const box = new THREE.Box3();
    for (let k = i; k < i + 24; k++) {
      box.expandByPoint(new THREE.Vector3().fromBufferAttribute(corners, k));
    }
    const size = box.getSize(new THREE.Vector3());
    const out = size.x < size.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    windows.push({
      at: box.getCenter(new THREE.Vector3()),
      out,
      area: size.y * Math.max(size.x, size.z),
    });
  }
  const [position, normal, color] = ['position', 'normal', 'color'].map((name) =>
    paint.getAttribute(name),
  ) as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute];
  const [p, n, way] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < color.count; i++) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i);
    let sky = 0;
    for (const { at, out, area } of windows) {
      const far = way.subVectors(at, p).lengthSq();
      way.normalize();
      sky += (area * Math.max(0, n.dot(way)) * Math.abs(out.dot(way))) / (Math.PI * far + area);
    }
    const k = SKYLIGHT * sky;
    color.setXYZ(
      i,
      color.getX(i) * (LIGHT + 0.94 * k),
      color.getY(i) * (LIGHT + k),
      color.getZ(i) * (LIGHT + 1.05 * k),
    );
  }
  return parts;
}
