/**
 * The picture of a physics scene: the 2D canvas, or — for a scene with a 3D view (#302) that the
 * learner switched to 3D — that view, loaded on demand. The 3D view reads the same parameters and
 * engine state as the canvas; while it is shown this keeps the engine running (the canvas, which
 * normally drives it, is not mounted).
 */
import { Suspense, useEffect, useState } from 'react';
import type { Bio3DLesson } from '@/biology/view3d/prefs';
import { useShow3d } from '@/biology/view3d/support';
import { Bio3DToolbar } from '@/biology/view3d/switch';
import { frameDue } from '@/perf/frameDue';
import type { PhysicsScene } from '@/physics/types';
import { SceneExplanation } from './SceneExplanation';
import { sim } from './runtime';
import { StageCanvas } from './StageCanvas';
import { StageSkeleton } from './StageSkeleton';

/**
 * Advances the engine at most 60 times a second (what `StageCanvas`'s loop does, minus drawing) while
 * the run plays or a frame is owed; paused, it sleeps until the runtime wakes it (#402).
 */
function useEngineClock(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    // -1: just (re)started, the first frame only reads the clock (as in `StageCanvas`).
    let last = -1;
    let raf = 0;
    const loop = (now: number) => {
      if (!frameDue(now)) {
        raf = requestAnimationFrame(loop);
        return;
      }
      sim.tick(last < 0 ? 0 : (now - last) / 1000);
      last = now;
      raf = sim.awake ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => {
      if (raf) return;
      last = -1;
      raf = requestAnimationFrame(loop);
    };
    wake();
    const off = sim.onWake(wake);
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [on]);
}

export function SceneStage({ scene }: { scene: PhysicsScene }) {
  // Only scenes with a 3D view are listed in the kit's lessons; for the others this is unused.
  const lesson = scene.id as Bio3DLesson;
  const { show3d } = useShow3d(lesson);
  const View3D = scene.view3d;
  const on = View3D !== undefined && show3d;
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
          <div className="stage__view-switch">
            <Bio3DToolbar lesson={lesson} />
          </div>
        </>
      )}
      <SceneExplanation scene={scene} onCover={setCovered} />
    </>
  );
}
