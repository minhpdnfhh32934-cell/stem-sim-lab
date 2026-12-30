import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VirtualPointers } from '@/app/sim/virtualPointer';
import { resetHandRuntime, useHandStore } from '@/input/hand/handStore';
import { BOX, makeFistHand } from '@/input/hand/testing';
import { MISSED } from '@/input/hand/times';
import type { GameSignPose, HandFrame, Point3, TapFrame } from '@/input/hand/types';
import type { Game } from '../../../game/src/game/Game';
import { InputState } from '../../../game/src/gameplay/player/InputState';
import { HandInput } from '../../../game/src/platform/handInput';

/*
 * The camera reads 7 to 30 times a second, the game draws its frames as it can: what the hands ask for
 * must not depend on how the readings fall into frames. The same readings go through SimLab's side and
 * the game's `HandInput` at 60 frames a second, where each has a frame of its own, and at fewer, or with
 * stalls. The camera, the sign network and the game's world are stand-ins; nothing in between is left out.
 */
const poses = vi.hoisted(() => new WeakMap<object, string>());
vi.mock('@/input/hand/signs', () => ({
  signOf: (image: readonly Point3[]) => (poses.get(image) ?? null) as GameSignPose | null,
}));

let tap: ((frame: TapFrame) => void) | null = null;
let pointers: VirtualPointers | null = null;
const control = {
  start: (_hands: number, given: VirtualPointers) => {
    pointers = given;
    useHandStore.setState({ status: 'on' });
    return Promise.resolve();
  },
  stop: () => {
    for (const pointer of pointers ?? []) pointer.getState().clear();
    resetHandRuntime();
  },
  tap: (fn: (frame: TapFrame) => void) => {
    tap = fn;
    return () => (tap = null);
  },
};
vi.mock('@/input/hand/handControl', () => ({ handControl: () => control }));
const { gameHand, useGameHandStore } = await import('./gameHand');
const { useGameStore } = await import('./gameStore');

let now = 0;
vi.spyOn(performance, 'now').mockImplementation(() => now);
beforeEach(() => {
  useGameStore.setState({ open: true });
  useGameHandStore.setState({ practised: true });
});
afterEach(() => {
  gameHand.stop();
});

/** How far a swing takes the palm: in the picture's widths and heights, and how much larger. */
const SWINGS = {
  push: { x: 0, y: 0, grow: Math.log(1.8) },
  left: { x: 0.3, y: 0, grow: 0 },
  right: { x: -0.3, y: 0, grow: 0 },
  raise: { x: 0, y: -0.3, grow: 0 },
};
type Swung = keyof typeof SWINGS;
/** 'edge': a part of the hand is outside the picture at a side; 'missed' for long: given up. */
type Kind = 'open' | 'grab' | 'none' | 'unsure' | 'edge' | 'low' | 'missed' | Swung;
/** What a hand shows, and for how long (s). */
type Step = readonly [Kind, number];

interface Reading {
  /** When it reaches the game's window (ms). */
  at: number;
  hands: readonly (HandFrame | null | undefined)[];
  first: [boolean, boolean];
}

const FIST = makeFistHand();
const HOME = { x: 0, y: 0, grow: 0 };

function drawn(kind: Kind, x: number, y: number, grow: number): HandFrame {
  const size = Math.exp(grow);
  const image = FIST.image.map((p) => ({
    x: 0.5 + (p.x - 0.5) * size + x,
    y: 0.5 + (p.y - 0.5) * size + (kind === 'low' ? 0.7 : y),
    z: p.z,
  }));
  if (kind === 'edge') image[20] = { x: -0.001, y: 0.5, z: 0 };
  if (kind !== 'unsure' && kind !== 'missed') poses.set(image, kind in SWINGS ? 'grab' : kind);
  return { ...FIST, image };
}

/** The readings, `hz` a second, of hands that do these things one after another. */
function readingsOf(hz: number, slots: readonly (readonly Step[])[]): Reading[] {
  const long = (steps: readonly Step[]) => steps.reduce((sum, [, s]) => sum + s, 0);
  const count = Math.ceil(Math.max(...slots.map(long)) * hz);
  const states = slots.map((steps) => ({ steps, at: { ...HOME }, seen: -Infinity }));
  return Array.from({ length: count }, (_, k): Reading => {
    const t = (k + 1) / hz;
    const first: [boolean, boolean] = [false, false];
    const hands = states.map((slot, i) => {
      let end = 0;
      const [kind] = slot.steps.find(([, s]) => (end += s) > k / hz + 1e-9) ?? ['missed' as const];
      // A swing takes 0.3 s; the arm comes home in a second.
      const goal = kind in SWINGS ? SWINGS[kind as Swung] : HOME;
      const step = goal === HOME ? 1 / hz : 1 / 0.3 / hz;
      for (const axis of ['x', 'y', 'grow'] as const) {
        const [far, way] = [axis === 'grow' ? 0.6 : 0.3, goal[axis] - slot.at[axis]];
        slot.at[axis] += Math.sign(way) * Math.min(Math.abs(way), far * step);
      }
      const gone = t - slot.seen > MISSED;
      if (kind === 'missed') return gone ? null : undefined;
      first[i as 0 | 1] = gone;
      slot.seen = t;
      return drawn(kind, slot.at.x, slot.at.y, slot.at.grow);
    });
    return { at: 1000 * t, hands, first };
  });
}

/** One reading, as `handControl` tells it. */
function show({ at, hands, first }: Reading): void {
  now = at;
  hands.forEach((hand, i) => {
    const pointer = pointers?.[i as 0 | 1].getState();
    if (hand) pointer?.set({ source: 'hand', x: 0.5, y: 0.5, pressed: false });
    else if (hand === null) pointer?.clear();
  });
  const frame = {
    sentAt: now,
    aspect: 1,
    boxes: [BOX],
    slotBoxes: [BOX, BOX],
    tracked: hands.map((hand) => hand && { hand, sure: true }),
    first,
  };
  tap?.(frame as unknown as TapFrame);
}

/**
 * The world as `InteractionSystem.updateHeld` answers: E takes the one thing there is, or puts it down,
 * and goes before a throw.
 */
function world() {
  const log: string[] = [];
  const input = new InputState();
  const ball = { item: { physical: { throwable: true } } };
  const interaction = {
    heldEntity: null as typeof ball | null,
    focused: null,
    focusedPart: null,
    get heldId() {
      return this.heldEntity && 'ball';
    },
  };
  const player = { position: [0, 0, 0], eyeHeight: 1.6, yaw: 0, pitch: 0, rest: null };
  const game = {
    input,
    interaction,
    state: { session: { phase: 'playing', paused: false }, player },
    config: { input: { mouseSensitivity: 0.002, invertY: false } },
    controls: { lookSensitivity: 1, runMode: 'hold' },
    inventory: { step: (by: number) => log.push(by > 0 ? 'slot +1' : 'slot -1') },
    tablet: { holding: false },
    phone: { out: false },
    papers: { chosen: null },
    actions: { busy: false },
    events: { publish: () => undefined, subscribe: () => () => undefined },
    texts: { ui: (_: string, text: string) => text },
  } as unknown as Game;
  const update = () => {
    if (input.wasPressed('jump')) log.push('jump');
    if (input.wasPressed('interact')) {
      log.push(interaction.heldEntity ? 'put down' : 'take');
      interaction.heldEntity = interaction.heldEntity ? null : ball;
    } else if (input.wasPressed('throw') && interaction.heldEntity) {
      log.push('throw');
      interaction.heldEntity = null;
    }
    input.endFrame();
  };
  return { game, log, update };
}

/** What the game is asked for, its frames `gap` apart (ms), the first one at `phase` of the first gap. */
function played(readings: readonly Reading[], gap: () => number, phase = 1): string[] {
  gameHand.start();
  const { game, log, update } = world();
  const hands = new HandInput(
    game,
    () => false,
    () => gameHand,
  );
  hands.init();
  const end = (readings.at(-1)?.at ?? 0) + 900;
  let k = 0;
  let before = 0;
  for (let at = gap() * phase; at < end; at += gap()) {
    for (let next = readings[k]; next && next.at <= at + 1e-6; next = readings[++k])
      show(next);
    now = at;
    hands.update((at - before) / 1000);
    update();
    before = at;
  }
  gameHand.stop();
  return log;
}

const fps = (n: number) => () => 1000 / n;
const RATES = [7, 10, 15, 25, 30];
const TAKE: Step[] = [
  ['open', 0.4],
  ['grab', 0.6],
  ['open', 0.8],
];

describe.each(RATES)('the same readings at any frame rate (%i a second)', (hz) => {
  /** Told alike at 60, 20 and 15 frames a second, wherever the frames lie between the readings. */
  const alike = (what: string, slots: readonly (readonly Step[])[]): string[] => {
    const readings = readingsOf(hz, slots);
    const each = played(readings, fps(60));
    for (const n of [20, 15])
      for (const phase of [0.2, 0.4, 0.6, 0.8, 1])
        expect([what, n, phase, played(readings, fps(n), phase)]).toEqual([what, n, phase, each]);
    return each;
  };
  /** From so many seconds earlier to as many later, reading by reading. */
  const around = (seconds: number) => {
    const n = Math.ceil(seconds * hz);
    return Array.from({ length: 2 * n + 1 }, (_, i) => (i - n) / hz);
  };

  it('one hand throws as the other one’s waiting fist opens', () => {
    const seen = around(0.35).map((late) =>
      alike(`opens ${late.toFixed(2)} s later`, [
        [...TAKE, ['grab', 1.2 + late], ['open', 1]],
        [['open', 1.9], ['grab', 1], ['push', 1.2]], // prettier-ignore
      ]),
    );
    // Seen seldom, a swing may not be told. Told first, it is the throw, and nothing is put down.
    if (hz >= 10) expect(seen).toContainEqual(['take', 'throw']);
    expect(seen).toContainEqual(['take', 'put down']);
  });

  it('both fists close at once: the first one closed puts down as it opens', () => {
    for (const opens of [0, 1] as const) {
      const seen = around(0.1).map((late) => {
        const [mine, other]: Step[][] = [
          [['grab', 1], ['open', 1]], // prettier-ignore
          [['grab', 2]],
        ];
        return alike(`slot 1 closes ${late.toFixed(2)} s after slot 0, slot ${opens} opens`, [
          [...TAKE, ...((opens === 0 ? mine : other) ?? [])],
          [['open', 1.8 + late], ...((opens === 1 ? mine : other) ?? [])],
        ]);
      });
      const [early, late] = [seen[0], seen.at(-1)];
      expect(opens === 0 ? late : early).toEqual(['take', 'put down']);
      expect(opens === 0 ? early : late).toEqual(['take']);
    }
  });

  it.each(['edge', 'missed', 'unsure'] as const)(
    'its own hand no longer read as a fist (%s) as the other one opens',
    (kind) => {
      for (const late of around(0.35))
        alike(`opens ${late.toFixed(2)} s after that`, [
          [...TAKE, ['grab', 0.8], [kind, 2.4]],
          [
            ['open', 1.9],
            ['grab', 1.7 + late],
            ['open', 1.5 - late],
          ],
        ]);
    },
  );

  it('a fist nobody could read for long puts down as it opens only if it is seen closed again', () => {
    const [two, one] = [2 / hz, 1 / hz];
    const again = (what: string, ...seen: Step[]) =>
      alike(what, [[...TAKE, ['grab', 0.8], ['unsure', 3], ...seen, ['open', 1]]]);
    for (const kind of ['unsure', 'edge', 'none', 'open', 'low'] as const)
      expect(again(kind, ['grab', two], [kind, one], ['grab', two])).toEqual(['take']);
    expect(again('missed', ['grab', two], ['missed', 0.3], ['grab', two])).toEqual(['take']);
    expect(again('seen closed', ['grab', 0.6])).toEqual(['take', 'put down']);
  });

  it('whatever two hands do, with stalls too', { timeout: 60_000 }, () => {
    let seed = 20261229 + hz;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const DEAL = ['grab', 'grab', 'grab', 'open', 'open', 'none', 'unsure', 'edge', 'low', 'missed'] as const; // prettier-ignore
    const steps = (): Step[] =>
      Array.from({ length: 16 }, () => rand()).flatMap((r): Step[] => {
        if (r > 0.8) return [['grab', 0.3 + rand()], ['open', 0.3 + rand()]]; // prettier-ignore
        if (r < 0.12) {
          const swing = (['push', 'left', 'right', 'raise'] as const)[Math.floor(r / 0.03)] ?? 'push';
          return [['grab', 0.6 + 0.4 * rand()], [swing, 0.3 + 0.5 * rand()]]; // prettier-ignore
        }
        const kind = DEAL[Math.floor(rand() * DEAL.length)] ?? 'grab';
        return [[kind, rand() < 0.3 ? 0.3 * rand() : 1.3 * rand()]];
      });
    /**
     * One frame in thirty is up to 0.6 s late. No two together, as the game is told of one second; nor the
     * first, as what the hands did before it is nobody's command.
     */
    const stalling = (n: number) => {
      let calm = n / 2;
      return () => {
        const late = calm-- <= 0 && rand() < 1 / 30;
        if (late) calm = n / 2;
        return (late ? 600 * rand() : 0) + 1000 / n;
      };
    };
    const told: Record<string, number> = {};
    for (let history = 0; history < 60; history++) {
      const slots = history % 4 === 0 ? [steps()] : [steps(), steps()];
      const readings = readingsOf(hz, slots);
      const each = played(readings, fps(60));
      for (const command of each) told[command] = (told[command] ?? 0) + 1;
      for (const [name, gap] of [
        ['20 a second', fps(20)],
        ['15 a second', fps(15)],
        ['60 with stalls', stalling(60)],
        ['15 with stalls', stalling(15)],
      ] as const)
        expect([history, name, played(readings, gap, rand())], JSON.stringify(slots)).toEqual([
          history,
          name,
          each,
        ]);
    }
    // At seven readings a second few swings are told: there the fists are what is compared.
    const least = hz < 15 ? 0 : 5;
    for (const [command, n] of [
      ['take', 50],
      ['put down', 20],
      ['throw', least],
      ['jump', least],
      ['slot +1', least],
      ['slot -1', least],
    ] as const)
      expect([command, told[command] ?? 0]).toEqual([command, expect.toSatisfy((x) => x >= n)]);
  });
});
