import { create } from 'zustand';

export interface VirtualPointerState {
  /** Who moves the pointer; null when nobody does (nothing is drawn, a drag in progress ends). */
  source: 'hand' | null;
  /** Position on the stage canvas, 0..1 from its top-left corner. */
  x: number;
  y: number;
  pressed: boolean;
  /** How closed the hand is: 0 open, 1 closed enough to take hold. */
  closure?: number;
}

const createVirtualPointer = () =>
  create<VirtualPointerState & { set: (p: VirtualPointerState) => void; clear: () => void }>(
    (set) => ({
      source: null,
      x: 0,
      y: 0,
      pressed: false,
      closure: 0,
      set: (p) => {
        set(p);
      },
      clear: () => {
        set({ source: null, pressed: false, closure: 0 });
      },
    }),
  );

/** One pointer per hand. */
export const createVirtualPointers = () =>
  [createVirtualPointer(), createVirtualPointer()] as const;
export type VirtualPointers = ReturnType<typeof createVirtualPointers>;

/**
 * Pointers that are not the mouse (webcam hand control, one per hand): `StageCanvas` draws them
 * and sends their moves and presses down the same drag paths as a mouse.
 */
export const VIRTUAL_POINTERS = createVirtualPointers();

export function clearVirtualPointers(pointers: VirtualPointers = VIRTUAL_POINTERS): void {
  for (const pointer of pointers) pointer.getState().clear();
}
