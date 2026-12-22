import type * as THREE from 'three';

/** A parent holding roots out of the walk: its children as three is shown them while it draws. */
interface Parent {
  readonly parent: THREE.Object3D;
  readonly hadOwnAdd: boolean;
  readonly add: THREE.Object3D['add'];
  readonly hadOwnRemove: boolean;
  readonly remove: THREE.Object3D['remove'];
  /** Its own child list while three is shown `kept` (between begin and end), else null. */
  full: THREE.Object3D[] | null;
  /** Its children but the roots out, as made for its version `madeAt` and the set's `madeOut`. */
  kept: THREE.Object3D[];
  madeAt: number;
  madeOut: number;
  /** Bumped by every add or remove (its child list changed). */
  version: number;
}

/**
 * Roots left out of three's walk while the frame draws (N11 round 4, 2026-12-14): the rooms not
 * drawn — asleep, or awake behind a shut door (roomSleep.ts). On ASLEEP_LAYER their meshes were
 * never drawn, but every frame three still updated their matrices (`updateMatrixWorld`) and walked
 * them for its render lists and shadow passes, and the shadow cache walked them too: in the Physics
 * wing ~1350 objects, most of them in rooms not drawn (the Tier 2 profile: three's matrix update and
 * scene walk ~35 % of a frame at Low).
 *
 * The scene graph is not changed: between `begin` and `end` (the frame's renders) each parent of a
 * root left out shows three another child list without it, and its own list is put back after —
 * the swap effectsPass.ts makes for a glass mesh's children. Outside that window every traversal
 * (the room sleep's buffers, a preset's finishes, the warm-up's compile) sees everything, as
 * before; an owner adds and removes as ever (a parent's add and remove keep its own list, and mark
 * the shown list to be made again). A root back in the walk has its matrices brought up to date by
 * the next frame's matrix update, as three does for any object (a still one by its own inputs).
 */
export class OutOfWalk {
  private readonly out = new Set<THREE.Object3D>();
  private readonly parents = new Map<THREE.Object3D, Parent>();
  /** Bumped when a root leaves or joins. */
  private version = 0;
  /** The parents of the roots out, as found for `parentsFor`. */
  private shown: Parent[] = [];
  /** The parent each out root had when `shown` was built. */
  private rootParents = new Map<THREE.Object3D, THREE.Object3D | null>();
  private parentsFor = -1;
  private drawing = false;

  /** How many roots are out now. */
  get size(): number {
    return this.out.size;
  }

  /** How many parents currently have their child-list methods watched. */
  get watched(): number {
    return this.parents.size;
  }

  /** Whether `root` is out of the walk. */
  has(root: THREE.Object3D): boolean {
    return this.out.has(root);
  }

  /** `root` (and all under it) left out of the frame's walk until it joins again. An event. */
  leave(root: THREE.Object3D): void {
    if (this.out.has(root)) return;
    this.out.add(root);
    this.version++;
  }

  /** `root` walked again from the next frame's draw. An event. */
  join(root: THREE.Object3D): void {
    if (this.out.delete(root)) this.version++;
  }

  /** Before the frame's renders: each parent of a root out shows three its other children. */
  begin(): void {
    if (this.drawing) return;
    if (this.parentsFor !== this.version || this.rootsMoved()) this.findParents();
    if (this.out.size === 0) return;
    for (let i = 0; i < this.shown.length; i++) {
      const entry = this.shown[i] as Parent;
      const { parent } = entry;
      if (entry.madeAt !== entry.version || entry.madeOut !== this.version) this.keep(entry);
      entry.full = parent.children;
      parent.children = entry.kept;
    }
    this.drawing = true;
  }

  /** After the frame's renders: every parent's own child list back. */
  end(): void {
    if (!this.drawing) return;
    this.drawing = false;
    for (let i = 0; i < this.shown.length; i++) {
      const entry = this.shown[i] as Parent;
      if (entry.full) entry.parent.children = entry.full;
      entry.full = null;
    }
    if (this.parentsFor !== this.version || this.rootsMoved()) this.findParents();
  }

  /** `entry`'s children but the roots out, made again from its own list (an event). */
  private keep(entry: Parent): void {
    const own = entry.full ?? entry.parent.children;
    entry.kept = own.filter((child) => !this.out.has(child));
    entry.madeAt = entry.version;
    entry.madeOut = this.version;
  }

  /** The parents of the roots out now, each watched for changes to its child list. */
  private findParents(): void {
    const found = new Set<Parent>();
    const rootParents = new Map<THREE.Object3D, THREE.Object3D | null>();
    for (const root of this.out) {
      const parent = root.parent;
      rootParents.set(root, parent);
      if (parent) found.add(this.watch(parent));
    }
    for (const [parent, entry] of this.parents) {
      if (found.has(entry)) continue;
      if (entry.hadOwnAdd) parent.add = entry.add;
      else Reflect.deleteProperty(parent, 'add');
      if (entry.hadOwnRemove) parent.remove = entry.remove;
      else Reflect.deleteProperty(parent, 'remove');
      this.parents.delete(parent);
    }
    this.shown = [...found];
    this.rootParents = rootParents;
    this.parentsFor = this.version;
  }

  /** Whether an out root has changed parents since the current child lists were built. */
  private rootsMoved(): boolean {
    for (const root of this.out) {
      if (root.parent !== this.rootParents.get(root)) return true;
    }
    return false;
  }

  /** A parent's entry; its add and remove (attach, clear, removeFromParent go through them) mark it. */
  private watch(parent: THREE.Object3D): Parent {
    const known = this.parents.get(parent);
    if (known) return known;
    const made: Parent = {
      parent,
      hadOwnAdd: Object.hasOwn(parent, 'add'),
      // Keep the exact instance method so it can be restored after the wrapper is no longer needed.
      // eslint-disable-next-line @typescript-eslint/unbound-method
      add: parent.add,
      hadOwnRemove: Object.hasOwn(parent, 'remove'),
      // eslint-disable-next-line @typescript-eslint/unbound-method
      remove: parent.remove,
      full: null,
      kept: [],
      madeAt: -1,
      madeOut: -1,
      version: 0,
    };
    this.parents.set(parent, made);
    // Its own methods (Object3D's, or an instance's), called on it as ever.
    const add = parent.add.bind(parent);
    const remove = parent.remove.bind(parent);
    // While three is shown `kept` (an add or remove from inside a render), the change is made to
    // the parent's own list and the shown one made again.
    const change = <T>(apply: () => T): T => {
      made.version++;
      if (!made.full) return apply();
      parent.children = made.full;
      try {
        return apply();
      } finally {
        made.full = parent.children;
        this.keep(made);
        parent.children = made.kept;
      }
    };
    parent.add = (...objects: THREE.Object3D[]) => change(() => add(...objects));
    parent.remove = (...objects: THREE.Object3D[]) => change(() => remove(...objects));
    return made;
  }
}
