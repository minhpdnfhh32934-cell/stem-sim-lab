import { describe, expect, it } from 'vitest';
import { PoseSchema } from './protocol';
import { decodeStumble, encodeStumble, wireDuration } from './stumbleWire';
import { BRACE_S, FALL_S, startBrace, startFall } from '../gameplay/player/stumble';
import { createStumblePose, sampleStumble } from '../gameplay/player/stumble';
import { bootTestGame } from '../game/testing';

const base = { scene: 'physics-lab', x: 1, y: 0, z: 2, yaw: 0.5, speed: 0 };
const size = { eyeHeight: 1.6, height: 1.72 };

describe('stumble on the wire', () => {
  it('round-trips a brace and a fall through the pose schema, sampling the same pose', () => {
    const origin: [number, number, number] = [100, 0, -50];
    const brace = startBrace('bench', 4, [101.5, 0.9, -48], [0, 0, 1]);
    brace.t = 0.4;
    const fall = startFall('ball', 4.2, 1.2, 0.8);
    fall.t = 1.1;
    for (const s of [brace, fall]) {
      const wire = PoseSchema.parse({ ...base, stumble: encodeStumble(s, origin) }).stumble!;
      const back = decodeStumble(wire, null)!;
      expect(back.kind).toBe(s.kind);
      expect(back.duration).toBe(wireDuration(s.kind));
      const local = {
        ...s,
        edge: [s.edge[0] - origin[0], s.edge[1] - origin[1], s.edge[2] - origin[2]] as [
          number,
          number,
          number,
        ],
      };
      const a = createStumblePose();
      const b = createStumblePose();
      sampleStumble(local, [0, 0, 0], size, a);
      sampleStumble(back, [0, 0, 0], size, b);
      expect(b.torso).toBeCloseTo(a.torso, 2);
      expect(b.bow).toBeCloseTo(a.bow, 2);
      expect(b.hipY).toBeCloseTo(a.hipY, 2);
      expect(b.handL[0]).toBeCloseTo(a.handL[0], 2);
    }
  });

  it('accepts an older peer pose without the field, and a null one', () => {
    expect(PoseSchema.parse(base).stumble).toBeUndefined();
    expect(PoseSchema.parse({ ...base, stumble: null }).stumble).toBeNull();
    expect(decodeStumble(undefined, null)).toBeNull();
    expect(decodeStumble(null, startFall(null, 1, 0, 0))).toBeNull();
  });

  it('rejects mangled values and sanitises what it keeps', () => {
    const ok = { k: 'fall', t: 1, face: 0, speed: 3 };
    expect(PoseSchema.safeParse({ ...base, stumble: { ...ok, t: Number.NaN } }).success).toBe(
      false,
    );
    expect(PoseSchema.safeParse({ ...base, stumble: { ...ok, speed: 1e9 } }).success).toBe(false);
    expect(PoseSchema.safeParse({ ...base, stumble: { ...ok, k: 'dance' } }).success).toBe(false);
    // Past its duration, or a brace without a bench: no stumble.
    expect(decodeStumble({ k: 'fall', t: FALL_S, face: 0, speed: 3 }, null)).toBeNull();
    expect(decodeStumble({ k: 'brace', t: 0.2, face: 0, speed: 3 }, null)).toBeNull();
    expect(
      decodeStumble({ k: 'brace', t: 0.2, face: 0, speed: 3, edge: [0, 1, 0], nrm: [0, 0] }, null),
    ).toBeNull();
    expect(decodeStumble({ k: 'fall', t: Number.NaN, face: 0, speed: 3 }, null)).toBeNull();
    const clamped = decodeStumble({ k: 'fall', t: 1, face: 0, speed: -5, room: 99 }, null)!;
    expect(clamped.speed).toBe(0);
    expect(clamped.room).toBeLessThanOrEqual(1.2);
  });

  it('updates a going stumble in place (no allocation) and starts afresh on another kind', () => {
    const a = decodeStumble({ k: 'fall', t: 0.1, face: 1, speed: 3 }, null)!;
    const again = decodeStumble({ k: 'fall', t: 0.2, face: 1, speed: 3 }, a)!;
    expect(again).toBe(a);
    expect(a.t).toBe(0.2);
    const brace = decodeStumble(
      { k: 'brace', t: 0, face: 0, speed: 3, edge: [0, 1, 0], nrm: [0, 2] },
      a,
    )!;
    expect(brace).not.toBe(a);
    expect(brace.normal).toEqual([0, 0, 1]);
  });

  it('keeps a peer stumbling from its pose, ends it by itself after its duration', async () => {
    const { game } = await bootTestGame();
    const character = game.content.characters.all()[1]!;
    game.peers.joined({ id: 'ABC234', name: 'r', host: 'An', players: 2, max: 8 }, 'p1', [
      { id: 'p2', name: 'An', character },
    ]);
    const an = game.peers.players[0]!;
    game.peers.pose('p2', {
      ...base,
      stumble: { k: 'fall', t: 0.5, face: 0.3, speed: 3, room: 1 },
    });
    expect(an.stumble?.kind).toBe('fall');
    // The end message is lost: only time passes.
    for (let i = 0; i < 60 * 2; i++) game.peers.update(1 / 60);
    expect(an.stumble).not.toBeNull();
    expect(an.stumble!.t).toBeGreaterThan(2);
    for (let i = 0; i < 60 * 2; i++) game.peers.update(1 / 60);
    expect(an.stumble).toBeNull();
    // A pose without it clears a going one at once; a brace is shorter.
    game.peers.pose('p2', {
      ...base,
      stumble: { k: 'brace', t: 0, face: 0, speed: 3, edge: [0, 1, 0], nrm: [0, 1] },
    });
    expect(an.stumble?.duration).toBe(BRACE_S);
    game.peers.pose('p2', base);
    expect(an.stumble).toBeNull();
  });
});
