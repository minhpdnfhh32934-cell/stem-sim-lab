import { create } from 'zustand';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { usePerfStore } from '@/perf/perfStore';
import { loadModule } from './registry';
import type { ModuleView } from './types';

export interface ModuleState {
  active: { id: string; view: ModuleView } | null;
  /** The topic last asked for: the one loading, failed or open (null once closed). */
  requested: string | null;
  loading: boolean;
  error: string | null;
}

export const useModuleStore = create<ModuleState>()(() => ({
  active: null,
  requested: null,
  loading: false,
  error: null,
}));

let seq = 0;

export async function openModule(id: string): Promise<void> {
  const mine = ++seq;
  useModuleStore.setState({ loading: true, error: null, requested: id });
  try {
    const view = await loadModule(id);
    if (mine !== seq) return;
    // Only now: the lesson before it runs, and is measured, until this one is there.
    usePerfStore.setState({ degraded: false, coarse: false });
    // Its opening run ends where it was going: the next lesson may share its choice (the element).
    const before = useModuleStore.getState().active?.view;
    before?.clock?.rest();
    useModuleStore.setState({ active: { id, view }, loading: false });
    // Asked for again while it is open: what the learner chose stays.
    if (before !== view) view.start?.();
    view.clock?.open();
  } catch (e) {
    if (mine !== seq) return;
    console.error(e);
    useModuleStore.setState({ loading: false, error: e instanceof Error ? e.message : String(e) });
  }
}

export function closeModule(): void {
  seq++;
  const { active, loading, error } = useModuleStore.getState();
  // A module that failed to open leaves its error behind: closing clears it too (the lab home).
  if (active || loading || error !== null) {
    active?.view.clock?.rest();
    useModuleStore.setState({ active: null, requested: null, loading: false, error: null });
    useWorkspaceStore.setState({ scienceCard: null });
  }
}
