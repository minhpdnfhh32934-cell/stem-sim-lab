/// <reference lib="webworker" />
/**
 * Hand and arm tracking off the main thread: MediaPipe HandLandmarker + PoseLandmarker lite in
 * VIDEO mode. Inference runs on the CPU (XNNPACK; never the GPU delegate: an integrated card can
 * crash the machine, see docs/AUDIT_2026-10-13.md). MediaPipe still uploads each frame through a
 * small WebGL context in this worker to convert it (no other input path in 1.2.3); without WebGL
 * every frame fails and the camera turns off with an error. Frames arrive as ImageBitmaps, are
 * read and closed at once; only joint coordinates go back. Nothing is stored. The network guard
 * runs before MediaPipe loads.
 */
import type { HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import { createArmReader } from './armReader';
import { handFramesOf, poseFrameOf } from './convert';
import { createHandReader } from './handReader';
import type { HandCount } from './hands';
import { guardNetwork } from './netGuard';
import { MODEL_FILES, type TrackerIn, type TrackerOut } from './protocol';

guardNetwork(self, [
  wasmLoaderPath,
  wasmBinaryPath,
  `${import.meta.env.BASE_URL}${MODEL_FILES.hand}`,
  `${import.meta.env.BASE_URL}${MODEL_FILES.pose}`,
]);

/** `one` follows a hand alone (`handReader.ts`); null when only one hand is looked for. */
let hand: HandLandmarker | null = null;
let one: HandLandmarker | null = null;
let pose: PoseLandmarker | null = null;
let arm = createArmReader(1);
let readHands = createHandReader();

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
  const landmarker = (numHands: HandCount) =>
    HandLandmarker.createFromOptions(files, { ...options(MODEL_FILES.hand), numHands });
  [hand, one, pose] = await Promise.all([
    landmarker(hands),
    hands === 2 ? landmarker(1) : null,
    PoseLandmarker.createFromOptions(files, { ...options(MODEL_FILES.pose), numPoses: 1 }),
  ]);
}

function close(): void {
  // close() flushes MediaPipe's metrics: the guard refuses that request.
  hand?.close();
  one?.close();
  pose?.close();
  hand = null;
  one = null;
  pose = null;
}

self.onmessage = (event: MessageEvent<TrackerIn>) => {
  const msg = event.data;
  if (msg.kind === 'init') {
    arm = createArmReader(msg.armEvery);
    readHands = createHandReader();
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
    post({ kind: 'closed' });
    return;
  }
  const { id, bitmap, t } = msg;
  try {
    if (!hand || !pose) throw new Error('tracker not ready');
    const body = pose;
    const readArm = () => poseFrameOf(body.detectForVideo(bitmap, t));
    const aspect = bitmap.width / bitmap.height;
    const readBy = (tracker: HandLandmarker) => () =>
      handFramesOf(tracker.detectForVideo(bitmap, t), aspect);
    const hands = one ? readHands(readBy(one), readBy(hand), aspect) : readBy(hand)();
    post({ kind: 'result', id, hands, pose: arm.before(readArm) });
    // The pointer does not wait for the arm: it only places the box of reach.
    arm.after(readArm);
  } catch (e) {
    post({ kind: 'error', id, message: String(e) });
  } finally {
    bitmap.close();
  }
};
