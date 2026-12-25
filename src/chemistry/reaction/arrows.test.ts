import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { REACTIONS, reactionById, type MechanismFrame } from '../data/reactions';
import { arrowPaths, namedAtoms } from './arrows';

const FRONT = new THREE.Vector3(0, 0, 1);
const R = 0.3;
const radius = () => R;
const at = (f: MechanismFrame, map: number) =>
  new THREE.Vector3(...(f.atoms.find((a) => a.map === map)?.xyz ?? [NaN, NaN, NaN]));

describe('electron-pushing arrows (059)', () => {
  it('SN2: O → C ends at carbon, C–Br → Br ends at bromine, and both bow above the line', () => {
    const f = reactionById('sn2-ch3br')?.mechanism?.frames[0];
    if (!f) throw new Error('sn2');
    const [first, second] = arrowPaths(f, FRONT, radius);
    if (!first || !second) throw new Error('two arrows');
    const [c, br, o] = [at(f, 1), at(f, 2), at(f, 3)];
    expect(first.from.distanceTo(o)).toBeCloseTo(R + 0.06, 6);
    expect(first.to.distanceTo(c)).toBeCloseTo(R + 0.06, 6);
    expect(second.from.distanceTo(c.clone().lerp(br, 0.5))).toBeCloseTo(0, 6);
    expect(second.to.distanceTo(br)).toBeCloseTo(R + 0.06, 6);
    expect(first.bow.y).toBeGreaterThan(o.y + 1);
    expect(second.bow.y).toBeGreaterThan(br.y + 0.7);
  });

  it('every arrow of the library bows across the screen and ends at an atom or a bond', () => {
    let n = 0;
    for (const r of REACTIONS)
      for (const f of r.mechanism?.frames ?? []) {
        const paths = arrowPaths(f, FRONT, radius);
        expect(paths).toHaveLength(f.arrows.length);
        for (const { from, bow, to } of paths) {
          n += 1;
          const mid = from.clone().lerp(to, 0.5);
          expect(Math.hypot(bow.x - mid.x, bow.y - mid.y), r.id).toBeGreaterThan(0.3);
          const ends = [
            ...f.atoms.map((a) => new THREE.Vector3(...a.xyz).distanceTo(to) - R - 0.06),
            ...f.bonds.map((b) => at(f, b.a).lerp(at(f, b.b), 0.5).distanceTo(to)),
          ];
          const radical = f.atoms.some((a) => a.radical > 0);
          if (!radical) expect(Math.min(...ends.map(Math.abs)), r.id).toBeLessThan(1e-6);
        }
      }
    expect(n).toBeGreaterThan(20);
  });

  it('numbers the hydrogens the steps name, not the spectators', () => {
    const m = reactionById('neutralization')?.mechanism;
    if (!m) throw new Error('neutralization');
    const named = namedAtoms(m);
    expect(named.has(4)).toBe(true); // the proton that moves
    expect(named.has(2)).toBe(false);
  });
});
