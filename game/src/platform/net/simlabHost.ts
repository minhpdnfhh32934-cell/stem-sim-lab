/**
 * The game inside SimLab (VITE_SIMLAB_EMBED, docs/GAME.md; LAN rooms #339, user decision
 * 19/11/2026): SimLab runs the room server itself (Rust, src-tauri/src/rooms) on the loopback at
 * a fixed port its CSP allows, and checks every chat line with its own safety checks, which it
 * puts on the frame's parent window (src/app/game/gameBridge.ts). The way back to SimLab is the
 * main menu's "Back to SimLab" (user decision 02/12/2026: SimLab has no bar above the game), which
 * calls `window.simlabGame.back()` on that same parent window. Outside SimLab nothing here changes
 * the game.
 */
export const EMBEDDED = import.meta.env.VITE_SIMLAB_EMBED === '1';

/** SimLab's room server: loopback only, the one address its CSP lets the page reach. */
export const SIMLAB_ROOMS_ORIGIN = 'http://127.0.0.1:5189';

/** What SimLab puts on its window for the game (`window.simlabRooms`). */
export interface SimlabRooms {
  /** A line the learner wrote may be sent (no personal data, crisis or unsuitable words). */
  check(text: string): boolean;
  /** A line another player wrote may be shown. */
  safe(text: string): boolean;
  /** The learner reports a line (the incident log keeps the kind and the time, no content). */
  report(): void;
}

function host(): SimlabRooms | null {
  try {
    return (window.parent as unknown as { simlabRooms?: SimlabRooms }).simlabRooms ?? null;
  } catch {
    return null;
  }
}

/** What SimLab puts on its window for the way back (`window.simlabGame`). */
export interface SimlabGame {
  /** Closes the game and shows SimLab again. */
  back(): void;
  /** SimLab's Android copy (#402): its APK leaves the trailer out. */
  readonly android?: boolean;
}

/** SimLab's way back, or null outside SimLab (or when SimLab did not give one). */
export function simlabGame(): SimlabGame | null {
  if (!EMBEDDED) return null;
  try {
    return (window.parent as unknown as { simlabGame?: SimlabGame }).simlabGame ?? null;
  } catch {
    return null;
  }
}

/** In SimLab's Android copy (user decision 09/12/2026); the game on its own never is. */
export function onSimlabAndroid(): boolean {
  return simlabGame()?.android === true;
}

/** The code of the Escape that SimLab's Back sends (`installSimlabBack`). */
export const BACK_CODE = 'BrowserBack';

/**
 * SimLab's Esc and Android's Back step back one layer (#402, user decision Q8): an open dialog
 * closes; else the game gets an Escape, which closes a panel, pauses play, leaves a page of a
 * menu, and goes from the pause menu to the main menu (`BACK_CODE`). SimLab calls
 * `window.simlabBack()` on this frame's window: true when the game took the step, false on the
 * main menu, where SimLab closes the game.
 */
export function installSimlabBack(): void {
  if (!EMBEDDED) return;
  (window as unknown as { simlabBack?: () => boolean }).simlabBack = () => {
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (dialog) {
      dialog.close();
      return true;
    }
    const escape = new KeyboardEvent('keydown', {
      key: 'Escape',
      code: BACK_CODE,
      bubbles: true,
      cancelable: true,
    });
    // shortcut: sent where the focus is (the body when none), so a main-menu page whose focus
    // was lost does not step back (SimLab closes the game); upgrade if real phones show it.
    (document.activeElement ?? document.body).dispatchEvent(escape);
    return escape.defaultPrevented;
  };
}

/** Inside SimLab without its checks, nothing is sent or shown (closed, never open). */
export function chatAllowed(text: string): boolean {
  if (!EMBEDDED) return true;
  return host()?.check(text) ?? false;
}

export function chatShown(text: string): boolean {
  if (!EMBEDDED) return true;
  return host()?.safe(text) ?? false;
}

export function reportChat(): void {
  host()?.report();
}
