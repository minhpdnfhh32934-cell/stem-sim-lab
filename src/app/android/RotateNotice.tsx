import { RotateCw } from 'lucide-react';
import { useT } from '@/app/i18n';
import './android.css';

/**
 * The Android copy is used in landscape only (user decision 30/11/2026, plan #364). The manifest
 * locks phones; Android 16+ ignores that lock on tablets, so a tablet held upright gets this
 * notice instead (shown by android.css only on Android, in portrait).
 */
export function RotateNotice() {
  const t = useT();
  return (
    <div className="rotate-notice" role="alert">
      <RotateCw size={48} strokeWidth={1.5} aria-hidden="true" />
      <strong className="rotate-notice__title">{t('layout.rotateTitle')}</strong>
      <p>{t('layout.rotateBody')}</p>
    </div>
  );
}
