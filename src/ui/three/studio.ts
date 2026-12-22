/**
 * The page's side of `studio.worker.ts`: asked once a session, before the first 3D view if it can
 * be (`prepareStudio` when the lab opens). No three.js here: the lab's first screen loads this.
 */
import { rememberGpu } from './gpuInfo';

/** Half-float RGBA pixels, [level][face]. */
export type StudioPixels = Uint16Array<ArrayBuffer>[][];

export type StudioMessage =
  | { kind: 'card'; renderer: string; maxTextureSize: number }
  | { kind: 'light'; levels: StudioPixels | null };

/** A worker that says nothing for this long: the view makes the light itself. */
const PATIENCE_MS = 3_000;

let pixels: StudioPixels | null = null;
let asked: Promise<void> | null = null;

/** The light, once `prepareStudio` has settled; null: the page must make it itself. */
export function studioPixels(): StudioPixels | null {
  return pixels;
}

/** Settles once the light is there, or will not come. Never rejects. */
export function prepareStudio(): Promise<void> {
  asked ??= new Promise<void>((resolve) => {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
      resolve();
      return;
    }
    let worker: Worker;
    try {
      worker = new Worker(new URL('./studio.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      worker.terminate();
      resolve();
    };
    const timer = setTimeout(done, PATIENCE_MS);
    worker.onerror = done;
    worker.onmessage = ({ data }: MessageEvent<StudioMessage>) => {
      if (data.kind === 'card') {
        rememberGpu(data.renderer, data.maxTextureSize);
        return;
      }
      pixels = data.levels;
      done();
    };
  });
  return asked;
}
