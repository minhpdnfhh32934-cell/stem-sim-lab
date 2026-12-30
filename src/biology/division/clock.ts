/**
 * Cell division on the shared time bar (#495): an order of stages, so no time is written. The place
 * is the 3D view's `t`; the 2D picture and the saved files read it as the stage `index`.
 */
import { useStore, type StoreApi } from 'zustand';
import type { LocalizedText } from '@/core/data/dataset';
import { storeClock } from '@/modules/clock';
import { afterPicture, heardFrom, withStops } from '@/modules/clockParts';
import type { StageClock } from './division3d/clock';
import type { Division } from './division';
import { MEIOSIS_STAGE_SHORT } from './meiosis3d/components';
import {
  meiosisIndex2dOf,
  meiosisStage3dOf,
  meiosisTimelineFor,
  useMeiosis3D,
} from './meiosis3d/store';
import { STAGE3D_SHORT } from './mitosis3d/components';
import { index2dOf, stage3dOf, timelineFor, useMitosis3D } from './mitosis3d/store';
import { useDivisionStore, type DivisionState } from './state';

interface Place {
  t: number;
  /** The stage of the 2D picture and its table. */
  index: number;
}

function division<S extends string>(lesson: {
  place: Pick<StoreApi<{ t: number }>, 'getState' | 'getInitialState' | 'subscribe' | 'setState'>;
  timeline: (d: DivisionState) => Omit<StageClock<S>, 'timeAt'>;
  index: (stage: S) => number;
  stage: (index: number) => S;
  name: Record<S, LocalizedText>;
}) {
  const { place } = lesson;
  const timeline = () => lesson.timeline(useDivisionStore.getState());
  const indexAt = (t: number) => lesson.index(timeline().stageAt(t).stage);
  const getState = (): DivisionState & Place => {
    const { t } = place.getState();
    return { ...useDivisionStore.getState(), t, index: indexAt(t) };
  };
  const store = {
    getState,
    setState: ({ t, index, ...inputs }: Partial<DivisionState & Place>) => {
      useDivisionStore.setState(inputs);
      // A stage of the 2D picture is the moment the 3D view shows its arrangement; within the
      // stage on screen nothing moves.
      if (t !== undefined) place.setState({ t });
      else if (index !== undefined && index !== indexAt(place.getState().t))
        place.setState({ t: timeline().keyTime(lesson.stage(index)) });
    },
    subscribe: (listener: (s: DivisionState & Place) => void) =>
      heardFrom(
        useDivisionStore,
        place,
      )(() => {
        listener(getState());
      }),
  };
  const clock = afterPicture(
    withStops(
      storeClock<DivisionState & Place>(
        store,
        ({ t }) => {
          const { total, stageAt } = timeline();
          return {
            kind: 'steps',
            at: t,
            from: 0,
            to: total,
            step: 1,
            fine: 0.001,
            seconds: total,
            text: lesson.name[stageAt(t).stage],
          };
        },
        (t) => ({ t, index: indexAt(t) }),
        store.setState,
      ),
      () => timeline().stages.map((s) => timeline().keyTime(s.id)),
    ),
  );
  /** Shows a stage of the 2D picture. */
  const goTo = (index: number) => {
    clock.seek(timeline().keyTime(lesson.stage(index)));
  };
  return { store, clock, place, indexAt, goTo };
}

export const DIVISION = {
  mitosis: division({
    place: useMitosis3D,
    timeline: (d) => timelineFor(d.pairs, d.cellType),
    index: index2dOf,
    stage: stage3dOf,
    name: STAGE3D_SHORT,
  }),
  meiosis: division({
    place: useMeiosis3D,
    timeline: (d) => meiosisTimelineFor(d.pairs, d.crossover, d.seed),
    index: meiosisIndex2dOf,
    stage: meiosisStage3dOf,
    name: MEIOSIS_STAGE_SHORT,
  }),
};
export const mitosisClock = DIVISION.mitosis.clock;
export const meiosisClock = DIVISION.meiosis.clock;

/** The stage of the 2D picture on the time bar. */
export function useStageIndex(kind: Division): number {
  const { place, indexAt } = DIVISION[kind];
  return useStore(place, (s) => indexAt(s.t));
}
