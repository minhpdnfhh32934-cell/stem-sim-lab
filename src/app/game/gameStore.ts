import { create } from 'zustand';
import { sim } from '@/app/sim/runtime';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { handControl } from '@/input/hand/handControl';

/** "SimLab 3D", the 3D lab game, shown over the app in a window of its own (docs/GAME.md). */
interface GameState {
  open: boolean;
}

export const useGameStore = create<GameState>()(() => ({ open: false }));

/** The game's own language setting (its key, not a SimLab one): first visit only. */
const GAME_LANGUAGE_KEY = 'simlab.settings.language';

export function openGame(locale: 'vi' | 'en'): void {
  try {
    // The game starts in English unless told otherwise; a learner's later choice in it stays.
    if (localStorage.getItem(GAME_LANGUAGE_KEY) === null) {
      localStorage.setItem(GAME_LANGUAGE_KEY, locale);
    }
  } catch {
    // No storage (private window): the game starts in English, still playable.
  }
  // First, a lesson's camera: what its hands held is let go, which may play the lesson again.
  handControl().stop();
  // The game covers the app: a lesson left playing behind it only spends the battery (#402).
  // Closing the game does not play it again: the learner does.
  if (useWorkspaceStore.getState().playing) sim.togglePlay();
  useGameStore.setState({ open: true });
}

export function closeGame(): void {
  useGameStore.setState({ open: false });
}
