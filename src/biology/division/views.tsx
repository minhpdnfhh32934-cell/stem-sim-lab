import { Suspense, lazy } from 'react';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { DimRestSwitch } from '../view3d/DimRestSwitch';
import { useNo3dNotice, useNo3dReason } from '../view3d/support';
import { DivisionBottom, DivisionPanel, DivisionStage } from './DivisionViews';
import { Meiosis3DSwitch } from './meiosis3d/Meiosis3DSwitch';
import { Meiosis3DBottom, Meiosis3DParts } from './meiosis3d/panels';
import { useMeiosis3D } from './meiosis3d/store';
import { Mitosis3DSwitch } from './mitosis3d/Mitosis3DSwitch';
import { Mitosis3DBottom, Mitosis3DParts } from './mitosis3d/panels';
import { useMitosis3D } from './mitosis3d/store';
import { useDivisionStore } from './state';

// three.js is loaded only when a 3D view is shown.
const Mitosis3DView = lazy(() =>
  import('./mitosis3d/Mitosis3DView').then((m) => ({ default: m.Mitosis3DView })),
);
const Meiosis3DView = lazy(() =>
  import('./meiosis3d/Meiosis3DView').then((m) => ({ default: m.Meiosis3DView })),
);

export function MitosisStage() {
  const view3d = useDivisionStore((s) => s.view3d);
  const reason = useNo3dReason(useMitosis3D((s) => s.webglFailed));
  const show3d = view3d && !reason;
  const notice = useNo3dNotice(view3d, reason);
  if (show3d) {
    return (
      <Suspense fallback={<StageSkeleton />}>
        <Mitosis3DView />
      </Suspense>
    );
  }
  return <DivisionStage kind="mitosis" toolbar={<Mitosis3DSwitch />} notice={notice} />;
}

/** True while the 3D view is on screen (panels follow it). */
function use3dActive(): boolean {
  return useMitosis3D((s) => s.active);
}

export const MitosisPanel = () => {
  const active = use3dActive();
  return (
    <>
      <DivisionPanel kind="mitosis" />
      {active && <Mitosis3DParts />}
      {active && <DimRestSwitch />}
    </>
  );
};
export const MitosisBottom = () =>
  use3dActive() ? <Mitosis3DBottom /> : <DivisionBottom kind="mitosis" />;
export function MeiosisStage() {
  const view3d = useDivisionStore((s) => s.meiosisView3d);
  const reason = useNo3dReason(useMeiosis3D((s) => s.webglFailed));
  const show3d = view3d && !reason;
  const notice = useNo3dNotice(view3d, reason);
  if (show3d) {
    return (
      <Suspense fallback={<StageSkeleton />}>
        <Meiosis3DView />
      </Suspense>
    );
  }
  return <DivisionStage kind="meiosis" toolbar={<Meiosis3DSwitch />} notice={notice} />;
}

export const MeiosisPanel = () => {
  const active = useMeiosis3D((s) => s.active);
  return (
    <>
      <DivisionPanel kind="meiosis" />
      {active && <Meiosis3DParts />}
      {active && <DimRestSwitch />}
    </>
  );
};
export const MeiosisBottom = () =>
  useMeiosis3D((s) => s.active) ? <Meiosis3DBottom /> : <DivisionBottom kind="meiosis" />;
