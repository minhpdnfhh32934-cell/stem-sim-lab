import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import items from '../../content/items.json';
import { ItemDefinitionSchema } from '../../gameplay/item';
import {
  buildPendulumFrame,
  buildPendulumSwing,
  scaleLayout,
  STRING_INTO_CHUCK,
} from './pendulumModel';

// The pendulum stand against the item it draws and the model's ranges (experiments/pendulum.json: L 0.25–3 m,
// θ₀ −60…60°, and a frictionless swing stays within ±θ₀): what it frees, that the rod joins the
// pivot to the bob's centre, that it hangs from its pieces (the boss and clamp, the chuck), and that
// the swing —
// sampled at every 5° for five lengths, not continuously — clears the frame and the scales.

const item = ItemDefinitionSchema.parse(items.find((i) => i.id === 'pendulum-stand'));
const pendulum = item.pendulum!;
const pivotAt = new THREE.Vector3(
  pendulum.pivot[0],
  pendulum.pivot[1] - item.visual.size[1] / 2,
  pendulum.pivot[2],
);
const LENGTHS = [0.25, 0.5, 1, 2, 3];
const ANGLES = Array.from({ length: 25 }, (_, i) => -60 + i * 5);
const DEG = Math.PI / 180;

function build() {
  const painted = new THREE.MeshStandardMaterial();
  const frame = buildPendulumFrame(item, pendulum, painted);
  const swing = buildPendulumSwing(pendulum, pivotAt);
  const root = new THREE.Group();
  root.add(new THREE.Mesh(frame.body, painted), frame.parts, swing.swing);
  const named = (name: string) => {
    const found = root.getObjectByName(name);
    if (!(found instanceof THREE.Mesh)) throw new Error(`no ${name}`);
    return found;
  };
  return { frame, swing, root, painted, named };
}

/** World boxes of a mesh: one per copy for an instanced part, else one. */
function boxes(object: THREE.Object3D): THREE.Box3[] {
  const mesh = object as THREE.Mesh;
  const geometry = mesh.geometry;
  geometry.computeBoundingBox();
  const local = geometry.boundingBox ?? new THREE.Box3();
  if (!(mesh instanceof THREE.InstancedMesh)) return [new THREE.Box3().setFromObject(mesh, true)];
  return Array.from({ length: mesh.count }, (_, i) => {
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(i, m);
    return local.clone().applyMatrix4(m.premultiply(mesh.matrixWorld));
  });
}

describe('pendulum model', () => {
  it('frees every geometry, material and instance buffer it made, and leaves the entity material', () => {
    const { frame, swing, root, painted } = build();
    const made = new Set<THREE.EventDispatcher<{ dispose: object }>>();
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        made.add(o.geometry as THREE.BufferGeometry);
        made.add(o.material as THREE.Material);
      }
      if (o instanceof THREE.InstancedMesh) made.add(o);
    });
    made.delete(painted);
    const freed = new Set<unknown>();
    for (const resource of made) resource.addEventListener('dispose', () => freed.add(resource));
    let paintedFreed = false;
    painted.addEventListener('dispose', () => (paintedFreed = true));
    frame.dispose();
    swing.dispose();
    expect(freed.size).toBe(made.size);
    expect(paintedFreed).toBe(false);
  });

  it('hangs from its pieces (Phase N8b): the boss and clamp under the beam, the chuck at the pivot', () => {
    const { root, named } = build();
    root.updateMatrixWorld(true);
    const itemOf = (id: string) => ItemDefinitionSchema.parse(items.find((i) => i.id === id));
    const mountOf = (holder: string, id: string) =>
      itemOf(holder).mounts?.find((m) => m.id === id)?.at ?? [NaN, NaN, NaN];
    // In the stand's frame (its box's centre): the clamp on the beam's mount, the chuck in its jaw,
    // the string from the chuck's string mount — the pivot.
    const clampAt = mountOf('pendulum-stand', 'beam');
    const clamp = itemOf('boss-clamp').visual.size;
    const jaw = mountOf('boss-clamp', 'jaw');
    const chuck = clampAt.map((c, i) => c + jaw[i]!);
    const string = mountOf('pendulum-chuck', 'string');
    expect((chuck[1] ?? NaN) + string[1]).toBeCloseTo(pivotAt.y, 9);
    expect(chuck[2]).toBeCloseTo(pivotAt.z, 9);
    const beam = new THREE.Box3().setFromObject(named('beam'));
    expect(beam.min.y).toBeGreaterThanOrEqual(clampAt[1] + clamp[1] / 2 - 1e-9);
    // Its string's top stands upright into the chuck's cheeks (their edge 2.5 cm under its centre).
    const { swing } = build();
    for (const deg of [-60, 0, 35]) {
      swing.pose(1, deg * DEG);
      swing.swing.updateMatrixWorld(true);
      const top = swing.swing.getObjectByName('string-top') as THREE.Mesh;
      const end = top.localToWorld(new THREE.Vector3(0, STRING_INTO_CHUCK, 0));
      expect(end.x).toBeCloseTo(pivotAt.x, 9);
      expect(end.y).toBeCloseTo((chuck[1] ?? NaN) - itemOf('pendulum-chuck').visual.size[1] / 2, 9);
    }
  });

  describe.each(LENGTHS)('L = %f m', (length) => {
    it.each(ANGLES)('at %i° the rod joins the pivot to the bob’s centre', (deg) => {
      const { swing, root, named } = build();
      swing.pose(length, deg * DEG);
      root.updateMatrixWorld(true);
      const rod = named('rod');
      const top = rod.localToWorld(new THREE.Vector3(0, 0, 0));
      const end = rod.localToWorld(new THREE.Vector3(0, -1, 0));
      const bob = named('bob').getWorldPosition(new THREE.Vector3());
      expect(top.distanceTo(pivotAt)).toBeLessThan(1e-9);
      expect(end.distanceTo(bob)).toBeLessThan(1e-9);
      expect(bob.distanceTo(pivotAt)).toBeCloseTo(length, 9);
      expect(bob.x - pivotAt.x).toBeCloseTo(length * Math.sin(deg * DEG), 9);
    });

    it.each(ANGLES)('at %i° the swing clears the frame and the scales', (deg) => {
      const { swing, frame, root } = build();
      swing.pose(length, deg * DEG);
      root.updateMatrixWorld(true);
      const moving: THREE.Box3[] = [];
      swing.swing.traverse((o) => {
        if (o instanceof THREE.Mesh) moving.push(...boxes(o));
      });
      const fixed: THREE.Box3[] = [
        new THREE.Box3().setFromObject(new THREE.Mesh(frame.body), true),
      ];
      frame.parts.traverse((o) => {
        if (o instanceof THREE.Mesh) fixed.push(...boxes(o));
      });
      const layout = scaleLayout(item, pendulum);
      const plane = (center: THREE.Vector3, width: number, height: number) =>
        new THREE.Box3(
          new THREE.Vector3(center.x - width / 2, center.y - height / 2, center.z),
          new THREE.Vector3(center.x + width / 2, center.y + height / 2, center.z),
        );
      fixed.push(
        plane(layout.protractor.center, layout.protractor.width, layout.protractor.height),
        plane(layout.ruler.center, layout.ruler.width, layout.ruler.length),
      );
      for (const m of moving) for (const f of fixed) expect(m.intersectsBox(f)).toBe(false);
    });
  });
});
