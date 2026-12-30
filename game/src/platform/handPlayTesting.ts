// Test helper (imported only by *.test.ts files): a player with nothing but the hands before the
// camera. Everything goes through `HandInput`, as SimLab's readings do in play.
import { rotate, type Vec3 } from '../core/math';
import type { Game } from '../game/Game';
import { BEFORE_STATION_SHELF, takeFromShelf } from '../game/stockTesting';
import { bootTestGame, lookAt, placePlayer } from '../game/testing';
import { headingOf } from '../gameplay/interaction/hold';
import type { StockSlot } from '../gameplay/storage/stock';
import { HandInput } from './handInput';
import type { HandPlay, SimlabHand } from './net/simlabHost';

const H = 1 / 60;

/** A reading a test makes up. */
export type Made = Omit<HandPlay, 'from'>;

export const STILL: Made = {
  n: 0,
  person: 1,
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
  pointer: 0,
};

/** The game is told of `now` as SimLab does it (`HandPlay.from`: src/app/game/gameHand.ts). */
export function telling(now: () => Made | null): SimlabHand['play'] {
  let from: Made | null = null;
  let shown: string | null = null;
  return (shows) => {
    const play = now();
    if (shows !== shown || play?.person !== from?.person) from = play;
    shown = shows;
    return play && { ...play, from: from ?? play };
  };
}

type Side = 0 | 1;
const put = <T>(pair: readonly [T, T], i: Side, value: T): [T, T] =>
  i === 0 ? [value, pair[1]] : [pair[0], value];

/** What SimLab would say of two hands (src/input/hand/play.ts), driven by a test. */
export class Hands {
  play: Made | null = STILL;
  private readings = 0;
  panel = false;

  constructor(
    readonly game: Game,
    readonly input: HandInput,
  ) {}

  frames(n: number): void {
    for (let i = 0; i < n; i++) this.game.update(H);
  }

  set(change: Partial<HandPlay>): void {
    this.play = { ...(this.play ?? STILL), ...change, n: ++this.readings };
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

  /** Moves the closed hand by (x, y) of its reach in `seconds`, at the camera's `rate` readings a second. */
  move(x: number, y: number, seconds: number, rate = 25): void {
    const readings = Math.max(1, Math.round(seconds * rate));
    let due = 0;
    for (let i = 0; i < readings; i++) {
      const hold = this.play?.hold;
      if (hold) {
        this.set({ hold: { ...hold, x: hold.x + x / readings, y: hold.y + y / readings } });
      }
      for (due += 60 / rate; due >= 1; due--) this.game.update(H);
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
      const input = new HandInput(
        g,
        () => on.hands?.panel === true,
        telling(() => on.hands?.play ?? null),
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

/** Where the player may stand at station `stationId`. */
export function standsAt(game: Game, stationId: string): Vec3[] {
  const station = game.world.entity(stationId);
  if (!station) throw new Error(`no ${stationId}`);
  const [x, , z] = station.pose.position;
  const yaw = headingOf(station.pose.rotation);
  return STANDS.map(([along, out]): Vec3 => [
    x + along * Math.cos(yaw) + out * Math.sin(yaw),
    0,
    z - along * Math.sin(yaw) + out * Math.cos(yaw),
  ]);
}

/** Points of entity `id` to aim at: its middle, its own aim boxes (a screw, a knob), then all over. */
export function pointsOf(game: Game, id: string): Vec3[] {
  const target = game.world.entity(id);
  if (!target) throw new Error(`no ${id}`);
  const half = target.item.visual.size.map((v) => v / 2) as Vec3;
  const { position, rotation } = target.pose;
  const [middle, ...rest] = POINTS.map(([px, py, pz]): Vec3 => [
    px * half[0],
    py * half[1],
    pz * half[2],
  ]);
  const boxes = (target.item.aimBoxes ?? []).map((box): Vec3 => [...box.center]);
  return [...(middle ? [middle] : []), ...boxes, ...rest].map((local) => {
    const at = rotate(rotation, local, [0, 0, 0]);
    return at.map((v, i) => v + (position[i] ?? 0)) as Vec3;
  });
}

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
  for (const stand of standsAt(game, stationId)) {
    placePlayer(game, stand);
    for (let i = 0; i < 12; i++) game.update(H);
    for (const point of pointsOf(game, id)) {
      lookAt(game, point);
      game.update(H);
      game.update(H);
      if (game.interaction.focused?.id === id && ok()) return;
    }
  }
  throw new Error(`${id} is not to be aimed at`);
}

/** The first piece still on its shelf for part `place` of `stationId`, and its place there. */
export function stockedFor(
  game: Game,
  stationId: string,
  place: string,
): { readonly slot: StockSlot; readonly id: string } | null {
  for (const slot of game.stock.slotsIn(game.state.session.sceneId ?? '')) {
    for (const { entityId, placement } of slot.pieces) {
      const { piece, station } = placement.params;
      const own = piece === place && stationId.endsWith(`/${String(station)}`);
      if (own && game.stock.isStored(entityId)) return { slot, id: entityId };
    }
  }
  return null;
}

/** That piece's id, or the one already out. */
export const pieceFor = (game: Game, stationId: string, place: string): string =>
  stockedFor(game, stationId, place)?.id ?? `${stationId}-${place}`;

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
