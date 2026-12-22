import { describe, expect, it } from 'vitest';
import { characterRoomAhead, liveBackgroundWanted, type MenuMoment } from './menuAhead';

// 2026-12-13 (N11 weak-machine study): the live background (its city: ≈10 MB at Medium) and the
// character page's room (1.75 s of CPU) were made while a world entry went on, and on weak machines.
describe('what the menu makes ahead (menuAhead.ts)', () => {
  const menu: MenuMoment = { visible: true, entering: false, quality: 'medium' };

  it('shows the live background at the menu, chosen, above Low, never during a world entry', () => {
    expect(liveBackgroundWanted(menu, 'live')).toBe(true);
    expect(liveBackgroundWanted(menu, 'default')).toBe(false);
    expect(liveBackgroundWanted({ ...menu, quality: 'low' }, 'live')).toBe(false);
    expect(liveBackgroundWanted({ ...menu, entering: true }, 'live')).toBe(false);
    expect(liveBackgroundWanted({ ...menu, visible: false }, 'live')).toBe(false);
  });

  it('makes the character page’s room ahead only above Low, and never during a world entry', () => {
    expect(characterRoomAhead(menu)).toBe(true);
    expect(characterRoomAhead({ ...menu, quality: 'high' })).toBe(true);
    expect(characterRoomAhead({ ...menu, quality: 'low' })).toBe(false);
    expect(characterRoomAhead({ ...menu, entering: true })).toBe(false);
    expect(characterRoomAhead({ ...menu, visible: false })).toBe(false);
  });
});
