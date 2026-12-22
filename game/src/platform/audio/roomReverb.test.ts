import { describe, expect, it } from 'vitest';
import { REVERB_POOL, RoomReverb } from './roomReverb';

/** A convolver that counts the buffers set on it (each one an FFT partitioning in a browser). */
class FakeConvolver {
  sets = 0;
  outputs = 0;
  private value: AudioBuffer | null = null;
  get buffer(): AudioBuffer | null {
    return this.value;
  }
  set buffer(next: AudioBuffer | null) {
    this.sets++;
    this.value = next;
  }
  connect(): void {
    this.outputs++;
  }
  disconnect(): void {
    this.outputs = 0;
  }
}

/** The send: which convolver it feeds. */
class FakeSend {
  readonly feeds = new Set<FakeConvolver>();
  connect(node: FakeConvolver): void {
    this.feeds.add(node);
  }
  disconnect(node: FakeConvolver): void {
    if (!this.feeds.delete(node)) throw new Error('not connected');
  }
}

const impulse = (name: string) => ({ name }) as unknown as AudioBuffer;

function reverb(capacity = REVERB_POOL) {
  const made: FakeConvolver[] = [];
  const send = new FakeSend();
  const r = new RoomReverb(
    () => {
      const node = new FakeConvolver();
      made.push(node);
      return node as unknown as ConvolverNode;
    },
    send as unknown as GainNode,
    {} as AudioNode,
    capacity,
  );
  const current = () => r.current as unknown as FakeConvolver | null;
  return { r, made, send, current };
}

describe('RoomReverb', () => {
  it('sets each RT60 impulse on a convolver once, however often the rooms are crossed', () => {
    const { r, made, send, current } = reverb();
    const gallery = impulse('gallery');
    const kinematics = impulse('kinematics');
    for (let trip = 0; trip < 10; trip++) {
      r.use(0.77, gallery);
      expect(current()?.buffer).toBe(gallery);
      r.use(1.32, kinematics);
      expect(current()?.buffer).toBe(kinematics);
    }
    // Before: a buffer set at every crossing (20 partitionings); now one per room.
    expect(r.configured).toBe(2);
    expect(made.map((n) => n.sets)).toEqual([1, 1]);
    // The send feeds the room the player is in, and only it.
    expect([...send.feeds]).toEqual([current()]);
  });

  it('the same room asked again (its air arrived, the context resumed) changes nothing', () => {
    const { r, made, send } = reverb();
    const lab = impulse('lab');
    r.use(0.77, lab);
    r.use(0.77, lab);
    r.use(0.77, null);
    expect(made).toHaveLength(1);
    expect(made[0]?.sets).toBe(1);
    expect(send.feeds.size).toBe(1);
  });

  it('rooms of one RT60 share a convolver: the impulse is a function of the RT60 alone', () => {
    const { r, made } = reverb();
    r.use(1.135, impulse('dynamics'));
    expect(r.has(1.135)).toBe(true);
    expect(r.use(1.135, null)).toBe(true); // optics: no impulse needed
    expect(made).toHaveLength(1);
  });

  it('without a kept convolver or an impulse it leaves the reverb as it was', () => {
    const { r, current } = reverb();
    r.use(0.5, impulse('booth'));
    const before = current();
    expect(r.use(2, null)).toBe(false);
    expect(current()).toBe(before);
  });

  it('keeps the last few rooms, letting the oldest go (never the current one)', () => {
    const { r, made } = reverb(2);
    r.use(1, impulse('a'));
    r.use(2, impulse('b'));
    r.use(3, impulse('c'));
    expect(r.size).toBe(2);
    expect(r.has(1)).toBe(false);
    expect(made[0]?.outputs).toBe(0); // let go: disconnected
    expect(made[2]?.outputs).toBe(1);
    r.use(2, null); // b again: kept
    r.use(1, impulse('a')); // a again: made anew, c is the oldest now
    expect(r.has(3)).toBe(false);
    expect(r.has(2)).toBe(true);
    expect(r.configured).toBe(4);
  });

  it('clear lets every convolver go and feeds none', () => {
    const { r, made, send } = reverb();
    r.use(1, impulse('a'));
    r.use(2, impulse('b'));
    r.clear();
    expect(r.size).toBe(0);
    expect(r.current).toBeNull();
    expect(send.feeds.size).toBe(0);
    expect(made.every((n) => n.outputs === 0)).toBe(true);
  });
});
