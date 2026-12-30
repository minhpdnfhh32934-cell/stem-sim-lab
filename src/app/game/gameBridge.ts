import { invoke, isTauri } from '@tauri-apps/api/core';
import { checkInput, outputIsSafe, type InputCheck } from '@/safety/moderation';
import type { IncidentKind } from '@/safety/safety';
import { logIncident } from '@/safety/safetyStore';
import { isAndroid } from '@/app/android/platform';
import { prefersReducedMotion } from '@/ui/three/availability';
import { gameHand, type GameHand } from './gameHand';
import { closeGame } from './gameStore';

/**
 * What SimLab gives the game in its frame for LAN rooms (#339; the game's side:
 * game/src/platform/net/simlabHost.ts). The frame is of the same origin and reads
 * `window.simlabRooms` on this window: every chat line passes SimLab's own checks, the same as a
 * question to the AI (`moderation.ts`), and a blocked or reported line is logged as its kind and
 * time only (the incident log never keeps content).
 */
export interface SimlabRooms {
  /** 'ok', or why the line stays here (a crisis line is answered with the hotlines). */
  check(text: string): LineCheck;
  safe(text: string): boolean;
  report(): void;
}

type BlockReason = Exclude<InputCheck, { ok: true }>['reason'];
export type LineCheck = 'ok' | BlockReason;

const BLOCKED: Record<BlockReason, IncidentKind> = {
  personalData: 'inputPersonalData',
  unsafe: 'inputUnsafe',
  crisis: 'inputCrisis',
};

export const simlabRooms: SimlabRooms = {
  check(text) {
    const result = checkInput(text);
    if (result.ok) return 'ok';
    logIncident(BLOCKED[result.reason]);
    return result.reason;
  },
  safe(text) {
    const ok = outputIsSafe(text) && checkInput(text).ok;
    if (!ok) logIncident('outputUnsafe');
    return ok;
  },
  report() {
    logIncident('userReport');
  },
};

/**
 * The way back to SimLab (user decision 02/12/2026): the game's main menu has a "Về SimLab"
 * button that calls `window.simlabGame.back()` on this window (the game's side:
 * game/src/platform/net/simlabHost.ts); the dialog has no bar of its own.
 */
export interface SimlabGame {
  back(): void;
  /**
   * SimLab's Android copy (#402, user decision 09/12/2026): its APK leaves the trailer out, so the
   * game hides the button. The game reads this flag and never SimLab's page.
   */
  readonly android: boolean;
  /** Hand control by camera (user decision 17/12/2026); none on Android, which asks for no camera. */
  readonly hand: GameHand | null;
  /** Less motion asked for: Settings → Giao diện → Chuyển động, or the system's choice. */
  stillMotion(): boolean;
}

const simlabGame: SimlabGame = {
  back: closeGame,
  // Read when the game asks: useAndroid has marked <html> long before a learner opens the game.
  get android() {
    return document.documentElement.dataset.platform === 'android';
  },
  get hand() {
    return isAndroid() ? null : gameHand;
  },
  stillMotion: prefersReducedMotion,
};

/** Puts the checks and the way back where the game's frame finds them; returns the undo. */
export function installGameBridge(): () => void {
  const w = window as unknown as { simlabRooms?: SimlabRooms; simlabGame?: SimlabGame };
  w.simlabRooms = simlabRooms;
  w.simlabGame = simlabGame;
  return () => {
    gameHand.watch(null);
    if (w.simlabRooms === simlabRooms) delete w.simlabRooms;
    if (w.simlabGame === simlabGame) delete w.simlabGame;
  };
}

/**
 * SimLab's room server (src-tauri/src/rooms): on the loopback while the game is open; it opens to
 * the LAN by itself only when the learner makes a room. In a plain browser there is none (the
 * game's Multiplayer card then says the server is not running).
 */
export function startRooms(): void {
  if (isTauri()) invoke('rooms_start').catch(() => undefined);
}

export function stopRooms(): void {
  if (isTauri()) invoke('rooms_stop').catch(() => undefined);
}
