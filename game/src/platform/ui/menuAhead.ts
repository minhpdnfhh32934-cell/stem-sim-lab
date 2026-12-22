import type { GraphicsQuality, MenuBackground } from '../../persistence/settings';

/** What the menu knows when it decides what to make ahead (MainMenu). */
export interface MenuMoment {
  /** The menu is shown (not the world). */
  readonly visible: boolean;
  /** A world entry has begun (its transition covering the menu) and has not ended. */
  readonly entering: boolean;
  readonly quality: GraphicsQuality;
}

/**
 * Whether the live background (the wallpaper: its city, its people, a few hundred shaders) is shown:
 * chosen, at the menu, not at Low, and not while a world entry goes on behind its transition
 * (2026-12-13, N11 study: it was built, and the hub's city fetched, through the entry — ≈10 MB at
 * Medium entering any lab).
 */
export const liveBackgroundWanted = (moment: MenuMoment, background: MenuBackground): boolean =>
  moment.visible && !moment.entering && background === 'live' && moment.quality !== 'low';

/**
 * Whether the character page's room is made ahead now (a pointer or a key at the menu): not at Low
 * (a weak machine's default; the room is made when the page opens), nor once a world entry has begun
 * (2026-12-13, N11 study: 1.75 s of building ran through the entry on a fast CPU).
 */
export const characterRoomAhead = (moment: MenuMoment): boolean =>
  moment.visible && !moment.entering && moment.quality !== 'low';
