/**
 * Owner's feedback (2026-12-04): orbiting a model by holding the mouse highlighted the text round
 * it. A press that starts a drag (an orbit, a piece dragged) goes through here: its default (the
 * browser starting a text selection, a native drag) is prevented, any selection already made is
 * cleared, and the document is marked `ui-dragging` (styles.css: nothing selectable) until the
 * drag ends — pointer capture keeps the drag going off the element. Text stays selectable when
 * nothing is being dragged. The document is passed in (tests give a stand-in).
 */

/** What the guard needs of the document. */
export interface DragDocument {
  readonly documentElement: { readonly classList: Pick<DOMTokenList, 'add' | 'remove'> };
  getSelection(): { removeAllRanges(): void; readonly rangeCount: number } | null;
}

/** What it needs of the press. */
export interface DragPress {
  preventDefault(): void;
  readonly pointerId: number;
}

/** What it needs of the element the drag started on. */
export interface DragTarget {
  setPointerCapture(pointerId: number): void;
  hasPointerCapture(pointerId: number): boolean;
  releasePointerCapture(pointerId: number): void;
}

/** The class the document carries while a drag goes on. */
export const DRAGGING_CLASS = 'ui-dragging';

/**
 * Drags under way (pointer ids per document): several may overlap (two fingers pinching), and the
 * mark comes off only after the last ends.
 */
const active = new WeakMap<DragDocument, Set<number>>();

/** A press starts a drag: no text selection from it, none left, the pointer captured. */
export function startDrag(doc: DragDocument, press: DragPress, target?: DragTarget): void {
  press.preventDefault();
  const selection = doc.getSelection();
  if (selection && selection.rangeCount > 0) selection.removeAllRanges();
  let ids = active.get(doc);
  if (!ids) active.set(doc, (ids = new Set()));
  ids.add(press.pointerId);
  doc.documentElement.classList.add(DRAGGING_CLASS);
  try {
    target?.setPointerCapture(press.pointerId);
  } catch {
    // A pointer already gone (released before the handler ran): nothing to capture.
  }
}

/** The drag of `pointerId` ended (up, cancelled, or the view closed): text selectable again. */
export function endDrag(doc: DragDocument, pointerId: number, target?: DragTarget): void {
  if (target?.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
  const ids = active.get(doc);
  ids?.delete(pointerId);
  if (!ids || ids.size === 0) doc.documentElement.classList.remove(DRAGGING_CLASS);
}

/** What `pansView` reads of a press. */
export interface PanPress {
  readonly button: number;
  readonly shiftKey: boolean;
  readonly pointerType: string;
}

/**
 * Whether a press on a 3D close-up slides (pans) the view rather than turning it (Onshape-like,
 * owner's request 2026-12-07): the mouse's right or middle button, or Shift with the left.
 */
export function pansView(press: PanPress): boolean {
  if (press.pointerType !== 'mouse') return false;
  return press.button === 1 || press.button === 2 || (press.button === 0 && press.shiftKey);
}

/** Every drag ended at once (a view closed mid-drag). */
export function endAllDrags(doc: DragDocument): void {
  active.get(doc)?.clear();
  doc.documentElement.classList.remove(DRAGGING_CLASS);
}
