import { useEffect, useRef } from 'react';
import { useT } from '@/app/i18n';
import { gameStepsBack, installGameBridge, startRooms, stopRooms } from './gameBridge';
import { closeGame, useGameStore } from './gameStore';
import './game.css';

/** The built game ships with the app's files (public/game, docs/GAME.md). */
const GAME_URL = `${import.meta.env.BASE_URL}game/index.html`;

/**
 * "SimLab 3D" over the whole window: the game alone in a frame of the same origin (its WebGL,
 * sound and saves stay inside it). The way back is the game's own "Về SimLab" in its main menu
 * (`window.simlabGame`, gameBridge.ts; user decision 02/12/2026: no bar above the game). Esc while
 * the focus is on SimLab's side and Android's Back (its cancel) first step back one layer in the
 * game, and close it from the game's main menu (#402). Closing removes the frame, so the game's
 * GPU context is freed; the focus goes back to the button that opened it.
 */
export function GameDialog() {
  const t = useT();
  const open = useGameStore((s) => s.open);
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
      opener.current?.focus();
    }
  }, [open]);

  // While the game is open: its way back (window.simlabGame, the game's "Về SimLab") and, for LAN
  // rooms (#339), SimLab's chat checks and its room server; closing the game removes them and
  // closes every room this computer made.
  useEffect(() => {
    if (!open) return;
    const uninstall = installGameBridge();
    startRooms();
    return () => {
      stopRooms();
      uninstall();
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dialog game-dialog"
      aria-label={t('game.title')}
      onCancel={(e) => {
        e.preventDefault();
        if (!gameStepsBack(frame.current)) closeGame();
      }}
    >
      {open && (
        <iframe
          ref={frame}
          className="game-dialog__frame"
          src={GAME_URL}
          title={t('game.frameTitle')}
          allow="fullscreen; gamepad"
        />
      )}
    </dialog>
  );
}
