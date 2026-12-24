import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { StudioScenario, StudioSubject } from '../scenario';
import { AUTHORED_STORE_VERSION, migrateAuthored, upsert } from './collection';
import type { AuthorDraft } from './draft';

export interface AuthoringState {
  /** Teacher-authored scenarios (local only; no accounts, classes or sync). */
  scenarios: StudioScenario[];
  /** Stores a verified scenario (see `service.ts`), replacing the one with the same id. */
  put: (s: StudioScenario) => void;
  remove: (id: string) => void;
}

export const useAuthoringStore = create<AuthoringState>()(
  persist(
    (set) => ({
      scenarios: [],
      put: (s) => {
        set((st) => ({ scenarios: upsert(st.scenarios, s) }));
      },
      remove: (id) => {
        set((st) => ({ scenarios: st.scenarios.filter((s) => s.id !== id) }));
      },
    }),
    {
      name: 'stemsim.studio.authored',
      version: AUTHORED_STORE_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ scenarios }) => ({ scenarios }),
      migrate: (persisted) => migrateAuthored(persisted),
      // Same-version data is validated too.
      merge: (persisted, current) => ({ ...current, ...migrateAuthored(persisted) }),
    },
  ),
);

/**
 * The lesson open in the editor, so leaving "Soạn bài" does not lose it. In memory only, and apart
 * from the saved lessons: `persist` would write all of them to storage again at every key.
 */
export const useOpenDraft = create<{
  open: {
    /** As it was opened, to know whether anything would be lost. */
    initial: AuthorDraft;
    draft: AuthorDraft;
  } | null;
}>()(() => ({ open: null }));

export function useAuthoredFor(subject: StudioSubject): StudioScenario[] {
  const all = useAuthoringStore((s) => s.scenarios);
  return useMemo(() => all.filter((s) => s.subject === subject), [all, subject]);
}
