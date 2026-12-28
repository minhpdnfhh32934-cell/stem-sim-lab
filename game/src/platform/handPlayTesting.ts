// Test helper (imported only by *.test.ts files): a player with nothing but the hands before the
// camera. Everything goes through `HandInput`, as SimLab's readings do in play.
import { rotate, type Vec3 } from '../core/math';
import type { Game } from '../game/Game';
import { BEFORE_STATION_SHELF, takeFromShelf } from '../game/stockTesting';
import { bootTestGame, lookAt, placePlayer } from '../game/testing';
import { headingOf } from '../gameplay/interaction/hold';
import { HandInput } from './handInput';
import type { HandPlay } from './net/simlabHost';

const H = 1 / 60;

export const STILL: HandPlay = {
  walk: 0,
  run: false,
  turn: 0,
  lookX: 0,
  lookY: 0,
  fall: 0,
  uses: 0,
  usesByHand: [0, 0],
  closed: [false, false],
  opened: [0, 0],
  throws: 0,
  jumps: 0,
  items: 0,
  hold: null,
  cursor: null,
};

type Side = 0 | 1;
const put = <T>(pair: readonly [T, T], i: Side, value: T): [T, T] =>
  i === 0 ? [value, pair[1]] : [pair[0], value];

/** What SimLab would say of two hands (src/input/hand/play.ts), driven by a test. */
export class Hands {
  play: HandPlay | null = STILL;
  panel = false;

  constructor(
    readonly game: Game,
    readonly input: HandInput,
  ) {}

  frames(n: number): void {
    for (let i = 0; i < n; i++) this.game.update(H);
  }

  set(change: Partial<HandPlay>): void {
    this.play = { ...(this.play ?? STILL), ...change };
  }

  close(hand: Side = 0): void {
    const { usesByHand, closed, hold, uses } = this.play ?? STILL;
    const id = usesByHand[hand] + 1;
    this.set({
      uses: uses + 1,
      usesByHand: put(usesByHand, hand, id),
      closed: put(closed as [boolean, boolean], hand, true),
      hold: hold ?? { hand, id, x: 0, y: 0 },
    });
    this.frames(6);
  }

  /** Moves the closed hand by (x, y) of its reach in `seconds`, at the camera's 25 readings a second. */
  move(x: number, y: number, seconds: number): void {
    const readings = Math.max(1, Math.round(seconds * 25));
    let due = 0;
    for (let i = 0; i < readings; i++) {
      const hold = this.play?.hold;
      if (hold) {
        this.set({ hold: { ...hold, x: hold.x + x / readings, y: hold.y + y / readings } });
      }
      for (due += 60 / 25; due >= 1; due--) this.game.update(H);
    }
  }

  open(hand: Side = 0): void {
    const { usesByHand, closed, opened } = this.play ?? STILL;
    this.set({
      closed: put(closed as [boolean, boolean], hand, false),
      opened: put(opened, hand, usesByHand[hand]),
      ...(this.play?.hold?.hand === hand && { hold: null }),
    });
    this.frames(4);
  }

  /** The words of the choice the last fist opened (none: null). */
  get asked(): string[] | null {
    return this.input.choice?.options.map((o) => o.label) ?? null;
  }

  /** Presses the choice's button that says `label`, as the hand's pointer does (handCursor.ts). */
  pick(label: string): void {
    const option = this.input.choice?.options.find((o) => o.label === label);
    if (!option) throw new Error(`no "${label}" in ${JSON.stringify(this.asked)}`);
    this.input.pick(option);
    this.frames(3);
  }

  /** The hand is not seen any more: SimLab gives the fist up, and does not say that it opened. */
  lose(): void {
    this.set({ closed: [false, false], hold: null });
    this.frames(4);
  }

  /** A fist closed and opened in place. */
  fist(hand: Side = 0): void {
    this.close(hand);
    this.open(hand);
  }
}

/** The game with the hands on, in scene `scene`. */
export async function bootHands(scene = 'physics-lab'): Promise<{ game: Game; hands: Hands }> {
  // Made while the game boots: `on` is what it asks from then on.
  const on: { hands: Hands | null } = { hands: null };
  const inputs: HandInput[] = [];
  const { game } = await bootTestGame({
    platformSystems: (g) => {
      const input: HandInput = new HandInput(
        g,
        () => on.hands?.panel === true || input.choice !== null,
        () => on.hands?.play ?? null,
      );
      inputs.push(input);
      return [input];
    },
  });
  const [input] = inputs;
  if (!input) throw new Error('no hands');
  const hands = new Hands(game, input);
  on.hands = hands;
  await game.newGame('researcher-male');
  await game.scenes.load(scene);
  hands.frames(40);
  return { game, hands };
}

/** Where to try standing at a station: along its front and out from it (m). */
const STANDS: readonly (readonly [number, number])[] = [
  [0, 1.4],
  [0.7, 1.2],
  [-0.7, 1.2],
  [0.35, 1.4],
  [-0.35, 1.4],
  [0, 1.15],
  [0, 0.9],
];
/** The points of a thing's box tried, middle first (shares of its half size). */
const POINTS = [0, 0.6, -0.6].flatMap((y) =>
  [0, 0.6, -0.6].flatMap((x) => [0, 0.8, -0.8].map((z): Vec3 => [x, y, z])),
);

/**
 * Finds a stand at `stationId` and a point of `id` from which `id` is what the player aims at and
 * `ok` holds; throws when there is none. (Walking and turning by hand: handInput.test.ts.)
 */
export function aimAt(
  game: Game,
  stationId: string,
  id: string,
  ok: () => boolean = () => true,
): void {
  const station = game.world.entity(stationId);
  const target = game.world.entity(id);
  if (!station || !target) throw new Error(`no ${station ? id : stationId}`);
  const [x, , z] = station.pose.position;
  const yaw = headingOf(station.pose.rotation);
  const half = target.item.visual.size.map((v) => v / 2) as Vec3;
  for (const [along, out] of STANDS) {
    placePlayer(game, [
      x + along * Math.cos(yaw) + out * Math.sin(yaw),
      0,
      z - along * Math.sin(yaw) + out * Math.cos(yaw),
    ]);
    for (let i = 0; i < 12; i++) game.update(H);
    for (const point of POINTS) {
      const at = rotate(
        target.pose.rotation,
        [point[0] * half[0], point[1] * half[1], point[2] * half[2]],
        [0, 0, 0],
      );
      lookAt(game, at.map((v, i) => v + (target.pose.position[i] ?? 0)) as Vec3);
      game.update(H);
      game.update(H);
      if (game.interaction.focused?.id === id && ok()) return;
    }
  }
  throw new Error(`${id} is not to be aimed at`);
}

/** The first piece still on its shelf for part `place` of `stationId`, or the one already out. */
export function pieceFor(game: Game, stationId: string, place: string): string {
  const own = `${stationId}-${place}`;
  for (const slot of game.stock.slotsIn(game.state.session.sceneId ?? '')) {
    for (const { entityId } of slot.pieces) {
      if (entityId !== own && !entityId.startsWith(`${own}-`)) continue;
      if (game.stock.isStored(entityId)) return entityId;
    }
  }
  return own;
}

/**
 * Assembles `stationId` without the hands, for a test of what comes after: each piece from its shelf
 * onto its socket and each adjustment made, as the teacher's demonstration does, until `until` (a
 * setup step's id) or the run is next.
 */
export function assemble(game: Game, stationId: string, until?: string): void {
  const { assembly, stations, stock, interaction } = game;
  for (let i = 0; i < 60; i++) {
    const next = assembly.guide(stationId);
    const step = stations.view(stationId)?.setup.find((s) => s.step.id === next?.step)?.step;
    if (!next || next.kind === 'run' || next.kind === 'setting') return;
    if (until !== undefined && step?.id === until) return;
    if (next.kind === 'finish' && next.entityId) {
      interaction.perform(next.entityId, 'finish');
      for (let f = 0; f < 90; f++) game.update(H);
    } else if (next.kind === 'fetch' && step) {
      const id = pieceFor(game, stationId, step.place);
      if (stock.isStored(id)) takeFromShelf(game, id, BEFORE_STATION_SHELF);
      interaction.drop();
      const socket = stations.dropSockets(stationId).find((s) => s.step === step.id);
      if (!socket) throw new Error(`${stationId}: no socket for ${step.id}`);
      const why = stations.fitDemo(id, socket.holder.id, socket.mount.id);
      if (why) throw new Error(`${stationId} ${step.id}: ${why}`);
      game.update(H);
    } else if (next.step) {
      const why = stations.workDemo(stationId, next.step, 1);
      if (why) throw new Error(`${stationId} ${next.step}: ${why}`);
    } else throw new Error(`${stationId}: ${next.text}`);
  }
  throw new Error(`${stationId} is not assembled`);
}
