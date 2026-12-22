import { describe, expect, it } from 'vitest';
import { showAssemblyHint, showEmptyTrayLeave } from './assemblyViewState';

describe('assembly view state helpers', () => {
  it('shows the leave-for-cabinets button only when the tray is empty', () => {
    expect(showEmptyTrayLeave(0)).toBe(true);
    expect(showEmptyTrayLeave(1)).toBe(false);
    expect(showEmptyTrayLeave(3)).toBe(false);
  });

  it('hides the hint line under Next while the coach card is open, and restores it once closed', () => {
    expect(showAssemblyHint(true, false)).toBe(false);
    expect(showAssemblyHint(false, false)).toBe(true);
    // Viewing the completed model hides the coach card, so its own hint line stays shown.
    expect(showAssemblyHint(true, true)).toBe(true);
    expect(showAssemblyHint(false, true)).toBe(true);
  });
});
