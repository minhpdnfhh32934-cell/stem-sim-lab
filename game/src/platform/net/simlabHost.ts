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

/** Whether what the learner wrote may be sent, or why not. */
export type LineCheck = 'ok' | 'personalData' | 'unsafe' | 'crisis';

/** What SimLab puts on its window for the game (`window.simlabRooms`). */
export interface SimlabRooms {
  /** A line the learner wrote: may it be sent? */
  check(text: string): LineCheck;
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

/**
 * What the player's hands ask for in one reading of the camera, told by SimLab (src/input/hand/play.ts).
 * SimLab's typecheck fails when this copy and its own differ (src/app/game/gameHand.test.ts).
 */
export interface HandReading {
  /** Its number: a later one's is greater, over a change of person and a start too. */
  readonly n: number;
  /**
   * Whose hands these are: another number after each change of person, and each start. The counts and
   * ways below go on from the person before: what they rose by in between is nobody's command.
   */
  readonly person: number;
  /** The world the game showed as it came (`HandInput.world`): it is for no other. Null: none. */
  readonly world: number | null;
  /** 1 forward, −1 back (two fingers up), 0 standing or turning on the spot. */
  readonly walk: -1 | 0 | 1;
  readonly run: boolean;
  /** Turning, walking or on the spot: < 0 left, > 0 right, 0 straight on (× `TURN_RATE` in handInput.ts). */
  readonly turn: number;
  /** How far an open hand has drawn the view since the start, in widths and heights of reach. */
  readonly lookX: number;
  readonly lookY: number;
  /** How much of `lookY` is taken back if the arm turns out to be on its way down to rest. */
  readonly fall: number;
  /** Fists closed since the start: each is one press of "use". */
  readonly uses: number;
  /** Cumulative use id for each hand, so the game can keep fist ownership separate. */
  readonly usesByHand: readonly [number, number];
  /** Each hand whose fist is still current: no other sign since, and read as one within 1 s. */
  readonly closed: readonly boolean[];
  /**
   * For each hand, the last use id seen to open while it was current (`closed`), without a swing; one
   * only lost from sight has not opened.
   */
  readonly opened: readonly [number, number];
  /** Swings of a fist since the start: forward (a throw), quickly up (a jump). */
  readonly throws: number;
  readonly jumps: number;
  /** Sideways swings of a fist: to the right less to the left, one hotbar slot each. */
  readonly items: number;
  /**
   * The fist closed now (its number as in `usesByHand`) and how far its palm has moved since it
   * closed, right and down as the player sees it, in widths and heights of reach. Null: no fist; the
   * hand opened or was let down; it was not read for sure as a fist for 0.5 s, or not seen for 0.35 s;
   * or another hand is in its place. One that slips open for 0.5 s at most comes back with its
   * number. A later fist of the other hand does not take over one still closed.
   */
  readonly hold: {
    readonly hand: 0 | 1;
    readonly id: number;
    readonly x: number;
    readonly y: number;
  } | null;
}

/** The last reading, with what is told of it to each frame of the game. */
export interface HandPlay extends HandReading {
  /**
   * The readings of the last second, in order, this one last: several may come between two frames, and
   * what they ask for is done in their order. None: only this one.
   */
  readonly readings?: readonly HandReading[];
  /**
   * Over a panel only (`play('panel')`): where one hand points on the view, 0..1 from its top-left
   * corner, and whether it is closed (handCursor.ts). A pointer, never a joint or a picture.
   */
  readonly cursor: {
    readonly x: number;
    readonly y: number;
    readonly pressed: boolean;
    /** Another number: another hand took the pointer. */
    readonly revision: number;
  } | null;
  /** `cursor.revision` also while there is no cursor: only a hand that takes the pointer changes it. */
  readonly pointer: number;
}

/** SimLab's hand control by camera: the game never sees the camera, only what the hands ask. */
export interface SimlabHand {
  start(): void;
  stop(): void;
  on(): boolean;
  /** How SimLab asks the game, as each reading comes, which world it is for (null: no game to ask). */
  watch(world: (() => number | null) | null): void;
  /** `shows`: the world; or a menu; or a panel, which gets the hand's pointer. */
  play(shows: 'world' | 'panel' | 'menu'): HandPlay | null;
}

/** What SimLab puts on its window for the way back (`window.simlabGame`). */
export interface SimlabGame {
  /** Closes the game and shows SimLab again. */
  back(): void;
  /** SimLab's Android copy (#402): its APK leaves the trailer out. */
  readonly android?: boolean;
  /** Hand control by camera, where SimLab offers it (not on Android). */
  readonly hand?: SimlabHand | null;
  /** SimLab's own motion setting (Settings → Giao diện → Chuyển động): less motion asked for. */
  stillMotion?(): boolean;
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

/** Whether SimLab asks for less motion; null: nobody to ask, or no answer (the system's setting holds). */
export function simlabStillMotion(): boolean | null {
  try {
    return simlabGame()?.stillMotion?.() ?? null;
  } catch {
    return null;
  }
}

/** Inside SimLab without its checks, nothing is sent or shown (closed, never open). */
export function checkLine(text: string): LineCheck {
  if (!EMBEDDED) return 'ok';
  return host()?.check(text) ?? 'unsafe';
}

export function chatShown(text: string): boolean {
  if (!EMBEDDED) return true;
  return host()?.safe(text) ?? false;
}

export function reportChat(): void {
  host()?.report();
}
