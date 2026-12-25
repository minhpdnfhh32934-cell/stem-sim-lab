import { AppShell } from './layout/AppShell';
import { useApplyTheme } from './theme/useApplyTheme';
import { useStartupBenchmark } from '@/perf/useStartupBenchmark';
import { Boundary } from '@/ui/Boundary';
import { TooltipLayer } from '@/ui/TooltipLayer';
import { AgeGate } from '@/safety/AgeGate';
import { PrivacyDialog } from '@/safety/PrivacyDialog';
import { useProfileStore } from './learner/profileStore';
import { useAndroid } from './android/android';
import { RotateNotice } from './android/RotateNotice';

export function App() {
  useApplyTheme();
  useStartupBenchmark();
  useAndroid();
  const onboarded = useProfileStore((s) => s.onboarded);
  return (
    <>
      <Boundary whole>
        <AppShell />
      </Boundary>
      <AgeGate hold={!onboarded} />
      <PrivacyDialog />
      <TooltipLayer />
      <RotateNotice />
    </>
  );
}
