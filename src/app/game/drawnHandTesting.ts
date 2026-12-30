// Test helper (imported only by tests): a hand drawn in 3D before a camera that is not there. Its
// joints, as the real MediaPipe read them, come out of the app's own hand controller, a little late
// and a little shaky, as a tracker's would. No person and no picture is in it.
import { createHandControl, type TrackerPort } from '@/input/hand/handControl';
import type { TrackerOut } from '@/input/hand/protocol';
import type { HandFrame, Point3 } from '@/input/hand/types';
import drawn from '../../../tests/fixtures/gestures/drawn-hands.json';

type Shape = 'open' | 'grab';

/** From the light on the camera to its picture, and from the picture to its joints (ms). */
const CAMERA = 40;
const READING = 29;
/** Time (s) the fingers take from one shape to another. */
const CHANGE = 0.2;
/** How much one reading differs from the next (picture widths and heights): IPN Hand's people. */
const SHAKE = { x: 0.002, y: 0.003 };

const smooth = (u: number) => u * u * u * (10 - 15 * u + 6 * u * u);
const since = (t: number, t0: number, length: number) => Math.min(1, Math.max(0, (t - t0) / length));

/** One right hand; places in picture widths and heights, right and up as its owner sees them. */
export class DrawnHand {
  private shape: { from: Shape; to: Shape; t: number } = { from: 'open', to: 'open', t: -1 };
  private way = { x0: 0, y0: 0, x: 0, y: 0, t: -1, length: 1 };
  private seed = 1;
  /** The tracker does not find it (or nobody is there). */
  lost = false;

  constructor(private readonly now: () => number) {}

  show(to: Shape): void {
    this.shape = { from: this.shape.to, to, t: this.now() };
  }

  /** Moves by (right, up) in `seconds`. */
  move(right: number, up: number, seconds: number): void {
    const { x, y } = this.place(this.now());
    this.way = { x0: x, y0: y, x: x + right, y: y + up, t: this.now(), length: seconds };
  }

  private place(t: number): { x: number; y: number } {
    const { x0, y0, x, y } = this.way;
    const u = smooth(since(t, this.way.t, this.way.length));
    return { x: x0 + (x - x0) * u, y: y0 + (y - y0) * u };
  }

  private noise(): number {
    this.seed = (this.seed * 48271) % 2147483647;
    return (2 * this.seed) / 2147483647 - 1;
  }

  /** What a tracker reads in a picture taken at `t`. */
  read(t: number): HandFrame {
    const at = this.place(t);
    const x = 0.24 - at.x + this.noise() * SHAKE.x;
    const y = 0.05 - at.y + this.noise() * SHAKE.y;
    const u = since(t, this.shape.t, CHANGE);
    const [from, to] = [drawn[this.shape.from].image, drawn[this.shape.to].image];
    const image = from.map((p, i): Point3 => {
      const at = (k: number) => (p[k] ?? 0) + ((to[i]?.[k] ?? 0) - (p[k] ?? 0)) * u;
      return { x: at(0) + x, y: at(1) + y, z: at(2) };
    });
    // Some 20 cm of hand for each half of the picture's height.
    const world = image.map((p) => ({ x: p.x * drawn.open.aspect * 0.4, y: p.y * 0.4, z: p.z * 0.4 }));
    return { image, world, handedness: 'Right' };
  }
}

/** The app's hand controller with that hand before its camera. */
export function drawnHandControl(hand: DrawnHand): ReturnType<typeof createHandControl> {
  const track = { stop: () => undefined, addEventListener() {}, removeEventListener() {} };
  const now = () => performance.now();
  const tracker = (): TrackerPort => {
    const port: TrackerPort = {
      onmessage: null,
      onerror: null,
      terminate: () => undefined,
      postMessage: (msg) => {
        const answer = (data: TrackerOut, after: number) =>
          setTimeout(() => port.onmessage?.({ data } as MessageEvent<TrackerOut>), after);
        if (msg.kind === 'init') answer({ kind: 'ready' }, 0);
        if (msg.kind === 'close') answer({ kind: 'closed' }, 0);
        if (msg.kind !== 'frame') return;
        const hands = hand.lost ? [] : [hand.read((msg.t - CAMERA) / 1000)];
        answer({ kind: 'result', id: msg.id, hands, pose: null }, READING);
      },
    };
    return port;
  };
  return createHandControl({
    getUserMedia: () => Promise.resolve({ getTracks: () => [track] } as unknown as MediaStream),
    createWorker: tracker,
    makeVideo: () => ({
      videoWidth: 640,
      videoHeight: 480,
      readyState: 4,
      get currentTime() {
        return Math.floor((now() * 30) / 1000) / 30;
      },
      stop: () => undefined,
    }),
    grab: () => Promise.resolve({ close: () => undefined } as ImageBitmap),
    now,
    tier: () => 'high',
    onTierChange: () => () => undefined,
    onHidden: () => () => undefined,
    hidden: () => false,
    base: '/',
  });
}
