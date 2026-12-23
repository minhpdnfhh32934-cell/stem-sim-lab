import type * as THREE from 'three';

/** The extension's names (EXT_disjoint_timer_query_webgl2). */
interface TimerQuery {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

/**
 * At most this many timed draws waiting for their result (a few frames' worth: an uncapped frame
 * rate keeps the CPU two or three frames ahead of a weak GPU, each frame a render or more).
 */
const IN_FLIGHT = 32;
/** Frames lately left partly untimed (`partial`): a ring of their timestamps. */
const PARTIAL_RING = 8;

/**
 * Times the GPU's work for each frame (N11, 2026-12-13; docs/phase-n11-perf.md): every
 * `renderer.render` of a frame — the world, the city's pass, a post chain's passes — in a timer
 * query of its own (EXT_disjoint_timer_query_webgl2), summed per frame (the frame's timestamp,
 * `document.timeline.currentTime`) and handed to `take` (ms) once its results are in, a frame or
 * two later. For the frame-rate watch (qualityWatch.ts): frame intervals hide a GPU that cannot
 * hold the frame rate behind the display's pacing (the Radeon 610M at Medium: 18–24 ms of GPU a
 * frame, 43–55 fps). Results the GPU marks disjoint are dropped. Nothing where the browser has no
 * timer queries, nor while another timer query runs (a profiler's): that render is left untimed.
 * A frame one of whose renders went untimed (every query in flight, or another one running) is
 * never handed on: its sum would be a part of its time (N11 Tier 2, 2026-12-13: on the Radeon
 * 610M, uncapped, a third of the hall's frames were handed on as 4 ms of their 20).
 * Allocation-free per frame once its queries exist. Returns the uninstall.
 */
export function timeGpuFrames(
  renderer: THREE.WebGLRenderer,
  take: (ms: number) => void,
  now: () => number = () => Number(document.timeline.currentTime ?? 0),
): () => void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerQuery | null;
  if (!ext) return () => undefined;
  const render = renderer.render.bind(renderer);
  const free: WebGLQuery[] = [];
  // A ring of timed renders waiting for their results: the query and its frame.
  const queries: (WebGLQuery | null)[] = new Array<WebGLQuery | null>(IN_FLIGHT).fill(null);
  const frames = new Float64Array(IN_FLIGHT);
  let head = 0;
  let count = 0;
  let sumFrame = NaN;
  let sum = 0;
  const partial = new Float64Array(PARTIAL_RING).fill(NaN);
  let partialAt = 0;
  const isPartial = (frame: number) => {
    for (let i = 0; i < PARTIAL_RING; i++) if (partial[i] === frame) return true;
    return false;
  };
  const collect = () => {
    if (count === 0) return;
    if (gl.getParameter(ext.GPU_DISJOINT_EXT) === true) {
      // The GPU's clock jumped: every result in flight is meaningless.
      for (; count > 0; count--, head = (head + 1) % IN_FLIGHT) {
        const q = queries[head];
        if (q) free.push(q);
        queries[head] = null;
      }
      sumFrame = NaN;
      sum = 0;
      return;
    }
    while (count > 0) {
      const q = queries[head];
      if (!q || gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) !== true) break;
      const ms = Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6;
      const frame = frames[head] ?? 0;
      queries[head] = null;
      free.push(q);
      head = (head + 1) % IN_FLIGHT;
      count--;
      if (frame !== sumFrame) {
        if (!Number.isNaN(sumFrame) && !isPartial(sumFrame)) take(sum);
        sumFrame = frame;
        sum = 0;
      }
      sum += ms;
    }
  };
  renderer.render = (scene, camera) => {
    collect();
    let query: WebGLQuery | null = null;
    if (count < IN_FLIGHT && gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY) === null) {
      query = free.pop() ?? gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    } else {
      // Untimed: this frame's sum would be short of its time, so it is not handed on.
      const frame = now();
      if (!isPartial(frame)) {
        partial[partialAt] = frame;
        partialAt = (partialAt + 1) % PARTIAL_RING;
      }
    }
    try {
      render(scene, camera);
    } finally {
      if (query) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        const at = (head + count) % IN_FLIGHT;
        queries[at] = query;
        frames[at] = now();
        count++;
      }
    }
  };
  return () => {
    renderer.render = render;
    for (const q of [...free, ...queries]) if (q) gl.deleteQuery(q);
    free.length = 0;
    queries.fill(null);
    count = 0;
  };
}
