import { useCallback, useRef } from 'react';

/**
 * True while part of `el`'s content is below its visible area: more than its bottom margin, which
 * holds nothing to read (2 px of slack for rounding).
 */
export const moreBelow = (el: HTMLElement) =>
  el.scrollTop + el.clientHeight <
  el.scrollHeight - Math.max(2, Number.parseFloat(getComputedStyle(el).paddingBottom) || 0);

/**
 * Ref callback for a scroll container: sets `data-more-below` while content is hidden below,
 * so CSS can show a fade at the bottom edge (`.scroll-cue`). Follows scrolling, resizing and
 * content changes (a tab switch, a formula that renders late). With `inner`, the frame shows the
 * cue of the scroll area it holds (a lesson's stage).
 */
export function useScrollCue(inner?: string) {
  const cleanup = useRef<(() => void) | null>(null);
  return useCallback(
    (el: HTMLElement | null) => {
      cleanup.current?.();
      cleanup.current = null;
      if (!el) return;
      const update = () => {
        const area = inner ? el.querySelector<HTMLElement>(inner) : el;
        el.toggleAttribute('data-more-below', area !== null && moreBelow(area));
      };
      // Test environments (jsdom) have no ResizeObserver; content changes still update the cue.
      const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
      ro?.observe(el);
      const mo = new MutationObserver(update);
      mo.observe(el, { childList: true, subtree: true });
      const listen = { passive: true, capture: inner !== undefined };
      el.addEventListener('scroll', update, listen);
      update();
      cleanup.current = () => {
        ro?.disconnect();
        mo.disconnect();
        el.removeEventListener('scroll', update, listen);
      };
    },
    [inner],
  );
}
