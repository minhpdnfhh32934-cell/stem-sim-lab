/**
 * The picture of a physics scene: the 2D canvas, or — for a scene with a 3D view (#302) that the
 * learner switched to 3D — that view, loaded on demand. The 3D view reads the same parameters and
 * engine state as the canvas; while it is shown this keeps the engine running (the canvas, which
 * normally drives it, is not mounted).
 */
import { Suspense, useEffect, useState } from 'react';
import { useWorkspaceStore } from '@/app/workspaceStore';
import type { Bio3DLesson } from '@/biology/view3d/prefs';
import { useShow3d } from '@/biology/view3d/support';
import { Bio3DToolbar } from '@/biology/view3d/switch';
import { cancelFrame, requestFrame } from '@/perf/frames';
import type { PhysicsScene } from '@/physics/types';
import { SceneExplanation } from './SceneExplanation';
import { frameMeter } from '@/ui/three/loop';
import { sim } from './runtime';
import { useSimStore } from './simStore';
import { StageCanvas } from './StageCanvas';
import { StageSkeleton } from './StageSkeleton';

/**
 * Advances the engine at most 60 times a second (what `StageCanvas`'s loop does, minus drawing) while
 * the run plays or a frame is owed; paused, it sleeps until the runtime wakes it (#402). While it
 * plays, its frames are measured like any 3D view's: too slow, and the overload ladder steps in.
 */
function useEngineClock(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    // -1: just (re)started, the first frame only reads the clock (as in `StageCanvas`).
    let last = -1;
    let raf = 0;
    const meter = frameMeter();
    const loop = (now: number) => {
      const dt = last < 0 ? 0 : (now - last) / 1000;
      last = now;
      if (useWorkspaceStore.getState().playing) meter.frame(now, dt);
      else meter.stop();
      sim.tick(dt);
      raf = sim.awake ? requestFrame(loop) : 0;
    };
    const wake = () => {
      if (raf) return;
      last = -1;
      raf = requestFrame(loop);
    };
    wake();
    const off = sim.onWake(wake);
    return () => {
      off();
      cancelFrame(raf);
      meter.stop();
    };
  }, [on]);
}

export function SceneStage({ scene }: { scene: PhysicsScene }) {
  // Only scenes with a 3D view are listed in the kit's lessons; for the others this is unused.
  const lesson = scene.id as Bio3DLesson;
  const { show3d } = useShow3d(lesson);
  const View3D = scene.view3d;
  // A file or a problem may open with values the scene refuses: no 3D view is built from those. One
  // that stands stays while a slider passes them, so its camera and pictures are not lost.
  const valid = useSimStore((s) => s.validation.length === 0);
  const [built, setBuilt] = useState(valid);
  if (valid && !built) setBuilt(true);
  const on = View3D !== undefined && show3d && built;
  useEngineClock(on);
  const [covered, setCovered] = useState({ right: 0, bottom: 0 });
  return (
    <>
      {!View3D ? (
        <StageCanvas scene={scene} insetRight={covered.right} insetBottom={covered.bottom} />
      ) : on ? (
        <Suspense fallback={<StageSkeleton />}>
          <View3D />
        </Suspense>
      ) : (
        <>
          <StageCanvas scene={scene} insetRight={covered.right} insetBottom={covered.bottom} />
          {/* On a phone the switch is at the bottom too: over the result, not under it. */}
          <div className="stage__view-switch" style={{ marginBottom: covered.bottom }}>
            <Bio3DToolbar lesson={lesson} />
          </div>
        </>
      )}
      <SceneExplanation scene={scene} onCover={setCovered} />
    </>
  );
}
