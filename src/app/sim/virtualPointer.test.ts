import { describe, expect, it } from 'vitest';
import { useVirtualPointer } from './virtualPointer';

describe('useVirtualPointer', () => {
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
});
