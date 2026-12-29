import * as THREE from 'three';
import { fitPoints, NO_INSETS } from '@/ui/three/frame';
import { measureInsets } from '@/ui/three/insets';
import { applyViewportProjection } from '@/ui/three/viewport';
import { elementBySymbol } from '../data/elements';
import {
  centralAtom,
  hasSeveralCentres,
  lonePairDirections,
  neighbors,
  polarity,
  vsepr,
  type Molecule,
} from '../data/molecules';

/** Ball radius: scaled covalent radius (Cordero), so H is visibly smaller than Cl. */
export function atomRadius(el: string): number {
  const r = elementBySymbol(el)?.covalent_radius_pm ?? 75;
  return Math.max(0.18, (r / 100) * 0.42);
}

/** Distance from an atom's surface to the middle of a lone-pair lobe, and the lobe's half-width. */
export const LOBE_GAP = 0.28;
export const LOBE_R = 0.16;

/** The lone pairs of the VSEPR centre (none for a chain of several centres or a single bond). */
function centreLobes(m: Molecule): { atom: number; at: THREE.Vector3[]; sum: THREE.Vector3 } {
  const atom = centralAtom(m);
  const sum = new THREE.Vector3();
  const a = m.atoms[atom];
  if (!a || neighbors(m, atom).length < 2 || hasSeveralCentres(m)) return { atom, at: [], sum };
  const at = lonePairDirections(m, atom).map((d) => {
    const dir = new THREE.Vector3(...d).normalize();
    sum.add(dir);
    return new THREE.Vector3(...a.xyz).addScaledVector(dir, atomRadius(a.el) + LOBE_GAP);
  });
  return { atom, at, sum };
}

/**
 * The axis of the molecule that stands upright in the picture, or null when it keeps the
 * orientation of the data: the lone pairs of the centre on top, so the pyramid of NH₃ is seen from
 * the side instead of from its tip (057); the axis of five or six electron domains (PCl₅, XeF₂,
 * SF₆), which the ideal VSEPR coordinates lay along z, straight at the viewer; and z for a linear
 * molecule with a double or triple bond (CO₂), whose sticks lie side by side along z: one hid the other.
 */
function uprightAxis(m: Molecule): THREE.Vector3 | null {
  const { atom, sum } = centreLobes(m);
  if (sum.length() > 0.3) return sum.clone().normalize();
  const v = vsepr(m, atom);
  const onX = m.atoms.every((a) => Math.hypot(a.xyz[1], a.xyz[2]) < 0.3);
  return (m.geometry_method === 'vsepr-ideal' && v.n + v.e >= 5) ||
    (onX && m.bonds.some((b) => b.order > 1))
    ? new THREE.Vector3(0, 0, 1)
    : null;
}

/** The side the sticks of a double or triple bond are laid out on (data's frame): in the plane of a
 *  neighbouring atom when possible. */
export function bondOffset(m: Molecule, b: Molecule['bonds'][number]): THREE.Vector3 {
  const at = (i: number) => new THREE.Vector3(...(m.atoms[i]?.xyz ?? [0, 0, 0]));
  const p = at(b.a);
  const dir = at(b.b).sub(p).normalize();
  const other =
    neighbors(m, b.a).find((j) => j !== b.b) ?? neighbors(m, b.b).find((j) => j !== b.a);
  let off = other === undefined ? new THREE.Vector3(0, 0, 1) : at(other).sub(p);
  off.sub(dir.clone().multiplyScalar(off.dot(dir)));
  if (off.lengthSq() < 1e-6) off = new THREE.Vector3(1, 0, 0).cross(dir);
  if (off.lengthSq() < 1e-6) off = new THREE.Vector3(0, 1, 0).cross(dir);
  return off.normalize();
}

/** The turn from the data's frame to the picture's. */
export function standing(m: Molecule): THREE.Quaternion {
  const axis = uprightAxis(m);
  const turn = new THREE.Quaternion();
  return axis ? turn.setFromUnitVectors(axis, new THREE.Vector3(0, 1, 0)) : turn;
}

const DEG = Math.PI / 180;
const fromAngles = (az: number, el: number) =>
  new THREE.Vector3(
    Math.sin(az * DEG) * Math.cos(el * DEG),
    Math.sin(el * DEG),
    Math.cos(az * DEG) * Math.cos(el * DEG),
  );

/** Gap between two balls on the screen, in units of the sum of their radii (below 1: one hides the
 *  other). `openingView` looks for this much and then stops turning. */
const CLEAR = 1.15;

/** The smallest gap (see CLEAR) between two balls or lone pairs of the centre seen from `view`. */
export function clearance(m: Molecule, view: THREE.Vector3, lobes = true): number {
  const turn = standing(m);
  const balls = [
    ...m.atoms.map((a) => ({ p: new THREE.Vector3(...a.xyz), r: atomRadius(a.el) })),
    ...(lobes ? centreLobes(m).at : []).map((p) => ({ p, r: LOBE_R })),
  ];
  for (const b of balls) b.p.applyQuaternion(turn);
  const d = new THREE.Vector3();
  let least = Infinity;
  balls.forEach((a, i) => {
    for (const b of balls.slice(0, i)) {
      d.subVectors(a.p, b.p);
      const apart = Math.sqrt(Math.max(0, d.lengthSq() - d.dot(view) ** 2));
      least = Math.min(least, apart / (a.r + b.r));
    }
  });
  return least;
}

/**
 * A bent three-atom molecule is looked at facing its plane, so its angle and bond lengths are not
 * foreshortened; turned just far enough for the lone pairs (above and below the plane) to show.
 */
function bentPlaneView(m: Molecule, lobes: boolean): THREE.Vector3 | null {
  if (m.atoms.length !== 3) return null;
  const turn = standing(m);
  const points = m.atoms.map((x) => new THREE.Vector3(...x.xyz).applyQuaternion(turn));
  // b is the vertex of the V.
  const [b] = points.splice(centralAtom(m), 1);
  const [a, c] = points;
  if (!a || !b || !c) return null;
  const normal = b.clone().sub(a).cross(c.clone().sub(a));
  if (normal.length() < 0.1) return null;
  normal.normalize();
  if (normal.z < 0) normal.negate();
  // Among the sides that show every ball and lone pair, the one that bends the V the least.
  const u = a.clone().sub(b);
  const w = c.clone().sub(b);
  const distortion = (view: THREE.Vector3) => {
    const p = u.clone().projectOnPlane(view);
    const q = w.clone().projectOnPlane(view);
    const shortened = 2 - p.length() / u.length() - q.length() / w.length();
    return shortened + Math.abs(p.angleTo(q) - u.angleTo(w));
  };
  const az = Math.atan2(normal.x, normal.z) / DEG;
  let best: THREE.Vector3 | null = null;
  for (let turned = -60; turned <= 60; turned += 5) {
    for (let raised = -40; raised <= 40; raised += 5) {
      const view = fromAngles(az + turned, raised);
      if (clearance(m, view, lobes) >= 0.96 && (!best || distortion(view) < distortion(best)))
        best = view;
    }
  }
  return best;
}

/**
 * The side the molecule is first looked at from (unit vector to the camera, in the picture's
 * frame): the smallest turn away from the front at which no ball hides another.
 */
export function openingView(m: Molecule, lobes = true): THREE.Vector3 {
  const bent = bentPlaneView(m, lobes);
  if (bent) return bent;
  let best = new THREE.Vector3(0, 0, 1);
  let bestGap = -1;
  for (const el of uprightAxis(m) ? [15] : [0, 15, 30]) {
    for (let k = 0; k < 24; k++) {
      const view = fromAngles((k % 2 ? 1 : -1) * Math.ceil(k / 2) * 15, el);
      const gap = Math.min(CLEAR, clearance(m, view, lobes));
      if (gap > bestGap + 1e-6) {
        best = view;
        bestGap = gap;
      }
    }
  }
  return best;
}

/** Length of the dipole arrow's head (MoleculeViewer). */
export const ARROW_HEAD = 0.35;

/** The net dipole arrow (towards δ−) in the data's frame, or null when the molecule has none. */
export function dipoleArrow(
  m: Molecule,
): { start: THREE.Vector3; dir: THREE.Vector3; length: number } | null {
  const pol = polarity(m);
  if (pol.verdict !== 'polar' && pol.verdict !== 'weak') return null;
  const dir = new THREE.Vector3(...pol.vector).normalize();
  const half = (1.1 + Math.min(1.4, pol.magnitude)) / 2;
  // The head comes out of every ball that lies on the arrow's line (H–Cl: it ended inside Cl).
  let tip = half;
  for (const a of m.atoms) {
    const p = new THREE.Vector3(...a.xyz);
    const along = p.dot(dir);
    const r = atomRadius(a.el);
    const off = Math.sqrt(Math.max(0, p.lengthSq() - along ** 2));
    if (off < r + 0.11 && along + r > half - ARROW_HEAD)
      tip = Math.max(tip, along + r + ARROW_HEAD + 0.05);
  }
  return { start: dir.clone().multiplyScalar(-half), dir, length: half + tip };
}

/** The six ends of a ball along the axes. */
export function ballEnds(p: THREE.Vector3, r: number): THREE.Vector3[] {
  return [r, -r].flatMap((d) => [
    new THREE.Vector3(p.x + d, p.y, p.z),
    new THREE.Vector3(p.x, p.y + d, p.z),
    new THREE.Vector3(p.x, p.y, p.z + d),
  ]);
}

/** What the picture must hold (its frame): the balls, and the lone pairs and dipole arrow shown. */
export function subjectPoints(
  m: Molecule,
  shown: { lonePairs: boolean; dipole: boolean },
): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  m.atoms.forEach((a, i) => {
    const p = new THREE.Vector3(...a.xyz);
    const r = atomRadius(a.el);
    out.push(...ballEnds(p, r));
    if (!shown.lonePairs) return;
    for (const d of lonePairDirections(m, i))
      out.push(p.clone().addScaledVector(new THREE.Vector3(...d).normalize(), r + 2 * LOBE_GAP));
  });
  const arrow = shown.dipole ? dipoleArrow(m) : null;
  if (arrow) out.push(arrow.start, arrow.start.clone().addScaledVector(arrow.dir, arrow.length));
  const turn = standing(m);
  for (const p of out) p.applyQuaternion(turn);
  return out;
}

/** H₂ is not blown up to fill the stage: the camera comes no nearer than this (Å). */
const MIN_DISTANCE = 5;

/**
 * Centres the picture between the rows of chips drawn over the canvas (marked `data-inset`) and
 * says where the camera must stand on the side `view` to show every point there.
 */
export function frameBetweenChips(
  camera: THREE.PerspectiveCamera,
  host: HTMLElement,
  points: readonly THREE.Vector3[],
  view: THREE.Vector3,
): { target: THREE.Vector3; position: THREE.Vector3; distance: number } {
  const w = host.clientWidth;
  const h = host.clientHeight;
  const insets = measureInsets(host, host.closest<HTMLElement>('.chem-view'), NO_INSETS);
  applyViewportProjection(camera, w, h, camera.fov, insets);
  const c = new THREE.Box3().setFromPoints([...points]).getCenter(new THREE.Vector3());
  const back = view.clone().normalize();
  const fit = fitPoints(
    points.map((p) => p.toArray()),
    c.toArray(),
    back.toArray(),
    camera.fov,
    w,
    h,
    insets,
    1.1,
  );
  const distance = Math.max(MIN_DISTANCE, fit.distance);
  const target = new THREE.Vector3(...fit.target);
  return { target, distance, position: target.clone().addScaledVector(back, distance) };
}
