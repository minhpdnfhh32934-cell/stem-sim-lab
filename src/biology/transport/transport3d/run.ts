/**
 * The run of "Khuếch tán & thẩm thấu" that the 3D view and the 2D pictures share: one clock
 * (`useTransport3D`) and the model at its moment. No three.js here: the 2D page imports it.
 */
import { useEffect, useMemo } from 'react';
import { useOsmosis } from '../osmosisData';
import { useTransport } from '../store';
import { diffusionFrameAt, type DiffusionModel3D } from './diffusion';
import type { TransportView3D } from './facts';
import { advanceOsmosis, osmosisFrameAt, osmosisModel3d, type OsmosisModel3D } from './osmosis';
import { diffusion3dFor, useTransport3D } from './store';

/** Seconds a whole time range takes to play. */
export const PLAY_SECONDS = 12;

/**
 * The span the run is in: the one shown, until an input gives the spans another length; then the one
 * that holds the clock's time, so the moment on screen stays the same.
 */
export function pageOf(s: { t: number; page: number; span: number }, span: number): number {
  return s.span === span ? s.page : Math.floor(s.t / span);
}

/** The moment shown: the clock's time, kept inside the span `page`. */
export function shownMoment(t: number, page: number, span: number): number {
  return Math.min(Math.max(page * span, t), (page + 1) * span);
}

export interface TransportRun {
  mode: 'diffusion' | 'osmosis';
  /** The two models of the lesson's inputs (the same objects until an input changes). */
  diffusion: DiffusionModel3D;
  osmosis: OsmosisModel3D;
  /** The process's model and its frame at the clock's time. */
  view: TransportView3D;
  /** Endless (#205 C5): the span shown starts at `from` and is `span` long (the run's units). */
  from: number;
  span: number;
}

export function useTransportRun(): TransportRun {
  const mode = useTransport((s) => s.mode);
  const particles = useTransport((s) => s.particles);
  const pores = useTransport((s) => s.pores);
  const c1 = useTransport((s) => s.c1);
  const c2 = useTransport((s) => s.c2);
  const v1 = useTransport((s) => s.v1);
  const v2 = useTransport((s) => s.v2);
  const pa = useTransport((s) => s.pa);
  const run = useTransport((s) => s.run);
  const osm = useOsmosis();
  const diffusion = useMemo(
    () => diffusion3dFor({ particles, pores, c1, c2, v1, v2, pa, run }),
    [particles, pores, c1, c2, v1, v2, pa, run],
  );
  const osmosis = useMemo(() => osmosisModel3d(osm), [osm]);
  const t = useTransport3D((s) => s.t);
  // Endless (#205 C5): spans of the process's tEnd one after the other; `page` is the one shown.
  const span = mode === 'diffusion' ? diffusion.tEnd : osmosis.tEnd;
  const page = useTransport3D((s) => pageOf(s, span));
  useEffect(() => {
    useTransport3D.setState((s) => ({ page: pageOf(s, span), span }));
  }, [span]);
  const from = page * span;
  const x = shownMoment(t, page, span);
  // Osmosis: the span's samples, by DOPRI5 from the last sample of the span before.
  const osmosisKey = JSON.stringify([osmosis.p, osmosis.tEnd]);
  const osmosisRun = useMemo(
    () =>
      advanceOsmosis(useTransport3D.getState().osmosis, {
        key: osmosisKey,
        page: mode === 'osmosis' ? page : 0,
        d: osmosis,
      }),
    [osmosisKey, mode, page, osmosis],
  );
  useEffect(() => {
    useTransport3D.setState({ osmosis: osmosisRun });
  }, [osmosisRun]);
  const view: TransportView3D = useMemo(
    () =>
      mode === 'diffusion'
        ? { mode, model: diffusion, frame: diffusionFrameAt(diffusion, x) }
        : {
            mode,
            model: { ...osmosis, traj: osmosisRun.traj },
            frame: osmosisFrameAt({ ...osmosis, traj: osmosisRun.traj }, x),
          },
    [mode, diffusion, osmosis, osmosisRun, x],
  );

  // Another process starts from t = 0; "Chạy lại" plays from t = 0 again.
  useEffect(
    () =>
      useTransport.subscribe((s, prev) => {
        if (s.mode !== prev.mode)
          useTransport3D.setState({ t: 0, page: 0, playing: false, selected: null });
        else if (s.run !== prev.run) useTransport3D.setState({ t: 0, page: 0, playing: true });
      }),
    [],
  );
  // Leaving the picture pauses the run.
  useEffect(
    () => () => {
      useTransport3D.setState({ playing: false });
    },
    [],
  );
  return { mode, diffusion, osmosis, view, from, span };
}

/** One frame of `dt` seconds: t runs on, span after span (#205 C5). */
export function advanceTransport(dt: number, span: number): void {
  const s = useTransport3D.getState();
  const next = s.t + (dt * span) / PLAY_SECONDS;
  const page = pageOf(s, span);
  // Past the end of the span shown: the next one (its first sample is this one's last).
  useTransport3D.setState({ t: next, page: next >= (page + 1) * span ? page + 1 : page, span });
}
