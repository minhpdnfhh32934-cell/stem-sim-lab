import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatNumber, useT } from '@/app/i18n';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { effectiveTier, usePerfStore } from '@/perf/perfStore';
import { TIERS } from '@/perf/tiers';
import { IconButton } from '@/ui/IconButton';
import { detectGpuRenderer, gpuClass } from '@/ui/three/gpuInfo';

/**
 * The Chrome version in a user agent (desktop WebView2 and Android WebView both carry one). A
 * reduced user agent gives only the major number ("142.0.0.0"): then only that is shown.
 */
function chromeVersion(userAgent: string): string | null {
  const v = /Chrome\/([\d.]+)/.exec(userAgent)?.[1];
  return v?.replace(/\.0\.0\.0$/, '') ?? null;
}

/** Animation frames per second, counted over each second while the caller is mounted. */
function useFrameRate(): number | null {
  const [hz, setHz] = useState<number | null>(null);
  useEffect(() => {
    let raf = 0;
    let frames = 0;
    let start = performance.now();
    const count = (now: number) => {
      frames += 1;
      if (now - start >= 1000) {
        setHz((frames * 1000) / (now - start));
        frames = 0;
        start = now;
      }
      raf = requestAnimationFrame(count);
    };
    raf = requestAnimationFrame(count);
    return () => {
      cancelAnimationFrame(raf);
    };
  }, []);
  return hz;
}

/**
 * Tệp → "Thông tin máy" (Advanced, #201): the render quality with its measurement, the frame
 * rate and the memory, also in the status bar; for phone testing (#402, `docs/ANDROID.md`) also
 * the start-up benchmark, the GPU, the pixel ratio, the screen's frame rate, the Chrome / WebView
 * version and the window size. Nothing is sent anywhere. The numbers change all the time, so
 * nothing here is a live region; a missing one is a dash, never a guess. Esc or "Đóng" closes it;
 * the caller puts the focus back on Tệp.
 */
export function MachineInfoDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);
  const preference = usePerfStore((s) => s.preference);
  const tier = usePerfStore(effectiveTier);
  const benchmarking = usePerfStore((s) => s.benchmarking);
  const benchmark = usePerfStore((s) => s.benchmark);
  const fps = usePerfStore((s) => s.fps);
  const memoryMB = usePerfStore((s) => s.memoryMB);
  const hz = useFrameRate();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);

  // The same words the classic status bar used for the tier.
  const quality = benchmarking
    ? t('quality.measuring')
    : preference === 'auto'
      ? benchmark
        ? t('quality.autoWith', { tier: t(`quality.${tier}`) })
        : t('status.qualityNotMeasured')
      : t(`quality.${tier}`);
  const when = benchmark
    ? new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(benchmark.measuredAt))
    : null;
  const whole = (v: number) => formatNumber(locale, v, { maximumFractionDigits: 0 });
  const upTo2 = (v: number) => formatNumber(locale, v, { maximumFractionDigits: 2 });
  // A screen size is written 1366 × 768, never "1.366".
  const pixels = (v: number) =>
    formatNumber(locale, v, { maximumFractionDigits: 0, useGrouping: false });
  const renderer = detectGpuRenderer();
  const browser = chromeVersion(navigator.userAgent);
  // Closed first: while the modal is open everything behind it is inert, so the caller could not
  // put the focus back on Tệp.
  const close = () => {
    ref.current?.close();
    onClose();
  };

  return (
    <dialog
      ref={ref}
      className="dialog machine-info"
      aria-labelledby="machine-info-title"
      // Esc as a cancel, not the close event: the effect's cleanup closes the dialog too (React
      // runs it twice in development), and a close listener would then unmount it at once.
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="dialog__header">
        <h2 id="machine-info-title">{t('project.machineInfo')}</h2>
        <IconButton
          icon={X}
          label={t('project.machineInfoClose')}
          onClick={close}
          tooltipSide="left"
        />
      </header>
      <dl className="dialog__body machine-info__list">
        <dt>{t('status.quality')}</dt>
        <dd>
          <span>{quality}</span>
          {when && <span className="muted">{t('project.machineInfoMeasured', { when })}</span>}
        </dd>
        <dt>{t('status.fps')}</dt>
        <dd className="mono">{fps === null ? '—' : whole(fps)}</dd>
        <dt>{t('status.memory')}</dt>
        <dd className="mono">
          {memoryMB === null ? '—' : t('perf.memory', { mb: whole(memoryMB) })}
        </dd>
        <dt>{t('project.machineInfoBenchmark')}</dt>
        <dd className="mono">
          {benchmark
            ? t('quality.benchmarkSummary', {
                cpu: upTo2(benchmark.cpuScore),
                draw: whole(benchmark.drawScore),
                webgl: benchmark.webgl2 ? t('quality.yes') : t('quality.no'),
                cores: whole(benchmark.cores),
              })
            : '—'}
        </dd>
        <dt>{t('project.machineInfoGpu')}</dt>
        <dd>
          <span>{t(`project.machineInfoGpuKind.${gpuClass(renderer)}`)}</span>
          <span className="muted mono">{renderer || '—'}</span>
        </dd>
        <dt>{t('project.machineInfoPixelRatio')}</dt>
        <dd>
          <span className="mono">{upTo2(window.devicePixelRatio)}</span>
          <span className="muted">
            {t('project.machineInfoPixelRatioCap', { cap: upTo2(TIERS[tier].pixelRatioCap) })}
          </span>
        </dd>
        <dt>{t('project.machineInfoRefresh')}</dt>
        <dd className="mono">
          {hz === null ? '—' : t('project.machineInfoRefreshValue', { hz: whole(hz) })}
        </dd>
        <dt>{t('project.machineInfoBrowser')}</dt>
        <dd className="mono">{browser ?? '—'}</dd>
        <dt>{t('project.machineInfoWindow')}</dt>
        {/* Read at render: the frame-rate count above renders the dialog again every second. */}
        <dd className="mono">
          {t('project.machineInfoWindowValue', {
            width: pixels(window.innerWidth),
            height: pixels(window.innerHeight),
          })}
        </dd>
      </dl>
    </dialog>
  );
}
