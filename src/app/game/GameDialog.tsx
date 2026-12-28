import { useEffect, useRef } from 'react';
import { useT } from '@/app/i18n';
import { stopReload } from '@/app/shortcuts/shortcuts';
import { forwardFrameActivity } from '@/learn/useBreakReminder';
import { Toaster } from '@/ui/Toaster';
import { installGameBridge, startRooms, stopRooms } from './gameBridge';
import { gameHand } from './gameHand';
import { GameHandPanel } from './GameHandPanel';
import { closeGame, useGameStore } from './gameStore';
import './game.css';

/** The built game ships with the app's files (public/game, docs/GAME.md). */
const GAME_URL = `${import.meta.env.BASE_URL}game/index.html`;

/**
 * "SimLab 3D" over the whole window: the game alone in a frame of the same origin (its WebGL,
 * sound and saves stay inside it). The way back is the game's own "Về SimLab" in its main menu
 * (`window.simlabGame`, gameBridge.ts; user decision 02/12/2026: no bar above the game); Esc while
 * the focus is on SimLab's side and Android's Back close it too. Closing removes the frame, so
 * the game's GPU context is freed; the focus goes back to the button that opened it. Playing counts
 * as use for the break reminder (A4.1): the frame's input is passed on, and toasts show inside the
 * dialog, since the app's own toaster sits under the modal's top layer.
 */
export function GameDialog() {
  const t = useT();
  const open = useGameStore((s) => s.open);
  const ref = useRef<HTMLDialogElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const opener = useRef<HTMLElement | null>(null);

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
  // closes every room this computer made and turns its camera off (a lesson's: `openGame`).
  useEffect(() => {
    if (!open) return;
    const uninstall = installGameBridge();
    startRooms();
    return () => {
      gameHand.stop();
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
        closeGame();
      }}
      // The browser closes it by itself at a second Esc, whatever onCancel says.
      onClose={closeGame}
    >
      {open && (
        <iframe
          ref={frameRef}
          className="game-dialog__frame"
          src={GAME_URL}
          title={t('game.frameTitle')}
          allow="fullscreen; gamepad"
          onLoad={(e) => {
            const frame = e.currentTarget.contentWindow;
            if (frame) forwardFrameActivity(frame);
            // Its keys never reach SimLab's own shortcuts; captured, since its chat line stops them.
            frame?.addEventListener('keydown', stopReload, true);
          }}
        />
      )}
      {open && (
        // A click here (a toast's close button, "Tắt camera") would leave the game without the keyboard.
        <div
          onClick={() => {
            frameRef.current?.focus();
          }}
        >
          <GameHandPanel />
          <Toaster />
        </div>
      )}
    </dialog>
  );
}
