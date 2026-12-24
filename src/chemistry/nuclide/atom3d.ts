/**
 * What the 3D view of "Thành phần của nguyên tử" draws (pure, no three.js; tested): the same
 * illustration as the 2D picture, "not to scale" (HH10 Bài 1) — only the counts mean anything.
 * The nucleus packs exactly Z protons and N neutrons (`nucleus3d`, nucleons of radius ½); the
 * electrons are dots spread evenly around it, at uneven distances (no electron shells: that is
 * Bài 3).
 */
import { nucleus3d, type Vec3 } from '@/physics/nuclear/nuclear3d';
import { DEFAULT_VIEW } from '@/ui/three/frame';

export type { Vec3 };

export interface Atom3D {
  nucleons: Vec3[];
  proton: boolean[];
  electrons: Vec3[];
  /** Radius of the drawn nucleus and of the electrons' outer reach (world units). */
  R: number;
  reach: number;
}

/** Golden angle: neighbours on the spiral never line up. */
const TURN = Math.PI * (3 - Math.sqrt(5));

export function atom3d(z: number, n: number, electrons: number): Atom3D {
  const nuc = nucleus3d(z, z + n);
  const k = 0.5 / nuc.r;
  const R = nuc.R * k;
  const inner = R + 1.2;
  const reach = R + 2.4;
  // A spiral whose axis is the opening line of sight: seen from there no two of up to 12
  // electrons cover each other, and few hide behind the nucleus.
  const [ax, ay, az] = DEFAULT_VIEW;
  const l = Math.hypot(ax, ay, az);
  const h = Math.hypot(ax, az);
  const [front, right, up]: [Vec3, Vec3, Vec3] = [
    [ax / l, ay / l, az / l],
    [az / h, 0, -ax / h],
    [(-ax * ay) / (l * h), h / l, (-ay * az) / (l * h)],
  ];
  const e = Array.from({ length: electrons }, (_, i): Vec3 => {
    const w = 1 - (2 * (i + 1)) / (electrons + 1);
    const s = Math.sqrt(1 - w * w);
    const r = inner + (reach - inner) * ((i * Math.SQRT2 + 0.5) % 1);
    const [u, v] = [s * Math.cos(i * TURN), s * Math.sin(i * TURN)];
    const at = (k: 0 | 1 | 2) => r * (w * front[k] + u * right[k] + v * up[k]);
    return [at(0), at(1), at(2)];
  });
  return {
    nucleons: nuc.at.map((p) => [p[0] * k, p[1] * k, p[2] * k]),
    proton: nuc.proton,
    electrons: e,
    R,
    reach,
  };
}
