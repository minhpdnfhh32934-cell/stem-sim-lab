/**
 * Illustrative shapes of the lac operon's proteins and sugars, built from the kit's lumpy blob
 * (`proteinBlob`): the repressor as two mirrored halves, each with an arm that reaches round the
 * DNA; one shape per enzyme, so colour is not the only way to tell them apart; lactose and
 * allolactose as two sugar rings joined in two ways. Not real structures or sizes (the caption
 * says so); no count or value comes from here.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SceneKit, Vec3 } from '../../view3d/kit';
import { fbm3 } from '../../view3d/noise';
import { bakeCavity, proteinBlob } from '../../view3d/proteinBlob';

interface Lump {
  at: Vec3;
  r: Vec3;
}

/** Several blobs grown into one body (made once per scene). */
function lumps(kit: SceneKit, key: string, list: readonly Lump[]): THREE.BufferGeometry {
  return kit.shared(`operon-${key}`, () => {
    // A lump is small on screen: one tier coarser than a protein that stands alone.
    const parts = list.map(({ at, r }, i) =>
      proteinBlob(kit.tier === 'high' ? 'medium' : 'low', { seed: 41 + 7 * i })
        .scale(...r)
        .translate(...at),
    );
    const merged = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    merged.computeBoundingSphere();
    return merged;
  });
}

/** Height of the hinge that joins the repressor's halves above the DNA's axis. */
export const HINGE_Y = 3.1;

/** The arm's line round the DNA: angle (degrees, 0 on top, + towards the viewer), radius, thickness. */
const ARM: readonly (readonly [number, number, number])[] = [
  [-118, 1.42, 0.24],
  [-108, 1.46, 0.42],
  [-88, 1.52, 0.5],
  [-52, 1.62, 0.5],
  [-18, 1.8, 0.6],
  [12, 1.82, 0.62],
  [44, 1.66, 0.54],
  [74, 1.56, 0.52],
  [102, 1.5, 0.52],
  [122, 1.45, 0.42],
  [132, 1.42, 0.24],
];

/**
 * The right half of the repressor, hanging from the hinge (its origin): a head and one arm that
 * reaches round the DNA, front and back; the left half mirrors it.
 */
export const repressorHalf = (kit: SceneKit): THREE.BufferGeometry =>
  kit.shared('operon-repressor-half', () => {
    const high = kit.tier === 'high';
    const line = new THREE.CatmullRomCurve3(
      ARM.map(([deg, r]) => {
        const a = (deg * Math.PI) / 180;
        // The fingertips lean in towards each other.
        const x = 0.7 - 0.14 * Math.abs(Math.sin(a));
        return new THREE.Vector3(x, r * Math.cos(a) - HINGE_Y, r * Math.sin(a));
      }),
    );
    const rings = high ? 56 : 30;
    const sides = high ? 20 : 12;
    const tube = new THREE.TubeGeometry(line, rings, 1, sides, false);
    const pos = tube.getAttribute('position');
    const v = new THREE.Vector3();
    const centre = new THREE.Vector3();
    for (let i = 0; i <= rings; i++) {
      line.getPointAt(i / rings, centre);
      // Thickness along the line, its ends rounded off, with a protein's uneven surface.
      const k = line.getUtoTmapping(i / rings, 0) * (ARM.length - 1);
      const j = Math.min(ARM.length - 2, Math.floor(k));
      const r = (ARM[j]?.[2] ?? 0) + ((ARM[j + 1]?.[2] ?? 0) - (ARM[j]?.[2] ?? 0)) * (k - j);
      const tip = i === 0 || i === rings ? 0.35 : 1;
      for (let s = 0; s <= sides; s++) {
        const n = i * (sides + 1) + s;
        v.fromBufferAttribute(pos, n).sub(centre);
        const bump =
          1 +
          0.55 *
            fbm3(1.3 * v.x + 2 * centre.x, 1.3 * v.y + 2 * centre.y, 1.3 * v.z + 2 * centre.z, 5);
        v.multiplyScalar(r * tip * bump).add(centre);
        pos.setXYZ(n, v.x, v.y, v.z);
      }
    }
    // One skin without a seam, then the hollows' shading like every other protein.
    tube.deleteAttribute('uv');
    tube.deleteAttribute('normal');
    const arm = mergeVertices(tube, 1e-4);
    tube.dispose();
    arm.computeVertexNormals();
    bakeCavity(arm, 1);
    const head = proteinBlob(kit.tier, { seed: 53, amplitude: 0.2, frequency: 2.4 })
      .scale(0.92, 0.82, 1.08)
      .translate(0.62, 2.62 - HINGE_Y, 0);
    const merged = mergeGeometries([arm, head]);
    arm.dispose();
    head.dispose();
    merged.computeBoundingSphere();
    return merged;
  });

/** The pocket between the two halves, facing the viewer (relative to the DNA's axis under it). */
export const POCKET: Vec3 = [0, 2.3, 1.15];

/** The enzymes in the model's gene order: four lobes, an upright bundle, three lobes. */
export function enzymeShape(kit: SceneKit, k: number): THREE.BufferGeometry {
  if (k === 0)
    return lumps(kit, 'enzyme-0', [
      { at: [-0.52, 0.44, 0.12], r: [0.66, 0.56, 0.6] },
      { at: [0.52, 0.44, -0.12], r: [0.66, 0.56, 0.6] },
      { at: [-0.52, -0.44, -0.12], r: [0.66, 0.56, 0.6] },
      { at: [0.52, -0.44, 0.12], r: [0.66, 0.56, 0.6] },
    ]);
  if (k === 1)
    return lumps(kit, 'enzyme-1', [
      { at: [-0.4, 0, 0.1], r: [0.36, 0.95, 0.4] },
      { at: [0.4, 0, 0.1], r: [0.36, 0.95, 0.4] },
      { at: [0, 0.05, -0.32], r: [0.42, 0.9, 0.36] },
    ]);
  return lumps(kit, 'enzyme-2', [
    { at: [-0.42, -0.24, 0.08], r: [0.52, 0.5, 0.5] },
    { at: [0.42, -0.24, 0.08], r: [0.52, 0.5, 0.5] },
    { at: [0, 0.42, -0.04], r: [0.52, 0.5, 0.5] },
  ]);
}

/** Two sugar rings joined by a short bond: in a line (lactose) or at an angle (allolactose). */
export function sugarGeometry(
  kit: SceneKit,
  kind: 'lactose' | 'allolactose',
): THREE.BufferGeometry {
  return kit.shared(`operon-${kind}`, () => {
    const bent = kind === 'allolactose';
    const ring = () => new THREE.CylinderGeometry(0.29, 0.29, 0.16, 6).rotateX(Math.PI / 2);
    const bond = new THREE.CylinderGeometry(0.07, 0.07, 0.34, 8);
    const parts = [
      ring().translate(-0.36, 0, 0),
      bent ? ring().rotateX(0.7).translate(0.26, 0.36, 0) : ring().translate(0.36, 0, 0),
      bent
        ? bond.rotateZ(-0.9).translate(-0.04, 0.2, 0)
        : bond.rotateZ(Math.PI / 2).translate(0, 0, 0),
    ];
    const merged = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    merged.computeBoundingSphere();
    return merged;
  });
}
