import * as THREE from 'three';

/**
 * Matrices of what stands still, not recomputed every frame — with no way to go stale.
 *
 * three recomputes every object's local matrix (`compose`) and world matrix (parent × local) every
 * frame. Turning `matrixAutoUpdate` off would skip that, but then any later move (a `position.x =`,
 * which three cannot see) would be drawn at the old place. Instead a still object keeps its matrix
 * work automatic and does it only when its inputs differ: its local matrix is composed again when
 * its position, quaternion, scale or pivot differ from those it was last composed from, and its
 * world matrix multiplied again when its local matrix was, its parent is another object, or its
 * parent's world matrix differs (all 16 numbers) from the one it was last multiplied by. compose
 * and multiply are pure: the same inputs give the same numbers, so every matrix is exactly what
 * three would have computed — a moved still object is drawn where it is, the same frame, by any
 * path (a write to a component, `set`, `lookAt`, `attach`, a new parent, an ancestor moved).
 *
 * Kept as three does: `matrixWorldNeedsUpdate` forces a recompute; with `matrixAutoUpdate` or
 * `matrixWorldAutoUpdate` off the object is updated by three's own methods (and its record
 * dropped); `applyMatrix4` and `copy`, the Object3D methods that write a matrix directly, drop the
 * record too. Children are called as three calls them under an object that recomputed (`force`
 * true): an ordinary child does exactly what it does now; a still child decides by its own inputs.
 * Only objects whose class keeps Object3D's matrix methods are made still (not cameras, which
 * invert their world matrix, nor skinned meshes); nothing in the game writes `matrix` or
 * `matrixWorld` of a scene object directly (searched, 2026-12-07).
 */

const base = THREE.Object3D.prototype;
const STILL = Symbol('still');

/** What a still object's matrices were last computed from. */
interface Record {
  /** position xyz, quaternion xyzw, scale xyz, pivot xyz (when it has one). */
  readonly inputs: Float64Array;
  pivot: boolean;
  /** `matrix` is compose(inputs). */
  matrix: boolean;
  /** `matrixWorld` is parent.matrixWorld (as in `parentWorld`) × matrix, or matrix (no parent). */
  world: boolean;
  parent: THREE.Object3D | null;
  readonly parentWorld: Float64Array;
}

type Still = THREE.Object3D & { [STILL]?: Record };

/** Same number, bit for bit as far as compose and multiply can tell (0 and −0 differ). */
function same(a: number | undefined, b: number | undefined): boolean {
  if (a !== b || a === undefined) return false;
  return a !== 0 || Object.is(a, b);
}

function pivotOf(object: THREE.Object3D): THREE.Vector3 | null {
  return (object as { pivot?: THREE.Vector3 | null }).pivot ?? null;
}

function inputsSame(object: THREE.Object3D, r: Record): boolean {
  const i = r.inputs;
  const p = object.position;
  const q = object.quaternion;
  const s = object.scale;
  if (
    !same(i[0], p.x) ||
    !same(i[1], p.y) ||
    !same(i[2], p.z) ||
    !same(i[3], q.x) ||
    !same(i[4], q.y) ||
    !same(i[5], q.z) ||
    !same(i[6], q.w) ||
    !same(i[7], s.x) ||
    !same(i[8], s.y) ||
    !same(i[9], s.z)
  )
    return false;
  const pivot = pivotOf(object);
  if (pivot === null) return !r.pivot;
  return r.pivot && same(i[10], pivot.x) && same(i[11], pivot.y) && same(i[12], pivot.z);
}

function keepInputs(object: THREE.Object3D, r: Record): void {
  const i = r.inputs;
  const p = object.position;
  const q = object.quaternion;
  const s = object.scale;
  i[0] = p.x;
  i[1] = p.y;
  i[2] = p.z;
  i[3] = q.x;
  i[4] = q.y;
  i[5] = q.z;
  i[6] = q.w;
  i[7] = s.x;
  i[8] = s.y;
  i[9] = s.z;
  const pivot = pivotOf(object);
  r.pivot = pivot !== null;
  if (pivot) {
    i[10] = pivot.x;
    i[11] = pivot.y;
    i[12] = pivot.z;
  }
}

function sameWorld(world: THREE.Matrix4, kept: Float64Array): boolean {
  const e = world.elements;
  for (let k = 0; k < 16; k++) if (!same(e[k], kept[k])) return false;
  return true;
}

/** Brings `object`'s matrices up to date as three would; true when its world matrix was computed. */
function refresh(object: THREE.Object3D, r: Record): boolean {
  if (!r.matrix || !inputsSame(object, r)) {
    object.updateMatrix(); // three's: compose, and matrixWorldNeedsUpdate
    keepInputs(object, r);
    r.matrix = true;
  }
  const parent = object.parent;
  if (
    !object.matrixWorldNeedsUpdate &&
    r.world &&
    parent === r.parent &&
    (parent === null || sameWorld(parent.matrixWorld, r.parentWorld))
  )
    return false;
  if (parent === null) object.matrixWorld.copy(object.matrix);
  else {
    object.matrixWorld.multiplyMatrices(parent.matrixWorld, object.matrix);
    r.parentWorld.set(parent.matrixWorld.elements);
  }
  object.matrixWorldNeedsUpdate = false;
  r.parent = parent;
  r.world = true;
  return true;
}

/** The record, if it may decide; else none (three's own update runs, and the record is dropped). */
function deciding(object: Still): Record | null {
  const r = object[STILL];
  if (!r) return null;
  if (object.matrixAutoUpdate && object.matrixWorldAutoUpdate) return r;
  r.matrix = false;
  r.world = false;
  return null;
}

function updateMatrixWorld(this: Still, force?: boolean): void {
  const r = deciding(this);
  if (!r) {
    base.updateMatrixWorld.call(this, force);
    return;
  }
  refresh(this, r);
  const children = this.children;
  // As three calls them under an object that recomputed: an ordinary child unchanged; a still
  // one decides by its own inputs.
  for (let i = 0, l = children.length; i < l; i++) children[i]?.updateMatrixWorld(true);
}

function updateWorldMatrix(
  this: Still,
  updateParents: boolean,
  updateChildren: boolean,
  force = false,
): void {
  const r = deciding(this);
  if (!r) {
    base.updateWorldMatrix.call(this, updateParents, updateChildren, force);
    return;
  }
  const parent = this.parent;
  if (updateParents && parent !== null) parent.updateWorldMatrix(true, false);
  refresh(this, r);
  if (updateChildren) {
    const children = this.children;
    for (let i = 0, l = children.length; i < l; i++) {
      children[i]?.updateWorldMatrix(false, true, true);
    }
  }
}

/** Its class's own method (a mesh's `copy` is Mesh's): the instance's is the wrapper below. */
function classMethod<K extends 'applyMatrix4' | 'copy'>(object: Still, key: K): Still[K] {
  return (Object.getPrototypeOf(object) as Still)[key];
}

function applyMatrix4(this: Still, matrix: THREE.Matrix4): Still {
  forget(this);
  classMethod(this, 'applyMatrix4').call(this, matrix);
  forget(this);
  return this;
}

function copy(this: Still, source: THREE.Object3D, recursive?: boolean): Still {
  classMethod(this, 'copy').call(this, source, recursive);
  forget(this);
  return this;
}

function forget(object: Still): void {
  const r = object[STILL];
  if (!r) return;
  r.matrix = false;
  r.world = false;
}

/**
 * Whether `object` keeps Object3D's matrix methods (and so may be made still), with no method of
 * its own on the instance (which a wrapper would hide).
 */
function plain(object: THREE.Object3D): boolean {
  const own = (key: string) => Object.prototype.hasOwnProperty.call(object, key);
  return (
    object.updateMatrix === base.updateMatrix &&
    object.updateMatrixWorld === base.updateMatrixWorld &&
    object.updateWorldMatrix === base.updateWorldMatrix &&
    object.applyMatrix4 === base.applyMatrix4 &&
    !own('copy') &&
    !own('applyMatrix4')
  );
}

/** Makes `object` still (see above); false when it cannot be (or already is). */
export function makeStill(object: THREE.Object3D): boolean {
  const still = object as Still;
  if (still[STILL] || !plain(object)) return false;
  still[STILL] = {
    inputs: new Float64Array(13),
    pivot: false,
    matrix: false,
    world: false,
    parent: null,
    parentWorld: new Float64Array(16),
  };
  still.updateMatrixWorld = updateMatrixWorld;
  still.updateWorldMatrix = updateWorldMatrix;
  still.applyMatrix4 = applyMatrix4;
  still.copy = copy;
  return true;
}

/** Makes `root` and everything under it still, where it can be; how many were made still. */
export function makeStillTree(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((object) => {
    if (makeStill(object)) n++;
  });
  return n;
}

/** Whether `object` was made still. */
export function isStill(object: THREE.Object3D): boolean {
  return (object as Still)[STILL] !== undefined;
}
