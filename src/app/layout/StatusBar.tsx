import {
  CircleCheck,
  CloudDownload,
  HandGrab,
  Gauge,
  MemoryStick,
  MonitorCog,
  MonitorDown,
  Turtle,
} from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { formatNumber, useT } from '@/app/i18n';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { effectiveTier, loweredByApp, usePerfStore } from '@/perf/perfStore';
import { getAppInfo, type AppInfo } from '@/app/tauri';
import { useUpdateStore } from '@/app/update/updater';
import { useHandStore } from '@/input/hand/handStore';

export const StatusBar = memo(function StatusBar() {
  const t = useT();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const locale = useSettingsStore((s) => s.locale);
  const preference = usePerfStore((s) => s.preference);
  const tier = usePerfStore(effectiveTier);
  const benchmarking = usePerfStore((s) => s.benchmarking);
  const hasBenchmark = usePerfStore((s) => s.benchmark !== null);
  const fps = usePerfStore((s) => s.fps);
  const timeScale = usePerfStore((s) => s.timeScale);
  const degraded = usePerfStore(loweredByApp);
  const memoryMB = usePerfStore((s) => s.memoryMB);
  const handSlowed = useHandStore((s) => s.slowed);
  // Quality tier, FPS and RAM are for Advanced mode; warnings (slow motion, lower quality)
  // always show, because they change what the learner sees.
  const advanced = useSettingsStore((s) => s.uiMode === 'advanced');
  // Also when the new version needs the installer, so nobody misses it.
  const update = useUpdateStore((s) =>
    s.phase === 'available' || s.phase === 'needsInstaller' ? s.manifest : null,
  );
  // The web part can be newer than the executable after an in-app update.
  const running = useUpdateStore((s) => s.status?.running ?? null);
  const tierText = benchmarking
    ? t('quality.measuring')
    : preference === 'auto'
      ? hasBenchmark
        ? t('quality.autoWith', { tier: t(`quality.${tier}`) })
        : t('status.qualityNotMeasured')
      : t(`quality.${tier}`);

  useEffect(() => {
    let alive = true;
    void getAppInfo().then((i) => {
      if (alive) setInfo(i);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <footer className="statusbar">
      <span className="statusbar__item">
        <CircleCheck size={12} strokeWidth={2} aria-hidden="true" />
        {t('status.ready')}
      </span>
      {advanced && (
        <>
          <span className="statusbar__item">
            <MonitorCog size={12} strokeWidth={2} aria-hidden="true" />
            {t('status.quality')}: {tierText}
          </span>
          <span className="statusbar__item mono">
            <Gauge size={12} strokeWidth={2} aria-hidden="true" />
            {t('status.fps')}: {fps === null ? '—' : Math.round(fps)}
          </span>
        </>
      )}
      {timeScale < 0.98 && (
        <span className="statusbar__item statusbar__item--warn" role="status">
          <Turtle size={12} strokeWidth={2} aria-hidden="true" />
          {t('quality.slowMotion', {
            factor: formatNumber(locale, timeScale, { maximumFractionDigits: 2 }),
          })}
        </span>
      )}
      {degraded && (
        <span className="statusbar__item statusbar__item--warn" role="status">
          <MonitorDown size={12} strokeWidth={2} aria-hidden="true" />
          {t('perf.degraded')}
        </span>
      )}
      {handSlowed && (
        <span className="statusbar__item statusbar__item--warn" role="status">
          <HandGrab size={12} strokeWidth={2} aria-hidden="true" />
          {t('hand.slowed')}
        </span>
      )}
      <span className="statusbar__spacer" />
      {update && (
        <button
          type="button"
          className="statusbar__item statusbar__update"
          onClick={() => {
            useUpdateStore.setState({ dialogOpen: true });
          }}
        >
          <CloudDownload size={12} strokeWidth={2} aria-hidden="true" />
          {t('update.available', { version: update.webVersion })}
        </button>
      )}
      {advanced && memoryMB !== null && (
        <span className="statusbar__item mono">
          <MemoryStick size={12} strokeWidth={2} aria-hidden="true" />
          {t('perf.memory', { mb: memoryMB })}
        </span>
      )}
      <span className="statusbar__item">
        {t('status.version')} {running ?? (info ? info.version : '…')}
        {info && !info.native && ` (${t('status.browserMode')})`}
      </span>
    </footer>
  );
});
