import { invoke, isTauri } from '@tauri-apps/api/core';
import { checkInput, outputIsSafe, type InputCheck } from '@/safety/moderation';
import type { IncidentKind } from '@/safety/safety';
import { logIncident } from '@/safety/safetyStore';
import { closeGame } from './gameStore';

/**
 * What SimLab gives the game in its frame for LAN rooms (#339; the game's side:
 * game/src/platform/net/simlabHost.ts). The frame is of the same origin and reads
 * `window.simlabRooms` on this window: every chat line passes SimLab's own checks, the same as a
 * question to the AI (`moderation.ts`), and a blocked or reported line is logged as its kind and
 * time only (the incident log never keeps content).
 */
export interface SimlabRooms {
  check(text: string): boolean;
  safe(text: string): boolean;
  report(): void;
}

const BLOCKED: Record<Exclude<InputCheck, { ok: true }>['reason'], IncidentKind> = {
  personalData: 'inputPersonalData',
  unsafe: 'inputUnsafe',
  crisis: 'inputCrisis',
};

export const simlabRooms: SimlabRooms = {
  check(text) {
    const result = checkInput(text);
    if (!result.ok) logIncident(BLOCKED[result.reason]);
    return result.ok;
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
}

const simlabGame: SimlabGame = {
  back: closeGame,
  // Read when the game asks: useAndroid has marked <html> long before a learner opens the game.
  get android() {
    return document.documentElement.dataset.platform === 'android';
  },
};

/**
 * Esc on SimLab's side and Android's Back (#402, user decision Q8): the game steps back one layer
 * first (`window.simlabBack` on its frame's window, game/src/platform/net/simlabHost.ts). True
 * when it did, so the game stays open; false on its main menu, or before it is ready.
 */
export function gameStepsBack(frame: HTMLIFrameElement | null): boolean {
  try {
    const game = frame?.contentWindow as { simlabBack?: () => boolean } | null | undefined;
    return game?.simlabBack?.() === true;
  } catch {
    return false; // a game that fails here must not keep the learner in it
  }
}

/** Puts the checks and the way back where the game's frame finds them; returns the undo. */
export function installGameBridge(): () => void {
  const w = window as unknown as { simlabRooms?: SimlabRooms; simlabGame?: SimlabGame };
  w.simlabRooms = simlabRooms;
  w.simlabGame = simlabGame;
  return () => {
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
