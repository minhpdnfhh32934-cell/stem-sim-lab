import { create } from 'zustand';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { inputsOf } from '@/modules/binding';
import { clockWrites, opensWith } from '@/modules/clock';
import { useModuleStore } from '@/modules/moduleStore';
import type { ModuleStateBinding, ModuleView } from '@/modules/types';
import type { ParamSource, Params } from '@/physics/types';

/**
 * Undo/redo of the user's inputs in the open topic (physics parameters or a module's
 * inputs). Rapid changes (dragging a slider) are grouped into one step. Opening another
 * topic starts a fresh history.
 */

type Entry =
  | {
      kind: 'physics';
      params: Params;
      sources: Record<string, ParamSource>;
      origin: 'learner' | 'observe' | 'system';
    }
  | { kind: 'module'; state: Record<string, unknown> };

/** Target the history applies to: read and write its inputs, and watch for changes. */
export interface UndoTarget {
  read(): Entry;
  write(e: Entry): void;
  /**
   * `onStop`: a lesson that was playing has stopped. That is no step, but paused halfway through an
   * opening run it now stands at the passing moment, which undo must go back to.
   */
  subscribe(onChange: () => void, onStop: () => void): () => void;
}

export interface UndoState {
  canUndo: boolean;
  canRedo: boolean;
}

export const useUndoStore = create<UndoState>()(() => ({ canUndo: false, canRedo: false }));

/** Changes closer together than this form one undo step. */
export const GROUP_MS = 500;
const MAX_STEPS = 100;

export class UndoHistory {
  private past: Entry[] = [];
  private future: Entry[] = [];
  private current: Entry;
  private grouping = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private applying = false;
  private readonly off: () => void;

  constructor(
    private readonly target: UndoTarget,
    private readonly onState: (s: UndoState) => void = (s) => {
      useUndoStore.setState(s);
    },
  ) {
    this.current = target.read();
    this.off = target.subscribe(
      () => {
        this.changed();
      },
      () => {
        this.current = this.target.read();
      },
    );
    this.publish();
  }

  private publish() {
    this.onState({ canUndo: this.past.length > 0, canRedo: this.future.length > 0 });
  }

  private changed() {
    const now = this.target.read();
    // A lesson that plays moves its own time: only the learner's changes are steps.
    // Nor is one that lands where undo would go back to: an opening run stopped at its own moment.
    if (
      this.applying ||
      clockWrites() ||
      opensWith() ||
      JSON.stringify(now) === JSON.stringify(this.current)
    ) {
      this.current = now;
      return;
    }
    if (!this.grouping) {
      this.past.push(this.current);
      if (this.past.length > MAX_STEPS) this.past.shift();
      this.future = [];
      this.grouping = true;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.grouping = false;
    }, GROUP_MS);
    this.current = now;
    this.publish();
  }

  private apply(e: Entry) {
    clearTimeout(this.timer);
    this.grouping = false;
    this.applying = true;
    try {
      this.target.write(e);
    } finally {
      this.applying = false;
    }
    this.current = this.target.read();
    this.publish();
  }

  undo(): boolean {
    const prev = this.past.pop();
    if (!prev) return false;
    this.future.push(this.target.read());
    this.apply(prev);
    return true;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(this.target.read());
    this.apply(next);
    return true;
  }

  dispose() {
    clearTimeout(this.timer);
    this.off();
  }
}

function moduleTarget(view: ModuleView, binding: ModuleStateBinding): UndoTarget {
  return {
    read: () => ({ kind: 'module', state: inputsOf(view) }),
    write: (e) => {
      if (e.kind === 'module') binding.set(e.state);
    },
    subscribe: (cb, onStop) => {
      const off = binding.subscribe(cb);
      const playing = () => view.clock?.get()?.playing ?? false;
      let was = playing();
      const offClock = view.clock?.subscribe(() => {
        const is = playing();
        if (was && !is) onStop();
        was = is;
      });
      return () => {
        off();
        offClock?.();
      };
    },
  };
}

const physicsTarget: UndoTarget = {
  read: () => {
    const s = useSimStore.getState();
    return {
      kind: 'physics',
      params: s.params,
      sources: s.sources,
      origin: s.lastChangeOrigin,
    };
  },
  write: (e) => {
    if (e.kind === 'physics') sim.applyParams(e.params, e.sources, e.origin);
  },
  subscribe: (cb) =>
    useSimStore.subscribe((s, prev) => {
      if (s.scene === prev.scene && (s.params !== prev.params || s.sources !== prev.sources)) cb();
    }),
};

let history: UndoHistory | null = null;
let key: string | null = null;
let attachedTo: unknown = null;

function attach() {
  const mod = useModuleStore.getState().active;
  const scene = useSimStore.getState().scene;
  const nextKey = mod ? `m:${mod.id}` : scene ? `p:${scene.id}` : null;
  // A new object for the same topic id means it was reopened: start fresh too.
  const identity = mod ? mod.view : scene;
  if (nextKey === key && identity === attachedTo) return;
  history?.dispose();
  history = null;
  key = nextKey;
  attachedTo = identity;
  if (mod?.view.state) history = new UndoHistory(moduleTarget(mod.view, mod.view.state));
  else if (scene) history = new UndoHistory(physicsTarget);
  else useUndoStore.setState({ canUndo: false, canRedo: false });
}

/** What is open now is the start: undo must not go back to the lesson before a file was put in it. */
export function restartUndo(): void {
  if (!history) return;
  attachedTo = null;
  attach();
}

/** Starts following the open topic. Call once at startup; returns a cleanup function. */
export function initUndo(): () => void {
  attach();
  const offs = [
    useModuleStore.subscribe(attach),
    useSimStore.subscribe((s, prev) => {
      if (s.scene !== prev.scene) attach();
    }),
  ];
  return () => {
    for (const off of offs) off();
    history?.dispose();
    history = null;
    key = null;
    attachedTo = null;
  };
}

export function undo(): boolean {
  return history?.undo() ?? false;
}

export function redo(): boolean {
  return history?.redo() ?? false;
}
