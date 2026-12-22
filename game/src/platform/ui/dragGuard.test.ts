import { describe, expect, it } from 'vitest';
import {
  DRAGGING_CLASS,
  endAllDrags,
  endDrag,
  pansView,
  startDrag,
  type DragDocument,
} from './dragGuard';

// Owner's feedback (2026-12-04): holding the mouse to orbit highlighted the text near the view.

function fakeDocument() {
  const classes = new Set<string>();
  let ranges = 1; // a selection already made before the drag
  const doc: DragDocument = {
    documentElement: {
      classList: {
        add: (...names: string[]) => names.forEach((n) => classes.add(n)),
        remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
      },
    },
    getSelection: () => ({
      get rangeCount() {
        return ranges;
      },
      removeAllRanges: () => {
        ranges = 0;
      },
    }),
  };
  return { doc, classes, ranges: () => ranges };
}

function fakeTarget() {
  const captured = new Set<number>();
  return {
    captured,
    setPointerCapture: (id: number) => captured.add(id),
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => captured.delete(id),
  };
}

describe('the drag guard', () => {
  it('prevents the press’s default, clears the selection, marks the document and captures', () => {
    const { doc, classes, ranges } = fakeDocument();
    const target = fakeTarget();
    let prevented = false;
    startDrag(doc, { pointerId: 3, preventDefault: () => (prevented = true) }, target);
    expect(prevented).toBe(true);
    expect(ranges()).toBe(0);
    expect(classes.has(DRAGGING_CLASS)).toBe(true);
    expect(target.captured.has(3)).toBe(true);
    endDrag(doc, 3, target);
    expect(classes.has(DRAGGING_CLASS)).toBe(false); // text selectable again
    expect(target.captured.has(3)).toBe(false);
  });

  it('keeps the mark until the last of overlapping drags ends (two fingers), or all at once', () => {
    const { doc, classes } = fakeDocument();
    const none = () => undefined;
    startDrag(doc, { pointerId: 1, preventDefault: none });
    startDrag(doc, { pointerId: 2, preventDefault: none });
    endDrag(doc, 1);
    expect(classes.has(DRAGGING_CLASS)).toBe(true);
    endDrag(doc, 2);
    expect(classes.has(DRAGGING_CLASS)).toBe(false);
    startDrag(doc, { pointerId: 4, preventDefault: none });
    endAllDrags(doc); // the view closed mid-drag
    expect(classes.has(DRAGGING_CLASS)).toBe(false);
  });

  it('a pointer gone before capture is not an error', () => {
    const { doc } = fakeDocument();
    const target = {
      ...fakeTarget(),
      setPointerCapture: () => {
        throw new Error('InvalidPointerId');
      },
    };
    expect(() =>
      startDrag(doc, { pointerId: 9, preventDefault: () => undefined }, target),
    ).not.toThrow();
    endDrag(doc, 9, target);
  });
});

describe('pansView (Onshape-like pan)', () => {
  const press = (button: number, shiftKey = false, pointerType = 'mouse') => ({
    button,
    shiftKey,
    pointerType,
  });

  it('pans with the right or middle button, or Shift with the left', () => {
    expect(pansView(press(2))).toBe(true);
    expect(pansView(press(1))).toBe(true);
    expect(pansView(press(0, true))).toBe(true);
  });

  it('turns with a plain left drag and with a finger', () => {
    expect(pansView(press(0))).toBe(false);
    expect(pansView(press(0, true, 'touch'))).toBe(false);
    expect(pansView(press(3))).toBe(false);
  });
});
