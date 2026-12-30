import { createJSONStorage } from 'zustand/middleware';

/**
 * `localStorage` for a store that can do without its saved copy. zustand's `persist` writes inside
 * `set()`: a refused write (storage full or blocked) was an error in whatever called it, so opening
 * a topic failed. Here the change holds until SimLab closes, and is just not kept.
 * Not for work that must not be lost without a word (`authoringStore`).
 */
export const keptIfRoom = <S>() =>
  createJSONStorage<S>(() => {
    const s = localStorage;
    return {
      getItem: (key) => s.getItem(key),
      removeItem: (key) => {
        s.removeItem(key);
      },
      setItem: (key, value) => {
        try {
          s.setItem(key, value);
        } catch {
          // The next change tries again.
        }
      },
    };
  });
