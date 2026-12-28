import { simlabGame } from './net/simlabHost';
import { prefersReducedMotion } from './render/assemblyHandTimeline';

/**
 * Writes on the page's <html> whether less motion is asked for (`data-motion`: 'reduce' or 'full'),
 * now and at every change: SimLab's setting inside it, else the system's. The stylesheets key their
 * still rules on it, never on the media query, which knows nothing of SimLab's setting (as SimLab's
 * own stylesheets do: src/app/theme/useApplyTheme.ts).
 */
export function markMotion(): void {
  const mark = () => {
    document.documentElement.dataset.motion = prefersReducedMotion() ? 'reduce' : 'full';
  };
  mark();
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', mark);
  if (!simlabGame()) return;
  // SimLab writes its choice on its own <html>: only the moment is taken from there.
  new MutationObserver(mark).observe(window.parent.document.documentElement, {
    attributeFilter: ['data-motion'],
  });
}
