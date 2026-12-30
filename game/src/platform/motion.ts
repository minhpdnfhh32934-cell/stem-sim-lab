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
  watchMotion(mark);
}

/** Calls `changed` whenever less motion may be asked for, or no more, until its answer is called. */
export function watchMotion(changed: () => void): () => void {
  const system = matchMedia('(prefers-reduced-motion: reduce)');
  system.addEventListener('change', changed);
  // SimLab writes its choice on its own <html>: only the moment is taken from there.
  const simlab = simlabGame() ? new MutationObserver(changed) : null;
  simlab?.observe(window.parent.document.documentElement, { attributeFilter: ['data-motion'] });
  const stop = () => {
    system.removeEventListener('change', changed);
    simlab?.disconnect();
    window.removeEventListener('pagehide', stop);
  };
  // SimLab's page outlives the game's frame: a watcher left on it kept the whole closed game.
  if (simlab) window.addEventListener('pagehide', stop);
  return stop;
}
