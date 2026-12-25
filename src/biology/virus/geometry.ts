/**
 * Shapes of the illustrative virus (pure numbers, no three.js): a regular icosahedron (the
 * textbook's "hình đa diện", H 24.1b), capsomeres on its faces, spikes on a round envelope and a
 * coiled nucleic acid inside. Sizes and counts are drawing choices (VIRUS_ILLUSTRATION), not data
 * about a real virus. Scene units; the particle is about 4 units across.
 */
import type { VirusPart } from './parts';

export type V3 = [number, number, number];

const PHI = (1 + Math.sqrt(5)) / 2;

const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const scale = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k];

/** The 12 vertices of an icosahedron of circumradius r. */
export function icosahedronVertices(r: number): V3[] {
  const raw: V3[] = [
    [-1, PHI, 0],
    [1, PHI, 0],
    [-1, -PHI, 0],
    [1, -PHI, 0],
    [0, -1, PHI],
    [0, 1, PHI],
    [0, -1, -PHI],
    [0, 1, -PHI],
    [PHI, 0, -1],
    [PHI, 0, 1],
    [-PHI, 0, -1],
    [-PHI, 0, 1],
  ];
  return raw.map((v) => scale(norm(v), r));
}

/** The 20 triangular faces (vertex indices, counter-clockwise seen from outside). */
export const ICOSAHEDRON_FACES: readonly (readonly [number, number, number])[] = [
  [0, 11, 5],
  [0, 5, 1],
  [0, 1, 7],
  [0, 7, 10],
  [0, 10, 11],
  [1, 5, 9],
  [5, 11, 4],
  [11, 10, 2],
  [10, 7, 6],
  [7, 1, 8],
  [3, 9, 4],
  [3, 4, 2],
  [3, 2, 6],
  [3, 6, 8],
  [3, 8, 9],
  [4, 9, 5],
  [2, 4, 11],
  [6, 2, 10],
  [8, 6, 7],
  [9, 8, 1],
];

/**
 * Capsomere centres: a triangular grid of `f` steps on each face, shared points on edges and
 * vertices kept once (10f² + 2 points), each pushed out to the circumsphere by `bulge` (0: flat
 * faces, 1: a sphere) so the shell looks polyhedral but rounded, as in the textbook picture.
 */
export function capsomereCentres(r: number, f: number, bulge = BULGE): V3[] {
  const v = icosahedronVertices(r);
  const out: V3[] = [];
  const seen = new Set<string>();
  for (const [a, b, c] of ICOSAHEDRON_FACES) {
    const A = v[a] as V3;
    const B = v[b] as V3;
    const C = v[c] as V3;
    for (let i = 0; i <= f; i++)
      for (let j = 0; j <= f - i; j++) {
        const k = f - i - j;
        const p: V3 = [
          (A[0] * i + B[0] * j + C[0] * k) / f,
          (A[1] * i + B[1] * j + C[1] * k) / f,
          (A[2] * i + B[2] * j + C[2] * k) / f,
        ];
        const key = p.map((x) => x.toFixed(5)).join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        const d = Math.hypot(...p);
        out.push(scale(p, 1 + bulge * (r / d - 1)));
      }
  }
  return out;
}

/** `n` directions spread evenly over a sphere (Fibonacci lattice): where the spikes stand. */
export function sphereDirections(n: number): V3[] {
  const out: V3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const rr = Math.sqrt(1 - y * y);
    const a = i * golden;
    out.push([Math.cos(a) * rr, y, Math.sin(a) * rr]);
  }
  return out;
}

/**
 * How far the flat faces are pushed out towards the round shell (0: flat, 1: a ball).
 */
const BULGE = 0.35;

/** Distance from the middle to the capsid's surface along the unit direction d (same bulge). */
export function capsidRadius(r: number, [x, y, z]: V3): number {
  // The face that d leaves through is the one it points at most.
  let most = 0;
  for (const [nx, ny, nz] of FACE_DIRECTIONS) most = Math.max(most, nx * x + ny * y + nz * z);
  const flat = (r * INRADIUS) / most;
  return flat * (1 + BULGE * (r / flat - 1));
}

/** Middles of the 20 faces, as unit directions, and how far they are from the middle at r = 1. */
const FACE_DIRECTIONS: readonly V3[] = (() => {
  const v = icosahedronVertices(1);
  return ICOSAHEDRON_FACES.map((f) => {
    const sum: V3 = [0, 0, 0];
    for (const i of f) for (const k of [0, 1, 2] as const) sum[k] += v[i]?.[k] ?? 0;
    return norm(sum);
  });
})();
const INRADIUS = Math.sqrt((5 + 2 * Math.sqrt(5)) / 15);

/**
 * `n` directions spread evenly over the ball without its cap around +z (heights −1 … top): where
 * the spikes stand on the cut-open envelope of the 3D picture.
 */
export function openDirections(n: number, top: number): V3[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: n }, (_, i): V3 => {
    const z = -1 + ((1 + top) * (i + 0.5)) / n;
    const r = Math.sqrt(1 - z * z);
    return [r * Math.cos(golden * i), r * Math.sin(golden * i), z];
  });
}

/** A coiled thread inside a sphere of radius r: the nucleic acid core, `count` points. */
export function coreCoil(r: number, count = 160): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    const a = u * Math.PI * 14;
    const y = (u * 2 - 1) * r * 0.75;
    const rr = Math.sqrt(Math.max(0, r * r - y * y)) * 0.7;
    out.push([Math.cos(a) * rr, y, Math.sin(a) * rr]);
  }
  return out;
}

/** Sizes of the drawing (scene units). */
export const VIRUS_SIZE = {
  capsid: 2,
  facets: 3,
  capsomere: 0.26,
  core: 1.25,
  envelope: 2.75,
  spikes: 48,
  spikeLength: 0.55,
} as const;

/**
 * The 3D picture is cut open: the direction it opens to (towards the light, beside the view) and
 * half the angle of the opening in the capsid and in the envelope (radians; drawing choices).
 */
export const VIRUS_OPENING = {
  towards: [0.6, 0.5, 0.62] as V3,
  capsid: 0.76,
  envelope: 1.1,
} as const;

/**
 * Where each part's name points (scene units), for a picture whose screen axes are `right` and
 * `up`: a capsomere and a spike on the outline, a side of the core, the envelope's own line.
 */
export function anchors(right: V3 = [1, 0, 0], up: V3 = [0, 1, 0]): Record<VirusPart, V3> {
  const S = VIRUS_SIZE;
  const along = (x: number, y: number): V3 => [
    x * right[0] + y * up[0],
    x * right[1] + y * up[1],
    x * right[2] + y * up[2],
  ];
  /** The point lying furthest towards (x, y) on the screen. */
  const furthest = (points: readonly V3[], x: number, y: number): V3 => {
    const d = along(x, y);
    const far = (p: V3) => p[0] * d[0] + p[1] * d[1] + p[2] * d[2];
    return points.reduce((a, b) => (far(b) > far(a) ? b : a));
  };
  return {
    core: furthest(coreCoil(S.core), -1, -0.2),
    capsid: furthest(capsomereCentres(S.capsid, S.facets), 0.9, -0.4),
    envelope: scale(along(-0.8, 0.6), S.envelope),
    spikes: scale(furthest(sphereDirections(S.spikes), 0.8, 0.6), S.envelope + S.spikeLength),
  };
}
