import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { timeGpuFrames } from './gpuFrameTime';

// 2026-12-13 (N11 weak-machine study): the GPU's time a frame, from timer queries, for the
// frame-rate watch (gpuFrameTime.ts, qualityWatch.ts).

const EXT = { TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb };

/** A stand-in for a WebGL 2 context with timer queries: results arrive when `finish` says. */
function fakeGl(withTimer = true) {
  let next = 0;
  let current: { id: number } | null = null;
  const results = new Map<object, number>(); // ns, once available
  const running: object[] = []; // ended, not yet finished by the GPU, oldest first
  const log: string[] = [];
  const gl = {
    QUERY_RESULT_AVAILABLE: 0x8867,
    QUERY_RESULT: 0x8866,
    CURRENT_QUERY: 0x8865,
    disjoint: false,
    getExtension: (name: string) =>
      withTimer && name === 'EXT_disjoint_timer_query_webgl2' ? EXT : null,
    getParameter: (p: number) => (p === EXT.GPU_DISJOINT_EXT ? gl.disjoint : null),
    getQuery: () => current,
    createQuery: () => ({ id: next++ }),
    deleteQuery: (q: { id: number }) => log.push(`delete ${q.id}`),
    beginQuery: (_t: number, q: { id: number }) => {
      results.delete(q); // a query begun again has no result until it ends again
      current = q;
      log.push(`begin ${q.id}`);
    },
    endQuery: () => {
      log.push(`end ${current?.id}`);
      if (current) running.push(current);
      current = null;
    },
    getQueryParameter: (q: object, p: number) =>
      p === gl.QUERY_RESULT_AVAILABLE ? results.has(q) : results.get(q),
    /** The GPU finished the oldest timed render still running, in `ms`. */
    finish: (ms: number) => {
      const q = running.shift();
      if (q) results.set(q, ms * 1e6);
    },
    /** An outside timer query running (a profiler's). */
    occupy: (on: boolean) => (current = on ? { id: -1 } : null),
    log,
  };
  return gl;
}

function setUp(withTimer = true) {
  const gl = fakeGl(withTimer);
  const made = new Map<number, object>();
  const create = gl.createQuery;
  gl.createQuery = () => {
    const q = create();
    made.set(q.id, q);
    return q;
  };
  let frame = 0;
  const draws: string[] = [];
  const renderer = {
    getContext: () => gl,
    render: (scene: { name: string }) => draws.push(scene.name),
  };
  const taken: number[] = [];
  const uninstall = timeGpuFrames(
    renderer as unknown as THREE.WebGLRenderer,
    (ms) => taken.push(ms),
    () => frame,
  );
  const draw = (name: string) =>
    (renderer.render as unknown as (s: object, c: object) => void)({ name }, {});
  return {
    gl,
    made,
    renderer,
    draws,
    taken,
    uninstall,
    draw,
    nextFrame: () => frame++,
  };
}

describe('the GPU’s time a frame (gpuFrameTime.ts)', () => {
  it('sums each frame’s timed renders and hands the sum on once the next frame’s results are in', () => {
    const t = setUp();
    t.draw('city');
    t.draw('world'); // frame 0: two renders, queries 0 and 1
    t.nextFrame();
    t.gl.finish(3);
    t.gl.finish(15);
    t.draw('world'); // frame 1, query 2 (frame 0's results collected first)
    expect(t.taken).toEqual([]); // frame 0's sum waits for a later frame's result
    t.nextFrame();
    t.gl.finish(16);
    t.draw('world');
    expect(t.taken).toEqual([18]);
    expect(t.draws).toEqual(['city', 'world', 'world', 'world']);
  });

  it('leaves a render untimed while another timer query runs (a profiler’s, or an outer render)', () => {
    const t = setUp();
    t.gl.occupy(true);
    t.draw('world');
    expect(t.gl.log).toEqual([]);
    expect(t.draws).toEqual(['world']);
  });

  // 2026-12-13 (N11 Tier 2): a sum short of its frame (one render untimed) misled the dynamic
  // resolution and the frame-rate watch on the 610M, uncapped (4 ms handed on for 20 ms frames).
  it('never hands on a frame one of whose renders went untimed', () => {
    const t = setUp();
    t.draw('city'); // frame 0: the city timed…
    t.gl.occupy(true);
    t.draw('world'); // …the world not (another query running): frame 0 is partial
    t.gl.occupy(false);
    t.nextFrame();
    t.gl.finish(3);
    t.draw('world'); // frame 1, timed whole
    t.nextFrame();
    t.gl.finish(16);
    t.draw('world'); // frame 2
    t.nextFrame();
    t.gl.finish(17);
    t.draw('world');
    expect(t.taken).toEqual([16]); // frame 0's 3 ms never handed on; frame 2's waits for frame 3
  });

  it('drops every result in flight when the GPU says its timing was disjoint', () => {
    const t = setUp();
    t.draw('world');
    t.nextFrame();
    t.gl.finish(30);
    t.gl.disjoint = true;
    t.draw('world'); // query 0 dropped, and timing frame 1 again
    t.gl.disjoint = false;
    t.nextFrame();
    t.gl.finish(10);
    t.draw('world'); // frame 2: query 1
    t.nextFrame();
    t.gl.finish(11);
    t.draw('world');
    expect(t.taken).toEqual([10]); // 30 dropped; frame 1's 10 handed on, frame 2's waits
  });

  it('does nothing without timer queries; uninstalled, renders as before and frees its queries', () => {
    const none = setUp(false);
    none.draw('world');
    expect(none.gl.log).toEqual([]);
    expect(none.draws).toEqual(['world']);
    const t = setUp();
    t.draw('world');
    t.uninstall();
    expect(t.gl.log).toContain('delete 0');
    t.gl.log.length = 0;
    t.draw('world');
    expect(t.gl.log).toEqual([]);
  });
});
