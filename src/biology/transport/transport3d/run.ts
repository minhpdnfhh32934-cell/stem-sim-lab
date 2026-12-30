/**
 * The run of "Khuếch tán & thẩm thấu" that the 3D view and the 2D pictures share: the model at the
 * moment of the time bar (`transportClock`). No three.js here: the 2D page imports it.
 */
import { useEffect, useMemo } from 'react';
import { useOsmosis } from '../osmosisData';
import { useTransport } from '../store';
import { diffusionFrameAt, type DiffusionModel3D } from './diffusion';
import type { TransportView3D } from './facts';
import { advanceOsmosis, osmosisFrameAt, osmosisModel3d, type OsmosisModel3D } from './osmosis';
import { diffusion3dFor, useTransport3D } from './store';

export interface TransportRun {
  mode: 'diffusion' | 'osmosis';
  /** The two models of the lesson's inputs (the same objects until an input changes). */
  diffusion: DiffusionModel3D;
  osmosis: OsmosisModel3D;
  /** The process's model and its frame at the clock's time. */
  view: TransportView3D;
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
  // Endless (#205 C5): spans of the process's tEnd one after the other; `page` is the one shown.
  const page = useTransport3D((s) => s.page);
  const span = mode === 'diffusion' ? diffusion.tEnd : osmosis.tEnd;
  const x = page * span + useTransport3D((s) => s.t);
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
  return { mode, diffusion, osmosis, view };
}
