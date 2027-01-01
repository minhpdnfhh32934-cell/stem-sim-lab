/**
 * How the molecule lessons move (#495), pure: the electron pairs round the centre spreading out
 * (VSEPR), and the bond dipoles added up head to tail (bond polarity). Both end at what the lesson
 * already computes; the way there is an illustration.
 */
import * as THREE from 'three';
import { elementBySymbol } from '../data/elements';
import {
  centralAtom,
  lonePairDirections,
  neighbors,
  polarity,
  type Molecule,
} from '../data/molecules';
import { dipoleArrow } from './framing';

export interface Crowd {
  centre: number;
  /** The turn that takes each neighbour (by atom index), and each lone pair of the centre, from its
   *  place in the molecule back into the crowd. */
  atoms: Map<number, THREE.Quaternion>;
  lobes: THREE.Quaternion[];
}

/** Above 1: every direction of the sphere lands within asin(1 / CROWD) = 56° of the axis. */
const CROWD = 1.2;

/**
 * The electron pairs of a one-centre molecule pushed together on one side, no two in the same
 * place. Null when there is nothing to spread: a chain, or fewer than two directions.
 */
export function crowd(m: Molecule): Crowd | null {
  const centre = centralAtom(m);
  const at = m.atoms[centre];
  const near = neighbors(m, centre);
  if (!at || near.length < 2 || near.length !== m.atoms.length - 1) return null;
  const from = new THREE.Vector3(...at.xyz);
  const dirs = [
    ...near.map((i) => new THREE.Vector3(...(m.atoms[i]?.xyz ?? at.xyz)).sub(from).normalize()),
    ...lonePairDirections(m, centre).map((d) => new THREE.Vector3(...d).normalize()),
  ];
  const pushed = (axis: THREE.Vector3) =>
    dirs.map((d) => d.clone().addScaledVector(axis, CROWD).normalize());
  const closest = (v: THREE.Vector3[]) =>
    Math.min(...v.flatMap((a, i) => v.slice(i + 1).map((b) => a.angleTo(b))));
  // The side on which they stay farthest from each other (a plain search: 5 × 12 directions).
  let best = pushed(new THREE.Vector3(0, 1, 0));
  for (let e = -2; e <= 2; e++)
    for (let a = 0; a < 12; a++) {
      const el = (e * Math.PI) / 6;
      const az = (a * Math.PI) / 6 + 0.1;
      const v = pushed(
        new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)),
      );
      if (closest(v) > closest(best) + 1e-6) best = v;
    }
  const turns = dirs.map((d, i) => new THREE.Quaternion().setFromUnitVectors(d, best[i] ?? d));
  return {
    centre,
    atoms: new Map(near.map((i, k) => [i, turns[k] ?? new THREE.Quaternion()])),
    lobes: turns.slice(near.length),
  };
}

export interface Moment {
  /** Direction and size (Δχ) of the part, towards δ−. */
  v: THREE.Vector3;
  /** The bond it belongs to (null: the part of the formal charges). */
  bond: number | null;
}

/** The parts `polarity` adds up: one for each bond with Δχ ≠ 0, then the formal charges together. */
export function moments(m: Molecule): Moment[] {
  const en = (i: number) => elementBySymbol(m.atoms[i]?.el ?? '')?.en_pauling ?? null;
  const at = (i: number) => new THREE.Vector3(...(m.atoms[i]?.xyz ?? [0, 0, 0]));
  const bonds = m.bonds.flatMap((b, k): Moment[] => {
    const [xa, xb] = [en(b.a), en(b.b)];
    if (xa === null || xb === null || xa === xb) return [];
    return [
      {
        v: at(b.b)
          .sub(at(b.a))
          .normalize()
          .multiplyScalar(xb - xa),
        bond: k,
      },
    ];
  });
  const { verdict, vector } = polarity(m);
  if (verdict === 'ion' || verdict === 'unknown') return bonds;
  const rest = bonds.reduce((r, p) => r.sub(p.v), new THREE.Vector3(...vector));
  return rest.length() > 1e-6 ? [...bonds, { v: rest, bond: null }] : bonds;
}

/** Length of the longest part when the sum is zero, Å (else the parts are on the net arrow's scale). */
const PART = 1.3;

/** The parts head to tail, as arrows: the last one ends where the net arrow does. */
export function chain(m: Molecule): { from: THREE.Vector3; to: THREE.Vector3 }[] {
  const parts = moments(m);
  const net = dipoleArrow(m);
  const { magnitude } = polarity(m);
  const scale = net
    ? net.length / magnitude
    : PART / Math.max(1e-9, ...parts.map((p) => p.v.length()));
  const p = net ? net.start.clone() : new THREE.Vector3();
  const out = parts.map(({ v }) => {
    const from = p.clone();
    return { from, to: p.addScaledVector(v, scale).clone() };
  });
  // A closed chain lies round the middle of the molecule.
  if (!net && out.length) {
    const c = new THREE.Box3().setFromPoints(out.map((a) => a.to)).getCenter(new THREE.Vector3());
    for (const a of out) {
      a.from.sub(c);
      a.to.sub(c);
    }
  }
  return out;
}
