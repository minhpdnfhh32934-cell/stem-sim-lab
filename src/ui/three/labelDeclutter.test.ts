import { describe, expect, it } from 'vitest';
import { declutter, declutterLayer, type LabelBox } from './labelDeclutter';
import type { Rect } from './labels';

const box = (left: number, top: number, w = 60, h = 20): Rect => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
});
const tag = (r: Rect, rank = 1): LabelBox => ({ rect: r, rank, tick: false });
const tick = (r: Rect): LabelBox => ({ rect: r, rank: 2, tick: true });
/** A muted tag with a number the app computed (H, L, h₀ of the throw lessons). */
const value = (r: Rect): LabelBox => ({ rect: r, rank: 1, tick: true });

const hits = (a: Rect, b: Rect) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe('declutter', () => {
  it('leaves labels that do not touch where they are', () => {
    expect(declutter([tag(box(0, 0)), tag(box(100, 0)), tick(box(0, 50))])).toEqual([
      { dy: 0, hidden: false },
      { dy: 0, hidden: false },
      { dy: 0, hidden: false },
    ]);
  });

  it('moves an overlapping name by the least amount and never onto another label', () => {
    const boxes = [tag(box(0, 100)), tag(box(20, 108)), tag(box(10, 112))];
    const fix = declutter(boxes);
    const placed = boxes.map((b, i) => ({
      ...b.rect,
      top: b.rect.top + fix[i]!.dy,
      bottom: b.rect.bottom + fix[i]!.dy,
    }));
    for (let i = 0; i < placed.length; i++)
      for (let k = i + 1; k < placed.length; k++) expect(hits(placed[i]!, placed[k]!)).toBe(false);
    // The second label clears the first by moving down 14 px (below it), not up 30 px.
    expect(fix[1]!.dy).toBe(14);
  });

  it('places titles before names, whatever their order', () => {
    const fix = declutter([tag(box(0, 0)), tag(box(0, 5), 0)]);
    expect(fix[1]).toEqual({ dy: 0, hidden: false });
    expect(fix[0]!.dy).not.toBe(0);
  });

  it('hides a ruler mark that would cover another mark', () => {
    const fix = declutter([tick(box(0, 0, 20)), tick(box(10, 0, 20)), tick(box(40, 0, 20))]);
    expect(fix.map((f) => f.hidden)).toEqual([false, true, false]);
  });

  it('moves a muted side note off a name instead of hiding it', () => {
    const fix = declutter([tag(box(0, 0)), tick(box(10, 5))]);
    expect(fix[1]).toEqual({ dy: 17, hidden: false });
  });

  it('never hides a computed value: the ruler mark under it yields, wherever it comes', () => {
    // The ground's marks come first in the layer (the scene draws them first).
    const fix = declutter([tick(box(0, 0, 20)), tick(box(40, 0, 20)), value(box(10, 0, 60))]);
    expect(fix.map((f) => f.hidden)).toEqual([true, true, false]);
    expect(fix[2]).toEqual({ dy: 0, hidden: false });
    // Two values on each other: both stay (one moves off the other).
    const two = declutter([value(box(0, 0)), value(box(10, 5))]);
    expect(two.map((f) => f.hidden)).toEqual([false, false]);
  });

  it('never moves a mark of an upright scale: at another height it would be wrong', () => {
    const mark = (r: Rect): LabelBox => ({ ...tick(r), fixed: true });
    const fix = declutter([mark(box(0, 0)), mark(box(0, 40)), tag(box(10, 5))]);
    expect(fix[0]).toEqual({ dy: 0, hidden: true });
    expect(fix[1]).toEqual({ dy: 0, hidden: false });
    expect(fix[2]).toEqual({ dy: 0, hidden: false });
  });

  it('keeps a label in place when no free spot is close enough', () => {
    const wall = Array.from({ length: 9 }, (_, i) => tag(box(0, i * 20)));
    const fix = declutter([...wall, tag(box(0, 80))]);
    expect(fix.at(-1)).toEqual({ dy: 0, hidden: false });
  });

  it('keeps only the highest-priority member of an overlapping scene-tag group', () => {
    const priorities = [10, 20, 30, 40, 50, 60];
    const fix = declutter(priorities.map((priority) => ({ ...tag(box(0, 0)), priority })));
    expect(fix.map(({ hidden }) => hidden)).toEqual([true, true, true, true, true, false]);
  });
});

describe('declutterLayer', () => {
  it('shifts the overlapping element and puts it back once there is room', () => {
    const layer = document.createElement('div');
    const a = document.createElement('div');
    const b = document.createElement('div');
    a.className = 'three-label';
    b.className = 'three-label';
    layer.append(a, b);
    let bTop = 4;
    const rect = (top: number) => ({ ...box(0, top), x: 0, y: top, width: 60, height: 20 });
    a.getBoundingClientRect = () => rect(0) as DOMRect;
    // The measured box includes the shift last applied, as a browser's would.
    b.getBoundingClientRect = () =>
      rect(bTop + (parseFloat(b.style.translate.split(' ')[1] ?? '0') || 0)) as DOMRect;
    declutterLayer(layer);
    expect(b.style.translate).toBe('0px 18px');
    declutterLayer(layer);
    expect(b.style.translate).toBe('0px 18px');
    bTop = 200;
    declutterLayer(layer);
    expect(b.style.translate).toBe('');
  });

  it('a computed value (three-tag--value) stays visible over a ruler mark', () => {
    const layer = document.createElement('div');
    const mark = document.createElement('div');
    const L = document.createElement('div');
    mark.className = 'three-tag three-tag--tick';
    L.className = 'three-tag three-tag--tick three-tag--value';
    layer.append(mark, L);
    const rect = (left: number) => ({ ...box(left, 0), x: left, y: 0, width: 60, height: 20 });
    mark.getBoundingClientRect = () => rect(0) as DOMRect;
    L.getBoundingClientRect = () => rect(10) as DOMRect;
    declutterLayer(layer);
    expect(L.style.visibility).toBe('');
    expect(mark.style.visibility).toBe('hidden');
    // The value goes out of the picture: the mark is back, also when it is the only label left.
    L.style.display = 'none';
    declutterLayer(layer);
    expect(mark.style.visibility).toBe('');
  });

  it('uses an on-screen result chip as a priority obstacle for scene labels', () => {
    const layer = document.createElement('div');
    const height = document.createElement('div');
    height.dataset.labelPriority = '50';
    const result = document.createElement('div');
    result.dataset.labelPriority = '40';
    layer.append(height);
    const rect = { ...box(0, 0), x: 0, y: 0, width: 60, height: 20 } as DOMRect;
    height.getBoundingClientRect = () => rect;
    result.getBoundingClientRect = () => rect;

    declutterLayer(layer, result);

    expect(height.style.visibility).toBe('');
    expect(result.style.visibility).toBe('hidden');
  });
});
