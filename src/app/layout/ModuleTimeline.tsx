import { useSyncExternalStore } from 'react';
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { CLOCK_SPEEDS, type ClockFrame, type ModuleClock } from '@/modules/clock';
import { useFrameLoop } from '@/ui/three/loop';
import { TimeBar } from './TimeBar';

/** The time bar of a module: the same bar, moved by the lesson's own clock (#495). */
export function ModuleTimeline({ clock }: { clock: ModuleClock }) {
  const t = useT();
  const Lz = useLocalized();
  // Compared as text: a store that changed something else does not draw the bar again.
  const key = useSyncExternalStore(clock.subscribe, () =>
    JSON.stringify([clock.get(), clock.speed.get()]),
  );
  const [frame, speed] = JSON.parse(key) as [ClockFrame | null, number];

  // Only this loop moves the lesson: with the bar off the screen it waits where it is.
  useFrameLoop(frame?.playing ?? false, (dt) => clock.advance(dt));

  const text = frame ? Lz(frame.text) : t('timeline.nothing');
  return (
    <TimeBar
      playing={frame?.playing ?? false}
      canRun={frame !== null}
      canReset={frame !== null}
      canScrub={frame !== null}
      text={text}
      valueText={text}
      from={frame?.from ?? 0}
      to={frame?.to ?? 1}
      at={frame?.at ?? 0}
      {...(frame && frame.fine * 100 > frame.to - frame.from ? { scrubStep: frame.fine } : {})}
      onToggle={() => {
        clock.play(!frame?.playing);
      }}
      onStep={() => {
        clock.step();
      }}
      onReset={() => {
        clock.reset();
      }}
      onScrub={(at) => {
        clock.seek(at);
      }}
      speed={speed}
      speeds={CLOCK_SPEEDS}
      onSpeed={(s) => {
        clock.speed.set(s);
      }}
    />
  );
}
