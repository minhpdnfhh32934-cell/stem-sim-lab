import { describe, expect, it } from 'vitest';
import { clearVirtualPointers, VIRTUAL_POINTERS } from './virtualPointer';

const [useVirtualPointer, second] = VIRTUAL_POINTERS;

describe('virtual pointers', () => {
  it('starts with no source, sets a position and clears without leaving a press', () => {
    expect(useVirtualPointer.getState()).toMatchObject({ source: null, pressed: false });
    useVirtualPointer.getState().set({ source: 'hand', x: 0.25, y: 0.75, pressed: true });
    expect(useVirtualPointer.getState()).toMatchObject({
      source: 'hand',
      x: 0.25,
      y: 0.75,
      pressed: true,
    });
    useVirtualPointer.getState().clear();
    expect(useVirtualPointer.getState()).toMatchObject({ source: null, pressed: false });
  });

  it('each hand has its own pointer, and both are cleared together', () => {
    second.getState().set({ source: 'hand', x: 0.1, y: 0.2, pressed: true });
    expect(useVirtualPointer.getState().source).toBeNull();
    clearVirtualPointers();
    expect(second.getState()).toMatchObject({ source: null, pressed: false });
  });
});
