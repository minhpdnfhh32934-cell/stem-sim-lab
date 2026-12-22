/// <reference lib="webworker" />
import type { Synth } from './bank';
import { impulseResponse, renderSynth } from './synth';

/**
 * Renders the sound bank's synthesised sounds and the rooms' reverbs off the page's thread
 * (2026-12-13, N11 loading): one request, one sound or reverb, its samples handed back
 * (transferred). `renderSynth` and `impulseResponse` are pure and seeded, so the samples are those
 * the page would render itself.
 */
type Request =
  | {
      readonly kind: 'synth';
      readonly id: string;
      readonly synth: Synth;
      readonly rate: number;
      readonly seed: number;
    }
  | { readonly kind: 'reverb'; readonly id: string; readonly rt60: number; readonly rate: number };

const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.kind === 'synth') {
    const samples = renderSynth(data.synth, data.rate, data.seed);
    scope.postMessage({ kind: 'synth', id: data.id, samples }, [samples.buffer]);
    return;
  }
  const [left, right] = impulseResponse(data.rt60, data.rate);
  scope.postMessage({ kind: 'reverb', id: data.id, left, right }, [left.buffer, right.buffer]);
};
