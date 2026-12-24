import * as THREE from 'three';
import { bondChanges, type Mechanism, type MechanismFrame } from '../data/reactions';

/** One electron-pushing arrow as drawn: a curve from its source to just before what it points at. */
export interface ArrowPath {
  from: THREE.Vector3;
  /** Control point of the quadratic curve: how far the arrow bows out. */
  bow: THREE.Vector3;
  to: THREE.Vector3;
}

const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/**
 * The curves of a key frame's arrows. An arrow starts at the surface of the atom that holds the
 * lone pair, or at the bond that opens, and ends at the surface of the atom that takes the pair:
 * the data writes a new bond as `[atoms]`, and the arrow then runs to the atom at its other end
 * instead of stopping in empty space halfway (059). Only a single electron (the source atom is a
 * radical) stops halfway, where it meets the other one. `view` points from the picture to the
 * camera: the arrow bows out across the screen, away from the molecule's middle, upwards when the
 * atoms lie on one line.
 */
export function arrowPaths(
  frame: MechanismFrame,
  view: THREE.Vector3,
  radius: (el: string) => number,
): ArrowPath[] {
  const atom = (map: number) => {
    const a = frame.atoms.find((x) => x.map === map);
    return a && { p: new THREE.Vector3(...a.xyz), r: radius(a.el) + 0.06, radical: a.radical > 0 };
  };
  const bonded = new Set(frame.bonds.map((b) => key(b.a, b.b)));
  const centre = new THREE.Vector3();
  for (const a of frame.atoms) centre.add(new THREE.Vector3(...a.xyz));
  centre.divideScalar(Math.max(1, frame.atoms.length));

  /** An end of an arrow: an atom's centre with its radius, or the middle of a bond (no radius). */
  const end = (ids: readonly number[]): { p: THREE.Vector3; r: number } | null => {
    const [a, b] = ids.map(atom);
    if (!a) return null;
    return b ? { p: a.p.clone().lerp(b.p, 0.5), r: 0 } : { p: a.p, r: a.r };
  };
  const receiver = (from: readonly number[], to: readonly number[]) => {
    const [a, b] = to;
    if (a === undefined || b === undefined || bonded.has(key(a, b))) return end(to);
    if (from.some((m) => atom(m)?.radical)) return end(to);
    // The new bond's other atom: the one the electrons do not come from.
    const other = to.find((m) => !from.includes(m));
    return other === undefined ? end(to) : end([other]);
  };

  return frame.arrows.flatMap((ar) => {
    const s = end(ar.from);
    const e = receiver(ar.from, ar.to);
    if (!s || !e) return [];
    const along = e.p.clone().sub(s.p);
    const mid = s.p.clone().lerp(e.p, 0.5);
    const out = mid.clone().sub(centre);
    const side = view.clone().cross(along);
    // Seen end-on: any direction across the arrow.
    if (side.lengthSq() < 1e-4) side.set(0, 1, 0).cross(along);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    const outward = side.dot(out);
    if (Math.abs(outward) > 0.15 ? outward < 0 : side.y < 0) side.negate();
    const bow = mid.addScaledVector(side, 0.55 + 0.25 * along.length());
    const surface = (q: { p: THREE.Vector3; r: number }) =>
      q.p.clone().addScaledVector(bow.clone().sub(q.p).normalize(), q.r);
    return [{ from: surface(s), bow, to: surface(e) }];
  });
}

/**
 * The atoms the step texts name by number ("Đứt: C1–Br2"): every atom of a bond that breaks, forms
 * or changes its order. A hydrogen has its label only when it is one of them.
 */
export function namedAtoms(mechanism: Mechanism): Set<number> {
  const out = new Set<number>();
  mechanism.frames.forEach((f, i) => {
    const next = mechanism.frames[i + 1];
    if (!next) return;
    for (const [k, change] of bondChanges(f, next))
      if (change !== 'kept') for (const m of k.split('-')) out.add(Number(m));
  });
  return out;
}
