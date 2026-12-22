import type { Sound, Synth } from './bank';

type Samples = Float32Array<ArrayBuffer>;

/** A request to the worker (synthWorker.ts). */
export type SynthRequest =
  | { kind: 'synth'; id: string; synth: Synth; rate: number; seed: number }
  | { kind: 'reverb'; id: string; rt60: number; rate: number };

/** A worker's answer. */
export type SynthAnswer =
  | { kind: 'synth'; id: string; samples: Samples }
  | { kind: 'reverb'; id: string; left: Samples; right: Samples };

/** What the page needs of a worker (a stand-in in tests). */
export interface SynthWorker {
  postMessage(message: SynthRequest): void;
  onmessage: ((event: { data: SynthAnswer }) => void) | null;
  terminate(): void;
}

/**
 * The order the bank's synthesised sounds are rendered ahead in: the interface's first (the
 * entering transition's portal and arrival play at a world entry), then the rooms' air (a room
 * entered starts its own), then the rest, shortest first (a door's sounds before a siren's).
 */
export function aheadOrder(sounds: readonly Sound[]): Sound[] {
  const rank = (sound: Sound) => (sound.bus === 'interface' ? 0 : sound.bus === 'room' ? 1 : 2);
  return sounds
    .filter((sound) => sound.synth)
    .sort((a, b) => rank(a) - rank(b) || (a.synth?.seconds ?? 0) - (b.synth?.seconds ?? 0));
}

export interface SynthAheadDone {
  sound(id: string, samples: Samples): void;
  reverb(roomId: string, left: Samples, right: Samples): void;
}

/**
 * The bank's synthesised sounds rendered in a worker as soon as the sound starts, and rooms'
 * reverbs as rooms come in (2026-12-13, N11 loading): each was rendered on the page's thread at
 * its first use, in the frame that played it (a door's opening, ~60 ms of a door's frames on the
 * RTX 5070 laptop, profiled; a room's 8 s of air at its first entry; ~0.3 s of a world entry). A
 * sound needed before its samples are back is rendered by the page as before (`pending` tells which
 * are on their way); samples that come back after are dropped by the caller.
 */
export class SynthAhead {
  private readonly waiting = new Set<string>();
  private readonly rooms = new Set<string>();

  constructor(
    private readonly worker: SynthWorker,
    private readonly rate: number,
    sounds: readonly Sound[],
    seedOf: (sound: Sound) => number,
    done: SynthAheadDone,
  ) {
    worker.onmessage = ({ data }) => {
      if (data.kind === 'synth') {
        this.waiting.delete(data.id);
        done.sound(data.id, data.samples);
      } else {
        this.rooms.delete(data.id);
        done.reverb(data.id, data.left, data.right);
      }
    };
    for (const sound of aheadOrder(sounds)) {
      if (!sound.synth) continue;
      this.waiting.add(sound.id);
      worker.postMessage({
        kind: 'synth',
        id: sound.id,
        synth: sound.synth,
        rate,
        seed: seedOf(sound),
      });
    }
  }

  /** Whether `id`'s samples are still on their way. */
  pending(id: string): boolean {
    return this.waiting.has(id);
  }

  /** A room's reverb asked for (once while it is on its way). */
  reverb(roomId: string, rt60: number): void {
    if (this.rooms.has(roomId)) return;
    this.rooms.add(roomId);
    this.worker.postMessage({ kind: 'reverb', id: roomId, rt60, rate: this.rate });
  }

  /** Whether `roomId`'s reverb is still on its way. */
  reverbPending(roomId: string): boolean {
    return this.rooms.has(roomId);
  }

  dispose(): void {
    this.worker.onmessage = null;
    this.worker.terminate();
    this.waiting.clear();
    this.rooms.clear();
  }
}
