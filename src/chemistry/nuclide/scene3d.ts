/**
 * The 3D scene of "Thành phần của nguyên tử" (three.js, on the biology scene kit): the atom of
 * `atom3d` — protons --chart-4, neutrons --chart-3, electrons --chart-1 (the 2D picture's
 * colours). Static, drawn on change; not to scale.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import type { Atom3D, Vec3 } from './atom3d';

export interface AtomScene extends Bio3DScene {
  state(): { protons: number; neutrons: number; electrons: number };
}

/** Drawn radius of an electron (a nucleon's is ½): an illustration. */
export const ELECTRON_R = 0.3;

/**
 * What the camera keeps in view: the nucleus and every electron drawn (not the empty shell they
 * were spread in), so a light atom with a few electrons fills the stage.
 */
export function outline(atom: Atom3D): Vec3[] {
  const r = atom.R + 0.5;
  const pts: Vec3[] = [
    [r, 0, 0],
    [-r, 0, 0],
    [0, r, 0],
    [0, -r, 0],
    [0, 0, r],
    [0, 0, -r],
  ];
  for (const p of atom.electrons) {
    const k = 1 + ELECTRON_R / (Math.hypot(...p) || 1);
    pts.push([p[0] * k, p[1] * k, p[2] * k]);
  }
  return pts;
}

/** Six "+" signs just outside a sphere of radius 1, one on each axis. */
function plusGeometry(): THREE.BufferGeometry {
  const bars = [new THREE.BoxGeometry(0.9, 0.22, 0.1), new THREE.BoxGeometry(0.22, 0.9, 0.1)].map(
    (g) => g.translate(0, 0, 1),
  );
  const half = Math.PI / 2;
  const parts = [
    [0, 0],
    [0, half],
    [0, 2 * half],
    [0, -half],
    [half, 0],
    [-half, 0],
  ].flatMap(([x = 0, y = 0]) => bars.map((g) => g.clone().rotateX(x).rotateY(y)));
  const merged = mergeGeometries(parts);
  [...bars, ...parts].forEach((g) => {
    g.dispose();
  });
  return merged;
}

export function buildAtomScene(kit: SceneKit, o: { atom: Atom3D }): AtomScene {
  const { atom } = o;
  const m4 = new THREE.Matrix4();
  const one = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const counts = { protons: 0, neutrons: 0, electrons: atom.electrons.length };
  const place = (pts: Vec3[], color: string, size: number, name: string) => {
    if (!pts.length) return 0;
    const mesh = kit.instanced(
      kit.sphere(),
      kit.solid(kit.color(color), { roughness: 0.35 }),
      pts.length,
    );
    mesh.name = name;
    const s = new THREE.Vector3().setScalar(size);
    pts.forEach((p, i) => mesh.setMatrixAt(i, m4.compose(v.set(...p), one, s)));
    mesh.instanceMatrix.needsUpdate = true;
    return pts.length;
  };
  counts.protons = place(
    atom.nucleons.filter((_, i) => atom.proton[i]),
    '--chart-4',
    0.5,
    'atom-protons',
  );
  // The "+" of the 2D picture: a raised cross on six sides of each proton, seen from any angle.
  const protons = atom.nucleons.filter((_, i) => atom.proton[i]);
  if (protons.length) {
    const plus = kit.instanced(
      kit.geometry(plusGeometry()),
      kit.solid(kit.color('--bg-stage'), { roughness: 0.6 }),
      protons.length,
    );
    plus.name = 'atom-plus';
    const s = new THREE.Vector3().setScalar(0.5);
    protons.forEach((p, i) => plus.setMatrixAt(i, m4.compose(v.set(...p), one, s)));
    plus.instanceMatrix.needsUpdate = true;
  }
  counts.neutrons = place(
    atom.nucleons.filter((_, i) => !atom.proton[i]),
    '--chart-3',
    0.5,
    'atom-neutrons',
  );
  place(atom.electrons, '--chart-1', ELECTRON_R, 'atom-electrons');
  return {
    kit,
    bounds: { center: [0, 0, 0], radius: atom.reach + 0.5, points: outline(atom) },
    state: () => ({ ...counts }),
  };
}
