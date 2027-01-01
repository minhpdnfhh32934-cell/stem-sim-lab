import { useEffect } from 'react';
import { translate } from './i18n';
import { AppShell } from './layout/AppShell';
import { STORAGE_FULL } from './storage';
import { toast } from '@/ui/toast';
import { useSettingsStore } from './settings/settingsStore';
import { useApplyTheme } from './theme/useApplyTheme';
import { useStartupBenchmark } from '@/perf/useStartupBenchmark';
import { Boundary } from '@/ui/Boundary';
import { TooltipLayer } from '@/ui/TooltipLayer';
import { AgeGate } from '@/safety/AgeGate';
import { PrivacyDialog } from '@/safety/PrivacyDialog';
import { useProfileStore } from './learner/profileStore';
import { useAndroid } from './android/android';
import { RotateNotice } from './android/RotateNotice';

/** Says once that what the learner does from now on is not kept. */
function useStorageNotice() {
  useEffect(() => {
    const tell = () =>
      toast(translate(useSettingsStore.getState().locale, 'app.storageFull'), 'warn');
    window.addEventListener(STORAGE_FULL, tell, { once: true });
    return () => {
      window.removeEventListener(STORAGE_FULL, tell);
    };
  }, []);
}

export function App() {
  useStorageNotice();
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
