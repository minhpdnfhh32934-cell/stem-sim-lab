import { create } from 'zustand';
import { stopBuiltin } from '@/ai/builtin/client';
import { answeringHere } from '@/ai/onDevice';
import { freeGemmaMemory } from '@/ai/webGemma';
import { useAnalyzeStore } from '@/app/ai/analyze';
import { sim } from '@/app/sim/runtime';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { handControl } from '@/input/hand/handControl';
import { coverPage } from '@/perf/frames';
import { useChatStore } from '@/teacher/chat/chatStore';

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
  // The other lessons keep their own play state: their loops wait and go on when it closes.
  coverPage(true);
  // AI Teacher's models leave the graphics memory to the game (#481); the next question loads them.
  // AI Teacher and "Phân tích đề" ask in several steps: they count as busy between two as well.
  const busy =
    answeringHere() ||
    useChatStore.getState().answering ||
    useAnalyzeStore.getState().phase === 'running';
  if (!busy) {
    freeGemmaMemory();
    void stopBuiltin();
  }
  useGameStore.setState({ open: true });
}

export function closeGame(): void {
  coverPage(false);
  useGameStore.setState({ open: false });
}
