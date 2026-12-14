import { RotateCw } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useT } from '@/app/i18n';
import './android.css';

/**
 * The Android copy is used in landscape only (user decision 30/11/2026, plan #364). The manifest
 * locks phones; Android 16+ ignores that lock on tablets, so a tablet held upright gets this
 * notice instead (shown by android.css only on Android, in portrait).
 * A modal dialog (Settings, the game…) sits in the browser's top layer, above every z-index: the
 * notice joins that layer as a manual popover and goes back on top whenever a dialog opens (#402).
 */
export function RotateNotice() {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof el.showPopover !== 'function') return;
    const raise = () => {
      if (el.matches(':popover-open')) el.hidePopover();
      el.showPopover();
    };
    raise();
    const watch = new MutationObserver(raise);
    watch.observe(document.body, { subtree: true, attributeFilter: ['open'] });
    document.addEventListener('fullscreenchange', raise);
    return () => {
      watch.disconnect();
      document.removeEventListener('fullscreenchange', raise);
      if (el.matches(':popover-open')) el.hidePopover();
    };
  }, []);
  return (
    <div ref={ref} className="rotate-notice" popover="manual" role="alert">
      <RotateCw size={48} strokeWidth={1.5} aria-hidden="true" />
      <strong className="rotate-notice__title">{t('layout.rotateTitle')}</strong>
      <p>{t('layout.rotateBody')}</p>
    </div>
  );
}
