// Test helpers for the Physics wing's circuit benches worked by hand (Phase N4: electrical power,
// a cell's EMF, the capacitor; imported only by *.test.ts files): each piece taken from its shelf
// beside the bench (Phase N11: each bench in Electricity has its own) and carried to the bench,
// fitted on the work position or plugged into the baseboard and led with the circuit system's own
// actions, as a player does — Ohm's law's way (OhmsLawStation.test). Points are written in the old
// hall's frame of the bench (where its mat stood at x, z 3.6) and moved with the bench.
import { expect } from 'vitest';
import type { Vec3 } from '../core/math';
import { edgeNodes, nodeAt } from '../gameplay/circuit/board';
import { BOARD_TARGET } from '../gameplay/circuit/CircuitSystem';
import type { BenchView } from '../gameplay/experiment/StationSystem';
import { MemorySaveStorage } from '../persistence/SaveSystem';
import { aimAtMount, turnHeldTo } from './fitTesting';
import type { Game } from './Game';
import { movedWithStation, PHASE_N11_STATIONS } from '../persistence/phaseN11';
import { BEFORE_STATION_SHELF, beforeShelf, takeFromShelf, walk } from './stockTesting';
import { actToEnd, bootTestGame, lookAt, placePlayer } from './testing';

const H = 1 / 60;
const ROOM = 'phys-electricity';
/** The middle of Electricity: open floor, the way between its benches. */
const MIDDLE: Vec3 = [2, 0, 8];
/** The baseboard fitted on a work mat: 0.1 m right of the mat's centre, its face 1.5 cm up. */
const BOARD_OFFSET: Vec3 = [0.1, 0.025, 0];
const BOARD_TOP = 0.015;

/** A circuit bench of the hall: its station and baseboard placements, the mat's centre (x). */
export interface CircuitBenchSpec {
  readonly station: string;
  readonly board: string;
  readonly x: number;
}

/** The hall's three circuit benches by hand of Phase N4 (their mats at z 3.6, 0.9 m up). */
export const POWER_BENCH: CircuitBenchSpec = { station: 'power', board: 'power-baseboard', x: 7 };
export const EMF_BENCH: CircuitBenchSpec = { station: 'emf', board: 'emf-baseboard', x: 9 };
export const RC_BENCH: CircuitBenchSpec = { station: 'rc', board: 'rc-baseboard', x: 11 };

/** A circuit bench's driver: the game, its events, and the player's hands at that bench. */
export class CircuitBench {
  readonly blocked: string[] = [];
  readonly notices: string[] = [];
  readonly station: string;
  readonly boardId: string;
  readonly face: string;
  /** Where the desk stood, before the bench, facing the work position. */
  readonly stand: Vec3;
  readonly boardAt: Vec3;
  /** A point of the old hall's frame of this bench where it is now (moved with the bench). */
  readonly wing: (p: readonly number[]) => Vec3;
  /** The bench's turn since the old hall (its board's x and z turn with it). */
  private readonly turn: number;
  private readonly x: number;

  constructor(
    readonly game: Game,
    readonly storage: MemorySaveStorage,
    spec: CircuitBenchSpec,
  ) {
    this.station = at(spec.station);
    this.boardId = at(spec.board);
    this.face = `${this.boardId}${BOARD_TARGET}`;
    const move = PHASE_N11_STATIONS[spec.station];
    this.turn = move ? move.now[2] - move.old[2] : 0;
    this.x = spec.x;
    this.wing = (p) => movedWithStation(spec.station, p);
    this.stand = this.wing([spec.x + 0.1, 0, 5.05]);
    this.boardAt = this.wing([
      spec.x + BOARD_OFFSET[0],
      0.9 + BOARD_OFFSET[1],
      3.6 + BOARD_OFFSET[2],
    ]);
    game.events.subscribe('ActionBlocked', ({ reason }) => this.blocked.push(reason));
    game.events.subscribe('ExperimentNotice', ({ text }) => this.notices.push(text));
  }

  frames(seconds: number): void {
    for (let i = 0; i < Math.max(1, Math.round(seconds / H)); i++) this.game.update(H);
  }

  /** E on `id`: its action performed, a two-handed one (a fit, a plug-in) played to its end. */
  act(id: string, action: string): boolean {
    return actToEnd(this.game, id, action);
  }

  view(): BenchView {
    const station = this.game.stations.view(this.station);
    if (station?.kind !== 'bench') throw new Error(`${this.station} is not a bench station`);
    return station;
  }

  session() {
    return this.view().session;
  }

  runUntilDone(): void {
    for (let i = 0; this.session().state === 'running' && i < 200_000; i++) this.game.update(H);
  }

  board() {
    const board = this.game.circuits.board(this.boardId);
    if (!board) throw new Error(`${this.boardId} is no board`);
    return board;
  }

  done(): Record<string, boolean> {
    return Object.fromEntries(this.view().setup.map(({ step, done }) => [step.id, done]));
  }

  /**
   * The way from a shelf to the bench: from its own shelf at the bench's end, straight there; from
   * another bench's (an interchangeable piece), through the middle of the room.
   */
  private route(own: boolean): Vec3[] {
    return own ? [[...this.stand]] : [MIDDLE, [...this.stand]];
  }

  /** The floor before the bench, `dx` m along it from before its mat (where meters are zeroed). */
  floorBefore(dx: number): Vec3 {
    return this.wing([this.x + 0.1 + dx, 0.3, 5.75]);
  }

  /**
   * Takes stock piece `id` into the hands: from its shelf (its cabinet opened first) and carried to
   * the bench, or, out of the stock already (the baseboard, a piece put down), from where it lies.
   */
  take(id: string): void {
    const full = at(id);
    if (this.game.stock.isStored(full)) {
      const shelf = this.game.stock.slotOf(full)?.shelf.position ?? this.stand;
      const own = Math.hypot(shelf[0] - this.stand[0], shelf[2] - this.stand[2]) < 3;
      takeFromShelf(this.game, full, BEFORE_STATION_SHELF);
      // A step back from the shelf first: what is held clears the bench's end beside it.
      walk(this.game, [
        beforeShelf(this.game, full, BEFORE_STATION_SHELF + 0.7),
        ...this.route(own),
      ]);
    } else {
      placePlayer(this.game, this.stand);
      this.frames(0.1);
      expect(this.act(full, 'grab'), `${id} grabbed`).toBe(true);
      for (let i = 0; i < 120 && this.game.interaction.heldId === null; i++) this.game.update(H);
    }
    expect(this.game.interaction.heldId, `${id} in the hand`).toBe(full);
    this.frames(0.1);
  }

  /** Puts the held piece down at `point` (aimed at from the bench, held there, let go). */
  putDown(point: Readonly<Vec3>): void {
    placePlayer(this.game, this.stand);
    lookAt(this.game, point);
    this.frames(0.3);
    this.game.interaction.drop();
    this.frames(0.5);
  }

  /** Takes a piece and fits it, aimed at the work position (its step decides where). */
  fit(id: string): boolean {
    this.take(id);
    const fitted = this.act(this.station, 'attach');
    this.frames(0.1);
    return fitted;
  }

  /**
   * Phase N8d: takes a piece and fits it in detail on socket `mount` of the mat — aimed at the socket,
   * turned with the wheel to `quarter` quarter turns against the mat (0: square, the right way
   * round) — as a player does; true if fitted.
   */
  fitAt(id: string, mount: string, quarter = 0): boolean {
    this.take(id);
    aimAtMount(this.game, this.station, mount);
    turnHeldTo(this.game, this.station, quarter);
    const fitted = this.act(this.station, 'attach');
    this.frames(0.1);
    return fitted;
  }

  /**
   * The supply's two finishing actions, its leads into the board's posts (Phase N8d): `right`, the red
   * one done wrong beside the black done right (`one-wrong`: both in one post), or both done wrong
   * (`crossed`); `none`: left unplugged.
   */
  plugSupply(id: string, how: 'right' | 'crossed' | 'one-wrong' | 'none' = 'right'): void {
    if (how === 'none') return;
    placePlayer(this.game, this.stand);
    const supply = at(id);
    const wrong = how === 'crossed' ? 2 : how === 'one-wrong' ? 1 : 0;
    for (let i = 0; i < 2; i++) {
      const action = i < wrong ? 'finish-wrong' : 'finish';
      expect(this.act(supply, action), `${id} ${action}`).toBe(true);
    }
    this.frames(0.1);
  }

  /** A point [x, z] of the fitted board's face, in the world (`over` m above it). */
  onBoard([x, z]: readonly [number, number], over = 0): Vec3 {
    const [c, s] = [Math.cos(this.turn), Math.sin(this.turn)];
    return [
      this.boardAt[0] + x * c + z * s,
      this.boardAt[1] + BOARD_TOP + over,
      this.boardAt[2] - x * s + z * c,
    ];
  }

  aim(point: Readonly<Vec3>): void {
    placePlayer(this.game, this.stand);
    lookAt(this.game, point);
    this.game.update(H);
  }

  edgeMiddle(edge: number): [number, number] {
    const spec = this.board().spec;
    const [m, n] = edgeNodes(spec, edge);
    const [ax, az] = nodeAt(spec, m);
    const [bx, bz] = nodeAt(spec, n);
    return [(ax + bx) / 2, (az + bz) / 2];
  }

  /** Takes a part from its shelf and plugs it in on `edge` (turned round after: `flip`). */
  plug(id: string, edge: number, flip = false): boolean {
    this.take(id);
    this.aim(this.onBoard(this.edgeMiddle(edge)));
    expect(this.board().aim).toEqual({ kind: 'edge', edge });
    const plugged = this.act(this.face, 'plug-in');
    if (plugged && flip) expect(this.work(edge)).toBe(true);
    return plugged;
  }

  /** A lead from node `a` to node `b` of the board (holes 0–14, the + post 15, the − post 16). */
  lead(a: number, b: number): boolean {
    const spec = this.board().spec;
    this.aim(this.onBoard(nodeAt(spec, a)));
    if (!this.act(this.face, 'lead')) return false;
    this.aim(this.onBoard(nodeAt(spec, b)));
    return this.act(this.face, 'lead');
  }

  /** E on the part on `edge`: a switch opened or closed, a rheostat slid up, a part turned round. */
  work(edge: number): boolean {
    this.aim(this.onBoard(this.edgeMiddle(edge), 0.03));
    return this.act(this.face, 'work');
  }

  /** F on the part on `edge`: a rheostat slid down, a meter's range switch turned. */
  workDown(edge: number): boolean {
    this.aim(this.onBoard(this.edgeMiddle(edge), 0.03));
    return this.act(this.face, 'work-down');
  }

  /** Takes the part on `edge` off the board into the hands. */
  takeOff(edge: number): boolean {
    this.aim(this.onBoard(this.edgeMiddle(edge), 0.03));
    return this.act(this.face, 'take-off');
  }

  /**
   * A meter taken from its shelf, put down by the bench at `point` and its zero screw turned to 0
   * there (the ammeter starts 1.5 off, the voltmeter −1; 0.5 a turn), as a player zeroes it.
   */
  zero(id: string, point: Readonly<Vec3>): void {
    this.take(id);
    this.putDown(point);
    placePlayer(this.game, this.stand);
    this.frames(0.1);
    const full = at(id);
    const start = this.game.entityStates.get(full, 'turn');
    const turns = typeof start === 'number' ? Math.round(Math.abs(start) / 0.5) : 0;
    const action = typeof start === 'number' && start > 0 ? 'turn-down' : 'turn-up';
    for (let i = 0; i < turns; i++) expect(this.act(full, action), `${id} ${action}`).toBe(true);
    expect(this.game.entityStates.get(full, 'turn')).toBe(0);
  }
}

const at = (id: string) => (id.includes('/') ? id : `${ROOM}/${id}`);

/**
 * New game, then the developer jump to the Physics Lab (setup only), a driver for the bench: its
 * mat at work on it, as every station's apparatus starts since Phase N11.
 */
export async function circuitBench(
  spec: CircuitBenchSpec,
  storage = new MemorySaveStorage(),
): Promise<CircuitBench> {
  const { game } = await bootTestGame({ storage });
  await game.newGame('researcher-male');
  await game.scenes.load('physics-lab');
  for (let i = 0; i < 60; i++) game.update(H);
  return new CircuitBench(game, storage, spec);
}
