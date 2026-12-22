import { useSyncExternalStore } from 'react';

/**
 * Below this width the library and the Inspector become drawers over the stage, opened from the
 * top bar (plan #364, user decision 30/11/2026: "nút có thể rút gọn các khung … để sân khấu to
 * nhất"). Windows of 1100 px and wider, 1366×768 included, keep the classic columns (rule 0.4.3).
 */
export const COMPACT_QUERY = '(max-width: 1099px)';

function query(): MediaQueryList | null {
  return typeof window.matchMedia === 'function' ? window.matchMedia(COMPACT_QUERY) : null;
}

function subscribe(onChange: () => void): () => void {
  const list = query();
  list?.addEventListener('change', onChange);
  return () => {
    list?.removeEventListener('change', onChange);
  };
}

/** True on a narrow window (a phone, a tablet in portrait). */
export function useCompact(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => query()?.matches ?? false,
    () => false,
  );
}
