import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { formatNumber } from '@/app/i18n';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { PLAYBACK_SPEEDS, useWorkspaceStore, type PlaybackSpeed } from '@/app/workspaceStore';
import { TimeBar } from './TimeBar';

/** The time bar of a physics scene: its engine's time (§7.1, bottom of the stage). */
export const Timeline = memo(function Timeline() {
  const locale = useSettingsStore((s) => s.locale);
  const { playing, speed, setSpeed, simTime, hasSimulation } = useWorkspaceStore(
    useShallow((s) => ({
      playing: s.playing,
      speed: s.speed,
      setSpeed: s.setSpeed,
      simTime: s.simTime,
      hasSimulation: s.hasSimulation,
    })),
  );
  const { start, duration, scrubTime, invalid } = useSimStore(
    useShallow((s) => ({
      start: s.start,
      duration: s.duration,
      scrubTime: s.scrubTime,
      invalid: s.validation.length > 0,
    })),
  );
  const shown = scrubTime ?? simTime;
  const timeText = formatNumber(locale, shown, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });

  return (
    <TimeBar
      playing={playing}
      canRun={hasSimulation && !invalid}
      canReset={hasSimulation}
      canScrub={hasSimulation && duration > 0}
      text={`t = ${timeText} s`}
      valueText={`${timeText} s`}
      from={start}
      to={duration}
      at={shown}
      onToggle={() => {
        sim.togglePlay();
      }}
      onStep={() => {
        sim.step();
      }}
      onReset={() => {
        sim.reset();
      }}
      onScrub={(at) => {
        sim.scrub(at);
      }}
      speed={speed}
      speeds={PLAYBACK_SPEEDS}
      onSpeed={(s) => {
        setSpeed(s as PlaybackSpeed);
      }}
    />
  );
});
