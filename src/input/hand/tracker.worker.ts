/// <reference lib="webworker" />
/**
 * Hand and arm tracking off the main thread: MediaPipe HandLandmarker + PoseLandmarker lite in
 * VIDEO mode; only the hands and pose of the person nearest to the camera go back (`nearest.ts`).
 * GPU is used only when every task's own WebGL2 canvas names a known discrete model. Otherwise the
 * canvases are released and CPU runs without a canvas option. A GPU creation failure is returned
 * to the page so it can create a fresh CPU-only worker. MediaPipe still uploads each frame through
 * a small WebGL context in this worker to convert it (no other input path in 1.2.3); without WebGL
 * every frame fails and the camera turns off with an error. Frames arrive as ImageBitmaps, are read
 * and closed at once; only joint coordinates go back. Nothing is stored. The network guard runs
 * before MediaPipe loads.
 */
import type { HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import { createArmReader } from './armReader';
import { handFramesOf, posesOf } from './convert';
import { createHandReader } from './handReader';
import type { HandCount } from './hands';
import { createNearest } from './nearest';
import { guardNetwork } from './netGuard';
import { MODEL_FILES, type TrackerIn, type TrackerOut } from './protocol';
import { knownDiscrete, rendererString } from '../../ui/three/gpuInfo.shared';

guardNetwork(self, [
  wasmLoaderPath,
  wasmBinaryPath,
  `${import.meta.env.BASE_URL}${MODEL_FILES.hand}`,
  `${import.meta.env.BASE_URL}${MODEL_FILES.pose}`,
]);

/**
 * Hands and people MediaPipe looks for beyond those kept, so that someone else's cannot crowd out
 * the player's (a tracker that follows as many as it looks for searches no more).
 */
const OTHER_HANDS = 2;
const PEOPLE = 3;

/**
 * `hand` looks for all hands, `one` follows a hand alone, `wide` looks for more while someone
 * else's hand is in the way (`handReader.ts`). With one hand kept, `hand` is the wide one.
 */
let hand: HandLandmarker | null = null;
let one: HandLandmarker | null = null;
let wide: HandLandmarker | null = null;
let pose: PoseLandmarker | null = null;
let arm = createArmReader(1);
let readHands = createHandReader();
let nearest = createNearest(1);
/** Person changes survive a failed frame until a result can carry the reset to the page. */
let pendingPersonChanged = false;

type Delegate = 'CPU' | 'GPU';
type TrackerSet = [HandLandmarker, HandLandmarker, HandLandmarker | null, PoseLandmarker];
class GpuInitFailure extends Error {
  readonly gpuFailed = true;

  constructor(readonly reason: unknown) {
    super(String(reason));
  }
}

type CanvasProbe = { canvas: OffscreenCanvas; gl: WebGL2RenderingContext | null };

/** Probe the exact canvases MediaPipe will own. GPU requires a named discrete model on each one. */
function gpuTaskCanvases(taskCount: number): OffscreenCanvas[] | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const probes: CanvasProbe[] = [];
  let allKnownDiscrete = true;
  for (let i = 0; i < taskCount; i++) {
    try {
      const canvas = new OffscreenCanvas(1, 1);
      let gl: WebGL2RenderingContext | null = null;
      try {
        gl = canvas.getContext('webgl2');
      } catch {
        // A context that cannot be read is not positive identification.
      }
      probes.push({ canvas, gl });
      if (!gl || !knownDiscrete(rendererString(gl))) allKnownDiscrete = false;
    } catch {
      allKnownDiscrete = false;
    }
  }

  if (allKnownDiscrete && probes.length === taskCount) return probes.map(({ canvas }) => canvas);
  for (const { gl } of probes) {
    try {
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Dropping an unusable probe canvas is enough if context loss is unavailable.
    }
  }
  return null;
}

function post(out: TrackerOut): void {
  self.postMessage(out);
}

async function init(base: string, hands: HandCount, cpuOnly = false): Promise<void> {
  const { HandLandmarker, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const taskCount = hands === 1 ? 3 : 4;
  const taskCanvases = cpuOnly ? null : gpuTaskCanvases(taskCount);
  const selectedDelegate: Delegate = taskCanvases ? 'GPU' : 'CPU';
  const files = { wasmLoaderPath, wasmBinaryPath };
  let canvasIndex = 0;
  const options = (file: string) => {
    const canvas = taskCanvases?.[canvasIndex++];
    if (selectedDelegate === 'GPU' && !canvas) throw new Error('missing verified task canvas');
    return {
      baseOptions: { modelAssetPath: `${base}${file}`, delegate: selectedDelegate },
      ...(canvas ? { canvas } : {}),
      runningMode: 'VIDEO' as const,
    };
  };
  const landmarker = (numHands: number) =>
    HandLandmarker.createFromOptions(files, {
      ...options(MODEL_FILES.hand),
      numHands,
    });

  const closeTask = (task: HandLandmarker | PoseLandmarker): void => {
    try {
      task.close();
    } catch {
      // Keep closing each task and preserve the creation error.
    }
  };

  const createTrackers = async (): Promise<TrackerSet> => {
    const made: (HandLandmarker | PoseLandmarker)[] = [];
    let failed = false;
    const track = <T extends HandLandmarker | PoseLandmarker>(creation: Promise<T>): Promise<T> =>
      creation.then((task) => {
        // Promise.all rejects promptly; a slower sibling still closes if it resolves afterward.
        if (failed) closeTask(task);
        else made.push(task);
        return task;
      });
    try {
      return await Promise.all([
        track(landmarker(hands === 1 ? 1 + OTHER_HANDS : hands)),
        track(landmarker(1)),
        hands === 1 ? Promise.resolve(null) : track(landmarker(hands + OTHER_HANDS)),
        track(
          PoseLandmarker.createFromOptions(files, {
            ...options(MODEL_FILES.pose),
            numPoses: PEOPLE,
          }),
        ),
      ] as const);
    } catch (error) {
      failed = true;
      made.forEach(closeTask);
      throw error;
    }
  };

  try {
    [hand, one, wide, pose] = await createTrackers();
  } catch (reason) {
    if (selectedDelegate === 'GPU') throw new GpuInitFailure(reason);
    throw reason;
  }
}

function close(): void {
  // close() flushes MediaPipe's metrics: the guard refuses that request.
  hand?.close();
  one?.close();
  wide?.close();
  pose?.close();
  hand = null;
  one = null;
  wide = null;
  pose = null;
}

self.onmessage = (event: MessageEvent<TrackerIn>) => {
  const msg = event.data;
  if (msg.kind === 'init') {
    arm = createArmReader(msg.armEvery);
    readHands = createHandReader(msg.hands);
    nearest = createNearest(msg.hands);
    pendingPersonChanged = false;
    init(msg.base, msg.hands, msg.cpuOnly).then(
      () => {
        post({ kind: 'ready' });
      },
      (e: unknown) => {
        const gpuFailure = e instanceof GpuInitFailure;
        const reason = gpuFailure ? e.reason : e;
        post({
          kind: 'error',
          id: -1,
          message: String(reason),
          ...(gpuFailure ? { gpuFailed: true } : {}),
        });
      },
    );
    return;
  }
  if (msg.kind === 'close') {
    close();
    pendingPersonChanged = false;
    post({ kind: 'closed' });
    return;
  }
  const { id, bitmap, t } = msg;
  try {
    if (!hand || !one || !pose) throw new Error('tracker not ready');
    const people = pose;
    const aspect = bitmap.width / bitmap.height;
    const readArm = () =>
      nearest.person(posesOf(people.detectForVideo(bitmap, t)), t / 1000, aspect);
    // Before the hands: read with every frame (the recording page), it tells whose hands they are.
    const person = arm.before(readArm);
    pendingPersonChanged ||= nearest.takePersonChanged();
    const readBy = (tracker: HandLandmarker) => () =>
      handFramesOf(tracker.detectForVideo(bitmap, t), aspect);
    const hands = readHands(
      readBy(one),
      readBy(hand),
      aspect,
      (found, before) => nearest.hands(found, before, t / 1000, aspect),
      wide ? readBy(wide) : undefined,
    );
    post({ kind: 'result', id, hands, pose: person, personChanged: pendingPersonChanged });
    pendingPersonChanged = false;
    // The pointer does not wait for the arm: it only places the box of reach.
    arm.after(readArm);
  } catch (e) {
    post({ kind: 'error', id, message: String(e) });
  } finally {
    bitmap.close();
  }
};
