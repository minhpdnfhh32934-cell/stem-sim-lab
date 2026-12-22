/**
 * Pure visibility decisions for the assembly view's HUD controls (no DOM: `AssemblyView` renders
 * them). Kept small and pure so each rule is unit-tested without a browser.
 */

/**
 * Whether the empty-tray "Go to the cabinets for parts (Esc)" action is shown: whenever the tray
 * has no pieces near the apparatus.
 */
export const showEmptyTrayLeave = (trayCount: number): boolean => trayCount === 0;

/**
 * Whether the quiet key/gesture hint line under "Next" is shown: hidden while the first-time coach
 * card is open over the assembling stage (the card repeats those instructions), shown again once
 * the coach is closed — and kept while viewing the completed model (where the coach is hidden).
 */
export const showAssemblyHint = (coachOpen: boolean, completed: boolean): boolean =>
  !coachOpen || completed;
