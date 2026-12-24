import { Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { formatNumber, useT } from '@/app/i18n';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { IconButton } from '@/ui/IconButton';

export interface TimeBarProps {
  playing: boolean;
  /** Play and Step work; Reset and the scrubber have their own say. */
  canRun: boolean;
  canReset: boolean;
  canScrub: boolean;
  /** The position as the bar shows it ("t = 0,500 s"), and as a screen reader says it. */
  text: string;
  valueText: string;
  from: number;
  to: number;
  at: number;
  /** The bar's own step where its positions are far apart (whole orders): the arrow keys use it. */
  scrubStep?: number;
  onToggle: () => void;
  onStep: () => void;
  onReset: () => void;
  onScrub: (at: number) => void;
  speed: number;
  speeds: readonly number[];
  onSpeed: (speed: number) => void;
}

/**
 * Play / pause / step / reset, scrubber and speed: the one time bar of every simulation. It only
 * shows and reports; `Timeline` (physics engines) and `ModuleTimeline` (a module's clock) drive it.
 */
export function TimeBar(p: TimeBarProps) {
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);
  const max = Math.max(p.to, p.from + 1e-6);
  return (
    <div className="timeline" role="group" aria-label={t('timeline.regionLabel')}>
      <IconButton
        icon={Play}
        altIcon={Pause}
        showAlt={p.playing}
        label={p.playing ? t('timeline.pause') : t('timeline.play')}
        variant="accent"
        tooltipSide="top"
        disabled={!p.canRun}
        onClick={p.onToggle}
      />
      <IconButton
        icon={StepForward}
        label={t('timeline.step')}
        tooltipSide="top"
        disabled={!p.canRun}
        onClick={p.onStep}
      />
      <IconButton
        icon={RotateCcw}
        label={t('timeline.reset')}
        tooltipSide="top"
        animation="spin"
        disabled={!p.canReset}
        onClick={p.onReset}
      />

      <output className="timeline__time mono" aria-label={t('timeline.time')}>
        {p.text}
      </output>

      <input
        type="range"
        className="timeline__scrubber"
        aria-label={t('timeline.scrubber')}
        aria-valuetext={p.valueText}
        min={p.from}
        max={max}
        step={p.scrubStep ?? 'any'}
        value={Math.min(Math.max(p.at, p.from), max)}
        disabled={!p.canScrub}
        onChange={(e) => {
          p.onScrub(Number(e.target.value));
        }}
      />

      <label className="timeline__speed">
        <span className="sr-only">{t('timeline.speed')}</span>
        <select
          value={p.speed}
          data-tip={t('timeline.speed')}
          data-tip-side="top"
          onChange={(e) => {
            p.onSpeed(Number(e.target.value));
          }}
        >
          {p.speeds.map((s) => (
            <option key={s} value={s}>
              ×{formatNumber(locale, s)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
