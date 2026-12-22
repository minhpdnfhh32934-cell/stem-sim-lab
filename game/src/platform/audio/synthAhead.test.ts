import { describe, expect, it } from 'vitest';
import rawBank from '../../content/sounds.json';
import { parseBank, type Sound } from './bank';
import { impulseResponse, renderSynth } from './synth';
import { aheadOrder, SynthAhead, type SynthRequest, type SynthWorker } from './synthAhead';

// 2026-12-13 (N11 loading): the bank's synthesised sounds rendered ahead in a worker, the
// interface's first, then the rooms' air, then the rest shortest first; the samples are those the
// page renders itself (renderSynth is pure and seeded).

const parsed = parseBank(rawBank);
if ('problems' in parsed) throw new Error(parsed.problems);
const sounds: Sound[] = parsed.bank.sounds;

/** A worker run on the spot when the test says so, as the real one would (renderSynth). */
function fakeWorker() {
  const posted: SynthRequest[] = [];
  const worker: SynthWorker & { run(n?: number): void; terminated: boolean } = {
    onmessage: null,
    terminated: false,
    postMessage(message) {
      posted.push(message);
    },
    terminate() {
      this.terminated = true;
    },
    run(n = posted.length) {
      for (const message of posted.splice(0, n)) {
        if (message.kind === 'synth') {
          const samples = renderSynth(message.synth, message.rate, message.seed);
          this.onmessage?.({ data: { kind: 'synth', id: message.id, samples } });
        } else {
          const [left, right] = impulseResponse(message.rt60, message.rate);
          this.onmessage?.({ data: { kind: 'reverb', id: message.id, left, right } });
        }
      }
    },
  };
  return { worker, posted };
}

describe('sounds rendered ahead', () => {
  it('orders the interface first, then the rooms’ air, then the rest shortest first', () => {
    const order = aheadOrder(sounds);
    expect(order.length).toBe(sounds.filter((s) => s.synth).length);
    const ranks = order.map((s) => (s.bus === 'interface' ? 0 : s.bus === 'room' ? 1 : 2));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    const rest = order.filter((s) => s.bus !== 'interface' && s.bus !== 'room');
    const seconds = rest.map((s) => s.synth?.seconds ?? 0);
    expect(seconds).toEqual([...seconds].sort((a, b) => a - b));
    expect(order.slice(0, 3).every((s) => s.bus === 'interface')).toBe(true);
  });

  it('asks for every synthesised sound once and hands back what the page would render', () => {
    const { worker, posted } = fakeWorker();
    const got = new Map<string, Float32Array>();
    const seedOf = (sound: Sound) => sounds.length + sound.id.length;
    const ahead = new SynthAhead(worker, 48000, sounds, seedOf, {
      sound: (id, samples) => got.set(id, samples),
      reverb: () => undefined,
    });
    const synthesised = sounds.filter((s) => s.synth);
    expect(posted.map((p) => p.id).sort()).toEqual(synthesised.map((s) => s.id).sort());
    expect(synthesised.every((s) => ahead.pending(s.id))).toBe(true);
    worker.run(2);
    const [first, second, third] = aheadOrder(sounds);
    expect(ahead.pending(first!.id)).toBe(false);
    expect(ahead.pending(second!.id)).toBe(false);
    expect(ahead.pending(third!.id)).toBe(true); // still on its way
    const own = renderSynth(first!.synth!, 48000, seedOf(first!));
    expect(Array.from(got.get(first!.id)!)).toEqual(Array.from(own));
    worker.run();
    expect(synthesised.some((s) => ahead.pending(s.id))).toBe(false);
    ahead.dispose();
    expect(worker.terminated).toBe(true);
    expect(worker.onmessage).toBeNull();
  });

  it('makes a room’s reverb once while it is on its way, as the page would', () => {
    const { worker, posted } = fakeWorker();
    const reverbs = new Map<string, [Float32Array, Float32Array]>();
    const ahead = new SynthAhead(worker, 48000, [], () => 1, {
      sound: () => undefined,
      reverb: (id, left, right) => reverbs.set(id, [left, right]),
    });
    ahead.reverb('physics-lab', 1.2);
    ahead.reverb('physics-lab', 1.2); // on its way already
    expect(posted).toHaveLength(1);
    expect(ahead.reverbPending('physics-lab')).toBe(true);
    worker.run();
    expect(ahead.reverbPending('physics-lab')).toBe(false);
    const [left, right] = impulseResponse(1.2, 48000);
    expect(Array.from(reverbs.get('physics-lab')![0])).toEqual(Array.from(left));
    expect(Array.from(reverbs.get('physics-lab')![1])).toEqual(Array.from(right));
  });
});
