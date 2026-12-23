import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { drum, type PropBuilder, rod } from './parts';
import { assemble, type Pieces, tube } from './pilot';

// Phase N8d (speed-of-sound): the resonance tube's loose glass tube as school lab kit, in its item's
// box (origin at the box's centre), lying along x: its foot, with the stopper and hose, at −x; its
// mouth at +x (clamped upright it stands foot down). The rule, the forks and the microphone are
// shared kit, drawn by mech-a's metre-rule and sound-frequency's tuning forks and bench-microphone.

type G = THREE.BufferGeometry;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Designed at `nominal`, scaled uniformly to the size asked (by the smallest ratio). */
function sized(
  nominal: readonly number[],
  build: (size: readonly number[]) => Pieces,
): PropBuilder {
  return (size) => {
    const k = Math.min(...nominal.map((n, i) => (size[i] ?? n) / n));
    const parts = assemble(build(nominal));
    if (Math.abs(k - 1) > 1e-9) for (const { geometry } of parts) geometry.scale(k, k, k);
    return parts;
  };
}

/** A ring (outer radius `ro`, inner `ri`) of glass along x from x0 to x1: its two walls and rims. */
function glassWall(ro: number, ri: number, x0: number, x1: number): G {
  // Open outer and inner skins (no caps), so the bore is seen through.
  const outer = drum(ro, ro, x0, x1, 40, true).rotateZ(-Math.PI / 2);
  const inner = drum(ri, ri, x0, x1, 40, true).rotateZ(-Math.PI / 2);
  // The inner skin faces inward: flip its triangles and normals.
  const index = inner.getIndex();
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, a);
    }
  }
  const normal = inner.getAttribute('normal');
  for (let i = 0; i < normal.count; i++)
    normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  return mergeSkins(outer, inner);
}

function mergeSkins(a: G, b: G): G {
  const merged = new THREE.BufferGeometry();
  const [pa, pb] = [a.getAttribute('position'), b.getAttribute('position')];
  const [na, nb] = [a.getAttribute('normal'), b.getAttribute('normal')];
  const positions: number[] = [];
  const normals: number[] = [];
  for (const [p, n] of [
    [pa, na],
    [pb, nb],
  ] as const) {
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
    }
  }
  const indices: number[] = [];
  const ia = a.getIndex();
  const ib = b.getIndex();
  for (let i = 0; i < (ia?.count ?? 0); i++) indices.push(ia?.getX(i) ?? 0);
  for (let i = 0; i < (ib?.count ?? 0); i++) indices.push((ib?.getX(i) ?? 0) + pa.count);
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setIndex(indices);
  return merged;
}

// ---- the glass tube -------------------------------------------------------------------------

/** The resonance tube: 80 cm of glass, 3.2 cm outside, fire-polished mouth at +x, a rubber
 * stopper with a nipple and hose at the foot (−x), two printed label bands. */
const resonanceTube = (): Pieces => {
  const [ro, ri, half] = [0.016, 0.0145, 0.4];
  const hose = tube([v(-0.4, 0, 0), v(-0.4055, -0.003, 0), v(-0.4055, -0.016, 0)], 0.0038, 8);
  return {
    glass: [
      glassWall(ro, ri, -half, half),
      new THREE.TorusGeometry(ro - 0.0007, 0.0013, 6, 40)
        .rotateY(Math.PI / 2)
        .translate(half, 0, 0),
    ],
    body: [
      drum(ro + 0.0004, ro + 0.0004, 0.28, 0.296, 32).rotateZ(-Math.PI / 2),
      drum(ro + 0.0004, ro + 0.0004, -0.2, -0.184, 32).rotateZ(-Math.PI / 2),
    ],
    rubber: [
      // the stopper's cone, its top flush with the glass's end, and the hose from the nipple
      drum(0.0105, 0.0142, -0.4, -0.378, 24)
        .rotateZ(-Math.PI / 2)
        .translate(0, 0, 0),
      hose,
    ],
    steel: [rod(0.0032, v(-0.401, 0, 0), v(-0.4085, 0, 0), 10)],
  };
};

export const SPEED_OF_SOUND_PROPS = {
  'resonance-tube': sized([0.82, 0.045, 0.045], resonanceTube),
} satisfies Partial<Record<Prop, PropBuilder>>;
