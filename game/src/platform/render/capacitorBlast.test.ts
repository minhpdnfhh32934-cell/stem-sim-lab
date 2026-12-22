import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CapacitorBlasts } from './capacitorBlast';

// A capacitor bursting drawn (owner's request 2026-12-11): what it throws lives a while, lies on
// the bench, goes; the player near it flinches; everything it made is freed.

const AT = new THREE.Vector3(1, 1.02, 2);
const step = (b: CapacitorBlasts, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) b.update(1 / 60, 720, 60);
};

describe('a capacitor bursting', () => {
  it('throws shreds that fly, fall back onto the bench, lie there, then are gone', () => {
    const scene = new THREE.Scene();
    const blasts = new CapacitorBlasts(scene);
    expect(blasts.active).toBe(false);
    blasts.start(AT, 1.0, [0, 1, 2, 3], 1, '#2c4f8c', 'high');
    expect(blasts.active).toBe(true);
    step(blasts, 0.1);
    const shreds = blasts.group.children.find((o) => o instanceof THREE.InstancedMesh)!;
    expect((shreds as THREE.InstancedMesh).count).toBeGreaterThan(50);
    // Nothing falls through the bench (x 0…2, z 1…3), and off it, nothing through the floor.
    step(blasts, 3);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const mesh = shreds as THREE.InstancedMesh;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      const over = p.x >= 0 && p.x <= 2 && p.z >= 1 && p.z <= 3;
      expect(p.y).toBeGreaterThanOrEqual(over ? 1.0 : 0);
    }
    step(blasts, 12);
    expect(blasts.active).toBe(false);
    expect(mesh.count).toBe(0);
  });

  it('takes the oldest burst’s place for a third one and keeps its shreds within its pool', () => {
    const blasts = new CapacitorBlasts(new THREE.Scene());
    for (let k = 0; k < 4; k++) blasts.start(AT, 1, [0, 1, 2, 3], 1, '#2c4f8c', 'high');
    step(blasts, 0.05);
    const mesh = blasts.group.children.find((o) => o instanceof THREE.InstancedMesh)!;
    expect((mesh as THREE.InstancedMesh).count).toBeLessThanOrEqual(192);
  });

  it('makes the player near it flinch, the farther the less, nobody past 3 m', () => {
    const blasts = new CapacitorBlasts(new THREE.Scene());
    blasts.start(AT, 1, [0, 1, 2, 3], 1, '#2c4f8c', 'medium');
    step(blasts, 0.02);
    const near = new THREE.PerspectiveCamera();
    near.position.set(1, 1.6, 2.5);
    blasts.flinch(near, 1);
    const far = new THREE.PerspectiveCamera();
    far.position.set(1, 1.6, 6);
    blasts.flinch(far, 1);
    expect(near.position.distanceTo(new THREE.Vector3(1, 1.6, 2.5))).toBeGreaterThan(0.005);
    expect(far.position.z).toBe(6);
    // The view bob turned off: no motion at all.
    const still = new THREE.PerspectiveCamera();
    still.position.set(1, 1.6, 2.5);
    blasts.flinch(still, 0);
    expect(still.position.z).toBe(2.5);
    // Over within a second.
    step(blasts, 1);
    const later = new THREE.PerspectiveCamera();
    later.position.set(1, 1.6, 2.5);
    blasts.flinch(later, 1);
    expect(later.position.z).toBe(2.5);
  });

  it('frees everything it made and leaves the scene', () => {
    const scene = new THREE.Scene();
    const blasts = new CapacitorBlasts(scene);
    blasts.start(AT, 1, [0, 1, 2, 3], 1, '#2c4f8c', 'low');
    step(blasts, 0.2);
    const made = new Set<THREE.EventDispatcher<{ dispose: object }>>();
    blasts.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
        made.add(o.geometry as THREE.BufferGeometry);
        made.add(o.material as THREE.Material);
      }
    });
    expect(made.size).toBeGreaterThanOrEqual(8);
    const freed = new Set<unknown>();
    for (const r of made) r.addEventListener('dispose', () => freed.add(r));
    blasts.dispose();
    expect(freed.size).toBe(made.size);
    expect(scene.children).not.toContain(blasts.group);
  });
});

describe('the can’s thrown top', () => {
  it('flies up out of the vent, tumbling, comes down on the board, lies a while, then is gone', () => {
    const blasts = new CapacitorBlasts(new THREE.Scene(), null, () => false);
    blasts.start(AT, 1.0, [0, 1, 2, 3], 1, '#2c4f8c', 'high', 0.98);
    const top = blasts.thrownTops.find((o) => o.visible)!;
    expect(top).toBeDefined();
    let highest = 0;
    let turned = 0;
    const q0 = top.quaternion.clone();
    for (let i = 0; i < 60; i++) {
      blasts.update(1 / 60, 720, 60);
      highest = Math.max(highest, top.position.y - AT.y);
      turned = Math.max(turned, top.quaternion.angleTo(q0));
    }
    expect(highest).toBeGreaterThan(0.25); // a short arc: tens of centimetres up
    expect(highest).toBeLessThan(0.75);
    expect(turned).toBeGreaterThan(1); // it tumbles
    step(blasts, 2);
    // Down: on the board (top 1.0) or the bench under it (0.98), lying flat.
    expect(top.position.y).toBeGreaterThanOrEqual(0.98);
    expect(top.position.y).toBeLessThan(1.01);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(top.quaternion);
    expect(Math.abs(up.y)).toBeCloseTo(1, 6);
    expect(top.visible).toBe(true);
    step(blasts, 12);
    expect(top.visible).toBe(false);
    expect(blasts.active).toBe(false);
  });

  it('with reduced motion is not thrown: it lies by the can from the first frame', () => {
    const blasts = new CapacitorBlasts(new THREE.Scene(), null, () => true);
    blasts.start(AT, 1.0, [0, 1, 2, 3], 1, '#2c4f8c', 'medium');
    const top = blasts.thrownTops.find((o) => o.visible)!;
    const first = top.position.clone();
    expect(first.y).toBeLessThan(1.01);
    expect(Math.hypot(first.x - AT.x, first.z - AT.z)).toBeLessThan(0.05);
    step(blasts, 1);
    expect(top.position.distanceTo(first)).toBe(0);
  });
});

describe('the flash', () => {
  it('pops one pooled light, held for three frames at 30 fps, then gone', () => {
    const blasts = new CapacitorBlasts(new THREE.Scene());
    const lights = () => blasts.group.children.filter((o) => o instanceof THREE.PointLight);
    expect(lights()).toHaveLength(0); // none in the scene before the first burst
    blasts.start(AT, 1, [0, 1, 2, 3], 1, '#2c4f8c', 'medium');
    const light = lights()[0]!;
    expect(lights()).toHaveLength(1);
    blasts.start(AT, 1, [0, 1, 2, 3], 1, '#2c4f8c', 'medium');
    expect(lights()).toHaveLength(1); // pooled: still one
    for (const t of [0, 1 / 30, 2 / 30]) {
      blasts.update(t === 0 ? 0 : 1 / 30, 720, 60);
      expect(light.intensity).toBeGreaterThan(30);
    }
    step(blasts, 0.5);
    expect(light.intensity).toBe(0);
  });

  it('lights and blooms it physically at High: a tenth of Medium’s light (2026-12-14)', () => {
    const peak = (quality: 'medium' | 'high') => {
      const blasts = new CapacitorBlasts(new THREE.Scene());
      blasts.start(AT, 1, [0, 1, 2, 3], 1, '#2c4f8c', quality);
      blasts.update(0, 720, 60);
      return blasts.group.children.find((o) => o instanceof THREE.PointLight)!.intensity;
    };
    const medium = peak('medium');
    expect(medium).toBeGreaterThan(30);
    expect(peak('high')).toBeCloseTo(medium * 0.1, 6);
  });

  it('adds no light on Low (its cheap path has none): the core and the sparks are its flash', () => {
    const blasts = new CapacitorBlasts(new THREE.Scene());
    blasts.start(AT, 1, [0, 1, 2, 3], 1, '#2c4f8c', 'low');
    expect(blasts.group.children.some((o) => o instanceof THREE.PointLight)).toBe(false);
  });
});
