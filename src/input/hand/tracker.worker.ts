/// <reference lib="webworker" />
/**
 * Hand and arm tracking off the main thread: MediaPipe HandLandmarker + PoseLandmarker lite in
 * VIDEO mode; only the hands and pose of the person nearest to the camera go back (`nearest.ts`).
 * Inference runs on the CPU (XNNPACK; never the GPU delegate: an integrated card can crash the
 * machine, see docs/AUDIT_2026-10-13.md). MediaPipe still uploads each frame through a small WebGL
 * context in this worker to convert it (no other input path in 1.2.3); without WebGL every frame
 * fails and the camera turns off with an error. Frames arrive as ImageBitmaps, are read and closed
 * at once; only joint coordinates go back. Nothing is stored. The network guard runs before
 * MediaPipe loads.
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

function post(out: TrackerOut): void {
  self.postMessage(out);
}

async function init(base: string, hands: HandCount): Promise<void> {
  const { HandLandmarker, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const files = { wasmLoaderPath, wasmBinaryPath };
  const options = (file: string) => ({
    baseOptions: { modelAssetPath: `${base}${file}`, delegate: 'CPU' as const },
    runningMode: 'VIDEO' as const,
  });
  const landmarker = (numHands: number) =>
    HandLandmarker.createFromOptions(files, { ...options(MODEL_FILES.hand), numHands });
  [hand, one, wide, pose] = await Promise.all([
    landmarker(hands === 1 ? 1 + OTHER_HANDS : hands),
    landmarker(1),
    hands === 1 ? null : landmarker(hands + OTHER_HANDS),
    PoseLandmarker.createFromOptions(files, { ...options(MODEL_FILES.pose), numPoses: PEOPLE }),
  ]);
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
    init(msg.base, msg.hands).then(
      () => {
        post({ kind: 'ready' });
      },
      (e: unknown) => {
        post({ kind: 'error', id: -1, message: String(e) });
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
