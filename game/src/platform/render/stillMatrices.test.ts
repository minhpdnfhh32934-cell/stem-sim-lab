import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { isStill, makeStill, makeStillTree } from './stillMatrices';

/**
 * Two identical scenes, one made still: after any change made to both, every world matrix must be
 * the same numbers in both (exactly, not close).
 */
function twins() {
  const build = () => {
    const scene = new THREE.Scene();
    const room = new THREE.Group();
    room.name = 'room';
    room.position.set(1, 0, -2);
    const table = new THREE.Group();
    table.name = 'table';
    table.position.set(0.5, 0.9, 0.25);
    table.rotation.y = 0.3;
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1));
    lamp.name = 'lamp';
    lamp.position.set(0.1, 0.2, 0.3);
    const shade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1));
    shade.name = 'shade';
    shade.position.set(0, 0.15, 0);
    const shelf = new THREE.Group();
    shelf.name = 'shelf';
    shelf.position.set(-1, 1.5, 0);
    lamp.add(shade);
    table.add(lamp);
    room.add(table, shelf);
    scene.add(room);
    scene.updateMatrixWorld();
    return scene;
  };
  const still = build();
  const plain = build();
  const made = makeStillTree(still.getObjectByName('room')!);
  const both = (name: string, change: (o: THREE.Object3D) => void) => {
    change(still.getObjectByName(name)!);
    change(plain.getObjectByName(name)!);
  };
  const expectSame = () => {
    still.updateMatrixWorld();
    plain.updateMatrixWorld();
    const a: number[][] = [];
    const b: number[][] = [];
    still.traverse((o) => a.push([...o.matrixWorld.elements, ...o.matrix.elements]));
    plain.traverse((o) => b.push([...o.matrixWorld.elements, ...o.matrix.elements]));
    expect(a).toEqual(b);
  };
  return { still, plain, made, both, expectSame };
}

describe('still matrices', () => {
  it('makes plain objects still, not cameras or skinned meshes', () => {
    const t = twins();
    expect(t.made).toBe(5);
    expect(isStill(t.still.getObjectByName('lamp')!)).toBe(true);
    expect(makeStill(new THREE.PerspectiveCamera())).toBe(false);
    const skinned = new THREE.SkinnedMesh(new THREE.BufferGeometry());
    expect(makeStill(skinned)).toBe(false);
  });

  it('skips the matrix work of what has not moved', () => {
    const t = twins();
    t.expectSame();
    const lamp = t.still.getObjectByName('lamp')!;
    const compose = vi.spyOn(lamp, 'updateMatrix');
    const multiply = vi.spyOn(lamp.matrixWorld, 'multiplyMatrices');
    for (let i = 0; i < 5; i++) t.still.updateMatrixWorld();
    expect(compose).not.toHaveBeenCalled();
    expect(multiply).not.toHaveBeenCalled();
    lamp.position.x += 0.01;
    t.still.updateMatrixWorld();
    expect(compose).toHaveBeenCalledTimes(1);
    expect(multiply).toHaveBeenCalledTimes(1);
  });

  it.each<[string, string, (o: THREE.Object3D) => void]>([
    ['position.set', 'lamp', (o) => o.position.set(0.4, 0.5, 0.6)],
    ['position.x =', 'lamp', (o) => (o.position.x = -0.7)],
    ['position.y +=', 'shade', (o) => (o.position.y += 0.25)],
    ['position.copy', 'lamp', (o) => o.position.copy(new THREE.Vector3(1, 2, 3))],
    ['quaternion.set', 'lamp', (o) => o.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1)],
    ['quaternion.x =', 'lamp', (o) => (o.quaternion.x = 0.5)],
    ['rotation.y =', 'table', (o) => (o.rotation.y = -1.2)],
    ['rotation.set', 'shade', (o) => o.rotation.set(0.1, 0.2, 0.3)],
    ['lookAt', 'lamp', (o) => o.lookAt(3, 1, 2)],
    ['scale.setScalar', 'lamp', (o) => o.scale.setScalar(2)],
    ['scale.z =', 'shade', (o) => (o.scale.z = 0.5)],
    ['translateX', 'table', (o) => o.translateX(0.3)],
    ['rotateY', 'table', (o) => o.rotateY(0.4)],
    ['applyMatrix4', 'lamp', (o) => o.applyMatrix4(new THREE.Matrix4().makeRotationX(0.7))],
    ['an ancestor moved', 'room', (o) => o.position.set(-3, 0.5, 4)],
    ['a still parent turned', 'table', (o) => o.quaternion.set(0, 0.6, 0, 0.8)],
    ['back to −0', 'lamp', (o) => (o.position.x = -0)],
  ])('draws it where it is after %s, the same frame', (_, name, change) => {
    const t = twins();
    t.expectSame();
    t.both(name, change);
    t.expectSame();
    t.both(name, change); // and again (unchanged now)
    t.expectSame();
  });

  it('follows a new parent: add, attach, and a scene ancestor moved', () => {
    const t = twins();
    t.expectSame();
    for (const s of [t.still, t.plain]) s.getObjectByName('shelf')!.add(s.getObjectByName('lamp')!);
    t.expectSame();
    for (const s of [t.still, t.plain]) {
      s.getObjectByName('table')!.attach(s.getObjectByName('lamp')!);
    }
    t.expectSame();
    for (const s of [t.still, t.plain]) s.position.set(0, 2, 0); // the scene itself (not still)
    t.expectSame();
  });

  it('stays right when a world matrix is read between frames (getWorldPosition)', () => {
    const t = twins();
    t.expectSame();
    const at = new THREE.Vector3();
    // A parent moved and a child's world position read (three updates the chain upward only), then
    // the parent moved back before the frame: the child is drawn where it is, not where it was read.
    t.both('table', (o) => o.position.set(2, 0.9, 0.25));
    t.both('lamp', (o) => o.getWorldPosition(at));
    t.both('table', (o) => o.position.set(0.5, 0.9, 0.25));
    t.both('shade', (o) => o.getWorldPosition(at));
    t.expectSame();
    t.both('room', (o) => o.position.set(5, 0, 5));
    t.both('shade', (o) => o.getWorldQuaternion(new THREE.Quaternion()));
    t.expectSame();
    t.both('table', (o) => o.updateWorldMatrix(true, true));
    t.expectSame();
  });

  it('is kept by three when its matrices are managed by hand', () => {
    const t = twins();
    t.expectSame();
    t.both('lamp', (o) => {
      o.matrixAutoUpdate = false;
      o.position.set(0, 1, 0);
      o.updateMatrix();
    });
    t.expectSame();
    t.both('lamp', (o) => {
      o.matrix.makeTranslation(0, 3, 0);
      o.matrixWorldNeedsUpdate = true;
    });
    t.expectSame();
    t.both('lamp', (o) => {
      o.matrixAutoUpdate = true;
      o.position.set(0.2, 0.2, 0.2);
    });
    t.expectSame();
    t.both('table', (o) => (o.matrixWorldAutoUpdate = false));
    t.both('table', (o) => o.position.set(9, 9, 9));
    t.expectSame();
    t.both('table', (o) => (o.matrixWorldAutoUpdate = true));
    t.expectSame();
  });

  it('copies as three does', () => {
    const t = twins();
    t.expectSame();
    const source = new THREE.Mesh();
    source.position.set(4, 5, 6);
    source.updateMatrix();
    t.both('lamp', (o) => (o as THREE.Mesh).copy(source, false));
    t.expectSame();
    const clone = t.still.getObjectByName('shelf')!.clone(); // (the lamp took the source's name)
    expect(isStill(clone)).toBe(false);
  });
});
