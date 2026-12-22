import { Gauge, HandGrab, Turtle } from 'lucide-react';
import { formatNumber, useT } from '@/app/i18n';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useHandStore } from '@/input/hand/handStore';
import { loweredByApp, usePerfStore } from '@/perf/perfStore';

/**
 * What the overload ladder did, said on the stage (MASTER_PROMPT §2.6: smoothness goes first,
 * never silently): slow motion with its factor, and a lower display quality (the numbers are
 * unchanged), shown in presentation mode where the status bar is hidden. The factor changes
 * with every engine report (~10 Hz), so the live line is a separate hidden one without it,
 * always mounted: a screen reader hears each notice as it comes (a live region created with its
 * text may be missed); a notice that goes is not said. The HUD itself is not a live region.
 */
export function PerfNotes({ className }: { className?: string }) {
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);
  const timeScale = usePerfStore((s) => s.timeScale);
  const degraded = usePerfStore(loweredByApp);
  const handSlowed = useHandStore((s) => s.slowed);
  const slow = timeScale < 0.98;
  const spoken = [
    slow && t('quality.slowMotionSpoken'),
    degraded && t('perf.degraded'),
    handSlowed && t('hand.slowed'),
  ]
    .filter(Boolean)
    .join('. ');
  return (
    <>
      {(slow || degraded || handSlowed) && (
        <span className={className}>
          {slow && (
            <span className="stage__chip stage__chip--warn">
              <Turtle size={12} strokeWidth={2} aria-hidden="true" />
              {t('quality.slowMotion', {
                factor: formatNumber(locale, timeScale, { maximumFractionDigits: 2 }),
              })}
            </span>
          )}
          {degraded && (
            <span className="stage__chip stage__chip--warn">
              <Gauge size={12} strokeWidth={2} aria-hidden="true" />
              {t('perf.degraded')}
            </span>
          )}
          {handSlowed && (
            <span className="stage__chip stage__chip--warn">
              <HandGrab size={12} strokeWidth={2} aria-hidden="true" />
              {t('hand.slowed')}
            </span>
          )}
        </span>
      )}
      <span className="sr-only" role="status">
        {spoken}
      </span>
    </>
  );
}
