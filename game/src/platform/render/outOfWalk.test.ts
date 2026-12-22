import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { OutOfWalk } from './outOfWalk';
import { makeStill } from './stillMatrices';

// 2026-12-14 (N11 round 4): roots of the rooms not drawn left out of three's walk while a frame
// draws — its matrix update and render-list walk go through `children`, which each parent shows
// without them between begin and end; outside, the scene graph is whole.

function scene() {
  const root = new THREE.Scene();
  const rooms = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  rooms.add(shell);
  const view = new THREE.Group();
  view.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
  const decor = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  const other = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  root.add(rooms, view, decor, other);
  root.updateMatrixWorld();
  return { root, rooms, shell, view, decor, other };
}

const visited = (root: THREE.Object3D) => {
  const out: THREE.Object3D[] = [];
  root.traverseVisible((o) => out.push(o));
  return out;
};

describe('OutOfWalk', () => {
  it('leaves a root out of the frame walk (matrices, render lists), the graph whole outside it', () => {
    const t = scene();
    const walk = new OutOfWalk();
    for (const r of [t.shell, t.view, t.decor]) walk.leave(r);
    expect(walk.size).toBe(3);
    t.view.position.x = 2;
    t.shell.position.x = 3;
    walk.begin();
    expect(t.root.children).toEqual([t.rooms, t.other]);
    expect(t.rooms.children).toEqual([]);
    t.root.updateMatrixWorld(); // three's, at the frame's render
    expect(t.view.matrixWorld.elements[12]).toBe(0); // not walked: its matrices left as they were
    expect(t.shell.matrixWorld.elements[12]).toBe(0);
    const drawn = visited(t.root);
    expect(drawn).not.toContain(t.view);
    expect(drawn).not.toContain(t.view.children[0]);
    expect(drawn).toContain(t.other);
    walk.end();
    expect(t.root.children).toEqual([t.rooms, t.view, t.decor, t.other]);
    expect(t.rooms.children).toEqual([t.shell]);
    expect(t.view.parent).toBe(t.root); // never taken off its parent
    const all: THREE.Object3D[] = [];
    t.root.traverse((o) => all.push(o));
    expect(all).toContain(t.view.children[0]); // the game's traversals see everything
  });

  it('a root joined again is walked on the next draw, its matrices brought up to date then', () => {
    const t = scene();
    const walk = new OutOfWalk();
    makeStill(t.decor); // a still one decides by its own inputs
    walk.leave(t.view);
    walk.leave(t.decor);
    walk.begin();
    t.root.updateMatrixWorld();
    walk.end();
    t.view.position.x = 2;
    t.decor.position.z = -1;
    walk.join(t.view);
    walk.join(t.decor);
    walk.begin();
    t.root.updateMatrixWorld();
    walk.end();
    expect(t.view.matrixWorld.elements[12]).toBe(2);
    expect(t.view.children[0]!.matrixWorld.elements[12]).toBe(2);
    expect(t.decor.matrixWorld.elements[14]).toBe(-1);
    expect(walk.size).toBe(0);
  });

  it('follows its parents: a child added or removed by its owner, inside a draw or not', () => {
    const t = scene();
    const walk = new OutOfWalk();
    walk.leave(t.decor);
    walk.begin();
    const shown = t.root.children;
    walk.end();
    // Nothing changed: the same list shown again (no allocation a frame).
    walk.begin();
    expect(t.root.children).toBe(shown);
    walk.end();
    const added = new THREE.Mesh();
    t.root.add(added); // an entity spawned
    t.root.remove(t.other); // one despawned
    walk.begin();
    expect(t.root.children).toEqual([t.rooms, t.view, added]);
    // From inside the draw (an onBeforeRender): kept on the parent's own list too.
    const late = new THREE.Mesh();
    t.root.add(late);
    expect(t.root.children).toEqual([t.rooms, t.view, added, late]);
    walk.end();
    expect(t.root.children).toEqual([t.rooms, t.view, t.decor, added, late]);
    // A root removed by its owner while out is not brought back by joining.
    t.root.remove(t.decor);
    walk.join(t.decor);
    walk.begin();
    walk.end();
    expect(t.root.children).toEqual([t.rooms, t.view, added, late]);
    expect(t.decor.parent).toBeNull();
  });

  it('releases parents after their out roots join', () => {
    const parent = new THREE.Object3D();
    const root = new THREE.Object3D();
    parent.add(root);
    const walk = new OutOfWalk();
    walk.leave(root);
    walk.begin();
    walk.end();
    expect(walk.watched).toBe(1);

    walk.join(root);
    walk.begin();
    walk.end();

    expect(Reflect.get(parent, 'add')).toBe(Reflect.get(THREE.Object3D.prototype, 'add'));
    expect(Reflect.get(parent, 'remove')).toBe(Reflect.get(THREE.Object3D.prototype, 'remove'));
    expect(walk.watched).toBe(0);
  });

  it('watches a new parent when an out root is re-parented', () => {
    const oldParent = new THREE.Object3D();
    const newParent = new THREE.Object3D();
    const root = new THREE.Object3D();
    oldParent.add(root);
    const walk = new OutOfWalk();
    walk.leave(root);
    walk.begin();
    walk.end();

    newParent.add(root);
    walk.begin();
    expect(newParent.children).not.toContain(root);
    walk.end();

    expect(newParent.children).toContain(root);
  });

  it('does nothing with no root out, and leave/join are idempotent', () => {
    const t = scene();
    const walk = new OutOfWalk();
    const own = t.root.children;
    walk.begin();
    expect(t.root.children).toBe(own);
    walk.end();
    walk.leave(t.view);
    walk.leave(t.view);
    expect(walk.size).toBe(1);
    walk.join(t.view);
    walk.join(t.view);
    expect(walk.has(t.view)).toBe(false);
    walk.begin();
    expect(t.root.children).toBe(own);
    walk.end();
  });
});
