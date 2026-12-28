/**
 * A steel lattice tower to drop things from (#454): four legs, rungs and braces on every side, a
 * deck on top with a plank that reaches out to where things are dropped, and paint that changes
 * every `band` metres (every few of them on a tower of kilometres), so the tower itself is a scale
 * of heights. Drawn in metres; an illustration, never a source of numbers.
 */
import * as THREE from 'three';
import { NEUTRAL, type SceneKit } from '@/biology/view3d/kit';

/** At most this many bands of paint, and this many widths in the height: the beams stay few. */
const MOST = 60;

/** Width of the tower's square plan for a height (m). */
export const towerWidth = (h: number) => Math.max(h / MOST, Math.min(10, Math.max(0.35, 0.1 * h)));

/**
 * The tower's side stands `reach` before x = 0, where things are dropped; its plank ends `stop`
 * before it.
 */
export function addTower(
  kit: SceneKit,
  h: number,
  mark: number,
  { reach, stop }: { reach: number; stop: number },
): THREE.Group {
  const g = new THREE.Group();
  g.position.x = -reach;
  g.name = 'place-tower';
  kit.scene.add(g);
  const w = towerWidth(h);
  // Thicker on a tall tower, or its lattice is less than a pixel wide from far enough to see it all.
  const t = (h > 10 ? 0.12 : 0.06) * w;
  const deck = Math.min(0.05 * w, 0.1 * h);
  const tall = h - deck;
  // A typed height may be kilometres: a band then goes from one mark to one further on.
  const band = mark * Math.max(1, Math.ceil(h / mark / MOST - 1e-9));
  // Whole bays to a band: the paint changes exactly at the heights that are marked.
  const bay = band / Math.max(1, Math.round(band / w));
  const bays = Math.max(1, Math.ceil(tall / bay - 1e-9));
  const box = kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1));
  const steel = kit.instanced(
    box,
    kit.solid(NEUTRAL, { roughness: 0.48, metalness: 0.45 }),
    bays * 12,
    g,
  );
  const paint = [
    new THREE.Color(kit.color('--place-paint')),
    // Dark: white paint is lost against the clouds.
    new THREE.Color(kit.color('--place-ink')),
  ];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const size = new THREE.Vector3();
  let n = 0;
  const beam = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    d: number,
  ) => {
    a.set(x0, y0, z0);
    b.set(x1, y1, z1);
    const mid = (y0 + y1) / 2;
    size.set(d, a.distanceTo(b), d);
    q.setFromUnitVectors(up, b.clone().sub(a).normalize());
    steel.setMatrixAt(n, m4.compose(a.add(b).multiplyScalar(0.5), q, size));
    steel.setColorAt(n++, paint[Math.floor(mid / band + 1e-9) % 2] as THREE.Color);
  };
  const l = -w + t / 2;
  const r = -t / 2;
  const f = w / 2 - t / 2;
  for (let i = 0; i < bays; i++) {
    const y0 = i * bay;
    const y1 = Math.min(tall, y0 + bay);
    for (const [x, z, x2, z2] of [
      [l, f, r, f],
      [r, f, r, -f],
      [r, -f, l, -f],
      [l, -f, l, f],
    ] as const) {
      beam(x, y0, z, x, y1, z, t);
      beam(x, y1, z, x2, y1, z2, 0.55 * t);
      // Braces lean the other way in every second bay.
      if (i % 2) beam(x, y0, z, x2, y1, z2, 0.5 * t);
      else beam(x2, y0, z2, x, y1, z, 0.5 * t);
    }
  }
  const plate = kit.solid(kit.color('--place-steel'), { roughness: 0.42, metalness: 0.7 });
  const plank = kit.mesh(box, plate, g);
  plank.scale.set(reach - stop + w / 2, 0.6 * deck, 0.3 * w);
  plank.position.set((reach - stop - w / 2) / 2, h - 0.3 * deck, 0);
  const top = kit.mesh(box, plate, g);
  top.scale.set(1.15 * w, deck, 1.15 * w);
  top.position.set(-0.575 * w, h - deck / 2, 0);
  for (const m of [steel, top, plank]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  return g;
}
